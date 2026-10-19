import { Attribute } from '../sim/types';
import { StatMod } from '../sim/stats';

/** Character creation: lineage (body) and origin (history). */
export interface LineageDef {
  id: string;
  name: string;
  desc: string;
  attrs: Partial<Record<Attribute, number>>;
  mods: StatMod[];
  skinRange: number[];
  hairRange: number[];
  eyeGlow?: string;
  perk: string;
}

export const LINEAGES: LineageDef[] = [
  { id: 'human', name: 'Dominion-blooded', desc: 'Descendants of the old empire\'s citizens. Ordinary, stubborn, and everywhere.',
    attrs: { vigor: 2, resolve: 2 }, mods: [{ stat: 'xpPct', value: 10 }], skinRange: [0, 1, 2], hairRange: [0, 1, 2, 3, 4], perk: '+10% experience. Adaptable.' },
  { id: 'ashborn', name: 'Ashborn', desc: 'Grey-skinned folk born under the ashfall. Fire troubles them less than it should.',
    attrs: { might: 2, vigor: 1 }, mods: [{ stat: 'res_fire', value: 25 }, { stat: 'dreadResist', value: 10 }, { stat: 'heatResist', value: 30 }], skinRange: [3], hairRange: [0, 4, 5], perk: '+25% Fire resistance, +10% Dread resistance, heat-hardy.' },
  { id: 'duskborn', name: 'Duskborn', desc: 'Pale, blue-veined, with eyes that catch the light. The Gloam touched their grandparents and did not let go.',
    attrs: { finesse: 2, arcana: 2 }, mods: [{ stat: 'res_gloam', value: 20 }, { stat: 'res_radiance', value: -15 }, { stat: 'stealth', value: 10 }], skinRange: [4], hairRange: [5, 6, 4], eyeGlow: '#a0d0ff', perk: 'Dread rises 40% slower. +20% Gloam resistance, -15% Radiance resistance.' },
  { id: 'thornkin', name: 'Thorn-blooded', desc: 'Half-Thornkin: bark at the knuckles, sap in the veins. Forests welcome them; fire does not.',
    attrs: { vigor: 2, might: 1 }, mods: [{ stat: 'res_venom', value: 25 }, { stat: 'res_fire', value: -20 }, { stat: 'harvestPct', value: 25 }], skinRange: [5], hairRange: [6, 2, 1], perk: 'Regenerate life among trees. +25% Venom resistance, +25% gathering, -20% Fire resistance.' },
];

export interface OriginDef {
  id: string;
  name: string;
  desc: string;
  attrs: Partial<Record<Attribute, number>>;
  gear: { base: string; rarity?: 'worn' | 'common' | 'tempered' }[];
  items: [string, number][];
  silver: number;
  rep: Record<string, number>;
  mods: StatMod[];
  talent?: string;
  perk: string;
}

export const ORIGINS: OriginDef[] = [
  { id: 'warden', name: 'Exiled Warden', desc: 'You held a hearth-gate for six years. Then you opened it for someone you should not have. The Hearthward remembers.',
    attrs: { might: 1, vigor: 1 }, gear: [{ base: 'shortsword' }, { base: 'heater' }, { base: 'jerkin', rarity: 'worn' }, { base: 'cap' }, { base: 'boots', rarity: 'worn' }],
    items: [['healdraught', 1]], silver: 30, rep: { hearthward: -15 }, mods: [{ stat: 'blockPct', value: 5 }], perk: 'Sword and shield. +5% block. The Hearthward think less of you.' },
  { id: 'cutpurse', name: 'Ashrunner Cutpurse', desc: 'You ran embers for an Ashrunner clan until the night you ran with them. They still call you cousin, mostly.',
    attrs: { finesse: 2 }, gear: [{ base: 'dagger' }, { base: 'hood' }, { base: 'tunic', rarity: 'worn' }, { base: 'shoes' }],
    items: [['lampoil', 2], ['firebomb', 1]], silver: 120, rep: { ashrunners: 40, hearthward: -5 }, mods: [{ stat: 'stealth', value: 10 }, { stat: 'silverPct', value: 15 }], perk: 'Ashrunners will not attack you on sight. +15% silver found.' },
  { id: 'novice', name: 'Collegium Novice', desc: 'You studied under Maren Vey herself, copying star-charts by candlelight. When she vanished, you were the only one who went looking.',
    attrs: { arcana: 2, resolve: 1 }, gear: [{ base: 'wand' }, { base: 'tome' }, { base: 'robe', rarity: 'worn' }, { base: 'shoes' }],
    items: [['willtonic', 2]], silver: 40, rep: {}, mods: [{ stat: 'xpPct', value: 5 }], talent: 'pyre_bolt', perk: 'Begins with the Ember Bolt ability. Knows Vey personally.' },
  { id: 'gravedigger', name: 'Grave-digger', desc: 'You buried the dead of Gravenmoor for a living. Lately they have been less inclined to stay buried.',
    attrs: { might: 1, resolve: 2 }, gear: [{ base: 'club' }, { base: 'hood' }, { base: 'jerkin', rarity: 'worn' }, { base: 'boots', rarity: 'worn' }],
    items: [['lampoil', 2]], silver: 25, rep: {}, mods: [{ stat: 'dmgVsUndead', value: 20 }, { stat: 'dreadResist', value: 10 }], perk: '+20% damage against undead, +10% Dread resistance.' },
  { id: 'huntsman', name: 'Huntsman', desc: 'You fed a village with your bow through three hungry winters. Now the village is gone, and you are still hungry.',
    attrs: { finesse: 1, vigor: 1 }, gear: [{ base: 'shortbow' }, { base: 'jerkin', rarity: 'worn' }, { base: 'boots' }],
    items: [['cookedmeat', 3]], silver: 30, rep: {}, mods: [{ stat: 'dmgVsBeast', value: 20 }, { stat: 'harvestPct', value: 20 }], perk: 'Shortbow. +20% damage against beasts, +20% gathering.' },
  { id: 'apostate', name: 'Choir Apostate', desc: 'You sang in the Ashen Choir until you heard what the hymn was for. They do not let singers leave.',
    attrs: { arcana: 2, finesse: 1 }, gear: [{ base: 'gravestaff', rarity: 'worn' }, { base: 'robe' }, { base: 'shoes' }],
    items: [['lightdraught', 1]], silver: 20, rep: { choir: -90, hearthward: -5 }, mods: [{ stat: 'res_gloam', value: 15 }], talent: 'gloam_drain', perk: 'Begins with a Gloam ability. The Choir hunts you.' },
];

export const LINEAGE_BY_ID: Record<string, LineageDef> = {};
for (const l of LINEAGES) LINEAGE_BY_ID[l.id] = l;
export const ORIGIN_BY_ID: Record<string, OriginDef> = {};
for (const o of ORIGINS) ORIGIN_BY_ID[o.id] = o;
