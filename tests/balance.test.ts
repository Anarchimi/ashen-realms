import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Rank } from '../src/sim/creatures';
import type { GameWorld } from '../src/sim/gameworld';
import { BuildKind, arena, botFor, buildWorld, foe, newGame, seedMathRandom, typicalBuild } from './harness';
import { PlayerBot } from './playerbot';

/**
 * Balance probe by simulation: a "typical" character of each level (see
 * \`typicalBuild\`) fights single enemies of the same level in an open arena,
 * driven by the scripted player (rolls away from half of all telegraphs,
 * drinks when low). Reports time-to-kill (TTK) and damage taken per second,
 * from which time-to-die (TTD) = max life / DTPS.
 */
const LEVELS = [1, 5, 10, 15, 20, 25, 30, 35, 40];
const NORMALS = ['wolf', 'skeleton', 'cutthroat', 'hollow'];
const REPORT_ONLY = !!process.env.BALANCE_REPORT;

let restore: () => void = () => {};
beforeEach(() => { restore = seedMathRandom(8080); });
afterEach(() => restore());

interface Duel { ttk: number; dtps: number; won: boolean; died: boolean; maxHp: number; foeLeft: number }

let world: GameWorld | null = null;

export function duel(level: number, id: string, rank: Rank, seed: number, skill = 0.5, maxSeconds = 240, kind: BuildKind = 'melee'): Duel {
  world ??= buildWorld('balance', 512);
  const g = newGame({ world, rngSeed: seed });
  arena(g, 16);
  typicalBuild(g, level, kind);
  const p = g.player;
  // Ranged builds start at their own distance; melee in reach of a lunge.
  const e = foe(g, id, kind === 'melee' ? 56 : 120, 0, level + (rank === 'normal' ? 0 : 1), { rank });
  e.targetId = p.id;
  e.data.provoked = true;
  const bot = new PlayerBot(g, botFor(kind, skill));
  const t0 = g.simTime;
  let steps = 0;
  while (steps < 60 * maxSeconds && !e.dead && !p.dead) { bot.tick(2); steps += 2; }
  const t = Math.max(0.1, g.simTime - t0);
  return { ttk: e.dead ? t : Infinity, dtps: bot.stats.damageTaken / t, won: e.dead, died: p.dead, maxHp: p.maxHp, foeLeft: e.dead ? 0 : e.hp / e.maxHp };
}

/** A pack of `n` same-level enemies: seconds to clear it and share of life lost. */
export function packFight(level: number, id: string, n: number, seed: number, skill = 0.5): { ttk: number; lifeLost: number; died: boolean } {
  world ??= buildWorld('balance', 512);
  const g = newGame({ world, rngSeed: seed });
  arena(g, 16);
  typicalBuild(g, level);
  const p = g.player;
  const foes = Array.from({ length: n }, (_, k) => foe(g, id, 60 + k * 8, (k - (n - 1) / 2) * 18, level));
  for (const e of foes) { e.targetId = p.id; e.data.provoked = true; e.data.packId = 77; }
  const bot = new PlayerBot(g, { skill, flaskAt: 0 });
  const t0 = g.simTime;
  let steps = 0;
  while (steps < 60 * 240 && foes.some((e) => !e.dead) && !p.dead) { bot.tick(2); steps += 2; }
  return { ttk: foes.every((e) => e.dead) ? g.simTime - t0 : Infinity, lifeLost: bot.stats.damageTaken / p.maxHp, died: p.dead };
}

function median(a: number[]): number {
  const s = [...a].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)];
}

describe('balance probe (simulated fights)', () => {
  it('reports time-to-kill and time-to-die by level', () => {
    const rows: string[] = [];
    const bad: string[] = [];
    const bossFights: Duel[] = [];
    const eliteRuns: Duel[] = [];
    const champRuns: Duel[] = [];
    const packResults: { ttk: number; lifeLost: number; died: boolean }[] = [];
    for (const L of LEVELS) {
      const normals = NORMALS.flatMap((id) => [duel(L, id, 'normal', L * 7 + 1), duel(L, id, 'normal', L * 7 + 2)]);
      const elite = [duel(L, 'cutthroat', 'elite', L * 11), duel(L, 'skeleton', 'elite', L * 11 + 1), duel(L, 'wolf', 'elite', L * 11 + 2), duel(L, 'brute', 'elite', L * 11 + 3)];
      const champ = [duel(L, 'brute', 'champion', L * 13), duel(L, 'wolf', 'champion', L * 13 + 1), duel(L, 'skeleton', 'champion', L * 13 + 2)];
      const bossId = L >= 30 ? 'aurelian' : L >= 15 ? 'pale_lord' : 'barrow_king';
      const boss = [duel(L, bossId, 'boss', L * 17, 0.8), duel(L, bossId, 'boss', L * 17 + 1, 0.8)];
      const bossNovice = [duel(L, bossId, 'boss', L * 19, 0.5)];
      const nTTK = median(normals.map((d) => d.ttk));
      const eTTK = median(elite.map((d) => d.ttk));
      const cTTK = median(champ.map((d) => d.ttk));
      const bTTK = median(boss.map((d) => d.ttk));
      const nTTD = median(normals.map((d) => (d.dtps > 0 ? d.maxHp / d.dtps : 999)));
      const packs = [packFight(L, 'wolf', 4, L * 23), packFight(L, 'cutthroat', 3, L * 29), packFight(L, 'skeleton', 3, L * 31)];
      const packText = packs.map((pk) => `${pk.ttk === Infinity ? 'X' : pk.ttk.toFixed(0) + 's'}/${Math.round(pk.lifeLost * 100)}%`).join(' ');
      const bTTD = median(boss.map((d) => (d.dtps > 0 ? d.maxHp / d.dtps : 999)));
      const deaths = [...normals, ...elite, ...champ, ...boss].filter((d) => d.died).length;
      const eliteDeaths = elite.filter((d) => d.died).length, champDeaths = champ.filter((d) => d.died).length;
      eliteRuns.push(...elite);
      champRuns.push(...champ);
      const novice = bossNovice[0].won ? `novice boss win ${bossNovice[0].ttk.toFixed(0)}s` : 'novice boss loss';
      rows.push(`L${String(L).padStart(2)} | TTK normal ${nTTK.toFixed(1).padStart(5)}s elite ${eTTK.toFixed(1).padStart(5)}s champion ${cTTK.toFixed(1).padStart(5)}s boss ${bTTK.toFixed(0).padStart(4)}s | TTD normal ${nTTD.toFixed(0).padStart(4)}s boss ${bTTD.toFixed(0).padStart(4)}s | deaths ${deaths} (elite ${eliteDeaths}/${elite.length}, champion ${champDeaths}/${champ.length}) | packs (time/life lost, no flask) ${packText} | ${novice} | boss left ${boss.map((d) => Math.round(d.foeLeft * 100) + '%').join(' ')}`);
      bossFights.push(...boss);
      packResults.push(...packs);
      // Bands (the scripted player is stochastic, so they are generous): a normal enemy
      // falls in a few seconds and cannot kill you quickly on its own; elites take a while.
      if (!(nTTK >= 0.8 && nTTK <= 5)) bad.push(`L${L} normal TTK ${nTTK.toFixed(1)}`);
      if (!(nTTD >= 10)) bad.push(`L${L} normal TTD ${nTTD.toFixed(0)}`);
      if (!(eTTK >= 2.5 && eTTK <= 45)) bad.push(`L${L} elite TTK ${eTTK.toFixed(1)}`);
    }
    console.log('\n' + rows.join('\n'));
    // Bosses: a careful player wins most fights, in under two minutes.
    const won = bossFights.filter((d) => d.won);
    const winRate = won.length / bossFights.length;
    const bossTTK = won.length ? median(won.map((d) => d.ttk)) : Infinity;
    // Packs of three or four same-level enemies hurt, but rarely kill without a flask.
    const packDeaths = packResults.filter((p) => p.died).length / packResults.length;
    const packLoss = median(packResults.map((p) => p.lifeLost));
    console.log(`elite deaths ${eliteRuns.filter((d) => d.died).length}/${eliteRuns.length}, champion deaths ${champRuns.filter((d) => d.died).length}/${champRuns.length}`);
    console.log(`boss win rate ${Math.round(winRate * 100)}% (median TTK ${bossTTK.toFixed(0)} s); packs: median life lost ${Math.round(packLoss * 100)}%, deaths ${Math.round(packDeaths * 100)}%`);
    if (!(winRate >= 0.5)) bad.push(`boss win rate ${winRate.toFixed(2)}`);
    if (!(bossTTK >= 30 && bossTTK <= 120)) bad.push(`boss TTK ${bossTTK.toFixed(0)}`);
    if (!(packLoss >= 0.03 && packLoss <= 0.7)) bad.push(`pack life lost ${packLoss.toFixed(2)}`);
    if (!(packDeaths <= 0.2)) bad.push(`pack deaths ${packDeaths.toFixed(2)}`);
    if (!REPORT_ONLY) expect(bad).toEqual([]);
  }, 900000);

  it('caster and archer builds hold their own', () => {
    const rows: string[] = [];
    const bad: string[] = [];
    const bossAll: Duel[] = [];
    for (const kind of ['caster', 'archer'] as const) {
      for (const L of [3, 10, 20, 30, 40]) {
        const normals = NORMALS.map((id, k) => duel(L, id, 'normal', L * 7 + k, 0.5, 120, kind));
        const elite = [duel(L, 'cutthroat', 'elite', L * 11, 0.5, 180, kind), duel(L, 'brute', 'elite', L * 11 + 3, 0.5, 180, kind)];
        const bossId = L >= 30 ? 'aurelian' : L >= 15 ? 'pale_lord' : 'barrow_king';
        const boss = [duel(L, bossId, 'boss', L * 17, 0.8, 240, kind), duel(L, bossId, 'boss', L * 17 + 1, 0.8, 240, kind)];
        bossAll.push(...boss);
        const nTTK = median(normals.map((d) => d.ttk));
        const eTTK = median(elite.map((d) => d.ttk));
        rows.push(`${kind.padEnd(6)} L${String(L).padStart(2)} | TTK normal ${nTTK.toFixed(1).padStart(5)}s elite ${eTTK.toFixed(1).padStart(5)}s | boss ${boss.map((d) => (d.won ? d.ttk.toFixed(0) + 's' : d.died ? 'died' : 'time') + '/' + Math.round(d.foeLeft * 100) + '%').join(' ')} | deaths ${[...normals, ...elite, ...boss].filter((d) => d.died).length}`);
        if (!(nTTK <= 9)) bad.push(`${kind} L${L} normal TTK ${nTTK.toFixed(1)}`);
      }
    }
    console.log('\n' + rows.join('\n'));
    const wins = bossAll.filter((d) => d.won).length / bossAll.length;
    console.log(`ranged/caster boss wins ${Math.round(wins * 100)}%`);
    if (!(wins >= 0.3)) bad.push(`ranged/caster boss wins ${wins.toFixed(2)}`);
    if (!REPORT_ONLY) expect(bad).toEqual([]);
  }, 900000);
});
