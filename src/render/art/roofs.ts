import { RNG } from '../../core/rng';
import { PAL, Packed, rampOf, shade } from '../../gfx/color';
import { Pixmap } from '../../gfx/pixmap';
import { Roof } from '../../world/tilemap';
import { WALL_H } from './walls';

const STYLE_RAMPS: Record<Roof['style'], Packed[]> = {
  thatch: rampOf('#2e2414', '#43361e', '#5a4a2a', '#726038', '#8a7648', '#a08c5a'),
  shingle: rampOf('#24181a', '#341f22', '#47292c', '#5a3438', '#6e4044', '#844f52'),
  slate: rampOf('#1a1d22', '#232830', '#2e343e', '#3a424e', '#48515e', '#58626f'),
  canvas: rampOf('#3a3428', '#524a3a', '#6a604c', '#82765e', '#9a8c72', '#b2a488'),
  stone: rampOf('#2a2628', '#383335', '#474143', '#575052', '#686062', '#7a7274'),
};

export const ROOF_OVERHANG = 2;
export const ROOF_RISE = 6;

/**
 * A gable roof seen in 3/4 view. Covers the building footprint shifted up by
 * the wall height, with a small overhang and a ridge.
 */
export function roofSprite(r: Roof): Pixmap {
  const rng = new RNG(r.seed);
  const ramp = STYLE_RAMPS[r.style];
  const W = r.w * 16 + ROOF_OVERHANG * 2;
  const H = r.h * 16 + ROOF_RISE + 2;
  const pm = new Pixmap(W, H);
  const ridge = Math.round(H * 0.42);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const back = y < ridge;
      let k = back ? 4 : 2;
      const t = back ? y / ridge : (y - ridge) / (H - ridge);
      if (back) k = 3 + Math.round(t * 1.5);
      else k = 3 - Math.round(t * 2);
      let c = ramp[Math.max(0, Math.min(ramp.length - 1, k))];
      switch (r.style) {
        case 'thatch':
          if (((x * 3 + (y >> 1) * 7) % 11) === 0) c = shade(c, 0.78);
          if ((y % 4) === 0) c = shade(c, 0.88);
          break;
        case 'shingle': case 'slate': {
          const row = Math.floor(y / 3);
          if (y % 3 === 2 || ((x + (row % 2) * 3) % 6 === 0)) c = shade(c, 0.72);
          break;
        }
        case 'stone':
          if (y % 4 === 3 || (x + (Math.floor(y / 4) % 2) * 4) % 8 === 0) c = shade(c, 0.75);
          break;
        default:
          if (x % 6 === 0) c = shade(c, 0.85);
      }
      pm.set(x, y, c);
    }
  }
  // Ridge beam and eaves.
  for (let x = 0; x < W; x++) {
    pm.set(x, ridge, shade(ramp[5], 1.05));
    pm.set(x, ridge - 1, ramp[4]);
    pm.set(x, H - 1, PAL.ink);
    pm.set(x, H - 2, ramp[0]);
    pm.set(x, 0, PAL.ink);
  }
  for (let y = 0; y < H; y++) {
    pm.set(0, y, PAL.ink);
    pm.set(W - 1, y, PAL.ink);
    pm.set(1, y, shade(pm.get(1, y), 1.15));
    pm.set(W - 2, y, shade(pm.get(W - 2, y), 0.7));
  }
  // Chimney.
  if (rng.chance(0.55) && r.w >= 6) {
    const cx = rng.int(4, W - 10);
    for (let y = ridge - 9; y < ridge - 1; y++) for (let x = cx; x < cx + 5; x++) pm.set(x, y, x === cx ? PAL.ash[5] : PAL.ash[3]);
    for (let x = cx - 1; x < cx + 6; x++) { pm.set(x, ridge - 10, PAL.ink); pm.set(x, ridge - 9, PAL.ash[6]); }
  }
  void WALL_H;
  return pm;
}
