import { G, W } from '../world/defs';

export type WeatherKind =
  | 'clear' | 'overcast' | 'fog' | 'rain' | 'storm' | 'snow' | 'blizzard' | 'ashfall' | 'emberstorm' | 'gloammist';

export interface GroundPatch {
  g: number;
  /** Noise feature size in tiles. */
  scale: number;
  /** Noise value range [lo, hi] in [0,1] where this patch applies. */
  lo: number;
  hi?: number;
}

export interface BiomeObj {
  obj: string;
  density: number;
  /** Optional ground restriction. */
  on?: number[];
  /** Clumping: noise feature size in tiles; density multiplied by noise^2 * 2. */
  clump?: number;
}

export interface BiomeDef {
  id: number;
  key: string;
  name: string;
  /** Added to graph depth when computing region danger. */
  dangerOffset: number;
  minDanger: number;
  ground: number;
  patches: GroundPatch[];
  beach: number;
  roadGround: number;
  wallRock: number;
  forest: number;
  /** Size in tiles of forest/clearing noise. */
  forestScale: number;
  trees: { obj: string; w: number }[];
  objects: BiomeObj[];
  herbs: { obj: string; w: number }[];
  herbDensity: number;
  ores: { obj: string; w: number }[];
  oreDensity: number;
  weather: Partial<Record<WeatherKind, number>>;
  /** Colour grading multipliers (RGB 0..~1.2). */
  grade: { day: [number, number, number]; night: [number, number, number] };
  /** Multiplier on daylight (Gloamreach is near-perpetual night). */
  daylight: number;
  hazard?: 'cold' | 'heat' | 'miasma' | 'gloam';
  ambience: 'forest' | 'moor' | 'swamp' | 'plains' | 'deepwood' | 'tundra' | 'volcanic' | 'coast' | 'barrens' | 'gloam' | 'highland';
  map: string;
  desc: string;
}

export const B = {
  Hollowpine: 1, Gravenmoor: 2, Fen: 3, Steppe: 4, Thornwild: 5, Frostmarch: 6, Cinderreach: 7,
  Coast: 8, Barrens: 9, Gloamreach: 10, Highlands: 11,
} as const;

export const BIOMES: BiomeDef[] = [
  {
    id: 0, key: 'ocean', name: 'The Grey Sea', dangerOffset: 0, minDanger: 1, ground: G.DeepWater, patches: [],
    beach: G.Sand, roadGround: G.Road, wallRock: W.Rock, forest: 0, forestScale: 30, trees: [], objects: [], herbs: [], herbDensity: 0,
    ores: [], oreDensity: 0, weather: { overcast: 1 }, grade: { day: [0.9, 0.95, 1], night: [0.25, 0.3, 0.45] }, daylight: 1,
    ambience: 'coast', map: '#0e1c2b', desc: '',
  },
  {
    id: 1, key: 'hollowpine', name: 'Hollowpine Weald', dangerOffset: 0, minDanger: 1, ground: G.Moss,
    patches: [{ g: G.Grass, scale: 38, lo: 0.58 }, { g: G.Dirt, scale: 14, lo: 0.0, hi: 0.13 }],
    beach: G.Sand, roadGround: G.Road, wallRock: W.Rock, forest: 0.2, forestScale: 34,
    trees: [{ obj: 'pine', w: 6 }, { obj: 'birch', w: 2 }, { obj: 'oak', w: 1.2 }, { obj: 'deadtree', w: 0.25 }, { obj: 'emberwood', w: 0.035 }],
    objects: [
      { obj: 'fern', density: 0.05, clump: 9 }, { obj: 'bush', density: 0.03, clump: 12 }, { obj: 'berrybush', density: 0.006, clump: 16 },
      { obj: 'rock', density: 0.008 }, { obj: 'mossrock', density: 0.004 }, { obj: 'log', density: 0.003 }, { obj: 'stump', density: 0.003 },
      { obj: 'mushrooms', density: 0.006, clump: 10 }, { obj: 'flowers', density: 0.03, on: [G.Grass], clump: 8 }, { obj: 'pebbles', density: 0.01 },
      { obj: 'tallgrass', density: 0.03, on: [G.Grass], clump: 10 },
    ],
    herbs: [{ obj: 'ashbloom', w: 3 }, { obj: 'wolfsbane', w: 1 }, { obj: 'graveroot', w: 0.4 }, { obj: 'moonpetal', w: 0.3 }], herbDensity: 0.0035,
    ores: [{ obj: 'ironvein', w: 3 }, { obj: 'silvervein', w: 0.4 }], oreDensity: 0.0009,
    weather: { clear: 3, overcast: 4, fog: 2, rain: 3, storm: 0.7, ashfall: 1 },
    grade: { day: [0.96, 0.98, 0.9], night: [0.22, 0.27, 0.4] }, daylight: 1, ambience: 'forest', map: '#2f4428',
    desc: 'Grey-needled pines and silent birches. The safest woods left in the Realms, which is not saying much.',
  },
  {
    id: 2, key: 'gravenmoor', name: 'Gravenmoor', dangerOffset: 0.6, minDanger: 2, ground: G.Heather,
    patches: [{ g: G.Grass, scale: 30, lo: 0.6 }, { g: G.Stone, scale: 18, lo: 0.0, hi: 0.1 }, { g: G.Mud, scale: 22, lo: 0.42, hi: 0.47 }],
    beach: G.Gravel, roadGround: G.Road, wallRock: W.Rock, forest: 0.025, forestScale: 40,
    trees: [{ obj: 'deadtree', w: 3 }, { obj: 'birch', w: 1 }, { obj: 'oak', w: 0.6 }],
    objects: [
      { obj: 'heatherbush', density: 0.05, clump: 9 }, { obj: 'rock', density: 0.016 }, { obj: 'boulder', density: 0.004 },
      { obj: 'standingstone', density: 0.0012, clump: 50 }, { obj: 'bones', density: 0.004 }, { obj: 'pebbles', density: 0.015 },
      { obj: 'tallgrass', density: 0.02, on: [G.Grass], clump: 14 },
    ],
    herbs: [{ obj: 'graveroot', w: 3 }, { obj: 'wolfsbane', w: 2 }, { obj: 'moonpetal', w: 0.8 }], herbDensity: 0.003,
    ores: [{ obj: 'ironvein', w: 2 }, { obj: 'silvervein', w: 1 }], oreDensity: 0.0008,
    weather: { fog: 5, overcast: 4, rain: 3, clear: 1, storm: 1 },
    grade: { day: [0.9, 0.88, 0.92], night: [0.2, 0.2, 0.32] }, daylight: 0.9, ambience: 'moor', map: '#3e2f3a',
    desc: 'Barrow-mounds under purple heather. The dead here were buried with their swords, and some still want them.',
  },
  {
    id: 3, key: 'fen', name: 'Sallowmere Fen', dangerOffset: 1, minDanger: 2, ground: G.Mud,
    patches: [{ g: G.Bog, scale: 16, lo: 0.6 }, { g: G.Moss, scale: 20, lo: 0.0, hi: 0.3 }, { g: G.Shallows, scale: 26, lo: 0.82 }],
    beach: G.Mud, roadGround: G.Road, wallRock: W.Rock, forest: 0.07, forestScale: 22,
    trees: [{ obj: 'cypress', w: 4 }, { obj: 'willow', w: 2 }, { obj: 'deadtree', w: 2 }],
    objects: [
      { obj: 'reeds', density: 0.08, clump: 8 }, { obj: 'cattail', density: 0.04, clump: 8 }, { obj: 'lilypad', density: 0.08, on: [G.Bog, G.Shallows] },
      { obj: 'mushrooms', density: 0.008 }, { obj: 'glowcap', density: 0.004, clump: 14 }, { obj: 'log', density: 0.005 }, { obj: 'puddle', density: 0.01, on: [G.Mud] },
    ],
    herbs: [{ obj: 'bogmyrtle', w: 4 }, { obj: 'gloomcap', w: 2 }], herbDensity: 0.004,
    ores: [{ obj: 'ironvein', w: 1 }], oreDensity: 0.0003,
    weather: { fog: 5, rain: 4, overcast: 3, storm: 1, clear: 0.5 },
    grade: { day: [0.86, 0.94, 0.84], night: [0.16, 0.24, 0.24] }, daylight: 0.85, hazard: 'miasma', ambience: 'swamp', map: '#2b3a2a',
    desc: 'Drowned woods and sucking mud. Lights move over the water at night. Do not follow them.',
  },
  {
    id: 4, key: 'steppe', name: 'Amber Steppe', dangerOffset: 0.3, minDanger: 1, ground: G.DryGrass,
    patches: [{ g: G.Grass, scale: 44, lo: 0.66 }, { g: G.Dirt, scale: 16, lo: 0.0, hi: 0.1 }, { g: G.Stone, scale: 30, lo: 0.47, hi: 0.5 }],
    beach: G.Sand, roadGround: G.Road, wallRock: W.Rock, forest: 0.008, forestScale: 50,
    trees: [{ obj: 'oak', w: 1 }, { obj: 'deadtree', w: 1.2 }],
    objects: [
      { obj: 'tallgrass', density: 0.07, clump: 12 }, { obj: 'drytuft', density: 0.09 }, { obj: 'rock', density: 0.008 },
      { obj: 'boulder', density: 0.0025 }, { obj: 'standingstone', density: 0.0008, clump: 60 }, { obj: 'bones', density: 0.002 },
      { obj: 'flowers', density: 0.01, on: [G.Grass] }, { obj: 'thornbush', density: 0.002 },
    ],
    herbs: [{ obj: 'ashbloom', w: 2 }, { obj: 'thornberry', w: 1 }, { obj: 'sunmoss', w: 1 }], herbDensity: 0.0025,
    ores: [{ obj: 'ironvein', w: 1 }], oreDensity: 0.0004,
    weather: { clear: 5, overcast: 3, storm: 1.5, rain: 1, ashfall: 1 },
    grade: { day: [1.04, 0.98, 0.84], night: [0.24, 0.24, 0.36] }, daylight: 1.08, ambience: 'plains', map: '#7a6a3c',
    desc: 'Sea of dry gold grass under a wide grey sky. Fire runs here faster than horses.',
  },
  {
    id: 5, key: 'thornwild', name: 'Thornwild', dangerOffset: 1, minDanger: 3, ground: G.Thornfloor,
    patches: [{ g: G.Moss, scale: 22, lo: 0.62 }, { g: G.Dirt, scale: 12, lo: 0.0, hi: 0.1 }],
    beach: G.Mud, roadGround: G.Road, wallRock: W.Hedge, forest: 0.3, forestScale: 26,
    trees: [{ obj: 'thornwood', w: 4 }, { obj: 'oak', w: 2 }, { obj: 'pine', w: 0.8 }, { obj: 'emberwood', w: 0.04 }],
    objects: [
      { obj: 'thornbush', density: 0.03, clump: 10 }, { obj: 'fern', density: 0.06, clump: 8 }, { obj: 'bush', density: 0.04 },
      { obj: 'mushrooms', density: 0.01, clump: 8 }, { obj: 'glowcap', density: 0.006, clump: 12 }, { obj: 'cobweb', density: 0.006, clump: 18 },
      { obj: 'log', density: 0.006 }, { obj: 'mossrock', density: 0.006 },
    ],
    herbs: [{ obj: 'thornberry', w: 3 }, { obj: 'gloomcap', w: 2 }, { obj: 'wolfsbane', w: 1 }], herbDensity: 0.004,
    ores: [{ obj: 'ironvein', w: 1 }, { obj: 'silvervein', w: 1 }], oreDensity: 0.0006,
    weather: { overcast: 4, rain: 4, fog: 3, clear: 1, storm: 1 },
    grade: { day: [0.82, 0.9, 0.78], night: [0.14, 0.2, 0.2] }, daylight: 0.72, ambience: 'deepwood', map: '#1f2a18',
    desc: 'Old forest that never let the light in, even before the sun broke. It was dark here first.',
  },
  {
    id: 6, key: 'frostmarch', name: 'Frostmarch', dangerOffset: 1.4, minDanger: 3, ground: G.Snow,
    patches: [{ g: G.Tundra, scale: 28, lo: 0.0, hi: 0.3 }, { g: G.Ice, scale: 24, lo: 0.86 }, { g: G.Stone, scale: 16, lo: 0.48, hi: 0.52 }],
    beach: G.Gravel, roadGround: G.Road, wallRock: W.Snowrock, forest: 0.08, forestScale: 30,
    trees: [{ obj: 'snowpine', w: 4 }, { obj: 'deadtree', w: 1 }],
    objects: [
      { obj: 'snowshrub', density: 0.03, clump: 10 }, { obj: 'snowrock', density: 0.012 }, { obj: 'icechunk', density: 0.003 }, { obj: 'bones', density: 0.002 },
    ],
    herbs: [{ obj: 'frostwort', w: 4 }, { obj: 'moonpetal', w: 0.5 }], herbDensity: 0.003,
    ores: [{ obj: 'frostvein', w: 2 }, { obj: 'ironvein', w: 2 }, { obj: 'silvervein', w: 1 }, { obj: 'starvein', w: 0.25 }], oreDensity: 0.0009,
    weather: { snow: 5, blizzard: 1.5, overcast: 3, clear: 2, fog: 1 },
    grade: { day: [0.9, 0.97, 1.08], night: [0.2, 0.28, 0.48] }, daylight: 0.95, hazard: 'cold', ambience: 'tundra', map: '#b8c4cc',
    desc: 'The cold came south when the sun cracked and never left. Wolves here have learned to hunt in the white.',
  },
  {
    id: 7, key: 'cinderreach', name: 'Cinderreach', dangerOffset: 2, minDanger: 4, ground: G.Ash,
    patches: [{ g: G.Basalt, scale: 20, lo: 0.0, hi: 0.26 }, { g: G.BlackSand, scale: 30, lo: 0.7, hi: 0.8 }, { g: G.Lava, scale: 14, lo: 0.9 }],
    beach: G.BlackSand, roadGround: G.Gravel, wallRock: W.Basalt, forest: 0.02, forestScale: 40,
    trees: [{ obj: 'charred', w: 3 }, { obj: 'deadtree', w: 1 }],
    objects: [
      { obj: 'basaltrock', density: 0.025, clump: 14 }, { obj: 'ashthistle', density: 0.02, clump: 10 }, { obj: 'bones', density: 0.003 }, { obj: 'pebbles', density: 0.01 },
    ],
    herbs: [{ obj: 'emberroot', w: 4 }, { obj: 'sunmoss', w: 1 }], herbDensity: 0.003,
    ores: [{ obj: 'embervein', w: 3 }, { obj: 'ironvein', w: 1 }, { obj: 'blackvein', w: 1.2 }], oreDensity: 0.0012,
    weather: { ashfall: 5, emberstorm: 2, clear: 2, overcast: 2 },
    grade: { day: [1.06, 0.88, 0.78], night: [0.34, 0.18, 0.16] }, daylight: 0.85, hazard: 'heat', ambience: 'volcanic', map: '#3a2a26',
    desc: 'Where the largest pieces of the sun came down. The ground still remembers being on fire.',
  },
  {
    id: 8, key: 'coast', name: 'Saltglass Coast', dangerOffset: 0.6, minDanger: 2, ground: G.Sand,
    patches: [{ g: G.Saltflat, scale: 30, lo: 0.68 }, { g: G.Grass, scale: 26, lo: 0.0, hi: 0.22 }, { g: G.Stone, scale: 16, lo: 0.46, hi: 0.5 }],
    beach: G.Sand, roadGround: G.Road, wallRock: W.Rock, forest: 0.035, forestScale: 30,
    trees: [{ obj: 'saltpine', w: 3 }, { obj: 'deadtree', w: 0.5 }],
    objects: [
      { obj: 'saltcrystal', density: 0.008, clump: 20, on: [G.Saltflat, G.Sand] }, { obj: 'rock', density: 0.012 }, { obj: 'reeds', density: 0.02, on: [G.Grass] },
      { obj: 'bones', density: 0.002 }, { obj: 'log', density: 0.004 }, { obj: 'pebbles', density: 0.012 }, { obj: 'drytuft', density: 0.03, on: [G.Grass, G.Sand] },
    ],
    herbs: [{ obj: 'saltleaf', w: 4 }, { obj: 'ashbloom', w: 1 }], herbDensity: 0.003,
    ores: [{ obj: 'ironvein', w: 1 }], oreDensity: 0.0004,
    weather: { clear: 3, overcast: 3, fog: 3, rain: 3, storm: 1.5 },
    grade: { day: [0.95, 0.98, 1.02], night: [0.22, 0.28, 0.42] }, daylight: 1.02, ambience: 'coast', map: '#9a8d6a',
    desc: 'Grey surf over black wrecks. The salt grew into glass where the falling sun touched the sea.',
  },
  {
    id: 9, key: 'barrens', name: 'Ashen Barrens', dangerOffset: 2.5, minDanger: 5, ground: G.Ash,
    patches: [{ g: G.Cobble, scale: 18, lo: 0.47, hi: 0.52 }, { g: G.Stone, scale: 22, lo: 0.0, hi: 0.18 }, { g: G.Dirt, scale: 30, lo: 0.82 }],
    beach: G.Gravel, roadGround: G.Cobble, wallRock: W.Rock, forest: 0.025, forestScale: 40,
    trees: [{ obj: 'petrified', w: 3 }, { obj: 'charred', w: 1 }, { obj: 'deadtree', w: 1 }],
    objects: [
      { obj: 'rubble', density: 0.02, clump: 14 }, { obj: 'pillar', density: 0.003, clump: 20 }, { obj: 'brokenwall', density: 0.003, clump: 20 },
      { obj: 'statue', density: 0.0006 }, { obj: 'bones', density: 0.006 }, { obj: 'rock', density: 0.01 }, { obj: 'skullpile', density: 0.0006 },
    ],
    herbs: [{ obj: 'graveroot', w: 2 }, { obj: 'sunmoss', w: 1 }, { obj: 'emberroot', w: 1 }], herbDensity: 0.0025,
    ores: [{ obj: 'blackvein', w: 2 }, { obj: 'starvein', w: 0.5 }, { obj: 'silvervein', w: 1 }], oreDensity: 0.0008,
    weather: { ashfall: 6, overcast: 3, clear: 1, gloammist: 1 },
    grade: { day: [0.9, 0.86, 0.84], night: [0.2, 0.17, 0.22] }, daylight: 0.8, ambience: 'barrens', map: '#4d4648',
    desc: 'The heartland of the Auric Dominion, burned to grey. Solmara is out there, under the ash.',
  },
  {
    id: 10, key: 'gloamreach', name: 'The Gloamreach', dangerOffset: 3, minDanger: 6, ground: G.GloamSoil,
    patches: [{ g: G.Ash, scale: 24, lo: 0.0, hi: 0.2 }, { g: G.Sludge, scale: 16, lo: 0.84 }, { g: G.Stone, scale: 18, lo: 0.48, hi: 0.52 }],
    beach: G.Ash, roadGround: G.Gravel, wallRock: W.GloamCrystal, forest: 0.06, forestScale: 28,
    trees: [{ obj: 'gloamtree', w: 3 }, { obj: 'deadtree', w: 2 }],
    objects: [
      { obj: 'gloamcrystal', density: 0.01, clump: 16 }, { obj: 'gloambloom', density: 0.03, clump: 10 }, { obj: 'bones', density: 0.006 }, { obj: 'cobweb', density: 0.002 },
    ],
    herbs: [{ obj: 'gloomcap', w: 3 }, { obj: 'moonpetal', w: 1 }], herbDensity: 0.003,
    ores: [{ obj: 'starvein', w: 1 }, { obj: 'blackvein', w: 1 }], oreDensity: 0.0008,
    weather: { gloammist: 6, ashfall: 2, storm: 1 },
    grade: { day: [0.62, 0.5, 0.74], night: [0.16, 0.09, 0.24] }, daylight: 0.32, hazard: 'gloam', ambience: 'gloam', map: '#2b1a35',
    desc: 'Where the dark came through. Day never fully arrives. Things live here that remember being people.',
  },
  {
    id: 11, key: 'highlands', name: 'Greyspine Highlands', dangerOffset: 1, minDanger: 2, ground: G.Stone,
    patches: [{ g: G.Gravel, scale: 18, lo: 0.0, hi: 0.25 }, { g: G.Grass, scale: 30, lo: 0.62 }, { g: G.Snow, scale: 40, lo: 0.9 }],
    beach: G.Gravel, roadGround: G.Road, wallRock: W.Rock, forest: 0.035, forestScale: 30,
    trees: [{ obj: 'pine', w: 2 }, { obj: 'snowpine', w: 1 }, { obj: 'deadtree', w: 1 }],
    objects: [
      { obj: 'rock', density: 0.035 }, { obj: 'boulder', density: 0.012, clump: 20 }, { obj: 'mossrock', density: 0.004 }, { obj: 'standingstone', density: 0.0008 },
      { obj: 'pebbles', density: 0.02 }, { obj: 'snowshrub', density: 0.01 },
    ],
    herbs: [{ obj: 'frostwort', w: 1 }, { obj: 'wolfsbane', w: 1 }, { obj: 'sunmoss', w: 1 }], herbDensity: 0.002,
    ores: [{ obj: 'ironvein', w: 3 }, { obj: 'silvervein', w: 2 }, { obj: 'blackvein', w: 1 }, { obj: 'starvein', w: 0.3 }], oreDensity: 0.0018,
    weather: { clear: 2, overcast: 3, fog: 2, snow: 1.5, storm: 1 },
    grade: { day: [0.95, 0.96, 1], night: [0.2, 0.24, 0.38] }, daylight: 1, ambience: 'highland', map: '#5c5858',
    desc: 'Bare rock and thin air. The Greyspine was a wall against the empire once; now it is just a wall.',
  },
];

export const BIOME_BY_ID: BiomeDef[] = [];
for (const b of BIOMES) BIOME_BY_ID[b.id] = b;
