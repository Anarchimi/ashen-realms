import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import type { DialogueNode } from '../src/sim/dialogue';
import type { Game } from '../src/sim/game';
import type { GameWorld } from '../src/sim/gameworld';
import { createEquipment, createSimple } from '../src/sim/items';
import { npcSystem } from '../src/sim/npcs';
import { STASH_SIZE, addItem, countItem } from '../src/sim/player';
import { canStash, sortIntoStash, stashItem, stashSlots, unstashItem } from '../src/sim/stash';
import { buildWorld, newGame, run, seedMathRandom } from './harness';

/** The stash at the inns: one store of sixty slots, reachable from any innkeeper. */
let restore: () => void = () => {};
beforeEach(() => { restore = seedMathRandom(12); });
afterEach(() => restore());

let world: GameWorld | null = null;
function game(): Game {
  world ??= buildWorld('stash', 512);
  return newGame({ world, rngSeed: 2 });
}

describe('stash', { timeout: 60000 }, () => {
  it('moves items across, merging stacks, and keeps quest items and keys in the pack', () => {
    const g = game();
    const ps = g.ps;
    const sword = createEquipment(new RNG(1), 5, { baseId: 'longsword', rarity: 'runed' });
    addItem(ps, sword);
    expect(stashItem(g, sword.uid)).toBeNull();
    expect(ps.inventory.some((x) => x?.uid === sword.uid)).toBe(false);
    expect(stashSlots(ps).some((x) => x?.uid === sword.uid)).toBe(true);
    // Stacks merge in the stash.
    const oilA = createSimple('lampoil', 2), oilB = createSimple('lampoil', 3);
    const before = countItem(ps, 'lampoil');
    addItem(ps, oilA);
    const inPack = ps.inventory.find((x) => x?.base === 'lampoil')!;
    expect(stashItem(g, inPack.uid)).toBeNull();
    expect(countItem(ps, 'lampoil')).toBe(0);
    addItem(ps, oilB);
    expect(stashItem(g, ps.inventory.find((x) => x?.base === 'lampoil')!.uid)).toBeNull();
    const oilStacks = stashSlots(ps).filter((x) => x?.base === 'lampoil');
    expect(oilStacks.length).toBe(1);
    expect(oilStacks[0]!.qty).toBe(before + 5);
    // Back into the pack.
    expect(unstashItem(g, sword.uid)).toBeNull();
    expect(ps.inventory.some((x) => x?.uid === sword.uid)).toBe(true);
    // Quest items and keys stay.
    const letter = createSimple('sealedletter', 1);
    const key = createSimple('dungeonkey', 1);
    addItem(ps, letter);
    addItem(ps, key);
    expect(canStash(letter)).toBe(false);
    expect(stashItem(g, letter.uid)).toMatch(/Keep/);
    expect(stashItem(g, key.uid)).toMatch(/Keep/);
  });

  it('a full stash or a full pack refuses', () => {
    const g = game();
    const ps = g.ps;
    for (let i = 0; i < STASH_SIZE; i++) stashSlots(ps)[i] = createEquipment(new RNG(i + 1), 3, { baseId: 'dagger', rarity: 'common' });
    const extra = createEquipment(new RNG(99), 3, { baseId: 'dagger', rarity: 'common' });
    addItem(ps, extra);
    expect(stashItem(g, extra.uid)).toMatch(/full/);
    expect(ps.inventory.some((x) => x?.uid === extra.uid)).toBe(true);
    // Fill the pack, then try to take something out.
    for (let i = 0; i < ps.inventory.length; i++) if (!ps.inventory[i]) ps.inventory[i] = createEquipment(new RNG(500 + i), 3, { baseId: 'dagger', rarity: 'common' });
    const first = stashSlots(ps)[0]!;
    expect(unstashItem(g, first.uid)).toMatch(/full/);
    expect(stashSlots(ps)[0]).toBe(first);
  });

  it('"put away" stores gear and keepsakes but leaves consumables, quest items and the flask kit', () => {
    const g = game();
    const ps = g.ps;
    const gear = [createEquipment(new RNG(3), 4, { baseId: 'helm', rarity: 'tempered' }), createEquipment(new RNG(4), 4, { baseId: 'ring', rarity: 'runed' })];
    for (const it of gear) addItem(ps, it);
    const trophy = createSimple('trophy', 1, { title: 'Old Grul\'s Fang', value: 90 });
    const map = createSimple('treasuremap', 1);
    const draught = createSimple('healdraught', 2);
    const letter = createSimple('sealedletter', 1);
    for (const it of [trophy, map, draught, letter]) addItem(ps, it);
    const n = sortIntoStash(g);
    expect(n).toBeGreaterThanOrEqual(4);
    const stashed = new Set(stashSlots(ps).filter(Boolean).map((x) => x!.uid));
    for (const it of [...gear, trophy, map]) expect(stashed.has(it.uid), it.base).toBe(true);
    expect(ps.inventory.some((x) => x?.base === 'healdraught')).toBe(true);
    expect(ps.inventory.some((x) => x?.uid === letter.uid)).toBe(true);
    expect(ps.inventory.some((x) => x?.base === 'lampoil')).toBe(true);
  });

  it('every innkeeper offers the stash', () => {
    const g = game();
    let opened: string | null = null;
    g.events.on('openUI', (o) => { opened = o.kind; });
    // Settlement folk appear after a couple of seconds.
    run(g, 150);
    const keeper = g.actors.find((a) => a.npc?.role === 'innkeeper');
    expect(keeper).toBeTruthy();
    const node = npcSystem()!.dialogue(keeper!) as DialogueNode;
    const opt = node.options.find((o) => /left in your keeping/.test(o.label));
    expect(opt).toBeTruthy();
    opt!.next!();
    expect(opened).toBe('stash');
  });
});
