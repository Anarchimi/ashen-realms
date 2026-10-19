import { GROUND_BY_ID, OBJ_BY_ID } from '../world/defs';
import { TILE, TileMap } from '../world/tilemap';

/**
 * Circle-vs-world collision. Actors are circles at their feet; tiles are boxes;
 * solid objects (trunks, rocks) are circles at the tile's foot point.
 */
export interface Body {
  x: number;
  y: number;
  radius: number;
}

export const OBJ_FOOT_Y = 12;

export function tileBlocks(map: TileMap, tx: number, ty: number, ignoreDoors = true): boolean {
  if (!map.inBounds(tx, ty)) return true;
  const i = ty * map.w + tx;
  if (map.wall[i]) return true;
  const g = GROUND_BY_ID[map.ground[i]];
  if (!g.walk) return true;
  const o = map.obj[i];
  if (o) {
    const d = OBJ_BY_ID[o];
    if (d.solid === 99) {
      if (d.kind === 'door') {
        if (d.key === 'door') return !ignoreDoors;
        return map.objState.get(i) !== 1;
      }
      return true;
    }
  }
  return false;
}

/** Radius of a solid object circle at a tile, 0 if none. */
export function objRadius(map: TileMap, tx: number, ty: number): number {
  const o = map.obj[ty * map.w + tx];
  if (!o) return 0;
  const d = OBJ_BY_ID[o];
  if (d.solid <= 0 || d.solid === 99) return 0;
  if (d.kind === 'tree') {
    const st = map.objState.get(ty * map.w + tx);
    if (st !== undefined && st > 0) return 3; // stump
  }
  return d.solid;
}

function resolveCircleRect(b: Body, rx: number, ry: number, rw: number, rh: number): boolean {
  const cx = Math.max(rx, Math.min(b.x, rx + rw));
  const cy = Math.max(ry, Math.min(b.y, ry + rh));
  const dx = b.x - cx, dy = b.y - cy;
  const d2 = dx * dx + dy * dy;
  if (d2 >= b.radius * b.radius) return false;
  if (d2 > 1e-9) {
    const d = Math.sqrt(d2);
    const push = b.radius - d;
    b.x += (dx / d) * push;
    b.y += (dy / d) * push;
  } else {
    // Centre inside the box: push out along the shortest axis.
    const left = b.x - rx, right = rx + rw - b.x, top = b.y - ry, bottom = ry + rh - b.y;
    const m = Math.min(left, right, top, bottom);
    if (m === left) b.x = rx - b.radius;
    else if (m === right) b.x = rx + rw + b.radius;
    else if (m === top) b.y = ry - b.radius;
    else b.y = ry + rh + b.radius;
  }
  return true;
}

function resolveCircleCircle(b: Body, ox: number, oy: number, or: number): boolean {
  const dx = b.x - ox, dy = b.y - oy;
  const rr = b.radius + or;
  const d2 = dx * dx + dy * dy;
  if (d2 >= rr * rr) return false;
  const d = Math.sqrt(d2) || 0.001;
  const push = rr - d;
  b.x += (dx / d) * push;
  b.y += (dy / d) * push;
  return true;
}

/** Nearest tile (centre, in pixels) a body can stand on, searching rings out to `maxR` tiles. */
export function openSpotNear(map: TileMap, x: number, y: number, maxR = 6, passDoors = true): { x: number; y: number } | null {
  const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
  let best: { x: number; y: number } | null = null, bd = Infinity;
  for (let r = 0; r <= maxR; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const nx = tx + dx, ny = ty + dy;
        if (!map.inBounds(nx, ny) || tileBlocks(map, nx, ny, passDoors) || objRadius(map, nx, ny) >= 4) continue;
        const cx = nx * TILE + 8, cy = ny * TILE + 8;
        const d = (cx - x) ** 2 + (cy - y) ** 2;
        if (d < bd) { bd = d; best = { x: cx, y: cy }; }
      }
    }
    if (best) return best;
  }
  return null;
}

/** Resolve a body against static geometry. Returns true if it touched anything. */
export function resolveStatic(map: TileMap, b: Body, passDoors = true): boolean {
  let hit = false;
  // A body whose centre ended up inside solid tiles (spawned on a wall, knocked into a
  // doorway as a gate shut) cannot be pushed out reliably box by box: lift it to open ground.
  if (tileBlocks(map, Math.floor(b.x / TILE), Math.floor(b.y / TILE), passDoors)) {
    const spot = openSpotNear(map, b.x, b.y, 4, passDoors);
    if (spot) {
      b.x = spot.x;
      b.y = spot.y;
      hit = true;
    }
  }
  for (let iter = 0; iter < 3; iter++) {
    let any = false;
    const x0 = Math.floor((b.x - b.radius - 8) / TILE), x1 = Math.floor((b.x + b.radius + 8) / TILE);
    const y0 = Math.floor((b.y - b.radius - 8) / TILE), y1 = Math.floor((b.y + b.radius + 8) / TILE);
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        if (tileBlocks(map, tx, ty, passDoors)) {
          if (resolveCircleRect(b, tx * TILE, ty * TILE, TILE, TILE)) any = true;
        } else if (map.inBounds(tx, ty)) {
          const r = objRadius(map, tx, ty);
          if (r > 0 && resolveCircleCircle(b, tx * TILE + 8, ty * TILE + OBJ_FOOT_Y, r)) any = true;
        }
      }
    }
    if (!any) break;
    hit = true;
  }
  return hit;
}

/** Move a body by (dx, dy) with sub-stepping and sliding. */
export function moveBody(map: TileMap, b: Body, dx: number, dy: number, passDoors = true): boolean {
  const dist = Math.hypot(dx, dy);
  const steps = Math.max(1, Math.ceil(dist / 4));
  let hit = false;
  for (let s = 0; s < steps; s++) {
    b.x += dx / steps;
    b.y += dy / steps;
    if (resolveStatic(map, b, passDoors)) hit = true;
  }
  return hit;
}

/** Is a point inside solid geometry (for projectiles)? */
export function pointBlocked(map: TileMap, x: number, y: number, hitObjects = true): boolean {
  const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
  if (!map.inBounds(tx, ty)) return true;
  const i = ty * map.w + tx;
  if (map.wall[i]) return true;
  const o = map.obj[i];
  if (o) {
    const d = OBJ_BY_ID[o];
    if (d.solid === 99 && !(d.kind === 'door' && d.key === 'door')) return d.kind !== 'door' || map.objState.get(i) !== 1;
    if (hitObjects && d.solid > 0) {
      const ox = tx * TILE + 8, oy = ty * TILE + OBJ_FOOT_Y;
      // Projectiles fly at chest height; trunks catch them over their full sprite base.
      if ((x - ox) ** 2 + ((y - oy) * 0.8) ** 2 < (d.solid + 1) ** 2) return true;
    }
  }
  return false;
}

/** Ground under a point. */
export function groundAtPx(map: TileMap, x: number, y: number): number {
  return map.groundAt(Math.floor(x / TILE), Math.floor(y / TILE));
}
