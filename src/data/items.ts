import { StatMod } from '../sim/stats';
import { Element } from '../sim/types';

/**
 * Item bases and simple item definitions (consumables, materials, quest items).
 * Equipment power scales with material tier (1-5) chosen from item level.
 */

export type Slot = 'mainhand' | 'offhand' | 'head' | 'chest' | 'hands' | 'feet' | 'belt' | 'amulet' | 'ring1' | 'ring2' | 'lantern';
export const SLOTS: Slot[] = ['mainhand', 'offhand', 'head', 'chest', 'hands', 'feet', 'belt', 'amulet', 'ring1', 'ring2', 'lantern'];
export const SLOT_NAMES: Record<Slot, string> = {
  mainhand: 'Main Hand', offhand: 'Off Hand', head: 'Head', chest: 'Body', hands: 'Hands', feet: 'Feet', belt: 'Belt',
  amulet: 'Amulet', ring1: 'Ring', ring2: 'Ring', lantern: 'Lantern',
};

export type WeaponClass = 'dagger' | 'sword' | 'sabre' | 'longsword' | 'greatsword' | 'axe' | 'greataxe' | 'mace' | 'warhammer'
  | 'spear' | 'halberd' | 'staff' | 'wand' | 'scepter' | 'bow' | 'longbow' | 'crossbow';

export type MaterialFamily = 'metal' | 'wood' | 'leather' | 'cloth' | 'jewel' | 'bone';

export const TIER_NAMES: Record<MaterialFamily, string[]> = {
  metal: ['Iron', 'Steel', 'Blacksteel', 'Starmetal', 'Sunsteel'],
  wood: ['Ashwood', 'Yew', 'Ironwood', 'Emberwood', 'Heartwood'],
  leather: ['Leather', 'Hardened', 'Studded', 'Shadowhide', 'Drakehide'],
  cloth: ['Linen', 'Wool', 'Silk', 'Gloamweave', 'Sunweave'],
  jewel: ['Copper', 'Silver', 'Gold', 'Starsilver', 'Sunstone'],
  bone: ['Bone', 'Grave-bone', 'Wight-bone', 'Gloam-bone', 'Elder-bone'],
};
/** Visual material key per tier for each family (see render/art/weapons MATERIAL_METAL). */
export const TIER_VISUAL: Record<MaterialFamily, string[]> = {
  metal: ['iron', 'steel', 'blacksteel', 'starmetal', 'sunsteel'],
  wood: ['wood', 'wood', 'blacksteel', 'ember', 'gold'],
  leather: ['leather', 'hide', 'hide', 'gloam', 'crimson'],
  cloth: ['linen', 'wool', 'azure', 'gloam', 'gold'],
  jewel: ['iron', 'steel', 'gold', 'starmetal', 'sunsteel'],
  bone: ['bone', 'bone', 'bone', 'gloam', 'gold'],
};
/** Power multiplier per tier. */
export const TIER_MULT = [1, 1.65, 2.5, 3.55, 4.8];
/** Minimum item level for each tier. */
export const TIER_ILVL = [1, 9, 18, 27, 36];

export function tierForIlvl(ilvl: number): number {
  let t = 0;
  for (let i = 0; i < TIER_ILVL.length; i++) if (ilvl >= TIER_ILVL[i]) t = i;
  return t;
}

/**
 * Base power of equipment at an item level. Each material tier's multiplier
 * holds at its threshold and the curve grows geometrically between them (3% a
 * level past the last tier), so a higher-level find is stronger even within
 * a tier. Before pass 3 power only jumped at the tier thresholds.
 */
export function ilvlMult(ilvl: number): number {
  const L = Math.max(1, ilvl);
  const t = tierForIlvl(L);
  if (t === TIER_ILVL.length - 1) return TIER_MULT[t] * Math.pow(1.03, L - TIER_ILVL[t]);
  const f = (L - TIER_ILVL[t]) / (TIER_ILVL[t + 1] - TIER_ILVL[t]);
  return TIER_MULT[t] * Math.pow(TIER_MULT[t + 1] / TIER_MULT[t], f);
}

export interface BaseCommon {
  id: string;
  name: string;
  family: MaterialFamily;
  /** Base gold value at tier 1. */
  value: number;
  implicit?: StatMod[];
  /** Drop weight multiplier. */
  dropWeight?: number;
  /** Minimum item level to drop. */
  minIlvl?: number;
  desc?: string;
}

export interface WeaponBase extends BaseCommon {
  kind: 'weapon';
  wclass: WeaponClass;
  hands: 1 | 2;
  dmg: [number, number];
  /** Attack speed multiplier (1 = sword). */
  speed: number;
  /** Melee reach in pixels from the wielder's centre; projectile range for ranged. */
  reach: number;
  crit: number;
  req: { might?: number; finesse?: number; arcana?: number };
  element?: Element;
  tags: string[];
}

export interface ArmorBase extends BaseCommon {
  kind: 'armor';
  slot: 'head' | 'chest' | 'hands' | 'feet' | 'belt';
  weight: 'light' | 'medium' | 'heavy';
  armor: number;
  look?: { chest?: string; helm?: string };
}

export interface OffhandBase extends BaseCommon {
  kind: 'offhand';
  otype: 'buckler' | 'shield' | 'tower' | 'tome' | 'torch' | 'quiver';
  armor: number;
  /** Block damage reduction 0..1. */
  block: number;
  /** Perfect-block (parry) window in seconds. */
  parry: number;
}

export interface AccessoryBase extends BaseCommon {
  kind: 'accessory';
  slot: 'amulet' | 'ring';
}

export interface LanternBase extends BaseCommon {
  kind: 'lantern';
  radius: number;
  /** Fuel burned per in-game hour while lit. */
  burn: number;
  flare: number;
  /** Detection multiplier while lit (lower = stealthier light). */
  glare: number;
  color: number;
}

export type EquipBase = WeaponBase | ArmorBase | OffhandBase | AccessoryBase | LanternBase;

const W = (b: Omit<WeaponBase, 'kind' | 'family'> & { family?: MaterialFamily }): WeaponBase => ({ kind: 'weapon', family: b.family ?? 'metal', ...b });

export const WEAPONS: WeaponBase[] = [
  W({ id: 'dagger', name: 'Dagger', wclass: 'dagger', hands: 1, dmg: [3, 6], speed: 1.45, reach: 20, crit: 8, req: { finesse: 12 }, value: 14, tags: ['melee', 'blade', 'onehand'], desc: 'Critical strikes against stunned or unaware foes deal triple damage.' }),
  W({ id: 'kris', name: 'Kris', wclass: 'dagger', hands: 1, dmg: [3, 7], speed: 1.35, reach: 20, crit: 6, req: { finesse: 13 }, value: 18, implicit: [{ stat: 'statusChance', value: 25 }], tags: ['melee', 'blade', 'onehand'], minIlvl: 4, desc: 'Wavy blade. Opens bleeding wounds.' }),
  W({ id: 'shortsword', name: 'Shortsword', wclass: 'sword', hands: 1, dmg: [5, 9], speed: 1.15, reach: 25, crit: 5, req: { might: 10, finesse: 10 }, value: 16, tags: ['melee', 'blade', 'onehand'] }),
  W({ id: 'sabre', name: 'Sabre', wclass: 'sabre', hands: 1, dmg: [4, 10], speed: 1.25, reach: 26, crit: 6, req: { finesse: 13 }, value: 20, implicit: [{ stat: 'attackSpeedPct', value: 5 }], tags: ['melee', 'blade', 'onehand'], minIlvl: 3 }),
  W({ id: 'longsword', name: 'Longsword', wclass: 'longsword', hands: 1, dmg: [7, 12], speed: 1.0, reach: 30, crit: 5, req: { might: 13 }, value: 24, tags: ['melee', 'blade', 'onehand'], minIlvl: 5 }),
  W({ id: 'greatsword', name: 'Greatsword', wclass: 'greatsword', hands: 2, dmg: [14, 22], speed: 0.78, reach: 36, crit: 5, req: { might: 16 }, value: 34, tags: ['melee', 'blade', 'twohand'], desc: 'Hold the secondary button to charge a sweeping heavy strike.' }),
  W({ id: 'hatchet', name: 'Hatchet', wclass: 'axe', hands: 1, dmg: [5, 10], speed: 1.08, reach: 24, crit: 5, req: { might: 11 }, value: 15, implicit: [{ stat: 'harvestPct', value: 15 }], tags: ['melee', 'axe', 'onehand'] }),
  W({ id: 'beardaxe', name: 'Bearded Axe', wclass: 'axe', hands: 1, dmg: [6, 13], speed: 0.98, reach: 26, crit: 5, req: { might: 13 }, value: 22, implicit: [{ stat: 'statusChance', value: 15 }], tags: ['melee', 'axe', 'onehand'], minIlvl: 4 }),
  W({ id: 'greataxe', name: 'Greataxe', wclass: 'greataxe', hands: 2, dmg: [15, 27], speed: 0.72, reach: 34, crit: 6, req: { might: 17 }, value: 36, tags: ['melee', 'axe', 'twohand'], minIlvl: 3 }),
  W({ id: 'club', name: 'Cudgel', wclass: 'mace', hands: 1, dmg: [4, 8], speed: 1.05, reach: 23, crit: 3, req: { might: 10 }, value: 8, family: 'wood', implicit: [{ stat: 'knockbackPct', value: 25 }], tags: ['melee', 'blunt', 'onehand'] }),
  W({ id: 'mace', name: 'Flanged Mace', wclass: 'mace', hands: 1, dmg: [6, 11], speed: 0.95, reach: 24, crit: 4, req: { might: 13 }, value: 22, implicit: [{ stat: 'armorPen', value: 15 }], tags: ['melee', 'blunt', 'onehand'], minIlvl: 3, desc: 'Blunt weapons shatter skeletons for good and crack armour.' }),
  W({ id: 'warhammer', name: 'Warhammer', wclass: 'warhammer', hands: 2, dmg: [16, 28], speed: 0.66, reach: 33, crit: 4, req: { might: 18 }, value: 38, implicit: [{ stat: 'armorPen', value: 20 }], tags: ['melee', 'blunt', 'twohand'], minIlvl: 4 }),
  W({ id: 'spear', name: 'Spear', wclass: 'spear', hands: 2, dmg: [8, 15], speed: 1.0, reach: 44, crit: 5, req: { might: 11, finesse: 11 }, value: 20, family: 'metal', tags: ['melee', 'polearm', 'twohand'], desc: 'Long thrusts keep foes at bay.' }),
  W({ id: 'halberd', name: 'Halberd', wclass: 'halberd', hands: 2, dmg: [13, 24], speed: 0.76, reach: 42, crit: 5, req: { might: 15, finesse: 11 }, value: 34, tags: ['melee', 'polearm', 'twohand'], minIlvl: 6 }),
  W({ id: 'shortbow', name: 'Shortbow', wclass: 'bow', hands: 2, dmg: [5, 10], speed: 1.15, reach: 260, crit: 6, req: { finesse: 11 }, value: 18, family: 'wood', tags: ['ranged', 'bow', 'twohand'], desc: 'Hold to draw; release to loose. A full draw hits much harder.' }),
  W({ id: 'longbow', name: 'Longbow', wclass: 'longbow', hands: 2, dmg: [8, 16], speed: 0.88, reach: 340, crit: 7, req: { finesse: 14 }, value: 30, family: 'wood', tags: ['ranged', 'bow', 'twohand'], minIlvl: 5 }),
  W({ id: 'crossbow', name: 'Crossbow', wclass: 'crossbow', hands: 2, dmg: [14, 22], speed: 0.62, reach: 300, crit: 5, req: { might: 11, finesse: 11 }, value: 32, family: 'wood', implicit: [{ stat: 'armorPen', value: 25 }], tags: ['ranged', 'crossbow', 'twohand'], minIlvl: 4, desc: 'Bolts pierce through the first target.' }),
  W({ id: 'oakstaff', name: 'Staff', wclass: 'staff', hands: 2, dmg: [6, 11], speed: 0.95, reach: 230, crit: 5, req: { arcana: 12 }, value: 22, family: 'wood', implicit: [{ stat: 'spellPct', value: 15 }], tags: ['caster', 'staff', 'twohand'], desc: 'Primary attack hurls a bolt of the staff\'s element, costing Will.' }),
  W({ id: 'emberstaff', name: 'Ember Staff', wclass: 'staff', hands: 2, dmg: [7, 12], speed: 0.95, reach: 230, crit: 5, req: { arcana: 13 }, value: 30, family: 'wood', element: 'fire', implicit: [{ stat: 'dmg_fire', value: 20 }], tags: ['caster', 'staff', 'twohand'], minIlvl: 3 }),
  W({ id: 'rimestaff', name: 'Rime Staff', wclass: 'staff', hands: 2, dmg: [6, 11], speed: 0.95, reach: 230, crit: 5, req: { arcana: 13 }, value: 30, family: 'wood', element: 'frost', implicit: [{ stat: 'dmg_frost', value: 20 }], tags: ['caster', 'staff', 'twohand'], minIlvl: 3 }),
  W({ id: 'stormstaff', name: 'Storm Staff', wclass: 'staff', hands: 2, dmg: [3, 15], speed: 0.95, reach: 230, crit: 6, req: { arcana: 13 }, value: 30, family: 'wood', element: 'storm', implicit: [{ stat: 'dmg_storm', value: 20 }], tags: ['caster', 'staff', 'twohand'], minIlvl: 3 }),
  W({ id: 'gravestaff', name: 'Grave Staff', wclass: 'staff', hands: 2, dmg: [6, 12], speed: 0.95, reach: 230, crit: 5, req: { arcana: 14 }, value: 34, family: 'bone', element: 'gloam', implicit: [{ stat: 'dmg_gloam', value: 20 }], tags: ['caster', 'staff', 'twohand'], minIlvl: 6 }),
  W({ id: 'wand', name: 'Wand', wclass: 'wand', hands: 1, dmg: [3, 6], speed: 1.35, reach: 200, crit: 6, req: { arcana: 11 }, value: 18, family: 'bone', implicit: [{ stat: 'castSpeedPct', value: 8 }], tags: ['caster', 'wand', 'onehand'] }),
  W({ id: 'scepter', name: 'Scepter', wclass: 'scepter', hands: 1, dmg: [6, 10], speed: 0.95, reach: 24, crit: 4, req: { might: 10, arcana: 12 }, value: 30, element: 'radiance', implicit: [{ stat: 'dmg_radiance', value: 20 }, { stat: 'spellPct', value: 8 }], tags: ['melee', 'blunt', 'caster', 'onehand'], minIlvl: 4, desc: 'Strikes release a small burst of radiance.' }),
];

const A = (b: Omit<ArmorBase, 'kind'>): ArmorBase => ({ kind: 'armor', ...b });
const HEAVY: StatMod[] = [{ stat: 'dodgeCostPct', value: -20 }, { stat: 'poise', value: 6 }];
const LIGHT: StatMod[] = [{ stat: 'dodgeCostPct', value: 10 }];

export const ARMORS: ArmorBase[] = [
  // Head
  A({ id: 'hood', name: 'Hood', slot: 'head', weight: 'light', family: 'cloth', armor: 2, value: 8, implicit: [{ stat: 'stealth', value: 8 }], look: { helm: 'hood' } }),
  A({ id: 'cap', name: 'Cap', slot: 'head', weight: 'medium', family: 'leather', armor: 4, value: 10, look: { helm: 'cap' } }),
  A({ id: 'coif', name: 'Coif', slot: 'head', weight: 'medium', family: 'metal', armor: 6, value: 14, minIlvl: 3, look: { helm: 'coif' } }),
  A({ id: 'helm', name: 'Helm', slot: 'head', weight: 'heavy', family: 'metal', armor: 9, value: 20, minIlvl: 5, implicit: [{ stat: 'poise', value: 3 }], look: { helm: 'helm' } }),
  A({ id: 'greathelm', name: 'Greathelm', slot: 'head', weight: 'heavy', family: 'metal', armor: 12, value: 28, minIlvl: 10, implicit: [{ stat: 'poise', value: 5 }, { stat: 'stealth', value: -10 }], look: { helm: 'greathelm' } }),
  A({ id: 'circlet', name: 'Circlet', slot: 'head', weight: 'light', family: 'jewel', armor: 1, value: 26, minIlvl: 6, implicit: [{ stat: 'will', value: 10 }], look: { helm: 'circlet' } }),
  // Chest
  A({ id: 'robe', name: 'Robe', slot: 'chest', weight: 'light', family: 'cloth', armor: 5, value: 14, implicit: [{ stat: 'willRegenPct', value: 20 }, ...LIGHT], look: { chest: 'robe' } }),
  A({ id: 'tunic', name: 'Padded Tunic', slot: 'chest', weight: 'light', family: 'cloth', armor: 7, value: 12, implicit: LIGHT, look: { chest: 'cloth' } }),
  A({ id: 'jerkin', name: 'Jerkin', slot: 'chest', weight: 'medium', family: 'leather', armor: 12, value: 18, look: { chest: 'leather' } }),
  A({ id: 'brigandine', name: 'Brigandine', slot: 'chest', weight: 'medium', family: 'leather', armor: 16, value: 26, minIlvl: 6, implicit: [{ stat: 'res_physical', value: 0 }], look: { chest: 'leather' } }),
  A({ id: 'hauberk', name: 'Mail Hauberk', slot: 'chest', weight: 'heavy', family: 'metal', armor: 22, value: 30, minIlvl: 3, implicit: HEAVY, look: { chest: 'mail' } }),
  A({ id: 'cuirass', name: 'Plate Cuirass', slot: 'chest', weight: 'heavy', family: 'metal', armor: 30, value: 44, minIlvl: 9, implicit: [...HEAVY, { stat: 'moveSpeedPct', value: -3 }], look: { chest: 'plate' } }),
  // Hands
  A({ id: 'wraps', name: 'Wraps', slot: 'hands', weight: 'light', family: 'cloth', armor: 1, value: 6, implicit: [{ stat: 'castSpeedPct', value: 4 }] }),
  A({ id: 'gloves', name: 'Gloves', slot: 'hands', weight: 'medium', family: 'leather', armor: 3, value: 9 }),
  A({ id: 'gauntlets', name: 'Gauntlets', slot: 'hands', weight: 'heavy', family: 'metal', armor: 6, value: 16, minIlvl: 4, implicit: [{ stat: 'blockPct', value: 4 }] }),
  // Feet
  A({ id: 'shoes', name: 'Soft Shoes', slot: 'feet', weight: 'light', family: 'cloth', armor: 1, value: 6, implicit: [{ stat: 'stealth', value: 6 }] }),
  A({ id: 'boots', name: 'Boots', slot: 'feet', weight: 'medium', family: 'leather', armor: 3, value: 9, implicit: [{ stat: 'moveSpeedPct', value: 3 }] }),
  A({ id: 'greaves', name: 'Greaves', slot: 'feet', weight: 'heavy', family: 'metal', armor: 6, value: 16, minIlvl: 4, implicit: [{ stat: 'poise', value: 3 }] }),
  // Belt
  A({ id: 'sash', name: 'Sash', slot: 'belt', weight: 'light', family: 'cloth', armor: 0, value: 8, implicit: [{ stat: 'potionDurPct', value: 20 }] }),
  A({ id: 'belt', name: 'Belt', slot: 'belt', weight: 'medium', family: 'leather', armor: 2, value: 10, implicit: [{ stat: 'flaskHealPct', value: 10 }] }),
  A({ id: 'girdle', name: 'Girdle', slot: 'belt', weight: 'heavy', family: 'metal', armor: 4, value: 18, minIlvl: 7, implicit: [{ stat: 'flaskCharges', value: 1 }] }),
];

const OH = (b: Omit<OffhandBase, 'kind'>): OffhandBase => ({ kind: 'offhand', ...b });
export const OFFHANDS: OffhandBase[] = [
  OH({ id: 'buckler', name: 'Buckler', otype: 'buckler', family: 'metal', armor: 3, block: 0.6, parry: 0.26, value: 12, desc: 'Small and quick. A wide window to parry.' }),
  OH({ id: 'heater', name: 'Heater Shield', otype: 'shield', family: 'wood', armor: 8, block: 0.78, parry: 0.18, value: 18 }),
  OH({ id: 'tower', name: 'Tower Shield', otype: 'tower', family: 'metal', armor: 14, block: 0.92, parry: 0.12, value: 30, minIlvl: 5, implicit: [{ stat: 'moveSpeedPct', value: -5 }, { stat: 'poise', value: 8 }] }),
  OH({ id: 'tome', name: 'Tome', otype: 'tome', family: 'cloth', armor: 0, block: 0, parry: 0, value: 22, implicit: [{ stat: 'spellPct', value: 12 }, { stat: 'willRegen', value: 0.4 }], desc: 'Without a shield, the secondary button raises an Arcane Ward fuelled by Will.' }),
  OH({ id: 'torch', name: 'Torch', otype: 'torch', family: 'wood', armor: 0, block: 0, parry: 0, value: 3, implicit: [{ stat: 'lightRadius', value: 3 }, { stat: 'add_fire_min', value: 1 }, { stat: 'add_fire_max', value: 3 }], desc: 'Burns without fuel. Light, warmth, and something to hit wolves with.' }),
];

const AC = (b: Omit<AccessoryBase, 'kind'>): AccessoryBase => ({ kind: 'accessory', ...b });
export const ACCESSORIES: AccessoryBase[] = [
  AC({ id: 'ring', name: 'Ring', slot: 'ring', family: 'jewel', value: 20 }),
  AC({ id: 'signet', name: 'Signet', slot: 'ring', family: 'jewel', value: 24, implicit: [{ stat: 'silverPct', value: 10 }] }),
  AC({ id: 'bandring', name: 'Ember Band', slot: 'ring', family: 'jewel', value: 24, implicit: [{ stat: 'res_fire', value: 8 }], minIlvl: 3 }),
  AC({ id: 'coldring', name: 'Rime Band', slot: 'ring', family: 'jewel', value: 24, implicit: [{ stat: 'res_frost', value: 8 }], minIlvl: 3 }),
  AC({ id: 'gloamring', name: 'Dusk Band', slot: 'ring', family: 'jewel', value: 28, implicit: [{ stat: 'res_gloam', value: 8 }], minIlvl: 6 }),
  AC({ id: 'amulet', name: 'Amulet', slot: 'amulet', family: 'jewel', value: 26 }),
  AC({ id: 'talisman', name: 'Sun Talisman', slot: 'amulet', family: 'jewel', value: 30, implicit: [{ stat: 'dreadResist', value: 10 }] }),
  AC({ id: 'locket', name: 'Locket', slot: 'amulet', family: 'jewel', value: 30, implicit: [{ stat: 'life', value: 12 }], minIlvl: 3 }),
  AC({ id: 'charm', name: 'Bone Charm', slot: 'amulet', family: 'bone', value: 24, implicit: [{ stat: 'statusResist', value: 8 }], minIlvl: 4 }),
];

const L = (b: Omit<LanternBase, 'kind'>): LanternBase => ({ kind: 'lantern', ...b });
export const LANTERNS: LanternBase[] = [
  L({ id: 'tinlantern', name: 'Tin Lantern', family: 'metal', radius: 5.5, burn: 9, flare: 1, glare: 1.8, color: 0xffa050, value: 10 }),
  L({ id: 'hoodedlantern', name: 'Hooded Lantern', family: 'metal', radius: 4.6, burn: 7.5, flare: 0.8, glare: 1.25, color: 0xffb070, value: 22, minIlvl: 3, desc: 'Shuttered sides. Less light, far less attention.' }),
  L({ id: 'ironlantern', name: 'Iron Lantern', family: 'metal', radius: 6.5, burn: 8, flare: 1.1, glare: 1.9, color: 0xffa040, value: 30, minIlvl: 6 }),
  L({ id: 'censer', name: 'Censer Lantern', family: 'metal', radius: 5.5, burn: 9.5, flare: 1.4, glare: 1.7, color: 0xffd090, value: 36, minIlvl: 8, implicit: [{ stat: 'dreadResist', value: 15 }], desc: 'Burns incense with the oil. The Gloam finds the smell unbearable.' }),
  L({ id: 'gravelamp', name: 'Gravelamp', family: 'bone', radius: 4.8, burn: 6, flare: 1.2, glare: 1.2, color: 0x80ffb0, value: 40, minIlvl: 10, implicit: [{ stat: 'dmgVsUndead', value: 20 }], desc: 'Corpse-light. The dead see it as one of their own.' }),
  L({ id: 'sunlamp', name: 'Sunlamp', family: 'jewel', radius: 8, burn: 11, flare: 1.6, glare: 2.4, color: 0xffe0a0, value: 80, minIlvl: 20, implicit: [{ stat: 'dmg_radiance', value: 20 }], desc: 'Holds a mote of true sunlight. It blinds everything nearby, you included.' }),
];

export const ALL_BASES: EquipBase[] = [...WEAPONS, ...ARMORS, ...OFFHANDS, ...ACCESSORIES, ...LANTERNS];
export const BASE_BY_ID: Record<string, EquipBase> = {};
for (const b of ALL_BASES) BASE_BY_ID[b.id] = b;

export function slotOfBase(b: EquipBase): Slot[] {
  switch (b.kind) {
    case 'weapon': return ['mainhand'];
    case 'offhand': return ['offhand'];
    case 'armor': return [b.slot];
    case 'accessory': return b.slot === 'ring' ? ['ring1', 'ring2'] : ['amulet'];
    case 'lantern': return ['lantern'];
  }
}

// ------------------------------------------------------------------ simple items

export type SimpleKind = 'consumable' | 'material' | 'quest' | 'key' | 'lore' | 'recipe' | 'misc' | 'ammo';

export interface SimpleItem {
  id: string;
  name: string;
  kind: SimpleKind;
  value: number;
  stack: number;
  desc: string;
  icon: string;
  /** Consumable effect id handled by sim/consumables.ts. */
  use?: string;
  tier?: number;
  tags?: string[];
}

const S = (b: SimpleItem): SimpleItem => b;
export const SIMPLE_ITEMS: SimpleItem[] = [
  // Consumables
  S({ id: 'lampoil', name: 'Lamp Oil', kind: 'consumable', value: 6, stack: 20, icon: 'flask:oil', use: 'fuel', desc: 'Refills a third of your lantern.' }),
  S({ id: 'healdraught', name: 'Healing Draught', kind: 'consumable', value: 25, stack: 10, icon: 'potion:red', use: 'heal', desc: 'Restores 40% Life over 4 seconds.' }),
  S({ id: 'staminatonic', name: 'Stamina Tonic', kind: 'consumable', value: 20, stack: 10, icon: 'potion:green', use: 'stamina', desc: 'Stamina regenerates twice as fast for 30 seconds.' }),
  S({ id: 'willtonic', name: 'Will Tonic', kind: 'consumable', value: 22, stack: 10, icon: 'potion:blue', use: 'will', desc: 'Restores 60 Will.' }),
  S({ id: 'lightdraught', name: 'Lightdraught', kind: 'consumable', value: 30, stack: 10, icon: 'potion:gold', use: 'lightdraught', desc: 'Dread does not rise for 3 minutes, and your eyes glow faintly.' }),
  S({ id: 'shadowveil', name: 'Shadowveil', kind: 'consumable', value: 40, stack: 10, icon: 'potion:violet', use: 'veil', desc: 'You are much harder to see for 60 seconds. Attacking breaks the veil.' }),
  S({ id: 'hearthbrew', name: 'Hearthbrew', kind: 'consumable', value: 18, stack: 10, icon: 'potion:orange', use: 'warmth', desc: 'Warm through. Immune to cold exposure for 5 minutes.' }),
  S({ id: 'coolbalm', name: 'Cinder Balm', kind: 'consumable', value: 18, stack: 10, icon: 'potion:teal', use: 'coolbalm', desc: 'Immune to heat exposure for 5 minutes. +20% Fire resistance.' }),
  S({ id: 'antidote', name: 'Antidote', kind: 'consumable', value: 14, stack: 10, icon: 'potion:white', use: 'antidote', desc: 'Cures Poison and Withering; brief immunity.' }),
  S({ id: 'firebomb', name: 'Fire Bomb', kind: 'consumable', value: 22, stack: 10, icon: 'bomb:fire', use: 'bomb:fire', desc: 'Throw at the cursor. Bursts into flame and ignites oil and dry grass.' }),
  S({ id: 'frostbomb', name: 'Frost Bomb', kind: 'consumable', value: 22, stack: 10, icon: 'bomb:frost', use: 'bomb:frost', desc: 'Throw at the cursor. Chills and freezes wet targets.' }),
  S({ id: 'flashbomb', name: 'Flash Bomb', kind: 'consumable', value: 26, stack: 10, icon: 'bomb:radiance', use: 'bomb:flash', desc: 'A burst of captured daylight. Stuns Gloamspawn and reveals the hidden.' }),
  S({ id: 'oilflask', name: 'Oil Flask', kind: 'consumable', value: 10, stack: 10, icon: 'bomb:oil', use: 'bomb:oil', desc: 'Throw to coat the ground and anything standing there in oil.' }),
  S({ id: 'fireoil', name: 'Fire Oil', kind: 'consumable', value: 20, stack: 10, icon: 'vial:fire', use: 'coat:fire', desc: 'Coat your weapon: +fire damage and a chance to Burn for 40 hits.' }),
  S({ id: 'frostoil', name: 'Frost Oil', kind: 'consumable', value: 20, stack: 10, icon: 'vial:frost', use: 'coat:frost', desc: 'Coat your weapon: +frost damage and a chance to Chill for 40 hits.' }),
  S({ id: 'venomoil', name: 'Venom Oil', kind: 'consumable', value: 20, stack: 10, icon: 'vial:venom', use: 'coat:venom', desc: 'Coat your weapon: +venom damage and a chance to Poison for 40 hits.' }),
  S({ id: 'sunoil', name: 'Sun Oil', kind: 'consumable', value: 30, stack: 10, icon: 'vial:radiance', use: 'coat:radiance', desc: 'Coat your weapon: +radiance damage for 40 hits. Gloamspawn hate it.' }),
  S({ id: 'campkit', name: 'Campfire Kit', kind: 'consumable', value: 12, stack: 5, icon: 'kit:camp', use: 'campfire', desc: 'Build a campfire where you stand: a place to rest, cook and save.' }),
  S({ id: 'recallscroll', name: 'Hearth Scroll', kind: 'consumable', value: 45, stack: 5, icon: 'scroll:gold', use: 'recall', desc: 'Return to the last hearth or campfire you rested at.' }),
  S({ id: 'unsealscroll', name: 'Scholar\'s Lens', kind: 'consumable', value: 60, stack: 5, icon: 'lens', use: 'insight', desc: 'Reveals the trial of a Dormant relic and grants a quarter of its progress.' }),
  // Food
  S({ id: 'duskberry', name: 'Duskberries', kind: 'consumable', value: 2, stack: 20, icon: 'food:berry', use: 'food:snack', desc: 'Tart. Restores a little Life.' }),
  S({ id: 'rawmeat', name: 'Raw Meat', kind: 'material', value: 3, stack: 20, icon: 'food:meat', desc: 'Cook it at a fire.' }),
  S({ id: 'cookedmeat', name: 'Roast Meat', kind: 'consumable', value: 8, stack: 20, icon: 'food:roast', use: 'food:roast', desc: 'Well Fed: +20 Life and +2 Life regeneration for 8 minutes.' }),
  S({ id: 'stew', name: 'Ashroot Stew', kind: 'consumable', value: 16, stack: 10, icon: 'food:stew', use: 'food:stew', desc: 'Well Fed: +30% Stamina regeneration and +15 Stamina for 10 minutes.' }),
  S({ id: 'fishpie', name: 'Eel Pie', kind: 'consumable', value: 18, stack: 10, icon: 'food:pie', use: 'food:pie', desc: 'Well Fed: +15% Frost and Storm resistance and +25 Life for 10 minutes.' }),
  S({ id: 'bread', name: 'Hearthbread', kind: 'consumable', value: 6, stack: 20, icon: 'food:bread', use: 'food:bread', desc: 'Well Fed: +10 Life, +1 Will regeneration for 8 minutes.' }),
  S({ id: 'spicedwine', name: 'Spiced Wine', kind: 'consumable', value: 14, stack: 10, icon: 'potion:wine', use: 'food:wine', desc: 'Well Fed: +15% Dread resistance and warmth for 6 minutes. Slightly reckless.' }),
  // Materials
  S({ id: 'wood', name: 'Wood', kind: 'material', value: 1, stack: 99, icon: 'mat:wood', desc: 'Firewood and timber.' }),
  S({ id: 'stone', name: 'Stone', kind: 'material', value: 1, stack: 99, icon: 'mat:stone', desc: 'Rough stone.' }),
  S({ id: 'charcoal', name: 'Charcoal', kind: 'material', value: 2, stack: 99, icon: 'mat:charcoal', desc: 'Burns hot. Smiths want it.' }),
  S({ id: 'ironore', name: 'Iron Ore', kind: 'material', value: 3, stack: 99, icon: 'ore:iron', desc: 'Smelt into iron.' }),
  S({ id: 'silverore', name: 'Silver Ore', kind: 'material', value: 8, stack: 99, icon: 'ore:silver', desc: 'Silver burns the Gloam.' }),
  S({ id: 'blackore', name: 'Blacksteel Ore', kind: 'material', value: 12, stack: 99, icon: 'ore:black', desc: 'Dense, dark ore from the deep places.' }),
  S({ id: 'starore', name: 'Starmetal Ore', kind: 'material', value: 30, stack: 99, icon: 'ore:star', desc: 'Fell from the sky with the sun\'s pieces.' }),
  S({ id: 'emberstone', name: 'Emberstone', kind: 'material', value: 16, stack: 99, icon: 'ore:ember', desc: 'A coal that never quite goes out. Fuel, catalyst, currency.' }),
  S({ id: 'rimecrystal', name: 'Rime Crystal', kind: 'material', value: 14, stack: 99, icon: 'gem:frost', desc: 'Cold enough to burn.' }),
  S({ id: 'saltglass', name: 'Saltglass', kind: 'material', value: 10, stack: 99, icon: 'gem:salt', desc: 'Sea-salt fused by sunfire.' }),
  S({ id: 'gloamshard', name: 'Gloam Shard', kind: 'material', value: 22, stack: 99, icon: 'gem:gloam', desc: 'A splinter of solid dark.' }),
  S({ id: 'emberwood', name: 'Emberwood', kind: 'material', value: 12, stack: 99, icon: 'mat:emberwood', desc: 'Wood that remembers the sun.' }),
  S({ id: 'hide', name: 'Hide', kind: 'material', value: 3, stack: 99, icon: 'mat:hide', desc: 'Raw hide. Tan it into leather.' }),
  S({ id: 'leather', name: 'Leather', kind: 'material', value: 6, stack: 99, icon: 'mat:leather', desc: 'Tanned and ready.' }),
  S({ id: 'bone', name: 'Bone', kind: 'material', value: 2, stack: 99, icon: 'mat:bone', desc: 'Bones. You know whose.' }),
  S({ id: 'chitin', name: 'Chitin', kind: 'material', value: 5, stack: 99, icon: 'mat:chitin', desc: 'Hard shell plates.' }),
  S({ id: 'ichor', name: 'Gloam Ichor', kind: 'material', value: 8, stack: 99, icon: 'mat:ichor', desc: 'Black, cold, and faintly singing.' }),
  S({ id: 'essence', name: 'Ember Essence', kind: 'material', value: 14, stack: 99, icon: 'mat:essence', desc: 'Concentrated light, wrung from slain Gloamspawn.' }),
  S({ id: 'cloth', name: 'Cloth Scraps', kind: 'material', value: 2, stack: 99, icon: 'mat:cloth', desc: 'Rags, mostly.' }),
  S({ id: 'iron', name: 'Iron Ingot', kind: 'material', value: 8, stack: 99, icon: 'ingot:iron', desc: 'Smelted iron.' }),
  S({ id: 'steel', name: 'Steel Ingot', kind: 'material', value: 18, stack: 99, icon: 'ingot:steel', desc: 'Iron, folded with charcoal.' }),
  S({ id: 'blacksteel', name: 'Blacksteel Ingot', kind: 'material', value: 40, stack: 99, icon: 'ingot:black', desc: 'Takes an edge that never dulls.' }),
  S({ id: 'starmetal', name: 'Starmetal Ingot', kind: 'material', value: 90, stack: 99, icon: 'ingot:star', desc: 'Light as a promise.' }),
  S({ id: 'sunsteel', name: 'Sunsteel Ingot', kind: 'material', value: 200, stack: 99, icon: 'ingot:sun', desc: 'Forged in an ember altar from starmetal and essence.' }),
  S({ id: 'silver', name: 'Silver Ingot', kind: 'material', value: 22, stack: 99, icon: 'ingot:silver', desc: 'For rings, wards and silver oil.' }),
  S({ id: 'flint', name: 'Flint', kind: 'material', value: 1, stack: 99, icon: 'mat:flint', desc: 'Strikes a spark.' }),
  S({ id: 'resin', name: 'Pine Resin', kind: 'material', value: 2, stack: 99, icon: 'mat:resin', desc: 'Sticky, flammable, useful.' }),
  S({ id: 'feather', name: 'Feathers', kind: 'material', value: 1, stack: 99, icon: 'mat:feather', desc: 'For fletching.' }),
  // Herbs
  S({ id: 'ashbloom', name: 'Ashbloom', kind: 'material', value: 3, stack: 99, icon: 'herb:ashbloom', desc: 'Red flowers that grow best in ash.', tags: ['herb'] }),
  S({ id: 'bogmyrtle', name: 'Bogmyrtle', kind: 'material', value: 3, stack: 99, icon: 'herb:bogmyrtle', desc: 'Bitter fen-shrub.', tags: ['herb'] }),
  S({ id: 'gloomcap', name: 'Gloomcap', kind: 'material', value: 5, stack: 99, icon: 'herb:gloomcap', desc: 'A violet mushroom that grows where light does not.', tags: ['herb'] }),
  S({ id: 'frostwort', name: 'Frostwort', kind: 'material', value: 5, stack: 99, icon: 'herb:frostwort', desc: 'Pale leaves that crackle when crushed.', tags: ['herb'] }),
  S({ id: 'emberroot', name: 'Emberroot', kind: 'material', value: 7, stack: 99, icon: 'herb:emberroot', desc: 'A root that is warm to the touch.', tags: ['herb'] }),
  S({ id: 'saltleaf', name: 'Saltleaf', kind: 'material', value: 3, stack: 99, icon: 'herb:saltleaf', desc: 'Grey succulent from the coast.', tags: ['herb'] }),
  S({ id: 'wolfsbane', name: 'Wolfsbane', kind: 'material', value: 4, stack: 99, icon: 'herb:wolfsbane', desc: 'Purple bells. Poisonous, mostly.', tags: ['herb'] }),
  S({ id: 'moonpetal', name: 'Moonpetal', kind: 'material', value: 12, stack: 99, icon: 'herb:moonpetal', desc: 'Only opens at night. Glows like a small moon.', tags: ['herb'] }),
  S({ id: 'sunmoss', name: 'Sunmoss', kind: 'material', value: 9, stack: 99, icon: 'herb:sunmoss', desc: 'Yellow moss that drinks what little sun there is.', tags: ['herb'] }),
  S({ id: 'thornberry', name: 'Thornberries', kind: 'material', value: 2, stack: 99, icon: 'herb:thornberry', desc: 'Sour red berries on wicked twigs.', tags: ['herb'] }),
  S({ id: 'graveroot', name: 'Graveroot', kind: 'material', value: 4, stack: 99, icon: 'herb:graveroot', desc: 'Pale root that grows in old graves.', tags: ['herb'] }),
  S({ id: 'palecap', name: 'Pale Mushrooms', kind: 'material', value: 2, stack: 99, icon: 'herb:palecap', desc: 'Edible. Probably.', tags: ['herb'] }),
  S({ id: 'glowcap', name: 'Glowcap', kind: 'material', value: 6, stack: 99, icon: 'herb:glowcap', desc: 'Faintly luminous fungus.', tags: ['herb'] }),
  // Special
  S({ id: 'flaskshard', name: 'Flask Shard', kind: 'misc', value: 0, stack: 99, icon: 'shard:flask', use: 'flaskshard', desc: 'A sliver of Auric glass that holds embers. Use to add a charge to your Ember Flask.' }),
  S({ id: 'trophy', name: 'Trophy', kind: 'misc', value: 40, stack: 1, icon: 'trophy', desc: 'Proof that a named foe is dead. Merchants and captains pay well for such things, and the tale comes free.' }),
  S({ id: 'treasuremap', name: 'Weathered Map', kind: 'misc', value: 15, stack: 1, icon: 'map', use: 'readmap', desc: 'Somebody\'s careful map, with a cross on it. Read it to see where.' }),
  S({ id: 'powersigil', name: 'Ember Sigil', kind: 'misc', value: 60, stack: 1, icon: 'sigil', desc: 'A Power drawn out of an exalted item at an Ember Altar. An altar can bind it into a Runed or Exalted item able to carry it.' }),
  S({ id: 'cinderheart', name: 'Cinder Heart', kind: 'misc', value: 0, stack: 99, icon: 'shard:heart', use: 'cinderheart', desc: 'Use to strengthen your Ember Flask\'s healing.' }),
  S({ id: 'arrows', name: 'Arrows', kind: 'ammo', value: 0, stack: 999, icon: 'ammo', desc: 'Bows never run out; this is flavour.' }),
  // Quest items
  S({ id: 'shardseeker', name: 'The Shardseeker', kind: 'quest', value: 0, stack: 1, icon: 'compass', desc: 'Maren Vey\'s compass. Its needle is a sliver of gold that will not sit still; it points toward the nearest piece of the broken sun.' }),
  S({ id: 'sunshard', name: 'Sunshard', kind: 'quest', value: 0, stack: 1, icon: 'shard', desc: 'A piece of the sun. It is warm the way a hand is warm, and it wants to go home.' }),
  S({ id: 'sealedletter', name: 'Sealed Letter', kind: 'quest', value: 0, stack: 1, icon: 'note', desc: 'Sealed with wax. Not yours to open.' }),
  S({ id: 'dungeonkey', name: 'Iron Key', kind: 'key', value: 0, stack: 1, icon: 'key', desc: 'It opens something nearby.' }),
  S({ id: 'recipescroll', name: 'Recipe', kind: 'recipe', value: 40, stack: 1, icon: 'scroll:gold', use: 'learn', desc: 'Read it to learn how to make something new.' }),
];

export const SIMPLE_BY_ID: Record<string, SimpleItem> = {};
for (const s of SIMPLE_ITEMS) SIMPLE_BY_ID[s.id] = s;
