import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { RELIC_BY_ID } from '../src/data/relics';
import type { Actor } from '../src/sim/actor';
import { AMBUSH, dealHit } from '../src/sim/combat';
import { dreadSystem } from '../src/sim/dread';
import type { Game } from '../src/sim/game';
import type { GameWorld } from '../src/sim/gameworld';
import { doInteract, findInteract } from '../src/sim/interact';
import { Item, createEquipment } from '../src/sim/items';
import { BRIGHT } from '../src/sim/light';
import { rollLoot } from '../src/sim/loot';
import { addItem } from '../src/sim/player';
import { arena, buildWorld, foe, newGame, run, seedMathRandom, setLevel } from './harness';

/**
 * The pass 3 relics: each is built on one of the pass 3 systems (ambush,
 * shield guards, Umbral caches, Terror, ember-falls). Each test equips the
 * awakened relic and checks its power through the real game code.
 */
let restore: () => void = () => {};
beforeEach(() => { restore = seedMathRandom(41); });
afterEach(() => restore());

let world: GameWorld | null = null;
function game(): Game {
  world ??= buildWorld('relics', 512);
  const g = newGame({ world, rngSeed: 6 });
  arena(g, 30);
  setLevel(g, 14);
  return g;
}

/** Equip an awakened relic. */
function giveRelic(g: Game, id: string): Item {
  const it = createEquipment(new RNG(3), 16, { relicId: id });
  it.dormant = undefined;
  addItem(g.ps, it);
  const r = g.equip(it.uid);
  if (r) throw new Error(`equip ${id}: ${r}`);
  g.recalcPlayerNow();
  return it;
}

/** A sturdy target that stands still. */
function target(g: Game, id: string, dx: number, dy: number): Actor {
  const a = foe(g, id, dx, dy, 14);
  a.data.lifeMult = 40;
  a.statsDirty = true;
  run(g, 1);
  a.hp = a.maxHp;
  a.data.immune = [];
  a.brain.think = 999;
  a.brain.perceive = 999;
  return a;
}

const blow = () => ({ dmg: { physical: 50 }, kind: 'melee' as const, crit: false, poise: 10 });

describe('pass 3 relics', { timeout: 60000 }, () => {
  it('Kiss of the Quiet: ambushes always crit and terrify, and a kill from ambush hides you', () => {
    const g = game();
    const p = g.player;
    giveRelic(g, 'quietkiss');
    const aware = target(g, 'brute', 20, 0);
    aware.targetId = p.id;
    const base = dealHit(g, p, aware, blow()).dealt;
    const t = target(g, 'brute', -20, 0);
    t.targetId = 0;
    const amb = dealHit(g, p, t, blow()).dealt;
    expect(amb / base).toBeCloseTo(AMBUSH * p.derived.critMult, 2);
    expect(t.hasStatus('feared')).toBe(true);
    expect(g.ps.deeds.ambush).toBe(1);
    // A kill from ambush: veiled, and whoever hunts you from afar loses you.
    const hunter = target(g, 'brute', 0, 90);
    hunter.targetId = p.id;
    hunter.data.provoked = true;
    const weak = target(g, 'brute', 0, -20);
    weak.targetId = 0;
    weak.hp = 5;
    dealHit(g, p, weak, blow());
    expect(weak.dead).toBe(true);
    expect(p.hasStatus('veiled')).toBe(true);
    expect(hunter.targetId).toBe(0);
    expect(hunter.data.provoked).toBe(false);
    // An ordinary kill (the target knew you) does not.
    g.removeStatusFrom(p, 'veiled');
    hunter.targetId = p.id;
    aware.hp = 5;
    dealHit(g, p, aware, blow());
    expect(aware.dead).toBe(true);
    expect(p.hasStatus('veiled')).toBe(false);
    expect(hunter.targetId).toBe(p.id);
  });

  it('Gatebreaker: a raised guard falls three times as fast and leaves its bearer Sundered', () => {
    const blowsToBreak = (relic: boolean) => {
      const g = game();
      if (relic) giveRelic(g, 'gatebreaker');
      const p = g.player;
      const k = target(g, 'skeleton_knight', 24, 0);
      k.targetId = p.id;
      let broken = false;
      g.events.on('callout', (c) => { if (c.text === 'GUARD BROKEN') broken = true; });
      let n = 0;
      while (!broken && n < 60) { k.action = null; k.facing = Math.PI; dealHit(g, p, k, { ...blow(), poise: 12 }); n++; }
      return { n, k, g, broken };
    };
    const plain = blowsToBreak(false), gb = blowsToBreak(true);
    expect(plain.broken && gb.broken).toBe(true);
    expect(gb.n).toBeLessThanOrEqual(Math.ceil(plain.n / 3) + 1);
    expect(gb.n).toBeLessThan(plain.n);
    expect(gb.k.status('sundered')?.stacks).toBe(5);
    expect(gb.k.status('sundered')?.power).toBe(12);
    expect(plain.k.hasStatus('sundered')).toBe(false);
    expect(gb.g.ps.deeds.guardbreak).toBe(1);
  });

  it('the Hollow Lantern shows and opens Umbral caches from 25 Dread', () => {
    world ??= buildWorld('relics', 512);
    const g = newGame({ world, rngSeed: 6 });
    setLevel(g, 14);
    const ds = dreadSystem()!;
    const p = g.player;
    g.spawnTimer = 1e9;
    g.actors = g.actors.filter((a) => a.isPlayer);
    g.time.hours = 24 + 1;
    g.ps.lanternLit = false;
    // A cache in a dark spot (some stand by a camp fire).
    let c = null;
    for (const x of ds.caches()) {
      p.x = x.x; p.y = x.y + 14;
      p.facing = -Math.PI / 2;
      run(g, 10);
      if (g.lightAt(x.x, x.y) < BRIGHT) { c = x; break; }
    }
    expect(c).toBeTruthy();
    g.ps.dread = 30;
    run(g, 2);
    g.ps.dread = 30;
    expect(ds.visibility(c!)).toBeLessThan(1);
    expect(findInteract(g)?.kind).not.toBe('hook');
    giveRelic(g, 'hollowlantern');
    g.ps.lanternLit = false;
    expect(ds.visibility(c!)).toBe(1);
    const t = findInteract(g);
    expect(t?.kind).toBe('hook');
    doInteract(g, t!);
    expect(ds.caches().some((x) => x.id === c!.id)).toBe(false);
    expect(g.ps.deeds.umbral).toBe(1);
  });

  it('Heart of the Terror: Terror costs no Life, and kills at Terror mend and calm', () => {
    const g = game();
    const p = g.player;
    g.ps.dread = 80;
    g.recalcPlayerNow();
    const shortened = p.maxHp;
    giveRelic(g, 'terrorheart');
    g.ps.dread = 0;
    g.recalcPlayerNow();
    const calm = p.maxHp;
    g.ps.dread = 80;
    g.recalcPlayerNow();
    expect(p.maxHp).toBe(calm);
    expect(p.maxHp).toBeGreaterThan(shortened);
    p.hp = p.maxHp * 0.5;
    const hp0 = p.hp;
    const e = target(g, 'brute', 20, 0);
    e.targetId = p.id;
    e.hp = 5;
    g.ps.dread = 80;
    dealHit(g, p, e, blow());
    expect(e.dead).toBe(true);
    // 6% of Life, through Dread's weaker healing.
    expect(p.hp - hp0).toBeCloseTo(p.maxHp * 0.06 * (1 + p.stats.healingPct / 100), 0);
    expect(g.ps.dread).toBe(75);
    // Below Terror, nothing.
    const e2 = target(g, 'brute', -20, 0);
    e2.targetId = p.id;
    e2.hp = 5;
    g.ps.dread = 60;
    const hp1 = p.hp;
    dealHit(g, p, e2, blow());
    expect(e2.dead).toBe(true);
    expect(p.hp).toBe(hp1);
    expect(g.ps.dread).toBe(60);
    // Its trial counts the seconds spent at Terror.
    for (let i = 0; i < 130; i++) { g.ps.dread = 80; run(g, 1); }
    expect(g.ps.deeds.terror_s).toBeGreaterThanOrEqual(2);
  });

  it('Star-iron Band: radiance lays any enemy open for two seconds', () => {
    const g = game();
    giveRelic(g, 'stariron');
    const p = g.player;
    const e = target(g, 'brute', 20, 0);
    dealHit(g, p, e, { dmg: { physical: 10 }, kind: 'melee', crit: false });
    expect(e.hasStatus('exposed')).toBe(false);
    dealHit(g, p, e, { dmg: { radiance: 10 }, kind: 'spell', crit: false });
    expect(e.hasStatus('exposed')).toBe(true);
    run(g, 60);
    expect(e.hasStatus('exposed')).toBe(true);
    run(g, 90);
    expect(e.hasStatus('exposed')).toBe(false);
  });

  it('the Terror and the fallen sun keep relics no one else carries', () => {
    const rng = new RNG(5);
    for (let i = 0; i < 300; i++) {
      const r = rollLoot(rng, { ilvl: 20, rank: 'boss', lootRarity: 200, silverFind: 0 });
      expect(r.items.some((x) => x.relic === 'terrorheart' || x.relic === 'stariron')).toBe(false);
    }
    let bands = 0;
    for (let i = 0; i < 300; i++) {
      const r = rollLoot(rng, { ilvl: 12, rank: 'emberfall', lootRarity: 0, silverFind: 0, source: 'emberfall' });
      if (r.items.some((x) => x.relic === 'stariron')) bands++;
    }
    expect(bands).toBeGreaterThan(3);
    const g = game();
    let hearts = 0;
    for (let k = 0; k < 12; k++) {
      const t = foe(g, 'terror', 40, 0, 12);
      g.drops = [];
      t.hp = 1;
      g.kill(t, g.player, { dmg: { physical: 5 }, kind: 'melee', crit: false });
      if (g.drops.some((d) => d.item?.relic === 'terrorheart')) hearts++;
      run(g, 61);
    }
    expect(hearts).toBeGreaterThan(1);
  });

  it('each pass 3 relic wakes when its trial is done', () => {
    const g = game();
    for (const id of ['quietkiss', 'gatebreaker', 'hollowlantern', 'terrorheart', 'stariron']) {
      const r = RELIC_BY_ID[id];
      const it = createEquipment(new RNG(3), 16, { relicId: id });
      expect(it.dormant).toBe(0);
      addItem(g.ps, it);
      expect(g.equip(it.uid)).toBeFalsy();
      g.recordDeed(r.trial.deed, r.trial.goal - 1);
      expect(it.dormant).toBe(r.trial.goal - 1);
      g.recordDeed(r.trial.deed, 1);
      expect(it.dormant).toBeUndefined();
    }
  });
});
