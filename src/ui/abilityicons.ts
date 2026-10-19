import { PATHS, TALENT_BY_ID, TalentDef } from '../data/paths';
import { PAL, hex, mix, shade } from '../gfx/color';
import { Pixmap } from '../gfx/pixmap';

/** Procedural 24x24 talent icons: a path-coloured plate with a glyph. */
export const ABILITY_BY_ID: Record<string, TalentDef & { cooldown: number; cost: number }> = {};
for (const t of Object.values(TALENT_BY_ID)) {
  if (t.kind === 'active') ABILITY_BY_ID[t.id] = { ...t, cooldown: t.cooldown ?? 1, cost: t.cost ?? 0 };
}

const cache = new Map<string, string>();

function glyph(pm: Pixmap, g: string, c: number, c2: number): void {
  const L = (x0: number, y0: number, x1: number, y1: number, col = c, t = 1) => pm.line(x0, y0, x1, y1, col, t);
  switch (g) {
    case 'spin': for (let a = 0; a < 5.5; a += 0.25) pm.set(Math.round(12 + Math.cos(a) * (3 + a * 1.3)), Math.round(12 + Math.sin(a) * (3 + a * 1.3)), c); break;
    case 'dash': L(4, 16, 18, 6, c, 2); L(4, 12, 10, 8, c2); L(6, 19, 12, 15, c2); pm.poly([18, 3, 21, 9, 15, 8], () => c); break;
    case 'flurry': for (let k = 0; k < 4; k++) L(4 + k * 4, 19, 10 + k * 4, 5, k % 2 ? c2 : c); break;
    case 'skull': pm.ball(12, 10, 6, 6, [shade(c, 0.6), c, c2]); pm.rect(9, 9, 2, 2, PAL.ink); pm.rect(13, 9, 2, 2, PAL.ink); pm.rect(9, 15, 6, 4, c); break;
    case 'parry': L(5, 19, 19, 5, c, 2); L(5, 5, 19, 19, c2, 2); break;
    case 'blood': pm.poly([12, 4, 17, 13, 12, 19, 7, 13], () => hex('#c02a2a')); pm.set(10, 11, hex('#ff9090')); break;
    case 'dance': for (let k = 0; k < 3; k++) { L(5 + k * 5, 19, 9 + k * 5, 5, c); } break;
    case 'ghost': pm.ellipse(12, 11, 6, 7, c2); pm.rect(6, 11, 12, 8, c2); pm.rect(9, 9, 2, 2, PAL.ink); pm.rect(13, 9, 2, 2, PAL.ink); break;
    case 'shield': pm.poly([5, 4, 19, 4, 19, 12, 12, 20, 5, 12], () => c); pm.rect(11, 6, 2, 11, c2); break;
    case 'cry': pm.poly([5, 10, 10, 10, 16, 5, 16, 19, 10, 14, 5, 14], () => c); L(18, 8, 21, 6, c2); L(18, 12, 21, 12, c2); L(18, 16, 21, 18, c2); break;
    case 'quake': L(3, 18, 21, 18, c); L(12, 18, 9, 12, c2); L(12, 18, 15, 10, c2); L(12, 18, 12, 6, c, 2); break;
    case 'tower': pm.rect(7, 4, 10, 16, c); pm.rect(7, 4, 3, 16, c2); break;
    case 'plate': pm.poly([5, 6, 9, 4, 15, 4, 19, 6, 18, 19, 6, 19], () => c); pm.rect(11, 5, 2, 13, c2); break;
    case 'counter': L(4, 12, 16, 12, c, 2); pm.poly([16, 7, 21, 12, 16, 17], () => c2); break;
    case 'heart': pm.circle(9, 10, 4, c); pm.circle(15, 10, 4, c); pm.poly([5, 11, 19, 11, 12, 19], () => c); break;
    case 'arrows': for (let k = -1; k <= 1; k++) { L(5, 18, 18, 6 + k * 4, c); pm.set(18, 6 + k * 4, c2); } break;
    case 'trap': pm.circle(12, 13, 7, c); pm.circle(12, 13, 5, 0); for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; pm.set(Math.round(12 + Math.cos(a) * 5), Math.round(13 + Math.sin(a) * 5), c2); } break;
    case 'eye': pm.ellipse(12, 12, 9, 5, c); pm.circle(12, 12, 3, PAL.ink); pm.set(11, 11, c2); break;
    case 'rain': for (let k = 0; k < 5; k++) L(4 + k * 4, 4 + (k % 2) * 4, 4 + k * 4, 12 + (k % 2) * 6, c); break;
    case 'bow': for (let y = 3; y <= 21; y++) pm.set(Math.round(9 + Math.sin(((y - 3) / 18) * Math.PI) * 6), y, c); L(9, 3, 9, 21, c2); break;
    case 'paw': pm.ellipse(12, 15, 5, 4, c); for (let k = 0; k < 4; k++) pm.circle(6 + k * 4, 8 + (k === 0 || k === 3 ? 2 : 0), 1.6, c); break;
    case 'run': L(6, 18, 10, 12, c, 2); L(10, 12, 16, 16, c, 2); L(10, 12, 12, 6, c, 2); pm.circle(13, 4, 2, c2); break;
    case 'cross': pm.circle(12, 12, 8, c); pm.circle(12, 12, 6, 0); L(12, 2, 12, 22, c2); L(2, 12, 22, 12, c2); break;
    case 'flame': pm.poly([12, 3, 18, 13, 16, 19, 8, 19, 6, 13], () => hex('#ff8a30')); pm.poly([12, 9, 15, 15, 12, 19, 9, 15], () => hex('#ffe08a')); break;
    case 'ring': pm.circle(12, 12, 8, hex('#ff8a30')); pm.circle(12, 12, 5, 0); break;
    case 'sun': pm.circle(12, 12, 5, hex('#ffe08a')); for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; L(12 + Math.cos(a) * 7, 12 + Math.sin(a) * 7, 12 + Math.cos(a) * 10, 12 + Math.sin(a) * 10, hex('#ffd060')); } break;
    case 'pillar': pm.rect(9, 2, 6, 20, hex('#fff0c0')); pm.rect(7, 18, 10, 3, hex('#ffd060')); break;
    case 'lantern': pm.rect(8, 7, 8, 11, c); pm.rect(10, 9, 4, 7, hex('#ffb050')); pm.rect(10, 4, 4, 3, c); break;
    case 'burst': for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2; L(12, 12, 12 + Math.cos(a) * 9, 12 + Math.sin(a) * 9, k % 2 ? c : hex('#ff8a30')); } break;
    case 'shard': for (let k = -1; k <= 1; k++) pm.poly([12 + k * 5, 4, 15 + k * 5, 12, 12 + k * 5, 20, 9 + k * 5, 12], () => k === 0 ? c2 : c); break;
    case 'snow': for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI; L(12 - Math.cos(a) * 9, 12 - Math.sin(a) * 9, 12 + Math.cos(a) * 9, 12 + Math.sin(a) * 9, c, 1); } break;
    case 'wall': for (let k = 0; k < 3; k++) pm.rect(4 + k * 6, 6 + (k % 2) * 2, 5, 13, k % 2 ? c2 : c); break;
    case 'tomb': pm.poly([6, 20, 7, 6, 12, 2, 17, 6, 18, 20], () => c); pm.rect(10, 8, 4, 8, c2); break;
    case 'armor': pm.poly([5, 6, 9, 4, 15, 4, 19, 6, 18, 19, 6, 19], () => c); break;
    case 'spark': for (let k = 0; k < 3; k++) { const x = 5 + k * 6; L(x, 4, x + 3, 11, c); L(x + 3, 11, x, 13, c); L(x, 13, x + 3, 20, c); } break;
    case 'bolt': pm.poly([13, 2, 6, 13, 11, 13, 9, 22, 18, 9, 13, 9, 16, 2], () => c); break;
    case 'step': pm.circle(7, 15, 3, c); pm.circle(17, 8, 3, c2); L(7, 15, 17, 8, c); break;
    case 'cloud': pm.ellipse(12, 8, 8, 4, c); pm.ellipse(8, 9, 4, 3, c); L(10, 12, 7, 20, c2); L(15, 12, 13, 19, c2); break;
    case 'drop': pm.poly([12, 3, 18, 14, 12, 20, 6, 14], () => hex('#5ab0e0')); break;
    case 'drain': pm.ball(12, 12, 6, 6, [shade(c, 0.4), shade(c, 0.7), c]); for (let a = 0; a < 6; a += 0.4) pm.set(Math.round(12 + Math.cos(a) * (9 - a)), Math.round(12 + Math.sin(a) * (9 - a)), c2); break;
    case 'veil': pm.poly([12, 3, 20, 20, 4, 20], () => c); pm.poly([12, 8, 16, 18, 8, 18], () => shade(c, 0.5)); break;
    case 'shade': pm.ellipse(12, 10, 6, 7, c); pm.poly([6, 12, 18, 12, 16, 21, 12, 18, 8, 21], () => c); pm.set(10, 9, c2); pm.set(14, 9, c2); break;
    case 'eclipse': pm.circle(12, 12, 8, hex('#ffd060')); pm.circle(14, 11, 7, PAL.ink); break;
    case 'moon': pm.circle(12, 12, 7, c2); pm.circle(15, 10, 6, 0); break;
    case 'thorn': for (let k = 0; k < 4; k++) L(4, 18 - k * 3, 20, 6 + k * 3, k % 2 ? c : c2); break;
    case 'roots': for (let k = 0; k < 4; k++) L(5 + k * 4, 21, 8 + k * 4 + (k % 2 ? 2 : -2), 6, c, 1); break;
    case 'leaf': pm.poly([5, 19, 9, 7, 19, 4, 16, 15], () => c); L(6, 18, 17, 6, c2); break;
    case 'bark': pm.rect(6, 3, 12, 18, c); for (let y = 5; y < 20; y += 4) L(7, y, 16, y + 1, c2); break;
    case 'venom': pm.poly([12, 4, 18, 14, 12, 20, 6, 14], () => hex('#9ad040')); pm.set(10, 12, hex('#e0ff90')); break;
    case 'flower': for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; pm.circle(12 + Math.cos(a) * 4, 11 + Math.sin(a) * 4, 2.5, c2); } pm.circle(12, 11, 2, hex('#ffe080')); L(12, 14, 12, 21, c); break;
    case 'tree': pm.circle(12, 9, 7, c); pm.rect(11, 14, 3, 7, hex('#5a3a20')); break;
    default: pm.circle(12, 12, 6, c);
  }
}

export function abilityIconUrl(id: string): string {
  let u = cache.get(id);
  if (u) return u;
  const t = TALENT_BY_ID[id];
  const path = PATHS.find((p) => p.id === t?.path);
  const base = hex(path?.color ?? '#a0a0a0');
  const pm = new Pixmap(24, 24);
  const dark = mix(base, PAL.ink, 0.78);
  pm.rect(0, 0, 24, 24, dark);
  for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) {
    const d = Math.hypot(x - 11.5, y - 11.5) / 16;
    pm.set(x, y, mix(mix(base, PAL.ink, 0.55), dark, Math.min(1, d)));
  }
  if (t?.kind === 'passive') {
    for (let k = 0; k < 24; k++) { pm.set(k, 0, shade(base, 0.6)); pm.set(k, 23, shade(base, 0.6)); pm.set(0, k, shade(base, 0.6)); pm.set(23, k, shade(base, 0.6)); }
  }
  glyph(pm, t?.glyph ?? 'x', base, mix(base, hex('#ffffff'), 0.5));
  u = pm.toCanvas().toDataURL();
  cache.set(id, u);
  return u;
}
