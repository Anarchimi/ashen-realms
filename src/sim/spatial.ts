import type { Actor } from './actor';

/** Uniform grid for proximity queries over actors. Rebuilt every tick. */
export class SpatialHash {
  private cells = new Map<number, Actor[]>();
  constructor(readonly cell = 64) {}

  private key(cx: number, cy: number): number {
    return (cy + 4096) * 8192 + (cx + 4096);
  }

  rebuild(actors: Actor[]): void {
    for (const l of this.cells.values()) l.length = 0;
    for (const a of actors) {
      if (a.dead) continue;
      const k = this.key(Math.floor(a.x / this.cell), Math.floor(a.y / this.cell));
      let l = this.cells.get(k);
      if (!l) { l = []; this.cells.set(k, l); }
      l.push(a);
    }
  }

  /** Living actors whose centres are within r of (x, y). */
  query(x: number, y: number, r: number, out: Actor[] = []): Actor[] {
    out.length = 0;
    const c = this.cell;
    const x0 = Math.floor((x - r) / c), x1 = Math.floor((x + r) / c);
    const y0 = Math.floor((y - r) / c), y1 = Math.floor((y + r) / c);
    const r2 = r * r;
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        const l = this.cells.get(this.key(cx, cy));
        if (!l) continue;
        for (const a of l) {
          const dx = a.x - x, dy = a.y - y;
          if (dx * dx + dy * dy <= r2 + a.radius * a.radius * 2) out.push(a);
        }
      }
    }
    return out;
  }
}
