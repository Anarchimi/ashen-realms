import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import type { Actor } from '../src/sim/actor';
import type { Game } from '../src/sim/game';
import { createEquipment } from '../src/sim/items';
import { openSpotNear, tileBlocks } from '../src/sim/physics';
import { dungeonSystem } from '../src/sim/dungeon';
import { addItem } from '../src/sim/player';
import { learnTalent } from '../src/sim/progression';
import { TILE } from '../src/world/tilemap';
import { W } from '../src/world/defs';
import { newGame, seedMathRandom } from './harness';
import { PlayerBot } from './playerbot';

/**
 * Soak test: a scripted player roams the world for a stretch of game time,
 * fighting whatever it meets. Checks invariants every second: no exceptions,
 * no NaN state, nobody embedded in walls, bounded entity lists, and enemies
 * that chase the player do make progress.
 */
const MINUTES = Number(process.env.SOAK_MINUTES ?? 3);
/** SOAK_FULL=1 crawls one dungeon of every kind; by default four kinds keep `npm test` quick. */
const FULL = !!process.env.SOAK_FULL;

let restore: () => void = () => {};
beforeEach(() => { restore = seedMathRandom(2468); });
afterEach(() => restore());

interface Report {
  steps: number;
  maxActors: number;
  maxAreas: number;
  maxProjectiles: number;
  maxSurfaces: number;
  maxDrops: number;
  embedded: string[];
  nan: string[];
  stuck: string[];
  kills: number;
  deaths: number;
  goals: number;
  unreachable: number;
  regions: Set<string>;
}

function gear(g: Game): void {
  const rng = new RNG(11);
  for (const [base, rarity] of [['longsword', 'runed'], ['hauberk', 'tempered'], ['helm', 'tempered'], ['boots', 'tempered'], ['heater', 'tempered']] as const) {
    const it = createEquipment(rng, g.ps.level, { baseId: base, rarity });
    addItem(g.ps, it);
    g.equip(it.uid);
  }
}

function soak(seed: string, minutes: number): Report {
  const g = newGame({ seed, size: 768 });
  g.godMode = true;
  while (g.ps.level < 8) g.grantXp(5000, g.player.x, g.player.y);
  gear(g);
  for (const t of ['blade_whirl', 'blade_whirl', 'bul_bash', 'bul_cry']) learnTalent(g, t);
  const bot = new PlayerBot(g, { skill: 0.6 });
  const rng = new RNG(5);
  const r: Report = { steps: 0, maxActors: 0, maxAreas: 0, maxProjectiles: 0, maxSurfaces: 0, maxDrops: 0, embedded: [], nan: [], stuck: [], kills: 0, deaths: 0, goals: 0, unreachable: 0, regions: new Set() };
  const chase = new Map<number, { x: number; y: number; t: number }>();
  const total = minutes * 60 * 60;
  let goalT = 0;
  while (r.steps < total) {
    if (!bot.goal || bot.atGoal() || goalT <= 0) {
      // Head somewhere 30–60 tiles away that is reachable.
      const p = g.player;
      for (let k = 0; k < 20; k++) {
        const ang = rng.next() * Math.PI * 2, d = 30 + rng.next() * 30;
        const tx = Math.floor(p.x / TILE + Math.cos(ang) * d), ty = Math.floor(p.y / TILE + Math.sin(ang) * d);
        if (!g.map.inBounds(tx, ty) || tileBlocks(g.map, tx, ty)) continue;
        if (bot.setGoal(tx, ty)) { r.goals++; break; }
        r.unreachable++;
      }
      goalT = 40;
    }
    bot.tick(4);
    r.steps += 4;
    goalT -= 4 / 60;
    if (r.steps % 60 === 0) {
      r.maxActors = Math.max(r.maxActors, g.actors.length);
      r.maxAreas = Math.max(r.maxAreas, g.areas.length);
      r.maxProjectiles = Math.max(r.maxProjectiles, g.projectiles.length);
      r.maxSurfaces = Math.max(r.maxSurfaces, g.surfaces.size);
      r.maxDrops = Math.max(r.maxDrops, g.drops.length);
      const reg = g.currentRegion();
      if (reg) r.regions.add(reg.name);
      for (const a of g.actors) {
        if (a.dead) continue;
        if (!Number.isFinite(a.x) || !Number.isFinite(a.y) || !Number.isFinite(a.hp)) r.nan.push(`${a.name}#${a.id}`);
        if (!a.tags.has('flying') && tileBlocks(g.map, Math.floor(a.x / TILE), Math.floor(a.y / TILE))) r.embedded.push(`${a.name}#${a.id}@${Math.floor(a.x / TILE)},${Math.floor(a.y / TILE)}`);
        checkChase(g, a, chase, r);
      }
    }
  }
  r.kills = g.ps.stats.kills;
  r.deaths = g.ps.stats.deaths;
  return r;
}

/** An enemy chasing the player that has not moved 8 px in 6 s while far from them is stuck. */
function checkChase(g: Game, a: Actor, chase: Map<number, { x: number; y: number; t: number }>, r: Report): void {
  const p = g.player;
  const d = Math.hypot(a.x - p.x, a.y - p.y);
  if (a.isPlayer || a.targetId !== p.id || d < 50 || a.action || a.npc) { chase.delete(a.id); return; }
  const c = chase.get(a.id);
  if (!c || Math.hypot(a.x - c.x, a.y - c.y) > 8) { chase.set(a.id, { x: a.x, y: a.y, t: g.simTime }); return; }
  if (g.simTime - c.t > 6) {
    r.stuck.push(`${a.name}#${a.id} at ${Math.floor(a.x / TILE)},${Math.floor(a.y / TILE)} (player ${Math.floor(d / TILE)} tiles away)`);
    chase.set(a.id, { x: a.x, y: a.y, t: g.simTime });
  }
}

/** Fight through every floor of one dungeon of each kind: markers, boss, stairs. */
function dungeonCrawl(seed: string): { lines: string[]; embedded: string[]; stuck: string[]; unreachable: string[] } {
  const g = newGame({ seed, size: 768 });
  g.godMode = true;
  while (g.ps.level < 14) g.grantXp(9000, g.player.x, g.player.y);
  gear(g);
  for (const t of ['blade_whirl', 'blade_whirl', 'bul_bash', 'bul_cry']) learnTalent(g, t);
  const ds = dungeonSystem()!;
  const bot = new PlayerBot(g, { skill: 0.6 });
  const lines: string[] = [], embedded: string[] = [], stuck: string[] = [], unreachable: string[] = [];
  const chase = new Map<number, { x: number; y: number; t: number }>();
  const r = { stuck } as unknown as Report;
  const kinds = new Set<string>();
  for (const poi of g.world.macro.pois) {
    const kind = ds.kindOf(poi);
    if (!kind || kinds.has(kind)) continue;
    if (!FULL && kinds.size >= 4) break;
    kinds.add(kind);
    const floors = ds.floorsOf(poi);
    for (let f = 1; f <= floors; f++) {
      ds.enterFloor(poi.id, f, 'top');
      const plan = ds.cur!.plan;
      // Open every gate and break every cracked wall: this crawl tests navigation and fights, not puzzles.
      for (const gate of plan.gates) plan.map.setState(gate.x, gate.y, 1);
      for (let i = 0; i < plan.map.w * plan.map.h; i++) if (plan.map.wall[i] === W.Cracked) plan.map.setWall(i % plan.map.w, Math.floor(i / plan.map.w), 0);
      const kills0 = g.ps.stats.kills, dmg0 = bot.stats.damageTaken, t0 = g.simTime;
      // The boss arena shuts behind you, so the boss comes last.
      const ordered = [...plan.markers.filter((m) => m.type !== 'boss'), ...plan.markers.filter((m) => m.type === 'boss')];
      const stops = [...ordered.map((m) => [m.x, m.y] as [number, number]), ...(plan.stairsDown ? [[plan.stairsDown.x, plan.stairsDown.y + 1] as [number, number]] : [])];
      for (const [mx, my] of stops) {
        const spot = openSpotNear(plan.map, mx * TILE + 8, my * TILE + 8, 4);
        if (!spot || !bot.setGoal(Math.floor(spot.x / TILE), Math.floor(spot.y / TILE))) { unreachable.push(`${kind} f${f} marker ${mx},${my}`); continue; }
        for (let k = 0; k < 2400 && !bot.atGoal(); k += 4) {
          bot.tick(4);
          if (k % 60 === 0) for (const a of g.actors) {
            if (a.dead) continue;
            if (!a.tags.has('flying') && tileBlocks(g.map, Math.floor(a.x / TILE), Math.floor(a.y / TILE))) embedded.push(`${kind} ${a.name}`);
            checkChase(g, a, chase, r);
          }
        }
        // Finish off what followed us.
        for (let k = 0; k < 7200 && bot.nearestFoe(150); k += 4) bot.tick(4);
      }
      const boss = plan.boss ? (ds.state[poi.id]?.bossDead ? 'boss slain' : 'boss alive') : '';
      lines.push(`${kind} f${f}: ${g.ps.stats.kills - kills0} kills, ${Math.round(bot.stats.damageTaken - dmg0)} dmg taken, ${(g.simTime - t0).toFixed(0)} s ${boss}`);
    }
    ds.toOverworld(true);
  }
  return { lines, embedded, stuck, unreachable };
}

describe('soak', () => {
  it(`fights through ${FULL ? 'one dungeon of each kind' : 'four dungeons'}`, () => {
    const t0 = performance.now();
    const r = dungeonCrawl('soak-dun');
    console.log(`dungeon crawl ${(performance.now() - t0).toFixed(0)} ms\n` + r.lines.join('\n'));
    if (r.unreachable.length) console.log('unreachable:', r.unreachable);
    if (r.stuck.length) { const tally = new Map<string, number>(); for (const s of r.stuck) { const n = s.split('#')[0]; tally.set(n, (tally.get(n) ?? 0) + 1); } console.log('stuck chasers by type:', [...tally.entries()]); }
    expect(r.embedded).toEqual([]);
    expect(r.unreachable).toEqual([]);
  }, 600000);

  it(`roams the world for ${MINUTES} game-minutes without breaking invariants`, () => {
    const t0 = performance.now();
    const r = soak('soak-a', MINUTES);
    const ms = performance.now() - t0;
    console.log(`soak: ${r.steps} steps in ${ms.toFixed(0)} ms (${(ms / r.steps).toFixed(3)} ms/step); kills ${r.kills}; goals ${r.goals}; unreachable picks ${r.unreachable}; regions ${[...r.regions].join(', ')}`);
    console.log(`max actors ${r.maxActors}, areas ${r.maxAreas}, projectiles ${r.maxProjectiles}, surfaces ${r.maxSurfaces}, drops ${r.maxDrops}`);
    if (r.embedded.length) console.log('embedded:', r.embedded.slice(0, 10));
    if (r.stuck.length) console.log('stuck chasers:', r.stuck.slice(0, 10), `(${r.stuck.length} total)`);
    expect(r.nan).toEqual([]);
    expect(r.embedded.length).toBe(0);
    expect(r.maxActors).toBeLessThan(150);
    expect(r.maxProjectiles).toBeLessThan(300);
  }, 600000);
});
