/**
 * Tiny offline synthesiser: builds Float32 sample buffers for sound effects.
 * Everything is procedural — no audio files.
 */
export const SR = 44100;

export class Buf {
  readonly d: Float32Array;
  constructor(readonly seconds: number) {
    this.d = new Float32Array(Math.max(1, Math.floor(seconds * SR)));
  }
  get n(): number {
    return this.d.length;
  }
}

let seed = 1234567;
function rnd(): number {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
}
export function noise(): number {
  return rnd() * 2 - 1;
}

/** Envelope: attack, decay to sustain level, release at end. Times in seconds. */
export function env(t: number, total: number, a: number, d: number, s: number, r: number): number {
  if (t < a) return t / Math.max(1e-4, a);
  if (t < a + d) return 1 - (1 - s) * ((t - a) / Math.max(1e-4, d));
  if (t > total - r) return s * Math.max(0, (total - t) / Math.max(1e-4, r));
  return s;
}

/** Add a tone with a frequency sweep. */
export function tone(b: Buf, opts: { f0: number; f1?: number; type?: 'sine' | 'square' | 'saw' | 'tri'; vol?: number; a?: number; d?: number; s?: number; r?: number; start?: number; dur?: number; vib?: number }): void {
  const { f0, f1 = f0, type = 'sine', vol = 0.5, a = 0.005, d = 0.05, s = 0.6, r = 0.05, start = 0, vib = 0 } = opts;
  const dur = opts.dur ?? b.seconds - start;
  const i0 = Math.floor(start * SR), n = Math.floor(dur * SR);
  let ph = 0;
  for (let i = 0; i < n && i0 + i < b.n; i++) {
    const t = i / SR;
    const k = t / dur;
    const f = f0 * Math.pow(f1 / f0, k) * (1 + Math.sin(t * 30) * vib);
    ph += f / SR;
    const p = ph % 1;
    let v: number;
    switch (type) {
      case 'square': v = p < 0.5 ? 1 : -1; break;
      case 'saw': v = p * 2 - 1; break;
      case 'tri': v = 1 - 4 * Math.abs(p - 0.5); break;
      default: v = Math.sin(p * Math.PI * 2);
    }
    b.d[i0 + i] += v * vol * env(t, dur, a, d, s, r);
  }
}

/** Filtered noise burst. lp/hp are one-pole cutoff coefficients 0..1 (higher = brighter for lp). */
export function noiseBurst(b: Buf, opts: { vol?: number; a?: number; d?: number; s?: number; r?: number; start?: number; dur?: number; lp?: number; lp1?: number; hp?: number }): void {
  const { vol = 0.5, a = 0.002, d = 0.05, s = 0.4, r = 0.05, start = 0, lp = 0.5, hp = 0 } = opts;
  const lp1 = opts.lp1 ?? lp;
  const dur = opts.dur ?? b.seconds - start;
  const i0 = Math.floor(start * SR), n = Math.floor(dur * SR);
  let y = 0, hy = 0, hx = 0;
  for (let i = 0; i < n && i0 + i < b.n; i++) {
    const t = i / SR;
    const k = lp + (lp1 - lp) * (t / dur);
    const x = noise();
    y += (x - y) * k;
    let v = y;
    if (hp > 0) { hy = hp * (hy + v - hx); hx = v; v = hy; }
    b.d[i0 + i] += v * vol * env(t, dur, a, d, s, r);
  }
}

/** Karplus-Strong plucked string. */
export function pluck(b: Buf, freq: number, opts: { vol?: number; start?: number; decay?: number; bright?: number } = {}): void {
  const { vol = 0.4, start = 0, decay = 0.996, bright = 0.5 } = opts;
  const period = Math.max(2, Math.floor(SR / freq));
  const ring = new Float32Array(period);
  for (let i = 0; i < period; i++) ring[i] = noise() * (0.5 + bright * 0.5);
  const i0 = Math.floor(start * SR);
  let idx = 0, prev = 0;
  for (let i = i0; i < b.n; i++) {
    const cur = ring[idx];
    const nv = (cur + prev) * 0.5 * decay;
    prev = cur;
    ring[idx] = nv;
    b.d[i] += cur * vol;
    idx = (idx + 1) % period;
  }
}

export function normalize(b: Buf, peak = 0.9): Buf {
  let m = 0;
  for (let i = 0; i < b.n; i++) m = Math.max(m, Math.abs(b.d[i]));
  if (m > 0) for (let i = 0; i < b.n; i++) b.d[i] *= peak / m;
  return b;
}

/** Simple feedback delay for a sense of space. */
export function echo(b: Buf, delay = 0.09, fb = 0.3, mix = 0.35): Buf {
  const dl = Math.floor(delay * SR);
  for (let i = dl; i < b.n; i++) b.d[i] += b.d[i - dl] * fb * mix;
  return b;
}

/** Soft clip for grit. */
export function drive(b: Buf, k = 2): Buf {
  for (let i = 0; i < b.n; i++) b.d[i] = Math.tanh(b.d[i] * k) / Math.tanh(k);
  return b;
}
