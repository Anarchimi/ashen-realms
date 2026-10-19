import { dist } from '../core/math';
import { RNG, hash2 } from '../core/rng';
import { BIOME_BY_ID } from '../data/biomes';
import { GUARD_LOOK, ROLES, Service, roleFor } from '../data/npcs';
import { POI_BY_KEY } from '../data/pois';
import { DEFAULT_LOOK } from '../render/art/humanoid';
import { SettlementPlan } from '../world/macro';
import { personName } from '../world/names';
import { F_INDOOR, TILE } from '../world/tilemap';
import type { Actor } from './actor';
import { brainOf, steerDir, steerTo } from './ai';
import { DialogueNode, DialogueOption, extraTopics, say } from './dialogue';
import { FACTION_BY_ID, repTier } from './factions';
import type { Game } from './game';
import { Item, equipBase, isCursed, itemName } from './items';
import { PathFollow, makeFollow } from './path';
import { registerPersist } from './persist';
import { atone, atoneCost, respecCost, respecTalents } from './progression';
import { ShopCtx, ShopState, shopState } from './trade';
import { AFFIX_BY_ID } from '../data/affixes';

/**
 * Settlement folk: spawned around the player, living by a simple daily
 * schedule (work by day, gather at the hearth after dark), with dialogue,
 * shops and services.
 */
export interface NpcInfo {
  key: string;
  settlementId: number;
  index: number;
  role: string;
  name: string;
  seed: number;
  postX: number;
  postY: number;
  building: number;
  post?: string;
  faction: string;
  validated?: boolean;
}

interface NpcSave {
  met?: boolean;
  diedDay?: number;
  /** News told in the current three-day spell (each person has one or two pieces). */
  newsEpoch?: number;
  newsTold?: number;
}

/** In-game days a person's news lasts before they have heard something new. */
export const NEWS_DAYS = 3;

const SPAWN_R = 46 * TILE;
const DESPAWN_R = 64 * TILE;

const BARKS: Record<string, string[]> = {
  guard: ['Move along.', 'Stay in the light.', 'Quiet night. Too quiet.', 'Keep your blade sheathed.', 'Eyes open, wayfarer.'],
  shop: ['Come in, come in!', 'Fresh stock today!', 'Need oil? Kits?', 'Silver talks!'],
  folk: ['Light keep you.', 'Mind the dark tonight.', 'Ash on the wind again.', 'Seen the caravan?', 'Fire\'s warm. Come sit.', 'Cold night coming.', 'Did you hear the singing?', 'Long road, stranger?'],
  night: ['Stay by the fire.', 'Don\'t answer the trees.', 'Count heads. Count again.', 'Hold the light close.'],
};

export class NpcSystem {
  private infos = new Map<number, NpcInfo[]>();
  private active = new Set<number>();
  private byActor = new Map<number, NpcInfo>();
  state: Record<string, NpcSave> = {};
  shops: Record<string, ShopState> = {};
  private timer = 0;
  private barkT = 0;
  private barked = new Map<number, number>();
  private insideId = -1;

  constructor(readonly g: Game) {}

  install(): void {
    const g = this.g;
    g.npcIdle = (a, dt) => this.idle(a, dt);
    const prevTick = g.onTick;
    g.onTick = (dt) => {
      if (prevTick) prevTick(dt);
      this.update(dt);
    };
    registerPersist(g, {
      key: 'npcs',
      save: () => ({ state: this.state, shops: this.shops }),
      load: (d) => {
        const o = d as { state?: Record<string, NpcSave>; shops?: Record<string, ShopState> };
        this.state = o.state ?? {};
        this.shops = o.shops ?? {};
      },
    });
  }

  /** Forget spawned settlements (actors were removed by a map change). */
  reset(): void {
    this.active.clear();
    this.byActor.clear();
    this.insideId = -1;
  }

  info(a: Actor): NpcInfo | null {
    return this.byActor.get(a.id) ?? null;
  }

  settlementOf(a: Actor): SettlementPlan | null {
    const i = this.byActor.get(a.id);
    return i ? this.g.world.macro.settlements[i.settlementId] : null;
  }

  // ---------------------------------------------------------------- population
  private infosFor(s: SettlementPlan): NpcInfo[] {
    let list = this.infos.get(s.id);
    if (list) return list;
    list = [];
    const st = this.g.world.index.settlements[s.id];
    st?.markers.forEach((m, mi) => {
      if (m.type !== 'npc' && m.type !== 'villager' && m.type !== 'guard' && m.type !== 'trader') return;
      const d = (m.data ?? {}) as Record<string, unknown>;
      const role = roleFor(m.type, d.role as string | undefined, s.kind);
      const seed = hash2(s.id, mi, this.g.world.macro.seedNum ^ 0x5e771e);
      const rng = new RNG(seed);
      const name = personName(rng, s.kind === 'grove' ? 'thorn' : 'common');
      list!.push({
        key: `n${s.id}_${mi}`, settlementId: s.id, index: mi, role, name, seed,
        postX: m.x * TILE + 8, postY: m.y * TILE + 8, building: (d.building as number | undefined) ?? -1, post: d.post as string | undefined, faction: s.faction,
      });
    });
    this.infos.set(s.id, list);
    return list;
  }

  /** Name of the settlement's hearth-warden (its elder), if it has one. */
  wardenName(s: SettlementPlan): string | null {
    return this.infosFor(s).find((i) => i.role === 'elder')?.name ?? null;
  }

  /** The warden keeps a hall (indoors), rather than the hearth itself (when the hall found no room). */
  wardenIndoors(s: SettlementPlan): boolean {
    return (this.infosFor(s).find((i) => i.role === 'elder')?.building ?? -1) >= 0;
  }

  hearthOf(s: SettlementPlan): { x: number; y: number } {
    const st = this.g.world.index.settlements[s.id];
    const h = st?.markers.find((m) => m.type === 'hearth');
    return h ? { x: h.x * TILE + 8, y: h.y * TILE + 8 } : { x: s.x * TILE + 8, y: s.y * TILE + 8 };
  }

  private update(dt: number): void {
    const g = this.g;
    this.timer -= dt;
    this.barkT -= dt;
    if (this.timer <= 0) {
      this.timer = 1;
      if (g.inDungeon) {
        for (const id of [...this.active]) this.despawnSettlement(id);
      } else {
        const p = g.player;
        let inside: SettlementPlan | null = null;
        for (const s of g.world.macro.settlements) {
          const d = dist(p.x, p.y, s.x * TILE, s.y * TILE);
          // Folk are placed before any part of the settlement comes on screen, and stay while it is.
          const seen = g.inView(s.x * TILE, s.y * TILE, (s.radius + 6) * TILE);
          if (!this.active.has(s.id) && (d < SPAWN_R || seen)) this.spawnSettlement(s);
          else if (this.active.has(s.id) && d > DESPAWN_R && !seen) this.despawnSettlement(s.id);
          if (d < (s.radius + 1) * TILE) inside = s;
        }
        if (inside && inside.id !== this.insideId) {
          const firstVisit = !g.ps.flags['visitedS_' + inside.id];
          g.ps.flags['visitedS_' + inside.id] = true;
          const f = FACTION_BY_ID[inside.faction];
          g.events.emit('notify', { title: inside.name, text: `${inside.kind[0].toUpperCase() + inside.kind.slice(1)}${f ? ' · ' + f.short : ''}`, kind: 'region' });
          if (firstVisit) g.grantXp(15, p.x, p.y - 20);
        }
        this.insideId = inside?.id ?? -1;
      }
    }
    if (this.barkT <= 0) {
      this.barkT = 0.6;
      this.maybeBark();
    }
  }

  private spawnSettlement(s: SettlementPlan): void {
    const g = this.g;
    this.active.add(s.id);
    const reg = g.world.macro.regions[s.regionId];
    for (const info of this.infosFor(s)) {
      const st = this.state[info.key];
      if (st?.diedDay !== undefined && g.time.day - st.diedDay < 3) continue;
      this.validatePost(info);
      const guard = info.role === 'guard';
      const lvl = guard ? Math.max(4, (reg?.level ?? 1) + 3) : Math.max(1, reg?.level ?? 1);
      const a = g.spawnCreature(guard ? 'guard' : 'villager', info.postX, info.postY, lvl, { spawnKey: 'npc:' + info.key, name: info.name });
      a.kind = 'npc';
      const role = ROLES[info.role];
      a.title = role.title;
      a.faction = guard ? (s.faction === 'thornkin' ? 'thornkin' : s.faction === 'guild' ? 'guild' : 'hearthward') : 'neutral';
      a.npc = { role: info.role, dialogue: info.role, settlementId: s.id, homeBuilding: info.building };
      a.homeX = info.postX;
      a.homeY = info.postY;
      a.data.noLoot = true;
      a.data.xp = 0;
      const rng = new RNG(info.seed);
      if (guard) {
        a.visual = { type: 'humanoid', look: { ...DEFAULT_LOOK, ...GUARD_LOOK, skin: rng.pick([0, 1, 2]), hair: rng.int(0, 4), beard: rng.chance(0.4) }, weapon: { key: 'spear:steel:0:none', length: 18, kind: 'polearm' }, offhand: null };
      } else {
        a.visual = { type: 'humanoid', look: { ...DEFAULT_LOOK, ...role.look(rng) }, weapon: null, offhand: null };
      }
      a.visualVersion++;
      // Spread villagers around their marker so they do not stack.
      if (!role.stays && !guard) {
        a.x += rng.range(-10, 10);
        a.y += rng.range(-10, 10);
        if (!g.passablePx(a.x, a.y)) { a.x = info.postX; a.y = info.postY; }
      }
      this.byActor.set(a.id, info);
    }
  }

  private despawnSettlement(id: number): void {
    const g = this.g;
    this.active.delete(id);
    for (const a of g.actors) {
      const info = this.byActor.get(a.id);
      if (info && info.settlementId === id) {
        g.despawn(a, false);
        this.byActor.delete(a.id);
      }
    }
  }

  /** Called when an NPC actor dies. */
  onDeath(a: Actor): void {
    const info = this.byActor.get(a.id);
    if (!info) return;
    (this.state[info.key] ??= {}).diedDay = this.g.time.day;
    this.byActor.delete(a.id);
  }

  // ---------------------------------------------------------------- behaviour
  private idle(a: Actor, dt: number): boolean {
    const info = this.byActor.get(a.id);
    if (!info) return false;
    const g = this.g;
    const role = ROLES[info.role];
    const s = g.world.macro.settlements[info.settlementId];
    const b = brainOf(a, g.rng);
    const h = g.time.hourOfDay;
    const phase = h >= 6 && h < 20 ? 'day' : 'night';
    const guard = info.role === 'guard';
    let gx = info.postX, gy = info.postY, roam = 0;
    if (guard) {
      a.data.light = phase === 'night' ? { radius: 3.6, color: 0xff9a40 } : undefined;
      if (info.post === 'patrol') {
        roam = 9 * TILE;
        const hearth = this.hearthOf(s);
        gx = hearth.x; gy = hearth.y;
      }
    } else if (!role.stays) {
      if (phase === 'day') roam = 4 * TILE;
      else {
        // Gather in a ring around the hearthfire, each on an open tile of their own.
        const slot = (a.data.hearthSlot ??= this.hearthSlot(s, info));
        gx = slot.x;
        gy = slot.y;
      }
    }
    // Pick wander points within the roam radius.
    b.think -= dt;
    if (roam > 0) {
      if (b.think <= 0) {
        b.think = 3 + g.rng.next() * 5;
        if (g.rng.chance(0.6)) {
          for (let k = 0; k < 6; k++) {
            const ang = g.rng.next() * Math.PI * 2, r = g.rng.next() * roam;
            const wx = gx + Math.cos(ang) * r, wy = gy + Math.sin(ang) * r;
            if (g.passablePx(wx, wy)) { b.wx = wx; b.wy = wy; break; }
          }
        } else { b.wx = a.x; b.wy = a.y; }
      }
      gx = b.wx || gx;
      gy = b.wy || gy;
    }
    const d = dist(a.x, a.y, gx, gy);
    if (d > 8) {
      this.walk(a, gx, gy, roam > 0 ? 0.45 : 0.55);
      return true;
    }
    a.moveX = a.moveY = 0;
    a.data.path = null;
    // Face the player when they come close; otherwise face the fire at night.
    const p = g.player;
    if (dist(a.x, a.y, p.x, p.y) < 48) a.facing = Math.atan2(p.y - a.y, p.x - a.x);
    else if (phase === 'night' && !role.stays && !guard) {
      const hearth = this.hearthOf(s);
      a.facing = Math.atan2(hearth.y - a.y, hearth.x - a.x);
    }
    return true;
  }

  /**
   * Markers can land on furniture, and wanderers' markers inside houses. Move
   * such posts to the nearest open tile (outdoors for people who wander).
   */
  private validatePost(info: NpcInfo): void {
    if (info.validated) return;
    info.validated = true;
    const g = this.g;
    const wanders = !ROLES[info.role].stays;
    const ok = (x: number, y: number) => g.map.inBounds(x, y) && g.passablePx(x * TILE + 8, y * TILE + 8) && !g.map.objAt(x, y)
      && (!wanders || (g.map.flags[y * g.map.w + x] & F_INDOOR) === 0);
    const tx = Math.floor(info.postX / TILE), ty = Math.floor(info.postY / TILE);
    if (ok(tx, ty)) return;
    for (let r = 1; r <= 8; r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r || !ok(tx + dx, ty + dy)) continue;
        info.postX = (tx + dx) * TILE + 8;
        info.postY = (ty + dy) * TILE + 8;
        return;
      }
    }
  }

  /** An open tile near this person's place in the ring around the hearth. */
  private hearthSlot(s: SettlementPlan, info: NpcInfo): { x: number; y: number } {
    const g = this.g;
    const hearth = this.hearthOf(s);
    const ang = (info.index * 2.399) % (Math.PI * 2);
    const r = (2.6 + (info.index % 3) * 0.7) * TILE;
    const tx = Math.floor((hearth.x + Math.cos(ang) * r) / TILE), ty = Math.floor((hearth.y + Math.sin(ang) * r * 0.8 + 6) / TILE);
    for (let rad = 0; rad < 4; rad++) {
      for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== rad) continue;
        const x = tx + dx, y = ty + dy;
        if (!g.map.inBounds(x, y) || !g.passablePx(x * TILE + 8, y * TILE + 8) || g.map.objAt(x, y)) continue;
        return { x: x * TILE + 8, y: y * TILE + 8 };
      }
    }
    return { x: hearth.x, y: hearth.y + 2 * TILE };
  }

  private walk(a: Actor, gx: number, gy: number, speed: number): void {
    const g = this.g;
    let f = a.data.path as PathFollow | null | undefined;
    if (!f || Math.abs(f.goalX - gx) > TILE || Math.abs(f.goalY - gy) > TILE) {
      f = dist(a.x, a.y, gx, gy) > 2 * TILE ? makeFollow(g.map, a.x, a.y, gx, gy) : null;
      a.data.path = f;
    }
    // Stuck against something for a second and a half: try the next waypoint, then give up.
    const moved = dist(a.x, a.y, a.data.lastX ?? 0, a.data.lastY ?? 0);
    a.data.lastX = a.x;
    a.data.lastY = a.y;
    a.data.stuckT = moved < 0.3 ? (a.data.stuckT ?? 0) + 1 / 60 : 0;
    if (a.data.stuckT > 1.5) {
      a.data.stuckT = 0;
      if (f && f.i < f.pts.length - 1) f.i++;
      else { a.data.path = null; const b = brainOf(a, g.rng); b.wx = a.x; b.wy = a.y; a.homeX = a.x; a.homeY = a.y; a.moveX = a.moveY = 0; return; }
    }
    if (f && f.i < f.pts.length) {
      const [wx, wy] = f.pts[f.i];
      if (dist(a.x, a.y, wx, wy) < 6) f.i++;
      const [tx, ty] = f.pts[Math.min(f.i, f.pts.length - 1)];
      const d = dist(a.x, a.y, tx, ty) || 1;
      steerDir(g, a, (tx - a.x) / d, (ty - a.y) / d, speed);
    } else steerTo(g, a, gx, gy, speed);
    a.facing = Math.atan2(a.moveY, a.moveX);
  }

  private maybeBark(): void {
    const g = this.g;
    const p = g.player;
    if (g.channel) return;
    for (const a of g.actorsNear(p.x, p.y, 40)) {
      const info = this.byActor.get(a.id);
      if (!info || a.dead || a.targetId) continue;
      const last = this.barked.get(a.id) ?? -999;
      if (g.simTime - last < 45) continue;
      if (g.rng.chance(0.55)) { this.barked.set(a.id, g.simTime); continue; }
      const role = ROLES[info.role];
      const pool = info.role === 'guard' ? BARKS.guard : role.stays ? BARKS.shop : g.time.isNight ? BARKS.night : BARKS.folk;
      this.barked.set(a.id, g.simTime);
      g.events.emit('bark', { actor: a, text: g.rng.pick(pool) });
      return;
    }
  }

  // ---------------------------------------------------------------- dialogue
  shopCtx(info: NpcInfo): ShopCtx | null {
    const role = ROLES[info.role];
    if (!role.shop) return null;
    const s = this.g.world.macro.settlements[info.settlementId];
    const reg = this.g.world.macro.regions[s.regionId];
    return { key: info.key, kind: role.shop, faction: info.faction, level: reg?.level ?? 1, danger: reg?.danger ?? 1 };
  }

  shop(info: NpcInfo): { ctx: ShopCtx; st: ShopState } | null {
    const ctx = this.shopCtx(info);
    if (!ctx) return null;
    return { ctx, st: shopState(this.g, ctx, this.shops) };
  }

  dialogue(a: Actor): DialogueNode | null {
    const info = this.byActor.get(a.id);
    if (!info) return null;
    const g = this.g;
    const role = ROLES[info.role];
    const s = g.world.macro.settlements[info.settlementId];
    const st = (this.state[info.key] ??= {});
    const rng = new RNG(info.seed + g.time.day);
    const first = !st.met;
    st.met = true;
    const rep = g.ps.rep[info.faction] ?? 0;
    const cold = repTier(rep) === 'Hostile' || repTier(rep) === 'Hated';
    const root = (): DialogueNode => {
      const opts: DialogueOption[] = [];
      opts.push(...extraTopics(g, a));
      if (role.shop && !cold) opts.push({ label: 'Show me your wares.', kind: 'trade', next: () => { g.events.emit('openUI', { kind: 'trade', data: { npcId: a.id } }); return null; } });
      for (const sv of role.services ?? []) {
        const o = this.serviceOption(a, info, sv, root);
        if (o) opts.push(o);
      }
      opts.push({ label: 'Any news?', kind: 'talk', next: () => say(a.name, role.title, this.news(a, info, rng), root) });
      opts.push({ label: `Tell me about ${s.name}.`, kind: 'talk', next: () => say(a.name, role.title, this.aboutPlace(s), root) });
      opts.push({ label: 'Farewell.', kind: 'leave', next: () => null });
      const greeting = cold
        ? `${a.name} looks you over coldly. "${FACTION_BY_ID[info.faction]?.short ?? 'We'} have heard about you. Say what you need and go."`
        : first ? `"${rng.pick(role.greet)}"${info.role === 'elder' ? `\n\nThe ${role.title.toLowerCase()} of ${s.name} studies you over the fire.` : ''}` : `"${rng.pick([...role.talk, ...role.greet])}"`;
      return { speaker: a.name, title: role.title, text: greeting, options: opts };
    };
    return root();
  }

  private serviceOption(a: Actor, info: NpcInfo, sv: Service, back: () => DialogueNode): DialogueOption | null {
    const g = this.g;
    const role = ROLES[info.role];
    const ps = g.ps;
    switch (sv) {
      case 'room': {
        const cost = 12;
        return {
          label: `I need a bed for the night. (${cost} silver)`, kind: 'service', disabled: ps.silver < cost, hint: ps.silver < cost ? 'Not enough silver.' : undefined,
          next: () => {
            ps.silver -= cost;
            const h = g.time.hourOfDay;
            const hours = Math.max(1, Math.ceil(h < 7 ? 7 - h : 31 - h));
            g.rest(Math.min(10, hours), Math.floor(a.x / TILE), Math.floor(a.y / TILE) - 1, 'bed');
            g.events.emit('flash', { color: 0x000000, alpha: 0.8 });
            return say(a.name, role.title, '"Up the stairs, second door. Breakfast is whatever is left."\n\nYou sleep in a real bed and wake Rested. This inn is now where you will wake if you fall.', back);
          },
        };
      }
      case 'stash':
        // One stash, kept for you at every inn (the innkeepers send things on by carter).
        return {
          label: 'I would like the things I left in your keeping.', kind: 'service',
          next: () => { g.events.emit('openUI', { kind: 'stash', data: { npcId: a.id } }); return null; },
        };
      case 'bless': {
        const cost = 15;
        return {
          label: `Bless me for the road. (${cost} silver)`, kind: 'service', disabled: ps.silver < cost,
          next: () => {
            ps.silver -= cost;
            g.applyStatusTo(g.player, 'blessed', g.player);
            ps.dread = 0;
            g.events.emit('sound', { id: 'shrine' });
            return say(a.name, role.title, '"Solenne walk before you, and the dark walk behind."', back);
          },
        };
      }
      case 'cleanse': {
        const cursed = [...Object.values(ps.equipment), ...ps.inventory].filter((x): x is Item => !!x && isCursed(x));
        if (!cursed.length) return null;
        return {
          label: 'Can you lift a curse?', kind: 'service',
          next: () => ({
            speaker: a.name, title: role.title,
            text: '"Show me." The priest turns the cursed thing over in careful hands. "I can break its hold on you and burn the curse out of it. The price is steep — curses do not like to leave."',
            options: [
              ...cursed.map((it) => {
                const cost = 40 + it.ilvl * 12;
                return {
                  label: `Cleanse ${itemName(it)} (${cost} silver)`, kind: 'service' as const, disabled: ps.silver < cost,
                  next: () => {
                    ps.silver -= cost;
                    it.affixes = it.affixes.filter((x) => !AFFIX_BY_ID[x.id]?.curse);
                    it.bound = false;
                    if (it.rarity === 'cursed') it.rarity = 'runed';
                    g.player.statsDirty = true;
                    g.events.emit('sound', { id: 'seal' });
                    g.events.emit('ui', { topic: 'inventory' });
                    return say(a.name, role.title, `Something black and cold crawls out of ${itemName(it)} and dissolves in the candle-smoke. It is only a ${equipBase(it)?.name.toLowerCase() ?? 'thing'} now — a fine one.`, back);
                  },
                };
              }),
              { label: 'Not now.', next: back },
            ],
          }),
        };
      }
      case 'atone': {
        if (!g.player.hasStatus('oathbroken')) return null;
        const c = atoneCost(g);
        return {
          label: `I broke an oath. Help me atone. (${c.silver} silver)`, kind: 'service', disabled: ps.silver < c.silver,
          next: () => {
            atone(g, false);
            return say(a.name, role.title, '"Kneel. Say the words again, and mean them this time." The cold hand on your neck lifts.', back);
          },
        };
      }
      case 'respec': {
        const cost = respecCost(g);
        const spent = Object.values(ps.talents).reduce((x, y) => x + y, 0);
        if (spent === 0) return null;
        return {
          label: `Help me unlearn my training. (${cost} silver)`, kind: 'service', disabled: ps.silver < cost,
          next: () => ({
            speaker: a.name, title: role.title, text: `"All of it? Every path you have walked? You will have ${spent} point${spent === 1 ? '' : 's'} to spend again — and a sore back."`,
            options: [
              { label: `Yes. (${cost} silver)`, next: () => { ps.silver -= cost; respecTalents(g); g.events.emit('ui', { topic: 'skills' }); return say(a.name, role.title, '"Good. Now try not to learn it all wrong again."', back); } },
              { label: 'No, I will keep what I have.', next: back },
            ],
          }),
        };
      }
      case 'upgrade': case 'salvage':
        return sv === 'upgrade' ? { label: 'Can you improve my gear?', kind: 'service', next: () => { g.events.emit('openUI', { kind: 'craft', data: { station: 'forge', npcId: a.id } }); return null; } } : null;
      case 'travel': {
        return {
          label: 'I need passage with a caravan.', kind: 'service',
          next: () => this.travelNode(a, info, back),
        };
      }
    }
  }

  private travelNode(a: Actor, info: NpcInfo, back: () => DialogueNode): DialogueNode {
    const g = this.g;
    const role = ROLES[info.role];
    const here = g.world.macro.settlements[info.settlementId];
    if (g.hasPlayerFx('pilgrim')) return say(a.name, role.title, '"Passage? You have the look of someone who swore to walk." The caravaneer shrugs. "Keep your oath, pilgrim. The road is right there."', back);
    const known = g.world.macro.settlements.filter((s) => s.id !== here.id && (s.kind === 'town' || s.kind === 'guildpost' || s.kind === 'village')
      && (g.ps.flags['visitedS_' + s.id] || g.ps.flags['knownS_' + s.id]));
    const dests = known.map((s) => ({ s, d: Math.hypot(s.x - here.x, s.y - here.y) })).sort((x, y) => x.d - y.d).slice(0, 8);
    if (!dests.length) return say(a.name, role.title, '"Where to? You have not been anywhere yet, by the look of you. Come back when you know the names of places."', back);
    return {
      speaker: a.name, title: role.title, text: '"We run the Guild roads. Guards, a wagon, a fire at night. You arrive when you arrive."',
      options: [
        ...dests.map(({ s, d }) => {
          const cost = Math.round(15 + d / 10);
          const hours = Math.max(2, Math.round(d / 40));
          return {
            label: `${s.name} — ${Math.max(1, Math.round(d / 48))} leagues, about ${hours} hours (${cost} silver)`, kind: 'service' as const, disabled: g.ps.silver < cost,
            next: () => {
              g.ps.silver -= cost;
              g.time.hours += hours;
              const hearth = this.hearthOf(s);
              const spot = g.findFreeTileNear(Math.floor(hearth.x / TILE), Math.floor(hearth.y / TILE) + 3) ?? [Math.floor(hearth.x / TILE), Math.floor(hearth.y / TILE) + 3];
              g.player.x = spot[0] * TILE + 8;
              g.player.y = spot[1] * TILE + 8;
              for (const o of g.actors) if (!o.isPlayer && !o.dead && o.spawnKey === 'amb') g.despawn(o, false);
              g.events.emit('mapchange', { mapId: g.mapId });
              g.events.emit('notify', { title: s.name, text: `You arrive after ${hours} hours on the road.`, kind: 'region' });
              return null;
            },
          };
        }),
        { label: 'Not today.', next: back },
      ],
    };
  }

  private aboutPlace(s: SettlementPlan): string {
    const g = this.g;
    const reg = g.world.macro.regions[s.regionId];
    const biome = BIOME_BY_ID[reg.biome];
    const f = FACTION_BY_ID[s.faction];
    const kindText: Record<string, string> = {
      village: 'a village of farmers and ember-keepers', town: 'the largest town in this part of the realm', outpost: 'a Hearthward outpost, all walls and watchfires',
      guildpost: 'a Cinder Guild trading post', grove: 'a Thornkin grove, where the dark is welcome and the fire is not',
    };
    const beacon = g.beaconLitIn(reg.id) ? 'The region\'s beacon burns again — nights here are easier than they were.' : 'The old beacon on the hill has been dark for longer than anyone remembers.';
    return `"${s.name} is ${kindText[s.kind] ?? 'a settlement'}, in ${reg.name}, ${biome.name}. ${f ? f.name + ' keep the peace here.' : ''}\n\n${beacon}"`;
  }

  /** How many pieces of news this person has in the current spell of days (one or two). */
  newsLimit(info: NpcInfo): number {
    const epoch = Math.floor((this.g.time.day - 1) / NEWS_DAYS);
    return 1 + (hash2(info.seed, epoch, 0x6e77) % 2);
  }

  /**
   * "Any news?": each person knows one or two things worth telling, and has
   * nothing new until a few days have passed. (Asking again used to roll a
   * fresh rumour every time, which also marked place after place on the map.)
   */
  news(a: Actor, info: NpcInfo, rng: RNG): string {
    const st = (this.state[info.key] ??= {});
    const epoch = Math.floor((this.g.time.day - 1) / NEWS_DAYS);
    if (st.newsEpoch !== epoch) { st.newsEpoch = epoch; st.newsTold = 0; }
    if ((st.newsTold ?? 0) >= this.newsLimit(info)) {
      return rng.pick([
        '"That is all I have heard. Come back in a few days; something always happens."',
        '"Nothing new since we spoke. Ask me again when a few more days have gone by."',
        '"I have told you all I know, friend. The road will bring more news soon enough."',
      ]);
    }
    st.newsTold = (st.newsTold ?? 0) + 1;
    return this.rumour(a, info, rng);
  }

  private rumour(a: Actor, info: NpcInfo, rng: RNG): string {
    const g = this.g;
    const s = g.world.macro.settlements[info.settlementId];
    const opts: (() => string | null)[] = [
      () => {
        const p = g.world.macro.pois
          .filter((q) => !q.hidden && POI_BY_KEY[q.kind]?.major && !g.poiStates.get(q.id)?.discovered && !g.ps.flags['rumor_' + q.id])
          .map((q) => ({ q, d: Math.hypot(q.x - s.x, q.y - s.y) }))
          .filter((x) => x.d < 260)
          .sort((x, y) => x.d - y.d)[0];
        if (!p) return null;
        g.ps.flags['rumor_' + p.q.id] = true;
        const dir = compass(p.q.x - s.x, p.q.y - s.y);
        const def = POI_BY_KEY[p.q.kind];
        return `"There's ${article(def?.label ?? 'place')} ${def?.label?.toLowerCase() ?? 'place'} — ${p.q.name} — about ${Math.max(1, Math.round(p.d / 48))} leagues ${dir} of here. ${def?.desc ?? ''}"\n\n(Marked on your map.)`;
      },
      () => {
        const reg = g.world.macro.regions[s.regionId];
        if (g.beaconLitIn(reg.id)) return null;
        const bp = g.world.macro.pois.find((q) => q.kind === 'beacon' && q.regionId === reg.id);
        if (!bp) return null;
        g.ps.flags['rumor_' + bp.id] = true;
        return `"The old Dominion beacon is up on the high ground ${compass(bp.x - s.x, bp.y - s.y)} of here. If someone could relight it — an emberstone would do it, they say — the dark would back off this whole region."\n\n(Marked on your map.)`;
      },
      () => {
        const champ = g.actors.find((o) => !o.dead && o.rank === 'champion' && dist(o.x, o.y, s.x * TILE, s.y * TILE) < 120 * TILE);
        if (!champ) return null;
        return `"People are talking about ${champ.name}. Something that has a name is worse than something that doesn't. Stay clear, or don't — the Hearthward pays for heads."`;
      },
      () => (g.ps.flags.vey_found ? null : `"The scholar? Maren Vey? She came through here asking about the old watchtower and a compass that wouldn't sit still. Nobody's seen her since."`),
      () => `"${rng.pick(ROLES[info.role].talk)}"`,
    ];
    rng.shuffle(opts);
    for (const o of opts) {
      const r = o();
      if (r) return r;
    }
    return '"Nothing worth the breath, friend."';
  }
}

function compass(dx: number, dy: number): string {
  const names = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
  return names[((Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) % 8) + 8) % 8];
}

function article(word: string): string {
  return /^[aeiou]/i.test(word) ? 'an' : 'a';
}

let systemRef: NpcSystem | null = null;
export function npcSystem(): NpcSystem | null {
  return systemRef;
}

export function installNpcs(g: Game): NpcSystem {
  const s = new NpcSystem(g);
  s.install();
  systemRef = s;
  g.events.on('death', (d) => { if (d.actor.npc) s.onDeath(d.actor); });
  return s;
}
