import { valueNoise } from '../core/noise';
import { A, PAL, Packed, mix, shade } from '../gfx/color';
import { bayer } from '../gfx/pixmap';
import { GROUND_BY_ID, OBJ_BY_ID } from '../world/defs';
import { CHUNK, TILE, TileMap } from '../world/tilemap';
import { objArt } from './artcache';
import { WALL_H, wallTopColor } from './art/walls';
import { GroundFn } from './groundstyle';

/**
 * Renders one chunk's ground layer (terrain blending, shore foam, ambient
 * occlusion, object shadows, flat decals and baked wall interiors) into a
 * 512x512 pixel buffer.
 */
export const CHUNK_PX = CHUNK * TILE;

const PRIORITY: number[] = [];
const LIQUID: boolean[] = [];
const maxId = 64;
for (let i = 0; i < maxId; i++) {
  const g = GROUND_BY_ID[i];
  PRIORITY[i] = g ? g.priority : 0;
  LIQUID[i] = g ? !!g.liquid : false;
}

const FOAM = PAL.water[6];

/**
 * A chunk being rendered. The ground pass (most of the cost: per-pixel noise)
 * runs a few tile rows at a time so streaming never stalls a frame; the cheap
 * finishing passes (AO, shadows, decals, wall tops) run when the last row is done.
 */
export interface ChunkJob {
  map: TileMap;
  cx: number;
  cy: number;
  tg: Uint8Array;
  tw: Uint8Array;
  out: Uint32Array;
  /** Next tile row of the ground pass. */
  row: number;
}

const M = CHUNK + 2;
// Scratch for blending (avoids two allocations per blended pixel).
const MATS = new Int32Array(4);
const WS = new Float64Array(4);

export function beginChunk(map: TileMap, cx: number, cy: number, out: Uint32Array): ChunkJob {
  const tg = new Uint8Array(M * M);
  const tw = new Uint8Array(M * M);
  const bx = cx * CHUNK - 1, by = cy * CHUNK - 1;
  for (let y = 0; y < M; y++) {
    for (let x = 0; x < M; x++) {
      const wx = bx + x, wy = by + y;
      tg[y * M + x] = map.groundAt(wx, wy);
      tw[y * M + x] = map.wallAt(wx, wy);
    }
  }
  return { map, cx, cy, tg, tw, out, row: 0 };
}

/** Render up to `rows` more tile rows; returns true once the chunk is complete. */
export function stepChunk(job: ChunkJob, styles: GroundFn[], rows: number): boolean {
  const end = Math.min(CHUNK, job.row + rows);
  groundRows(job, styles, job.row, end);
  job.row = end;
  if (job.row < CHUNK) return false;
  finishChunk(job);
  return true;
}

export function renderChunk(map: TileMap, cx: number, cy: number, styles: GroundFn[], out: Uint32Array): void {
  stepChunk(beginChunk(map, cx, cy, out), styles, CHUNK);
}

function groundRows(job: ChunkJob, styles: GroundFn[], ty0: number, ty1: number): void {
  const { cx, cy, tg, out } = job;
  const bx = cx * CHUNK - 1, by = cy * CHUNK - 1;
  const px0 = cx * CHUNK_PX, py0 = cy * CHUNK_PX;
  for (let ty = ty0; ty < ty1; ty++) {
    for (let tx = 0; tx < CHUNK; tx++) {
      for (let q = 0; q < 4; q++) {
        const qx = q & 1, qy = q >> 1;
        // Local margin coords of the top-left tile of this quadrant's 2x2 neighbourhood.
        const ax = tx + qx, ay = ty + qy;
        const g00 = tg[ay * M + ax], g10 = tg[ay * M + ax + 1], g01 = tg[(ay + 1) * M + ax], g11 = tg[(ay + 1) * M + ax + 1];
        const uniform = g00 === g10 && g00 === g01 && g00 === g11;
        const f00 = styles[g00];
        for (let ly = 0; ly < 8; ly++) {
          const py = ty * 16 + qy * 8 + ly;
          const wy = py0 + py;
          const v = ((wy - 8) / 16) - (by + ay);
          let row = py * CHUNK_PX + tx * 16 + qx * 8;
          for (let lx = 0; lx < 8; lx++, row++) {
            const wx = px0 + tx * 16 + qx * 8 + lx;
            if (uniform) {
              out[row] = f00(wx, wy);
              continue;
            }
            const u = ((wx - 8) / 16) - (bx + ax);
            const w00 = (1 - u) * (1 - v), w10 = u * (1 - v), w01 = (1 - u) * v, w11 = u * v;
            // Accumulate per material.
            let best = g00, bestW = -1e9, second = -1e9, secondG = g00;
            const mats = MATS, ws = WS;
            mats[0] = g00; mats[1] = g10; mats[2] = g01; mats[3] = g11;
            ws[0] = w00; ws[1] = w10; ws[2] = w01; ws[3] = w11;
            for (let k = 0; k < 4; k++) {
              const m = mats[k];
              let dup = false;
              for (let j = 0; j < k; j++) if (mats[j] === m) { dup = true; break; }
              if (dup) continue;
              let W = 0;
              for (let j = k; j < 4; j++) if (mats[j] === m) W += ws[j];
              W += PRIORITY[m] * 0.004 + (valueNoise(wx / 4.5 + m * 7.13, wy / 4.5 - m * 3.71, 777) - 0.5) * 0.42;
              if (W > bestW) { second = bestW; secondG = best; bestW = W; best = m; }
              else if (W > second) { second = W; secondG = m; }
            }
            let c = styles[best](wx, wy);
            const margin = bestW - second;
            if (LIQUID[best] && !LIQUID[secondG]) {
              if (margin < 0.06) c = (bayer(wx, wy) < 0.6) ? FOAM : mix(c, FOAM, 0.5);
            } else if (!LIQUID[best] && LIQUID[secondG]) {
              if (margin < 0.07) c = shade(c, 0.72);
            } else if (margin < 0.025) {
              c = shade(c, 0.86);
            }
            out[row] = c;
          }
        }
      }
    }
  }
}

function finishChunk(job: ChunkJob): void {
  const { map, cx, cy, tw, out } = job;
  const px0 = cx * CHUNK_PX, py0 = cy * CHUNK_PX;
  // ---------------------------------------------------------------- AO near walls
  for (let ty = 0; ty < CHUNK; ty++) {
    for (let tx = 0; tx < CHUNK; tx++) {
      const mx = tx + 1, my = ty + 1;
      if (tw[my * M + mx]) continue;
      const north = tw[(my - 1) * M + mx] !== 0;
      const west = tw[my * M + mx - 1] !== 0;
      if (!north && !west) continue;
      for (let ly = 0; ly < 16; ly++) {
        for (let lx = 0; lx < 16; lx++) {
          let f = 1;
          if (north && ly < 4) f = Math.min(f, [0.55, 0.68, 0.8, 0.9][ly]);
          if (west && lx < 3) f = Math.min(f, [0.7, 0.82, 0.92][lx]);
          if (f < 1) {
            const i = (ty * 16 + ly) * CHUNK_PX + tx * 16 + lx;
            out[i] = shade(out[i], f);
          }
        }
      }
    }
  }
  // ---------------------------------------------------------------- shadows & decals
  const blit = (pm: { w: number; h: number; data: Uint32Array }, dx: number, dy: number) => {
    for (let y = 0; y < pm.h; y++) {
      const oy = dy + y;
      if (oy < 0 || oy >= CHUNK_PX) continue;
      for (let x = 0; x < pm.w; x++) {
        const ox = dx + x;
        if (ox < 0 || ox >= CHUNK_PX) continue;
        const c = pm.data[y * pm.w + x];
        const a = A(c);
        if (a === 0) continue;
        const i = oy * CHUNK_PX + ox;
        out[i] = a === 255 ? c : mix(out[i], c | 0xff000000, a / 255);
      }
    }
  };
  const shadow = (cxp: number, cyp: number, rx: number, ry: number, strength: number) => {
    for (let y = Math.floor(cyp - ry); y <= Math.ceil(cyp + ry); y++) {
      if (y < 0 || y >= CHUNK_PX) continue;
      for (let x = Math.floor(cxp - rx); x <= Math.ceil(cxp + rx); x++) {
        if (x < 0 || x >= CHUNK_PX) continue;
        const nx = (x + 0.5 - cxp) / rx, ny = (y + 0.5 - cyp) / ry;
        const d = nx * nx + ny * ny;
        if (d > 1) continue;
        if (d > 0.7 && bayer(x, y) < (d - 0.7) / 0.3) continue;
        const i = y * CHUNK_PX + x;
        out[i] = shade(out[i], strength);
      }
    }
  };
  // Include a margin of tiles so shadows/decals crossing chunk borders are drawn.
  for (let ty = -2; ty < CHUNK + 2; ty++) {
    for (let tx = -2; tx < CHUNK + 2; tx++) {
      const wtx = cx * CHUNK + tx, wty = cy * CHUNK + ty;
      if (!map.inBounds(wtx, wty)) continue;
      const i = wty * map.w + wtx;
      const o = map.obj[i];
      if (!o) continue;
      const def = OBJ_BY_ID[o];
      const st = map.objState.get(i);
      const lx = tx * 16, ly = ty * 16;
      if (def.tall) {
        if (def.kind === 'door') continue;
        const art = objArt(o, map.objVar[i] & 15, st);
        if (def.kind === 'tree') {
          if (st !== undefined && st > 0) continue; // felled
          const rx = Math.min(16, art.pm.w * 0.42);
          shadow(lx + 11, ly + 10, rx, rx * 0.42, 0.68);
        } else {
          const rx = Math.min(12, Math.max(3, art.pm.w * 0.36));
          shadow(lx + 9, ly + 13, rx, Math.max(1.6, rx * 0.4), 0.7);
        }
      } else {
        if (def.kind === 'herb' && st !== undefined && st > 0) continue; // harvested
        const art = objArt(o, map.objVar[i] & 15, st);
        const jx = ((map.objVar[i] >> 4) & 3) - 1, jy = ((map.objVar[i] >> 6) & 3) - 1;
        blit(art.pm, lx + 8 - art.ax + jx, ly + 8 - art.ay + jy);
      }
    }
  }
  // ---------------------------------------------------------------- baked wall interiors
  for (let ty = 0; ty <= CHUNK; ty++) {
    for (let tx = 0; tx < CHUNK; tx++) {
      const mx = tx + 1, my = ty + 1;
      const w = tw[my * M + mx];
      if (!w) continue;
      const n = tw[(my - 1) * M + mx] !== 0;
      const s = my + 1 < M ? tw[(my + 1) * M + mx] !== 0 : map.wallAt(cx * CHUNK + tx, cy * CHUNK + ty + 1) !== 0;
      if (!n || !s) continue; // edge walls are sprites
      const e = tw[my * M + mx + 1] !== 0, wv = tw[my * M + mx - 1] !== 0;
      const ox = tx * 16, oy = ty * 16 - WALL_H;
      for (let y = 0; y < 16; y++) {
        const py = oy + y;
        if (py < 0 || py >= CHUNK_PX) continue;
        for (let x = 0; x < 16; x++) {
          let c: Packed = wallTopColor(w, px0 + ox + x, py0 + oy + y + WALL_H);
          if (!wv && x === 0) c = PAL.ink;
          else if (!wv && x === 1) c = shade(c, 1.15);
          if (!e && x === 15) c = PAL.ink;
          else if (!e && x === 14) c = shade(c, 0.8);
          out[py * CHUNK_PX + ox + x] = c;
        }
      }
    }
  }
}
