import { RNG } from '../src/core/rng';
import { ActionName, InputFrame } from '../src/input/input';
import { DEFAULT_LOOK } from '../src/render/art/humanoid';
import type { Actor } from '../src/sim/actor';
import { Game } from '../src/sim/game';
import { GameWorld } from '../src/sim/gameworld';
import { createEquipment } from '../src/sim/items';
import { addItem, createPlayerState, xpToNext } from '../src/sim/player';
import { installWorldSystems } from '../src/sim/worldsystems';
import { learnTalent } from '../src/sim/progression';
import { G } from '../src/world/defs';
import { generateMacroSync } from '../src/world/macro';
import { TILE } from '../src/world/tilemap';
import { generateTiles } from '../src/world/worldgen';

/**
 * Headless game harness: builds a real (small) world and a real `Game` with
 * every world system installed, so tests drive the same code the browser runs.
 */
export const STEP = 1 / 60;

export function buildWorld(seed: string, size = 512): GameWorld {
  const macro = generateMacroSync({ seed, size });
  const it = generateTiles(macro);
  for (;;) {
    const r = it.next();
    if (r.done) return { macro, overworld: r.value.map, index: r.value.index };
  }
}

export interface Opts {
  seed?: string;
  size?: number;
  name?: string;
  lineage?: string;
  origin?: string;
  /** Seeds `Math.random` and the game RNG for reproducible runs. */
  rngSeed?: number;
  /** Reuse an already generated world (it is mutated by play; fine for arena fights). */
  world?: GameWorld;
}

/** Seeded replacement for Math.random (AI and damage variance use it). */
export function seedMathRandom(seed: number): () => void {
  const rng = new RNG(seed);
  const orig = Math.random;
  Math.random = () => rng.next();
  return () => { Math.random = orig; };
}

export function newGame(o: Opts = {}): Game {
  const world = o.world ?? buildWorld(o.seed ?? 'harness', o.size ?? 512);
  const ps = createPlayerState(o.name ?? 'Probe', o.lineage ?? 'human', o.origin ?? 'warden', { ...DEFAULT_LOOK }, new RNG(7));
  const g = new Game(world, ps);
  g.rng = new RNG(o.rngSeed ?? 12345);
  installWorldSystems(g);
  world.overworld.recording = true;
  return g;
}

export function frame(o: Partial<InputFrame> & { press?: ActionName[]; hold?: ActionName[] } = {}): InputFrame {
  return {
    moveX: o.moveX ?? 0, moveY: o.moveY ?? 0, mouseX: 0, mouseY: 0,
    attack: o.attack ?? false, attackPressed: o.attackPressed ?? false, attackReleased: o.attackReleased ?? false,
    secondary: o.secondary ?? false, secondaryPressed: o.secondaryPressed ?? false, secondaryReleased: o.secondaryReleased ?? false,
    pressed: new Set(o.press ?? []), held: new Set(o.hold ?? []),
  };
}

/** Advance `n` fixed steps; `inp` may be a function of the step index. */
export function run(g: Game, n: number, inp: InputFrame | ((i: number) => InputFrame) = frame(), aim?: { x: number; y: number }): void {
  for (let i = 0; i < n; i++) {
    const f = typeof inp === 'function' ? inp(i) : i === 0 ? inp : { ...inp, pressed: new Set<ActionName>(), attackPressed: false, secondaryPressed: false };
    if (aim) { g.aimX = aim.x; g.aimY = aim.y; }
    g.update(STEP, f);
  }
}

/**
 * Clear a square of plain grass around the player (no walls, objects or
 * structures) and stop ambient spawning, for controlled combat tests.
 */
export function arena(g: Game, half = 14): { x: number; y: number } {
  const map = g.map;
  const cx = Math.floor(g.player.x / TILE), cy = Math.floor(g.player.y / TILE);
  map.recording = false;
  for (let y = cy - half; y <= cy + half; y++) {
    for (let x = cx - half; x <= cx + half; x++) {
      if (!map.inBounds(x, y)) continue;
      const i = y * map.w + x;
      map.ground[i] = G.Grass;
      map.obj[i] = 0;
      map.wall[i] = 0;
      map.objState.delete(i);
    }
  }
  map.recording = true;
  g.spawnTimer = 1e9;
  // Remove everyone but the player (settlement folk, wildlife).
  g.actors = g.actors.filter((a) => a.isPlayer);
  return { x: cx * TILE + 8, y: cy * TILE + 8 };
}

/** Spawn a hostile creature at an offset from the player, already aware of them. */
export function foe(g: Game, id: string, dx: number, dy: number, level?: number, opts: Parameters<Game['spawnCreature']>[4] = {}): Actor {
  const p = g.player;
  const a = g.spawnCreature(id, p.x + dx, p.y + dy, level ?? g.ps.level, { spawnKey: 'test', ...opts });
  a.homeX = a.x;
  a.homeY = a.y;
  return a;
}

/** Give the player a weapon base (and optional off-hand) at a rarity and item level. */
export function arm(g: Game, baseId: string, rarity: 'common' | 'tempered' | 'runed' = 'common', ilvl = 1): void {
  const it = createEquipment(new RNG(99), ilvl, { baseId, rarity });
  it.affixes = [];
  addItem(g.ps, it);
  const r = g.equip(it.uid);
  if (r) throw new Error(`could not equip ${baseId}: ${r}`);
}

export function setLevel(g: Game, level: number): void {
  while (g.ps.level < level) g.grantXp(Math.ceil((xpToNext(g.ps.level) - g.ps.xp) / (1 + g.player.stats.xpPct / 100)) + 1, g.player.x, g.player.y);
  g.player.statsDirty = true;
  g.recalcPlayerNow();
  g.player.hp = g.player.maxHp;
}

export function dist(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export type BuildKind = 'melee' | 'caster' | 'archer';

/** How each typical build spends attributes, what it wears and which talents it learns, in order. */
const BUILDS: Record<BuildKind, { attrs: [string, number][]; gear: [string, 'runed' | 'tempered'][]; talents: string[] }> = {
  melee: {
    attrs: [['might', 0.5], ['vigor', 0.35], ['finesse', 0.15]],
    gear: [['longsword', 'runed'], ['hauberk', 'tempered'], ['helm', 'tempered'], ['gauntlets', 'tempered'], ['boots', 'tempered'], ['heater', 'tempered']],
    // Whirling Edge, Shield Bash, Rallying Cry, then passives.
    talents: ['blade_whirl', 'bul_bash', 'bul_cry', 'bul_guard', 'blade_whirl', 'bul_bash', 'bul_plate', 'bul_guard', 'blade_cruel', 'bul_quake', 'bul_quake', 'bul_plate', 'blade_whirl', 'bul_guard', 'bul_retort', 'blade_duelist', 'blade_duelist', 'bul_unyielding', 'bul_bastion', 'blade_flurry'],
  },
  caster: {
    attrs: [['arcana', 0.55], ['vigor', 0.45]],
    gear: [['emberstaff', 'runed'], ['robe', 'tempered'], ['hood', 'tempered'], ['wraps', 'tempered'], ['shoes', 'tempered'], ['sash', 'tempered']],
    // Pyre first, Rime once Pyre's actives are learned.
    talents: ['pyre_bolt', 'pyre_nova', 'pyre_kindling', 'pyre_bolt', 'pyre_lanternheart', 'pyre_brand', 'pyre_kindling', 'pyre_bolt', 'pyre_phoenix', 'pyre_nova', 'pyre_lanternheart', 'pyre_kindling', 'pyre_living', 'pyre_pillar',
      'rime_shard', 'rime_nova', 'rime_bite', 'rime_shatterpoint', 'rime_shard', 'rime_nova', 'rime_bite', 'rime_mantle', 'rime_shatterpoint', 'rime_wall', 'rime_bite', 'rime_shard', 'rime_winter', 'rime_tomb'],
  },
  archer: {
    attrs: [['finesse', 0.55], ['vigor', 0.45]],
    gear: [['longbow', 'runed'], ['jerkin', 'tempered'], ['cap', 'tempered'], ['gloves', 'tempered'], ['boots', 'tempered'], ['belt', 'tempered']],
    // The Hunt, then the Blade's lunge and dance for close calls.
    talents: ['hunt_volley', 'hunt_draw', 'hunt_trap', 'hunt_draw', 'hunt_beast', 'hunt_mark', 'hunt_draw', 'hunt_volley', 'hunt_kite', 'hunt_beast', 'hunt_rain', 'hunt_volley', 'hunt_deadeye', 'hunt_trap',
      'blade_lunge', 'blade_cruel', 'blade_lunge', 'blade_duelist', 'blade_cruel', 'blade_lunge', 'blade_dance', 'blade_flurry', 'blade_duelist', 'blade_afterimage'],
  },
};

/**
 * A "typical" character of a level: attribute points spent, a runed weapon and
 * tempered armour of that level, and talent points in the build's kit. Melee:
 * longsword and shield (Blade and Bulwark). Caster: ember staff (Pyre, then
 * Rime). Archer: longbow (Hunt, then Blade). Bases a level cannot drop yet are
 * swapped for their entry-level kin (a shortbow before the longbow).
 */
export function typicalBuild(g: Game, level: number, kind: BuildKind = 'melee'): void {
  const p = g.player;
  const b = BUILDS[kind];
  // Exactly enough experience for each level (a big grant would overshoot to the cap).
  while (g.ps.level < level) g.grantXp(Math.ceil((xpToNext(g.ps.level) - g.ps.xp) / (1 + g.player.stats.xpPct / 100)) + 1, p.x, p.y);
  const pts = g.ps.attrPoints;
  let spent = 0;
  b.attrs.forEach(([a, share], i) => {
    const n = i === b.attrs.length - 1 ? pts - spent : Math.round(pts * share);
    g.ps.attrs[a as 'might'] += n;
    spent += n;
  });
  g.ps.attrPoints = 0;
  const rng = new RNG(level * 13 + 1);
  for (const [base0, rarity] of b.gear) {
    const base = base0 === 'longbow' && level < 5 ? 'shortbow' : base0 === 'emberstaff' && level < 3 ? 'oakstaff' : base0;
    const it = createEquipment(rng, level, { baseId: base, rarity });
    addItem(g.ps, it);
    const r = g.equip(it.uid);
    if (r) throw new Error('equip failed ' + base + ' ' + r);
  }
  for (const t of b.talents) { if (g.ps.talentPoints <= 0) break; learnTalent(g, t); }
  g.recalcPlayerNow();
  p.hp = p.maxHp;
  p.stamina = p.maxStamina;
  p.will = p.maxWill;
  g.ps.flask.charges = g.flaskMax();
}

/** The scripted player's options for a build (ranged builds keep their distance). */
export function botFor(kind: BuildKind, skill: number): { skill: number; range: number } {
  return { skill, range: kind === 'melee' ? 0 : kind === 'caster' ? 110 : 130 };
}

