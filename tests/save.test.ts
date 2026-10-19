import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { dungeonSystem } from '../src/sim/dungeon';
import { spawnDrop } from '../src/sim/drops';
import { Game } from '../src/sim/game';
import { createEquipment, createSimple } from '../src/sim/items';
import { addItem } from '../src/sim/player';
import { learnTalent, swearOath } from '../src/sim/progression';
import { SAVE_VERSION, SaveFile, applySave, migrate, serialize, validateSave } from '../src/sim/save';
import { STASH_SIZE } from '../src/sim/player';
import { stashItem } from '../src/sim/stash';
import { installWorldSystems } from '../src/sim/worldsystems';
import { buildWorld, frame, newGame, run, seedMathRandom } from './harness';

let restore: () => void = () => {};
beforeEach(() => { restore = seedMathRandom(777); });
afterEach(() => restore());

/** What IndexedDB would hand back: a deep copy through JSON (stricter than structured clone). */
function roundTrip(s: SaveFile): SaveFile {
  return JSON.parse(JSON.stringify(s));
}

function load(s: SaveFile): Game {
  const world = buildWorld(s.settings.seed, s.settings.size);
  const g = new Game(world, s.ps);
  installWorldSystems(g);
  applySave(g, migrate(s));
  world.overworld.recording = true;
  return g;
}

/** Comparable view of a save: everything except the wall-clock timestamp. */
function comparable(s: SaveFile): unknown {
  const c = JSON.parse(JSON.stringify(s));
  delete c.meta.savedAt;
  return c;
}

function playABit(g: Game): void {
  const p = g.player;
  run(g, 60);
  while (g.ps.level < 6) g.grantXp(5000, p.x, p.y);
  g.ps.attrs.might += 4;
  g.ps.attrPoints -= 4;
  learnTalent(g, 'blade_whirl');
  learnTalent(g, 'bul_bash');
  const sword = createEquipment(new RNG(5), 6, { baseId: 'longsword', rarity: 'runed' });
  addItem(g.ps, sword);
  g.equip(sword.uid);
  addItem(g.ps, createSimple('healdraught', 3));
  addItem(g.ps, createSimple('firebomb', 2));
  g.ps.materials.iron = 7;
  g.ps.silver = 321;
  swearOath(g, 'glass');
  g.applyStatusTo(p, 'blessed', p);
  p.hp = p.maxHp * 0.6;
  run(g, 30, frame({ moveX: 1 }));
}

describe('save and load', { timeout: 60000 }, () => {
  it('a save loads into an identical game (save → load → save is stable)', () => {
    const g = newGame({ seed: 'save-rt' });
    playABit(g);
    const s1 = roundTrip(serialize(g, 'slot1'));
    expect(validateSave(s1)).toBeNull();
    const g2 = load(s1);
    const s2 = roundTrip(serialize(g2, 'slot1'));
    expect(comparable(s2)).toEqual(comparable(s1));
    // Derived player state matches too.
    expect(g2.player.maxHp).toBe(g.player.maxHp);
    expect(Math.round(g2.player.hp)).toBe(Math.round(g.player.hp));
    expect(g2.player.x).toBe(g.player.x);
    expect(g2.player.derived.armor).toBeCloseTo(g.player.derived.armor, 5);
    expect(g2.ps.equipment.mainhand?.uid).toBe(g.ps.equipment.mainhand?.uid);
  });

  it('loading does not duplicate settlement folk, rewards or listeners', () => {
    const g = newGame({ seed: 'save-dup' });
    run(g, 120);
    const folk = g.actors.filter((a) => a.npc).length;
    const xp = g.ps.xp, level = g.ps.level;
    const s = roundTrip(serialize(g, 'slot1'));
    const g2 = load(s);
    run(g2, 120);
    expect(g2.actors.filter((a) => a.npc).length).toBe(folk);
    expect(g2.ps.xp).toBe(xp);
    expect(g2.ps.level).toBe(level);
    // Loading the same save again into another game gives the same result.
    const g3 = load(s);
    run(g3, 120);
    expect(g3.actors.filter((a) => a.npc).length).toBe(folk);
  });

  it('a save made underground restores the floor, position, kills and gates', () => {
    const g = newGame({ seed: 'save-dun' });
    const ds = dungeonSystem()!;
    const poi = g.world.macro.pois.find((q) => ds.kindOf(q) && ds.floorsOf(q) >= 2)!;
    expect(poi).toBeTruthy();
    ds.enterFloor(poi.id, 1, 'top');
    expect(g.inDungeon).toBe(true);
    const mapId = g.mapId;
    const hostiles = () => g.actors.filter((a) => !a.isPlayer && !a.dead && g.hostile(g.player, a));
    const before = hostiles().length;
    expect(before).toBeGreaterThan(0);
    // Kill one whole encounter group.
    const key = hostiles()[0].spawnKey;
    for (const a of hostiles()) if (a.spawnKey === key) g.kill(a, g.player, null);
    const after = hostiles().length;
    run(g, 30);
    const s = roundTrip(serialize(g, 'slot1'));
    expect(s.mapId).toBe(mapId);
    const g2 = load(s);
    expect(g2.mapId).toBe(mapId);
    expect(g2.inDungeon).toBe(true);
    expect(g2.player.x).toBe(g.player.x);
    expect(g2.actors.filter((a) => !a.isPlayer && !a.dead && g2.hostile(g2.player, a) && a.spawnKey === key).length).toBe(0);
    expect(g2.actors.filter((a) => !a.isPlayer && !a.dead && g2.hostile(g2.player, a)).length).toBeLessThanOrEqual(after);
    expect(comparable(roundTrip(serialize(g2, 'slot1')))).toEqual(comparable(s));
  });

  it('loot left on the ground survives saving, on the surface and underground', () => {
    const g = newGame({ seed: 'save-ground' });
    const p = g.player;
    const relic = createEquipment(new RNG(12), 10, { baseId: 'longsword', rarity: 'runed' });
    const d1 = spawnDrop(g, p.x + 40, p.y, relic);
    spawnDrop(g, p.x - 120, p.y, null, 77); // beyond the silver magnet
    run(g, 60);
    const ds = dungeonSystem()!;
    const poi = g.world.macro.pois.find((q) => ds.kindOf(q))!;
    ds.enterFloor(poi.id, 1, 'top');
    const shard = createSimple('sunshard', 1, { tag: 'dawn' });
    spawnDrop(g, g.player.x + 90, g.player.y, shard); // far enough that its bounce cannot land at the player's feet
    run(g, 60);
    const dunMap = g.mapId;
    ds.toOverworld(true);
    const s = roundTrip(serialize(g, 'slot1'));
    const g2 = load(s);
    expect(g2.mapId).toBe('overworld');
    const sword = g2.drops.find((d) => d.item?.uid === relic.uid);
    expect(sword).toBeTruthy();
    expect(Math.round(sword!.x)).toBe(Math.round(d1.x));
    expect(g2.drops.some((d) => d.silver === 77)).toBe(true);
    // Walk over the sword and it is picked up as usual.
    g2.player.x = sword!.x; g2.player.y = sword!.y;
    run(g2, 10);
    expect(g2.ps.inventory.some((x) => x?.uid === relic.uid)).toBe(true);
    // The shard is still waiting on the dungeon floor.
    g2.changeMapTo!(dunMap);
    expect(g2.drops.some((d) => d.item?.base === 'sunshard')).toBe(true);
  });

  it('rejects malformed saves with a readable reason', () => {
    const g = newGame({ seed: 'save-bad' });
    const good = roundTrip(serialize(g, 'slot1'));
    expect(validateSave(good)).toBeNull();
    expect(validateSave(null)).toMatch(/empty/);
    expect(validateSave({})).toMatch(/version/);
    expect(validateSave({ ...good, version: 99 })).toMatch(/newer/);
    expect(validateSave({ ...good, settings: undefined })).toMatch(/seed/);
    expect(validateSave({ ...good, ps: { ...good.ps, inventory: null } })).toMatch(/character/);
    expect(validateSave({ ...good, player: {} })).toMatch(/position/);
    expect(validateSave({ ...good, overworld: undefined })).toMatch(/world changes/);
  });

  it('upgrades a version-1 save', () => {
    const g = newGame({ seed: 'save-v1' });
    const s = roundTrip(serialize(g, 'slot1')) as SaveFile & Record<string, unknown>;
    s.version = 1;
    delete (s as Partial<SaveFile>).extra;
    delete (s.meta as Partial<SaveFile['meta']>).difficulty;
    delete (s.ps as unknown as Record<string, unknown>).deeds;
    const m = migrate(s);
    expect(m.version).toBe(SAVE_VERSION);
    expect(m.extra).toEqual({});
    expect(m.ps.deeds).toEqual({});
    const g2 = load(m);
    run(g2, 30);
    expect(g2.player.dead).toBe(false);
  });

  it('upgrades a version-2 save (no stash yet) and keeps a stash through save and load', () => {
    const g = newGame({ seed: 'save-v2' });
    const s = roundTrip(serialize(g, 'slot1')) as SaveFile;
    s.version = 2;
    delete (s.ps as unknown as Record<string, unknown>).stash;
    const m = migrate(s);
    expect(m.version).toBe(SAVE_VERSION);
    expect(m.ps.stash.length).toBe(STASH_SIZE);
    expect(m.ps.stash.every((x) => x === null)).toBe(true);
    // Something put away comes back after a round trip.
    const sword = createEquipment(new RNG(8), 6, { baseId: 'longsword', rarity: 'runed' });
    addItem(g.ps, sword);
    expect(stashItem(g, sword.uid)).toBeNull();
    const g2 = load(roundTrip(serialize(g, 'slot1')));
    expect(g2.ps.stash.some((x) => x?.uid === sword.uid)).toBe(true);
    expect(g2.ps.inventory.some((x) => x?.uid === sword.uid)).toBe(false);
  });

});
