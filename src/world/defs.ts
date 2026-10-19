/**
 * Tile-level world vocabulary: ground materials, walls and placed objects.
 * IDs are explicit and stable because saves store them.
 */

export type Footstep = 'grass' | 'dirt' | 'stone' | 'water' | 'snow' | 'wood' | 'sand' | 'ash' | 'mud';

export interface GroundDef {
  id: number;
  key: string;
  name: string;
  walk: boolean;
  speed: number;
  /** Blending priority: higher materials bleed over lower ones at borders. */
  priority: number;
  liquid?: boolean;
  wet?: boolean;
  hazard?: 'lava' | 'bog' | 'gloam' | 'cold';
  flammable?: boolean;
  slippery?: boolean;
  footstep: Footstep;
  map: string;
  light?: { radius: number; color: number };
}

export const G = {
  DeepWater: 0, Water: 1, Shallows: 2, Sand: 3, Grass: 4, Moss: 5, Dirt: 6, Road: 7, Stone: 8,
  Snow: 9, Ice: 10, Ash: 11, Basalt: 12, Lava: 13, Mud: 14, Bog: 15, DryGrass: 16, Heather: 17,
  GloamSoil: 18, Saltflat: 19, Cobble: 20, WoodFloor: 21, StoneFloor: 22, Farmland: 23, Gravel: 24,
  Tundra: 25, Thornfloor: 26, Bridge: 27, CaveFloor: 28, AuricFloor: 29, BlackSand: 30, Rug: 31,
  Carpet: 32, Sludge: 33,
} as const;

const gd = (d: GroundDef) => d;
export const GROUNDS: GroundDef[] = [
  gd({ id: 0, key: 'deepwater', name: 'Deep Water', walk: false, speed: 0, priority: 0, liquid: true, wet: true, footstep: 'water', map: '#0e1c2b' }),
  gd({ id: 1, key: 'water', name: 'Water', walk: false, speed: 0, priority: 1, liquid: true, wet: true, footstep: 'water', map: '#173149' }),
  gd({ id: 2, key: 'shallows', name: 'Shallows', walk: true, speed: 0.62, priority: 2, liquid: true, wet: true, footstep: 'water', map: '#28506a' }),
  gd({ id: 3, key: 'sand', name: 'Sand', walk: true, speed: 0.92, priority: 6, footstep: 'sand', map: '#8f8160' }),
  gd({ id: 4, key: 'grass', name: 'Grass', walk: true, speed: 1, priority: 12, footstep: 'grass', map: '#3f5530' }),
  gd({ id: 5, key: 'moss', name: 'Mossy Ground', walk: true, speed: 1, priority: 11, footstep: 'grass', map: '#334729' }),
  gd({ id: 6, key: 'dirt', name: 'Dirt', walk: true, speed: 1, priority: 8, footstep: 'dirt', map: '#4f3a27' }),
  gd({ id: 7, key: 'road', name: 'Road', walk: true, speed: 1.12, priority: 9, footstep: 'dirt', map: '#7a6448' }),
  gd({ id: 8, key: 'stone', name: 'Stone', walk: true, speed: 1, priority: 7, footstep: 'stone', map: '#5a5658' }),
  gd({ id: 9, key: 'snow', name: 'Snow', walk: true, speed: 0.85, priority: 14, footstep: 'snow', map: '#c4d0d8' }),
  gd({ id: 10, key: 'ice', name: 'Ice', walk: true, speed: 1.05, priority: 4, slippery: true, footstep: 'stone', map: '#8fb5cc' }),
  gd({ id: 11, key: 'ash', name: 'Ash', walk: true, speed: 0.95, priority: 13, footstep: 'ash', map: '#5d585b' }),
  gd({ id: 12, key: 'basalt', name: 'Basalt', walk: true, speed: 1, priority: 5, footstep: 'stone', map: '#2a2526' }),
  gd({ id: 13, key: 'lava', name: 'Lava', walk: false, speed: 0, priority: 3, liquid: true, hazard: 'lava', footstep: 'stone', map: '#c2410f', light: { radius: 3, color: 0xff6a20 } }),
  gd({ id: 14, key: 'mud', name: 'Mud', walk: true, speed: 0.8, priority: 7, footstep: 'mud', map: '#3a2f22' }),
  gd({ id: 15, key: 'bog', name: 'Bog Water', walk: true, speed: 0.55, priority: 3, liquid: true, wet: true, hazard: 'bog', footstep: 'water', map: '#2a3a2a' }),
  gd({ id: 16, key: 'drygrass', name: 'Dry Grass', walk: true, speed: 1, priority: 12, flammable: true, footstep: 'grass', map: '#8a7a45' }),
  gd({ id: 17, key: 'heather', name: 'Heather', walk: true, speed: 0.95, priority: 12, flammable: true, footstep: 'grass', map: '#4e3a48' }),
  gd({ id: 18, key: 'gloamsoil', name: 'Gloam-blighted Soil', walk: true, speed: 0.95, priority: 15, hazard: 'gloam', footstep: 'ash', map: '#2b1a35' }),
  gd({ id: 19, key: 'saltflat', name: 'Salt Flat', walk: true, speed: 1, priority: 6, footstep: 'sand', map: '#a9b4ae' }),
  gd({ id: 20, key: 'cobble', name: 'Cobblestones', walk: true, speed: 1.1, priority: 10, footstep: 'stone', map: '#6b6462' }),
  gd({ id: 21, key: 'woodfloor', name: 'Wooden Floor', walk: true, speed: 1, priority: 20, footstep: 'wood', map: '#6a4a2d' }),
  gd({ id: 22, key: 'stonefloor', name: 'Flagstones', walk: true, speed: 1, priority: 19, footstep: 'stone', map: '#4c4749' }),
  gd({ id: 23, key: 'farmland', name: 'Tilled Earth', walk: true, speed: 0.92, priority: 9, footstep: 'dirt', map: '#4a3523' }),
  gd({ id: 24, key: 'gravel', name: 'Gravel', walk: true, speed: 1, priority: 6, footstep: 'stone', map: '#57524f' }),
  gd({ id: 25, key: 'tundra', name: 'Frozen Grass', walk: true, speed: 0.95, priority: 11, footstep: 'snow', map: '#6d7a6e' }),
  gd({ id: 26, key: 'thornfloor', name: 'Thorn Litter', walk: true, speed: 0.95, priority: 11, footstep: 'grass', map: '#2a2a1a' }),
  gd({ id: 27, key: 'bridge', name: 'Bridge', walk: true, speed: 1.05, priority: 30, footstep: 'wood', map: '#8a6a44' }),
  gd({ id: 28, key: 'cavefloor', name: 'Cave Floor', walk: true, speed: 1, priority: 5, footstep: 'stone', map: '#3a3436' }),
  gd({ id: 29, key: 'auricfloor', name: 'Auric Tiles', walk: true, speed: 1, priority: 21, footstep: 'stone', map: '#7a6a44' }),
  gd({ id: 30, key: 'blacksand', name: 'Black Sand', walk: true, speed: 0.92, priority: 6, footstep: 'sand', map: '#2e2a2b' }),
  gd({ id: 31, key: 'rug', name: 'Rug', walk: true, speed: 1, priority: 25, footstep: 'wood', map: '#6a2a2a' }),
  gd({ id: 32, key: 'carpet', name: 'Faded Carpet', walk: true, speed: 1, priority: 24, footstep: 'wood', map: '#4a2a4a' }),
  gd({ id: 33, key: 'sludge', name: 'Gloam Sludge', walk: true, speed: 0.6, priority: 3, liquid: true, hazard: 'gloam', footstep: 'mud', map: '#2a1430' }),
];

export interface WallDef {
  id: number;
  key: string;
  name: string;
  map: string;
  /** Can be broken by attacks (cracked walls hide secrets). */
  breakable?: boolean;
  /** Mountain-type walls render as natural rock instead of masonry. */
  natural?: boolean;
}

export const W = {
  None: 0, Rock: 1, StoneBrick: 2, Ruin: 3, Wood: 4, Palisade: 5, Cave: 6, Ice: 7, Auric: 8,
  Hedge: 9, Basalt: 10, GloamCrystal: 11, Cracked: 12, Snowrock: 13, Iron: 14,
} as const;

export const WALLS: WallDef[] = [
  { id: 0, key: 'none', name: '', map: '' },
  { id: 1, key: 'rock', name: 'Cliff', map: '#3d393b', natural: true },
  { id: 2, key: 'stonebrick', name: 'Stone Wall', map: '#2b2729' },
  { id: 3, key: 'ruin', name: 'Ruined Wall', map: '#5a5452' },
  { id: 4, key: 'wood', name: 'Timber Wall', map: '#4a3322' },
  { id: 5, key: 'palisade', name: 'Palisade', map: '#5a4128' },
  { id: 6, key: 'cave', name: 'Cave Wall', map: '#252022', natural: true },
  { id: 7, key: 'ice', name: 'Ice Wall', map: '#7aa2bb', natural: true },
  { id: 8, key: 'auric', name: 'Auric Wall', map: '#5c4e30' },
  { id: 9, key: 'hedge', name: 'Thorn Hedge', map: '#1e2a16', natural: true },
  { id: 10, key: 'basalt', name: 'Basalt Cliff', map: '#151213', natural: true },
  { id: 11, key: 'gloamcrystal', name: 'Gloam Crystal', map: '#3a1a4a', natural: true },
  { id: 12, key: 'cracked', name: 'Cracked Wall', map: '#2b2729', breakable: true },
  { id: 13, key: 'snowrock', name: 'Snowy Cliff', map: '#a8b5bf', natural: true },
  { id: 14, key: 'iron', name: 'Iron Bars', map: '#3a3a40' },
];

export type ObjKind =
  | 'tree' | 'plant' | 'herb' | 'rock' | 'ore' | 'deco' | 'furniture' | 'container' | 'door'
  | 'light' | 'station' | 'interact' | 'trap' | 'structure';

export interface ObjDef {
  id: number;
  key: string;
  name: string;
  kind: ObjKind;
  /** Collision radius in pixels (0 = passable). 99 = whole tile. */
  solid: number;
  /** Rendered as a y-sorted standing sprite (else flat decal baked into ground). */
  tall: boolean;
  variants: number;
  blocksLight?: boolean;
  canopy?: boolean;
  flammable?: boolean;
  harvest?: { item: string; qty: [number, number]; time: number; regrowHours?: number; xp?: number; tool?: 'axe' | 'pick' };
  interact?: string;
  light?: { radius: number; color: number; flicker?: number; onlyLit?: boolean };
  /** Hit points for breakables. */
  hp?: number;
  /** Damage dealt on contact (thorns). */
  contactDamage?: number;
  /** Placed on water tiles. */
  aquatic?: boolean;
  /** Only harvestable / visible at night. */
  nocturnal?: boolean;
  /** Stealth: actors standing in this are harder to see. */
  conceal?: boolean;
}

let nextCheck = 0;
const od = (d: ObjDef): ObjDef => {
  if (d.id <= nextCheck && d.id !== 0) throw new Error('Object ids must increase: ' + d.key);
  nextCheck = d.id;
  return d;
};

export const OBJECTS: ObjDef[] = [
  od({ id: 0, key: 'none', name: '', kind: 'deco', solid: 0, tall: false, variants: 1 }),
  // Trees
  od({ id: 1, key: 'pine', name: 'Hollowpine', kind: 'tree', solid: 4, tall: true, variants: 4, canopy: true, flammable: true, harvest: { item: 'wood', qty: [2, 3], time: 1.6, tool: 'axe', regrowHours: 240 } }),
  od({ id: 2, key: 'birch', name: 'Ashbirch', kind: 'tree', solid: 3, tall: true, variants: 3, canopy: true, flammable: true, harvest: { item: 'wood', qty: [1, 3], time: 1.4, tool: 'axe', regrowHours: 240 } }),
  od({ id: 3, key: 'oak', name: 'Greyoak', kind: 'tree', solid: 5, tall: true, variants: 3, canopy: true, flammable: true, harvest: { item: 'wood', qty: [3, 4], time: 2, tool: 'axe', regrowHours: 300 } }),
  od({ id: 4, key: 'deadtree', name: 'Dead Tree', kind: 'tree', solid: 3, tall: true, variants: 4, flammable: true, harvest: { item: 'wood', qty: [1, 2], time: 1, tool: 'axe', regrowHours: 400 } }),
  od({ id: 5, key: 'ashpine', name: 'Ashen Pine', kind: 'tree', solid: 4, tall: true, variants: 3, canopy: true, flammable: true, harvest: { item: 'wood', qty: [2, 3], time: 1.6, tool: 'axe', regrowHours: 240 } }),
  od({ id: 6, key: 'cypress', name: 'Fen Cypress', kind: 'tree', solid: 4, tall: true, variants: 3, canopy: true, harvest: { item: 'wood', qty: [2, 3], time: 1.6, tool: 'axe', regrowHours: 240 } }),
  od({ id: 7, key: 'thornwood', name: 'Thornwood', kind: 'tree', solid: 6, tall: true, variants: 3, canopy: true, harvest: { item: 'wood', qty: [3, 5], time: 2.4, tool: 'axe', regrowHours: 400 } }),
  od({ id: 8, key: 'snowpine', name: 'Frostpine', kind: 'tree', solid: 4, tall: true, variants: 3, canopy: true, harvest: { item: 'wood', qty: [2, 3], time: 1.8, tool: 'axe', regrowHours: 260 } }),
  od({ id: 9, key: 'petrified', name: 'Petrified Tree', kind: 'tree', solid: 4, tall: true, variants: 3, harvest: { item: 'stone', qty: [1, 2], time: 2, tool: 'pick', regrowHours: 9999 } }),
  od({ id: 10, key: 'gloamtree', name: 'Gloam-touched Tree', kind: 'tree', solid: 4, tall: true, variants: 3, canopy: true, light: { radius: 1.6, color: 0xa040c0, flicker: 0.1 } }),
  od({ id: 11, key: 'charred', name: 'Charred Tree', kind: 'tree', solid: 3, tall: true, variants: 3, harvest: { item: 'charcoal', qty: [1, 2], time: 1, tool: 'axe', regrowHours: 9999 } }),
  od({ id: 12, key: 'willow', name: 'Weeping Willow', kind: 'tree', solid: 4, tall: true, variants: 2, canopy: true, harvest: { item: 'wood', qty: [2, 3], time: 1.6, tool: 'axe', regrowHours: 240 } }),
  od({ id: 13, key: 'emberwood', name: 'Emberwood', kind: 'tree', solid: 4, tall: true, variants: 2, canopy: true, light: { radius: 2.4, color: 0xff8a30, flicker: 0.15 }, harvest: { item: 'emberwood', qty: [1, 2], time: 2.2, tool: 'axe', regrowHours: 480, xp: 8 } }),
  od({ id: 14, key: 'saltpine', name: 'Saltwind Pine', kind: 'tree', solid: 3, tall: true, variants: 3, canopy: true, harvest: { item: 'wood', qty: [1, 3], time: 1.5, tool: 'axe', regrowHours: 240 } }),
  // Plants
  od({ id: 20, key: 'bush', name: 'Bush', kind: 'plant', solid: 0, tall: true, variants: 3, flammable: true, conceal: true }),
  od({ id: 21, key: 'berrybush', name: 'Duskberry Bush', kind: 'plant', solid: 0, tall: true, variants: 2, flammable: true, harvest: { item: 'duskberry', qty: [2, 4], time: 0.6, regrowHours: 72 } }),
  od({ id: 22, key: 'fern', name: 'Fern', kind: 'plant', solid: 0, tall: true, variants: 3, conceal: true }),
  od({ id: 23, key: 'reeds', name: 'Reeds', kind: 'plant', solid: 0, tall: true, variants: 3, conceal: true, flammable: true }),
  od({ id: 24, key: 'thornbush', name: 'Thornbush', kind: 'plant', solid: 5, tall: true, variants: 2, contactDamage: 3, flammable: true }),
  od({ id: 25, key: 'tallgrass', name: 'Tall Grass', kind: 'plant', solid: 0, tall: true, variants: 3, flammable: true, conceal: true }),
  od({ id: 26, key: 'mushrooms', name: 'Pale Mushrooms', kind: 'herb', solid: 0, tall: false, variants: 2, harvest: { item: 'palecap', qty: [1, 3], time: 0.5, regrowHours: 96 } }),
  od({ id: 27, key: 'glowcap', name: 'Glowcap Cluster', kind: 'herb', solid: 0, tall: false, variants: 2, light: { radius: 1.8, color: 0x50c8b0, flicker: 0.05 }, harvest: { item: 'glowcap', qty: [1, 2], time: 0.6, regrowHours: 120 } }),
  od({ id: 28, key: 'heatherbush', name: 'Heather', kind: 'plant', solid: 0, tall: true, variants: 2, flammable: true, conceal: true }),
  od({ id: 29, key: 'snowshrub', name: 'Frost Shrub', kind: 'plant', solid: 0, tall: true, variants: 2 }),
  od({ id: 30, key: 'ashthistle', name: 'Ash Thistle', kind: 'plant', solid: 0, tall: true, variants: 2, contactDamage: 1 }),
  od({ id: 31, key: 'gloambloom', name: 'Gloambloom', kind: 'plant', solid: 0, tall: true, variants: 2, light: { radius: 1.3, color: 0xc060e0 } }),
  od({ id: 32, key: 'lilypad', name: 'Lily Pads', kind: 'plant', solid: 0, tall: false, variants: 3, aquatic: true }),
  od({ id: 33, key: 'cattail', name: 'Cattails', kind: 'plant', solid: 0, tall: true, variants: 2, conceal: true }),
  od({ id: 34, key: 'flowers', name: 'Wildflowers', kind: 'plant', solid: 0, tall: false, variants: 4 }),
  od({ id: 35, key: 'drytuft', name: 'Dry Tuft', kind: 'plant', solid: 0, tall: false, variants: 3, flammable: true }),
  // Herbs (alchemy reagents)
  od({ id: 40, key: 'ashbloom', name: 'Ashbloom', kind: 'herb', solid: 0, tall: false, variants: 1, harvest: { item: 'ashbloom', qty: [1, 2], time: 0.5, regrowHours: 96, xp: 2 } }),
  od({ id: 41, key: 'bogmyrtle', name: 'Bogmyrtle', kind: 'herb', solid: 0, tall: false, variants: 1, harvest: { item: 'bogmyrtle', qty: [1, 2], time: 0.5, regrowHours: 96, xp: 2 } }),
  od({ id: 42, key: 'gloomcap', name: 'Gloomcap', kind: 'herb', solid: 0, tall: false, variants: 1, harvest: { item: 'gloomcap', qty: [1, 2], time: 0.5, regrowHours: 96, xp: 3 } }),
  od({ id: 43, key: 'frostwort', name: 'Frostwort', kind: 'herb', solid: 0, tall: false, variants: 1, harvest: { item: 'frostwort', qty: [1, 2], time: 0.5, regrowHours: 96, xp: 3 } }),
  od({ id: 44, key: 'emberroot', name: 'Emberroot', kind: 'herb', solid: 0, tall: false, variants: 1, light: { radius: 0.9, color: 0xff7020 }, harvest: { item: 'emberroot', qty: [1, 2], time: 0.6, regrowHours: 120, xp: 4 } }),
  od({ id: 45, key: 'saltleaf', name: 'Saltleaf', kind: 'herb', solid: 0, tall: false, variants: 1, harvest: { item: 'saltleaf', qty: [1, 2], time: 0.5, regrowHours: 96, xp: 2 } }),
  od({ id: 46, key: 'wolfsbane', name: 'Wolfsbane', kind: 'herb', solid: 0, tall: false, variants: 1, harvest: { item: 'wolfsbane', qty: [1, 2], time: 0.5, regrowHours: 96, xp: 3 } }),
  od({ id: 47, key: 'moonpetal', name: 'Moonpetal', kind: 'herb', solid: 0, tall: false, variants: 1, nocturnal: true, light: { radius: 1.2, color: 0xb0c8ff }, harvest: { item: 'moonpetal', qty: [1, 1], time: 0.6, regrowHours: 120, xp: 6 } }),
  od({ id: 48, key: 'sunmoss', name: 'Sunmoss', kind: 'herb', solid: 0, tall: false, variants: 1, light: { radius: 0.8, color: 0xffd060 }, harvest: { item: 'sunmoss', qty: [1, 2], time: 0.6, regrowHours: 120, xp: 5 } }),
  od({ id: 49, key: 'thornberry', name: 'Thornberry', kind: 'herb', solid: 0, tall: false, variants: 1, harvest: { item: 'thornberry', qty: [1, 3], time: 0.5, regrowHours: 96, xp: 2 } }),
  od({ id: 50, key: 'graveroot', name: 'Graveroot', kind: 'herb', solid: 0, tall: false, variants: 1, harvest: { item: 'graveroot', qty: [1, 2], time: 0.6, regrowHours: 120, xp: 3 } }),
  // Rocks
  od({ id: 60, key: 'rock', name: 'Rock', kind: 'rock', solid: 4, tall: true, variants: 4, harvest: { item: 'stone', qty: [1, 2], time: 1.2, tool: 'pick', regrowHours: 600 } }),
  od({ id: 61, key: 'boulder', name: 'Boulder', kind: 'rock', solid: 7, tall: true, variants: 3, blocksLight: false }),
  od({ id: 62, key: 'mossrock', name: 'Mossy Boulder', kind: 'rock', solid: 6, tall: true, variants: 3 }),
  od({ id: 63, key: 'snowrock', name: 'Snow-capped Rock', kind: 'rock', solid: 5, tall: true, variants: 3 }),
  od({ id: 64, key: 'basaltrock', name: 'Basalt Column', kind: 'rock', solid: 5, tall: true, variants: 3 }),
  od({ id: 65, key: 'saltcrystal', name: 'Saltglass Spire', kind: 'rock', solid: 4, tall: true, variants: 3, light: { radius: 1.2, color: 0x9fe0dc }, harvest: { item: 'saltglass', qty: [1, 2], time: 1.4, tool: 'pick', regrowHours: 600, xp: 5 } }),
  od({ id: 66, key: 'gloamcrystal', name: 'Gloam Crystal', kind: 'rock', solid: 4, tall: true, variants: 3, light: { radius: 1.8, color: 0xb050d8, flicker: 0.08 }, harvest: { item: 'gloamshard', qty: [1, 2], time: 1.6, tool: 'pick', regrowHours: 600, xp: 8 } }),
  od({ id: 67, key: 'standingstone', name: 'Standing Stone', kind: 'rock', solid: 5, tall: true, variants: 3 }),
  od({ id: 68, key: 'pebbles', name: 'Pebbles', kind: 'deco', solid: 0, tall: false, variants: 4 }),
  od({ id: 69, key: 'icechunk', name: 'Ice Chunk', kind: 'rock', solid: 5, tall: true, variants: 2 }),
  // Ores
  od({ id: 70, key: 'ironvein', name: 'Iron Vein', kind: 'ore', solid: 6, tall: true, variants: 2, harvest: { item: 'ironore', qty: [1, 3], time: 2, tool: 'pick', regrowHours: 480, xp: 5 } }),
  od({ id: 71, key: 'silvervein', name: 'Silver Vein', kind: 'ore', solid: 6, tall: true, variants: 2, harvest: { item: 'silverore', qty: [1, 2], time: 2.2, tool: 'pick', regrowHours: 600, xp: 8 } }),
  od({ id: 72, key: 'embervein', name: 'Emberstone Vein', kind: 'ore', solid: 6, tall: true, variants: 2, light: { radius: 1.8, color: 0xff6a20, flicker: 0.12 }, harvest: { item: 'emberstone', qty: [1, 2], time: 2.4, tool: 'pick', regrowHours: 600, xp: 12 } }),
  od({ id: 73, key: 'starvein', name: 'Starmetal Vein', kind: 'ore', solid: 6, tall: true, variants: 2, light: { radius: 1.6, color: 0x80a8ff, flicker: 0.05 }, harvest: { item: 'starore', qty: [1, 2], time: 2.8, tool: 'pick', regrowHours: 800, xp: 20 } }),
  od({ id: 74, key: 'frostvein', name: 'Rime Crystal', kind: 'ore', solid: 5, tall: true, variants: 2, light: { radius: 1.4, color: 0x9fd8ff }, harvest: { item: 'rimecrystal', qty: [1, 2], time: 2.2, tool: 'pick', regrowHours: 600, xp: 10 } }),
  od({ id: 75, key: 'blackvein', name: 'Blacksteel Seam', kind: 'ore', solid: 6, tall: true, variants: 2, harvest: { item: 'blackore', qty: [1, 2], time: 2.6, tool: 'pick', regrowHours: 700, xp: 14 } }),
  // Decoration
  od({ id: 80, key: 'bones', name: 'Bones', kind: 'deco', solid: 0, tall: false, variants: 4 }),
  od({ id: 81, key: 'skullpile', name: 'Skull Pile', kind: 'deco', solid: 4, tall: true, variants: 2 }),
  od({ id: 82, key: 'gravestone', name: 'Gravestone', kind: 'deco', solid: 4, tall: true, variants: 4, interact: 'read_grave' }),
  od({ id: 83, key: 'pillar', name: 'Broken Pillar', kind: 'structure', solid: 6, tall: true, variants: 3 }),
  od({ id: 84, key: 'statue', name: 'Weathered Statue', kind: 'structure', solid: 7, tall: true, variants: 3, interact: 'inspect' }),
  od({ id: 85, key: 'rubble', name: 'Rubble', kind: 'deco', solid: 0, tall: false, variants: 4 }),
  od({ id: 86, key: 'log', name: 'Fallen Log', kind: 'deco', solid: 6, tall: true, variants: 2, flammable: true, harvest: { item: 'wood', qty: [1, 2], time: 1, tool: 'axe', regrowHours: 9999 } }),
  od({ id: 87, key: 'stump', name: 'Stump', kind: 'deco', solid: 4, tall: true, variants: 2 }),
  od({ id: 88, key: 'cartwreck', name: 'Wrecked Cart', kind: 'structure', solid: 8, tall: true, variants: 2 }),
  od({ id: 89, key: 'crate', name: 'Crate', kind: 'container', solid: 6, tall: true, variants: 2, hp: 12, interact: 'break' }),
  od({ id: 90, key: 'barrel', name: 'Barrel', kind: 'container', solid: 5, tall: true, variants: 2, hp: 10, interact: 'break' }),
  od({ id: 91, key: 'haybale', name: 'Hay Bale', kind: 'deco', solid: 6, tall: true, variants: 1, flammable: true }),
  od({ id: 92, key: 'fence', name: 'Fence', kind: 'structure', solid: 99, tall: true, variants: 4 }),
  od({ id: 93, key: 'signpost', name: 'Signpost', kind: 'interact', solid: 3, tall: true, variants: 1, interact: 'signpost' }),
  od({ id: 94, key: 'well', name: 'Well', kind: 'structure', solid: 7, tall: true, variants: 1, interact: 'well' }),
  od({ id: 95, key: 'tent', name: 'Tent', kind: 'structure', solid: 8, tall: true, variants: 3 }),
  od({ id: 96, key: 'banner', name: 'Banner', kind: 'deco', solid: 2, tall: true, variants: 6 }),
  od({ id: 97, key: 'weaponrack', name: 'Weapon Rack', kind: 'deco', solid: 5, tall: true, variants: 1 }),
  od({ id: 98, key: 'corpse', name: 'Remains', kind: 'container', solid: 0, tall: false, variants: 3, interact: 'search' }),
  od({ id: 99, key: 'firepit', name: 'Cold Firepit', kind: 'interact', solid: 0, tall: false, variants: 1, interact: 'kindle' }),
  od({ id: 100, key: 'bedroll', name: 'Bedroll', kind: 'deco', solid: 0, tall: false, variants: 2 }),
  od({ id: 101, key: 'lamppost', name: 'Lamp Post', kind: 'light', solid: 3, tall: true, variants: 1, light: { radius: 5, color: 0xffa040, flicker: 0.08 } }),
  od({ id: 102, key: 'cobweb', name: 'Cobweb', kind: 'deco', solid: 0, tall: false, variants: 2 }),
  od({ id: 103, key: 'puddle', name: 'Puddle', kind: 'deco', solid: 0, tall: false, variants: 2 }),
  od({ id: 104, key: 'stalagmite', name: 'Stalagmite', kind: 'rock', solid: 5, tall: true, variants: 3 }),
  od({ id: 105, key: 'chains', name: 'Hanging Chains', kind: 'deco', solid: 0, tall: true, variants: 1 }),
  od({ id: 106, key: 'shipwreck', name: 'Ship Hull', kind: 'structure', solid: 99, tall: true, variants: 2 }),
  od({ id: 107, key: 'brokenwall', name: 'Collapsed Masonry', kind: 'deco', solid: 6, tall: true, variants: 2 }),
  od({ id: 108, key: 'obelisk', name: 'Auric Obelisk', kind: 'structure', solid: 6, tall: true, variants: 1, interact: 'inspect' }),
  od({ id: 109, key: 'giantbones', name: 'Colossal Ribs', kind: 'structure', solid: 8, tall: true, variants: 2 }),
  // Furniture & stations
  od({ id: 110, key: 'bed', name: 'Bed', kind: 'furniture', solid: 6, tall: true, variants: 2, interact: 'bed' }),
  od({ id: 111, key: 'table', name: 'Table', kind: 'furniture', solid: 7, tall: true, variants: 2 }),
  od({ id: 112, key: 'chair', name: 'Chair', kind: 'furniture', solid: 0, tall: true, variants: 2 }),
  od({ id: 113, key: 'bookshelf', name: 'Bookshelf', kind: 'furniture', solid: 99, tall: true, variants: 2, interact: 'bookshelf' }),
  od({ id: 114, key: 'anvil', name: 'Anvil', kind: 'station', solid: 6, tall: true, variants: 1, interact: 'station:forge' }),
  od({ id: 115, key: 'forge', name: 'Forge', kind: 'station', solid: 7, tall: true, variants: 1, interact: 'station:forge', light: { radius: 4, color: 0xff7a30, flicker: 0.18 } }),
  od({ id: 116, key: 'alchemytable', name: 'Alchemy Table', kind: 'station', solid: 7, tall: true, variants: 1, interact: 'station:alchemy', light: { radius: 2, color: 0x60e0a0, flicker: 0.1 } }),
  od({ id: 117, key: 'emberaltar', name: 'Ember Altar', kind: 'station', solid: 7, tall: true, variants: 1, interact: 'station:altar', light: { radius: 3.5, color: 0xffa040, flicker: 0.1 } }),
  od({ id: 118, key: 'workbench', name: 'Workbench', kind: 'station', solid: 7, tall: true, variants: 1, interact: 'station:workbench' }),
  od({ id: 119, key: 'counter', name: 'Counter', kind: 'furniture', solid: 99, tall: true, variants: 1 }),
  od({ id: 120, key: 'candles', name: 'Candles', kind: 'light', solid: 0, tall: false, variants: 2, light: { radius: 2.2, color: 0xffb060, flicker: 0.2 } }),
  od({ id: 121, key: 'throne', name: 'Throne', kind: 'furniture', solid: 7, tall: true, variants: 1 }),
  od({ id: 122, key: 'sarcophagus', name: 'Sarcophagus', kind: 'container', solid: 99, tall: true, variants: 2, interact: 'sarcophagus' }),
  od({ id: 123, key: 'altar', name: 'Altar', kind: 'interact', solid: 7, tall: true, variants: 2, interact: 'altar' }),
  od({ id: 124, key: 'cage', name: 'Cage', kind: 'structure', solid: 99, tall: true, variants: 1 }),
  od({ id: 125, key: 'cookpot', name: 'Cooking Pot', kind: 'station', solid: 5, tall: true, variants: 1, interact: 'station:cooking', light: { radius: 3, color: 0xff8a40, flicker: 0.2 } }),
  od({ id: 126, key: 'stall', name: 'Market Stall', kind: 'structure', solid: 99, tall: true, variants: 3 }),
  od({ id: 127, key: 'urn', name: 'Funeral Urn', kind: 'container', solid: 4, tall: true, variants: 2, hp: 6, interact: 'break' }),
  od({ id: 128, key: 'loom', name: 'Tanning Rack', kind: 'station', solid: 6, tall: true, variants: 1, interact: 'station:workbench' }),
  // Containers
  od({ id: 130, key: 'chest', name: 'Chest', kind: 'container', solid: 6, tall: true, variants: 1, interact: 'chest' }),
  od({ id: 131, key: 'ironchest', name: 'Iron-bound Chest', kind: 'container', solid: 6, tall: true, variants: 1, interact: 'chest' }),
  od({ id: 132, key: 'auricchest', name: 'Auric Reliquary Chest', kind: 'container', solid: 6, tall: true, variants: 1, interact: 'chest', light: { radius: 1.6, color: 0xffd070 } }),
  od({ id: 133, key: 'sack', name: 'Loot Sack', kind: 'container', solid: 0, tall: false, variants: 1, interact: 'chest' }),
  // Doors & interactables
  od({ id: 140, key: 'door', name: 'Door', kind: 'door', solid: 99, tall: true, variants: 2, interact: 'door', blocksLight: true }),
  od({ id: 141, key: 'gate', name: 'Iron Gate', kind: 'door', solid: 99, tall: true, variants: 1, interact: 'gate', blocksLight: false }),
  od({ id: 142, key: 'lever', name: 'Lever', kind: 'interact', solid: 3, tall: true, variants: 1, interact: 'lever' }),
  od({ id: 143, key: 'plate', name: 'Pressure Plate', kind: 'interact', solid: 0, tall: false, variants: 1, interact: 'plate' }),
  od({ id: 144, key: 'brazier', name: 'Brazier', kind: 'light', solid: 5, tall: true, variants: 1, interact: 'brazier', light: { radius: 5, color: 0xff9040, flicker: 0.15, onlyLit: true } }),
  od({ id: 145, key: 'sconce', name: 'Wall Torch', kind: 'light', solid: 0, tall: true, variants: 1, light: { radius: 4, color: 0xff9a40, flicker: 0.22, onlyLit: true }, interact: 'brazier' }),
  od({ id: 146, key: 'hearthfire', name: 'Hearthfire', kind: 'light', solid: 10, tall: true, variants: 1, interact: 'hearth', light: { radius: 11, color: 0xffa040, flicker: 0.1 } }),
  od({ id: 147, key: 'oathstone', name: 'Oathstone', kind: 'interact', solid: 7, tall: true, variants: 1, interact: 'oathstone', light: { radius: 2.2, color: 0xe0c070, flicker: 0.05 } }),
  od({ id: 148, key: 'beacon', name: 'Auric Beacon', kind: 'interact', solid: 9, tall: true, variants: 1, interact: 'beacon', light: { radius: 14, color: 0xffc060, flicker: 0.05, onlyLit: true } }),
  od({ id: 149, key: 'entrance', name: 'Entrance', kind: 'interact', solid: 0, tall: true, variants: 6, interact: 'enter' }),
  od({ id: 150, key: 'exit', name: 'Stairs Up', kind: 'interact', solid: 0, tall: false, variants: 2, interact: 'exit', light: { radius: 3, color: 0xa0a0b0 } }),
  od({ id: 151, key: 'noticeboard', name: 'Notice Board', kind: 'interact', solid: 5, tall: true, variants: 1, interact: 'noticeboard' }),
  od({ id: 152, key: 'shrine', name: 'Wayside Shrine', kind: 'interact', solid: 5, tall: true, variants: 4, interact: 'shrine', light: { radius: 2.5, color: 0xffd8a0, flicker: 0.05 } }),
  od({ id: 153, key: 'lectern', name: 'Lectern', kind: 'interact', solid: 4, tall: true, variants: 1, interact: 'lore' }),
  od({ id: 154, key: 'campfire', name: 'Campfire', kind: 'light', solid: 4, tall: true, variants: 1, interact: 'campfire', light: { radius: 6.5, color: 0xff8a30, flicker: 0.2 } }),
  od({ id: 155, key: 'sealdoor', name: 'Auric Seal', kind: 'door', solid: 99, tall: true, variants: 1, interact: 'seal', light: { radius: 1.6, color: 0xffd070 } }),
  od({ id: 156, key: 'crater', name: 'Ember Crater', kind: 'interact', solid: 0, tall: false, variants: 1, light: { radius: 4, color: 0xff7a20, flicker: 0.15 } }),
  od({ id: 157, key: 'spikes', name: 'Spike Trap', kind: 'trap', solid: 0, tall: false, variants: 1 }),
  od({ id: 158, key: 'firejet', name: 'Flame Vent', kind: 'trap', solid: 0, tall: false, variants: 1 }),
  od({ id: 159, key: 'rift', name: 'Gloam Rift', kind: 'interact', solid: 0, tall: true, variants: 1, interact: 'rift', light: { radius: 4, color: 0xb040e0, flicker: 0.25 } }),
  od({ id: 160, key: 'remnant', name: 'Ashen Remnant', kind: 'interact', solid: 0, tall: true, variants: 1, interact: 'remnant', light: { radius: 2, color: 0xffb060 } }),
  od({ id: 161, key: 'dartwall', name: 'Dart Trap', kind: 'trap', solid: 0, tall: false, variants: 1 }),
  od({ id: 162, key: 'cache', name: 'Disturbed Earth', kind: 'interact', solid: 0, tall: false, variants: 1, interact: 'dig' }),
  od({ id: 163, key: 'mirror', name: 'Sun Mirror', kind: 'interact', solid: 5, tall: true, variants: 1, interact: 'mirror' }),
  od({ id: 164, key: 'telescope', name: 'Auric Orrery', kind: 'interact', solid: 7, tall: true, variants: 1, interact: 'lore' }),
  od({ id: 165, key: 'wardstone', name: 'Ward Stone', kind: 'interact', solid: 5, tall: true, variants: 1, interact: 'inspect', light: { radius: 3, color: 0x90b0ff } }),
  od({ id: 166, key: 'note', name: 'Weathered Note', kind: 'interact', solid: 0, tall: false, variants: 2, interact: 'lore' }),
  od({ id: 167, key: 'stairsdown', name: 'Stairs Down', kind: 'interact', solid: 0, tall: false, variants: 1, interact: 'enter' }),
  od({ id: 168, key: 'heartpyre', name: 'The Heartpyre', kind: 'light', solid: 14, tall: true, variants: 1, interact: 'heartpyre', light: { radius: 10, color: 0xfff0c0, flicker: 0.08 } }),
];

export const GROUND_BY_ID: GroundDef[] = [];
for (const g of GROUNDS) GROUND_BY_ID[g.id] = g;
export const WALL_BY_ID: WallDef[] = [];
for (const w of WALLS) WALL_BY_ID[w.id] = w;
export const OBJ_BY_ID: ObjDef[] = [];
export const O: Record<string, number> = {};
for (const o of OBJECTS) {
  OBJ_BY_ID[o.id] = o;
  O[o.key] = o.id;
}

export function objId(key: string): number {
  const id = O[key];
  if (id === undefined) throw new Error('Unknown object ' + key);
  return id;
}
