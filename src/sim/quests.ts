import { dist } from '../core/math';
import { RNG, hash2 } from '../core/rng';
import { BIOME_BY_ID } from '../data/biomes';
import { CREATURE_BY_ID, ELITE_LEADERS, SPAWN_TABLES } from '../data/creatures';
import { POI_BY_KEY } from '../data/pois';
import { SIMPLE_BY_ID } from '../data/items';
import { OBJ_BY_ID, O } from '../world/defs';
import { PoiPlan, SettlementPlan } from '../world/macro';
import { eliteName } from '../world/names';
import { TILE } from '../world/tilemap';
import type { Actor } from './actor';
import { DialogueNode, DialogueOption, addTopicProvider } from './dialogue';
import { spawnDrop } from './drops';
import { FACTION_BY_ID } from './factions';
import type { CompassPoint, Game, ObjectiveView, QuestView } from './game';
import { Item, createSimple, itemName } from './items';
import { rollEquipment } from './loot';
import { npcSystem } from './npcs';
import { registerPersist } from './persist';
import { addItem, countItem, removeItemById } from './player';
import { placeLevel, poiState } from './spawner';
import { namedSystem } from './named';
import { caravanSystem } from './caravans';

/**
 * Quests: the main story (built from the generated world), contracts from
 * notice boards, and the journal/compass views of them. Progress is driven
 * by world events (kills, discoveries, reading, beacons) and periodic checks.
 */
export type StepKind = 'talk' | 'reach' | 'flag' | 'kill' | 'collect' | 'deliver' | 'discover' | 'clear' | 'read' | 'beacon' | 'bounty' | 'named' | 'escort';

export interface QuestStep {
  text: string;
  kind: StepKind;
  /** reach: target in world pixels on a map. */
  x?: number;
  y?: number;
  r?: number;
  mapId?: string;
  flag?: string;
  /** talk / deliver: who. */
  npcRole?: string;
  settlementId?: number;
  ask?: string;
  reply?: string;
  /** kill */
  defIds?: string[];
  family?: string;
  regionId?: number;
  count?: number;
  /** collect / deliver */
  item?: string;
  qty?: number;
  /** discover / clear / bounty */
  poiId?: number;
  lore?: string;
  bounty?: { defId: string; name: string; level: number; spawned?: boolean };
  /** named: the named foe to hunt (sim/named.ts). */
  namedId?: number;
  /** escort: the road a Guild caravan will take, and the caravan once it has set out (sim/caravans.ts). */
  road?: number;
  caravanId?: number;
}

export interface QuestReward {
  silver?: number;
  xp?: number;
  rep?: Record<string, number>;
  item?: Item;
}

export interface Quest {
  id: string;
  title: string;
  kind: 'main' | 'side' | 'contract';
  giver?: string;
  desc: string;
  steps: QuestStep[];
  step: number;
  progress: number;
  status: 'active' | 'done' | 'failed';
  reward?: QuestReward;
  next?: string;
  board?: number;
  faction?: string;
  started: number;
  finished?: number;
}

interface BoardState {
  epoch: number;
  offers: Quest[];
}

const MAX_CONTRACTS = 5;

export class QuestSystem {
  quests: Quest[] = [];
  tracked: string | null = null;
  boards: Record<number, BoardState> = {};
  private t = 0;
  private serial = 1;

  constructor(readonly g: Game) {}

  install(): void {
    const g = this.g;
    registerPersist(g, {
      key: 'quests',
      save: () => ({ quests: this.quests, tracked: this.tracked, boards: this.boards, serial: this.serial }),
      load: (d) => {
        const o = d as { quests?: Quest[]; tracked?: string | null; boards?: Record<number, BoardState>; serial?: number };
        this.quests = o.quests ?? [];
        this.tracked = o.tracked ?? null;
        this.boards = o.boards ?? {};
        this.serial = o.serial ?? 1;
        // Bounty champions are not saved; allow them to spawn again.
        for (const q of this.quests) for (const s of q.steps) if (s.bounty) s.bounty.spawned = false;
      },
    });
    const prevTick = g.onTick;
    g.onTick = (dt) => { if (prevTick) prevTick(dt); this.tick(dt); };
    const prevKill = g.onKill;
    g.onKill = (a) => { prevKill(a); this.onKill(a); };
    const prevDisc = g.onDiscover;
    g.onDiscover = (p) => { if (prevDisc) prevDisc(p); this.event('discover', p.id); };
    const prevClear = g.onClear;
    g.onClear = (p) => { if (prevClear) prevClear(p); this.event('clear', p.id); };
    const prevBeacon = g.onBeacon;
    g.onBeacon = (r) => { if (prevBeacon) prevBeacon(r); this.event('beacon', r); };
    const prevLore = g.onLoreLearned;
    g.onLoreLearned = (id) => {
      if (prevLore) prevLore(id);
      // Reading the Astronomer's charts through Vey's eyes finishes the Observatory chapter.
      if (id === 'vey_journal_3') g.ps.flags.observatory_done = true;
      this.event('read', id);
      for (const q of this.active()) this.checkNow(q);
    };
    const prevAcq = g.onAcquire;
    g.onAcquire = (it) => {
      if (prevAcq) prevAcq(it);
      // A Sunshard carries the name of the reliquary it came from.
      const tag = it.base === 'sunshard' ? (it.data?.tag as string | undefined) : undefined;
      if (tag && !g.ps.flags['shard_' + tag]) {
        g.ps.flags['shard_' + tag] = true;
        g.events.emit('notify', { title: String(it.data?.title ?? 'Sunshard'), text: 'It is warm the way a hand is warm. The Shardseeker\'s needle swings toward the next.', kind: 'relic' });
        g.events.emit('flash', { color: 0xffe0a0, alpha: 0.4 });
        g.events.emit('sound', { id: 'relic' });
        for (const q of this.active()) this.checkNow(q);
      }
    };
    const prevNew = g.onNewGame;
    g.onNewGame = () => { if (prevNew) prevNew(); this.start(this.mainQuest('mq_vey')); };
    g.questLog = () => this.log();
    g.trackQuest = (id) => { this.tracked = id; };
    g.compassTarget = () => this.compass();
    g.objective = () => this.objective();
    addTopicProvider(g, (_g, npc) => this.topics(npc));
  }

  active(): Quest[] {
    return this.quests.filter((q) => q.status === 'active');
  }

  get(id: string): Quest | undefined {
    return this.quests.find((q) => q.id === id);
  }

  start(q: Quest | null): void {
    if (!q || this.get(q.id)) return;
    q.started = this.g.time.hours;
    this.quests.push(q);
    if (!this.tracked || q.kind === 'main') this.tracked = q.id;
    this.g.events.emit('notify', { title: q.kind === 'contract' ? 'Contract Accepted' : 'New Quest', text: q.title, kind: 'quest' });
    this.g.events.emit('sound', { id: 'discover' });
    this.g.events.emit('log', { text: `Quest: ${q.title} — ${q.steps[0]?.text ?? ''}`, kind: 'quest' });
    this.checkNow(q);
  }

  private step(q: Quest): QuestStep | null {
    return q.status === 'active' ? q.steps[q.step] ?? null : null;
  }

  advance(q: Quest): void {
    q.step++;
    q.progress = 0;
    if (q.step >= q.steps.length) { this.complete(q); return; }
    const s = q.steps[q.step];
    this.g.events.emit('log', { text: `${q.title}: ${s.text}`, kind: 'quest' });
    this.g.events.emit('sound', { id: 'click' });
    this.g.events.emit('ui', { topic: 'quests' });
    this.checkNow(q);
  }

  complete(q: Quest): void {
    const g = this.g;
    q.status = 'done';
    q.finished = g.time.hours;
    const r = q.reward;
    const parts: string[] = [];
    if (r?.silver) { g.ps.silver += r.silver; parts.push(`${r.silver} silver`); }
    if (r?.xp) { g.grantXp(r.xp, g.player.x, g.player.y - 20); parts.push(`${r.xp} experience`); }
    if (r?.rep) for (const [f, v] of Object.entries(r.rep)) { g.ps.rep[f] = (g.ps.rep[f] ?? 0) + v; parts.push(`${v > 0 ? '+' : ''}${v} ${FACTION_BY_ID[f]?.short ?? f}`); }
    if (r?.item) { g.giveItem(r.item, g.player.x, g.player.y); parts.push(itemName(r.item)); }
    g.events.emit('notify', { title: q.kind === 'contract' ? 'Contract Fulfilled' : 'Quest Complete', text: `${q.title}${parts.length ? ' — ' + parts.join(', ') : ''}`, kind: 'quest' });
    g.events.emit('sound', { id: 'levelup' });
    g.recordDeed(q.kind === 'contract' ? 'contracts' : 'quests', 1);
    if (this.tracked === q.id) this.tracked = this.active()[0]?.id ?? null;
    if (q.next) this.start(this.mainQuest(q.next));
    g.events.emit('ui', { topic: 'quests' });
  }

  fail(q: Quest, why: string): void {
    const g = this.g;
    q.status = 'failed';
    q.finished = g.time.hours;
    g.events.emit('notify', { title: q.kind === 'contract' ? 'Contract Failed' : 'Quest Failed', text: q.title + ' — ' + why, kind: 'warning' });
    if (this.tracked === q.id) this.tracked = this.active()[0]?.id ?? null;
    g.events.emit('ui', { topic: 'quests' });
  }

  // ---------------------------------------------------------------- progress
  private checkNow(q: Quest): void {
    const s = this.step(q);
    if (!s) return;
    const g = this.g;
    switch (s.kind) {
      case 'flag': if (g.ps.flags[s.flag!]) this.advance(q); break;
      case 'collect': if (countItem(g.ps, s.item!) >= (s.qty ?? 1)) this.advance(q); break;
      case 'read': if (g.ps.loreRead.includes(s.lore!)) this.advance(q); break;
      case 'discover': if (s.poiId !== undefined && poiState(g, s.poiId).discovered) this.advance(q); break;
      case 'clear': if (s.poiId !== undefined && (poiState(g, s.poiId).completed || g.ps.flags['cleared_' + s.poiId])) this.advance(q); break;
      case 'beacon': if (s.regionId !== undefined && g.beaconLitIn(s.regionId)) this.advance(q); break;
      // Already dead (you got to it first): the trophy is proof enough.
      case 'named': if (s.namedId !== undefined && namedSystem()?.get(s.namedId)?.dead !== false) this.advance(q); break;
      // Escort: done when the caravan arrives with you beside it; failed if it is lost or arrives without you.
      case 'escort': {
        const o = s.caravanId !== undefined ? caravanSystem()?.outcome(s.caravanId) : undefined;
        if (o === 'arrived') this.advance(q);
        else if (o) this.fail(q, o === 'lost' ? 'The caravan was lost.' : 'The caravan arrived without you.');
        break;
      }
      default: break;
    }
  }

  private tick(dt: number): void {
    this.t -= dt;
    if (this.t > 0) return;
    this.t = 0.5;
    const g = this.g;
    const p = g.player;
    for (const q of this.active()) {
      const s = this.step(q);
      if (!s) continue;
      if (s.kind === 'reach' && s.x !== undefined && s.y !== undefined && (s.mapId ?? 'overworld') === g.mapId) {
        if (dist(p.x, p.y, s.x, s.y) < (s.r ?? 6 * TILE)) {
          if (s.item) removeItemById(g.ps, s.item, 1);
          this.advance(q);
          continue;
        }
      }
      this.checkNow(q);
      // A bounty target removed by a map change can appear again.
      if (s.kind === 'bounty' && s.bounty?.spawned && !g.actors.some((a) => !a.dead && a.spawnKey === 'bounty:' + q.id)) s.bounty.spawned = false;
      if (s.kind === 'bounty' && s.bounty && !s.bounty.spawned && s.poiId !== undefined && !g.inDungeon) {
        const poi = g.world.macro.pois[s.poiId];
        if (dist(p.x, p.y, poi.x * TILE, poi.y * TILE) < 48 * TILE) this.spawnBounty(q, s, poi);
      }
    }
    // Main quest prop: the Shardseeker waits at Vey's camp.
    const mq = this.get('mq_vey');
    if (mq?.status === 'active' && mq.step <= 2 && !g.inDungeon && countItem(g.ps, 'shardseeker') === 0) {
      const tower = g.world.macro.pois.find((x) => x.kind === 'watchtower_vey');
      const info = tower ? g.world.index.pois[tower.id] : null;
      const mk = info?.markers.find((m) => m.type === 'quest');
      if (mk && dist(p.x, p.y, mk.x * TILE, mk.y * TILE) < 22 * TILE && !g.drops.some((d) => d.item?.base === 'shardseeker')) {
        const d = spawnDrop(g, mk.x * TILE + 8, mk.y * TILE + 8, createSimple('shardseeker'));
        d.vx = d.vy = 0;
        d.vz = 0;
        d.z = 0;
      }
    }
  }

  private spawnBounty(q: Quest, s: QuestStep, poi: PoiPlan): void {
    const g = this.g;
    const b = s.bounty!;
    const spot = g.findFreeTileNear(poi.x + 2, poi.y + 2) ?? [poi.x, poi.y];
    const a = g.spawnCreature(b.defId, spot[0] * TILE + 8, spot[1] * TILE + 8, b.level, { rank: 'champion', name: b.name, spawnKey: 'bounty:' + q.id });
    a.data.bounty = q.id;
    b.spawned = true;
    g.events.emit('log', { text: `${b.name} is somewhere near ${poi.name}.`, kind: 'quest' });
  }

  private onKill(a: Actor): void {
    for (const q of this.active()) {
      const s = this.step(q);
      if (!s) continue;
      if (s.kind === 'bounty' && a.spawnKey === 'bounty:' + q.id) { this.advance(q); continue; }
      if (s.kind === 'named' && a.data.named === s.namedId) { this.advance(q); continue; }
      if (s.kind !== 'kill') continue;
      if (s.defIds && !s.defIds.includes(a.defId)) continue;
      if (s.family && a.family !== s.family) continue;
      if (s.regionId !== undefined && this.g.regionAt(a.x, a.y)?.id !== s.regionId) continue;
      q.progress++;
      if (q.progress >= (s.count ?? 1)) this.advance(q);
      else this.g.events.emit('log', { text: `${q.title}: ${q.progress}/${s.count}`, kind: 'quest' });
    }
  }

  private event(kind: 'discover' | 'clear' | 'beacon' | 'read', v: number | string): void {
    for (const q of this.active()) {
      const s = this.step(q);
      if (!s || s.kind !== kind) continue;
      if ((kind === 'discover' || kind === 'clear') && s.poiId === v) this.advance(q);
      else if (kind === 'beacon' && s.regionId === v) this.advance(q);
      else if (kind === 'read' && s.lore === v) this.advance(q);
    }
  }

  // ---------------------------------------------------------------- dialogue
  private npcMatches(npc: Actor, s: QuestStep): boolean {
    return !!npc.npc && npc.npc.role === s.npcRole && (s.settlementId === undefined || npc.npc.settlementId === s.settlementId);
  }

  private topics(npc: Actor): DialogueOption[] {
    const out: DialogueOption[] = [];
    const g = this.g;
    for (const q of this.active()) {
      const s = this.step(q);
      if (!s || (s.kind !== 'talk' && s.kind !== 'deliver') || !this.npcMatches(npc, s)) continue;
      if (s.kind === 'deliver' && countItem(g.ps, s.item!) < (s.qty ?? 1)) continue;
      out.push({
        label: s.ask ?? s.text, kind: 'quest',
        next: () => {
          if (s.kind === 'deliver') removeItemById(g.ps, s.item!, s.qty ?? 1);
          const reply = s.reply ?? '"Thank you."';
          this.advance(q);
          return { speaker: npc.name, title: npc.title, text: reply, options: [{ label: 'Farewell.', kind: 'leave', next: () => null }] } as DialogueNode;
        },
      });
    }
    // Wardens and captains point to the notice board.
    if (npc.npc && (npc.npc.role === 'elder' || npc.npc.role === 'captain') && npc.npc.settlementId !== undefined) {
      const sid = npc.npc.settlementId;
      out.push({ label: 'Is there any work?', kind: 'quest', next: () => { g.events.emit('openUI', { kind: 'board', data: { settlementId: sid } }); return null; } });
    }
    return out;
  }

  // ---------------------------------------------------------------- views
  /** A step as the journal and the HUD word it: the current one carries its count. */
  private stepText(q: Quest, s: QuestStep, i: number): string {
    if (i !== q.step || q.status !== 'active') return s.text;
    if (s.kind === 'kill') return `${s.text} (${q.progress}/${s.count ?? 1})`;
    if (s.kind === 'collect') return `${s.text} (${Math.min(countItem(this.g.ps, s.item!), s.qty ?? 1)}/${s.qty ?? 1})`;
    return s.text;
  }

  private log(): QuestView[] {
    return this.quests.map((q) => {
      const steps = q.steps.slice(0, Math.min(q.steps.length, q.step + 1)).map((s, i) => ({
        text: this.stepText(q, s, i),
        done: i < q.step || q.status === 'done',
      }));
      const r = q.reward;
      const reward = r ? [r.silver ? `${r.silver} silver` : '', r.xp ? `${r.xp} XP` : '', r.item ? itemName(r.item) : '', ...Object.entries(r.rep ?? {}).map(([f, v]) => `${v > 0 ? '+' : ''}${v} ${FACTION_BY_ID[f]?.short ?? f}`)].filter(Boolean).join(', ') : undefined;
      return { id: q.id, title: q.title, kind: q.kind, status: q.status, desc: q.desc, steps, giver: q.giver, reward, tracked: this.tracked === q.id };
    }).sort((a, b) => (a.kind === 'main' ? -1 : 0) - (b.kind === 'main' ? -1 : 0));
  }

  /** The quest the compass and the HUD follow: the tracked one, else the first active. */
  private followed(): Quest | null {
    const t = this.tracked ? this.get(this.tracked) : undefined;
    return (t?.status === 'active' ? t : this.active()[0]) ?? null;
  }

  /**
   * Where the compass points: the followed quest's current objective, on the
   * map you are on. Every step without a map of its own lies on the surface,
   * so underground the compass rests (it used to point at the surface spot's
   * coordinates on the dungeon floor).
   */
  private compass(): CompassPoint | null {
    const q = this.followed();
    if (!q) return null;
    const s = this.step(q);
    if (!s) return null;
    const g = this.g;
    if ((s.mapId ?? 'overworld') !== g.mapId) return null;
    // An escort: the compass follows the caravan.
    if (s.kind === 'escort') {
      const c = s.caravanId !== undefined ? caravanSystem()?.caravans.find((x) => x.id === s.caravanId) : undefined;
      return c ? { ...caravanSystem()!.where(c), kind: 'npc' } : null;
    }
    // A named foe's bounty: the hunters' lodge keeps word of where it walks.
    if (s.kind === 'named') {
      const f = s.namedId !== undefined ? namedSystem()?.get(s.namedId) : undefined;
      return f && !f.dead ? { x: f.x, y: f.y, kind: 'npc' } : null;
    }
    // Vey's belongings: the Shardseeker lies in her camp (it is placed when you come near).
    if (s.kind === 'collect' && s.item === 'shardseeker') {
      const d = g.drops.find((x) => !x.dead && x.item?.base === 'shardseeker');
      if (d) return { x: d.x, y: d.y, kind: 'item' };
      const mk = this.markerAt('watchtower_vey', 'quest');
      if (mk) return { ...mk, kind: 'item' };
    }
    // Writing the story asks for is read where it lies (Vey's journal in her camp).
    if (s.kind === 'read' && s.lore) {
      const at = this.loreSpot(s.lore);
      if (at) return { ...at, kind: 'item' };
    }
    if (s.x !== undefined && s.y !== undefined) return { x: s.x, y: s.y, kind: 'place' };
    if (s.poiId !== undefined) {
      const p = g.world.macro.pois[s.poiId];
      return { x: p.x * TILE + 8, y: p.y * TILE + 8, kind: 'place' };
    }
    if (s.settlementId !== undefined) {
      const st = g.world.macro.settlements[s.settlementId];
      const npc = g.actors.find((a) => !a.dead && a.npc && this.npcMatches(a, s));
      return npc ? { x: npc.x, y: npc.y, kind: 'npc' } : { x: st.x * TILE + 8, y: st.y * TILE + 8, kind: 'place' };
    }
    if (s.regionId !== undefined && s.kind === 'beacon') {
      const bp = g.world.macro.pois.find((p) => p.kind === 'beacon' && p.regionId === s.regionId);
      if (bp) return { x: bp.x * TILE + 8, y: bp.y * TILE + 8, kind: 'place' };
    }
    if (s.kind === 'collect' && s.item === 'sunshard') {
      const next = this.nextReliquary();
      if (next) return { x: next.x * TILE + 8, y: next.y * TILE + 8, kind: 'place' };
    }
    return null;
  }

  /** A marker of the first place of a kind (world pixels, centre of its tile). */
  private markerAt(kind: string, type: string): { x: number; y: number } | null {
    const poi = this.g.world.macro.pois.find((p) => p.kind === kind);
    const mk = poi ? this.g.world.index.pois[poi.id]?.markers.find((m) => m.type === type) : undefined;
    return mk ? { x: mk.x * TILE + 8, y: mk.y * TILE + 8 } : null;
  }

  private loreSpots = new Map<string, { x: number; y: number } | null>();
  /** Where a piece of lore placed by the world (a lore marker) can be read. */
  private loreSpot(id: string): { x: number; y: number } | null {
    if (this.loreSpots.has(id)) return this.loreSpots.get(id)!;
    let at: { x: number; y: number } | null = null;
    for (const info of this.g.world.index.pois) {
      const mk = info.markers.find((m) => m.type === 'lore' && (m.data as Record<string, unknown> | undefined)?.lore === id);
      if (mk) { at = { x: mk.x * TILE + 8, y: mk.y * TILE + 8 }; break; }
    }
    this.loreSpots.set(id, at);
    return at;
  }

  /** The followed quest's current step for the HUD: its words, where it is, and how dangerous it is there. */
  private objective(): ObjectiveView | null {
    const q = this.followed();
    const s = q ? this.step(q) : null;
    if (!q || !s) return null;
    return { questId: q.id, title: q.title, kind: q.kind, text: this.stepText(q, s, q.step), target: this.compass(), level: this.stepLevel(s) };
  }

  /**
   * The level of what a step leads you to: a foe's own level, else the place's
   * or the region's. Errands in settlements have none (they are safe ground).
   */
  stepLevel(s: QuestStep): number | null {
    const g = this.g;
    const m = g.world.macro;
    if (s.kind === 'named') return (s.namedId !== undefined ? namedSystem()?.get(s.namedId)?.level : undefined) ?? null;
    if (s.kind === 'bounty' && s.bounty) return s.bounty.level;
    if (s.kind === 'talk' || s.kind === 'deliver' || s.kind === 'escort') return null;
    if (s.poiId !== undefined) return m.pois[s.poiId] ? placeLevel(g, m.pois[s.poiId]) : null;
    if (s.regionId !== undefined) return m.regions[s.regionId]?.level ?? null;
    if (s.kind === 'collect' && s.item === 'sunshard') { const r = this.nextReliquary(); return r ? placeLevel(g, r) : null; }
    // A letter goes to a settlement; the road there is what it is.
    if (s.x !== undefined && s.y !== undefined && s.settlementId === undefined) return g.regionAt(s.x, s.y)?.level ?? null;
    return null;
  }

  // ---------------------------------------------------------------- main story
  private home(): SettlementPlan {
    const m = this.g.world.macro;
    return m.settlements.find((s) => s.isStart) ?? m.settlements[0];
  }

  private nextReliquary(): PoiPlan | null {
    const g = this.g;
    const home = this.home();
    // The Shardseeker leads to the least dangerous reliquary first.
    const rel = g.world.macro.pois.filter((p) => p.kind === 'reliquary' && !g.ps.flags['shard_' + p.tag]);
    rel.sort((a, b) => a.level - b.level || Math.hypot(a.x - home.x, a.y - home.y) - Math.hypot(b.x - home.x, b.y - home.y));
    return rel[0] ?? null;
  }

  mainQuest(id: string): Quest | null {
    const g = this.g;
    const m = g.world.macro;
    const home = this.home();
    const warden = npcSystem()?.wardenName(home) ?? 'the hearth-warden';
    const base = { kind: 'main' as const, step: 0, progress: 0, status: 'active' as const, started: g.time.hours };
    switch (id) {
      case 'mq_vey': {
        const tower = m.pois.find((p) => p.kind === 'watchtower_vey');
        if (!tower) return null;
        const dir = compassDir(tower.x - home.x, tower.y - home.y);
        return {
          ...base, id, title: 'The Missing Scholar', giver: `${warden}, ${home.name}`,
          desc: `The scholar Maren Vey went into the Weald a month ago looking for something under the old Dominion watchtower ${dir} of ${home.name}. She has not come back.`,
          steps: [
            // The warden keeps a hall in the village (not the hearth itself); the compass finds them there.
            { kind: 'talk', text: `Speak with ${warden}, the hearth-warden of ${home.name}`, npcRole: 'elder', settlementId: home.id, ask: 'You sent for me, warden?',
              reply: `"Maren Vey came through here a month ago with a compass that would not sit still. She went ${dir} to the old watchtower and she has not come back.\n\nThe Collegium will not send anyone. They never do. You have a lantern and, forgive me, nothing to lose. Find her — or find what happened to her."` },
            { kind: 'reach', text: `Find Maren Vey's camp at the old watchtower ${dir} of ${home.name}`, x: tower.x * TILE + 8, y: tower.y * TILE + 8, r: 7 * TILE, poiId: tower.id },
            { kind: 'collect', text: 'Search the camp for Vey\'s belongings', item: 'shardseeker', qty: 1 },
            { kind: 'read', text: 'Read Maren Vey\'s journal', lore: 'vey_journal_1' },
            { kind: 'talk', text: `Return to ${warden} in ${home.name}`, npcRole: 'elder', settlementId: home.id, ask: 'I found Vey\'s camp. She was not there.',
              reply: `${warden} reads the journal by the fire for a long time.\n\n"Pieces of the sun. Locked away by the Dominion, and she went looking for them." A long breath. "If the Choir learns of this — or the Pale Court — they will burn the realm down to find them.\n\nThat compass likes you. Follow it. Find the reliquaries before anyone else does, and find Vey if you can. ${home.name} will remember it.\n\nBut not as you are. Whatever the Dominion set to guard them will not care how far you walked. The board by the hearth has work that pays, and the Weald will harden you if it does not kill you first."` },
          ],
          reward: { xp: 150, silver: 60, rep: { hearthward: 5 } },
          next: 'mq_reliquary',
        };
      }
      case 'mq_reliquary': {
        const rel = this.nextReliquary();
        if (!rel) return null;
        return {
          ...base, id, title: 'Pieces of the Sun', giver: `${warden}, ${home.name}`,
          desc: 'The Shardseeker\'s needle has settled. Somewhere it points, the Auric Dominion sealed a piece of the broken sun inside a reliquary — and set something to guard it.',
          steps: [
            { kind: 'discover', text: `Follow the Shardseeker to the ${rel.name}`, poiId: rel.id },
            { kind: 'flag', text: `Descend into the ${rel.name} and claim its Sunshard`, flag: 'shard_' + rel.tag, poiId: rel.id },
          ],
          reward: { xp: 400, silver: 150, rep: { hearthward: 5 } },
          next: 'mq_shards',
        };
      }
      case 'mq_shards':
        return {
          ...base, id, title: 'The Scattered Sun', giver: 'The Shardseeker',
          desc: 'Four reliquaries, four pieces of the sun. The compass will not rest until it has found them all. The Pale Court and the Choir are said to be looking too.',
          steps: [{ kind: 'collect', text: 'Recover the remaining Sunshards from their reliquaries', item: 'sunshard', qty: 4 }],
          reward: { xp: 1200, silver: 400 },
          next: 'mq_observatory',
        };
      case 'mq_observatory': {
        const obs = m.pois.find((p) => p.kind === 'observatory');
        if (!obs) return null;
        return {
          ...base, id, title: 'The Hollow Observatory', giver: 'Maren Vey\'s journal',
          desc: 'Vey\'s trail leads into the Gloamreach, to an Auric observatory still tracking a sun that broke six hundred years ago.',
          steps: [
            { kind: 'discover', text: `Reach the Hollow Observatory in the Gloamreach`, poiId: obs.id },
            { kind: 'flag', text: 'Learn what the observatory\'s keepers knew', flag: 'observatory_done', poiId: obs.id },
          ],
          reward: { xp: 1500, silver: 300 },
          next: 'mq_solmara',
        };
      }
      case 'mq_solmara': {
        const sol = m.pois.find((p) => p.kind === 'solmara');
        if (!sol) return null;
        return {
          ...base, id, title: 'The Heartpyre', giver: 'Maren Vey\'s last page',
          desc: 'Everything leads back to Solmara and the furnace beneath it. Whatever happens to the sun now, it happens there.',
          steps: [
            { kind: 'discover', text: 'Reach the ruins of Solmara', poiId: sol.id },
            { kind: 'flag', text: 'Descend to the Heartpyre and decide the fate of the sun', flag: 'ending', poiId: sol.id },
          ],
          reward: { xp: 3000 },
        };
      }
    }
    return null;
  }

  // ---------------------------------------------------------------- contracts
  board(settlementId: number): BoardState {
    const g = this.g;
    const epoch = Math.floor((g.time.day - 1) / 3);
    let b = this.boards[settlementId];
    if (!b || b.epoch !== epoch) {
      b = { epoch, offers: this.generateContracts(settlementId, epoch) };
      this.boards[settlementId] = b;
    }
    return b;
  }

  contractCount(): number {
    return this.active().filter((q) => q.kind === 'contract').length;
  }

  accept(settlementId: number, qid: string): string | null {
    const b = this.board(settlementId);
    const q = b.offers.find((x) => x.id === qid);
    if (!q) return 'That posting is gone.';
    if (this.contractCount() >= MAX_CONTRACTS) return `You can hold at most ${MAX_CONTRACTS} contracts.`;
    b.offers = b.offers.filter((x) => x !== q);
    const s0 = q.steps[0];
    if (s0.kind === 'escort' && s0.road !== undefined) {
      const c = caravanSystem()?.departFrom(settlementId, s0.road, q.id);
      if (!c) return 'The caravan has already gone.';
      s0.caravanId = c.id;
    }
    if (s0.kind === 'named' && s0.namedId !== undefined) {
      const f = namedSystem()?.get(s0.namedId);
      if (f) namedSystem()!.heardOf(f);
    }
    if (s0.kind === 'reach' && s0.item === 'sealedletter') {
      const letter = createSimple('sealedletter', 1, { title: `Letter for ${s0.text.replace(/^.*to /, '')}`, quest: q.id });
      addItem(this.g.ps, letter);
    }
    this.start(q);
    return null;
  }

  /** Deliver-type contracts are turned in at the board that posted them. */
  turnInAtBoard(settlementId: number): Quest[] {
    const done: Quest[] = [];
    for (const q of this.active()) {
      const s = this.step(q);
      if (!s || s.kind !== 'deliver' || q.board !== settlementId || s.npcRole) continue;
      if (countItem(this.g.ps, s.item!) < (s.qty ?? 1)) continue;
      removeItemById(this.g.ps, s.item!, s.qty ?? 1);
      this.advance(q);
      done.push(q);
    }
    return done;
  }

  private generateContracts(sid: number, epoch: number): Quest[] {
    const g = this.g;
    const m = g.world.macro;
    const s = m.settlements[sid];
    const reg = m.regions[s.regionId];
    const rng = new RNG(hash2(sid, epoch, m.seedNum ^ 0xc0a7));
    const L = Math.max(1, reg.level);
    const faction = s.faction;
    const out: Quest[] = [];
    const mk = (title: string, desc: string, steps: QuestStep[], mult: number, extra?: Partial<Quest>): Quest => ({
      id: `c${this.serial++}_${sid}`, title, kind: 'contract', giver: `${s.name} notice board`, desc, steps, step: 0, progress: 0, status: 'active',
      reward: {
        silver: Math.round((25 + L * 14) * mult * rng.range(0.85, 1.2)), xp: Math.round((40 + L * 22) * mult),
        rep: { [faction]: Math.max(2, Math.round(3 * mult)) },
        item: rng.chance(0.25 * mult) ? rollEquipment(rng, { ilvl: L + 1, rank: 'elite', lootRarity: 0, silverFind: 0 }, 'tempered') : undefined,
      },
      board: sid, faction, started: 0, ...extra,
    });
    const nearPois = m.pois
      .map((p) => ({ p, d: Math.hypot(p.x - s.x, p.y - s.y) }))
      .filter((x) => x.d > 20 && x.d < 170 && !x.p.hidden && x.p.kind !== 'beacon')
      .sort((a, b) => a.d - b.d);
    const hasEnemies = (p: PoiPlan) => g.world.index.pois[p.id]?.markers.some((mm) => mm.type === 'enemies' || mm.type === 'elite');
    // Bounty on a named champion.
    const bp = nearPois.filter((x) => hasEnemies(x.p) && !POI_BY_KEY[x.p.kind]?.dungeon);
    if (bp.length) {
      const { p, d } = rng.pick(bp.slice(0, 6));
      const fam = g.poiFamilyHint(p.kind);
      const leaders = (ELITE_LEADERS[fam] ?? ELITE_LEADERS.beast).filter((id) => CREATURE_BY_ID[id]);
      const defId = rng.pick(leaders);
      const name = eliteName(rng);
      out.push(mk(`Bounty: ${name}`, `"WANTED — ${name}, a ${CREATURE_BY_ID[defId].name.toLowerCase()} seen near ${p.name}, ${Math.max(1, Math.round(d / 48))} leagues ${compassDir(p.x - s.x, p.y - s.y)}. Payment on proof of death." The Hearthward seal is stamped at the bottom.`,
        [{ kind: 'bounty', text: `Slay ${name} near ${p.name}`, poiId: p.id, bounty: { defId, name, level: Math.max(placeLevel(g, p), L) + 1 } }], 1.6));
    }
    // Cull the local wildlife.
    const table = SPAWN_TABLES[BIOME_BY_ID[reg.biome].key];
    if (table) {
      const groups = table.day.concat(table.night).filter((gr) => (gr.minDanger ?? 0) <= reg.danger);
      const gr = rng.pick(groups);
      const defId = gr.members[0][0];
      const def = CREATURE_BY_ID[defId];
      if (def && def.aggro !== 'timid') {
        const count = rng.int(5, 8);
        out.push(mk(`Thin the ${plural(def.name)}`, `"${plural(def.name)} have grown bold around ${s.name}. Kill ${count} of them anywhere in ${reg.name} and the ${FACTION_BY_ID[faction]?.short ?? 'town'} will pay."`,
          [{ kind: 'kill', text: `Kill ${plural(def.name).toLowerCase()} in ${reg.name}`, defIds: [defId], regionId: reg.id, count }], 1));
      }
    }
    // Clear a nest of trouble.
    const cp = nearPois.filter((x) => hasEnemies(x.p) && !poiState(g, x.p.id).completed && !POI_BY_KEY[x.p.kind]?.dungeon && x.p.kind !== bp[0]?.p.kind);
    if (cp.length && rng.chance(0.8)) {
      const { p, d } = rng.pick(cp.slice(0, 5));
      out.push(mk(`Clear ${p.name}`, `"Whatever is holed up at ${p.name} (${Math.max(1, Math.round(d / 48))} leagues ${compassDir(p.x - s.x, p.y - s.y)}) has been preying on travellers. Clear it out."`,
        [{ kind: 'clear', text: `Clear out ${p.name}`, poiId: p.id }], 1.3));
    }
    // Gather herbs or materials.
    const herbs = BIOME_BY_ID[reg.biome].herbs.map((h) => OBJ_BY_ID[O[h.obj]]?.harvest?.item).filter((x): x is string => !!x && !!SIMPLE_BY_ID[x]);
    if (herbs.length && rng.chance(0.75)) {
      const item = rng.pick(herbs);
      const qty = rng.int(4, 7);
      const name = SIMPLE_BY_ID[item].name;
      out.push(mk(`Gather ${name}`, `"The healer needs ${qty} ${name.toLowerCase()} before the week is out. Bring them to this board."`,
        [{ kind: 'deliver', text: `Bring ${qty} ${name} to the ${s.name} notice board`, item, qty }], 0.7));
    }
    // Relight the region's beacon.
    if (!g.beaconLitIn(reg.id) && rng.chance(0.6)) {
      out.push(mk(`The Cold Beacon of ${reg.name}`, `"The old beacon above ${reg.name} has been dark for a hundred years. Light it — an emberstone will do it — and the Gloam will not come so close to our walls."`,
        [{ kind: 'beacon', text: `Rekindle the beacon of ${reg.name}`, regionId: reg.id }], 2.2));
    }
    // Carry a letter.
    const dests = m.settlements.filter((o) => o.id !== sid).map((o) => ({ o, d: Math.hypot(o.x - s.x, o.y - s.y) })).filter((x) => x.d > 50 && x.d < 260);
    if (dests.length && rng.chance(0.7)) {
      const { o, d } = rng.pick(dests);
      out.push(mk(`A Letter for ${o.name}`, `"Sealed post for ${o.name}, ${Math.max(1, Math.round(d / 48))} leagues ${compassDir(o.x - s.x, o.y - s.y)}. Deliver it by hand. Do not open it."`,
        [{ kind: 'reach', text: `Carry the sealed letter to ${o.name}`, x: o.x * TILE + 8, y: o.y * TILE + 8, r: (o.radius + 2) * TILE, item: 'sealedletter', settlementId: o.id }], 0.6 + d / 300,
        { reward: undefined }));
      const q = out[out.length - 1];
      q.reward = { silver: Math.round(15 + d / 6), xp: Math.round(30 + d / 4), rep: { [o.faction]: 2, [faction]: 2 } };
    }
    // The Guild wants a caravan escorted to the next settlement down a road.
    const routes = caravanSystem()?.roadsFrom(sid).filter((r) => r.len >= 40 && r.len <= 260) ?? [];
    if (routes.length && rng.chance(0.6)) {
      const r = rng.pick(routes);
      const dest = m.settlements[r.to];
      if (dest) {
        const esc = mk('Escort to ' + dest.name, '"A Cinder Guild caravan leaves for ' + dest.name + ' as soon as someone takes this. The Ashrunners know the road as well as we do. See it there in one piece, and walk in beside it."',
          [{ kind: 'escort', text: 'See the Guild caravan safely to ' + dest.name, road: r.road }], 2 + r.len / 200);
        // It is the Guild's caravan: the Guild's thanks, and a little from the town.
        if (esc.reward) esc.reward.rep = { guild: 6, ...(faction !== 'guild' ? { [faction]: 2 } : {}) };
        out.push(esc);
      }
    }
    rng.shuffle(out);
    // A named foe walking this region or the next is always worth a posting, at the top.
    const ns = namedSystem();
    const nf = ns ? [reg.id, ...reg.neighbors].flatMap((r) => ns.inRegion(r)) : [];
    if (nf.length) {
      const f = rng.pick(nf);
      const where = m.regions[f.regionId]?.name ?? 'the wilds';
      const what = CREATURE_BY_ID[f.defId]?.name.toLowerCase() ?? 'beast';
      out.unshift(mk(`Bounty: ${f.name}`, `"WANTED — ${f.name}, ${f.epithet}: a ${what} that walks ${where}. ${f.victories ? 'It has killed before and it will again. ' : ''}The hunters' lodge keeps word of where it goes. Payment on proof of death."`,
        [{ kind: 'named', text: `Hunt down ${f.name} in ${where}`, namedId: f.id }], 2.4));
    }
    return out.slice(0, 4);
  }
}

function compassDir(dx: number, dy: number): string {
  const names = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
  return names[((Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) % 8) + 8) % 8];
}

function plural(name: string): string {
  if (/wolf$/i.test(name)) return name.replace(/wolf$/i, 'wolves');
  if (/(s|x|ch|sh)$/i.test(name)) return name + 'es';
  if (/[^aeiou]y$/i.test(name)) return name.slice(0, -1) + 'ies';
  return name + 's';
}

let questRef: QuestSystem | null = null;
export function questSystem(): QuestSystem | null {
  return questRef;
}

export function installQuests(g: Game): QuestSystem {
  const q = new QuestSystem(g);
  q.install();
  questRef = q;
  return q;
}
