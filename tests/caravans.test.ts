import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import type { Actor } from '../src/sim/actor';
import { MAX_CARAVANS, caravanSystem } from '../src/sim/caravans';
import { dealHit } from '../src/sim/combat';
import { Game } from '../src/sim/game';
import type { GameWorld } from '../src/sim/gameworld';
import { applySave, migrate, serialize } from '../src/sim/save';
import { installWorldSystems } from '../src/sim/worldsystems';
import { questSystem } from '../src/sim/quests';
import { F_SETTLE, TILE } from '../src/world/tilemap';
import { buildWorld, newGame, run, seedMathRandom, setLevel } from './harness';

/**
 * Cinder Guild caravans walk the roads between settlements; Ashrunners fall
 * on some of them. Helping pays; a fallen hauler spills the cargo.
 */
let restore: () => void = () => {};
beforeEach(() => { restore = seedMathRandom(64); });
afterEach(() => restore());

let world: GameWorld | null = null;
function game(): Game {
  world ??= buildWorld('caravans', 512);
  const g = newGame({ world, rngSeed: 3 });
  setLevel(g, 8);
  // No ambient spawns, but not the arena switch (1e9) that also stops caravans.
  g.spawnTimer = 1e7;
  run(g, 1);
  return g;
}
const cs = () => caravanSystem()!;

/** The longest road, and a caravan set out on it (the system's own departures cleared). */
function caravanOnLongRoad(g: Game) {
  const roads = cs().roadInfo();
  const ri = roads.map((r, i) => ({ r, i })).filter((x) => x.r.a !== x.r.b).sort((a, b) => b.r.len - a.r.len)[0].i;
  cs().caravans = [];
  const c = cs().depart(new RNG(1), ri)!;
  c.ambushAt = null;
  return c;
}

/** Stand by a point along the trip that is outside any settlement. */
function standOnRoad(g: Game, c: ReturnType<typeof caravanOnLongRoad>, frac: number): { x: number; y: number } {
  const len = cs().length(c);
  for (let f = frac; f < 0.95; f += 0.02) {
    const at = cs().pointAt(c, len * f);
    const tx = Math.floor(at.x / TILE), ty = Math.floor(at.y / TILE);
    if (g.passablePx(at.x, at.y) && !(g.map.flags[ty * g.map.w + tx] & F_SETTLE)) {
      c.s = len * f;
      g.player.x = at.x + 40; g.player.y = at.y;
      return at;
    }
  }
  throw new Error('no open road');
}

function members(g: Game, id: number): Actor[] {
  return g.actors.filter((a) => !a.dead && a.data.caravan === id);
}

describe('caravans', { timeout: 60000 }, () => {
  it('caravans set out between settlements, walk the roads out of sight, and arrive', () => {
    const g = game();
    expect(cs().roadInfo().length).toBeGreaterThan(0);
    g.player.x = 8; g.player.y = 8; // far from every road
    // Departures over a few in-game days, never more than three at once.
    let seen = 0;
    for (let k = 0; k < 40; k++) {
      g.time.hours += 1.5;
      run(g, 31);
      seen = Math.max(seen, cs().active().length);
      expect(cs().active().length).toBeLessThanOrEqual(MAX_CARAVANS);
    }
    expect(seen).toBeGreaterThan(0);
    // One trip: it advances with time and reaches the other end.
    const c = caravanOnLongRoad(g);
    const len = cs().length(c);
    g.time.hours += 1;
    run(g, 31);
    expect(c.s).toBeGreaterThan(50);
    g.time.hours += len / 90 + 1;
    run(g, 31);
    expect(cs().caravans.includes(c)).toBe(false);
    const ends = cs().roadInfo()[c.road];
    expect([ends.a, ends.b]).toContain(c.to);
    expect(c.from).not.toBe(c.to);
  });

  it('near you a caravan is real: a hauler walks the road toward its destination and two sellswords keep close', () => {
    const g = game();
    const c = caravanOnLongRoad(g);
    standOnRoad(g, c, 0.4);
    run(g, 31);
    const ms = members(g, c.id);
    expect(ms.length).toBe(3);
    const lead = ms.find((a) => a.data.hauler)!;
    expect(lead.defId).toBe('hauler');
    expect(ms.filter((a) => a.defId === 'sellsword').length).toBe(2);
    expect(g.hostile(g.player, lead)).toBe(false);
    const dest = cs().pointAt(c, cs().length(c));
    const d0 = Math.hypot(lead.x - dest.x, lead.y - dest.y);
    const s0 = c.s;
    for (let i = 0; i < 20; i++) { run(g, 31); g.player.x = lead.x + 40; g.player.y = lead.y; }
    expect(Math.hypot(lead.x - dest.x, lead.y - dest.y)).toBeLessThan(d0 - 40);
    expect(c.s).toBeGreaterThan(s0);
    for (const s of ms.filter((a) => a !== lead)) expect(Math.hypot(s.x - lead.x, s.y - lead.y)).toBeLessThan(80);
    // Walk away: they withdraw, and the trip goes on out of sight.
    g.player.x += 60 * TILE;
    run(g, 31);
    expect(members(g, c.id).length).toBe(0);
    expect(c.spawned).toBe(false);
  });

  it('Ashrunners fall on a caravan; drive them off and the Guild pays', () => {
    const g = game();
    const c = caravanOnLongRoad(g);
    standOnRoad(g, c, 0.4);
    run(g, 31);
    const lead = members(g, c.id).find((a) => a.data.hauler)!;
    lead.data.lifeMult = 20; lead.statsDirty = true; run(g, 1); lead.hp = lead.maxHp;
    const raiders = cs().ambush(c, lead);
    expect(raiders.length).toBeGreaterThanOrEqual(2);
    for (const r of raiders) { expect(r.faction).toBe('ashrunners'); expect(r.targetId).toBe(lead.id); expect(g.hostile(r, lead)).toBe(true); }
    const silver0 = g.ps.silver, rep0 = g.ps.rep.guild ?? 0;
    for (const r of raiders) { r.hp = 5; dealHit(g, g.player, r, { dmg: { physical: 50 }, kind: 'melee', crit: false, canBlock: false }); }
    expect(raiders.every((r) => r.dead)).toBe(true);
    // (Killing blows start hit-stops, during which world systems do not tick.)
    run(g, 90);
    expect(g.ps.silver).toBeGreaterThan(silver0);
    expect(g.ps.rep.guild).toBe(rep0 + 3);
    expect(g.ps.deeds.caravan).toBe(1);
  });

  it('a fallen hauler spills the cargo; plundering a caravan costs the Guild\'s good will', () => {
    const g = game();
    const c = caravanOnLongRoad(g);
    standOnRoad(g, c, 0.4);
    run(g, 31);
    const lead = members(g, c.id).find((a) => a.data.hauler)!;
    const drops0 = g.drops.length;
    const rep0 = g.ps.rep.guild ?? 0;
    lead.hp = 1;
    dealHit(g, g.player, lead, { dmg: { physical: 50 }, kind: 'melee', crit: false, canBlock: false });
    expect(lead.dead).toBe(true);
    expect(c.lost).toBe(true);
    expect(g.drops.length).toBeGreaterThan(drops0);
    expect(g.drops.slice(drops0).some((d) => d.item?.base === 'emberstone')).toBe(true);
    expect(g.ps.rep.guild).toBe(rep0 - 10);
    run(g, 90);
    expect(cs().caravans.includes(c)).toBe(false);
  });

  it('caravans on the road survive a save and load', () => {
    const g = game();
    const c = caravanOnLongRoad(g);
    c.s = 77;
    const save = JSON.parse(JSON.stringify(serialize(g, 'slot1')));
    const g2 = new Game(g.world, save.ps);
    installWorldSystems(g2);
    applySave(g2, migrate(save));
    const c2 = cs().caravans.find((x) => x.id === c.id)!;
    expect(c2).toBeTruthy();
    expect(c2.road).toBe(c.road);
    expect(c2.s).toBeCloseTo(77, 3);
    expect(c2.spawned).toBe(false);
  });

  /** A notice board with an escort posting, and the posting. */
  function escortOffer(g: Game) {
    const qs = questSystem()!;
    for (const s of g.world.macro.settlements) {
      const q = qs.board(s.id).offers.find((x) => x.steps[0].kind === 'escort');
      if (q) return { s, q, qs };
    }
    throw new Error('no escort posted anywhere');
  }

  it('an escort contract sets a caravan off, and walking in beside it pays', () => {
    const g = game();
    const { s, q, qs } = escortOffer(g);
    expect(qs.accept(s.id, q.id)).toBeNull();
    const c = cs().caravans.find((x) => x.id === q.steps[0].caravanId)!;
    expect(c).toBeTruthy();
    expect(c.from).toBe(s.id);
    expect(c.escort).toBe(q.id);
    expect(c.ambushAt).not.toBeNull();
    // Skip to the last stretch of the road (the ambush already behind it), the player alongside.
    const len = cs().length(c);
    c.s = len - 6;
    c.ambushed = true;
    const end = cs().pointAt(c, len);
    g.player.x = end.x + 30; g.player.y = end.y;
    const silver0 = g.ps.silver;
    for (let i = 0; i < 40 && qs.get(q.id)?.status === 'active'; i++) run(g, 31);
    expect(cs().outcome(c.id)).toBe('arrived');
    expect(qs.get(q.id)?.status).toBe('done');
    expect(g.ps.silver).toBeGreaterThan(silver0);
  });

  it('an escort fails if the caravan is lost, or arrives without you', () => {
    const g = game();
    const { s, q, qs } = escortOffer(g);
    expect(qs.accept(s.id, q.id)).toBeNull();
    const c = cs().caravans.find((x) => x.id === q.steps[0].caravanId)!;
    // Out of sight it reaches the far end on its own: the contract is failed.
    g.player.x = 8; g.player.y = 8;
    g.time.hours += cs().length(c) / 90 + 1;
    run(g, 62);
    expect(cs().outcome(c.id)).toBe('arrived_away');
    expect(qs.get(q.id)?.status).toBe('failed');
  });
});
