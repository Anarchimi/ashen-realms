import { WORLDGEN_VERSION, WorldSettings } from '../world/macro';
import { TileChange } from '../world/tilemap';
import type { Game, WeatherState } from './game';
import { peekNextUid, setNextUid } from './items';
import { PlayerState, STASH_SIZE } from './player';
import { PoiState } from './spawner';
import { StatusInst } from './actor';

/**
 * Save files. Worlds are regenerated from their seed on load; only player
 * state and deltas from generation are stored. SAVE_VERSION changes are
 * handled by `migrate`.
 */
export const SAVE_VERSION = 3;
export const GAME_VERSION = '0.4.0';

export interface SaveMeta {
  slot: string;
  name: string;
  level: number;
  lineage: string;
  origin: string;
  region: string;
  day: number;
  playTime: number;
  savedAt: number;
  seed: string;
  difficulty: string;
  ironwake: boolean;
}

export interface SaveFile {
  version: number;
  gameVersion: string;
  worldgenVersion: number;
  meta: SaveMeta;
  settings: WorldSettings;
  hours: number;
  weather: WeatherState;
  ps: PlayerState;
  player: { x: number; y: number; hp: number; stamina: number; will: number; statuses: StatusInst[]; data: Record<string, unknown> };
  mapId: string;
  overworld: { changes: [number, TileChange][]; objState: [number, number][] };
  dungeons: Record<string, unknown>;
  poiStates: [number, PoiState][];
  beacons: number[];
  explored: string;
  nextUid: number;
  extra: Record<string, unknown>;
}

function rle(a: Uint8Array): string {
  const out: number[] = [];
  let i = 0;
  while (i < a.length) {
    const v = a[i];
    let n = 1;
    while (i + n < a.length && a[i + n] === v && n < 65535) n++;
    out.push(v, n);
    i += n;
  }
  return out.join(',');
}

function unrle(s: string, len: number): Uint8Array {
  const a = new Uint8Array(len);
  if (!s) return a;
  const parts = s.split(',').map(Number);
  let i = 0;
  for (let k = 0; k + 1 < parts.length; k += 2) {
    a.fill(parts[k], i, Math.min(len, i + parts[k + 1]));
    i += parts[k + 1];
  }
  return a;
}

export function serialize(g: Game, slot: string): SaveFile {
  const ow = g.world.overworld;
  const p = g.player;
  // When saving underground, the overworld is not the active map; its deltas are still live.
  const reg = g.currentRegion() ?? g.regionAt(g.ps.restPoint.x, g.ps.restPoint.y);
  const data: Record<string, unknown> = {};
  for (const k of ['cold', 'heat', 'wellfedMods', 'pactT']) if (p.data[k] !== undefined) data[k] = p.data[k];
  return {
    version: SAVE_VERSION,
    gameVersion: GAME_VERSION,
    worldgenVersion: WORLDGEN_VERSION,
    meta: {
      slot, name: g.ps.name, level: g.ps.level, lineage: g.ps.lineage, origin: g.ps.origin,
      region: g.inDungeon ? (g.dungeonName ?? 'Underground') : reg?.name ?? '', day: g.time.day, playTime: g.ps.stats.playTime,
      savedAt: Date.now(), seed: g.world.macro.settings.seed, difficulty: g.difficulty, ironwake: g.ironwake,
    },
    settings: g.world.macro.settings,
    hours: g.time.hours,
    weather: { ...g.weather },
    ps: JSON.parse(JSON.stringify(g.ps)),
    player: { x: p.x, y: p.y, hp: p.hp, stamina: p.stamina, will: p.will, statuses: p.statuses.map((s) => ({ ...s })), data },
    mapId: g.mapId,
    overworld: { changes: [...ow.changes.entries()], objState: [...ow.objState.entries()] },
    dungeons: g.saveDungeons ? g.saveDungeons() : {},
    poiStates: [...g.poiStates.entries()].map(([k, v]) => [k, { ...v, active: false }]),
    beacons: [...g.beacons],
    explored: rle(g.explored),
    nextUid: peekNextUid(),
    extra: g.saveExtra ? g.saveExtra() : {},
  };
}

/**
 * Reject saves that cannot possibly load (corrupt, truncated, from a newer
 * game) with a reason the player can read, before any world is built.
 */
export function validateSave(s: unknown): string | null {
  if (!s || typeof s !== 'object') return 'The save data is empty.';
  const o = s as Partial<SaveFile>;
  if (typeof o.version !== 'number') return 'The save has no version.';
  if (o.version > SAVE_VERSION) return `It was made by a newer version of the game (save format ${o.version}).`;
  if (!o.settings || typeof o.settings.seed !== 'string' || typeof o.settings.size !== 'number') return 'Its world seed is missing.';
  const ps = o.ps as Partial<PlayerState> | undefined;
  if (!ps || typeof ps !== 'object' || !Array.isArray(ps.inventory) || !ps.equipment || typeof ps.level !== 'number') return 'Its character data is missing or damaged.';
  if (!o.player || typeof o.player.x !== 'number' || typeof o.player.y !== 'number') return 'Its player position is missing.';
  if (!o.overworld || !Array.isArray(o.overworld.changes) || !Array.isArray(o.overworld.objState)) return 'Its world changes are missing.';
  if (typeof o.mapId !== 'string') return 'It does not say where the player was.';
  return null;
}

/** Upgrade older save formats in place. */
export function migrate(s: SaveFile): SaveFile {
  if (s.version < 2) {
    // v1 had no difficulty or extra block.
    s.meta.difficulty = s.meta.difficulty ?? 'normal';
    s.meta.ironwake = s.meta.ironwake ?? false;
    s.extra = s.extra ?? {};
    s.dungeons = s.dungeons ?? {};
    s.version = 2;
  }
  // v3 added the stash (below); a v2 save simply has none yet.
  if (s.version < 3) s.version = 3;
  // Fill fields added to PlayerState over time.
  const ps = s.ps as PlayerState & Record<string, unknown>;
  ps.deeds = ps.deeds ?? {};
  ps.flags = ps.flags ?? {};
  ps.foundRelics = ps.foundRelics ?? [];
  ps.knownRecipes = ps.knownRecipes ?? [];
  ps.herbKnowledge = ps.herbKnowledge ?? {};
  ps.loreRead = ps.loreRead ?? [];
  ps.materials = ps.materials ?? {};
  ps.oaths = ps.oaths ?? [];
  ps.oathSlots = ps.oathSlots ?? 1;
  ps.saltwifeDay = ps.saltwifeDay ?? -1;
  ps.combo = ps.combo ?? 0;
  if (!Array.isArray(ps.stash)) ps.stash = new Array(STASH_SIZE).fill(null);
  return s;
}

/** Apply a save onto a freshly constructed Game whose world was rebuilt from the same seed. */
export function applySave(g: Game, s: SaveFile): void {
  const ow = g.world.overworld;
  ow.applyChanges(s.overworld.changes);
  for (const [i, v] of s.overworld.objState) ow.objState.set(i, v);
  ow.recording = true;
  g.time.hours = s.hours;
  Object.assign(g.weather, s.weather);
  for (const [k, v] of s.poiStates) g.poiStates.set(k, v);
  g.beacons = new Set(s.beacons);
  g.explored = unrle(s.explored, g.world.macro.n * g.world.macro.n);
  setNextUid(s.nextUid);
  g.difficulty = s.meta.difficulty ?? 'normal';
  g.ironwake = !!s.meta.ironwake;
  if (g.loadExtra) g.loadExtra(s.extra ?? {});
  if (g.loadDungeons) g.loadDungeons(s.dungeons ?? {});
  const p = g.player;
  if (s.mapId !== 'overworld' && g.changeMapTo) g.changeMapTo(s.mapId);
  p.x = s.player.x;
  p.y = s.player.y;
  p.statuses = s.player.statuses ?? [];
  Object.assign(p.data, s.player.data ?? {});
  g.refreshPlayerVisual();
  g.recalcPlayerNow();
  p.hp = Math.min(p.maxHp, s.player.hp);
  p.stamina = s.player.stamina;
  p.will = s.player.will;
}
