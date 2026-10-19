import { RNG } from '../core/rng';
import { AFFIXES, AFFIX_BY_ID, AffixDef, CONDITION_TEXT, Condition, POWERS } from '../data/affixes';
import {
  ALL_BASES, BASE_BY_ID, EquipBase, SIMPLE_BY_ID, SimpleItem, Slot, TIER_NAMES, ilvlMult, tierForIlvl,
} from '../data/items';
import { RELICS, RELIC_BY_ID, RelicDef } from '../data/relics';
import { ECHO_BY_ID } from '../data/echoes';
import { StatKey, StatMod, describeMod } from './stats';

export type Rarity = 'worn' | 'common' | 'tempered' | 'runed' | 'exalted' | 'relic' | 'cursed';
export const RARITY_ORDER: Rarity[] = ['worn', 'common', 'tempered', 'runed', 'exalted', 'cursed', 'relic'];
export const RARITY_NAMES: Record<Rarity, string> = {
  worn: 'Worn', common: 'Common', tempered: 'Tempered', runed: 'Runed', exalted: 'Exalted', relic: 'Relic', cursed: 'Cursed',
};

export interface RolledAffix {
  id: string;
  tier: number;
  vals: number[];
}

export interface Item {
  uid: number;
  /** Equipment base id or simple item id. */
  base: string;
  rarity: Rarity;
  ilvl: number;
  tier: number;
  qty: number;
  affixes: RolledAffix[];
  upgrade: number;
  name?: string;
  relic?: string;
  /** Dormant relic trial progress (undefined = awakened or not a relic). */
  dormant?: number;
  /** Resonance: deed counters and awakened echoes. */
  deeds?: Record<string, number>;
  echoes?: string[];
  seed: number;
  /** Bound (cursed and equipped) — cannot be removed until cleansed. */
  bound?: boolean;
  /** Free data for quest items, lore notes, recipes. */
  data?: Record<string, unknown>;
  /** Marked as junk by the player. */
  junk?: boolean;
  isNew?: boolean;
}

let nextUid = 1;
export function setNextUid(n: number): void {
  nextUid = Math.max(nextUid, n);
}
export function peekNextUid(): number {
  return nextUid;
}
export function newUid(): number {
  return nextUid++;
}

export function isEquipment(it: Item): boolean {
  return it.base in BASE_BY_ID;
}
export function equipBase(it: Item): EquipBase | null {
  return BASE_BY_ID[it.base] ?? null;
}
export function simpleDef(it: Item): SimpleItem | null {
  return SIMPLE_BY_ID[it.base] ?? null;
}
/** Quest items and dungeon keys: they cannot be dropped, sold or salvaged (losing one could block progress). */
export function isKeepsake(it: Item): boolean {
  const k = SIMPLE_BY_ID[it.base]?.kind;
  return k === 'quest' || k === 'key';
}

export function stackLimit(it: Item): number {
  return SIMPLE_BY_ID[it.base]?.stack ?? 1;
}

/** Tags used to filter affixes. */
export function itemTags(b: EquipBase): string[] {
  switch (b.kind) {
    case 'weapon': return ['weapon', ...b.tags, b.wclass];
    case 'armor': return ['armor', b.slot, b.weight];
    case 'offhand': return ['offhand', b.otype === 'buckler' || b.otype === 'shield' || b.otype === 'tower' ? 'offhand-shield' : 'offhand-' + b.otype];
    case 'accessory': return ['jewelry', b.slot];
    case 'lantern': return ['lantern'];
  }
}

function affixEligible(a: AffixDef, tags: string[], ilvl: number, rarity: Rarity): boolean {
  if (a.curse || a.power) return false;
  if (a.rare && (rarity === 'tempered' || rarity === 'common' || rarity === 'worn')) return false;
  if (a.tiers[0].ilvl > ilvl) return false;
  if (a.exclude && a.exclude.some((t) => tags.includes(t))) return false;
  return a.tags.some((t) => tags.includes(t));
}

function rollAffix(a: AffixDef, ilvl: number, rng: RNG, bias = 0): RolledAffix {
  const avail = a.tiers.map((t, i) => ({ t, i })).filter((x) => x.t.ilvl <= ilvl);
  // Prefer higher tiers, but not always.
  let idx = avail.length - 1;
  while (idx > 0 && rng.next() > 0.55 + bias) idx--;
  const tier = avail[idx];
  const vals = tier.t.vals.map(([lo, hi]) => {
    const v = lo + (hi - lo) * rng.next();
    return Math.abs(hi) < 10 && (hi % 1 !== 0 || lo % 1 !== 0) ? Math.round(v * 10) / 10 : Math.round(v);
  });
  // Keep min <= max for paired flat damage.
  if (a.stats.length === 2 && a.stats[0].endsWith('_min') && vals[0] > vals[1]) vals.reverse();
  return { id: a.id, tier: tier.i, vals };
}

export interface GenOpts {
  rarity?: Rarity;
  baseId?: string;
  slotFilter?: (b: EquipBase) => boolean;
  relicId?: string;
  /** Extra weight on high affix tiers (bosses). */
  quality?: number;
  source?: string;
}

/** Ordinary affixes by rarity; Exalted and Cursed items also carry one Power. */
const AFFIX_COUNTS: Record<Rarity, [number, number]> = {
  worn: [0, 0], common: [0, 0], tempered: [1, 2], runed: [3, 4], exalted: [4, 5], relic: [0, 0], cursed: [4, 5],
};

/** The Powers an item of these tags and level can carry. */
export function powersFor(tags: string[], ilvl: number): AffixDef[] {
  return POWERS.filter((a) => a.tiers[0].ilvl <= ilvl && a.tags.some((t) => tags.includes(t)));
}

/** Give an item a Power (replacing any it had). Returns false if none fits its base. */
export function rollPower(it: Item, rng: RNG, powerId?: string): boolean {
  const b = equipBase(it);
  if (!b) return false;
  const pool = powersFor(itemTags(b), it.ilvl);
  const a = powerId ? pool.find((x) => x.id === powerId) ?? AFFIX_BY_ID[powerId] : rng.weighted(pool, (x) => x.weight);
  if (!a || !a.power) return false;
  it.affixes = it.affixes.filter((x) => !AFFIX_BY_ID[x.id]?.power);
  it.affixes.push(rollAffix(a, Math.max(it.ilvl, a.tiers[0].ilvl), rng, 0.1));
  return true;
}

/** The Power an item carries, if any. */
export function powerOf(it: Item): { def: AffixDef; vals: number[] } | null {
  for (const ra of it.affixes) {
    const a = AFFIX_BY_ID[ra.id];
    if (a?.power) return { def: a, vals: ra.vals };
  }
  return null;
}

export function pickBase(rng: RNG, ilvl: number, filter?: (b: EquipBase) => boolean): EquipBase {
  const cands = ALL_BASES.filter((b) => (b.minIlvl ?? 1) <= ilvl && (!filter || filter(b)));
  return rng.weighted(cands, (b) => (b.dropWeight ?? 1) * (b.kind === 'lantern' ? 0.35 : b.kind === 'accessory' ? 0.8 : 1)) ?? ALL_BASES[0];
}

export function createEquipment(rng: RNG, ilvl: number, opts: GenOpts = {}): Item {
  const relic = opts.relicId ? RELIC_BY_ID[opts.relicId] : null;
  const base = relic ? BASE_BY_ID[relic.base] : opts.baseId ? BASE_BY_ID[opts.baseId] : pickBase(rng, ilvl, opts.slotFilter);
  const rarity: Rarity = relic ? 'relic' : opts.rarity ?? 'common';
  const it: Item = {
    uid: newUid(), base: base.id, rarity, ilvl, tier: tierForIlvl(ilvl), qty: 1, affixes: [], upgrade: 0,
    seed: rng.nextU32(), isNew: true,
  };
  if (relic) {
    it.relic = relic.id;
    it.dormant = 0;
    it.name = relic.name;
    return it;
  }
  const [lo, hi] = AFFIX_COUNTS[rarity];
  const count = rng.int(lo, hi);
  const tags = itemTags(base);
  const usedGroups = new Set<string>();
  let prefixes = 0, suffixes = 0;
  const maxEach = Math.ceil(Math.max(count, 1) / 2) + (rarity === 'exalted' ? 1 : 0);
  for (let k = 0; k < count; k++) {
    const pool = AFFIXES.filter((a) => affixEligible(a, tags, ilvl, rarity) && !usedGroups.has(a.group)
      && (a.kind === 'prefix' ? prefixes < maxEach : suffixes < maxEach));
    const a = rng.weighted(pool, (x) => x.weight);
    if (!a) break;
    usedGroups.add(a.group);
    if (a.kind === 'prefix') prefixes++; else suffixes++;
    it.affixes.push(rollAffix(a, ilvl, rng, (opts.quality ?? 0) + (rarity === 'exalted' ? 0.15 : 0)));
  }
  // Half of all Runed items that rolled only plain stats trade their last one for a
  // conditional or behavioural affix, so a Runed find is often more than numbers.
  if (rarity === 'runed' && it.affixes.length && !it.affixes.some((x) => AFFIX_BY_ID[x.id]?.rare) && rng.chance(0.5)) {
    const last = it.affixes[it.affixes.length - 1];
    usedGroups.delete(AFFIX_BY_ID[last.id].group);
    const rare = AFFIXES.filter((a) => a.rare && affixEligible(a, tags, ilvl, rarity) && !usedGroups.has(a.group));
    const a = rng.weighted(rare, (x) => x.weight);
    if (a) it.affixes[it.affixes.length - 1] = rollAffix(a, ilvl, rng, opts.quality ?? 0);
  }
  if (rarity === 'cursed') {
    const curses = AFFIXES.filter((a) => a.curse);
    const c = rng.weighted(curses, (x) => x.weight)!;
    it.affixes.push(rollAffix(c, ilvl, rng));
  }
  if (rarity === 'exalted' || rarity === 'cursed') {
    rollPower(it, rng);
    it.name = exaltedName(base, rng);
  }
  return it;
}

export function createSimple(id: string, qty = 1, data?: Record<string, unknown>): Item {
  if (!SIMPLE_BY_ID[id]) throw new Error('Unknown item ' + id);
  return { uid: newUid(), base: id, rarity: 'common', ilvl: 1, tier: 0, qty, affixes: [], upgrade: 0, seed: 0, data, isNew: true };
}

// ------------------------------------------------------------------ naming

const NAME_A = ['Grim', 'Dusk', 'Ash', 'Bleak', 'Ember', 'Gloom', 'Raven', 'Storm', 'Doom', 'Hollow', 'Pale', 'Night', 'Sorrow', 'Blood',
  'Bone', 'Iron', 'Wraith', 'Sun', 'Moon', 'Dread', 'Rune', 'Soul', 'Ghost', 'Wolf', 'Thorn', 'Frost', 'Cinder', 'Shadow', 'Star', 'Grave',
  'Widow', 'Vigil', 'Ruin', 'Hearth', 'Candle', 'Rook', 'Gallow', 'Mourn', 'Brand', 'Wick'];
const NAME_B: Record<string, string[]> = {
  weapon: ['bane', 'fang', 'edge', 'bite', 'song', 'reaver', 'cleaver', 'spike', 'thirst', 'wail', 'brand', 'call', 'mark', 'tooth', 'kiss', 'end'],
  armor: ['ward', 'shell', 'mantle', 'hide', 'guard', 'coat', 'shroud', 'husk', 'veil', 'skin', 'carapace', 'vestment', 'cowl', 'grip', 'stride'],
  jewelry: ['eye', 'heart', 'loop', 'coil', 'spiral', 'knot', 'circle', 'tear', 'star', 'charm', 'seal', 'promise'],
  lantern: ['wick', 'glow', 'beacon', 'candle', 'gleam', 'flame', 'vigil', 'lamp'],
  offhand: ['wall', 'bulwark', 'aegis', 'ward', 'page', 'brand'],
};

export function exaltedName(b: EquipBase, rng: RNG): string {
  const key = b.kind === 'weapon' ? 'weapon' : b.kind === 'armor' ? 'armor' : b.kind === 'accessory' ? 'jewelry' : b.kind === 'lantern' ? 'lantern' : 'offhand';
  const a = rng.pick(NAME_A), c = rng.pick(NAME_B[key]);
  return a + c;
}

export function baseName(it: Item): string {
  const b = equipBase(it);
  if (!b) return simpleDef(it)?.name ?? it.base;
  const tierName = TIER_NAMES[b.family][it.tier];
  return `${tierName} ${b.name}`;
}

export function itemName(it: Item): string {
  const b = equipBase(it);
  if (!b) {
    const s = simpleDef(it);
    if (it.data?.title) return String(it.data.title);
    return s?.name ?? it.base;
  }
  let n: string;
  if (it.rarity === 'relic') {
    n = it.dormant !== undefined ? `Dormant ${baseName(it)}` : (it.name ?? baseName(it));
  } else if (it.name) n = it.name;
  else if (it.rarity === 'tempered' || it.rarity === 'runed') {
    const pre = it.affixes.find((a) => AFFIX_BY_ID[a.id]?.kind === 'prefix');
    const suf = it.affixes.find((a) => AFFIX_BY_ID[a.id]?.kind === 'suffix');
    n = baseName(it);
    if (pre) n = `${AFFIX_BY_ID[pre.id].names[Math.min(pre.tier, AFFIX_BY_ID[pre.id].names.length - 1)]} ${n}`;
    if (suf) n = `${n} ${AFFIX_BY_ID[suf.id].names[Math.min(suf.tier, AFFIX_BY_ID[suf.id].names.length - 1)]}`;
  } else n = (it.rarity === 'worn' ? 'Worn ' : '') + baseName(it);
  if (it.upgrade > 0) n += ` +${it.upgrade}`;
  return n;
}

// ------------------------------------------------------------------ stats

export interface ItemCombat {
  dmgMin: number;
  dmgMax: number;
  speed: number;
  reach: number;
  crit: number;
}

export function weaponStats(it: Item): ItemCombat | null {
  const b = equipBase(it);
  if (!b || b.kind !== 'weapon') return null;
  const mult = ilvlMult(it.ilvl) * (1 + it.upgrade * 0.08) * (it.rarity === 'worn' ? 0.8 : 1);
  return {
    dmgMin: Math.max(1, Math.round(b.dmg[0] * mult)),
    dmgMax: Math.max(2, Math.round(b.dmg[1] * mult)),
    speed: b.speed,
    reach: b.reach,
    crit: b.crit,
  };
}

export function armorValue(it: Item): number {
  const b = equipBase(it);
  if (!b) return 0;
  const mult = ilvlMult(it.ilvl) * (1 + it.upgrade * 0.1) * (it.rarity === 'worn' ? 0.8 : 1);
  if (b.kind === 'armor' || b.kind === 'offhand') return Math.round(b.armor * mult);
  return 0;
}

export function lanternStats(it: Item): { radius: number; burn: number; flare: number; glare: number; color: number } | null {
  const b = equipBase(it);
  if (!b || b.kind !== 'lantern') return null;
  return {
    radius: b.radius + it.tier * 0.35 + it.upgrade * 0.2,
    burn: b.burn * (1 - it.tier * 0.04),
    flare: b.flare * (1 + it.tier * 0.12),
    glare: b.glare,
    color: b.color,
  };
}

export interface CondMod extends StatMod {
  cond: Condition;
}

/** Unconditional stat mods granted by an equipped item. */
export function itemMods(it: Item): { mods: StatMod[]; cond: CondMod[]; effects: { id: string; vals: number[] }[] } {
  const b = equipBase(it);
  const mods: StatMod[] = [];
  const cond: CondMod[] = [];
  const effects: { id: string; vals: number[] }[] = [];
  if (!b) return { mods, cond, effects };
  if (b.implicit) for (const m of b.implicit) mods.push({ stat: m.stat, value: m.value * (m.stat.startsWith('add_') ? ilvlMult(it.ilvl) : 1) });
  const arm = armorValue(it);
  if (arm && b.kind === 'armor') mods.push({ stat: 'armor', value: arm });
  if (arm && b.kind === 'offhand') mods.push({ stat: 'armor', value: arm });
  for (const ra of it.affixes) {
    const a = AFFIX_BY_ID[ra.id];
    if (!a) continue;
    if (a.effect) effects.push({ id: a.effect, vals: ra.vals });
    a.stats.forEach((s, i) => {
      const v = ra.vals[i] ?? 0;
      if (a.cond) cond.push({ stat: s, value: v, cond: a.cond });
      else mods.push({ stat: s, value: v });
    });
  }
  if (it.relic) {
    const r = RELIC_BY_ID[it.relic];
    if (r) {
      for (const m of r.mods) mods.push({ ...m });
      if (it.dormant === undefined) effects.push({ id: r.power, vals: [] });
    }
  }
  for (const e of it.echoes ?? []) {
    const d = ECHO_BY_ID[e];
    if (d) for (const m of d.mods) mods.push({ ...m });
  }
  return { mods, cond, effects };
}

// ------------------------------------------------------------------ value & requirements

const RARITY_VALUE: Record<Rarity, number> = { worn: 0.4, common: 1, tempered: 1.8, runed: 3.2, exalted: 6, relic: 12, cursed: 4 };

export function itemValue(it: Item): number {
  const b = equipBase(it);
  // A simple item may carry its own worth (a named foe's trophy).
  if (!b) return (Number(it.data?.value ?? 0) || (simpleDef(it)?.value ?? 1)) * it.qty;
  const v = b.value * ilvlMult(it.ilvl) * RARITY_VALUE[it.rarity] * (1 + it.affixes.length * 0.15) * (1 + it.upgrade * 0.3);
  return Math.max(1, Math.round(v));
}

/**
 * Level needed to equip. Power grows with item level (see `ilvlMult`), so the
 * requirement follows it, three levels of slack behind.
 */
export function levelReq(it: Item): number {
  const b = equipBase(it);
  if (!b) return 1;
  if (it.rarity === 'relic') return Math.max(1, RELIC_BY_ID[it.relic!]?.minIlvl ?? 1);
  return Math.max(1, it.ilvl - 3);
}

export function attrReq(it: Item): Partial<Record<'might' | 'finesse' | 'arcana', number>> {
  const b = equipBase(it);
  if (!b || b.kind !== 'weapon') return {};
  const out: Partial<Record<'might' | 'finesse' | 'arcana', number>> = {};
  for (const k of ['might', 'finesse', 'arcana'] as const) {
    const v = b.req[k];
    if (v) out[k] = v + Math.floor((it.ilvl - 1) / 3);
  }
  return out;
}

export function slotsFor(it: Item): Slot[] {
  const b = equipBase(it);
  if (!b) return [];
  switch (b.kind) {
    case 'weapon': return ['mainhand'];
    case 'offhand': return ['offhand'];
    case 'armor': return [b.slot];
    case 'accessory': return b.slot === 'ring' ? ['ring1', 'ring2'] : ['amulet'];
    case 'lantern': return ['lantern'];
  }
}

// ------------------------------------------------------------------ text

export type AffixLineKind = 'implicit' | 'affix' | 'effect' | 'curse' | 'relic' | 'cond' | 'echo' | 'power';

export function affixLines(it: Item): { text: string; kind: AffixLineKind }[] {
  const b = equipBase(it);
  const out: { text: string; kind: AffixLineKind }[] = [];
  if (!b) return out;
  if (b.implicit) for (const m of b.implicit) {
    if (m.stat.endsWith('_max')) continue;
    if (m.stat.endsWith('_min')) {
      const el = m.stat.slice(4, -4);
      const mx = b.implicit.find((x) => x.stat === `add_${el}_max`);
      out.push({ text: `Adds ${Math.round(m.value * ilvlMult(it.ilvl))}-${Math.round((mx?.value ?? 0) * ilvlMult(it.ilvl))} ${cap(el)} Damage`, kind: 'implicit' });
      continue;
    }
    const t = describeMod(m);
    if (t) out.push({ text: t, kind: 'implicit' });
  }
  for (const ra of it.affixes) {
    const a = AFFIX_BY_ID[ra.id];
    if (!a) continue;
    if (a.power && a.text) {
      out.push({ text: `${a.names[0]}: ${fmtText(a.text, ra.vals)}`, kind: 'power' });
      continue;
    }
    if (a.effect && a.text) {
      out.push({ text: fmtText(a.text, ra.vals), kind: 'effect' });
      continue;
    }
    if (a.stats.length === 2 && a.stats[0].endsWith('_min')) {
      const el = a.stats[0].slice(4, -4);
      const t = `Adds ${ra.vals[0]}-${ra.vals[1]} ${cap(el)} Damage`;
      out.push({ text: a.cond ? `${t} ${CONDITION_TEXT[a.cond]}` : t, kind: a.curse ? 'curse' : a.cond ? 'cond' : 'affix' });
      continue;
    }
    a.stats.forEach((s, i) => {
      let t = describeMod({ stat: s, value: ra.vals[i] });
      if (a.cond) t += ' ' + CONDITION_TEXT[a.cond];
      out.push({ text: t, kind: a.curse ? 'curse' : a.cond ? 'cond' : 'affix' });
    });
  }
  if (it.relic) {
    const r = RELIC_BY_ID[it.relic];
    if (r) for (const m of r.mods) {
      if (m.stat.endsWith('_max')) continue;
      if (m.stat.endsWith('_min')) {
        const el = m.stat.slice(4, -4);
        const mx = r.mods.find((x) => x.stat === `add_${el}_max`);
        out.push({ text: `Adds ${m.value}-${mx?.value ?? 0} ${cap(el)} Damage`, kind: 'relic' });
      } else out.push({ text: describeMod(m), kind: 'relic' });
    }
  }
  // Echoes: identical echoes are summed into one line.
  const counts = new Map<string, number>();
  for (const e of it.echoes ?? []) counts.set(e, (counts.get(e) ?? 0) + 1);
  for (const [e, n] of counts) {
    const d = ECHO_BY_ID[e];
    if (!d) continue;
    out.push({ text: `Echo of ${d.name}${n > 1 ? ' ×' + n : ''}: ${d.mods.map((m) => describeMod({ stat: m.stat, value: m.value * n })).join(', ')}`, kind: 'echo' });
  }
  return out;
}

/** The display text of a Power with rolled values. */
export function powerText(id: string, vals: number[]): string {
  const a = AFFIX_BY_ID[id];
  return a?.text ? `${a.names[0]}: ${fmtText(a.text, vals)}` : id;
}

function fmtText(t: string, vals: number[]): string {
  return t.replace(/\{(\d)\|([^|}]*)\|([^}]*)\}/g, (_m, i, one, many) => (vals[Number(i)] === 1 ? one : many))
    .replace(/\{(\d)\}/g, (_m, i) => String(vals[Number(i)] ?? '?'));
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function relicOf(it: Item): RelicDef | null {
  return it.relic ? RELIC_BY_ID[it.relic] ?? null : null;
}

export function isCursed(it: Item): boolean {
  return it.affixes.some((a) => AFFIX_BY_ID[a.id]?.curse);
}

export { RELICS };
export type { StatKey };
