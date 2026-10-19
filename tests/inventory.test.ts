import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { createEquipment, createSimple, isKeepsake, itemMods } from '../src/sim/items';
import { INVENTORY_SIZE, addItem, canAdd, countItem, removeItemUid } from '../src/sim/player';
import { sell, sellPrice, shopState } from '../src/sim/trade';
import { newGame, seedMathRandom } from './harness';

let restore: () => void = () => {};
beforeEach(() => { restore = seedMathRandom(3); });
afterEach(() => restore());

describe('inventory and equipment', { timeout: 60000 }, () => {
  it('stackables fit when the room is spread over several part-filled stacks', () => {
    const g = newGame({ seed: 'inv-1' });
    const ps = g.ps;
    ps.inventory = new Array(INVENTORY_SIZE).fill(null);
    // Two part-filled stacks of 18/20, the rest of the pack full of swords.
    ps.inventory[0] = createSimple('lampoil', 18);
    ps.inventory[1] = createSimple('lampoil', 18);
    for (let i = 2; i < INVENTORY_SIZE; i++) ps.inventory[i] = createEquipment(new RNG(i), 1, { baseId: 'shortsword' });
    const oil = createSimple('lampoil', 3);
    expect(canAdd(ps, oil)).toBe(true);
    expect(addItem(ps, oil)).toBe(true);
    expect(countItem(ps, 'lampoil')).toBe(39);
    expect(canAdd(ps, createSimple('lampoil', 5))).toBe(false);
  });

  it('a split stack gets its own uid', () => {
    const g = newGame({ seed: 'inv-2' });
    addItem(g.ps, createSimple('antidote', 10));
    const st = g.ps.inventory.find((x) => x?.base === 'antidote')!;
    const part = removeItemUid(g.ps, st.uid, 4)!;
    expect(part.qty).toBe(4);
    expect(part.uid).not.toBe(st.uid);
    expect(st.qty).toBe(6);
  });

  it('equipping and unequipping move the stats exactly', () => {
    const g = newGame({ seed: 'inv-3' });
    g.ps.level = 20;
    g.recalcPlayerNow();
    const before = { life: g.player.maxHp, armor: g.player.derived.armor };
    const helm = createEquipment(new RNG(77), 20, { baseId: 'helm', rarity: 'runed' });
    addItem(g.ps, helm);
    const prev = g.ps.equipment.head;
    expect(g.equip(helm.uid)).toBeNull();
    const mods = itemMods(helm).mods;
    const addLife = mods.filter((m) => m.stat === 'life').reduce((a, m) => a + m.value, 0);
    if (!prev && addLife && !mods.some((m) => m.stat === 'lifePct')) expect(g.player.maxHp).toBe(before.life + Math.round(addLife));
    expect(g.player.derived.armor).toBeGreaterThan(before.armor - 0.001);
    expect(g.unequipSlot('head')).toBeNull();
    g.recalcPlayerNow();
    if (!prev) {
      expect(g.player.maxHp).toBe(before.life);
      expect(g.player.derived.armor).toBeCloseTo(before.armor, 5);
    }
  });

  it('a two-handed weapon takes the off-hand slot; level and curses are enforced', () => {
    const g = newGame({ seed: 'inv-4' });
    g.ps.level = 10;
    const shield = createEquipment(new RNG(1), 5, { baseId: 'heater' });
    addItem(g.ps, shield);
    expect(g.equip(shield.uid)).toBeNull();
    const gs = createEquipment(new RNG(2), 5, { baseId: 'greatsword' });
    addItem(g.ps, gs);
    expect(g.equip(gs.uid)).toBeNull();
    expect(g.ps.equipment.offhand).toBeNull();
    expect(g.ps.inventory.some((x) => x?.uid === shield.uid)).toBe(true);
    const high = createEquipment(new RNG(3), 30, { baseId: 'longsword', rarity: 'runed' });
    addItem(g.ps, high);
    expect(g.equip(high.uid)).toBe('level');
    const cursed = createEquipment(new RNG(4), 8, { baseId: 'ring', rarity: 'cursed' });
    addItem(g.ps, cursed);
    expect(g.equip(cursed.uid)).toBeNull();
    expect(g.unequipSlot(g.ps.equipment.ring1?.uid === cursed.uid ? 'ring1' : 'ring2')).toBe('bound');
  });

  it('keys and quest items cannot be sold', () => {
    const g = newGame({ seed: 'inv-5' });
    const key = createSimple('dungeonkey', 1, { door: 'dun:1:1:0' });
    const shard = createSimple('sunshard', 1, { tag: 'dawn' });
    addItem(g.ps, key);
    addItem(g.ps, shard);
    expect(isKeepsake(key)).toBe(true);
    expect(isKeepsake(shard)).toBe(true);
    const ctx = { key: 'test', kind: 'general' as const, faction: 'hearthward', level: 1, danger: 1 };
    const st = shopState(g, ctx as never, {});
    expect(sellPrice(g, ctx as never, key)).toBe(0);
    expect(sell(g, ctx as never, st, key.uid)).toBe('You should keep that.');
    expect(sell(g, ctx as never, st, shard.uid)).toBe('You should keep that.');
    expect(g.ps.inventory.some((x) => x?.uid === key.uid)).toBe(true);
  });
});
