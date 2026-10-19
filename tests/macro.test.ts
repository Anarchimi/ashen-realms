import { describe, expect, it } from 'vitest';
import { generateMacroSync } from '../src/world/macro';
import { BIOME_BY_ID } from '../src/data/biomes';

describe('macro world generation', () => {
  it('is deterministic for a seed', () => {
    const a = generateMacroSync({ seed: 'determinism', size: 768 });
    const b = generateMacroSync({ seed: 'determinism', size: 768 });
    expect(a.regions.length).toBe(b.regions.length);
    expect(a.settlements.map((s) => [s.x, s.y, s.name])).toEqual(b.settlements.map((s) => [s.x, s.y, s.name]));
    expect(a.pois.map((p) => [p.kind, p.x, p.y])).toEqual(b.pois.map((p) => [p.kind, p.x, p.y]));
    let diff = 0;
    for (let i = 0; i < a.elev.length; i++) if (a.elev[i] !== b.elev[i]) diff++;
    expect(diff).toBe(0);
  });

  it('produces a coherent world', () => {
    const t0 = performance.now();
    const m = generateMacroSync({ seed: 'ashen', size: 1536 });
    const ms = performance.now() - t0;
    const biomeCounts: Record<string, number> = {};
    for (const r of m.regions) biomeCounts[BIOME_BY_ID[r.biome].key] = (biomeCounts[BIOME_BY_ID[r.biome].key] ?? 0) + 1;
    const poiCounts: Record<string, number> = {};
    for (const p of m.pois) poiCounts[p.kind] = (poiCounts[p.kind] ?? 0) + 1;
    console.log('macro ms', ms.toFixed(0), 'regions', m.regions.length, 'settlements', m.settlements.length, 'roads', m.roads.length, 'rivers', m.rivers.length, 'pois', m.pois.length);
    console.log(biomeCounts);
    console.log(poiCounts);
    console.log(m.settlements.map((s) => `${s.name}(${s.kind},d${m.regions[s.regionId].danger})`).join(', '));
    expect(m.regions.length).toBeGreaterThan(15);
    expect(m.settlements.some((s) => s.isStart)).toBe(true);
    expect(m.pois.some((p) => p.kind === 'watchtower_vey')).toBe(true);
    expect(m.pois.filter((p) => p.kind === 'reliquary').length).toBe(4);
    expect(m.pois.some((p) => p.kind === 'solmara')).toBe(true);
    expect(m.regions[m.start.regionId].danger).toBe(1);
  });

  it('every seed builds a world with the whole main quest, small worlds included', () => {
    // Small worlds whose regions never got deep enough once crashed placing the Observatory.
    const seeds = ['explore-map', 'a', 'b', 'c', 'hollow', 'sun', 'ember', 'night', 'pass3', 'small-1', 'small-2', 'small-3'];
    for (const seed of seeds) {
      for (const size of [512, 1024]) {
        const m = generateMacroSync({ seed, size });
        const kinds = m.pois.map((p) => p.kind);
        expect(kinds, `${seed}@${size}`).toContain('watchtower_vey');
        expect(kinds.filter((k) => k === 'reliquary').length, `${seed}@${size}`).toBe(4);
        expect(kinds, `${seed}@${size}`).toContain('observatory');
        expect(kinds, `${seed}@${size}`).toContain('solmara');
      }
    }
  }, 120000);
});
