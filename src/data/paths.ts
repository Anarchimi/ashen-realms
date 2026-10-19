import { StatMod } from '../sim/stats';

/**
 * Paths: eight disciplines, each with four active abilities and four passives
 * across three tiers. Tier 2 needs 3 points in the path, tier 3 needs 6.
 */
export interface TalentDef {
  id: string;
  path: string;
  name: string;
  kind: 'active' | 'passive';
  tier: 1 | 2 | 3;
  maxRank: number;
  /** Per-rank descriptions (index 0 = rank 1). */
  ranks: string[];
  desc: string;
  /** Active: resource and cooldown. */
  resource?: 'will' | 'stamina' | 'life';
  cost?: number;
  cooldown?: number;
  /** Passive stat mods per rank. */
  mods?: StatMod[];
  /** Passive behaviour flag id (effects) — value = rank. */
  fx?: string;
  /** Weapon/gear requirement text. */
  needs?: string;
  glyph: string;
}

export interface PathDef {
  id: string;
  name: string;
  color: string;
  desc: string;
}

export const PATHS: PathDef[] = [
  { id: 'blade', name: 'Blade', color: '#c8c0b0', desc: 'Swords, daggers and axes. Speed, bleeding, and the killing stroke.' },
  { id: 'bulwark', name: 'Bulwark', color: '#a89070', desc: 'Shields, maces and heavy armour. Endure, control, and break your enemies.' },
  { id: 'hunt', name: 'Hunt', color: '#8ab070', desc: 'Bows, traps and beast-lore. Patience, distance, precision.' },
  { id: 'pyre', name: 'Pyre', color: '#ff8a3c', desc: 'Fire and sunlight, the old magic of the Dominion. It burns the Gloam — and everything else.' },
  { id: 'rime', name: 'Rime', color: '#8fd0ff', desc: 'Frost and control. Slow them, freeze them, shatter them.' },
  { id: 'tempest', name: 'Tempest', color: '#b8a8ff', desc: 'Storm magic. Fast, chaotic, devastating in the rain.' },
  { id: 'gloam', name: 'Gloam', color: '#b050e0', desc: 'Shadow-craft. Drain, veil, and command the dark. The Hearthward do not approve.' },
  { id: 'thorn', name: 'Thorn', color: '#7ab050', desc: 'The Thornkin\'s green magic: venom, roots, regrowth.' },
];

const A = (t: Omit<TalentDef, 'kind'>): TalentDef => ({ kind: 'active', ...t });
const P = (t: Omit<TalentDef, 'kind'>): TalentDef => ({ kind: 'passive', ...t });

export const TALENTS: TalentDef[] = [
  // ---------------------------------------------------------------- BLADE
  A({ id: 'blade_whirl', path: 'blade', name: 'Whirling Edge', tier: 1, maxRank: 3, resource: 'stamina', cost: 20, cooldown: 6, glyph: 'spin',
    desc: 'Spin, striking every enemy around you with your weapon.', ranks: ['130% weapon damage around you.', 'Spin twice.', 'Spins open Bleeding wounds.'] }),
  A({ id: 'blade_lunge', path: 'blade', name: 'Shadowstep Lunge', tier: 1, maxRank: 3, resource: 'stamina', cost: 16, cooldown: 7, glyph: 'dash',
    desc: 'Dash through enemies, cutting each one. You cannot be hit while dashing.', ranks: ['120% weapon damage to each enemy passed.', 'Kills reset the cooldown.', 'Leaves a line of Bleeding.'] }),
  A({ id: 'blade_flurry', path: 'blade', name: 'Flurry', tier: 2, maxRank: 3, resource: 'stamina', cost: 24, cooldown: 9, glyph: 'flurry',
    desc: 'A storm of quick strikes in front of you.', ranks: ['5 strikes of 60% weapon damage.', '7 strikes.', 'The final strike is a guaranteed critical.'] }),
  A({ id: 'blade_execute', path: 'blade', name: 'Executioner\'s Mark', tier: 3, maxRank: 1, resource: 'stamina', cost: 15, cooldown: 18, glyph: 'skull',
    desc: 'Mark the enemy under your cursor. Your next hit on it deals triple damage and kills it outright below 20% Life.', ranks: ['Mark for 5 seconds.'] }),
  P({ id: 'blade_duelist', path: 'blade', name: 'Duelist', tier: 1, maxRank: 3, glyph: 'parry', fx: 'duelist',
    desc: 'Your parry window is wider and your ripostes hit harder.', ranks: ['+30% parry window, ripostes +25% damage.', '+60% window, +50% damage.', '+90% window, +75% damage.'] }),
  P({ id: 'blade_cruel', path: 'blade', name: 'Cruel Edges', tier: 1, maxRank: 2, glyph: 'blood', fx: 'cruel', mods: [{ stat: 'statusChance', value: 15 }],
    desc: 'Your critical strikes always cause Bleeding, and your Bleeding hurts more.', ranks: ['Crits bleed. +15% ailment chance.', 'Bleeding deals +40% damage.'] }),
  P({ id: 'blade_dance', path: 'blade', name: 'Blade Dance', tier: 2, maxRank: 1, glyph: 'dance', fx: 'bladedance',
    desc: 'Consecutive melee hits within 2 seconds grant +4% attack speed each, up to 8 times.', ranks: ['Stacking attack speed.'] }),
  P({ id: 'blade_afterimage', path: 'blade', name: 'Afterimage', tier: 3, maxRank: 1, glyph: 'ghost', fx: 'afterimage',
    desc: 'A perfect dodge leaves an afterimage that strikes everything near it for 150% weapon damage.', ranks: ['Perfect dodges strike back.'] }),
  // ---------------------------------------------------------------- BULWARK
  A({ id: 'bul_bash', path: 'bulwark', name: 'Shield Bash', tier: 1, maxRank: 3, resource: 'stamina', cost: 14, cooldown: 6, glyph: 'shield',
    desc: 'Bash the enemies in front of you, stunning them. Much weaker without a shield.', ranks: ['Stun 1.2s, 80% weapon damage.', 'Stun 1.8s.', 'Knocks foes back hard and breaks a raised shield outright.'] }),
  A({ id: 'bul_cry', path: 'bulwark', name: 'Rallying Cry', tier: 1, maxRank: 2, resource: 'stamina', cost: 18, cooldown: 16, glyph: 'cry',
    desc: 'A battle-shout: become Fortified and draw nearby enemies to you.', ranks: ['Fortified for 6s, taunts enemies.', 'Also heals 15% Life over 6s.'] }),
  A({ id: 'bul_quake', path: 'bulwark', name: 'Earthsplitter', tier: 2, maxRank: 3, resource: 'stamina', cost: 28, cooldown: 10, glyph: 'quake',
    desc: 'Slam the ground, sending a shockwave forward that staggers everything it touches.', ranks: ['160% weapon damage cone.', '220% damage.', 'Leaves the ground cracked, slowing enemies.'] }),
  A({ id: 'bul_bastion', path: 'bulwark', name: 'Bastion', tier: 3, maxRank: 1, resource: 'stamina', cost: 22, cooldown: 25, glyph: 'tower',
    desc: 'For 4 seconds you cannot be staggered, take 60% less damage, and reflect projectiles.', ranks: ['Become a wall.'] }),
  P({ id: 'bul_guard', path: 'bulwark', name: 'Iron Guard', tier: 1, maxRank: 3, glyph: 'shield', fx: 'ironguard', mods: [{ stat: 'blockPct', value: 5 }, { stat: 'blockStaminaPct', value: 10 }],
    desc: 'A blow on your shield is a blow returned: blocked attackers are shoved back and lose their footing.', ranks: ['+5% block, -10% block stamina; blocked attackers are shoved and lose 20 poise.', '+10%, -20%; they are also Weakened for 3 seconds.', '+15%, -30%; every block gives you back 6 stamina.'] }),
  P({ id: 'bul_plate', path: 'bulwark', name: 'Plate-born', tier: 1, maxRank: 2, glyph: 'plate', fx: 'plateborn', mods: [{ stat: 'armorPct', value: 10 }],
    desc: 'You roll in plate as if it were wool, and through your enemies like a ram.', ranks: ['+10% armour; heavy armour no longer makes rolling costly.', '+20% armour; your rolls shove aside and stagger the enemies you pass through.'] }),
  P({ id: 'bul_retort', path: 'bulwark', name: 'Retort', tier: 2, maxRank: 1, glyph: 'counter', fx: 'retort',
    desc: 'Blocking an attack has a 35% chance to bash the attacker for 100% weapon damage.', ranks: ['Counter-bash.'] }),
  P({ id: 'bul_unyielding', path: 'bulwark', name: 'Unyielding', tier: 3, maxRank: 1, glyph: 'heart', fx: 'unyielding',
    desc: 'Below 30% Life you take 30% less damage and cannot be staggered.', ranks: ['Stand fast.'] }),
  // ---------------------------------------------------------------- HUNT
  A({ id: 'hunt_volley', path: 'hunt', name: 'Volley', tier: 1, maxRank: 3, resource: 'stamina', cost: 16, cooldown: 6, glyph: 'arrows', needs: 'bow or crossbow (throws knives otherwise)',
    desc: 'Loose a fan of arrows.', ranks: ['5 arrows of 60% damage.', '7 arrows.', 'Arrows pierce one enemy.'] }),
  A({ id: 'hunt_trap', path: 'hunt', name: 'Snare Trap', tier: 1, maxRank: 2, resource: 'stamina', cost: 10, cooldown: 7, glyph: 'trap',
    desc: 'Throw a snare to the cursor. The first enemy to step on it is rooted and bleeds.', ranks: ['Root 2.5s.', 'Root 4s; the snare explodes into caltrops.'] }),
  A({ id: 'hunt_mark', path: 'hunt', name: 'Hunter\'s Mark', tier: 2, maxRank: 1, resource: 'stamina', cost: 8, cooldown: 12, glyph: 'eye',
    desc: 'Mark the enemy under your cursor: it takes 25% more damage for 8 seconds. Killing it restores stamina.', ranks: ['Mark prey.'] }),
  A({ id: 'hunt_rain', path: 'hunt', name: 'Arrow Rain', tier: 3, maxRank: 1, resource: 'stamina', cost: 30, cooldown: 18, glyph: 'rain',
    desc: 'Arrows fall on the area at your cursor for 3 seconds.', ranks: ['Area denial.'] }),
  P({ id: 'hunt_draw', path: 'hunt', name: 'Steady Draw', tier: 1, maxRank: 3, glyph: 'bow', fx: 'steadydraw', mods: [{ stat: 'projSpeedPct', value: 8 }],
    desc: 'You draw faster and your arrows fly truer.', ranks: ['Draw 15% faster.', 'Draw 30% faster.', 'Full draws pierce.'] }),
  P({ id: 'hunt_beast', path: 'hunt', name: 'Quarry', tier: 1, maxRank: 2, glyph: 'paw', fx: 'quarry', mods: [{ stat: 'stealth', value: 10 }, { stat: 'dmgVsBeast', value: 15 }, { stat: 'harvestPct', value: 10 }],
    desc: 'You hunt what has not seen you: your Ambushes strike harder, and you are slower to be noticed.', ranks: ['Ambushes deal 25% more; 10% harder to notice; +15% damage to beasts.', 'Ambushes 50% more; 20% harder to notice; +30% to beasts.'] }),
  P({ id: 'hunt_kite', path: 'hunt', name: 'Hit and Run', tier: 2, maxRank: 1, glyph: 'run', fx: 'kite',
    desc: 'After dodging, gain 30% movement speed and your next shot deals 50% more damage.', ranks: ['Keep moving.'] }),
  P({ id: 'hunt_deadeye', path: 'hunt', name: 'Deadeye', tier: 3, maxRank: 1, glyph: 'cross', fx: 'deadeye',
    desc: 'Fully drawn shots against unaware enemies are always critical and deal double damage.', ranks: ['One shot.'] }),
  // ---------------------------------------------------------------- PYRE
  A({ id: 'pyre_bolt', path: 'pyre', name: 'Ember Bolt', tier: 1, maxRank: 3, resource: 'will', cost: 10, cooldown: 1.2, glyph: 'flame',
    desc: 'Hurl a bolt of fire that sets enemies alight.', ranks: ['Fire bolt.', 'Splits into embers on impact.', 'Explodes on impact.'] }),
  A({ id: 'pyre_nova', path: 'pyre', name: 'Flame Ring', tier: 1, maxRank: 2, resource: 'will', cost: 18, cooldown: 8, glyph: 'ring',
    desc: 'A ring of fire bursts from you, igniting enemies and the ground.', ranks: ['Fire burst around you.', 'Leaves burning ground and knocks back.'] }),
  A({ id: 'pyre_brand', path: 'pyre', name: 'Sunbrand', tier: 2, maxRank: 2, resource: 'will', cost: 15, cooldown: 15, glyph: 'sun',
    desc: 'Your weapon blazes with sunlight for 10 seconds, adding Radiance damage to every hit.', ranks: ['+Radiance damage.', 'Hits also Expose Gloamspawn.'] }),
  A({ id: 'pyre_pillar', path: 'pyre', name: 'Pillar of Dawn', tier: 3, maxRank: 1, resource: 'will', cost: 34, cooldown: 20, glyph: 'pillar',
    desc: 'Call a column of true sunlight down at your cursor. It deals massive Radiance damage and leaves the area lit for 8 seconds.', ranks: ['Let there be light.'] }),
  P({ id: 'pyre_kindling', path: 'pyre', name: 'Kindling', tier: 1, maxRank: 3, glyph: 'flame', mods: [{ stat: 'dmg_fire', value: 10 }], fx: 'kindling',
    desc: 'Your fire burns longer and hotter.', ranks: ['+10% fire damage, Burning lasts 25% longer.', '+20%, 50% longer.', '+30%, 75% longer.'] }),
  P({ id: 'pyre_lanternheart', path: 'pyre', name: 'Lanternheart', tier: 1, maxRank: 2, glyph: 'lantern', fx: 'lanternheart', mods: [{ stat: 'lightRadius', value: 1 }, { stat: 'fuelEff', value: 15 }],
    desc: 'Your lantern is your focus: while it burns, your spells come cheaper, and your Flare sets the enemies it strikes alight.', ranks: ['+1 light radius, -15% fuel use; spells cost 10% less Will while your lantern is lit.', '+2, -30%; spells 20% cheaper, and your Flare ignites what it strikes.'] }),
  P({ id: 'pyre_phoenix', path: 'pyre', name: 'Phoenix Ash', tier: 2, maxRank: 1, glyph: 'burst', fx: 'phoenix',
    desc: 'Enemies that die while Burning explode in embers.', ranks: ['Chain fires.'] }),
  P({ id: 'pyre_living', path: 'pyre', name: 'Living Flame', tier: 3, maxRank: 1, glyph: 'sun', fx: 'livingflame',
    desc: 'While your lantern is lit: +15% fire and radiance damage, and fire spells have a 10% chance to cost no Will.', ranks: ['Carry the sun.'] }),
  // ---------------------------------------------------------------- RIME
  A({ id: 'rime_shard', path: 'rime', name: 'Ice Shards', tier: 1, maxRank: 3, resource: 'will', cost: 8, cooldown: 0.9, glyph: 'shard',
    desc: 'Three shards of ice in a fan. They Chill.', ranks: ['3 shards.', '5 shards.', 'Shards shatter on Frozen enemies for extra damage.'] }),
  A({ id: 'rime_nova', path: 'rime', name: 'Frost Nova', tier: 1, maxRank: 2, resource: 'will', cost: 18, cooldown: 10, glyph: 'snow',
    desc: 'A burst of cold around you, heavily chilling everything and turning water to ice.', ranks: ['Nova.', 'Instantly freezes Wet or Chilled enemies.'] }),
  A({ id: 'rime_wall', path: 'rime', name: 'Glacier Wall', tier: 2, maxRank: 1, resource: 'will', cost: 20, cooldown: 14, glyph: 'wall',
    desc: 'Raise a wall of ice at your cursor for 8 seconds.', ranks: ['Hold the line.'] }),
  A({ id: 'rime_tomb', path: 'rime', name: 'Frozen Tomb', tier: 3, maxRank: 1, resource: 'will', cost: 28, cooldown: 18, glyph: 'tomb',
    desc: 'Encase the enemy at your cursor in ice for 3 seconds. When it breaks, it shatters for heavy damage.', ranks: ['Entomb.'] }),
  P({ id: 'rime_bite', path: 'rime', name: 'Biting Cold', tier: 1, maxRank: 3, glyph: 'snow', mods: [{ stat: 'dmg_frost', value: 10 }], fx: 'bitingcold',
    desc: 'Chilled enemies deal less damage.', ranks: ['+10% frost damage, Chilled foes deal 5% less damage per stack.', '+20%.', '+30%.'] }),
  P({ id: 'rime_shatterpoint', path: 'rime', name: 'Shatterpoint', tier: 1, maxRank: 2, glyph: 'shard', fx: 'shatter', mods: [],
    desc: 'Frozen enemies take more damage from you, and shatter when they die, hurting everything near them.', ranks: ['+25% damage to Frozen enemies; they shatter for 15% of their Life.', '+50%.'] }),
  P({ id: 'rime_mantle', path: 'rime', name: 'Rime Mantle', tier: 2, maxRank: 1, glyph: 'armor', fx: 'rimemantle', mods: [{ stat: 'res_frost', value: 20 }, { stat: 'coldResist', value: 50 }],
    desc: 'Melee attackers are Chilled. +20% frost resistance, cold barely touches you.', ranks: ['Cold skin.'] }),
  P({ id: 'rime_winter', path: 'rime', name: 'Long Winter', tier: 3, maxRank: 1, glyph: 'snow', mods: [{ stat: 'statusDurPct', value: 60 }],
    desc: 'Your ailments last much longer.', ranks: ['+60% ailment duration.'] }),
  // ---------------------------------------------------------------- TEMPEST
  A({ id: 'storm_spark', path: 'tempest', name: 'Spark', tier: 1, maxRank: 3, resource: 'will', cost: 7, cooldown: 0.8, glyph: 'spark',
    desc: 'Release erratic sparks that seek nearby enemies.', ranks: ['3 sparks.', '4 sparks.', '5 sparks; they Shock.'] }),
  A({ id: 'storm_chain', path: 'tempest', name: 'Chain Lightning', tier: 1, maxRank: 3, resource: 'will', cost: 15, cooldown: 4, glyph: 'bolt',
    desc: 'Lightning leaps from the enemy under your cursor to others nearby.', ranks: ['4 jumps.', '6 jumps.', '8 jumps; Wet targets take double.'] }),
  A({ id: 'storm_step', path: 'tempest', name: 'Thunderstep', tier: 2, maxRank: 1, resource: 'will', cost: 14, cooldown: 7, glyph: 'step',
    desc: 'Become lightning and reappear at your cursor, shocking enemies at both ends.', ranks: ['Blink.'] }),
  A({ id: 'storm_call', path: 'tempest', name: 'Call the Storm', tier: 3, maxRank: 1, resource: 'will', cost: 34, cooldown: 25, glyph: 'cloud',
    desc: 'For 8 seconds, lightning strikes enemies around you.', ranks: ['The sky answers.'] }),
  P({ id: 'storm_conduct', path: 'tempest', name: 'Conductivity', tier: 1, maxRank: 2, glyph: 'drop', fx: 'conduct', mods: [{ stat: 'dmg_storm', value: 10 }],
    desc: 'Storm damage against Wet enemies is greatly increased.', ranks: ['+25% vs Wet.', '+50% vs Wet.'] }),
  P({ id: 'storm_overload', path: 'tempest', name: 'Overload', tier: 1, maxRank: 3, glyph: 'bolt', fx: 'overload', mods: [{ stat: 'dmg_storm', value: 8 }],
    desc: 'Storm damage that strikes an enemy carrying three Shocks bursts the charge: part of the blow arcs to enemies nearby, and the Shocks clear.', ranks: ['+8% storm damage; 50% of the blow arcs to up to three enemies.', '+16%; 75%.', '+24%; 100%.'] }),
  P({ id: 'storm_static', path: 'tempest', name: 'Static Charge', tier: 2, maxRank: 1, glyph: 'run', fx: 'static',
    desc: 'After moving for 3 seconds, your next spell deals 50% more damage.', ranks: ['Build charge.'] }),
  P({ id: 'storm_rod', path: 'tempest', name: 'Lightning Rod', tier: 3, maxRank: 1, glyph: 'cloud', fx: 'lightningrod',
    desc: 'Storm lightning strikes your enemies instead of you, and you deal 30% more damage in rain or storm.', ranks: ['Ride the storm.'] }),
  // ---------------------------------------------------------------- GLOAM
  A({ id: 'gloam_drain', path: 'gloam', name: 'Drain', tier: 1, maxRank: 3, resource: 'will', cost: 9, cooldown: 1, glyph: 'drain',
    desc: 'A bolt of hungry dark. Heals you for part of the damage.', ranks: ['Heals 30% of damage.', 'Heals 45%.', 'Withers the target.'] }),
  A({ id: 'gloam_veil', path: 'gloam', name: 'Shadow Veil', tier: 1, maxRank: 2, resource: 'will', cost: 14, cooldown: 16, glyph: 'veil',
    desc: 'Wrap yourself in shadow for 6 seconds: enemies not right beside you lose track of you, and your first attack from the veil is a critical strike.', ranks: ['Veil.', 'Veil lasts 10s and makes you faster.'] }),
  A({ id: 'gloam_shades', path: 'gloam', name: 'Call Shades', tier: 2, maxRank: 2, resource: 'life', cost: 10, cooldown: 20, glyph: 'shade',
    desc: 'Pay 10% of your Life to call shades that fight for you for 15 seconds.', ranks: ['2 shades.', '3 shades.'] }),
  A({ id: 'gloam_eclipse', path: 'gloam', name: 'Eclipse', tier: 3, maxRank: 1, resource: 'will', cost: 28, cooldown: 22, glyph: 'eclipse',
    desc: 'Smother the area at your cursor in absolute dark for 6 seconds: enemies inside are terrified and wither.', ranks: ['Night falls.'] }),
  P({ id: 'gloam_hunger', path: 'gloam', name: 'Hunger', tier: 1, maxRank: 3, glyph: 'drain', mods: [{ stat: 'lifeSteal', value: 1.5 }, { stat: 'dmg_gloam', value: 10 }],
    desc: 'You feed on what you hurt, twice as greedily in darkness.', ranks: ['+1.5% life leech (3% in darkness), +10% gloam damage.', '+3% (6%), +20%.', '+4.5% (9%), +30%.'] }),
  P({ id: 'gloam_embrace', path: 'gloam', name: 'Embrace Dread', tier: 1, maxRank: 2, glyph: 'eye', fx: 'embracedread',
    desc: 'Dread no longer weakens you. Instead, you deal up to 30% more damage the higher it climbs.', ranks: ['Fear is fuel (up to +15%).', 'Up to +30%.'] }),
  P({ id: 'gloam_nightborn', path: 'gloam', name: 'Nightborn', tier: 2, maxRank: 1, glyph: 'moon', fx: 'nightborn',
    desc: 'In darkness: +20% movement speed and stealth, and Dread rises 30% slower.', ranks: ['Child of the dark.'] }),
  P({ id: 'gloam_pact', path: 'gloam', name: 'Pact of Shadows', tier: 3, maxRank: 1, glyph: 'skull', fx: 'pact',
    desc: 'When you would die with 50 or more Dread, the dark takes your Dread instead and leaves you standing (once per 2 minutes).', ranks: ['Not yet.'] }),
  // ---------------------------------------------------------------- THORN
  A({ id: 'thorn_spray', path: 'thorn', name: 'Thorn Spray', tier: 1, maxRank: 3, resource: 'will', cost: 8, cooldown: 1, glyph: 'thorn',
    desc: 'Spray thorns in a cone. They cause Bleeding and Poison.', ranks: ['5 thorns.', '7 thorns.', 'Thorns pierce.'] }),
  A({ id: 'thorn_roots', path: 'thorn', name: 'Entangle', tier: 1, maxRank: 2, resource: 'will', cost: 16, cooldown: 9, glyph: 'roots',
    desc: 'Roots erupt at your cursor, holding enemies in place and poisoning them.', ranks: ['Root for 2.5s.', 'Roots last longer and spread.'] }),
  A({ id: 'thorn_regrowth', path: 'thorn', name: 'Regrowth', tier: 2, maxRank: 2, resource: 'will', cost: 20, cooldown: 18, glyph: 'leaf',
    desc: 'Heal over 6 seconds and purge poison.', ranks: ['Heal 30% Life.', 'Heal 45% Life.'] }),
  A({ id: 'thorn_hide', path: 'thorn', name: 'Thornhide', tier: 3, maxRank: 1, resource: 'will', cost: 28, cooldown: 25, glyph: 'bark',
    desc: 'For 10 seconds: double armour, reflect half of melee damage, and your attacks poison.', ranks: ['Become the bramble.'] }),
  P({ id: 'thorn_virulence', path: 'thorn', name: 'Virulence', tier: 1, maxRank: 3, glyph: 'venom', fx: 'virulence', mods: [{ stat: 'dmg_venom', value: 15 }, { stat: 'statusChance', value: 8 }],
    desc: 'Your poison leaps from the dying to the living.', ranks: ['+15% venom damage; a Poisoned enemy that dies passes its poison to the nearest foe.', '+30%; to two foes.', '+45%; to three.'] }),
  P({ id: 'thorn_bark', path: 'thorn', name: 'Barkskin', tier: 1, maxRank: 2, glyph: 'bark', fx: 'barkskin', mods: [{ stat: 'lifeRegen', value: 1 }],
    desc: 'Every blow you take grows a layer of bark, until four seconds pass unhurt.', ranks: ['Each layer: 5% less damage taken, up to 4 layers; +1 life regeneration.', 'Up to 6 layers; +2 life regeneration.'] }),
  P({ id: 'thorn_bloom', path: 'thorn', name: 'Corpse Bloom', tier: 2, maxRank: 1, glyph: 'flower', fx: 'corpsebloom',
    desc: 'Poisoned enemies that die leave a healing bloom.', ranks: ['Life from death.'] }),
  P({ id: 'thorn_heart', path: 'thorn', name: 'Heart of the Forest', tier: 3, maxRank: 1, glyph: 'tree', fx: 'forestheart',
    desc: 'Among trees: +25% damage and doubled life regeneration.', ranks: ['The forest fights with you.'] }),
];

export const TALENT_BY_ID: Record<string, TalentDef> = {};
for (const t of TALENTS) TALENT_BY_ID[t.id] = t;

export function pathPoints(talents: Record<string, number>, path: string): number {
  let n = 0;
  for (const [id, r] of Object.entries(talents)) if (TALENT_BY_ID[id]?.path === path) n += r;
  return n;
}

export const TIER_REQ = [0, 0, 3, 6];
