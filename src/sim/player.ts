import { RNG } from '../core/rng';
import { Condition } from '../data/affixes';
import { BASE_BY_ID, SIMPLE_BY_ID, SLOTS, Slot, TIER_VISUAL, WeaponClass } from '../data/items';
import { LINEAGE_BY_ID, ORIGIN_BY_ID } from '../data/origins';
import { STATUS_BY_ID } from '../data/statuses';
import { PAL, Packed, hex } from '../gfx/color';
import { DEFAULT_LOOK, HumanoidLook, MATERIAL_RAMPS, ChestStyle, HelmStyle } from '../render/art/humanoid';
import { Actor, Visual, WeaponVisual } from './actor';
import { FACTIONS } from './factions';
import {
  Item, attrReq, createEquipment, createSimple, equipBase, isCursed, itemMods, lanternStats, levelReq, newUid, simpleDef, slotsFor, stackLimit,
} from './items';
import { StatBlock, StatMod, addMods, attributeMods, emptyStats, finalize } from './stats';
import { ATTRIBUTES, Attribute } from './types';
import { DREAD_RARITY, DREAD_XP, dreadTier } from './dread';

export const INVENTORY_SIZE = 40;
/** Slots in the stash kept at the inns (one stash, reachable from every inn). */
export const STASH_SIZE = 60;

export interface PlayerState {
  name: string;
  lineage: string;
  origin: string;
  look: HumanoidLook;
  level: number;
  xp: number;
  attrs: Record<Attribute, number>;
  attrPoints: number;
  talentPoints: number;
  talents: Record<string, number>;
  abilitySlots: (string | null)[];
  oaths: { id: string; since: number; broken?: boolean }[];
  oathSlots: number;
  inventory: (Item | null)[];
  /** The stash kept for you at every inn (sim/stash.ts). */
  stash: (Item | null)[];
  materials: Record<string, number>;
  equipment: Record<Slot, Item | null>;
  belt: (string | null)[];
  silver: number;
  flask: { charges: number; max: number; heal: number };
  fuel: number;
  lanternLit: boolean;
  /** The lantern's shutters are closed: a dim, close glow that burns little and draws little notice. */
  lanternShutter?: boolean;
  /** Seconds the lantern cannot be relit (Choir snuffing). */
  snuffed: number;
  flareCd: number;
  dread: number;
  terrorCd: number;
  coating: { element: string; hits: number } | null;
  rep: Record<string, number>;
  knownRecipes: string[];
  herbKnowledge: Record<string, number[]>;
  loreRead: string[];
  foundRelics: string[];
  restPoint: { mapId: string; x: number; y: number };
  remnant: { mapId: string; x: number; y: number; silver: number } | null;
  discovered: number[];
  stats: { kills: number; deaths: number; playTime: number; distance: number; chests: number; bosses: number };
  deeds: Record<string, number>;
  flags: Record<string, number | string | boolean>;
  /** Day on which the Saltwife's Promise was last used. */
  saltwifeDay: number;
  combo: number;
}

export function xpToNext(level: number): number {
  return Math.round(80 * Math.pow(level, 1.55) + 40 * level);
}

export function createPlayerState(name: string, lineage: string, origin: string, look: HumanoidLook, rng: RNG): PlayerState {
  const L = LINEAGE_BY_ID[lineage] ?? LINEAGE_BY_ID.human;
  const O = ORIGIN_BY_ID[origin] ?? ORIGIN_BY_ID.warden;
  const attrs: Record<Attribute, number> = { might: 10, finesse: 10, vigor: 10, arcana: 10, resolve: 10 };
  for (const a of ATTRIBUTES) attrs[a] += (L.attrs[a] ?? 0) + (O.attrs[a] ?? 0);
  const rep: Record<string, number> = {};
  for (const f of FACTIONS) if (f.rep) rep[f.id] = f.defaultRep + (O.rep[f.id] ?? 0);
  const ps: PlayerState = {
    name, lineage, origin, look, level: 1, xp: 0, attrs, attrPoints: 0, talentPoints: 1, talents: {},
    abilitySlots: [null, null, null, null], oaths: [], oathSlots: 1,
    inventory: new Array(INVENTORY_SIZE).fill(null), stash: new Array(STASH_SIZE).fill(null), materials: {},
    equipment: Object.fromEntries(SLOTS.map((s) => [s, null])) as Record<Slot, Item | null>,
    belt: ['flask', null, null, null], silver: O.silver,
    flask: { charges: 3, max: 3, heal: 0.45 }, fuel: 80, lanternLit: false, snuffed: 0, flareCd: 0, dread: 0, terrorCd: 0,
    coating: null, rep, knownRecipes: [], herbKnowledge: {}, loreRead: [], foundRelics: [],
    restPoint: { mapId: 'overworld', x: 0, y: 0 }, remnant: null, discovered: [],
    stats: { kills: 0, deaths: 0, playTime: 0, distance: 0, chests: 0, bosses: 0 }, deeds: {}, flags: {}, saltwifeDay: -1, combo: 0,
  };
  for (const g of O.gear) {
    const it = createEquipment(rng, 1, { baseId: g.base, rarity: g.rarity ?? 'common' });
    it.isNew = false;
    equipDirect(ps, it);
  }
  const lantern = createEquipment(rng, 1, { baseId: 'tinlantern', rarity: 'common' });
  lantern.isNew = false;
  equipDirect(ps, lantern);
  addItem(ps, createSimple('lampoil', 3));
  addItem(ps, createSimple('campkit', 1));
  addItem(ps, createSimple('bread', 3));
  for (const [id, n] of O.items) addItem(ps, createSimple(id, n));
  for (const it of ps.inventory) if (it) it.isNew = false;
  if (O.talent) {
    ps.talents[O.talent] = 1;
    ps.abilitySlots[0] = O.talent;
  }
  ps.belt[1] = 'healdraught';
  ps.belt[2] = 'lampoil';
  return ps;
}

function equipDirect(ps: PlayerState, it: Item): void {
  const slots = slotsFor(it);
  for (const s of slots) {
    if (!ps.equipment[s]) { ps.equipment[s] = it; return; }
  }
  ps.equipment[slots[0]] = it;
}

// ------------------------------------------------------------------ inventory

export function isMaterial(it: Item): boolean {
  const s = simpleDef(it);
  return !!s && s.kind === 'material';
}

/** Add an item; materials go to the satchel. Returns false if no room. */
export function addItem(ps: PlayerState, it: Item): boolean {
  if (isMaterial(it)) {
    ps.materials[it.base] = (ps.materials[it.base] ?? 0) + it.qty;
    return true;
  }
  const lim = stackLimit(it);
  if (lim > 1) {
    for (const o of ps.inventory) {
      if (o && o.base === it.base && o.qty < lim && !o.data && !it.data) {
        const take = Math.min(lim - o.qty, it.qty);
        o.qty += take;
        it.qty -= take;
        if (it.qty <= 0) return true;
      }
    }
  }
  const i = ps.inventory.indexOf(null);
  if (i < 0) return false;
  ps.inventory[i] = it;
  return true;
}

export function canAdd(ps: PlayerState, it: Item): boolean {
  if (isMaterial(it)) return true;
  if (ps.inventory.includes(null)) return true;
  const lim = stackLimit(it);
  if (lim <= 1 || it.data) return false;
  // Room spread over several part-filled stacks counts too (addItem fills them in turn).
  let room = 0;
  for (const o of ps.inventory) if (o && o.base === it.base && !o.data) room += lim - o.qty;
  return room >= it.qty;
}

export function countItem(ps: PlayerState, id: string): number {
  if (SIMPLE_BY_ID[id]?.kind === 'material') return ps.materials[id] ?? 0;
  let n = 0;
  for (const o of ps.inventory) if (o && o.base === id) n += o.qty;
  return n;
}

export function removeItemById(ps: PlayerState, id: string, qty: number): boolean {
  if (SIMPLE_BY_ID[id]?.kind === 'material') {
    if ((ps.materials[id] ?? 0) < qty) return false;
    ps.materials[id] -= qty;
    if (ps.materials[id] <= 0) delete ps.materials[id];
    return true;
  }
  if (countItem(ps, id) < qty) return false;
  for (let i = 0; i < ps.inventory.length && qty > 0; i++) {
    const o = ps.inventory[i];
    if (!o || o.base !== id) continue;
    const take = Math.min(o.qty, qty);
    o.qty -= take;
    qty -= take;
    if (o.qty <= 0) ps.inventory[i] = null;
  }
  return true;
}

export function removeItemUid(ps: PlayerState, uid: number, qty = Infinity): Item | null {
  for (let i = 0; i < ps.inventory.length; i++) {
    const o = ps.inventory[i];
    if (!o || o.uid !== uid) continue;
    if (qty >= o.qty) {
      ps.inventory[i] = null;
      return o;
    }
    o.qty -= qty;
    return { ...o, qty, uid: newUid() };
  }
  return null;
}

export function findItem(ps: PlayerState, uid: number): { where: 'inv' | 'equip'; index: number; slot?: Slot; item: Item } | null {
  for (let i = 0; i < ps.inventory.length; i++) {
    const o = ps.inventory[i];
    if (o && o.uid === uid) return { where: 'inv', index: i, item: o };
  }
  for (const s of SLOTS) {
    const o = ps.equipment[s];
    if (o && o.uid === uid) return { where: 'equip', index: -1, slot: s, item: o };
  }
  return null;
}

export type EquipFail = 'level' | 'bound' | 'full' | 'slot' | null;

export function canEquip(ps: PlayerState, it: Item): EquipFail {
  if (!equipBase(it)) return 'slot';
  if (levelReq(it) > ps.level) return 'level';
  return null;
}

/** Equip from inventory. Returns failure reason or null. */
export function equipItem(ps: PlayerState, uid: number, slotHint?: Slot): EquipFail {
  const f = findItem(ps, uid);
  if (!f || f.where !== 'inv') return 'slot';
  const it = f.item;
  const why = canEquip(ps, it);
  if (why) return why;
  const slots = slotsFor(it);
  let slot: Slot = slotHint && slots.includes(slotHint) ? slotHint : slots[0];
  if (!slotHint && slots.length > 1) slot = slots.find((s) => !ps.equipment[s]) ?? slots[0];
  const cur = ps.equipment[slot];
  if (cur?.bound) return 'bound';
  const base = equipBase(it)!;
  // Two-handed weapons clear the off hand; off-hands clear two-handers.
  const toInv: Item[] = [];
  if (base.kind === 'weapon' && base.hands === 2 && ps.equipment.offhand) {
    if (ps.equipment.offhand.bound) return 'bound';
    toInv.push(ps.equipment.offhand);
  }
  if (base.kind === 'offhand') {
    const mh = ps.equipment.mainhand;
    const mb = mh ? equipBase(mh) : null;
    if (mh && mb && mb.kind === 'weapon' && mb.hands === 2) {
      if (mh.bound) return 'bound';
      toInv.push(mh);
    }
  }
  const freeNeeded = toInv.length + (cur ? 1 : 0) - 1;
  if (freeNeeded > ps.inventory.filter((x) => x === null).length) return 'full';
  ps.inventory[f.index] = null;
  if (cur) addItem(ps, cur);
  for (const x of toInv) {
    if (x === ps.equipment.offhand) ps.equipment.offhand = null;
    if (x === ps.equipment.mainhand) ps.equipment.mainhand = null;
    addItem(ps, x);
  }
  ps.equipment[slot] = it;
  it.isNew = false;
  if (isCursed(it)) it.bound = true;
  return null;
}

export function unequip(ps: PlayerState, slot: Slot): EquipFail {
  const it = ps.equipment[slot];
  if (!it) return null;
  if (it.bound) return 'bound';
  if (!ps.inventory.includes(null)) return 'full';
  ps.equipment[slot] = null;
  addItem(ps, it);
  return null;
}

const KIND_ORDER = ['weapon', 'offhand', 'armor', 'accessory', 'lantern', 'consumable', 'misc', 'quest', 'key', 'lore', 'recipe', 'ammo', 'material'];
const RAR_ORDER = ['relic', 'cursed', 'exalted', 'runed', 'tempered', 'common', 'worn'];

export function sortInventory(ps: PlayerState): void {
  const merged = sortedItems(ps.inventory);
  ps.inventory = new Array(INVENTORY_SIZE).fill(null);
  merged.forEach((it, i) => { if (i < INVENTORY_SIZE) ps.inventory[i] = it; });
}

/** Stacks merged, then ordered by kind, rarity, item level and name (for the pack and the stash). */
export function sortedItems(slots: (Item | null)[]): Item[] {
  const items = slots.filter((x): x is Item => !!x);
  // Merge stacks.
  const merged: Item[] = [];
  for (const it of items) {
    const lim = stackLimit(it);
    const ex = lim > 1 ? merged.find((m) => m.base === it.base && m.qty < lim && !m.data && !it.data) : undefined;
    if (ex) {
      const take = Math.min(lim - ex.qty, it.qty);
      ex.qty += take;
      it.qty -= take;
      if (it.qty > 0) merged.push(it);
    } else merged.push(it);
  }
  const kindOf = (it: Item) => equipBase(it)?.kind ?? simpleDef(it)?.kind ?? 'misc';
  merged.sort((a, b) => {
    const ka = KIND_ORDER.indexOf(kindOf(a)), kb = KIND_ORDER.indexOf(kindOf(b));
    if (ka !== kb) return ka - kb;
    const ra = RAR_ORDER.indexOf(a.rarity), rb = RAR_ORDER.indexOf(b.rarity);
    if (ra !== rb) return ra - rb;
    if (a.ilvl !== b.ilvl) return b.ilvl - a.ilvl;
    return a.base.localeCompare(b.base);
  });
  return merged;
}

// ------------------------------------------------------------------ stats

export interface CondState {
  night: boolean;
  dark: boolean;
  lit: boolean;
  lanternLit: boolean;
  lowLife: boolean;
  fullLife: boolean;
  moving: boolean;
  wet: boolean;
  cold: boolean;
}

export function playerBaseMods(ps: PlayerState): StatMod[] {
  const L = ps.level - 1;
  return [
    { stat: 'life', value: 90 + L * 8 },
    { stat: 'stamina', value: 100 + L },
    { stat: 'will', value: 40 + L * 3 },
    { stat: 'staminaRegen', value: 34 },
    // Will recovers fast enough that a caster's basic bolts are not rationed to one every few seconds.
    { stat: 'willRegen', value: 2.4 + L * 0.04 },
    { stat: 'poise', value: 0 },
  ];
}

/** Gather all mod sources for the player; conditional mods resolved against `cond`. */
export function recalcPlayer(p: Actor, ps: PlayerState, cond: CondState, extraMods: StatMod[] = [], extraFx: { id: string; vals: number[] }[] = []): void {
  const s: StatBlock = emptyStats();
  addMods(s, playerBaseMods(ps));
  addMods(s, attributeMods(ps.attrs));
  const lin = LINEAGE_BY_ID[ps.lineage];
  if (lin) addMods(s, lin.mods);
  const org = ORIGIN_BY_ID[ps.origin];
  if (org) addMods(s, org.mods);
  const fxMap = new Map<string, number[]>();
  const addFx = (id: string, vals: number[]) => {
    const ex = fxMap.get(id);
    if (ex) vals.forEach((v, i) => (ex[i] = (ex[i] ?? 0) + v));
    else fxMap.set(id, [...vals]);
  };
  const condOk = (c: Condition): boolean => {
    switch (c) {
      case 'night': return cond.night;
      case 'day': return !cond.night;
      case 'dark': return cond.dark;
      case 'lit': return cond.lit;
      case 'lanternLit': return cond.lanternLit;
      case 'lanternUnlit': return !cond.lanternLit;
      case 'lowLife': return cond.lowLife;
      case 'fullLife': return cond.fullLife;
      case 'moving': return cond.moving;
      case 'still': return !cond.moving;
      case 'wet': return cond.wet;
      case 'cold': return cond.cold;
    }
  };
  let lanternRadius = 0;
  for (const slot of SLOTS) {
    const it = ps.equipment[slot];
    if (!it) continue;
    const { mods, cond: cmods, effects } = itemMods(it);
    addMods(s, mods);
    for (const m of cmods) if (condOk(m.cond)) s[m.stat] += m.value;
    for (const e of effects) addFx(e.id, e.vals);
    const ls = lanternStats(it);
    if (ls) lanternRadius = ls.radius;
  }
  for (const e of extraFx) addFx(e.id, e.vals);
  addMods(s, extraMods);
  // Relic powers with conditional parts.
  if (fxMap.has('lanterneater') && cond.dark) s.dmgPct += 35;
  if (fxMap.has('duskwalker') && cond.dark) { s.moveSpeedPct += 25; s.dodgeDistPct += 40; }
  if (fxMap.has('lambswool')) s.dmgVsBeast += 30;
  // Statuses.
  for (const st of p.statuses) {
    const d = STATUS_BY_ID[st.id];
    if (d?.mods) addMods(s, d.mods, st.stacks);
    if (st.id === 'momentum') { s.moveSpeedPct += st.power * st.stacks; s.attackSpeedPct += st.power * st.stacks; }
    if (st.id === 'wellfed' && p.data.wellfedMods) addMods(s, p.data.wellfedMods as StatMod[]);
  }
  // Night-eyes (a helm Power): sharper in the dark.
  const ne = fxMap.get('p_nighteye');
  if (ne && cond.dark) s.critChance += ne[0];
  // Dread: each threshold costs something and gives something (sim/dread.ts).
  // Embrace Dread and a Dread Anchor spare you the costs; the Anchor turns each threshold into critical chance.
  const tier = dreadTier(ps.dread);
  const anchor = fxMap.get('p_dreadanchor');
  if (anchor) s.critChance += anchor[0] * tier;
  if (!anchor && !fxMap.has('embracedread')) {
    if (tier >= 1) s.staminaRegenPct -= 10;
    if (tier >= 2) s.healingPct -= 25;
    if (tier >= 3 && !fxMap.has('terrorheart')) s.lifePct -= 15;
  }
  s.lootRarity += DREAD_RARITY[tier];
  s.xpPct += DREAD_XP[tier];
  // Unmet weapon requirements.
  const mh = ps.equipment.mainhand;
  if (mh) {
    const req = attrReq(mh);
    let missing = 0;
    for (const k of Object.keys(req) as ('might' | 'finesse' | 'arcana')[]) missing += Math.max(0, (req[k] ?? 0) - ps.attrs[k]);
    if (missing > 0) s.dmgPct -= Math.min(60, missing * 5);
    p.data.reqPenalty = missing;
  }
  s.lightRadius += lanternRadius;
  if (fxMap.has('lastcandle')) s.lightRadius = Math.min(3.5, s.lightRadius);
  p.stats = s;
  const before = p.maxHp;
  p.derived = finalize(s);
  p.data.fx = fxMap;
  p.data.ashmother = fxMap.has('ashmother');
  p.data.rimeheart = fxMap.has('rimeheart');
  p.data.widowStacks = fxMap.has('widow');
  if (p.maxHp !== before && before > 0) p.hp = Math.min(p.maxHp, p.hp * (p.maxHp / before));
  p.hp = Math.min(p.hp, p.maxHp);
  p.stamina = Math.min(p.stamina, p.maxStamina);
  p.will = Math.min(p.will, p.maxWill);
  p.statsDirty = false;
}

// ------------------------------------------------------------------ visuals

const CHEST_LOOK: Record<string, ChestStyle> = { robe: 'robe', tunic: 'cloth', jerkin: 'leather', brigandine: 'leather', hauberk: 'mail', cuirass: 'plate' };
const HELM_LOOK: Record<string, HelmStyle> = { hood: 'hood', cap: 'cap', coif: 'coif', helm: 'helm', greathelm: 'greathelm', circlet: 'circlet' };

function rampFor(it: Item): Packed[] {
  const b = equipBase(it)!;
  const key = TIER_VISUAL[b.family][it.tier];
  return MATERIAL_RAMPS[key] ?? MATERIAL_RAMPS.cloth;
}

export function weaponVisualKey(it: Item): string {
  const b = equipBase(it);
  if (!b) return 'sword:iron:0';
  const metal = TIER_VISUAL.metal[it.tier];
  const wood = ['wood', 'wood', 'blacksteel', 'ember', 'gold'][it.tier];
  if (b.kind === 'weapon') {
    const cls: WeaponClass = b.wclass;
    const map: Record<WeaponClass, string> = {
      dagger: 'dagger', sword: 'sword', sabre: 'sabre', longsword: 'longsword', greatsword: 'greatsword', axe: 'axe', greataxe: 'greataxe',
      mace: 'mace', warhammer: 'warhammer', spear: 'spear', halberd: 'halberd', staff: 'staff', wand: 'wand', scepter: 'scepter',
      bow: 'bow', longbow: 'longbow', crossbow: 'crossbow',
    };
    const mat = b.family === 'wood' ? (cls === 'mace' ? 'wood' : wood) : b.family === 'bone' ? 'bone' : metal;
    const gem = b.element ?? 'none';
    return `${map[cls]}:${mat}:${it.seed % 4}:${gem}`;
  }
  if (b.kind === 'offhand') {
    const map: Record<string, string> = { buckler: 'buckler', shield: 'shield', tower: 'tower', tome: 'tome', torch: 'torch', quiver: 'tome' };
    return `${map[b.otype]}:${b.family === 'wood' ? 'wood' : metal}:${it.seed % 4}`;
  }
  return 'sword:iron:0';
}

export function weaponKindOf(it: Item | null): WeaponVisual['kind'] {
  const b = it ? equipBase(it) : null;
  if (!b || b.kind !== 'weapon') return 'none';
  switch (b.wclass) {
    case 'dagger': case 'sword': case 'sabre': case 'longsword': case 'greatsword': return 'blade';
    case 'axe': case 'greataxe': return 'axe';
    case 'mace': case 'warhammer': case 'scepter': return 'blunt';
    case 'spear': case 'halberd': return 'polearm';
    case 'staff': return 'staff';
    case 'wand': return 'wand';
    case 'bow': case 'longbow': return 'bow';
    case 'crossbow': return 'crossbow';
  }
}

export function buildPlayerVisual(ps: PlayerState): Visual {
  const look: HumanoidLook = { ...DEFAULT_LOOK, ...ps.look };
  const lin = LINEAGE_BY_ID[ps.lineage];
  if (lin?.eyeGlow) look.eyeGlow = hex(lin.eyeGlow);
  const eq = ps.equipment;
  look.chest = 'cloth';
  look.chestRamp = MATERIAL_RAMPS.linen;
  if (eq.chest) {
    const b = equipBase(eq.chest);
    look.chest = CHEST_LOOK[b?.id ?? ''] ?? 'cloth';
    look.chestRamp = rampFor(eq.chest);
    if (eq.chest.rarity === 'exalted' || eq.chest.rarity === 'relic' || eq.chest.rarity === 'cursed') {
      const cloaks = [MATERIAL_RAMPS.crimson, MATERIAL_RAMPS.azure, MATERIAL_RAMPS.forest, MATERIAL_RAMPS.wool, PAL.gloam.slice(1, 7)];
      look.cloak = cloaks[eq.chest.seed % cloaks.length];
    } else look.cloak = null;
  } else look.cloak = null;
  look.helm = 'none';
  if (eq.head) {
    const b = equipBase(eq.head);
    look.helm = HELM_LOOK[b?.id ?? ''] ?? 'cap';
    look.helmRamp = rampFor(eq.head);
  }
  look.gloves = eq.hands ? rampFor(eq.hands) : null;
  look.boots = eq.feet ? rampFor(eq.feet) : PAL.leather;
  const weapon: WeaponVisual | null = eq.mainhand
    ? { key: weaponVisualKey(eq.mainhand), length: 16, kind: weaponKindOf(eq.mainhand) }
    : null;
  const offhand: WeaponVisual | null = eq.offhand ? { key: weaponVisualKey(eq.offhand), length: 10, kind: 'none' } : null;
  return { type: 'humanoid', look, weapon, offhand };
}

export function itemBaseName(id: string): string {
  return BASE_BY_ID[id]?.name ?? SIMPLE_BY_ID[id]?.name ?? id;
}

export { createSimple };
