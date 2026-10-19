import { dist } from '../core/math';
import { RNG, hash2 } from '../core/rng';
import { F_SETTLE, TILE } from '../world/tilemap';
import type { Actor } from './actor';
import { spawnDrop } from './drops';
import type { Game } from './game';
import { createSimple } from './items';
import { rollLoot } from './loot';
import { registerPersist } from './persist';

/**
 * Cinder Guild caravans on the roads between settlements, and the Ashrunners
 * who wait for them.
 *  - A caravan (a hauler and two sellswords) leaves a settlement every few
 *    in-game hours while fewer than three are on the roads, and walks a road to
 *    the settlement at its other end. Out of sight it simply advances.
 *  - Near the player it is real: the hauler walks the road, the sellswords
 *    follow, and anything that troubles them gets a fight.
 *  - On some trips Ashrunners fall on it partway. If you are there, they come
 *    out of the roadside and go for the hauler. Help drive them off and the
 *    Guild pays (silver, reputation, experience); if the hauler falls, the
 *    cargo spills on the road. Out of sight, three caravans in ten are lost.
 */
export interface Caravan {
  id: number;
  road: number;
  /** +1 walks the road from its first point, -1 from its last. */
  dir: 1 | -1;
  /** Tiles travelled along the road. */
  s: number;
  from: number;
  to: number;
  /** Where along the trip (tiles) the Ashrunners wait, if they do. */
  ambushAt: number | null;
  ambushed: boolean;
  lost: boolean;
  /** In-game hour of the last offscreen update. */
  at: number;
  spawned?: boolean;
  /** An escort contract rides with it (the quest's id). */
  escort?: string;
}

/** How a caravan's trip ended: arrived with you beside it, arrived without you, or lost. */
export type CaravanOutcome = 'arrived' | 'arrived_away' | 'lost';

export const MAX_CARAVANS = 3;
/** Tiles a caravan covers in an in-game hour (about the hauler's walking pace). */
const SPEED = 90;
const SPAWN_R = 28 * TILE;
const DESPAWN_R = 44 * TILE;

interface RoadInfo { pts: number[]; cum: number[]; len: number; a: number; b: number }

class CaravanSystem {
  caravans: Caravan[] = [];
  /** How finished trips ended, by caravan id (escort contracts read them). */
  outcomes: Record<number, CaravanOutcome> = {};
  private serial = 1;
  private nextDepart = 2;
  private checkT = 0;
  private roads: RoadInfo[] | null = null;

  constructor(readonly g: Game) {}

  install(): void {
    const g = this.g;
    registerPersist(g, {
      key: 'caravans',
      save: () => ({ caravans: this.caravans.map((c) => ({ ...c, spawned: false })), serial: this.serial, nextDepart: this.nextDepart, outcomes: this.outcomes }),
      load: (d) => {
        const o = d as { caravans?: Caravan[]; serial?: number; nextDepart?: number; outcomes?: Record<number, CaravanOutcome> };
        this.caravans = (o.caravans ?? []).map((c) => ({ ...c, spawned: false }));
        this.outcomes = o.outcomes ?? {};
        this.serial = o.serial ?? this.caravans.length + 1;
        this.nextDepart = o.nextDepart ?? g.time.hours + 2;
      },
    });
    const prevTick = g.onTick;
    g.onTick = (dt) => { if (prevTick) prevTick(dt); this.tick(dt); };
    g.events.on('death', (d) => this.onDeath(d.actor, d.killerId));
  }

  // ---------------------------------------------------------------- roads
  roadInfo(): RoadInfo[] {
    if (this.roads) return this.roads;
    const m = this.g.world.macro;
    const near = (x: number, y: number) => {
      let best = -1, bd = Infinity;
      m.settlements.forEach((s, i) => { const d = Math.hypot(s.x - x, s.y - y); if (d < bd) { bd = d; best = i; } });
      return best;
    };
    this.roads = m.roads.map((r) => {
      const pts = r.pts;
      const cum = [0];
      for (let i = 2; i < pts.length; i += 2) cum.push(cum[cum.length - 1] + Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]));
      const n = pts.length;
      return { pts, cum, len: cum[cum.length - 1], a: near(pts[0], pts[1]), b: near(pts[n - 2], pts[n - 1]) };
    });
    return this.roads;
  }

  /** A point (world pixels) `s` tiles into a caravan's trip. */
  pointAt(c: Caravan, s: number): { x: number; y: number } {
    const r = this.roadInfo()[c.road];
    const along = Math.max(0, Math.min(r.len, c.dir === 1 ? s : r.len - s));
    let i = 1;
    while (i < r.cum.length - 1 && r.cum[i] < along) i++;
    const seg = r.cum[i] - r.cum[i - 1] || 1;
    const f = (along - r.cum[i - 1]) / seg;
    const x = r.pts[(i - 1) * 2] + (r.pts[i * 2] - r.pts[(i - 1) * 2]) * f;
    const y = r.pts[(i - 1) * 2 + 1] + (r.pts[i * 2 + 1] - r.pts[(i - 1) * 2 + 1]) * f;
    return { x: x * TILE + 8, y: y * TILE + 8 };
  }

  length(c: Caravan): number {
    return this.roadInfo()[c.road].len;
  }

  where(c: Caravan): { x: number; y: number } {
    return this.pointAt(c, c.s);
  }

  // ---------------------------------------------------------------- departures
  depart(rng: RNG, roadIndex?: number): Caravan | null {
    const g = this.g;
    const roads = this.roadInfo();
    const usable = roads.map((r, i) => ({ r, i })).filter((x) => x.r.len > 30 && x.r.a !== x.r.b);
    if (!usable.length) return null;
    const pick = roadIndex !== undefined ? usable.find((x) => x.i === roadIndex) ?? rng.pick(usable) : rng.pick(usable);
    const dir: 1 | -1 = rng.chance(0.5) ? 1 : -1;
    const c: Caravan = {
      id: this.serial++, road: pick.i, dir, s: 0, from: dir === 1 ? pick.r.a : pick.r.b, to: dir === 1 ? pick.r.b : pick.r.a,
      ambushAt: rng.chance(0.45) ? pick.r.len * rng.range(0.3, 0.7) : null, ambushed: false, lost: false, at: g.time.hours,
    };
    this.caravans.push(c);
    return c;
  }

  /** A caravan leaving a settlement now along a road that starts or ends there (an escort contract's). */
  departFrom(settlementId: number, roadIndex: number, escort?: string): Caravan | null {
    const g = this.g;
    const r = this.roadInfo()[roadIndex];
    if (!r || (r.a !== settlementId && r.b !== settlementId) || r.a === r.b) return null;
    const dir: 1 | -1 = r.a === settlementId ? 1 : -1;
    const rng = new RNG(hash2(roadIndex, this.serial, g.world.macro.seedNum ^ 0xe5c0));
    const c: Caravan = {
      id: this.serial++, road: roadIndex, dir, s: 0, from: settlementId, to: dir === 1 ? r.b : r.a,
      // The Ashrunners always hear about an escorted caravan.
      ambushAt: escort ? r.len * rng.range(0.4, 0.6) : rng.chance(0.45) ? r.len * rng.range(0.3, 0.7) : null,
      ambushed: false, lost: false, at: g.time.hours, escort,
    };
    this.caravans.push(c);
    return c;
  }

  /** Roads that leave a settlement, with their length in tiles and the settlement at the other end. */
  roadsFrom(settlementId: number): { road: number; len: number; to: number }[] {
    return this.roadInfo().map((r, i) => ({ r, i })).filter((x) => x.r.a !== x.r.b && (x.r.a === settlementId || x.r.b === settlementId))
      .map((x) => ({ road: x.i, len: x.r.len, to: x.r.a === settlementId ? x.r.b : x.r.a }));
  }

  outcome(id: number): CaravanOutcome | undefined {
    return this.outcomes[id];
  }

  private lose(c: Caravan): void {
    c.lost = true;
    this.outcomes[c.id] = 'lost';
  }

  active(): Caravan[] {
    return this.caravans.filter((c) => !c.lost);
  }

  // ---------------------------------------------------------------- per tick
  private tick(dt: number): void {
    const g = this.g;
    // Ambient life switched off (a test arena): no caravans either.
    if (g.spawnTimer > 1e8) return;
    this.checkT -= dt;
    if (this.checkT > 0) return;
    this.checkT = 0.5;
    const h = g.time.hours;
    if (h >= this.nextDepart) {
      const rng = new RNG(hash2(Math.floor(h * 10), this.serial, g.world.macro.seedNum ^ 0xca7a));
      this.nextDepart = h + rng.range(3, 6);
      if (this.active().length < MAX_CARAVANS) this.depart(rng);
    }
    const p = g.player;
    for (const c of [...this.caravans]) {
      if (c.lost) { this.caravans = this.caravans.filter((x) => x !== c); continue; }
      if (c.spawned) { this.drive(c); continue; }
      // Out of sight: walk on, meet the ambush, arrive.
      c.s += Math.max(0, h - c.at) * SPEED;
      c.at = h;
      if (c.ambushAt !== null && !c.ambushed && c.s >= c.ambushAt) {
        c.ambushed = true;
        if (new RNG(hash2(c.id, 0xa4b, g.world.macro.seedNum)).chance(0.3)) { this.lose(c); continue; }
      }
      if (c.s >= this.length(c)) { this.arrive(c); continue; }
      const at = this.where(c);
      if (!g.inDungeon && !p.dead && (dist(at.x, at.y, p.x, p.y) < SPAWN_R || g.inView(at.x, at.y, 3 * TILE))) this.spawn(c);
    }
  }

  private members(c: Caravan): Actor[] {
    return this.g.actors.filter((a) => !a.dead && a.data.caravan === c.id);
  }

  private spawn(c: Caravan): void {
    const g = this.g;
    const at = this.where(c);
    if (!g.passablePx(at.x, at.y)) return;
    const level = Math.max(1, g.levelAt(at.x, at.y));
    const behind = this.pointAt(c, Math.max(0, c.s - 1.5));
    const lead = g.spawnCreature('hauler', at.x, at.y, level, { spawnKey: 'caravan:' + c.id });
    lead.data.caravan = c.id;
    lead.data.hauler = true;
    for (let k = 0; k < 2; k++) {
      const off = (k === 0 ? 1 : -1) * 12;
      const x = g.passablePx(behind.x + off, behind.y) ? behind.x + off : at.x;
      const s = g.spawnCreature('sellsword', x, behind.y, level, { spawnKey: 'caravan:' + c.id });
      s.data.caravan = c.id;
      s.data.guardSlot = k;
    }
    c.spawned = true;
    this.drive(c);
  }

  /** While the player is near: the hauler walks the road, the sellswords keep close. */
  private drive(c: Caravan): void {
    const g = this.g;
    const p = g.player;
    const ms = this.members(c);
    const lead = ms.find((a) => a.data.hauler);
    if (!lead) {
      if (!ms.length && !c.lost) c.spawned = false;
      return;
    }
    if (g.inDungeon || p.dead || (dist(lead.x, lead.y, p.x, p.y) > DESPAWN_R && !g.inView(lead.x, lead.y, 4 * TILE))) {
      this.withdraw(c, ms);
      return;
    }
    // Keep the trip's progress with the hauler, and the next road point ahead of it.
    const next = this.pointAt(c, c.s + 2);
    if (dist(lead.x, lead.y, next.x, next.y) < 18) c.s += 1;
    c.at = g.time.hours;
    const ahead = this.pointAt(c, c.s + 2);
    for (const a of ms) {
      a.homeX = a.x; a.homeY = a.y;
      if (a === lead) a.data.travel = ahead;
      else {
        const side = a.data.guardSlot === 0 ? 1 : -1;
        const ang = Math.atan2(ahead.y - lead.y, ahead.x - lead.x);
        a.data.travel = { x: lead.x - Math.cos(ang) * 16 + Math.cos(ang + Math.PI / 2) * 10 * side, y: lead.y - Math.sin(ang) * 16 + Math.sin(ang + Math.PI / 2) * 10 * side };
      }
    }
    // The Ashrunners make their move.
    if (c.ambushAt !== null && !c.ambushed && c.s >= c.ambushAt && !this.inSettlement(lead.x, lead.y)) this.ambush(c, lead);
    // The ambush ends when the last of them falls.
    if (c.ambushed && lead.data.ambushIds) {
      const left = (lead.data.ambushIds as number[]).map((id) => g.actorById(id)).filter((a) => a && !a.dead);
      if (!left.length) this.ambushBeaten(c, lead);
    }
    if (c.s >= this.length(c)) this.arrive(c);
  }

  /** Ashrunners come out of the roadside ahead and go for the hauler. */
  ambush(c: Caravan, lead: Actor): Actor[] {
    const g = this.g;
    c.ambushed = true;
    const at = this.pointAt(c, c.s + 7);
    const level = Math.max(1, g.levelAt(at.x, at.y));
    const kinds = ['cutthroat', 'bowman', ...(level >= 6 ? ['cutthroat'] : []), ...(level >= 10 ? ['brute'] : [])];
    const out: Actor[] = [];
    kinds.forEach((id, k) => {
      const ang = (k / kinds.length) * Math.PI * 2;
      let x = at.x + Math.cos(ang) * 36, y = at.y + Math.sin(ang) * 30;
      if (!g.passablePx(x, y)) { x = at.x; y = at.y; }
      const a = g.spawnCreature(id, x, y, level, { spawnKey: 'ambush:' + c.id });
      a.targetId = lead.id;
      a.data.provokedBy = lead.id;
      out.push(a);
    });
    lead.data.ambushIds = out.map((a) => a.id);
    g.events.emit('notify', { title: 'Ashrunners on the road!', text: 'They are falling on a Cinder Guild caravan.', kind: 'warning' });
    g.events.emit('sound', { id: 'ambush', x: at.x, y: at.y });
    return out;
  }

  private ambushBeaten(c: Caravan, lead: Actor): void {
    const g = this.g;
    const ids = lead.data.ambushIds as number[];
    lead.data.ambushIds = undefined;
    const helped = !!lead.data.helpedBy;
    if (!helped) return;
    const level = Math.max(1, lead.level);
    const silver = 30 + level * 8;
    g.ps.silver += silver;
    g.ps.rep.guild = (g.ps.rep.guild ?? 0) + 3;
    g.grantXp(20 + level * 10, lead.x, lead.y - 20);
    g.recordDeed('caravan', 1);
    g.events.emit('bark', { actor: lead, text: 'Ember-luck to you, friend!' });
    g.events.emit('notify', { title: 'The Cinder Guild Remembers', text: `${silver} silver for your help on the road, and the Guild's good word.`, kind: 'quest' });
    g.events.emit('sound', { id: 'coins' });
    void ids; void c;
  }

  private withdraw(c: Caravan, ms: Actor[]): void {
    const g = this.g;
    const lead = ms.find((a) => a.data.hauler);
    // An ambush left behind is settled out of sight.
    if (lead?.data.ambushIds) {
      for (const id of lead.data.ambushIds as number[]) { const a = g.actorById(id); if (a && !a.dead) g.despawn(a, false); }
      if (new RNG(hash2(c.id, 0xa4c, g.world.macro.seedNum)).chance(0.3)) this.lose(c);
    }
    for (const a of ms) g.despawn(a, false);
    c.spawned = false;
    c.at = g.time.hours;
  }

  private arrive(c: Caravan): void {
    const g = this.g;
    const lead = this.members(c).find((a) => a.data.hauler);
    const end = lead ?? this.where(c);
    this.outcomes[c.id] = !g.inDungeon && !g.player.dead && dist(end.x, end.y, g.player.x, g.player.y) < 30 * TILE ? 'arrived' : 'arrived_away';
    for (const a of this.members(c)) g.despawn(a, false);
    this.caravans = this.caravans.filter((x) => x !== c);
    const s = g.world.macro.settlements[c.to];
    if (s && !g.inDungeon && Math.hypot(s.x * TILE - g.player.x, s.y * TILE - g.player.y) < (s.radius + 30) * TILE) {
      g.events.emit('log', { text: `A Cinder Guild caravan rolls into ${s.name}.`, kind: 'world' });
    }
  }

  // ---------------------------------------------------------------- deaths
  private onDeath(a: Actor, killerId: number): void {
    const g = this.g;
    // Whoever helps against an ambush earns the Guild's thanks.
    if (a.spawnKey.startsWith('ambush:') && (a.data.playerDamaged || killerId === g.player.id)) {
      const c = this.caravans.find((x) => 'ambush:' + x.id === a.spawnKey);
      const lead = c ? this.members(c).find((m) => m.data.hauler) : undefined;
      if (lead) lead.data.helpedBy = g.player.id;
    }
    if (!a.data.hauler || a.data.despawned) return;
    const c = this.caravans.find((x) => x.id === a.data.caravan);
    if (!c) return;
    this.lose(c);
    // The cargo spills on the road.
    const rng = new RNG(hash2(Math.floor(a.x), Math.floor(a.y), g.world.macro.seedNum ^ 0xc4a0));
    const r = rollLoot(rng, { ilvl: Math.max(1, a.level), rank: 'cache', lootRarity: g.player.stats.lootRarity, silverFind: g.player.stats.silverPct });
    for (const it of r.items) spawnDrop(g, a.x, a.y, it);
    spawnDrop(g, a.x, a.y, createSimple('emberstone', 1 + rng.int(0, 2)));
    if (r.silver > 0) spawnDrop(g, a.x, a.y, null, r.silver);
    const byPlayer = killerId === g.player.id || a.data.playerDamaged;
    if (byPlayer) {
      g.ps.rep.guild = (g.ps.rep.guild ?? 0) - 10;
      g.events.emit('notify', { title: 'A Guild Caravan Plundered', text: 'The cargo is yours. The Cinder Guild will hear of it.', kind: 'warning' });
    } else {
      g.events.emit('notify', { title: 'The Caravan Is Lost', text: 'Its cargo lies spilled on the road.', kind: 'warning' });
    }
    for (const m of this.members(c)) m.data.travel = undefined;
  }

  /** Whether a point is inside a settlement (caravans walk through them, but ambushes never happen there). */
  inSettlement(x: number, y: number): boolean {
    const map = this.g.world.overworld;
    const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
    return map.inBounds(tx, ty) && (map.flags[ty * map.w + tx] & F_SETTLE) !== 0;
  }
}

let ref: CaravanSystem | null = null;
export function caravanSystem(): CaravanSystem | null {
  return ref;
}

export function installCaravans(g: Game): CaravanSystem {
  const s = new CaravanSystem(g);
  s.install();
  ref = s;
  return s;
}
