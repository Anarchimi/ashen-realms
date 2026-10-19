import { G, GROUND_BY_ID, O, OBJ_BY_ID } from '../world/defs';
import { TILE } from '../world/tilemap';
import type { Actor } from './actor';
import type { Game } from './game';
import { LightSource } from './light';
import { dealHit } from './combat';

/**
 * Tile surfaces: fire, oil, water, ice, poison and webs. Fire spreads through
 * dry grass, heather and oil (not in rain), scorching the land permanently.
 */
export type SurfaceType = 'fire' | 'oil' | 'water' | 'ice' | 'poison' | 'web';

export interface Surface {
  type: SurfaceType;
  t: number;
  ownerId: number;
  power: number;
}

const MAX_SURFACES = 500;
const BURNABLE_OBJ = new Set(['tallgrass', 'drytuft', 'bush', 'fern', 'reeds', 'heatherbush', 'berrybush', 'cattail', 'haybale', 'log', 'thornbush']);

export function addSurface(g: Game, x: number, y: number, type: SurfaceType, dur: number, owner: Actor | null, power = 0): void {
  const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
  addSurfaceTile(g, tx, ty, type, dur, owner?.id ?? 0, power || (owner ? 2 + owner.level * 1.2 : 4));
}

export function addSurfaceTile(g: Game, tx: number, ty: number, type: SurfaceType, dur: number, ownerId: number, power: number): void {
  const map = g.map;
  if (!map.inBounds(tx, ty)) return;
  if (g.surfaces.size >= MAX_SURFACES && type === 'fire') return;
  const i = ty * map.w + tx;
  const gr = GROUND_BY_ID[map.ground[i]];
  if (map.wall[i]) return;
  const cur = g.surfaces.get(i);
  if (type === 'fire') {
    if (gr.liquid || g.raining()) return;
    if (cur?.type === 'water' || cur?.type === 'ice') { g.surfaces.delete(i); return; }
    if (cur?.type === 'oil') { dur *= 1.6; power *= 1.5; }
  }
  if (type === 'water' && cur?.type === 'fire') { g.surfaces.delete(i); return; }
  if (type === 'ice' && cur?.type === 'fire') { g.surfaces.delete(i); return; }
  if (cur && cur.type === type) { cur.t = Math.max(cur.t, dur); cur.power = Math.max(cur.power, power); return; }
  g.surfaces.set(i, { type, t: dur, ownerId, power });
}

export function igniteGround(g: Game, x: number, y: number, r: number): void {
  const tx0 = Math.floor((x - r) / TILE), tx1 = Math.floor((x + r) / TILE);
  const ty0 = Math.floor((y - r) / TILE), ty1 = Math.floor((y + r) / TILE);
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
    const i = ty * g.map.w + tx;
    if (!g.map.inBounds(tx, ty)) continue;
    const s = g.surfaces.get(i);
    if (s?.type === 'oil' || flammableTile(g, tx, ty)) addSurfaceTile(g, tx, ty, 'fire', 4 + g.rng.next() * 2, 0, 5 + g.player.level);
  }
}

function flammableTile(g: Game, tx: number, ty: number): boolean {
  const i = ty * g.map.w + tx;
  if (GROUND_BY_ID[g.map.ground[i]].flammable) return true;
  const o = g.map.obj[i];
  return !!o && BURNABLE_OBJ.has(OBJ_BY_ID[o].key);
}

let tickT = 0;
export function updateSurfaces(g: Game, dt: number): void {
  if (!g.surfaces.size) return;
  tickT -= dt;
  const doTick = tickT <= 0;
  if (doTick) tickT = 0.25;
  const map = g.map;
  const rain = g.raining();
  const spread: [number, number][] = [];
  for (const [i, s] of g.surfaces) {
    s.t -= dt * (rain && s.type === 'fire' ? 3 : 1);
    if (s.t <= 0) {
      g.surfaces.delete(i);
      if (s.type === 'fire') scorch(g, i % map.w, Math.floor(i / map.w));
      continue;
    }
    if (!doTick) continue;
    const tx = i % map.w, ty = Math.floor(i / map.w);
    if (s.type === 'fire' && !rain && g.surfaces.size < MAX_SURFACES) {
      const wind = g.windDir();
      for (let k = 0; k < 4; k++) {
        const dx = k === 0 ? 1 : k === 1 ? -1 : 0, dy = k === 2 ? 1 : k === 3 ? -1 : 0;
        const nx = tx + dx, ny = ty + dy;
        if (!map.inBounds(nx, ny)) continue;
        const ni = ny * map.w + nx;
        if (g.surfaces.get(ni)?.type === 'fire') continue;
        const ns = g.surfaces.get(ni);
        const downwind = dx * wind[0] + dy * wind[1] > 0.3 ? 2.2 : 0.7;
        const chance = ns?.type === 'oil' ? 0.9 : flammableTile(g, nx, ny) ? 0.08 * downwind * (g.dryWeather() ? 1.6 : 1) : 0;
        if (chance > 0 && g.rng.chance(chance)) spread.push([nx, ny]);
      }
    }
  }
  for (const [x, y] of spread) addSurfaceTile(g, x, y, 'fire', 3 + g.rng.next() * 3, 0, 4 + g.player.level * 0.8);
  if (!doTick) return;
  // Effects on actors.
  for (const a of g.actors) {
    if (a.dead || a.tags.has('flying')) continue;
    const i = Math.floor(a.y / TILE) * map.w + Math.floor(a.x / TILE);
    const s = g.surfaces.get(i);
    if (!s) continue;
    switch (s.type) {
      case 'fire':
        if (a.isPlayer && g.playerFireImmune()) break;
        g.applyStatusTo(a, 'burning', s.ownerId ? g.actorById(s.ownerId) : null, s.power, 3);
        dealHit(g, s.ownerId ? g.actorById(s.ownerId) : null, a, { dmg: { fire: s.power * 0.25 }, kind: 'env', crit: false, canBlock: false, quiet: true });
        break;
      case 'oil': g.applyStatusTo(a, 'oiled', null, 1, 12); break;
      case 'water': g.applyStatusTo(a, 'wet', null, 1, 8); break;
      case 'poison': g.applyStatusTo(a, 'poisoned', null, s.power, 3); break;
      case 'web': g.applyStatusTo(a, 'webbed', null, 1, 1.2); break;
      case 'ice': break;
    }
  }
}

/** Burned ground stays burned. */
function scorch(g: Game, tx: number, ty: number): void {
  const map = g.map;
  const i = ty * map.w + tx;
  const gid = map.ground[i];
  if (gid === G.DryGrass || gid === G.Heather || gid === G.Grass || gid === G.Moss) map.setGround(tx, ty, g.rng.chance(0.7) ? G.Ash : G.Dirt);
  const o = map.obj[i];
  if (o) {
    const def = OBJ_BY_ID[o];
    if (BURNABLE_OBJ.has(def.key)) map.setObj(tx, ty, 0);
    else if (def.kind === 'tree' && def.flammable && g.rng.chance(0.5)) map.setObj(tx, ty, O.charred, map.objVar[i] & 0xf0);
  }
}

export function surfaceLights(g: Game): LightSource[] {
  const out: LightSource[] = [];
  let n = 0;
  for (const [i, s] of g.surfaces) {
    if (s.type !== 'fire') continue;
    if ((n++ & 1) === 1) continue;
    out.push({ x: (i % g.map.w) * TILE + 8, y: Math.floor(i / g.map.w) * TILE + 8, r: 3 * TILE, i: 0.6, color: 0xff7a30, flicker: 0.3 });
  }
  return out;
}
