import { dist } from '../core/math';
import type { RNG } from '../core/rng';
import { BIOME_BY_ID } from '../data/biomes';
import { CREATURE_BY_ID, ELITE_LEADERS, FACTION_GROUPS, SPAWN_TABLES, SpawnGroup } from '../data/creatures';
import { F_NOSPAWN, F_SETTLE, F_STRUCT, TILE } from '../world/tilemap';
import type { PoiPlan } from '../world/macro';
import type { Actor } from './actor';
import type { Game } from './game';
import { Rank } from './creatures';
import { passable } from './util';
import { openSpotNear } from './physics';

/**
 * Populates the world around the player: ambient wildlife and monsters by
 * biome and time of day, and garrisons at points of interest.
 */
export interface PoiState {
  discovered: boolean;
  /** Day each marker was cleared (or -1). */
  cleared: number[];
  active: boolean;
  completed?: boolean;
}

const AMBIENT_RADIUS = 34 * TILE;
const DESPAWN_RADIUS = 48 * TILE;
const POI_ACTIVATE = 36 * TILE;
const POI_DEACTIVATE = 56 * TILE;
/** How far a POI's guards may stand from its centre: they are placed before any of them could be seen. */
const POI_SPREAD = 14 * TILE;
const MARKER_RESPAWN_DAYS = 4;

let packCounter = 1;

/** How far from the first village the starting country reaches, in tiles (Vey's camp is about 95 away). */
export const START_COUNTRY_R = 130;
/** The strongest a place's guards (or a dungeon's first floor) are in the starting country; wanderers one level less. */
export const START_LEVEL = 4;

/**
 * The starting country: the first region (the only one of danger 1) and the
 * land within START_COUNTRY_R of the first village. The story's first steps
 * lead there, and the regions next door are level 6. Their borders are warped
 * against the plan, so a place standing in the Weald could carry level 6 to 8,
 * and creatures from across a border wander in at their own land's level.
 * In the starting country nothing is stronger than START_LEVEL.
 */
export function inStartCountry(g: Game, x: number, y: number): boolean {
  if ((g.regionAt(x, y)?.danger ?? 2) <= 1) return true;
  const s = g.world.macro.settlements.find((v) => v.isStart);
  return !!s && dist(x, y, s.x * TILE + 8, s.y * TILE + 8) < START_COUNTRY_R * TILE;
}

/** The level a place's guards and depths fight at: its own, but at most START_LEVEL in the starting country. */
export function placeLevel(g: Game, poi: PoiPlan): number {
  return inStartCountry(g, poi.x * TILE + 8, poi.y * TILE + 8) ? Math.min(poi.level, START_LEVEL) : poi.level;
}

export function poiState(g: Game, id: number): PoiState {
  let s = g.poiStates.get(id);
  if (!s) {
    s = { discovered: false, cleared: [], active: false };
    g.poiStates.set(id, s);
  }
  return s;
}

function tableFor(g: Game, biomeKey: string): SpawnGroup[] {
  const t = SPAWN_TABLES[biomeKey] ?? SPAWN_TABLES.hollowpine;
  return g.time.isNight ? t.night : t.day;
}

/**
 * Spawn a group around a point. `rng` decides its size and layout: dungeon floors
 * pass a per-marker stream so a floor rebuilt after loading holds the same foes.
 */
export function spawnGroup(g: Game, group: SpawnGroup, x: number, y: number, level: number, key: string, opts: { elite?: boolean; champion?: boolean; rng?: RNG } = {}): Actor[] {
  const rng = opts.rng ?? g.rng;
  const out: Actor[] = [];
  // Markers can sit on rubble or walls stamped later; gather the group on open ground nearby.
  const base = openSpotNear(g.map, x, y) ?? { x, y };
  x = base.x;
  y = base.y;
  const packId = packCounter++;
  let promoted = false;
  for (const [id, lo, hi] of group.members) {
    const n = rng.int(lo, hi);
    for (let k = 0; k < n; k++) {
      const ang = rng.next() * Math.PI * 2, r = 6 + rng.next() * 22;
      let sx = x + Math.cos(ang) * r, sy = y + Math.sin(ang) * r;
      if (!passable(g.map, sx, sy)) { sx = x; sy = y; }
      let rank: Rank = 'normal';
      if (!promoted && opts.champion) { rank = 'champion'; promoted = true; }
      else if (!promoted && opts.elite) { rank = 'elite'; promoted = true; }
      const def = CREATURE_BY_ID[id];
      const a = g.spawnCreature(id, sx, sy, level + (rank !== 'normal' ? 1 : 0), { rank, spawnKey: key, packId, hidden: def?.behavior === 'ambusher' && rng.chance(0.7) });
      out.push(a);
    }
  }
  return out;
}

export function updateSpawner(g: Game, dt: number): void {
  g.spawnTimer -= dt;
  if (g.spawnTimer > 0) return;
  g.spawnTimer = 1.2;
  const p = g.player;
  // Despawn distant transient creatures.
  for (const a of g.actors) {
    if (a.isPlayer || a.dead || a.ownerId) continue;
    const d = dist(a.x, a.y, p.x, p.y);
    if (a.spawnKey === 'amb' && d > DESPAWN_RADIUS && !g.inView(a.x, a.y, 4 * TILE)) g.despawn(a, false);
  }
  if (g.inDungeon) return;
  updatePois(g);
  // Ambient population.
  const region = g.currentRegion();
  if (!region) return;
  const biome = BIOME_BY_ID[region.biome];
  let count = 0;
  for (const a of g.actors) if (!a.dead && a.spawnKey === 'amb' && dist(a.x, a.y, p.x, p.y) < AMBIENT_RADIUS * 1.3) count++;
  const pi = Math.floor(p.y / TILE) * g.map.w + Math.floor(p.x / TILE);
  const inSettlement = (g.map.flags[pi] & F_SETTLE) !== 0;
  const target = inSettlement ? 1 : (g.time.isNight ? 7 : 5) + (region.danger >= 4 ? 1 : 0) - (g.beaconLitIn(region.id) && g.time.isNight ? 3 : 0);
  if (count >= target || g.rng.chance(0.45)) return;
  // Find a spawn point out of sight: past the screen's edge when the camera is zoomed out.
  for (let attempt = 0; attempt < 8; attempt++) {
    const ang = g.rng.next() * Math.PI * 2;
    const r = g.offscreenRadius(p.x, p.y, ang, (22 + g.rng.next() * 9) * TILE);
    if (r > AMBIENT_RADIUS * 1.3) continue;
    const x = p.x + Math.cos(ang) * r, y = p.y + Math.sin(ang) * r;
    const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
    if (!g.map.inBounds(tx, ty) || !passable(g.map, x, y)) continue;
    const f = g.map.flags[ty * g.map.w + tx];
    if (f & (F_SETTLE | F_STRUCT | F_NOSPAWN)) continue;
    const reg = g.regionAt(x, y);
    if (!reg) continue;
    const b = BIOME_BY_ID[reg.biome];
    // What wanders into the starting country from the lands beyond comes at its measure.
    const gentle = reg.danger > 1 && (region.danger <= 1 || inStartCountry(g, x, y));
    const danger = gentle ? 1 : reg.danger;
    const pool = tableFor(g, b.key).filter((gr) => (gr.minDanger ?? 0) <= danger && (gr.maxDanger ?? 99) >= danger);
    const group = g.rng.weighted(pool, (gr) => gr.weight);
    if (!group) return;
    let level = Math.max(1, reg.level + g.rng.int(-1, 1));
    if (gentle) level = Math.min(level, START_LEVEL - 1);
    const elite = danger >= 2 && g.rng.chance(0.06);
    const champion = danger >= 2 && g.rng.chance(0.007);
    spawnGroup(g, group, x, y, level, 'amb', { elite, champion });
    void biome;
    return;
  }
}

function updatePois(g: Game): void {
  const p = g.player;
  const day = g.time.day;
  for (const info of g.world.index.pois) {
    const poi = g.world.macro.pois[info.id];
    const px = poi.x * TILE + 8, py = poi.y * TILE + 8;
    const d = dist(px, py, p.x, p.y);
    const st = poiState(g, poi.id);
    if (!st.active && (d < POI_ACTIVATE || g.inView(px, py, POI_SPREAD))) {
      st.active = true;
      info.markers.forEach((m, mi) => {
        if (m.type !== 'enemies' && m.type !== 'elite') return;
        const cl = st.cleared[mi] ?? -1;
        if (cl >= 0 && (day - cl < MARKER_RESPAWN_DAYS || m.type === 'elite')) return;
        const data = (m.data ?? {}) as Record<string, unknown>;
        if (data.night && !g.time.isNight) return;
        if (data.rare && !g.rng.chance(0.35)) return;
        const key = `poi:${poi.id}:${mi}`;
        if (g.actors.some((a) => a.spawnKey === key && !a.dead)) return;
        const level = placeLevel(g, poi);
        const mx = m.x * TILE + 8, my = m.y * TILE + 8;
        if (m.type === 'elite') {
          const fam = String(data.faction ?? data.family ?? g.poiFamilyHint(poi.kind));
          const leaders = ELITE_LEADERS[fam] ?? ELITE_LEADERS.beast;
          const id = g.rng.pick(leaders);
          const rank: Rank = g.rng.chance(0.25) || data.leader ? 'champion' : 'elite';
          const at = openSpotNear(g.map, mx, my) ?? { x: mx, y: my };
          g.spawnCreature(id, at.x, at.y, level + 1, { rank, spawnKey: key });
          return;
        }
        let pool: SpawnGroup[];
        const fam = (data.faction ?? data.family) as string | undefined;
        if (fam && FACTION_GROUPS[fam]) pool = FACTION_GROUPS[fam];
        else {
          const reg = g.world.macro.regions[poi.regionId];
          pool = tableFor(g, BIOME_BY_ID[reg.biome].key);
        }
        // Held down to the starting country's measure, a place draws its groups as gentle land does.
        const danger = level < poi.level ? 1 : g.world.macro.regions[poi.regionId].danger;
        pool = pool.filter((gr) => (gr.minDanger ?? 0) <= danger);
        const group = g.rng.weighted(pool, (gr) => gr.weight);
        if (group) spawnGroup(g, group, mx, my, level, key, { elite: !!data.guardian || g.rng.chance(0.08) });
      });
    } else if (st.active && d > POI_DEACTIVATE && !g.inView(px, py, POI_SPREAD)) {
      st.active = false;
      for (const a of g.actors) if (!a.dead && a.spawnKey.startsWith(`poi:${poi.id}:`)) g.despawn(a, false);
    }
  }
}

/** Called when a POI-spawned creature dies: mark its marker cleared once all are dead. */
export function onPoiCreatureDeath(g: Game, a: Actor): void {
  if (!a.spawnKey.startsWith('poi:')) return;
  const [, ids, mis] = a.spawnKey.split(':');
  const id = Number(ids), mi = Number(mis);
  const alive = g.actors.some((o) => o !== a && !o.dead && o.spawnKey === a.spawnKey);
  if (alive) return;
  const st = poiState(g, id);
  st.cleared[mi] = g.time.day;
  const info = g.world.index.pois[id];
  const allClear = info.markers.every((m, k) => (m.type !== 'enemies' && m.type !== 'elite') || (st.cleared[k] ?? -1) >= 0);
  if (allClear && !st.completed) {
    st.completed = true;
    const poi = g.world.macro.pois[id];
    g.onPoiCleared(poi);
  }
}
