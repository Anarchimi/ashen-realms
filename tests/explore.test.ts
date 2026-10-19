import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { useItem } from '../src/sim/consumables';
import { exploreSystem } from '../src/sim/explore';
import { doInteract, findInteract } from '../src/sim/interact';
import { createSimple } from '../src/sim/items';
import { rollLoot } from '../src/sim/loot';
import { addItem, countItem } from '../src/sim/player';
import { questSystem } from '../src/sim/quests';
import { serialize, applySave } from '../src/sim/save';
import { Game } from '../src/sim/game';
import { installWorldSystems } from '../src/sim/worldsystems';
import { O } from '../src/world/defs';
import { TILE } from '../src/world/tilemap';
import { buildWorld, newGame, run, seedMathRandom } from './harness';

/**
 * Reasons to go somewhere: treasure maps that lead to hidden caches, and
 * ember-falls that come down within sight.
 */
let restore: () => void = () => {};
beforeEach(() => { restore = seedMathRandom(55); });
afterEach(() => restore());

describe('exploration', { timeout: 60000 }, () => {
  it('a treasure map becomes a tracked quest that digging up its cache completes', () => {
    const g = newGame({ seed: 'explore-map', rngSeed: 2 });
    run(g, 130);
    const map = createSimple('treasuremap');
    addItem(g.ps, map);
    expect(useItem(g, map)).toBe(true);
    expect(countItem(g.ps, 'treasuremap')).toBe(0);
    const qs = questSystem()!;
    const q = qs.quests.find((x) => x.id.startsWith('tmap_'))!;
    expect(q).toBeTruthy();
    expect(qs.tracked).toBe(q.id);
    const target = g.compassTarget!()!;
    expect(target).toBeTruthy();
    expect((g.worldMarks?.() ?? []).some((m) => m.kind === 'treasure')).toBe(true);
    // Walk up to the cache and dig.
    const poi = g.world.macro.pois[Number(q.id.slice(5))];
    expect(g.map.objAt(poi.x, poi.y)).toBe(O.cache);
    const xp0 = g.ps.xp + g.ps.level * 100000;
    g.player.x = poi.x * TILE + 8;
    g.player.y = poi.y * TILE + 22;
    g.player.facing = -Math.PI / 2;
    run(g, 2);
    const t = findInteract(g);
    expect(t?.text).toBe('Dig here');
    doInteract(g, t!);
    run(g, 40);
    expect(q.status).toBe('done');
    expect(g.ps.xp + g.ps.level * 100000).toBeGreaterThan(xp0);
  });

  it('a map with nothing left to find is not used up', () => {
    const g = newGame({ seed: 'explore-map', rngSeed: 2 });
    for (const p of g.world.macro.pois) if (p.kind === 'cache') g.map.setState(p.x, p.y, 1);
    const map = createSimple('treasuremap');
    addItem(g.ps, map);
    expect(useItem(g, map)).toBe(false);
    expect(countItem(g.ps, 'treasuremap')).toBe(1);
  });

  it('treasure maps turn up in chests, corpses and on people', () => {
    const rng = new RNG(4);
    const count = (rank: 'chest' | 'corpse' | 'normal', family?: 'human' | 'beast') => {
      let n = 0;
      for (let k = 0; k < 3000; k++) n += rollLoot(rng, { ilvl: 8, rank, family, lootRarity: 0, silverFind: 0 }).items.filter((i) => i.base === 'treasuremap').length;
      return n / 3000;
    };
    expect(count('chest')).toBeGreaterThan(0.03);
    expect(count('corpse')).toBeGreaterThan(0.05);
    expect(count('normal', 'human')).toBeGreaterThan(0.01);
    expect(count('normal', 'beast')).toBe(0);
  });

  it('an ember-fall comes down nearby, draws guardians and can be gathered', () => {
    const g = newGame({ seed: 'explore-ember', rngSeed: 3 });
    const ex = exploreSystem()!;
    let streak = false;
    g.events.on('streak', () => { streak = true; });
    // Step away from the starting village first.
    g.player.x += 40 * TILE;
    run(g, 2);
    expect(ex.fall()).toBe(true);
    expect(streak).toBe(true);
    const e = ex.ember!;
    run(g, 40);
    expect(g.lights.some((l) => Math.hypot(l.x - e.x, l.y + 6 - e.y) < 2)).toBe(true);
    // Approach: the light has drawn something in.
    g.godMode = true;
    g.player.x = e.x; g.player.y = e.y + 20; g.player.facing = -Math.PI / 2;
    run(g, 2);
    expect(g.actors.filter((a) => !a.dead && a.spawnKey === 'emberfall').length).toBeGreaterThanOrEqual(2);
    g.ps.fuel = 10;
    g.ps.dread = 40;
    const t = findInteract(g);
    expect(t?.text).toBe('Gather the fallen ember');
    const d0 = g.drops.length;
    doInteract(g, t!);
    expect(ex.ember).toBeNull();
    expect(g.ps.fuel).toBe(100);
    expect(g.ps.dread).toBe(0);
    const got = g.drops.slice(d0).map((d) => d.item?.base);
    expect(got).toContain('emberstone');
  });

  it('an ember-fall burns out if nobody comes', () => {
    const g = newGame({ seed: 'explore-ember', rngSeed: 3 });
    const ex = exploreSystem()!;
    g.player.x += 40 * TILE;
    run(g, 2);
    ex.fall();
    expect(ex.ember).not.toBeNull();
    ex.ember!.until = g.simTime + 1;
    run(g, 90);
    expect(ex.ember).toBeNull();
  });

  it('a treasure quest survives saving; a passing ember-fall does not', () => {
    const g = newGame({ seed: 'explore-map', rngSeed: 2 });
    run(g, 130);
    const map = createSimple('treasuremap');
    addItem(g.ps, map);
    useItem(g, map);
    g.player.x += 40 * TILE;
    run(g, 2);
    exploreSystem()!.fall();
    const s = JSON.parse(JSON.stringify(serialize(g, 'slot1')));
    const world = buildWorld(s.settings.seed, s.settings.size);
    const g2 = new Game(world, s.ps);
    installWorldSystems(g2);
    applySave(g2, s);
    expect(questSystem()!.quests.some((q) => q.id.startsWith('tmap_') && q.status === 'active')).toBe(true);
    expect(exploreSystem()!.ember).toBeNull();
  });
});
