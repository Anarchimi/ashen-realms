import { describe, expect, it } from 'vitest';
import { generateMacroSync } from '../src/world/macro';
import { generateTiles } from '../src/world/worldgen';
import { TileMap } from '../src/world/tilemap';
import { WorldIndex } from '../src/world/structures';
import { GROUND_BY_ID, OBJ_BY_ID } from '../src/world/defs';

function build(seed: string, size: number): { map: TileMap; index: WorldIndex; ms: number } {
  const t0 = performance.now();
  const macro = generateMacroSync({ seed, size });
  const it = generateTiles(macro);
  for (;;) {
    const r = it.next();
    if (r.done) return { ...r.value, ms: performance.now() - t0 };
  }
}

function hashMap(map: TileMap): number {
  let h = 2166136261;
  for (let i = 0; i < map.ground.length; i += 7) {
    h = Math.imul(h ^ map.ground[i], 16777619);
    h = Math.imul(h ^ map.obj[i], 16777619);
    h = Math.imul(h ^ map.wall[i], 16777619);
  }
  return h >>> 0;
}

describe('tile world generation', () => {
  it('is deterministic', () => {
    const a = build('tiles-det', 512);
    const b = build('tiles-det', 512);
    expect(hashMap(a.map)).toBe(hashMap(b.map));
  });

  it('builds a full-size world in reasonable time with a walkable, connected start', () => {
    const { map, index, ms } = build('ashen', 1536);
    console.log('full world ms', ms.toFixed(0), 'roofs', map.roofs.length, 'settlement markers', index.settlements.reduce((s, i) => s + i.markers.length, 0));
    const macro = generateMacroSync({ seed: 'ashen', size: 1536 });
    const sx = macro.start.x, sy = macro.start.y;
    expect(map.isPassable(sx, sy)).toBe(true);
    // Flood fill from start; every settlement hearth area should be reachable.
    const seen = new Uint8Array(map.w * map.h);
    const q = new Int32Array(map.w * map.h);
    let h = 0, t = 0;
    q[t++] = sy * map.w + sx;
    seen[sy * map.w + sx] = 1;
    while (h < t) {
      const c = q[h++];
      const x = c % map.w, y = (c / map.w) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (!map.inBounds(nx, ny)) continue;
        const j = ny * map.w + nx;
        if (seen[j]) continue;
        const o = map.obj[j];
        const solidObj = o !== 0 && OBJ_BY_ID[o].solid === 99 && OBJ_BY_ID[o].kind !== 'door';
        if (map.wall[j] || !GROUND_BY_ID[map.ground[j]].walk || solidObj) continue;
        seen[j] = 1;
        q[t++] = j;
      }
    }
    let reachable = 0;
    for (const s of macro.settlements) {
      let ok = false;
      for (let dy = -4; dy <= 4 && !ok; dy++) for (let dx = -4; dx <= 4; dx++) if (seen[(s.y + 3 + dy) * map.w + s.x + dx]) { ok = true; break; }
      if (ok) reachable++;
      else console.log('unreachable settlement', s.name, s.kind);
    }
    let poiReach = 0;
    for (const p of macro.pois) {
      let ok = false;
      for (let dy = -3; dy <= 3 && !ok; dy++) for (let dx = -3; dx <= 3; dx++) {
        const x = p.x + dx, y = p.y + dy;
        if (map.inBounds(x, y) && seen[y * map.w + x]) { ok = true; break; }
      }
      if (ok) poiReach++;
    }
    console.log('settlements reachable', reachable, '/', macro.settlements.length, 'pois reachable', poiReach, '/', macro.pois.length, 'walkable reached', t);
    expect(reachable).toBe(macro.settlements.length);
    expect(poiReach / macro.pois.length).toBeGreaterThan(0.95);
  }, 60000);
});
