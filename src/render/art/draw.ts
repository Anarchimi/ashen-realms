import { RNG } from '../../core/rng';
import { A, PAL, Packed, hex, mix, shade } from '../../gfx/color';
import { Pixmap, bayer } from '../../gfx/pixmap';

/** Sprite with an anchor: the pixel placed at the owner's foot point. */
export interface Art {
  pm: Pixmap;
  ax: number;
  ay: number;
}

export const INK = PAL.ink;
export const INK_SOFT = hex('#1a141c');

/** Leafy canopy blob with sphere shading, noisy rim and leaf texture. */
export function leafBlob(pm: Pixmap, cx: number, cy: number, rx: number, ry: number, ramp: Packed[], rng: RNG, rough = 0.35): void {
  const n = ramp.length;
  const x0 = Math.floor(cx - rx - 2), x1 = Math.ceil(cx + rx + 2);
  const y0 = Math.floor(cy - ry - 2), y1 = Math.ceil(cy + ry + 2);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const nx = (x + 0.5 - cx) / rx, ny = (y + 0.5 - cy) / ry;
      const d = nx * nx + ny * ny;
      const edgeNoise = (rng.next() - 0.5) * rough;
      if (d > 1 + edgeNoise) continue;
      const nz = Math.sqrt(Math.max(0, 1 - Math.min(1, d)));
      let l = (-nx * 0.55 - ny * 0.75) * 0.55 + nz * 0.55;
      l += (rng.next() - 0.5) * 0.28;
      l += (bayer(x, y) - 0.5) * 0.15;
      const i = Math.max(0, Math.min(n - 1, Math.floor(l * n)));
      pm.set(x, y, ramp[i]);
    }
  }
}

/** Vertical trunk with left highlight and right shadow. */
export function trunk(pm: Pixmap, cx: number, yTop: number, yBot: number, w: number, ramp: Packed[], rng: RNG, taper = 0): void {
  for (let y = yTop; y <= yBot; y++) {
    const t = (y - yTop) / Math.max(1, yBot - yTop);
    const ww = Math.max(1, Math.round(w - taper * (1 - t)));
    const x0 = Math.round(cx - ww / 2);
    for (let x = x0; x < x0 + ww; x++) {
      const u = (x - x0) / Math.max(1, ww - 1);
      let k = u < 0.3 ? 3 : u < 0.7 ? 2 : 1;
      if (rng.chance(0.12)) k = Math.max(0, k - 1);
      pm.set(x, y, ramp[Math.min(ramp.length - 1, k)]);
    }
  }
  // Roots.
  pm.set(Math.round(cx - w / 2) - 1, yBot, ramp[1]);
  pm.set(Math.round(cx + w / 2), yBot, ramp[0]);
}

export function branch(pm: Pixmap, x0: number, y0: number, x1: number, y1: number, c: Packed, thick = 1): void {
  pm.line(x0, y0, x1, y1, c, thick);
}

/** Irregular rock: a jittered polygon with sphere shading, cracks and speckle. */
export function rockBlob(pm: Pixmap, cx: number, cy: number, rx: number, ry: number, ramp: Packed[], rng: RNG, crack = true): void {
  const pts: number[] = [];
  const k = rng.int(7, 10);
  for (let i = 0; i < k; i++) {
    const a = (i / k) * Math.PI * 2 + rng.range(-0.2, 0.2);
    const r = rng.range(0.78, 1.05);
    pts.push(cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r);
  }
  const n = ramp.length;
  pm.poly(pts, (x, y) => {
    const nx = (x + 0.5 - cx) / rx, ny = (y + 0.5 - cy) / ry;
    const nz = Math.sqrt(Math.max(0, 1 - Math.min(1, nx * nx + ny * ny)));
    let l = (-nx * 0.6 - ny * 0.7) * 0.5 + nz * 0.6 + (bayer(x, y) - 0.5) * 0.18;
    if (rng.chance(0.05)) l -= 0.25;
    return ramp[Math.max(0, Math.min(n - 1, Math.floor(l * n)))];
  });
  if (crack) {
    const sx = cx + rng.range(-rx * 0.4, rx * 0.4), sy = cy - ry * 0.5;
    let x = sx, y = sy;
    for (let s = 0; s < rng.int(3, 6); s++) {
      const nx2 = x + rng.range(-1.5, 1.5), ny2 = y + rng.range(0.8, 1.8);
      if (A(pm.get(Math.round(nx2), Math.round(ny2))) === 0) break;
      pm.line(x, y, nx2, ny2, ramp[0]);
      x = nx2; y = ny2;
    }
  }
}

/** Small elliptical drop shadow baked under standing sprites. */
export function finish(pm: Pixmap, outline = INK): Pixmap {
  pm.outline(outline);
  return pm;
}

export function glow(pm: Pixmap, cx: number, cy: number, r: number, c: Packed, strength = 0.6): void {
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / r;
      if (d > 1) continue;
      const cur = pm.get(x, y);
      if (A(cur) === 0) continue;
      pm.set(x, y, mix(cur, c, (1 - d) * strength));
    }
  }
}

export function dots(pm: Pixmap, cx: number, cy: number, r: number, n: number, c: Packed, rng: RNG, onlyOpaque = true): void {
  for (let i = 0; i < n; i++) {
    const a = rng.next() * Math.PI * 2, d = Math.sqrt(rng.next()) * r;
    const x = Math.round(cx + Math.cos(a) * d), y = Math.round(cy + Math.sin(a) * d);
    if (onlyOpaque && A(pm.get(x, y)) === 0) continue;
    pm.set(x, y, c);
  }
}

export function vgrad(top: Packed, bot: Packed, t: number): Packed {
  return mix(top, bot, t);
}

export { shade, mix, hex };
