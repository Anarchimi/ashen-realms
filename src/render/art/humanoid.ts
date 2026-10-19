import { PAL, Packed, hex, mix, rampOf, shade } from '../../gfx/color';
import { Pixmap } from '../../gfx/pixmap';

/**
 * Paper-doll humanoid sprite sheets. Frames are 24x32 with the feet at
 * (12, 30). Equipment changes regenerate the sheet (cheap).
 */
export const HF_W = 24;
export const HF_H = 32;
export const HF_FOOT_Y = 30;

export type Facing = 'down' | 'up' | 'side';
export type Pose = 'idle0' | 'idle1' | 'walk0' | 'walk1' | 'walk2' | 'walk3' | 'wind' | 'strike' | 'cast' | 'hurt' | 'roll0' | 'roll1' | 'dead' | 'block';
export const POSES: Pose[] = ['idle0', 'idle1', 'walk0', 'walk1', 'walk2', 'walk3', 'wind', 'strike', 'cast', 'hurt', 'roll0', 'roll1', 'dead', 'block'];
export const FACINGS: Facing[] = ['down', 'up', 'side'];

export type ChestStyle = 'none' | 'cloth' | 'robe' | 'leather' | 'mail' | 'plate' | 'rags' | 'cultist';
export type HelmStyle = 'none' | 'hood' | 'cap' | 'coif' | 'helm' | 'greathelm' | 'circlet' | 'crown' | 'skullcap' | 'hornhelm';

export interface HumanoidLook {
  skin: number;
  hair: number;
  hairStyle: number;
  beard: boolean;
  broad: boolean;
  chest: ChestStyle;
  chestRamp: Packed[];
  helm: HelmStyle;
  helmRamp: Packed[];
  gloves: Packed[] | null;
  boots: Packed[];
  legs: Packed[];
  cloak: Packed[] | null;
  eyeGlow: Packed | null;
  skeleton: boolean;
  /** Override skin ramp (e.g. pale undead, bark). */
  skinRamp?: Packed[];
}

export const DEFAULT_LOOK: HumanoidLook = {
  skin: 0, hair: 1, hairStyle: 0, beard: false, broad: false,
  chest: 'cloth', chestRamp: rampOf('#2a2420', '#3e342c', '#544638', '#6a5844', '#806c54'),
  helm: 'none', helmRamp: PAL.steel,
  gloves: null, boots: PAL.leather, legs: rampOf('#1e1a18', '#2c2622', '#3a322c', '#4a4038'), cloak: null,
  eyeGlow: null, skeleton: false,
};

export function lookKey(l: HumanoidLook): string {
  const r = (a: Packed[] | null | undefined) => (a ? a[Math.min(2, a.length - 1)].toString(36) : '-');
  return [l.skin, l.hair, l.hairStyle, l.beard ? 1 : 0, l.broad ? 1 : 0, l.chest, r(l.chestRamp), l.helm, r(l.helmRamp), r(l.gloves),
    r(l.boots), r(l.legs), r(l.cloak), l.eyeGlow ?? '-', l.skeleton ? 1 : 0, r(l.skinRamp)].join('|');
}

interface PoseParams {
  bob: number;
  legL: number; // vertical lift of left leg (down/up facings) or stride (side)
  legR: number;
  armL: number;
  armR: number;
  lean: number;
  crouch: number;
}

function poseParams(p: Pose): PoseParams {
  const z = { bob: 0, legL: 0, legR: 0, armL: 0, armR: 0, lean: 0, crouch: 0 };
  switch (p) {
    case 'idle1': return { ...z, bob: 1 };
    case 'walk0': return { ...z, legL: 2, legR: -1, armL: -1, armR: 1, bob: 0 };
    case 'walk1': return { ...z, bob: 1 };
    case 'walk2': return { ...z, legL: -1, legR: 2, armL: 1, armR: -1, bob: 0 };
    case 'walk3': return { ...z, bob: 1 };
    case 'wind': return { ...z, armR: -3, lean: -1 };
    case 'strike': return { ...z, armR: 2, lean: 1, legL: 1 };
    case 'cast': return { ...z, armL: -4, armR: -4 };
    case 'hurt': return { ...z, lean: -2, bob: 1 };
    case 'block': return { ...z, armL: -2, armR: -1, crouch: 1 };
    default: return z;
  }
}

class Doll {
  pm: Pixmap;
  constructor(readonly l: HumanoidLook, readonly ox: number, readonly oy: number) {
    this.pm = new Pixmap(HF_W, HF_H);
  }
  get skin(): Packed[] {
    if (this.l.skeleton) return PAL.bone;
    return this.l.skinRamp ?? PAL.skin[this.l.skin % PAL.skin.length];
  }
  get hair(): Packed[] {
    return PAL.hair[this.l.hair % PAL.hair.length];
  }
  rect(x: number, y: number, w: number, h: number, c: Packed): void {
    this.pm.rect(this.ox + x, this.oy + y, w, h, c);
  }
  px(x: number, y: number, c: Packed): void {
    this.pm.set(this.ox + x, this.oy + y, c);
  }
}

/** Draw one frame. All coordinates relative to a 24x32 cell, feet at y=30. */
export function drawHumanoid(l: HumanoidLook, facing: Facing, pose: Pose): Pixmap {
  if (pose === 'dead') return drawDead(l);
  if (pose === 'roll0' || pose === 'roll1') return drawRoll(l, facing, pose === 'roll1');
  const pp = poseParams(pose);
  const d = new Doll(l, 0, pp.bob + pp.crouch);
  const S = d.skin;
  const C = l.chestRamp;
  const broad = l.broad ? 1 : 0;
  const side = facing === 'side';
  const back = facing === 'up';
  const torsoX = 7 - broad, torsoW = 10 + broad * 2;
  const legTop = 20;
  const robe = l.chest === 'robe' || l.chest === 'cultist';

  // Cloak behind the body (visible mostly from back and sides).
  if (l.cloak) {
    const K = l.cloak;
    if (back) {
      d.rect(6 - broad, 11, 12 + broad * 2, 16, K[2]);
      d.rect(6 - broad, 11, 1, 16, K[3]);
      d.rect(17 + broad, 11, 1, 16, K[1]);
      d.rect(6 - broad, 26, 12 + broad * 2, 1, K[1]);
    } else if (side) {
      d.rect(5 + pp.lean * -1, 12, 4, 13, K[1]);
    } else {
      d.rect(6 - broad, 12, 1, 12, K[1]);
      d.rect(17 + broad, 12, 1, 12, K[1]);
    }
  }

  // ---------------------------------------------------------------- legs
  const L = l.legs, BT = l.boots;
  const drawLeg = (x: number, lift: number, w = 3) => {
    const top = legTop;
    const bottom = 29 - Math.max(0, lift);
    d.rect(x, top, w, bottom - top - 2, L[2]);
    d.rect(x, top, 1, bottom - top - 2, L[3]);
    d.rect(x, bottom - 2, w, 3, BT[2]);
    d.rect(x, bottom - 2, w, 1, BT[3]);
    if (!side) d.rect(x, bottom, w, 1, BT[1]);
  };
  if (l.skeleton) {
    const B = PAL.bone;
    const legS = (x: number, lift: number) => {
      const bottom = 29 - Math.max(0, lift);
      d.rect(x + 1, legTop, 1, bottom - legTop - 1, B[3]);
      d.rect(x, bottom - 1, 3, 2, B[2]);
      d.px(x + 1, legTop + 4, B[4]);
    };
    if (side) { legS(9 + pp.legL, 0); legS(12 - pp.legL, 0); } else { legS(8, pp.legL); legS(13, pp.legR); }
  } else if (side) {
    const stride = pp.legL - pp.legR;
    drawLeg(10 - Math.round(stride * 0.8), 0);
    drawLeg(11 + Math.round(stride * 0.8), 0);
  } else {
    drawLeg(8, pp.legL);
    drawLeg(13, pp.legR);
  }

  // ---------------------------------------------------------------- torso
  const T0 = 11;
  const lean = side ? pp.lean : 0;
  const chestColor = (k: number) => C[Math.max(0, Math.min(C.length - 1, k))];
  if (l.skeleton && l.chest === 'none') {
    const B = PAL.bone;
    d.rect(11 + lean, T0, 2, 9, B[3]);
    for (let r = 0; r < 4; r++) d.rect(8 + lean, T0 + 1 + r * 2, 8, 1, B[r % 2 ? 2 : 4]);
    d.rect(9 + lean, T0 + 8, 6, 2, B[2]);
  } else {
    const chest = l.chest === 'none' ? 'cloth' : l.chest;
    const tx = torsoX + lean;
    const bottom = robe ? 27 : legTop + 1;
    for (let y = T0; y < bottom; y++) {
      const widen = robe && y > legTop ? Math.min(2, Math.floor((y - legTop) / 3) + 1) : 0;
      for (let x = tx - widen; x < tx + torsoW + widen; x++) {
        const u = (x - (tx - widen)) / (torsoW + widen * 2 - 1);
        let k = u < 0.25 ? 3 : u > 0.75 ? 1 : 2;
        if (chest === 'mail' && ((x + y) & 1) === 0) k -= 1;
        if (chest === 'plate' && y === T0 + 1 && u > 0.2 && u < 0.6) k = 4;
        if (chest === 'rags' && ((x * 7 + y * 3) % 9 === 0)) k = 0;
        d.px(x, y, chestColor(k));
      }
    }
    // Robe hem / tunic hem.
    if (robe) d.rect(tx - 2, 26, torsoW + 4, 1, chestColor(0));
    // Belt.
    if (!robe || l.chest === 'cultist') {
      d.rect(tx, legTop - 1, torsoW, 2, PAL.leather[1]);
      if (!back) d.px(tx + (side ? torsoW - 3 : (torsoW >> 1)), legTop - 1, PAL.gold[3]);
    }
    // Details.
    if (chest === 'leather' && !back) {
      d.rect(tx + 2, T0 + 1, 1, 7, chestColor(1));
      d.rect(tx + torsoW - 3, T0 + 1, 1, 7, chestColor(1));
    }
    if (chest === 'plate') {
      // Pauldrons.
      d.rect(tx - 1, T0, 3, 3, chestColor(4));
      d.rect(tx + torsoW - 2, T0, 3, 3, chestColor(3));
      if (!back) d.rect(tx + (torsoW >> 1) - 1, T0 + 3, 2, 4, chestColor(1));
    }
    if (chest === 'cultist' && !back) {
      d.rect(tx + (torsoW >> 1) - 1, T0 + 2, 2, 2, PAL.gloam[7]);
    }
    // Neck shadow.
    d.rect(10, T0, 4, 1, shade(S[2], 0.8));
  }

  // ---------------------------------------------------------------- arms
  const sleeve = l.chest === 'plate' ? C : l.chest === 'mail' ? C : l.chest === 'none' ? S : C;
  const hand = l.gloves ?? S;
  const drawArm = (x: number, dy: number, front: boolean) => {
    const top = T0 + 1;
    const len = 7;
    const y0 = top + Math.min(0, dy);
    const y1 = top + len + dy;
    if (l.skeleton && l.chest === 'none') {
      d.rect(x, y0, 1, y1 - y0, PAL.bone[3]);
      d.rect(x, y1, 2, 2, PAL.bone[4]);
      return;
    }
    d.rect(x, y0, 2, y1 - y0, sleeve[front ? 2 : 1]);
    d.rect(x, y0, 1, y1 - y0, sleeve[front ? 3 : 2]);
    d.rect(x, y1, 2, 2, hand[front ? 3 : 2]);
  };
  if (side) {
    drawArm(12 + lean + Math.round(pp.armR * 0.5), pp.armR, true);
  } else {
    drawArm(torsoX - 2, pp.armL, !back);
    drawArm(torsoX + torsoW, pp.armR, !back);
  }

  // ---------------------------------------------------------------- head
  const hx = 8 + (side ? 1 + lean : 0), hy = 3;
  drawHead(d, hx, hy, facing, l);
  d.pm.outline(PAL.ink);
  return d.pm;
}

function drawHead(d: Doll, hx: number, hy: number, facing: Facing, l: HumanoidLook): void {
  const S = d.skin, Hh = d.hair;
  const side = facing === 'side', back = facing === 'up';
  // Skull / face.
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      if ((y === 0 || y === 7) && (x === 0 || x === 7)) continue;
      const u = x / 7;
      d.px(hx + x, hy + y, S[u < 0.3 ? 4 : u > 0.75 ? 2 : 3]);
    }
  }
  if (l.skeleton) {
    if (!back) {
      const ex = side ? [5] : [2, 5];
      for (const e of ex) { d.px(hx + e, hy + 3, PAL.ink); d.px(hx + e, hy + 4, PAL.ink); }
      if (l.eyeGlow) for (const e of ex) d.px(hx + e, hy + 3, l.eyeGlow);
      d.rect(hx + (side ? 4 : 2), hy + 6, side ? 3 : 4, 1, PAL.bone[1]);
    }
  } else if (!back) {
    const eye = l.eyeGlow ?? PAL.ink;
    if (side) {
      d.px(hx + 5, hy + 4, eye);
      d.px(hx + 7, hy + 5, S[2]);
    } else {
      d.px(hx + 2, hy + 4, eye);
      d.px(hx + 5, hy + 4, eye);
      d.px(hx + 3, hy + 6, shade(S[2], 0.85));
      d.px(hx + 4, hy + 6, shade(S[2], 0.85));
    }
    if (l.beard) {
      const B = Hh;
      if (side) d.rect(hx + 3, hy + 6, 4, 2, B[1]);
      else { d.rect(hx + 1, hy + 6, 6, 2, B[1]); d.rect(hx + 2, hy + 8, 4, 1, B[0]); }
    }
  }
  // Hair (unless covered).
  const covered = l.helm === 'hood' || l.helm === 'helm' || l.helm === 'greathelm' || l.helm === 'coif' || l.helm === 'hornhelm';
  if (!covered && !l.skeleton) {
    const st = l.hairStyle % 6;
    if (st !== 2) {
      // Top.
      d.rect(hx, hy - 1, 8, 2, Hh[1]);
      d.rect(hx + 1, hy - 2, 6, 1, Hh[2]);
      d.rect(hx + 1, hy - 1, 3, 1, Hh[2]);
      if (back) d.rect(hx, hy, 8, st === 1 || st === 5 ? 9 : 5, Hh[1]);
      else if (side) { d.rect(hx, hy, 3, st === 1 ? 7 : 4, Hh[1]); d.rect(hx + 3, hy, 4, 1, Hh[1]); }
      else { d.rect(hx, hy, 1, st === 1 ? 7 : 3, Hh[1]); d.rect(hx + 7, hy, 1, st === 1 ? 7 : 3, Hh[0]); d.rect(hx + 1, hy, 6, 1, Hh[1]); }
      if (st === 3 && (back || side)) d.rect(hx + (side ? -1 : 3), hy + 4, 2, 5, Hh[0]); // ponytail
      if (st === 4) { d.px(hx - 1, hy, Hh[1]); d.px(hx + 8, hy + 1, Hh[0]); d.px(hx + 3, hy - 3, Hh[2]); }
      if (st === 5 && !back) { d.rect(hx - 1, hy + 2, 1, 6, Hh[0]); d.rect(hx + 8, hy + 2, 1, 6, Hh[0]); }
    }
  }
  // Headgear.
  const R = l.helmRamp;
  switch (l.helm) {
    case 'hood': {
      d.rect(hx - 1, hy - 2, 10, 3, R[2]);
      d.rect(hx - 1, hy + 1, 2, 7, R[side ? 2 : 1]);
      d.rect(hx + 7, hy + 1, 2, 7, R[1]);
      if (back) d.rect(hx - 1, hy - 2, 10, 10, R[2]);
      else if (side) d.rect(hx - 1, hy - 2, 5, 10, R[2]);
      d.rect(hx, hy - 2, 4, 1, R[3]);
      if (!back) d.rect(hx + 1, hy + 1, 6, 1, shade(R[0], 0.8));
      break;
    }
    case 'cap':
      d.rect(hx, hy - 2, 8, 3, R[2]);
      d.rect(hx, hy - 2, 4, 1, R[3]);
      d.rect(hx - 1, hy + 1, 10, 1, R[1]);
      break;
    case 'coif':
      d.rect(hx - 1, hy - 1, 10, 3, R[2]);
      d.rect(hx - 1, hy + 2, 2, 6, R[2]);
      d.rect(hx + 7, hy + 2, 2, 6, R[1]);
      if (back) d.rect(hx - 1, hy - 1, 10, 9, R[2]);
      for (let y = hy - 1; y < hy + 8; y += 2) d.px(hx - 1, y, R[3]);
      break;
    case 'helm': case 'hornhelm': {
      d.rect(hx - 1, hy - 2, 10, 8, R[3]);
      d.rect(hx - 1, hy - 2, 3, 8, R[4]);
      d.rect(hx + 7, hy - 2, 2, 8, R[2]);
      if (!back) {
        if (side) d.rect(hx + 4, hy + 3, 4, 1, PAL.ink);
        else d.rect(hx + 1, hy + 3, 6, 1, PAL.ink);
        d.rect(hx + 3, hy - 2, 2, 8, R[5] ?? R[4]);
      }
      d.rect(hx - 1, hy + 6, 10, 1, R[1]);
      if (l.helm === 'hornhelm') { d.rect(hx - 3, hy - 4, 2, 4, PAL.bone[4]); d.rect(hx + 9, hy - 4, 2, 4, PAL.bone[3]); }
      break;
    }
    case 'greathelm':
      d.rect(hx - 1, hy - 3, 10, 11, R[3]);
      d.rect(hx - 1, hy - 3, 3, 11, R[4]);
      if (!back) { d.rect(hx + 1, hy + 2, 6, 1, PAL.ink); d.px(hx + 3, hy + 5, PAL.ink); d.px(hx + 5, hy + 5, PAL.ink); }
      d.rect(hx - 1, hy - 3, 10, 1, R[5] ?? R[4]);
      break;
    case 'circlet':
      d.rect(hx, hy, 8, 1, PAL.gold[4]);
      if (!back) d.px(hx + 4, hy, PAL.ember[7]);
      break;
    case 'crown':
      d.rect(hx, hy - 1, 8, 2, PAL.gold[4]);
      d.px(hx + 1, hy - 2, PAL.gold[5]); d.px(hx + 4, hy - 3, PAL.gold[6]); d.px(hx + 6, hy - 2, PAL.gold[5]);
      break;
    case 'skullcap':
      d.rect(hx, hy - 1, 8, 3, R[2]);
      d.rect(hx + 1, hy - 2, 6, 1, R[3]);
      break;
    default:
      break;
  }
}

function drawRoll(l: HumanoidLook, facing: Facing, alt: boolean): Pixmap {
  const pm = new Pixmap(HF_W, HF_H);
  const C = l.chest === 'none' ? (l.skeleton ? PAL.bone : PAL.skin[l.skin % PAL.skin.length]) : l.chestRamp;
  const cy = 23, cx = 12;
  pm.ball(cx, cy, 6.5, 6, [C[1], C[2], C[3], C[Math.min(C.length - 1, 4)]]);
  const S = l.skeleton ? PAL.bone : l.skinRamp ?? PAL.skin[l.skin % PAL.skin.length];
  const hxo = alt ? 3 : -3;
  if (facing !== 'up') pm.ball(cx + (facing === 'side' ? 4 : hxo * 0.3), cy - 3 + (alt ? 2 : 0), 3, 3, [S[2], S[3], S[4]]);
  pm.rect(cx - 4 + (alt ? 1 : 0), cy + 4, 3, 2, l.boots[2]);
  pm.rect(cx + 2 - (alt ? 1 : 0), cy + 4, 3, 2, l.boots[2]);
  if (l.cloak) pm.rect(cx - 6, cy - 2 + (alt ? 1 : -1), 3, 5, l.cloak[2]);
  pm.outline(PAL.ink);
  return pm;
}

function drawDead(l: HumanoidLook): Pixmap {
  const pm = new Pixmap(HF_W, HF_H);
  const C = l.chest === 'none' ? (l.skeleton ? PAL.bone : PAL.skin[l.skin % PAL.skin.length]) : l.chestRamp;
  const S = l.skeleton ? PAL.bone : l.skinRamp ?? PAL.skin[l.skin % PAL.skin.length];
  // Body lying sideways, head to the left.
  pm.rect(7, 24, 10, 5, C[2]);
  pm.rect(7, 24, 10, 1, C[3]);
  pm.rect(17, 25, 5, 3, l.legs[2]);
  pm.rect(21, 25, 2, 3, l.boots[2]);
  pm.ball(4.5, 26, 3.5, 3, [S[2], S[3], S[4]]);
  if (l.cloak) pm.rect(8, 28, 9, 2, l.cloak[1]);
  if (l.skeleton) { pm.set(3, 25, PAL.ink); pm.set(5, 25, PAL.ink); }
  pm.outline(PAL.ink);
  return pm;
}

/** Ramps for material visuals, used by equipment → look conversion. */
export const MATERIAL_RAMPS: Record<string, Packed[]> = {
  iron: PAL.iron.concat([PAL.iron[5]]),
  steel: PAL.steel,
  blacksteel: PAL.blacksteel.concat([hex('#6a7080')]),
  starmetal: PAL.starmetal,
  sunsteel: PAL.sunsteel,
  leather: PAL.leather,
  hide: rampOf('#2a2018', '#3e3024', '#544232', '#6a5440', '#80684e', '#967c5e'),
  cloth: PAL.cloth.concat([hex('#7e7068')]),
  linen: rampOf('#4a4640', '#625c54', '#7a746a', '#948d82', '#ada69a', '#c6c0b4'),
  wool: rampOf('#2a2228', '#3c3038', '#504048', '#64525a', '#78646c', '#8c7880'),
  ember: rampOf('#3a1206', '#5c1e0c', '#842c12', '#a83c1a', '#cc5426', '#e87438'),
  gloam: PAL.gloam.slice(1, 7),
  bone: PAL.bone,
  gold: PAL.gold,
  crimson: rampOf('#2a0a0e', '#420f16', '#5e1820', '#7a222a', '#962e34', '#b43e42'),
  azure: rampOf('#0e1a2a', '#152842', '#1e385a', '#2a4a72', '#385e8a', '#4a74a2'),
  forest: rampOf('#101a12', '#18281a', '#223824', '#2c4a2e', '#385c3a', '#467048'),
  ash: PAL.ash.slice(1, 7),
  pale: rampOf('#4a4a50', '#6a6a72', '#8a8a94', '#aaaab4', '#cacad4', '#eaeaf0'),
};

export function mixRamp(a: Packed[], b: Packed[], t: number): Packed[] {
  const n = Math.max(a.length, b.length);
  const out: Packed[] = [];
  for (let i = 0; i < n; i++) out.push(mix(a[Math.min(i, a.length - 1)], b[Math.min(i, b.length - 1)], t));
  return out;
}
