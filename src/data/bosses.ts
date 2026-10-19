import { hex, rampOf } from '../gfx/color';
import { MATERIAL_RAMPS } from '../render/art/humanoid';
import { CREATURES, CREATURE_BY_ID, CreatureDef, meleeAtk as M, projAtk as P } from './creatures';
import { ENEMY_LOOKS } from './looks';

/**
 * Dungeon bosses: one for each kind of dungeon, each with a phase script.
 * Defs are registered into the creature tables when this module loads.
 */
export interface BossPhase {
  /** Life fraction at which the phase begins. */
  at: number;
  text: string;
  summon?: [string, number][];
  status?: string;
  /** Multiplier on attack speed via the 'hasted' status. */
  ward?: number;
}

export interface BossDef {
  creature: string;
  title: string;
  intro: string;
  phases: BossPhase[];
  /** Music/arena tint. */
  color: number;
}

const PANTS = rampOf('#1e1a18', '#2c2622', '#3a322c', '#4a4038');

Object.assign(ENEMY_LOOKS, {
  barrow_king: { skeleton: true, chest: 'plate', chestRamp: MATERIAL_RAMPS.iron, helm: 'crown', helmRamp: MATERIAL_RAMPS.gold, cloak: MATERIAL_RAMPS.crimson, legs: MATERIAL_RAMPS.bone, boots: MATERIAL_RAMPS.iron, eyeGlow: hex('#80ffb0') },
  warlord: { skin: 2, hair: 0, beard: true, broad: true, chest: 'plate', chestRamp: MATERIAL_RAMPS.blacksteel, helm: 'hornhelm', helmRamp: MATERIAL_RAMPS.blacksteel, cloak: MATERIAL_RAMPS.crimson, legs: PANTS },
  choirmaster: { skin: 4, hair: 5, hairStyle: 1, chest: 'robe', chestRamp: rampOf('#0c0810', '#160e1c', '#22142c', '#301c3e', '#402652'), helm: 'crown', helmRamp: rampOf('#2a1838', '#46285c', '#6a3e86', '#9050b0'), cloak: rampOf('#100818', '#1c0e2a', '#2a1440', '#3c1c58'), eyeGlow: hex('#ff90ff') },
  hierophant: { skin: 1, skinRamp: rampOf('#1a2420', '#2a3a32', '#3a5044', '#4c6656', '#5e7c68', '#709080'), hair: 4, hairStyle: 1, chest: 'robe', chestRamp: rampOf('#0e1a1c', '#182a2c', '#22403c', '#2e5650', '#3c6c64'), helm: 'crown', helmRamp: MATERIAL_RAMPS.gold, eyeGlow: hex('#a0fff0') },
  pale_lord: { skin: 1, skinRamp: MATERIAL_RAMPS.pale, chest: 'plate', chestRamp: MATERIAL_RAMPS.pale, helm: 'crown', helmRamp: MATERIAL_RAMPS.gold, cloak: MATERIAL_RAMPS.gold, legs: MATERIAL_RAMPS.pale, boots: MATERIAL_RAMPS.gold, eyeGlow: hex('#ffe0a0') },
  astronomer: { skin: 1, skinRamp: MATERIAL_RAMPS.pale, hair: 5, hairStyle: 2, beard: true, chest: 'robe', chestRamp: MATERIAL_RAMPS.azure, helm: 'circlet', helmRamp: MATERIAL_RAMPS.gold, cloak: MATERIAL_RAMPS.gold, eyeGlow: hex('#c8e0ff') },
  aurelian: { skin: 0, skinRamp: MATERIAL_RAMPS.gold, chest: 'plate', chestRamp: MATERIAL_RAMPS.sunsteel, helm: 'crown', helmRamp: MATERIAL_RAMPS.gold, cloak: MATERIAL_RAMPS.gold, legs: MATERIAL_RAMPS.sunsteel, boots: MATERIAL_RAMPS.gold, eyeGlow: hex('#ffffff'), broad: true },
});

const BOSSES_DEF: CreatureDef[] = [
  {
    id: 'barrow_king', name: 'The Barrow-King', sprite: 'barrow_king', family: 'undead', faction: 'undead', scale: 1.45, radius: 9, mass: 5, life: 520, armor: 24, speed: 66, poise: 160,
    behavior: 'brute', aggro: 'hostile', xp: 320, res: { venom: 90, frost: 40, radiance: -30 }, weapon: 'greatsword:iron:3', immune: ['poisoned', 'bleeding', 'feared'],
    attacks: [
      M({ id: 'cleave', windup: 0.55, dmg: 1.4, reach: 36, range: 34, arc: 2.6, telegraph: 'arc', knock: 220, poise: 50, name: 'Grave Cleave', chain: 2 }),
      M({ id: 'overhead', kind: 'aoe', range: 34, windup: 0.95, active: 0.1, recovery: 0.8, cooldown: 4, dmg: 2.1, radius: 40, telegraph: 'circle', knock: 300, poise: 80, weight: 0.8, name: 'Barrow Fall' }),
      { id: 'raise', kind: 'summon', range: 260, windup: 1.1, active: 0.1, recovery: 0.6, cooldown: 14, dmg: 0, weight: 0.7, summon: { creature: 'skeleton', count: 3, max: 4 }, name: 'Rise, My Thralls' },
      { id: 'chill', kind: 'nova', range: 60, windup: 1.1, active: 0.1, recovery: 0.8, cooldown: 9, dmg: 1.3, element: 'frost', radius: 72, telegraph: 'circle', weight: 0.6, statuses: [{ id: 'chilled', chance: 1 }, { id: 'chilled', chance: 1 }], name: 'Barrow Chill' },
    ],
    drops: [{ id: 'bone', chance: 1, min: 3, max: 6 }],
    desc: 'A king of the old barrows who refused to stay buried. His crown is a Dominion gift, given for some service nobody wrote down.',
  },
  {
    id: 'brood_queen', name: 'The Brood Queen', sprite: 'broodmother', family: 'insect', faction: 'wild', scale: 1.7, radius: 13, mass: 5, life: 430, armor: 14, speed: 80, poise: 120,
    behavior: 'brute', aggro: 'hostile', xp: 280, res: { venom: 80, fire: -30 }, immune: ['poisoned', 'webbed'],
    attacks: [
      M({ id: 'bite', windup: 0.4, dmg: 1.3, reach: 30, range: 28, statuses: [{ id: 'poisoned', chance: 0.6 }] }),
      M({ id: 'pounce', kind: 'leap', range: 120, minRange: 40, windup: 0.6, active: 0.3, recovery: 0.6, cooldown: 5, dmg: 1.6, dist: 110, telegraph: 'line', knock: 240, weight: 0.8, name: 'Pounce' }),
      P({ id: 'web', range: 180, windup: 0.6, cooldown: 4, dmg: 0.6, projectile: { speed: 160, sprite: 'venom', count: 3, spread: 0.4 }, statuses: [{ id: 'webbed', chance: 0.8, dur: 1.6 }], weight: 0.8, name: 'Web Spray' }),
      { id: 'brood', kind: 'summon', range: 260, windup: 1, active: 0.1, recovery: 0.6, cooldown: 11, dmg: 0, weight: 0.8, summon: { creature: 'spiderling', count: 4, max: 6 }, name: 'Brood' },
    ],
    drops: [{ id: 'chitin', chance: 1, min: 3, max: 6 }],
    desc: 'She has been laying eggs in the dark for longer than the village above has stood.',
  },
  {
    id: 'ember_golem', name: 'The Ember Golem', sprite: 'embergolem', family: 'construct', faction: 'wild', scale: 1.5, radius: 13, mass: 7, life: 560, armor: 30, speed: 50, poise: 200,
    behavior: 'brute', aggro: 'hostile', xp: 320, res: { fire: 80, venom: 100, frost: -30, storm: -10 }, immune: ['poisoned', 'bleeding', 'feared', 'burning'], tags: ['firetrail'], light: { radius: 3, color: 0xff7a30 },
    attacks: [
      M({ id: 'slam', kind: 'aoe', range: 34, windup: 0.9, active: 0.1, recovery: 0.7, cooldown: 2.8, dmg: 2, element: 'fire', radius: 42, telegraph: 'circle', knock: 300, poise: 80, name: 'Molten Slam' }),
      P({ id: 'rock', range: 220, minRange: 60, windup: 0.8, cooldown: 3.5, dmg: 1.4, element: 'fire', projectile: { speed: 170, sprite: 'fire', aoe: 30, light: 2.5, color: 0xff7a30 }, statuses: [{ id: 'burning', chance: 0.8 }], name: 'Ember Stone' }),
      { id: 'erupt', kind: 'nova', range: 70, windup: 1.3, active: 0.1, recovery: 1, cooldown: 10, dmg: 1.6, element: 'fire', radius: 96, telegraph: 'circle', knock: 220, weight: 0.6, statuses: [{ id: 'burning', chance: 1 }], name: 'Eruption' },
    ],
    drops: [{ id: 'emberstone', chance: 1, min: 1, max: 2 }, { id: 'ironore', chance: 1, min: 3, max: 6 }],
    desc: 'The Cinder Guild woke something in the deep seam. It was never meant to be woken.',
  },
  {
    id: 'warlord', name: 'Ashrunner Warlord', sprite: 'warlord', family: 'human', faction: 'ashrunners', scale: 1.3, radius: 8, mass: 3, life: 420, armor: 22, speed: 86, poise: 120,
    behavior: 'brute', aggro: 'hostile', xp: 300, weapon: 'greataxe:blacksteel:2',
    attacks: [
      M({ id: 'cleave', windup: 0.45, dmg: 1.4, reach: 34, range: 32, arc: 2.8, telegraph: 'arc', knock: 220, poise: 50, chain: 2 }),
      M({ id: 'charge', kind: 'charge', range: 170, minRange: 50, windup: 0.6, active: 0.6, recovery: 0.6, cooldown: 6, dmg: 1.7, dist: 180, telegraph: 'line', knock: 280, weight: 0.8, name: 'War Charge' }),
      P({ id: 'bomb', range: 200, minRange: 70, windup: 0.7, cooldown: 7, dmg: 1.3, element: 'fire', projectile: { speed: 150, sprite: 'fire', aoe: 34, light: 2, color: 0xff7a30 }, statuses: [{ id: 'burning', chance: 1 }], weight: 0.7, name: 'Firebomb' }),
      { id: 'rally', kind: 'buff', range: 300, windup: 0.6, active: 0.1, recovery: 0.4, cooldown: 16, dmg: 0, radius: 160, weight: 0.5, statuses: [{ id: 'hasted', chance: 1, dur: 7 }], name: 'Blood and Embers!' },
    ],
    drops: [{ id: 'emberstone', chance: 0.6, min: 1, max: 1 }],
    desc: 'The Ashrunner who stopped robbing caravans and started owning roads.',
  },
  {
    id: 'choirmaster', name: 'Choirmaster Isolde', sprite: 'choirmaster', family: 'human', faction: 'choir', scale: 1.3, radius: 7, mass: 2, life: 380, armor: 10, speed: 80, poise: 90,
    behavior: 'summoner', aggro: 'hostile', xp: 300, res: { gloam: 80, radiance: -20 }, keepAway: 150, weapon: 'staff:gloam:1:gloam', light: { radius: 2, color: 0xb050e0 },
    attacks: [
      P({ id: 'volley', range: 200, windup: 0.7, cooldown: 2.6, dmg: 1, element: 'gloam', projectile: { speed: 160, sprite: 'gloam', count: 5, spread: 0.5, light: 1.5, color: 0xb050e0 }, telegraph: 'none', name: 'Hymn of the Quiet' }),
      { id: 'shades', kind: 'summon', range: 260, windup: 1, active: 0.1, recovery: 0.6, cooldown: 12, dmg: 0, weight: 1, summon: { creature: 'shade', count: 3, max: 4 }, name: 'The Choir Sings' },
      { id: 'snuff', kind: 'snuff', range: 240, windup: 0.8, active: 0.1, recovery: 0.5, cooldown: 12, dmg: 0, weight: 1, name: 'Hush' },
      { id: 'blink', kind: 'blink', range: 70, windup: 0.25, active: 0.1, recovery: 0.3, cooldown: 6, dmg: 0, dist: 120, weight: 1 },
      { id: 'dirge', kind: 'nova', range: 70, windup: 1.2, active: 0.1, recovery: 0.8, cooldown: 10, dmg: 1.4, element: 'gloam', radius: 84, telegraph: 'circle', weight: 0.6, statuses: [{ id: 'withered', chance: 1 }], name: 'Dirge' },
    ],
    desc: 'She sings the Long Quiet so beautifully that her congregation weeps as it dies.',
  },
  {
    id: 'hierophant', name: 'The Drowned Hierophant', sprite: 'hierophant', family: 'undead', faction: 'undead', scale: 1.35, radius: 8, mass: 3, life: 450, armor: 12, speed: 70, poise: 110,
    behavior: 'caster', aggro: 'hostile', xp: 300, res: { venom: 70, frost: 40, fire: -10, storm: -40 }, keepAway: 120, weapon: 'staff:bone:2:venom', immune: ['poisoned', 'wet'],
    attacks: [
      P({ id: 'bile', range: 190, windup: 0.6, cooldown: 2.6, dmg: 1.0, element: 'venom', projectile: { speed: 150, sprite: 'venom', count: 3, spread: 0.35 }, statuses: [{ id: 'poisoned', chance: 0.5 }], telegraph: 'none', name: 'Bile Psalm' }),
      { id: 'tide', kind: 'nova', range: 70, windup: 1.1, active: 0.1, recovery: 0.8, cooldown: 8, dmg: 1.3, element: 'frost', radius: 80, telegraph: 'circle', weight: 0.7, statuses: [{ id: 'wet', chance: 1, dur: 10 }, { id: 'chilled', chance: 1 }], name: 'Undertow' },
      { id: 'drowned', kind: 'summon', range: 260, windup: 1, active: 0.1, recovery: 0.6, cooldown: 12, dmg: 0, weight: 0.9, summon: { creature: 'drowned', count: 2, max: 3 }, name: 'Rise From the Water' },
      M({ id: 'cloud', kind: 'aoe', range: 180, windup: 1, active: 0.1, recovery: 0.6, cooldown: 7, dmg: 0.6, element: 'venom', radius: 40, telegraph: 'circle', statuses: [{ id: 'poisoned', chance: 1 }], weight: 0.7, name: 'Miasma' }),
    ],
    desc: 'The temple sank with its priests still singing. One of them never stopped.',
  },
  {
    id: 'rime_colossus', name: 'The Rime Colossus', sprite: 'rimetroll', family: 'beast', faction: 'wild', scale: 1.7, radius: 14, mass: 7, life: 540, armor: 26, speed: 58, poise: 200,
    behavior: 'brute', aggro: 'hostile', xp: 320, res: { frost: 85, fire: -40 }, immune: ['chilled', 'frozen', 'feared'], tags: ['regenerate'],
    attacks: [
      M({ id: 'smash', kind: 'aoe', range: 36, windup: 0.85, active: 0.1, recovery: 0.7, cooldown: 2.6, dmg: 2, element: 'frost', radius: 44, telegraph: 'circle', knock: 300, poise: 80, statuses: [{ id: 'chilled', chance: 1 }], name: 'Glacier Fist' }),
      P({ id: 'shards', range: 220, windup: 0.7, cooldown: 4, dmg: 1, element: 'frost', projectile: { speed: 200, sprite: 'frost', count: 5, spread: 0.6, light: 1.5, color: 0x9fd8ff }, statuses: [{ id: 'chilled', chance: 0.6 }], name: 'Ice Shards' }),
      M({ id: 'charge', kind: 'charge', range: 180, minRange: 60, windup: 0.8, active: 0.7, recovery: 0.8, cooldown: 7, dmg: 1.8, dist: 200, telegraph: 'line', knock: 320, weight: 0.6, name: 'Avalanche' }),
      { id: 'storm', kind: 'nova', range: 80, windup: 1.4, active: 0.1, recovery: 1, cooldown: 11, dmg: 1.5, element: 'frost', radius: 100, telegraph: 'circle', weight: 0.5, statuses: [{ id: 'chilled', chance: 1 }, { id: 'chilled', chance: 1 }, { id: 'chilled', chance: 1 }], name: 'White Out' },
    ],
    drops: [{ id: 'rimecrystal', chance: 1, min: 2, max: 4 }],
    desc: 'Burn it. It regrows ice faster than you can break it — unless it is on fire.',
  },
  {
    id: 'pale_lord', name: 'Castellan of the Pale Court', sprite: 'pale_lord', family: 'undead', faction: 'pale', scale: 1.35, radius: 8, mass: 4, life: 560, armor: 34, speed: 74, poise: 160,
    behavior: 'guardian', aggro: 'hostile', xp: 380, res: { venom: 90, gloam: 60, frost: 30, radiance: 30 }, guard: { arc: 1.0, reduction: 0.7, turn: 2.2 }, weapon: 'longsword:sunsteel:3', offhand: 'kite:sunsteel:2', immune: ['poisoned', 'bleeding', 'feared'],
    attacks: [
      M({ id: 'cut', windup: 0.4, dmg: 1.4, reach: 30, range: 28, arc: 2.4, telegraph: 'arc', chain: 2 }),
      M({ id: 'thrust', windup: 0.5, dmg: 1.9, reach: 38, range: 36, arc: 0.6, telegraph: 'line', knock: 220, weight: 0.7, name: 'Courtly Thrust' }),
      P({ id: 'lance', range: 240, minRange: 60, windup: 0.8, cooldown: 4, dmg: 1.5, element: 'radiance', projectile: { speed: 280, sprite: 'radiance', pierce: 3, light: 3, color: 0xffe080 }, name: 'Sun-Lance' }),
      { id: 'court', kind: 'summon', range: 260, windup: 1.2, active: 0.1, recovery: 0.6, cooldown: 18, dmg: 0, weight: 0.5, summon: { creature: 'pale_knight', count: 1, max: 2 }, name: 'Attend Me' },
      { id: 'glory', kind: 'nova', range: 60, windup: 1.1, active: 0.1, recovery: 0.8, cooldown: 9, dmg: 1.5, element: 'radiance', radius: 76, telegraph: 'circle', weight: 0.6, name: 'Undimmed Glory' },
    ],
    desc: 'He has waited six hundred years for the Kindling to finish. He is very tired of waiting.',
  },
  {
    id: 'keeper', name: 'Reliquary Keeper', sprite: 'sentinel', family: 'construct', faction: 'pale', scale: 1.8, radius: 15, mass: 8, life: 520, armor: 30, speed: 52, poise: 220,
    behavior: 'guardian', aggro: 'hostile', xp: 360, res: { venom: 100, radiance: 70, storm: -30, frost: 20 }, immune: ['poisoned', 'bleeding', 'feared', 'stunned'], light: { radius: 4, color: 0xffd070 },
    attacks: [
      M({ id: 'slam', kind: 'aoe', range: 36, windup: 0.9, active: 0.1, recovery: 0.7, cooldown: 2.6, dmg: 2, radius: 46, telegraph: 'circle', knock: 300, poise: 80, name: 'Judgement' }),
      P({ id: 'beam', range: 260, windup: 1, cooldown: 3.5, dmg: 1.5, element: 'radiance', projectile: { speed: 300, sprite: 'radiance', pierce: 4, light: 3, color: 0xffe080 }, name: 'Sunbeam' }),
      P({ id: 'motes', range: 220, windup: 0.8, cooldown: 6, dmg: 0.9, element: 'radiance', projectile: { speed: 130, sprite: 'radiance', count: 7, spread: 1.4, homing: 0.6, light: 2, color: 0xffe080 }, weight: 0.7, name: 'Shard-Motes' }),
      { id: 'flare', kind: 'nova', range: 70, windup: 1.3, active: 0.1, recovery: 1, cooldown: 10, dmg: 1.6, element: 'radiance', radius: 100, telegraph: 'circle', knock: 220, weight: 0.5, name: 'Noon' },
    ],
    desc: 'Built to keep a piece of the sun safe from everyone. It has never once been asked to stop.',
  },
  {
    id: 'rift_maw', name: 'The Rift Maw', sprite: 'colossus', family: 'gloam', faction: 'gloam', scale: 1.6, radius: 16, mass: 8, life: 560, armor: 18, speed: 50, poise: 220,
    behavior: 'brute', aggro: 'hostile', xp: 360, res: { gloam: 85, radiance: -35, physical: 15 }, nightVision: true, tags: ['gloam', 'darkaura'], immune: ['feared', 'stunned'],
    attacks: [
      M({ id: 'smash', kind: 'aoe', range: 38, windup: 1, active: 0.1, recovery: 0.8, cooldown: 2.6, dmg: 2.2, radius: 48, telegraph: 'circle', knock: 320, poise: 80, name: 'Devour' }),
      { id: 'quake', kind: 'nova', range: 80, windup: 1.3, active: 0.1, recovery: 1, cooldown: 8, dmg: 1.5, element: 'gloam', radius: 104, telegraph: 'circle', knock: 220, weight: 0.6, name: 'Night Quake' },
      { id: 'spawn', kind: 'summon', range: 280, windup: 1, active: 0.1, recovery: 0.6, cooldown: 10, dmg: 0, weight: 0.9, summon: { creature: 'gloomling', count: 4, max: 6 }, name: 'Spill' },
      P({ id: 'spit', range: 220, windup: 0.7, cooldown: 4, dmg: 1.1, element: 'gloam', projectile: { speed: 150, sprite: 'gloam', count: 3, spread: 0.5, light: 1.5, color: 0xb050e0 }, statuses: [{ id: 'withered', chance: 0.6 }], weight: 0.7 }),
    ],
    drops: [{ id: 'gloamshard', chance: 1, min: 2, max: 4 }, { id: 'essence', chance: 1, min: 2, max: 3 }],
    desc: 'The rift is not a door. It is a mouth.',
  },
  {
    id: 'astronomer', name: 'The Last Astronomer', sprite: 'astronomer', family: 'undead', faction: 'pale', scale: 1.3, radius: 7, mass: 2, life: 480, armor: 14, speed: 76, poise: 120,
    behavior: 'caster', aggro: 'hostile', xp: 420, res: { radiance: 60, gloam: 40, venom: 90 }, keepAway: 140, weapon: 'staff:sunsteel:2:radiance', immune: ['poisoned', 'bleeding'], light: { radius: 2.5, color: 0xc8e0ff },
    attacks: [
      P({ id: 'stars', range: 220, windup: 0.6, cooldown: 2.4, dmg: 1, element: 'radiance', projectile: { speed: 190, sprite: 'radiance', count: 5, spread: 0.7, light: 1.5, color: 0xffe080 }, telegraph: 'none', name: 'Falling Stars' }),
      // He blinks away less often than a lesser caster, and answers a close foe with a telegraphed Eclipse,
      // so melee characters get windows to hit him instead of chasing forever.
      { id: 'blink', kind: 'blink', range: 80, windup: 0.25, active: 0.1, recovery: 0.3, cooldown: 10, dmg: 0, dist: 130, weight: 0.6 },
      { id: 'orrery', kind: 'summon', range: 260, windup: 1.2, active: 0.1, recovery: 0.6, cooldown: 16, dmg: 0, weight: 0.6, summon: { creature: 'sentinel', count: 1, max: 2 }, name: 'The Orrery Turns' },
      { id: 'eclipse', kind: 'nova', range: 90, windup: 1.4, active: 0.1, recovery: 1.4, cooldown: 8, dmg: 1.6, element: 'gloam', radius: 110, telegraph: 'circle', weight: 1.2, statuses: [{ id: 'withered', chance: 1 }], name: 'Eclipse' },
    ],
    desc: 'He charted the sun\'s fall. He has been charting it ever since, for six hundred years, alone.',
  },
  {
    id: 'aurelian', name: 'Echo of Aurelian the Undimmed', sprite: 'aurelian', family: 'undead', faction: 'pale', scale: 1.7, radius: 10, mass: 8, life: 900, armor: 36, speed: 78, poise: 260,
    behavior: 'brute', aggro: 'hostile', xp: 1000, res: { radiance: 80, fire: 35, venom: 90, gloam: -20 }, weapon: 'greatsword:sunsteel:3:radiance', immune: ['poisoned', 'bleeding', 'feared', 'stunned'], light: { radius: 5, color: 0xffe0a0 },
    attacks: [
      M({ id: 'cleave', windup: 0.5, dmg: 1.6, element: 'radiance', reach: 40, range: 38, arc: 2.8, telegraph: 'arc', knock: 260, poise: 60, name: 'Sunder', chain: 2 }),
      P({ id: 'lance', range: 260, minRange: 60, windup: 0.8, cooldown: 3.2, dmg: 1.6, element: 'radiance', projectile: { speed: 320, sprite: 'radiance', pierce: 4, light: 3, color: 0xffe080 }, name: 'Lance of the Undimmed' }),
      M({ id: 'pyre', kind: 'aoe', range: 200, windup: 1.1, active: 0.1, recovery: 0.6, cooldown: 5, dmg: 1.6, element: 'fire', radius: 48, telegraph: 'circle', statuses: [{ id: 'burning', chance: 1 }], weight: 0.8, name: 'Pyre' }),
      { id: 'kindling', kind: 'nova', range: 90, windup: 1.5, active: 0.1, recovery: 1, cooldown: 10, dmg: 2, element: 'radiance', radius: 120, telegraph: 'circle', knock: 300, weight: 0.5, name: 'The Kindling' },
      M({ id: 'charge', kind: 'charge', range: 200, minRange: 60, windup: 0.7, active: 0.6, recovery: 0.7, cooldown: 7, dmg: 1.8, dist: 220, telegraph: 'line', knock: 320, weight: 0.5, name: 'Procession' }),
    ],
    desc: 'Not the god-emperor. What is left of his will, burning in the place he tried to cage the sun.',
  },
];

for (const d of BOSSES_DEF) {
  if (CREATURE_BY_ID[d.id]) continue;
  CREATURES.push(d);
  CREATURE_BY_ID[d.id] = d;
}

export const BOSSES: Record<string, BossDef> = {
  barrow: { creature: 'barrow_king', title: 'Lord of the Barrow', intro: 'Something vast and crowned rises from the sarcophagus.', color: 0x80ffb0,
    phases: [{ at: 0.5, text: 'The Barrow-King roars, and the dead answer.', summon: [['skeleton_knight', 2]], status: 'hasted' }] },
  cave: { creature: 'brood_queen', title: 'Mother of the Deep', intro: 'The walls are moving. They are not walls.', color: 0xffb020,
    phases: [{ at: 0.5, text: 'The Brood Queen shrieks. The eggs split open.', summon: [['spider', 3]] }] },
  mine: { creature: 'ember_golem', title: 'Heart of the Seam', intro: 'The emberstone seam opens an eye.', color: 0xff7a30,
    phases: [{ at: 0.5, text: 'Cracks of fire split the golem\'s hide.', status: 'hasted' }] },
  hideout: { creature: 'warlord', title: 'Master of the Roads', intro: '"You came all this way to die in my house? Brave."', color: 0xe06040,
    phases: [{ at: 0.5, text: '"To me! All of you!"', summon: [['cutthroat', 2], ['bowman', 1]] }] },
  sanctum: { creature: 'choirmaster', title: 'Voice of the Long Quiet', intro: '"Hush now. Listen. Can you hear how gentle it is?"', color: 0xb050e0,
    phases: [{ at: 0.6, text: 'The Choir\'s hymn swells.', summon: [['acolyte', 2]] }, { at: 0.3, text: '"Sleep, little flame..."', status: 'hasted' }] },
  temple: { creature: 'hierophant', title: 'Priest of the Undertow', intro: 'The water in the font begins to sing.', color: 0xa0fff0,
    phases: [{ at: 0.5, text: 'The flooded nave stirs with the drowned.', summon: [['drowned', 2]] }] },
  vault: { creature: 'rime_colossus', title: 'The Frozen Ward', intro: 'The ice wall cracks. It was never a wall.', color: 0x9fd8ff,
    phases: [{ at: 0.5, text: 'Frost pours off the colossus.', status: 'hasted' }] },
  fortress: { creature: 'pale_lord', title: 'Castellan of the Pale Court', intro: '"A guest. How long it has been. Kneel, and be remembered."', color: 0xffe0a0,
    phases: [{ at: 0.6, text: '"My knights. Attend."', summon: [['pale_knight', 1]] }, { at: 0.3, text: 'The Castellan\'s armour blazes like noon.', status: 'hasted' }] },
  reliquary: { creature: 'keeper', title: 'Keeper of the Shard', intro: 'The Keeper\'s eyes kindle. It has waited six hundred years for you.', color: 0xffd070,
    phases: [{ at: 0.66, text: 'The Keeper draws on the Sunshard.', status: 'fortified' }, { at: 0.33, text: 'Light pours from the cracks in the Keeper.', status: 'hasted', summon: [['sentinel', 1]] }] },
  rift: { creature: 'rift_maw', title: 'The Open Mouth', intro: 'The rift breathes out.', color: 0xb050e0,
    phases: [{ at: 0.5, text: 'The Maw widens.', summon: [['gloamhound', 3]], status: 'hasted' }] },
  observatory: { creature: 'astronomer', title: 'Keeper of the Charts', intro: '"Another one who wants to know where the sun went. Look up. There. And there. And there."', color: 0xc8e0ff,
    phases: [{ at: 0.5, text: '"The orrery remembers every hour of the Fall."', summon: [['sentinel', 1]], status: 'hasted' }] },
  solmara: { creature: 'aurelian', title: 'The Undimmed', intro: '"I CALLED THE SUN DOWN AND IT CAME. KNEEL."', color: 0xffe0a0,
    phases: [
      { at: 0.66, text: '"YOU ARE A CANDLE. I AM NOON."', summon: [['pale_knight', 2]] },
      { at: 0.33, text: 'The Heartpyre roars. The echo burns brighter.', status: 'hasted', summon: [['sentinel', 1]] },
    ] },
};
