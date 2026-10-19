import { RNG } from '../core/rng';
import { RELICS } from '../data/relics';
import { EquipBase } from '../data/items';
import { Item, Rarity, createEquipment, createSimple } from './items';
import { Family } from './types';

export type LootRank = 'normal' | 'elite' | 'champion' | 'boss' | 'chest' | 'chest_rich' | 'chest_auric' | 'cache' | 'corpse' | 'quest' | 'umbral' | 'emberfall';

export interface LootContext {
  ilvl: number;
  rank: LootRank;
  family?: Family;
  /** Player's increased item rarity (percent). */
  lootRarity: number;
  silverFind: number;
  /** Relic ids already found (to favour new discoveries). */
  foundRelics?: Set<string>;
  /** Source tag for relics with restricted sources (e.g. 'boss:hollow_warden'). */
  source?: string;
  /** Knucklebone Dice: some items become cursed. */
  dice?: boolean;
  /** Extra drop entries (creature-specific). */
  extra?: { id: string; chance: number; min: number; max: number }[];
}

export interface LootResult {
  items: Item[];
  silver: number;
}

const BASE_WEIGHTS: Record<Rarity, number> = { worn: 8, common: 46, tempered: 30, runed: 12, exalted: 3, cursed: 0.8, relic: 0.22 };

export function rollRarity(rng: RNG, ctx: LootContext, minRarity?: Rarity): Rarity {
  const m = 1 + Math.max(0, ctx.lootRarity) / 100;
  const rankMult = ctx.rank === 'elite' ? 2 : ctx.rank === 'champion' ? 3.5 : ctx.rank === 'boss' ? 5 : ctx.rank === 'chest_rich' ? 2.2 : ctx.rank === 'chest_auric' ? 4 : ctx.rank === 'cache' ? 2.5 : ctx.rank === 'umbral' ? 3.5 : ctx.rank === 'emberfall' ? 3 : 1;
  const w: Record<Rarity, number> = {
    worn: BASE_WEIGHTS.worn / m,
    common: BASE_WEIGHTS.common / Math.sqrt(m),
    tempered: BASE_WEIGHTS.tempered * Math.sqrt(m),
    runed: BASE_WEIGHTS.runed * m * rankMult,
    exalted: BASE_WEIGHTS.exalted * Math.pow(m, 1.3) * rankMult * (ctx.ilvl >= 5 ? 1 : 0.4),
    cursed: BASE_WEIGHTS.cursed * m * (ctx.ilvl >= 6 ? 1 : 0),
    relic: BASE_WEIGHTS.relic * Math.pow(m, 1.4) * rankMult * (ctx.ilvl >= 4 ? 1 : 0.3),
  };
  const order: Rarity[] = ['worn', 'common', 'tempered', 'runed', 'exalted', 'cursed', 'relic'];
  const minIdx = minRarity ? order.indexOf(minRarity) : 0;
  const cands = order.filter((r, i) => i >= minIdx || (r === 'relic'));
  return rng.weighted(cands, (r) => w[r]) ?? 'common';
}

export function pickRelic(rng: RNG, ctx: LootContext): string | null {
  const cands = RELICS.filter((r) => r.minIlvl <= ctx.ilvl + 2 && (!r.source || r.source === ctx.source));
  if (!cands.length) return null;
  const r = rng.weighted(cands, (x) => (ctx.foundRelics?.has(x.id) ? 0.15 : 1) * (x.source && x.source === ctx.source ? 20 : 1));
  return r ? r.id : null;
}

export function rollEquipment(rng: RNG, ctx: LootContext, minRarity?: Rarity, filter?: (b: EquipBase) => boolean): Item {
  let rarity = rollRarity(rng, ctx, minRarity);
  if (rarity === 'relic') {
    const id = pickRelic(rng, ctx);
    if (id) return createEquipment(rng, ctx.ilvl, { relicId: id });
    rarity = 'exalted';
  }
  if (ctx.dice && rarity !== 'cursed' && rng.chance(0.1)) rarity = 'cursed';
  const ilvl = Math.max(1, ctx.ilvl + rng.int(-1, 1));
  return createEquipment(rng, ilvl, { rarity, slotFilter: filter, quality: ctx.rank === 'boss' ? 0.2 : ctx.rank === 'champion' ? 0.1 : 0 });
}

const FAMILY_DROPS: Partial<Record<Family, { id: string; chance: number; min: number; max: number }[]>> = {
  beast: [{ id: 'rawmeat', chance: 0.55, min: 1, max: 2 }, { id: 'hide', chance: 0.45, min: 1, max: 2 }, { id: 'bone', chance: 0.2, min: 1, max: 2 }],
  undead: [{ id: 'bone', chance: 0.55, min: 1, max: 3 }, { id: 'cloth', chance: 0.25, min: 1, max: 2 }, { id: 'graveroot', chance: 0.08, min: 1, max: 1 }],
  gloam: [{ id: 'ichor', chance: 0.4, min: 1, max: 2 }, { id: 'essence', chance: 0.12, min: 1, max: 1 }, { id: 'gloamshard', chance: 0.04, min: 1, max: 1 }],
  human: [{ id: 'cloth', chance: 0.25, min: 1, max: 2 }, { id: 'lampoil', chance: 0.12, min: 1, max: 1 }, { id: 'healdraught', chance: 0.05, min: 1, max: 1 }, { id: 'bread', chance: 0.1, min: 1, max: 1 }],
  construct: [{ id: 'iron', chance: 0.3, min: 1, max: 2 }, { id: 'stone', chance: 0.4, min: 1, max: 3 }, { id: 'essence', chance: 0.1, min: 1, max: 1 }],
  elemental: [{ id: 'essence', chance: 0.35, min: 1, max: 1 }, { id: 'emberstone', chance: 0.18, min: 1, max: 1 }],
  insect: [{ id: 'chitin', chance: 0.5, min: 1, max: 2 }, { id: 'ichor', chance: 0.1, min: 1, max: 1 }],
  aquatic: [{ id: 'rawmeat', chance: 0.4, min: 1, max: 1 }, { id: 'chitin', chance: 0.3, min: 1, max: 2 }, { id: 'saltleaf', chance: 0.15, min: 1, max: 1 }],
  plant: [{ id: 'wood', chance: 0.5, min: 1, max: 3 }, { id: 'resin', chance: 0.3, min: 1, max: 2 }],
};

const CONSUMABLE_POOL: { id: string; w: number; minIlvl: number }[] = [
  { id: 'lampoil', w: 10, minIlvl: 1 }, { id: 'healdraught', w: 6, minIlvl: 1 }, { id: 'staminatonic', w: 3, minIlvl: 2 },
  { id: 'willtonic', w: 3, minIlvl: 2 }, { id: 'firebomb', w: 3, minIlvl: 3 }, { id: 'frostbomb', w: 2, minIlvl: 4 },
  { id: 'flashbomb', w: 2, minIlvl: 4 }, { id: 'oilflask', w: 3, minIlvl: 2 }, { id: 'fireoil', w: 2, minIlvl: 3 },
  { id: 'frostoil', w: 1.5, minIlvl: 5 }, { id: 'venomoil', w: 1.5, minIlvl: 4 }, { id: 'sunoil', w: 1, minIlvl: 6 },
  { id: 'lightdraught', w: 2, minIlvl: 3 }, { id: 'antidote', w: 2, minIlvl: 2 }, { id: 'campkit', w: 2, minIlvl: 1 },
  { id: 'bread', w: 4, minIlvl: 1 }, { id: 'cookedmeat', w: 3, minIlvl: 1 }, { id: 'recallscroll', w: 0.8, minIlvl: 4 },
  { id: 'shadowveil', w: 1, minIlvl: 6 }, { id: 'hearthbrew', w: 1, minIlvl: 3 }, { id: 'unsealscroll', w: 0.4, minIlvl: 6 },
];

export function rollConsumable(rng: RNG, ilvl: number): Item {
  const c = rng.weighted(CONSUMABLE_POOL.filter((x) => x.minIlvl <= ilvl), (x) => x.w)!;
  return createSimple(c.id, c.id === 'lampoil' || c.id === 'bread' ? rng.int(1, 2) : 1);
}

export function rollLoot(rng: RNG, ctx: LootContext): LootResult {
  const items: Item[] = [];
  let silver = 0;
  const sf = 1 + Math.max(0, ctx.silverFind) / 100;
  const L = ctx.ilvl;
  const silverRoll = (lo: number, hi: number) => Math.round(rng.range(lo, hi) * (1 + L * 0.35) * sf);
  switch (ctx.rank) {
    case 'normal': {
      if (rng.chance(0.085)) items.push(rollEquipment(rng, ctx));
      if (ctx.family === 'human' && rng.chance(0.55)) silver += silverRoll(2, 6);
      else if (rng.chance(0.18)) silver += silverRoll(1, 4);
      if (rng.chance(0.03)) items.push(rollConsumable(rng, L));
      break;
    }
    case 'elite': {
      const n = rng.int(1, 2);
      for (let i = 0; i < n; i++) items.push(rollEquipment(rng, ctx, i === 0 ? 'tempered' : undefined));
      silver += silverRoll(6, 14);
      if (rng.chance(0.3)) items.push(rollConsumable(rng, L));
      break;
    }
    case 'champion': {
      items.push(rollEquipment(rng, ctx, 'runed'));
      items.push(rollEquipment(rng, ctx, 'tempered'));
      if (rng.chance(0.5)) items.push(rollEquipment(rng, ctx));
      if (rng.chance(0.1)) {
        const id = pickRelic(rng, ctx);
        if (id) items.push(createEquipment(rng, L, { relicId: id }));
      }
      silver += silverRoll(20, 40);
      items.push(rollConsumable(rng, L));
      break;
    }
    case 'boss': {
      items.push(rollEquipment(rng, ctx, 'exalted'));
      items.push(rollEquipment(rng, ctx, 'runed'));
      items.push(rollEquipment(rng, ctx, 'tempered'));
      if (rng.chance(0.6)) items.push(rollEquipment(rng, ctx, 'runed'));
      const relicChance = ctx.source ? 0.5 : 0.25;
      if (rng.chance(relicChance)) {
        const id = pickRelic(rng, ctx);
        if (id) items.push(createEquipment(rng, L, { relicId: id }));
      }
      silver += silverRoll(60, 120);
      items.push(rollConsumable(rng, L), rollConsumable(rng, L));
      break;
    }
    case 'chest': case 'corpse': {
      if (rng.chance(ctx.rank === 'corpse' ? 0.3 : 0.55)) items.push(rollEquipment(rng, ctx));
      if (rng.chance(0.55)) items.push(rollConsumable(rng, L));
      if (rng.chance(0.65)) silver += silverRoll(3, 10);
      break;
    }
    case 'chest_rich': {
      items.push(rollEquipment(rng, ctx, 'tempered'));
      if (rng.chance(0.6)) items.push(rollEquipment(rng, ctx));
      items.push(rollConsumable(rng, L));
      silver += silverRoll(10, 25);
      break;
    }
    case 'chest_auric': {
      items.push(rollEquipment(rng, ctx, 'runed'));
      items.push(rollEquipment(rng, ctx, 'tempered'));
      if (rng.chance(0.15)) {
        const id = pickRelic(rng, ctx);
        if (id) items.push(createEquipment(rng, L, { relicId: id }));
      }
      items.push(rollConsumable(rng, L));
      silver += silverRoll(25, 50);
      break;
    }
    case 'cache': {
      items.push(rollEquipment(rng, ctx, 'runed'));
      if (rng.chance(0.25)) items.push(createSimple('flaskshard'));
      silver += silverRoll(20, 45);
      break;
    }
    case 'umbral': {
      // Umbral caches: what the dark keeps for those who walk in it.
      items.push(rollEquipment(rng, ctx, 'runed'));
      if (rng.chance(0.6)) items.push(rollEquipment(rng, ctx));
      items.push(createSimple('gloamshard', rng.int(1, 2)));
      if (rng.chance(0.5)) items.push(createSimple('essence', 1));
      if (rng.chance(0.2)) items.push(createSimple('flaskshard'));
      silver += silverRoll(15, 35);
      break;
    }
    case 'emberfall': {
      // A sliver of the sun: embers, light and something worth keeping.
      items.push(rollEquipment(rng, ctx, 'tempered'));
      if (rng.chance(0.5)) items.push(rollEquipment(rng, ctx, 'runed'));
      items.push(createSimple('emberstone', rng.int(1, 2)));
      items.push(createSimple('essence', rng.int(1, 2)));
      if (rng.chance(0.15)) items.push(createSimple('cinderheart'));
      // Now and then, metal that fell with it (the Star-iron Band most of all).
      if (rng.chance(0.12)) {
        const id = pickRelic(rng, ctx);
        if (id) items.push(createEquipment(rng, L, { relicId: id }));
      }
      silver += silverRoll(10, 25);
      break;
    }
    case 'quest':
      break;
  }
  // Treasure maps: somebody's secret, carried by people and left in their things.
  const mapChance = ctx.rank === 'normal' ? (ctx.family === 'human' ? 0.02 : 0) : ctx.rank === 'elite' ? 0.06 : ctx.rank === 'champion' ? 0.15
    : ctx.rank === 'boss' ? 0.25 : ctx.rank === 'chest' ? 0.05 : ctx.rank === 'corpse' ? 0.08 : ctx.rank === 'chest_rich' ? 0.08 : ctx.rank === 'umbral' ? 0.2 : 0;
  if (mapChance && rng.chance(mapChance)) items.push(createSimple('treasuremap'));
  const drops = [...(ctx.family && (ctx.rank === 'normal' || ctx.rank === 'elite' || ctx.rank === 'champion') ? FAMILY_DROPS[ctx.family] ?? [] : []), ...(ctx.extra ?? [])];
  for (const d of drops) {
    if (rng.chance(d.chance)) items.push(createSimple(d.id, rng.int(d.min, d.max)));
  }
  return { items, silver };
}
