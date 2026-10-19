import { Texture } from 'pixi.js';
import { RNG } from '../../core/rng';
import { PAL, Packed, hex, rampOf, shade } from '../../gfx/color';
import { Pixmap } from '../../gfx/pixmap';
import { atlas } from '../atlas';

/**
 * In-hand weapon and off-hand sprites, pointing right (east) with a grip pivot.
 * Keys look like "sword:steel:3" (class:material:seed) or "shield:iron:1".
 */

export const MATERIAL_METAL: Record<string, Packed[]> = {
  rusty: rampOf('#2b1a12', '#4a2c1a', '#6a4028', '#8a5a3a', '#a07050'),
  iron: rampOf('#24221f', '#3e3b35', '#5c5850', '#7c776c', '#a39d90', '#c4bfb2'),
  steel: rampOf('#1f2329', '#3a414b', '#5a646f', '#808b96', '#aab3bb', '#e0e6ea'),
  blacksteel: rampOf('#0b0c0f', '#16181d', '#23262d', '#353944', '#4e5462', '#727a8c'),
  starmetal: rampOf('#18213a', '#26365a', '#3a5482', '#5a7cb0', '#8aaee0', '#d0e4ff'),
  sunsteel: rampOf('#3a2408', '#6a4210', '#9c661c', '#cc922e', '#f0c050', '#fff0b0'),
  bone: rampOf('#4a4339', '#6a6252', '#8c8370', '#aea592', '#cec6b2', '#ece6d4'),
  gloam: rampOf('#0d0712', '#22112e', '#3a1a4e', '#5a2a74', '#8a46a8', '#c27ad8'),
  ember: rampOf('#2a0d05', '#6a1e08', '#a83a10', '#e0661c', '#ffa040', '#ffe0a0'),
  frost: rampOf('#1f3346', '#2f5272', '#4a7aa0', '#70a4c8', '#a8d4ec', '#e8f8ff'),
  wood: rampOf('#1c120b', '#2e1f12', '#45301c', '#5e4228', '#7a5838', '#96704a'),
  gold: rampOf('#2e2109', '#5a4410', '#8a6a18', '#b89028', '#e0bc48', '#fff0a0'),
};

const GRIP = rampOf('#1e130c', '#3a2416', '#523422');
const GEMS: Record<string, Packed[]> = {
  fire: [hex('#a02a08'), hex('#ff7a20'), hex('#ffe0a0')],
  frost: [hex('#2a6aa0'), hex('#8fd0ff'), hex('#ffffff')],
  storm: [hex('#4a3aa0'), hex('#b0a0ff'), hex('#ffffff')],
  venom: [hex('#3a6a10'), hex('#9ad040'), hex('#f0ffc0')],
  radiance: [hex('#a08020'), hex('#ffe08a'), hex('#ffffff')],
  gloam: [hex('#3a1050'), hex('#b050e0'), hex('#f0c0ff')],
  none: [hex('#4a4a50'), hex('#9a9aa8'), hex('#e0e0f0')],
};

export interface WeaponArt {
  pm: Pixmap;
  px: number;
  py: number;
}

function blade(pm: Pixmap, x0: number, x1: number, cy: number, width: number, M: Packed[], taper = true, curve = 0): void {
  for (let x = x0; x <= x1; x++) {
    const t = (x - x0) / Math.max(1, x1 - x0);
    const w = taper ? Math.max(1, Math.round(width * (t > 0.75 ? 1 - (t - 0.75) * 3.2 : 1))) : width;
    const oy = Math.round(curve * t * t);
    for (let k = 0; k < w; k++) {
      const y = cy - Math.floor(w / 2) + k + oy;
      const c = k === 0 ? M[5] ?? M[4] : k === w - 1 ? M[2] : M[4];
      pm.set(x, y, c);
    }
    if (w >= 3) pm.set(x, cy + oy, M[3]);
  }
}

function guard(pm: Pixmap, x: number, cy: number, h: number, M: Packed[]): void {
  for (let y = cy - h; y <= cy + h; y++) {
    pm.set(x, y, M[3]);
    pm.set(x + 1, y, M[2]);
  }
}

function grip(pm: Pixmap, x0: number, x1: number, cy: number): void {
  for (let x = x0; x <= x1; x++) {
    pm.set(x, cy, (x & 1) ? GRIP[1] : GRIP[2]);
    pm.set(x, cy + 1, GRIP[0]);
  }
}

export function weaponArt(key: string): WeaponArt {
  const [cls, mat = 'steel', seedS = '0', gem = 'none'] = key.split(':');
  const M = MATERIAL_METAL[mat] ?? MATERIAL_METAL.steel;
  const rng = new RNG(key);
  const seed = parseInt(seedS, 10) || 0;
  const G = GEMS[gem] ?? GEMS.none;
  switch (cls) {
    case 'dagger': {
      const pm = new Pixmap(14, 7);
      pm.set(1, 3, M[3]); grip(pm, 2, 4, 3); guard(pm, 5, 3, 2, M);
      blade(pm, 6, 12, 3, 2, M);
      return finish(pm, 3, 3);
    }
    case 'sword': case 'sabre': case 'longsword': {
      const len = cls === 'longsword' ? 18 : 15;
      const pm = new Pixmap(len + 4, 9);
      pm.set(1, 4, M[4]); pm.set(1, 3, M[3]);
      grip(pm, 2, 4 + (cls === 'longsword' ? 1 : 0), 4);
      const gx = 5 + (cls === 'longsword' ? 1 : 0);
      guard(pm, gx, 4, 3, seed % 3 === 2 ? MATERIAL_METAL.gold : M);
      blade(pm, gx + 2, len + 2, 4, cls === 'sabre' ? 2 : 3, M, true, cls === 'sabre' ? -2.5 : 0);
      return finish(pm, 3, 4);
    }
    case 'greatsword': {
      const pm = new Pixmap(28, 11);
      pm.set(1, 5, M[4]);
      grip(pm, 2, 6, 5);
      guard(pm, 7, 5, 4, M);
      blade(pm, 9, 26, 5, 4, M);
      return finish(pm, 4, 5);
    }
    case 'axe': {
      const pm = new Pixmap(16, 12);
      for (let x = 1; x < 13; x++) { pm.set(x, 6, M === MATERIAL_METAL.bone ? M[3] : MATERIAL_METAL.wood[3 + (x & 1)]); pm.set(x, 7, MATERIAL_METAL.wood[2]); }
      pm.poly([10, 5, 14, 1, 15, 4, 15, 9, 14, 11, 10, 8], (x) => M[x > 13 ? 5 : x > 11 ? 4 : 3]);
      return finish(pm, 3, 6);
    }
    case 'greataxe': {
      const pm = new Pixmap(24, 16);
      for (let x = 1; x < 21; x++) { pm.set(x, 8, MATERIAL_METAL.wood[3]); pm.set(x, 9, MATERIAL_METAL.wood[2]); }
      pm.poly([17, 7, 22, 1, 23, 5, 23, 11, 22, 15, 17, 10], (x) => M[x > 21 ? 5 : x > 19 ? 4 : 3]);
      pm.poly([16, 7, 13, 3, 13, 13, 16, 10], () => M[2]);
      return finish(pm, 4, 8);
    }
    case 'mace': case 'scepter': {
      const pm = new Pixmap(15, 10);
      for (let x = 1; x < 10; x++) { pm.set(x, 5, cls === 'scepter' ? MATERIAL_METAL.gold[3] : GRIP[2]); pm.set(x, 6, GRIP[0]); }
      const H = cls === 'scepter' ? MATERIAL_METAL.gold : M;
      pm.ball(11.5, 5.5, 3, 3.2, H.slice(1));
      pm.set(11, 1, H[4]); pm.set(14, 5, H[3]); pm.set(11, 9, H[2]);
      if (cls === 'scepter') pm.circle(11.5, 5.5, 1.2, G[1]);
      return finish(pm, 3, 5);
    }
    case 'warhammer': {
      const pm = new Pixmap(24, 13);
      for (let x = 1; x < 19; x++) { pm.set(x, 6, MATERIAL_METAL.wood[3]); pm.set(x, 7, MATERIAL_METAL.wood[2]); }
      pm.rect(17, 1, 5, 11, M[3]); pm.rect(17, 1, 5, 2, M[5]); pm.rect(21, 1, 1, 11, M[2]);
      return finish(pm, 4, 6);
    }
    case 'spear': {
      const pm = new Pixmap(28, 7);
      for (let x = 1; x < 22; x++) { pm.set(x, 3, MATERIAL_METAL.wood[3 + (x % 3 === 0 ? 1 : 0)]); }
      pm.poly([21, 3, 23, 1, 27, 3.5, 23, 6], (x) => M[x > 24 ? 5 : 4]);
      pm.set(21, 2, M[2]); pm.set(21, 4, M[2]);
      return finish(pm, 8, 3);
    }
    case 'halberd': {
      const pm = new Pixmap(30, 13);
      for (let x = 1; x < 25; x++) pm.set(x, 6, MATERIAL_METAL.wood[3]);
      pm.poly([20, 6, 22, 1, 25, 2, 25, 6], (x) => M[x > 23 ? 4 : 3]);
      pm.poly([24, 6, 29, 6.5, 24, 7.5], () => M[5]);
      pm.poly([20, 7, 22, 11, 21, 7], () => M[2]);
      return finish(pm, 9, 6);
    }
    case 'staff': {
      const pm = new Pixmap(26, 9);
      for (let x = 1; x < 21; x++) { pm.set(x, 4, MATERIAL_METAL.wood[3 + ((x >> 2) & 1)]); }
      pm.set(20, 3, MATERIAL_METAL.wood[4]); pm.set(20, 5, MATERIAL_METAL.wood[2]); pm.set(21, 2, MATERIAL_METAL.wood[3]); pm.set(21, 6, MATERIAL_METAL.wood[3]);
      pm.ball(23, 4, 2.4, 2.4, G);
      return finish(pm, 9, 4);
    }
    case 'wand': {
      const pm = new Pixmap(13, 5);
      for (let x = 1; x < 9; x++) pm.set(x, 2, (x & 1) ? MATERIAL_METAL.bone[3] : MATERIAL_METAL.bone[4]);
      pm.ball(10, 2, 1.8, 1.8, G);
      return finish(pm, 2, 2);
    }
    case 'bow': case 'longbow': {
      const h = cls === 'longbow' ? 22 : 17;
      const pm = new Pixmap(8, h + 2);
      const W = M === MATERIAL_METAL.steel ? MATERIAL_METAL.wood : M;
      for (let y = 1; y <= h; y++) {
        const t = (y - 1) / (h - 1) - 0.5;
        const x = Math.round(2 + (1 - 4 * t * t) * 3.5);
        pm.set(x, y, W[3]);
        pm.set(x + 1, y, W[4]);
      }
      for (let y = 2; y < h; y++) pm.set(1, y, hex('#d8d0c0', 220));
      pm.rect(5, (h >> 1) - 1, 2, 3, GRIP[2]);
      return finish(pm, 5, (h >> 1) + 1);
    }
    case 'crossbow': {
      const pm = new Pixmap(18, 15);
      for (let x = 1; x < 15; x++) { pm.set(x, 7, MATERIAL_METAL.wood[3]); pm.set(x, 8, MATERIAL_METAL.wood[2]); }
      for (let y = 1; y < 14; y++) pm.set(13 - Math.round(Math.abs(y - 7) * 0.3), y, M[3]);
      pm.line(12, 1, 3, 7, hex('#d8d0c0'));
      pm.line(12, 13, 3, 8, hex('#d8d0c0'));
      return finish(pm, 4, 8);
    }
    case 'claw': {
      const pm = new Pixmap(8, 8);
      pm.line(1, 2, 6, 1, M[4]); pm.line(1, 4, 7, 4, M[4]); pm.line(1, 6, 6, 7, M[4]);
      return finish(pm, 1, 4);
    }
    // ----------------------------------------------------------- off-hands
    case 'buckler': {
      const pm = new Pixmap(11, 11);
      pm.ball(5.5, 5.5, 4.6, 4.6, M.slice(1));
      pm.circle(5.5, 5.5, 1.4, M[5] ?? M[4]);
      return finish(pm, 5, 6);
    }
    case 'shield': case 'kite': {
      const pm = new Pixmap(12, 15);
      const face = seed % 2 === 0 ? MATERIAL_METAL.wood : M;
      pm.poly([1, 1, 11, 1, 11, 8, 6, 14, 1, 8], (x, y) => face[x < 6 ? 4 : 3 - (y > 10 ? 1 : 0)]);
      pm.line(1, 1, 11, 1, M[5] ?? M[4]);
      if (seed % 3 === 0) { pm.rect(5, 3, 2, 8, PAL.blood[3]); pm.rect(3, 5, 6, 2, PAL.blood[3]); }
      else pm.circle(6, 6, 2, M[4]);
      return finish(pm, 6, 8);
    }
    case 'tower': {
      const pm = new Pixmap(14, 20);
      pm.rect(1, 1, 12, 18, M[3]);
      pm.rect(1, 1, 4, 18, M[4]); pm.rect(11, 1, 2, 18, M[2]);
      pm.rect(1, 1, 12, 1, M[5] ?? M[4]);
      pm.rect(6, 6, 2, 8, M[1]);
      return finish(pm, 7, 11);
    }
    case 'tome': {
      const pm = new Pixmap(9, 11);
      const cover = seed % 2 ? PAL.blood : PAL.gloam;
      pm.rect(1, 1, 7, 9, cover[3]); pm.rect(1, 1, 7, 1, cover[4]);
      pm.rect(7, 2, 1, 8, hex('#d8d0b8'));
      pm.set(4, 5, G[1]);
      return finish(pm, 4, 6);
    }
    case 'torch': {
      const pm = new Pixmap(5, 12);
      for (let y = 4; y < 11; y++) pm.set(2, y, MATERIAL_METAL.wood[3]);
      pm.rect(1, 2, 3, 3, hex('#3a2a1a'));
      pm.set(2, 1, PAL.ember[6]);
      return finish(pm, 2, 8);
    }
    case 'lantern': {
      const pm = new Pixmap(7, 10);
      pm.rect(1, 2, 5, 6, M[2]);
      pm.rect(2, 3, 3, 4, PAL.ember[6]);
      pm.set(3, 4, PAL.ember[8]);
      pm.rect(2, 0, 3, 2, M[3]);
      return finish(pm, 3, 1);
    }
    default: {
      const pm = new Pixmap(10, 4);
      pm.rect(1, 1, 8, 2, M[3]);
      void rng;
      return finish(pm, 1, 2);
    }
  }
}

function finish(pm: Pixmap, px: number, py: number): WeaponArt {
  pm.outline(PAL.ink);
  return { pm, px, py };
}

const cache = new Map<string, { tex: Texture; px: number; py: number; w: number; h: number }>();
export function weaponTexture(key: string): { tex: Texture; px: number; py: number; w: number; h: number } {
  let t = cache.get(key);
  if (!t) {
    const a = weaponArt(key);
    t = { tex: atlas.add(a.pm, 'wpn:' + key), px: a.px, py: a.py, w: a.pm.w, h: a.pm.h };
    cache.set(key, t);
  }
  return t;
}

export { shade };
