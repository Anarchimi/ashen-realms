import { describe, expect, it } from 'vitest';
import { DUNGEON_THEMES } from '../src/data/dungeons';
import { DungeonKind } from '../src/data/pois';
import { O, OBJ_BY_ID, W } from '../src/world/defs';
import { DungeonPlan, generateDungeon } from '../src/world/dungeongen';

/**
 * Flood fill over tiles the game itself treats as walkable (solid props block);
 * gates count as open when `openGates` is set, cracked walls as broken when `breakCracked` is.
 */
function reach(plan: DungeonPlan, openGates: boolean, breakCracked = false): Uint8Array {
  const m = plan.map;
  const seen = new Uint8Array(m.w * m.h);
  const gateTiles = new Set(plan.gates.map((g) => g.y * m.w + g.x));
  const q = [plan.arrive.y * m.w + plan.arrive.x];
  seen[q[0]] = 1;
  for (let k = 0; k < q.length; k++) {
    const c = q[k];
    const x = c % m.w, y = (c / m.w) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (!m.inBounds(nx, ny)) continue;
      const i = ny * m.w + nx;
      if (seen[i]) continue;
      // Round props of radius 4+ cannot be squeezed past in a one-tile corridor; treat them as blocking.
      const bulky = m.obj[i] !== 0 && OBJ_BY_ID[m.obj[i]].solid >= 4 && OBJ_BY_ID[m.obj[i]].solid !== 99;
      const passable = (m.isPassable(nx, ny) && !bulky) || (openGates && gateTiles.has(i)) || (breakCracked && m.wall[i] === W.Cracked);
      if (!passable) continue;
      seen[i] = 1;
      q.push(i);
    }
  }
  return seen;
}

const KINDS = Object.keys(DUNGEON_THEMES) as DungeonKind[];

describe('dungeon generation', () => {
  for (const kind of KINDS) {
    it(`${kind}: every floor is connected and solvable`, () => {
      const floors = DUNGEON_THEMES[kind].floors;
      for (const seed of [1, 77, 4242, 99991, 5, 31337, 2026, 8080, 123456, 7, 999, 65535, 314159, 271828, 1618, 4096]) {
        for (let floor = 1; floor <= floors; floor++) {
          const plan = generateDungeon(kind, seed, floor, floors);
          const m = plan.map;
          const at = (x: number, y: number) => y * m.w + x;
          expect(m.isPassable(plan.arrive.x, plan.arrive.y), `${kind} s${seed} f${floor} arrival`).toBe(true);
          expect(m.obj[at(plan.stairsUp.x, plan.stairsUp.y)]).toBe(O.exit);
          const all = reach(plan, true);
          if (floor < floors) {
            expect(plan.stairsDown, `${kind} f${floor} stairs down`).not.toBeNull();
            expect(all[at(plan.stairsDown!.x, plan.stairsDown!.y)] || neighbourSeen(all, m.w, plan.stairsDown!.x, plan.stairsDown!.y), `${kind} s${seed} f${floor} stairs reachable`).toBeTruthy();
          } else {
            expect(plan.boss, `${kind} boss`).not.toBeNull();
            expect(all[at(plan.boss!.x, plan.boss!.y)] || neighbourSeen(all, m.w, plan.boss!.x, plan.boss!.y), `${kind} s${seed} f${floor} boss reachable`).toBeTruthy();
          }
          // Puzzle pieces must be reachable without passing the gate they open.
          const locked = reach(plan, false);
          for (const l of plan.levers) expect(locked[at(l.x, l.y)] || neighbourSeen(locked, m.w, l.x, l.y), `${kind} s${seed} f${floor} lever`).toBeTruthy();
          for (const b of plan.braziers) expect(locked[at(b.x, b.y)] || neighbourSeen(locked, m.w, b.x, b.y), `${kind} s${seed} f${floor} brazier`).toBeTruthy();
          if (plan.keyChest) expect(locked[at(plan.keyChest.x, plan.keyChest.y)] || neighbourSeen(locked, m.w, plan.keyChest.x, plan.keyChest.y), `${kind} s${seed} f${floor} key`).toBeTruthy();
          // Every floor is roomy and has things to fight.
          let open = 0;
          for (let i = 0; i < m.w * m.h; i++) if (!m.wall[i]) open++;
          expect(open, `${kind} s${seed} f${floor} open area`).toBeGreaterThan(600);
          expect(plan.markers.filter((mk) => mk.type === 'enemies').length, `${kind} s${seed} f${floor} encounters`).toBeGreaterThanOrEqual(3);
          if (plan.boss) expect(Math.hypot(plan.boss.x - plan.arrive.x, plan.boss.y - plan.arrive.y), `${kind} s${seed} f${floor} boss distance`).toBeGreaterThan(18);
          // Encounters are placed on open ground, and every one can be walked to
          // (secret closets need their cracked wall broken first).
          const secret = reach(plan, true, true);
          for (const mk of plan.markers) {
            expect(m.wall[at(mk.x, mk.y)], `${kind} marker on wall`).toBe(0);
            expect(secret[at(mk.x, mk.y)] || neighbourSeen(secret, m.w, mk.x, mk.y), `${kind} s${seed} f${floor} ${mk.type} at ${mk.x},${mk.y} reachable`).toBeTruthy();
          }
        }
      }
    });
  }

  it('wide sweep: every marker and the stairs can be walked to on 60 seeds of every kind', () => {
    const bad: string[] = [];
    for (const kind of KINDS) {
      const floors = DUNGEON_THEMES[kind].floors;
      for (let s = 1; s <= 60; s++) {
        for (let floor = 1; floor <= floors; floor++) {
          const plan = generateDungeon(kind, s * 104729, floor, floors);
          const seen = reach(plan, true, true);
          const w = plan.map.w;
          const ok = (x: number, y: number) => seen[y * w + x] || neighbourSeen(seen, w, x, y);
          for (const mk of plan.markers) if (!ok(mk.x, mk.y)) bad.push(`${kind} ${s * 104729} f${floor} ${mk.type}`);
          if (plan.stairsDown && !ok(plan.stairsDown.x, plan.stairsDown.y)) bad.push(`${kind} ${s * 104729} f${floor} stairs`);
        }
      }
    }
    expect(bad).toEqual([]);
  }, 60000);

  it('is deterministic for a seed', () => {
    const a = generateDungeon('barrow', 1234, 1, 2);
    const b = generateDungeon('barrow', 1234, 1, 2);
    expect(Array.from(a.map.wall)).toEqual(Array.from(b.map.wall));
    expect(Array.from(a.map.obj)).toEqual(Array.from(b.map.obj));
  });
});

function neighbourSeen(seen: Uint8Array, w: number, x: number, y: number): boolean {
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (seen[(y + dy) * w + x + dx]) return true;
  return false;
}
