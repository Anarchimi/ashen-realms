import { StatMod } from '../sim/stats';

/**
 * Relics: hand-designed legendary items. They drop Dormant and reveal their
 * power and true name once their trial is complete.
 * Trial kinds are deed counters tracked on items (see sim/resonance.ts).
 */
export interface RelicDef {
  id: string;
  name: string;
  base: string;
  minIlvl: number;
  mods: StatMod[];
  /** Effect id handled in sim/effects.ts. */
  power: string;
  powerText: string;
  trial: { deed: string; goal: number; text: string };
  lore: string;
  /** Can only drop from this source tag (e.g. a boss). */
  source?: string;
}

export const RELICS: RelicDef[] = [
  {
    id: 'lantern_eater', name: 'The Lantern-Eater', base: 'greataxe', minIlvl: 8,
    mods: [{ stat: 'dmgPct', value: 20 }, { stat: 'life', value: 25 }],
    power: 'lanterneater', powerText: '+35% damage while in darkness. Kills while your lantern is unlit restore 6 fuel.',
    trial: { deed: 'kill_dark', goal: 40, text: 'Slay 40 foes in darkness.' },
    lore: 'Forged by a Hearthward deserter who swore she would never need the light again. She was right, briefly.',
  },
  {
    id: 'ashmother', name: 'Ashmother\'s Embrace', base: 'robe', minIlvl: 10,
    mods: [{ stat: 'res_fire', value: 30 }, { stat: 'dmg_fire', value: 25 }],
    power: 'ashmother', powerText: 'Burning cannot harm you; instead it restores 2% Life per second. While Burning you shed light.',
    trial: { deed: 'taken_fire', goal: 400, text: 'Endure 400 fire damage.' },
    lore: 'The Ashmother walked out of the Scorch with her children in her arms and her robe still alight. It never went out.',
  },
  {
    id: 'gravewarden', name: 'Gravewarden\'s Lamp', base: 'gravelamp', minIlvl: 12,
    mods: [{ stat: 'lightRadius', value: 1 }, { stat: 'dmgVsUndead', value: 25 }],
    power: 'gravewarden', powerText: 'Enemies slain within your light rise as Shades that fight for you for 12 seconds (up to 3).',
    trial: { deed: 'kill_undead', goal: 50, text: 'Lay 50 undead to rest.' },
    lore: 'The barrow-wardens carried these to keep the dead company. The dead, it turns out, were grateful.',
  },
  {
    id: 'thornheart', name: 'Thornheart', base: 'amulet', minIlvl: 6,
    mods: [{ stat: 'thorns', value: 8 }, { stat: 'armor', value: 20 }],
    power: 'thornheart', powerText: 'Reflects 40% of melee damage you take back at the attacker and makes them Bleed.',
    trial: { deed: 'taken_melee', goal: 1000, text: 'Take 1000 melee damage.' },
    lore: 'A Thornkin heart-seed, grown around a broken arrowhead.',
  },
  {
    id: 'duskwalker', name: 'Duskwalker Treads', base: 'boots', minIlvl: 8,
    mods: [{ stat: 'moveSpeedPct', value: 8 }, { stat: 'stealth', value: 15 }],
    power: 'duskwalker', powerText: 'In darkness: +25% movement speed and +40% dodge distance.',
    trial: { deed: 'dodge', goal: 150, text: 'Dodge-roll 150 times.' },
    lore: 'Choir runners wear them on errands between the hearths. Nobody hears them coming. Nobody hears them leave.',
  },
  {
    id: 'hearthkeeper', name: 'Hearthkeeper\'s Bulwark', base: 'tower', minIlvl: 10,
    mods: [{ stat: 'blockPct', value: 6 }, { stat: 'res_gloam', value: 20 }],
    power: 'hearthkeeper', powerText: 'Perfect blocks release a wave of radiance that burns and staggers nearby foes.',
    trial: { deed: 'parry', goal: 25, text: 'Perfectly block 25 attacks.' },
    lore: 'Carried at the gate of Emberhold through the Night of Nine Fires. The scorch marks are on the inside.',
  },
  {
    id: 'widow', name: 'Widow\'s Kiss', base: 'kris', minIlvl: 6,
    mods: [{ stat: 'add_venom_min', value: 3 }, { stat: 'add_venom_max', value: 7 }, { stat: 'statusChance', value: 30 }],
    power: 'widow', powerText: 'Your Poison has no stack limit. Poisoned enemies burst into a venom cloud when they die.',
    trial: { deed: 'poison', goal: 60, text: 'Poison 60 enemies.' },
    lore: 'She outlived three husbands and one empire.',
  },
  {
    id: 'stormfork', name: 'Stormcaller\'s Fork', base: 'spear', minIlvl: 10,
    mods: [{ stat: 'add_storm_min', value: 2 }, { stat: 'add_storm_max', value: 18 }, { stat: 'dmg_storm', value: 30 }],
    power: 'stormfork', powerText: 'Every third hit calls lightning down on the target. Wet enemies take 50% more Storm damage.',
    trial: { deed: 'dmg_storm', goal: 2500, text: 'Deal 2500 Storm damage.' },
    lore: 'Pulled from the ribs of a fisherman who stood on the saltflats in a thunderstorm to prove a point.',
  },
  {
    id: 'rimeheart', name: 'Rimeheart', base: 'coldring', minIlvl: 8,
    mods: [{ stat: 'dmg_frost', value: 30 }, { stat: 'res_frost', value: 20 }],
    power: 'rimeheart', powerText: 'Chill freezes after 3 stacks instead of 5. Frozen enemies shatter on death, dealing 25% of their Life to those nearby.',
    trial: { deed: 'freeze', goal: 30, text: 'Freeze 30 enemies.' },
    lore: 'A ring of ice that does not melt, found on a finger that did not thaw.',
  },
  {
    id: 'cinderwake', name: 'The Cinderwake', base: 'greatsword', minIlvl: 12,
    mods: [{ stat: 'add_fire_min', value: 6 }, { stat: 'add_fire_max', value: 14 }, { stat: 'res_fire', value: 25 }],
    power: 'cinderwake', powerText: 'Your swings leave a trail of burning ground. You are unharmed by fire on the ground.',
    trial: { deed: 'burn', goal: 50, text: 'Set 50 enemies alight.' },
    lore: 'Its smith quenched it in the Scorch. The Scorch has not been the same since.',
  },
  {
    id: 'mothwing', name: 'Mothwing Cloak', base: 'tunic', minIlvl: 6,
    mods: [{ stat: 'dodgeCostPct', value: 15 }, { stat: 'dreadResist', value: 15 }],
    power: 'mothwing', powerText: 'Your lit lantern no longer draws attention. Dread rises 50% slower.',
    trial: { deed: 'night_lit', goal: 30, text: 'Spend 30 minutes of night with your lantern lit.' },
    lore: 'Woven from the wings of moths that died at a single candle over a single winter.',
  },
  {
    id: 'gallowglass', name: 'Gallowglass', base: 'crossbow', minIlvl: 10,
    mods: [{ stat: 'dmg_physical', value: 40 }, { stat: 'critChance', value: 3 }],
    power: 'gallowglass', powerText: 'Bolts pierce every enemy in their path, gaining 25% damage for each one pierced.',
    trial: { deed: 'multipierce', goal: 10, text: 'Pierce three enemies with a single bolt, 10 times.' },
    lore: 'A mercenary\'s crossbow. The contract was for one man. The bolt did not read the contract.',
  },
  {
    id: 'dice', name: 'Knucklebone Dice', base: 'signet', minIlvl: 4,
    mods: [{ stat: 'lootRarity', value: 50 }, { stat: 'silverPct', value: 25 }],
    power: 'dice', powerText: 'Items you find are far rarer — but one in ten is Cursed.',
    trial: { deed: 'chests', goal: 30, text: 'Open 30 containers.' },
    lore: 'Carved from the knuckles of a gambler, who bet them.',
  },
  {
    id: 'embersworn', name: 'Embersworn Gauntlets', base: 'gauntlets', minIlvl: 10,
    mods: [{ stat: 'armor', value: 20 }, { stat: 'res_fire', value: 15 }],
    power: 'embersworn', powerText: 'Your attacks deal additional Fire damage equal to 12% of your current lantern fuel.',
    trial: { deed: 'dmg_fire', goal: 4000, text: 'Deal 4000 Fire damage.' },
    lore: 'Hearthward smiths wore these to tend the great fires. One of them was buried in them, still tending.',
  },
  {
    id: 'lambswool', name: 'Lamb\'s Wool Hood', base: 'hood', minIlvl: 4,
    mods: [{ stat: 'stealth', value: 20 }, { stat: 'dmgVsBeast', value: 30 }],
    power: 'lambswool', powerText: 'Beasts cannot detect you until you strike. +30% damage against beasts.',
    trial: { deed: 'kill_beast', goal: 50, text: 'Slay 50 beasts.' },
    lore: 'The shepherd who wore it walked among wolves for forty years. Then she got hungry.',
  },
  {
    id: 'wardenheart', name: 'Heart of the Hollow Warden', base: 'talisman', minIlvl: 6, source: 'boss:hollow_warden',
    mods: [{ stat: 'flarePct', value: 50 }, { stat: 'res_gloam', value: 20 }],
    power: 'wardenheart', powerText: 'Your Flare stuns every enemy it touches, and its cooldown is halved.',
    trial: { deed: 'flare', goal: 30, text: 'Use your Flare 30 times.' },
    lore: 'The lantern-heart of the First Reliquary\'s guardian. It still keeps watch.',
  },
  {
    id: 'lastcandle', name: 'The Last Candle', base: 'tinlantern', minIlvl: 3,
    mods: [{ stat: 'dreadResist', value: 20 }],
    power: 'lastcandle', powerText: 'Your lantern never runs out of fuel, but its light radius cannot exceed 3.5.',
    trial: { deed: 'lantern_empty', goal: 5, text: 'Let your lantern run dry 5 times.' },
    lore: 'Every hearth in the Realms was lit from another. This one was lit from the last.',
  },
  {
    id: 'shatterspine', name: 'Shatterspine', base: 'warhammer', minIlvl: 12,
    mods: [{ stat: 'dmg_physical', value: 50 }, { stat: 'poise', value: 10 }],
    power: 'shatterspine', powerText: 'Combo finishers split the ground in a fissure that strikes every enemy in front of you.',
    trial: { deed: 'stagger', goal: 60, text: 'Stagger 60 enemies.' },
    lore: 'Named for what it did to a giant. The giant was named for what it did to a village.',
  },
  {
    id: 'whisperthread', name: 'Whisperthread Wraps', base: 'wraps', minIlvl: 8,
    mods: [{ stat: 'spellPct', value: 40 }, { stat: 'castSpeedPct', value: 10 }],
    power: 'whisperthread', powerText: 'Your spells cost Life instead of Will.',
    trial: { deed: 'cast', goal: 200, text: 'Cast 200 spells.' },
    lore: 'The thread hums if you hold it to your ear. Sometimes it hums your name.',
  },
  {
    id: 'saltwife', name: 'Saltwife\'s Promise', base: 'locket', minIlvl: 6,
    mods: [{ stat: 'life', value: 30 }, { stat: 'res_frost', value: 15 }],
    power: 'saltwife', powerText: 'Once per day, a killing blow instead restores you to half Life.',
    trial: { deed: 'shrines', goal: 6, text: 'Pray at 6 different wayside shrines.' },
    lore: '"Come home," she said, and closed it on a lock of her hair. He did, eventually.',
  },
  {
    id: 'rookseye', name: 'Rook\'s Eye', base: 'longbow', minIlvl: 8,
    mods: [{ stat: 'critChance', value: 4 }, { stat: 'projSpeedPct', value: 30 }],
    power: 'rookseye', powerText: 'Fully drawn arrows Mark their target: Marked enemies take 25% more damage from all sources.',
    trial: { deed: 'fulldraw', goal: 50, text: 'Strike 50 enemies with fully drawn arrows.' },
    lore: 'The rook sees everything from the gallows-tree. It is patient. So is the bow.',
  },
  {
    id: 'splinter', name: 'Sunshard Splinter', base: 'wand', minIlvl: 10,
    mods: [{ stat: 'dmg_radiance', value: 40 }, { stat: 'castSpeedPct', value: 12 }],
    power: 'splinter', powerText: 'Your bolts become Radiance and pierce. They deal double damage to Gloamspawn.',
    trial: { deed: 'kill_gloam', goal: 40, text: 'Slay 40 Gloamspawn.' },
    lore: 'A sliver of the broken sun, set in a dead man\'s finger bone. Warm, always.',
  },
  // Pass 3: relics of the dark, the shield and the fallen sun.
  {
    id: 'quietkiss', name: 'Kiss of the Quiet', base: 'dagger', minIlvl: 8,
    mods: [{ stat: 'critChance', value: 4 }, { stat: 'stealth', value: 15 }],
    power: 'quietkiss', powerText: 'Your Ambushes are always critical strikes and leave the victim Terrified. A kill from ambush wraps you in shadow for 3 seconds.',
    trial: { deed: 'ambush', goal: 40, text: 'Strike 40 enemies who never saw you coming.' },
    lore: 'The Choir gives one to each of its quiet ones. They are never seen to use it, which is rather the point.',
  },
  {
    id: 'gatebreaker', name: 'Gatebreaker', base: 'warhammer', minIlvl: 10,
    mods: [{ stat: 'dmg_physical', value: 30 }, { stat: 'poise', value: 8 }],
    power: 'gatebreaker', powerText: 'Your blows wear a raised guard down three times as fast, and a guard you break leaves its bearer Sundered five times over: 60% less Armour for 6 seconds.',
    trial: { deed: 'guardbreak', goal: 20, text: 'Break 20 raised guards.' },
    lore: 'Hearthward sappers carried it to the Pale Court\'s doors. The doors are still there. The Court is not.',
  },
  {
    id: 'hollowlantern', name: 'The Hollow Lantern', base: 'hoodedlantern', minIlvl: 8,
    mods: [{ stat: 'dreadResist', value: 10 }, { stat: 'stealth', value: 10 }],
    power: 'hollowlantern', powerText: 'Umbral caches show themselves to you from 25 Dread, and open for you at that much.',
    trial: { deed: 'umbral', goal: 5, text: 'Open 5 Umbral caches.' },
    lore: 'Its glass was ground from a Gloam shard. It gives a light that only the frightened can see by.',
  },
  {
    id: 'terrorheart', name: 'Heart of the Terror', base: 'charm', minIlvl: 8, source: 'terror',
    mods: [{ stat: 'res_gloam', value: 20 }, { stat: 'life', value: 20 }],
    power: 'terrorheart', powerText: 'Terror no longer shortens your life, and every kill you make at Terror restores 6% of your Life and calms 5 Dread.',
    trial: { deed: 'terror_s', goal: 300, text: 'Endure 5 minutes at Terror.' },
    lore: 'It still beats, slowly, whenever the lights go out.',
  },
  {
    id: 'stariron', name: 'Star-iron Band', base: 'ring', minIlvl: 6, source: 'emberfall',
    mods: [{ stat: 'dmg_radiance', value: 25 }, { stat: 'res_fire', value: 15 }],
    power: 'stariron', powerText: 'Radiance damage you deal lays any enemy open: Exposed for 2 seconds.',
    trial: { deed: 'emberfall', goal: 3, text: 'Gather 3 fallen embers.' },
    lore: 'Hammered cold out of a sliver of the sun. It hums when the clouds part.',
  },
  {
    id: 'palecrown', name: 'The Pale Crown', base: 'circlet', minIlvl: 14,
    mods: [{ stat: 'res_gloam', value: 25 }, { stat: 'will', value: 25 }],
    power: 'palecrown', powerText: 'The undead mistake you for one of the Court: they will not attack until you strike.',
    trial: { deed: 'kill_undead', goal: 60, text: 'Lay 60 undead to rest.' },
    lore: 'Worn by a minor princess of the Dominion who refused to die properly.',
  },
];

export const RELIC_BY_ID: Record<string, RelicDef> = {};
for (const r of RELICS) RELIC_BY_ID[r.id] = r;
