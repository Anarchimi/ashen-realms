import { RNG } from '../core/rng';
import { DUNGEON_THEMES, DungeonTheme, PuzzleKind } from '../data/dungeons';
import { DungeonKind } from '../data/pois';
import { G, GROUND_BY_ID, O, OBJ_BY_ID, W } from './defs';
import { Marker } from './structures';
import { F_INDOOR, F_NOSPAWN, F_STRUCT, TileMap } from './tilemap';

/**
 * Dungeon floors: rooms-and-corridors (minimum spanning tree plus a few
 * loops), cellular-automata caves, and timbered mines. Every floor has an
 * arrival point by the stairs up; the last floor has a boss room behind an
 * arena gate, other floors have stairs down behind a puzzle gate.
 */
export interface DRoom {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  kind: 'entry' | 'normal' | 'boss' | 'stairs' | 'secret';
  depth: number;
  links: number[];
}

export interface DGate {
  x: number;
  y: number;
  /** How it opens: a key, a lever, lighting braziers, a Flare on an Auric seal, or the boss arena. */
  lock: PuzzleKind | 'arena';
  room: number;
}

export interface DTrap {
  x: number;
  y: number;
  kind: 'spikes' | 'firejet' | 'dartwall';
  /** Dart direction (radians). */
  dir: number;
  phase: number;
}

export interface DungeonPlan {
  map: TileMap;
  kind: DungeonKind;
  floor: number;
  floors: number;
  rooms: DRoom[];
  arrive: { x: number; y: number };
  stairsUp: { x: number; y: number };
  stairsDown: { x: number; y: number } | null;
  bossRoom: number;
  boss: { x: number; y: number } | null;
  markers: Marker[];
  gates: DGate[];
  levers: { x: number; y: number; gate: number }[];
  braziers: { x: number; y: number; gate: number }[];
  keyChest: { x: number; y: number; gate: number } | null;
  rewardChest: { x: number; y: number } | null;
  traps: DTrap[];
  /** Tiles reserved for story props (journals, the Heartpyre). */
  props: { x: number; y: number; kind: string }[];
}

class Builder {
  readonly map: TileMap;
  readonly keep = new Set<number>();

  constructor(readonly w: number, readonly h: number, readonly t: DungeonTheme, readonly rng: RNG) {
    this.map = new TileMap(w, h);
    this.map.ground.fill(t.floor);
    this.map.wall.fill(t.wall);
    this.map.flags.fill(F_STRUCT | F_INDOOR | F_NOSPAWN);
  }

  ok(x: number, y: number): boolean {
    return x > 0 && y > 0 && x < this.w - 1 && y < this.h - 1;
  }
  i(x: number, y: number): number {
    return y * this.w + x;
  }
  isFloor(x: number, y: number): boolean {
    return this.map.inBounds(x, y) && this.map.wall[this.i(x, y)] === 0;
  }
  carve(x: number, y: number, ground?: number): void {
    if (!this.ok(x, y)) return;
    const i = this.i(x, y);
    this.map.wall[i] = 0;
    if (ground !== undefined) this.map.ground[i] = ground;
  }
  wall(x: number, y: number, w = this.t.wall): void {
    if (!this.map.inBounds(x, y)) return;
    const i = this.i(x, y);
    this.map.wall[i] = w;
    this.map.obj[i] = 0;
  }
  obj(x: number, y: number, key: string, state?: number): boolean {
    if (!this.isFloor(x, y)) return false;
    const id = O[key];
    if (id === undefined) return false;
    const i = this.i(x, y);
    const def = OBJ_BY_ID[id];
    this.map.obj[i] = id;
    this.map.objVar[i] = (this.rng.int(0, def.variants - 1) & 15) | (this.rng.int(0, 15) << 4);
    if (state !== undefined) this.map.objState.set(i, state);
    return true;
  }
  free(x: number, y: number): boolean {
    if (!this.isFloor(x, y)) return false;
    const i = this.i(x, y);
    if (this.map.obj[i] || this.keep.has(i)) return false;
    return GROUND_BY_ID[this.map.ground[i]].walk;
  }
  wallAdjacent(x: number, y: number): boolean {
    return !this.isFloor(x, y - 1) || !this.isFloor(x - 1, y) || !this.isFloor(x + 1, y);
  }
  reserve(x: number, y: number, r = 0): void {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (this.map.inBounds(x + dx, y + dy)) this.keep.add(this.i(x + dx, y + dy));
  }
}

export function generateDungeon(kind: DungeonKind, seed: number, floor: number, floors: number): DungeonPlan {
  // Rare sparse layouts are thrown away and rebuilt from a derived seed.
  let plan = buildFloor(kind, seed, floor, floors, 0);
  for (let attempt = 1; attempt < 5 && plan.rooms.filter((r) => r.kind === 'normal').length < 6; attempt++) plan = buildFloor(kind, seed, floor, floors, attempt);
  return plan;
}

function buildFloor(kind: DungeonKind, seed: number, floor: number, floors: number, attempt: number): DungeonPlan {
  const t = DUNGEON_THEMES[kind];
  const rng = new RNG((seed ^ (floor * 0x9e3779b1)) + attempt * 7919);
  const size = t.size + (floor - 1) * 4;
  const b = new Builder(size, size, t, rng);
  const last = floor >= floors;
  const plan: DungeonPlan = {
    map: b.map, kind, floor, floors, rooms: [], arrive: { x: 0, y: 0 }, stairsUp: { x: 0, y: 0 }, stairsDown: null,
    bossRoom: -1, boss: null, markers: [], gates: [], levers: [], braziers: [], keyChest: null, rewardChest: null, traps: [], props: [],
  };
  if (t.layout === 'cave') caveLayout(b, plan, last);
  else roomsLayout(b, plan, last, t.layout === 'mine');
  furnish(b, plan);
  populate(b, plan, last);
  keepConnected(b, plan);
  return plan;
}

/**
 * Furnishing must never seal off part of a floor: a sarcophagus or bookshelf
 * dropped into a doorway once cut whole floors (bosses included) off from the
 * stairs. Flood from the arrival with every gate open; any solid prop standing
 * between reached and unreached open floor is removed. Puzzle pieces, gates,
 * stairs, chests on the plan and story props are never touched.
 */
function keepConnected(b: Builder, plan: DungeonPlan): void {
  const map = b.map;
  const keep = new Set<number>();
  const mark = (p: { x: number; y: number } | null) => { if (p) keep.add(b.i(p.x, p.y)); };
  for (const g of plan.gates) mark(g);
  for (const l of plan.levers) mark(l);
  for (const z of plan.braziers) mark(z);
  for (const p of plan.props) mark(p);
  mark(plan.keyChest); mark(plan.rewardChest); mark(plan.stairsUp); mark(plan.stairsDown);
  const gates = new Set(plan.gates.map((g) => b.i(g.x, g.y)));
  const open = (x: number, y: number) => map.inBounds(x, y) && map.wall[b.i(x, y)] === 0 && GROUND_BY_ID[map.ground[b.i(x, y)]].walk;
  // Secret closets count as connected through their cracked wall (the player breaks it).
  const cracked = (x: number, y: number) => map.inBounds(x, y) && map.wall[b.i(x, y)] === W.Cracked;
  // Round props of radius 4+ (pillars, barrels, statues) fill a one-tile corridor as surely as a wall.
  const bulky = (x: number, y: number) => { const o = map.obj[b.i(x, y)]; return o !== 0 && OBJ_BY_ID[o].solid >= 4 && OBJ_BY_ID[o].solid !== 99; };
  const pass = (x: number, y: number) => gates.has(b.i(x, y)) || (map.isPassable(x, y) && !bulky(x, y)) || cracked(x, y);
  const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (let round = 0; round < 64; round++) {
    const seen = new Uint8Array(map.w * map.h);
    const q = [b.i(plan.arrive.x, plan.arrive.y)];
    seen[q[0]] = 1;
    for (let k = 0; k < q.length; k++) {
      const x = q[k] % map.w, y = (q[k] / map.w) | 0;
      for (const [dx, dy] of N4) {
        const nx = x + dx, ny = y + dy;
        if (!map.inBounds(nx, ny) || seen[b.i(nx, ny)] || !pass(nx, ny)) continue;
        seen[b.i(nx, ny)] = 1;
        q.push(b.i(nx, ny));
      }
    }
    let removed = 0;
    for (const c of q) {
      const x = c % map.w, y = (c / map.w) | 0;
      for (const [dx, dy] of N4) {
        const nx = x + dx, ny = y + dy, ni = b.i(nx, ny);
        if (!map.inBounds(nx, ny) || pass(nx, ny) || seen[ni] || keep.has(ni)) continue;
        // A blocking prop (or a flooded room's deep water) next to reached floor: does it hide open floor behind it?
        const prop = open(nx, ny);
        const deep = map.wall[ni] === 0 && map.ground[ni] === G.Water;
        if (!prop && !deep) continue;
        if (!N4.some(([ex, ey]) => { const ox = nx + ex, oy = ny + ey; return (open(ox, oy) || cracked(ox, oy)) && pass(ox, oy) && !seen[b.i(ox, oy)]; })) continue;
        if (deep) map.ground[ni] = G.Shallows;
        else { map.obj[ni] = 0; map.objState.delete(ni); }
        removed++;
      }
    }
    if (!removed) break;
  }
}

// ------------------------------------------------------------------ rooms layout

function overlaps(rooms: DRoom[], x: number, y: number, w: number, h: number, pad: number): boolean {
  for (const r of rooms) {
    if (x - pad < r.x + r.w && x + w + pad > r.x && y - pad < r.y + r.h && y + h + pad > r.y) return true;
  }
  return false;
}

function center(r: DRoom): [number, number] {
  return [r.x + (r.w >> 1), r.y + (r.h >> 1)];
}

function roomsLayout(b: Builder, plan: DungeonPlan, last: boolean, mine: boolean): void {
  const { rng, w, h } = b;
  const rooms = plan.rooms;
  // Entry near the bottom, the goal room near the top.
  const ew = 8, eh = 7;
  rooms.push({ id: 0, x: (w >> 1) - (ew >> 1) + rng.int(-6, 6), y: h - eh - 3, w: ew, h: eh, kind: 'entry', depth: 0, links: [] });
  const gw = last ? 15 : 9, gh = last ? 12 : 8;
  rooms.push({ id: 1, x: (w >> 1) - (gw >> 1) + rng.int(-8, 8), y: 3, w: gw, h: gh, kind: last ? 'boss' : 'stairs', depth: 0, links: [] });
  // Other rooms stay below the goal room's band, so no corridor between them can cut
  // through it: the goal is reachable only through its gated doorway.
  const band = rooms[1].y + gh + 3;
  const target = rng.int(10, 14);
  for (let tries = 0; tries < 1200 && rooms.length < target; tries++) {
    const rw = rng.int(6, 12), rh = rng.int(5, 9);
    const x = rng.int(2, w - rw - 3), y = rng.int(band, h - rh - 4);
    if (overlaps(rooms, x, y, rw, rh, 2)) continue;
    rooms.push({ id: rooms.length, x, y, w: rw, h: rh, kind: 'normal', depth: 0, links: [] });
  }
  for (const r of rooms) {
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
      const alt = b.t.floorAlt !== undefined && r.kind !== 'entry' && rng.chance(0.08) ? b.t.floorAlt : undefined;
      b.carve(x, y, alt);
    }
  }
  // Minimum spanning tree over all rooms except the goal room, then link the goal as a leaf.
  const inTree = new Set<number>([0]);
  const edges: [number, number][] = [];
  const dist = (a: DRoom, c: DRoom) => { const [ax, ay] = center(a), [cx, cy] = center(c); return Math.hypot(ax - cx, ay - cy); };
  const pool = rooms.filter((r) => r.id !== 1);
  while (inTree.size < pool.length) {
    let best: [number, number] | null = null, bd = Infinity;
    for (const a of pool) {
      if (!inTree.has(a.id)) continue;
      for (const c of pool) {
        if (inTree.has(c.id)) continue;
        const d = dist(a, c);
        if (d < bd) { bd = d; best = [a.id, c.id]; }
      }
    }
    if (!best) break;
    inTree.add(best[1]);
    edges.push(best);
  }
  // A few loops so the map is not a pure tree.
  for (const a of pool) {
    if (a.kind === 'entry' || !rng.chance(0.3)) continue;
    const near = pool.filter((c) => c.id !== a.id && !edges.some(([p, q]) => (p === a.id && q === c.id) || (p === c.id && q === a.id)))
      .sort((p, q) => dist(a, p) - dist(a, q))[0];
    if (near && dist(a, near) < 26) edges.push([a.id, near.id]);
  }
  const goal = rooms[1];
  const goalLink = pool.filter((r) => r.kind !== 'entry').sort((p, q) => dist(goal, p) - dist(goal, q))[0] ?? rooms[0];
  for (const [p, q] of edges) corridor(b, rooms[p], rooms[q], mine);
  const door = corridor(b, goalLink, goal, mine, true);
  for (const [p, q] of edges) { rooms[p].links.push(q); rooms[q].links.push(p); }
  goalLink.links.push(goal.id);
  goal.links.push(goalLink.id);
  // Depth from the entry.
  const depth = new Map<number, number>([[0, 0]]);
  const queue = [0];
  while (queue.length) {
    const id = queue.shift()!;
    for (const n of rooms[id].links) if (!depth.has(n)) { depth.set(n, depth.get(id)! + 1); queue.push(n); }
  }
  for (const r of rooms) r.depth = depth.get(r.id) ?? 1;
  // Stairs up at the top wall of the entry room; arrive just below them.
  const e = rooms[0];
  const sx = e.x + (e.w >> 1), sy = e.y;
  b.obj(sx, sy, 'exit');
  b.reserve(sx, sy, 1);
  plan.stairsUp = { x: sx, y: sy };
  plan.arrive = { x: sx, y: sy + 2 };
  b.reserve(sx, sy + 2, 1);
  // Goal room: boss arena or stairs down, behind a gate in a one-tile doorway.
  plan.bossRoom = goal.id;
  const [gx, gy] = center(goal);
  if (last) plan.boss = { x: gx, y: gy };
  else {
    b.obj(gx, gy, 'stairsdown');
    plan.stairsDown = { x: gx, y: gy };
    b.reserve(gx, gy, 1);
  }
  if (door) {
    const puzzle = b.t.puzzles.length ? rng.pick(b.t.puzzles) : null;
    if (puzzle === 'seal') {
      b.obj(door.x, door.y, 'sealdoor', 0);
      plan.gates.push({ x: door.x, y: door.y, lock: 'seal', room: goal.id });
    } else {
      // Unlocked arena gates start open; puzzle gates start shut.
      b.obj(door.x, door.y, 'gate', puzzle ? 0 : 1);
      plan.gates.push({ x: door.x, y: door.y, lock: puzzle ?? 'arena', room: goal.id });
    }
    b.reserve(door.x, door.y, 1);
    if (puzzle) placePuzzle(b, plan, puzzle, plan.gates.length - 1);
  }
  // Secret closet behind a cracked wall.
  if (rng.chance(0.55)) secretCloset(b, plan);
}

/** Carve an L-shaped corridor between two rooms. Returns the doorway tile on `c` if `door`. */
function corridor(b: Builder, a: DRoom, c: DRoom, mine: boolean, door = false): { x: number; y: number } | null {
  const [ax, ay] = center(a), [cx, cy] = center(c);
  const g = b.t.corridor;
  const width = mine ? 2 : b.rng.chance(0.7) ? 2 : 1;
  const pts: [number, number][] = [];
  const horizFirst = b.rng.chance(0.5);
  const mx = horizFirst ? cx : ax, my = horizFirst ? ay : cy;
  const line = (x0: number, y0: number, x1: number, y1: number) => {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (let k = 0; k <= n; k++) pts.push([Math.round(x0 + ((x1 - x0) * k) / Math.max(1, n)), Math.round(y0 + ((y1 - y0) * k) / Math.max(1, n))]);
  };
  line(ax, ay, mx, my);
  line(mx, my, cx, cy);
  const inRoom = (r: DRoom, x: number, y: number) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
  let doorTile: { x: number; y: number } | null = null;
  for (let k = 0; k < pts.length; k++) {
    const [x, y] = pts[k];
    const outside = !inRoom(a, x, y) && !inRoom(c, x, y);
    for (let dy = 0; dy < width; dy++) for (let dx = 0; dx < width; dx++) {
      if (!b.isFloor(x + dx, y + dy) || outside) b.carve(x + dx, y + dy, outside && g !== undefined ? g : undefined);
    }
    if (mine && outside && k % 5 === 0) {
      // Timber props along mine shafts.
      if (b.ok(x - 1, y) && !b.isFloor(x - 1, y)) b.wall(x - 1, y, W.Wood);
    }
    // The first tile outside the goal room along the path becomes its doorway.
    if (door && !doorTile && !inRoom(c, x, y) && k + 1 < pts.length && inRoom(c, pts[k + 1][0], pts[k + 1][1])) doorTile = { x, y };
  }
  if (door && doorTile && width > 1) {
    // Narrow the doorway to one tile so a single gate closes it.
    const { x, y } = doorTile;
    const horizontal = Math.abs(cx - x) > Math.abs(cy - y);
    if (horizontal) { if (!inRoom(c, x, y + 1)) b.wall(x, y + 1); }
    else if (!inRoom(c, x + 1, y)) b.wall(x + 1, y);
  }
  return doorTile;
}

function secretCloset(b: Builder, plan: DungeonPlan): void {
  const { rng } = b;
  const cands = plan.rooms.filter((r) => r.kind === 'normal');
  rng.shuffle(cands);
  for (const r of cands) {
    for (const side of rng.shuffle(['n', 's', 'e', 'w'] as ('n' | 's' | 'e' | 'w')[])) {
      // Wall tile between room and closet, closet 3x3 beyond it.
      let wx: number, wy: number, cx: number, cy: number;
      if (side === 'n') { wx = r.x + (r.w >> 1); wy = r.y - 1; cx = wx - 1; cy = wy - 3; }
      else if (side === 's') { wx = r.x + (r.w >> 1); wy = r.y + r.h; cx = wx - 1; cy = wy + 1; }
      else if (side === 'w') { wx = r.x - 1; wy = r.y + (r.h >> 1); cx = wx - 3; cy = wy - 1; }
      else { wx = r.x + r.w; wy = r.y + (r.h >> 1); cx = wx + 1; cy = wy - 1; }
      let solid = b.ok(cx - 1, cy - 1) && b.ok(cx + 3, cy + 3);
      for (let y = cy - 1; y <= cy + 3 && solid; y++) for (let x = cx - 1; x <= cx + 3; x++) if (b.isFloor(x, y)) { solid = false; break; }
      if (!solid || b.isFloor(wx, wy)) continue;
      for (let y = cy; y < cy + 3; y++) for (let x = cx; x < cx + 3; x++) b.carve(x, y);
      b.wall(wx, wy, W.Cracked);
      b.obj(cx + 1, cy + 1, 'ironchest');
      if (rng.chance(0.5)) plan.markers.push({ type: 'lore', x: cx + (rng.chance(0.5) ? 0 : 2), y: cy + 2 });
      plan.rooms.push({ id: plan.rooms.length, x: cx, y: cy, w: 3, h: 3, kind: 'secret', depth: r.depth + 1, links: [r.id] });
      return;
    }
  }
}

function placePuzzle(b: Builder, plan: DungeonPlan, kind: PuzzleKind, gate: number): void {
  const { rng } = b;
  const side = plan.rooms.filter((r) => r.kind === 'normal').sort((p, q) => q.depth - p.depth || (q.links.length === 1 ? 1 : 0) - (p.links.length === 1 ? 1 : 0));
  const pickSpot = (r: DRoom, wallSide = false): [number, number] | null => {
    for (let k = 0; k < 40; k++) {
      const x = r.x + rng.int(1, r.w - 2), y = wallSide ? r.y : r.y + rng.int(1, r.h - 2);
      if (b.free(x, y)) return [x, y];
    }
    return null;
  };
  switch (kind) {
    case 'key': {
      // The key waits in the deepest side room.
      const r = side.find((x) => x.links.length === 1) ?? side[0];
      const s = r ? pickSpot(r) : null;
      if (s) {
        b.obj(s[0], s[1], 'ironchest');
        b.reserve(s[0], s[1], 1);
        plan.keyChest = { x: s[0], y: s[1], gate };
      } else unlockGate(b, plan, gate);
      break;
    }
    case 'lever': {
      const r = side[0];
      const s = r ? pickSpot(r, true) : null;
      if (s) {
        b.obj(s[0], s[1], 'lever', 0);
        b.reserve(s[0], s[1], 1);
        plan.levers.push({ x: s[0], y: s[1], gate });
      } else unlockGate(b, plan, gate);
      break;
    }
    case 'braziers': {
      // Unlit braziers in three different rooms; light them all.
      const rooms = rng.shuffle([...side]).slice(0, 3);
      for (const r of rooms) {
        const s = pickSpot(r);
        if (!s) continue;
        b.obj(s[0], s[1], 'brazier', 0);
        b.map.objState.delete(b.i(s[0], s[1]));
        b.reserve(s[0], s[1], 1);
        plan.braziers.push({ x: s[0], y: s[1], gate });
      }
      if (!plan.braziers.length) unlockGate(b, plan, gate);
      break;
    }
    case 'seal':
      break;
  }
}

/** Fallback when a puzzle could not be placed: the gate becomes a plain arena gate. */
function unlockGate(b: Builder, plan: DungeonPlan, gate: number): void {
  const g = plan.gates[gate];
  g.lock = 'arena';
  b.map.objState.set(b.i(g.x, g.y), 1);
}

// ------------------------------------------------------------------ cave layout

/** Cellular-automaton cave: 1 = rock. Early passes also seed pillars in wide-open areas. */
function caveGrid(rng: RNG, w: number, h: number): Uint8Array {
  let grid = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const edge = x < 2 || y < 2 || x >= w - 2 || y >= h - 2;
    grid[y * w + x] = edge || rng.chance(0.45) ? 1 : 0;
  }
  for (let it = 0; it < 5; it++) {
    const next = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1) { next[y * w + x] = 1; continue; }
      let n1 = 0, n2 = 0;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const xx = x + dx, yy = y + dy;
        const v = xx < 0 || yy < 0 || xx >= w || yy >= h ? 1 : grid[yy * w + xx];
        n2 += v;
        if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1) n1 += v;
      }
      next[y * w + x] = n1 >= 5 || (it < 3 && n2 <= 2) ? 1 : 0;
    }
    grid = next;
  }
  return grid;
}

function caveLayout(b: Builder, plan: DungeonPlan, last: boolean): void {
  const { rng, w, h } = b;
  // Retry until the cave is roomy enough to explore.
  let grid = caveGrid(rng, w, h);
  for (let tries = 0; tries < 6; tries++) {
    let open = 0;
    for (let i = 0; i < w * h; i++) if (!grid[i]) open++;
    if (open > w * h * 0.35) break;
    grid = caveGrid(rng, w, h);
  }
  // Keep the largest open region.
  const label = new Int32Array(w * h).fill(-1);
  let bestLabel = -1, bestSize = 0;
  for (let i = 0; i < w * h; i++) {
    if (grid[i] || label[i] >= 0) continue;
    const stack = [i];
    label[i] = i;
    let size = 0;
    while (stack.length) {
      const c = stack.pop()!;
      size++;
      const cx = c % w, cy = (c / w) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy;
        const ni = ny * w + nx;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h || grid[ni] || label[ni] >= 0) continue;
        label[ni] = i;
        stack.push(ni);
      }
    }
    if (size > bestSize) { bestSize = size; bestLabel = i; }
  }
  for (let i = 0; i < w * h; i++) if (label[i] === bestLabel) b.carve(i % w, (i / w) | 0);
  // Entry: the lowest open tile near the middle.
  let entry: [number, number] = [w >> 1, h >> 1];
  for (let y = h - 3; y > 2; y--) {
    let found = false;
    for (let dx = 0; dx < w / 2 && !found; dx++) for (const sgn of [1, -1]) {
      const x = (w >> 1) + dx * sgn;
      if (b.isFloor(x, y) && b.isFloor(x, y - 1) && b.isFloor(x, y - 2)) { entry = [x, y]; found = true; break; }
    }
    if (found) break;
  }
  // Clear a landing around the stairs.
  for (let dy = -3; dy <= 1; dy++) for (let dx = -3; dx <= 3; dx++) b.carve(entry[0] + dx, entry[1] + dy);
  const [ex, ey] = entry;
  b.wall(ex, ey + 2);
  b.obj(ex, ey - 3, 'exit');
  plan.stairsUp = { x: ex, y: ey - 3 };
  plan.arrive = { x: ex, y: ey - 1 };
  b.reserve(ex, ey - 1, 2);
  // Distances from the entry.
  const dist = new Int32Array(w * h).fill(-1);
  const q = [ey * w + ex];
  dist[q[0]] = 0;
  let far = q[0];
  for (let k = 0; k < q.length; k++) {
    const c = q[k];
    const cx = c % w, cy = (c / w) | 0;
    if (dist[c] > dist[far]) far = c;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = (cy + dy) * w + cx + dx;
      if (!b.isFloor(cx + dx, cy + dy) || dist[n] >= 0) continue;
      dist[n] = dist[c] + 1;
      q.push(n);
    }
  }
  // An open cavern for the goal, pulled in from the map edge so it is never clipped.
  const R = last ? 7 : 4;
  const fx = Math.max(R + 2, Math.min(w - R - 3, far % w)), fy = Math.max(R + 2, Math.min(h - R - 3, (far / w) | 0));
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) if (dx * dx + dy * dy <= R * R + 1) b.carve(fx + dx, fy + dy);
  plan.rooms.push({ id: 0, x: ex - 3, y: ey - 3, w: 7, h: 5, kind: 'entry', depth: 0, links: [] });
  plan.rooms.push({ id: 1, x: fx - R, y: fy - R, w: R * 2 + 1, h: R * 2 + 1, kind: last ? 'boss' : 'stairs', depth: 99, links: [] });
  plan.bossRoom = 1;
  if (last) plan.boss = { x: fx, y: fy };
  else {
    b.obj(fx, fy, 'stairsdown');
    plan.stairsDown = { x: fx, y: fy };
    b.reserve(fx, fy, 1);
  }
  // Pseudo-rooms: well-spaced open points along the cave for encounters and loot.
  const pts: [number, number][] = [];
  for (let k = 0; k < 600 && pts.length < 12; k++) {
    const x = rng.int(3, w - 4), y = rng.int(3, h - 4);
    const i = y * w + x;
    if (!b.isFloor(x, y) || dist[i] < 12) continue;
    if (Math.hypot(x - fx, y - fy) < R + 6) continue;
    if (pts.some(([px, py]) => Math.hypot(px - x, py - y) < 11)) continue;
    let open = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (b.isFloor(x + dx, y + dy)) open++;
    if (open < 18) continue;
    pts.push([x, y]);
  }
  for (const [x, y] of pts) plan.rooms.push({ id: plan.rooms.length, x: x - 2, y: y - 2, w: 5, h: 5, kind: 'normal', depth: Math.round(dist[y * w + x] / 10), links: [] });
}

// ------------------------------------------------------------------ furnishing

function furnish(b: Builder, plan: DungeonPlan): void {
  const { rng, t } = b;
  const map = b.map;
  // Flooded rooms in the sunken temple.
  if (t.water) {
    for (const r of plan.rooms) {
      if (r.kind !== 'normal' || !rng.chance(t.water)) continue;
      for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
        if (!b.isFloor(x, y) || b.keep.has(b.i(x, y))) continue;
        const edge = x === r.x || y === r.y || x === r.x + r.w - 1 || y === r.y + r.h - 1;
        map.ground[b.i(x, y)] = !edge && r.w > 6 && r.h > 5 && rng.chance(0.25) ? G.Water : G.Shallows;
      }
    }
  }
  for (const r of plan.rooms) {
    if (r.kind === 'secret') continue;
    const area = r.w * r.h;
    // Wall decor along the top wall (visible in 3/4 view).
    for (let x = r.x; x < r.x + r.w; x++) {
      if (!rng.chance(0.18) || !t.wallDecor.length) continue;
      const y = r.y;
      if (!b.free(x, y) || b.isFloor(x, y - 1)) continue;
      b.obj(x, y, pickWeighted(rng, t.wallDecor));
    }
    // Lights.
    if (rng.chance(t.light.perRoom) || r.kind === 'boss' || r.kind === 'entry') {
      const n = r.kind === 'boss' ? 4 : rng.int(1, 2);
      for (let k = 0; k < n; k++) {
        const x = r.x + rng.int(0, r.w - 1), y = t.light.key === 'sconce' ? r.y : r.y + rng.int(0, r.h - 1);
        if (b.free(x, y)) b.obj(x, y, t.light.key);
      }
    }
    // Interior clutter, sparse in the middle so fights have room.
    const count = r.kind === 'boss' ? Math.floor(area / 30) : Math.floor(area / (r.kind === 'entry' ? 30 : 12));
    for (let k = 0; k < count; k++) {
      const key = pickWeighted(rng, t.decor);
      const def = OBJ_BY_ID[O[key]];
      if (!def) continue;
      for (let tries = 0; tries < 6; tries++) {
        const edgeBias = rng.chance(0.7);
        const x = edgeBias ? (rng.chance(0.5) ? r.x : r.x + r.w - 1) : r.x + rng.int(0, r.w - 1);
        const y = edgeBias && rng.chance(0.5) ? r.y + rng.int(0, r.h - 1) : r.y + rng.int(0, r.h - 1);
        if (!b.free(x, y)) continue;
        const liquid = GROUND_BY_ID[map.ground[b.i(x, y)]].liquid;
        if (def.aquatic ? !liquid : liquid) continue;
        if (def.solid >= 6 && !b.wallAdjacent(x, y) && r.kind === 'boss') continue;
        b.obj(x, y, key);
        break;
      }
    }
  }
  // Ore veins against cave walls.
  if (t.ores) {
    let veins = 0;
    for (let k = 0; k < 4000 && veins < 10; k++) {
      const x = rng.int(2, b.w - 3), y = rng.int(2, b.h - 3);
      if (!b.free(x, y) || b.isFloor(x, y - 1)) continue;
      b.obj(x, y, rng.pick(t.ores));
      veins++;
    }
  }
  // Traps in corridors (tiles outside rooms).
  if (t.traps.length) {
    const inAnyRoom = (x: number, y: number) => plan.rooms.some((r) => x >= r.x - 1 && x <= r.x + r.w && y >= r.y - 1 && y <= r.y + r.h);
    let n = 0;
    for (let k = 0; k < 3000 && n < 6 + plan.floor * 2; k++) {
      const x = rng.int(2, b.w - 3), y = rng.int(2, b.h - 3);
      if (!b.free(x, y) || inAnyRoom(x, y)) continue;
      const kind = rng.pick(t.traps) as DTrap['kind'];
      if (kind === 'dartwall') {
        // Darts fire from a wall across the corridor.
        const dirs: [number, number, number][] = [[1, 0, 0], [-1, 0, Math.PI], [0, 1, Math.PI / 2], [0, -1, -Math.PI / 2]];
        const d = dirs.find(([dx, dy]) => !b.isFloor(x - dx, y - dy) && b.isFloor(x + dx, y + dy) && b.isFloor(x + 2 * dx, y + 2 * dy));
        if (!d) continue;
        b.obj(x, y, 'dartwall');
        plan.traps.push({ x, y, kind, dir: d[2], phase: rng.next() * 2 });
      } else {
        // Spikes and vents come in short runs.
        const horiz = b.isFloor(x + 1, y) && b.isFloor(x - 1, y);
        for (let s = 0; s < 3; s++) {
          const tx = horiz ? x + s : x, ty = horiz ? y : y + s;
          if (!b.free(tx, ty)) continue;
          b.obj(tx, ty, kind);
          plan.traps.push({ x: tx, y: ty, kind, dir: 0, phase: (s * 0.25 + rng.next() * 0.2) % 1 });
        }
      }
      n++;
    }
  }
}

function nearestFloor(b: Builder, x: number, y: number): [number, number] | null {
  for (let r = 1; r < 8; r++) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      if (b.isFloor(x + dx, y + dy) && GROUND_BY_ID[b.map.ground[b.i(x + dx, y + dy)]].walk) return [x + dx, y + dy];
    }
  }
  return null;
}

function pickWeighted(rng: RNG, list: [string, number][]): string {
  return rng.weighted(list, (e) => e[1])?.[0] ?? list[0][0];
}

// ------------------------------------------------------------------ population

function populate(b: Builder, plan: DungeonPlan, last: boolean): void {
  const { rng, t } = b;
  const rooms = plan.rooms.filter((r) => r.kind === 'normal');
  // Enemy groups in most rooms; deeper rooms get elites.
  const maxDepth = Math.max(1, ...rooms.map((r) => r.depth));
  rooms.forEach((r) => {
    const [cx, cy] = center(r);
    if (rng.chance(0.78)) plan.markers.push({ type: 'enemies', x: cx, y: cy, data: { group: rng.int(0, 1 << 30) } });
    if (r.depth >= maxDepth - 1 && rng.chance(0.45)) plan.markers.push({ type: 'elite', x: cx + rng.int(-1, 1), y: cy + rng.int(-1, 1) });
  });
  // At least three encounters per floor.
  for (const r of rng.shuffle([...rooms])) {
    if (plan.markers.filter((m) => m.type === 'enemies').length >= 3) break;
    const [cx, cy] = center(r);
    if (!plan.markers.some((m) => m.type === 'enemies' && m.x === cx && m.y === cy)) plan.markers.push({ type: 'enemies', x: cx, y: cy, data: { group: rng.int(0, 1 << 30) } });
  }
  if (!plan.markers.some((m) => m.type === 'elite') && rooms.length) {
    const r = rooms.sort((p, q) => q.depth - p.depth)[0];
    const [cx, cy] = center(r);
    plan.markers.push({ type: 'elite', x: cx, y: cy });
  }
  // Guards for the goal room on floors without a boss.
  if (!last) {
    const goal = plan.rooms[plan.bossRoom];
    const [gx, gy] = center(goal);
    plan.markers.push({ type: 'elite', x: gx + 2, y: gy + 1 });
  } else if (plan.boss) {
    plan.markers.push({ type: 'boss', x: plan.boss.x, y: plan.boss.y });
    // The reward chest waits at the back of the arena.
    const goal = plan.rooms[plan.bossRoom];
    for (let k = 0; k < 20; k++) {
      const x = goal.x + (goal.w >> 1) + rng.int(-2, 2), y = goal.y + rng.int(0, 1);
      if (b.free(x, y)) { b.obj(x, y, t.chest === 'sack' ? 'chest' : t.chest === 'chest' ? 'ironchest' : t.chest); plan.rewardChest = { x, y }; break; }
    }
  }
  // Ordinary chests.
  const chestRooms = rng.shuffle([...rooms]).slice(0, rng.int(2, 3));
  for (const r of chestRooms) {
    for (let k = 0; k < 20; k++) {
      const x = r.x + rng.int(0, r.w - 1), y = r.y + rng.int(0, r.h - 1);
      if (b.free(x, y) && b.wallAdjacent(x, y)) { b.obj(x, y, t.chest); break; }
    }
  }
  // Lore.
  const loreRooms = rng.shuffle([...rooms]).slice(0, rng.int(1, 2));
  for (const r of loreRooms) {
    for (let k = 0; k < 20; k++) {
      const x = r.x + rng.int(0, r.w - 1), y = r.y + rng.int(0, r.h - 1);
      if (b.free(x, y)) { plan.markers.push({ type: 'lore', x, y }); b.obj(x, y, 'note'); break; }
    }
  }
  // Markers belong on open, walkable ground (not walls, not the deep water of flooded rooms).
  for (const m of plan.markers) {
    if (b.isFloor(m.x, m.y) && GROUND_BY_ID[b.map.ground[b.i(m.x, m.y)]].walk) continue;
    const spot = nearestFloor(b, m.x, m.y);
    if (spot) { m.x = spot[0]; m.y = spot[1]; }
  }
  // Notes from the secret closet were queued as markers; give them objects too.
  for (const m of plan.markers) if (m.type === 'lore' && !b.map.obj[b.i(m.x, m.y)]) b.obj(m.x, m.y, 'note');
  // Story props sit in the goal room (journals, the Heartpyre); keep their tiles clear.
  const goal = plan.rooms[plan.bossRoom];
  if (goal) {
    for (let k = 0; k < 30; k++) {
      const x = goal.x + rng.int(1, Math.max(1, goal.w - 2)), y = goal.y + goal.h - 2 - rng.int(0, 1);
      if (b.free(x, y)) { plan.props.push({ x, y, kind: 'journal' }); b.reserve(x, y); break; }
    }
  }
}
