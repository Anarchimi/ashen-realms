import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { flare } from '../src/sim/attacks';
import type { Game } from '../src/sim/game';
import type { GameWorld } from '../src/sim/gameworld';
import { doInteract } from '../src/sim/interact';
import { MIMIC_MIN_LEVEL, isMimic, mimicTell } from '../src/sim/mimic';
import { O } from '../src/world/defs';
import { TILE } from '../src/world/tilemap';
import { arena, buildWorld, newGame, run, seedMathRandom, setLevel } from './harness';

/**
 * Mimics: some plain chests in the wilder lands are Gloamspawn. Opening one
 * springs it; a Flare springs it stunned; an open lantern catches it drooling.
 */
let restore: () => void = () => {};
beforeEach(() => { restore = seedMathRandom(23); });
afterEach(() => restore());

let world: GameWorld | null = null;

/** A game with the player in a clear arena in a region of level 6 or more. */
function wildGame(): Game {
  world ??= buildWorld('mimic', 512);
  const g = newGame({ world, rngSeed: 4 });
  const reg = g.world.macro.regions.filter((r) => r.level >= MIMIC_MIN_LEVEL + 2).sort((a, b) => a.level - b.level)[0];
  if (!reg) throw new Error('no region of level 6+');
  const p = g.player;
  // Somewhere passable near the region's middle that is still in the region.
  for (let r = 0; r < 40; r++) {
    let found = false;
    for (let k = 0; k < 16 && !found; k++) {
      const tx = Math.round(reg.cx + Math.cos(k) * r), ty = Math.round(reg.cy + Math.sin(k) * r);
      const x = tx * TILE + 8, y = ty * TILE + 8;
      if (g.passablePx(x, y) && g.regionAt(x, y)?.id === reg.id) { p.x = x; p.y = y; found = true; }
    }
    if (found) break;
  }
  arena(g, 12);
  setLevel(g, reg.level);
  run(g, 1);
  return g;
}

/** Lay plain chests over a block of tiles around the player; return the mimic tiles. */
function chests(g: Game, half = 9): { all: [number, number][]; mimics: [number, number][] } {
  const cx = Math.floor(g.player.x / TILE), cy = Math.floor(g.player.y / TILE);
  const all: [number, number][] = [];
  g.map.recording = false;
  for (let ty = cy - half; ty <= cy + half; ty++) for (let tx = cx - half; tx <= cx + half; tx++) {
    if (Math.abs(tx - cx) < 2 && Math.abs(ty - cy) < 2) continue;
    g.map.setObj(tx, ty, O.chest);
    all.push([tx, ty]);
  }
  g.map.recording = true;
  return { all, mimics: all.filter(([tx, ty]) => isMimic(g, tx, ty)) };
}

function clearChests(g: Game, tiles: [number, number][], keep: [number, number][] = []): void {
  g.map.recording = false;
  for (const [tx, ty] of tiles) if (!keep.some(([kx, ky]) => kx === tx && ky === ty)) g.map.setObj(tx, ty, 0);
  g.map.recording = true;
}

describe('mimics', { timeout: 60000 }, () => {
  it('a few plain chests in the wilder lands are mimics: the same ones every time, never iron ones, none in gentle lands', () => {
    const g = wildGame();
    const { all, mimics } = chests(g);
    const share = mimics.length / all.length;
    expect(share).toBeGreaterThan(0.02);
    expect(share).toBeLessThan(0.15);
    expect(chests(g).mimics).toEqual(mimics);
    // An iron chest on a mimic's tile is only a chest.
    const [mx, my] = mimics[0];
    g.map.setObj(mx, my, O.ironchest);
    expect(isMimic(g, mx, my)).toBe(false);
    // The gentle start: no mimics at all.
    const home = newGame({ world: world!, rngSeed: 4 });
    arena(home, 12);
    expect(home.levelAt(home.player.x, home.player.y)).toBeLessThan(MIMIC_MIN_LEVEL);
    expect(chests(home).mimics.length).toBe(0);
  });

  it('opening a mimic springs it and it bites first; killed, it pays like a rich chest', () => {
    const g = wildGame();
    const { all, mimics } = chests(g, 7);
    const [tx, ty] = mimics.sort((a, b) => Math.hypot(a[0] * TILE - g.player.x, a[1] * TILE - g.player.y) - Math.hypot(b[0] * TILE - g.player.x, b[1] * TILE - g.player.y))[0];
    clearChests(g, all, [[tx, ty]]);
    g.player.x = tx * TILE + 8; g.player.y = (ty + 1) * TILE + 8;
    const drops0 = g.drops.length;
    doInteract(g, { kind: 'obj', tx, ty, objId: O.chest, text: '', time: 0 });
    const m = g.actors.find((a) => !a.dead && a.data.mimic);
    expect(m).toBeTruthy();
    expect(m!.defId).toBe('mimic');
    expect(g.map.objAt(tx, ty)).toBe(0);
    expect(g.drops.length).toBe(drops0);
    expect(m!.targetId).toBe(g.player.id);
    expect(g.ps.deeds.mimic).toBe(1);
    // It strikes at once.
    let struck = false;
    for (let i = 0; i < 40 && !struck; i++) { run(g, 1); struck = m!.action?.kind === 'attack'; }
    expect(struck).toBe(true);
    g.kill(m!, g.player, { dmg: { physical: 999 }, kind: 'melee', crit: false });
    const items = g.drops.slice(drops0).filter((d) => d.item);
    expect(items.length).toBeGreaterThan(0);
  });

  it('a Flare springs the mimics in its light, stunned and laid open', () => {
    const g = wildGame();
    const { all, mimics } = chests(g, 7);
    const near = mimics.sort((a, b) => Math.hypot(a[0] * TILE - g.player.x, a[1] * TILE - g.player.y) - Math.hypot(b[0] * TILE - g.player.x, b[1] * TILE - g.player.y))[0];
    clearChests(g, all, [near]);
    g.player.x = near[0] * TILE + 8 + 2 * TILE; g.player.y = near[1] * TILE + 8;
    g.ps.fuel = 100;
    g.ps.flareCd = 0;
    expect(flare(g)).toBe(true);
    const m = g.actors.find((a) => !a.dead && a.data.mimic);
    expect(m).toBeTruthy();
    expect(m!.hasStatus('stunned')).toBe(true);
    expect(m!.hasStatus('exposed')).toBe(true);
  });

  it('an open lantern catches a mimic drooling; a dark or shuttered one does not', () => {
    const g = wildGame();
    const { all, mimics } = chests(g, 7);
    const near = mimics[0];
    clearChests(g, all, [near]);
    g.player.x = near[0] * TILE + 8 + 3 * TILE; g.player.y = near[1] * TILE + 8;
    g.ps.fuel = 100;
    g.ps.lanternLit = false;
    expect(mimicTell(g)).toEqual([]);
    g.ps.lanternLit = true;
    g.ps.lanternShutter = false;
    expect(mimicTell(g)).toEqual([near]);
    g.ps.lanternShutter = true;
    expect(mimicTell(g)).toEqual([]);
    // Too far for the lantern to show it.
    g.ps.lanternShutter = false;
    g.player.x = near[0] * TILE + 8 + 7 * TILE;
    expect(mimicTell(g)).toEqual([]);
  });
});
