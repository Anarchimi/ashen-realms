import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { dungeonSystem } from '../src/sim/dungeon';
import { doInteract } from '../src/sim/interact';
import { O } from '../src/world/defs';
import { TILE } from '../src/world/tilemap';
import { arena, foe, newGame, run, seedMathRandom } from './harness';

let restore: () => void = () => {};
beforeEach(() => { restore = seedMathRandom(99); });
afterEach(() => restore());

function remnantTile(g: ReturnType<typeof newGame>): [number, number] | null {
  const r = g.ps.remnant;
  if (!r) return null;
  return [Math.floor(r.x / TILE), Math.floor(r.y / TILE)];
}

describe('death and recovery', { timeout: 60000 }, () => {
  it('dying drops half your silver as a remnant you can reclaim once', () => {
    const g = newGame({ seed: 'death-1' });
    arena(g);
    g.ps.silver = 101;
    const killer = foe(g, 'wolf', 30, 0, 1);
    g.kill(g.player, killer, null);
    expect(g.player.dead).toBe(true);
    expect(g.ps.silver).toBe(51);
    const [tx, ty] = remnantTile(g)!;
    expect(g.map.objAt(tx, ty)).toBe(O.remnant);
    g.respawnPlayer();
    expect(g.player.dead).toBe(false);
    expect(g.player.hp).toBe(g.player.maxHp);
    doInteract(g, { kind: 'obj', tx, ty, objId: O.remnant, text: '', time: 0 });
    expect(g.ps.silver).toBe(101);
    expect(g.ps.remnant).toBeNull();
    expect(g.map.objAt(tx, ty)).toBe(0);
  });

  it('a second death loses the first remnant, even without silver to drop', () => {
    const g = newGame({ seed: 'death-2' });
    arena(g);
    g.ps.silver = 80;
    g.kill(g.player, null, null);
    const first = remnantTile(g)!;
    g.respawnPlayer();
    g.ps.silver = 0;
    g.kill(g.player, null, null);
    expect(g.ps.remnant).toBeNull();
    expect(g.map.objAt(first[0], first[1])).toBe(0);
    g.respawnPlayer();
    expect(g.ps.silver).toBe(0);
  });

  it('an old remnant marker left on another map pays nothing', () => {
    const g = newGame({ seed: 'death-3' });
    arena(g);
    g.ps.silver = 60;
    g.kill(g.player, null, null);
    const [tx, ty] = remnantTile(g)!;
    g.respawnPlayer();
    // Pretend the current remnant belongs elsewhere (a later death in a dungeon).
    g.ps.remnant = { mapId: 'dun:1:1', x: 10, y: 10, silver: 999 };
    const before = g.ps.silver;
    doInteract(g, { kind: 'obj', tx, ty, objId: O.remnant, text: '', time: 0 });
    expect(g.ps.silver).toBe(before);
    expect(g.ps.remnant?.silver).toBe(999);
    expect(g.map.objAt(tx, ty)).toBe(0);
  });

  it('dying underground respawns at the rest point on the surface, with a clean floor state', () => {
    const g = newGame({ seed: 'death-4' });
    const ds = dungeonSystem()!;
    const poi = g.world.macro.pois.find((q) => ds.kindOf(q))!;
    const rest = { ...g.ps.restPoint };
    ds.enterFloor(poi.id, 1, 'top');
    expect(g.inDungeon).toBe(true);
    g.kill(g.player, null, null);
    g.respawnPlayer();
    expect(g.inDungeon).toBe(false);
    expect(g.mapId).toBe('overworld');
    expect(g.player.x).toBe(rest.x);
    expect(g.player.y).toBe(rest.y);
    run(g, 60);
    expect(g.player.dead).toBe(false);
  });

  it('respawning clears nearby hostiles so you do not wake into a fight', () => {
    const g = newGame({ seed: 'death-5' });
    arena(g);
    const rp = g.ps.restPoint;
    g.player.x = rp.x; g.player.y = rp.y;
    const w = foe(g, 'wolf', 40, 0, 1);
    g.kill(g.player, w, null);
    g.respawnPlayer();
    run(g, 2);
    expect(w.dead).toBe(true);
  });
});
