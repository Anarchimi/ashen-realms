import { A, Packed, mix, shade, TRANSPARENT } from './color';

/**
 * A small software raster used to author all procedural pixel art.
 * Pure data (no DOM) so generators are testable; `toCanvas` converts.
 */
export class Pixmap {
  readonly data: Uint32Array;

  constructor(readonly w: number, readonly h: number, data?: Uint32Array) {
    this.data = data ?? new Uint32Array(w * h);
  }

  clone(): Pixmap {
    return new Pixmap(this.w, this.h, new Uint32Array(this.data));
  }

  inBounds(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.w && y < this.h;
  }

  get(x: number, y: number): Packed {
    x |= 0; y |= 0;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return TRANSPARENT;
    return this.data[y * this.w + x];
  }

  set(x: number, y: number, c: Packed): void {
    x = Math.floor(x); y = Math.floor(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.data[y * this.w + x] = c;
  }

  /** Set only where already opaque (paint over an existing shape). */
  paint(x: number, y: number, c: Packed): void {
    x = Math.floor(x); y = Math.floor(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = y * this.w + x;
    if (A(this.data[i]) > 0) this.data[i] = c;
  }

  blend(x: number, y: number, c: Packed, t: number): void {
    x = Math.floor(x); y = Math.floor(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = y * this.w + x;
    const cur = this.data[i];
    this.data[i] = A(cur) === 0 ? c : mix(cur, c, t);
  }

  fill(c: Packed): this {
    this.data.fill(c);
    return this;
  }

  rect(x: number, y: number, w: number, h: number, c: Packed): this {
    const x0 = Math.max(0, Math.floor(x)), y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(this.w, Math.floor(x + w)), y1 = Math.min(this.h, Math.floor(y + h));
    for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) this.data[yy * this.w + xx] = c;
    return this;
  }

  hline(x0: number, x1: number, y: number, c: Packed): void {
    for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) this.set(x, y, c);
  }
  vline(x: number, y0: number, y1: number, c: Packed): void {
    for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) this.set(x, y, c);
  }

  /** Filled ellipse centred at (cx, cy) with radii (rx, ry), pixel-centre tested. */
  ellipse(cx: number, cy: number, rx: number, ry: number, c: Packed | ((x: number, y: number, nx: number, ny: number) => Packed | null)): this {
    const x0 = Math.floor(cx - rx - 1), x1 = Math.ceil(cx + rx + 1);
    const y0 = Math.floor(cy - ry - 1), y1 = Math.ceil(cy + ry + 1);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const nx = (x + 0.5 - cx) / rx, ny = (y + 0.5 - cy) / ry;
        if (nx * nx + ny * ny <= 1) {
          if (typeof c === 'number') this.set(x, y, c);
          else {
            const v = c(x, y, nx, ny);
            if (v !== null) this.set(x, y, v);
          }
        }
      }
    }
    return this;
  }

  circle(cx: number, cy: number, r: number, c: Packed): this {
    return this.ellipse(cx, cy, r, r, c);
  }

  /** Ellipse shaded like a lit sphere using a dark→light ramp (light from top-left). */
  ball(cx: number, cy: number, rx: number, ry: number, ramp: Packed[], lx = -0.55, ly = -0.65, bias = 0): this {
    const n = ramp.length;
    return this.ellipse(cx, cy, rx, ry, (_x, _y, nx, ny) => {
      const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      const d = Math.max(0, -(nx * lx + ny * ly) * 0.8 + nz * 0.6);
      const idx = Math.max(0, Math.min(n - 1, Math.floor(d * n + bias)));
      return ramp[idx];
    });
  }

  line(x0: number, y0: number, x1: number, y1: number, c: Packed, thick = 1): this {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      if (thick <= 1) this.set(x0, y0, c);
      else this.rect(x0 - ((thick - 1) >> 1), y0 - ((thick - 1) >> 1), thick, thick, c);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
    return this;
  }

  /** Scanline polygon fill. Points as flat [x0,y0,x1,y1,...]. */
  poly(pts: number[], c: Packed | ((x: number, y: number) => Packed | null)): this {
    let minY = Infinity, maxY = -Infinity;
    for (let i = 1; i < pts.length; i += 2) { minY = Math.min(minY, pts[i]); maxY = Math.max(maxY, pts[i]); }
    const n = pts.length / 2;
    for (let y = Math.floor(minY); y <= Math.ceil(maxY); y++) {
      const sy = y + 0.5;
      const xs: number[] = [];
      for (let i = 0; i < n; i++) {
        const ax = pts[i * 2], ay = pts[i * 2 + 1];
        const bx = pts[((i + 1) % n) * 2], by = pts[((i + 1) % n) * 2 + 1];
        if ((ay <= sy && by > sy) || (by <= sy && ay > sy)) {
          xs.push(ax + ((sy - ay) / (by - ay)) * (bx - ax));
        }
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        for (let x = Math.round(xs[k]); x < Math.round(xs[k + 1]); x++) {
          if (typeof c === 'number') this.set(x, y, c);
          else {
            const v = c(x, y);
            if (v !== null) this.set(x, y, v);
          }
        }
      }
    }
    return this;
  }

  /** Draw another pixmap onto this one (alpha-tested). */
  blit(src: Pixmap, dx: number, dy: number, flipX = false): this {
    dx = Math.round(dx); dy = Math.round(dy);
    for (let y = 0; y < src.h; y++) {
      for (let x = 0; x < src.w; x++) {
        const c = src.data[y * src.w + (flipX ? src.w - 1 - x : x)];
        if (A(c) > 0) this.set(dx + x, dy + y, c);
      }
    }
    return this;
  }

  flipX(): Pixmap {
    const out = new Pixmap(this.w, this.h);
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) out.data[y * this.w + x] = this.data[y * this.w + (this.w - 1 - x)];
    return out;
  }

  /** Add a 1px outline around opaque pixels. */
  outline(c: Packed, diagonals = false): this {
    const src = new Uint32Array(this.data);
    const w = this.w, h = this.h;
    const op = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && A(src[y * w + x]) > 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (A(src[y * w + x]) > 0) continue;
        let edge = op(x - 1, y) || op(x + 1, y) || op(x, y - 1) || op(x, y + 1);
        if (!edge && diagonals) edge = op(x - 1, y - 1) || op(x + 1, y - 1) || op(x - 1, y + 1) || op(x + 1, y + 1);
        if (edge) this.data[y * w + x] = c;
      }
    }
    return this;
  }

  /** Darken pixels whose lower-right neighbour is empty; brighten upper-left rims. */
  rimShade(dark = 0.72, light = 1.18): this {
    const src = new Uint32Array(this.data);
    const w = this.w, h = this.h;
    const empty = (x: number, y: number) => x < 0 || y < 0 || x >= w || y >= h || A(src[y * w + x]) === 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const c = src[y * w + x];
        if (A(c) === 0) continue;
        if (empty(x + 1, y) || empty(x, y + 1)) this.data[y * w + x] = shade(c, dark);
        else if (empty(x - 1, y) || empty(x, y - 1)) this.data[y * w + x] = shade(c, light);
      }
    }
    return this;
  }

  /** Replace every pixel of colour `from` with `to`. */
  recolor(map: Map<Packed, Packed>): this {
    for (let i = 0; i < this.data.length; i++) {
      const t = map.get(this.data[i]);
      if (t !== undefined) this.data[i] = t;
    }
    return this;
  }

  /** Returns a uniformly tinted silhouette (for hit flashes, shadows). */
  silhouette(c: Packed): Pixmap {
    const out = new Pixmap(this.w, this.h);
    for (let i = 0; i < this.data.length; i++) if (A(this.data[i]) > 0) out.data[i] = c;
    return out;
  }

  isEmpty(): boolean {
    for (let i = 0; i < this.data.length; i++) if (A(this.data[i]) > 0) return false;
    return true;
  }

  toCanvas(): HTMLCanvasElement {
    const cv = document.createElement('canvas');
    cv.width = this.w;
    cv.height = this.h;
    const ctx = cv.getContext('2d')!;
    const img = ctx.createImageData(this.w, this.h);
    new Uint32Array(img.data.buffer).set(this.data);
    ctx.putImageData(img, 0, 0);
    return cv;
  }
}

/** Ordered dither threshold (4x4 Bayer) in [0,1). */
const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export function bayer(x: number, y: number): number {
  return (BAYER4[((y & 3) << 2) | (x & 3)] + 0.5) / 16;
}

/** Pick a ramp colour from a continuous value v in [0,1], dithered. */
export function rampPick(ramp: Packed[], v: number, x: number, y: number, ditherAmt = 1): Packed {
  const n = ramp.length;
  const f = v * (n - 1) + (bayer(x, y) - 0.5) * ditherAmt;
  const i = Math.max(0, Math.min(n - 1, Math.round(f)));
  return ramp[i];
}
