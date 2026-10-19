import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Game } from '../src/sim/game';
import type { GameWorld } from '../src/sim/gameworld';
import { openSpotNear } from '../src/sim/physics';
import { poiState } from '../src/sim/spawner';
import { F_SETTLE, TILE } from '../src/world/tilemap';
import { buildWorld, newGame, run, seedMathRandom } from './harness';

/**
 * A zoomed-out camera shows more than the distances creatures appear and
 * vanish at. The app tells the simulation what is on screen (`Game.view`), and
 * nothing appears or vanishes there.
 */
let restore: () => void = () => {};
beforeEach(() => { restore = seedMathRandom(81); });
afterEach(() => restore());

/** The farthest zoom-out on a 1080p window: 1280 × 720 world pixels, plus the margin. */
const HW = 642, HH = 362;

let world: GameWorld | null = null;
function game(rngSeed = 3): Game {
  world ??= buildWorld('offscreen', 512);
  const g = newGame({ world, rngSeed });
  wilds(g);
  g.godMode = true;
  g.time.hours = 24 + 10; // mid-morning: no night terrors
  return g;
}

/** Move the player well away from any settlement (they keep ambient creatures away). */
function wilds(g: Game): void {
  const p = g.player;
  for (let r = 40; r < 160; r += 6) for (let a = 0; a < 6.28; a += 0.5) {
    const tx = Math.floor(p.x / TILE + Math.cos(a) * r), ty = Math.floor(p.y / TILE + Math.sin(a) * r);
    if (!g.map.inBounds(tx - 50, ty - 50) || !g.map.inBounds(tx + 50, ty + 50)) continue;
    let ok = true;
    for (let y = ty - 50; y <= ty + 50 && ok; y += 3) for (let x = tx - 50; x <= tx + 50 && ok; x += 3) if (g.map.flags[y * g.map.w + x] & F_SETTLE) ok = false;
    const spot = ok ? openSpotNear(g.map, tx * TILE + 8, ty * TILE + 8) : null;
    if (spot) { p.x = spot.x; p.y = spot.y; return; }
  }
  throw new Error('no wilds found');
}

/** Where ambient creatures first stood, over `seconds` of play (the screen following the player when `view`). */
function spawns(g: Game, seconds: number, view: boolean): { x: number; y: number }[] {
  const seen = new Set(g.actors.map((a) => a.id));
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < seconds * 60; i++) {
    if (view) g.view = { x: g.player.x, y: g.player.y - 8, hw: HW, hh: HH };
    run(g, 1);
    for (const a of g.actors) {
      if (seen.has(a.id)) continue;
      seen.add(a.id);
      if (a.spawnKey === 'amb') out.push({ x: a.x, y: a.y });
    }
  }
  return out;
}

const onScreen = (g: Game, s: { x: number; y: number }) => Math.abs(s.x - g.player.x) < HW && Math.abs(s.y - (g.player.y - 8)) < HH;

describe('nothing appears or vanishes on screen', { timeout: 60000 }, () => {
  it('creatures appear beyond the edge of a zoomed-out screen (without the screen, many would appear on it)', () => {
    const blind = game();
    const before = spawns(blind, 90, false);
    expect(before.length).toBeGreaterThan(2);
    expect(before.filter((s) => onScreen(blind, s)).length).toBeGreaterThan(0);

    const g = game();
    const after = spawns(g, 90, true);
    expect(after.length).toBeGreaterThan(2);
    expect(after.filter((s) => onScreen(g, s))).toEqual([]);
  });

  it('a far creature stays while it is on screen and goes once it is not', () => {
    const g = game();
    const p = g.player;
    const at = openSpotNear(g.map, p.x + 52 * TILE, p.y, 8) ?? { x: p.x + 52 * TILE, y: p.y };
    const deer = g.spawnCreature('deer', at.x, at.y, 2, { spawnKey: 'amb' });
    g.view = { x: (p.x + at.x) / 2, y: p.y, hw: 34 * TILE, hh: 20 * TILE };
    run(g, 60 * 4);
    expect(g.actors.includes(deer)).toBe(true);
    g.view = null;
    run(g, 60 * 4);
    expect(g.actors.includes(deer)).toBe(false);
  });

  it("a ruin's guards are placed before it comes on screen", () => {
    const g = game();
    const p = g.player;
    // A point of interest with guards, and a spot about 44 tiles from it (beyond the usual 36).
    for (const info of g.world.index.pois) {
      if (!info.markers.some((m) => m.type === 'enemies')) continue;
      const poi = g.world.macro.pois[info.id];
      const px = poi.x * TILE + 8, py = poi.y * TILE + 8;
      const spot = openSpotNear(g.map, px - 44 * TILE, py, 4);
      if (!spot || Math.hypot(spot.x - px, spot.y - py) < 42 * TILE) continue;
      p.x = spot.x;
      p.y = spot.y;
      // Without a screen, 44 tiles is too far to wake it.
      g.spawnTimer = 0;
      run(g, 90);
      expect(poiState(g, poi.id).active).toBe(false);
      // A zoomed-out screen that reaches it does.
      g.view = { x: p.x, y: p.y - 8, hw: 40 * TILE, hh: 22 * TILE };
      run(g, 90);
      expect(poiState(g, poi.id).active).toBe(true);
      return;
    }
    throw new Error('no lone point of interest found');
  });
});
