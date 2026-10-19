import { RNG } from '../../core/rng';
import { PAL, Packed, hex, mix, rampOf, shade } from '../../gfx/color';
import { Pixmap } from '../../gfx/pixmap';
import { BASE_BY_ID, SIMPLE_BY_ID, TIER_VISUAL } from '../../data/items';
import type { Item } from '../../sim/items';
import { MATERIAL_METAL } from './weapons';
import { MATERIAL_RAMPS } from './humanoid';
import { propArt } from './props';
import { dots, glow, rockBlob } from './draw';

/**
 * 24x24 inventory icons, drawn procedurally per base, material and seed so
 * every find looks a little different.
 */
export const ICON = 24;

const GRIP = rampOf('#1e130c', '#3a2416', '#523422');
const GEM: Record<string, Packed[]> = {
  fire: [hex('#a02a08'), hex('#ff7a20'), hex('#ffe0a0')], frost: [hex('#2a6aa0'), hex('#8fd0ff'), hex('#ffffff')],
  storm: [hex('#4a3aa0'), hex('#b0a0ff'), hex('#ffffff')], venom: [hex('#3a6a10'), hex('#9ad040'), hex('#f0ffc0')],
  radiance: [hex('#a08020'), hex('#ffe08a'), hex('#ffffff')], gloam: [hex('#3a1050'), hex('#b050e0'), hex('#f0c0ff')],
  none: [hex('#5a2a6a'), hex('#c060a0'), hex('#ffd0f0')],
};

/** Thick diagonal line from (x0,y0) to (x1,y1) with shaded edges. */
function diag(pm: Pixmap, x0: number, y0: number, x1: number, y1: number, w: number, ramp: Packed[]): void {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  for (let i = 0; i <= n; i++) {
    const t = i / Math.max(1, n);
    const x = Math.round(x0 + (x1 - x0) * t), y = Math.round(y0 + (y1 - y0) * t);
    for (let k = 0; k < w; k++) {
      const c = k === 0 ? ramp[ramp.length - 1] : k === w - 1 ? ramp[1] : ramp[Math.max(1, ramp.length - 3)];
      pm.set(x + k, y + k - (w >> 1), c);
      if (w > 1) pm.set(x + k - 1, y + k - (w >> 1), c);
    }
  }
}

function bladeDiag(pm: Pixmap, len: number, width: number, M: Packed[], guardW: number, gripLen: number, curved = false): void {
  // Handle at bottom-left, tip at top-right.
  const sx = 4, sy = 20;
  const gx = sx + gripLen, gy = sy - gripLen;
  diag(pm, sx, sy, gx, gy, 2, GRIP);
  pm.set(sx - 1, sy + 1, M[3]);
  // Guard perpendicular.
  for (let k = -guardW; k <= guardW; k++) {
    pm.set(gx + k, gy + k, M[2]);
    pm.set(gx + k + 1, gy + k, M[3]);
  }
  const tx = gx + len, ty = gy - len;
  for (let i = 1; i <= len; i++) {
    const t = i / len;
    const w = Math.max(1, Math.round(width * (t > 0.78 ? 1 - (t - 0.78) * 4 : 1)));
    const bend = curved ? Math.round(Math.sin(t * Math.PI * 0.8) * 2) : 0;
    const x = gx + i + bend, y = gy - i + bend;
    for (let k = 0; k < w; k++) {
      pm.set(x + k, y + k, k === 0 ? M[5] ?? M[4] : k === w - 1 ? M[2] : M[4]);
    }
  }
  void tx; void ty;
}

function weaponIcon(cls: string, M: Packed[], seed: number, gem: string): Pixmap {
  const pm = new Pixmap(ICON, ICON);
  const W = MATERIAL_METAL.wood;
  const G = GEM[gem] ?? GEM.none;
  switch (cls) {
    case 'dagger': bladeDiag(pm, 9, 2, M, 2, 4); break;
    case 'kris': bladeDiag(pm, 9, 2, M, 2, 4, true); break;
    case 'sword': bladeDiag(pm, 12, 2, M, 3, 4); break;
    case 'sabre': bladeDiag(pm, 12, 2, M, 2, 4, true); break;
    case 'longsword': bladeDiag(pm, 14, 3, M, 3, 4); break;
    case 'greatsword': bladeDiag(pm, 15, 3, M, 4, 3); break;
    case 'axe': case 'greataxe': {
      const big = cls === 'greataxe';
      diag(pm, 4, 21, big ? 18 : 16, big ? 7 : 9, 2, W);
      const hx = big ? 16 : 14, hy = big ? 7 : 9;
      pm.poly([hx - 1, hy - 2, hx + 6, hy - 6 - (big ? 2 : 0), hx + 7, hy + 1, hx + 3, hy + 4], (x) => M[x > hx + 4 ? 5 : x > hx + 1 ? 4 : 3]);
      if (big) pm.poly([hx - 2, hy + 1, hx - 6, hy + 2, hx - 4, hy - 4], () => M[2]);
      break;
    }
    case 'mace': case 'scepter': {
      const H = cls === 'scepter' ? MATERIAL_METAL.gold : M;
      diag(pm, 5, 20, 15, 10, 2, cls === 'scepter' ? MATERIAL_METAL.gold : GRIP);
      pm.ball(17, 8, 4, 4, H.slice(1));
      pm.set(17, 3, H[4]); pm.set(21, 7, H[3]); pm.set(14, 5, H[4]);
      if (cls === 'scepter') pm.circle(17, 8, 1.5, G[1]);
      break;
    }
    case 'warhammer': {
      diag(pm, 4, 21, 16, 9, 2, W);
      pm.poly([12, 6, 17, 1, 23, 7, 18, 12], (x, y) => M[(x + y) % 3 === 0 ? 3 : 4]);
      pm.line(12, 6, 17, 1, M[5] ?? M[4]);
      break;
    }
    case 'spear': case 'halberd': {
      diag(pm, 2, 22, 17, 7, 2, W);
      pm.poly([16, 8, 18, 3, 22, 2, 21, 6], (x) => M[x > 19 ? 5 : 4]);
      if (cls === 'halberd') pm.poly([14, 6, 17, 3, 18, 10, 14, 11], () => M[3]);
      break;
    }
    case 'staff': {
      diag(pm, 3, 22, 17, 8, 2, W);
      pm.ball(19, 5, 3.2, 3.2, G);
      pm.set(17, 8, W[4]); pm.set(21, 3, W[3]);
      glow(pm, 19, 5, 4, G[2], 0.3);
      break;
    }
    case 'wand': {
      diag(pm, 6, 19, 16, 9, 1, MATERIAL_METAL.bone);
      pm.ball(17, 7, 2.3, 2.3, G);
      break;
    }
    case 'bow': case 'longbow': {
      const B = M === MATERIAL_METAL.steel || M === MATERIAL_METAL.iron ? W : M;
      for (let i = 0; i <= 20; i++) {
        const t = i / 20;
        const x = Math.round(3 + t * 18 - Math.sin(t * Math.PI) * 5), y = Math.round(21 - t * 18 - Math.sin(t * Math.PI) * 5);
        pm.set(x, y, B[3]); pm.set(x + 1, y, B[4]);
      }
      pm.line(4, 20, 20, 4, hex('#d8d0c0'));
      pm.rect(9, 11, 2, 2, GRIP[2]);
      break;
    }
    case 'crossbow': {
      diag(pm, 4, 20, 16, 8, 2, W);
      pm.line(10, 4, 20, 14, M[3]);
      pm.line(11, 4, 21, 14, M[4]);
      pm.line(10, 4, 14, 12, hex('#d8d0c0'));
      pm.line(20, 14, 14, 12, hex('#d8d0c0'));
      break;
    }
    default:
      bladeDiag(pm, 12, 2, M, 3, 4);
  }
  void seed;
  return pm;
}

function armorIcon(slot: string, id: string, R: Packed[], seed: number): Pixmap {
  const pm = new Pixmap(ICON, ICON);
  switch (slot) {
    case 'head': {
      if (id === 'hood') {
        pm.poly([5, 20, 6, 8, 12, 3, 18, 8, 19, 20, 15, 20, 15, 11, 9, 11, 9, 20], (x) => R[x < 12 ? 3 : 2]);
        pm.rect(10, 12, 4, 6, PAL.ink2);
      } else if (id === 'circlet') {
        pm.ellipse(12, 13, 9, 4, R[3]);
        pm.ellipse(12, 13, 7, 2.5, 0);
        pm.circle(12, 9, 2, GEM.fire[1]);
      } else if (id === 'cap') {
        pm.ball(12, 13, 8, 7, R.slice(1));
        pm.rect(3, 15, 18, 3, R[1]);
      } else {
        pm.ball(12, 12, 8, 9, R.slice(1));
        pm.rect(4, 13, 16, 8, R[3]);
        pm.rect(4, 13, 3, 8, R[4] ?? R[3]);
        if (id === 'greathelm') { pm.rect(6, 12, 12, 2, PAL.ink); pm.rect(11, 6, 2, 14, R[5] ?? R[4]); }
        else if (id === 'helm') { pm.rect(7, 12, 10, 2, PAL.ink); pm.rect(11, 12, 2, 7, R[2]); }
        else { pm.rect(8, 11, 8, 8, PAL.ink2); for (let y = 4; y < 20; y += 2) pm.set(5, y, R[5] ?? R[4]); }
      }
      break;
    }
    case 'chest': {
      pm.poly([4, 6, 8, 3, 16, 3, 20, 6, 19, 21, 5, 21], (x, y) => R[Math.max(0, Math.min(R.length - 1, (x < 10 ? 4 : 3) - (y > 17 ? 1 : 0)))]);
      pm.rect(11, 4, 2, 4, PAL.ink2);
      if (id === 'hauberk') for (let y = 5; y < 21; y += 2) for (let x = 5 + (y % 4 === 1 ? 1 : 0); x < 19; x += 2) pm.set(x, y, R[2]);
      if (id === 'cuirass') { pm.rect(7, 8, 10, 1, R[5] ?? R[4]); pm.rect(11, 9, 2, 10, R[2]); }
      if (id === 'robe') { pm.poly([6, 14, 18, 14, 21, 22, 3, 22], () => R[2]); pm.rect(6, 13, 12, 1, MATERIAL_METAL.gold[3]); }
      if (id === 'jerkin' || id === 'brigandine') { pm.rect(5, 15, 14, 2, PAL.leather[1]); pm.set(12, 15, MATERIAL_METAL.gold[4]); if (id === 'brigandine') dots(pm, 12, 11, 6, 10, MATERIAL_METAL.iron[4], new RNG(seed)); }
      break;
    }
    case 'hands': {
      pm.poly([6, 20, 6, 10, 9, 7, 16, 7, 18, 11, 18, 20], (x) => R[x < 11 ? 3 : 2]);
      for (let k = 0; k < 4; k++) pm.rect(8 + k * 2.5, 4, 2, 5, R[3]);
      pm.rect(5, 18, 14, 3, R[1]);
      if (id === 'gauntlets') { pm.rect(6, 12, 12, 1, R[5] ?? R[4]); }
      break;
    }
    case 'feet': {
      pm.poly([5, 4, 11, 4, 11, 15, 19, 17, 19, 21, 5, 21], (x) => R[x < 9 ? 3 : 2]);
      pm.rect(5, 19, 14, 2, R[1]);
      if (id === 'greaves') pm.rect(5, 8, 6, 1, R[5] ?? R[4]);
      break;
    }
    case 'belt': {
      pm.rect(2, 10, 20, 5, R[3]);
      pm.rect(2, 10, 20, 1, R[4] ?? R[3]);
      pm.rect(9, 9, 6, 7, MATERIAL_METAL.gold[3]);
      pm.rect(11, 11, 2, 3, PAL.ink2);
      if (id === 'girdle') { pm.rect(4, 15, 4, 4, R[2]); pm.rect(16, 15, 4, 4, R[2]); }
      break;
    }
  }
  return pm;
}

function jewelIcon(kind: 'ring' | 'amulet', id: string, M: Packed[], seed: number): Pixmap {
  const pm = new Pixmap(ICON, ICON);
  const rng = new RNG(seed);
  const gems = [GEM.fire, GEM.frost, GEM.storm, GEM.venom, GEM.radiance, GEM.gloam];
  const gem = id === 'bandring' ? GEM.fire : id === 'coldring' ? GEM.frost : id === 'gloamring' ? GEM.gloam : gems[seed % gems.length];
  if (kind === 'ring') {
    pm.ellipse(12, 14, 7, 6, M[3]);
    pm.ellipse(12, 14.5, 4.6, 3.8, 0);
    for (let a = 0; a < Math.PI; a += 0.2) pm.set(Math.round(12 + Math.cos(a + Math.PI) * 6.5), Math.round(14 + Math.sin(a + Math.PI) * 5.5), M[5] ?? M[4]);
    if (id !== 'signet') pm.ball(12, 8, 3, 2.6, gem);
    else { pm.rect(9, 6, 6, 4, M[4]); pm.set(12, 8, PAL.ink2); }
  } else {
    pm.line(5, 3, 12, 12, M[3]);
    pm.line(19, 3, 12, 12, M[3]);
    if (id === 'charm') {
      pm.poly([9, 11, 15, 11, 14, 21, 10, 21], () => PAL.bone[4]);
      pm.set(11, 15, PAL.ink); pm.set(13, 15, PAL.ink);
    } else if (id === 'talisman') {
      pm.circle(12, 15, 5, MATERIAL_METAL.gold[3]);
      for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; pm.set(Math.round(12 + Math.cos(a) * 6.5), Math.round(15 + Math.sin(a) * 6.5), MATERIAL_METAL.gold[5]); }
      pm.circle(12, 15, 2, PAL.ember[6]);
    } else {
      pm.ball(12, 15, 5, 5.5, M.slice(1));
      pm.ball(12, 15, 2.8, 3, gem);
    }
  }
  void rng;
  return pm;
}

function lanternIcon(id: string, M: Packed[]): Pixmap {
  const pm = new Pixmap(ICON, ICON);
  const glass = id === 'gravelamp' ? [hex('#205030'), hex('#60e0a0'), hex('#d0ffe8')] : id === 'sunlamp' ? [hex('#a08020'), hex('#ffe080'), hex('#ffffff')] : [PAL.ember[4], PAL.ember[6], PAL.ember[8]];
  pm.rect(10, 1, 4, 3, M[3]);
  pm.line(8, 4, 16, 4, M[4]);
  pm.rect(7, 5, 10, 2, M[3]);
  pm.rect(7, 7, 10, 11, M[2]);
  pm.rect(9, 8, 6, 9, glass[1]);
  pm.rect(10, 10, 4, 5, glass[2]);
  pm.rect(6, 18, 12, 3, M[3]);
  if (id === 'hoodedlantern') { pm.rect(7, 7, 2, 11, M[1]); pm.rect(15, 7, 2, 11, M[1]); }
  if (id === 'censer') { pm.rect(5, 12, 14, 1, MATERIAL_METAL.gold[4]); }
  glow(pm, 12, 12, 7, glass[2], 0.25);
  return pm;
}

function offhandIcon(otype: string, M: Packed[], seed: number): Pixmap {
  const pm = new Pixmap(ICON, ICON);
  switch (otype) {
    case 'buckler':
      pm.ball(12, 12, 8, 8, M.slice(1));
      pm.circle(12, 12, 2, M[5] ?? M[4]);
      break;
    case 'shield': {
      const face = seed % 2 === 0 ? MATERIAL_METAL.wood : M;
      pm.poly([4, 3, 20, 3, 20, 12, 12, 22, 4, 12], (x) => face[x < 12 ? 4 : 3]);
      pm.line(4, 3, 20, 3, M[5] ?? M[4]);
      pm.rect(11, 5, 2, 13, PAL.blood[3]); pm.rect(6, 9, 12, 2, PAL.blood[3]);
      break;
    }
    case 'tower':
      pm.rect(5, 2, 14, 20, M[3]); pm.rect(5, 2, 4, 20, M[4]); pm.rect(17, 2, 2, 20, M[2]);
      pm.rect(11, 6, 2, 12, M[1]);
      break;
    case 'tome': {
      const cover = seed % 2 ? PAL.blood : PAL.gloam;
      pm.rect(5, 4, 13, 17, cover[3]); pm.rect(5, 4, 13, 2, cover[4]);
      pm.rect(17, 5, 2, 15, hex('#d8d0b8'));
      pm.circle(11, 12, 2.5, MATERIAL_METAL.gold[4]);
      break;
    }
    case 'torch':
      diag(pm, 6, 20, 14, 12, 2, MATERIAL_METAL.wood);
      pm.ball(16, 8, 4, 5, [PAL.ember[3], PAL.ember[5], PAL.ember[6], PAL.ember[7]]);
      break;
  }
  return pm;
}

const POTION: Record<string, Packed[]> = {
  red: [hex('#6a1010'), hex('#c02a2a'), hex('#ff7070')], green: [hex('#205020'), hex('#40a040'), hex('#a0f0a0')],
  blue: [hex('#102050'), hex('#3060c0'), hex('#90b8ff')], gold: [hex('#705010'), hex('#e0b030'), hex('#fff0a0')],
  violet: [hex('#301040'), hex('#7a30a0'), hex('#d090f0')], orange: [hex('#6a3008'), hex('#e07020'), hex('#ffc080')],
  teal: [hex('#104040'), hex('#30a0a0'), hex('#a0f0e8')], white: [hex('#606060'), hex('#c8c8c8'), hex('#ffffff')],
  oil: [hex('#3a2a10'), hex('#8a6a20'), hex('#d0b060')], wine: [hex('#3a0818'), hex('#8a1838'), hex('#d06080')],
};

function simpleIcon(icon: string, seed: number): Pixmap {
  const [kind, arg = ''] = icon.split(':');
  const pm = new Pixmap(ICON, ICON);
  const rng = new RNG(icon);
  switch (kind) {
    case 'potion': case 'flask': {
      const c = POTION[arg] ?? POTION.red;
      pm.rect(10, 3, 4, 2, PAL.wood[3]);
      pm.rect(10, 5, 4, 3, hex('#a0b0b8'));
      pm.ball(12, 14, 6.5, 6.5, [hex('#506068'), hex('#8090a0'), hex('#b0c0c8')]);
      pm.ellipse(12, 15, 5.2, 5, c[1]);
      pm.ellipse(12, 16, 4.5, 3.5, c[0]);
      pm.set(10, 12, c[2]); pm.set(9, 13, hex('#ffffff'));
      break;
    }
    case 'vial': {
      const c = POTION[arg === 'fire' ? 'orange' : arg === 'frost' ? 'blue' : arg === 'venom' ? 'green' : 'gold'];
      pm.rect(10, 3, 4, 3, PAL.wood[3]);
      pm.rect(9, 6, 6, 15, hex('#8090a0'));
      pm.rect(10, 9, 4, 11, c[1]);
      pm.rect(10, 9, 1, 11, c[2]);
      break;
    }
    case 'bomb': {
      const c = arg === 'fire' ? PAL.ember.slice(2) : arg === 'frost' ? PAL.frost.slice(1) : arg === 'radiance' ? PAL.gold.slice(2) : rampOf('#3a2a10', '#6a4a20', '#8a6a30', '#aa8a40');
      pm.ball(11, 14, 7, 7, c);
      pm.line(15, 8, 18, 4, PAL.earth[4]);
      pm.set(19, 3, PAL.ember[7]); pm.set(18, 2, PAL.ember[6]);
      break;
    }
    case 'food': {
      if (arg === 'berry') { for (let k = 0; k < 6; k++) pm.ball(8 + rng.int(0, 8), 9 + rng.int(0, 8), 2.4, 2.4, [hex('#301040'), hex('#6a2a8a'), hex('#a060c0')]); }
      else if (arg === 'meat') { pm.ball(12, 12, 7, 5, [hex('#5a1818'), hex('#a03030'), hex('#d06060')]); pm.rect(17, 14, 5, 2, PAL.bone[4]); }
      else if (arg === 'roast') { pm.ball(12, 12, 7, 5, [hex('#3a1a0a'), hex('#7a3a18'), hex('#b06a30')]); pm.rect(17, 14, 5, 2, PAL.bone[4]); }
      else if (arg === 'bread') { pm.ball(12, 13, 8, 5, [hex('#6a4018'), hex('#a8702c'), hex('#d8a860')]); pm.line(8, 11, 10, 13, hex('#6a4018')); pm.line(13, 11, 15, 13, hex('#6a4018')); }
      else { pm.ellipse(12, 15, 8, 5, PAL.wood[3]); pm.ellipse(12, 13, 7, 3, arg === 'stew' ? hex('#8a5a2a') : arg === 'pie' ? hex('#c8a060') : hex('#a03030')); }
      break;
    }
    case 'herb': {
      const a = propArt(arg, 0, 0);
      pm.blit(a.pm, 12 - a.pm.w / 2, 12 - a.pm.h / 2);
      return pm;
    }
    case 'ore': {
      const veins: Record<string, Packed> = { iron: hex('#b86a3a'), silver: hex('#e8e8f0'), black: hex('#7a8090'), star: hex('#a0c0ff'), ember: PAL.ember[6] };
      rockBlob(pm, 12, 13, 8, 6.5, PAL.ash.slice(2, 8), rng);
      dots(pm, 12, 13, 6, 9, veins[arg] ?? veins.iron, rng);
      if (arg === 'ember') glow(pm, 12, 13, 6, PAL.ember[6], 0.3);
      break;
    }
    case 'ingot': {
      const M = MATERIAL_METAL[arg === 'black' ? 'blacksteel' : arg === 'star' ? 'starmetal' : arg === 'sun' ? 'sunsteel' : arg === 'silver' ? 'steel' : arg];
      pm.poly([4, 16, 8, 9, 20, 9, 20, 13, 16, 20, 4, 20], (x, y) => M[y < 12 ? 5 : x > 15 ? 2 : 3] ?? M[3]);
      break;
    }
    case 'gem': {
      const c = arg === 'frost' ? PAL.frost.slice(2) : arg === 'salt' ? PAL.saltglass.slice(2) : PAL.gloam.slice(4);
      pm.poly([12, 3, 19, 10, 12, 21, 5, 10], (x) => c[Math.min(c.length - 1, x < 12 ? 3 : 1)]);
      pm.line(12, 3, 12, 21, c[c.length - 1]);
      break;
    }
    case 'mat': {
      switch (arg) {
        case 'wood': case 'emberwood': {
          const R = arg === 'emberwood' ? rampOf('#5a1a08', '#9a3a10', '#d06a20', '#ffa040') : PAL.wood.slice(1);
          for (let k = 0; k < 3; k++) { pm.rect(3, 6 + k * 5, 18, 4, R[1 + (k % 2)]); pm.ellipse(20, 8 + k * 5, 1.6, 2, R[3]); }
          break;
        }
        case 'stone': rockBlob(pm, 12, 13, 8, 6, PAL.ash.slice(2, 8), rng); break;
        case 'charcoal': rockBlob(pm, 12, 13, 7, 5, PAL.basalt, rng); break;
        case 'hide': case 'leather': pm.poly([4, 6, 10, 4, 18, 5, 21, 12, 17, 20, 7, 19, 3, 13], (x) => (arg === 'leather' ? PAL.leather : MATERIAL_RAMPS.hide)[x < 12 ? 4 : 3]); break;
        case 'bone': pm.line(5, 18, 18, 5, PAL.bone[4], 2); pm.ball(5, 18, 2.5, 2.5, PAL.bone.slice(2)); pm.ball(18, 5, 2.5, 2.5, PAL.bone.slice(2)); break;
        case 'chitin': pm.poly([4, 12, 12, 4, 20, 12, 12, 20], (x) => rampOf('#2a1a0a', '#4a2e14', '#6a4420', '#8a5a2c')[x < 12 ? 3 : 2]); break;
        case 'ichor': pm.ball(12, 14, 6, 6, PAL.gloam.slice(1, 6)); pm.set(10, 12, PAL.gloam[8]); break;
        case 'essence': pm.ball(12, 12, 5, 5, PAL.ember.slice(4)); glow(pm, 12, 12, 7, PAL.ember[7], 0.5); break;
        case 'cloth': pm.poly([4, 8, 18, 5, 20, 18, 6, 20], () => MATERIAL_RAMPS.linen[3]); pm.line(6, 12, 18, 10, MATERIAL_RAMPS.linen[1]); break;
        case 'flint': rockBlob(pm, 12, 13, 6, 5, rampOf('#2a2a30', '#4a4a54', '#6a6a78', '#9090a0'), rng); break;
        case 'resin': pm.ball(12, 13, 5, 6, [hex('#6a4010'), hex('#b07020'), hex('#e0a840')]); break;
        case 'feather': pm.line(6, 20, 18, 4, PAL.ash[6]); for (let k = 0; k < 8; k++) pm.line(8 + k * 1.3, 17 - k * 1.7, 12 + k * 1.3, 18 - k * 1.7, PAL.ash[5]); break;
        default: rockBlob(pm, 12, 13, 7, 6, PAL.ash.slice(2, 8), rng);
      }
      break;
    }
    case 'kit':
      for (let k = 0; k < 3; k++) pm.rect(4, 10 + k * 3, 16, 2, PAL.wood[2 + (k % 2)]);
      pm.line(5, 8, 19, 20, PAL.leather[2]);
      pm.ball(12, 6, 3, 3, PAL.ember.slice(4));
      break;
    case 'scroll':
      pm.rect(5, 6, 14, 12, hex('#d8d0b0'));
      pm.rect(4, 5, 16, 2, PAL.wood[3]); pm.rect(4, 17, 16, 2, PAL.wood[3]);
      for (let y = 9; y < 16; y += 2) pm.line(7, y, 16, y, hex('#8a7a5a'));
      if (arg === 'gold') pm.circle(12, 12, 2, MATERIAL_METAL.gold[4]);
      break;
    case 'lens':
      pm.circle(11, 11, 7, MATERIAL_METAL.gold[3]);
      pm.circle(11, 11, 5, hex('#a0d0e0'));
      pm.set(9, 9, hex('#ffffff'));
      pm.line(16, 16, 21, 21, MATERIAL_METAL.wood[3], 2);
      break;
    case 'shard':
      pm.poly([12, 2, 17, 10, 13, 22, 7, 12], (x) => (arg === 'heart' ? PAL.ember : PAL.gold)[Math.min(7, x < 12 ? 6 : 4)]);
      glow(pm, 12, 12, 8, arg === 'heart' ? PAL.ember[7] : PAL.gold[6], 0.3);
      break;
    case 'sigil':
      pm.circle(12, 12, 8.5, MATERIAL_METAL.gold[2]);
      pm.circle(12, 12, 7, PAL.ember[3]);
      pm.circle(12, 12, 4.5, PAL.ember[5]);
      pm.line(12, 5, 12, 19, PAL.ember[7]);
      pm.line(5, 12, 19, 12, PAL.ember[7]);
      pm.set(12, 12, hex('#ffffff'));
      glow(pm, 12, 12, 8, PAL.ember[7], 0.35);
      break;
    case 'trophy':
      // A great fang on a knotted cord, with a dark stain at the root.
      pm.line(4, 5, 12, 9, PAL.leather[2], 1);
      pm.line(20, 5, 12, 9, PAL.leather[2], 1);
      pm.poly([9, 8, 15, 8, 14, 13, 12, 21, 10, 13], (x) => PAL.bone[x < 12 ? 6 : 4]);
      pm.line(10, 9, 14, 9, hex('#6a1a14'));
      pm.set(11, 15, PAL.bone[7]);
      pm.set(12, 9, MATERIAL_METAL.gold[5]);
      break;
    case 'map':
      pm.poly([3, 6, 9, 3, 15, 6, 21, 3, 21, 18, 15, 21, 9, 18, 3, 21], () => hex('#c8b890'));
      pm.line(9, 3, 9, 18, hex('#a08a60'));
      pm.line(15, 6, 15, 21, hex('#a08a60'));
      for (let k = 0; k < 5; k++) pm.set(5 + k * 2, 15 - k, hex('#6a5030'));
      pm.line(15, 10, 18, 13, hex('#b02020'));
      pm.line(18, 10, 15, 13, hex('#b02020'));
      break;
    case 'note':
      pm.rect(5, 4, 14, 17, hex('#c8bc98'));
      pm.poly([14, 4, 19, 4, 19, 9], () => hex('#a89a78'));
      for (let y = 8; y < 19; y += 2) pm.line(7, y, 16 - (y % 4), y, hex('#5a4a3a'));
      break;
    case 'key':
      pm.circle(7, 9, 4, MATERIAL_METAL.gold[4]); pm.circle(7, 9, 2, 0);
      pm.rect(10, 8, 11, 2, MATERIAL_METAL.gold[3]); pm.rect(17, 10, 2, 4, MATERIAL_METAL.gold[3]); pm.rect(20, 10, 1, 3, MATERIAL_METAL.gold[3]);
      break;
    case 'ammo':
      for (let k = 0; k < 3; k++) pm.line(4 + k * 3, 20, 16 + k * 3, 4, PAL.wood[4]);
      break;
    case 'compass':
      pm.circle(12, 12, 9, MATERIAL_METAL.gold[2]);
      pm.circle(12, 12, 7, hex('#1a1820'));
      pm.line(12, 12, 16, 6, PAL.ember[6], 1);
      pm.line(12, 12, 9, 17, PAL.ash[5], 1);
      pm.set(12, 12, MATERIAL_METAL.gold[6]);
      glow(pm, 16, 6, 3, PAL.ember[7], 0.5);
      break;
    case 'journal':
      pm.rect(5, 3, 14, 18, PAL.leather[3]); pm.rect(5, 3, 2, 18, PAL.leather[1]);
      pm.rect(8, 7, 8, 2, hex('#c8bc98'));
      pm.circle(12, 14, 2.5, MATERIAL_METAL.gold[4]);
      break;
    default:
      pm.circle(12, 12, 6, hex('#ff00ff'));
  }
  void seed;
  return pm;
}

/** Build the icon pixmap for an item (without rarity frame). */
export function itemIcon(it: Item): Pixmap {
  const b = BASE_BY_ID[it.base];
  let pm: Pixmap;
  if (b) {
    const mkey = TIER_VISUAL[b.family][it.tier];
    const metal = MATERIAL_METAL[mkey] ?? MATERIAL_METAL.iron;
    const ramp = MATERIAL_RAMPS[mkey] ?? MATERIAL_RAMPS.cloth;
    switch (b.kind) {
      case 'weapon': {
        const M = b.family === 'wood' ? (b.wclass === 'mace' ? MATERIAL_METAL.wood : MATERIAL_METAL[['wood', 'wood', 'blacksteel', 'ember', 'gold'][it.tier]]) : b.family === 'bone' ? MATERIAL_METAL.bone : metal;
        pm = weaponIcon(b.id === 'kris' ? 'kris' : b.wclass, M, it.seed, b.element ?? 'none');
        break;
      }
      case 'armor': pm = armorIcon(b.slot, b.id, b.family === 'metal' ? metal : ramp, it.seed); break;
      case 'accessory': pm = jewelIcon(b.slot, b.id, metal, it.seed); break;
      case 'lantern': pm = lanternIcon(b.id, metal); break;
      case 'offhand': pm = offhandIcon(b.otype, metal, it.seed); break;
    }
  } else {
    const s = SIMPLE_BY_ID[it.base];
    pm = simpleIcon(String(it.data?.icon ?? s?.icon ?? 'mat:stone'), it.seed);
  }
  pm.outline(PAL.ink);
  if (it.rarity === 'relic' && it.dormant === undefined) {
    // Awakened relics shimmer.
    for (let i = 0; i < pm.data.length; i++) if ((pm.data[i] >>> 24) && (i * 7) % 13 === 0) pm.data[i] = mix(pm.data[i], hex('#ffd070'), 0.5);
  }
  return pm;
}

export function iconKey(it: Item): string {
  return `${it.base}:${it.tier}:${it.seed % 8}:${it.rarity === 'relic' && it.dormant === undefined ? 'a' : ''}:${it.data?.icon ?? ''}`;
}

export { shade };
