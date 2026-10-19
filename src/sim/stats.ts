import { Attribute, ELEMENTS, Element } from './types';

/**
 * Flat stat namespace. Modifiers from attributes, gear, statuses, talents and
 * oaths all add into one record; `finalize` derives usable values.
 */
export const STAT_KEYS = [
  'life', 'lifePct', 'lifeRegen', 'stamina', 'staminaPct', 'staminaRegen', 'staminaRegenPct', 'will', 'willPct', 'willRegen', 'willRegenPct',
  'dmgPct', 'meleePct', 'rangedPct', 'spellPct',
  'dmg_physical', 'dmg_fire', 'dmg_frost', 'dmg_storm', 'dmg_venom', 'dmg_radiance', 'dmg_gloam',
  'add_physical_min', 'add_physical_max', 'add_fire_min', 'add_fire_max', 'add_frost_min', 'add_frost_max',
  'add_storm_min', 'add_storm_max', 'add_venom_min', 'add_venom_max', 'add_radiance_min', 'add_radiance_max', 'add_gloam_min', 'add_gloam_max',
  'attackSpeedPct', 'castSpeedPct', 'critChance', 'critMulti', 'armorPen', 'resPen', 'statusChance', 'statusDurPct',
  'lifeOnHit', 'lifeSteal', 'lifeOnKill', 'willOnKill', 'cdr', 'projSpeedPct', 'extraProj', 'areaPct', 'knockbackPct',
  'armor', 'armorPct', 'res_physical', 'res_fire', 'res_frost', 'res_storm', 'res_venom', 'res_radiance', 'res_gloam', 'allRes',
  'blockPct', 'blockStaminaPct', 'poise', 'statusResist', 'dodgeCostPct', 'dodgeDistPct', 'moveSpeedPct', 'thorns',
  'lightRadius', 'lightRadiusPct', 'fuelEff', 'flarePct', 'dreadResist', 'stealth',
  'lootRarity', 'silverPct', 'xpPct', 'harvestPct', 'flaskCharges', 'flaskHealPct', 'potionDurPct',
  'damageTakenPct', 'healingPct', 'dmgVsBeast', 'dmgVsUndead', 'dmgVsGloam', 'dmgVsHuman', 'dmgVsElite',
  'coldResist', 'heatResist',
] as const;

export type StatKey = (typeof STAT_KEYS)[number];
export type StatBlock = Record<StatKey, number>;

export function emptyStats(): StatBlock {
  const s = {} as StatBlock;
  for (const k of STAT_KEYS) s[k] = 0;
  return s;
}

export interface StatMod {
  stat: StatKey;
  value: number;
}

export function addMods(s: StatBlock, mods: readonly StatMod[], mult = 1): void {
  for (const m of mods) s[m.stat] += m.value * mult;
}

/** Contributions from attributes (points above 10 matter; below 10 penalise). */
export function attributeMods(attrs: Record<Attribute, number>): StatMod[] {
  const d = (a: Attribute) => attrs[a] - 10;
  return [
    { stat: 'meleePct', value: d('might') * 2 },
    { stat: 'dmg_physical', value: d('might') * 1 },
    { stat: 'poise', value: d('might') * 0.6 },
    { stat: 'critChance', value: d('finesse') * 0.25 },
    { stat: 'attackSpeedPct', value: d('finesse') * 0.6 },
    { stat: 'rangedPct', value: d('finesse') * 2 },
    { stat: 'life', value: d('vigor') * 7 },
    { stat: 'stamina', value: d('vigor') * 2 },
    { stat: 'lifeRegen', value: d('vigor') * 0.04 },
    { stat: 'spellPct', value: d('arcana') * 2.5 },
    { stat: 'will', value: d('arcana') * 3 },
    { stat: 'willRegen', value: d('arcana') * 0.05 },
    { stat: 'dreadResist', value: d('resolve') * 1.5 },
    { stat: 'statusResist', value: d('resolve') * 1 },
    { stat: 'res_gloam', value: d('resolve') * 0.5 },
    { stat: 'lightRadius', value: d('resolve') * 0.04 },
  ];
}

export interface Derived {
  maxLife: number;
  maxStamina: number;
  maxWill: number;
  lifeRegen: number;
  staminaRegen: number;
  willRegen: number;
  armor: number;
  resist: Record<Element, number>;
  moveSpeed: number;
  attackSpeed: number;
  castSpeed: number;
  critChance: number;
  critMult: number;
  lightRadius: number;
  dreadResist: number;
  statusResist: number;
  cooldownMult: number;
  stealth: number;
}

export function finalize(s: StatBlock): Derived {
  const resist = {} as Record<Element, number>;
  for (const e of ELEMENTS) {
    const r = (s[('res_' + e) as StatKey] + (e === 'physical' ? 0 : s.allRes)) / 100;
    resist[e] = Math.max(-1, Math.min(0.75, r));
  }
  return {
    maxLife: Math.max(1, Math.round(s.life * (1 + s.lifePct / 100))),
    maxStamina: Math.max(10, Math.round(s.stamina * (1 + s.staminaPct / 100))),
    maxWill: Math.max(0, Math.round(s.will * (1 + s.willPct / 100))),
    lifeRegen: s.lifeRegen,
    staminaRegen: s.staminaRegen * (1 + s.staminaRegenPct / 100),
    willRegen: s.willRegen * (1 + s.willRegenPct / 100),
    armor: Math.max(0, s.armor * (1 + s.armorPct / 100)),
    resist,
    moveSpeed: Math.max(0.3, 1 + s.moveSpeedPct / 100),
    attackSpeed: Math.max(0.3, 1 + s.attackSpeedPct / 100),
    castSpeed: Math.max(0.3, 1 + s.castSpeedPct / 100),
    critChance: Math.max(0, Math.min(0.85, s.critChance / 100)),
    critMult: 1.5 + s.critMulti / 100,
    lightRadius: Math.max(0, s.lightRadius * (1 + s.lightRadiusPct / 100)),
    dreadResist: Math.max(0, Math.min(0.9, s.dreadResist / 100)),
    statusResist: Math.max(0, Math.min(0.8, s.statusResist / 100)),
    cooldownMult: Math.max(0.35, 1 - s.cdr / 100),
    stealth: Math.max(0.2, 1 - s.stealth / 100),
  };
}

export const STAT_LABELS: Partial<Record<StatKey, (v: number) => string>> = {
  life: (v) => `${v > 0 ? '+' : ''}${fmt(v)} Life`,
  lifePct: (v) => `${fmt(v)}% increased Life`,
  lifeRegen: (v) => `+${fmt(v, 2)} Life per second`,
  stamina: (v) => `+${fmt(v)} Stamina`,
  staminaPct: (v) => `${fmt(v)}% increased Stamina`,
  staminaRegen: (v) => `+${fmt(v, 1)} Stamina regeneration`,
  staminaRegenPct: (v) => `${fmt(v)}% faster Stamina regeneration`,
  will: (v) => `+${fmt(v)} Will`,
  willPct: (v) => `${fmt(v)}% increased Will`,
  willRegen: (v) => `+${fmt(v, 2)} Will per second`,
  willRegenPct: (v) => `${fmt(v)}% faster Will regeneration`,
  dmgPct: (v) => `${fmt(v)}% increased Damage`,
  meleePct: (v) => `${fmt(v)}% increased Melee Damage`,
  rangedPct: (v) => `${fmt(v)}% increased Ranged Damage`,
  spellPct: (v) => `${fmt(v)}% increased Spell Damage`,
  dmg_physical: (v) => `${fmt(v)}% increased Physical Damage`,
  dmg_fire: (v) => `${fmt(v)}% increased Fire Damage`,
  dmg_frost: (v) => `${fmt(v)}% increased Frost Damage`,
  dmg_storm: (v) => `${fmt(v)}% increased Storm Damage`,
  dmg_venom: (v) => `${fmt(v)}% increased Venom Damage`,
  dmg_radiance: (v) => `${fmt(v)}% increased Radiance Damage`,
  dmg_gloam: (v) => `${fmt(v)}% increased Gloam Damage`,
  attackSpeedPct: (v) => `${fmt(v)}% increased Attack Speed`,
  castSpeedPct: (v) => `${fmt(v)}% increased Cast Speed`,
  critChance: (v) => `+${fmt(v, 1)}% Critical Strike Chance`,
  critMulti: (v) => `+${fmt(v)}% Critical Damage`,
  armorPen: (v) => `Attacks ignore ${fmt(v)}% of Armour`,
  resPen: (v) => `Damage penetrates ${fmt(v)}% Resistances`,
  statusChance: (v) => `${fmt(v)}% increased chance to inflict Ailments`,
  statusDurPct: (v) => `${fmt(v)}% increased Ailment Duration`,
  lifeOnHit: (v) => `+${fmt(v)} Life gained on Hit`,
  lifeSteal: (v) => `${fmt(v, 1)}% of Damage Leeched as Life`,
  lifeOnKill: (v) => `+${fmt(v)} Life gained on Kill`,
  willOnKill: (v) => `+${fmt(v)} Will gained on Kill`,
  cdr: (v) => `${fmt(v)}% Cooldown Reduction`,
  projSpeedPct: (v) => `${fmt(v)}% increased Projectile Speed`,
  extraProj: (v) => `+${fmt(v)} Projectile${v === 1 ? '' : 's'}`,
  areaPct: (v) => `${fmt(v)}% increased Area of Effect`,
  knockbackPct: (v) => `${fmt(v)}% increased Knockback`,
  armor: (v) => `+${fmt(v)} Armour`,
  armorPct: (v) => `${fmt(v)}% increased Armour`,
  res_fire: (v) => `+${fmt(v)}% Fire Resistance`,
  res_frost: (v) => `+${fmt(v)}% Frost Resistance`,
  res_storm: (v) => `+${fmt(v)}% Storm Resistance`,
  res_venom: (v) => `+${fmt(v)}% Venom Resistance`,
  res_radiance: (v) => `+${fmt(v)}% Radiance Resistance`,
  res_gloam: (v) => `+${fmt(v)}% Gloam Resistance`,
  allRes: (v) => `+${fmt(v)}% to all Elemental Resistances`,
  blockPct: (v) => `+${fmt(v)}% Block Damage Reduction`,
  blockStaminaPct: (v) => `${fmt(v)}% reduced Stamina cost of Blocking`,
  poise: (v) => `+${fmt(v)} Poise`,
  statusResist: (v) => `+${fmt(v)}% Ailment Resistance`,
  dodgeCostPct: (v) => `${fmt(v)}% reduced Dodge Stamina cost`,
  dodgeDistPct: (v) => `${fmt(v)}% increased Dodge distance`,
  moveSpeedPct: (v) => `${fmt(v)}% increased Movement Speed`,
  thorns: (v) => `Reflects ${fmt(v)} Physical Damage to melee attackers`,
  lightRadius: (v) => `+${fmt(v, 1)} Light Radius`,
  lightRadiusPct: (v) => `${fmt(v)}% increased Light Radius`,
  fuelEff: (v) => `Lantern burns ${fmt(v)}% less fuel`,
  flarePct: (v) => `${fmt(v)}% increased Flare power`,
  dreadResist: (v) => `+${fmt(v)}% Dread Resistance`,
  stealth: (v) => `${fmt(v)}% harder to detect`,
  lootRarity: (v) => `${fmt(v)}% increased Rarity of Items found`,
  silverPct: (v) => `${fmt(v)}% increased Silver found`,
  xpPct: (v) => `${fmt(v)}% increased Experience gained`,
  harvestPct: (v) => `${fmt(v)}% increased Gathering yield`,
  flaskCharges: (v) => `+${fmt(v)} Ember Flask charge${v === 1 ? '' : 's'}`,
  flaskHealPct: (v) => `${fmt(v)}% increased Ember Flask healing`,
  potionDurPct: (v) => `${fmt(v)}% increased Potion duration`,
  damageTakenPct: (v) => (v < 0 ? `${fmt(-v)}% reduced Damage taken` : `${fmt(v)}% increased Damage taken`),
  healingPct: (v) => `${fmt(v)}% increased Healing received`,
  dmgVsBeast: (v) => `${fmt(v)}% increased Damage against Beasts`,
  dmgVsUndead: (v) => `${fmt(v)}% increased Damage against Undead`,
  dmgVsGloam: (v) => `${fmt(v)}% increased Damage against Gloamspawn`,
  dmgVsHuman: (v) => `${fmt(v)}% increased Damage against Humans`,
  dmgVsElite: (v) => `${fmt(v)}% increased Damage against Elites and Bosses`,
  coldResist: (v) => `${fmt(v)}% Cold Exposure resistance`,
  heatResist: (v) => `${fmt(v)}% Heat Exposure resistance`,
};

function fmt(v: number, d = 0): string {
  const f = Math.pow(10, d);
  const r = Math.round(v * f) / f;
  return d ? r.toFixed(d).replace(/\.0+$/, '') : String(r);
}

export function describeMod(m: StatMod): string {
  if (m.stat.startsWith('add_') && m.stat.endsWith('_min')) return '';
  const f = STAT_LABELS[m.stat];
  let t = f ? f(m.value) : `${m.stat} ${m.value}`;
  // Negative values (curses, heavy armour) read naturally: "11% reduced", not "-11% increased".
  if (m.value < 0) {
    t = t.replace(/^\+-/, '-')
      .replace(/^-(\d[\d.]*)% increased /, '$1% reduced ')
      .replace(/^-(\d[\d.]*)% reduced /, '$1% increased ')
      .replace(/^-(\d[\d.]*)% faster /, '$1% slower ')
      .replace(/^-(\d[\d.]*)% harder to detect/, '$1% easier to detect')
      .replace(/burns -(\d[\d.]*)% less fuel/, 'burns $1% more fuel');
  }
  return t;
}
