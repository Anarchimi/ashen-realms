import { RNG } from '../../core/rng';
import { PAL, Packed, hex, mix, rampOf, shade } from '../../gfx/color';
import { Pixmap } from '../../gfx/pixmap';
import { Art, INK, dots, glow, leafBlob, rockBlob, trunk } from './draw';

/** Procedural art for every non-tree world object. */

const STONE = PAL.ash.slice(1, 8);
const WOOD = PAL.wood;
const BUSH = rampOf('#18221a', '#213021', '#2b3e2a', '#374e34', '#455f3f', '#56724c');
const IRON = PAL.iron;
const GOLD = PAL.gold;

function mk(w: number, h: number): Pixmap {
  return new Pixmap(w, h);
}
function tall(pm: Pixmap, ax?: number, ay?: number): Art {
  pm.outline(INK);
  return { pm, ax: ax ?? pm.w >> 1, ay: ay ?? pm.h - 2 };
}
function flat(pm: Pixmap, outline = true): Art {
  if (outline) pm.outline(INK);
  return { pm, ax: pm.w >> 1, ay: pm.h >> 1 };
}

function rock(rng: RNG, w: number, h: number, ramp: Packed[]): Pixmap {
  const pm = mk(w + 4, h + 4);
  rockBlob(pm, (w + 4) / 2, (h + 4) / 2 + 1, w / 2, h / 2, ramp, rng);
  return pm;
}

function crystals(rng: RNG, ramp: Packed[], count: number, maxH: number): Pixmap {
  const pm = mk(18, maxH + 4);
  for (let i = 0; i < count; i++) {
    const cx = 9 + rng.range(-5, 5), h = rng.range(maxH * 0.45, maxH), w = rng.range(2, 3.5);
    const by = maxH + 2, lean = rng.range(-2, 2);
    pm.poly([cx - w, by, cx + w, by, cx + w * 0.5 + lean, by - h * 0.8, cx + lean, by - h, cx - w * 0.6 + lean, by - h * 0.8], (x) => {
      const u = (x - (cx - w)) / (w * 2);
      return ramp[Math.max(0, Math.min(ramp.length - 1, Math.floor((1 - u) * ramp.length * 0.9 + 0.5)))];
    });
  }
  return pm;
}

function bushArt(rng: RNG, ramp: Packed[], w = 14, h = 11): Pixmap {
  const pm = mk(w + 4, h + 4);
  const cx = (w + 4) / 2;
  leafBlob(pm, cx, h / 2 + 3, w / 2, h / 2, ramp, rng);
  leafBlob(pm, cx - w * 0.22, h / 2 + 2, w * 0.3, h * 0.35, ramp, rng);
  return pm;
}

function grassBlades(rng: RNG, ramp: Packed[], n: number, h: number): Pixmap {
  const pm = mk(14, h + 3);
  for (let i = 0; i < n; i++) {
    const x = rng.int(2, 11), len = rng.int(Math.floor(h * 0.5), h), lean = rng.range(-1.5, 1.5);
    pm.line(x, h + 1, x + lean, h + 1 - len, ramp[rng.int(1, ramp.length - 1)]);
  }
  return pm;
}

function herb(rng: RNG, stem: Packed, bloom: Packed[], kind: 'flower' | 'mush' | 'root' | 'sprig' | 'moss' | 'berry'): Pixmap {
  const pm = mk(12, 12);
  switch (kind) {
    case 'flower':
      for (let i = 0; i < 3; i++) {
        const x = 3 + i * 3, top = rng.int(2, 5);
        pm.line(x, 10, x, top + 1, stem);
        pm.set(x - 1, top, bloom[1]); pm.set(x + 1, top, bloom[1]); pm.set(x, top - 1, bloom[2]); pm.set(x, top, bloom[0]);
        pm.set(x, top + 1, bloom[1]);
      }
      break;
    case 'mush':
      for (let i = 0; i < 3; i++) {
        const x = 3 + i * 3, y = rng.int(6, 8);
        pm.line(x, 10, x, y, hex('#c8c0b0'));
        pm.ellipse(x, y - 1, 2.2, 1.4, bloom[1]);
        pm.set(x - 1, y - 2, bloom[2]);
      }
      break;
    case 'root':
      pm.line(2, 9, 9, 7, bloom[0], 2);
      pm.line(5, 8, 7, 10, bloom[1]);
      pm.line(4, 5, 5, 8, stem); pm.line(7, 4, 7, 7, stem);
      pm.set(4, 4, stem); pm.set(8, 3, stem);
      break;
    case 'sprig':
      for (let i = 0; i < 4; i++) {
        const x = 2 + i * 2.5;
        pm.line(x, 10, x + rng.range(-1, 1), 4, stem);
        pm.set(Math.round(x) - 1, 5 + i % 2, bloom[0]);
        pm.set(Math.round(x) + 1, 6 - i % 2, bloom[1]);
      }
      break;
    case 'moss':
      pm.ellipse(6, 8, 5, 3, bloom[0]);
      dots(pm, 6, 8, 4, 10, bloom[1], rng);
      dots(pm, 6, 7, 3, 4, bloom[2], rng);
      break;
    case 'berry':
      pm.line(2, 10, 6, 4, stem); pm.line(6, 4, 10, 8, stem);
      for (const [bx, by] of [[4, 6], [7, 5], [9, 7], [5, 8]]) { pm.set(bx, by, bloom[1]); pm.set(bx + 1, by, bloom[0]); }
      break;
  }
  return pm;
}

function crate(rng: RNG): Pixmap {
  const pm = mk(14, 15);
  pm.rect(1, 3, 12, 11, WOOD[3]);
  pm.rect(1, 1, 12, 3, WOOD[5]);
  pm.rect(1, 3, 12, 1, WOOD[1]);
  pm.line(1, 4, 12, 13, WOOD[2]);
  pm.rect(1, 3, 1, 11, WOOD[2]); pm.rect(12, 3, 1, 11, WOOD[1]);
  pm.rect(1, 13, 12, 1, WOOD[1]);
  if (rng.chance(0.5)) pm.set(4, 8, IRON[3]);
  return pm;
}

function barrel(): Pixmap {
  const pm = mk(12, 16);
  pm.ellipse(6, 9, 5, 6.5, WOOD[3]);
  pm.rect(1, 4, 10, 10, WOOD[3]);
  for (let y = 3; y < 15; y++) { pm.set(2, y, WOOD[2]); pm.set(9, y, WOOD[1]); pm.set(5, y, WOOD[4]); }
  pm.ellipse(6, 3.5, 4.5, 2, WOOD[5]);
  pm.ellipse(6, 3.5, 3, 1, WOOD[2]);
  pm.rect(1, 6, 10, 1, IRON[2]); pm.rect(1, 12, 10, 1, IRON[2]);
  return pm;
}

function chest(open: boolean, body: Packed[], trim: Packed[], big = false): Pixmap {
  const w = big ? 16 : 14;
  const pm = mk(w, 14);
  pm.rect(1, 6, w - 2, 7, body[3]);
  pm.rect(1, 12, w - 2, 1, body[1]);
  pm.rect(1, 6, 1, 7, body[4]); pm.rect(w - 2, 6, 1, 7, body[1]);
  if (open) {
    pm.rect(2, 7, w - 4, 2, PAL.ink2);
    pm.rect(1, 2, w - 2, 4, body[2]);
    pm.rect(1, 2, w - 2, 1, body[4]);
  } else {
    pm.rect(1, 3, w - 2, 4, body[4]);
    pm.rect(1, 3, w - 2, 1, body[5] ?? body[4]);
    pm.rect(1, 6, w - 2, 1, trim[2]);
    pm.rect((w >> 1) - 1, 6, 2, 3, trim[4] ?? trim[3]);
  }
  pm.rect(3, 3, 1, 10, trim[2]); pm.rect(w - 4, 3, 1, 10, trim[2]);
  return pm;
}

function brazier(lit: boolean): Pixmap {
  const pm = mk(14, 18);
  pm.rect(6, 9, 2, 7, IRON[2]);
  pm.line(3, 16, 6, 12, IRON[2]); pm.line(10, 16, 7, 12, IRON[1]);
  pm.ellipse(7, 7, 6, 3, IRON[3]);
  pm.ellipse(7, 6, 5, 2, lit ? PAL.ember[5] : PAL.ash[1]);
  if (lit) { pm.set(5, 6, PAL.ember[7]); pm.set(8, 5, PAL.ember[6]); }
  else { pm.set(6, 6, PAL.ash[3]); pm.set(8, 6, PAL.ash[2]); }
  return pm;
}

function humanStatue(rng: RNG, ramp: Packed[], h = 26): Pixmap {
  const pm = mk(16, h + 4);
  pm.rect(2, h - 2, 12, 4, ramp[2]);
  pm.rect(2, h - 2, 12, 1, ramp[4]);
  pm.poly([4, h - 2, 12, h - 2, 10, 9, 6, 9], (x) => ramp[x < 8 ? 4 : 2]);
  pm.ellipse(8, 7, 3, 3.3, ramp[4]);
  pm.set(7, 6, ramp[1]); pm.set(9, 6, ramp[1]);
  pm.line(5, 11, 3, 17, ramp[3], 2);
  pm.line(11, 11, 13, 16, ramp[2], 2);
  for (let i = 0; i < 6; i++) pm.set(rng.int(4, 11), rng.int(9, h - 3), ramp[rng.int(0, 2)]);
  return pm;
}

function colossusHead(rng: RNG): Pixmap {
  const pm = mk(40, 30);
  const R = PAL.ash.slice(2, 8);
  pm.ball(20, 16, 17, 12, R);
  // Crown spikes (sun rays).
  for (let i = 0; i < 7; i++) {
    const x = 6 + i * 4.6;
    pm.poly([x - 2, 8, x + 2, 8, x, 1 + (i % 2) * 2], () => GOLD[2 + (i % 2)]);
  }
  pm.rect(10, 13, 6, 2, R[0]); pm.rect(24, 13, 6, 2, R[0]);
  pm.rect(18, 17, 4, 5, R[3]);
  pm.rect(15, 23, 10, 1, R[0]);
  for (let i = 0; i < 4; i++) pm.line(rng.int(5, 35), rng.int(6, 26), rng.int(5, 35), rng.int(6, 26), R[1]);
  return pm;
}

function tent(rng: RNG, cloth: Packed[]): Pixmap {
  const pm = mk(24, 20);
  pm.poly([2, 18, 12, 2, 22, 18], (x) => cloth[x < 12 ? 3 : 2]);
  pm.poly([9, 18, 12, 9, 15, 18], () => PAL.ink2);
  pm.line(12, 2, 12, 0, WOOD[2]);
  for (let i = 0; i < 3; i++) pm.set(rng.int(4, 20), rng.int(10, 17), cloth[1]);
  return pm;
}

function banner(color: Packed[]): Pixmap {
  const pm = mk(10, 26);
  pm.rect(1, 1, 1, 24, WOOD[3]);
  pm.rect(1, 2, 8, 1, WOOD[4]);
  pm.poly([2, 3, 9, 3, 9, 17, 5.5, 14, 2, 17], (x) => color[x < 5 ? 3 : 2]);
  pm.rect(4, 7, 3, 3, color[5] ?? color[4]);
  return pm;
}

const BANNER_COLORS: Packed[][] = [
  rampOf('#2a0d08', '#5a1a0c', '#8a2c12', '#b8461e', '#e06a2c', '#ffb050'), // Hearthward
  rampOf('#1c1a0a', '#3a3410', '#6a5c18', '#9a8624', '#c9b23e', '#f0dc7a'), // Cinder Guild
  rampOf('#1a1410', '#2a2018', '#3a2a20', '#4a3426', '#5a4030', '#7a5a40'), // Ashrunners
  rampOf('#0d0712', '#22112e', '#311741', '#441f59', '#5c2a73', '#9f52b0'), // Choir
  rampOf('#101a10', '#1a2a18', '#263c22', '#32502c', '#40663a', '#6a9a5a'), // Thornkin
  rampOf('#1a1a1e', '#3a3a40', '#6a6a72', '#9a9aa2', '#c8c8d0', '#f0f0f8'), // Pale Court
];

function entrance(variant: number, rng: RNG): Art {
  switch (variant) {
    case 1: { // cave mouth
      const pm = mk(24, 22);
      pm.ellipse(12, 13, 11, 9, PAL.ash[3]);
      rockBlob(pm, 12, 11, 11, 9, PAL.ash.slice(1, 7), rng, false);
      pm.ellipse(12, 15, 6.5, 6, PAL.ink);
      pm.rect(6, 15, 13, 6, PAL.ink);
      pm.ellipse(12, 15, 5, 4.5, hex('#06040a'));
      return tall(pm, 12, 20);
    }
    case 2: { // mine entrance with timber frame
      const pm = mk(22, 22);
      pm.rect(4, 6, 14, 15, hex('#06040a'));
      pm.rect(3, 4, 2, 17, WOOD[3]); pm.rect(17, 4, 2, 17, WOOD[2]);
      pm.rect(2, 3, 18, 3, WOOD[4]);
      pm.rect(2, 3, 18, 1, WOOD[5]);
      pm.line(6, 21, 6, 12, IRON[2]); pm.line(15, 21, 15, 12, IRON[2]);
      return tall(pm, 11, 20);
    }
    case 3: { // trapdoor
      const pm = mk(14, 14);
      pm.rect(1, 1, 12, 12, WOOD[2]);
      for (let x = 1; x < 13; x += 3) pm.rect(x, 1, 1, 12, WOOD[1]);
      pm.rect(3, 6, 8, 1, IRON[3]);
      pm.set(10, 4, IRON[4]);
      return flat(pm);
    }
    case 4: { // stairs down
      const pm = mk(16, 16);
      for (let i = 0; i < 5; i++) pm.rect(1 + i, 1 + i * 3, 14 - i * 2, 3, shade(PAL.ash[4], 1 - i * 0.18));
      pm.rect(6, 14, 4, 2, PAL.ink);
      return flat(pm);
    }
    case 5: { // Auric gate
      const pm = mk(24, 28);
      pm.rect(2, 4, 20, 23, GOLD[1]);
      pm.rect(5, 8, 14, 19, hex('#08060a'));
      pm.ellipse(12, 8, 7, 5, hex('#08060a'));
      pm.rect(2, 2, 20, 3, GOLD[3]);
      pm.rect(2, 2, 20, 1, GOLD[5]);
      for (let i = 0; i < 5; i++) pm.set(4 + i * 4, 3, GOLD[6]);
      pm.circle(12, 3, 2, GOLD[5]);
      pm.rect(1, 4, 2, 23, GOLD[2]); pm.rect(21, 4, 2, 23, GOLD[1]);
      return tall(pm, 12, 26);
    }
    default: { // barrow door
      const pm = mk(22, 22);
      pm.ellipse(11, 14, 10, 8, PAL.moss[3]);
      pm.ellipse(11, 13, 9, 7, PAL.moss[4]);
      pm.rect(6, 10, 10, 11, PAL.ash[3]);
      pm.rect(7, 11, 8, 10, hex('#08060a'));
      pm.rect(5, 9, 12, 2, PAL.ash[5]);
      pm.rect(5, 10, 1, 11, PAL.ash[4]); pm.rect(16, 10, 1, 11, PAL.ash[2]);
      return tall(pm, 11, 20);
    }
  }
}

export function propArt(key: string, variant: number, state: number): Art {
  const rng = new RNG(`prop:${key}:${variant}`);
  switch (key) {
    // ------------------------------------------------ plants
    case 'bush': return tall(bushArt(rng, BUSH, 14 + variant, 10 + variant), undefined, 14 + variant);
    case 'berrybush': {
      const pm = bushArt(rng, BUSH, 14, 11);
      if (state === undefined || state === 0) dots(pm, 9, 8, 6, 8, hex('#6a2a7a'), rng);
      return tall(pm, 9, 15);
    }
    case 'fern': {
      const pm = mk(16, 12);
      const ramp = PAL.moss.slice(2);
      for (let i = 0; i < 6; i++) {
        const a = Math.PI + (i / 5) * Math.PI;
        const x2 = 8 + Math.cos(a) * 7, y2 = 10 + Math.sin(a) * 7;
        pm.line(8, 10, x2, y2, ramp[rng.int(1, ramp.length - 1)]);
        pm.line(8, 10, (8 + x2) / 2, (10 + y2) / 2 - 1, ramp[rng.int(2, ramp.length - 1)]);
      }
      return tall(pm, 8, 10);
    }
    case 'reeds': return tall(grassBlades(rng, rampOf('#3a3a20', '#56562c', '#6e6c38', '#8a8646'), 9, 13));
    case 'cattail': {
      const pm = grassBlades(rng, rampOf('#2a3a1c', '#3e5228', '#526a34'), 6, 14);
      for (let i = 0; i < 3; i++) { const x = rng.int(3, 10); pm.rect(x, 2 + i, 2, 3, hex('#4a3020')); }
      return tall(pm);
    }
    case 'tallgrass': return tall(grassBlades(rng, variant === 2 ? rampOf('#4a4024', '#6e6034', '#94824a', '#b8a460') : rampOf('#24321c', '#344828', '#466034', '#5a7842'), 12, 11));
    case 'thornbush': {
      const pm = bushArt(rng, rampOf('#140f0a', '#1e1a10', '#2a2616', '#36321e', '#45402a'), 15, 11);
      for (let i = 0; i < 12; i++) {
        const a = rng.next() * Math.PI * 2;
        pm.set(Math.round(9 + Math.cos(a) * 8.5), Math.round(8 + Math.sin(a) * 6), hex('#5a4a30'));
      }
      return tall(pm, 9, 15);
    }
    case 'heatherbush': {
      const pm = bushArt(rng, rampOf('#1f1a1e', '#2e232c', '#3e2f3a', '#4e3848'), 12, 8);
      dots(pm, 8, 6, 5, 12, hex('#8a5a80'), rng);
      dots(pm, 8, 5, 4, 5, hex('#b07aa0'), rng);
      return tall(pm, 8, 12);
    }
    case 'snowshrub': {
      const pm = bushArt(rng, rampOf('#2a3638', '#3a4a4c', '#4e6062', '#667a7c'), 12, 9);
      dots(pm, 8, 4, 5, 8, PAL.snow[4], rng);
      return tall(pm, 8, 13);
    }
    case 'ashthistle': {
      const pm = mk(12, 14);
      for (let i = 0; i < 4; i++) pm.line(6, 13, 6 + rng.range(-4, 4), rng.int(4, 8), PAL.ash[4]);
      for (let i = 0; i < 3; i++) { const x = rng.int(3, 8), y = rng.int(2, 5); pm.circle(x, y, 1.3, hex('#7a4a8a')); }
      return tall(pm, 6, 13);
    }
    case 'gloambloom': {
      const pm = mk(12, 14);
      for (let i = 0; i < 3; i++) {
        const x = 2 + i * 4, top = rng.int(3, 6);
        pm.line(x, 13, x, top, PAL.gloam[2]);
        pm.circle(x, top, 1.6, PAL.gloam[6]);
        pm.set(x, top, PAL.gloam[8]);
      }
      return tall(pm, 6, 13);
    }
    case 'lilypad': {
      const pm = mk(16, 16);
      for (let i = 0; i < 2 + variant; i++) {
        const x = rng.range(3, 12), y = rng.range(3, 12);
        pm.ellipse(x, y, 2.6, 2, PAL.moss[4]);
        pm.set(Math.round(x), Math.round(y), PAL.moss[2]);
        if (rng.chance(0.3)) pm.set(Math.round(x) + 1, Math.round(y) - 1, hex('#d8c8e0'));
      }
      return flat(pm, false);
    }
    case 'flowers': {
      const pm = mk(16, 16);
      const cols = [hex('#b04a4a'), hex('#c8b44a'), hex('#8a6ac0'), hex('#d8d0c8')];
      const c = cols[variant % cols.length];
      for (let i = 0; i < 5; i++) {
        const x = rng.int(2, 13), y = rng.int(2, 13);
        pm.set(x, y + 1, PAL.moss[3]);
        pm.set(x, y, c);
        if (rng.chance(0.5)) pm.set(x + 1, y, shade(c, 0.75));
      }
      return flat(pm, false);
    }
    case 'drytuft': {
      const pm = mk(16, 16);
      for (let i = 0; i < 3; i++) {
        const x = rng.int(3, 12), y = rng.int(5, 13);
        for (let k = 0; k < 3; k++) pm.line(x, y, x + rng.int(-2, 2), y - rng.int(2, 4), rampOf('#6e6034', '#94824a', '#b8a460')[k]);
      }
      return flat(pm, false);
    }
    case 'mushrooms': {
      const pm = herb(rng, hex('#c8c0b0'), [hex('#7a6a5a'), hex('#b8a890'), hex('#e0d4c0')], 'mush');
      return flat(pm);
    }
    case 'glowcap': {
      const pm = herb(rng, hex('#90a8a0'), [hex('#2a8a7a'), hex('#4ad0b8'), hex('#a0fff0')], 'mush');
      return flat(pm);
    }
    // ------------------------------------------------ herbs
    case 'ashbloom': return flat(herb(rng, PAL.moss[4], [hex('#c03a1a'), hex('#e86a2a'), hex('#ffb060')], 'flower'));
    case 'bogmyrtle': return flat(herb(rng, PAL.moss[3], [hex('#8a9a30'), hex('#b8c44a')], 'sprig'));
    case 'gloomcap': return flat(herb(rng, hex('#8a7a9a'), [hex('#3a1a4a'), hex('#6a3a8a'), hex('#a070c0')], 'mush'));
    case 'frostwort': return flat(herb(rng, hex('#5a7a8a'), [hex('#9fd0f0'), hex('#d8f0ff')], 'sprig'));
    case 'emberroot': return flat(herb(rng, PAL.earth[3], [hex('#e0601a'), hex('#ffa040')], 'root'));
    case 'saltleaf': return flat(herb(rng, hex('#6a7a70'), [hex('#a0b8a8'), hex('#d0e0d4')], 'sprig'));
    case 'wolfsbane': return flat(herb(rng, PAL.moss[3], [hex('#3a2a8a'), hex('#6a4ac0'), hex('#a080f0')], 'flower'));
    case 'moonpetal': return flat(herb(rng, hex('#7a8aa0'), [hex('#a0b0e0'), hex('#d8e4ff'), hex('#ffffff')], 'flower'));
    case 'sunmoss': return flat(herb(rng, PAL.moss[3], [hex('#9a8a20'), hex('#d8c040'), hex('#fff080')], 'moss'));
    case 'thornberry': return flat(herb(rng, hex('#4a3a20'), [hex('#7a1a1a'), hex('#c03030')], 'berry'));
    case 'graveroot': return flat(herb(rng, hex('#6a6050'), [hex('#a89a80'), hex('#d0c4a8')], 'root'));
    // ------------------------------------------------ rocks & ores
    case 'rock': return tall(rock(rng, 9 + variant, 7 + (variant & 1) * 2, STONE), undefined, undefined);
    case 'boulder': return tall(rock(rng, 18, 14, STONE));
    case 'mossrock': {
      const pm = rock(rng, 16, 12, STONE);
      for (let x = 0; x < pm.w; x++) for (let y = 0; y < pm.h; y++) {
        if ((pm.get(x, y) >>> 24) && (pm.get(x, y - 2) >>> 24) === 0 && rng.chance(0.85)) {
          pm.set(x, y, PAL.moss[rng.int(3, 5)]);
          if (rng.chance(0.6)) pm.set(x, y + 1, PAL.moss[3]);
        }
      }
      return tall(pm);
    }
    case 'snowrock': {
      const pm = rock(rng, 14, 11, PAL.cold.slice(2));
      for (let x = 0; x < pm.w; x++) for (let y = 0; y < pm.h; y++) {
        if ((pm.get(x, y) >>> 24) && (pm.get(x, y - 1) >>> 24) === 0) { pm.set(x, y, PAL.snow[4]); pm.set(x, y + 1, PAL.snow[3]); break; }
      }
      return tall(pm);
    }
    case 'basaltrock': {
      const pm = mk(16, 22);
      const cols = rng.int(2, 3);
      for (let i = 0; i < cols; i++) {
        const x = 3 + i * 4 + rng.int(-1, 1), h = rng.int(10, 18);
        pm.rect(x, 20 - h, 4, h, PAL.basalt[3]);
        pm.rect(x, 20 - h, 4, 2, PAL.basalt[5]);
        pm.rect(x + 3, 20 - h + 2, 1, h - 2, PAL.basalt[1]);
      }
      return tall(pm, 8, 20);
    }
    case 'saltcrystal': return tall(crystals(rng, PAL.saltglass.slice(1), rng.int(3, 4), 16), 9, 18);
    case 'gloamcrystal': {
      const pm = crystals(rng, PAL.gloam.slice(3), rng.int(3, 4), 18);
      glow(pm, 9, 8, 7, PAL.gloam[8], 0.3);
      return tall(pm, 9, 20);
    }
    case 'standingstone': {
      const pm = mk(12, 26);
      pm.poly([2, 25, 10, 25, 9, 3, 6, 1, 3, 4], (x, y) => PAL.ash[x < 6 ? 5 : 3 + ((y >> 3) & 1)]);
      for (let y = 7; y < 22; y += 4) pm.line(4, y, 7, y + 1, PAL.ash[1]);
      if (variant === 1) dots(pm, 6, 12, 3, 4, PAL.moss[4], rng);
      return tall(pm, 6, 24);
    }
    case 'pebbles': {
      const pm = mk(16, 16);
      for (let i = 0; i < 4 + variant; i++) {
        const x = rng.int(2, 13), y = rng.int(2, 13);
        pm.ellipse(x, y, rng.range(1, 1.8), 1, PAL.ash[rng.int(3, 6)]);
      }
      return flat(pm, false);
    }
    case 'icechunk': {
      const pm = mk(16, 16);
      pm.poly([2, 14, 4, 4, 9, 2, 14, 6, 13, 14], (x, y) => PAL.frost[Math.min(6, 2 + Math.floor((16 - y + x / 3) / 4))]);
      pm.line(6, 5, 9, 11, PAL.frost[6]);
      return tall(pm, 8, 14);
    }
    case 'ironvein': case 'silvervein': case 'embervein': case 'starvein': case 'frostvein': case 'blackvein': {
      const depleted = state !== undefined && state > 0;
      const base = key === 'blackvein' ? PAL.basalt.slice(1) : key === 'frostvein' ? PAL.cold.slice(2) : STONE;
      const pm = rock(rng, 15, 12, base);
      if (!depleted) {
        const vein: Record<string, Packed[]> = {
          ironvein: [hex('#8a4a2a'), hex('#b86a3a')], silvervein: [hex('#c8c8d0'), hex('#ffffff')],
          embervein: [PAL.ember[5], PAL.ember[7]], starvein: [hex('#6a8aff'), hex('#e0ecff')],
          frostvein: [PAL.frost[4], PAL.frost[6]], blackvein: [hex('#3a3d48'), hex('#7a8090')],
        };
        const v = vein[key];
        dots(pm, 9, 8, 6, 9, v[0], rng);
        dots(pm, 9, 8, 6, 4, v[1], rng);
        if (key === 'embervein') glow(pm, 9, 8, 6, PAL.ember[6], 0.3);
      }
      return tall(pm);
    }
    // ------------------------------------------------ decoration
    case 'bones': {
      const pm = mk(16, 16);
      const B = PAL.bone;
      for (let i = 0; i < 2 + (variant & 1); i++) {
        const x = rng.int(3, 11), y = rng.int(3, 12);
        pm.line(x, y, x + rng.int(2, 4), y + rng.int(-2, 2), B[4]);
        pm.set(x - 1, y, B[5]);
      }
      if (variant >= 2) { pm.ellipse(9, 9, 2.2, 2, B[4]); pm.set(8, 9, PAL.ink); pm.set(10, 9, PAL.ink); }
      return flat(pm);
    }
    case 'skullpile': {
      const pm = mk(16, 14);
      const B = PAL.bone;
      const skull = (x: number, y: number) => { pm.ball(x, y, 2.6, 2.3, B.slice(1)); pm.set(x - 1, y, PAL.ink); pm.set(x + 1, y, PAL.ink); pm.set(x, y + 2, B[1]); };
      skull(5, 10); skull(10, 10); skull(8, 6);
      return tall(pm, 8, 12);
    }
    case 'gravestone': {
      const pm = mk(12, 16);
      const R = PAL.ash.slice(2, 8);
      if (variant === 1) {
        pm.rect(5, 2, 2, 13, R[3]); pm.rect(2, 5, 8, 2, R[3]);
        pm.rect(5, 2, 1, 13, R[4]);
      } else {
        pm.rect(2, 5, 8, 10, R[3]);
        pm.ellipse(6, 5, 4, 3, R[3]);
        pm.rect(2, 5, 1, 10, R[4]); pm.rect(9, 5, 1, 10, R[1]);
        pm.line(4, 7, 7, 7, R[1]); pm.line(4, 9, 7, 9, R[1]);
        if (variant === 3) dots(pm, 6, 9, 4, 5, PAL.moss[4], rng);
      }
      return tall(pm, 6, 14);
    }
    case 'pillar': {
      const h = 18 + variant * 3;
      const pm = mk(12, h + 4);
      const R = PAL.ash.slice(2, 8);
      pm.rect(1, h, 10, 3, R[2]); pm.rect(1, h, 10, 1, R[4]);
      pm.rect(3, 4, 6, h - 4, R[3]);
      for (let y = 4; y < h; y++) { pm.set(3, y, R[5]); pm.set(5, y, R[4]); pm.set(8, y, R[1]); }
      // Broken top.
      for (let x = 3; x < 9; x++) { const t = rng.int(0, 3); for (let y = 4; y < 4 + t; y++) pm.set(x, y, 0); }
      return tall(pm, 6, h + 2);
    }
    case 'statue': {
      if (variant === 2) return tall(colossusHead(rng), 20, 28);
      return tall(humanStatue(rng, variant === 1 ? PAL.bone : PAL.ash.slice(1, 8)), 8, 28);
    }
    case 'rubble': {
      const pm = mk(16, 16);
      for (let i = 0; i < 4; i++) {
        const x = rng.range(3, 12), y = rng.range(4, 12);
        rockBlob(pm, x, y, rng.range(1.5, 2.6), rng.range(1.2, 2), STONE, rng, false);
      }
      return flat(pm);
    }
    case 'log': {
      const pm = mk(26, 11);
      pm.rect(2, 2, 21, 7, WOOD[3]);
      pm.rect(2, 2, 21, 2, WOOD[4]); pm.rect(2, 7, 21, 2, WOOD[1]);
      pm.ellipse(23, 5.5, 2.5, 3.5, WOOD[5]); pm.set(23, 5, WOOD[2]);
      if (variant === 1) dots(pm, 12, 3, 8, 6, PAL.moss[4], rng);
      return tall(pm, 13, 9);
    }
    case 'stump': {
      const pm = mk(14, 11);
      pm.rect(3, 4, 8, 6, WOOD[3]); pm.rect(3, 4, 2, 6, WOOD[4]); pm.rect(9, 4, 2, 6, WOOD[1]);
      pm.ellipse(7, 4, 4, 2, WOOD[5]); pm.set(7, 4, WOOD[3]);
      pm.set(2, 9, WOOD[2]); pm.set(11, 9, WOOD[1]);
      return tall(pm, 7, 9);
    }
    case 'cartwreck': {
      const pm = mk(28, 18);
      pm.poly([3, 12, 24, 9, 25, 13, 4, 16], () => WOOD[3]);
      pm.rect(4, 7, 18, 2, WOOD[4]);
      pm.circle(7, 14, 3.5, WOOD[2]); pm.circle(7, 14, 1.2, WOOD[4]);
      pm.ellipse(21, 15, 1.5, 3.2, WOOD[2]);
      pm.line(24, 9, 27, 4, WOOD[2]);
      if (variant === 1) { pm.rect(8, 3, 6, 6, WOOD[5]); pm.rect(15, 4, 5, 5, hex('#5a4a30')); }
      return tall(pm, 14, 16);
    }
    case 'crate': return tall(crate(rng), 7, 14);
    case 'barrel': return tall(barrel(), 6, 15);
    case 'haybale': {
      const pm = mk(16, 13);
      pm.rect(1, 3, 14, 9, hex('#9a8240'));
      pm.rect(1, 3, 14, 2, hex('#c4aa5a'));
      for (let i = 0; i < 12; i++) pm.set(rng.int(1, 14), rng.int(4, 11), hex(rng.chance(0.5) ? '#7a6430' : '#d4bc6a'));
      pm.rect(5, 3, 1, 9, hex('#6a4a20')); pm.rect(10, 3, 1, 9, hex('#6a4a20'));
      return tall(pm, 8, 12);
    }
    case 'fence': {
      const pm = mk(16, 14);
      pm.rect(1, 3, 2, 10, WOOD[3]); pm.rect(13, 3, 2, 10, WOOD[2]);
      pm.rect(0, 5, 16, 2, WOOD[4]); pm.rect(0, 9, 16, 2, WOOD[3]);
      return tall(pm, 8, 12);
    }
    case 'signpost': {
      const pm = mk(14, 22);
      pm.rect(6, 4, 2, 17, WOOD[3]);
      pm.poly([1, 4, 11, 4, 13, 6.5, 11, 9, 1, 9], () => WOOD[4]);
      pm.line(3, 6, 9, 6, WOOD[1]);
      return tall(pm, 7, 20);
    }
    case 'well': {
      const pm = mk(18, 24);
      pm.ellipse(9, 17, 7, 4, PAL.ash[4]);
      pm.rect(2, 13, 14, 5, PAL.ash[3]);
      pm.ellipse(9, 13, 7, 3, PAL.ash[5]);
      pm.ellipse(9, 13, 5, 2, PAL.water[1]);
      pm.rect(2, 3, 1, 11, WOOD[3]); pm.rect(15, 3, 1, 11, WOOD[2]);
      pm.poly([0, 4, 9, 0, 18, 4, 16, 6, 2, 6], () => WOOD[4]);
      return tall(pm, 9, 21);
    }
    case 'tent': return tall(tent(rng, [rampOf('#3a3024', '#5a4a36', '#7a6648', '#9a845e'), rampOf('#2a2630', '#3e3846', '#544c5e', '#6a6076'), rampOf('#3a2418', '#5a3a26', '#7a5034', '#9a6a46')][variant % 3]), 12, 18);
    case 'banner': return tall(banner(BANNER_COLORS[variant % BANNER_COLORS.length]), 2, 25);
    case 'weaponrack': {
      const pm = mk(16, 18);
      pm.rect(1, 14, 14, 2, WOOD[3]); pm.rect(1, 6, 14, 2, WOOD[4]);
      pm.rect(2, 6, 1, 10, WOOD[2]); pm.rect(13, 6, 1, 10, WOOD[2]);
      for (let i = 0; i < 3; i++) { const x = 4 + i * 3; pm.line(x, 15, x, 1, PAL.steel[4]); pm.rect(x - 1, 5, 3, 1, IRON[3]); }
      return tall(pm, 8, 16);
    }
    case 'corpse': {
      const pm = mk(16, 16);
      const looted = state === 1;
      const cloak = [rampOf('#2a2420', '#3e342c', '#544638'), rampOf('#24242a', '#36363e', '#4a4a54'), rampOf('#2a1a14', '#3e2a1e', '#56402e')][variant % 3];
      pm.ellipse(8, 9, 6, 3.5, cloak[1]);
      pm.ellipse(8, 8, 5, 2.5, cloak[2]);
      pm.ball(2.5, 8, 2, 2, PAL.bone.slice(2));
      pm.line(10, 11, 14, 13, cloak[0]);
      if (!looted) pm.set(9, 7, PAL.gold[4]);
      return flat(pm);
    }
    case 'firepit': {
      const pm = mk(16, 16);
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; pm.ellipse(8 + Math.cos(a) * 5, 9 + Math.sin(a) * 3.5, 1.6, 1.3, PAL.ash[4 + (i & 1)]); }
      pm.ellipse(8, 9, 3, 2, PAL.ash[1]);
      pm.line(6, 8, 10, 10, PAL.wood[1]);
      return flat(pm);
    }
    case 'bedroll': {
      const pm = mk(16, 16);
      const c = [rampOf('#3a2a20', '#5a4232', '#7a5c46'), rampOf('#2a3020', '#3e4a30', '#566640')][variant % 2];
      pm.rect(3, 4, 10, 9, c[1]); pm.rect(3, 4, 10, 3, c[2]); pm.rect(4, 4, 8, 1, hex('#c8c0b0'));
      return flat(pm);
    }
    case 'lamppost': {
      const pm = mk(10, 30);
      pm.rect(4, 6, 2, 23, IRON[2]); pm.rect(4, 6, 1, 23, IRON[3]);
      pm.rect(2, 27, 6, 2, IRON[1]);
      pm.rect(2, 1, 6, 6, IRON[2]);
      pm.rect(3, 2, 4, 4, PAL.ember[6]);
      pm.set(4, 3, PAL.ember[8]);
      return tall(pm, 5, 28);
    }
    case 'cobweb': {
      const pm = mk(16, 16);
      const c = hex('#b8b4b8', 200);
      for (let i = 0; i < 5; i++) pm.line(0, 0, rng.int(6, 15), rng.int(6, 15), c);
      for (let r = 4; r < 14; r += 4) for (let a = 0; a < 1.6; a += 0.12) pm.set(Math.round(Math.cos(a) * r), Math.round(Math.sin(a) * r), c);
      return flat(pm, false);
    }
    case 'puddle': {
      const pm = mk(16, 16);
      pm.ellipse(8, 8, 5 + variant, 3, PAL.water[2]);
      pm.ellipse(7, 7, 2, 1, PAL.water[5]);
      return flat(pm, false);
    }
    case 'stalagmite': {
      const pm = mk(12, 20);
      const h = 12 + variant * 3;
      pm.poly([2, 19, 10, 19, 6.5, 19 - h], (x) => STONE[x < 6 ? 4 : 2]);
      return tall(pm, 6, 18);
    }
    case 'chains': {
      const pm = mk(10, 24);
      for (let y = 0; y < 22; y += 2) { pm.set(3, y, IRON[3]); pm.set(7, y + 1, IRON[2]); }
      return tall(pm, 5, 23);
    }
    case 'brokenwall': {
      const pm = mk(18, 16);
      for (let i = 0; i < 5; i++) rockBlob(pm, rng.range(4, 14), rng.range(6, 12), rng.range(2.5, 4), rng.range(2, 3.5), STONE, rng, false);
      pm.rect(3, 3, 5, 6, PAL.ash[4]); pm.rect(3, 3, 5, 1, PAL.ash[6]);
      return tall(pm, 9, 14);
    }
    case 'obelisk': {
      const pm = mk(12, 32);
      pm.poly([2, 31, 10, 31, 8.5, 6, 6, 1, 3.5, 6], (x) => (x < 6 ? PAL.ash[5] : PAL.ash[3]));
      for (let y = 9; y < 28; y += 5) { pm.set(5, y, GOLD[5]); pm.set(6, y, GOLD[4]); }
      pm.set(6, 2, GOLD[6]);
      return tall(pm, 6, 30);
    }
    case 'giantbones': {
      const pm = mk(20, 34);
      const B = PAL.bone;
      for (let y = 2; y < 32; y++) {
        const x = Math.round(4 + Math.sin(y / 9) * 5 + y * 0.15);
        pm.rect(x, y, 3, 1, B[3]); pm.set(x, y, B[5]); pm.set(x + 2, y, B[1]);
      }
      return tall(pm, 10, 32);
    }
    // ------------------------------------------------ furniture & stations
    case 'bed': {
      const pm = mk(14, 18);
      pm.rect(1, 2, 12, 15, WOOD[2]);
      pm.rect(2, 3, 10, 13, [hex('#6a2a2a'), hex('#2a3a5a')][variant % 2]);
      pm.rect(2, 3, 10, 4, hex('#d0c8b8'));
      pm.rect(1, 2, 12, 1, WOOD[4]);
      return tall(pm, 7, 16);
    }
    case 'table': {
      const pm = mk(16, 14);
      pm.rect(1, 3, 14, 6, WOOD[4]); pm.rect(1, 3, 14, 1, WOOD[5]); pm.rect(1, 8, 14, 1, WOOD[2]);
      pm.rect(2, 9, 2, 4, WOOD[2]); pm.rect(12, 9, 2, 4, WOOD[1]);
      if (variant === 1) { pm.rect(5, 4, 2, 2, hex('#c8c0b0')); pm.rect(10, 4, 2, 3, PAL.ember[5]); }
      return tall(pm, 8, 12);
    }
    case 'chair': {
      const pm = mk(10, 14);
      pm.rect(2, 2, 6, 6, WOOD[3]); pm.rect(2, 7, 6, 2, WOOD[4]);
      pm.rect(2, 9, 1, 4, WOOD[2]); pm.rect(7, 9, 1, 4, WOOD[1]);
      return tall(pm, 5, 12);
    }
    case 'bookshelf': {
      const pm = mk(16, 26);
      pm.rect(1, 2, 14, 23, WOOD[2]);
      pm.rect(1, 2, 14, 2, WOOD[4]);
      const cols = [hex('#6a2a2a'), hex('#2a4a6a'), hex('#4a6a2a'), hex('#6a5a2a'), hex('#4a2a5a')];
      for (let sh = 0; sh < 4; sh++) {
        const y = 5 + sh * 5;
        pm.rect(2, y + 4, 12, 1, WOOD[1]);
        for (let x = 2; x < 14; x += rng.int(1, 2)) pm.rect(x, y + rng.int(0, 1), 1, 4, cols[rng.int(0, cols.length - 1)]);
      }
      return tall(pm, 8, 24);
    }
    case 'anvil': {
      const pm = mk(16, 12);
      pm.rect(3, 7, 10, 4, IRON[2]);
      pm.rect(1, 3, 14, 4, IRON[3]); pm.rect(1, 3, 14, 1, IRON[5]);
      pm.poly([13, 3, 16, 4, 13, 6], () => IRON[3]);
      pm.rect(5, 6, 6, 2, IRON[1]);
      return tall(pm, 8, 10);
    }
    case 'forge': {
      const pm = mk(18, 20);
      pm.rect(1, 6, 16, 13, PAL.ash[3]);
      pm.rect(1, 6, 16, 2, PAL.ash[5]);
      pm.rect(4, 10, 10, 6, PAL.ember[3]);
      pm.rect(5, 11, 8, 4, PAL.ember[5]);
      pm.set(7, 12, PAL.ember[7]); pm.set(10, 13, PAL.ember[7]);
      pm.rect(6, 0, 6, 6, PAL.ash[2]);
      return tall(pm, 9, 18);
    }
    case 'alchemytable': {
      const pm = mk(16, 16);
      pm.rect(1, 6, 14, 5, WOOD[4]); pm.rect(1, 6, 14, 1, WOOD[5]);
      pm.rect(2, 11, 2, 4, WOOD[2]); pm.rect(12, 11, 2, 4, WOOD[1]);
      const flask = (x: number, c: Packed) => { pm.rect(x, 2, 1, 2, hex('#a0b0b8')); pm.ellipse(x + 0.5, 5, 1.8, 1.6, c); };
      flask(3, hex('#4ad070')); flask(7, hex('#c04ae0')); flask(11, hex('#e0802a'));
      return tall(pm, 8, 14);
    }
    case 'emberaltar': {
      const pm = mk(18, 20);
      pm.rect(2, 10, 14, 9, PAL.ash[4]); pm.rect(2, 10, 14, 2, PAL.ash[6]);
      pm.rect(4, 12, 10, 1, GOLD[3]);
      pm.ellipse(9, 7, 6, 3, GOLD[2]);
      pm.ellipse(9, 6, 4.5, 2, PAL.ember[5]);
      pm.set(9, 5, PAL.ember[8]);
      glow(pm, 9, 6, 5, PAL.ember[6], 0.4);
      return tall(pm, 9, 18);
    }
    case 'workbench': case 'loom': {
      const pm = mk(18, 14);
      pm.rect(1, 4, 16, 5, WOOD[4]); pm.rect(1, 4, 16, 1, WOOD[5]);
      pm.rect(2, 9, 2, 4, WOOD[2]); pm.rect(14, 9, 2, 4, WOOD[1]);
      if (key === 'loom') { pm.rect(3, 0, 12, 4, hex('#7a5a40')); pm.rect(3, 0, 12, 1, hex('#9a7a58')); }
      else { pm.line(4, 5, 8, 5, IRON[4]); pm.rect(11, 3, 3, 2, IRON[3]); }
      return tall(pm, 9, 12);
    }
    case 'counter': {
      const pm = mk(16, 18);
      pm.rect(0, 6, 16, 11, WOOD[3]); pm.rect(0, 4, 16, 3, WOOD[5]);
      pm.rect(0, 9, 16, 1, WOOD[2]);
      return tall(pm, 8, 16);
    }
    case 'candles': {
      const pm = mk(12, 12);
      for (let i = 0; i < 3; i++) { const x = 3 + i * 3, h = rng.int(3, 6); pm.rect(x, 10 - h, 2, h, hex('#d8d0c0')); pm.set(x, 9 - h, PAL.ember[7]); }
      return flat(pm);
    }
    case 'throne': {
      const pm = mk(18, 26);
      pm.rect(3, 2, 12, 22, GOLD[2]); pm.rect(5, 4, 8, 12, hex('#5a1a2a'));
      pm.rect(1, 14, 16, 4, GOLD[3]); pm.rect(3, 18, 12, 6, GOLD[1]);
      pm.circle(9, 2, 2.5, GOLD[5]);
      return tall(pm, 9, 24);
    }
    case 'sarcophagus': {
      const open = state === 1;
      const pm = mk(16, 22);
      pm.rect(2, 2, 12, 19, PAL.ash[4]);
      pm.rect(2, 2, 12, 2, PAL.ash[6]); pm.rect(13, 2, 1, 19, PAL.ash[2]);
      if (open) pm.rect(4, 4, 8, 15, PAL.ink2);
      else { pm.ellipse(8, 7, 3, 2.5, PAL.ash[5]); pm.rect(5, 9, 6, 9, PAL.ash[5]); pm.line(8, 10, 8, 16, PAL.ash[3]); }
      return tall(pm, 8, 20);
    }
    case 'altar': {
      const pm = mk(18, 16);
      pm.rect(2, 6, 14, 9, PAL.ash[3]); pm.rect(2, 5, 14, 2, PAL.ash[5]);
      if (variant === 1) { pm.rect(6, 2, 6, 3, PAL.ash[6]); dots(pm, 9, 8, 5, 4, PAL.moss[4], rng); }
      else { pm.rect(4, 7, 10, 1, PAL.blood[3]); pm.set(9, 4, hex('#d8d0c0')); pm.set(9, 3, PAL.ember[7]); }
      return tall(pm, 9, 14);
    }
    case 'cage': {
      const pm = mk(16, 24);
      for (let x = 1; x < 16; x += 3) pm.rect(x, 3, 1, 20, IRON[3]);
      pm.rect(0, 2, 16, 2, IRON[2]); pm.rect(0, 22, 16, 2, IRON[2]);
      return tall(pm, 8, 22);
    }
    case 'cookpot': {
      const pm = mk(16, 18);
      pm.line(2, 16, 8, 2, WOOD[2]); pm.line(14, 16, 8, 2, WOOD[1]);
      pm.ellipse(8, 11, 5, 4, IRON[2]); pm.ellipse(8, 8, 4.5, 1.5, hex('#6a4a2a'));
      pm.ellipse(8, 16, 4, 1.5, PAL.ember[4]);
      return tall(pm, 8, 16);
    }
    case 'stall': {
      const pm = mk(20, 24);
      const cloth = [rampOf('#5a1a1a', '#8a2a2a', '#c04a3a'), rampOf('#1a3a5a', '#2a5a8a', '#4a7ab0'), rampOf('#3a4a1a', '#5a6a2a', '#7a8a4a')][variant % 3];
      pm.rect(2, 7, 1, 16, WOOD[3]); pm.rect(17, 7, 1, 16, WOOD[2]);
      pm.rect(1, 15, 18, 6, WOOD[4]); pm.rect(1, 15, 18, 1, WOOD[5]);
      for (let x = 0; x < 20; x++) pm.rect(x, 2, 1, 6, cloth[(x >> 2) % 2 === 0 ? 2 : 1]);
      for (let i = 0; i < 6; i++) pm.rect(3 + i * 2.5, 13, 2, 2, [hex('#c04a3a'), hex('#d8c04a'), hex('#6a9a3a')][i % 3]);
      return tall(pm, 10, 22);
    }
    case 'urn': {
      const pm = mk(10, 14);
      pm.ellipse(5, 8, 4, 5, hex('#7a5a40')); pm.rect(3, 2, 4, 3, hex('#6a4a30'));
      pm.rect(2, 7, 6, 1, PAL.gold[3]);
      return tall(pm, 5, 13);
    }
    // ------------------------------------------------ containers
    case 'chest': return tall(chest(state === 1, WOOD, IRON), 7, 13);
    case 'ironchest': return tall(chest(state === 1, rampOf('#1a1c20', '#2a2c32', '#3a3e46', '#4e535c', '#646a74', '#7a828c'), PAL.rust), 7, 13);
    case 'auricchest': return tall(chest(state === 1, GOLD, PAL.ember, true), 8, 13);
    case 'sack': {
      const pm = mk(12, 12);
      pm.ellipse(6, 7, 4.5, 4, hex('#7a6448'));
      pm.rect(5, 2, 2, 2, hex('#5a4630'));
      if (state !== 1) pm.set(7, 6, PAL.gold[5]);
      return flat(pm);
    }
    // ------------------------------------------------ interactables
    case 'door': {
      const open = state === 1;
      const pm = mk(16, 26);
      pm.rect(0, 0, 16, 26, PAL.wood[1]);
      if (open) pm.rect(2, 3, 12, 23, PAL.ink2);
      else {
        pm.rect(2, 3, 12, 23, PAL.wood[3]);
        for (let x = 2; x < 14; x += 3) pm.rect(x, 3, 1, 23, PAL.wood[2]);
        pm.rect(2, 8, 12, 1, IRON[2]); pm.rect(2, 19, 12, 1, IRON[2]);
        pm.set(11, 14, IRON[5]);
      }
      return { pm, ax: 8, ay: 25 };
    }
    case 'gate': {
      const open = state === 1;
      const pm = mk(16, 26);
      if (!open) {
        for (let x = 1; x < 16; x += 3) pm.rect(x, 2, 1, 24, IRON[3]);
        pm.rect(0, 1, 16, 2, IRON[2]); pm.rect(0, 12, 16, 1, IRON[2]);
      } else {
        pm.rect(0, 0, 16, 3, IRON[2]);
        for (let x = 1; x < 16; x += 3) pm.rect(x, 2, 1, 3, IRON[3]);
      }
      return { pm, ax: 8, ay: 25 };
    }
    case 'lever': {
      const pm = mk(12, 14);
      pm.rect(2, 9, 8, 4, PAL.ash[3]); pm.rect(2, 9, 8, 1, PAL.ash[5]);
      if (state === 1) pm.line(6, 10, 10, 3, IRON[4], 1); else pm.line(6, 10, 2, 3, IRON[4], 1);
      pm.circle(state === 1 ? 10 : 2, 3, 1.4, PAL.blood[4]);
      return tall(pm, 6, 12);
    }
    case 'plate': {
      const pm = mk(14, 14);
      pm.rect(1, 1, 12, 12, state === 1 ? PAL.ash[2] : PAL.ash[4]);
      pm.rect(1, 1, 12, 1, PAL.ash[5]);
      return flat(pm);
    }
    case 'brazier': return tall(brazier(state === 1), 7, 16);
    case 'sconce': {
      const pm = mk(8, 16);
      pm.rect(3, 6, 2, 8, WOOD[3]);
      pm.rect(2, 4, 4, 3, IRON[3]);
      if (state !== 2) pm.rect(3, 3, 2, 2, PAL.ember[6]);
      return { pm: pm.outline(INK), ax: 4, ay: 4 };
    }
    case 'hearthfire': {
      const dead = state === 2;
      const pm = mk(30, 24);
      pm.ellipse(15, 15, 13, 7, PAL.ash[2]);
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        pm.ellipse(15 + Math.cos(a) * 12, 15 + Math.sin(a) * 6, 2.4, 2, PAL.ash[4 + (i % 3)]);
      }
      pm.ellipse(15, 14, 9, 4.5, dead ? PAL.ash[1] : PAL.ember[3]);
      if (!dead) {
        pm.ellipse(15, 13, 6, 3, PAL.ember[5]);
        pm.ellipse(15, 12, 3, 1.5, PAL.ember[7]);
      } else dots(pm, 15, 14, 6, 10, PAL.ash[3], rng);
      pm.line(9, 15, 21, 12, WOOD[1], 2);
      return tall(pm, 15, 20);
    }
    case 'oathstone': {
      const pm = mk(18, 30);
      pm.poly([3, 29, 15, 29, 14, 6, 9, 1, 4, 6], (x, y) => PAL.ash[x < 9 ? 4 : 2 + ((y >> 2) & 1)]);
      const runes = [[7, 9], [10, 11], [7, 14], [10, 17], [8, 21], [10, 24]];
      for (const [rx, ry] of runes) { pm.set(rx, ry, GOLD[5]); pm.set(rx + 1, ry, GOLD[4]); pm.set(rx, ry + 1, GOLD[3]); }
      glow(pm, 9, 16, 7, GOLD[5], 0.18);
      return tall(pm, 9, 28);
    }
    case 'beacon': {
      const lit = state === 1;
      const pm = mk(24, 52);
      pm.rect(4, 44, 16, 7, PAL.ash[4]); pm.rect(4, 44, 16, 1, PAL.ash[6]);
      pm.poly([6, 44, 18, 44, 16, 14, 8, 14], (x) => (x < 12 ? PAL.ash[5] : PAL.ash[3]));
      for (let y = 18; y < 44; y += 6) pm.rect(8, y, 8, 1, GOLD[2]);
      pm.rect(5, 10, 14, 4, GOLD[2]); pm.rect(5, 10, 14, 1, GOLD[4]);
      pm.ellipse(12, 8, 8, 3, GOLD[3]);
      pm.ellipse(12, 7, 6, 2, lit ? PAL.ember[6] : PAL.ash[1]);
      if (lit) glow(pm, 12, 7, 7, PAL.ember[8], 0.4);
      for (let i = 0; i < 3; i++) pm.line(4 + i * 8, 6, 12, 0, GOLD[3]);
      return tall(pm, 12, 50);
    }
    case 'entrance': return entrance(variant, rng);
    case 'stairsdown': {
      const pm = mk(16, 16);
      pm.rect(1, 1, 14, 14, hex('#060406'));
      for (let i = 0; i < 4; i++) pm.rect(2 + i, 2 + i * 3, 12 - i * 2, 2, shade(PAL.ash[4], 1 - i * 0.2));
      pm.rect(1, 1, 14, 1, PAL.ash[5]);
      return flat(pm);
    }
    case 'heartpyre': {
      const pm = mk(40, 34);
      pm.ellipse(20, 27, 18, 6, GOLD[1]);
      pm.ellipse(20, 26, 16, 5, GOLD[3]);
      pm.ellipse(20, 25, 13, 4, PAL.ember[4]);
      pm.ellipse(20, 24, 9, 3, PAL.ember[7]);
      pm.ellipse(20, 23, 5, 2, hex('#fff8e0'));
      for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2; pm.rect(Math.round(20 + Math.cos(a) * 17) - 1, Math.round(27 + Math.sin(a) * 5.5) - 6, 2, 6, GOLD[2 + (k % 3)]); }
      return tall(pm, 20, 31);
    }
    case 'exit': {
      const pm = mk(16, 16);
      for (let i = 0; i < 4; i++) pm.rect(2 + i, 12 - i * 3, 12 - i * 2, 3, shade(PAL.ash[5], 0.7 + i * 0.12));
      pm.rect(5, 0, 6, 3, hex('#c8c8d8'));
      return flat(pm);
    }
    case 'noticeboard': {
      const pm = mk(18, 22);
      pm.rect(2, 4, 1, 17, WOOD[3]); pm.rect(15, 4, 1, 17, WOOD[2]);
      pm.rect(1, 3, 16, 11, WOOD[4]); pm.rect(1, 3, 16, 1, WOOD[5]);
      for (let i = 0; i < 4; i++) pm.rect(3 + i * 3.5, 5 + (i % 2) * 2, 3, 4, hex('#d8d0b8'));
      return tall(pm, 9, 20);
    }
    case 'shrine': {
      const pm = mk(14, 20);
      pm.rect(2, 13, 10, 6, PAL.ash[3]); pm.rect(2, 13, 10, 1, PAL.ash[5]);
      pm.rect(4, 4, 6, 9, PAL.ash[4]); pm.ellipse(7, 4, 3, 2.5, PAL.ash[5]);
      pm.circle(7, 7, 2, GOLD[4]); pm.set(7, 7, GOLD[6]);
      pm.set(4, 12, hex('#d8d0c0')); pm.set(10, 12, hex('#d8d0c0')); pm.set(4, 11, PAL.ember[7]); pm.set(10, 11, PAL.ember[7]);
      return tall(pm, 7, 18);
    }
    case 'note': {
      const pm = mk(16, 16);
      const paper = hex('#cfc4a8'), edge = hex('#8a7e66'), ink = hex('#3a3028');
      pm.poly([3, 7, 11, 4, 13, 10, 5, 13], () => paper);
      pm.line(5, 13, 13, 10, edge);
      for (let k = 0; k < 3; k++) pm.line(5 + k, 8 + k * 1.4, 10 + k * 0.5, 6.4 + k * 1.4, ink);
      if (variant === 1) { pm.set(11, 9, hex('#a02020')); pm.set(12, 9, hex('#801818')); }
      return flat(pm, false);
    }
    case 'lectern': {
      const pm = mk(12, 18);
      pm.rect(5, 8, 2, 9, WOOD[3]); pm.rect(3, 15, 6, 2, WOOD[2]);
      pm.poly([1, 7, 11, 5, 11, 8, 1, 10], () => WOOD[4]);
      pm.rect(3, 5, 6, 3, hex('#d8d0b8')); pm.set(6, 6, PAL.ink2);
      return tall(pm, 6, 16);
    }
    case 'campfire': {
      const out = state === 2;
      const pm = mk(16, 14);
      pm.line(3, 11, 13, 7, WOOD[2], 2); pm.line(3, 7, 13, 11, WOOD[3], 2);
      for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2; pm.ellipse(8 + Math.cos(a) * 6, 10 + Math.sin(a) * 3, 1.4, 1.2, PAL.ash[4]); }
      pm.ellipse(8, 9, 2.5, 1.5, out ? PAL.ash[1] : PAL.ember[5]);
      return tall(pm, 8, 11);
    }
    case 'sealdoor': {
      const open = state === 1;
      const pm = mk(16, 26);
      pm.rect(0, 0, 16, 26, GOLD[1]);
      if (open) pm.rect(2, 3, 12, 23, PAL.ink2);
      else {
        pm.rect(2, 3, 12, 23, GOLD[2]);
        pm.circle(8, 13, 4, GOLD[4]); pm.circle(8, 13, 2, GOLD[6]);
        for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; pm.set(Math.round(8 + Math.cos(a) * 5.5), Math.round(13 + Math.sin(a) * 5.5), GOLD[5]); }
      }
      return { pm, ax: 8, ay: 25 };
    }
    case 'crater': {
      const pm = mk(16, 16);
      pm.ellipse(8, 8, 7, 5, PAL.basalt[2]);
      pm.ellipse(8, 8, 4, 3, PAL.ember[4]);
      pm.ellipse(8, 8, 2, 1.5, PAL.ember[7]);
      return flat(pm);
    }
    case 'spikes': {
      const pm = mk(16, 16);
      pm.rect(1, 1, 14, 14, PAL.ash[2]);
      for (let y = 3; y < 14; y += 4) for (let x = 3; x < 14; x += 4) { pm.set(x, y, state === 1 ? PAL.steel[6] : PAL.ash[1]); }
      return flat(pm, false);
    }
    case 'firejet': {
      const pm = mk(16, 16);
      pm.circle(8, 8, 4, PAL.basalt[3]); pm.circle(8, 8, 2, PAL.ember[3]);
      return flat(pm, false);
    }
    case 'dartwall': {
      const pm = mk(16, 16);
      pm.rect(6, 2, 4, 3, PAL.ash[1]);
      return flat(pm, false);
    }
    case 'rift': {
      const pm = mk(22, 34);
      const R = PAL.gloam;
      for (let y = 1; y < 33; y++) {
        const w = Math.sin((y / 33) * Math.PI) * 7 + Math.sin(y * 0.9) * 1.2;
        const cx = 11 + Math.sin(y / 5) * 2;
        for (let x = Math.round(cx - w); x <= Math.round(cx + w); x++) {
          const d = Math.abs(x - cx) / Math.max(1, w);
          pm.set(x, y, d > 0.75 ? R[6] : d > 0.4 ? R[2] : R[0]);
        }
      }
      dots(pm, 11, 17, 6, 10, R[8], rng);
      return tall(pm, 11, 32);
    }
    case 'remnant': {
      const pm = mk(14, 14);
      pm.ellipse(7, 10, 5, 2.5, PAL.ash[3]);
      pm.ellipse(7, 9, 3, 1.5, PAL.ember[5]);
      pm.set(7, 8, PAL.ember[8]);
      return tall(pm, 7, 11);
    }
    case 'cache': {
      const pm = mk(16, 16);
      if (state === 1) { pm.ellipse(8, 9, 5, 3, PAL.earth[1]); pm.ellipse(8, 9, 3, 2, PAL.ink2); }
      else { pm.ellipse(8, 9, 5, 3, PAL.earth[3]); dots(pm, 8, 9, 4, 8, PAL.earth[5], rng); pm.line(5, 7, 11, 11, PAL.earth[1]); }
      return flat(pm, false);
    }
    case 'mirror': {
      const pm = mk(14, 22);
      pm.rect(6, 12, 2, 9, GOLD[2]); pm.rect(3, 19, 8, 2, GOLD[1]);
      pm.ellipse(7, 7, 5, 6, GOLD[3]); pm.ellipse(7, 7, 3.5, 4.5, hex('#c8d8e8'));
      pm.set(6, 5, hex('#ffffff'));
      return tall(pm, 7, 20);
    }
    case 'telescope': {
      const pm = mk(22, 28);
      pm.rect(9, 16, 4, 11, GOLD[2]); pm.rect(5, 24, 12, 3, GOLD[1]);
      pm.circle(11, 13, 7, GOLD[1]);
      pm.circle(11, 13, 5, 0);
      for (let a = 0; a < Math.PI * 2; a += 0.3) pm.set(Math.round(11 + Math.cos(a) * 7), Math.round(13 + Math.sin(a) * 7), GOLD[4]);
      pm.line(4, 18, 19, 4, GOLD[3], 2);
      pm.circle(11, 13, 2, PAL.ember[6]);
      return tall(pm, 11, 26);
    }
    case 'wardstone': {
      const pm = mk(14, 22);
      pm.poly([2, 21, 12, 21, 11, 5, 7, 1, 3, 5], (x) => (x < 7 ? PAL.cold[5] : PAL.cold[3]));
      for (let y = 6; y < 19; y += 3) pm.set(7, y, hex('#a8c8ff'));
      glow(pm, 7, 11, 6, hex('#a8c8ff'), 0.3);
      return tall(pm, 7, 20);
    }
    case 'shipwreck': return tall(mk(16, 16));
    default: {
      const pm = mk(10, 10);
      pm.rect(1, 1, 8, 8, hex('#ff00ff'));
      return tall(pm);
    }
  }
}

export function isTreeKey(key: string): boolean {
  return ['pine', 'birch', 'oak', 'deadtree', 'ashpine', 'cypress', 'thornwood', 'snowpine', 'petrified', 'gloamtree', 'charred', 'willow', 'emberwood', 'saltpine'].includes(key);
}

export { mix, trunk };
