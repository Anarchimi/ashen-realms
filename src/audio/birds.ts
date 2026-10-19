import { RNG } from '../core/rng';
import type { WeatherKind } from '../data/biomes';

/**
 * Birdsong. Individual birds come and go. Each sings a phrase, pauses for
 * several seconds, sings again a few times, then falls quiet. The old version
 * was a looping bed of chirps.
 *
 * How many birds sing depends on:
 * - the hour: a dawn chorus, a lull at midday, some evening song, and only
 *   owls at night;
 * - the weather: rain, storms and snow silence them;
 * - the land: woods are full of song, the moors have crows and hawks, the
 *   coast has gulls, and the barrens, volcanic land and the Gloam have none;
 * - the player: fighting nearby, or deep Dread, hushes them for a while.
 *
 * The schedule (`Birdsong`) and the voices (`synthSong`) are pure, so they are
 * tested headless; the audio engine plays the songs.
 */
export type Species = 'thrush' | 'finch' | 'warbler' | 'tit' | 'dove' | 'woodpecker' | 'crow' | 'gull' | 'raptor' | 'lark' | 'owl';

type Kind = 'song' | 'call' | 'owl';
const VOICES: Record<Species, { kind: Kind; phrases: [number, number]; gap: [number, number] }> = {
  thrush: { kind: 'song', phrases: [3, 7], gap: [3.5, 8] },
  finch: { kind: 'song', phrases: [3, 6], gap: [6, 12] },
  warbler: { kind: 'song', phrases: [3, 6], gap: [5, 10] },
  tit: { kind: 'song', phrases: [2, 4], gap: [5, 10] },
  dove: { kind: 'song', phrases: [2, 4], gap: [6, 14] },
  woodpecker: { kind: 'call', phrases: [1, 3], gap: [8, 20] },
  crow: { kind: 'call', phrases: [1, 3], gap: [5, 15] },
  gull: { kind: 'call', phrases: [1, 4], gap: [4, 12] },
  raptor: { kind: 'call', phrases: [1, 3], gap: [6, 15] },
  lark: { kind: 'song', phrases: [1, 2], gap: [4, 8] },
  owl: { kind: 'owl', phrases: [2, 4], gap: [10, 30] },
};
export const SPECIES = Object.keys(VOICES) as Species[];

/**
 * The birds of each kind of land (by biome ambience): how many arrive a minute
 * when all of them are at their keenest, and in what mix.
 */
const LANDS: Record<string, { density: number; mix: Partial<Record<Species, number>> }> = {
  forest: { density: 2.6, mix: { thrush: 3, finch: 3, warbler: 2, tit: 2, dove: 2, woodpecker: 0.6, crow: 0.6, owl: 1 } },
  deepwood: { density: 1.8, mix: { thrush: 3, warbler: 1, tit: 1, dove: 2, woodpecker: 1, crow: 1, owl: 1.4 } },
  plains: { density: 1.4, mix: { lark: 3, finch: 1, dove: 1, crow: 1.5, raptor: 1 } },
  highland: { density: 1, mix: { lark: 1, crow: 2, raptor: 2, thrush: 0.6 } },
  moor: { density: 0.8, mix: { crow: 3, lark: 1, raptor: 1, owl: 0.6 } },
  coast: { density: 1.6, mix: { gull: 4, crow: 1, lark: 0.5 } },
  swamp: { density: 0.8, mix: { warbler: 2, crow: 1, dove: 0.5, owl: 0.5 } },
  tundra: { density: 0.3, mix: { crow: 1 } },
};

/** At most this many birds sing at once. */
export const MAX_SINGERS = 3;
/** Seconds of quiet after a fight (or while Dread is deep) before birds sing again. */
export const HUSH_SECONDS = 20;

const ramp = (h: number, a: number, b: number) => Math.max(0, Math.min(1, (h - a) / (b - a)));

/** How keen songbirds are at an hour (0..1): the dawn chorus, a midday lull, some evening song, none at night. */
export function songHour(h: number): number {
  if (h < 4.5 || h >= 20.5) return 0;
  if (h < 5.5) return ramp(h, 4.5, 5.5);
  if (h < 8) return 1;
  if (h < 10) return 1 - 0.7 * ramp(h, 8, 10);
  if (h < 15) return 0.3;
  if (h < 18) return 0.3 + 0.2 * ramp(h, 15, 18);
  if (h < 19.5) return 0.5;
  return 0.5 * (1 - ramp(h, 19.5, 20.5));
}

/** Calls (crows, gulls, hawks, woodpeckers) come through the day, fewer at its ends. */
export function callHour(h: number): number {
  if (h < 5 || h >= 20.5) return 0;
  if (h < 6.5) return 0.8 * ramp(h, 5, 6.5);
  if (h > 19) return 0.8 * (1 - ramp(h, 19, 20.5));
  return 0.8;
}

/** Owls call in the dark hours. */
export function owlHour(h: number): number {
  if (h >= 21 || h < 4) return 1;
  if (h >= 20) return ramp(h, 20, 21);
  if (h < 5) return 1 - ramp(h, 4, 5);
  return 0;
}

/** How much the weather lets birds sing (0..1): rain, storms and blizzards silence them. */
export function weatherSong(kind: WeatherKind, intensity: number): number {
  switch (kind) {
    case 'clear': return 1;
    case 'overcast': return 0.8;
    case 'fog': return 0.5;
    case 'rain': return intensity < 0.3 ? 0.25 : 0;
    case 'snow': return 0.15;
    case 'ashfall': return 0.2;
    default: return 0;
  }
}

export interface BirdConditions {
  /** Hour of the day, 0..24. */
  hour: number;
  /** The biome's ambience ('forest', 'moor', …). */
  land: string;
  weather: WeatherKind;
  intensity: number;
  /** Underground: no birds. */
  inside: boolean;
  /** A fight nearby or deep Dread: the birds go quiet. */
  hush: boolean;
}

/** New singers a second, by species, under these conditions. */
export function arrivalRates(c: BirdConditions): Partial<Record<Species, number>> {
  const out: Partial<Record<Species, number>> = {};
  const land = LANDS[c.land];
  if (!land || c.inside) return out;
  const weather = weatherSong(c.weather, c.intensity);
  if (weather <= 0) return out;
  let total = 0;
  for (const w of Object.values(land.mix)) total += w ?? 0;
  for (const sp of SPECIES) {
    const w = land.mix[sp] ?? 0;
    if (w <= 0) continue;
    const kind = VOICES[sp].kind;
    const hour = kind === 'song' ? songHour(c.hour) : kind === 'call' ? callHour(c.hour) : owlHour(c.hour);
    const r = (land.density / 60) * (w / total) * hour * weather;
    if (r > 0) out[sp] = r;
  }
  return out;
}

/** One phrase to play: which bird, which of its songs, and where it is. */
export interface Song {
  species: Species;
  /** The individual bird: the same seed sings the same songs. */
  seed: number;
  /** Which of its (two) songs. */
  variant: number;
  /** Stereo position, −1 (left) to 1. */
  pan: number;
  /** 0 close by, 1 far off: quieter and duller. */
  dist: number;
}

interface Singer extends Song {
  left: number;
  next: number;
}

/** The birds singing around the player, and when each sings next. */
export class Birdsong {
  private singers: Singer[] = [];
  private quiet = 0;

  constructor(private rng = new RNG((Date.now() ^ 0xb1d5) >>> 0)) {}

  get singing(): number {
    return this.singers.length;
  }

  reset(): void {
    this.singers = [];
    this.quiet = 0;
  }

  /** Advance by `dt` seconds; returns the phrases to start now. */
  update(dt: number, c: BirdConditions): Song[] {
    if (c.inside || c.hush) {
      this.singers = [];
      if (c.hush) this.quiet = HUSH_SECONDS;
      return [];
    }
    if (this.quiet > 0) {
      this.quiet -= dt;
      return [];
    }
    const rates = arrivalRates(c);
    // Birds whose time is over (rain came, night fell, the land changed) stop.
    this.singers = this.singers.filter((s) => (rates[s.species] ?? 0) > 0);
    let total = 0;
    for (const r of Object.values(rates)) total += r ?? 0;
    if (this.singers.length < MAX_SINGERS && total > 0 && this.rng.chance(1 - Math.exp(-total * dt))) {
      const species = this.rng.weighted(SPECIES, (sp) => rates[sp] ?? 0);
      if (species) this.singers.push(this.arrive(species));
    }
    const out: Song[] = [];
    for (const s of this.singers) {
      s.next -= dt;
      if (s.next > 0) continue;
      out.push({ species: s.species, seed: s.seed, variant: s.variant, pan: s.pan, dist: s.dist });
      s.left--;
      s.next = this.rng.range(...VOICES[s.species].gap);
      // Now and then a bird turns to its other song.
      if (this.rng.chance(0.25)) s.variant ^= 1;
    }
    this.singers = this.singers.filter((s) => s.left > 0);
    return out;
  }

  private arrive(species: Species): Singer {
    const r = this.rng;
    const v = VOICES[species];
    // More birds are far off than close by; owls keep their distance.
    const dist = species === 'owl' ? r.range(0.5, 1) : 0.15 + 0.85 * Math.sqrt(r.next());
    return {
      species, seed: r.nextU32(), variant: r.int(0, 1), pan: r.range(-0.85, 0.85), dist,
      left: r.int(v.phrases[0], v.phrases[1]), next: r.range(0.2, 2.5),
    };
  }
}

// ------------------------------------------------------------------ voices

interface Note {
  t: number;
  dur: number;
  /** Start and end frequency (Hz); with `peak`, it rises to the peak at the middle and falls. */
  f0: number;
  f1: number;
  peak?: number;
  vol?: number;
  /** Warble: frequency modulation rate (Hz) and depth (share of the frequency). */
  trill?: number;
  depth?: number;
  /** 0 is a pure whistle; toward 1 adds harmonics (a hoarse, nasal or cawing voice). */
  harm?: number;
  /** Rasp: noise riding on the voice. */
  noise?: number;
  /** Quaver: amplitude wobble rate (Hz). */
  trem?: number;
  a?: number;
  r?: number;
}

/**
 * Song is rendered at 22.05 kHz (the highest note, about 5 kHz, is well within
 * it), on the main thread when a bird first sings, so it is kept cheap: the
 * harmonics come from one sine and one cosine, glides are multiplied along.
 */
export const BIRD_RATE = 22050;

function addNote(d: Float32Array, n: Note, rng: RNG): void {
  const R = BIRD_RATE, TAU = Math.PI * 2;
  const i0 = Math.floor(n.t * R), total = Math.max(1, Math.floor(n.dur * R)), len = Math.min(total, d.length - i0);
  const aN = Math.max(1, Math.floor((n.a ?? Math.min(0.012, n.dur * 0.25)) * R));
  const rN = Math.max(1, Math.floor((n.r ?? Math.min(0.03, n.dur * 0.4)) * R));
  const harm = n.harm ?? 0, noise = n.noise ?? 0, vol = n.vol ?? 1, depth = n.depth ?? 0.06;
  const trillW = n.trill ? (TAU * n.trill) / R : 0, tremW = n.trem ? (TAU * n.trem) / R : 0;
  const glide = Math.pow(n.f1 / n.f0, 1 / total);
  let fg = n.f0, ph = 0, rasp = 0;
  for (let i = 0; i < len; i++) {
    let f: number;
    if (n.peak !== undefined) {
      // Up to the peak at the middle and down again, eased at both ends.
      const k = i / total, x = k < 0.5 ? k * 2 : (1 - k) * 2, u = x * x * (3 - 2 * x);
      f = k < 0.5 ? n.f0 + (n.peak - n.f0) * u : n.f1 + (n.peak - n.f1) * u;
    } else {
      f = fg;
      fg *= glide;
    }
    if (trillW) f *= 1 + depth * Math.sin(trillW * i);
    ph += f / R;
    if (ph >= 1) ph -= 1;
    const w = TAU * ph, s1 = Math.sin(w);
    let v = s1;
    if (harm > 0) {
      // sin(k·w) by recurrence from sin(w) and cos(w).
      const c2 = 2 * Math.cos(w), s2 = c2 * s1, s3 = c2 * s2 - s1, s4 = c2 * s3 - s2, s5 = c2 * s4 - s3;
      v = s1 * (1 - harm * 0.4) + harm * (0.55 * s2 + 0.4 * s3 + 0.25 * s4 + 0.15 * s5);
    }
    if (noise > 0) {
      rasp += (rng.next() * 2 - 1 - rasp) * 0.5;
      v += noise * rasp * 3 * Math.abs(s1);
    }
    let e = 1;
    if (i < aN) e = 0.5 - 0.5 * Math.cos((Math.PI * i) / aN);
    else if (i > total - rN) e = 0.5 - 0.5 * Math.cos((Math.PI * Math.max(0, total - i)) / rN);
    if (tremW) e *= 0.65 + 0.35 * Math.sin(tremW * i);
    d[i0 + i] += v * e * vol;
  }
}

/** A thrush: a short motif sung two or three times over, then another. */
function thrush(r: RNG): Note[] {
  const out: Note[] = [];
  let t = 0.02;
  const motifs = r.int(1, 2);
  for (let m = 0; m < motifs; m++) {
    const motif: (Omit<Note, 't'> & { gap: number })[] = [];
    for (let k = r.int(1, 3); k > 0; k--) {
      const f = r.range(1700, 3400), shape = r.next();
      motif.push({
        dur: r.range(0.06, 0.18), f0: f, gap: r.range(0.03, 0.08), vol: r.range(0.7, 1),
        f1: shape < 0.4 ? f * r.range(1.15, 1.45) : shape < 0.7 ? f * r.range(0.7, 0.9) : f,
        peak: shape >= 0.85 ? f * 1.3 : undefined,
      });
    }
    for (let rep = r.int(2, 3); rep > 0; rep--) {
      for (const n of motif) { out.push({ ...n, t }); t += n.dur + n.gap; }
      t += r.range(0.05, 0.11);
    }
    t += 0.12;
  }
  return out;
}

/** A finch: an accelerating, falling trill, a faster second trill and a flourish. */
function finch(r: RNG): Note[] {
  const out: Note[] = [];
  let t = 0.02, gap = 0.13;
  const top = r.range(3500, 4200);
  for (let k = 0, n = r.int(4, 7); k < n; k++) {
    const f = top * (1 - k * 0.035);
    out.push({ t, dur: 0.045, f0: f * 1.1, f1: f * 0.9, vol: 0.8 });
    t += gap;
    gap *= 0.9;
  }
  const low = top * r.range(0.74, 0.82);
  for (let k = 0, n = r.int(3, 6); k < n; k++) { out.push({ t, dur: 0.035, f0: low * 1.15, f1: low * 0.85, vol: 0.9 }); t += 0.07; }
  out.push({ t: t + 0.02, dur: 0.16, f0: 2600, peak: r.range(4100, 4800), f1: 2400, vol: 1 });
  return out;
}

/** A warbler: a soft cascade of slurred notes, falling as it goes. */
function warbler(r: RNG): Note[] {
  const out: Note[] = [];
  let t = 0.02, f = r.range(4100, 4700);
  const n = r.int(9, 14);
  for (let k = 0; k < n; k++) {
    out.push({ t, dur: r.range(0.05, 0.08), f0: f * 0.9, f1: f * 1.06, vol: 0.6 + 0.4 * (1 - k / n) });
    t += r.range(0.08, 0.105);
    f *= r.range(0.962, 0.985);
  }
  return out;
}

/** A tit: "tea-cher, tea-cher, tea-cher". */
function tit(r: RNG): Note[] {
  const out: Note[] = [];
  const hi = r.range(4000, 4800), lo = hi * r.range(0.66, 0.78);
  let t = 0.02;
  for (let k = r.int(3, 5); k > 0; k--) {
    out.push({ t, dur: 0.11, f0: hi * 1.02, f1: hi * 0.97, vol: 0.9 });
    t += 0.14;
    out.push({ t, dur: 0.09, f0: lo, f1: lo * 0.97, vol: 0.75 });
    t += 0.17;
  }
  return out;
}

/** A wood pigeon: a soft, breathy "coo-COO-coo, coo-coo". */
function dove(r: RNG): Note[] {
  const f = r.range(400, 500);
  const out: Note[] = [];
  let t = 0.02;
  for (const [dur, vol, after] of [[0.28, 0.8, 0.14], [0.5, 1, 0.14], [0.28, 0.8, 0.38], [0.26, 0.7, 0.14], [0.26, 0.7, 0]] as const) {
    out.push({ t, dur, f0: f * 1.03, f1: f * 0.95, vol, harm: 0.15, noise: 0.03, a: 0.06, r: 0.08 });
    t += dur + after;
  }
  return out;
}

/** A woodpecker drumming on a hollow trunk, slowing as it goes. */
function woodpecker(r: RNG): Note[] {
  const out: Note[] = [];
  const f = r.range(600, 820);
  let t = 0.02;
  const n = r.int(12, 19);
  for (let k = 0; k < n; k++) {
    out.push({ t, dur: 0.024, f0: f, f1: f * 0.75, harm: 0.4, noise: 0.7, a: 0.001, r: 0.016, vol: 1 - (k / n) * 0.45 });
    t += 1 / (19 - (5 * k) / n);
  }
  return out;
}

/** A crow: one to four hoarse caws. */
function crow(r: RNG): Note[] {
  const out: Note[] = [];
  const f = r.range(400, 540);
  let t = 0.02;
  for (let k = r.int(1, 4); k > 0; k--) {
    const dur = r.range(0.24, 0.36);
    out.push({ t, dur, f0: f * 1.05, f1: f * 0.9, harm: 1, noise: 0.35, a: 0.02, r: 0.06 });
    t += dur + r.range(0.22, 0.42);
  }
  return out;
}

/** A gull: "kee-ow" calls, sometimes a laughing run. */
function gull(r: RNG): Note[] {
  const out: Note[] = [];
  let t = 0.02;
  for (let k = r.int(1, 3); k > 0; k--) {
    out.push({ t, dur: 0.32, f0: 900, peak: r.range(1450, 1700), f1: 700, harm: 0.7, noise: 0.08, a: 0.02, r: 0.08 });
    t += r.range(0.45, 0.65);
  }
  if (r.chance(0.35)) {
    for (let k = r.int(5, 8); k > 0; k--) { out.push({ t, dur: 0.12, f0: 1150, f1: 950, harm: 0.7, vol: 0.8 }); t += 0.17; }
  }
  return out;
}

/** A buzzard's long, falling mew high overhead. */
function raptor(r: RNG): Note[] {
  return [{ t: 0.02, dur: r.range(0.9, 1.3), f0: r.range(2200, 2600), f1: r.range(1250, 1450), harm: 0.25, noise: 0.05, trill: 6, depth: 0.012, a: 0.08, r: 0.25 }];
}

/** A skylark: a rapid, rambling warble, high and far off. */
function lark(r: RNG): Note[] {
  const out: Note[] = [];
  const len = r.range(2.5, 5);
  let t = 0.02;
  while (t < len) {
    const f = r.range(2600, 5200), dur = r.range(0.025, 0.085);
    out.push({ t, dur, f0: f, f1: f * r.range(0.8, 1.3), trill: r.chance(0.3) ? 40 : 0, depth: 0.05, vol: r.range(0.5, 1) });
    t += dur + r.range(0.01, 0.04);
  }
  return out;
}

/** A tawny owl: "hooo… hu, hu-hooooo". */
function owl(r: RNG): Note[] {
  const f = r.range(500, 600);
  const t2 = 0.6 + r.range(1.4, 2.4);
  return [
    { t: 0.02, dur: 0.55, f0: f * 0.96, peak: f * 1.04, f1: f * 0.92, harm: 0.08, a: 0.06, r: 0.15 },
    { t: t2, dur: 0.1, f0: f * 0.9, f1: f * 0.95, vol: 0.5, a: 0.02, r: 0.04 },
    { t: t2 + 0.25, dur: 0.9, f0: f * 0.98, f1: f * 0.9, trem: 14, a: 0.05, r: 0.3, vol: 0.95 },
  ];
}

const PHRASES: Record<Species, (r: RNG) => Note[]> = { thrush, finch, warbler, tit, dove, woodpecker, crow, gull, raptor, lark, owl };

/** A rendered phrase: samples at `rate`. */
export interface Phrase {
  d: Float32Array;
  rate: number;
}

/**
 * One phrase of a bird's song (peak 0.5). The same species, seed and variant
 * always give the same phrase: an individual bird has its own two songs, and
 * another bird of its kind sings them a little differently.
 */
export function synthSong(species: Species, seed: number, variant = 0): Phrase {
  const r = new RNG((seed ^ Math.imul(variant + 1, 0x9e3779b1)) >>> 0);
  const notes = PHRASES[species](r);
  let end = 0;
  for (const n of notes) end = Math.max(end, n.t + n.dur);
  const d = new Float32Array(Math.ceil((end + 0.1) * BIRD_RATE));
  for (const n of notes) addNote(d, n, r);
  let peak = 0;
  for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
  if (peak > 0) for (let i = 0; i < d.length; i++) d[i] *= 0.5 / peak;
  return { d, rate: BIRD_RATE };
}
