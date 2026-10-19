import { TileMap } from '../world/tilemap';
import { tileBlocks } from './physics';

/**
 * Breadth-first distance field around a goal tile (usually the player), used
 * by creatures to path around obstacles toward their target.
 */
export class FlowField {
  readonly R: number;
  readonly size: number;
  readonly dist: Int16Array;
  ox = 0;
  oy = 0;
  gx = -9999;
  gy = -9999;
  private q: Int32Array;

  constructor(radius = 26) {
    this.R = radius;
    this.size = radius * 2 + 1;
    this.dist = new Int16Array(this.size * this.size);
    this.q = new Int32Array(this.size * this.size);
  }

  build(map: TileMap, gx: number, gy: number): void {
    this.gx = gx;
    this.gy = gy;
    this.ox = gx - this.R;
    this.oy = gy - this.R;
    const S = this.size;
    this.dist.fill(-1);
    let h = 0, t = 0;
    const start = this.R * S + this.R;
    this.dist[start] = 0;
    this.q[t++] = start;
    while (h < t) {
      const c = this.q[h++];
      const cx = c % S, cy = (c / S) | 0;
      const d = this.dist[c];
      for (let k = 0; k < 8; k++) {
        const dx = k === 0 ? 1 : k === 1 ? -1 : k === 2 ? 0 : k === 3 ? 0 : k === 4 ? 1 : k === 5 ? -1 : k === 6 ? 1 : -1;
        const dy = k === 0 ? 0 : k === 1 ? 0 : k === 2 ? 1 : k === 3 ? -1 : k === 4 ? 1 : k === 5 ? 1 : k === 6 ? -1 : -1;
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= S || ny >= S) continue;
        const ni = ny * S + nx;
        if (this.dist[ni] >= 0) continue;
        const wx = this.ox + nx, wy = this.oy + ny;
        if (tileBlocks(map, wx, wy)) continue;
        if (dx !== 0 && dy !== 0) {
          // No corner cutting.
          if (tileBlocks(map, this.ox + cx + dx, this.oy + cy) || tileBlocks(map, this.ox + cx, this.oy + cy + dy)) continue;
        }
        this.dist[ni] = d + 1;
        this.q[t++] = ni;
      }
    }
  }

  at(tx: number, ty: number): number {
    const lx = tx - this.ox, ly = ty - this.oy;
    if (lx < 0 || ly < 0 || lx >= this.size || ly >= this.size) return -1;
    return this.dist[ly * this.size + lx];
  }

  /** Direction (unit) toward the goal from tile (tx, ty), or null if unreachable. */
  dir(tx: number, ty: number): [number, number] | null {
    const here = this.at(tx, ty);
    if (here < 0) return null;
    let best = here, bx = 0, by = 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const d = this.at(tx + dx, ty + dy);
        if (d >= 0 && d < best) { best = d; bx = dx; by = dy; }
      }
    }
    if (best === here) return null;
    const l = Math.hypot(bx, by);
    return [bx / l, by / l];
  }
}
