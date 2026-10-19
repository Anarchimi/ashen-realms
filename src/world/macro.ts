import { Simplex } from '../core/noise';
import { RNG, hashString } from '../core/rng';
import { MinHeap } from '../core/heap';
import { clamp, smoothstep } from '../core/math';
import { B, BIOMES, BIOME_BY_ID } from '../data/biomes';
import { POI_BY_KEY, POI_KINDS, PoiKindDef } from '../data/pois';
import { auricPlaceName, dungeonName, personName, regionName, settlementName } from './names';

/**
 * Macro world generation: works on a low-resolution grid (MRES tiles per cell)
 * to decide the continent, climate, rivers, regions, biomes, settlements, roads
 * and points of interest. The tile pass (worldgen.ts) turns this into terrain.
 */

export const MRES = 4;
/**
 * 4: Vey's watchtower, the first quest's destination, is always level
 * VEY_TOWER_LEVEL, and a hearth-warden whose hall finds no room keeps the
 * hearth instead (terrain unchanged).
 */
export const WORLDGEN_VERSION = 4;
/**
 * The level of Maren Vey's watchtower. It is the first place the story sends a
 * new character, and it often stands across the first border, where regions are
 * level 6 and its garrison used to be level 6 to 9.
 */
export const VEY_TOWER_LEVEL = 2;
export const MOUNT_T = 0.5;

export interface WorldSettings {
  seed: string;
  /** World edge length in tiles (multiple of 128). */
  size: number;
}

export interface Region {
  id: number;
  name: string;
  biome: number;
  cx: number;
  cy: number;
  area: number;
  depth: number;
  danger: number;
  level: number;
  neighbors: number[];
  coastal: boolean;
  elev: number;
  moist: number;
  temp: number;
  mount: number;
}

export type SettlementKind = 'village' | 'town' | 'outpost' | 'guildpost' | 'grove';

export interface SettlementPlan {
  id: number;
  name: string;
  kind: SettlementKind;
  x: number;
  y: number;
  regionId: number;
  faction: string;
  seed: number;
  radius: number;
  isStart: boolean;
}

export interface PoiPlan {
  id: number;
  kind: string;
  name: string;
  x: number;
  y: number;
  regionId: number;
  seed: number;
  level: number;
  hidden: boolean;
  tag?: string;
}

export interface Polyline {
  pts: number[];
  widths: number[];
}

export interface WorldMacro {
  settings: WorldSettings;
  seedNum: number;
  size: number;
  n: number;
  elev: Float32Array;
  moist: Float32Array;
  temp: Float32Array;
  mount: Float32Array;
  land: Uint8Array;
  region: Int16Array;
  coastDist: Uint16Array;
  regions: Region[];
  rivers: Polyline[];
  roads: Polyline[];
  settlements: SettlementPlan[];
  pois: PoiPlan[];
  start: { x: number; y: number; regionId: number };
}

const N8: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
const N4: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

const SETTLEMENT_RADIUS: Record<SettlementKind, number> = { village: 19, town: 27, outpost: 12, guildpost: 11, grove: 15 };

class MacroBuilder {
  readonly n: number;
  readonly seedNum: number;
  readonly rng: RNG;
  readonly elev: Float32Array;
  readonly moist: Float32Array;
  readonly temp: Float32Array;
  readonly mount: Float32Array;
  readonly land: Uint8Array;
  readonly region: Int16Array;
  readonly coastDist: Uint16Array;
  readonly riverCell: Uint8Array;
  readonly roadCell: Uint8Array;
  readonly blocked: Uint8Array;
  regions: Region[] = [];
  regionCells: number[][] = [];
  rivers: Polyline[] = [];
  roads: Polyline[] = [];
  settlements: SettlementPlan[] = [];
  pois: PoiPlan[] = [];
  startRegion = 0;
  startCell = 0;
  solmaraRegion = -1;
  private nA: Simplex;
  private nB: Simplex;
  private nC: Simplex;
  private nD: Simplex;
  private nE: Simplex;

  constructor(readonly settings: WorldSettings) {
    this.n = Math.floor(settings.size / MRES);
    this.seedNum = hashString(settings.seed.trim().toLowerCase() || 'ashen');
    this.rng = new RNG(this.seedNum ^ 0x51ed270b);
    const cells = this.n * this.n;
    this.elev = new Float32Array(cells);
    this.moist = new Float32Array(cells);
    this.temp = new Float32Array(cells);
    this.mount = new Float32Array(cells);
    this.land = new Uint8Array(cells);
    this.region = new Int16Array(cells).fill(-1);
    this.coastDist = new Uint16Array(cells);
    this.riverCell = new Uint8Array(cells);
    this.roadCell = new Uint8Array(cells);
    this.blocked = new Uint8Array(cells);
    this.nA = new Simplex(this.seedNum);
    this.nB = new Simplex(this.seedNum ^ 0x2f1a);
    this.nC = new Simplex(this.seedNum ^ 0x77c3);
    this.nD = new Simplex(this.seedNum ^ 0x1b0f);
    this.nE = new Simplex(this.seedNum ^ 0x6d55);
  }

  idx(x: number, y: number): number {
    return y * this.n + x;
  }
  inb(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.n && y < this.n;
  }

  // ---------------------------------------------------------------- terrain
  elevation(): void {
    const n = this.n;
    for (let my = 0; my < n; my++) {
      for (let mx = 0; mx < n; mx++) {
        const u = (mx + 0.5) / n, v = (my + 0.5) / n;
        const wu = u + 0.075 * this.nA.fbm(u * 3 + 11.3, v * 3 + 7.1, 3);
        const wv = v + 0.075 * this.nA.fbm(u * 3 - 5.7, v * 3 + 13.9, 3);
        const base = this.nA.fbm(wu * 2.4, wv * 2.4, 5);
        const dx = (wu - 0.5) * 2, dy = (wv - 0.5) * 2;
        const d = Math.sqrt(dx * dx + dy * dy) * 0.6 + Math.max(Math.abs(dx), Math.abs(dy)) * 0.4;
        const falloff = smoothstep(0.6, 1.0, d);
        let e = base * 0.5 + 0.3 - falloff * 1.4;
        const zone = (this.nB.fbm(u * 1.7 + 3, v * 1.7 - 2, 3) + 1) / 2;
        const ridge = this.nB.ridged(u * 5.5, v * 5.5, 4);
        const m = smoothstep(0.6, 0.85, ridge) * smoothstep(0.5, 0.68, zone);
        this.mount[my * n + mx] = m;
        e += m * 0.3;
        this.elev[my * n + mx] = e;
      }
    }
  }

  landmass(): void {
    const n = this.n, cells = n * n;
    const sorted = Float32Array.from(this.elev).sort();
    const sea = sorted[Math.floor(cells * 0.45)];
    const max = sorted[cells - 1], min = sorted[0];
    for (let i = 0; i < cells; i++) {
      const e = this.elev[i];
      if (e > sea) {
        this.land[i] = 1;
        this.elev[i] = (e - sea) / (max - sea);
      } else {
        this.land[i] = 0;
        this.elev[i] = -(sea - e) / (sea - min);
      }
    }
    // Keep only the largest connected landmass.
    const comp = new Int32Array(cells).fill(-1);
    let best = -1, bestSize = 0, cid = 0;
    const q = new Int32Array(cells);
    for (let i = 0; i < cells; i++) {
      if (this.land[i] !== 1 || comp[i] >= 0) continue;
      let h = 0, t = 0;
      q[t++] = i;
      comp[i] = cid;
      while (h < t) {
        const c = q[h++];
        const cx = c % n, cy = (c / n) | 0;
        for (const [dx, dy] of N4) {
          const x = cx + dx, y = cy + dy;
          if (!this.inb(x, y)) continue;
          const j = y * n + x;
          if (this.land[j] === 1 && comp[j] < 0) {
            comp[j] = cid;
            q[t++] = j;
          }
        }
      }
      if (t > bestSize) { bestSize = t; best = cid; }
      cid++;
    }
    for (let i = 0; i < cells; i++) {
      if (this.land[i] === 1 && comp[i] !== best) {
        this.land[i] = 0;
        this.elev[i] = -0.04;
      }
      if (this.land[i] === 0) this.mount[i] = 0;
    }
  }

  computeCoastDistance(): void {
    const n = this.n, cells = n * n;
    const q = new Int32Array(cells);
    let h = 0, t = 0;
    this.coastDist.fill(65535);
    for (let i = 0; i < cells; i++) {
      if (this.land[i] === 0) {
        this.coastDist[i] = 0;
        q[t++] = i;
      }
    }
    while (h < t) {
      const c = q[h++];
      const cx = c % n, cy = (c / n) | 0;
      for (const [dx, dy] of N4) {
        const x = cx + dx, y = cy + dy;
        if (!this.inb(x, y)) continue;
        const j = y * n + x;
        if (this.coastDist[j] > this.coastDist[c] + 1) {
          this.coastDist[j] = this.coastDist[c] + 1;
          q[t++] = j;
        }
      }
    }
    // Mountains fade out near the sea.
    for (let i = 0; i < cells; i++) {
      if (this.land[i] === 1) this.mount[i] *= smoothstep(2, 7, this.coastDist[i]);
    }
  }

  lakes(): void {
    const n = this.n, cells = n * n;
    const cand = new Uint8Array(cells);
    for (let my = 0; my < n; my++) {
      for (let mx = 0; mx < n; mx++) {
        const i = my * n + mx;
        if (this.land[i] !== 1 || this.coastDist[i] < 6 || this.mount[i] > 0.15) continue;
        const ln = this.nC.fbm(mx / 22, my / 22, 3);
        if (ln > 0.5 && this.elev[i] < 0.5) cand[i] = 1;
      }
    }
    // Keep blobs of reasonable size.
    const seen = new Uint8Array(cells);
    const q: number[] = [];
    for (let i = 0; i < cells; i++) {
      if (!cand[i] || seen[i]) continue;
      const blob: number[] = [];
      q.length = 0;
      q.push(i);
      seen[i] = 1;
      while (q.length) {
        const c = q.pop()!;
        blob.push(c);
        const cx = c % n, cy = (c / n) | 0;
        for (const [dx, dy] of N4) {
          const x = cx + dx, y = cy + dy;
          if (!this.inb(x, y)) continue;
          const j = y * n + x;
          if (cand[j] && !seen[j]) { seen[j] = 1; q.push(j); }
        }
      }
      if (blob.length >= 8 && blob.length <= 420) for (const c of blob) this.land[c] = 2;
    }
  }

  climate(): void {
    const n = this.n;
    for (let my = 0; my < n; my++) {
      for (let mx = 0; mx < n; mx++) {
        const i = my * n + mx;
        const u = mx / n, v = my / n;
        const t = 0.1 + v * 0.86 + 0.13 * this.nD.fbm(u * 2.5, v * 2.5, 3) - Math.max(0, this.elev[i] - 0.3) * 0.45 - this.mount[i] * 0.15;
        this.temp[i] = clamp(t, 0, 1);
      }
    }
  }

  riversStep(): void {
    const n = this.n, cells = n * n;
    // Priority-flood depression filling so every land cell drains.
    const fe = new Float32Array(this.elev);
    const done = new Uint8Array(cells);
    const heap = new MinHeap(cells);
    for (let i = 0; i < cells; i++) {
      if (this.land[i] !== 1) {
        done[i] = 1;
        heap.push(i, fe[i]);
      }
    }
    const EPS = 1e-5;
    while (heap.size) {
      const c = heap.pop();
      const cx = c % n, cy = (c / n) | 0;
      for (const [dx, dy] of N8) {
        const x = cx + dx, y = cy + dy;
        if (!this.inb(x, y)) continue;
        const j = y * n + x;
        if (done[j]) continue;
        done[j] = 1;
        if (fe[j] <= fe[c] + EPS) fe[j] = fe[c] + EPS;
        heap.push(j, fe[j]);
      }
    }
    const down = new Int32Array(cells).fill(-1);
    for (let my = 0; my < n; my++) {
      for (let mx = 0; mx < n; mx++) {
        const i = my * n + mx;
        if (this.land[i] !== 1) continue;
        let best = -1, bestE = fe[i];
        for (const [dx, dy] of N8) {
          const x = mx + dx, y = my + dy;
          if (!this.inb(x, y)) continue;
          const j = y * n + x;
          if (fe[j] < bestE) { bestE = fe[j]; best = j; }
        }
        down[i] = best;
      }
    }
    const order: number[] = [];
    for (let i = 0; i < cells; i++) if (this.land[i] === 1) order.push(i);
    order.sort((a, b) => fe[b] - fe[a]);
    const acc = new Float32Array(cells);
    for (const i of order) {
      const rain = 1 + 0.6 * this.nE.noise((i % n) / 30, ((i / n) | 0) / 30);
      acc[i] += rain;
      const d = down[i];
      if (d >= 0) acc[d] += acc[i];
    }
    const accLand = order.map((i) => acc[i]).sort((a, b) => b - a);
    const T = Math.max(140, accLand[Math.floor(accLand.length * 0.012)] ?? 140);
    for (const i of order) if (acc[i] >= T) this.riverCell[i] = 1;
    // Trace polylines from sources.
    const hasUpstream = new Uint8Array(cells);
    for (const i of order) if (this.riverCell[i] && down[i] >= 0 && this.riverCell[down[i]]) hasUpstream[down[i]] = 1;
    const traced = new Uint8Array(cells);
    for (const src of order) {
      if (!this.riverCell[src] || hasUpstream[src]) continue;
      const cellsPath: number[] = [];
      let c = src;
      let guard = 0;
      while (c >= 0 && guard++ < 4000) {
        cellsPath.push(c);
        if (this.land[c] !== 1) break;
        if (traced[c] && c !== src) break;
        traced[c] = 1;
        c = down[c];
      }
      if (c >= 0 && cellsPath[cellsPath.length - 1] !== c) cellsPath.push(c);
      if (cellsPath.length < 6) continue;
      const pts: number[] = [], widths: number[] = [];
      for (const pc of cellsPath) {
        pts.push((pc % n) * MRES + MRES / 2, ((pc / n) | 0) * MRES + MRES / 2);
        widths.push(clamp(0.9 + 0.75 * Math.log2(Math.max(1, acc[pc] / T)), 0.9, 3.4));
      }
      this.rivers.push(smoothPolyline(pts, widths, 2));
    }
  }

  moisture(): void {
    const n = this.n, cells = n * n;
    const dw = new Uint16Array(cells).fill(65535);
    const q = new Int32Array(cells);
    let h = 0, t = 0;
    for (let i = 0; i < cells; i++) {
      if (this.land[i] !== 1 || this.riverCell[i]) { dw[i] = 0; q[t++] = i; }
    }
    while (h < t) {
      const c = q[h++];
      const cx = c % n, cy = (c / n) | 0;
      for (const [dx, dy] of N4) {
        const x = cx + dx, y = cy + dy;
        if (!this.inb(x, y)) continue;
        const j = y * n + x;
        if (dw[j] > dw[c] + 1) { dw[j] = dw[c] + 1; q[t++] = j; }
      }
    }
    for (let my = 0; my < n; my++) {
      for (let mx = 0; mx < n; mx++) {
        const i = my * n + mx;
        const base = (this.nE.fbm(mx / n * 3 + 9, my / n * 3 - 4, 4) + 1) / 2;
        const water = 1 - Math.min(dw[i], 34) / 34;
        this.moist[i] = clamp(base * 0.68 + water * 0.32, 0, 1);
      }
    }
  }

  // ---------------------------------------------------------------- regions
  regionsStep(): void {
    const n = this.n, cells = n * n;
    let landCount = 0;
    for (let i = 0; i < cells; i++) if (this.land[i] === 1) landCount++;
    const target = clamp(Math.round(landCount / 1700), 18, 100);
    const r = Math.sqrt(landCount / target) * 0.86;
    const seeds: [number, number][] = [];
    for (let a = 0; a < target * 80 && seeds.length < target; a++) {
      const x = this.rng.int(0, n - 1), y = this.rng.int(0, n - 1);
      const i = y * n + x;
      if (this.land[i] !== 1 || this.mount[i] > 0.5) continue;
      let ok = true;
      for (const [sx, sy] of seeds) {
        if ((sx - x) * (sx - x) + (sy - y) * (sy - y) < r * r) { ok = false; break; }
      }
      if (ok) seeds.push([x, y]);
    }
    // Warped nearest-seed assignment.
    for (let my = 0; my < n; my++) {
      for (let mx = 0; mx < n; mx++) {
        const i = my * n + mx;
        if (this.land[i] === 0) continue;
        const px = mx + 7 * this.nD.noise(mx / 15, my / 15);
        const py = my + 7 * this.nD.noise(mx / 15 + 40, my / 15 + 40);
        let best = 0, bd = Infinity;
        for (let s = 0; s < seeds.length; s++) {
          const dx = seeds[s][0] - px, dy = seeds[s][1] - py;
          const d = dx * dx + dy * dy;
          if (d < bd) { bd = d; best = s; }
        }
        this.region[i] = best;
      }
    }
    let count = seeds.length;
    this.fixContiguity(count);
    count = this.mergeTiny(count);
    this.buildRegionStats(count);
  }

  private fixContiguity(count: number): void {
    const n = this.n, cells = n * n;
    const comp = new Int32Array(cells).fill(-1);
    const compRegion: number[] = [];
    const compSize: number[] = [];
    const q = new Int32Array(cells);
    let cid = 0;
    for (let i = 0; i < cells; i++) {
      if (this.region[i] < 0 || comp[i] >= 0) continue;
      const rid = this.region[i];
      let h = 0, t = 0;
      q[t++] = i;
      comp[i] = cid;
      while (h < t) {
        const c = q[h++];
        const cx = c % n, cy = (c / n) | 0;
        for (const [dx, dy] of N4) {
          const x = cx + dx, y = cy + dy;
          if (!this.inb(x, y)) continue;
          const j = y * n + x;
          if (comp[j] < 0 && this.region[j] === rid) { comp[j] = cid; q[t++] = j; }
        }
      }
      compRegion.push(rid);
      compSize.push(t);
      cid++;
    }
    const bestComp = new Int32Array(count).fill(-1);
    for (let c = 0; c < cid; c++) {
      const r = compRegion[c];
      if (bestComp[r] < 0 || compSize[c] > compSize[bestComp[r]]) bestComp[r] = c;
    }
    for (let i = 0; i < cells; i++) {
      if (this.region[i] >= 0 && bestComp[this.region[i]] !== comp[i]) this.region[i] = -2;
    }
    this.adoptOrphans();
  }

  private adoptOrphans(): void {
    const n = this.n, cells = n * n;
    let changed = true, guard = 0;
    while (changed && guard++ < 500) {
      changed = false;
      for (let i = 0; i < cells; i++) {
        if (this.region[i] !== -2) continue;
        const cx = i % n, cy = (i / n) | 0;
        for (const [dx, dy] of N4) {
          const x = cx + dx, y = cy + dy;
          if (!this.inb(x, y)) continue;
          const r = this.region[y * n + x];
          if (r >= 0) { this.region[i] = r; changed = true; break; }
        }
      }
    }
    for (let i = 0; i < cells; i++) if (this.region[i] === -2) this.region[i] = 0;
  }

  private mergeTiny(count: number): number {
    const n = this.n, cells = n * n;
    for (let pass = 0; pass < 6; pass++) {
      const area = new Array(count).fill(0);
      for (let i = 0; i < cells; i++) if (this.region[i] >= 0) area[this.region[i]]++;
      const live = area.filter((a) => a > 0);
      const avg = live.reduce((s, a) => s + a, 0) / Math.max(1, live.length);
      let merged = false;
      for (let r = 0; r < count; r++) {
        if (area[r] === 0 || area[r] >= avg * 0.32) continue;
        const border = new Map<number, number>();
        for (let i = 0; i < cells; i++) {
          if (this.region[i] !== r) continue;
          const cx = i % n, cy = (i / n) | 0;
          for (const [dx, dy] of N4) {
            const x = cx + dx, y = cy + dy;
            if (!this.inb(x, y)) continue;
            const o = this.region[y * n + x];
            if (o >= 0 && o !== r) border.set(o, (border.get(o) ?? 0) + 1);
          }
        }
        let best = -1, bc = 0;
        for (const [o, c] of border) if (c > bc) { bc = c; best = o; }
        if (best < 0) continue;
        for (let i = 0; i < cells; i++) if (this.region[i] === r) this.region[i] = best;
        area[best] += area[r];
        area[r] = 0;
        merged = true;
      }
      if (!merged) break;
    }
    // Reindex to dense ids.
    const remap = new Map<number, number>();
    for (let i = 0; i < cells; i++) {
      const r = this.region[i];
      if (r < 0) continue;
      if (!remap.has(r)) remap.set(r, remap.size);
      this.region[i] = remap.get(r)!;
    }
    return remap.size;
  }

  private buildRegionStats(count: number): void {
    const n = this.n, cells = n * n;
    this.regionCells = Array.from({ length: count }, () => []);
    const sums = Array.from({ length: count }, () => ({ x: 0, y: 0, e: 0, m: 0, t: 0, mt: 0, c: 0, coastal: false, nb: new Set<number>() }));
    for (let i = 0; i < cells; i++) {
      const r = this.region[i];
      if (r < 0) continue;
      this.regionCells[r].push(i);
      const s = sums[r];
      const cx = i % n, cy = (i / n) | 0;
      s.x += cx; s.y += cy; s.e += this.elev[i]; s.m += this.moist[i]; s.t += this.temp[i]; s.mt += this.mount[i]; s.c++;
      for (const [dx, dy] of N4) {
        const x = cx + dx, y = cy + dy;
        if (!this.inb(x, y)) continue;
        const j = y * n + x;
        if (this.land[j] === 0) s.coastal = true;
        const o = this.region[j];
        if (o >= 0 && o !== r) s.nb.add(o);
      }
    }
    this.regions = sums.map((s, id) => ({
      id, name: '', biome: B.Hollowpine,
      cx: (s.x / s.c) * MRES + MRES / 2, cy: (s.y / s.c) * MRES + MRES / 2,
      area: s.c, depth: 0, danger: 1, level: 1,
      neighbors: [...s.nb], coastal: s.coastal,
      elev: s.e / s.c, moist: s.m / s.c, temp: s.t / s.c, mount: s.mt / s.c,
    }));
  }

  // ---------------------------------------------------------------- biomes
  biomes(): void {
    const regs = this.regions;
    const n = this.n;
    const avgArea = regs.reduce((s, r) => s + r.area, 0) / regs.length;
    // Start region: temperate, inland-ish, toward the south.
    const tx = 0.5 * n * MRES, ty = 0.76 * n * MRES;
    let best = 0, bs = Infinity;
    for (const r of regs) {
      if (r.mount > 0.25 || r.area < avgArea * 0.5) continue;
      const d = Math.hypot(r.cx - tx, r.cy - ty) + (r.coastal ? 120 : 0);
      if (d < bs) { bs = d; best = r.id; }
    }
    this.startRegion = best;
    // Graph depth.
    for (const r of regs) r.depth = 999;
    const q = [best];
    regs[best].depth = 0;
    while (q.length) {
      const c = q.shift()!;
      for (const o of regs[c].neighbors) {
        if (regs[o].depth > regs[c].depth + 1) { regs[o].depth = regs[c].depth + 1; q.push(o); }
      }
    }
    const maxDepth = Math.max(...regs.map((r) => (r.depth < 999 ? r.depth : 0)));
    const assigned = new Map<number, number>();
    const set = (r: Region, b: number) => { r.biome = b; assigned.set(r.id, b); };
    const free = (r: Region) => !assigned.has(r.id);
    const start = regs[best];
    set(start, B.Hollowpine);
    const sx = start.cx, sy = start.cy;
    const W = n * MRES;
    // Solmara — the ruined capital, far from the start, inland, north-central.
    let sol = -1, solScore = -Infinity;
    for (const r of regs) {
      if (r.depth < Math.max(3, maxDepth * 0.55) || r.coastal || r.mount > 0.35 || r.area < avgArea * 0.6) continue;
      const u = r.cx / W, v = r.cy / W;
      const score = r.depth + (1 - Math.abs(u - 0.5) * 2) * 2 + (v < 0.5 ? 1.5 : 0) + this.rng.next() * 0.5;
      if (score > solScore) { solScore = score; sol = r.id; }
    }
    if (sol < 0) sol = regs.reduce((a, r) => (r.depth > regs[a].depth && r.depth < 999 ? r.id : a), best);
    this.solmaraRegion = sol;
    set(regs[sol], B.Barrens);
    for (const o of regs[sol].neighbors) {
      const r = regs[o];
      if (free(r) && r.depth >= regs[sol].depth - 1 && this.rng.chance(0.65)) set(r, B.Barrens);
    }
    // Gloamreach — the farthest reaches from the start.
    const byFar = [...regs].filter((r) => free(r) && r.depth < 999).sort((a, b) => Math.hypot(b.cx - sx, b.cy - sy) - Math.hypot(a.cx - sx, a.cy - sy));
    if (byFar.length) {
      const g = byFar[0];
      set(g, B.Gloamreach);
      let spread = 0;
      for (const o of g.neighbors) {
        const r = regs[o];
        if (free(r) && r.depth >= 4 && spread < 2) { set(r, B.Gloamreach); spread++; }
      }
    }
    // Volcanic hotspot in the east.
    let hot = -1, hs = -Infinity;
    for (const r of regs) {
      if (!free(r) || r.depth < 3) continue;
      const s = r.cx / W + r.depth * 0.08 + this.rng.next() * 0.25;
      if (r.cx / W > 0.5 && s > hs) { hs = s; hot = r.id; }
    }
    if (hot >= 0) {
      set(regs[hot], B.Cinderreach);
      let spread = 0;
      for (const o of regs[hot].neighbors) {
        const r = regs[o];
        if (free(r) && r.depth >= 3 && spread < 2 && this.rng.chance(0.7)) { set(r, B.Cinderreach); spread++; }
      }
    }
    for (const r of regs) {
      if (!free(r)) continue;
      const roll = this.rng.next();
      if (r.temp < 0.3 && r.depth >= 2) set(r, r.mount > 0.4 ? B.Highlands : B.Frostmarch);
      else if (r.mount > 0.33) set(r, B.Highlands);
      else if (r.coastal && r.depth >= 1 && roll < 0.5) set(r, B.Coast);
      else if (r.moist > 0.6 && r.elev < 0.36) set(r, B.Fen);
      else if (r.moist < 0.44 && r.temp > 0.45) set(r, B.Steppe);
      else if (r.depth >= 2 && r.moist > 0.5 && roll < 0.55) set(r, B.Thornwild);
      else if (r.depth >= 1 && r.temp < 0.62 && roll < 0.5) set(r, B.Gravenmoor);
      else if (r.depth <= 2) set(r, roll < 0.7 ? B.Hollowpine : B.Steppe);
      else set(r, r.moist > 0.5 ? B.Thornwild : roll < 0.5 ? B.Gravenmoor : B.Steppe);
    }
    // Soften the start's neighbourhood.
    const harsh = new Set<number>([B.Cinderreach, B.Gloamreach, B.Barrens, B.Frostmarch, B.Thornwild]);
    for (const r of regs) {
      if (r.depth === 1 && harsh.has(r.biome)) r.biome = r.coastal ? B.Coast : r.moist > 0.55 ? B.Hollowpine : B.Steppe;
    }
    // Every biome should exist at least once.
    const required = [B.Gravenmoor, B.Fen, B.Steppe, B.Thornwild, B.Frostmarch, B.Cinderreach, B.Coast, B.Highlands];
    for (const b of required) {
      if (regs.some((r) => r.biome === b)) continue;
      let cand: Region | null = null, cs = -Infinity;
      for (const r of regs) {
        if (r.id === best || r.id === sol || r.biome === B.Gloamreach || r.biome === B.Barrens) continue;
        const cnt = regs.filter((x) => x.biome === r.biome).length;
        if (cnt <= 1) continue;
        let s = this.rng.next() * 0.3;
        if (b === B.Frostmarch) s += (1 - r.temp) * 2 + (r.depth >= 2 ? 1 : -3);
        if (b === B.Cinderreach) s += r.depth * 0.3 + r.cx / W - (r.depth < 3 ? 5 : 0);
        if (b === B.Coast) s += r.coastal ? 3 : -5;
        if (b === B.Fen) s += r.moist * 2 - r.elev;
        if (b === B.Steppe) s += (1 - r.moist) * 2;
        if (b === B.Thornwild) s += r.moist + (r.depth >= 2 ? 1 : -3);
        if (b === B.Highlands) s += r.mount * 4;
        if (b === B.Gravenmoor) s += (r.depth >= 1 ? 1 : -3) + (1 - r.temp);
        if (s > cs) { cs = s; cand = r; }
      }
      if (cand) cand.biome = b;
    }
    // Danger and level.
    for (const r of regs) {
      const bd = BIOME_BY_ID[r.biome];
      const d = 1 + Math.min(r.depth, 20) * 0.85 + bd.dangerOffset;
      r.danger = r.id === best ? 1 : clamp(Math.round(d), Math.max(1, bd.minDanger), 8);
      r.level = Math.round(1 + (r.danger - 1) * 5.2);
    }
    for (const r of regs) r.name = regionName(this.rng, BIOME_BY_ID[r.biome].key);
    // Highlands and the Frostmarch carry more mountains.
    for (let i = 0; i < this.n * this.n; i++) {
      const r = this.region[i];
      if (r < 0) continue;
      const b = regs[r].biome;
      if (b === B.Highlands) this.mount[i] = Math.min(1, this.mount[i] * 1.5 + 0.05 * (this.nB.noise((i % n) / 8, ((i / n) | 0) / 8) + 1));
    }
  }

  // ---------------------------------------------------------------- connectivity
  connectivity(): void {
    const n = this.n, cells = n * n;
    const startR = this.regions[this.startRegion];
    this.startCell = this.idx(Math.floor(startR.cx / MRES), Math.floor(startR.cy / MRES));
    const walk = (i: number) => this.land[i] === 1 && this.mount[i] < MOUNT_T;
    for (let iter = 0; iter < 60; iter++) {
      const reach = new Uint8Array(cells);
      const q = new Int32Array(cells);
      let h = 0, t = 0;
      // Find a walkable start cell.
      let s = this.startCell;
      if (!walk(s)) {
        for (const c of this.regionCells[this.startRegion]) if (walk(c)) { s = c; break; }
      }
      this.startCell = s;
      q[t++] = s;
      reach[s] = 1;
      while (h < t) {
        const c = q[h++];
        const cx = c % n, cy = (c / n) | 0;
        for (const [dx, dy] of N4) {
          const x = cx + dx, y = cy + dy;
          if (!this.inb(x, y)) continue;
          const j = y * n + x;
          if (!reach[j] && walk(j)) { reach[j] = 1; q[t++] = j; }
        }
      }
      // Find the largest unreached walkable component.
      const seen = new Uint8Array(cells);
      let target: number[] | null = null;
      const small: number[][] = [];
      for (let i = 0; i < cells; i++) {
        if (reach[i] || seen[i] || !walk(i)) continue;
        const comp: number[] = [];
        const st = [i];
        seen[i] = 1;
        while (st.length) {
          const c = st.pop()!;
          comp.push(c);
          const cx = c % n, cy = (c / n) | 0;
          for (const [dx, dy] of N4) {
            const x = cx + dx, y = cy + dy;
            if (!this.inb(x, y)) continue;
            const j = y * n + x;
            if (!seen[j] && !reach[j] && walk(j)) { seen[j] = 1; st.push(j); }
          }
        }
        if (comp.length < 24) small.push(comp);
        else if (!target || comp.length > target.length) target = comp;
      }
      for (const comp of small) for (const c of comp) this.mount[c] = Math.max(this.mount[c], 0.8);
      if (!target) break;
      // Carve a pass from the reached set to the target component.
      const inTarget = new Uint8Array(cells);
      for (const c of target) inTarget[c] = 1;
      const parent = new Int32Array(cells).fill(-1);
      const bq = new Int32Array(cells);
      let bh = 0, bt = 0;
      for (let i = 0; i < cells; i++) if (reach[i]) { bq[bt++] = i; parent[i] = i; }
      let hit = -1;
      while (bh < bt && hit < 0) {
        const c = bq[bh++];
        const cx = c % n, cy = (c / n) | 0;
        for (const [dx, dy] of N4) {
          const x = cx + dx, y = cy + dy;
          if (!this.inb(x, y)) continue;
          const j = y * n + x;
          if (parent[j] >= 0 || this.land[j] !== 1) continue;
          parent[j] = c;
          if (inTarget[j]) { hit = j; break; }
          bq[bt++] = j;
        }
      }
      if (hit < 0) {
        for (const c of target) this.mount[c] = Math.max(this.mount[c], 0.8);
        continue;
      }
      let c = hit;
      while (parent[c] !== c && c >= 0) {
        const cx = c % n, cy = (c / n) | 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const x = cx + dx, y = cy + dy;
          if (!this.inb(x, y)) continue;
          const j = y * n + x;
          this.mount[j] = Math.min(this.mount[j], dx === 0 && dy === 0 ? 0.1 : 0.32);
        }
        c = parent[c];
      }
    }
  }

  // ---------------------------------------------------------------- settlements
  private siteOk(cx: number, cy: number, rc: number): boolean {
    for (let dy = -rc; dy <= rc; dy++) {
      for (let dx = -rc; dx <= rc; dx++) {
        if (dx * dx + dy * dy > rc * rc) continue;
        const x = cx + dx, y = cy + dy;
        if (!this.inb(x, y)) return false;
        const i = y * this.n + x;
        if (this.land[i] !== 1 || this.mount[i] > 0.3) return false;
        if (this.riverCell[i] && dx * dx + dy * dy < rc * rc * 0.55) return false;
      }
    }
    return true;
  }

  settlementsStep(): void {
    const regs = this.regions;
    const rngS = this.rng.fork('settlements');
    const order = [...regs].sort((a, b) => a.depth - b.depth);
    const towns = new Set<number>(
      [...regs].filter((r) => r.depth >= 1 && r.depth <= 4 && ![B.Barrens, B.Gloamreach, B.Cinderreach, B.Thornwild].includes(r.biome as never))
        .sort((a, b) => b.area - a.area).slice(0, 3).map((r) => r.id),
    );
    const minSpacing = 76;
    const place = (r: Region, kind: SettlementKind, isStart: boolean): boolean => {
      const rad = SETTLEMENT_RADIUS[kind];
      const rc = Math.ceil(rad / MRES) + 1;
      const cells = this.regionCells[r.id];
      let bestCell = -1, bestScore = -Infinity;
      const tries = isStart ? cells.length : Math.min(cells.length, 90);
      for (let t = 0; t < tries; t++) {
        const c = isStart ? cells[t] : cells[rngS.int(0, cells.length - 1)];
        const cx = c % this.n, cy = (c / this.n) | 0;
        const tx = cx * MRES + 2, ty = cy * MRES + 2;
        if (this.coastDist[c] < rc * 0.7 + 1) continue;
        let tooClose = false;
        for (const s of this.settlements) if (Math.hypot(s.x - tx, s.y - ty) < minSpacing) { tooClose = true; break; }
        if (tooClose) continue;
        if (!this.siteOk(cx, cy, rc)) continue;
        let score = -Math.hypot(tx - r.cx, ty - r.cy) * (isStart ? 1 : 0.35) + rngS.next() * 10;
        for (let d = rc + 1; d < rc + 5; d++) {
          if (this.riverCell[this.idx(Math.min(this.n - 1, cx + d), cy)] || this.riverCell[this.idx(cx, Math.min(this.n - 1, cy + d))]) { score += 14; break; }
        }
        if (score > bestScore) { bestScore = score; bestCell = c; }
      }
      if (bestCell < 0) return false;
      const cx = bestCell % this.n, cy = (bestCell / this.n) | 0;
      const faction = kind === 'guildpost' ? 'guild' : kind === 'grove' ? 'thornkin' : 'hearthward';
      this.settlements.push({
        id: this.settlements.length,
        name: settlementName(rngS),
        kind, x: cx * MRES + 2, y: cy * MRES + 2, regionId: r.id, faction,
        seed: rngS.nextU32(), radius: rad, isStart,
      });
      return true;
    };
    place(regs[this.startRegion], 'village', true);
    for (const r of order) {
      if (r.id === this.startRegion) continue;
      if (r.biome === B.Gloamreach) continue;
      let p = r.danger <= 2 ? 0.8 : r.danger === 3 ? 0.62 : r.danger === 4 ? 0.5 : r.danger === 5 ? 0.3 : 0.12;
      if (r.biome === B.Barrens) p = 0.18;
      if (towns.has(r.id)) p = 1;
      if (!rngS.chance(p)) continue;
      let kind: SettlementKind = 'village';
      if (towns.has(r.id)) kind = 'town';
      else if (r.biome === B.Thornwild && rngS.chance(0.7)) kind = 'grove';
      else if (r.danger >= 4 && rngS.chance(0.6)) kind = 'outpost';
      else if (rngS.chance(0.22)) kind = 'guildpost';
      if (r.biome === B.Barrens) kind = 'outpost';
      if (!place(r, kind, false) && kind !== 'outpost') place(r, 'outpost', false);
    }
  }

  // ---------------------------------------------------------------- roads
  roadsStep(): void {
    const S = this.settlements;
    if (S.length < 2) return;
    const edges: [number, number][] = [];
    // Prim's MST.
    const inTree = new Set<number>([0]);
    while (inTree.size < S.length) {
      let bi = -1, bj = -1, bd = Infinity;
      for (const i of inTree) {
        for (let j = 0; j < S.length; j++) {
          if (inTree.has(j)) continue;
          const d = Math.hypot(S[i].x - S[j].x, S[i].y - S[j].y);
          if (d < bd) { bd = d; bi = i; bj = j; }
        }
      }
      if (bj < 0) break;
      inTree.add(bj);
      edges.push([bi, bj]);
    }
    // Some loops so the network is not a pure tree.
    const rngR = this.rng.fork('roads');
    for (let i = 0; i < S.length; i++) {
      const others = S.map((s, j) => ({ j, d: Math.hypot(s.x - S[i].x, s.y - S[i].y) })).filter((o) => o.j !== i).sort((a, b) => a.d - b.d);
      const cand = others[1];
      if (!cand || cand.d > 420 || !rngR.chance(0.45)) continue;
      const exists = edges.some(([a, b]) => (a === i && b === cand.j) || (b === i && a === cand.j));
      if (!exists) edges.push([i, cand.j]);
    }
    edges.sort((a, b) => Math.hypot(S[a[0]].x - S[a[1]].x, S[a[0]].y - S[a[1]].y) - Math.hypot(S[b[0]].x - S[b[1]].x, S[b[0]].y - S[b[1]].y));
    for (const [a, b] of edges) {
      const path = this.astar(this.cellOf(S[a].x, S[a].y), this.cellOf(S[b].x, S[b].y));
      if (!path) continue;
      for (const c of path) this.roadCell[c] = 1;
      const pts: number[] = [], widths: number[] = [];
      for (const c of path) {
        pts.push((c % this.n) * MRES + 2, ((c / this.n) | 0) * MRES + 2);
        widths.push(1.25);
      }
      this.roads.push(smoothPolyline(pts, widths, 2));
    }
  }

  cellOf(tx: number, ty: number): number {
    return this.idx(clamp(Math.floor(tx / MRES), 0, this.n - 1), clamp(Math.floor(ty / MRES), 0, this.n - 1));
  }

  private astar(from: number, to: number): number[] | null {
    const n = this.n, cells = n * n;
    const g = new Float32Array(cells).fill(Infinity);
    const parent = new Int32Array(cells).fill(-1);
    const closed = new Uint8Array(cells);
    const heap = new MinHeap(4096);
    const tx = to % n, ty = (to / n) | 0;
    const h = (c: number) => {
      const dx = Math.abs((c % n) - tx), dy = Math.abs(((c / n) | 0) - ty);
      return (Math.max(dx, dy) + 0.414 * Math.min(dx, dy)) * 0.3;
    };
    g[from] = 0;
    heap.push(from, h(from));
    while (heap.size) {
      const c = heap.pop();
      if (c === to) break;
      if (closed[c]) continue;
      closed[c] = 1;
      const cx = c % n, cy = (c / n) | 0;
      for (let k = 0; k < 8; k++) {
        const x = cx + N8[k][0], y = cy + N8[k][1];
        if (!this.inb(x, y)) continue;
        const j = y * n + x;
        if (closed[j] || this.land[j] !== 1) continue;
        let cost = 1 + Math.abs(this.elev[j] - this.elev[c]) * 60;
        if (this.mount[j] >= MOUNT_T) cost += 16;
        else if (this.mount[j] > 0.3) cost += 3;
        if (this.riverCell[j]) cost += 5;
        if (this.roadCell[j]) cost = 0.3;
        if (this.coastDist[j] < 2) cost += 2;
        if (k >= 4) cost *= 1.414;
        const ng = g[c] + cost;
        if (ng < g[j]) {
          g[j] = ng;
          parent[j] = c;
          heap.push(j, ng + h(j));
        }
      }
    }
    if (parent[to] < 0 && to !== from) return null;
    const path: number[] = [];
    let c = to;
    let guard = 0;
    while (c >= 0 && guard++ < cells) {
      path.push(c);
      if (c === from) break;
      c = parent[c];
    }
    path.reverse();
    // Carve passes where the road crosses mountains.
    for (const p of path) {
      if (this.mount[p] >= 0.3) {
        const px = p % n, py = (p / n) | 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          if (!this.inb(px + dx, py + dy)) continue;
          const j = (py + dy) * n + px + dx;
          this.mount[j] = Math.min(this.mount[j], dx === 0 && dy === 0 ? 0.15 : 0.36);
        }
      }
    }
    return path;
  }

  // ---------------------------------------------------------------- POIs
  private markBlocked(): void {
    const n = this.n;
    this.blocked.fill(0);
    const mark = (cx: number, cy: number, r: number) => {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (this.inb(cx + dx, cy + dy)) this.blocked[(cy + dy) * n + cx + dx] = 1;
      }
    };
    for (let i = 0; i < n * n; i++) {
      if (this.roadCell[i] || this.riverCell[i]) mark(i % n, (i / n) | 0, 1);
    }
    for (const s of this.settlements) mark(Math.floor(s.x / MRES), Math.floor(s.y / MRES), Math.ceil(s.radius / MRES) + 3);
  }

  private poiSiteOk(c: number, def: PoiKindDef): boolean {
    if (this.land[c] !== 1) return false;
    const n = this.n;
    const cx = c % n, cy = (c / n) | 0;
    const rc = Math.ceil(def.footprint / MRES);
    if (def.coastal) {
      if (this.coastDist[c] < 1 || this.coastDist[c] > 3) return false;
    } else if (this.coastDist[c] < rc + 1) return false;
    if (def.nearRoad) {
      if (this.roadCell[c]) return false;
      let near = false;
      for (let dy = -2; dy <= 2 && !near; dy++) for (let dx = -2; dx <= 2; dx++) {
        if (this.inb(cx + dx, cy + dy) && this.roadCell[(cy + dy) * n + cx + dx]) { near = true; break; }
      }
      if (!near) return false;
    } else if (this.blocked[c]) return false;
    for (let dy = -rc; dy <= rc; dy++) {
      for (let dx = -rc; dx <= rc; dx++) {
        const x = cx + dx, y = cy + dy;
        if (!this.inb(x, y)) return false;
        const j = y * n + x;
        if (this.land[j] !== 1) return false;
        if (this.mount[j] >= (def.rocky ? 0.62 : 0.34)) return false;
        if (!def.nearRoad && this.roadCell[j]) return false;
      }
    }
    if (def.rocky) {
      let rocky = false;
      for (let dy = -rc - 3; dy <= rc + 3 && !rocky; dy++) for (let dx = -rc - 3; dx <= rc + 3; dx++) {
        const x = cx + dx, y = cy + dy;
        if (this.inb(x, y) && this.mount[y * n + x] >= MOUNT_T) { rocky = true; break; }
      }
      if (!rocky) return false;
    }
    return true;
  }

  private spacingOk(tx: number, ty: number, major: boolean): boolean {
    const minD = major ? 30 : 17;
    for (const p of this.pois) {
      const pm = POI_BY_KEY[p.kind]?.major ?? false;
      const d = (major || pm) ? Math.max(minD, 24) : minD;
      if (Math.abs(p.x - tx) < d && Math.abs(p.y - ty) < d && Math.hypot(p.x - tx, p.y - ty) < d) return false;
    }
    return true;
  }

  private addPoi(kind: string, c: number, regionId: number, rng: RNG, tag?: string): PoiPlan {
    const def = POI_BY_KEY[kind];
    const r = this.regions[regionId];
    const poi: PoiPlan = {
      id: this.pois.length,
      kind,
      name: '',
      x: (c % this.n) * MRES + 2,
      y: ((c / this.n) | 0) * MRES + 2,
      regionId,
      seed: rng.nextU32(),
      level: Math.max(1, r.level + rng.int(-1, 2) + (def.major ? 1 : 0)),
      hidden: !def.mapped,
      tag,
    };
    poi.name = poiName(kind, rng, r.name);
    // The four reliquaries are named for the Sunshard each one keeps.
    if (kind === 'reliquary' && tag) poi.name = `Reliquary of ${{ dawn: 'Dawn', tides: 'Tides', rime: 'Rime', embers: 'Embers' }[tag] ?? tag}`;
    this.pois.push(poi);
    return poi;
  }

  private findSite(regionIds: number[], def: PoiKindDef, rng: RNG, scoreFn?: (c: number) => number, tries = 140): { c: number; r: number } | null {
    // No candidate regions (a small world with no regions this deep): nothing to find.
    if (!regionIds.length) return null;
    let best: { c: number; r: number } | null = null, bs = -Infinity;
    for (let t = 0; t < tries; t++) {
      const rid = rng.pick(regionIds);
      const cells = this.regionCells[rid];
      if (!cells.length) continue;
      const c = cells[rng.int(0, cells.length - 1)];
      if (!this.poiSiteOk(c, def)) continue;
      const tx = (c % this.n) * MRES + 2, ty = ((c / this.n) | 0) * MRES + 2;
      if (!this.spacingOk(tx, ty, def.major)) continue;
      const s = scoreFn ? scoreFn(c) : rng.next();
      if (s > bs) { bs = s; best = { c, r: rid }; }
      if (!scoreFn) break;
    }
    return best;
  }

  poisStep(): void {
    this.markBlocked();
    const rng = this.rng.fork('pois');
    const regs = this.regions;
    const startS = this.settlements.find((s) => s.isStart)!;
    const W = this.n * MRES;
    const byBiome = (b: number, minDepth = 0, maxDepth = 99) => regs.filter((r) => r.biome === b && r.depth >= minDepth && r.depth <= maxDepth).map((r) => r.id);
    const anyDepth = (minDepth: number, maxDepth = 99) => regs.filter((r) => r.depth >= minDepth && r.depth <= maxDepth && r.depth < 999).map((r) => r.id);
    /** Regions at least this deep, or the deepest there are (small worlds may not reach the depth asked for). */
    const deep = (minDepth: number) => { for (let d = minDepth; d >= 0; d--) { const ids = anyDepth(d); if (ids.length) return ids; } return regs.map((r) => r.id); };
    // Maren Vey's watchtower — a short walk from the starting village.
    {
      const def = POI_BY_KEY.watchtower_vey;
      const near = regs.filter((r) => r.depth <= 1).map((r) => r.id);
      const site = this.findSite(near, def, rng, (c) => {
        const tx = (c % this.n) * MRES, ty = ((c / this.n) | 0) * MRES;
        const d = Math.hypot(tx - startS.x, ty - startS.y);
        return -Math.abs(d - 95);
      }, 600);
      // addPoi still draws the usual level, so everything generated after it is unchanged.
      if (site) this.addPoi('watchtower_vey', site.c, site.r, rng, 'main').level = VEY_TOWER_LEVEL;
    }
    // Reliquaries — one per Sunshard.
    const reliq: [string, number[]][] = [
      ['dawn', [...byBiome(B.Hollowpine, 1, 3), ...byBiome(B.Gravenmoor, 1, 3)]],
      ['tides', [...byBiome(B.Fen, 2), ...byBiome(B.Coast, 2)]],
      ['rime', [...byBiome(B.Frostmarch), ...byBiome(B.Highlands, 3)]],
      ['embers', byBiome(B.Cinderreach)],
    ];
    for (const [shard, cands] of reliq) {
      let pool = cands.length ? cands : deep(2);
      const def = POI_BY_KEY.reliquary;
      let site = this.findSite(pool, def, rng, (c) => -Math.abs(this.coastDist[c] - 14) * 0.1 + rng.next(), 500);
      if (!site) site = this.findSite(deep(1), def, rng, undefined, 800);
      if (site) this.addPoi('reliquary', site.c, site.r, rng, shard);
    }
    // The Hollow Observatory in the deepest Gloam.
    {
      const pool = byBiome(B.Gloamreach);
      const def = POI_BY_KEY.observatory;
      const site = this.findSite(pool.length ? pool : deep(4), def, rng, (c) => Math.hypot((c % this.n) * MRES - startS.x, ((c / this.n) | 0) * MRES - startS.y), 500)
        // The main quest needs it: anywhere at all, farthest from the start, before giving up.
        ?? this.findSite(regs.map((r) => r.id), def, rng, (c) => Math.hypot((c % this.n) * MRES - startS.x, ((c / this.n) | 0) * MRES - startS.y), 2000);
      if (site) this.addPoi('observatory', site.c, site.r, rng, 'main');
    }
    // Solmara itself.
    if (this.solmaraRegion >= 0) {
      const def = POI_BY_KEY.solmara;
      const R = regs[this.solmaraRegion];
      const site = this.findSite([R.id], def, rng, (c) => -Math.hypot((c % this.n) * MRES - R.cx, ((c / this.n) | 0) * MRES - R.cy), 600)
        ?? this.findSite(deep(4), def, rng, undefined, 800)
        ?? this.findSite(regs.map((r) => r.id), def, rng, undefined, 2000);
      if (site) this.addPoi('solmara', site.c, site.r, rng, 'main');
    }
    // Beacons: one per region, on high ground near its heart.
    for (const r of regs) {
      const def = POI_BY_KEY.beacon;
      const site = this.findSite([r.id], def, rng, (c) => this.elev[c] * 40 - Math.hypot((c % this.n) * MRES - r.cx, ((c / this.n) | 0) * MRES - r.cy) * 0.12, 120);
      if (site) this.addPoi('beacon', site.c, r.id, rng);
    }
    // Oathstones, roughly one per three regions, spread by depth.
    const oathRegions = rng.shuffle([...regs]).filter((_, i) => i % 3 === 0);
    // Guarantee one close to the start.
    if (!oathRegions.some((r) => r.depth <= 1)) oathRegions.unshift(regs[this.startRegion]);
    for (const r of oathRegions) {
      const site = this.findSite([r.id], POI_BY_KEY.oathstone, rng, undefined, 80);
      if (site) this.addPoi('oathstone', site.c, r.id, rng);
    }
    // General POIs.
    const generic = POI_KINDS.filter((k) => Object.keys(k.weights).length > 0);
    for (const r of regs) {
      const bkey = BIOME_BY_ID[r.biome].key;
      const tiles = r.area * MRES * MRES;
      const majorN = clamp(Math.round(tiles / 7500), 1, 5);
      const minorN = clamp(Math.round(tiles / 2600), 3, 14);
      for (const [count, major] of [[majorN, true], [minorN, false]] as [number, boolean][]) {
        for (let k = 0; k < count; k++) {
          const def = rng.weighted(generic.filter((d) => d.major === major && r.danger >= d.minDanger && r.danger <= d.maxDanger), (d) => d.weights[bkey] ?? d.weights['*'] ?? 0);
          if (!def) continue;
          let site = this.findSite([r.id], def, rng, undefined, 60);
          if (!site && def.rocky) {
            const relaxed = { ...def, rocky: false };
            site = this.findSite([r.id], relaxed, rng, undefined, 60);
          }
          if (site) this.addPoi(def.key, site.c, r.id, rng);
        }
      }
    }
    void W;
  }

  result(): WorldMacro {
    const startS = this.settlements.find((s) => s.isStart);
    const start = startS
      ? { x: startS.x, y: startS.y + 5, regionId: startS.regionId }
      : { x: (this.startCell % this.n) * MRES + 2, y: ((this.startCell / this.n) | 0) * MRES + 2, regionId: this.startRegion };
    return {
      settings: this.settings,
      seedNum: this.seedNum,
      size: this.n * MRES,
      n: this.n,
      elev: this.elev,
      moist: this.moist,
      temp: this.temp,
      mount: this.mount,
      land: this.land,
      region: this.region,
      coastDist: this.coastDist,
      regions: this.regions,
      rivers: this.rivers,
      roads: this.roads,
      settlements: this.settlements,
      pois: this.pois,
      start,
    };
  }
}

function poiName(kind: string, rng: RNG, regionName: string): string {
  const def = POI_BY_KEY[kind];
  if (def?.dungeon && kind !== 'reliquary' && kind !== 'observatory' && kind !== 'solmara' && kind !== 'rift') {
    return dungeonName(rng, def.dungeon);
  }
  switch (kind) {
    case 'ruins': return `Ruins of ${auricPlaceName(rng)}`;
    case 'watchtower': return `${rng.pick(['Grey', 'Old', 'Broken', 'Lonely', 'Ash', 'North', 'Crow\'s'])} Watch`;
    case 'camp_abandoned': return 'Abandoned Camp';
    case 'bandit_camp': return `${personName(rng, 'bandit').split(' ').pop()}'s Camp`;
    case 'shrine': return `Shrine of ${rng.pick(['the Last Dawn', 'Solenne', 'the Lantern', 'Small Mercies', 'the Wayfarer', 'Embers'])}`;
    case 'oathstone': return 'Oathstone';
    case 'standing_stones': return `The ${rng.pick(['Nine', 'Seven', 'Weeping', 'Silent', 'Crooked', 'Old'])} Stones`;
    case 'graveyard': return `${rng.pick(['Old', 'Paupers\'', 'Low', 'Hollow', 'Lantern'])} Graves`;
    case 'wreck': return 'Wrecked Caravan';
    case 'shipwreck': return `Wreck of the ${rng.pick(['Grey Gull', 'Salt Wife', 'Lantern', 'Morrow', 'Cinder Queen', 'Patience'])}`;
    case 'lair': return `${rng.pick(['Gnawbone', 'Bloodroot', 'Black', 'Howling', 'Hungry'])} Lair`;
    case 'ember_crater': return 'Ember Crater';
    case 'hermit': return `${personName(rng).split(' ')[0]}'s Hut`;
    case 'colossus': return 'Fallen Colossus';
    case 'giant_bones': return 'The Great Ribs';
    case 'rift': return 'Gloam Rift';
    case 'lost_village': return `${settlementName(rng)} (fallen)`;
    case 'farmstead': return `${personName(rng).split(' ')[1]} Farm`;
    case 'battlefield': return `Field of ${rng.pick(['Spears', 'Crows', 'the Fallen', 'Last Light', 'Iron'])}`;
    case 'cache': return 'Hidden Cache';
    case 'beacon': return `Beacon of ${regionName.replace(/^The /, '')}`;
    case 'watchtower_vey': return 'Vey\'s Watchtower';
    case 'reliquary': return 'Sealed Reliquary';
    case 'observatory': return 'The Hollow Observatory';
    case 'solmara': return 'Solmara, the Ash Capital';
    default: return def?.label ?? kind;
  }
}

/** Chaikin smoothing preserving endpoints, carrying widths along. */
export function smoothPolyline(pts: number[], widths: number[], iterations: number): Polyline {
  let p = pts, w = widths;
  for (let it = 0; it < iterations; it++) {
    const np: number[] = [p[0], p[1]], nw: number[] = [w[0]];
    const count = p.length / 2;
    for (let i = 0; i < count - 1; i++) {
      const ax = p[i * 2], ay = p[i * 2 + 1], bx = p[i * 2 + 2], by = p[i * 2 + 3];
      np.push(ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25, ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75);
      nw.push(w[i] * 0.75 + w[i + 1] * 0.25, w[i] * 0.25 + w[i + 1] * 0.75);
    }
    np.push(p[p.length - 2], p[p.length - 1]);
    nw.push(w[w.length - 1]);
    p = np;
    w = nw;
  }
  return { pts: p, widths: w };
}

export function* generateMacro(settings: WorldSettings): Generator<string, WorldMacro> {
  const b = new MacroBuilder(settings);
  yield 'Raising the land';
  b.elevation();
  b.landmass();
  yield 'Carving coastlines';
  b.computeCoastDistance();
  b.lakes();
  b.climate();
  yield 'Tracing rivers';
  b.riversStep();
  b.moisture();
  yield 'Drawing borders';
  b.regionsStep();
  b.biomes();
  yield 'Opening mountain passes';
  b.connectivity();
  yield 'Founding settlements';
  b.settlementsStep();
  yield 'Laying roads';
  b.roadsStep();
  yield 'Scattering ruins and secrets';
  b.poisStep();
  return b.result();
}

export function generateMacroSync(settings: WorldSettings): WorldMacro {
  const it = generateMacro(settings);
  for (;;) {
    const r = it.next();
    if (r.done) return r.value;
  }
}

export { BIOMES };
