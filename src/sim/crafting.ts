import { RNG } from '../core/rng';
import { AFFIX_BY_ID } from '../data/affixes';
import { RECIPES, Recipe, Station, TEMPER_MATERIAL } from '../data/recipes';
import { SIMPLE_BY_ID } from '../data/items';
import type { Game } from './game';
import { Item, createEquipment, createSimple, equipBase, exaltedName, isCursed, itemName, itemTags, powerOf, powersFor } from './items';
import { countItem, findItem, removeItemById } from './player';

/**
 * Crafting at stations: recipes, tempering (upgrades), salvage, and the Ember
 * Altar's reforging and cleansing. Every function returns an error message
 * or null on success.
 */
export const MAX_TEMPER = 5;

export function knows(g: Game, r: Recipe): boolean {
  return !r.learned || g.ps.knownRecipes.includes(r.id);
}

export function recipesFor(station: Station): Recipe[] {
  return RECIPES.filter((r) => r.station === station);
}

export function maxCraftable(g: Game, r: Recipe): number {
  if (!knows(g, r)) return 0;
  let n = 99;
  for (const [id, q] of r.inputs) n = Math.min(n, Math.floor(countItem(g.ps, id) / q));
  if (r.silver) n = Math.min(n, Math.floor(g.ps.silver / r.silver));
  return n;
}

export function craft(g: Game, r: Recipe, times = 1): string | null {
  if (!knows(g, r)) return 'You do not know how to make that.';
  if (maxCraftable(g, r) < times) return 'You are missing materials.';
  for (const [id, q] of r.inputs) removeItemById(g.ps, id, q * times);
  if (r.silver) g.ps.silver -= r.silver * times;
  const out = createSimple(r.out, r.qty * times);
  g.giveItem(out, g.player.x, g.player.y);
  const first = !g.ps.flags['crafted_' + r.id];
  g.ps.flags['crafted_' + r.id] = true;
  if (first) g.grantXp(10, g.player.x, g.player.y - 20);
  g.recordDeed('crafted', times);
  g.events.emit('sound', { id: r.station === 'forge' ? 'mine' : r.station === 'cooking' ? 'eat' : r.station === 'altar' ? 'seal' : 'gather' });
  g.events.emit('log', { text: `Made ${SIMPLE_BY_ID[r.out]?.name ?? r.out} ×${r.qty * times}`, kind: 'loot' });
  return null;
}

/** Equipment the player owns (equipped first), for item-targeting services. */
export function ownedEquipment(g: Game): Item[] {
  const out: Item[] = [];
  for (const it of Object.values(g.ps.equipment)) if (it) out.push(it);
  for (const it of g.ps.inventory) if (it && equipBase(it)) out.push(it);
  return out;
}

// ------------------------------------------------------------------ tempering

export interface Cost {
  mats: [string, number][];
  silver: number;
}

export function temperCost(it: Item): Cost | null {
  const b = equipBase(it);
  if (!b || it.upgrade >= MAX_TEMPER) return null;
  if (it.rarity === 'relic' && it.dormant !== undefined) return null;
  const n = it.upgrade + 1;
  const mat = TEMPER_MATERIAL[b.family]?.[it.tier] ?? 'iron';
  const mats: [string, number][] = [[mat, n + (b.family === 'cloth' || b.family === 'bone' || b.family === 'wood' ? n : 0)]];
  if (n >= 3) mats.push(['essence', n - 2]);
  return { mats, silver: 15 * n * (it.tier + 1) };
}

function affordable(g: Game, c: Cost): boolean {
  return g.ps.silver >= c.silver && c.mats.every(([id, q]) => countItem(g.ps, id) >= q);
}

function pay(g: Game, c: Cost): void {
  g.ps.silver -= c.silver;
  for (const [id, q] of c.mats) removeItemById(g.ps, id, q);
}

export function temper(g: Game, uid: number): string | null {
  const f = findItem(g.ps, uid);
  if (!f) return 'You do not have that.';
  const c = temperCost(f.item);
  if (!c) return f.item.upgrade >= MAX_TEMPER ? 'It cannot be improved further.' : 'That cannot be tempered.';
  if (!affordable(g, c)) return 'You are missing materials or silver.';
  pay(g, c);
  f.item.upgrade++;
  g.player.statsDirty = true;
  g.events.emit('sound', { id: 'hit_metal' });
  g.events.emit('log', { text: `${itemName(f.item)} — tempered to +${f.item.upgrade}.`, kind: 'loot' });
  g.events.emit('ui', { topic: 'inventory' });
  g.recordDeed('tempered', 1);
  return null;
}

// ------------------------------------------------------------------ salvage

export function salvageYield(it: Item): [string, number][] {
  const b = equipBase(it);
  if (!b) return [];
  const base = TEMPER_MATERIAL[b.family]?.[Math.min(it.tier, 2)] ?? 'iron';
  const amount = Math.max(1, Math.round((it.rarity === 'worn' ? 0.5 : 1) * (1 + it.tier * 0.5) * (b.kind === 'accessory' ? 1 : 1.5)));
  const out: [string, number][] = [[base === 'resin' ? 'wood' : base, amount]];
  if (it.rarity === 'runed') out.push(['essence', 1]);
  if (it.rarity === 'exalted') out.push(['essence', 2]);
  if (it.rarity === 'cursed') out.push(['gloamshard', 1], ['essence', 1]);
  if (it.rarity === 'relic') out.push(['essence', 5]);
  if (it.upgrade > 0) out.push([base === 'resin' ? 'wood' : base, it.upgrade]);
  return out;
}

export function salvage(g: Game, uid: number): string | null {
  const f = findItem(g.ps, uid);
  if (!f || f.where !== 'inv') return 'Unequip it first.';
  if (f.item.bound) return 'It will not leave your hand.';
  const y = salvageYield(f.item);
  if (!y.length) return 'That cannot be salvaged.';
  g.ps.inventory[f.index] = null;
  for (const [id, q] of y) g.giveItem(createSimple(id, q), g.player.x, g.player.y);
  g.events.emit('sound', { id: 'break_wood' });
  g.events.emit('log', { text: `Salvaged ${itemName(f.item)}.`, kind: 'loot' });
  g.events.emit('ui', { topic: 'inventory' });
  return null;
}

// ------------------------------------------------------------------ ember altar

export function reforgeCost(it: Item): Cost | null {
  if (!equipBase(it) || !['tempered', 'runed', 'exalted'].includes(it.rarity)) return null;
  const essence = it.rarity === 'tempered' ? 2 : it.rarity === 'runed' ? 4 : 7;
  return { mats: [['essence', essence]], silver: 20 + it.ilvl * 6 };
}

/** Re-roll an item's affixes, keeping its base, rarity, level, temper, history and Power. */
export function reforge(g: Game, uid: number): string | null {
  const f = findItem(g.ps, uid);
  if (!f) return 'You do not have that.';
  const c = reforgeCost(f.item);
  if (!c) return 'Only tempered, runed and exalted items can be reforged.';
  if (!affordable(g, c)) return 'You are missing essence or silver.';
  pay(g, c);
  const it = f.item;
  const fresh = createEquipment(new RNG((it.seed ^ Date.now()) >>> 0), it.ilvl, { baseId: it.base, rarity: it.rarity });
  const power = it.affixes.filter((a) => AFFIX_BY_ID[a.id]?.power);
  it.affixes = [...fresh.affixes.filter((a) => !AFFIX_BY_ID[a.id]?.power), ...power];
  if (it.rarity === 'exalted') it.name = fresh.name;
  g.player.statsDirty = true;
  g.events.emit('sound', { id: 'awaken' });
  g.events.emit('flash', { color: 0xffa040, alpha: 0.2 });
  g.events.emit('log', { text: `The altar remakes ${itemName(it)}.`, kind: 'loot' });
  g.events.emit('ui', { topic: 'inventory' });
  return null;
}

export const CLEANSE_COST: Cost = { mats: [['essence', 3], ['gloamshard', 1]], silver: 0 };

export function cleanse(g: Game, uid: number): string | null {
  const f = findItem(g.ps, uid);
  if (!f || !isCursed(f.item)) return 'That is not cursed.';
  if (!affordable(g, CLEANSE_COST)) return 'You need 3 Ember Essence and a Gloam Shard.';
  pay(g, CLEANSE_COST);
  const it = f.item;
  it.affixes = it.affixes.filter((a) => !AFFIX_BY_ID[a.id]?.curse);
  it.bound = false;
  if (it.rarity === 'cursed') it.rarity = 'runed';
  g.player.statsDirty = true;
  g.events.emit('sound', { id: 'seal' });
  g.events.emit('log', { text: `The curse burns out of ${itemName(it)}.`, kind: 'loot' });
  g.events.emit('ui', { topic: 'inventory' });
  return null;
}

// ------------------------------------------------------------------ powers at the ember altar

/** Drawing an exalted item's Power out into an Ember Sigil (the item is destroyed). */
export function extractCost(it: Item): Cost | null {
  if (it.rarity !== 'exalted' || !powerOf(it)) return null;
  return { mats: [['essence', 3]], silver: 30 + it.ilvl * 4 };
}

export function extractPower(g: Game, uid: number): string | null {
  const f = findItem(g.ps, uid);
  if (!f || f.where !== 'inv') return 'Unequip it first.';
  const c = extractCost(f.item);
  if (!c) return 'Only an exalted item\'s Power can be drawn out.';
  if (!affordable(g, c)) return 'You are missing essence or silver.';
  pay(g, c);
  const pw = powerOf(f.item)!;
  const tier = f.item.affixes.find((a) => a.id === pw.def.id)?.tier ?? 0;
  g.ps.inventory[f.index] = null;
  const sigil = createSimple('powersigil', 1, { power: pw.def.id, vals: pw.vals, tier, title: `Sigil of ${pw.def.names[0]}` });
  g.giveItem(sigil, g.player.x, g.player.y);
  g.events.emit('sound', { id: 'seal' });
  g.events.emit('flash', { color: 0xffa040, alpha: 0.2 });
  g.events.emit('log', { text: `The altar draws ${pw.def.names[0]} out of ${itemName(f.item)}; the rest crumbles to ash.`, kind: 'loot' });
  g.events.emit('ui', { topic: 'inventory' });
  return null;
}

/** Binding a sigil's Power into a Runed (which becomes Exalted) or Exalted item. */
export function imbueCost(it: Item): Cost | null {
  if (!equipBase(it) || (it.rarity !== 'runed' && it.rarity !== 'exalted')) return null;
  return { mats: [['essence', 4]], silver: 40 + it.ilvl * 5 };
}

/** Can this sigil's Power live in this item (weapon Powers in weapons, and so on)? */
export function sigilFits(it: Item, sigil: Item): boolean {
  const b = equipBase(it);
  const id = String(sigil.data?.power ?? '');
  return !!b && !!id && powersFor(itemTags(b), 99).some((p) => p.id === id);
}

export function imbue(g: Game, uid: number, sigilUid: number): string | null {
  const f = findItem(g.ps, uid);
  const s = findItem(g.ps, sigilUid);
  if (!f || !s || s.item.base !== 'powersigil') return 'You do not have that.';
  const c = imbueCost(f.item);
  if (!c) return 'Only Runed and Exalted items can hold a Power.';
  if (!sigilFits(f.item, s.item)) return 'That Power cannot live in this item.';
  if (!affordable(g, c)) return 'You are missing essence or silver.';
  pay(g, c);
  const it = f.item;
  const id = String(s.item.data!.power);
  it.affixes = it.affixes.filter((a) => !AFFIX_BY_ID[a.id]?.power);
  it.affixes.push({ id, tier: Number(s.item.data!.tier ?? 0), vals: [...(s.item.data!.vals as number[])] });
  if (it.rarity === 'runed') {
    it.rarity = 'exalted';
    it.name = exaltedName(equipBase(it)!, new RNG((it.seed ^ sigilUid) >>> 0));
  }
  g.ps.inventory[s.index] = null;
  g.player.statsDirty = true;
  g.events.emit('sound', { id: 'awaken' });
  g.events.emit('flash', { color: 0xffc060, alpha: 0.3 });
  g.events.emit('log', { text: `${AFFIX_BY_ID[id]?.names[0] ?? 'The Power'} takes root in ${itemName(it)}.`, kind: 'loot' });
  g.events.emit('ui', { topic: 'inventory' });
  return null;
}

/** Teach a recipe (from a recipe scroll). */
export function learnRecipe(g: Game, id: string): boolean {
  if (g.ps.knownRecipes.includes(id)) return false;
  g.ps.knownRecipes.push(id);
  const r = RECIPES.find((x) => x.id === id);
  g.events.emit('notify', { title: 'Recipe Learned', text: r ? `${r.name} (${r.station})` : id, kind: 'discovery' });
  g.events.emit('sound', { id: 'learn' });
  return true;
}
