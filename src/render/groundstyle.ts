import { hash2 } from '../core/rng';
import { Simplex, valueNoise } from '../core/noise';
import { PAL, Packed, hex, mix } from '../gfx/color';
import { bayer } from '../gfx/pixmap';
import { G } from '../world/defs';

/**
 * Per-pixel ground "shaders": world-space functions so terrain never tiles
 * visibly. Each returns a packed colour for world pixel (x, y).
 */
export type GroundFn = (x: number, y: number) => Packed;

const H = (x: number, y: number, s: number) => hash2(x, y, s) / 4294967296;
const SX = new Simplex(0x5eed);
/** Smooth noise in [0,1] for large features; value noise only for fine grain. */
const vn = (x: number, y: number, s: number) => (SX.noise(x + (s % 97) * 13.37, y - (s % 89) * 7.91) + 1) * 0.5;
const fine = (x: number, y: number, s: number) => valueNoise(x, y, s);

function pick(ramp: Packed[], v: number, x: number, y: number, dither = 0.9): Packed {
  const n = ramp.length;
  let f = v * (n - 1) + (bayer(x, y) - 0.5) * dither;
  let i = Math.round(f);
  if (i < 0) i = 0;
  else if (i >= n) i = n - 1;
  return ramp[i];
}

function grassy(ramp: Packed[], seed: number, base = 0.45, blade = 0.07): GroundFn {
  return (x, y) => {
    const v = base + (vn(x / 9, y / 9, seed) - 0.5) * 0.42 + (vn(x / 3, y / 3, seed + 7) - 0.5) * 0.16;
    const h = H(x, y, seed);
    if (h < blade) return ramp[Math.min(ramp.length - 1, Math.floor(v * (ramp.length - 1)) + 2)];
    if (h > 1 - blade * 0.5) return ramp[Math.max(0, Math.floor(v * (ramp.length - 1)) - 1)];
    return pick(ramp, v, x, y);
  };
}

function speckled(ramp: Packed[], seed: number, base: number, scale: number, amp: number, speck: number): GroundFn {
  return (x, y) => {
    const v = base + (vn(x / scale, y / scale, seed) - 0.5) * amp;
    const h = H(x, y, seed + 3);
    if (h < speck) return ramp[Math.max(0, Math.floor(v * (ramp.length - 1)) - 2)];
    if (h > 1 - speck) return ramp[Math.min(ramp.length - 1, Math.ceil(v * (ramp.length - 1)) + 1)];
    return pick(ramp, v, x, y);
  };
}

function cellular(x: number, y: number, cell: number, seed: number): { d1: number; d2: number; id: number } {
  const cx = Math.floor(x / cell), cy = Math.floor(y / cell);
  let d1 = 1e9, d2 = 1e9, id = 0;
  for (let oy = -1; oy <= 1; oy++) {
    for (let ox = -1; ox <= 1; ox++) {
      const gx = cx + ox, gy = cy + oy;
      const hh = hash2(gx, gy, seed);
      const px = (gx + ((hh & 255) / 255) * 0.8 + 0.1) * cell;
      const py = (gy + (((hh >>> 8) & 255) / 255) * 0.8 + 0.1) * cell;
      const d = (px - x) * (px - x) + (py - y) * (py - y);
      if (d < d1) { d2 = d1; d1 = d; id = hh; } else if (d < d2) d2 = d;
    }
  }
  return { d1: Math.sqrt(d1), d2: Math.sqrt(d2), id };
}

const GRASS = [hex('#1f2a1a'), hex('#28361f'), hex('#324526'), hex('#3e542d'), hex('#4b6335'), hex('#5b733f')];
const MOSS = [hex('#1a2416'), hex('#21301c'), hex('#2a3b22'), hex('#344829'), hex('#405631'), hex('#4e6539')];
const DRYG = [hex('#4a3f22'), hex('#62542b'), hex('#7a6a36'), hex('#948142'), hex('#ad984f'), hex('#c4ae62')];
const HEATH = [hex('#2a1f24'), hex('#3a2a2f'), hex('#4a343a'), hex('#5a3f46'), hex('#6a4a52')];
const HEATH_GRASS = [hex('#232a1a'), hex('#2e3822'), hex('#3a462a'), hex('#475434'), hex('#56643e')];
const HEATH_FLOWER = [hex('#8a5a7e'), hex('#a8709a')];
const BOGWATER = [hex('#10170f'), hex('#162016'), hex('#1d2a1c'), hex('#253424'), hex('#2f4130'), hex('#4a5e48')];
const BOGSCUM = [hex('#2e3a1e'), hex('#3d4c24'), hex('#4e602c'), hex('#62763a')];
const TUNDRA = [hex('#3b4640'), hex('#4b5750'), hex('#5b6860'), hex('#6c7a71'), hex('#8d9a92'), hex('#b8c4c0')];
const THORN = [hex('#1a1810'), hex('#222015'), hex('#2b2a1a'), hex('#353320'), hex('#403d27'), hex('#2a3418')];

export function buildGroundStyles(): GroundFn[] {
  const s: GroundFn[] = [];
  const water = (deep: boolean): GroundFn => (x, y) => {
    const ramp = PAL.water;
    const w = vn(x / 14 + y / 40, y / 6, 91) * 0.6 + vn(x / 5, y / 3, 92) * 0.4;
    let v = (deep ? 0.18 : 0.38) + (w - 0.5) * 0.3;
    if (w > 0.78 && ((x + y * 3) & 7) < 3) v += 0.25;
    return pick(ramp, Math.max(0, Math.min(1, v)), x, y, 0.6);
  };
  s[G.DeepWater] = water(true);
  s[G.Water] = water(false);
  s[G.Shallows] = (x, y) => {
    const bottom = vn(x / 6, y / 6, 31);
    const w = vn(x / 12 + y / 30, y / 5, 33);
    let c = pick(PAL.water, 0.58 + (bottom - 0.5) * 0.3, x, y, 0.7);
    if (w > 0.8 && ((x * 2 + y) & 7) < 3) c = PAL.water[6];
    if (H(x, y, 34) < 0.015) c = PAL.sand[2];
    return c;
  };
  s[G.Sand] = (x, y) => {
    const rip = Math.sin((x * 0.15 + y * 0.6 + vn(x / 20, y / 20, 41) * 6)) * 0.5 + 0.5;
    const v = 0.55 + (vn(x / 7, y / 7, 42) - 0.5) * 0.25 + (rip - 0.5) * 0.12;
    if (H(x, y, 43) < 0.02) return PAL.sand[1];
    return pick(PAL.sand, v, x, y);
  };
  s[G.Grass] = grassy(GRASS, 51, 0.5);
  s[G.Moss] = grassy(MOSS, 52, 0.5, 0.05);
  s[G.Dirt] = speckled(PAL.earth, 53, 0.36, 7, 0.3, 0.035);
  s[G.Road] = (x, y) => {
    const v = 0.46 + (vn(x / 8, y / 8, 61) - 0.5) * 0.25;
    const h = H(x, y, 62);
    if (h < 0.03) return PAL.earth[2];
    if (h > 0.985) return PAL.ash[5];
    const rut = vn(x / 3, y / 3, 63);
    return pick(PAL.earth, v + (rut > 0.75 ? -0.12 : 0), x, y);
  };
  s[G.Stone] = (x, y) => {
    const c = cellular(x, y, 11, 71);
    let v = 0.42 + (((c.id >>> 16) & 255) / 255 - 0.5) * 0.18 + (vn(x / 5, y / 5, 72) - 0.5) * 0.12;
    if (c.d2 - c.d1 < 1.0) v -= 0.16;
    return pick(PAL.ash, v, x, y);
  };
  s[G.Snow] = (x, y) => {
    const v = 0.62 + (vn(x / 16, y / 16, 81) - 0.5) * 0.3 + (vn(x / 4, y / 4, 82) - 0.5) * 0.08;
    if (H(x, y, 83) < 0.01) return PAL.snow[5];
    return pick(PAL.snow, v, x, y);
  };
  s[G.Ice] = (x, y) => {
    const streak = vn(x / 40 + y / 14, y / 40, 91);
    let v = 0.55 + (streak - 0.5) * 0.3 + (vn(x / 6, y / 6, 93) - 0.5) * 0.08;
    // Sparse hairline cracks.
    if (Math.abs(vn(x / 18, y / 18, 92) - 0.5) < 0.012) v += 0.18;
    return pick(PAL.frost, v, x, y, 0.5);
  };
  s[G.Ash] = speckled(PAL.ash, 101, 0.4, 10, 0.28, 0.04);
  s[G.Basalt] = (x, y) => {
    const c = cellular(x, y, 9, 111);
    let v = 0.45 + (((c.id >>> 12) & 255) / 255 - 0.5) * 0.25;
    if (c.d2 - c.d1 < 0.9) v = 0.05;
    return pick(PAL.basalt, v, x, y, 0.5);
  };
  s[G.Lava] = (x, y) => {
    const n1 = vn(x / 10, y / 10, 121), n2 = vn(x / 4, y / 4, 122);
    const crust = n1 * 0.7 + n2 * 0.3;
    if (crust < 0.32) return pick(PAL.basalt, 0.3 + crust, x, y);
    return pick(PAL.lava, Math.min(1, (crust - 0.3) * 1.6), x, y, 0.8);
  };
  s[G.Mud] = (x, y) => {
    const v = 0.3 + (vn(x / 8, y / 8, 131) - 0.5) * 0.3;
    const wet = vn(x / 15, y / 15, 132);
    if (wet > 0.72) return mix(pick(PAL.earth, v, x, y), PAL.water[3], 0.35);
    return pick(PAL.earth, v, x, y);
  };
  s[G.Bog] = (x, y) => {
    // Murky standing water with drifting scum and faint ripples.
    const scum = vn(x / 11, y / 11, 141) * 0.75 + fine(x / 3, y / 3, 142) * 0.25;
    if (scum > 0.66) return pick(BOGSCUM, (scum - 0.66) * 2.4, x, y, 0.8);
    const rip = vn(x / 16 + y / 40, y / 5, 143);
    let v = 0.35 + (scum - 0.4) * 0.5;
    if (rip > 0.78 && ((x + y * 2) & 7) < 2) v += 0.3;
    return pick(BOGWATER, Math.max(0, Math.min(1, v)), x, y, 0.6);
  };
  s[G.DryGrass] = grassy(DRYG, 151, 0.52, 0.08);
  s[G.Heather] = (x, y) => {
    // Low purple-brown heath with grass showing through.
    const base = vn(x / 9, y / 9, 161);
    const h = H(x, y, 162);
    if (base < 0.35) return pick(HEATH_GRASS, 0.3 + base, x, y);
    if (h < 0.1) return HEATH_FLOWER[(hash2(x, y, 163) & 1)];
    if (h > 0.96) return HEATH_GRASS[4];
    return pick(HEATH, 0.35 + (base - 0.35) * 0.9 + (fine(x / 2, y / 2, 164) - 0.5) * 0.2, x, y);
  };
  s[G.GloamSoil] = (x, y) => {
    const vein = Math.abs(vn(x / 12, y / 12, 171) - 0.5);
    const v = 0.3 + (vn(x / 6, y / 6, 172) - 0.5) * 0.25;
    if (vein < 0.018) return PAL.gloam[7];
    if (vein < 0.04) return PAL.gloam[5];
    return pick(PAL.gloam.slice(0, 5), v, x, y);
  };
  s[G.Saltflat] = (x, y) => {
    const c = cellular(x, y, 14, 181);
    let v = 0.62 + (((c.id >>> 16) & 255) / 255 - 0.5) * 0.12;
    if (c.d2 - c.d1 < 0.7) v = 0.35;
    return pick(PAL.saltglass, v, x, y, 0.5);
  };
  s[G.Cobble] = (x, y) => {
    const c = cellular(x, y, 5, 191);
    if (c.d2 - c.d1 < 0.9) return PAL.ash[1];
    const v = 0.42 + (((c.id >>> 10) & 255) / 255 - 0.5) * 0.3 - (c.d1 / 5) * 0.12;
    return pick(PAL.ash, v, x, y, 0.4);
  };
  s[G.WoodFloor] = (x, y) => {
    const row = Math.floor(y / 4);
    const off = (hash2(row, 0, 201) & 15);
    const seam = ((x + off) % 16 === 0) || (y % 4 === 3);
    if (seam) return PAL.wood[1];
    const grain = vn(x / 6, row * 3.1, 202);
    return pick(PAL.wood, 0.45 + (grain - 0.5) * 0.4 + ((hash2(Math.floor((x + off) / 16), row, 203) & 7) - 3.5) * 0.03, x, y, 0.5);
  };
  s[G.StoneFloor] = (x, y) => {
    if (x % 8 === 0 || y % 8 === 0) return PAL.ash[1];
    const t = hash2(Math.floor(x / 8), Math.floor(y / 8), 211);
    const v = 0.36 + ((t & 255) / 255 - 0.5) * 0.18 + (vn(x / 3, y / 3, 212) - 0.5) * 0.08;
    return pick(PAL.ash, v, x, y, 0.4);
  };
  s[G.Farmland] = (x, y) => {
    const furrow = (y % 4) < 2;
    const v = (furrow ? 0.22 : 0.38) + (vn(x / 6, y / 6, 221) - 0.5) * 0.15;
    if (!furrow && H(x, y, 222) < 0.05) return PAL.moss[4];
    return pick(PAL.earth, v, x, y, 0.4);
  };
  s[G.Gravel] = speckled(PAL.ash, 231, 0.45, 4, 0.35, 0.12);
  s[G.Tundra] = grassy(TUNDRA, 241, 0.42, 0.06);
  s[G.Thornfloor] = (x, y) => {
    const v = 0.42 + (vn(x / 7, y / 7, 251) - 0.5) * 0.35;
    const h = H(x, y, 252);
    if (h < 0.04) return THORN[5];
    if (h > 0.97) return PAL.earth[4];
    return pick(THORN.slice(0, 5), v, x, y);
  };
  s[G.Bridge] = (x, y) => {
    const seam = x % 5 === 0;
    if (seam) return PAL.wood[1];
    const plank = Math.floor(x / 5);
    const v = 0.55 + ((hash2(plank, Math.floor(y / 24), 261) & 15) - 7.5) * 0.02 + (vn(plank * 3.7, y / 5, 262) - 0.5) * 0.25;
    return pick(PAL.wood, v, x, y, 0.4);
  };
  s[G.CaveFloor] = speckled(PAL.basalt.concat([PAL.ash[2], PAL.ash[3]]), 271, 0.5, 9, 0.3, 0.04);
  s[G.AuricFloor] = (x, y) => {
    const lx = x % 16, ly = y % 16;
    if (lx === 0 || ly === 0) return PAL.gold[1];
    if ((lx === 8 && ly > 5 && ly < 11) || (ly === 8 && lx > 5 && lx < 11)) return PAL.gold[2];
    const v = 0.5 + (vn(x / 5, y / 5, 281) - 0.5) * 0.18 + ((hash2(x >> 4, y >> 4, 282) & 15) - 7.5) * 0.012;
    return pick([hex('#3a352a'), hex('#4a4334'), hex('#5a5240'), hex('#6b624c'), hex('#7d7358')], v, x, y, 0.4);
  };
  s[G.BlackSand] = speckled(PAL.basalt, 291, 0.55, 6, 0.3, 0.05);
  s[G.Rug] = (x, y) => {
    const lx = x % 16, ly = y % 16;
    const border = lx < 2 || ly < 2 || lx > 13 || ly > 13;
    const diamond = Math.abs(lx - 7.5) + Math.abs(ly - 7.5) < 4;
    return border ? PAL.gold[2] : diamond ? PAL.blood[4] : pick(PAL.blood, 0.4, x, y);
  };
  s[G.Carpet] = (x, y) => {
    const v = 0.4 + (vn(x / 4, y / 4, 311) - 0.5) * 0.2;
    return pick(PAL.gloam.slice(1, 6), v, x, y, 0.5);
  };
  s[G.Sludge] = (x, y) => {
    const n = vn(x / 9 + y / 30, y / 6, 321);
    if (n > 0.74) return PAL.gloam[6];
    return pick(PAL.gloam.slice(0, 5), 0.3 + n * 0.4, x, y, 0.6);
  };
  return s;
}
