import { StatKey } from '../sim/stats';

/**
 * Affix pool. Each tier unlocks at an item level; values roll uniformly in
 * [min,max]. `tags` select eligible items (any match), `cond` makes the stats
 * conditional, `effect` names a behaviour implemented in sim/effects.ts.
 */
export type Condition = 'night' | 'day' | 'dark' | 'lit' | 'lanternLit' | 'lanternUnlit' | 'lowLife' | 'fullLife' | 'moving' | 'still' | 'wet' | 'cold';

export const CONDITION_TEXT: Record<Condition, string> = {
  night: 'at night', day: 'during the day', dark: 'while in darkness', lit: 'while standing in light',
  lanternLit: 'while your lantern is lit', lanternUnlit: 'while your lantern is unlit', lowLife: 'while on Low Life',
  fullLife: 'while on Full Life', moving: 'while moving', still: 'while standing still', wet: 'while Wet', cold: 'in the cold',
};

export interface AffixTier {
  ilvl: number;
  vals: [number, number][];
}

export interface AffixDef {
  id: string;
  kind: 'prefix' | 'suffix';
  group: string;
  tags: string[];
  exclude?: string[];
  weight: number;
  stats: StatKey[];
  tiers: AffixTier[];
  names: string[];
  cond?: Condition;
  effect?: string;
  /** Text for effect affixes; {0} {1} substitute rolled values. */
  text?: string;
  /** Only on Runed and better. */
  rare?: boolean;
  /** Curse (bad) affix. */
  curse?: boolean;
  /**
   * A Power: the one behaviour-changing effect every Exalted and Cursed item
   * carries (never rolled as an ordinary affix). `names[0]` is its name.
   */
  power?: boolean;
}

const T = (...rows: [number, ...[number, number][]][]): AffixTier[] => rows.map(([ilvl, ...vals]) => ({ ilvl, vals }));
const ATTACK = ['melee', 'ranged'];
const DEF = ['armor', 'offhand-shield'];

export const AFFIXES: AffixDef[] = [
  // ---------------------------------------------------------------- prefixes: offence
  { id: 'phys_pct', kind: 'prefix', group: 'phys_pct', tags: ATTACK, weight: 100, stats: ['dmg_physical'],
    tiers: T([1, [12, 20]], [8, [21, 34]], [16, [35, 52]], [25, [53, 75]], [34, [76, 105]]), names: ['Sharp', 'Keen', 'Vicious', 'Brutal', 'Merciless'] },
  { id: 'phys_flat', kind: 'prefix', group: 'phys_flat', tags: [...ATTACK, 'hands', 'ring'], weight: 90, stats: ['add_physical_min', 'add_physical_max'],
    tiers: T([1, [1, 2], [3, 4]], [8, [2, 4], [5, 8]], [16, [4, 7], [9, 14]], [25, [6, 10], [14, 21]], [34, [9, 14], [20, 30]]), names: ['Heavy', 'Weighted', 'Massive', 'Crushing', 'Titanic'] },
  { id: 'fire_flat', kind: 'prefix', group: 'ele_flat', tags: [...ATTACK, 'hands', 'ring', 'amulet'], weight: 60, stats: ['add_fire_min', 'add_fire_max'],
    tiers: T([1, [1, 2], [3, 5]], [8, [3, 5], [6, 10]], [16, [5, 8], [11, 17]], [25, [8, 12], [17, 26]], [34, [11, 17], [25, 38]]), names: ['Smouldering', 'Searing', 'Burning', 'Blazing', 'Sunfire'] },
  { id: 'frost_flat', kind: 'prefix', group: 'ele_flat', tags: [...ATTACK, 'hands', 'ring', 'amulet'], weight: 60, stats: ['add_frost_min', 'add_frost_max'],
    tiers: T([1, [1, 2], [3, 4]], [8, [3, 4], [6, 9]], [16, [5, 7], [10, 15]], [25, [7, 11], [15, 23]], [34, [10, 15], [23, 34]]), names: ['Chilled', 'Rimed', 'Frozen', 'Glacial', 'Winterborn'] },
  { id: 'storm_flat', kind: 'prefix', group: 'ele_flat', tags: [...ATTACK, 'hands', 'ring', 'amulet'], weight: 60, stats: ['add_storm_min', 'add_storm_max'],
    tiers: T([1, [1, 1], [4, 6]], [8, [1, 2], [9, 13]], [16, [2, 3], [15, 22]], [25, [3, 4], [24, 35]], [34, [4, 6], [36, 52]]), names: ['Crackling', 'Sparking', 'Shocking', 'Thundering', 'Stormcalled'] },
  { id: 'venom_flat', kind: 'prefix', group: 'ele_flat', tags: [...ATTACK, 'hands', 'ring'], weight: 45, stats: ['add_venom_min', 'add_venom_max'],
    tiers: T([1, [1, 2], [2, 4]], [8, [2, 4], [5, 8]], [16, [4, 7], [9, 14]], [25, [7, 10], [14, 21]], [34, [10, 14], [21, 30]]), names: ['Tainted', 'Venomous', 'Virulent', 'Blighted', 'Plaguebearer\'s'] },
  { id: 'rad_flat', kind: 'prefix', group: 'ele_flat', tags: [...ATTACK, 'amulet', 'lantern'], weight: 40, stats: ['add_radiance_min', 'add_radiance_max'],
    tiers: T([1, [1, 2], [3, 4]], [8, [2, 4], [5, 8]], [16, [4, 7], [9, 14]], [25, [7, 10], [14, 21]], [34, [10, 15], [21, 31]]), names: ['Gleaming', 'Radiant', 'Luminous', 'Dawnlit', 'Sunblessed'] },
  { id: 'gloam_flat', kind: 'prefix', group: 'ele_flat', tags: [...ATTACK, 'ring'], weight: 35, stats: ['add_gloam_min', 'add_gloam_max'],
    tiers: T([4, [2, 3], [4, 6]], [12, [3, 5], [7, 11]], [20, [5, 8], [12, 18]], [28, [8, 12], [18, 27]], [36, [12, 17], [27, 39]]), names: ['Dim', 'Umbral', 'Lightless', 'Gloamforged', 'Nightborn'] },
  { id: 'atk_speed', kind: 'prefix', group: 'atk_speed', tags: [...ATTACK, 'hands'], weight: 60, stats: ['attackSpeedPct'],
    tiers: T([1, [5, 8]], [8, [9, 12]], [16, [13, 16]], [25, [17, 20]], [34, [21, 25]]), names: ['Quick', 'Swift', 'Rapid', 'Fleet', 'Relentless'] },
  { id: 'spell_pct', kind: 'prefix', group: 'spell_pct', tags: ['caster', 'offhand-tome', 'amulet', 'head'], weight: 90, stats: ['spellPct'],
    tiers: T([1, [10, 16]], [8, [17, 26]], [16, [27, 38]], [25, [39, 52]], [34, [53, 70]]), names: ['Arcane', 'Mystic', 'Eldritch', 'Sorcerous', 'Archmage\'s'] },
  { id: 'fire_pct', kind: 'prefix', group: 'ele_pct', tags: ['caster', 'offhand-tome', 'amulet', 'ring', 'melee'], weight: 40, stats: ['dmg_fire'],
    tiers: T([1, [10, 16]], [8, [17, 26]], [16, [27, 38]], [25, [39, 52]], [34, [53, 70]]), names: ['Kindled', 'Fiery', 'Infernal', 'Pyric', 'Solar'] },
  { id: 'frost_pct', kind: 'prefix', group: 'ele_pct', tags: ['caster', 'offhand-tome', 'amulet', 'ring', 'melee'], weight: 40, stats: ['dmg_frost'],
    tiers: T([1, [10, 16]], [8, [17, 26]], [16, [27, 38]], [25, [39, 52]], [34, [53, 70]]), names: ['Wintry', 'Frigid', 'Hoarfrost', 'Polar', 'Rimeking\'s'] },
  { id: 'storm_pct', kind: 'prefix', group: 'ele_pct', tags: ['caster', 'offhand-tome', 'amulet', 'ring', 'melee'], weight: 40, stats: ['dmg_storm'],
    tiers: T([1, [10, 16]], [8, [17, 26]], [16, [27, 38]], [25, [39, 52]], [34, [53, 70]]), names: ['Charged', 'Static', 'Tempestuous', 'Thunderous', 'Skyrending'] },
  { id: 'gloam_pct', kind: 'prefix', group: 'ele_pct', tags: ['caster', 'offhand-tome', 'amulet', 'ring'], weight: 30, stats: ['dmg_gloam'],
    tiers: T([4, [10, 16]], [12, [17, 26]], [20, [27, 38]], [28, [39, 52]], [36, [53, 70]]), names: ['Shadowed', 'Dusky', 'Umbral', 'Eclipsed', 'Voidtouched'] },
  { id: 'rad_pct', kind: 'prefix', group: 'ele_pct', tags: ['caster', 'offhand-tome', 'amulet', 'lantern', 'melee'], weight: 30, stats: ['dmg_radiance'],
    tiers: T([1, [10, 16]], [8, [17, 26]], [16, [27, 38]], [25, [39, 52]], [34, [53, 70]]), names: ['Hallowed', 'Blessed', 'Sanctified', 'Exalted', 'Sunforged'] },
  { id: 'crit', kind: 'prefix', group: 'crit', tags: [...ATTACK, 'caster', 'amulet', 'hands'], weight: 55, stats: ['critChance'],
    tiers: T([1, [2, 3]], [8, [3.5, 5]], [16, [5.5, 7]], [25, [7.5, 9]], [34, [9.5, 12]]), names: ['Precise', 'Exacting', 'Deadly', 'Lethal', 'Fatal'] },
  { id: 'critmult', kind: 'prefix', group: 'critmult', tags: [...ATTACK, 'caster', 'amulet', 'ring'], weight: 45, stats: ['critMulti'],
    tiers: T([1, [10, 15]], [8, [16, 24]], [16, [25, 34]], [25, [35, 45]], [34, [46, 60]]), names: ['Cruel', 'Savage', 'Ruthless', 'Butchering', 'Annihilating'] },
  // ---------------------------------------------------------------- prefixes: defence
  { id: 'armor_flat', kind: 'prefix', group: 'armor', tags: [...DEF, 'belt'], weight: 80, stats: ['armor'],
    tiers: T([1, [4, 8]], [8, [9, 16]], [16, [17, 28]], [25, [29, 44]], [34, [45, 64]]), names: ['Sturdy', 'Reinforced', 'Fortified', 'Bastion\'s', 'Unbreakable'] },
  { id: 'armor_pct', kind: 'prefix', group: 'armor_pct', tags: DEF, weight: 70, stats: ['armorPct'],
    tiers: T([1, [10, 18]], [8, [19, 30]], [16, [31, 44]], [25, [45, 60]], [34, [61, 80]]), names: ['Riveted', 'Banded', 'Plated', 'Warded', 'Aegis'] },
  { id: 'life_flat', kind: 'prefix', group: 'life', tags: ['armor', 'jewelry', 'offhand-shield', 'belt'], weight: 110, stats: ['life'],
    tiers: T([1, [8, 14]], [8, [15, 24]], [16, [25, 36]], [25, [37, 50]], [34, [51, 68]]), names: ['Hale', 'Hearty', 'Robust', 'Stalwart', 'Titan\'s'] },
  { id: 'will_flat', kind: 'prefix', group: 'will', tags: ['caster', 'head', 'jewelry', 'offhand-tome', 'chest'], weight: 60, stats: ['will'],
    tiers: T([1, [8, 14]], [8, [15, 22]], [16, [23, 32]], [25, [33, 44]], [34, [45, 58]]), names: ['Lucid', 'Focused', 'Resolute', 'Enlightened', 'Transcendent'] },
  { id: 'light_pct', kind: 'prefix', group: 'light_pct', tags: ['lantern'], weight: 70, stats: ['lightRadiusPct'],
    tiers: T([1, [10, 15]], [8, [16, 22]], [16, [23, 30]], [25, [31, 40]], [34, [41, 50]]), names: ['Bright', 'Brilliant', 'Glaring', 'Dazzling', 'Blinding'] },
  // ---------------------------------------------------------------- prefixes: conditional / effects (Runed+)
  { id: 'moonlit', kind: 'prefix', group: 'cond_crit', tags: [...ATTACK, 'caster', 'ring', 'amulet'], weight: 30, stats: ['critChance'], cond: 'night', rare: true,
    tiers: T([4, [5, 8]], [16, [9, 13]], [28, [14, 18]]), names: ['Moonlit', 'Nightkissed', 'Starless'] },
  { id: 'gloomforged', kind: 'prefix', group: 'cond_dmg', tags: [...ATTACK, 'caster', 'ring', 'amulet', 'hands'], weight: 30, stats: ['dmgPct'], cond: 'dark', rare: true,
    tiers: T([4, [15, 22]], [16, [23, 32]], [28, [33, 45]]), names: ['Gloomforged', 'Duskforged', 'Voidforged'] },
  { id: 'sunstruck', kind: 'prefix', group: 'cond_rad', tags: [...ATTACK, 'lantern'], weight: 30, stats: ['add_radiance_min', 'add_radiance_max'], cond: 'lanternLit', rare: true,
    tiers: T([4, [3, 5], [7, 11]], [16, [6, 10], [14, 22]], [28, [10, 16], [24, 36]]), names: ['Sunstruck', 'Dawnbound', 'Solar-sworn'] },
  { id: 'bloodthirsty', kind: 'prefix', group: 'cond_dmg', tags: [...ATTACK, 'amulet'], weight: 25, stats: ['dmgPct'], cond: 'lowLife', rare: true,
    tiers: T([4, [25, 35]], [16, [36, 50]], [28, [51, 70]]), names: ['Bloodthirsty', 'Desperate', 'Last-Stand'] },
  { id: 'vampiric', kind: 'prefix', group: 'leech', tags: [...ATTACK, 'ring', 'amulet', 'hands'], weight: 30, stats: ['lifeSteal'], rare: true,
    tiers: T([4, [1, 1.5]], [16, [1.6, 2.2]], [28, [2.3, 3]]), names: ['Leeching', 'Vampiric', 'Sanguine'] },
  { id: 'wildfire', kind: 'prefix', group: 'eff_kill', tags: ATTACK, weight: 18, stats: [], effect: 'wildfire', rare: true,
    tiers: T([6, [40, 60]], [20, [61, 80]], [32, [81, 100]]), names: ['Wildfire', 'Conflagrant', 'Hellbrand'], text: 'Enemies you kill spread Burning to nearby foes ({0}% chance)' },
  { id: 'momentum', kind: 'prefix', group: 'eff_kill', tags: [...ATTACK, 'feet'], weight: 18, stats: [], effect: 'momentum', rare: true,
    tiers: T([6, [3, 4]], [20, [5, 6]], [32, [7, 8]]), names: ['Rushing', 'Surging', 'Unstoppable'], text: 'Kills grant {0}% movement and attack speed for 5s (stacks 5)' },
  { id: 'executioner', kind: 'prefix', group: 'eff_hit', tags: ATTACK, weight: 20, stats: [], effect: 'execute', rare: true,
    tiers: T([6, [25, 35]], [20, [36, 50]], [32, [51, 70]]), names: ['Headsman\'s', 'Executioner\'s', 'Reaper\'s'], text: '{0}% more damage against enemies below 30% Life' },
  { id: 'ricochet', kind: 'prefix', group: 'eff_proj', tags: ['ranged', 'caster'], weight: 20, stats: [], effect: 'ricochet', rare: true,
    tiers: T([6, [1, 1]], [24, [2, 2]]), names: ['Ricocheting', 'Caroming'], text: 'Projectiles bounce to {0} additional enem{0|y|ies}' },
  { id: 'splitting', kind: 'prefix', group: 'eff_proj', tags: ['ranged', 'caster'], weight: 16, stats: ['extraProj'], rare: true,
    tiers: T([8, [1, 1]], [28, [2, 2]]), names: ['Forked', 'Splintering'] },
  // ---------------------------------------------------------------- suffixes
  { id: 'stamina', kind: 'suffix', group: 'stamina', tags: ['armor', 'jewelry', 'belt'], weight: 70, stats: ['stamina'],
    tiers: T([1, [6, 10]], [8, [11, 16]], [16, [17, 24]], [25, [25, 32]], [34, [33, 42]]), names: ['of the Runner', 'of the Strider', 'of the Courser', 'of the Marathon', 'of the Endless Road'] },
  { id: 'res_fire', kind: 'suffix', group: 'res_fire', tags: ['armor', 'jewelry', 'offhand', 'belt'], weight: 70, stats: ['res_fire'],
    tiers: T([1, [8, 12]], [8, [13, 18]], [16, [19, 24]], [25, [25, 30]], [34, [31, 38]]), names: ['of Kindling', 'of the Hearth', 'of Cinders', 'of the Pyre', 'of the Sun-Walker'] },
  { id: 'res_frost', kind: 'suffix', group: 'res_frost', tags: ['armor', 'jewelry', 'offhand', 'belt'], weight: 70, stats: ['res_frost'],
    tiers: T([1, [8, 12]], [8, [13, 18]], [16, [19, 24]], [25, [25, 30]], [34, [31, 38]]), names: ['of Furs', 'of Winter', 'of the Glacier', 'of the North', 'of the Long Frost'] },
  { id: 'res_storm', kind: 'suffix', group: 'res_storm', tags: ['armor', 'jewelry', 'offhand', 'belt'], weight: 70, stats: ['res_storm'],
    tiers: T([1, [8, 12]], [8, [13, 18]], [16, [19, 24]], [25, [25, 30]], [34, [31, 38]]), names: ['of Grounding', 'of the Lightning Rod', 'of Thunder', 'of the Storm\'s Eye', 'of the Calm'] },
  { id: 'res_venom', kind: 'suffix', group: 'res_venom', tags: ['armor', 'jewelry', 'offhand', 'belt'], weight: 60, stats: ['res_venom'],
    tiers: T([1, [8, 12]], [8, [13, 18]], [16, [19, 24]], [25, [25, 30]], [34, [31, 38]]), names: ['of Cleansing', 'of the Antidote', 'of Purity', 'of the Untainted', 'of the Immune'] },
  { id: 'res_gloam', kind: 'suffix', group: 'res_gloam', tags: ['armor', 'jewelry', 'offhand', 'lantern', 'belt'], weight: 60, stats: ['res_gloam'],
    tiers: T([1, [8, 12]], [8, [13, 18]], [16, [19, 24]], [25, [25, 30]], [34, [31, 38]]), names: ['of Candles', 'of Lanterns', 'of the Vigil', 'of Dawn', 'of the Unbroken Sun'] },
  { id: 'res_all', kind: 'suffix', group: 'res_all', tags: ['jewelry', 'offhand-shield', 'chest'], weight: 25, stats: ['allRes'],
    tiers: T([6, [4, 6]], [16, [7, 9]], [26, [10, 12]], [36, [13, 16]]), names: ['of Prisms', 'of the Rainbow', 'of the Spectrum', 'of the Covenant'] },
  { id: 'light_flat', kind: 'suffix', group: 'light', tags: ['lantern', 'head', 'amulet'], weight: 60, stats: ['lightRadius'],
    tiers: T([1, [0.5, 0.8]], [8, [0.9, 1.3]], [16, [1.4, 1.8]], [25, [1.9, 2.3]], [34, [2.4, 3]]), names: ['of the Lamplighter', 'of the Beacon', 'of the Lighthouse', 'of the Bonfire', 'of the Second Sun'] },
  { id: 'dread', kind: 'suffix', group: 'dread', tags: ['lantern', 'head', 'amulet', 'chest'], weight: 60, stats: ['dreadResist'],
    tiers: T([1, [6, 10]], [8, [11, 15]], [16, [16, 20]], [25, [21, 26]], [34, [27, 32]]), names: ['of Courage', 'of Resolve', 'of the Steady Heart', 'of the Fearless', 'of the Unshaken'] },
  { id: 'move', kind: 'suffix', group: 'move', tags: ['feet'], weight: 70, stats: ['moveSpeedPct'],
    tiers: T([1, [4, 6]], [8, [7, 9]], [16, [10, 12]], [25, [13, 15]], [34, [16, 19]]), names: ['of Haste', 'of Speed', 'of the Wind', 'of the Gale', 'of the Comet'] },
  { id: 'regen', kind: 'suffix', group: 'regen', tags: ['armor', 'jewelry', 'belt'], weight: 50, stats: ['lifeRegen'],
    tiers: T([1, [0.4, 0.8]], [8, [0.9, 1.5]], [16, [1.6, 2.4]], [25, [2.5, 3.4]], [34, [3.5, 4.8]]), names: ['of Mending', 'of Regeneration', 'of the Troll', 'of the Phoenix', 'of Eternity'] },
  { id: 'lifehit', kind: 'suffix', group: 'lifehit', tags: [...ATTACK, 'hands'], weight: 50, stats: ['lifeOnHit'],
    tiers: T([1, [1, 2]], [8, [2, 3]], [16, [3, 5]], [25, [5, 7]], [34, [7, 10]]), names: ['of the Leech', 'of the Tick', 'of the Lamprey', 'of the Vampire', 'of the Bloodmoon'] },
  { id: 'lifekill', kind: 'suffix', group: 'lifekill', tags: [...ATTACK, 'ring', 'amulet'], weight: 40, stats: ['lifeOnKill'],
    tiers: T([1, [3, 6]], [8, [7, 11]], [16, [12, 18]], [25, [19, 26]], [34, [27, 36]]), names: ['of Feasting', 'of the Wolf', 'of the Glutton', 'of the Devourer', 'of the World-Eater'] },
  { id: 'willkill', kind: 'suffix', group: 'willkill', tags: ['caster', 'ring', 'amulet', 'offhand-tome'], weight: 40, stats: ['willOnKill'],
    tiers: T([1, [2, 3]], [8, [4, 5]], [16, [6, 8]], [25, [9, 11]], [34, [12, 15]]), names: ['of Insight', 'of Clarity', 'of Epiphany', 'of Revelation', 'of the Oracle'] },
  { id: 'willregen', kind: 'suffix', group: 'willregen', tags: ['caster', 'head', 'jewelry', 'offhand-tome', 'chest'], weight: 50, stats: ['willRegenPct'],
    tiers: T([1, [15, 25]], [8, [26, 38]], [16, [39, 52]], [25, [53, 68]], [34, [69, 86]]), names: ['of the Owl', 'of the Sage', 'of the Seer', 'of the Hierophant', 'of the Archon'] },
  { id: 'loot', kind: 'suffix', group: 'loot', tags: ['jewelry', 'head', 'lantern'], weight: 35, stats: ['lootRarity'],
    tiers: T([1, [6, 10]], [8, [11, 16]], [16, [17, 22]], [25, [23, 28]], [34, [29, 36]]), names: ['of Fortune', 'of Luck', 'of the Magpie', 'of the Treasure-Hunter', 'of Plenty'] },
  { id: 'silver', kind: 'suffix', group: 'silver', tags: ['jewelry', 'hands', 'belt'], weight: 35, stats: ['silverPct'],
    tiers: T([1, [10, 18]], [8, [19, 28]], [16, [29, 40]], [25, [41, 54]], [34, [55, 70]]), names: ['of Greed', 'of Avarice', 'of the Hoard', 'of the Moneylender', 'of the Mint'] },
  { id: 'xp', kind: 'suffix', group: 'xp', tags: ['jewelry', 'head'], weight: 25, stats: ['xpPct'],
    tiers: T([1, [3, 5]], [10, [6, 8]], [20, [9, 11]], [30, [12, 15]]), names: ['of Learning', 'of Study', 'of the Scholar', 'of Mastery'] },
  { id: 'dodge', kind: 'suffix', group: 'dodge', tags: ['feet', 'hands', 'light'], weight: 40, stats: ['dodgeCostPct'],
    tiers: T([1, [8, 12]], [8, [13, 17]], [16, [18, 22]], [25, [23, 27]], [34, [28, 33]]), names: ['of the Fox', 'of the Hare', 'of the Cat', 'of the Shadow', 'of the Phantom'] },
  { id: 'block', kind: 'suffix', group: 'block', tags: ['offhand-shield'], weight: 60, stats: ['blockPct'],
    tiers: T([1, [3, 5]], [8, [6, 8]], [16, [9, 11]], [25, [12, 14]], [34, [15, 18]]), names: ['of the Wall', 'of the Rampart', 'of the Keep', 'of the Citadel', 'of the Mountain'] },
  { id: 'poise', kind: 'suffix', group: 'poise', tags: ['heavy', 'feet', 'offhand-shield', 'belt'], weight: 45, stats: ['poise'],
    tiers: T([1, [4, 6]], [8, [7, 10]], [16, [11, 15]], [25, [16, 20]], [34, [21, 26]]), names: ['of Footing', 'of the Oak', 'of the Anvil', 'of the Bulwark', 'of the Immovable'] },
  { id: 'thorns', kind: 'suffix', group: 'thorns', tags: ['chest', 'offhand-shield'], weight: 35, stats: ['thorns'],
    tiers: T([1, [2, 4]], [8, [5, 8]], [16, [9, 14]], [25, [15, 22]], [34, [23, 32]]), names: ['of Thorns', 'of Brambles', 'of Spines', 'of the Hedgehog', 'of Retribution'] },
  { id: 'fuel', kind: 'suffix', group: 'fuel', tags: ['lantern'], weight: 70, stats: ['fuelEff'],
    tiers: T([1, [10, 15]], [8, [16, 21]], [16, [22, 27]], [25, [28, 33]], [34, [34, 40]]), names: ['of Thrift', 'of Embers', 'of the Slow Burn', 'of the Eternal Wick', 'of the Undying Flame'] },
  { id: 'flare', kind: 'suffix', group: 'flare', tags: ['lantern', 'amulet'], weight: 50, stats: ['flarePct'],
    tiers: T([1, [15, 25]], [8, [26, 38]], [16, [39, 52]], [25, [53, 68]], [34, [69, 86]]), names: ['of the Flash', 'of the Flare', 'of Daybreak', 'of the Nova', 'of the Sunburst'] },
  { id: 'cdr', kind: 'suffix', group: 'cdr', tags: ['head', 'amulet', 'hands', 'offhand-tome'], weight: 35, stats: ['cdr'],
    tiers: T([4, [4, 6]], [12, [7, 9]], [20, [10, 12]], [30, [13, 16]]), names: ['of Alacrity', 'of Readiness', 'of the Quick Mind', 'of Timelessness'] },
  { id: 'status', kind: 'suffix', group: 'status', tags: [...ATTACK, 'caster', 'hands'], weight: 40, stats: ['statusChance'],
    tiers: T([1, [15, 25]], [8, [26, 38]], [16, [39, 52]], [25, [53, 68]], [34, [69, 86]]), names: ['of Torment', 'of Affliction', 'of Agony', 'of Misery', 'of Ruin'] },
  { id: 'statusres', kind: 'suffix', group: 'statusres', tags: ['armor', 'jewelry', 'belt'], weight: 40, stats: ['statusResist'],
    tiers: T([1, [6, 10]], [8, [11, 15]], [16, [16, 20]], [25, [21, 25]], [34, [26, 30]]), names: ['of Fortitude', 'of Endurance', 'of the Iron Will', 'of Steadfastness', 'of the Unbowed'] },
  { id: 'vs_beast', kind: 'suffix', group: 'slaying', tags: ATTACK, weight: 30, stats: ['dmgVsBeast'],
    tiers: T([1, [20, 30]], [12, [31, 45]], [24, [46, 65]]), names: ['of Beastslaying', 'of the Hunt', 'of the Apex'] },
  { id: 'vs_undead', kind: 'suffix', group: 'slaying', tags: [...ATTACK, 'lantern'], weight: 30, stats: ['dmgVsUndead'],
    tiers: T([1, [20, 30]], [12, [31, 45]], [24, [46, 65]]), names: ['of the Grave', 'of Final Rest', 'of the Gravewarden'] },
  { id: 'vs_gloam', kind: 'suffix', group: 'slaying', tags: [...ATTACK, 'lantern'], weight: 30, stats: ['dmgVsGloam'],
    tiers: T([1, [20, 30]], [12, [31, 45]], [24, [46, 65]]), names: ['of the Dawn', 'of the Lightbringer', 'of the Unmaking'] },
  { id: 'vs_human', kind: 'suffix', group: 'slaying', tags: ATTACK, weight: 25, stats: ['dmgVsHuman'],
    tiers: T([1, [20, 30]], [12, [31, 45]], [24, [46, 65]]), names: ['of Manslaying', 'of the Duelist', 'of the Headhunter'] },
  { id: 'recovery', kind: 'suffix', group: 'recovery', tags: ['armor', 'belt', 'amulet'], weight: 40, stats: ['staminaRegenPct'],
    tiers: T([1, [8, 12]], [8, [13, 18]], [16, [19, 25]], [25, [26, 32]], [34, [33, 40]]), names: ['of Breath', 'of Second Wind', 'of the Tireless', 'of the Untiring', 'of the Eternal March'] },
  { id: 'flaskheal', kind: 'suffix', group: 'flask', tags: ['belt'], weight: 60, stats: ['flaskHealPct'],
    tiers: T([1, [10, 15]], [8, [16, 22]], [16, [23, 30]], [25, [31, 38]], [34, [39, 48]]), names: ['of the Apothecary', 'of Remedies', 'of the Physician', 'of the Surgeon', 'of Miracles'] },
  { id: 'cold', kind: 'suffix', group: 'climate', tags: ['chest', 'head', 'hands', 'feet'], weight: 30, stats: ['coldResist'],
    tiers: T([1, [25, 40]], [10, [41, 60]], [20, [61, 80]]), names: ['of the Fur-Trapper', 'of the Yeti', 'of the Polar Bear'] },
  { id: 'heat', kind: 'suffix', group: 'climate', tags: ['chest', 'head', 'hands', 'feet'], weight: 25, stats: ['heatResist'],
    tiers: T([4, [25, 40]], [14, [41, 60]], [24, [61, 80]]), names: ['of Ash-Walking', 'of the Salamander', 'of the Fireproof'] },
  { id: 'tempest', kind: 'suffix', group: 'eff_proc', tags: [...ATTACK], weight: 18, stats: [], effect: 'tempest', rare: true,
    tiers: T([6, [8, 10]], [20, [11, 14]], [32, [15, 18]]), names: ['of the Tempest', 'of the Thunderhead', 'of the Storm-God'], text: '{0}% chance on hit to call down a bolt of lightning' },
  { id: 'novafrost', kind: 'suffix', group: 'eff_defend', tags: ['chest', 'offhand-shield', 'feet'], weight: 18, stats: [], effect: 'frostnova', rare: true,
    tiers: T([6, [30, 40]], [20, [41, 55]], [32, [56, 70]]), names: ['of Frost Nova', 'of the Hoarfrost Ring', 'of Absolute Zero'], text: 'Perfect dodges and parries release a frost nova ({0} base damage)' },
  { id: 'retaliation', kind: 'suffix', group: 'eff_defend', tags: ['offhand-shield', 'hands'], weight: 18, stats: [], effect: 'retaliate', rare: true,
    tiers: T([6, [40, 60]], [20, [61, 90]], [32, [91, 120]]), names: ['of Retaliation', 'of Vengeance', 'of the Riposte'], text: 'After blocking, your next attack deals {0}% more damage' },
  { id: 'embersfeed', kind: 'suffix', group: 'eff_kill2', tags: ['lantern', ...ATTACK], weight: 22, stats: [], effect: 'emberfeed', rare: true,
    tiers: T([4, [2, 3]], [16, [4, 5]], [28, [6, 8]]), names: ['of Kindled Souls', 'of the Ember-Eater', 'of the Hungry Flame'], text: 'Slaying Gloamspawn restores {0} lantern fuel' },
  { id: 'shatter', kind: 'suffix', group: 'eff_kill2', tags: [...ATTACK, 'caster'], weight: 18, stats: [], effect: 'shatter', rare: true,
    tiers: T([8, [40, 60]], [22, [61, 90]], [34, [91, 130]]), names: ['of Shattering', 'of the Glass Winter', 'of Splinters'], text: 'Frozen enemies take {0}% more damage and shatter when slain' },
  // ---------------------------------------------------------------- curses
  { id: 'curse_fragile', kind: 'suffix', group: 'curse', tags: ['*'], weight: 10, stats: ['damageTakenPct'], curse: true, tiers: T([1, [20, 30]]), names: ['Curse of Fragility'] },
  { id: 'curse_moth', kind: 'suffix', group: 'curse', tags: ['*'], weight: 10, stats: ['fuelEff'], curse: true, tiers: T([1, [-60, -40]]), names: ['Curse of the Moth'] },
  { id: 'curse_whisper', kind: 'suffix', group: 'curse', tags: ['*'], weight: 10, stats: ['dreadResist'], curse: true, tiers: T([1, [-50, -35]]), names: ['Curse of Whispers'] },
  { id: 'curse_hunger', kind: 'suffix', group: 'curse', tags: ['*'], weight: 10, stats: ['lifeRegen'], curse: true, tiers: T([1, [-3, -1.5]]), names: ['Curse of Hunger'] },
  { id: 'curse_weak', kind: 'suffix', group: 'curse', tags: ['*'], weight: 10, stats: ['dmgPct'], curse: true, tiers: T([1, [-20, -12]]), names: ['Curse of Weakness'] },
  { id: 'curse_lead', kind: 'suffix', group: 'curse', tags: ['*'], weight: 10, stats: ['moveSpeedPct'], curse: true, tiers: T([1, [-14, -8]]), names: ['Curse of Lead'] },
  { id: 'curse_lamb', kind: 'suffix', group: 'curse', tags: ['*'], weight: 10, stats: ['stealth'], curse: true, tiers: T([1, [-60, -40]]), names: ['Curse of the Lamb'] },
  // ---------------------------------------------------------------- powers (one on every Exalted and Cursed item)
  // Melee weapons.
  PW('p_reaper', 'Reaping Arc', ['melee'], 'Killing blows send a crescent of force through the enemies behind your victim for {0}% weapon damage.', [60, 80], [80, 110], [110, 150]),
  PW('p_thunderclap', 'Thunderclap', ['melee'], 'Combo finishers and heavy attacks call lightning down on the target for {0}% weapon damage.', [70, 90], [90, 120], [120, 160]),
  PW('p_bloodletter', 'Bloodletter', ['blade', 'axe'], '{0}% more damage to Bleeding enemies, and your critical strikes make them Bleed.', [20, 30], [30, 45], [45, 60]),
  PW('p_sunder', 'Sunder', ['blunt', 'axe', 'polearm'], 'Your hits Sunder the target: {0}% less Armour for 6 seconds, stacking five times.', [6, 8], [8, 11], [11, 14]),
  PW('p_echo', 'Echoing Edge', ['melee'], 'Every third hit on the same enemy strikes it again for {0}% weapon damage.', [50, 70], [70, 95], [95, 125]),
  PW('p_cinderbrand', 'Cinderbrand', ['melee', 'offhand-torch'], '{0}% more damage to Burning enemies, and your hits on them spread the fire to another foe nearby.', [20, 30], [30, 40], [40, 55]),
  // Any weapon.
  PW('p_frostbite', 'Frostbite', ['melee', 'ranged', 'caster'], 'Your hits on Chilled enemies chill them again, and Frozen enemies take {0}% more damage from you.', [25, 35], [35, 50], [50, 70]),
  PW('p_duskblade', 'Duskblade', ['melee', 'ranged'], '{0}% more damage for every 10 Dread you carry.', [2, 3], [3, 4], [4, 5]),
  PW('p_dawnblade', 'Dawnblade', ['melee', 'ranged', 'caster'], 'Your hits Expose Gloamspawn for 3 seconds, and you deal {0}% more damage to Exposed enemies.', [15, 22], [22, 30], [30, 40]),
  PW('p_firstblood', 'First Blood', ['melee', 'ranged', 'ring'], 'Your first hit on an enemy at full Life deals {0}% more damage.', [40, 60], [60, 85], [85, 120]),
  // Bows and crossbows.
  PW('p_splitdraw', 'Splitting Draw', ['bow'], 'Fully drawn shots split into three arrows, each dealing {0}% damage.', [55, 65], [65, 75], [75, 85]),
  PW('p_heartseeker', 'Heartseeker', ['bow', 'crossbow'], 'Shots that fly more than seven tiles before striking are critical hits and deal {0}% more damage.', [20, 30], [30, 45], [45, 60]),
  PW('p_patience', 'Hunter\'s Patience', ['bow'], 'Holding a full draw adds {0}% damage for each half second you hold it, up to three times.', [15, 20], [20, 27], [27, 35]),
  PW('p_repeater', 'Repeater', ['crossbow'], 'Kills reload your crossbow at once, and your next bolt deals {0}% more damage.', [40, 60], [60, 80], [80, 110]),
  // Staves and wands.
  PW('p_overflow', 'Overflow', ['staff', 'wand'], 'Bolts that kill fly on to the nearest other enemy with {0}% of their damage.', [60, 75], [75, 90], [90, 110]),
  PW('p_twinbolt', 'Twinned Bolts', ['staff', 'wand'], 'Every third bolt is joined by a second that seeks the nearest other enemy for {0}% damage.', [50, 65], [65, 80], [80, 100]),
  PW('p_willspark', 'Willspark', ['caster', 'offhand-tome', 'amulet'], 'Spell critical strikes restore {0} Will.', [3, 4], [5, 7], [8, 10]),
  PW('p_conflux', 'Conflux', ['staff'], 'Your staff bolts cycle through Fire, Frost and Storm, and deal {0}% more damage to enemies already suffering an ailment of another element.', [25, 35], [35, 50], [50, 65]),
  // Armour and off-hands.
  PW('p_embershell', 'Embershell', ['chest'], 'When one blow takes more than 15% of your Life, a shell absorbs the next {0}% of your maximum Life for 6 seconds (once every 12 seconds).', [15, 20], [20, 26], [26, 34]),
  PW('p_secondwind', 'Second Wind', ['chest', 'belt'], 'Falling below 30% Life restores {0}% of your Life and all your Stamina (once every 90 seconds).', [20, 25], [25, 32], [32, 40]),
  PW('p_bulldozer', 'Battering Stride', ['feet'], 'Rolling through an enemy staggers it and strikes it for {0}% weapon damage.', [40, 60], [60, 80], [80, 110]),
  PW('p_shadowstep', 'Shadowstep', ['feet', 'hands'], 'After a perfect dodge, your next attack within 2 seconds is a critical strike dealing {0}% more damage.', [30, 45], [45, 65], [65, 90]),
  PW('p_spiked', 'Spiked Guard', ['offhand-shield', 'chest'], 'Blocked attacks reflect {0}% of their damage to the attacker and make it Bleed.', [40, 60], [60, 85], [85, 120]),
  PW('p_lightward', 'Lightward', ['head', 'chest'], 'Enemies standing in your lantern\'s light deal {0}% less damage to you.', [10, 14], [14, 18], [18, 24]),
  PW('p_nighteye', 'Night-eyes', ['head'], 'In darkness: +{0}% critical strike chance, and you see hidden foes and phantoms for what they are.', [4, 6], [6, 9], [9, 12]),
  PW('p_embergrasp', 'Ember Grasp', ['hands'], 'Melee hits feed your lantern {0} fuel; above 90 fuel they also deal bonus Fire damage.', [0.4, 0.6], [0.6, 0.8], [0.8, 1]),
  PW('p_quickdraught', 'Quickdraught', ['hands', 'belt'], 'Drinking from the Ember Flask Hastes you for {0} seconds and cures Burning, Poison, Bleeding and Withering.', [4, 5], [5, 6], [6, 8]),
  PW('p_bombardier', 'Bombardier', ['belt', 'hands'], 'Your bombs burst {0}% wider and leave their ground effects twice as long.', [25, 35], [35, 50], [50, 65]),
  PW('p_mirror', 'Mirrored Ward', ['offhand-shield'], 'Perfect blocks stun melee attackers for {0} seconds and send projectiles back with double damage.', [0.8, 1], [1, 1.3], [1.3, 1.6]),
  PW('p_echotome', 'Echoing Tome', ['offhand-tome', 'amulet'], 'Your abilities have a {0}% chance not to go on cooldown.', [12, 16], [16, 22], [22, 28]),
  // Jewellery.
  PW('p_bloodbond', 'Bloodbond', ['ring'], 'Each kill grants 6% more damage for {0} seconds, stacking five times.', [5, 6], [6, 8], [8, 10]),
  PW('p_spite', 'Spiteful Spark', ['ring', 'amulet'], 'Enemies that strike you are lashed by sparks for {0} Storm damage.', [6, 10], [14, 22], [26, 40]),
  PW('p_kindled', 'Kindled Heart', ['amulet', 'ring', 'offhand-torch'], 'You heal for {0}% of the damage your Burning deals.', [20, 30], [30, 40], [40, 55]),
  PW('p_coldiron', 'Cold Iron', ['ring', 'amulet'], 'Your hits Weaken Gloamspawn and the undead, and they deal {0}% less damage to you.', [8, 12], [12, 16], [16, 22]),
  PW('p_dreadanchor', 'Dread Anchor', ['amulet'], 'Dread no longer weakens you; instead each threshold of Dread grants +{0}% critical strike chance.', [2, 3], [3, 4], [4, 5]),
  // Lanterns.
  PW('p_searing', 'Searing Light', ['lantern'], 'Enemies inside your lit lantern\'s light take {0} Radiance damage a second.', [2, 4], [6, 10], [12, 18]),
  PW('p_vigilflame', 'Vigil Flame', ['lantern'], 'Your Flare heals you for {0}% of your maximum Life for each enemy it strikes (up to five).', [3, 4], [4, 5], [5, 7]),
];

/** A Power affix: three tiers unlocking at item levels 1, 14 and 28. */
function PW(id: string, name: string, tags: string[], text: string, ...vals: [number, number][]): AffixDef {
  return {
    id, kind: 'suffix', group: 'power', tags, weight: 1, stats: [], effect: id, power: true, text, names: [name],
    tiers: vals.map((v, i) => ({ ilvl: [1, 14, 28][i], vals: [v] })),
  };
}

export const POWERS: AffixDef[] = AFFIXES.filter((a) => a.power);

export const AFFIX_BY_ID: Record<string, AffixDef> = {};
for (const a of AFFIXES) AFFIX_BY_ID[a.id] = a;
