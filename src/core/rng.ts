/**
 * Deterministic random number generation. Everything that must be reproducible
 * from a world seed (terrain, POIs, dungeon layouts, item rolls in tests) uses
 * these generators — never Math.random().
 */

/** 32-bit string hash (cyrb53 folded to 32 bits). */
export function hashString(str: string, seed = 0): number {
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h1 ^ h2) >>> 0;
}

/** Integer coordinate hash (Squirrel-style). Returns uint32. */
export function hash2(x: number, y: number, seed: number): number {
  let h = (Math.imul(x | 0, 0x1b873593) ^ Math.imul(y | 0, 0x19660d) ^ Math.imul(seed | 0, 0x68e31da4)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}
export function hash3(x: number, y: number, z: number, seed: number): number {
  return hash2(hash2(x, y, seed), z, seed ^ 0x5bd1e995);
}
/** Hash to float in [0,1). */
export function hash2f(x: number, y: number, seed: number): number {
  return hash2(x, y, seed) / 4294967296;
}
export function hashCombine(a: number, b: number): number {
  return hash2(a, b, 0x9e3779b9);
}

function splitmix32(a: number): () => number {
  return () => {
    a |= 0;
    a = (a + 0x9e3779b9) | 0;
    let t = a ^ (a >>> 16);
    t = Math.imul(t, 0x21f0aaad);
    t = t ^ (t >>> 15);
    t = Math.imul(t, 0x735a2d97);
    return (t ^ (t >>> 15)) >>> 0;
  };
}

/** sfc32 generator with serialisable state. */
export class RNG {
  private a: number;
  private b: number;
  private c: number;
  private d: number;

  constructor(seed: number | string = 1) {
    const s = typeof seed === 'string' ? hashString(seed) : seed >>> 0;
    const sm = splitmix32(s);
    this.a = sm();
    this.b = sm();
    this.c = sm();
    this.d = sm();
    for (let i = 0; i < 12; i++) this.nextU32();
  }

  static fromState(state: [number, number, number, number]): RNG {
    const r = new RNG(0);
    [r.a, r.b, r.c, r.d] = state;
    return r;
  }

  get state(): [number, number, number, number] {
    return [this.a, this.b, this.c, this.d];
  }

  nextU32(): number {
    this.a >>>= 0; this.b >>>= 0; this.c >>>= 0; this.d >>>= 0;
    let t = (this.a + this.b) | 0;
    this.a = this.b ^ (this.b >>> 9);
    this.b = (this.c + (this.c << 3)) | 0;
    this.c = (this.c << 21) | (this.c >>> 11);
    this.d = (this.d + 1) | 0;
    t = (t + this.d) | 0;
    this.c = (this.c + t) | 0;
    return t >>> 0;
  }

  /** Float in [0, 1). */
  next(): number {
    return this.nextU32() / 4294967296;
  }
  /** Float in [lo, hi). */
  range(lo: number, hi: number): number {
    return lo + (hi - lo) * this.next();
  }
  /** Integer in [lo, hi] inclusive. */
  int(lo: number, hi: number): number {
    return lo + Math.floor(this.next() * (hi - lo + 1));
  }
  chance(p: number): boolean {
    return this.next() < p;
  }
  pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.next() * arr.length)];
  }
  /** Weighted pick. `weight` may return 0 to exclude an item. */
  weighted<T>(arr: readonly T[], weight: (t: T) => number): T | undefined {
    let total = 0;
    for (const t of arr) total += Math.max(0, weight(t));
    if (total <= 0) return undefined;
    let r = this.next() * total;
    for (const t of arr) {
      r -= Math.max(0, weight(t));
      if (r < 0) return t;
    }
    return arr[arr.length - 1];
  }
  shuffle<T>(arr: T[]): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }
  /** Approximately normal, mean 0, sd 1. */
  gaussian(): number {
    let u = 0, v = 0;
    while (u === 0) u = this.next();
    while (v === 0) v = this.next();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }
  /** Independent child stream derived from this one plus a salt. */
  fork(salt: number | string = 0): RNG {
    const s = typeof salt === 'string' ? hashString(salt) : salt;
    return new RNG(hash2(this.nextU32(), s, 0x2545f491));
  }
  sign(): number {
    return this.next() < 0.5 ? -1 : 1;
  }
}

/** Runtime RNG for non-deterministic gameplay rolls (still seedable for tests). */
export let gameRng = new RNG(Date.now() >>> 0);
export function setGameRng(r: RNG): void {
  gameRng = r;
}
