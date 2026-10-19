import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Actor } from '../src/sim/actor';
import { dealHit } from '../src/sim/combat';
import { Game } from '../src/sim/game';
import type { GameWorld } from '../src/sim/gameworld';
import { itemValue } from '../src/sim/items';
import { MAX_NAMED, MAX_NOTORIOUS, namedSystem } from '../src/sim/named';
import { questSystem } from '../src/sim/quests';
import { applySave, migrate, serialize } from '../src/sim/save';
import { installWorldSystems } from '../src/sim/worldsystems';
import { F_SETTLE, TILE } from '../src/world/tilemap';
import { arena, buildWorld, foe, newGame, run, seedMathRandom, setLevel } from './harness';

/**
 * Named foes: elites that kill you, or that you wound and leave alive, take a
 * name, roam their region, keep their wounds, learn from them, and come back
 * for you. Boards post bounties on them; killing one pays.
 */
let restore: () => void = () => {};
beforeEach(() => { restore = seedMathRandom(52); });
afterEach(() => restore());

let world: GameWorld | null = null;
function game(): Game {
  world ??= buildWorld('named', 512);
  const g = newGame({ world, rngSeed: 8 });
  wilds(g);
  arena(g, 20);
  setLevel(g, 10);
  // The first tick seeds the world's own notorious foes.
  run(g, 1);
  return g;
}

/** Move the player out of the starting settlement (named foes keep out of them). */
function wilds(g: Game): void {
  const p = g.player;
  for (let r = 40; r < 140; r += 6) for (let a = 0; a < 6.28; a += 0.5) {
    const tx = Math.floor(p.x / TILE + Math.cos(a) * r), ty = Math.floor(p.y / TILE + Math.sin(a) * r);
    if (!g.map.inBounds(tx - 21, ty - 21) || !g.map.inBounds(tx + 21, ty + 21)) continue;
    let ok = true;
    for (let y = ty - 21; y <= ty + 21 && ok; y += 3) for (let x = tx - 21; x <= tx + 21 && ok; x += 3) if (g.map.flags[y * g.map.w + x] & F_SETTLE) ok = false;
    if (ok) { p.x = tx * TILE + 8; p.y = ty * TILE + 8; return; }
  }
}

const ns = () => namedSystem()!;
const noGrace = () => { (ns() as unknown as { graceUntil: number }).graceUntil = 0; };

/** Stand beside a named foe's lair and let it show itself. */
function meet(g: Game, id: number): Actor {
  const f = ns().get(id)!;
  noGrace();
  g.player.x = f.x + 60;
  g.player.y = f.y;
  f.moveAt = g.time.hours + 50;
  // (A killing blow starts a hit-stop, during which the world does not tick.)
  let a: Actor | undefined;
  for (let i = 0; i < 120 && !a; i++) { run(g, 1); a = ns().actorOf(f); }
  if (!a) throw new Error('named foe did not appear');
  return a;
}

function killPlayer(g: Game, by: Actor): void {
  g.player.hp = 1;
  g.player.invuln = 0;
  dealHit(g, by, g.player, { dmg: { physical: 9999 }, kind: 'melee', crit: false, canBlock: false });
}

describe('named foes', { timeout: 60000 }, () => {
  it('an elite that kills you takes a name, rises, and comes back hunting you', () => {
    const g = game();
    const p = g.player;
    const before = ns().foes.length;
    const e = foe(g, 'wolf', 40, 0, 10, { rank: 'elite' });
    killPlayer(g, e);
    expect(p.dead).toBe(true);
    expect(ns().foes.length).toBe(before + 1);
    const f = ns().foes[ns().foes.length - 1];
    expect(f.origin).toBe('killer');
    expect(f.epithet).toBe('Bane of Probe');
    expect(f.level).toBe(11);
    expect(f.victories).toBe(1);
    expect(f.defId).toBe('wolf');
    expect(e.dead).toBe(true);
    g.respawnPlayer();
    // Not at once: a breath after you return.
    p.x = f.x + 60; p.y = f.y;
    run(g, 32);
    expect(ns().actorOf(f)).toBeUndefined();
    const a = meet(g, f.id);
    expect(a.name).toBe(f.name);
    expect(a.title).toBe('Bane of Probe');
    expect(a.rank).toBe('champion');
    expect(a.level).toBe(11);
    expect(a.targetId).toBe(p.id);
    expect(a.data.namedInfo).toContain('killed you once');
  });

  it('one that knows you appears from afar unawares, and turns on you when you come close', () => {
    const g = game();
    const p = g.player;
    const e = foe(g, 'wolf', 40, 0, 10, { rank: 'elite' });
    killPlayer(g, e);
    g.respawnPlayer();
    const f = ns().foes[ns().foes.length - 1];
    noGrace();
    f.moveAt = g.time.hours + 50;
    // 25 tiles off: it is there, but it has not found you.
    p.x = f.x + 25 * TILE; p.y = f.y;
    let a: Actor | undefined;
    for (let i = 0; i < 120 && !a; i++) { run(g, 1); a = ns().actorOf(f); }
    expect(a).toBeTruthy();
    a!.brain.think = 999;
    expect(a!.data.provoked).toBeFalsy();
    expect(a!.targetId).not.toBe(p.id);
    // Within its sight and 14 tiles, it comes for you.
    p.x = a!.x + 10 * TILE; p.y = a!.y;
    run(g, 32);
    expect(a!.data.provoked).toBe(true);
    expect(a!.targetId).toBe(p.id);
  });

  it('it keeps its wounds, mends them slowly out of sight, learns what hurt it, and roams its region', () => {
    const g = game();
    const p = g.player;
    const e = foe(g, 'boar', 40, 0, 10, { rank: 'elite' });
    e.hp = e.maxHp * 0.3;
    e.data.playerDamaged = true;
    e.data.dmgByEl = { fire: e.maxHp * 0.6, physical: e.maxHp * 0.1 };
    const f = ns().rise(e, 'survivor')!;
    expect(f).toBeTruthy();
    expect(f.scars).toEqual(['fire']);
    expect(f.hpFrac).toBeCloseTo(0.3, 2);
    expect(f.known).toBe(true);
    // Three hours away from it: it mends 10% an hour.
    p.x = f.x + 60 * TILE;
    f.moveAt = g.time.hours + 50;
    g.time.hours += 3;
    run(g, 32);
    expect(f.hpFrac).toBeCloseTo(0.6, 1);
    // Met again: its wounds are where it left them, and fire no longer bites as deep.
    const a = meet(g, f.id);
    expect(a.hp / a.maxHp).toBeCloseTo(f.hpFrac, 1);
    const fresh = foe(g, 'boar', 30, 30, f.level, { rank: 'champion' });
    expect(a.derived.resist.fire).toBeGreaterThan(fresh.derived.resist.fire + 0.3);
    // A survivor knows you: it comes for you.
    expect(a.targetId).toBe(p.id);
    // Out of sight again, it walks its region from landmark to landmark.
    p.x = f.x + 80 * TILE;
    run(g, 32);
    expect(ns().actorOf(f)).toBeUndefined();
    const spots = new Set<string>();
    for (let k = 0; k < 12; k++) {
      g.time.hours += 0.37;
      ns().roam(f);
      expect(g.regionAt(f.x, f.y)?.id).toBe(f.regionId);
      spots.add(`${Math.round(f.x)},${Math.round(f.y)}`);
    }
    expect(spots.size).toBeGreaterThan(3);
  });

  it('an elite you badly wound and leave behind becomes a survivor', () => {
    const g = game();
    const p = g.player;
    const e = foe(g, 'boar', 40, 0, 10, { rank: 'elite' });
    e.brain.think = 999;
    e.data.playerDamaged = true;
    e.hp = e.maxHp * 0.3;
    const healthy = foe(g, 'boar', -40, 0, 10, { rank: 'elite' });
    healthy.brain.think = 999;
    healthy.data.playerDamaged = true;
    const n0 = ns().foes.length;
    p.x += 45 * TILE;
    run(g, 32);
    expect(e.dead).toBe(true);
    expect(healthy.dead).toBe(false);
    expect(ns().foes.length).toBe(n0 + 1);
    const f = ns().foes[ns().foes.length - 1];
    expect(f.origin).toBe('survivor');
    expect(f.victories).toBe(0);
  });

  it('killing one pays, and revenge pays more; it never comes back', () => {
    const g = game();
    const p = g.player;
    const e = foe(g, 'wolf', 40, 0, 10, { rank: 'elite' });
    killPlayer(g, e);
    g.respawnPlayer();
    const f = ns().foes[ns().foes.length - 1];
    const a = meet(g, f.id);
    const drops0 = g.drops.length;
    a.hp = 1;
    dealHit(g, p, a, { dmg: { physical: 50 }, kind: 'melee', crit: false, canBlock: false });
    expect(a.dead).toBe(true);
    expect(f.dead).toBe(true);
    const items = g.drops.slice(drops0).map((d) => d.item).filter((x) => !!x);
    // One Exalted for the kill and one for the time it beat you (the champion's own loot may add more).
    expect(items.filter((it) => it!.rarity === 'exalted').length).toBeGreaterThanOrEqual(2);
    const trophy = items.find((it) => it!.base === 'trophy')!;
    expect(trophy).toBeTruthy();
    expect(String(trophy.data?.title)).toContain(f.name);
    expect(itemValue(trophy)).toBe(40 + f.level * 12);
    expect(g.ps.deeds.named).toBe(1);
    p.x = f.x + 40; p.y = f.y;
    run(g, 32);
    expect(ns().actorOf(f)).toBeUndefined();
  });

  it('one that kills you again grows', () => {
    const g = game();
    const e = foe(g, 'wolf', 40, 0, 10, { rank: 'elite' });
    killPlayer(g, e);
    g.respawnPlayer();
    const f = ns().foes[ns().foes.length - 1];
    const L = f.level;
    const a = meet(g, f.id);
    killPlayer(g, a);
    expect(f.victories).toBe(2);
    expect(f.level).toBe(L + 1);
    expect(a.dead).toBe(true);
    g.respawnPlayer();
    const b = meet(g, f.id);
    expect(b.level).toBe(L + 1);
    expect(b.data.namedInfo).toContain('2 times');
  });

  it('notice boards post bounties on named foes nearby, and the compass tracks them', () => {
    const g = game();
    const p = g.player;
    const qs = questSystem()!;
    const e = foe(g, 'boar', 40, 0, 10, { rank: 'elite' });
    e.hp = e.maxHp * 0.3;
    const f = ns().rise(e, 'survivor')!;
    // (The only one about: the world's notorious ones are elsewhere.)
    for (const o of ns().foes) if (o !== f) o.dead = true;
    // A settlement of the same region posts it.
    const s = g.world.macro.settlements.find((x) => x.regionId === f.regionId || g.world.macro.regions[x.regionId].neighbors.includes(f.regionId));
    expect(s).toBeTruthy();
    const offer = qs.board(s!.id).offers.find((q) => q.steps[0].kind === 'named');
    expect(offer).toBeTruthy();
    expect(offer!.steps[0].namedId).toBe(f.id);
    f.known = false;
    expect(qs.accept(s!.id, offer!.id)).toBeNull();
    expect(f.known).toBe(true);
    qs.tracked = offer!.id;
    expect(g.compassTarget?.()).toEqual({ x: f.x, y: f.y, kind: 'npc' });
    const a = meet(g, f.id);
    expect(g.compassTarget?.()).toEqual({ x: f.x, y: f.y, kind: 'npc' });
    a.hp = 1;
    dealHit(g, p, a, { dmg: { physical: 50 }, kind: 'melee', crit: false, canBlock: false });
    expect(qs.get(offer!.id)?.status).toBe('done');
  });

  it('the world keeps a few notorious ones of its own, the same each game, and no more than the cap', () => {
    const g1 = game();
    run(g1, 2);
    const a = ns().foes.filter((f) => f.origin === 'notorious');
    for (const f of a) expect(g1.world.macro.regions[f.regionId].level).toBeGreaterThanOrEqual(5);
    const names1 = a.map((f) => f.name + '|' + f.regionId);
    const g2 = game();
    run(g2, 2);
    expect(ns().foes.filter((f) => f.origin === 'notorious').map((f) => f.name + '|' + f.regionId)).toEqual(names1);
    expect(a.length).toBeLessThanOrEqual(MAX_NOTORIOUS);
    // The cap: no more rise while the world is crowded with ones you made.
    while (ns().alive().filter((f) => f.origin !== 'notorious').length < MAX_NAMED) {
      const e = foe(g2, 'boar', 40, 0, 10, { rank: 'elite' });
      e.hp = e.maxHp * 0.2;
      ns().rise(e, 'survivor');
    }
    const e = foe(g2, 'wolf', 40, 0, 10, { rank: 'elite' });
    const n = ns().foes.length;
    killPlayer(g2, e);
    expect(ns().foes.length).toBe(n);
  });

  it('named foes survive a save and load', () => {
    const g = game();
    const e = foe(g, 'wolf', 40, 0, 10, { rank: 'elite' });
    killPlayer(g, e);
    g.respawnPlayer();
    const f = ns().foes[ns().foes.length - 1];
    f.scars = ['storm'];
    f.hpFrac = 0.45;
    const save = JSON.parse(JSON.stringify(serialize(g, 'slot1')));
    const g2 = new Game(g.world, save.ps);
    installWorldSystems(g2);
    applySave(g2, migrate(save));
    const f2 = ns().get(f.id)!;
    expect(f2).toBeTruthy();
    expect(f2.name).toBe(f.name);
    expect(f2.victories).toBe(1);
    expect(f2.scars).toEqual(['storm']);
    expect(f2.hpFrac).toBeCloseTo(0.45, 3);
    expect(f2.spawned).toBe(false);
  });
});
