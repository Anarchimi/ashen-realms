import { RNG } from '../core/rng';
import type { Actor } from '../sim/actor';
import type { Game } from '../sim/game';
import { createEquipment } from '../sim/items';
import { findPath } from '../sim/path';
import { addItem } from '../sim/player';
import { dungeonSystem } from '../sim/dungeon';
import { npcSystem } from '../sim/npcs';
import { questSystem } from '../sim/quests';
import { dreadSystem } from '../sim/dread';
import { exploreSystem } from '../sim/explore';
import { namedSystem } from '../sim/named';
import { caravanSystem } from '../sim/caravans';
import { tutorialSystem } from '../sim/tutorial';

/**
 * Development-only play-testing helpers, exposed as `window.__bot`. They drive
 * the real game through `window.__app.step()` with synthetic input.
 */
interface StepInput {
  moveX?: number;
  moveY?: number;
  aimX?: number;
  aimY?: number;
  attack?: boolean;
  attackPressed?: boolean;
  press?: string[];
}
type StepFn = (n: number, inp?: StepInput) => void;

function app(): { game: Game; step: StepFn } {
  return (window as unknown as { __app: { game: Game; step: StepFn } }).__app;
}

const TILE = 16;

function nearestFoe(g: Game, range: number): Actor | null {
  const p = g.player;
  let best: Actor | null = null, bd = range;
  for (const a of g.actors) {
    if (a.isPlayer || a.dead || a.hidden || !g.hostile(p, a)) continue;
    const d = Math.hypot(a.x - p.x, a.y - p.y);
    if (d < bd && g.losPx(p.x, p.y, a.x, a.y)) { bd = d; best = a; }
  }
  return best;
}

export const bot = {
  /** The live world systems (same module instances the game uses). */
  sys: { dungeon: dungeonSystem, quests: questSystem, npcs: npcSystem, dread: dreadSystem, explore: exploreSystem, named: namedSystem, caravans: caravanSystem, tutorial: tutorialSystem },

  /** Fight one actor until it dies or `maxSteps` pass. */
  fight(a: Actor, maxSteps = 3000): { dead: boolean; steps: number } {
    const { game: g, step } = app();
    const p = g.player;
    let steps = 0;
    while (!a.dead && steps < maxSteps && !p.dead) {
      const d = Math.hypot(a.x - p.x, a.y - p.y);
      step(4, { moveX: d > 22 ? (a.x - p.x) / d : 0, moveY: d > 22 ? (a.y - p.y) / d : 0, aimX: a.x, aimY: a.y, attack: d < 36, attackPressed: d < 36 && steps % 8 === 0 });
      steps += 4;
    }
    return { dead: a.dead, steps };
  },

  /** Walk to a tile along an A* path, fighting anything hostile that comes close. */
  goTo(tx: number, ty: number, maxSteps = 6000, near = 12): { ok: boolean; why?: string; steps: number; kills?: number; at?: number[] } {
    const { game: g, step } = app();
    const p = g.player;
    let path: [number, number][] | null = null;
    let i = 0, steps = 0, repath = 0;
    const kills0 = g.ps.stats.kills;
    const gx = tx * TILE + 8, gy = ty * TILE + 8;
    while (steps < maxSteps) {
      if (p.dead) return { ok: false, why: 'dead', steps };
      if (Math.hypot(gx - p.x, gy - p.y) < near) return { ok: true, steps, kills: g.ps.stats.kills - kills0 };
      const foe = nearestFoe(g, 70);
      if (foe) {
        const d = Math.hypot(foe.x - p.x, foe.y - p.y);
        step(4, { moveX: d > 22 ? (foe.x - p.x) / d : 0, moveY: d > 22 ? (foe.y - p.y) / d : 0, aimX: foe.x, aimY: foe.y, attack: d < 34, attackPressed: d < 34 && steps % 8 === 0 });
        steps += 4;
        path = null;
        continue;
      }
      if (!path || repath <= 0) {
        path = findPath(g.map, Math.floor(p.x / TILE), Math.floor(p.y / TILE), tx, ty, 30000);
        i = 0;
        repath = 120;
        if (!path) return { ok: false, why: 'nopath', steps, at: [Math.floor(p.x / TILE), Math.floor(p.y / TILE)] };
      }
      if (i >= path.length) {
        const d = Math.hypot(gx - p.x, gy - p.y) || 1;
        step(4, { moveX: (gx - p.x) / d, moveY: (gy - p.y) / d });
        steps += 4;
        repath -= 4;
        continue;
      }
      const wx = path[i][0] * TILE + 8, wy = path[i][1] * TILE + 8;
      const d = Math.hypot(wx - p.x, wy - p.y);
      if (d < 6) { i++; continue; }
      step(4, { moveX: (wx - p.x) / d, moveY: (wy - p.y) / d });
      steps += 4;
      repath -= 4;
    }
    return { ok: false, why: 'steps', steps, at: [Math.floor(p.x / TILE), Math.floor(p.y / TILE)] };
  },

  /**
   * Walk next to a tile (trying each reachable side), face it and interact —
   * but only once the game's interaction target really is that tile.
   */
  use(tx: number, ty: number, maxSteps = 6000): string | null {
    const { game: g, step } = app();
    const p = g.player;
    for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const path = findPath(g.map, Math.floor(p.x / TILE), Math.floor(p.y / TILE), tx + dx, ty + dy, 30000);
      if (!path) continue;
      bot.goTo(tx + dx, ty + dy, maxSteps, 5);
      p.facing = Math.atan2(ty * TILE + 8 - p.y, tx * TILE + 8 - p.x);
      step(3, {});
      const t = g.interactTarget;
      if (!t || (t.kind === 'obj' && (t.tx !== tx || t.ty !== ty))) continue;
      const hint = t.text;
      step(1, { press: ['interact'] });
      step(Math.ceil((t.time + 0.3) * 60), {});
      return hint;
    }
    return null;
  },

  /** Make the tester strong enough to exercise late content quickly. */
  tester(level = 8, ilvl = 10): void {
    const { game: g, step } = app();
    const p = g.player;
    g.godMode = true;
    while (g.ps.level < level) g.grantXp(5000, p.x, p.y);
    const rng = new RNG(level * 7 + ilvl);
    // Gear never above what the tester can wear.
    const il = Math.min(ilvl, g.ps.level);
    const sword = createEquipment(rng, il, { baseId: 'longsword', rarity: 'runed' });
    const chest = createEquipment(rng, il, { baseId: 'hauberk', rarity: 'tempered' });
    addItem(g.ps, sword);
    addItem(g.ps, chest);
    g.equip(sword.uid);
    g.equip(chest.uid);
    step(10, {});
  },

  /** Remove every hostile except bosses (for mechanics-only tests). */
  cull(): number {
    const { game: g } = app();
    let n = 0;
    for (const a of g.actors) {
      if (a.isPlayer || a.dead || a.rank === 'boss' || !g.hostile(g.player, a)) continue;
      g.kill(a, g.player, null);
      n++;
    }
    return n;
  },

  closePanels(): void {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' }));
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Escape' }));
  },
};

(window as unknown as { __bot: typeof bot }).__bot = bot;
