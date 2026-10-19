import { G, W } from '../world/defs';
import { SpawnGroup } from './creatures';
import { DungeonKind } from './pois';

/**
 * Dungeon themes: how each kind of underground place is laid out, built,
 * furnished, lit, populated and locked.
 */
export type PuzzleKind = 'key' | 'lever' | 'braziers' | 'seal';

export interface DungeonTheme {
  kind: DungeonKind;
  floors: number;
  size: number;
  layout: 'rooms' | 'cave' | 'mine';
  floor: number;
  floorAlt?: number;
  corridor?: number;
  wall: number;
  /** Fraction of rooms flooded with shallows (sunken temple). */
  water?: number;
  /** Interior clutter: [object key, weight]. */
  decor: [string, number][];
  /** Against walls: [object key, weight]. */
  wallDecor: [string, number][];
  /** Light objects: key, chance per room, chance each is lit. */
  light: { key: string; perRoom: number };
  groups: SpawnGroup[];
  elites: string[];
  chest: string;
  traps: string[];
  puzzles: PuzzleKind[];
  loreTheme: string;
  floorNames: string[];
  /** Harvestable ore veins on cave walls. */
  ores?: string[];
}

const S = (members: [string, number, number][], weight: number, minDanger?: number): SpawnGroup => ({ members, weight, minDanger });

export const DUNGEON_THEMES: Record<DungeonKind, DungeonTheme> = {
  barrow: {
    kind: 'barrow', floors: 2, size: 64, layout: 'rooms', floor: G.StoneFloor, corridor: G.Gravel, wall: W.Ruin,
    decor: [['bones', 3], ['urn', 2], ['skullpile', 1], ['sarcophagus', 1.4], ['rubble', 1.5], ['candles', 0.6], ['cobweb', 1.2]],
    wallDecor: [['chains', 1], ['cobweb', 1.5], ['sconce', 1]], light: { key: 'sconce', perRoom: 0.35 },
    groups: [S([['skeleton', 2, 3]], 3), S([['skeleton', 1, 2], ['skeleton_archer', 1, 1]], 2), S([['skeleton_knight', 1, 1], ['skeleton', 1, 1]], 1, 2), S([['rat', 2, 4]], 0.8)],
    elites: ['wight', 'skeleton_knight', 'gravecaller'], chest: 'chest', traps: ['spikes', 'dartwall'], puzzles: ['key', 'lever'],
    loreTheme: 'barrow', floorNames: ['Upper Crypt', 'The Deep Barrow'],
  },
  cave: {
    kind: 'cave', floors: 1, size: 72, layout: 'cave', floor: G.CaveFloor, wall: W.Cave,
    decor: [['stalagmite', 3], ['mushrooms', 2], ['glowcap', 1.2], ['bones', 1.2], ['pebbles', 2], ['cobweb', 1]],
    wallDecor: [['cobweb', 1]], light: { key: 'glowcap', perRoom: 0.6 },
    groups: [S([['spider', 2, 3]], 3), S([['spiderling', 3, 5]], 2), S([['bat', 3, 5]], 1.5), S([['rat', 3, 5]], 1), S([['bear', 1, 1]], 0.6)],
    elites: ['broodmother', 'bear', 'troll'], chest: 'sack', traps: [], puzzles: [],
    loreTheme: 'cave', floorNames: ['The Deep Cave'], ores: ['ironvein', 'silvervein'],
  },
  mine: {
    kind: 'mine', floors: 2, size: 72, layout: 'mine', floor: G.CaveFloor, corridor: G.WoodFloor, wall: W.Cave,
    decor: [['crate', 2], ['barrel', 2], ['rubble', 2], ['stalagmite', 1], ['bones', 1], ['cartwreck', 0.4]],
    wallDecor: [['sconce', 1.5], ['chains', 0.5]], light: { key: 'sconce', perRoom: 0.6 },
    groups: [S([['skeleton', 2, 3]], 2), S([['cinderling', 1, 2]], 2), S([['beetle', 3, 5]], 2), S([['hollow', 1, 2]], 1.5), S([['magma', 1, 1]], 0.8, 3)],
    elites: ['magma', 'troll', 'golem'], chest: 'chest', traps: ['firejet', 'spikes'], puzzles: ['lever', 'key'],
    loreTheme: 'mine', floorNames: ['The Upper Workings', 'Shaft Three'], ores: ['ironvein', 'embervein', 'silvervein', 'blackvein'],
  },
  hideout: {
    kind: 'hideout', floors: 1, size: 56, layout: 'rooms', floor: G.WoodFloor, floorAlt: G.Dirt, corridor: G.Dirt, wall: W.Wood,
    decor: [['crate', 3], ['barrel', 3], ['table', 1.5], ['chair', 1], ['bedroll', 1.5], ['sack', 0.6], ['weaponrack', 0.8], ['haybale', 0.6]],
    wallDecor: [['sconce', 1.2], ['banner', 0.6]], light: { key: 'sconce', perRoom: 0.8 },
    groups: [S([['cutthroat', 1, 2], ['bowman', 1, 1]], 3), S([['brute', 1, 1], ['cutthroat', 1, 1]], 2), S([['bowman', 2, 2]], 1)],
    elites: ['chief', 'brute'], chest: 'ironchest', traps: ['dartwall'], puzzles: ['key'],
    loreTheme: 'ashrunners', floorNames: ['Smugglers\' Hole'],
  },
  sanctum: {
    kind: 'sanctum', floors: 2, size: 64, layout: 'rooms', floor: G.StoneFloor, floorAlt: G.Carpet, corridor: G.StoneFloor, wall: W.StoneBrick,
    decor: [['candles', 3], ['altar', 0.8], ['bookshelf', 0.6], ['pillar', 1.5], ['bones', 0.8], ['banner', 0.5]],
    wallDecor: [['candles', 1], ['bookshelf', 0.8], ['chains', 0.6]], light: { key: 'candles', perRoom: 0.5 },
    groups: [S([['acolyte', 1, 2], ['zealot', 1, 1]], 3), S([['zealot', 2, 2]], 1.5), S([['shade', 1, 2]], 1.5), S([['acolyte', 2, 2]], 1)],
    elites: ['cantor', 'zealot'], chest: 'chest', traps: ['spikes'], puzzles: ['braziers', 'lever'],
    loreTheme: 'choir', floorNames: ['The Undercroft', 'Chancel of the Quiet'],
  },
  temple: {
    kind: 'temple', floors: 2, size: 64, layout: 'rooms', floor: G.StoneFloor, floorAlt: G.Mud, corridor: G.Shallows, wall: W.Ruin, water: 0.45,
    decor: [['pillar', 2], ['rubble', 2], ['statue', 0.6], ['lilypad', 1], ['bones', 1], ['urn', 1]],
    wallDecor: [['cobweb', 1], ['sconce', 0.6]], light: { key: 'candles', perRoom: 0.3 },
    groups: [S([['drowned', 2, 3]], 3), S([['leech', 2, 4]], 2), S([['ooze', 1, 2]], 1.5), S([['wisp', 1, 2]], 1)],
    elites: ['hag', 'drowned', 'wight'], chest: 'chest', traps: ['spikes'], puzzles: ['braziers', 'key'],
    loreTheme: 'fen', floorNames: ['The Flooded Nave', 'The Drowned Choir'],
  },
  vault: {
    kind: 'vault', floors: 2, size: 64, layout: 'rooms', floor: G.Ice, floorAlt: G.StoneFloor, corridor: G.StoneFloor, wall: W.StoneBrick,
    decor: [['icechunk', 2.5], ['pillar', 1.5], ['crate', 1], ['statue', 0.6], ['bones', 1]],
    wallDecor: [['sconce', 1], ['chains', 0.5]], light: { key: 'sconce', perRoom: 0.4 },
    groups: [S([['frostwraith', 1, 2]], 2.5), S([['rimewolf', 2, 3]], 2), S([['skeleton', 2, 3]], 1.5), S([['skeleton_knight', 1, 1], ['skeleton_archer', 1, 1]], 1)],
    elites: ['rimetroll', 'frostwraith', 'wight'], chest: 'ironchest', traps: ['dartwall', 'spikes'], puzzles: ['lever', 'key'],
    loreTheme: 'frost', floorNames: ['The Sealed Hall', 'The Frozen Ward'],
  },
  fortress: {
    kind: 'fortress', floors: 3, size: 72, layout: 'rooms', floor: G.AuricFloor, floorAlt: G.Carpet, corridor: G.StoneFloor, wall: W.Auric,
    decor: [['pillar', 2], ['statue', 1], ['candles', 1.2], ['sarcophagus', 1], ['urn', 1], ['throne', 0.15]],
    wallDecor: [['banner', 1.2], ['sconce', 1.2], ['bookshelf', 0.5]], light: { key: 'sconce', perRoom: 0.6 },
    groups: [S([['skeleton_knight', 1, 2], ['skeleton_archer', 1, 1]], 3), S([['pale_knight', 1, 1]], 1, 5), S([['sentinel', 1, 1]], 0.8, 4), S([['skeleton', 2, 3]], 1.5)],
    elites: ['pale_knight', 'sentinel', 'skeleton_knight'], chest: 'ironchest', traps: ['dartwall', 'spikes'], puzzles: ['key', 'lever', 'braziers'],
    loreTheme: 'pale', floorNames: ['The Gilded Gate', 'Halls of the Court', 'The Castellan\'s Rest'],
  },
  reliquary: {
    kind: 'reliquary', floors: 2, size: 60, layout: 'rooms', floor: G.AuricFloor, corridor: G.StoneFloor, wall: W.Auric,
    decor: [['pillar', 2.5], ['statue', 1], ['candles', 1], ['urn', 0.8], ['obelisk', 0.3]],
    wallDecor: [['sconce', 1.5], ['banner', 0.6]], light: { key: 'sconce', perRoom: 0.7 },
    groups: [S([['sentinel', 1, 1]], 1.5), S([['skeleton_knight', 1, 2]], 2), S([['skeleton', 2, 3], ['skeleton_archer', 1, 1]], 2), S([['gloamwisp', 2, 3]], 1)],
    elites: ['sentinel', 'pale_knight'], chest: 'auricchest', traps: ['dartwall', 'spikes'], puzzles: ['seal', 'braziers'],
    loreTheme: 'aurelian', floorNames: ['The Antechamber', 'The Shard Vault'],
  },
  rift: {
    kind: 'rift', floors: 2, size: 64, layout: 'cave', floor: G.GloamSoil, wall: W.GloamCrystal,
    decor: [['gloamcrystal', 2.5], ['gloambloom', 2], ['bones', 1], ['deadtree', 0.5]],
    wallDecor: [], light: { key: 'gloambloom', perRoom: 0.5 },
    groups: [S([['gloamhound', 2, 3]], 2.5), S([['shade', 2, 3]], 2.5), S([['gloomling', 4, 6]], 2), S([['hollow', 1, 2]], 1.5), S([['sludge', 1, 2]], 1)],
    elites: ['colossus', 'hollow', 'shade'], chest: 'chest', traps: [], puzzles: [],
    loreTheme: 'gloam', floorNames: ['The Wound', 'The Throat'],
  },
  observatory: {
    kind: 'observatory', floors: 2, size: 64, layout: 'rooms', floor: G.AuricFloor, floorAlt: G.StoneFloor, corridor: G.StoneFloor, wall: W.Auric,
    decor: [['pillar', 2], ['bookshelf', 1.5], ['telescope', 0.4], ['candles', 1], ['statue', 0.6], ['table', 0.6]],
    wallDecor: [['bookshelf', 1.5], ['sconce', 1]], light: { key: 'sconce', perRoom: 0.5 },
    groups: [S([['sentinel', 1, 1]], 2), S([['shade', 2, 3]], 2), S([['skeleton_knight', 1, 1], ['skeleton_archer', 1, 2]], 2), S([['gloamwisp', 2, 3]], 1.5)],
    elites: ['sentinel', 'pale_knight', 'wight'], chest: 'auricchest', traps: ['dartwall'], puzzles: ['seal', 'lever'],
    loreTheme: 'aurelian', floorNames: ['The Lower Galleries', 'The Orrery Dome'],
  },
  solmara: {
    kind: 'solmara', floors: 3, size: 76, layout: 'rooms', floor: G.AuricFloor, floorAlt: G.Ash, corridor: G.Cobble, wall: W.Auric,
    decor: [['pillar', 2], ['statue', 1.4], ['rubble', 2], ['bones', 1.5], ['urn', 0.8], ['candles', 0.6]],
    wallDecor: [['banner', 1], ['sconce', 1]], light: { key: 'sconce', perRoom: 0.5 },
    groups: [S([['pale_knight', 1, 1], ['skeleton_knight', 1, 1]], 2.5), S([['sentinel', 1, 1], ['skeleton_archer', 1, 2]], 2), S([['shade', 2, 3]], 1.5), S([['colossus', 1, 1]], 0.4)],
    elites: ['pale_knight', 'sentinel', 'colossus'], chest: 'auricchest', traps: ['dartwall', 'firejet', 'spikes'], puzzles: ['seal', 'braziers', 'key'],
    loreTheme: 'aurelian', floorNames: ['The Processional Way', 'The Undercity', 'The Heartpyre'],
  },
};
