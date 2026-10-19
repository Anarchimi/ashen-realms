import { Simplex } from '../core/noise';
import { hash2 } from '../core/rng';
import { B, BIOME_BY_ID, BiomeDef } from '../data/biomes';
import { G, GROUND_BY_ID, O, OBJ_BY_ID, W } from './defs';
import { MOUNT_T, MRES, WorldMacro } from './macro';
import { F_BRIDGE, F_RIVER, F_ROAD, TileMap } from './tilemap';
import { stampWorldStructures, WorldIndex } from './structures';

/** Tile-level overworld generation from the macro plan. */

const FEAT_DEEP = 1, FEAT_SHALLOW = 2, FEAT_ROAD = 3, FEAT_BRIDGE = 4;

interface PreparedBiome {
  def: BiomeDef;
  trees: { id: number; w: number }[];
  treeTotal: number;
  objs: { id: number; density: number; on: number[] | null; clump: number }[];
  herbs: { id: number; w: number }[];
  herbTotal: number;
  ores: { id: number; w: number }[];
  oreTotal: number;
}

function prepBiome(def: BiomeDef): PreparedBiome {
  const trees = def.trees.map((t) => ({ id: O[t.obj], w: t.w }));
  const herbs = def.herbs.map((t) => ({ id: O[t.obj], w: t.w }));
  const ores = def.ores.map((t) => ({ id: O[t.obj], w: t.w }));
  return {
    def,
    trees, treeTotal: trees.reduce((s, t) => s + t.w, 0),
    objs: def.objects.map((o) => ({ id: O[o.obj], density: o.density, on: o.on ?? null, clump: o.clump ?? 0 })),
    herbs, herbTotal: herbs.reduce((s, t) => s + t.w, 0),
    ores, oreTotal: ores.reduce((s, t) => s + t.w, 0),
  };
}

function pickWeighted(list: { id: number; w: number }[], total: number, r: number): number {
  let x = r * total;
  for (const e of list) {
    x -= e.w;
    if (x < 0) return e.id;
  }
  return list.length ? list[list.length - 1].id : 0;
}

function bil(a: Float32Array, n: number, fx: number, fy: number): number {
  let x0 = Math.floor(fx), y0 = Math.floor(fy);
  let tx = fx - x0, ty = fy - y0;
  if (x0 < 0) { x0 = 0; tx = 0; }
  if (y0 < 0) { y0 = 0; ty = 0; }
  const x1 = x0 + 1 < n ? x0 + 1 : x0, y1 = y0 + 1 < n ? y0 + 1 : y0;
  const a00 = a[y0 * n + x0], a10 = a[y0 * n + x1], a01 = a[y1 * n + x0], a11 = a[y1 * n + x1];
  return a00 + (a10 - a00) * tx + (a01 - a00) * ty + (a00 - a10 - a01 + a11) * tx * ty;
}

const TREE_GROUND = new Set<number>([G.Grass, G.Moss, G.Dirt, G.Snow, G.Ash, G.Mud, G.DryGrass, G.Heather, G.GloamSoil,
  G.Tundra, G.Thornfloor, G.Sand, G.Stone, G.Gravel, G.Saltflat, G.BlackSand]);
const DECOR_GROUND = new Set<number>([...TREE_GROUND, G.Basalt, G.Cobble, G.Bog, G.Shallows]);

export function rasterizeFeatures(m: WorldMacro, noise: Simplex): Uint8Array {
  const size = m.size;
  const feat = new Uint8Array(size * size);
  const stampDisc = (cx: number, cy: number, r: number, f: (i: number, d: number) => void) => {
    const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(size - 1, Math.ceil(cx + r));
    const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(size - 1, Math.ceil(cy + r));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        if (d <= r) f(y * size + x, d);
      }
    }
  };
  // Rivers.
  for (let ri = 0; ri < m.rivers.length; ri++) {
    const rv = m.rivers[ri];
    let s = 0;
    for (let i = 0; i + 3 < rv.pts.length; i += 2) {
      const ax = rv.pts[i], ay = rv.pts[i + 1], bx = rv.pts[i + 2], by = rv.pts[i + 3];
      const segLen = Math.hypot(bx - ax, by - ay);
      const steps = Math.max(1, Math.ceil(segLen / 0.5));
      const nx = -(by - ay) / (segLen || 1), ny = (bx - ax) / (segLen || 1);
      const w0 = rv.widths[i / 2], w1 = rv.widths[i / 2 + 1];
      for (let k = 0; k < steps; k++) {
        const t = k / steps;
        const arc = s + segLen * t;
        const wob = noise.noise(arc / 22 + ri * 7.7, ri * 3.1) * 1.8;
        const px = ax + (bx - ax) * t + nx * wob, py = ay + (by - ay) * t + ny * wob;
        const w = (w0 + (w1 - w0) * t) * (1 + 0.18 * noise.noise(arc / 9, ri));
        const ford = (arc % 46) < 4.5 && w > 1.2;
        stampDisc(px, py, w + 0.35, (idx, d) => {
          if (!ford && d < w - 0.75) feat[idx] = FEAT_DEEP;
          else if (feat[idx] !== FEAT_DEEP) feat[idx] = FEAT_SHALLOW;
        });
      }
      s += segLen;
    }
  }
  // Roads (bridges where they cross water).
  for (let ri = 0; ri < m.roads.length; ri++) {
    const rd = m.roads[ri];
    let s = 0;
    for (let i = 0; i + 3 < rd.pts.length; i += 2) {
      const ax = rd.pts[i], ay = rd.pts[i + 1], bx = rd.pts[i + 2], by = rd.pts[i + 3];
      const segLen = Math.hypot(bx - ax, by - ay);
      const steps = Math.max(1, Math.ceil(segLen / 0.5));
      for (let k = 0; k < steps; k++) {
        const t = k / steps;
        const arc = s + segLen * t;
        const px = ax + (bx - ax) * t, py = ay + (by - ay) * t;
        const w = 1.15 + 0.25 * noise.noise(arc / 12 + ri * 5.3, 50);
        stampDisc(px, py, w, (idx) => {
          const f = feat[idx];
          if (f === FEAT_DEEP || f === FEAT_SHALLOW || f === FEAT_BRIDGE) feat[idx] = FEAT_BRIDGE;
          else feat[idx] = FEAT_ROAD;
        });
      }
      s += segLen;
    }
  }
  // Bridges need to span the whole deep channel: extend bridge tiles along water.
  return feat;
}

export function* generateTiles(m: WorldMacro): Generator<string, { map: TileMap; index: WorldIndex }> {
  const size = m.size, n = m.n;
  const map = new TileMap(size, size);
  map.region = new Uint8Array(size * size);
  const seed = m.seedNum;
  const sA = new Simplex(seed ^ 0xa11ce);
  const sB = new Simplex(seed ^ 0xb0b);
  const sC = new Simplex(seed ^ 0xc0ffee);
  const sD = new Simplex(seed ^ 0xd00d);
  const sP = new Simplex(seed ^ 0x9a7c4);
  const sF = new Simplex(seed ^ 0xf0e57);
  const lakeF = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) lakeF[i] = m.land[i] === 2 ? 1 : 0;
  const prepared: PreparedBiome[] = [];
  for (const b of BIOME_BY_ID) if (b) prepared[b.id] = prepBiome(b);
  const regionBiome = m.regions.map((r) => r.biome);
  const feat = rasterizeFeatures(m, sA);
  yield 'Shaping the land';
  const settlementsNear = m.settlements.map((s) => ({ x: s.x, y: s.y, r2: (s.radius + 12) * (s.radius + 12) }));

  for (let y = 0; y < size; y++) {
    if (y % 256 === 0 && y > 0) yield `Shaping the land (${Math.round((y / size) * 100)}%)`;
    const fy = y / MRES - 0.5;
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const fx = x / MRES - 0.5;
      let e = bil(m.elev, n, fx, fy) + 0.035 * sA.fbm(x / 28, y / 28, 3);
      // Region lookup with tile-scale warp for organic borders.
      const rx = Math.min(size - 1, Math.max(0, x + 5 * sD.noise(x / 22, y / 22)));
      const ry = Math.min(size - 1, Math.max(0, y + 5 * sD.noise(x / 22 + 30, y / 22 + 30)));
      let r = m.region[Math.floor(ry / MRES) * n + Math.floor(rx / MRES)];
      if (r < 0) r = m.region[Math.floor(y / MRES) * n + Math.floor(x / MRES)];
      if (r < 0) {
        const cx = Math.floor(x / MRES), cy = Math.floor(y / MRES);
        for (let k = 1; k < 4 && r < 0; k++) {
          for (let dy = -k; dy <= k && r < 0; dy++) for (let dx = -k; dx <= k; dx++) {
            const ax = cx + dx, ay = cy + dy;
            if (ax < 0 || ay < 0 || ax >= n || ay >= n) continue;
            const rr = m.region[ay * n + ax];
            if (rr >= 0) { r = rr; break; }
          }
        }
      }
      if (r < 0) r = 0;
      map.region[i] = r;
      const pb = prepared[regionBiome[r]];
      const bd = pb.def;
      const f = feat[i];
      let g: number = bd.ground;
      let wall = 0;

      if (e < 0 && f !== FEAT_BRIDGE && f !== FEAT_ROAD) {
        g = e < -0.045 ? G.DeepWater : G.Shallows;
        if (bd.id === B.Frostmarch && e > -0.09) g = G.Ice;
        map.ground[i] = g;
        continue;
      }
      const lakeV = bil(lakeF, n, fx, fy) + 0.22 * sC.noise(x / 9, y / 9);
      let mt = bil(m.mount, n, fx, fy) + 0.13 * sB.noise(x / 10, y / 10) + 0.05 * sB.noise(x / 3.7, y / 3.7);
      if (f === FEAT_ROAD || f === FEAT_BRIDGE) mt = Math.min(mt, 0.2);

      if (f === FEAT_BRIDGE) {
        g = G.Bridge;
        map.flags[i] |= F_BRIDGE | F_ROAD;
      } else if (f === FEAT_ROAD) {
        g = bd.roadGround;
        for (const s of settlementsNear) {
          const dx = x - s.x, dy = y - s.y;
          if (dx * dx + dy * dy < s.r2) { g = G.Cobble; break; }
        }
        map.flags[i] |= F_ROAD;
      } else if (lakeV > 0.5) {
        g = lakeV > 0.66 ? G.Water : G.Shallows;
        if (bd.id === B.Frostmarch) g = G.Ice;
        if (bd.id === B.Gloamreach) g = G.Sludge;
        if (bd.id === B.Fen && g === G.Water) g = G.Bog;
      } else if (f === FEAT_DEEP || f === FEAT_SHALLOW) {
        map.flags[i] |= F_RIVER;
        if (bd.id === B.Frostmarch) g = G.Ice;
        else if (bd.id === B.Cinderreach) g = f === FEAT_DEEP ? G.Lava : G.Basalt;
        else if (bd.id === B.Gloamreach) g = G.Sludge;
        else g = f === FEAT_DEEP ? G.Water : G.Shallows;
      } else if (mt > MOUNT_T) {
        wall = bd.wallRock === W.Hedge ? W.Rock : bd.wallRock;
        if (wall === W.Rock && (bd.id === B.Frostmarch || e > 0.78)) wall = W.Snowrock;
        g = bd.id === B.Cinderreach ? G.Basalt : bd.id === B.Frostmarch ? G.Snow : G.Stone;
      } else if (e < 0.022) {
        g = bd.beach;
      } else {
        for (let k = 0; k < bd.patches.length; k++) {
          const p = bd.patches[k];
          const v = (sP.noise(x / p.scale + k * 13.7, y / p.scale - k * 7.3) + 1) * 0.5;
          if (v >= p.lo && v <= (p.hi ?? 1)) { g = p.g; break; }
        }
        if (mt > 0.4 && g !== G.Lava) g = bd.id === B.Frostmarch ? G.Snow : (hash2(x, y, seed) & 3) === 0 ? G.Gravel : G.Stone;
        if (e > 0.82 && bd.id !== B.Cinderreach && bd.id !== B.Gloamreach) g = G.Snow;
      }
      if (bd.id === B.Gloamreach && g === G.Lava) g = G.Sludge;
      map.ground[i] = g;
      map.wall[i] = wall;
      if (wall || f) continue;

      // ---------------------------------------------------------- objects
      const gdef = GROUND_BY_ID[g];
      if (!gdef.walk && g !== G.Water) continue;
      const h1 = hash2(x, y, seed) / 4294967296;
      const h2 = hash2(x, y, seed ^ 0x5f3759df) / 4294967296;
      const h3 = hash2(x, y, seed ^ 0x2545f491) / 4294967296;
      const vbits = hash2(x, y, seed ^ 0x1234567) & 0xff;
      // Keep road shoulders clear of tall objects.
      const nearRoad = (x > 0 && feat[i - 1] >= FEAT_ROAD) || (x < size - 1 && feat[i + 1] >= FEAT_ROAD) ||
        (y > 0 && feat[i - size] >= FEAT_ROAD) || (y < size - 1 && feat[i + size] >= FEAT_ROAD);
      let placed = 0;
      if (TREE_GROUND.has(g) && !nearRoad && pb.treeTotal > 0 && e >= 0.022) {
        const fn = sF.noise(x / bd.forestScale, y / bd.forestScale);
        const density = bd.forest * Math.max(0, Math.min(1.7, (fn + 0.3) * 1.45)) ** 1.4;
        if (h1 < density) {
          // Spacing: never adjacent to an earlier tree so forests stay walkable.
          const isTree = (j: number) => j >= 0 && map.obj[j] !== 0 && OBJ_BY_ID[map.obj[j]].kind === 'tree';
          if (!(x > 0 && isTree(i - 1)) && !(y > 0 && isTree(i - size)) && !(x > 0 && y > 0 && isTree(i - size - 1)) && !(y > 0 && x < size - 1 && isTree(i - size + 1))) {
            placed = pickWeighted(pb.trees, pb.treeTotal, h2);
          }
        }
      }
      if (!placed && mt > 0.28 && mt < MOUNT_T && pb.oreTotal > 0 && h3 < pb.def.oreDensity * 9) {
        placed = pickWeighted(pb.ores, pb.oreTotal, h2);
      }
      if (!placed && h3 > 0.5 && h3 - 0.5 < bd.herbDensity && gdef.walk && !gdef.liquid) {
        placed = pickWeighted(pb.herbs, pb.herbTotal, h2);
      }
      if (!placed && DECOR_GROUND.has(g)) {
        let acc = 0;
        const roll = h1;
        for (const o of pb.objs) {
          if (o.on && !o.on.includes(g)) continue;
          if (!o.on && gdef.liquid) continue;
          const od = OBJ_BY_ID[o.id];
          if (nearRoad && od.tall) continue;
          if (od.aquatic && !gdef.liquid) continue;
          let d = o.density;
          if (o.clump) {
            const c = (sF.noise(x / o.clump + o.id * 3.3, y / o.clump - o.id * 1.7) + 1) * 0.5;
            d *= c * c * 2.2;
          }
          acc += d;
          if (roll < acc) { placed = o.id; break; }
        }
      }
      if (placed) {
        const od = OBJ_BY_ID[placed];
        map.obj[i] = placed;
        map.objVar[i] = ((vbits % od.variants) & 15) | (vbits & 0xf0);
      }
    }
  }
  yield 'Raising settlements and ruins';
  const index = stampWorldStructures(map, m);
  return { map, index };
}
