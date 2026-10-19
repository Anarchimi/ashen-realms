import { hash2 } from '../../core/rng';
import { valueNoise } from '../../core/noise';
import { PAL, Packed, hex, mix, rampOf, shade } from '../../gfx/color';
import { Pixmap, bayer } from '../../gfx/pixmap';
import { W } from '../../world/defs';

/**
 * 3/4-perspective walls. A wall tile's top surface is drawn WALL_H pixels above
 * its collision tile; when the tile below is open, its front face fills the
 * lower WALL_H pixels of the tile itself.
 */
export const WALL_H = 10;
export const WALL_SPRITE_H = 16 + WALL_H;

interface WallStyle {
  top: Packed[];
  face: Packed[];
  kind: 'rock' | 'brick' | 'ruin' | 'wood' | 'palisade' | 'auric' | 'ice' | 'hedge' | 'crystal' | 'iron' | 'snowrock';
}

const STYLES: Record<number, WallStyle> = {
  [W.Rock]: { top: rampOf('#3a3537', '#454042', '#504a4c', '#5c5658'), face: rampOf('#151213', '#211d1e', '#2d2829', '#3a3436', '#4a4446'), kind: 'rock' },
  [W.StoneBrick]: { top: rampOf('#3e3a3c', '#4a4547', '#555052'), face: rampOf('#141113', '#1f1b1d', '#2b2628', '#38332f', '#46403c'), kind: 'brick' },
  [W.Ruin]: { top: rampOf('#4a4543', '#57514e', '#635c59'), face: rampOf('#1d1a19', '#2b2725', '#3a3532', '#4a4440', '#5a534e'), kind: 'ruin' },
  [W.Wood]: { top: rampOf('#2a1d13', '#36261a', '#432f20'), face: rampOf('#1f150d', '#2e2015', '#3e2c1d', '#4f3926', '#614630'), kind: 'wood' },
  [W.Palisade]: { top: rampOf('#3a2a1a', '#4e3a24', '#62492e'), face: rampOf('#20160d', '#302215', '#42301e', '#553e28', '#6a4e34'), kind: 'palisade' },
  [W.Cave]: { top: rampOf('#252022', '#2d2729', '#352f31'), face: rampOf('#0c0a0b', '#141112', '#1d191a', '#272223', '#312b2c'), kind: 'rock' },
  [W.Ice]: { top: rampOf('#8fb5cc', '#a5c7da', '#bcd8e8'), face: rampOf('#2d4c66', '#3f6888', '#5a8aab', '#80aecb', '#acd2e6'), kind: 'ice' },
  [W.Auric]: { top: rampOf('#5a5040', '#665b49', '#736752'), face: rampOf('#2a2418', '#3a3222', '#4a402c', '#5c5038', '#6e6044'), kind: 'auric' },
  [W.Hedge]: { top: rampOf('#1a2414', '#22301a', '#2a3b20'), face: rampOf('#0c120a', '#131b0f', '#1a2414', '#22301a', '#2b3d22'), kind: 'hedge' },
  [W.Basalt]: { top: rampOf('#1d191a', '#252021', '#2d2728'), face: rampOf('#070606', '#0e0c0c', '#161314', '#1e1a1b', '#272223'), kind: 'rock' },
  [W.GloamCrystal]: { top: rampOf('#22112e', '#2b1639', '#341b44'), face: rampOf('#0d0712', '#170c1f', '#22112e', '#311741', '#441f59'), kind: 'crystal' },
  [W.Cracked]: { top: rampOf('#3e3a3c', '#4a4547', '#555052'), face: rampOf('#141113', '#1f1b1d', '#2b2628', '#38332f', '#46403c'), kind: 'brick' },
  [W.Snowrock]: { top: rampOf('#b8c6d0', '#c8d4dc', '#d8e2e8', '#e6eef2'), face: rampOf('#2b3c50', '#3c5166', '#536c80', '#728b9d', '#97aebd'), kind: 'snowrock' },
  [W.Iron]: { top: rampOf('#2a2c32', '#3a3e46', '#4e535c'), face: rampOf('#1a1c20', '#2a2c32', '#3a3e46', '#4e535c', '#646a74'), kind: 'iron' },
};

export function wallStyle(id: number): WallStyle {
  return STYLES[id] ?? STYLES[W.Rock];
}

/** World-space colour of a wall's top surface (used for baked interiors). */
export function wallTopColor(id: number, x: number, y: number): Packed {
  const st = wallStyle(id);
  const n = st.top.length;
  let v: number;
  switch (st.kind) {
    case 'rock': case 'snowrock': {
      v = 0.45 + (valueNoise(x / 7, y / 7, 501) - 0.5) * 0.5 + (valueNoise(x / 2.5, y / 2.5, 502) - 0.5) * 0.2;
      const c = st.top[Math.max(0, Math.min(n - 1, Math.round(v * (n - 1) + (bayer(x, y) - 0.5) * 0.8)))];
      if ((hash2(x, y, 503) & 63) === 0) return shade(c, 0.75);
      return c;
    }
    case 'hedge': {
      v = 0.5 + (valueNoise(x / 3, y / 3, 511) - 0.5) * 0.9;
      return st.top[Math.max(0, Math.min(n - 1, Math.round(v * (n - 1))))];
    }
    case 'crystal': {
      const glint = (hash2(x, y, 521) & 127) === 0;
      if (glint) return PAL.gloam[7];
      v = 0.5 + (valueNoise(x / 5, y / 5, 522) - 0.5) * 0.6;
      return st.top[Math.max(0, Math.min(n - 1, Math.round(v * (n - 1))))];
    }
    default:
      v = 0.5 + (valueNoise(x / 4, y / 4, 531) - 0.5) * 0.4;
      return st.top[Math.max(0, Math.min(n - 1, Math.round(v * (n - 1) + (bayer(x, y) - 0.5) * 0.6)))];
  }
}

/**
 * Wall sprite 16 x WALL_SPRITE_H. mask bits: 1=N wall, 2=E wall, 4=S wall, 8=W wall.
 * Rows [0,16) are the top surface; rows [16, 26) are the face (only if S is open).
 */
export function wallSprite(id: number, mask: number, variant: number): Pixmap {
  const st = wallStyle(id);
  const pm = new Pixmap(16, WALL_SPRITE_H);
  const ox = variant * 37, oy = variant * 91;
  const nOpen = !(mask & 1), eOpen = !(mask & 2), sOpen = !(mask & 4), wOpen = !(mask & 8);
  const rim = st.kind === 'snowrock' ? PAL.snow[5] : shade(st.top[st.top.length - 1], 1.18);
  // Top surface.
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      let c = wallTopColor(id, x + ox, y + oy);
      if (st.kind === 'palisade') c = (x % 4 === 0) ? st.top[0] : st.top[1 + ((x >> 2) & 1)];
      if (st.kind === 'wood' && (y % 5 === 0)) c = st.top[0];
      if (st.kind === 'iron') c = (x % 4 === 1) ? st.top[2] : 0;
      pm.set(x, y, c);
    }
  }
  // Rims on open sides.
  if (nOpen) for (let x = 0; x < 16; x++) { pm.set(x, 0, PAL.ink); pm.set(x, 1, rim); }
  if (wOpen) for (let y = 0; y < 16; y++) { pm.set(0, y, PAL.ink); if (pm.get(1, y)) pm.set(1, y, mix(pm.get(1, y), rim, 0.5)); }
  if (eOpen) for (let y = 0; y < 16; y++) { pm.set(15, y, PAL.ink); pm.set(14, y, shade(pm.get(14, y) || st.top[0], 0.8)); }
  if (st.kind === 'palisade' && nOpen) {
    // Pointed stake tips along the top edge.
    for (let x = 0; x < 16; x++) {
      const tip = 2 - Math.abs((x % 4) - 1.5);
      for (let y = 0; y < 3 - tip; y++) pm.set(x, y, 0);
      pm.set(x, Math.floor(3 - tip), PAL.ink);
    }
  }
  if (!sOpen) return pm;
  // Face.
  const F = WALL_H;
  for (let fy = 0; fy < F; fy++) {
    const y = 16 + fy;
    const t = fy / (F - 1);
    for (let x = 0; x < 16; x++) {
      const wx = x + ox, wy = fy + oy;
      let c: Packed;
      switch (st.kind) {
        case 'brick': {
          const row = Math.floor(fy / 4);
          const joint = fy % 4 === 3 || ((x + (row % 2) * 4) % 8 === 0);
          const k = joint ? 0 : 2 + ((hash2((x + (row % 2) * 4) >> 3, row + oy, 541 + variant) & 1));
          c = st.face[Math.max(0, Math.min(st.face.length - 1, k - (t > 0.8 ? 1 : 0)))];
          if (id === W.Cracked && !joint && ((x * 7 + fy * 3 + variant) % 23 === 0)) c = PAL.ink;
          break;
        }
        case 'ruin': {
          const row = Math.floor(fy / 4);
          const joint = fy % 4 === 3 || ((x + (row % 2) * 3) % 6 === 0);
          let k = joint ? 1 : 3;
          if ((hash2(wx, wy, 551) & 15) === 0) k = 0;
          c = st.face[k];
          if (fy < 4 && (hash2(wx, wy, 552) & 7) === 0) c = PAL.moss[3];
          break;
        }
        case 'wood': {
          const seam = fy % 3 === 2;
          c = st.face[seam ? 1 : 3 - (x === 0 || x === 15 ? 1 : 0)];
          if (!seam && (hash2(wx, wy, 561) & 15) === 0) c = st.face[2];
          if (x === 0 || x === 15) c = st.face[1];
          break;
        }
        case 'palisade': {
          const log = x % 4;
          c = st.face[log === 0 ? 1 : log === 1 ? 4 : 3];
          if ((hash2(x >> 2, wy, 571) & 7) === 0 && log > 1) c = st.face[2];
          break;
        }
        case 'auric': {
          c = st.face[3];
          if (fy === 1 || fy === 2) c = PAL.gold[fy === 1 ? 4 : 3];
          else if (x % 8 === 0) c = st.face[1];
          else if (fy > F - 3) c = st.face[2];
          break;
        }
        case 'ice': {
          c = st.face[Math.max(0, Math.min(4, Math.round(3 - t * 2 + (valueNoise(wx / 3, wy / 6, 581) - 0.5) * 2)))];
          if ((x + fy * 2) % 11 === 0) c = PAL.frost[6];
          break;
        }
        case 'hedge': {
          const v = valueNoise(wx / 2.5, wy / 2.5, 591);
          c = st.face[Math.max(0, Math.min(4, Math.round(v * 4 - t * 1.5)))];
          break;
        }
        case 'crystal': {
          const v = valueNoise(wx / 3, wy / 7, 601);
          c = st.face[Math.max(0, Math.min(4, Math.round(v * 4.5 - t)))];
          if ((hash2(wx, wy, 602) & 31) === 0) c = PAL.gloam[7];
          break;
        }
        case 'iron': {
          c = x % 4 === 1 ? st.face[3] : x % 4 === 2 ? st.face[1] : 0;
          if (fy === 0 || fy === F - 1) c = st.face[2];
          break;
        }
        default: { // rock & snowrock
          const strata = valueNoise(wx / 2.2, wy / 9, 611);
          let k = Math.round(3.2 - t * 2.6 + (strata - 0.5) * 2.2);
          if ((hash2(wx, wy, 612) & 31) === 0) k -= 1;
          c = st.face[Math.max(0, Math.min(st.face.length - 1, k))];
        }
      }
      if (c) pm.set(x, y, c);
    }
  }
  // Face edges and ground contact shadow.
  for (let fy = 0; fy < F; fy++) {
    if (wOpen && pm.get(0, 16 + fy)) pm.set(0, 16 + fy, PAL.ink);
    if (eOpen && pm.get(15, 16 + fy)) pm.set(15, 16 + fy, PAL.ink);
  }
  for (let x = 0; x < 16; x++) {
    if (pm.get(x, 16 + F - 1)) pm.set(x, 16 + F - 1, PAL.ink);
    // Lip between top and face.
    if (pm.get(x, 16)) pm.set(x, 16, shade(pm.get(x, 15) || st.top[0], 0.62));
  }
  if (st.kind === 'snowrock') for (let x = 0; x < 16; x++) if ((hash2(x, variant, 621) & 3) !== 0) pm.set(x, 17, PAL.snow[3]);
  return pm;
}

export { hex };
