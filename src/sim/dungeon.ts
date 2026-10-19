import { dist } from '../core/math';
import { RNG, hash2 } from '../core/rng';
import { BOSSES } from '../data/bosses';
import { DUNGEON_THEMES } from '../data/dungeons';
import { DungeonKind, POI_BY_KEY } from '../data/pois';
import { O } from '../world/defs';
import { DungeonPlan, generateDungeon } from '../world/dungeongen';
import { PoiPlan } from '../world/macro';
import { TILE, TileChange } from '../world/tilemap';
import type { Actor } from './actor';
import { GroundItem, SavedDrop, restoreDrops, saveDrops, spawnDrop } from './drops';
import type { Game } from './game';
import { createSimple } from './items';
import { npcSystem } from './npcs';
import { countItem } from './player';
import { spawnProjectile } from './projectiles';
import { placeLevel, poiState, spawnGroup } from './spawner';
import { addSurface } from './surfaces';
import { openSpotNear } from './physics';
import { showText } from './lore';

/**
 * Instanced dungeons. Each dungeon POI has one or more generated floors; the
 * generator is deterministic from the POI seed, so only deltas (opened chests,
 * lit braziers, broken walls), killed encounters and explored tiles are saved.
 */
interface FloorSave {
  changes: [number, TileChange][];
  objState: [number, number][];
  killed: number[];
  seen?: string;
}

interface DungeonSave {
  floors: Record<number, FloorSave>;
  bossDead?: boolean;
}

interface Current {
  poiId: number;
  floor: number;
  kind: DungeonKind;
  plan: DungeonPlan;
}

const SHARD_NAMES: Record<string, string> = { dawn: 'Dawn', tides: 'Tides', rime: 'Rime', embers: 'Embers' };
const STORY_LORE: Record<string, string> = {
  'reliquary:dawn': 'vey_journal_2', 'reliquary:tides': 'vey_reliq_tides', 'reliquary:rime': 'vey_reliq_rime', 'reliquary:embers': 'vey_reliq_embers',
  'observatory:main': 'vey_journal_3', 'solmara:main': 'vey_journal_4',
};

function rle(a: Uint8Array): string {
  const out: number[] = [];
  let i = 0;
  while (i < a.length) {
    const v = a[i];
    let n = 1;
    while (i + n < a.length && a[i + n] === v && n < 65535) n++;
    out.push(v, n);
    i += n;
  }
  return out.join(',');
}

function unrle(s: string | undefined, len: number): Uint8Array {
  const a = new Uint8Array(len);
  if (!s) return a;
  const parts = s.split(',').map(Number);
  let i = 0;
  for (let k = 0; k + 1 < parts.length; k += 2) {
    a.fill(parts[k], i, Math.min(len, i + parts[k + 1]));
    i += parts[k + 1];
  }
  return a;
}

export class DungeonSystem {
  state: Record<number, DungeonSave> = {};
  /** Where to put the player back in the overworld. */
  ret: { x: number; y: number } | null = null;
  cur: Current | null = null;
  private cache = new Map<string, DungeonPlan>();
  private drops = new Map<string, GroundItem[]>();
  private seenT = 0;
  private trapHit = new Map<string, number>();
  private dartT = new Map<number, number>();
  private introduced = false;
  private bossId = 0;

  constructor(readonly g: Game) {}

  install(): void {
    const g = this.g;
    g.onEnter = (tx, ty) => this.onEnter(tx, ty);
    g.onExit = () => this.onExit();
    g.changeMapTo = (mapId) => this.changeMapTo(mapId);
    g.saveDungeons = () => {
      this.snapshot();
      // Loot left on the ground, per map (the current map's lives in g.drops).
      const ground: Record<string, SavedDrop[]> = {};
      for (const [mapId, list] of this.drops) if (mapId !== g.mapId) ground[mapId] = saveDrops(list);
      ground[g.mapId] = saveDrops(g.drops);
      for (const k of Object.keys(ground)) if (!ground[k].length) delete ground[k];
      return { state: this.state, ret: this.ret, ground };
    };
    g.loadDungeons = (d) => {
      const o = d as { state?: Record<number, DungeonSave>; ret?: { x: number; y: number } | null; ground?: Record<string, SavedDrop[]> };
      this.state = o.state ?? {};
      this.ret = o.ret ?? null;
      this.cache.clear();
      this.drops.clear();
      for (const [mapId, list] of Object.entries(o.ground ?? {})) this.drops.set(mapId, restoreDrops(list));
      // A loaded game starts in the overworld; a dungeon save moves there afterwards (changeMapTo).
      g.drops = this.drops.get('overworld') ?? [];
    };
    const prevTick = g.onTick;
    g.onTick = (dt) => { if (prevTick) prevTick(dt); this.tick(dt); };
    const prevKill = g.onKill;
    g.onKill = (a) => { prevKill(a); this.onKill(a); };
    g.events.on('death', (d) => this.onDeath(d.actor));
    const prevLever = g.onLever;
    g.onLever = (tx, ty) => { if (!this.onLever(tx, ty) && prevLever) prevLever(tx, ty); };
    const prevGate = g.onGate;
    g.onGate = (tx, ty) => { if (!this.onGate(tx, ty) && prevGate) prevGate(tx, ty); };
    const prevBrazier = g.onBrazier;
    g.onBrazier = (tx, ty) => { if (!this.onBrazier(tx, ty) && prevBrazier) prevBrazier(tx, ty); };
    const prevChest = g.onChest;
    g.onChest = (tx, ty) => { if (prevChest) prevChest(tx, ty); this.onChest(tx, ty); };
    const prevLore = g.loreForTile;
    g.loreForTile = (tx, ty) => this.loreAt(tx, ty) ?? (prevLore ? prevLore(tx, ty) : null);
  }

  // ---------------------------------------------------------------- entering and leaving
  kindOf(poi: PoiPlan): DungeonKind | null {
    return POI_BY_KEY[poi.kind]?.dungeon ?? (poi.kind === 'graveyard' ? 'barrow' : null);
  }

  /**
   * Encounter level of a floor. Solmara is the finale: never easier than the
   * Observatory. A dungeon in the starting country starts at most at its level.
   */
  levelOf(poi: PoiPlan, floor: number): number {
    let base = placeLevel(this.g, poi);
    if (poi.kind === 'solmara') {
      const obs = this.g.world.macro.pois.find((p) => p.kind === 'observatory');
      if (obs) base = Math.max(base, obs.level + 1);
    }
    return Math.max(1, Math.min(42, base + floor - 1));
  }

  floorsOf(poi: PoiPlan): number {
    const k = this.kindOf(poi);
    if (!k) return 1;
    return poi.kind === 'graveyard' ? 1 : DUNGEON_THEMES[k].floors;
  }

  private onEnter(tx: number, ty: number): void {
    const g = this.g;
    if (g.inDungeon && this.cur) {
      if (this.cur.floor < this.floorsOf(g.world.macro.pois[this.cur.poiId])) this.enterFloor(this.cur.poiId, this.cur.floor + 1, 'top');
      return;
    }
    const info = g.world.index.pois.find((p) => tx >= p.x0 && tx <= p.x1 && ty >= p.y0 && ty <= p.y1 && this.kindOf(g.world.macro.pois[p.id]));
    if (!info) {
      g.events.emit('log', { text: 'The way down is choked with rubble.', kind: 'info' });
      return;
    }
    this.enterFloor(info.id, 1, 'top');
  }

  private onExit(): void {
    if (!this.cur) return;
    if (this.cur.floor > 1) this.enterFloor(this.cur.poiId, this.cur.floor - 1, 'stairs');
    else this.toOverworld(true);
  }

  private changeMapTo(mapId: string): void {
    if (mapId === this.g.mapId) return;
    if (mapId === 'overworld') { this.toOverworld(false); return; }
    const [, poi, floor] = mapId.split(':');
    if (poi === undefined || floor === undefined) return;
    this.enterFloor(Number(poi), Number(floor), null);
  }

  /** Persist the current floor's deltas, kills and exploration. */
  snapshot(): void {
    const c = this.cur;
    if (!c) return;
    const g = this.g;
    const ds = (this.state[c.poiId] ??= { floors: {} });
    const prev = ds.floors[c.floor];
    ds.floors[c.floor] = {
      changes: [...c.plan.map.changes.entries()],
      objState: [...c.plan.map.objState.entries()],
      killed: prev?.killed ?? [],
      seen: g.dungeonSeen ? rle(g.dungeonSeen) : prev?.seen,
    };
  }

  private plan(poiId: number, floor: number): DungeonPlan {
    const mapId = `dun:${poiId}:${floor}`;
    let plan = this.cache.get(mapId);
    if (plan) return plan;
    const poi = this.g.world.macro.pois[poiId];
    const kind = this.kindOf(poi)!;
    const floors = this.floorsOf(poi);
    plan = generateDungeon(kind, poi.seed, floor, floors);
    // Story journals sit in the goal room of the story floor (before saved deltas apply).
    const prop = this.storyProp(kind, poi, floor, floors, plan);
    if (prop) plan.map.setObj(prop.x, prop.y, O.note, 0);
    const fs = this.state[poiId]?.floors[floor];
    if (fs) {
      plan.map.applyChanges(fs.changes);
      for (const [i, v] of fs.objState) plan.map.objState.set(i, v);
    }
    // A fight interrupted by saving leaves arena gates shut; reopen the ones that were open.
    for (const gate of plan.gates) {
      if (gate.room === plan.bossRoom && (gate.lock === 'arena' || this.g.ps.flags[`gate_dun:${poiId}:${floor}_${gate.x}_${gate.y}`])) plan.map.objState.set(gate.y * plan.map.w + gate.x, 1);
    }
    plan.map.recording = true;
    this.cache.set(mapId, plan);
    return plan;
  }

  private storyProp(kind: DungeonKind, poi: PoiPlan, floor: number, floors: number, plan: DungeonPlan): { x: number; y: number } | null {
    const story = STORY_LORE[`${kind}:${poi.tag ?? ''}`];
    if (!story || floor !== (kind === 'solmara' ? 1 : floors)) return null;
    return plan.props.find((p) => p.kind === 'journal') ?? null;
  }

  private resetActors(): void {
    const g = this.g;
    g.actors = g.actors.filter((a) => a.isPlayer);
    g.projectiles = [];
    g.areas = [];
    g.surfaces.clear();
    g.channel = null;
    g.events.emit('channel', null);
    npcSystem()?.reset();
    for (const st of g.poiStates.values()) st.active = false;
  }

  enterFloor(poiId: number, floor: number, arrive: 'top' | 'stairs' | null): void {
    const g = this.g;
    const poi = g.world.macro.pois[poiId];
    const kind = this.kindOf(poi);
    if (!kind) return;
    this.snapshot();
    // Trap timers are per floor (they were keyed by trap index and leaked across floors).
    this.trapHit.clear();
    this.dartT.clear();
    this.drops.set(g.mapId, g.drops);
    if (!g.inDungeon && arrive !== null) this.ret = { x: g.player.x, y: g.player.y + 10 };
    const plan = this.plan(poiId, floor);
    const theme = DUNGEON_THEMES[kind];
    const floors = this.floorsOf(poi);
    this.resetActors();
    const mapId = `dun:${poiId}:${floor}`;
    g.map = plan.map;
    g.mapId = mapId;
    g.inDungeon = true;
    g.dungeonLevel = this.levelOf(poi, floor);
    g.dungeonName = floors > 1 ? `${poi.name} — ${theme.floorNames[floor - 1] ?? `Level ${floor}`}` : poi.name;
    g.dungeonSeen = unrle(this.state[poiId]?.floors[floor]?.seen, plan.map.w * plan.map.h);
    g.drops = this.drops.get(mapId) ?? [];
    this.cur = { poiId, floor, kind, plan };
    this.introduced = false;
    this.bossId = 0;
    const p = g.player;
    if (arrive === 'top') { p.x = plan.arrive.x * TILE + 8; p.y = plan.arrive.y * TILE + 8; p.facing = Math.PI / 2; }
    else if (arrive === 'stairs' && plan.stairsDown) { p.x = plan.stairsDown.x * TILE + 8; p.y = (plan.stairsDown.y + 2) * TILE + 8; p.facing = Math.PI / 2; }
    p.vx = p.vy = 0;
    this.spawnFloor();
    g.flow.gx = -999;
    g.events.emit('mapchange', { mapId });
    if (arrive !== null) {
      g.events.emit('notify', { title: g.dungeonName, text: floor === 1 ? POI_BY_KEY[poi.kind]?.desc ?? '' : 'Deeper.', kind: 'region' });
      g.events.emit('sound', { id: 'crumble', vol: 0.6 });
      g.recordDeed('delve', 1);
      if (!g.ps.flags[`delved_${poiId}_${floor}`]) {
        g.ps.flags[`delved_${poiId}_${floor}`] = true;
        g.grantXp(20 + g.dungeonLevel * 6, p.x, p.y - 20);
      }
    }
  }

  toOverworld(place: boolean): void {
    const g = this.g;
    this.snapshot();
    this.drops.set(g.mapId, g.drops);
    this.resetActors();
    g.map = g.world.overworld;
    g.mapId = 'overworld';
    g.inDungeon = false;
    g.dungeonLevel = 0;
    g.dungeonName = null;
    g.dungeonSeen = null;
    g.drops = this.drops.get('overworld') ?? [];
    this.cur = null;
    if (place && this.ret) {
      g.player.x = this.ret.x;
      g.player.y = this.ret.y;
    }
    g.flow.gx = -999;
    g.events.emit('mapchange', { mapId: 'overworld' });
  }

  // ---------------------------------------------------------------- population
  private killedOf(): number[] {
    const c = this.cur!;
    const ds = (this.state[c.poiId] ??= { floors: {} });
    const fs = (ds.floors[c.floor] ??= { changes: [], objState: [], killed: [] });
    return fs.killed;
  }

  private spawnFloor(): void {
    const g = this.g;
    const c = this.cur!;
    const theme = DUNGEON_THEMES[c.kind];
    const poi = g.world.macro.pois[c.poiId];
    const danger = g.world.macro.regions[poi.regionId]?.danger ?? 1;
    const killed = new Set(this.killedOf());
    const L = g.dungeonLevel;
    c.plan.markers.forEach((m, mi) => {
      if (killed.has(mi)) return;
      const key = `dun:${c.poiId}:${c.floor}:${mi}`;
      const x = m.x * TILE + 8, y = m.y * TILE + 8;
      const rng = new RNG(hash2(c.poiId * 31 + c.floor, mi, g.world.macro.seedNum));
      if (m.type === 'enemies') {
        const pool = theme.groups.filter((gr) => (gr.minDanger ?? 0) <= danger + c.floor);
        const group = rng.weighted(pool, (gr) => gr.weight);
        if (group) spawnGroup(g, group, x, y, L, key, { elite: rng.chance(0.06), rng });
      } else if (m.type === 'elite') {
        const id = rng.pick(theme.elites);
        const at = openSpotNear(g.map, x, y) ?? { x, y };
        g.spawnCreature(id, at.x, at.y, L + 1, { rank: rng.chance(0.25) ? 'champion' : 'elite', spawnKey: key });
      } else if (m.type === 'boss') {
        if (this.state[c.poiId]?.bossDead) return;
        this.spawnBoss(x, y, key);
      }
    });
  }

  private spawnBoss(x: number, y: number, key: string): void {
    const g = this.g;
    const c = this.cur!;
    const bd = BOSSES[c.kind];
    if (!bd) return;
    const poi = g.world.macro.pois[c.poiId];
    const name = c.kind === 'reliquary' && poi.tag ? `Keeper of ${SHARD_NAMES[poi.tag] ?? poi.tag}` : undefined;
    const a = g.spawnCreature(bd.creature, x, y, g.dungeonLevel + 1, { rank: 'boss', spawnKey: key, name });
    a.title = bd.title;
    a.homeX = x;
    a.homeY = y;
    a.data.boss = c.kind;
    a.data.phase = 0;
    a.data.relicSource = 'boss:' + c.kind;
    this.bossId = a.id;
  }

  private onKill(a: Actor): void {
    const c = this.cur;
    if (!c || !a.spawnKey.startsWith(`dun:${c.poiId}:${c.floor}:`)) return;
    if (a.data.boss) this.bossDefeated(a);
  }

  /** Any death (including summons and kills by allies) can clear a marker. */
  private onDeath(a: Actor): void {
    const c = this.cur;
    if (!c || a.isPlayer || !a.spawnKey.startsWith(`dun:${c.poiId}:${c.floor}:`)) return;
    const tail = a.spawnKey.split(':')[3];
    const mi = Number(tail);
    if (!Number.isFinite(mi)) return;
    if (this.g.actors.some((o) => o !== a && !o.dead && o.spawnKey === a.spawnKey)) return;
    const killed = this.killedOf();
    if (!killed.includes(mi)) killed.push(mi);
  }

  private bossDefeated(a: Actor): void {
    const g = this.g;
    const c = this.cur!;
    const poi = g.world.macro.pois[c.poiId];
    (this.state[c.poiId] ??= { floors: {} }).bossDead = true;
    const killed = this.killedOf();
    const mi = c.plan.markers.findIndex((m) => m.type === 'boss');
    if (mi >= 0 && !killed.includes(mi)) killed.push(mi);
    this.setArena(true);
    g.ps.stats.bosses++;
    g.ps.flags['cleared_' + c.poiId] = true;
    g.recordDeed('boss', 1);
    const st = poiState(g, c.poiId);
    if (!st.completed) {
      st.completed = true;
      g.onPoiCleared(poi);
    }
    g.events.emit('shake', { amount: 6 });
    g.events.emit('flash', { color: BOSSES[c.kind]?.color ?? 0xffffff, alpha: 0.35 });
    // Story rewards.
    if (c.kind === 'reliquary' && poi.tag) {
      const shard = createSimple('sunshard', 1, { title: `Sunshard of ${SHARD_NAMES[poi.tag] ?? poi.tag}`, tag: poi.tag });
      const d = spawnDrop(g, a.x, a.y, shard);
      d.vx = d.vy = 0;
      g.events.emit('log', { text: 'Where the Keeper fell, something burns brighter than any fire.', kind: 'quest' });
    }
    if (c.kind === 'solmara') {
      const tx = Math.floor(a.x / TILE), ty = Math.floor(a.y / TILE);
      const spot = g.findFreeTileNear(tx, ty) ?? [tx, ty];
      g.map.setObj(spot[0], spot[1], O.heartpyre, 0);
      g.events.emit('notify', { title: 'The Heartpyre', text: 'The echo is gone. The fire it guarded is waiting for you.', kind: 'quest' });
    }
  }

  // ---------------------------------------------------------------- per-tick
  private tick(dt: number): void {
    const g = this.g;
    const c = this.cur;
    if (!c || !g.inDungeon) return;
    this.seenT -= dt;
    if (this.seenT <= 0) {
      this.seenT = 0.2;
      this.markSeen();
    }
    this.updateTraps(dt);
    this.updateBoss();
  }

  private markSeen(): void {
    const g = this.g;
    const seen = g.dungeonSeen;
    if (!seen) return;
    const map = g.map;
    const px = Math.floor(g.player.x / TILE), py = Math.floor(g.player.y / TILE);
    const R = Math.max(5, Math.round(g.player.derived.lightRadius) + 3);
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      if (dx * dx + dy * dy > R * R) continue;
      const x = px + dx, y = py + dy;
      if (!map.inBounds(x, y)) continue;
      const i = y * map.w + x;
      if (seen[i]) continue;
      if (map.lineOfSight(px, py, x, y)) seen[i] = 1;
    }
  }

  private updateTraps(dt: number): void {
    const g = this.g;
    const c = this.cur!;
    const p = g.player;
    const L = g.dungeonLevel;
    const t = g.simTime;
    for (let k = 0; k < c.plan.traps.length; k++) {
      const tr = c.plan.traps[k];
      const cx = tr.x * TILE + 8, cy = tr.y * TILE + 8;
      if (Math.abs(cx - p.x) > 260 || Math.abs(cy - p.y) > 200) continue;
      if (tr.kind === 'spikes' || tr.kind === 'firejet') {
        const period = tr.kind === 'spikes' ? 2.2 : 3.4;
        const on = tr.kind === 'spikes' ? 0.55 : 0.9;
        const ph = (t / period + tr.phase) % 1;
        const prevPh = ((t - dt) / period + tr.phase) % 1;
        const active = ph < on / period;
        if (active && prevPh > ph) {
          // Rising edge.
          g.events.emit('explosion', { x: cx, y: cy, radius: tr.kind === 'spikes' ? 5 : 9, element: tr.kind === 'spikes' ? 'physical' : 'fire' });
          if (dist(cx, cy, p.x, p.y) < 120) g.events.emit('sound', { id: tr.kind === 'spikes' ? 'block' : 'ignite', x: cx, y: cy, vol: 0.4 });
          if (tr.kind === 'firejet') addSurface(g, cx, cy, 'fire', 0.9, null, 4 + L * 1.5);
        }
        if (!active) continue;
        for (const a of g.actorsNear(cx, cy, 14)) {
          if (a.dead || a.tags.has('flying')) continue;
          if (Math.floor(a.x / TILE) !== tr.x || Math.floor(a.y / TILE) !== tr.y) continue;
          const key = `${k}:${a.id}`;
          const last = this.trapHit.get(key) ?? -99;
          if (t - last < period * 0.8) continue;
          this.trapHit.set(key, t);
          if (tr.kind === 'spikes') g.dealDirect(null, a, { dmg: { physical: 7 + L * 3 }, kind: 'trap', crit: false, canBlock: false, statuses: [{ id: 'bleeding', chance: 0.4, power: 2 + L }] });
        }
      } else if (tr.kind === 'dartwall') {
        const cd = (this.dartT.get(k) ?? 0) - dt;
        this.dartT.set(k, cd);
        if (cd > 0 || p.dead) continue;
        const dx = Math.cos(tr.dir), dy = Math.sin(tr.dir);
        const rx = p.x - cx, ry = p.y - cy;
        const along = rx * dx + ry * dy;
        const across = Math.abs(rx * -dy + ry * dx);
        if (along < 0 || along > 6 * TILE || across > 10) continue;
        this.dartT.set(k, 1.8);
        spawnProjectile(g, null, {
          x: cx - dx * 6, y: cy - dy * 6 - 4, vx: dx * 240, vy: dy * 240, sprite: 'arrow', life: 1.2,
          hit: { dmg: { physical: 6 + L * 2.5 }, kind: 'trap', crit: false, canBlock: true, statuses: [{ id: 'poisoned', chance: 0.35, power: 2 + L }] },
        });
        g.events.emit('sound', { id: 'crossbow', x: cx, y: cy, vol: 0.6 });
      }
    }
  }

  private bossRoomContains(x: number, y: number): boolean {
    const c = this.cur!;
    const r = c.plan.rooms[c.plan.bossRoom];
    if (!r) return false;
    const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
    return tx >= r.x && tx < r.x + r.w && ty >= r.y && ty < r.y + r.h;
  }

  /** Close the open gates of the boss room (false) or reopen them (true). */
  private setArena(open: boolean): void {
    const g = this.g;
    const c = this.cur!;
    for (const gate of c.plan.gates) {
      if (gate.room !== c.plan.bossRoom) continue;
      const flag = this.gateFlag(gate.x, gate.y);
      if (open) {
        if (gate.lock === 'arena' || g.ps.flags[flag]) g.map.setState(gate.x, gate.y, 1);
        continue;
      }
      const pt = Math.floor(g.player.y / TILE) * g.map.w + Math.floor(g.player.x / TILE);
      if (pt === gate.y * g.map.w + gate.x || g.map.getState(gate.x, gate.y) !== 1) continue;
      // Remember that this gate was open so it reopens after the fight (and after a reload).
      g.ps.flags[flag] = true;
      g.map.setState(gate.x, gate.y, 0);
    }
  }

  private updateBoss(): void {
    const g = this.g;
    const c = this.cur!;
    if (!c.plan.boss || this.state[c.poiId]?.bossDead) return;
    const boss = this.bossId ? g.actorById(this.bossId) : null;
    if (!boss || boss.dead) return;
    const bd = BOSSES[c.kind];
    const p = g.player;
    if (!this.introduced && !p.dead && this.bossRoomContains(p.x, p.y) && dist(p.x, p.y, boss.x, boss.y) < 200) {
      this.introduced = true;
      boss.targetId = p.id;
      boss.data.provoked = true;
      this.setArena(false);
      g.events.emit('notify', { title: boss.name, text: bd?.title, kind: 'warning' });
      if (bd) g.events.emit('log', { text: bd.intro, kind: 'combat' });
      g.events.emit('sound', { id: 'terror' });
      g.events.emit('shake', { amount: 4 });
    }
    // A boss is bound to its arena: if anything ever carries it outside, it returns to its seat.
    if (this.introduced && !this.bossRoomContains(boss.x, boss.y)) {
      g.events.emit('explosion', { x: boss.x, y: boss.y, radius: 14, element: 'gloam' });
      boss.x = boss.homeX;
      boss.y = boss.homeY;
      boss.vx = boss.vy = 0;
      g.events.emit('explosion', { x: boss.x, y: boss.y, radius: 14, element: 'gloam' });
    }
    // Leaving the arena (dying, recalling) resets the fight.
    if (this.introduced && (p.dead || !this.bossRoomContains(p.x, p.y)) && dist(p.x, p.y, boss.x, boss.y) > 320) {
      this.introduced = false;
      boss.hp = boss.maxHp;
      boss.data.phase = 0;
      this.setArena(true);
    }
    if (!bd) return;
    const frac = boss.hp / boss.maxHp;
    while (boss.data.phase < bd.phases.length && frac <= bd.phases[boss.data.phase].at) {
      const ph = bd.phases[boss.data.phase];
      boss.data.phase++;
      g.events.emit('notify', { title: boss.name, text: ph.text, kind: 'warning' });
      g.events.emit('flash', { color: bd.color, alpha: 0.25 });
      g.events.emit('shake', { amount: 5 });
      if (ph.status) g.applyStatusTo(boss, ph.status, boss, 1, 999);
      for (const [id, n] of ph.summon ?? []) {
        for (let k = 0; k < n; k++) {
          const ang = g.rng.next() * Math.PI * 2;
          g.summonMinion(boss, id, boss.x + Math.cos(ang) * 40, boss.y + Math.sin(ang) * 40);
        }
      }
    }
  }

  // ---------------------------------------------------------------- puzzles
  private gateFlag(x: number, y: number): string {
    return `gate_${this.g.mapId}_${x}_${y}`;
  }

  private openGate(idx: number, text: string): void {
    const g = this.g;
    const c = this.cur!;
    const gate = c.plan.gates[idx];
    if (!gate) return;
    g.ps.flags[this.gateFlag(gate.x, gate.y)] = true;
    g.map.setState(gate.x, gate.y, 1);
    g.events.emit('log', { text, kind: 'info' });
    g.events.emit('sound', { id: 'seal' });
    g.events.emit('shake', { amount: 2 });
  }

  private onLever(tx: number, ty: number): boolean {
    const c = this.cur;
    if (!c) return false;
    const lv = c.plan.levers.find((l) => l.x === tx && l.y === ty);
    if (!lv) return false;
    const g = this.g;
    if (g.map.getState(tx, ty) === 1) {
      g.events.emit('log', { text: 'The lever is already thrown.', kind: 'info' });
      return true;
    }
    g.map.setState(tx, ty, 1);
    g.events.emit('sound', { id: 'click' });
    this.openGate(lv.gate, 'Somewhere nearby, iron grinds against stone.');
    return true;
  }

  private onGate(tx: number, ty: number): boolean {
    const c = this.cur;
    if (!c) return false;
    const idx = c.plan.gates.findIndex((gt) => gt.x === tx && gt.y === ty);
    if (idx < 0) return false;
    const g = this.g;
    const gate = c.plan.gates[idx];
    const opened = !!g.ps.flags[this.gateFlag(tx, ty)];
    if (gate.lock === 'arena' || opened) {
      const boss = this.bossId ? g.actorById(this.bossId) : null;
      showText(g, 'Iron Gate', boss && !boss.dead ? 'The gate has slammed shut behind you. There is no way out but through.' : 'The gate is shut fast.', 'plain');
      return true;
    }
    if (gate.lock === 'key') {
      const key = g.ps.inventory.find((it) => it?.base === 'dungeonkey' && it.data?.door === `${g.mapId}:${idx}`);
      if (key) {
        g.ps.inventory[g.ps.inventory.indexOf(key)] = null;
        this.openGate(idx, 'The key turns. The gate swings open.');
        g.events.emit('ui', { topic: 'inventory' });
      } else showText(g, 'Locked Gate', 'A heavy iron gate, locked. The keyhole is crusted with old rust. Somewhere down here there must be a key.', 'plain');
      return true;
    }
    if (gate.lock === 'lever') { showText(g, 'Iron Gate', 'It will not budge. There are chains running up into the wall — some mechanism must work it.', 'plain'); return true; }
    if (gate.lock === 'braziers') {
      const lit = c.plan.braziers.filter((b) => b.gate === idx && g.map.getState(b.x, b.y) === 1).length;
      const total = c.plan.braziers.filter((b) => b.gate === idx).length;
      showText(g, 'Gate of Fire', `Cold iron bars. Above the arch, ${total} carved sun-bowls; ${lit} of them glow. The others wait for flame.`, 'stone');
      return true;
    }
    return true;
  }

  private onBrazier(tx: number, ty: number): boolean {
    const c = this.cur;
    if (!c) return false;
    const br = c.plan.braziers.find((b) => b.x === tx && b.y === ty);
    if (!br) return false;
    const g = this.g;
    const group = c.plan.braziers.filter((b) => b.gate === br.gate);
    const lit = group.filter((b) => g.map.getState(b.x, b.y) === 1).length;
    if (lit >= group.length) this.openGate(br.gate, 'The last bowl catches. Across the halls, something heavy rolls aside.');
    else g.events.emit('log', { text: `${lit} of ${group.length} sun-bowls burn.`, kind: 'info' });
    return true;
  }

  private onChest(tx: number, ty: number): void {
    const c = this.cur;
    if (!c) return;
    const g = this.g;
    const kc = c.plan.keyChest;
    if (kc && kc.x === tx && kc.y === ty && countItem(g.ps, 'dungeonkey') < 5) {
      const key = createSimple('dungeonkey', 1, { door: `${g.mapId}:${kc.gate}`, title: `Key — ${g.dungeonName ?? 'Dungeon'}` });
      g.giveItem(key, tx * TILE + 8, ty * TILE + 8);
      g.events.emit('log', { text: 'Among the coins lies a heavy iron key.', kind: 'loot' });
    }
  }

  private loreAt(tx: number, ty: number): string | null {
    const c = this.cur;
    if (!c) return null;
    const poi = this.g.world.macro.pois[c.poiId];
    const prop = this.storyProp(c.kind, poi, c.floor, this.floorsOf(poi), c.plan);
    return prop && prop.x === tx && prop.y === ty ? STORY_LORE[`${c.kind}:${poi.tag ?? ''}`] ?? null : null;
  }

  // ---------------------------------------------------------------- queries for UI
  /** The current floor's map, for the map panel. */
  current(): { plan: DungeonPlan; name: string } | null {
    return this.cur ? { plan: this.cur.plan, name: this.g.dungeonName ?? '' } : null;
  }
}

let ref: DungeonSystem | null = null;
export function dungeonSystem(): DungeonSystem | null {
  return ref;
}

export function installDungeons(g: Game): DungeonSystem {
  const d = new DungeonSystem(g);
  d.install();
  ref = d;
  return d;
}
