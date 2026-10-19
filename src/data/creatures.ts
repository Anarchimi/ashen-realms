import { Element, Family } from '../sim/types';

/**
 * Creature definitions. Life/armor/damage are level-1 values; sim/creatures.ts
 * scales them by level. Behaviours are implemented in sim/ai.ts.
 */
export type Behavior =
  | 'brute' | 'skirmisher' | 'pack' | 'archer' | 'caster' | 'guardian' | 'ambusher' | 'swarm' | 'summoner'
  | 'support' | 'wildlife' | 'charger' | 'flyer' | 'stalker' | 'hunter' | 'guard' | 'villager';

export type Aggro = 'hostile' | 'neutral' | 'timid' | 'territorial';

export interface CreatureAttack {
  id: string;
  kind: 'melee' | 'projectile' | 'aoe' | 'charge' | 'leap' | 'summon' | 'buff' | 'nova' | 'heal' | 'blink' | 'snuff' | 'explode';
  /** Engage distance in pixels. */
  range: number;
  minRange?: number;
  windup: number;
  active: number;
  recovery: number;
  cooldown: number;
  dmg: number;
  element?: Element;
  arc?: number;
  reach?: number;
  radius?: number;
  projectile?: { speed: number; sprite: string; count?: number; spread?: number; pierce?: number; homing?: number; aoe?: number; light?: number; color?: number };
  statuses?: { id: string; chance: number; power?: number; dur?: number }[];
  telegraph?: 'arc' | 'circle' | 'line' | 'none';
  weight: number;
  summon?: { creature: string; count: number; max: number };
  knock?: number;
  poise?: number;
  /** Charge/leap distance. */
  dist?: number;
  /** Name shown when an elite/boss performs it. */
  name?: string;
  /** Follow-up swings: after it lands, up to this many quicker repeats if the target is still in reach. */
  chain?: number;
}

export interface CreatureDef {
  id: string;
  name: string;
  sprite: string;
  family: Family;
  faction: string;
  scale?: number;
  radius: number;
  mass: number;
  life: number;
  armor: number;
  res?: Partial<Record<Element, number>>;
  speed: number;
  poise: number;
  behavior: Behavior;
  aggro: Aggro;
  attacks: CreatureAttack[];
  sight?: number;
  nightVision?: boolean;
  xp: number;
  drops?: { id: string; chance: number; min: number; max: number }[];
  tags?: string[];
  light?: { radius: number; color: number };
  immune?: string[];
  /** Preferred distance for ranged behaviours. */
  keepAway?: number;
  /**
   * A shield (or shell) held toward its target: hits from within `arc` radians
   * of its facing lose `reduction` of their damage until the guard breaks, and it
   * turns toward its target at only `turn` radians a second, so it can be flanked.
   */
  guard?: { arc: number; reduction: number; turn: number };
  /** Weapon visual for humanoid sprites. */
  weapon?: string;
  offhand?: string;
  desc: string;
}

const M = (a: Partial<CreatureAttack> & Pick<CreatureAttack, 'id'>): CreatureAttack => ({
  kind: 'melee', range: 22, windup: 0.35, active: 0.12, recovery: 0.4, cooldown: 0.8, dmg: 1, arc: 1.6, reach: 24, telegraph: 'none',
  weight: 1, knock: 80, poise: 12, ...a,
});
const P = (a: Partial<CreatureAttack> & Pick<CreatureAttack, 'id'>): CreatureAttack => ({
  kind: 'projectile', range: 150, minRange: 0, windup: 0.6, active: 0.05, recovery: 0.5, cooldown: 2.2, dmg: 1, telegraph: 'line',
  weight: 1, projectile: { speed: 170, sprite: 'arrow' }, ...a,
});

export const CREATURES: CreatureDef[] = [
  // ---------------------------------------------------------------- beasts
  { id: 'wolf', name: 'Ashwolf', sprite: 'wolf', family: 'beast', faction: 'wild', radius: 6, mass: 0.8, life: 26, armor: 2, speed: 96, poise: 10,
    behavior: 'pack', aggro: 'hostile', xp: 10, sight: 150,
    attacks: [M({ id: 'bite', windup: 0.28, dmg: 0.9, reach: 20, range: 20, statuses: [{ id: 'bleeding', chance: 0.15 }] }), M({ id: 'lunge', kind: 'leap', range: 70, minRange: 30, windup: 0.4, active: 0.25, recovery: 0.45, cooldown: 3.5, dmg: 1.2, dist: 60, telegraph: 'line', weight: 0.6 })],
    desc: 'Grey wolves that hunt in packs. They circle, and strike when you turn your back.' },
  { id: 'rimewolf', name: 'Rimewolf', sprite: 'rimewolf', family: 'beast', faction: 'wild', radius: 6, mass: 0.9, life: 32, armor: 3, speed: 100, poise: 12,
    behavior: 'pack', aggro: 'hostile', xp: 14, res: { frost: 50, fire: -25 }, sight: 170,
    attacks: [M({ id: 'bite', windup: 0.28, dmg: 0.9, element: 'frost', reach: 20, range: 20, statuses: [{ id: 'chilled', chance: 0.5 }] }), M({ id: 'lunge', kind: 'leap', range: 70, minRange: 30, windup: 0.4, active: 0.25, recovery: 0.45, cooldown: 3.5, dmg: 1.2, dist: 64, telegraph: 'line', weight: 0.6 })],
    desc: 'White wolves of the Frostmarch. Their bite carries the cold.' },
  { id: 'gloamhound', name: 'Gloamhound', sprite: 'gloamhound', family: 'gloam', faction: 'gloam', radius: 6, mass: 0.9, life: 30, armor: 3, speed: 106, poise: 12,
    behavior: 'pack', aggro: 'hostile', xp: 14, res: { gloam: 60, radiance: -50 }, nightVision: true, tags: ['gloam', 'nocturnal'],
    attacks: [M({ id: 'bite', windup: 0.25, dmg: 0.95, element: 'gloam', reach: 20, range: 20, statuses: [{ id: 'withered', chance: 0.3 }] }), M({ id: 'lunge', kind: 'leap', range: 80, minRange: 30, windup: 0.35, active: 0.25, recovery: 0.4, cooldown: 3, dmg: 1.2, dist: 70, telegraph: 'line', weight: 0.7 })],
    desc: 'Hounds of the Long Night. They grow bolder the darker it gets, and shy from strong light.' },
  { id: 'boar', name: 'Tusker', sprite: 'boar', family: 'beast', faction: 'wild', radius: 7, mass: 1.6, life: 40, armor: 6, speed: 72, poise: 25,
    behavior: 'charger', aggro: 'territorial', xp: 14, sight: 110,
    attacks: [M({ id: 'gore', windup: 0.3, dmg: 1, reach: 20, range: 20, knock: 150 }), M({ id: 'charge', kind: 'charge', range: 160, minRange: 40, windup: 0.7, active: 0.9, recovery: 0.6, cooldown: 4, dmg: 1.6, dist: 200, telegraph: 'line', knock: 260, poise: 40, weight: 1.2, name: 'Charge' })],
    desc: 'Charges in a straight line. Dodge aside and let it hit a tree.' },
  { id: 'bear', name: 'Ashbear', sprite: 'bear', family: 'beast', faction: 'wild', scale: 1, radius: 10, mass: 3, life: 90, armor: 8, speed: 70, poise: 50,
    behavior: 'brute', aggro: 'territorial', xp: 30,
    attacks: [M({ id: 'swipe', windup: 0.4, dmg: 1.2, reach: 28, range: 26, arc: 2.2, telegraph: 'arc', knock: 180, statuses: [{ id: 'bleeding', chance: 0.3 }], chain: 1 }), M({ id: 'maul', kind: 'aoe', range: 30, windup: 0.8, active: 0.1, recovery: 0.7, cooldown: 5, dmg: 2, radius: 34, telegraph: 'circle', knock: 260, poise: 50, weight: 0.6, name: 'Maul' })],
    desc: 'Huge, grey and territorial. Leave its cubs alone.' },
  { id: 'deer', name: 'Ashdeer', sprite: 'deer', family: 'beast', faction: 'wild', radius: 6, mass: 1, life: 18, armor: 0, speed: 118, poise: 5,
    behavior: 'wildlife', aggro: 'timid', xp: 4, attacks: [M({ id: 'kick', dmg: 0.5 })],
    drops: [{ id: 'rawmeat', chance: 0.9, min: 1, max: 2 }, { id: 'hide', chance: 0.8, min: 1, max: 2 }],
    desc: 'Skittish grey deer. Good meat.' },
  { id: 'goat', name: 'Crag Goat', sprite: 'goat', family: 'beast', faction: 'wild', radius: 6, mass: 1, life: 22, armor: 2, speed: 100, poise: 10,
    behavior: 'wildlife', aggro: 'timid', xp: 4, attacks: [M({ id: 'butt', dmg: 0.6, knock: 160 })],
    drops: [{ id: 'rawmeat', chance: 0.8, min: 1, max: 2 }, { id: 'hide', chance: 0.6, min: 1, max: 1 }],
    desc: 'Sure-footed and ill-tempered.' },
  { id: 'stalker', name: 'Steppe Stalker', sprite: 'stalker', family: 'beast', faction: 'wild', radius: 7, mass: 1.2, life: 38, armor: 3, speed: 112, poise: 15,
    behavior: 'stalker', aggro: 'hostile', xp: 20, sight: 180,
    attacks: [M({ id: 'claw', windup: 0.26, dmg: 0.9, reach: 22, range: 22, statuses: [{ id: 'bleeding', chance: 0.3 }] }), M({ id: 'pounce', kind: 'leap', range: 100, minRange: 40, windup: 0.5, active: 0.3, recovery: 0.5, cooldown: 4, dmg: 1.8, dist: 90, telegraph: 'line', knock: 200, weight: 1.5, name: 'Pounce' })],
    desc: 'Tawny hunters that creep through the tall grass. You will not see it until it leaps.' },
  { id: 'rat', name: 'Plague Rat', sprite: 'rat', family: 'beast', faction: 'wild', radius: 4, mass: 0.3, life: 8, armor: 0, speed: 100, poise: 2,
    behavior: 'swarm', aggro: 'hostile', xp: 2, attacks: [M({ id: 'bite', windup: 0.2, dmg: 0.4, reach: 14, range: 14, statuses: [{ id: 'poisoned', chance: 0.25 }] })],
    desc: 'Where there is one, there are twenty.' },
  { id: 'crow', name: 'Carrion Crow', sprite: 'crow', family: 'beast', faction: 'wild', radius: 4, mass: 0.3, life: 10, armor: 0, speed: 125, poise: 3,
    behavior: 'flyer', aggro: 'hostile', xp: 4, tags: ['flying'], attacks: [M({ id: 'peck', windup: 0.2, dmg: 0.5, reach: 16, range: 16 })],
    drops: [{ id: 'feather', chance: 0.6, min: 1, max: 3 }],
    desc: 'They follow travellers, waiting.' },
  { id: 'bat', name: 'Dusk Bat', sprite: 'bat', family: 'beast', faction: 'wild', radius: 4, mass: 0.3, life: 9, armor: 0, speed: 130, poise: 3,
    behavior: 'flyer', aggro: 'hostile', xp: 3, tags: ['flying', 'nocturnal'], nightVision: true, attacks: [M({ id: 'bite', windup: 0.18, dmg: 0.45, reach: 14, range: 14, statuses: [{ id: 'bleeding', chance: 0.2 }] })],
    desc: 'Cave-dwellers that hunt at night.' },
  { id: 'spider', name: 'Thornback Spider', sprite: 'spider', family: 'insect', faction: 'wild', radius: 7, mass: 0.9, life: 26, armor: 4, speed: 92, poise: 10,
    behavior: 'ambusher', aggro: 'hostile', xp: 14, res: { venom: 50, fire: -30 },
    attacks: [M({ id: 'bite', windup: 0.3, dmg: 0.9, element: 'venom', reach: 20, range: 20, statuses: [{ id: 'poisoned', chance: 0.6 }] }), P({ id: 'web', range: 120, windup: 0.5, cooldown: 4, dmg: 0.2, projectile: { speed: 150, sprite: 'web' }, statuses: [{ id: 'webbed', chance: 1 }], weight: 0.8 })],
    desc: 'Drops from the canopy. Webs you, then bites.' },
  { id: 'spiderling', name: 'Spiderling', sprite: 'spider', family: 'insect', faction: 'wild', scale: 0.65, radius: 4, mass: 0.4, life: 10, armor: 1, speed: 100, poise: 3,
    behavior: 'swarm', aggro: 'hostile', xp: 3, res: { venom: 50 }, attacks: [M({ id: 'bite', windup: 0.2, dmg: 0.4, element: 'venom', reach: 14, range: 14, statuses: [{ id: 'poisoned', chance: 0.3 }] })],
    desc: 'Small, fast, numerous.' },
  { id: 'broodmother', name: 'Brood Mother', sprite: 'broodmother', family: 'insect', faction: 'wild', radius: 12, mass: 3, life: 160, armor: 10, speed: 70, poise: 60,
    behavior: 'summoner', aggro: 'hostile', xp: 90, res: { venom: 75, fire: -25 },
    attacks: [M({ id: 'bite', windup: 0.4, dmg: 1.4, element: 'venom', reach: 30, range: 28, statuses: [{ id: 'poisoned', chance: 0.8 }], telegraph: 'arc' }),
      { id: 'brood', kind: 'summon', range: 200, windup: 0.8, active: 0.1, recovery: 0.6, cooldown: 9, dmg: 0, weight: 1, summon: { creature: 'spiderling', count: 3, max: 6 }, name: 'Brood' },
      P({ id: 'spit', range: 150, windup: 0.5, cooldown: 3.5, dmg: 1, element: 'venom', projectile: { speed: 160, sprite: 'venom', aoe: 22 }, statuses: [{ id: 'poisoned', chance: 1 }], name: 'Venom Spit' })],
    desc: 'A swollen matriarch. Kill her young before they surround you.' },
  { id: 'beetle', name: 'Cinder Beetle', sprite: 'beetle', family: 'insect', faction: 'wild', radius: 5, mass: 0.6, life: 14, armor: 6, speed: 84, poise: 6,
    behavior: 'swarm', aggro: 'hostile', xp: 6, res: { fire: 60 },
    attacks: [{ id: 'burst', kind: 'explode', range: 18, windup: 0.6, active: 0.1, recovery: 0.1, cooldown: 1, dmg: 2.2, element: 'fire', radius: 30, telegraph: 'circle', weight: 1, statuses: [{ id: 'burning', chance: 0.7 }], name: 'Combust' }],
    desc: 'Glowing beetles that burst when they touch you — or when set alight.' },
  { id: 'crab', name: 'Shellback', sprite: 'crab', family: 'aquatic', faction: 'wild', radius: 8, mass: 1.6, life: 45, armor: 25, speed: 60, poise: 30,
    behavior: 'guardian', aggro: 'territorial', xp: 16, res: { frost: 30, storm: -30 }, guard: { arc: 1.2, reduction: 0.85, turn: 1.6 },
    attacks: [M({ id: 'pinch', windup: 0.35, dmg: 1.1, reach: 22, range: 22, knock: 120 })],
    desc: 'Armoured shell faces forward. Get behind it.' },
  { id: 'leech', name: 'Mire Leech', sprite: 'leech', family: 'beast', faction: 'wild', radius: 5, mass: 0.6, life: 20, armor: 2, speed: 70, poise: 6,
    behavior: 'ambusher', aggro: 'hostile', xp: 8, res: { venom: 40, fire: -40 },
    attacks: [M({ id: 'latch', windup: 0.25, dmg: 0.7, reach: 18, range: 18, statuses: [{ id: 'bleeding', chance: 0.6 }] })],
    desc: 'Waits under the bog water.' },
  // ---------------------------------------------------------------- undead
  { id: 'skeleton', name: 'Barrow Thrall', sprite: 'skeleton', family: 'undead', faction: 'undead', radius: 5, mass: 0.9, life: 30, armor: 5, speed: 70, poise: 14,
    behavior: 'brute', aggro: 'hostile', xp: 12, res: { venom: 90, frost: 30, radiance: -40 }, tags: ['reassemble'], weapon: 'sword:rusty:0', immune: ['poisoned', 'bleeding'],
    attacks: [M({ id: 'slash', windup: 0.4, dmg: 1, reach: 22, range: 22, arc: 1.8, telegraph: 'arc' })],
    desc: 'They pull themselves back together unless crushed with a blunt weapon, burned, or struck with radiance.' },
  { id: 'skeleton_archer', name: 'Barrow Archer', sprite: 'skeleton_archer', family: 'undead', faction: 'undead', radius: 5, mass: 0.8, life: 22, armor: 3, speed: 72, poise: 10,
    behavior: 'archer', aggro: 'hostile', xp: 12, res: { venom: 90, frost: 30, radiance: -40 }, tags: ['reassemble'], weapon: 'bow:wood:0', keepAway: 120, immune: ['poisoned', 'bleeding'],
    attacks: [P({ id: 'arrow', range: 180, windup: 0.75, cooldown: 2, dmg: 1 })],
    desc: 'Dead archers still remember how to loose.' },
  { id: 'skeleton_knight', name: 'Barrow Knight', sprite: 'skeleton_knight', family: 'undead', faction: 'undead', radius: 6, mass: 1.4, life: 70, armor: 18, speed: 64, poise: 35,
    behavior: 'guardian', aggro: 'hostile', xp: 26, guard: { arc: 1.1, reduction: 0.8, turn: 2.4 }, res: { venom: 90, frost: 30, radiance: -30 }, tags: ['reassemble'], weapon: 'longsword:iron:2', offhand: 'shield:iron:0', immune: ['poisoned', 'bleeding'],
    attacks: [M({ id: 'cut', windup: 0.45, dmg: 1.2, reach: 26, range: 24, arc: 2, telegraph: 'arc', chain: 1 }), M({ id: 'bash', windup: 0.3, dmg: 0.6, reach: 18, range: 18, knock: 220, poise: 40, statuses: [{ id: 'stunned', chance: 0.4, dur: 0.6 }], weight: 0.5 })],
    desc: 'Shield up, always facing you. Circle it, or break its guard.' },
  { id: 'wight', name: 'Barrow Wight', sprite: 'barrowwight', family: 'undead', faction: 'undead', radius: 6, mass: 1, life: 60, armor: 4, speed: 66, poise: 25,
    behavior: 'caster', aggro: 'hostile', xp: 35, res: { venom: 90, frost: 60, radiance: -50 }, keepAway: 100, light: { radius: 2.5, color: 0x80ffb0 }, immune: ['poisoned', 'bleeding', 'chilled', 'frozen'],
    attacks: [P({ id: 'frostbolt', range: 170, windup: 0.6, cooldown: 2.2, dmg: 1.1, element: 'frost', projectile: { speed: 150, sprite: 'frost', light: 2, color: 0x9fd8ff }, statuses: [{ id: 'chilled', chance: 0.8 }], telegraph: 'none' }),
      { id: 'raise', kind: 'summon', range: 200, windup: 1, active: 0.1, recovery: 0.6, cooldown: 12, dmg: 0, weight: 0.8, summon: { creature: 'skeleton', count: 2, max: 3 }, name: 'Raise Thralls' },
      { id: 'drain', kind: 'nova', range: 40, windup: 0.9, active: 0.1, recovery: 0.6, cooldown: 7, dmg: 1.2, element: 'gloam', radius: 48, telegraph: 'circle', weight: 0.6, statuses: [{ id: 'withered', chance: 1 }], name: 'Grave Chill' }],
    desc: 'The barrow-lords. They wake the dead and drink the warmth from the living.' },
  { id: 'gravecaller', name: 'Gravecaller', sprite: 'gravecaller', family: 'human', faction: 'undead', radius: 5, mass: 0.9, life: 45, armor: 3, speed: 78, poise: 12,
    behavior: 'summoner', aggro: 'hostile', xp: 30, res: { gloam: 40 }, keepAway: 130, weapon: 'staff:bone:0:gloam',
    attacks: [P({ id: 'gloambolt', range: 170, windup: 0.6, cooldown: 2.4, dmg: 1, element: 'gloam', projectile: { speed: 150, sprite: 'gloam', light: 2, color: 0xb050e0 }, telegraph: 'none' }),
      { id: 'raise', kind: 'summon', range: 220, windup: 1.1, active: 0.1, recovery: 0.6, cooldown: 10, dmg: 0, weight: 1.2, summon: { creature: 'skeleton', count: 2, max: 4 }, name: 'Raise Dead' }],
    desc: 'Necromancers who dig up the barrows for servants. Kill the caller and the dead lie down.' },
  { id: 'shade', name: 'Shade', sprite: 'shade', family: 'gloam', faction: 'gloam', radius: 5, mass: 0.5, life: 28, armor: 0, speed: 82, poise: 8,
    behavior: 'skirmisher', aggro: 'hostile', xp: 16, res: { physical: 40, gloam: 80, radiance: -60 }, nightVision: true, tags: ['gloam', 'flying', 'nocturnal'], light: { radius: 1.2, color: 0xa040e0 },
    attacks: [M({ id: 'touch', windup: 0.35, dmg: 1, element: 'gloam', reach: 22, range: 20, statuses: [{ id: 'withered', chance: 0.4 }] })],
    desc: 'The shapes the Gloam leaves behind. Steel passes half through them; light does not.' },
  { id: 'pale_knight', name: 'Pale Knight', sprite: 'pale_knight', family: 'undead', faction: 'pale', radius: 6, mass: 1.6, life: 150, armor: 30, speed: 70, poise: 60,
    behavior: 'guardian', aggro: 'hostile', xp: 70, guard: { arc: 1.15, reduction: 0.85, turn: 2.6 }, res: { venom: 90, gloam: 50, frost: 30 }, weapon: 'longsword:sunsteel:2', offhand: 'kite:sunsteel:1', immune: ['poisoned', 'bleeding'],
    attacks: [M({ id: 'cut', windup: 0.42, dmg: 1.3, reach: 28, range: 26, arc: 2.2, telegraph: 'arc', chain: 1 }), M({ id: 'thrust', windup: 0.55, dmg: 1.7, reach: 34, range: 32, arc: 0.6, telegraph: 'line', knock: 200, weight: 0.6, name: 'Courtly Thrust' }),
      M({ id: 'bash', windup: 0.3, dmg: 0.7, reach: 18, range: 18, knock: 240, poise: 50, statuses: [{ id: 'stunned', chance: 0.5, dur: 0.7 }], weight: 0.4 })],
    desc: 'The undying knights of the Pale Court. Patient, precise, and very hard to kill.' },
  { id: 'sentinel', name: 'Auric Sentinel', sprite: 'sentinel', family: 'construct', faction: 'pale', radius: 9, mass: 4, life: 130, armor: 25, speed: 55, poise: 80,
    behavior: 'guardian', aggro: 'hostile', xp: 60, res: { venom: 100, radiance: 60, storm: -30, frost: 20 }, immune: ['poisoned', 'bleeding', 'feared'], light: { radius: 2.5, color: 0xffd070 },
    attacks: [M({ id: 'slam', kind: 'aoe', range: 30, windup: 0.8, active: 0.1, recovery: 0.7, cooldown: 3, dmg: 1.6, radius: 36, telegraph: 'circle', knock: 260, poise: 60, name: 'Slam' }),
      P({ id: 'beam', range: 200, windup: 0.9, cooldown: 4, dmg: 1.3, element: 'radiance', projectile: { speed: 260, sprite: 'radiance', pierce: 3, light: 3, color: 0xffe080 }, name: 'Sunbeam' })],
    desc: 'Dominion constructs that guard the reliquaries. They do not tire, and they do not forgive.' },
  // ---------------------------------------------------------------- gloam
  { id: 'mite', name: 'Ash Mite', sprite: 'mite', family: 'gloam', faction: 'gloam', radius: 4, mass: 0.3, life: 8, armor: 0, speed: 104, poise: 2,
    behavior: 'swarm', aggro: 'hostile', xp: 2, res: { gloam: 50, radiance: -50 }, nightVision: true, tags: ['gloam', 'nocturnal', 'flee_light'],
    attacks: [M({ id: 'nip', windup: 0.2, dmg: 0.4, reach: 14, range: 14 })],
    desc: 'Skittering ash-things. Swarm in the dark, scatter from a lantern.' },
  { id: 'gloomling', name: 'Gloomling', sprite: 'gloomling', family: 'gloam', faction: 'gloam', radius: 4, mass: 0.3, life: 7, armor: 0, speed: 108, poise: 2,
    behavior: 'swarm', aggro: 'hostile', xp: 2, res: { gloam: 80, radiance: -60 }, nightVision: true, tags: ['gloam', 'flee_light'],
    attacks: [M({ id: 'nip', windup: 0.2, dmg: 0.45, element: 'gloam', reach: 14, range: 14 })],
    desc: 'Little knots of darkness with too many eyes.' },
  { id: 'hollow', name: 'Hollow', sprite: 'hollow', family: 'gloam', faction: 'gloam', radius: 7, mass: 1.6, life: 55, armor: 6, speed: 58, poise: 30,
    behavior: 'brute', aggro: 'hostile', xp: 16, res: { gloam: 60, radiance: -40 }, nightVision: true, tags: ['gloam', 'nocturnal'],
    attacks: [M({ id: 'claw', windup: 0.45, dmg: 1.1, reach: 24, range: 22, arc: 1.8, telegraph: 'arc', chain: 1 }), M({ id: 'slam', kind: 'aoe', range: 26, windup: 0.9, active: 0.1, recovery: 0.8, cooldown: 4.5, dmg: 1.7, radius: 30, telegraph: 'circle', knock: 220, poise: 40, weight: 0.6 })],
    desc: 'What the Gloam makes of people who stay out after dark.' },
  { id: 'mimic', name: 'Mimic', sprite: 'mimic', family: 'gloam', faction: 'gloam', radius: 7, mass: 1.4, life: 48, armor: 14, speed: 74, poise: 36,
    behavior: 'brute', aggro: 'hostile', xp: 30, res: { gloam: 50, radiance: -40, venom: 50 }, nightVision: true, tags: ['gloam'], immune: ['bleeding'],
    attacks: [M({ id: 'bite', windup: 0.32, dmg: 1.3, reach: 22, range: 20, arc: 1.4, telegraph: 'arc', chain: 1, name: 'Snap' }),
      M({ id: 'pounce', kind: 'charge', range: 90, minRange: 34, windup: 0.5, active: 0.4, recovery: 0.6, cooldown: 5, dmg: 1.4, dist: 80, telegraph: 'line', knock: 160, weight: 0.6, name: 'Pounce' })],
    desc: 'The Gloam learned that people open boxes. It learned to be a box. A lantern held close sometimes catches it drooling.' },
  { id: 'colossus', name: 'Dread Colossus', sprite: 'colossus', family: 'gloam', faction: 'gloam', radius: 14, mass: 6, life: 260, armor: 15, speed: 52, poise: 120,
    behavior: 'brute', aggro: 'hostile', xp: 150, res: { gloam: 75, radiance: -30, physical: 15 }, nightVision: true, tags: ['gloam', 'darkaura'], immune: ['feared', 'stunned'],
    attacks: [M({ id: 'smash', kind: 'aoe', range: 36, windup: 1, active: 0.1, recovery: 0.8, cooldown: 2.5, dmg: 2.2, radius: 44, telegraph: 'circle', knock: 300, poise: 80, name: 'Crushing Blow' }),
      { id: 'quake', kind: 'nova', range: 70, windup: 1.3, active: 0.1, recovery: 1, cooldown: 8, dmg: 1.5, element: 'gloam', radius: 90, telegraph: 'circle', knock: 200, weight: 0.5, name: 'Night Quake' }],
    desc: 'A walking mountain of gloam-stuff. It darkens the light around it.' },
  { id: 'gloamwisp', name: 'Gloamwisp', sprite: 'gloamwisp', family: 'gloam', faction: 'gloam', radius: 5, mass: 0.3, life: 16, armor: 0, speed: 90, poise: 4,
    behavior: 'caster', aggro: 'hostile', xp: 10, res: { gloam: 80, radiance: -50 }, keepAway: 110, tags: ['gloam', 'flying'], light: { radius: 1.8, color: 0xb050e0 },
    attacks: [P({ id: 'bolt', range: 160, windup: 0.5, cooldown: 2, dmg: 0.9, element: 'gloam', projectile: { speed: 140, sprite: 'gloam', light: 1.5, color: 0xb050e0 }, telegraph: 'none' })],
    desc: 'Drifting motes of dark light.' },
  { id: 'sludge', name: 'Gloam Sludge', sprite: 'sludge', family: 'gloam', faction: 'gloam', radius: 9, mass: 2, life: 60, armor: 2, speed: 42, poise: 40,
    behavior: 'brute', aggro: 'hostile', xp: 20, res: { gloam: 80, physical: 25, radiance: -40 }, tags: ['gloam'],
    attacks: [M({ id: 'engulf', windup: 0.55, dmg: 1.2, element: 'gloam', reach: 22, range: 22, statuses: [{ id: 'slowed', chance: 0.8 }] })],
    desc: 'A pool of living dark that crawls.' },
  { id: 'terror', name: 'Night Terror', sprite: 'terror', family: 'gloam', faction: 'gloam', radius: 7, mass: 2, life: 220, armor: 10, speed: 104, poise: 90,
    behavior: 'hunter', aggro: 'hostile', xp: 180, res: { gloam: 90, radiance: -40, physical: 20 }, nightVision: true, tags: ['gloam', 'terror'], immune: ['feared', 'stunned'],
    attacks: [M({ id: 'rend', windup: 0.32, dmg: 1.6, element: 'gloam', reach: 30, range: 28, arc: 2.4, telegraph: 'arc', statuses: [{ id: 'withered', chance: 0.6 }], chain: 2 }),
      M({ id: 'leap', kind: 'leap', range: 140, minRange: 50, windup: 0.5, active: 0.3, recovery: 0.4, cooldown: 4, dmg: 2, dist: 130, telegraph: 'line', weight: 1, name: 'Shadow Leap' })],
    desc: 'When your Dread runs over, the Gloam sends one of these. It does not stop. Find light.' },
  // ---------------------------------------------------------------- fen & coast
  { id: 'drowned', name: 'Drowned', sprite: 'drowned', family: 'undead', faction: 'undead', radius: 6, mass: 1.3, life: 50, armor: 4, speed: 56, poise: 25,
    behavior: 'brute', aggro: 'hostile', xp: 18, res: { frost: 40, venom: 60, storm: -25, fire: -20 }, immune: ['bleeding'],
    attacks: [M({ id: 'grasp', windup: 0.5, dmg: 1.2, reach: 22, range: 20, statuses: [{ id: 'wet', chance: 1 }, { id: 'slowed', chance: 0.5 }] })],
    desc: 'Bloated dead from the fen. They drag you down with them.' },
  { id: 'hag', name: 'Bog Hag', sprite: 'hag', family: 'human', faction: 'wild', radius: 6, mass: 1, life: 70, armor: 4, speed: 70, poise: 20,
    behavior: 'caster', aggro: 'hostile', xp: 45, res: { venom: 60 }, keepAway: 110, weapon: 'staff:wood:1:venom',
    attacks: [P({ id: 'curse', range: 170, windup: 0.7, cooldown: 3, dmg: 0.8, element: 'venom', projectile: { speed: 130, sprite: 'venom', homing: 1.5, light: 1.5, color: 0x9ad040 }, statuses: [{ id: 'weakened', chance: 0.7 }, { id: 'poisoned', chance: 0.7 }], telegraph: 'none', name: 'Hex' }),
      { id: 'leeches', kind: 'summon', range: 200, windup: 1, active: 0.1, recovery: 0.6, cooldown: 11, dmg: 0, weight: 0.8, summon: { creature: 'leech', count: 2, max: 4 }, name: 'Call the Mire' },
      { id: 'blink', kind: 'blink', range: 50, windup: 0.3, active: 0.1, recovery: 0.3, cooldown: 6, dmg: 0, dist: 90, weight: 1, name: 'Fade' }],
    desc: 'Old women of the fen who traded with the Gloam and got the worse end of it.' },
  { id: 'wisp', name: 'Will-o\'-Wisp', sprite: 'wisp', family: 'elemental', faction: 'wild', radius: 5, mass: 0.3, life: 18, armor: 0, speed: 92, poise: 4,
    behavior: 'caster', aggro: 'hostile', xp: 12, res: { storm: 80, frost: 30 }, keepAway: 100, tags: ['flying', 'lightdrawn'], light: { radius: 2.4, color: 0x8ab0ff },
    attacks: [P({ id: 'zap', range: 150, windup: 0.5, cooldown: 2.2, dmg: 1, element: 'storm', projectile: { speed: 220, sprite: 'storm', light: 1.5, color: 0xa0b8ff }, statuses: [{ id: 'shocked', chance: 0.5 }], telegraph: 'none' })],
    desc: 'Lights over the water. They lead travellers into the bog, and cannot keep away from an open lantern.' },
  { id: 'ooze', name: 'Bog Ooze', sprite: 'ooze', family: 'aquatic', faction: 'wild', radius: 7, mass: 1.2, life: 30, armor: 0, speed: 46, poise: 15,
    behavior: 'brute', aggro: 'hostile', xp: 10, res: { venom: 80, physical: 20, fire: -30 },
    attacks: [M({ id: 'acid', windup: 0.45, dmg: 1, element: 'venom', reach: 18, range: 18, statuses: [{ id: 'poisoned', chance: 0.6 }] })],
    desc: 'A bag of acid that moves toward warmth.' },
  { id: 'golem', name: 'Saltglass Golem', sprite: 'golem', family: 'construct', faction: 'wild', radius: 10, mass: 4, life: 120, armor: 20, speed: 48, poise: 90,
    behavior: 'brute', aggro: 'territorial', xp: 45, res: { venom: 100, fire: 30, storm: -40 }, immune: ['poisoned', 'bleeding', 'feared'],
    attacks: [M({ id: 'slam', kind: 'aoe', range: 32, windup: 0.9, active: 0.1, recovery: 0.8, cooldown: 2.6, dmg: 1.8, radius: 36, telegraph: 'circle', knock: 280, poise: 70, name: 'Slam' })],
    desc: 'The salt flats walk sometimes. Slowly.' },
  // ---------------------------------------------------------------- fire & frost
  { id: 'cinderling', name: 'Cinderling', sprite: 'cinderling', family: 'elemental', faction: 'wild', radius: 6, mass: 0.8, life: 32, armor: 4, speed: 76, poise: 12,
    behavior: 'caster', aggro: 'hostile', xp: 20, res: { fire: 100, frost: -50, venom: 60 }, keepAway: 110, light: { radius: 3, color: 0xff7020 }, immune: ['burning'],
    attacks: [P({ id: 'firebolt', range: 160, windup: 0.55, cooldown: 2.2, dmg: 1, element: 'fire', projectile: { speed: 160, sprite: 'fire', light: 2, color: 0xff7a30 }, statuses: [{ id: 'burning', chance: 0.4 }], telegraph: 'none' })],
    desc: 'Living embers from the Scorch. Douse them.' },
  { id: 'emberwisp', name: 'Ember Wisp', sprite: 'emberwisp', family: 'elemental', faction: 'wild', radius: 5, mass: 0.3, life: 16, armor: 0, speed: 96, poise: 4,
    behavior: 'flyer', aggro: 'hostile', xp: 10, res: { fire: 100, frost: -50 }, tags: ['flying'], light: { radius: 2.2, color: 0xff8030 }, immune: ['burning'],
    attacks: [M({ id: 'sear', windup: 0.25, dmg: 0.7, element: 'fire', reach: 16, range: 16, statuses: [{ id: 'burning', chance: 0.4 }] })],
    desc: 'Sparks with a grudge.' },
  { id: 'magma', name: 'Magma Crawler', sprite: 'magmacrawler', family: 'elemental', faction: 'wild', radius: 9, mass: 2.5, life: 70, armor: 12, speed: 46, poise: 50,
    behavior: 'brute', aggro: 'hostile', xp: 28, res: { fire: 100, frost: -40 }, tags: ['firetrail'], light: { radius: 2.5, color: 0xff5010 }, immune: ['burning'],
    attacks: [M({ id: 'bite', windup: 0.5, dmg: 1.3, element: 'fire', reach: 22, range: 22, statuses: [{ id: 'burning', chance: 0.5 }] }), P({ id: 'spit', range: 140, windup: 0.8, cooldown: 4, dmg: 1.2, element: 'fire', projectile: { speed: 130, sprite: 'fire', aoe: 26, light: 2, color: 0xff6020 }, statuses: [{ id: 'burning', chance: 1 }], weight: 0.6, name: 'Lava Spit' })],
    desc: 'Molten slugs that leave a trail of fire.' },
  { id: 'troll', name: 'Cave Troll', sprite: 'troll', family: 'beast', faction: 'wild', radius: 10, mass: 3.5, life: 120, armor: 10, speed: 60, poise: 70,
    behavior: 'brute', aggro: 'territorial', xp: 45, res: { fire: -40 }, tags: ['regenerate'],
    attacks: [M({ id: 'club', windup: 0.6, dmg: 1.5, reach: 30, range: 28, arc: 2.2, telegraph: 'arc', knock: 240, poise: 50, chain: 1 }), M({ id: 'stomp', kind: 'aoe', range: 30, windup: 0.9, active: 0.1, recovery: 0.8, cooldown: 5, dmg: 1.8, radius: 40, telegraph: 'circle', knock: 260, weight: 0.5, name: 'Stomp' })],
    desc: 'Regenerates unless the wounds are burned.' },
  { id: 'rimetroll', name: 'Rime Troll', sprite: 'rimetroll', family: 'beast', faction: 'wild', radius: 11, mass: 4, life: 140, armor: 12, speed: 58, poise: 80,
    behavior: 'brute', aggro: 'hostile', xp: 50, res: { frost: 75, fire: -50 }, tags: ['regenerate'], immune: ['chilled', 'frozen'],
    attacks: [M({ id: 'club', windup: 0.6, dmg: 1.5, element: 'frost', reach: 30, range: 28, arc: 2.2, telegraph: 'arc', knock: 240, poise: 50, statuses: [{ id: 'chilled', chance: 0.7 }] }),
      M({ id: 'stomp', kind: 'aoe', range: 30, windup: 0.9, active: 0.1, recovery: 0.8, cooldown: 5, dmg: 1.8, element: 'frost', radius: 44, telegraph: 'circle', knock: 260, statuses: [{ id: 'chilled', chance: 1 }], weight: 0.5, name: 'Frost Stomp' })],
    desc: 'Ice-crusted and tireless. Fire stops the healing.' },
  { id: 'frostwraith', name: 'Frost Wraith', sprite: 'frostwraith', family: 'undead', faction: 'undead', radius: 6, mass: 0.6, life: 40, armor: 2, speed: 80, poise: 12,
    behavior: 'caster', aggro: 'hostile', xp: 28, res: { frost: 90, fire: -40, physical: 25 }, keepAway: 120, tags: ['flying'], light: { radius: 2, color: 0x9fd8ff }, immune: ['chilled', 'frozen'],
    attacks: [P({ id: 'shard', range: 170, windup: 0.55, cooldown: 2, dmg: 1, element: 'frost', projectile: { speed: 170, sprite: 'frost', count: 3, spread: 0.3, light: 1.5, color: 0x9fd8ff }, statuses: [{ id: 'chilled', chance: 0.6 }], telegraph: 'none' }),
      { id: 'blink', kind: 'blink', range: 60, windup: 0.25, active: 0.1, recovery: 0.3, cooldown: 5, dmg: 0, dist: 100, weight: 1 },
      { id: 'nova', kind: 'nova', range: 50, windup: 0.8, active: 0.1, recovery: 0.6, cooldown: 7, dmg: 1.2, element: 'frost', radius: 56, telegraph: 'circle', statuses: [{ id: 'chilled', chance: 1 }, { id: 'chilled', chance: 1 }], weight: 0.7, name: 'Frost Nova' }],
    desc: 'The frozen dead of the north, drifting on the wind.' },
  // ---------------------------------------------------------------- humans
  { id: 'cutthroat', name: 'Ashrunner Cutthroat', sprite: 'bandit', family: 'human', faction: 'ashrunners', radius: 5, mass: 1, life: 34, armor: 4, speed: 90, poise: 14,
    behavior: 'skirmisher', aggro: 'hostile', xp: 14, weapon: 'dagger:iron:1', sight: 150,
    attacks: [M({ id: 'stab', windup: 0.28, dmg: 0.8, reach: 20, range: 20, arc: 1.2 }), M({ id: 'slash', windup: 0.32, dmg: 0.9, reach: 22, range: 22, arc: 1.8, statuses: [{ id: 'bleeding', chance: 0.25 }] }),
      P({ id: 'knife', range: 130, minRange: 50, windup: 0.5, cooldown: 4, dmg: 0.8, projectile: { speed: 220, sprite: 'knife' }, weight: 0.5 })],
    drops: [{ id: 'lampoil', chance: 0.15, min: 1, max: 1 }],
    desc: 'Fast and dirty. They strike and dance away.' },
  { id: 'brute', name: 'Ashrunner Brute', sprite: 'bandit_brute', family: 'human', faction: 'ashrunners', radius: 7, mass: 1.8, life: 60, armor: 8, speed: 72, poise: 40,
    behavior: 'brute', aggro: 'hostile', xp: 20, weapon: 'mace:iron:0',
    attacks: [M({ id: 'swing', windup: 0.5, dmg: 1.2, reach: 26, range: 24, arc: 2.2, telegraph: 'arc', knock: 180, poise: 30 }),
      M({ id: 'smash', kind: 'aoe', range: 28, windup: 0.85, active: 0.1, recovery: 0.8, cooldown: 4, dmg: 1.8, radius: 30, telegraph: 'circle', knock: 260, poise: 50, weight: 0.6, name: 'Overhead Smash' })],
    desc: 'Big, slow, and hits like a falling tree.' },
  { id: 'bowman', name: 'Ashrunner Bowman', sprite: 'bandit_archer', family: 'human', faction: 'ashrunners', radius: 5, mass: 0.9, life: 26, armor: 3, speed: 84, poise: 10,
    behavior: 'archer', aggro: 'hostile', xp: 14, weapon: 'bow:wood:0', keepAway: 120,
    attacks: [P({ id: 'arrow', range: 190, windup: 0.7, cooldown: 1.8, dmg: 1 }), P({ id: 'firearrow', range: 190, windup: 0.9, cooldown: 6, dmg: 1, element: 'fire', projectile: { speed: 180, sprite: 'firearrow', light: 1.5, color: 0xff8a30 }, statuses: [{ id: 'burning', chance: 0.8 }], weight: 0.4, name: 'Fire Arrow' })],
    desc: 'Keeps its distance. Close in fast.' },
  { id: 'chief', name: 'Ashrunner Chief', sprite: 'bandit_chief', family: 'human', faction: 'ashrunners', radius: 7, mass: 2, life: 140, armor: 14, speed: 82, poise: 60,
    behavior: 'brute', aggro: 'hostile', xp: 80, weapon: 'greatsword:steel:1',
    attacks: [M({ id: 'cleave', windup: 0.5, dmg: 1.3, reach: 32, range: 30, arc: 2.8, telegraph: 'arc', knock: 200, poise: 40, chain: 1 }),
      M({ id: 'charge', kind: 'charge', range: 150, minRange: 50, windup: 0.6, active: 0.6, recovery: 0.6, cooldown: 6, dmg: 1.6, dist: 160, telegraph: 'line', knock: 260, weight: 0.7, name: 'Shoulder Charge' }),
      { id: 'rally', kind: 'buff', range: 300, windup: 0.6, active: 0.1, recovery: 0.4, cooldown: 14, dmg: 0, radius: 120, weight: 0.6, statuses: [{ id: 'hasted', chance: 1, dur: 6 }], name: 'Rally' }],
    desc: 'Leads by being the most dangerous person in the camp.' },
  { id: 'acolyte', name: 'Choir Acolyte', sprite: 'acolyte', family: 'human', faction: 'choir', radius: 5, mass: 0.9, life: 34, armor: 3, speed: 80, poise: 12,
    behavior: 'caster', aggro: 'hostile', xp: 18, res: { gloam: 40, radiance: -20 }, keepAway: 120, weapon: 'wand:bone:0:gloam',
    attacks: [P({ id: 'gloambolt', range: 170, windup: 0.55, cooldown: 2, dmg: 1, element: 'gloam', projectile: { speed: 150, sprite: 'gloam', light: 1.5, color: 0xb050e0 }, telegraph: 'none' }),
      { id: 'snuff', kind: 'snuff', range: 160, windup: 1, active: 0.1, recovery: 0.6, cooldown: 14, dmg: 0, weight: 1.2, name: 'Hush the Flame' }],
    desc: 'Choir singers. Their hymn can smother a lantern.' },
  { id: 'zealot', name: 'Choir Zealot', sprite: 'zealot', family: 'human', faction: 'choir', radius: 6, mass: 1.3, life: 55, armor: 4, speed: 94, poise: 25,
    behavior: 'brute', aggro: 'hostile', xp: 22, res: { gloam: 40 }, tags: ['darkfury'], weapon: 'axe:blacksteel:0',
    attacks: [M({ id: 'flurry', windup: 0.3, dmg: 0.8, reach: 24, range: 22, arc: 1.8, chain: 2 }), M({ id: 'chop', windup: 0.45, dmg: 1.3, reach: 26, range: 24, arc: 1.8, telegraph: 'arc', statuses: [{ id: 'bleeding', chance: 0.4 }] })],
    desc: 'Frenzied in the dark. Light makes them falter.' },
  { id: 'cantor', name: 'Choir Cantor', sprite: 'cantor', family: 'human', faction: 'choir', radius: 6, mass: 1, life: 140, armor: 6, speed: 76, poise: 40,
    behavior: 'summoner', aggro: 'hostile', xp: 90, res: { gloam: 70 }, keepAway: 140, weapon: 'staff:gloam:0:gloam',
    attacks: [P({ id: 'darkvolley', range: 180, windup: 0.7, cooldown: 3, dmg: 0.9, element: 'gloam', projectile: { speed: 150, sprite: 'gloam', count: 3, spread: 0.35, light: 1.5, color: 0xb050e0 }, telegraph: 'none', name: 'Dark Hymn' }),
      { id: 'shades', kind: 'summon', range: 220, windup: 1, active: 0.1, recovery: 0.6, cooldown: 12, dmg: 0, weight: 1, summon: { creature: 'shade', count: 2, max: 3 }, name: 'Call the Quiet' },
      { id: 'snuff', kind: 'snuff', range: 200, windup: 0.8, active: 0.1, recovery: 0.5, cooldown: 10, dmg: 0, weight: 1, name: 'Hush the Flame' }],
    desc: 'A choir-leader. Where it sings, lights go out.' },
  { id: 'warden', name: 'Thornkin Warden', sprite: 'thornkin', family: 'plant', faction: 'thornkin', radius: 6, mass: 1.2, life: 60, armor: 8, speed: 76, poise: 25,
    behavior: 'caster', aggro: 'neutral', xp: 25, res: { venom: 60, fire: -40 }, keepAway: 110, weapon: 'staff:wood:0:venom',
    attacks: [P({ id: 'thorn', range: 160, windup: 0.5, cooldown: 2, dmg: 1, projectile: { speed: 180, sprite: 'thorn' }, statuses: [{ id: 'bleeding', chance: 0.5 }], telegraph: 'none' }),
      { id: 'roots', kind: 'aoe', range: 140, windup: 0.9, active: 0.1, recovery: 0.5, cooldown: 8, dmg: 0.6, radius: 32, telegraph: 'circle', statuses: [{ id: 'webbed', chance: 1, dur: 2 }], weight: 0.8, name: 'Grasping Roots' },
      { id: 'mend', kind: 'heal', range: 200, windup: 0.8, active: 0.1, recovery: 0.4, cooldown: 10, dmg: 0, radius: 150, weight: 0.7, name: 'Sap Mend' }],
    desc: 'Forest-folk. They leave you be — until you take an axe to their trees.' },
  { id: 'treant', name: 'Thornwalker', sprite: 'treant', family: 'plant', faction: 'thornkin', radius: 11, mass: 4, life: 110, armor: 15, speed: 46, poise: 80,
    behavior: 'brute', aggro: 'territorial', xp: 40, res: { venom: 70, physical: 15, fire: -60 }, tags: ['regenerate'],
    attacks: [M({ id: 'lash', windup: 0.6, dmg: 1.4, reach: 32, range: 30, arc: 2.4, telegraph: 'arc', knock: 220, statuses: [{ id: 'bleeding', chance: 0.4 }] }),
      M({ id: 'roots', kind: 'aoe', range: 34, windup: 0.9, active: 0.1, recovery: 0.8, cooldown: 5, dmg: 1.4, radius: 44, telegraph: 'circle', statuses: [{ id: 'webbed', chance: 1, dur: 2 }], weight: 0.6, name: 'Root Slam' })],
    desc: 'A tree that has decided to walk. Burn it.' },
  { id: 'hauler', name: 'Guild Hauler', sprite: 'guildhauler', family: 'human', faction: 'guild', radius: 6, mass: 2, life: 70, armor: 10, speed: 62, poise: 30,
    behavior: 'guard', aggro: 'neutral', xp: 0, weapon: 'mace:iron:0',
    attacks: [M({ id: 'cudgel', windup: 0.45, dmg: 0.8, reach: 24, range: 22, arc: 1.4, knock: 120 })],
    desc: 'Drives the Cinder Guild\'s carts between the hearths, and is paid by the weight that arrives.' },
  { id: 'sellsword', name: 'Guild Sellsword', sprite: 'guildguard', family: 'human', faction: 'guild', radius: 6, mass: 1.5, life: 80, armor: 16, speed: 76, poise: 34,
    behavior: 'guard', aggro: 'neutral', xp: 0, weapon: 'sword:steel:0', offhand: 'shield:iron:0',
    attacks: [M({ id: 'cut', windup: 0.35, dmg: 1.1, reach: 26, range: 24, arc: 1.8, telegraph: 'arc', chain: 1 })],
    desc: 'Two silver a day, one meal, and a share of anything the Guild can sell.' },
  { id: 'guard', name: 'Hearthward Guard', sprite: 'hearthguard', family: 'human', faction: 'hearthward', radius: 6, mass: 1.5, life: 90, armor: 20, speed: 80, poise: 40,
    behavior: 'guard', aggro: 'neutral', xp: 30, weapon: 'spear:steel:0',
    attacks: [M({ id: 'thrust', windup: 0.35, dmg: 1.2, reach: 34, range: 32, arc: 0.8, knock: 160 })],
    desc: 'Keepers of the hearthfires.' },
  { id: 'villager', name: 'Villager', sprite: 'villager', family: 'human', faction: 'neutral', radius: 5, mass: 1, life: 40, armor: 2, speed: 64, poise: 8,
    behavior: 'wildlife', aggro: 'timid', xp: 0, attacks: [M({ id: 'shove', windup: 0.45, dmg: 0.4, reach: 20, range: 18 })],
    desc: 'Folk of the hearth-towns.' },
];

export { M as meleeAtk, P as projAtk };

export const CREATURE_BY_ID: Record<string, CreatureDef> = {};
for (const c of CREATURES) CREATURE_BY_ID[c.id] = c;

// ------------------------------------------------------------------ spawn tables

export interface SpawnGroup {
  members: [string, number, number][];
  weight: number;
  minDanger?: number;
  maxDanger?: number;
}

const G = (members: [string, number, number][], weight: number, minDanger?: number, maxDanger?: number): SpawnGroup => ({ members, weight, minDanger, maxDanger });

export const SPAWN_TABLES: Record<string, { day: SpawnGroup[]; night: SpawnGroup[] }> = {
  hollowpine: {
    day: [G([['wolf', 2, 3]], 3), G([['boar', 1, 1]], 2), G([['deer', 1, 2]], 3), G([['crow', 2, 3]], 1), G([['cutthroat', 1, 2], ['bowman', 0, 1]], 1.5), G([['brute', 1, 1], ['cutthroat', 1, 1]], 0.6, 2), G([['bear', 1, 1]], 0.7, 2)],
    night: [G([['wolf', 2, 4]], 2.5), G([['gloamhound', 2, 3]], 2), G([['mite', 4, 6]], 3), G([['hollow', 1, 1]], 1.5), G([['cutthroat', 1, 2]], 0.5), G([['bat', 2, 4]], 1)],
  },
  gravenmoor: {
    day: [G([['crow', 2, 4]], 2), G([['wolf', 2, 3]], 2), G([['skeleton', 2, 3]], 1), G([['cutthroat', 1, 2], ['bowman', 1, 1]], 1), G([['gravecaller', 1, 1], ['skeleton', 1, 2]], 0.5, 2)],
    night: [G([['skeleton', 2, 4], ['skeleton_archer', 0, 1]], 4), G([['wight', 1, 1], ['skeleton', 1, 2]], 1, 2), G([['shade', 1, 2]], 2), G([['mite', 4, 6]], 1)],
  },
  fen: {
    day: [G([['leech', 2, 3]], 2), G([['drowned', 1, 2]], 2), G([['wisp', 1, 1]], 1.5), G([['crow', 2, 3]], 1), G([['ooze', 1, 2]], 1.5), G([['hag', 1, 1]], 0.4, 3)],
    night: [G([['drowned', 2, 3]], 3), G([['wisp', 1, 2]], 2), G([['leech', 2, 3]], 2), G([['hag', 1, 1], ['leech', 1, 2]], 0.7, 3), G([['gloomling', 3, 5]], 1)],
  },
  steppe: {
    day: [G([['stalker', 1, 1]], 2), G([['boar', 1, 2]], 2), G([['wolf', 2, 4]], 2), G([['cutthroat', 1, 3], ['bowman', 1, 2]], 2), G([['brute', 1, 1], ['bowman', 1, 2], ['cutthroat', 1, 1]], 1, 3), G([['crow', 2, 4]], 1), G([['deer', 2, 3]], 1.5)],
    night: [G([['wolf', 3, 4]], 3), G([['gloamhound', 2, 3]], 2), G([['mite', 4, 7]], 2), G([['hollow', 1, 2]], 1), G([['stalker', 1, 2]], 1)],
  },
  thornwild: {
    day: [G([['spider', 2, 3]], 3), G([['bear', 1, 1]], 2), G([['treant', 1, 1]], 1), G([['wolf', 2, 3]], 1), G([['warden', 1, 2]], 1), G([['broodmother', 1, 1], ['spiderling', 2, 3]], 0.3, 4)],
    night: [G([['spider', 2, 4]], 3), G([['gloamhound', 2, 3]], 2), G([['shade', 1, 2]], 1), G([['treant', 1, 1]], 1), G([['bat', 3, 5]], 1)],
  },
  frostmarch: {
    day: [G([['rimewolf', 2, 4]], 3), G([['rimetroll', 1, 1]], 1), G([['frostwraith', 1, 1]], 1.5), G([['goat', 1, 2]], 1)],
    night: [G([['rimewolf', 3, 4]], 3), G([['frostwraith', 1, 2]], 2), G([['shade', 1, 2]], 1), G([['rimetroll', 1, 1]], 1)],
  },
  cinderreach: {
    day: [G([['cinderling', 1, 3]], 3), G([['beetle', 3, 5]], 2), G([['magma', 1, 1]], 1.5), G([['emberwisp', 1, 3]], 1)],
    night: [G([['cinderling', 2, 3]], 2), G([['hollow', 1, 2]], 2), G([['beetle', 3, 6]], 2), G([['emberwisp', 2, 3]], 2), G([['colossus', 1, 1]], 0.15, 6)],
  },
  coast: {
    day: [G([['crab', 2, 3]], 3), G([['drowned', 1, 1]], 1), G([['crow', 2, 3]], 1), G([['cutthroat', 1, 2], ['bowman', 1, 1]], 1), G([['golem', 1, 1]], 0.5, 3)],
    night: [G([['drowned', 2, 3]], 3), G([['crab', 2, 3]], 1), G([['wisp', 1, 2]], 1), G([['shade', 1, 2]], 1)],
  },
  barrens: {
    day: [G([['skeleton', 2, 4]], 2), G([['skeleton_knight', 1, 2], ['skeleton_archer', 1, 1]], 1), G([['gravecaller', 1, 1], ['skeleton', 2, 3]], 1), G([['hollow', 1, 2]], 1), G([['sentinel', 1, 1]], 0.5)],
    night: [G([['shade', 2, 3]], 3), G([['pale_knight', 1, 1]], 1), G([['skeleton_knight', 1, 2], ['skeleton', 1, 2]], 2), G([['colossus', 1, 1]], 0.3)],
  },
  gloamreach: {
    day: [G([['gloamhound', 2, 4]], 3), G([['shade', 2, 3]], 3), G([['gloomling', 4, 7]], 2), G([['sludge', 1, 2]], 1.5), G([['colossus', 1, 1]], 0.6), G([['gloamwisp', 2, 3]], 1.5)],
    night: [G([['gloamhound', 3, 4]], 3), G([['shade', 2, 4]], 3), G([['gloomling', 5, 8]], 2), G([['sludge', 1, 2]], 1), G([['colossus', 1, 1]], 0.8), G([['gloamwisp', 2, 4]], 1.5)],
  },
  highlands: {
    day: [G([['goat', 1, 3]], 2), G([['wolf', 2, 3]], 2), G([['bear', 1, 1]], 1.5), G([['cutthroat', 1, 2], ['bowman', 1, 1]], 1), G([['crow', 2, 3]], 1), G([['troll', 1, 1]], 0.4, 3)],
    night: [G([['wolf', 2, 4]], 2), G([['gloamhound', 2, 3]], 2), G([['hollow', 1, 1]], 1), G([['shade', 1, 2]], 1), G([['bat', 2, 4]], 1)],
  },
};

/** Faction groups for POI markers. */
export const FACTION_GROUPS: Record<string, SpawnGroup[]> = {
  ashrunners: [G([['cutthroat', 1, 2], ['bowman', 1, 1]], 2), G([['brute', 1, 1], ['cutthroat', 1, 1]], 1.5), G([['bowman', 1, 2]], 1)],
  undead: [G([['skeleton', 2, 3]], 2), G([['skeleton', 1, 2], ['skeleton_archer', 1, 1]], 2), G([['skeleton_knight', 1, 1], ['skeleton', 1, 1]], 1, 3)],
  gloam: [G([['gloamhound', 2, 3]], 2), G([['shade', 1, 2]], 2), G([['hollow', 1, 2]], 1.5), G([['gloomling', 3, 5]], 1)],
  choir: [G([['acolyte', 1, 2], ['zealot', 1, 1]], 2), G([['zealot', 2, 2]], 1), G([['acolyte', 2, 2]], 1)],
  pale: [G([['skeleton_knight', 1, 2], ['skeleton_archer', 1, 1]], 2), G([['pale_knight', 1, 1]], 1, 5), G([['sentinel', 1, 1]], 0.6, 4)],
  beast: [G([['wolf', 2, 3]], 2), G([['bear', 1, 1]], 1), G([['boar', 1, 2]], 1)],
  elemental: [G([['cinderling', 1, 2]], 2), G([['beetle', 3, 4]], 1), G([['emberwisp', 2, 2]], 1)],
};

/** Elite pool: which creatures can become elite leaders of POIs, by family hint. */
export const ELITE_LEADERS: Record<string, string[]> = {
  ashrunners: ['chief'],
  beast: ['bear', 'wolf', 'boar', 'stalker', 'troll'],
  undead: ['wight', 'skeleton_knight', 'gravecaller'],
  gloam: ['colossus', 'hollow'],
  choir: ['cantor'],
  pale: ['pale_knight'],
  elemental: ['magma', 'cinderling'],
  insect: ['broodmother'],
};

// ------------------------------------------------------------------ elite modifiers

export interface EliteMod {
  id: string;
  name: string;
  desc: string;
  color: number;
}

export const ELITE_MODS: EliteMod[] = [
  { id: 'swift', name: 'Swift', desc: 'Moves and attacks faster.', color: 0xf0e0a0 },
  { id: 'brutal', name: 'Brutal', desc: 'Deals much more damage.', color: 0xe06040 },
  { id: 'armored', name: 'Armoured', desc: 'Heavily armoured and hard to stagger.', color: 0xa0a0b0 },
  { id: 'vampiric', name: 'Vampiric', desc: 'Heals from the damage it deals.', color: 0xc02040 },
  { id: 'molten', name: 'Molten', desc: 'Attacks burn; leaves fire in its wake.', color: 0xff7020 },
  { id: 'frozen', name: 'Frozen', desc: 'Attacks chill; its presence slows.', color: 0x9fd8ff },
  { id: 'storming', name: 'Storming', desc: 'Calls lightning around itself.', color: 0xb0a0ff },
  { id: 'gloamtouched', name: 'Gloam-touched', desc: 'Darkness clings to it, dimming your light.', color: 0xb050e0 },
  { id: 'regenerating', name: 'Regenerating', desc: 'Rapidly heals unless burned.', color: 0x80e080 },
  { id: 'thorned', name: 'Thorned', desc: 'Reflects melee damage.', color: 0x8a7040 },
  { id: 'vengeful', name: 'Vengeful', desc: 'Explodes when slain.', color: 0xff9040 },
  { id: 'shielded', name: 'Warded', desc: 'A ward absorbs damage until broken; it recharges.', color: 0xffe0a0 },
];

export const ELITE_MOD_BY_ID: Record<string, EliteMod> = {};
for (const m of ELITE_MODS) ELITE_MOD_BY_ID[m.id] = m;
