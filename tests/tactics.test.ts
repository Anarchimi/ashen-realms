import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Actor } from '../src/sim/actor';
import { AMBUSH, AMBUSH_DARK, dealHit, guardMax } from '../src/sim/combat';
import { startCreatureAttack } from '../src/sim/ai';
import { CREATURE_BY_ID } from '../src/data/creatures';
import type { Game } from '../src/sim/game';
import type { GameWorld } from '../src/sim/gameworld';
import { W } from '../src/world/defs';
import { arena, arm, buildWorld, foe, frame, newGame, run, seedMathRandom, setLevel } from './harness';

/**
 * Pass 3 combat tactics: ambush strikes, enemies that guard behind shields
 * (and turn slowly enough to be flanked), roll strikes and buffered rolls.
 */
let restore: () => void = () => {};
beforeEach(() => { restore = seedMathRandom(99); });
afterEach(() => restore());

let world: GameWorld | null = null;
function game(): Game {
  world ??= buildWorld('tactics', 512);
  const g = newGame({ world, rngSeed: 3 });
  // Wide enough that no village light reaches the middle at night.
  arena(g, 30);
  setLevel(g, 12);
  return g;
}

/** A sturdy target that stands still. */
function target(g: Game, id: string, dx: number, dy: number): Actor {
  const a = foe(g, id, dx, dy, 12);
  a.data.lifeMult = 40;
  a.statsDirty = true;
  run(g, 1);
  a.hp = a.maxHp;
  a.brain.think = 999;
  a.brain.perceive = 999;
  return a;
}

// Physical, so no burning target lights up the night.
const blow = () => ({ dmg: { physical: 50 }, kind: 'melee' as const, crit: false, poise: 10 });

describe('combat tactics', { timeout: 60000 }, () => {
  it('ambush: the opening strike on an unaware enemy hits harder, more so from the dark', () => {
    const g = game();
    const p = g.player;
    const aware = target(g, 'brute', 20, 0);
    aware.targetId = p.id;
    const base = dealHit(g, p, aware, blow()).dealt;
    const unaware = target(g, 'brute', -20, 0);
    unaware.targetId = 0;
    const amb = dealHit(g, p, unaware, blow()).dealt;
    expect(amb / base).toBeCloseTo(AMBUSH, 2);
    // Once struck, it knows: no second ambush.
    expect(dealHit(g, p, unaware, blow()).dealt / base).toBeCloseTo(1, 2);
    // At night, lantern dark.
    g.time.hours = 24 + 1;
    g.ps.lanternLit = false;
    run(g, 20);
    expect(g.playerLight).toBeLessThan(0.3);
    const dark = target(g, 'brute', 0, 24);
    dark.targetId = 0;
    const amb2 = dealHit(g, p, dark, blow()).dealt;
    const aware2 = target(g, 'brute', 0, -24);
    aware2.targetId = p.id;
    const base2 = dealHit(g, p, aware2, blow()).dealt;
    expect(amb2 / base2).toBeCloseTo(AMBUSH_DARK, 2);
  });

  it('shield-bearers guard their front, not their back, and only against a foe they know', () => {
    const g = game();
    const p = g.player;
    const k = target(g, 'skeleton_knight', 24, 0);
    k.targetId = p.id;
    k.facing = Math.PI; // facing the player
    const front = dealHit(g, p, k, blow()).dealt;
    k.data.guardHp = undefined;
    k.facing = 0; // turned away
    const back = dealHit(g, p, k, blow()).dealt;
    const red = CREATURE_BY_ID.skeleton_knight.guard!.reduction;
    expect(front / back).toBeCloseTo(1 - red, 2);
    // Its own attack lowers the shield.
    k.facing = Math.PI;
    k.data.guardHp = undefined;
    startCreatureAttack(g, k, CREATURE_BY_ID.skeleton_knight.attacks[0], p);
    const open = dealHit(g, p, k, blow()).dealt;
    expect(open / back).toBeCloseTo(1, 2);
  });

  it('a guard wears down and breaks into a stagger', () => {
    const g = game();
    const p = g.player;
    const k = target(g, 'skeleton_knight', 24, 0);
    k.targetId = p.id;
    k.facing = Math.PI;
    let broken = false;
    g.events.on('callout', (c) => { if (c.text === 'GUARD BROKEN') broken = true; });
    let n = 0;
    while (!broken && n < 40) { k.action = null; k.facing = Math.PI; dealHit(g, p, k, { ...blow(), poise: 12, weaponTags: ['blunt'] }); n++; }
    expect(broken).toBe(true);
    expect(n).toBeGreaterThan(2);
    expect(n).toBeLessThan(guardMax(k) / 12 + 2);
    expect(k.action?.kind).toBe('stagger');
    // Broken: the next hits land in full for a while.
    k.action = null;
    const later = dealHit(g, p, k, blow()).dealt;
    k.data.guardDownUntil = 0;
    k.data.guardHp = undefined;
    const guarded = dealHit(g, p, k, blow()).dealt;
    expect(later).toBeGreaterThan(guarded * 3);
  });

  it('shield-bearers turn toward you slowly enough to be flanked', () => {
    const g = game();
    const p = g.player;
    const k = foe(g, 'skeleton_knight', 30, 0, 12);
    k.targetId = p.id;
    k.data.provoked = true;
    run(g, 2);
    k.facing = 0; // facing away from the player
    run(g, 6);
    const turned = Math.abs(Math.atan2(Math.sin(k.facing), Math.cos(k.facing)));
    // At 2.4 rad/s it cannot have turned the whole half-circle in a tenth of a second.
    expect(turned).toBeLessThan(0.5);
  });

  it('a blinking caster never blinks through a wall', () => {
    const g = game();
    const p = g.player;
    const hag = foe(g, 'hag', 30, 0, 12);
    // Wall the hag into a small room (the player stays outside it).
    const tx = Math.floor(hag.x / 16), ty = Math.floor(hag.y / 16);
    g.map.recording = false;
    for (let y = ty - 3; y <= ty + 3; y++) for (let x = tx - 3; x <= tx + 3; x++) {
      if (Math.max(Math.abs(x - tx), Math.abs(y - ty)) === 3) g.map.setWall(x, y, W.Ruin);
    }
    g.map.recording = true;
    const blink = CREATURE_BY_ID.hag.attacks.find((k) => k.kind === 'blink')!;
    for (let k = 0; k < 25; k++) {
      hag.action = null;
      startCreatureAttack(g, hag, blink, p);
      run(g, 30);
      expect(Math.abs(Math.floor(hag.x / 16) - tx)).toBeLessThan(3);
      expect(Math.abs(Math.floor(hag.y / 16) - ty)).toBeLessThan(3);
    }
  });

  it('Deadeye doubles a full draw only on a foe that has not noticed you, not on one busy with your companion', () => {
    const g = game();
    const p = g.player;
    g.ps.talents.hunt_deadeye = 1;
    p.statsDirty = true;
    g.recalcPlayerNow();
    const shot = () => ({ dmg: { physical: 50 }, kind: 'ranged' as const, crit: false, tags: ['fulldraw', 'deadeye'] });
    const plain = () => ({ dmg: { physical: 50 }, kind: 'ranged' as const, crit: false });
    // Fighting your companion: provoked and after something else. No Deadeye.
    const busy = target(g, 'brute', 30, 0);
    busy.data.provoked = true;
    busy.targetId = 9999;
    const a = dealHit(g, p, busy, shot()).dealt;
    const b = dealHit(g, p, busy, plain()).dealt;
    expect(a / b).toBeCloseTo(1, 2);
    // Unaware: the sniper's shot (it is also an ambush).
    const calm = target(g, 'brute', -30, 0);
    calm.targetId = 0;
    const c = dealHit(g, p, calm, shot()).dealt;
    expect(c / b).toBeCloseTo(2 * AMBUSH, 2);
  });

  it('wisps keep their distance from a dark lantern but are drawn to an open one', () => {
    const g = game();
    const p = g.player;
    g.time.hours = 24 + 1;
    g.ps.lanternLit = false;
    const w = foe(g, 'wisp', 60, 0, 12);
    w.targetId = p.id;
    w.data.provoked = true;
    w.cooldowns.set('*', 999);
    // Just the two of them (village folk wandering by would draw it off).
    const alone = (n: number) => { for (let i = 0; i < n; i++) { g.actors = g.actors.filter((a) => a.isPlayer || a === w); w.targetId = p.id; run(g, 1); } };
    alone(240);
    expect(Math.hypot(w.x - p.x, w.y - p.y)).toBeGreaterThan(60);
    g.ps.fuel = 100;
    g.ps.lanternLit = true;
    g.ps.lanternShutter = false;
    alone(240);
    expect(Math.hypot(w.x - p.x, w.y - p.y)).toBeLessThan(48);
    // Shuttered, the light no longer draws it.
    g.ps.lanternShutter = true;
    alone(240);
    expect(Math.hypot(w.x - p.x, w.y - p.y)).toBeGreaterThan(60);
  });

  it('an attack right out of a roll is a roll strike', () => {
    const g = game();
    arm(g, 'longsword', 'common', 10);
    const p = g.player;
    p.stamina = p.maxStamina;
    run(g, 1, frame({ moveX: 1, press: ['dodge'] }), { x: p.x + 50, y: p.y });
    expect(p.action?.kind).toBe('dodge');
    // Press attack near the end of the roll: it is buffered and becomes a roll strike.
    run(g, 18, (i) => frame({ moveX: 1, attackPressed: i === 14, attack: i >= 14 }), { x: p.x + 50, y: p.y });
    let strike = false;
    for (let i = 0; i < 20 && !strike; i++) { run(g, 1, frame({ attack: true }), { x: p.x + 50, y: p.y }); strike = !!p.action?.data?.rollStrike; }
    expect(strike).toBe(true);
    // A plain attack later is an ordinary combo opener.
    run(g, 90);
    run(g, 2, (i) => frame({ attackPressed: i === 0, attack: true }), { x: p.x + 50, y: p.y });
    expect(p.action?.kind).toBe('attack');
    expect(p.action?.data?.rollStrike).toBeFalsy();
  });

  it('a roll pressed during a heavy swing\'s wind-up is not lost', () => {
    const g = game();
    arm(g, 'greatsword', 'common', 10);
    g.ps.attrs.might = 30;
    g.player.statsDirty = true;
    const p = g.player;
    p.stamina = p.maxStamina;
    run(g, 1, frame({ attackPressed: true, attack: true }), { x: p.x + 50, y: p.y });
    expect(p.action?.kind).toBe('attack');
    expect(p.action?.data?.phase).toBe('windup');
    // Press roll at once, then let go of everything.
    run(g, 1, frame({ press: ['dodge'], moveX: -1 }), { x: p.x + 50, y: p.y });
    let rolled = false;
    for (let i = 0; i < 40 && !rolled; i++) { run(g, 1, frame({ moveX: -1 }), { x: p.x + 50, y: p.y }); rolled = p.action?.kind === 'dodge'; }
    expect(rolled).toBe(true);
  });
});
