import { RNG } from '../../core/rng';
import { PAL, Packed, hex, rampOf } from '../../gfx/color';
import { Pixmap, bayer } from '../../gfx/pixmap';
import { Art, INK, branch, dots, glow, leafBlob, trunk } from './draw';

const PINE = rampOf('#0f1914', '#16241b', '#1f3125', '#2a412f', '#38533b', '#4a6648');
const ASHPINE = rampOf('#1a1c1c', '#262a29', '#343938', '#454b49', '#5a615e', '#737a76');
const BIRCH_L = rampOf('#2a3018', '#3a4220', '#4f5a2a', '#687536', '#86924a', '#a3ad66');
const OAK_L = rampOf('#1a2414', '#24321b', '#2f4123', '#3c532c', '#4c6636', '#5f7a42');
const CYPRESS_L = rampOf('#141c14', '#1c281c', '#263626', '#314530', '#3f563c', '#4d6648');
const THORN_L = rampOf('#0e140c', '#151d11', '#1d2716', '#26321c', '#304022', '#3c4f2a');
const EMBER_L = rampOf('#4a1a08', '#7a2c0c', '#b04812', '#e06a1c', '#ff9a3c', '#ffc66b');
const WILLOW_L = rampOf('#1c2616', '#26331d', '#324326', '#40552f', '#50683a', '#62794a');
const SALT_L = rampOf('#1c2420', '#28332d', '#35433b', '#45554b', '#57695d', '#6c7f72');
const BARK = PAL.wood;
const BIRCH_BARK = rampOf('#5a5650', '#8a857c', '#b5b0a6', '#d6d2c8');
const DEAD_BARK = rampOf('#1d1a1a', '#2e2a29', '#423c3a', '#57504d');
const CHAR = rampOf('#0b0909', '#151212', '#1f1a19', '#2b2422');
const PETRI = rampOf('#35312f', '#4c4744', '#66605b', '#837c75', '#a29a91');

function tierPoly(pm: Pixmap, cx: number, top: number, bottom: number, hw: number, ramp: Packed[], rng: RNG, lean = 0): void {
  const pts: number[] = [cx + lean, top];
  const teeth = Math.max(3, Math.round(hw / 2));
  for (let i = 0; i <= teeth; i++) {
    const t = i / teeth;
    const x = cx + hw - t * hw * 2;
    const y = bottom - (i % 2 === 0 ? 0 : rng.range(1.5, 3));
    pts.push(x, y);
  }
  const n = ramp.length;
  pm.poly(pts, (x, y) => {
    const u = (x + 0.5 - cx) / Math.max(1, hw);
    const v = (y - top) / Math.max(1, bottom - top);
    let l = 0.62 - u * 0.38 - v * 0.12 + (rng.next() - 0.5) * 0.22 + (bayer(x, y) - 0.5) * 0.14;
    if (rng.chance(0.04)) l += 0.25;
    return ramp[Math.max(0, Math.min(n - 1, Math.floor(l * n)))];
  });
}

function pine(rng: RNG, ramp: Packed[], snow = false, lean = 0): Art {
  const W = 28, H = 44;
  const pm = new Pixmap(W, H);
  const cx = 14;
  trunk(pm, cx, H - 10, H - 2, 3, BARK, rng);
  const tiers = rng.int(4, 5);
  const top = rng.int(1, 3);
  for (let t = 0; t < tiers; t++) {
    const ty = top + t * ((H - 14 - top) / tiers);
    const by = ty + 11 + t * 0.6;
    const hw = 4 + t * 2.4 + rng.range(-0.5, 0.8);
    tierPoly(pm, cx + lean * (tiers - t) * 0.3, ty, by, hw, ramp, rng, lean);
    if (snow) {
      for (let x = Math.round(cx - hw * 0.8); x <= Math.round(cx + hw * 0.5); x++) {
        for (let y = Math.round(ty); y < by; y++) {
          const c = pm.get(x, y);
          if ((c >>> 24) === 0) continue;
          const above = pm.get(x, y - 1);
          if ((above >>> 24) === 0 || rng.chance(0.08)) {
            pm.set(x, y, PAL.snow[rng.int(3, 5)]);
            if (rng.chance(0.6)) pm.set(x, y + 1, PAL.snow[2]);
          }
          break;
        }
      }
    }
  }
  pm.outline(INK);
  return { pm, ax: cx, ay: H - 2 };
}

function birch(rng: RNG): Art {
  const W = 24, H = 42;
  const pm = new Pixmap(W, H);
  const cx = 12 + rng.int(-1, 1);
  trunk(pm, cx, 12, H - 2, 2, BIRCH_BARK, rng);
  for (let y = 14; y < H - 2; y += rng.int(2, 4)) pm.set(cx + rng.int(-1, 0), y, PAL.ink2);
  branch(pm, cx, 20, cx - 5, 14, BIRCH_BARK[1]);
  branch(pm, cx, 17, cx + 5, 11, BIRCH_BARK[1]);
  const blobs = rng.int(4, 6);
  for (let i = 0; i < blobs; i++) {
    leafBlob(pm, cx + rng.range(-6, 6), rng.range(5, 19), rng.range(3.5, 5.5), rng.range(3, 4.5), BIRCH_L, rng, 0.5);
  }
  pm.outline(INK);
  return { pm, ax: cx, ay: H - 2 };
}

function oak(rng: RNG, leaves: Packed[], wide = 1): Art {
  const W = Math.round(36 * wide), H = 40;
  const pm = new Pixmap(W, H);
  const cx = W >> 1;
  trunk(pm, cx, 18, H - 2, 5, BARK, rng, 1);
  branch(pm, cx - 1, 22, cx - 8, 15, BARK[2], 2);
  branch(pm, cx + 1, 21, cx + 8, 14, BARK[1], 2);
  const blobs = rng.int(5, 7);
  const big = 9 * wide;
  leafBlob(pm, cx, 13, big, 9, leaves, rng);
  for (let i = 0; i < blobs; i++) {
    leafBlob(pm, cx + rng.range(-big * 0.9, big * 0.9), rng.range(6, 19), rng.range(5, 8), rng.range(4.5, 6.5), leaves, rng);
  }
  pm.outline(INK);
  return { pm, ax: cx, ay: H - 2 };
}

function deadTree(rng: RNG, bark: Packed[]): Art {
  const W = 26, H = 36;
  const pm = new Pixmap(W, H);
  const cx = 13;
  trunk(pm, cx, 10, H - 2, 3, bark, rng, 1);
  const grow = (x: number, y: number, a: number, len: number, depth: number) => {
    if (depth <= 0 || len < 2) return;
    const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len;
    branch(pm, x, y, x2, y2, bark[depth > 1 ? 2 : 1], depth > 2 ? 2 : 1);
    grow(x2, y2, a - rng.range(0.3, 0.7), len * 0.65, depth - 1);
    if (rng.chance(0.7)) grow(x2, y2, a + rng.range(0.3, 0.7), len * 0.6, depth - 1);
  };
  grow(cx, 12, -Math.PI / 2 + rng.range(-0.3, 0.3), 7, 4);
  grow(cx, 18, -Math.PI / 2 - 0.9, 6, 3);
  grow(cx, 16, -Math.PI / 2 + 0.9, 6, 3);
  pm.outline(INK);
  return { pm, ax: cx, ay: H - 2 };
}

function cypress(rng: RNG): Art {
  const W = 22, H = 46;
  const pm = new Pixmap(W, H);
  const cx = 11;
  trunk(pm, cx, 26, H - 2, 4, rampOf('#1e1810', '#2c2318', '#3a2f20', '#4a3c2a'), rng, 1);
  for (let i = 0; i < 6; i++) leafBlob(pm, cx + rng.range(-2.5, 2.5), 6 + i * 4.2, 5 - Math.abs(i - 2.5) * 0.4, 4.2, CYPRESS_L, rng, 0.45);
  // Hanging moss.
  for (let i = 0; i < 6; i++) {
    const x = cx + rng.int(-5, 5), y0 = rng.int(12, 26);
    for (let y = y0; y < y0 + rng.int(3, 7); y++) pm.set(x, y, rampOf('#4a5a3a', '#5e6e48')[rng.int(0, 1)]);
  }
  pm.outline(INK);
  return { pm, ax: cx, ay: H - 2 };
}

function thornwood(rng: RNG): Art {
  const W = 44, H = 54;
  const pm = new Pixmap(W, H);
  const cx = 22;
  trunk(pm, cx, 24, H - 2, 7, rampOf('#140f0a', '#20180f', '#2d2216', '#3b2d1d'), rng, 2);
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI / 2 + rng.range(-1.4, 1.4);
    const len = rng.range(8, 14);
    const x2 = cx + Math.cos(a) * len, y2 = 26 + Math.sin(a) * len;
    branch(pm, cx, 26, x2, y2, rampOf('#20180f')[0], 2);
    for (let t = 0; t < 3; t++) pm.set(Math.round(x2 + rng.range(-2, 2)), Math.round(y2 + rng.range(-2, 2)), hex('#5a4a30'));
  }
  leafBlob(pm, cx, 16, 17, 12, THORN_L, rng);
  for (let i = 0; i < 6; i++) leafBlob(pm, cx + rng.range(-14, 14), rng.range(8, 24), rng.range(6, 9), rng.range(5, 7), THORN_L, rng);
  // Thorns poking out of the canopy.
  for (let i = 0; i < 14; i++) {
    const a = rng.next() * Math.PI * 2;
    const x = Math.round(cx + Math.cos(a) * 18), y = Math.round(16 + Math.sin(a) * 13);
    pm.set(x, y, hex('#3a2f1e'));
  }
  pm.outline(INK);
  return { pm, ax: cx, ay: H - 2 };
}

function petrified(rng: RNG): Art {
  const W = 26, H = 36;
  const pm = new Pixmap(W, H);
  const cx = 13;
  trunk(pm, cx, 12, H - 2, 4, PETRI, rng, 1);
  branch(pm, cx, 16, cx - 7, 9, PETRI[2], 2);
  branch(pm, cx, 14, cx + 6, 7, PETRI[1], 2);
  branch(pm, cx - 7, 9, cx - 8, 5, PETRI[3]);
  branch(pm, cx + 6, 7, cx + 9, 4, PETRI[1]);
  for (let i = 0; i < 3; i++) leafBlob(pm, cx + rng.range(-6, 6), rng.range(5, 10), 3, 2.5, PETRI.slice(1), rng, 0.6);
  pm.outline(INK);
  return { pm, ax: cx, ay: H - 2 };
}

function gloamTree(rng: RNG): Art {
  const W = 30, H = 42;
  const pm = new Pixmap(W, H);
  const cx = 15;
  trunk(pm, cx, 14, H - 2, 4, rampOf('#09060b', '#120c16', '#1c1222', '#271a2f'), rng, 1);
  const ramp = PAL.gloam.slice(3);
  for (let i = 0; i < 9; i++) {
    const a = -Math.PI / 2 + rng.range(-1.3, 1.3);
    const len = rng.range(6, 12);
    const bx = cx + Math.cos(a) * len, by = 16 + Math.sin(a) * len;
    branch(pm, cx, 16, bx, by, hex('#1c1222'));
    // Crystal shard leaves: small diamonds.
    const s = rng.int(2, 3);
    pm.poly([bx, by - s * 1.6, bx + s, by, bx, by + s, bx - s, by], (x, y) => ramp[Math.min(ramp.length - 1, Math.max(0, Math.floor((1 - (y - (by - s * 1.6)) / (s * 2.6)) * ramp.length)))]);
  }
  dots(pm, cx, 12, 10, 8, PAL.gloam[8], rng);
  pm.outline(INK);
  return { pm, ax: cx, ay: H - 2 };
}

function charred(rng: RNG): Art {
  const a = deadTree(rng, CHAR);
  dots(a.pm, a.ax, 22, 8, 4, PAL.ember[5], rng);
  return a;
}

function willow(rng: RNG): Art {
  const W = 38, H = 42;
  const pm = new Pixmap(W, H);
  const cx = 19;
  trunk(pm, cx, 16, H - 2, 5, BARK, rng, 1);
  leafBlob(pm, cx, 12, 14, 9, WILLOW_L, rng);
  // Weeping strands.
  for (let i = 0; i < 22; i++) {
    const x = Math.round(cx + rng.range(-15, 15));
    const y0 = Math.round(12 + rng.range(-2, 6));
    const len = rng.int(8, 18);
    for (let y = y0; y < y0 + len; y++) pm.set(x + (y % 5 === 0 ? 1 : 0), y, WILLOW_L[rng.int(1, 4)]);
  }
  pm.outline(INK);
  return { pm, ax: cx, ay: H - 2 };
}

function emberwood(rng: RNG): Art {
  const a = oak(rng, EMBER_L, 0.9);
  dots(a.pm, a.ax, 12, 11, 10, PAL.ember[8], rng);
  glow(a.pm, a.ax, 12, 10, PAL.ember[7], 0.25);
  return a;
}

export function treeArt(key: string, variant: number): Art {
  const rng = new RNG(`tree:${key}:${variant}`);
  switch (key) {
    case 'pine': return pine(rng, PINE);
    case 'birch': return birch(rng);
    case 'oak': return oak(rng, OAK_L);
    case 'deadtree': return deadTree(rng, DEAD_BARK);
    case 'ashpine': return pine(rng, ASHPINE);
    case 'cypress': return cypress(rng);
    case 'thornwood': return thornwood(rng);
    case 'snowpine': return pine(rng, PINE, true);
    case 'petrified': return petrified(rng);
    case 'gloamtree': return gloamTree(rng);
    case 'charred': return charred(rng);
    case 'willow': return willow(rng);
    case 'emberwood': return emberwood(rng);
    case 'saltpine': return pine(rng, SALT_L, false, rng.range(-1.5, 1.5));
    default: return pine(rng, PINE);
  }
}
