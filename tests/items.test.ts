import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { AFFIX_BY_ID } from '../src/data/affixes';
import { BASE_BY_ID } from '../src/data/items';
import { createEquipment, itemMods, itemName, itemTags, itemValue, levelReq, weaponStats, affixLines, Rarity } from '../src/sim/items';
import { rollLoot } from '../src/sim/loot';

describe('item generation', () => {
  it('rolls only eligible affixes, respects groups and counts', () => {
    const rng = new RNG(42);
    for (let i = 0; i < 2000; i++) {
      const rarity: Rarity = (['tempered', 'runed', 'exalted', 'cursed'] as Rarity[])[i % 4];
      const ilvl = 1 + (i % 40);
      const it = createEquipment(rng, ilvl, { rarity });
      const base = BASE_BY_ID[it.base];
      const tags = itemTags(base);
      const groups = new Set<string>();
      for (const a of it.affixes) {
        const def = AFFIX_BY_ID[a.id];
        expect(def).toBeDefined();
        if (!def.curse) {
          expect(def.tags.some((t) => tags.includes(t))).toBe(true);
          expect(def.tiers[a.tier].ilvl).toBeLessThanOrEqual(ilvl);
        }
        expect(groups.has(def.group)).toBe(false);
        groups.add(def.group);
        expect(a.vals.length).toBe(def.stats.length || def.tiers[0].vals.length);
      }
      if (rarity === 'tempered') expect(it.affixes.length).toBeLessThanOrEqual(2);
      if (rarity === 'exalted') expect(it.name).toBeTruthy();
      if (rarity === 'cursed') expect(it.affixes.some((a) => AFFIX_BY_ID[a.id].curse)).toBe(true);
      expect(itemName(it).length).toBeGreaterThan(2);
      expect(itemValue(it)).toBeGreaterThan(0);
      expect(levelReq(it)).toBeLessThanOrEqual(Math.max(1, ilvl));
      for (const l of affixLines(it)) expect(l.text).not.toMatch(/undefined|NaN/);
    }
  });

  it('scales weapon damage with tier', () => {
    const rng = new RNG(7);
    const low = createEquipment(rng, 1, { baseId: 'longsword', rarity: 'common' });
    const high = createEquipment(rng, 40, { baseId: 'longsword', rarity: 'common' });
    const a = weaponStats(low)!, b = weaponStats(high)!;
    expect(b.dmgMax).toBeGreaterThan(a.dmgMax * 3);
  });

  it('produces sensible loot distributions', () => {
    const rng = new RNG(99);
    const counts: Record<string, number> = {};
    let silver = 0, items = 0;
    for (let i = 0; i < 20000; i++) {
      const r = rollLoot(rng, { ilvl: 12, rank: 'normal', family: 'beast', lootRarity: 0, silverFind: 0 });
      silver += r.silver;
      for (const it of r.items) {
        if (BASE_BY_ID[it.base]) { counts[it.rarity] = (counts[it.rarity] ?? 0) + 1; items++; }
      }
    }
    const per100 = items / 200;
    expect(per100).toBeGreaterThan(5);
    expect(per100).toBeLessThan(15);
    expect(counts.relic ?? 0).toBeLessThan(counts.exalted ?? 1e9);
    expect(counts.common).toBeGreaterThan(counts.runed);
    const boss = rollLoot(rng, { ilvl: 20, rank: 'boss', lootRarity: 0, silverFind: 0 });
    expect(boss.items.some((x) => x.rarity === 'exalted' || x.rarity === 'relic')).toBe(true);
    expect(silver).toBeGreaterThan(0);
  });

  it('exposes item mods for equipped stat aggregation', () => {
    const rng = new RNG(3);
    const it = createEquipment(rng, 20, { baseId: 'hauberk', rarity: 'runed' });
    const { mods } = itemMods(it);
    expect(mods.some((m) => m.stat === 'armor' && m.value > 0)).toBe(true);
  });
});
