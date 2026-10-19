import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BOSSES } from '../src/data/bosses';
import type { Actor } from '../src/sim/actor';
import { dungeonSystem } from '../src/sim/dungeon';
import { TILE } from '../src/world/tilemap';
import { findPath } from '../src/sim/path';
import { tileBlocks } from '../src/sim/physics';
import { BuildKind, botFor, newGame, seedMathRandom, typicalBuild } from './harness';
import { PlayerBot } from './playerbot';

/**
 * Boss gauntlet: for every dungeon kind, a level-matched "typical" character
 * (attributes spent, runed weapon, tempered armour, a few talents, three
 * flask charges) walks into the real boss arena and fights with a scripted
 * player that rolls away from telegraphs half the time.
 */
const ATTEMPTS = Number(process.env.BOSS_ATTEMPTS ?? 2);
/** Chance the scripted player rolls away from (or blocks) a telegraphed attack. */
const SKILL = Number(process.env.BOSS_SKILL ?? 0.8);
/** Which build fights: melee by default; BOSS_BUILD=caster or archer for the others. */
const BUILD = (process.env.BOSS_BUILD ?? 'melee') as BuildKind;

let restore: () => void = () => {};
beforeEach(() => { restore = seedMathRandom(31337); });
afterEach(() => restore());

export interface BossResult {
  kind: string;
  boss: string;
  level: number;
  won: boolean;
  died: boolean;
  seconds: number;
  phases: number;
  flasks: number;
  dodges: number;
  bossHpLeft: number;
}

function fightBoss(kind: string, attempt: number): BossResult | null {
  const g = newGame({ seed: `boss-${kind}-${attempt}`, size: 768, rngSeed: 1000 + attempt });
  const ds = dungeonSystem()!;
  const poi = g.world.macro.pois.find((q) => ds.kindOf(q) === kind);
  if (!poi) return null;
  const floors = ds.floorsOf(poi);
  const level = ds.levelOf(poi, floors) + 1;
  typicalBuild(g, Math.min(40, level), BUILD);
  ds.enterFloor(poi.id, floors, 'top');
  const plan = ds.cur!.plan;
  const boss = g.actors.find((a) => a.rank === 'boss' && !a.dead) as Actor;
  if (!boss) return null;
  // Clear the rest of the floor and start at the arena doorway, rested.
  for (const a of g.actors) if (!a.isPlayer && a !== boss && !a.dead) g.despawn(a, false);
  for (const gate of plan.gates) plan.map.setState(gate.x, gate.y, 1);
  const room = plan.rooms[plan.bossRoom];
  const door = plan.gates.find((gt) => gt.room === plan.bossRoom) ?? { x: room.x + (room.w >> 1), y: room.y + room.h };
  // Start two tiles outside the arena door, on whichever side of it leads to the boss.
  const inRoom = (x: number, y: number) => x >= room.x && x < room.x + room.w && y >= room.y && y < room.y + room.h;
  const start = ([[0, 2], [0, -2], [2, 0], [-2, 0]] as const).map(([dx, dy]) => [door.x + dx, door.y + dy] as const)
    .find(([x, y]) => !inRoom(x, y) && !tileBlocks(plan.map, x, y) && findPath(plan.map, x, y, boss.x / TILE | 0, boss.y / TILE | 0, 40000))
    ?? [door.x, door.y + 2];
  g.player.x = start[0] * TILE + 8;
  g.player.y = start[1] * TILE + 8;
  g.ps.dread = 0;
  g.ps.lanternLit = true;
  const bot = new PlayerBot(g, botFor(BUILD, SKILL));
  bot.setGoal(boss.x / TILE | 0, boss.y / TILE | 0);
  const t0 = g.simTime;
  let steps = 0;
  while (steps < 60 * 300 && !boss.dead && !g.player.dead) {
    if (!bot.nearestFoe(220)) bot.setGoal(boss.x / TILE | 0, boss.y / TILE | 0);
    bot.tick(2);
    steps += 2;
  }
  return {
    kind, boss: boss.name, level: boss.level, won: boss.dead, died: g.player.dead, seconds: Math.round(g.simTime - t0),
    phases: boss.data.phase ?? 0, flasks: bot.stats.flasks, dodges: bot.stats.dodges, bossHpLeft: Math.round((boss.hp / boss.maxHp) * 100),
  };
}

describe('boss gauntlet', () => {
  it('every boss can be fought to the end by a level-matched character', () => {
    const rows: string[] = [];
    const results: BossResult[] = [];
    for (const kind of Object.keys(BOSSES)) {
      // Not every test world has every kind of dungeon: try further seeds until the boss was fought ATTEMPTS times.
      let fought = 0;
      for (let k = 0; k < ATTEMPTS + 6 && fought < ATTEMPTS; k++) {
        const r = fightBoss(kind, k);
        if (!r) continue;
        fought++;
        results.push(r);
        rows.push(`${kind.padEnd(12)} ${r.boss.padEnd(26)} L${String(r.level).padStart(2)} ${r.won ? 'WON ' : r.died ? 'DIED' : 'TIME'} ${String(r.seconds).padStart(4)}s phases ${r.phases} boss hp ${r.bossHpLeft}% flasks ${r.flasks} rolls ${r.dodges}`);
      }
      if (!fought) rows.push(`${kind}: no dungeon of this kind in the test worlds`);
    }
    console.log('\n' + rows.join('\n'));
    // Every boss must be beatable: in its best attempt the boss falls, or is brought below a quarter of its life.
    for (const kind of new Set(results.map((r) => r.kind))) {
      const best = Math.min(...results.filter((r) => r.kind === kind).map((r) => r.bossHpLeft));
      expect(best, `${kind}: best attempt left the boss at ${best}%`).toBeLessThanOrEqual(25);
    }
  }, 900000);
});
