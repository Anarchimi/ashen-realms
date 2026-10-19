import { describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { BirdConditions, Birdsong, HUSH_SECONDS, MAX_SINGERS, SPECIES, Song, arrivalRates, songHour, synthSong } from '../src/audio/birds';

/**
 * Birdsong's schedule and voices (audio/birds.ts). The old ambience looped
 * seven chirping phrases every four seconds (105 a minute), all day, in four
 * kinds of land. Whether it sounds right can only be judged by ear.
 */
const forest = (hour: number, more: Partial<BirdConditions> = {}): BirdConditions => ({ hour, land: 'forest', weather: 'clear', intensity: 0, inside: false, hush: false, ...more });

/** Every phrase sung over `seconds` (a fixed hour), with its time. */
function listen(c: BirdConditions, seconds: number, seed = 1): { t: number; s: Song }[] {
  const b = new Birdsong(new RNG(seed));
  const out: { t: number; s: Song }[] = [];
  const dt = 1 / 30;
  for (let i = 0; i < seconds / dt; i++) for (const s of b.update(dt, c)) out.push({ t: i * dt, s });
  return out;
}

describe('birdsong', () => {
  it('a dawn chorus, a quieter midday and no songbirds at night; far fewer phrases than the old loop', () => {
    const hour = 3600;
    const dawn = listen(forest(6.5), hour).length / 60;
    const noon = listen(forest(12.5), hour).length / 60;
    const night = listen(forest(1), hour);
    // Phrases a minute.
    expect(dawn).toBeGreaterThan(6);
    expect(dawn).toBeLessThan(20);
    expect(noon).toBeGreaterThan(1);
    expect(noon).toBeLessThan(dawn / 2);
    // At night only owls call, a few times an hour.
    expect(night.every((p) => p.s.species === 'owl')).toBe(true);
    expect(night.length).toBeGreaterThan(0);
    expect(night.length).toBeLessThan(60);
  });

  it('each bird pauses between phrases, and only a few sing at once', () => {
    const b = new Birdsong(new RNG(7));
    const last = new Map<number, number>();
    let shortest = Infinity;
    for (let i = 0; i < 3600 * 30; i++) {
      const t = i / 30;
      for (const s of b.update(1 / 30, forest(6.5))) {
        const prev = last.get(s.seed);
        if (prev !== undefined) shortest = Math.min(shortest, t - prev);
        last.set(s.seed, t);
      }
      expect(b.singing).toBeLessThanOrEqual(MAX_SINGERS);
    }
    expect(shortest).toBeGreaterThanOrEqual(3.5 - 1 / 30);
    // Many different birds over an hour, not one repeating.
    expect(last.size).toBeGreaterThan(30);
  });

  it('rain, storms, underground, and the barren lands are silent', () => {
    expect(listen(forest(7, { weather: 'rain', intensity: 0.7 }), 600)).toEqual([]);
    expect(listen(forest(7, { weather: 'storm', intensity: 0.5 }), 600)).toEqual([]);
    expect(listen(forest(7, { inside: true }), 600)).toEqual([]);
    for (const land of ['barrens', 'volcanic', 'gloam']) expect(listen(forest(7, { land }), 600)).toEqual([]);
    // A drizzle lets a few through; fog dampens.
    const clear = listen(forest(7), 1800).length;
    expect(listen(forest(7, { weather: 'rain', intensity: 0.2 }), 1800).length).toBeLessThan(clear / 2);
    expect(listen(forest(7, { weather: 'fog', intensity: 0.8 }), 1800).length).toBeLessThan(clear);
  });

  it('each land has its own birds', () => {
    const kinds = (land: string, hour = 7) => new Set(listen(forest(hour, { land }), 3600).map((p) => p.s.species));
    expect([...kinds('coast')].every((s) => s === 'gull' || s === 'crow' || s === 'lark')).toBe(true);
    expect(kinds('coast').has('gull')).toBe(true);
    expect(kinds('moor').has('thrush')).toBe(false);
    expect(kinds('forest').size).toBeGreaterThan(4);
    expect(Object.keys(arrivalRates(forest(7, { land: 'tundra' })))).toEqual(['crow']);
  });

  it('a fight hushes the birds for a while', () => {
    const b = new Birdsong(new RNG(3));
    for (let i = 0; i < 30 * 120; i++) b.update(1 / 30, forest(7));
    expect(b.update(1 / 30, forest(7, { hush: true }))).toEqual([]);
    expect(b.singing).toBe(0);
    let first = -1;
    for (let i = 0; i < 30 * 300 && first < 0; i++) if (b.update(1 / 30, forest(7)).length) first = i / 30;
    expect(first).toBeGreaterThanOrEqual(HUSH_SECONDS - 0.1);
  });

  it('dawn is the keenest hour', () => {
    expect(songHour(6.5)).toBe(1);
    expect(songHour(12)).toBeLessThan(0.5);
    expect(songHour(23)).toBe(0);
    expect(songHour(2)).toBe(0);
  });

  it('every voice renders a clean phrase, and each bird sings its own', () => {
    for (const sp of SPECIES) {
      const a = synthSong(sp, 11), b = synthSong(sp, 12), again = synthSong(sp, 11);
      let peak = 0, bad = 0;
      for (const v of a.d) { if (!Number.isFinite(v)) bad++; peak = Math.max(peak, Math.abs(v)); }
      expect(bad).toBe(0);
      expect(peak).toBeCloseTo(0.5, 5);
      expect(a.d.length / a.rate).toBeGreaterThan(0.3);
      expect(a.d.length / a.rate).toBeLessThan(6);
      // Starts and ends in silence (no clicks).
      expect(Math.abs(a.d[0])).toBeLessThan(0.01);
      expect(Math.abs(a.d[a.d.length - 1])).toBeLessThan(0.01);
      expect(Array.from(again.d)).toEqual(Array.from(a.d));
      expect(a.d.length !== b.d.length || a.d.some((v, i) => v !== b.d[i])).toBe(true);
    }
  });
});
