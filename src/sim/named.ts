import { dist } from '../core/math';
import { RNG, hash2 } from '../core/rng';
import { CREATURE_BY_ID, ELITE_LEADERS, ELITE_MODS } from '../data/creatures';
import { eliteName } from '../world/names';
import { F_SETTLE, TILE } from '../world/tilemap';
import type { Actor } from './actor';
import { recalcCreature } from './creatures';
import { spawnDrop } from './drops';
import type { Game } from './game';
import { createEquipment, createSimple } from './items';
import { pickRelic } from './loot';
import { registerPersist } from './persist';
import { inStartCountry } from './spawner';
import type { Element } from './types';

/**
 * Named foes: enemies that remember you.
 *  - An elite or champion that kills you takes a name (if it had none) and
 *    rises: two levels, a champion's bulk, and the memory of how it beat you.
 *    One that kills you again grows again.
 *  - One you wound badly and leave alive carries the scar and learns: it grows
 *    resistant to the element that hurt it most (at most two lessons).
 *  - A few notorious ones already walk the wilder regions of every world.
 * They roam their region from landmark to landmark, appear when you come near,
 * keep their wounds between meetings (mending slowly), and hunt you on sight
 * once they know you. Notice boards post bounties on them. Killing one pays:
 * an Exalted item, a trophy, and another Exalted item for each time it beat you.
 */
export interface NamedFoe {
  id: number;
  defId: string;
  name: string;
  /** Shown as the title: "Bane of …", "the Scarred", "Scourge of …". */
  epithet: string;
  level: number;
  mods: string[];
  regionId: number;
  /** Where it is now (overworld pixels); where the player last knew it to be. */
  x: number;
  y: number;
  seenX: number;
  seenY: number;
  /** Life carried between meetings, 0..1. */
  hpFrac: number;
  /** Times it has killed the player. */
  victories: number;
  /** Elements it has learned to resist. */
  scars: Element[];
  origin: 'killer' | 'survivor' | 'notorious';
  /** The player knows of it (has met it or taken its bounty). */
  known: boolean;
  dead: boolean;
  /** In-game hour of its next move. */
  moveAt: number;
  /** In-game hour of the last update to hpFrac. */
  mendAt: number;
  spawned?: boolean;
}

/** At most this many living foes risen from your deaths and escapes; no more rise while there are. */
export const MAX_NAMED = 8;
/** At most this many notorious foes in a world. */
export const MAX_NOTORIOUS = 8;
const SPAWN_R = 30 * TILE;
const DESPAWN_R = 48 * TILE;
/** A named foe that knows you turns on you when you come this close in its sight. */
const HUNT_R = 14 * TILE;
/** A survivor: an elite left alive below this share of its life, and this far behind you. */
const SURVIVOR_HP = 0.4;
const SURVIVOR_DIST = 40 * TILE;

const TROPHY_PART: Record<string, string> = {
  beast: 'Fang', undead: 'Skull', human: 'Signet', gloam: 'Shard-heart', elemental: 'Core', insect: 'Mandible',
  construct: 'Core', plant: 'Heartwood', aquatic: 'Scale',
};
const SURVIVOR_EPITHETS = ['the Scarred', 'Who Lived', 'the Twice-Bled', 'Scar-hide', 'the Unfinished'];

class NamedSystem {
  foes: NamedFoe[] = [];
  private serial = 1;
  private seeded = false;
  private checkT = 0;
  /** No named foe shows itself before this simulated time (a breath after a respawn). */
  private graceUntil = 0;

  constructor(readonly g: Game) {}

  install(): void {
    const g = this.g;
    registerPersist(g, {
      key: 'named',
      save: () => ({ foes: this.foes.map((f) => ({ ...f, spawned: false })), serial: this.serial, seeded: this.seeded }),
      load: (d) => {
        const o = d as { foes?: NamedFoe[]; serial?: number; seeded?: boolean };
        this.foes = (o.foes ?? []).map((f) => ({ ...f, spawned: false }));
        this.serial = o.serial ?? this.foes.length + 1;
        this.seeded = !!o.seeded;
      },
    });
    const prevTick = g.onTick;
    g.onTick = (dt) => { if (prevTick) prevTick(dt); this.tick(dt); };
    const prevKill = g.onKill;
    g.onKill = (a) => { prevKill(a); this.onKill(a); };
    const prevDeath = g.onPlayerDeath;
    g.onPlayerDeath = (killer) => { if (prevDeath) prevDeath(killer); this.onPlayerDeath(killer); };
    const prevMarks = g.worldMarks;
    g.worldMarks = () => [...(prevMarks ? prevMarks() : []), ...this.marks()];
    // Slain by something other than the player (a fire, a rival): gone all the same, unpaid.
    // (A death the player earned is paid for in onKill, which runs after this event.)
    g.events.on('death', (d) => {
      const a = d.actor;
      const id = a.data.named as number | undefined;
      const f = id ? this.get(id) : undefined;
      if (!f || f.dead || a.data.reassembled || a.data.despawned) return;
      const killer = d.killerId ? g.actorById(d.killerId) : null;
      if (a.data.playerDamaged || d.killerId === g.player.id || killer?.ownerId === g.player.id) return;
      f.dead = true;
      f.spawned = false;
    });
  }

  get(id: number): NamedFoe | undefined {
    return this.foes.find((f) => f.id === id);
  }

  alive(): NamedFoe[] {
    return this.foes.filter((f) => !f.dead);
  }

  /** The live actor of a spawned foe, if any. */
  actorOf(f: NamedFoe): Actor | undefined {
    return this.g.actors.find((a) => !a.dead && a.data.named === f.id);
  }

  // ---------------------------------------------------------------- the world's own
  /** A few notorious foes in the wilder regions, the same for every game of a world. */
  seed(): void {
    if (this.seeded) return;
    this.seeded = true;
    const g = this.g;
    const m = g.world.macro;
    const start = m.settlements.find((s) => s.isStart);
    const cands = m.regions.filter((reg) => reg.level >= 5 && reg.id !== start?.regionId);
    new RNG(hash2(0x4e4d, m.seedNum, 7)).shuffle(cands);
    let n = 0;
    for (const reg of cands) {
      if (n >= MAX_NOTORIOUS) break;
      const rng = new RNG(hash2(reg.id, 0x4e4d, m.seedNum));
      if (!rng.chance(0.35)) continue;
      // Notorious ones keep out of the starting country (Vey's camp can stand in the next region's plan).
      const pois = m.pois.filter((p) => p.regionId === reg.id && !p.hidden && !inStartCountry(g, p.x * TILE + 8, p.y * TILE + 8));
      const home = pois.length ? rng.pick(pois) : null;
      const fam = home ? g.poiFamilyHint(home.kind) : 'beast';
      const leaders = (ELITE_LEADERS[fam] ?? ELITE_LEADERS.beast).filter((id) => CREATURE_BY_ID[id]);
      if (!leaders.length) continue;
      const tx = home ? home.x : Math.round(reg.cx), ty = home ? home.y : Math.round(reg.cy);
      if (!home && inStartCountry(g, tx * TILE + 8, ty * TILE + 8)) continue;
      this.add({
        defId: rng.pick(leaders), name: eliteName(rng), epithet: `Scourge of ${reg.name}`, level: reg.level + 1,
        mods: this.rollMods(rng, 2), regionId: reg.id, x: tx * TILE + 8, y: ty * TILE + 8, origin: 'notorious', known: false,
      });
      n++;
    }
  }

  private rollMods(rng: RNG, n: number, keep: string[] = []): string[] {
    const pool = ELITE_MODS.map((x) => x.id).filter((id) => !keep.includes(id));
    rng.shuffle(pool);
    return [...keep, ...pool.slice(0, Math.max(0, n - keep.length))];
  }

  private add(o: Pick<NamedFoe, 'defId' | 'name' | 'epithet' | 'level' | 'mods' | 'regionId' | 'x' | 'y' | 'origin' | 'known'> & Partial<NamedFoe>): NamedFoe {
    const g = this.g;
    const f: NamedFoe = {
      id: this.serial++, seenX: o.x, seenY: o.y, hpFrac: 1, victories: 0, scars: [], dead: false,
      moveAt: g.time.hours + 2, mendAt: g.time.hours, ...o,
    };
    this.foes.push(f);
    return f;
  }

  // ---------------------------------------------------------------- per tick
  private tick(dt: number): void {
    const g = this.g;
    this.checkT -= dt;
    if (this.checkT > 0) return;
    this.checkT = 0.5;
    this.seed();
    const p = g.player;
    for (const f of this.foes) {
      if (f.dead) continue;
      if (f.spawned) {
        const a = this.actorOf(f);
        if (!a) { f.spawned = false; continue; }
        f.x = a.x; f.y = a.y;
        f.hpFrac = a.hp / a.maxHp;
        f.mendAt = g.time.hours;
        if (g.inDungeon || p.dead || (dist(a.x, a.y, p.x, p.y) > DESPAWN_R && !g.inView(a.x, a.y, 4 * TILE))) this.withdraw(f, a);
        else this.watch(f, a);
        continue;
      }
      this.mend(f);
      // A notorious one never waits in the starting country (one from an older save walks out of it).
      if (g.time.hours >= f.moveAt || (f.origin === 'notorious' && inStartCountry(g, f.x, f.y))) this.roam(f);
      if (f.origin === 'notorious' && inStartCountry(g, f.x, f.y)) continue;
      // Appears before it could be seen: within its radius, or as it comes on screen.
      if (!g.inDungeon && !p.dead && g.simTime >= this.graceUntil && (dist(f.x, f.y, p.x, p.y) < SPAWN_R || g.inView(f.x, f.y, 3 * TILE))) this.spawn(f);
    }
    if (!g.inDungeon) this.checkSurvivors();
  }

  /** Wounds close slowly while it is out of sight: a tenth of its life an in-game hour. */
  private mend(f: NamedFoe): void {
    const h = this.g.time.hours;
    if (h > f.mendAt) {
      f.hpFrac = Math.min(1, f.hpFrac + (h - f.mendAt) * 0.1);
      f.mendAt = h;
    }
  }

  /** Off-screen, it moves on: to another landmark of its region, or a little way off. */
  roam(f: NamedFoe): void {
    const g = this.g;
    const m = g.world.macro;
    const rng = new RNG(hash2(f.id, Math.floor(g.time.hours * 10), m.seedNum ^ 0x2a11));
    f.moveAt = g.time.hours + rng.range(2, 5);
    const pois = m.pois.filter((p) => p.regionId === f.regionId && !p.hidden);
    for (let k = 0; k < 8; k++) {
      let tx: number, ty: number;
      if (pois.length && rng.chance(0.6)) {
        const poi = rng.pick(pois);
        tx = poi.x + rng.int(-3, 3); ty = poi.y + rng.int(-3, 3);
      } else {
        tx = Math.floor(f.x / TILE) + rng.int(-20, 20); ty = Math.floor(f.y / TILE) + rng.int(-20, 20);
      }
      if (!this.goodTile(tx, ty, f.regionId)) continue;
      if (f.origin === 'notorious' && inStartCountry(g, tx * TILE + 8, ty * TILE + 8)) continue;
      f.x = tx * TILE + 8;
      f.y = ty * TILE + 8;
      return;
    }
  }

  private goodTile(tx: number, ty: number, regionId: number): boolean {
    const g = this.g;
    const map = g.world.overworld;
    if (!map.inBounds(tx, ty) || (map.flags[ty * map.w + tx] & F_SETTLE)) return false;
    if (!g.passablePx(tx * TILE + 8, ty * TILE + 8) && !g.inDungeon) return false;
    return g.regionAt(tx * TILE + 8, ty * TILE + 8)?.id === regionId;
  }

  private spawn(f: NamedFoe): void {
    const g = this.g;
    let tx = Math.floor(f.x / TILE), ty = Math.floor(f.y / TILE);
    if (g.map.flags[ty * g.map.w + tx] & F_SETTLE) { this.roam(f); return; }
    const spot = g.findFreeTileNear(tx, ty);
    if (spot) [tx, ty] = spot;
    const a = g.spawnCreature(f.defId, tx * TILE + 8, ty * TILE + 8, f.level, { rank: 'champion', mods: f.mods, name: f.name, spawnKey: 'named:' + f.id });
    a.title = f.epithet;
    a.data.named = f.id;
    a.data.scars = f.scars;
    a.data.namedInfo = this.memory(f);
    a.homeX = a.x;
    a.homeY = a.y;
    recalcCreature(a);
    a.hp = Math.max(1, a.maxHp * f.hpFrac);
    a.data.dmgByEl = {};
    // Those that know you are looking for you.
    a.data.hunter = f.victories > 0 || f.origin === 'survivor';
    f.spawned = true;
    if (a.data.hunter) g.events.emit('log', { text: 'You have the feeling of being watched.', kind: 'warn' });
    this.watch(f, a);
  }

  /**
   * While it is about: the first time it and you come face to face (or it
   * comes for you) it is announced, and a foe that knows you turns to hunt you
   * once you come within 14 tiles in its sight.
   */
  private watch(f: NamedFoe, a: Actor): void {
    const g = this.g;
    const p = g.player;
    const near = dist(a.x, a.y, p.x, p.y) < HUNT_R && g.losPx(a.x, a.y, p.x, p.y);
    if (near) { f.seenX = a.x; f.seenY = a.y; }
    if (a.data.announced || !(near || a.targetId === p.id)) return;
    a.data.announced = true;
    const wasKnown = f.known;
    f.known = true;
    f.seenX = a.x; f.seenY = a.y;
    if (a.data.hunter) {
      a.data.provoked = true;
      a.targetId = p.id;
      // People and the restless dead say so; everything else shows it.
      const speaks = a.family === 'human' || a.family === 'undead';
      const bark = speaks ? (f.victories > 0 ? 'You again.' : 'I remember you.') : a.family === 'beast' ? '*knows your scent*' : '*knows you*';
      g.events.emit('bark', { actor: a, text: bark });
      g.events.emit('notify', { title: f.name, text: f.victories > 0 ? 'It has found you again.' : 'It carries your scar, and it has found you.', kind: 'warning' });
    } else if (!wasKnown) {
      g.events.emit('notify', { title: `${f.name}, ${f.epithet}`, text: 'A name people lower their voices to say.', kind: 'warning' });
    } else {
      g.events.emit('log', { text: `${f.name} is here.`, kind: 'warn' });
    }
  }

  /** What it remembers, for the target bar. */
  memory(f: NamedFoe): string {
    const parts: string[] = [];
    if (f.victories === 1) parts.push('Has killed you once');
    else if (f.victories > 1) parts.push(`Has killed you ${f.victories} times`);
    if (f.scars.length) parts.push(`Learned to resist ${f.scars.join(' and ')}`);
    return parts.join(' · ');
  }

  /** It leaves your sight (you went away, or it beat you): it keeps its wounds and learns from them. */
  private withdraw(f: NamedFoe, a: Actor): void {
    const g = this.g;
    f.x = a.x; f.y = a.y;
    f.hpFrac = Math.max(0.05, a.hp / a.maxHp);
    f.mendAt = g.time.hours;
    this.learn(f, a);
    f.spawned = false;
    if (!a.dead) g.despawn(a, false);
  }

  /** A meeting in which you hurt it badly teaches it to resist what hurt it most. */
  private learn(f: NamedFoe, a: Actor): void {
    const by = (a.data.dmgByEl ?? {}) as Record<string, number>;
    const total = Object.values(by).reduce((s, v) => s + v, 0);
    if (total < a.maxHp * 0.25 || f.scars.length >= 2) return;
    const el = Object.entries(by).sort((x, y) => y[1] - x[1])[0]?.[0] as Element | undefined;
    if (!el || f.scars.includes(el)) return;
    f.scars.push(el);
    this.g.events.emit('log', { text: `${f.name} will remember the bite of ${el}.`, kind: 'warn' });
  }

  // ---------------------------------------------------------------- how they are made
  private onPlayerDeath(killer: Actor | null): void {
    const g = this.g;
    this.graceUntil = g.simTime + 90;
    const p = g.player;
    if (killer && !killer.isPlayer) {
      const id = killer.data.named as number | undefined;
      const f = id ? this.get(id) : undefined;
      if (f && !f.dead) {
        // It beat you again, and grows on it.
        f.victories++;
        // It grows, but not out of all reach: at most four levels above you.
        f.level = Math.min(f.level + 1, Math.max(f.level, g.ps.level + 4));
        this.learn(f, killer);
        f.x = killer.x; f.y = killer.y;
        f.hpFrac = 1;
        f.spawned = false;
        g.despawn(killer, false);
        g.events.emit('notify', { title: f.name, text: 'It grows stronger on your defeat.', kind: 'warning' });
      } else if (this.canRise(killer)) {
        this.rise(killer, 'killer');
      }
    }
    // The ones you hurt and could not finish.
    for (const a of g.actors) {
      if (a === killer || a.dead || !this.canRise(a) || !a.data.playerDamaged || a.hp > a.maxHp * SURVIVOR_HP) continue;
      if (dist(a.x, a.y, p.x, p.y) < 320) this.rise(a, 'survivor');
    }
  }

  /** Elites and champions can rise; bosses, minions, phantoms and Terrors cannot. */
  private canRise(a: Actor): boolean {
    return !a.isPlayer && !a.npc && !a.ownerId && !a.data.named && (a.rank === 'elite' || a.rank === 'champion')
      && !a.tags.has('phantom') && !a.tags.has('terror') && !!CREATURE_BY_ID[a.defId] && a.faction !== 'player'
      && this.alive().filter((f) => f.origin !== 'notorious').length < MAX_NAMED;
  }

  /** An elite or champion becomes a named foe; the actor leaves, to return when you come near again. */
  rise(a: Actor, origin: 'killer' | 'survivor'): NamedFoe | null {
    const g = this.g;
    // Where it will walk: the region around it, or around the dungeon it was in.
    let x = a.x, y = a.y;
    if (g.inDungeon) {
      const poiId = Number(g.mapId.split(':')[1]);
      const poi = g.world.macro.pois[poiId];
      if (!poi) return null;
      x = poi.x * TILE + 8; y = poi.y * TILE + 8;
    }
    const reg = g.regionAt(x, y);
    if (!reg) return null;
    const rng = new RNG(hash2(a.id, Math.floor(g.simTime), g.world.macro.seedNum ^ 0x51d3));
    const name = a.rank === 'champion' ? a.name : eliteName(rng);
    const who = g.ps.name || 'the Wayfarer';
    const f = this.add({
      defId: a.defId, name, epithet: origin === 'killer' ? `Bane of ${who}` : rng.pick(SURVIVOR_EPITHETS),
      // A killer rises a level (and to a champion's bulk), at most three above you; a survivor keeps its own.
      level: origin === 'killer' ? Math.min(a.level + 1, Math.max(a.level, g.ps.level + 3)) : a.level,
      mods: this.rollMods(rng, Math.max(2, a.eliteMods.length), a.eliteMods),
      regionId: reg.id, x, y, origin, known: true, victories: origin === 'killer' ? 1 : 0,
      hpFrac: origin === 'killer' ? 1 : Math.max(0.1, a.hp / a.maxHp),
    });
    this.learn(f, a);
    g.despawn(a, false);
    if (origin === 'killer') {
      g.events.emit('notify', { title: `${f.name}, ${f.epithet}`, text: 'It took your measure. It will remember you, and it will be waiting.', kind: 'warning' });
    } else {
      g.events.emit('notify', { title: `${f.name}, ${f.epithet}`, text: 'It got away with your mark on it. It will not forget.', kind: 'warning' });
    }
    return f;
  }

  /** Elites you badly wounded and left behind become survivors. */
  private checkSurvivors(): void {
    const g = this.g;
    const p = g.player;
    if (p.dead) return;
    for (const a of g.actors) {
      if (a.dead || !a.data.playerDamaged || a.hp > a.maxHp * SURVIVOR_HP || !this.canRise(a)) continue;
      if (dist(a.x, a.y, p.x, p.y) > SURVIVOR_DIST) this.rise(a, 'survivor');
    }
  }

  // ---------------------------------------------------------------- the end of one
  private onKill(a: Actor): void {
    const id = a.data.named as number | undefined;
    const f = id ? this.get(id) : undefined;
    if (!f || f.dead) return;
    const g = this.g;
    f.dead = true;
    f.spawned = false;
    const rng = new RNG(hash2(f.id, Math.floor(g.simTime), 0x9a3e));
    const L = f.level;
    spawnDrop(g, a.x, a.y, createEquipment(rng, L, { rarity: 'exalted', quality: 0.2 }));
    // Revenge pays: another Exalted item for each time it beat you (two at most).
    for (let k = 0; k < Math.min(2, f.victories); k++) spawnDrop(g, a.x, a.y, createEquipment(rng, L, { rarity: 'exalted', quality: 0.2 }));
    const part = TROPHY_PART[a.family] ?? 'Token';
    spawnDrop(g, a.x, a.y, createSimple('trophy', 1, { title: `${f.name}'s ${part}`, value: 40 + L * 12 }));
    if (rng.chance(0.12)) {
      const rid = pickRelic(rng, { ilvl: L, rank: 'champion', lootRarity: 0, silverFind: 0, foundRelics: new Set(g.ps.foundRelics) });
      if (rid) spawnDrop(g, a.x, a.y, createEquipment(rng, L, { relicId: rid }));
    }
    spawnDrop(g, a.x, a.y, null, Math.round((30 + L * 10) * (1 + f.victories)));
    g.grantXp(80 + L * 25, a.x, a.y - 20);
    g.recordDeed('named', 1);
    const reg = g.world.macro.regions[f.regionId]?.name ?? 'the wilds';
    g.events.emit('notify', { title: `${f.name} is dead`, text: f.victories > 0 ? 'Vengeance. It will not boast of you again.' : `${reg} breathes easier.`, kind: 'discovery' });
    g.events.emit('flash', { color: 0xffd080, alpha: 0.3 });
  }

  // ---------------------------------------------------------------- maps
  private marks(): { x: number; y: number; kind: 'named'; label: string }[] {
    if (this.g.inDungeon) return [];
    return this.alive().filter((f) => f.known && !f.spawned).map((f) => ({ x: f.seenX, y: f.seenY, kind: 'named' as const, label: `${f.name} (last seen)` }));
  }

  /** Living foes that roam a region (for bounties). */
  inRegion(regionId: number): NamedFoe[] {
    return this.alive().filter((f) => f.regionId === regionId);
  }

  /** A bounty taken: the hunters' word tells you where it was last seen. */
  heardOf(f: NamedFoe): void {
    f.known = true;
    f.seenX = f.x;
    f.seenY = f.y;
  }
}

let ref: NamedSystem | null = null;
export function namedSystem(): NamedSystem | null {
  return ref;
}

export function installNamed(g: Game): NamedSystem {
  const s = new NamedSystem(g);
  s.install();
  ref = s;
  return s;
}
