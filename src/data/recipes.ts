/**
 * Crafting recipes by station. Most are known from the start; `learned`
 * recipes must be taught (recipe scrolls sold by alchemists and smiths).
 */
export type Station = 'forge' | 'alchemy' | 'cooking' | 'workbench' | 'altar';

export interface Recipe {
  id: string;
  station: Station;
  name: string;
  out: string;
  qty: number;
  inputs: [string, number][];
  silver?: number;
  learned?: boolean;
  desc?: string;
}

const R = (r: Recipe): Recipe => r;

export const RECIPES: Recipe[] = [
  // ---------------------------------------------------------------- forge: smelting
  R({ id: 'charcoal', station: 'forge', name: 'Charcoal', out: 'charcoal', qty: 2, inputs: [['wood', 3]] }),
  R({ id: 'iron', station: 'forge', name: 'Smelt Iron', out: 'iron', qty: 1, inputs: [['ironore', 2], ['charcoal', 1]] }),
  R({ id: 'steel', station: 'forge', name: 'Fold Steel', out: 'steel', qty: 1, inputs: [['iron', 2], ['charcoal', 2]] }),
  R({ id: 'silver', station: 'forge', name: 'Smelt Silver', out: 'silver', qty: 1, inputs: [['silverore', 2], ['charcoal', 1]] }),
  R({ id: 'blacksteel', station: 'forge', name: 'Blacksteel', out: 'blacksteel', qty: 1, inputs: [['blackore', 3], ['steel', 1], ['charcoal', 2]] }),
  R({ id: 'starmetal', station: 'forge', name: 'Starmetal', out: 'starmetal', qty: 1, inputs: [['starore', 3], ['blacksteel', 1]], learned: true }),
  // ---------------------------------------------------------------- alchemy
  R({ id: 'healdraught', station: 'alchemy', name: 'Healing Draught', out: 'healdraught', qty: 1, inputs: [['ashbloom', 2], ['graveroot', 1]] }),
  R({ id: 'healdraught2', station: 'alchemy', name: 'Healing Draught (fen recipe)', out: 'healdraught', qty: 1, inputs: [['bogmyrtle', 2], ['palecap', 2]] }),
  R({ id: 'staminatonic', station: 'alchemy', name: 'Stamina Tonic', out: 'staminatonic', qty: 1, inputs: [['thornberry', 3], ['bogmyrtle', 1]] }),
  R({ id: 'willtonic', station: 'alchemy', name: 'Will Tonic', out: 'willtonic', qty: 1, inputs: [['glowcap', 2], ['moonpetal', 1]] }),
  R({ id: 'antidote', station: 'alchemy', name: 'Antidote', out: 'antidote', qty: 2, inputs: [['wolfsbane', 1], ['saltleaf', 1]] }),
  R({ id: 'lightdraught', station: 'alchemy', name: 'Lightdraught', out: 'lightdraught', qty: 1, inputs: [['sunmoss', 2], ['essence', 1]] }),
  R({ id: 'shadowveil', station: 'alchemy', name: 'Shadowveil', out: 'shadowveil', qty: 1, inputs: [['gloomcap', 2], ['resin', 1], ['ichor', 1]], learned: true }),
  R({ id: 'hearthbrew', station: 'alchemy', name: 'Hearthbrew', out: 'hearthbrew', qty: 1, inputs: [['emberroot', 1], ['thornberry', 2]] }),
  R({ id: 'coolbalm', station: 'alchemy', name: 'Cinder Balm', out: 'coolbalm', qty: 1, inputs: [['frostwort', 2], ['saltleaf', 1]] }),
  R({ id: 'lampoil', station: 'alchemy', name: 'Lamp Oil', out: 'lampoil', qty: 2, inputs: [['resin', 3]] }),
  R({ id: 'fireoil', station: 'alchemy', name: 'Fire Oil', out: 'fireoil', qty: 1, inputs: [['emberroot', 1], ['resin', 2]] }),
  R({ id: 'frostoil', station: 'alchemy', name: 'Frost Oil', out: 'frostoil', qty: 1, inputs: [['frostwort', 2], ['resin', 1]] }),
  R({ id: 'venomoil', station: 'alchemy', name: 'Venom Oil', out: 'venomoil', qty: 1, inputs: [['wolfsbane', 2], ['resin', 1]] }),
  R({ id: 'sunoil', station: 'alchemy', name: 'Sun Oil', out: 'sunoil', qty: 1, inputs: [['sunmoss', 1], ['essence', 2], ['silver', 1]], learned: true }),
  R({ id: 'firebomb', station: 'alchemy', name: 'Fire Bomb', out: 'firebomb', qty: 1, inputs: [['lampoil', 1], ['resin', 1], ['flint', 1]] }),
  R({ id: 'frostbomb', station: 'alchemy', name: 'Frost Bomb', out: 'frostbomb', qty: 1, inputs: [['rimecrystal', 1], ['flint', 1]] }),
  R({ id: 'flashbomb', station: 'alchemy', name: 'Flash Bomb', out: 'flashbomb', qty: 1, inputs: [['essence', 1], ['saltglass', 1], ['flint', 1]], learned: true }),
  R({ id: 'oilflask', station: 'alchemy', name: 'Oil Flask', out: 'oilflask', qty: 1, inputs: [['lampoil', 2], ['cloth', 1]] }),
  // ---------------------------------------------------------------- cooking
  R({ id: 'cookedmeat', station: 'cooking', name: 'Roast Meat', out: 'cookedmeat', qty: 1, inputs: [['rawmeat', 1]] }),
  R({ id: 'stew', station: 'cooking', name: 'Ashroot Stew', out: 'stew', qty: 2, inputs: [['rawmeat', 1], ['palecap', 2], ['emberroot', 1]] }),
  R({ id: 'fishpie', station: 'cooking', name: 'Eel Pie', out: 'fishpie', qty: 2, inputs: [['rawmeat', 2], ['saltleaf', 1], ['bread', 1]] }),
  R({ id: 'berrybread', station: 'cooking', name: 'Duskberry Hearthbread', out: 'bread', qty: 2, inputs: [['duskberry', 3], ['palecap', 1]] }),
  R({ id: 'spicedwine', station: 'cooking', name: 'Spiced Wine', out: 'spicedwine', qty: 1, inputs: [['thornberry', 3], ['emberroot', 1]] }),
  // ---------------------------------------------------------------- workbench
  R({ id: 'leather', station: 'workbench', name: 'Tan Leather', out: 'leather', qty: 1, inputs: [['hide', 2]] }),
  R({ id: 'campkit', station: 'workbench', name: 'Campfire Kit', out: 'campkit', qty: 1, inputs: [['wood', 3], ['cloth', 1], ['flint', 1]] }),
  R({ id: 'cloth', station: 'workbench', name: 'Cut Cloth', out: 'cloth', qty: 2, inputs: [['leather', 1]] }),
  R({ id: 'recallscroll', station: 'workbench', name: 'Hearth Scroll', out: 'recallscroll', qty: 1, inputs: [['cloth', 2], ['essence', 1]], learned: true }),
  // ---------------------------------------------------------------- ember altar
  R({ id: 'sunsteel', station: 'altar', name: 'Sunsteel', out: 'sunsteel', qty: 1, inputs: [['starmetal', 1], ['essence', 3]] }),
  R({ id: 'emberstone', station: 'altar', name: 'Kindle an Emberstone', out: 'emberstone', qty: 1, inputs: [['charcoal', 4], ['essence', 2]] }),
  R({ id: 'unsealscroll', station: 'altar', name: 'Scholar\'s Lens', out: 'unsealscroll', qty: 1, inputs: [['saltglass', 1], ['essence', 2], ['silver', 1]] }),
];

export const RECIPE_BY_ID: Record<string, Recipe> = {};
for (const r of RECIPES) RECIPE_BY_ID[r.id] = r;

export const STATION_NAMES: Record<Station, string> = {
  forge: 'Forge', alchemy: 'Alchemy Table', cooking: 'Cooking Fire', workbench: 'Workbench', altar: 'Ember Altar',
};

/** Material used to temper (upgrade) equipment, by material family and tier. */
export const TEMPER_MATERIAL: Record<string, string[]> = {
  metal: ['iron', 'steel', 'blacksteel', 'starmetal', 'sunsteel'],
  wood: ['wood', 'wood', 'resin', 'emberwood', 'emberwood'],
  leather: ['leather', 'leather', 'leather', 'leather', 'leather'],
  cloth: ['cloth', 'cloth', 'cloth', 'cloth', 'cloth'],
  jewel: ['silver', 'silver', 'silver', 'starmetal', 'sunsteel'],
  bone: ['bone', 'bone', 'bone', 'gloamshard', 'gloamshard'],
};
