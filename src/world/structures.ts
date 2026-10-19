import { RNG } from '../core/rng';
import { valueNoise } from '../core/noise';
import { B, BIOME_BY_ID } from '../data/biomes';
import { POI_BY_KEY } from '../data/pois';
import { G, GROUND_BY_ID, O, OBJ_BY_ID, W } from './defs';
import { MRES, PoiPlan, SettlementPlan, WorldMacro } from './macro';
import { F_INDOOR, F_NOSPAWN, F_ROAD, F_SETTLE, F_STRUCT, Roof, TileMap } from './tilemap';

/**
 * Stamps settlements and points of interest into a TileMap and records
 * markers (NPC posts, enemy groups, quest props) for the simulation.
 */

export interface Marker {
  type: 'npc' | 'enemies' | 'elite' | 'boss' | 'lore' | 'quest' | 'guard' | 'villager' | 'spawn' | 'hearth' | 'trader';
  x: number;
  y: number;
  data?: Record<string, unknown>;
}

export interface BuildingInfo {
  id: number;
  role: string;
  x: number;
  y: number;
  w: number;
  h: number;
  doorX: number;
  doorY: number;
  roofId: number;
}

export interface StructureInfo {
  kind: 'settlement' | 'poi';
  id: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  markers: Marker[];
  buildings: BuildingInfo[];
}

export interface WorldIndex {
  settlements: StructureInfo[];
  pois: StructureInfo[];
}

class Stamp {
  markers: Marker[] = [];
  buildings: BuildingInfo[] = [];
  x0 = Infinity;
  y0 = Infinity;
  x1 = -Infinity;
  y1 = -Infinity;

  constructor(readonly map: TileMap, readonly rng: RNG, readonly biome: number) {}

  private grow(x: number, y: number): void {
    if (x < this.x0) this.x0 = x;
    if (y < this.y0) this.y0 = y;
    if (x > this.x1) this.x1 = x;
    if (y > this.y1) this.y1 = y;
  }
  ok(x: number, y: number): boolean {
    return this.map.inBounds(x, y);
  }
  i(x: number, y: number): number {
    return y * this.map.w + x;
  }
  ground(x: number, y: number, g: number): void {
    if (!this.ok(x, y)) return;
    const i = this.i(x, y);
    this.map.ground[i] = g;
    this.map.flags[i] |= F_STRUCT;
    this.grow(x, y);
  }
  wall(x: number, y: number, w: number): void {
    if (!this.ok(x, y)) return;
    const i = this.i(x, y);
    this.map.wall[i] = w;
    this.map.obj[i] = 0;
    this.map.flags[i] |= F_STRUCT;
    this.grow(x, y);
  }
  obj(x: number, y: number, key: string, variant = -1): void {
    if (!this.ok(x, y)) return;
    const id = O[key];
    if (id === undefined) throw new Error('Unknown object ' + key);
    const i = this.i(x, y);
    const def = OBJ_BY_ID[id];
    this.map.obj[i] = id;
    this.map.wall[i] = 0;
    const v = variant >= 0 ? variant : this.rng.int(0, def.variants - 1);
    this.map.objVar[i] = (v & 15) | (this.rng.int(0, 15) << 4);
    this.map.flags[i] |= F_STRUCT;
    this.grow(x, y);
  }
  clearObj(x: number, y: number): void {
    if (!this.ok(x, y)) return;
    this.map.obj[this.i(x, y)] = 0;
  }
  clear(x: number, y: number): void {
    if (!this.ok(x, y)) return;
    const i = this.i(x, y);
    this.map.obj[i] = 0;
    this.map.wall[i] = 0;
    this.map.flags[i] |= F_STRUCT;
    this.grow(x, y);
  }
  flag(x: number, y: number, f: number): void {
    if (!this.ok(x, y)) return;
    this.map.flags[this.i(x, y)] |= f;
  }
  isWater(x: number, y: number): boolean {
    if (!this.ok(x, y)) return true;
    const g = GROUND_BY_ID[this.map.ground[this.i(x, y)]];
    return !g.walk || g.liquid === true;
  }
  isRoad(x: number, y: number): boolean {
    return this.ok(x, y) && (this.map.flags[this.i(x, y)] & F_ROAD) !== 0;
  }
  hasObj(x: number, y: number): boolean {
    return this.ok(x, y) && this.map.obj[this.i(x, y)] !== 0;
  }
  free(x: number, y: number): boolean {
    if (!this.ok(x, y)) return false;
    const i = this.i(x, y);
    return this.map.wall[i] === 0 && this.map.obj[i] === 0 && !this.isWater(x, y);
  }
  marker(type: Marker['type'], x: number, y: number, data?: Record<string, unknown>): void {
    this.markers.push({ type, x, y, data });
    if (type === 'lore') this.placeNote(x, y);
  }
  /** Lore markers get a readable note. RNG-free so it does not perturb later generation. */
  private placeNote(x: number, y: number): void {
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1]]) {
      const tx = x + dx, ty = y + dy;
      if (!this.free(tx, ty)) continue;
      const i = this.i(tx, ty);
      this.map.obj[i] = O.note;
      this.map.objVar[i] = ((tx * 7 + ty * 13) & 1) | (((tx * 5 + ty * 3) & 15) << 4);
      this.map.flags[i] |= F_STRUCT;
      this.grow(tx, ty);
      return;
    }
  }
  /** Remove natural clutter (trees, rocks, walls) in a disc; keep roads and water. */
  clearDisc(cx: number, cy: number, r: number, ground?: number): void {
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        if (!this.ok(x, y)) continue;
        if ((x - cx) ** 2 + (y - cy) ** 2 > r * r) continue;
        const i = this.i(x, y);
        if (this.map.wall[i] && this.isWater(x, y)) continue;
        this.map.obj[i] = 0;
        this.map.wall[i] = 0;
        this.map.flags[i] |= F_STRUCT;
        if (ground !== undefined && !this.isWater(x, y) && !this.isRoad(x, y)) this.map.ground[i] = ground;
        else if (!GROUND_BY_ID[this.map.ground[i]].walk && !GROUND_BY_ID[this.map.ground[i]].liquid) this.map.ground[i] = G.Stone;
        this.grow(x, y);
      }
    }
  }
  /** Find a free tile near (x, y) by spiral search. */
  nearFree(x: number, y: number, maxR = 6): [number, number] | null {
    for (let r = 0; r <= maxR; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          if (this.free(x + dx, y + dy)) return [x + dx, y + dy];
        }
      }
    }
    return null;
  }
  info(kind: 'settlement' | 'poi', id: number): StructureInfo {
    return { kind, id, x0: this.x0, y0: this.y0, x1: this.x1, y1: this.y1, markers: this.markers, buildings: this.buildings };
  }
}

// ------------------------------------------------------------------ prefabs

type LegendFn = (st: Stamp, x: number, y: number) => void;
type Legend = Record<string, LegendFn>;

interface PrefabOpts {
  wall?: number;
  floor?: number;
  rot?: number;
  flip?: boolean;
  /** Probability that a wall tile is missing (ruins). */
  decay?: number;
  legend?: Legend;
}

function baseLegend(o: Required<Pick<PrefabOpts, 'wall' | 'floor' | 'decay'>>): Legend {
  return {
    '.': (st, x, y) => st.clear(x, y),
    '_': (st, x, y) => { st.clear(x, y); st.ground(x, y, o.floor); },
    '=': (st, x, y) => { st.clear(x, y); st.ground(x, y, G.WoodFloor); },
    ',': (st, x, y) => { st.clear(x, y); st.ground(x, y, st.rng.chance(0.5) ? G.Dirt : G.Gravel); },
    '#': (st, x, y) => {
      if (st.rng.chance(o.decay)) {
        st.clear(x, y);
        st.ground(x, y, o.floor);
        if (st.rng.chance(0.5)) st.obj(x, y, 'rubble');
      } else st.wall(x, y, o.wall);
    },
    'C': (st, x, y) => { st.clear(x, y); st.ground(x, y, o.floor); st.obj(x, y, 'chest'); },
    'I': (st, x, y) => { st.clear(x, y); st.ground(x, y, o.floor); st.obj(x, y, 'ironchest'); },
    'Q': (st, x, y) => { st.clear(x, y); st.ground(x, y, o.floor); st.obj(x, y, 'auricchest'); },
    'c': (st, x, y) => { st.clear(x, y); st.obj(x, y, st.rng.chance(0.5) ? 'crate' : 'barrel'); },
    'u': (st, x, y) => { st.clear(x, y); st.obj(x, y, 'urn'); },
    'B': (st, x, y) => { st.clear(x, y); st.obj(x, y, 'brazier'); },
    'F': (st, x, y) => { st.clear(x, y); st.obj(x, y, 'firepit'); },
    'f': (st, x, y) => { st.clear(x, y); st.obj(x, y, 'campfire'); },
    'T': (st, x, y) => { st.clear(x, y); st.obj(x, y, 'tent'); },
    'b': (st, x, y) => { st.clear(x, y); st.obj(x, y, 'bedroll'); },
    'P': (st, x, y) => { st.clear(x, y); st.ground(x, y, o.floor); st.obj(x, y, 'pillar'); },
    'S': (st, x, y) => { st.clear(x, y); st.obj(x, y, 'statue'); },
    'x': (st, x, y) => { st.clear(x, y); st.obj(x, y, 'rubble'); },
    'o': (st, x, y) => { st.clear(x, y); st.obj(x, y, 'bones'); },
    'k': (st, x, y) => { st.clear(x, y); st.obj(x, y, 'skullpile'); },
    'E': (st, x, y) => { st.clear(x, y); st.ground(x, y, o.floor); st.obj(x, y, 'entrance', 0); },
    'L': (st, x, y) => { st.clear(x, y); st.ground(x, y, o.floor); st.obj(x, y, 'lectern'); },
    'R': (st, x, y) => { st.clear(x, y); st.obj(x, y, 'corpse'); },
    'O': (st, x, y) => { st.clear(x, y); st.obj(x, y, 'oathstone'); },
    'H': (st, x, y) => { st.clear(x, y); st.obj(x, y, 'shrine'); },
    'G': (st, x, y) => { st.clear(x, y); st.obj(x, y, 'gravestone'); },
    'n': (st, x, y) => { st.clear(x, y); st.marker('npc', x, y); },
    'e': (st, x, y) => { st.clear(x, y); st.marker('enemies', x, y); },
    'K': (st, x, y) => { st.clear(x, y); st.marker('elite', x, y); },
    'A': (st, x, y) => { st.clear(x, y); st.ground(x, y, o.floor); st.obj(x, y, 'altar'); },
    'l': (st, x, y) => { st.clear(x, y); st.obj(x, y, 'lamppost'); },
    'W': (st, x, y) => { st.clear(x, y); st.ground(x, y, G.Shallows); },
    'r': (st, x, y) => { st.clear(x, y); st.obj(x, y, 'rock'); },
    's': (st, x, y) => { st.clear(x, y); st.obj(x, y, 'standingstone'); },
    'Y': (st, x, y) => { st.clear(x, y); st.obj(x, y, 'obelisk'); },
    'w': (st, x, y) => { st.clear(x, y); st.obj(x, y, 'weaponrack'); },
    'h': (st, x, y) => { st.clear(x, y); st.obj(x, y, 'banner'); },
    'v': (st, x, y) => { st.clear(x, y); st.obj(x, y, 'flowers'); },
    'd': (st, x, y) => { st.clear(x, y); st.obj(x, y, 'candles'); },
    'm': (st, x, y) => { st.clear(x, y); st.ground(x, y, o.floor); st.obj(x, y, 'sconce'); },
    'j': (st, x, y) => { st.clear(x, y); st.obj(x, y, 'cartwreck'); },
    'q': (st, x, y) => { st.clear(x, y); st.obj(x, y, 'sack'); },
    'z': (st, x, y) => { st.clear(x, y); st.obj(x, y, 'cobweb'); },
    '|': (st, x, y) => { st.clear(x, y); st.obj(x, y, 'fence'); },
    'y': (st, x, y) => { st.clear(x, y); st.obj(x, y, 'bookshelf'); },
    't': (st, x, y) => { st.clear(x, y); st.ground(x, y, o.floor); st.obj(x, y, 'table'); },
    'g': (st, x, y) => { st.clear(x, y); st.obj(x, y, 'gloamcrystal'); },
    '%': (st, x, y) => { st.clear(x, y); st.ground(x, y, G.GloamSoil); },
  };
}

function prefab(st: Stamp, rows: string[], cx: number, cy: number, opts: PrefabOpts = {}): void {
  const o = { wall: opts.wall ?? W.Ruin, floor: opts.floor ?? G.StoneFloor, decay: opts.decay ?? 0 };
  const legend = { ...baseLegend(o), ...(opts.legend ?? {}) };
  const h = rows.length, w = Math.max(...rows.map((r) => r.length));
  const rot = (opts.rot ?? 0) & 3;
  for (let py = 0; py < h; py++) {
    for (let px = 0; px < w; px++) {
      const ch = rows[py][px] ?? ' ';
      if (ch === ' ') continue;
      let lx = opts.flip ? w - 1 - px : px, ly = py;
      let ox = lx - (w >> 1), oy = ly - (h >> 1);
      for (let k = 0; k < rot; k++) { const t = ox; ox = -oy; oy = t; }
      const fn = legend[ch];
      if (fn) fn(st, cx + ox, cy + oy);
    }
  }
}

// ------------------------------------------------------------------ buildings

type Side = 'n' | 's' | 'e' | 'w';

interface BuildOpts {
  wall?: number;
  floor?: number;
  roof?: Roof['style'];
  roofed?: boolean;
  decay?: number;
}

function building(st: Stamp, x: number, y: number, w: number, h: number, role: string, door: Side, opts: BuildOpts = {}): BuildingInfo {
  const wall = opts.wall ?? W.Wood, floor = opts.floor ?? G.WoodFloor;
  const decay = opts.decay ?? 0;
  for (let yy = y; yy < y + h; yy++) {
    for (let xx = x; xx < x + w; xx++) {
      const edge = xx === x || yy === y || xx === x + w - 1 || yy === y + h - 1;
      st.clear(xx, yy);
      st.ground(xx, yy, floor);
      if (edge) {
        if (decay > 0 && st.rng.chance(decay)) {
          if (st.rng.chance(0.4)) st.obj(xx, yy, 'rubble');
        } else st.wall(xx, yy, wall);
      } else st.flag(xx, yy, F_INDOOR);
    }
  }
  let dx = x + (w >> 1), dy = y + h - 1;
  if (door === 'n') { dx = x + (w >> 1); dy = y; }
  if (door === 'e') { dx = x + w - 1; dy = y + (h >> 1); }
  if (door === 'w') { dx = x; dy = y + (h >> 1); }
  st.clear(dx, dy);
  st.ground(dx, dy, floor);
  if (decay === 0) st.obj(dx, dy, 'door', 0);
  st.flag(dx, dy, F_INDOOR);
  // Clear the step outside the door.
  const ox = door === 'e' ? 1 : door === 'w' ? -1 : 0, oy = door === 's' ? 1 : door === 'n' ? -1 : 0;
  if (!st.isWater(dx + ox, dy + oy)) st.clear(dx + ox, dy + oy);
  let roofId = -1;
  if (opts.roofed !== false && decay === 0) {
    roofId = st.map.roofs.length;
    st.map.roofs.push({ id: roofId, x, y, w, h, style: opts.roof ?? 'thatch', seed: st.rng.nextU32() });
  }
  const b: BuildingInfo = { id: st.buildings.length, role, x, y, w, h, doorX: dx, doorY: dy, roofId };
  st.buildings.push(b);
  furnish(st, b);
  return b;
}

/** Interior furnishing by role; places NPC posts. */
function furnish(st: Stamp, b: BuildingInfo): void {
  const ix0 = b.x + 1, iy0 = b.y + 1, ix1 = b.x + b.w - 2, iy1 = b.y + b.h - 2;
  const rng = st.rng;
  const put = (x: number, y: number, key: string) => {
    if (x < ix0 || x > ix1 || y < iy0 || y > iy1) return false;
    if (Math.abs(x - b.doorX) + Math.abs(y - b.doorY) <= 1) return false;
    if (st.hasObj(x, y)) return false;
    st.obj(x, y, key);
    return true;
  };
  const post = (role: string, x: number, y: number) => st.marker('npc', x, y, { role, building: b.id });
  const midX = (ix0 + ix1) >> 1, midY = (iy0 + iy1) >> 1;
  switch (b.role) {
    case 'inn':
      for (let x = ix0; x <= ix1; x += 2) put(x, iy0, 'bed');
      put(ix0, midY, 'counter'); put(ix0 + 1, midY, 'counter');
      put(ix1 - 1, midY + 1, 'table'); put(ix1, midY + 1, 'chair'); put(ix1 - 2, midY + 1, 'chair');
      put(ix0 + 2, iy1, 'table'); put(ix0 + 3, iy1, 'chair');
      put(ix1, iy1, 'barrel'); put(ix1, midY - 1, 'candles');
      post('innkeeper', ix0 + 1, midY + 1);
      break;
    case 'smithy':
      put(ix0, iy0, 'forge'); put(ix0 + 2, iy0 + 1, 'anvil'); put(ix1, iy0, 'weaponrack');
      put(ix1, iy1, 'barrel'); put(ix1 - 1, iy1, 'crate');
      post('smith', ix0 + 2, iy0 + 2);
      break;
    case 'store':
      for (let x = ix0; x <= ix1; x++) if (rng.chance(0.6)) put(x, iy0, 'bookshelf');
      put(ix0, midY, 'counter'); put(ix0 + 1, midY, 'counter');
      put(ix1, iy1, 'crate'); put(ix1, iy1 - 1, 'barrel'); put(ix1 - 1, iy1, 'crate');
      post('merchant', ix0 + 1, midY + 1);
      break;
    case 'alchemist':
      put(ix0, iy0, 'alchemytable'); put(ix0 + 1, iy0, 'bookshelf'); put(ix1, iy0, 'bookshelf');
      put(ix1, iy1, 'candles'); put(ix0, iy1, 'barrel');
      post('alchemist', ix0 + 1, iy0 + 1);
      break;
    case 'elder':
      put(ix0, iy0, 'bed'); put(ix1, iy0, 'bookshelf'); put(midX, midY, 'table'); put(midX + 1, midY, 'chair');
      put(ix1, iy1, 'candles');
      post('elder', midX - 1, midY + 1);
      break;
    case 'chapel':
      put(midX, iy0, 'emberaltar'); put(ix0, iy0, 'candles'); put(ix1, iy0, 'candles');
      for (let y = iy0 + 2; y <= iy1 - 1; y += 2) { put(ix0 + 1, y, 'chair'); put(ix1 - 1, y, 'chair'); }
      post('priest', midX, iy0 + 1);
      break;
    case 'barracks':
      for (let x = ix0; x <= ix1; x += 2) put(x, iy0, 'bed');
      put(ix1, iy1, 'weaponrack'); put(ix0, iy1, 'weaponrack'); put(midX, midY + 1, 'table');
      post('captain', midX, midY);
      break;
    case 'warehouse':
      for (let y = iy0; y <= iy1; y++) for (let x = ix0; x <= ix1; x++) if (rng.chance(0.35)) put(x, y, rng.chance(0.5) ? 'crate' : 'barrel');
      st.clearObj(midX, midY);
      post('factor', midX, midY);
      break;
    case 'hut':
      put(ix0, iy0, 'bedroll'); put(ix1, iy0, 'cookpot'); put(ix1, iy1, 'barrel');
      post('hermit', midX, midY);
      break;
    case 'trainer':
      put(ix0, iy0, 'weaponrack'); put(ix1, iy0, 'bookshelf'); put(midX, iy1, 'table');
      post('trainer', midX, midY);
      break;
    case 'workshop':
      put(ix0, iy0, 'workbench'); put(ix1, iy0, 'loom'); put(ix1, iy1, 'crate');
      post('crafter', midX, midY);
      break;
    case 'ruin':
      if (rng.chance(0.5)) put(midX, midY, 'rubble');
      if (rng.chance(0.3)) put(ix1, iy1, 'bones');
      break;
    default: // house
      put(ix0, iy0, 'bed');
      if (rng.chance(0.7)) put(ix1, iy0, rng.chance(0.5) ? 'bookshelf' : 'barrel');
      put(midX, iy1, 'table'); put(midX + 1, iy1, 'chair');
      if (rng.chance(0.5)) put(ix1, iy1, 'crate');
      if (rng.chance(0.6)) post('resident', midX, midY);
  }
}

// ------------------------------------------------------------------ settlements

const ROLE_SIZES: Record<string, [number, number, number, number]> = {
  inn: [10, 12, 7, 8], smithy: [7, 8, 6, 6], store: [7, 8, 6, 6], alchemist: [6, 7, 5, 6], elder: [7, 8, 6, 7],
  chapel: [8, 9, 8, 9], barracks: [9, 11, 6, 7], warehouse: [8, 10, 6, 7], house: [6, 7, 5, 6], hut: [5, 6, 5, 5],
  trainer: [7, 8, 6, 6], workshop: [7, 8, 6, 6],
};

function settlementRoles(kind: SettlementPlan['kind'], rng: RNG, isStart: boolean): string[] {
  switch (kind) {
    case 'town':
      return ['inn', 'smithy', 'store', 'alchemist', 'chapel', 'barracks', 'elder', 'warehouse', 'trainer', 'workshop',
        ...Array.from({ length: rng.int(5, 8) }, () => 'house')];
    case 'outpost':
      return ['barracks', 'smithy', 'store', ...(rng.chance(0.5) ? ['trainer'] : []), 'house'];
    case 'guildpost':
      return ['warehouse', 'store', 'inn', ...(rng.chance(0.6) ? ['workshop'] : []), 'house'];
    case 'grove':
      return ['hut', 'hut', 'alchemist', 'hut', 'trainer', 'hut'];
    default: {
      const extra = rng.pick(['alchemist', 'workshop', 'trainer', 'chapel']);
      const roles = ['inn', 'smithy', 'store', 'elder', extra, ...Array.from({ length: rng.int(3, 5) }, () => 'house')];
      if (isStart && !roles.includes('alchemist')) roles.splice(4, 0, 'alchemist');
      return roles;
    }
  }
}

function stampSettlement(map: TileMap, m: WorldMacro, s: SettlementPlan): StructureInfo {
  const rng = new RNG(s.seed);
  const biome = m.regions[s.regionId].biome;
  const st = new Stamp(map, rng, biome);
  const { x: cx, y: cy } = s;
  const R = s.radius;
  const bdef = BIOME_BY_ID[biome];
  // Clear the site.
  for (let y = cy - R - 3; y <= cy + R + 3; y++) {
    for (let x = cx - R - 3; x <= cx + R + 3; x++) {
      if (!st.ok(x, y)) continue;
      const d = Math.hypot(x - cx, y - cy);
      if (d > R + 3) continue;
      const i = st.i(x, y);
      if (!st.isWater(x, y)) {
        map.obj[i] = 0;
        map.wall[i] = 0;
        // Trampled earth in clustered patches.
        if (!st.isRoad(x, y) && d < R && valueNoise(x / 5, y / 5, s.seed) > 0.68) map.ground[i] = G.Dirt;
      }
      map.flags[i] |= F_SETTLE | F_NOSPAWN;
    }
  }
  const isGrove = s.kind === 'grove';
  // Plaza and hearth.
  const plazaR = s.kind === 'town' ? 5.5 : isGrove ? 3.5 : 4.2;
  for (let y = cy - 7; y <= cy + 7; y++) {
    for (let x = cx - 7; x <= cx + 7; x++) {
      if (Math.hypot(x - cx, y - cy) <= plazaR && !st.isWater(x, y)) st.ground(x, y, isGrove ? G.Moss : G.Cobble);
    }
  }
  if (isGrove) {
    st.obj(cx, cy, 'wardstone');
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const x = Math.round(cx + Math.cos(a) * 4.6), y = Math.round(cy + Math.sin(a) * 4.6);
      if (st.free(x, y)) st.obj(x, y, k % 2 ? 'glowcap' : 'emberwood');
    }
  } else {
    st.obj(cx, cy, 'hearthfire');
  }
  st.marker('hearth', cx, cy);
  st.marker('spawn', cx, cy + 3);
  if (!isGrove) {
    st.obj(cx + 3, cy - 3, 'noticeboard');
    if (s.kind !== 'outpost') st.obj(cx - 4, cy + 2, 'well');
    const lamps: [number, number][] = [[cx - 5, cy - 4], [cx + 5, cy - 4], [cx - 5, cy + 4], [cx + 5, cy + 4]];
    for (const [lx, ly] of lamps) if (st.free(lx, ly)) st.obj(lx, ly, 'lamppost');
  }
  // Buildings.
  const roles = settlementRoles(s.kind, rng, s.isStart);
  const placed: { x: number; y: number; w: number; h: number }[] = [];
  const wallType = isGrove ? W.Hedge : s.kind === 'outpost' ? W.StoneBrick : W.Wood;
  const floorType = isGrove ? G.Moss : s.kind === 'outpost' ? G.StoneFloor : G.WoodFloor;
  const roofStyle: Roof['style'] = s.kind === 'town' ? 'shingle' : s.kind === 'outpost' ? 'slate' : bdef.id === B.Frostmarch ? 'slate' : 'thatch';
  for (const role of roles) {
    const [wMin, wMax, hMin, hMax] = ROLE_SIZES[role] ?? ROLE_SIZES.house;
    let done = false;
    for (let attempt = 0; attempt < 80 && !done; attempt++) {
      const bw = rng.int(wMin, wMax), bh = rng.int(hMin, hMax);
      const a = rng.next() * Math.PI * 2;
      const minD = plazaR + 2 + Math.max(bw, bh) * 0.5;
      const d = rng.range(minD, Math.max(minD + 0.5, R - Math.max(bw, bh) * 0.6 - 1));
      const bx = Math.round(cx + Math.cos(a) * d - bw / 2), by = Math.round(cy + Math.sin(a) * d - bh / 2);
      // Validate.
      let ok = true;
      for (let y = by - 1; y <= by + bh && ok; y++) {
        for (let x = bx - 1; x <= bx + bw && ok; x++) {
          if (!st.ok(x, y) || st.isWater(x, y) || st.isRoad(x, y)) ok = false;
          else if (Math.hypot(x - cx, y - cy) > R - 1.5) ok = false;
          else if (Math.hypot(x - cx, y - cy) < plazaR + 1) ok = false;
        }
      }
      if (!ok) continue;
      for (const p of placed) {
        if (bx < p.x + p.w + 2 && bx + bw + 2 > p.x && by < p.y + p.h + 2 && by + bh + 2 > p.y) { ok = false; break; }
      }
      if (!ok) continue;
      // Door faces the plaza.
      const mx = bx + bw / 2 - cx, my = by + bh / 2 - cy;
      const door: Side = Math.abs(mx) > Math.abs(my) ? (mx > 0 ? 'w' : 'e') : (my > 0 ? 'n' : 's');
      building(st, bx, by, bw, bh, role, door, { wall: wallType, floor: floorType, roof: roofStyle });
      placed.push({ x: bx, y: by, w: bw, h: bh });
      done = true;
    }
  }
  // A settlement that planned a hearth-warden always has one: when the warden's hall found no room
  // (about one starting village in five), the warden keeps the hearth itself. The story begins with
  // the starting village's warden.
  if (roles.includes('elder') && !st.markers.some((m) => m.type === 'npc' && (m.data as { role?: string } | undefined)?.role === 'elder')) {
    st.marker('npc', cx - 2, cy - 2, { role: 'elder', building: -1 });
  }
  // Walls with gates where roads pass.
  if (!isGrove) {
    const wallR = R + 0.5;
    const wt = s.kind === 'town' || s.kind === 'outpost' ? W.StoneBrick : W.Palisade;
    const gates: [number, number][] = [];
    for (let y = cy - R - 2; y <= cy + R + 2; y++) {
      for (let x = cx - R - 2; x <= cx + R + 2; x++) {
        const ax = Math.abs(x - cx), ay = Math.abs(y - cy);
        // Square forts; octagonal villages and towns (long straight runs read well in 3/4 view).
        const d = s.kind === 'outpost' ? Math.max(ax, ay) : Math.max(ax, ay, (ax + ay) * 0.74);
        if (Math.abs(d - wallR) > 0.5) continue;
        if (st.isWater(x, y)) continue;
        let nearRoad = false;
        for (let dy = -1; dy <= 1 && !nearRoad; dy++) for (let dx = -1; dx <= 1; dx++) if (st.isRoad(x + dx, y + dy)) { nearRoad = true; break; }
        if (nearRoad) {
          if (st.isRoad(x, y)) gates.push([x, y]);
          continue;
        }
        st.wall(x, y, wt);
      }
    }
    // Torches and guards at gates (one per gate cluster).
    const used: [number, number][] = [];
    for (const [gx, gy] of gates) {
      if (used.some(([ux, uy]) => Math.abs(ux - gx) + Math.abs(uy - gy) < 6)) continue;
      used.push([gx, gy]);
      const ix = Math.round(gx + Math.sign(cx - gx) * 2), iy = Math.round(gy + Math.sign(cy - gy) * 2);
      st.marker('guard', ix, iy, { post: 'gate' });
      const sx = gx + (Math.abs(gx - cx) > Math.abs(gy - cy) ? 0 : 2), sy = gy + (Math.abs(gx - cx) > Math.abs(gy - cy) ? 2 : 0);
      if (st.free(sx, sy)) st.obj(sx, sy, 'lamppost');
      const px = gx + Math.sign(gx - cx) * 2, py = gy + Math.sign(gy - cy) * 2;
      if (st.free(px, py) && rng.chance(0.7)) st.obj(px, py, 'signpost');
    }
    if (!used.length) st.marker('guard', cx + 2, cy + 5, { post: 'plaza' });
  }
  // Clutter around buildings.
  for (const b of st.buildings) {
    for (let k = 0; k < 3; k++) {
      const side = rng.int(0, 3);
      const x = side === 0 ? b.x - 1 : side === 1 ? b.x + b.w : rng.int(b.x, b.x + b.w - 1);
      const y = side === 2 ? b.y - 1 : side === 3 ? b.y + b.h : rng.int(b.y, b.y + b.h - 1);
      if (st.free(x, y) && !st.isRoad(x, y) && Math.abs(x - b.doorX) + Math.abs(y - b.doorY) > 2 && rng.chance(0.55)) {
        st.obj(x, y, rng.pick(isGrove ? ['fern', 'mushrooms', 'bush'] : ['crate', 'barrel', 'haybale', 'flowers']));
      }
    }
  }
  if (s.kind === 'town') {
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + 0.4;
      const x = Math.round(cx + Math.cos(a) * (plazaR + 1.5)), y = Math.round(cy + Math.sin(a) * (plazaR + 1.5));
      if (st.free(x, y) && !st.isRoad(x, y)) { st.obj(x, y, 'stall'); st.marker('trader', x, y + 1, { role: rng.pick(['peddler', 'fishmonger', 'herbalist', 'tinker']) }); }
    }
  }
  if (s.kind === 'outpost') {
    for (const [bx, by] of [[cx - 3, cy - 3], [cx + 3, cy - 3], [cx - 3, cy + 3], [cx + 3, cy + 3]] as [number, number][]) if (st.free(bx, by)) st.obj(bx, by, 'banner', 0);
  }
  if (s.kind === 'guildpost') {
    for (const [bx, by] of [[cx - 3, cy + 3], [cx + 3, cy + 3]] as [number, number][]) if (st.free(bx, by)) st.obj(bx, by, 'banner', 1);
    const cartP = st.nearFree(cx + 4, cy + 1, 3);
    if (cartP) st.obj(cartP[0], cartP[1], 'cartwreck', 1);
    st.marker('npc', cx - 2, cy + 3, { role: 'caravaner' });
  }
  // Fields outside the walls.
  if (s.kind === 'village' || s.kind === 'town') {
    const fields = rng.int(2, 4);
    for (let f = 0; f < fields; f++) {
      const a = rng.next() * Math.PI * 2;
      const fw = rng.int(6, 9), fh = rng.int(4, 6);
      const fx = Math.round(cx + Math.cos(a) * (R + 6) - fw / 2), fy = Math.round(cy + Math.sin(a) * (R + 6) - fh / 2);
      let ok = true;
      for (let y = fy - 1; y <= fy + fh && ok; y++) for (let x = fx - 1; x <= fx + fw && ok; x++) {
        if (!st.ok(x, y) || st.isWater(x, y) || st.isRoad(x, y) || map.wall[st.i(x, y)]) ok = false;
      }
      if (!ok) continue;
      for (let y = fy - 1; y <= fy + fh; y++) {
        for (let x = fx - 1; x <= fx + fw; x++) {
          const edge = x === fx - 1 || y === fy - 1 || x === fx + fw || y === fy + fh;
          st.clear(x, y);
          if (edge) {
            if (!(y === fy + fh && x === fx + (fw >> 1))) st.obj(x, y, 'fence');
          } else st.ground(x, y, G.Farmland);
        }
      }
      if (rng.chance(0.6)) st.marker('villager', fx + (fw >> 1), fy + fh + 1, { role: 'farmer' });
    }
  }
  // Villagers wander the plaza.
  const villagers = s.kind === 'town' ? rng.int(5, 8) : s.kind === 'outpost' ? rng.int(1, 2) : rng.int(3, 5);
  for (let k = 0; k < villagers; k++) {
    const a = rng.next() * Math.PI * 2, d = rng.range(plazaR + 0.5, R - 3);
    st.marker('villager', Math.round(cx + Math.cos(a) * d), Math.round(cy + Math.sin(a) * d));
  }
  if (s.kind === 'outpost' || s.kind === 'town') {
    for (let k = 0; k < 2; k++) st.marker('guard', cx + rng.int(-4, 4), cy + rng.int(-4, 4), { post: 'patrol' });
  }
  return st.info('settlement', s.id);
}

// ------------------------------------------------------------------ POIs

const P_WATCHTOWER = [
  '  #####  ',
  ' #_____# ',
  '#___C___#',
  '#_______#',
  '#___b___#',
  '#_______#',
  ' #_____# ',
  '  ##_##  ',
  '    .    ',
];

const P_VEY = [
  '   #####        ',
  '  #_____#       ',
  ' #__L_C__#      ',
  ' #_______#   T  ',
  ' #___?___#      ',
  ' #_______#  F b ',
  '  #_____#       ',
  '   ##_##    R   ',
  '     .          ',
  '  e      e      ',
];

const P_BARROW = [
  '   s   s   ',
  ' s ,,,,, s ',
  '  ,,,,,,,  ',
  's ,,#E#,, s',
  '  ,,,_,,,  ',
  ' s   _   s ',
  '   G . G   ',
];

const P_CAVE = [
  '  #####  ',
  ' ####### ',
  '###___###',
  '##__E__##',
  ' ##___## ',
  '   ...   ',
  '    o    ',
];

const P_MINE = [
  ' ####### ',
  '###___###',
  '##|_E_|##',
  ' #__.__# ',
  '  c . c  ',
  '   jq    ',
];

const P_HIDEOUT = [
  ' ###### ',
  ' #====# ',
  ' #=E==# ',
  ' #===c# ',
  ' ##=### ',
  '   .    ',
];

const P_SANCTUM = [
  '  #######  ',
  '  #_d_d_#  ',
  '  #__A__#  ',
  '  #d___d#  ',
  '  #__E__#  ',
  '  ##___##  ',
  '   d . d   ',
];

const P_TEMPLE = [
  ' WWWWWWWWW ',
  'WW#######WW',
  'W##P___P##W',
  'W#___E___#W',
  'W##P___P##W',
  'WW###_###WW',
  ' WWW___WWW ',
  '     .     ',
];

const P_VAULT = [
  ' ######### ',
  ' #P_____P# ',
  ' #___E___# ',
  ' #P_____P# ',
  ' ####_#### ',
  '     .     ',
];

const P_TOMB = [
  '  S#######S  ',
  '  #########  ',
  '  ##P___P##  ',
  '  ##__E__##  ',
  '  ##_____##  ',
  '  S__B_B__S  ',
  '   _______   ',
  '      .      ',
];

const P_RELIQUARY = [
  '  Y         Y  ',
  '    #######    ',
  '   ##_____##   ',
  ' B #__P_P__# B ',
  '   #___E___#   ',
  '   #__P_P__#   ',
  '   ##_____##   ',
  '    ###_###    ',
  '  Y    _    Y  ',
  '       _       ',
];

const P_OBSERVATORY = [
  '   #######   ',
  '  ##_____##  ',
  ' ##__y_y__## ',
  ' #____O____# ',
  ' #___L_E___# ',
  ' ##_______## ',
  '  ###___###  ',
  '     _._     ',
];

const P_SOLMARA = [
  'S###########S',
  '#############',
  '##P_______P##',
  '##__S___S__##',
  '##____E____##',
  '##P_______P##',
  '#####___#####',
  ' B  _____  B ',
  'S   _____   S',
  '      _      ',
];

const P_SHRINE = [
  ' v . v ',
  '  ...  ',
  ' .dHd. ',
  '  ...  ',
];

const P_OATHSTONE = [
  ' r . r ',
  '  ___  ',
  'r _O_ r',
  '  ___  ',
  ' r . r ',
];

const P_HERMIT_FIELD = [
  '|||||',
  '|,,,|',
  '|,,,|',
  '||.||',
];

function stampPoi(map: TileMap, m: WorldMacro, p: PoiPlan): StructureInfo {
  const rng = new RNG(p.seed);
  const biome = m.regions[p.regionId].biome;
  const st = new Stamp(map, rng, biome);
  const bdef = BIOME_BY_ID[biome];
  const def = POI_BY_KEY[p.kind];
  const { x, y } = p;
  const flip = rng.chance(0.5);
  const natWall = bdef.wallRock === W.Hedge ? W.Rock : bdef.wallRock;
  st.clearDisc(x, y, Math.max(3, def.footprint - 1));
  switch (p.kind) {
    case 'watchtower':
      prefab(st, P_WATCHTOWER, x, y, { wall: W.Ruin, decay: 0.22, flip });
      scatter(st, x, y, 6, 'rubble', 5);
      if (rng.chance(0.6)) st.marker('enemies', x + rng.int(-4, 4), y + 5);
      break;
    case 'watchtower_vey':
      prefab(st, P_VEY, x, y, {
        wall: W.Ruin, decay: 0.12,
        legend: { '?': (s, xx, yy) => { s.clear(xx, yy); s.ground(xx, yy, G.StoneFloor); s.marker('quest', xx, yy, { id: 'shardseeker' }); } },
      });
      st.marker('lore', x - 3, y - 3, { lore: 'vey_journal_1' });
      scatter(st, x, y, 7, 'rubble', 6);
      break;
    case 'ruins': {
      const rooms = rng.int(1, 3);
      for (let k = 0; k < rooms; k++) {
        const rw = rng.int(5, 9), rh = rng.int(5, 7);
        const rx = x + rng.int(-4, 4) - (rw >> 1), ry = y + rng.int(-3, 3) - (rh >> 1);
        building(st, rx, ry, rw, rh, 'ruin', rng.pick(['n', 's', 'e', 'w'] as Side[]), { wall: W.Ruin, floor: G.StoneFloor, decay: 0.38, roofed: false });
      }
      for (let k = 0; k < rng.int(2, 5); k++) {
        const px = x + rng.int(-6, 6), py = y + rng.int(-5, 5);
        if (st.free(px, py)) st.obj(px, py, rng.chance(0.8) ? 'pillar' : 'statue');
      }
      const cp = st.nearFree(x + rng.int(-2, 2), y + rng.int(-2, 2), 4);
      if (cp && rng.chance(0.75)) st.obj(cp[0], cp[1], 'chest');
      scatter(st, x, y, 8, 'rubble', 8);
      if (rng.chance(0.65)) st.marker('enemies', x, y + 1);
      if (rng.chance(0.4)) st.marker('lore', x + 1, y);
      break;
    }
    case 'camp_abandoned': {
      st.obj(x, y, 'firepit');
      const tp = st.nearFree(x + rng.int(-3, 3), y - 2, 2);
      if (tp) st.obj(tp[0], tp[1], 'tent');
      for (let k = 0; k < rng.int(1, 3); k++) {
        const bp = st.nearFree(x + rng.int(-2, 2), y + rng.int(-2, 2), 2);
        if (bp) st.obj(bp[0], bp[1], 'bedroll');
      }
      const rp = st.nearFree(x + 2, y + 1, 3);
      if (rp) st.obj(rp[0], rp[1], 'corpse');
      const cp = st.nearFree(x - 2, y + 1, 3);
      if (cp) st.obj(cp[0], cp[1], rng.chance(0.5) ? 'crate' : 'sack');
      if (rng.chance(0.5)) st.marker('lore', x + 1, y + 1);
      if (rng.chance(0.35)) st.marker('enemies', x + rng.int(-5, 5), y + rng.int(-5, 5));
      break;
    }
    case 'bandit_camp': {
      st.clearDisc(x, y, 9, G.Dirt);
      st.obj(x, y, 'campfire');
      const tents = rng.int(3, 5);
      for (let k = 0; k < tents; k++) {
        const a = (k / tents) * Math.PI * 2 + rng.next() * 0.5;
        const tx = Math.round(x + Math.cos(a) * 5), ty = Math.round(y + Math.sin(a) * 4.5);
        if (st.free(tx, ty)) st.obj(tx, ty, 'tent');
        const bx = Math.round(x + Math.cos(a) * 3.3), by = Math.round(y + Math.sin(a) * 3);
        if (st.free(bx, by)) st.obj(bx, by, 'bedroll');
      }
      // Palisade arcs.
      const arcStart = rng.next() * Math.PI * 2;
      for (let a = 0; a < Math.PI * 1.3; a += 0.06) {
        const ax = Math.round(x + Math.cos(arcStart + a) * 8.5), ay = Math.round(y + Math.sin(arcStart + a) * 8);
        if (!st.isWater(ax, ay) && !st.isRoad(ax, ay)) st.wall(ax, ay, W.Palisade);
      }
      const chest = st.nearFree(x + 2, y - 2, 3);
      if (chest) st.obj(chest[0], chest[1], 'ironchest');
      for (let k = 0; k < 4; k++) {
        const cp = st.nearFree(x + rng.int(-6, 6), y + rng.int(-5, 5), 2);
        if (cp) st.obj(cp[0], cp[1], rng.pick(['crate', 'barrel', 'weaponrack', 'sack']));
      }
      st.obj(x - 1, y - 6, 'banner', 2);
      st.marker('enemies', x - 2, y + 2, { faction: 'ashrunners' });
      st.marker('enemies', x + 3, y + 1, { faction: 'ashrunners' });
      st.marker('elite', x + 1, y - 2, { faction: 'ashrunners', leader: true });
      break;
    }
    case 'barrow':
      prefab(st, P_BARROW, x, y, { wall: W.StoneBrick, floor: G.StoneFloor, flip });
      st.marker('enemies', x + 3, y + 3, { night: true });
      break;
    case 'cave':
      prefab(st, P_CAVE, x, y, { wall: natWall, floor: G.CaveFloor, legend: { 'E': (s, xx, yy) => { s.clear(xx, yy); s.ground(xx, yy, G.CaveFloor); s.obj(xx, yy, 'entrance', 1); } } });
      if (rng.chance(0.5)) st.marker('enemies', x, y + 4);
      break;
    case 'mine':
      prefab(st, P_MINE, x, y, { wall: natWall, floor: G.CaveFloor, legend: { 'E': (s, xx, yy) => { s.clear(xx, yy); s.ground(xx, yy, G.CaveFloor); s.obj(xx, yy, 'entrance', 2); } } });
      break;
    case 'hideout':
      prefab(st, P_HIDEOUT, x, y, { wall: W.Wood, floor: G.WoodFloor, decay: 0.2, legend: { 'E': (s, xx, yy) => { s.clear(xx, yy); s.ground(xx, yy, G.WoodFloor); s.obj(xx, yy, 'entrance', 3); } } });
      if (rng.chance(0.5)) st.marker('enemies', x + 2, y + 4, { faction: 'ashrunners' });
      break;
    case 'sanctum':
      prefab(st, P_SANCTUM, x, y, { wall: W.StoneBrick, floor: G.StoneFloor, decay: 0.15, legend: { 'E': (s, xx, yy) => { s.clear(xx, yy); s.ground(xx, yy, G.StoneFloor); s.obj(xx, yy, 'entrance', 4); } } });
      st.marker('enemies', x, y + 5, { faction: 'choir' });
      break;
    case 'sunken_temple':
      prefab(st, P_TEMPLE, x, y, { wall: W.Auric, floor: G.AuricFloor, decay: 0.12, legend: { 'E': (s, xx, yy) => { s.clear(xx, yy); s.ground(xx, yy, G.AuricFloor); s.obj(xx, yy, 'entrance', 5); } } });
      break;
    case 'frost_vault':
      prefab(st, P_VAULT, x, y, { wall: W.Ice, floor: G.Ice, legend: { 'E': (s, xx, yy) => { s.clear(xx, yy); s.ground(xx, yy, G.StoneFloor); s.obj(xx, yy, 'entrance', 4); } } });
      break;
    case 'pale_tomb':
      prefab(st, P_TOMB, x, y, { wall: W.Auric, floor: G.AuricFloor, legend: { 'E': (s, xx, yy) => { s.clear(xx, yy); s.ground(xx, yy, G.AuricFloor); s.obj(xx, yy, 'entrance', 5); } } });
      st.marker('enemies', x, y + 4, { faction: 'pale' });
      break;
    case 'reliquary':
      prefab(st, P_RELIQUARY, x, y, { wall: W.Auric, floor: G.AuricFloor, decay: 0.05, legend: { 'E': (s, xx, yy) => { s.clear(xx, yy); s.ground(xx, yy, G.AuricFloor); s.obj(xx, yy, 'entrance', 5); } } });
      st.marker('enemies', x + 3, y + 4, { guardian: true });
      break;
    case 'observatory':
      prefab(st, P_OBSERVATORY, x, y, {
        wall: W.Auric, floor: G.AuricFloor, decay: 0.1,
        legend: {
          'O': (s, xx, yy) => { s.clear(xx, yy); s.ground(xx, yy, G.AuricFloor); s.obj(xx, yy, 'telescope'); },
          'E': (s, xx, yy) => { s.clear(xx, yy); s.ground(xx, yy, G.AuricFloor); s.obj(xx, yy, 'entrance', 5); },
        },
      });
      st.marker('enemies', x, y + 5, { faction: 'gloam' });
      break;
    case 'solmara':
      prefab(st, P_SOLMARA, x, y, { wall: W.Auric, floor: G.AuricFloor, decay: 0.08, legend: { 'E': (s, xx, yy) => { s.clear(xx, yy); s.ground(xx, yy, G.AuricFloor); s.obj(xx, yy, 'entrance', 5); } } });
      for (let k = 0; k < 14; k++) {
        const px = x + rng.int(-14, 14), py = y + rng.int(-12, 14);
        if (st.free(px, py)) st.obj(px, py, rng.pick(['pillar', 'rubble', 'brokenwall', 'statue']));
      }
      st.marker('enemies', x - 4, y + 7, { faction: 'pale' });
      st.marker('enemies', x + 4, y + 7, { faction: 'pale' });
      break;
    case 'shrine':
      prefab(st, P_SHRINE, x, y);
      break;
    case 'oathstone':
      prefab(st, P_OATHSTONE, x, y, { floor: G.Stone });
      break;
    case 'standing_stones': {
      const count = rng.int(7, 9);
      const rad = rng.range(3.6, 4.6);
      for (let k = 0; k < count; k++) {
        const a = (k / count) * Math.PI * 2;
        const sx = Math.round(x + Math.cos(a) * rad), sy = Math.round(y + Math.sin(a) * rad);
        st.clear(sx, sy);
        if (rng.chance(0.85)) st.obj(sx, sy, 'standingstone');
      }
      st.obj(x, y, 'altar', 1);
      if (rng.chance(0.5)) st.marker('lore', x + 1, y);
      st.marker('enemies', x, y + 2, { night: true, rare: true });
      break;
    }
    case 'graveyard': {
      const gw = rng.int(9, 12), gh = rng.int(7, 9);
      const gx = x - (gw >> 1), gy = y - (gh >> 1);
      for (let yy = gy; yy <= gy + gh; yy++) {
        for (let xx = gx; xx <= gx + gw; xx++) {
          const edge = xx === gx || yy === gy || xx === gx + gw || yy === gy + gh;
          st.clear(xx, yy);
          if (edge) { if (!(yy === gy + gh && Math.abs(xx - x) <= 0)) st.obj(xx, yy, 'fence'); }
          else if ((xx - gx) % 2 === 0 && (yy - gy) % 2 === 1 && rng.chance(0.8)) st.obj(xx, yy, 'gravestone');
          else if (rng.chance(0.06)) st.obj(xx, yy, 'bones');
        }
      }
      if (rng.chance(0.3)) { st.clear(x, gy + 1); st.obj(x, gy + 1, 'entrance', 0); }
      st.marker('enemies', x, y, { night: true, faction: 'undead' });
      if (rng.chance(0.4)) st.marker('lore', x + 1, y + 1);
      break;
    }
    case 'wreck': {
      st.obj(x, y, 'cartwreck');
      for (let k = 0; k < rng.int(3, 6); k++) {
        const cp = st.nearFree(x + rng.int(-3, 3), y + rng.int(-3, 3), 2);
        if (cp) st.obj(cp[0], cp[1], rng.pick(['crate', 'barrel', 'sack', 'corpse', 'bones']));
      }
      if (rng.chance(0.55)) st.marker('enemies', x + rng.int(-5, 5), y + rng.int(-5, 5));
      if (rng.chance(0.45)) st.marker('lore', x + 1, y + 1, { theme: 'caravan' });
      break;
    }
    case 'shipwreck': {
      const hull = ['   ####   ', '  #===c#  ', ' #==C===# ', ' #c====#  ', '  ##=##   '];
      prefab(st, hull, x, y, { wall: W.Wood, floor: G.WoodFloor, decay: 0.3, rot: rng.int(0, 3) });
      scatter(st, x, y, 6, 'log', 2);
      if (rng.chance(0.5)) st.marker('enemies', x + 3, y + 3);
      break;
    }
    case 'lair': {
      st.clearDisc(x, y, 6, G.Dirt);
      for (let k = 0; k < 14; k++) {
        const a = rng.next() * Math.PI * 2, d = rng.range(2, 6);
        const bx = Math.round(x + Math.cos(a) * d), by = Math.round(y + Math.sin(a) * d);
        if (st.free(bx, by)) st.obj(bx, by, rng.chance(0.75) ? 'bones' : 'skullpile');
      }
      const sk = st.nearFree(x + 1, y + 1, 3);
      if (sk) st.obj(sk[0], sk[1], 'sack');
      st.marker('elite', x, y, { family: 'beast' });
      st.marker('enemies', x + 2, y + 3, { family: 'beast' });
      break;
    }
    case 'ember_crater': {
      for (let yy = y - 6; yy <= y + 6; yy++) for (let xx = x - 6; xx <= x + 6; xx++) {
        const d = Math.hypot(xx - x, yy - y);
        if (d > 6 || st.isWater(xx, yy)) continue;
        st.clear(xx, yy);
        st.ground(xx, yy, d < 3 ? G.Basalt : d < 5 ? G.Ash : G.BlackSand);
      }
      st.obj(x, y, 'crater');
      for (let k = 0; k < rng.int(2, 4); k++) {
        const a = rng.next() * Math.PI * 2;
        const ox = Math.round(x + Math.cos(a) * 4), oy = Math.round(y + Math.sin(a) * 4);
        if (st.free(ox, oy)) st.obj(ox, oy, 'embervein');
      }
      st.marker('enemies', x + 2, y + 2, { family: 'elemental' });
      break;
    }
    case 'hermit': {
      const b = building(st, x - 3, y - 2, 6, 5, 'hut', 's', { roof: 'thatch' });
      prefab(st, P_HERMIT_FIELD, x + 5, y + 1);
      const fp = st.nearFree(b.doorX - 2, b.doorY + 2, 2);
      if (fp) st.obj(fp[0], fp[1], 'campfire');
      break;
    }
    case 'colossus': {
      st.obj(x, y, 'statue', 2);
      for (let k = 0; k < 8; k++) {
        const px = x + rng.int(-6, 6), py = y + rng.int(-5, 5);
        if (st.free(px, py)) st.obj(px, py, rng.pick(['pillar', 'rubble', 'brokenwall', 'rubble']));
      }
      st.marker('lore', x + 2, y + 1, { theme: 'aurelian' });
      break;
    }
    case 'giant_bones': {
      const horiz = rng.chance(0.5);
      for (let k = -2; k <= 2; k++) {
        const bx = horiz ? x + k * 2 : x, by = horiz ? y : y + k * 2;
        st.clear(bx, by);
        st.obj(bx, by, 'giantbones');
      }
      scatter(st, x, y, 6, 'bones', 6);
      st.obj(horiz ? x + 6 : x, horiz ? y : y + 6, 'skullpile');
      if (rng.chance(0.5)) st.marker('lore', x, y + 2);
      break;
    }
    case 'rift': {
      for (let yy = y - 7; yy <= y + 7; yy++) for (let xx = x - 7; xx <= x + 7; xx++) {
        const d = Math.hypot(xx - x, yy - y);
        if (d > 7 || st.isWater(xx, yy)) continue;
        if (d < 5 || rng.chance(0.5)) st.ground(xx, yy, G.GloamSoil);
      }
      st.obj(x, y, 'rift');
      for (let k = 0; k < 7; k++) {
        const a = rng.next() * Math.PI * 2, d = rng.range(3, 6);
        const gx = Math.round(x + Math.cos(a) * d), gy = Math.round(y + Math.sin(a) * d);
        if (st.free(gx, gy)) st.obj(gx, gy, rng.chance(0.6) ? 'gloamcrystal' : 'gloambloom');
      }
      st.marker('enemies', x + 2, y + 2, { faction: 'gloam' });
      st.marker('enemies', x - 2, y - 2, { faction: 'gloam' });
      break;
    }
    case 'lost_village': {
      st.obj(x, y, 'hearthfire');
      map.objState.set(y * map.w + x, 2); // 2 = extinguished
      const houses = rng.int(3, 5);
      for (let k = 0; k < houses; k++) {
        const a = (k / houses) * Math.PI * 2 + rng.next() * 0.6;
        const bw = rng.int(5, 7), bh = rng.int(5, 6);
        const bx = Math.round(x + Math.cos(a) * 7.5 - bw / 2), by = Math.round(y + Math.sin(a) * 6.5 - bh / 2);
        building(st, bx, by, bw, bh, 'ruin', 's', { wall: W.Wood, decay: 0.45, roofed: false });
      }
      scatter(st, x, y, 11, 'bones', 8);
      scatter(st, x, y, 11, 'rubble', 6);
      const cp = st.nearFree(x + 2, y + 2, 4);
      if (cp) st.obj(cp[0], cp[1], 'chest');
      st.marker('enemies', x + 3, y - 3, { faction: 'gloam' });
      st.marker('enemies', x - 4, y + 3, { faction: 'gloam' });
      st.marker('lore', x - 1, y + 1, { theme: 'fallen' });
      break;
    }
    case 'farmstead': {
      building(st, x - 4, y - 4, 8, 6, 'house', 's', { roof: 'thatch' });
      st.marker('npc', x, y - 1, { role: 'farmer' });
      for (let yy = y + 3; yy <= y + 7; yy++) for (let xx = x - 4; xx <= x + 5; xx++) {
        const edge = yy === y + 3 || yy === y + 7 || xx === x - 4 || xx === x + 5;
        st.clear(xx, yy);
        if (edge) { if (!(yy === y + 3 && xx === x)) st.obj(xx, yy, 'fence'); } else st.ground(xx, yy, G.Farmland);
      }
      const hb = st.nearFree(x + 6, y - 2, 2);
      if (hb) st.obj(hb[0], hb[1], 'haybale');
      const wl = st.nearFree(x - 6, y, 2);
      if (wl) st.obj(wl[0], wl[1], 'well');
      break;
    }
    case 'battlefield': {
      for (let k = 0; k < 26; k++) {
        const a = rng.next() * Math.PI * 2, d = rng.range(0, 9);
        const bx = Math.round(x + Math.cos(a) * d), by = Math.round(y + Math.sin(a) * d);
        if (!st.free(bx, by)) continue;
        st.obj(bx, by, rng.pick(['bones', 'bones', 'bones', 'skullpile', 'banner', 'weaponrack', 'corpse']));
      }
      st.marker('enemies', x, y, { night: true, faction: 'undead' });
      st.marker('lore', x + 1, y + 1, { theme: 'battle' });
      break;
    }
    case 'cache':
      st.clear(x, y);
      st.obj(x, y, 'cache');
      if (st.free(x + 1, y - 1)) st.obj(x + 1, y - 1, 'rock');
      break;
    case 'beacon': {
      for (let yy = y - 3; yy <= y + 3; yy++) for (let xx = x - 3; xx <= x + 3; xx++) {
        if (st.isWater(xx, yy)) continue;
        st.clear(xx, yy);
        st.ground(xx, yy, Math.abs(xx - x) === 3 || Math.abs(yy - y) === 3 ? G.StoneFloor : G.AuricFloor);
      }
      st.obj(x, y, 'beacon');
      for (const [bx, by] of [[x - 3, y - 3], [x + 3, y - 3], [x - 3, y + 3], [x + 3, y + 3]] as [number, number][]) st.obj(bx, by, 'pillar');
      if (m.regions[p.regionId].danger >= 2 && rng.chance(0.6)) st.marker('enemies', x, y + 5);
      break;
    }
    default:
      break;
  }
  // Flag the footprint so ambient spawners leave it alone.
  for (let yy = y - def.footprint; yy <= y + def.footprint; yy++) {
    for (let xx = x - def.footprint; xx <= x + def.footprint; xx++) st.flag(xx, yy, F_STRUCT);
  }
  return st.info('poi', p.id);
}

function scatter(st: Stamp, cx: number, cy: number, r: number, key: string, count: number): void {
  for (let k = 0; k < count; k++) {
    const a = st.rng.next() * Math.PI * 2, d = st.rng.range(1, r);
    const x = Math.round(cx + Math.cos(a) * d), y = Math.round(cy + Math.sin(a) * d);
    if (st.free(x, y)) st.obj(x, y, key);
  }
}

export function stampWorldStructures(map: TileMap, m: WorldMacro): WorldIndex {
  const settlements = m.settlements.map((s) => stampSettlement(map, m, s));
  const pois = m.pois.map((p) => stampPoi(map, m, p));
  void MRES;
  return { settlements, pois };
}
