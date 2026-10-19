import { MinHeap } from '../core/heap';
import { TILE, TileMap } from '../world/tilemap';
import { objRadius, tileBlocks } from './physics';

/**
 * Bounded A* over the tile grid (8-way, no corner cutting). Used for NPC
 * errands and other short trips where steering alone gets stuck on walls.
 */
const N8: [number, number, number][] = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [-1, 1, 1.414], [1, -1, 1.414], [-1, -1, 1.414]];

function costAt(map: TileMap, x: number, y: number): number {
  if (tileBlocks(map, x, y, true)) return Infinity;
  // Solid props (trunks, barrels, wells) block the tile's centre, where paths run.
  const r = objRadius(map, x, y);
  return r >= 4 ? Infinity : r > 0 ? 3 : 1;
}

/** Returns tile waypoints from start to goal (excluding the start), or null. */
export function findPath(map: TileMap, sx: number, sy: number, gx: number, gy: number, maxNodes = 4000): [number, number][] | null {
  if (!map.inBounds(gx, gy) || tileBlocks(map, gx, gy, true)) return null;
  if (sx === gx && sy === gy) return [];
  const w = map.w;
  const open = new MinHeap(256);
  const gScore = new Map<number, number>();
  const came = new Map<number, number>();
  const start = sy * w + sx, goal = gy * w + gx;
  const h = (x: number, y: number) => {
    const dx = Math.abs(x - gx), dy = Math.abs(y - gy);
    return Math.max(dx, dy) + 0.414 * Math.min(dx, dy);
  };
  gScore.set(start, 0);
  open.push(start, h(sx, sy));
  let expanded = 0;
  while (open.size > 0) {
    const cur = open.pop();
    if (cur === goal) break;
    if (++expanded > maxNodes) return null;
    const cx = cur % w, cy = (cur / w) | 0;
    const cg = gScore.get(cur)!;
    for (const [dx, dy, step] of N8) {
      const nx = cx + dx, ny = cy + dy;
      if (!map.inBounds(nx, ny)) continue;
      // The goal itself may hold a prop (a chest, a lever); stopping beside it is the point.
      const c = nx === gx && ny === gy ? 1 : costAt(map, nx, ny);
      if (c === Infinity) continue;
      // No diagonal squeezing between two blocked tiles.
      if (dx && dy && (costAt(map, cx + dx, cy) === Infinity || costAt(map, cx, cy + dy) === Infinity)) continue;
      const ni = ny * w + nx;
      const ng = cg + step * c;
      if (ng < (gScore.get(ni) ?? Infinity)) {
        gScore.set(ni, ng);
        came.set(ni, cur);
        open.push(ni, ng + h(nx, ny));
      }
    }
  }
  if (!came.has(goal)) return null;
  const out: [number, number][] = [];
  let c = goal;
  while (c !== start) {
    out.push([c % w, (c / w) | 0]);
    c = came.get(c)!;
  }
  out.reverse();
  return smooth(map, out, sx, sy);
}

/** Drop waypoints that can be skipped with a clear straight line. */
function smooth(map: TileMap, pts: [number, number][], sx: number, sy: number): [number, number][] {
  if (pts.length < 3) return pts;
  const out: [number, number][] = [];
  let ax = sx, ay = sy;
  let i = 0;
  while (i < pts.length) {
    let j = pts.length - 1;
    while (j > i && !clearLine(map, ax, ay, pts[j][0], pts[j][1])) j--;
    out.push(pts[j]);
    [ax, ay] = pts[j];
    i = j + 1;
  }
  return out;
}

/** A straight walk between tile centres is clear for a body about half a tile wide. */
function clearLine(map: TileMap, x0: number, y0: number, x1: number, y1: number): boolean {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 4;
  for (let k = 1; k < n; k++) {
    const t = k / n;
    const cx = x0 + 0.5 + (x1 - x0) * t, cy = y0 + 0.5 + (y1 - y0) * t;
    for (const [ox, oy] of [[-0.32, -0.32], [0.32, -0.32], [-0.32, 0.32], [0.32, 0.32]]) {
      if (costAt(map, Math.floor(cx + ox), Math.floor(cy + oy)) > 1) return false;
    }
  }
  return true;
}

/** A path being followed by an actor, in pixel waypoints. */
export interface PathFollow {
  pts: [number, number][];
  i: number;
  goalX: number;
  goalY: number;
}

export function makeFollow(map: TileMap, x: number, y: number, goalX: number, goalY: number): PathFollow | null {
  const p = findPath(map, Math.floor(x / TILE), Math.floor(y / TILE), Math.floor(goalX / TILE), Math.floor(goalY / TILE));
  if (!p) return null;
  const pts = p.map(([tx, ty]) => [tx * TILE + 8, ty * TILE + 8] as [number, number]);
  if (pts.length) pts[pts.length - 1] = [goalX, goalY];
  return { pts, i: 0, goalX, goalY };
}
