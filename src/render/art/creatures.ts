import { RNG } from '../../core/rng';
import { PAL, Packed, hex, mix, rampOf, shade } from '../../gfx/color';
import { Pixmap } from '../../gfx/pixmap';
import { Facing, HumanoidLook, DEFAULT_LOOK, drawHumanoid, POSES, Pose } from './humanoid';
import { dots, glow, leafBlob } from './draw';
import { ENEMY_LOOKS } from '../../data/looks';

/**
 * Procedural creature sprite sheets (side view, flipped for left).
 */
export interface CreatureSheet {
  frames: Map<string, Pixmap>;
  w: number;
  h: number;
  footY: number;
  facings: Facing[];
}

type CPose = 'idle0' | 'idle1' | 'walk0' | 'walk1' | 'walk2' | 'walk3' | 'wind' | 'strike' | 'hurt' | 'dead';
const CPOSES: CPose[] = ['idle0', 'idle1', 'walk0', 'walk1', 'walk2', 'walk3', 'wind', 'strike', 'hurt', 'dead'];

function sheetFrom(w: number, h: number, footY: number, draw: (p: CPose) => Pixmap): CreatureSheet {
  const frames = new Map<string, Pixmap>();
  for (const p of CPOSES) {
    const pm = draw(p);
    pm.outline(PAL.ink);
    frames.set(`side:${p}`, pm);
  }
  // Map humanoid-only poses to nearest equivalents.
  frames.set('side:cast', frames.get('side:wind')!);
  frames.set('side:block', frames.get('side:wind')!);
  frames.set('side:roll0', frames.get('side:walk1')!);
  frames.set('side:roll1', frames.get('side:walk3')!);
  return { frames, w, h, footY, facings: ['side'] };
}

// ------------------------------------------------------------------ quadrupeds
interface QuadSpec {
  w: number;
  h: number;
  bodyLen: number;
  bodyH: number;
  legLen: number;
  legW: number;
  head: number;
  snout: number;
  ramp: Packed[];
  belly?: Packed;
  eye: Packed;
  ears?: 'pointy' | 'round' | 'none';
  tail?: number;
  tusks?: boolean;
  antlers?: boolean;
  mane?: Packed[];
  spikes?: Packed;
  glowEyes?: boolean;
  hump?: number;
}

function quadruped(s: QuadSpec, seed: string): CreatureSheet {
  const footY = s.h - 2;
  return sheetFrom(s.w, s.h, footY, (p) => {
    const pm = new Pixmap(s.w, s.h);
    const rng = new RNG(seed + p);
    const dead = p === 'dead';
    const cx = s.w / 2 - 2;
    let cy = footY - s.legLen - s.bodyH / 2 + 1;
    let headDX = 0, headDY = 0, crouch = 0, mouth = 0;
    const swing = p === 'walk0' ? 1 : p === 'walk2' ? -1 : 0;
    const bob = p === 'walk1' || p === 'walk3' || p === 'idle1' ? 1 : 0;
    if (p === 'wind') { crouch = 2; headDX = -1; headDY = 2; }
    if (p === 'strike') { headDX = 3; headDY = 0; mouth = 1; }
    if (p === 'hurt') { headDY = -1; headDX = -1; }
    cy += bob + crouch;
    if (dead) {
      // Lying on its side.
      const by = footY - s.bodyH * 0.35;
      pm.ellipse(cx, by, s.bodyLen / 2, s.bodyH * 0.38, s.ramp[2]);
      pm.ellipse(cx, by - 1, s.bodyLen / 2 - 1, s.bodyH * 0.25, s.ramp[3]);
      pm.ellipse(cx + s.bodyLen / 2 + s.head * 0.3, by + 1, s.head * 0.55, s.head * 0.42, s.ramp[3]);
      for (let k = 0; k < 4; k++) pm.line(cx - s.bodyLen * 0.3 + k * s.bodyLen * 0.2, by + 2, cx - s.bodyLen * 0.3 + k * s.bodyLen * 0.2 + 2, footY, s.ramp[1]);
      pm.set(Math.round(cx + s.bodyLen / 2 + s.head * 0.4), Math.round(by), PAL.ink);
      return pm;
    }
    const legX = [cx + s.bodyLen * 0.3, cx - s.bodyLen * 0.32];
    const drawLeg = (x: number, phase: number, near: boolean) => {
      const off = Math.round(phase * 2);
      const top = cy + s.bodyH * 0.2;
      const c = near ? s.ramp[2] : s.ramp[1];
      for (let k = 0; k < s.legW; k++) pm.line(x + k, top, x + k + off, footY - (crouch > 0 ? 0 : 0), c);
      pm.set(x + off, footY, shade(c, 0.7));
    };
    // Far legs.
    drawLeg(legX[0] + 1, -swing, false);
    drawLeg(legX[1] + 1, swing, false);
    // Tail.
    if (s.tail) {
      const tx = cx - s.bodyLen / 2 + 1, ty = cy - s.bodyH * 0.2;
      pm.line(tx, ty, tx - s.tail, ty - 2 + bob + (p === 'wind' ? -2 : 0), s.ramp[2], 2);
    }
    // Body.
    pm.ball(cx, cy, s.bodyLen / 2, s.bodyH / 2, s.ramp);
    if (s.hump) pm.ball(cx + s.bodyLen * 0.15, cy - s.bodyH * 0.45, s.bodyLen * 0.25, s.hump, s.ramp);
    if (s.belly) for (let x = Math.round(cx - s.bodyLen * 0.3); x < cx + s.bodyLen * 0.3; x++) pm.set(x, Math.round(cy + s.bodyH / 2 - 1), s.belly);
    if (s.mane) {
      for (let k = 0; k < 7; k++) {
        const mx = cx + s.bodyLen * 0.2 + k * 0.9, my = cy - s.bodyH / 2 + 1;
        pm.line(mx, my, mx - 1, my - 2 - (k % 2), s.mane[k % s.mane.length]);
      }
    }
    if (s.spikes) for (let k = 0; k < 5; k++) pm.set(Math.round(cx - s.bodyLen * 0.3 + k * s.bodyLen * 0.15), Math.round(cy - s.bodyH / 2 - 1), s.spikes);
    // Head.
    const hx = cx + s.bodyLen / 2 + headDX - 1, hy = cy - s.bodyH * 0.25 + headDY;
    pm.ball(hx, hy, s.head * 0.55, s.head * 0.5, s.ramp);
    if (s.snout > 0) {
      pm.rect(hx + s.head * 0.3, hy - 1, s.snout, 3, s.ramp[3]);
      pm.set(Math.round(hx + s.head * 0.3 + s.snout), Math.round(hy - 1), PAL.ink);
      if (mouth) { pm.rect(hx + s.head * 0.3, hy + 2, s.snout, 1, PAL.blood[2]); pm.set(Math.round(hx + s.head * 0.3 + s.snout - 1), Math.round(hy + 2), PAL.bone[5]); }
    }
    if (s.ears === 'pointy') {
      pm.line(hx - 1, hy - s.head * 0.4, hx - 2, hy - s.head * 0.4 - 3, s.ramp[3]);
      pm.line(hx + 1, hy - s.head * 0.4, hx + 1, hy - s.head * 0.4 - 3, s.ramp[2]);
    } else if (s.ears === 'round') {
      pm.circle(hx - 1, hy - s.head * 0.45, 1.3, s.ramp[2]);
    }
    if (s.tusks) { pm.set(Math.round(hx + s.head * 0.3 + 1), Math.round(hy + 2), PAL.bone[5]); pm.set(Math.round(hx + s.head * 0.3 + 2), Math.round(hy + 1), PAL.bone[4]); }
    if (s.antlers) {
      const ax = hx - 1, ay = hy - s.head * 0.5;
      pm.line(ax, ay, ax - 2, ay - 6, PAL.bone[3]); pm.line(ax - 1, ay - 3, ax - 4, ay - 4, PAL.bone[3]);
      pm.line(ax + 1, ay, ax + 3, ay - 6, PAL.bone[4]); pm.line(ax + 2, ay - 3, ax + 5, ay - 5, PAL.bone[4]);
    }
    const eyeC = s.glowEyes ? s.eye : PAL.ink;
    pm.set(Math.round(hx + 1), Math.round(hy - 1), eyeC);
    // Near legs.
    drawLeg(legX[0], swing, true);
    drawLeg(legX[1], -swing, true);
    void rng;
    return pm;
  });
}

// ------------------------------------------------------------------ others
function spider(seed: string, ramp: Packed[], eye: Packed, big = false): CreatureSheet {
  const W = big ? 34 : 24, H = big ? 22 : 16, foot = H - 2;
  return sheetFrom(W, H, foot, (p) => {
    const pm = new Pixmap(W, H);
    const dead = p === 'dead';
    const cx = W / 2, cy = foot - (big ? 8 : 6) + (dead ? 3 : 0);
    const ph = p === 'walk0' ? 1 : p === 'walk2' ? -1 : 0;
    // Legs.
    for (let k = 0; k < 4; k++) {
      const lx = cx - 4 + k * 2.6;
      const spread = (k - 1.5) * (big ? 4 : 3);
      const off = (k % 2 === 0 ? ph : -ph) * 1.5;
      const kneeY = cy - (big ? 5 : 4) - (dead ? -4 : 0);
      pm.line(lx, cy, lx + spread * 0.6 + off, kneeY, ramp[1]);
      pm.line(lx + spread * 0.6 + off, kneeY, lx + spread + off * 1.4, dead ? cy + 1 : foot, ramp[1]);
    }
    pm.ball(cx - (big ? 6 : 4), cy - 1, big ? 8 : 5.5, big ? 6 : 4.2, ramp);
    pm.ball(cx + (big ? 4 : 3), cy, big ? 4.5 : 3.2, big ? 4 : 3, ramp);
    if (!dead) {
      pm.set(Math.round(cx + (big ? 6 : 4)), Math.round(cy - 1), eye);
      pm.set(Math.round(cx + (big ? 5 : 3)), Math.round(cy - 2), eye);
      if (p === 'strike') { pm.line(cx + 6, cy + 1, cx + 9, cy + 3, PAL.bone[4]); }
    }
    dots(pm, cx - 5, cy - 2, 4, 3, shade(ramp[3], 1.2), new RNG(seed));
    return pm;
  });
}

function bird(seed: string, ramp: Packed[], beak: Packed, bat = false): CreatureSheet {
  const W = 22, H = 22, foot = 20;
  return sheetFrom(W, H, foot, (p) => {
    const pm = new Pixmap(W, H);
    const dead = p === 'dead';
    if (dead) {
      pm.ellipse(11, 18, 5, 2, ramp[2]);
      pm.line(6, 18, 2, 19, ramp[1]);
      pm.line(16, 18, 20, 19, ramp[1]);
      return pm;
    }
    const flap = p === 'walk0' || p === 'idle0' || p === 'wind' ? -1 : p === 'walk2' || p === 'strike' ? 1 : 0;
    const cy = 9 + (p === 'strike' ? 2 : 0);
    // Wings.
    const wy = cy - 1 + flap * 4;
    pm.poly([10, cy, 2, wy, 5, cy + 2], () => ramp[1]);
    pm.poly([12, cy, 20, wy - 1, 17, cy + 2], () => ramp[2]);
    pm.ball(11, cy + 1, 4, 3, ramp);
    pm.ball(15, cy - 1, 2.2, 2, ramp);
    if (bat) { pm.set(14, cy - 3, ramp[2]); pm.set(16, cy - 3, ramp[2]); pm.set(15, cy - 1, hex('#ff4040')); }
    else { pm.set(17, cy - 1, beak); pm.set(18, cy - 1, beak); pm.set(15, cy - 2, PAL.ink); }
    // Shadow-feet marker so the sprite floats.
    return pm;
  });
}

function crab(seed: string): CreatureSheet {
  const W = 24, H = 16, foot = 14;
  const R = rampOf('#2a1a14', '#4a2a1e', '#6a3a28', '#8a4e34', '#a8664a');
  return sheetFrom(W, H, foot, (p) => {
    const pm = new Pixmap(W, H);
    const dead = p === 'dead';
    const ph = p === 'walk0' ? 1 : p === 'walk2' ? -1 : 0;
    const cy = foot - 5 + (dead ? 2 : 0);
    for (let k = 0; k < 3; k++) {
      pm.line(8 + k * 3, cy + 2, 6 + k * 3 + ph, foot, R[1]);
      pm.line(10 + k * 2, cy + 2, 13 + k * 3 - ph, foot, R[1]);
    }
    pm.ball(12, cy, 7, 4.5, R);
    const clawUp = p === 'strike' ? -3 : p === 'wind' ? 1 : 0;
    pm.ball(19, cy - 1 + clawUp, 2.8, 2.2, R.slice(1));
    pm.ball(4.5, cy, 2.2, 1.8, R.slice(1));
    if (!dead) { pm.set(13, cy - 4, PAL.ink); pm.set(15, cy - 4, PAL.ink); }
    void seed;
    return pm;
  });
}

function wisp(seed: string, core: Packed[], big = false): CreatureSheet {
  const W = big ? 20 : 14, H = big ? 26 : 20, foot = H - 2;
  return sheetFrom(W, H, foot, (p) => {
    const pm = new Pixmap(W, H);
    if (p === 'dead') { dots(pm, W / 2, foot - 2, 3, 5, core[0], new RNG(seed)); return pm; }
    const bob = p === 'idle1' || p === 'walk1' ? -1 : p === 'walk3' ? 1 : 0;
    const cy = H * 0.42 + bob;
    pm.ball(W / 2, cy, W * 0.3, W * 0.3, core);
    for (let k = 0; k < 4; k++) pm.set(Math.round(W / 2 - 2 + k), Math.round(cy + W * 0.32 + k), core[1]);
    glow(pm, W / 2, cy, W * 0.3, core[core.length - 1], 0.5);
    return pm;
  });
}

function flameling(seed: string): CreatureSheet {
  const W = 18, H = 26, foot = 24;
  const F = PAL.ember;
  return sheetFrom(W, H, foot, (p) => {
    const pm = new Pixmap(W, H);
    const rng = new RNG(seed + p);
    if (p === 'dead') { pm.ellipse(9, foot - 1, 5, 2, PAL.basalt[3]); dots(pm, 9, foot - 1, 4, 4, F[5], rng); return pm; }
    const bob = p === 'idle1' || p === 'walk1' ? -1 : 0;
    // Basalt core with flames licking up.
    pm.ball(9, 15 + bob, 5, 6, PAL.basalt.slice(1));
    for (let k = 0; k < 7; k++) {
      const x = 4 + k * 1.6 + rng.range(-0.5, 0.5);
      const top = 3 + rng.int(0, 5) + bob;
      pm.line(x, 14 + bob, x + rng.range(-1, 1), top, F[3 + (k % 3)], 2);
    }
    pm.ball(9, 14 + bob, 3, 3.4, [F[4], F[5], F[6], F[7]]);
    pm.set(8, 13 + bob, hex('#fff8e0')); pm.set(11, 13 + bob, hex('#fff8e0'));
    if (p === 'strike') pm.ball(15, 12, 2.5, 2.5, [F[5], F[6], F[7]]);
    pm.line(6, 20 + bob, 5, foot, PAL.basalt[2], 2);
    pm.line(12, 20 + bob, 13, foot, PAL.basalt[2], 2);
    return pm;
  });
}

function wraith(seed: string, cloak: Packed[], eye: Packed, tall = 1): CreatureSheet {
  const W = 20, H = Math.round(30 * tall), foot = H - 2;
  return sheetFrom(W, H, foot, (p) => {
    const pm = new Pixmap(W, H);
    if (p === 'dead') { pm.ellipse(10, foot - 1, 7, 2, cloak[1]); return pm; }
    const bob = p === 'idle1' || p === 'walk1' ? -1 : p === 'walk3' ? 1 : 0;
    const top = 3 + bob;
    const sway = p === 'walk0' ? 1 : p === 'walk2' ? -1 : 0;
    pm.poly([10, top, 15, top + 6, 16 + sway, foot - 3, 13, foot - 6, 10, foot - 2, 7, foot - 6, 4 + sway, foot - 3, 5, top + 6], (x, y) => {
      const t = (y - top) / (foot - top);
      return cloak[Math.max(0, Math.min(cloak.length - 1, Math.round((x < 10 ? 3 : 2) - t * 2)))];
    });
    pm.ellipse(10, top + 5, 3.5, 3, PAL.ink2);
    pm.set(9, top + 5, eye); pm.set(11, top + 5, eye);
    const armY = p === 'wind' || p === 'strike' ? top + 8 : top + 12;
    pm.line(14, top + 9, 18, armY, cloak[2]);
    pm.line(6, top + 9, 2, armY, cloak[1]);
    if (p === 'strike') glow(pm, 17, armY, 3, eye, 0.6);
    void seed;
    return pm;
  });
}

function mite(seed: string, ramp: Packed[], eye: Packed): CreatureSheet {
  const W = 12, H = 10, foot = 8;
  return sheetFrom(W, H, foot, (p) => {
    const pm = new Pixmap(W, H);
    if (p === 'dead') { pm.ellipse(6, foot, 4, 1.5, ramp[1]); return pm; }
    const hop = p === 'walk0' || p === 'walk2' ? -1 : 0;
    pm.ball(6, foot - 3 + hop, 4, 3, ramp);
    pm.set(8, foot - 4 + hop, eye);
    pm.set(5, foot - 4 + hop, eye);
    pm.line(3, foot - 1 + hop, 2, foot, ramp[1]);
    pm.line(9, foot - 1 + hop, 10, foot, ramp[1]);
    void seed;
    return pm;
  });
}

function blob(seed: string, ramp: Packed[], eye: Packed, size = 1): CreatureSheet {
  const W = Math.round(20 * size), H = Math.round(16 * size), foot = H - 2;
  return sheetFrom(W, H, foot, (p) => {
    const pm = new Pixmap(W, H);
    const squash = p === 'walk0' || p === 'wind' ? 1.15 : p === 'walk2' || p === 'strike' ? 0.88 : 1;
    if (p === 'dead') { pm.ellipse(W / 2, foot - 1, W * 0.42, 2, ramp[1]); return pm; }
    const rx = W * 0.4 * squash, ry = H * 0.36 / squash;
    pm.ball(W / 2, foot - ry, rx, ry, ramp);
    pm.set(Math.round(W / 2 + rx * 0.3), Math.round(foot - ry * 1.2), eye);
    pm.set(Math.round(W / 2 - rx * 0.1), Math.round(foot - ry * 1.2), eye);
    dots(pm, W / 2, foot - ry, rx * 0.6, 4, ramp[ramp.length - 1], new RNG(seed + p));
    return pm;
  });
}

function brute(seed: string, ramp: Packed[], eye: Packed, size: number, opts: { tusks?: boolean; crystals?: Packed; bark?: boolean; horns?: boolean } = {}): CreatureSheet {
  const W = Math.round(30 * size), H = Math.round(36 * size), foot = H - 2;
  return sheetFrom(W, H, foot, (p) => {
    const pm = new Pixmap(W, H);
    const rng = new RNG(seed + p);
    const s = size;
    const cx = W / 2;
    if (p === 'dead') {
      pm.ellipse(cx, foot - 4 * s, 12 * s, 4 * s, ramp[2]);
      pm.ball(cx + 11 * s, foot - 4 * s, 4 * s, 3.5 * s, ramp);
      return pm;
    }
    const sw = p === 'walk0' ? 1 : p === 'walk2' ? -1 : 0;
    const bob = p === 'walk1' || p === 'walk3' || p === 'idle1' ? 1 : 0;
    const lean = p === 'wind' ? -2 : p === 'strike' ? 2 : 0;
    // Legs.
    pm.rect(cx - 6 * s + sw * 2, foot - 9 * s, 4 * s, 9 * s, ramp[1]);
    pm.rect(cx + 2 * s - sw * 2, foot - 9 * s, 4 * s, 9 * s, ramp[2]);
    // Torso (hunched).
    pm.ball(cx + lean, foot - 17 * s + bob, 9 * s, 9 * s, ramp);
    // Head forward & low.
    const hx = cx + 6 * s + lean * 1.5, hy = foot - 23 * s + bob;
    pm.ball(hx, hy, 4 * s, 3.6 * s, ramp);
    pm.set(Math.round(hx + 2 * s), Math.round(hy - 1), eye);
    if (opts.tusks) { pm.set(Math.round(hx + 3 * s), Math.round(hy + 2 * s), PAL.bone[5]); pm.set(Math.round(hx + 1 * s), Math.round(hy + 2 * s), PAL.bone[4]); }
    if (opts.horns) { pm.line(hx - 2 * s, hy - 3 * s, hx - 4 * s, hy - 7 * s, PAL.bone[3], 2); }
    // Arms: long, knuckles near ground.
    const armTop = foot - 21 * s + bob;
    const reach = p === 'strike' ? 8 * s : p === 'wind' ? -3 * s : 0;
    const handY = p === 'wind' ? foot - 26 * s : foot - 6 * s - (p === 'strike' ? 6 * s : 0);
    pm.line(cx + 4 * s, armTop, cx + 8 * s + reach, handY, ramp[2], Math.max(2, Math.round(3 * s)));
    pm.ball(cx + 8 * s + reach, handY, 2.5 * s, 2.5 * s, ramp.slice(1));
    pm.line(cx - 5 * s, armTop, cx - 8 * s, foot - 7 * s, ramp[1], Math.max(2, Math.round(3 * s)));
    if (opts.crystals) for (let k = 0; k < 6; k++) {
      const a = -Math.PI * 0.9 + k * 0.35;
      const x = cx + lean + Math.cos(a) * 8 * s, y = foot - 17 * s + bob + Math.sin(a) * 8 * s;
      pm.line(x, y, x + Math.cos(a) * 4 * s, y + Math.sin(a) * 4 * s, opts.crystals, 2);
    }
    if (opts.bark) for (let k = 0; k < 8; k++) pm.set(Math.round(cx + rng.range(-7, 7) * s), Math.round(foot - 17 * s + rng.range(-7, 7) * s), PAL.moss[4]);
    return pm;
  });
}

/** A chest with teeth: closed and still at rest, hopping on stubby legs, gaping to bite. */
function mimic(seed: string): CreatureSheet {
  const W = 20, H = 20, foot = 18;
  const body = PAL.wood, trim = PAL.iron;
  return sheetFrom(W, H, foot, (p) => {
    const pm = new Pixmap(W, H);
    if (p === 'dead') {
      pm.rect(3, foot - 5, 14, 5, body[2]);
      pm.rect(2, foot - 7, 16, 2, body[3]);
      for (let k = 0; k < 4; k++) pm.set(5 + k * 3, foot - 5, PAL.bone[5]);
      return pm;
    }
    const hop = p === 'walk1' || p === 'walk3' ? -2 : p === 'idle1' ? 0 : 0;
    const gape = p === 'wind' ? 5 : p === 'strike' ? 3 : p === 'walk1' || p === 'walk3' ? 1 : 0;
    const by = foot - 8 + hop;
    // Stubby legs show only when it moves or bites.
    if (p !== 'idle0' && p !== 'idle1') {
      pm.rect(5, foot - 2 + Math.min(0, hop + 1), 2, 2, PAL.gloam[3]);
      pm.rect(13, foot - 2 + Math.min(0, hop + 1), 2, 2, PAL.gloam[2]);
    }
    // Box.
    pm.rect(3, by, 14, 8, body[3]);
    pm.rect(3, by + 7, 14, 1, body[1]);
    pm.rect(3, by, 1, 8, body[4]);
    pm.rect(16, by, 1, 8, body[1]);
    pm.rect(5, by, 1, 8, trim[2]); pm.rect(14, by, 1, 8, trim[2]);
    // Lid, lifted by the gape: teeth, a tongue and an eye in the dark.
    const ly = by - 4 - gape;
    pm.rect(3, ly, 14, 4, body[4]);
    pm.rect(3, ly, 14, 1, body[5] ?? body[4]);
    pm.rect(5, ly, 1, 4, trim[2]); pm.rect(14, ly, 1, 4, trim[2]);
    if (gape > 0) {
      pm.rect(4, ly + 4, 12, gape, PAL.ink2);
      for (let k = 0; k < 6; k++) { pm.set(4 + k * 2, ly + 4, PAL.bone[6]); pm.set(5 + k * 2, by - 1, PAL.bone[5]); }
      pm.rect(7, by - 1, 6, 1, hex('#a02838'));
      pm.set(10, ly + 4 + Math.max(1, gape >> 1), hex('#ff60ff'));
    } else {
      pm.rect(3, by - 1, 14, 1, trim[2]);
      pm.rect(9, by - 1, 2, 3, trim[4] ?? trim[3]);
    }
    void seed;
    return pm;
  });
}

function golem(seed: string, ramp: Packed[], core: Packed, size = 1): CreatureSheet {
  const W = Math.round(28 * size), H = Math.round(34 * size), foot = H - 2;
  return sheetFrom(W, H, foot, (p) => {
    const pm = new Pixmap(W, H);
    const s = size, cx = W / 2;
    if (p === 'dead') {
      for (let k = 0; k < 5; k++) pm.rect(cx - 10 * s + k * 4 * s, foot - 4 * s - (k % 2) * 2, 4 * s, 4 * s, ramp[2 + (k % 2)]);
      return pm;
    }
    const sw = p === 'walk0' ? 1 : p === 'walk2' ? -1 : 0;
    const bob = p === 'walk1' || p === 'walk3' ? 1 : 0;
    pm.rect(cx - 6 * s + sw, foot - 8 * s, 4 * s, 8 * s, ramp[2]);
    pm.rect(cx + 2 * s - sw, foot - 8 * s, 4 * s, 8 * s, ramp[1]);
    pm.rect(cx - 8 * s, foot - 22 * s + bob, 16 * s, 14 * s, ramp[3]);
    pm.rect(cx - 8 * s, foot - 22 * s + bob, 16 * s, 2 * s, ramp[4]);
    pm.rect(cx + 6 * s, foot - 22 * s + bob, 2 * s, 14 * s, ramp[1]);
    pm.rect(cx - 4 * s, foot - 29 * s + bob, 8 * s, 7 * s, ramp[3]);
    pm.rect(cx - 2 * s, foot - 27 * s + bob, 5 * s, 2, core);
    const armY = p === 'strike' ? foot - 24 * s : p === 'wind' ? foot - 30 * s : foot - 14 * s;
    pm.rect(cx + 8 * s, Math.min(armY, foot - 21 * s + bob), 4 * s, Math.abs(armY - (foot - 21 * s + bob)) + 6 * s, ramp[2]);
    pm.rect(cx - 12 * s, foot - 21 * s + bob, 4 * s, 12 * s, ramp[1]);
    pm.circle(cx, foot - 15 * s + bob, 2 * s, core);
    glow(pm, cx, foot - 15 * s + bob, 4 * s, core, 0.4);
    void seed;
    return pm;
  });
}

function leech(seed: string, ramp: Packed[]): CreatureSheet {
  const W = 26, H = 12, foot = 10;
  return sheetFrom(W, H, foot, (p) => {
    const pm = new Pixmap(W, H);
    const ph = p === 'walk0' ? 0 : p === 'walk1' ? 1 : p === 'walk2' ? 2 : 3;
    const flat = p === 'dead';
    for (let k = 0; k < 6; k++) {
      const x = 4 + k * 3.2;
      const y = foot - 3 - (flat ? 0 : Math.sin(k * 0.9 + ph * 1.5) * 1.5) - (p === 'strike' && k > 3 ? 3 : 0);
      pm.ball(x, y, 2.8 - (k === 0 ? 0.6 : 0), 2.4, ramp);
    }
    if (!flat) { pm.set(22, foot - 5 - (p === 'strike' ? 3 : 0), PAL.blood[4]); }
    void seed;
    return pm;
  });
}

function terror(seed: string): CreatureSheet {
  const W = 28, H = 44, foot = 42;
  const R = PAL.gloam.slice(0, 6);
  return sheetFrom(W, H, foot, (p) => {
    const pm = new Pixmap(W, H);
    if (p === 'dead') { pm.ellipse(14, foot - 2, 12, 3, R[2]); return pm; }
    const sw = p === 'walk0' ? 2 : p === 'walk2' ? -2 : 0;
    pm.line(12, foot - 16, 10 + sw, foot, R[2], 2);
    pm.line(16, foot - 16, 18 - sw, foot, R[1], 2);
    pm.poly([9, foot - 15, 19, foot - 15, 17, foot - 32, 11, foot - 32], (x) => R[x < 14 ? 3 : 2]);
    pm.ball(14, foot - 36, 4, 5, R);
    pm.set(12, foot - 37, PAL.gloam[8]); pm.set(16, foot - 37, PAL.gloam[8]);
    const reach = p === 'strike' ? 10 : p === 'wind' ? -4 : 0;
    pm.line(17, foot - 30, 24 + reach * 0.3, foot - 14 - reach * 0.5, R[3], 1);
    pm.line(11, foot - 30, 3, foot - 14, R[2], 1);
    for (let k = 0; k < 3; k++) pm.set(24 + Math.round(reach * 0.3) + k, foot - 14 - Math.round(reach * 0.5) + k, PAL.bone[4]);
    glow(pm, 14, foot - 36, 5, PAL.gloam[7], 0.3);
    void seed;
    return pm;
  });
}

function treant(seed: string): CreatureSheet {
  const W = 30, H = 40, foot = 38;
  const R = PAL.wood;
  return sheetFrom(W, H, foot, (p) => {
    const pm = new Pixmap(W, H);
    const rng = new RNG(seed + p);
    if (p === 'dead') { pm.rect(4, foot - 6, 22, 5, R[2]); leafBlob(pm, 24, foot - 6, 5, 4, PAL.moss.slice(2), rng); return pm; }
    const sw = p === 'walk0' ? 2 : p === 'walk2' ? -2 : 0;
    pm.line(12, foot - 10, 10 + sw, foot, R[2], 3);
    pm.line(17, foot - 10, 19 - sw, foot, R[1], 3);
    pm.rect(10, foot - 26, 10, 17, R[3]);
    pm.rect(10, foot - 26, 3, 17, R[4]);
    pm.set(13, foot - 21, PAL.ember[6]); pm.set(17, foot - 21, PAL.ember[6]);
    const reach = p === 'strike' ? 6 : 0;
    pm.line(19, foot - 24, 26 + reach, foot - 12 - reach, R[2], 2);
    pm.line(10, foot - 24, 3, foot - 13, R[2], 2);
    leafBlob(pm, 15, foot - 30, 10, 6, PAL.moss.slice(1), rng);
    return pm;
  });
}

// ------------------------------------------------------------------ humanoid-based enemies
function humanoidSheet(look: Partial<HumanoidLook>): CreatureSheet {
  const l: HumanoidLook = { ...DEFAULT_LOOK, ...look };
  const frames = new Map<string, Pixmap>();
  for (const f of ['down', 'up', 'side'] as Facing[]) {
    for (const p of POSES) frames.set(`${f}:${p as Pose}`, drawHumanoid(l, f, p));
  }
  return { frames, w: 24, h: 32, footY: 30, facings: ['down', 'up', 'side'] };
}

const R = (...c: string[]) => rampOf(...c);

const SPECS: Record<string, () => CreatureSheet> = {
  wolf: () => quadruped({ w: 30, h: 20, bodyLen: 15, bodyH: 7, legLen: 6, legW: 2, head: 7, snout: 4, ramp: R('#1e1c1e', '#33302f', '#4a4644', '#625d59', '#7c766f'), belly: hex('#8a847c'), eye: hex('#e0c060'), ears: 'pointy', tail: 6 }, 'wolf'),
  rimewolf: () => quadruped({ w: 30, h: 20, bodyLen: 15, bodyH: 7, legLen: 6, legW: 2, head: 7, snout: 4, ramp: R('#3c5166', '#6a8296', '#9cb0c0', '#c8d4dc', '#eef3f6'), eye: hex('#80d0ff'), glowEyes: true, ears: 'pointy', tail: 6 }, 'rimewolf'),
  gloamhound: () => quadruped({ w: 32, h: 22, bodyLen: 16, bodyH: 8, legLen: 7, legW: 2, head: 7, snout: 4, ramp: R('#0b070e', '#170e1e', '#24152e', '#331d42', '#44275a'), eye: hex('#e070ff'), glowEyes: true, ears: 'pointy', tail: 7, spikes: hex('#7a3a90') }, 'gloamhound'),
  boar: () => quadruped({ w: 28, h: 19, bodyLen: 15, bodyH: 9, legLen: 4, legW: 2, head: 8, snout: 3, ramp: R('#1c140f', '#2f2219', '#443225', '#5a4432', '#705641'), eye: PAL.ink, ears: 'pointy', tusks: true, tail: 2, mane: R('#1c140f', '#2a1d14') }, 'boar'),
  bear: () => quadruped({ w: 40, h: 28, bodyLen: 22, bodyH: 13, legLen: 6, legW: 4, head: 10, snout: 3, ramp: R('#160f0b', '#261a12', '#3a281b', '#4f3826', '#664a33'), eye: PAL.ink, ears: 'round', hump: 4 }, 'bear'),
  deer: () => quadruped({ w: 30, h: 28, bodyLen: 14, bodyH: 7, legLen: 10, legW: 1, head: 6, snout: 3, ramp: R('#2a1c12', '#45301e', '#62462c', '#7e5c3c', '#9a744e'), belly: hex('#c8b8a0'), eye: PAL.ink, ears: 'pointy', tail: 2, antlers: true }, 'deer'),
  stalker: () => quadruped({ w: 34, h: 20, bodyLen: 18, bodyH: 7, legLen: 6, legW: 2, head: 7, snout: 2, ramp: R('#2a2214', '#4a3c22', '#6a5630', '#8a7040', '#a88a52'), eye: hex('#e0d040'), glowEyes: true, ears: 'round', tail: 9 }, 'stalker'),
  rat: () => quadruped({ w: 16, h: 10, bodyLen: 8, bodyH: 4, legLen: 2, legW: 1, head: 4, snout: 2, ramp: R('#1e1a18', '#33302c', '#4a4540', '#625c55'), eye: hex('#ff4040'), glowEyes: true, ears: 'round', tail: 6 }, 'rat'),
  goat: () => quadruped({ w: 28, h: 24, bodyLen: 13, bodyH: 7, legLen: 7, legW: 2, head: 6, snout: 2, ramp: R('#4a4640', '#6a645a', '#8a8478', '#aaa498', '#cac4b8'), eye: PAL.ink, ears: 'pointy', tail: 2, antlers: false }, 'goat'),
  spider: () => spider('spider', R('#100c0a', '#1e1712', '#2e231a', '#3f3124', '#524030'), hex('#ff4020')),
  broodmother: () => spider('brood', R('#100c0a', '#22140e', '#361e14', '#4c2a1c', '#6a3c28'), hex('#ffb020'), true),
  crow: () => bird('crow', R('#0c0a10', '#18151d', '#25212c', '#343040'), hex('#c8a040')),
  bat: () => bird('bat', R('#120c0e', '#22161a', '#342228', '#483038'), hex('#c8a040'), true),
  crab: () => crab('crab'),
  wisp: () => wisp('wisp', R('#2a4aa0', '#4a7ae0', '#8ab0ff', '#d0e0ff', '#ffffff')),
  emberwisp: () => wisp('emberwisp', [PAL.ember[3], PAL.ember[5], PAL.ember[6], PAL.ember[7], PAL.ember[8]]),
  gloamwisp: () => wisp('gloamwisp', PAL.gloam.slice(3, 9)),
  cinderling: () => flameling('cinderling'),
  frostwraith: () => wraith('frostwraith', PAL.frost.slice(0, 6), hex('#e0f8ff')),
  shade: () => wraith('shade', R('#0b070e', '#150d1c', '#211429', '#2e1c3a', '#3c254c'), hex('#e070ff')),
  barrowwight: () => wraith('wight', R('#1a1e1c', '#2a302c', '#3c443e', '#505a52', '#667066'), hex('#80ffb0'), 1.1),
  mite: () => mite('mite', R('#1e1a1e', '#332e33', '#4a444a', '#625c62'), hex('#ff8030')),
  gloomling: () => mite('gloomling', PAL.gloam.slice(1, 5), hex('#ff60ff')),
  ooze: () => blob('ooze', R('#1a2a10', '#2a4416', '#3c601e', '#527e28', '#6c9e34'), PAL.ink),
  sludge: () => blob('sludge', PAL.gloam.slice(1, 6), hex('#ff80ff'), 1.3),
  magmacrawler: () => blob('magma', [PAL.basalt[2], PAL.lava[1], PAL.lava[2], PAL.lava[3], PAL.lava[4]], hex('#fff0a0'), 1.2),
  troll: () => brute('troll', R('#1e2418', '#2e3824', '#404e32', '#546640', '#6a7e50'), hex('#ffcc40'), 1, { tusks: true }),
  rimetroll: () => brute('rimetroll', R('#3c5166', '#536c80', '#728b9d', '#97aebd', '#c8d8e4'), hex('#80d0ff'), 1.1, { tusks: true, crystals: PAL.frost[5] }),
  colossus: () => brute('colossus', PAL.gloam.slice(0, 6), hex('#ff80ff'), 1.5, { crystals: PAL.gloam[7], horns: true }),
  hollow: () => brute('hollow', R('#1a1618', '#2a2426', '#3a3234', '#4c4244', '#5e5254'), hex('#ffb060'), 0.75),
  golem: () => golem('golem', PAL.saltglass, hex('#c8fff8')),
  mimic: () => mimic('mimic'),
  sentinel: () => golem('sentinel', PAL.gold.slice(0, 6), PAL.ember[7], 1.05),
  embergolem: () => golem('embergolem', [PAL.basalt[0], PAL.basalt[1], PAL.basalt[2], PAL.lava[1], PAL.lava[2], PAL.lava[3]], PAL.ember[8], 1.15),
  leech: () => leech('leech', R('#1a100e', '#2e1a16', '#44261e', '#5a3428', '#704436')),
  terror: () => terror('terror'),
  treant: () => treant('treant'),
  beetle: () => spider('beetle', R('#1a0e08', '#3a1a0c', '#5a2a10', '#7a3a16', '#a04c1c'), PAL.ember[6]),
  // Humanoid-based enemies (looks shared with the simulation).
  ...Object.fromEntries(Object.entries(ENEMY_LOOKS).map(([k, l]) => [k, () => humanoidSheet(l)])),
};

const cache = new Map<string, CreatureSheet>();
export function creatureSheet(key: string): CreatureSheet {
  let s = cache.get(key);
  if (!s) {
    const f = SPECS[key] ?? SPECS.wolf;
    s = f();
    cache.set(key, s);
  }
  return s;
}

export function hasCreatureSprite(key: string): boolean {
  return key in SPECS;
}

export { mix };
