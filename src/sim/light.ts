import { BIOME_BY_ID } from '../data/biomes';
import { GROUND_BY_ID, OBJ_BY_ID } from '../world/defs';
import { TILE } from '../world/tilemap';
import type { Game } from './game';
import { hasFx } from './effects';
import { HOUR_SECONDS } from './time';
import { lanternStats } from './items';

/**
 * Light as a game resource: the lantern burns fuel, light exposes Gloamspawn,
 * darkness feeds Dread, and the same light list drives the renderer.
 */
export interface LightSource {
  x: number;
  y: number;
  /** Radius in pixels. */
  r: number;
  /** Gameplay intensity 0..1.5. */
  i: number;
  color: number;
  flicker: number;
  /** Player lantern? */
  lantern?: boolean;
  /** A darkness aura (Dread Colossus, Rift Maw, gloam-touched elites): `i` is how much light it swallows. */
  dark?: boolean;
}

const SCAN = 26;

export function objectLit(g: Game, objId: number, idx: number): boolean {
  const def = OBJ_BY_ID[objId];
  if (!def.light) return false;
  const st = g.map.objState.get(idx);
  switch (def.key) {
    case 'brazier': return st === 1;
    case 'beacon': return st === 1;
    case 'sconce': case 'hearthfire': case 'campfire': return st !== 2;
    case 'moonpetal': return g.time.isNight;
    default:
      if (def.kind === 'herb' && st !== undefined && st > 0) return false;
      return true;
  }
}

export function gatherLights(g: Game): LightSource[] {
  const out: LightSource[] = [];
  const p = g.player;
  const map = g.map;
  const ptx = Math.floor(p.x / TILE), pty = Math.floor(p.y / TILE);
  for (let ty = pty - SCAN; ty <= pty + SCAN; ty++) {
    if (ty < 0 || ty >= map.h) continue;
    for (let tx = ptx - SCAN; tx <= ptx + SCAN; tx++) {
      if (tx < 0 || tx >= map.w) continue;
      const i = ty * map.w + tx;
      const o = map.obj[i];
      if (o) {
        const def = OBJ_BY_ID[o];
        if (def.light && objectLit(g, o, i)) {
          const ly = def.key === 'sconce' ? ty * TILE + 2 : ty * TILE + 8;
          out.push({ x: tx * TILE + 8, y: ly, r: def.light.radius * TILE, i: def.light.radius >= 4 ? 1 : 0.7, color: def.light.color, flicker: def.light.flicker ?? 0 });
        }
      }
      const gr = GROUND_BY_ID[map.ground[i]];
      if (gr.light && ((tx + ty * 3) % 3 === 0)) out.push({ x: tx * TILE + 8, y: ty * TILE + 8, r: gr.light.radius * TILE, i: 0.6, color: gr.light.color, flicker: 0.08 });
    }
  }
  if (g.ps.lanternLit && !p.dead) {
    const lt = g.ps.equipment.lantern ? lanternStats(g.ps.equipment.lantern) : null;
    // A shuttered lantern is a dim, close glow: not enough to calm Dread or expose the Gloam.
    out.push({ x: p.x, y: p.y - 6, r: lanternRadiusPx(g), i: g.ps.lanternShutter ? SHUTTER_LIGHT : 1, color: lt?.color ?? 0xffa050, flicker: 0.06, lantern: true });
  } else if (!p.dead && p.stats.lightRadius > 0.5 && g.ps.equipment.offhand && g.ps.equipment.offhand.base === 'torch') {
    out.push({ x: p.x + 4, y: p.y - 12, r: p.stats.lightRadius * TILE, i: 0.85, color: 0xff9040, flicker: 0.2, lantern: true });
  }
  for (const a of g.actors) {
    if (a.dead) continue;
    if (a.tags.has('darkaura') || a.eliteMods.includes('gloamtouched')) {
      const big = a.tags.has('darkaura');
      out.push({ x: a.x, y: a.y - 6, r: (big ? 5 : 3.5) * TILE, i: big ? 0.6 : 0.45, color: 0x000000, flicker: 0.05, dark: true });
    }
    if (a.hasStatus('burning')) out.push({ x: a.x, y: a.y - 8, r: 2.2 * TILE, i: 0.8, color: 0xff7a30, flicker: 0.3 });
    const l = a.data.light as { radius: number; color: number } | undefined;
    if (l) out.push({ x: a.x, y: a.y - 8, r: l.radius * TILE, i: 0.7, color: l.color, flicker: 0.1 });
  }
  for (const pr of g.projectiles) if (pr.light > 0 && !pr.dead) out.push({ x: pr.x, y: pr.y, r: pr.light * TILE, i: 0.6, color: pr.color, flicker: 0.1 });
  for (const ar of g.areas) if (ar.light && ar.t >= ar.delay) out.push({ x: ar.x, y: ar.y, r: ar.light.radius * TILE, i: 0.8, color: ar.light.color, flicker: 0.2 });
  for (const s of g.surfaceLights()) out.push(s);
  if (g.extraLights) for (const s of g.extraLights()) out.push(s);
  return out;
}

/** Ambient light level 0..1 from sky, biome, weather and depth. */
export function ambientLevel(g: Game): number {
  if (g.inDungeon) return 0.03;
  const r = g.currentRegion();
  const b = r ? BIOME_BY_ID[r.biome] : null;
  // The ending leaves its mark on the world's light.
  const ending = g.ps.flags.ending;
  const dayMul = ending === 'rekindle' ? 1.1 : ending === 'extinguish' ? 0.82 : 1;
  const nightAdd = ending === 'bind' ? 0.03 : ending === 'extinguish' ? -0.02 : 0;
  const day = g.time.daylight * (b?.daylight ?? 1) * g.weatherLight() * dayMul;
  const night = Math.max(0.02, 0.05 + nightAdd + g.time.moonlight * 0.11 * g.weatherLight());
  return Math.max(night, day);
}

export function lightLevelAt(g: Game, x: number, y: number): number {
  let l = g.ambient;
  let shade = 1;
  for (const s of g.lights) {
    const dx = x - s.x, dy = y - s.y;
    const d2 = dx * dx + dy * dy;
    if (d2 > s.r * s.r) continue;
    const f = 1 - Math.sqrt(d2) / s.r;
    if (s.dark) shade *= 1 - s.i * Math.min(1, f * 1.4);
    else if (l < 1.5) l += s.i * Math.min(1, f * 1.6);
  }
  return Math.min(1.5, l) * shade;
}

export const DARK = 0.3;
export const BRIGHT = 0.5;
/** Light intensity of a shuttered lantern: between DARK and BRIGHT where you stand. */
export const SHUTTER_LIGHT = 0.32;

/** How far the player's lantern reaches, in pixels (half as far shuttered). */
export function lanternRadiusPx(g: Game): number {
  return Math.max(1.5, g.player.derived.lightRadius) * TILE * (g.ps.lanternShutter ? 0.5 : 1);
}

/** Per-tick lantern fuel, Dread and Gloam exposure. */
export function updateLight(g: Game, dt: number): void {
  const ps = g.ps;
  const p = g.player;
  if (ps.snuffed > 0) {
    ps.snuffed -= dt;
    if (ps.lanternLit) ps.lanternLit = false;
  }
  if (ps.flareCd > 0) ps.flareCd -= dt;
  // Fuel.
  if (ps.lanternLit) {
    const lt = ps.equipment.lantern ? lanternStats(ps.equipment.lantern) : null;
    if (!lt) ps.lanternLit = false;
    else if (!hasFx(p, 'lastcandle')) {
      const burn = (lt.burn / HOUR_SECONDS) * Math.max(0.2, 1 - p.stats.fuelEff / 100) * (ps.lanternShutter ? 0.4 : 1);
      ps.fuel -= burn * dt;
      if (ps.fuel <= 0) {
        ps.fuel = 0;
        ps.lanternLit = false;
        g.recordDeed('lantern_empty', 1);
        g.events.emit('log', { text: 'Your lantern gutters and dies. You need oil.', kind: 'warn' });
        g.events.emit('lantern', { lit: false });
        g.events.emit('sound', { id: 'lantern_off' });
      }
      if (g.time.isNight) g.recordDeed('night_lit', dt / 60);
    }
  }
  // Dread.
  const here = lightLevelAt(g, p.x, p.y);
  g.playerLight = here;
  const darkTime = g.ambientDark();
  let lin = ps.lineage === 'duskborn' ? 0.6 : 1;
  if (hasFx(p, 'nightborn')) lin *= 0.7;
  if (hasFx(p, 'unlit')) lin *= 0.5;
  let rate = 0;
  if (p.hasStatus('lightdraught')) rate = -6;
  else if (g.nearRestingFire(p.x, p.y)) rate = -10;
  else if (here < DARK && darkTime) rate = 1.5 * (1 - p.derived.dreadResist) * lin * (hasFx(p, 'mothwing') ? 0.5 : 1) * (g.inDungeon ? 1.2 : 1) * (g.inGloamreach() ? 1.5 : 1);
  else if (here >= BRIGHT) rate = -4;
  else rate = darkTime ? 0.3 * (1 - p.derived.dreadResist) : -2;
  const before = ps.dread;
  ps.dread = Math.max(0, Math.min(100, ps.dread + rate * dt));
  if (Math.floor(before / 25) !== Math.floor(ps.dread / 25)) p.statsDirty = true;
  if (ps.terrorCd > 0) ps.terrorCd -= dt;
  if (ps.dread >= 100 && ps.terrorCd <= 0 && !p.dead) {
    ps.terrorCd = 300;
    ps.dread = 70;
    g.spawnNightTerror();
  }
  // Gloam exposure: light lays Gloamspawn open; darkness shrouds and mends them.
  for (const a of g.actors) {
    if (a.dead || a.family !== 'gloam') continue;
    const l = lightLevelAt(g, a.x, a.y);
    a.inLight = l;
    if (l >= BRIGHT) {
      g.removeStatusFrom(a, 'shrouded');
      g.applyStatusTo(a, 'exposed', null, 1, 0.4);
    } else if (l < DARK && !a.tags.has('phantom')) {
      g.applyStatusTo(a, 'shrouded', null, 1, 0.4);
      if (a.hp < a.maxHp && a.combatTimer > 1) a.hp = Math.min(a.maxHp, a.hp + a.maxHp * 0.01 * dt);
    }
    a.data.inDark = l < DARK;
  }
  for (const a of g.actors) if (a.tags.has('darkfury')) {
    const dk = lightLevelAt(g, a.x, a.y) < DARK;
    if (dk !== a.data.inDark) { a.data.inDark = dk; a.statsDirty = true; }
  }
}
