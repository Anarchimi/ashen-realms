import { GROUND_BY_ID, OBJ_BY_ID, WALL_BY_ID, G } from './defs';

export const TILE = 16;
export const CHUNK = 32;

export const F_ROAD = 1;
export const F_RIVER = 2;
export const F_STRUCT = 4;
export const F_INDOOR = 8;
export const F_SETTLE = 16;
export const F_NOSPAWN = 32;
export const F_BRIDGE = 64;

export interface Roof {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  style: 'thatch' | 'shingle' | 'slate' | 'canvas' | 'stone';
  /** Seed for visual variation. */
  seed: number;
}

export interface TileChange {
  g?: number;
  w?: number;
  o?: number;
  v?: number;
}

/**
 * A rectangular tile grid with ground, wall and object layers. Used for the
 * overworld and for every dungeon interior. Mutations through the public
 * setters are recorded so saves only store deltas from generation.
 */
export class TileMap {
  readonly ground: Uint8Array;
  readonly wall: Uint8Array;
  readonly obj: Uint16Array;
  readonly objVar: Uint8Array;
  readonly flags: Uint8Array;
  /** Region id per tile (overworld only). */
  region: Uint8Array | null = null;
  roofs: Roof[] = [];
  /** Sparse per-tile object state (chest opened, brazier lit, harvest regrow time...). */
  readonly objState = new Map<number, number>();
  /** Changes made after generation (for saves). */
  readonly changes = new Map<number, TileChange>();
  recording = false;
  /** Incremented when a chunk's baked ground layer (terrain, decals, shadows, wall tops) changes. */
  readonly chunkVersion: Uint16Array;
  /** Incremented when a chunk's standing sprites (walls, tall objects and their states) change. */
  readonly objVersion: Uint16Array;
  readonly chunksW: number;
  readonly chunksH: number;

  constructor(readonly w: number, readonly h: number) {
    const n = w * h;
    this.ground = new Uint8Array(n);
    this.wall = new Uint8Array(n);
    this.obj = new Uint16Array(n);
    this.objVar = new Uint8Array(n);
    this.flags = new Uint8Array(n);
    this.chunksW = Math.ceil(w / CHUNK);
    this.chunksH = Math.ceil(h / CHUNK);
    this.chunkVersion = new Uint16Array(this.chunksW * this.chunksH);
    this.objVersion = new Uint16Array(this.chunksW * this.chunksH);
  }

  inBounds(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.w && y < this.h;
  }
  idx(x: number, y: number): number {
    return y * this.w + x;
  }

  groundAt(x: number, y: number): number {
    if (!this.inBounds(x, y)) return G.DeepWater;
    return this.ground[y * this.w + x];
  }
  wallAt(x: number, y: number): number {
    if (!this.inBounds(x, y)) return 1;
    return this.wall[y * this.w + x];
  }
  objAt(x: number, y: number): number {
    if (!this.inBounds(x, y)) return 0;
    return this.obj[y * this.w + x];
  }

  /** True if an actor can stand in this tile (ignores object circles). */
  isPassable(x: number, y: number): boolean {
    if (!this.inBounds(x, y)) return false;
    const i = y * this.w + x;
    if (this.wall[i]) return false;
    if (!GROUND_BY_ID[this.ground[i]].walk) return false;
    const o = this.obj[i];
    if (o) {
      const d = OBJ_BY_ID[o];
      if (d.solid === 99 && d.kind !== 'door') return false;
      if (d.kind === 'door' && d.key !== 'door' && this.objState.get(i) !== 1) return false;
    }
    return true;
  }

  /** Blocks line of sight and light. */
  isOpaque(x: number, y: number): boolean {
    if (!this.inBounds(x, y)) return true;
    const i = y * this.w + x;
    if (this.wall[i]) return WALL_BY_ID[this.wall[i]].key !== 'iron';
    const o = this.obj[i];
    if (o) {
      const d = OBJ_BY_ID[o];
      if (d.blocksLight && !(d.kind === 'door' && this.objState.get(i) === 1)) return true;
    }
    return false;
  }

  private touch(x: number, y: number): void {
    const cx = Math.floor(x / CHUNK), cy = Math.floor(y / CHUNK);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const ax = cx + dx, ay = cy + dy;
        if (ax < 0 || ay < 0 || ax >= this.chunksW || ay >= this.chunksH) continue;
        // Neighbouring chunks only matter when the tile sits on their border.
        const lx = x - cx * CHUNK, ly = y - cy * CHUNK;
        if (dx === -1 && lx > 1) continue;
        if (dx === 1 && lx < CHUNK - 2) continue;
        if (dy === -1 && ly > 1) continue;
        if (dy === 1 && ly < CHUNK - 2) continue;
        this.chunkVersion[ay * this.chunksW + ax]++;
        this.objVersion[ay * this.chunksW + ax]++;
      }
    }
  }

  /** Only the standing sprite at (x, y) changed (a chest opened, a brazier lit, a gate raised). */
  private touchSprite(x: number, y: number): void {
    const cx = Math.floor(x / CHUNK), cy = Math.floor(y / CHUNK);
    if (cx < 0 || cy < 0 || cx >= this.chunksW || cy >= this.chunksH) return;
    this.objVersion[cy * this.chunksW + cx]++;
  }

  private record(i: number, c: TileChange): void {
    if (!this.recording) return;
    const prev = this.changes.get(i) ?? {};
    this.changes.set(i, { ...prev, ...c });
  }

  setGround(x: number, y: number, g: number): void {
    if (!this.inBounds(x, y)) return;
    const i = y * this.w + x;
    if (this.ground[i] === g) return;
    this.ground[i] = g;
    this.record(i, { g });
    this.touch(x, y);
  }
  setWall(x: number, y: number, w: number): void {
    if (!this.inBounds(x, y)) return;
    const i = y * this.w + x;
    if (this.wall[i] === w) return;
    this.wall[i] = w;
    this.record(i, { w });
    this.touch(x, y);
  }
  setObj(x: number, y: number, o: number, v = -1): void {
    if (!this.inBounds(x, y)) return;
    const i = y * this.w + x;
    const nv = v >= 0 ? v : this.objVar[i];
    if (this.obj[i] === o && this.objVar[i] === nv) return;
    this.obj[i] = o;
    this.objVar[i] = nv;
    this.record(i, { o, v: nv });
    this.touch(x, y);
  }
  setState(x: number, y: number, s: number | undefined): void {
    if (!this.inBounds(x, y)) return;
    const i = y * this.w + x;
    if (s === undefined) this.objState.delete(i);
    else this.objState.set(i, s);
    // Tall props are sprites: their state never touches the baked ground (felled trees lose their shadow, though).
    const o = this.obj[i];
    const d = o ? OBJ_BY_ID[o] : null;
    if (d && d.tall && d.kind !== 'tree') this.touchSprite(x, y);
    else this.touch(x, y);
  }
  getState(x: number, y: number): number | undefined {
    return this.objState.get(y * this.w + x);
  }

  applyChanges(changes: [number, TileChange][]): void {
    for (const [i, c] of changes) {
      if (c.g !== undefined) this.ground[i] = c.g;
      if (c.w !== undefined) this.wall[i] = c.w;
      if (c.o !== undefined) this.obj[i] = c.o;
      if (c.v !== undefined) this.objVar[i] = c.v;
      this.changes.set(i, c);
    }
    this.chunkVersion.fill(1);
    this.objVersion.fill(1);
  }

  /** Bresenham line-of-sight test between tile centres. */
  lineOfSight(x0: number, y0: number, x1: number, y1: number): boolean {
    let dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    let x = x0, y = y0;
    for (let guard = 0; guard < 512; guard++) {
      if (x === x1 && y === y1) return true;
      if ((x !== x0 || y !== y0) && this.isOpaque(x, y)) return false;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x += sx; }
      if (e2 <= dx) { err += dx; y += sy; }
    }
    return true;
  }
}
