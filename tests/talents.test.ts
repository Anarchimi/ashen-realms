import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { OATHS } from '../src/data/oaths';
import { TALENTS } from '../src/data/paths';
import { castAbility } from '../src/sim/abilities';
import { swearOath } from '../src/sim/progression';
import { arena, arm, foe, frame, newGame, run, seedMathRandom, setLevel } from './harness';
import type { Actor } from '../src/sim/actor';
import { Hit, dealHit } from '../src/sim/combat';
import { applyStatus } from '../src/sim/statusfx';
import { createEquipment } from '../src/sim/items';
import { addItem } from '../src/sim/player';
import { RNG } from '../src/core/rng';
import { W } from '../src/world/defs';

let restore: () => void = () => {};
beforeEach(() => { restore = seedMathRandom(21); });
afterEach(() => restore());

/**
 * Every active ability, cast at max rank against a sturdy target, must do
 * something observable: hurt it, change its statuses, move the player,
 * buff the player, summon, or leave an area/projectile in the world.
 */
describe('talents', { timeout: 60000 }, () => {
  for (const t of TALENTS.filter((x) => x.kind === 'active')) {
    it(`${t.path} / ${t.name} does something`, () => {
      const g = newGame({ seed: 'talents' });
      arena(g);
      setLevel(g, 20);
      if (t.path === 'hunt') arm(g, 'shortbow', 'common', 15);
      const p = g.player;
      g.ps.talents[t.id] = t.maxRank;
      const dummy = foe(g, 'skeleton_knight', 26, 0, 20);
      dummy.data.lifeMult = 20; dummy.statsDirty = true;
      run(g, 1);
      dummy.hp = dummy.maxHp;
      dummy.targetId = 0;
      p.will = p.maxWill; p.stamina = p.maxStamina;
      g.aimX = dummy.x; g.aimY = dummy.y - 8;
      const before = { hp: dummy.hp, statuses: dummy.statuses.length, x: p.x, y: p.y, pstat: p.statuses.length, actors: g.actors.length, areas: g.areas.length, projectiles: g.projectiles.length, walls: g.map.changes.size };
      const ok = castAbility(g, t.id);
      expect(ok, 'cast refused').toBe(true);
      const iceNear = () => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) if (g.map.wallAt(Math.floor(dummy.x / 16) + dx, Math.floor(dummy.y / 16) + dy) === W.Ice) return true; return false; };
      let seen = false;
      for (let i = 0; i < 180 && !seen; i++) {
        run(g, 1, undefined, { x: dummy.x, y: dummy.y - 8 });
        seen = dummy.hp < before.hp || dummy.statuses.length !== before.statuses || Math.hypot(p.x - before.x, p.y - before.y) > 20
          || p.statuses.length !== before.pstat || g.actors.length !== before.actors || g.areas.length !== before.areas || g.projectiles.length !== before.projectiles
          || iceNear() || dummy.data.execMark > 0 || dummy.data.huntMark > 0;
      }
      expect(seen).toBe(true);
      expect(p.cooldown(t.id)).toBeGreaterThan(0);
    });
  }

  it('reworked passives do what they say', () => {
    const g = newGame({ seed: 'talents' });
    arena(g, 30);
    setLevel(g, 20);
    const p = g.player;
    const hit = (a: Actor, t: Actor, dmg: Record<string, number>, extra: Partial<Hit> = {}) => dealHit(g, a, t, { dmg, kind: 'melee', crit: false, ...extra });
    const block = () => { p.facing = 0; p.action = { kind: 'block', t: 1, dur: 99, dirX: 1, dirY: 0, moveMult: 0.4, lockFacing: false, hit: new Set(), data: { reduction: 0.6, parry: 0, ward: false } }; };

    // Iron Guard: a blocked attacker is shoved, loses poise, is Weakened (r2), and you get stamina back (r3).
    g.ps.talents.bul_guard = 3;
    g.recalcPlayerNow();
    const brute = foe(g, 'brute', 20, 0, 20);
    run(g, 1);
    block();
    p.stamina = 50;
    hit(brute, p, { physical: 20 });
    expect(brute.poiseDamage).toBeGreaterThanOrEqual(20);
    expect(brute.hasStatus('weakened')).toBe(true);
    expect(brute.vx).toBeGreaterThan(0);

    // Quarry: Ambushes hit harder.
    g.ps.talents.hunt_beast = 2;
    g.recalcPlayerNow();
    const a1 = foe(g, 'brute', -30, 0, 20), a2 = foe(g, 'brute', -30, 30, 20);
    run(g, 1);
    a1.targetId = p.id;
    a2.targetId = 0; a2.data.provoked = false;
    const aware = hit(p, a1, { physical: 40 }).dealt, unaware = hit(p, a2, { physical: 40 }).dealt;
    expect(unaware / aware).toBeCloseTo(1.5 * 1.5, 2);

    // Overload: storm on a target with three Shocks arcs to its neighbours and clears the charge.
    g.ps.talents.storm_overload = 3;
    g.recalcPlayerNow();
    const s1 = foe(g, 'brute', 0, 200, 20), s2 = foe(g, 'brute', 20, 210, 20);
    run(g, 12); // past any hit-stop, so the spatial index knows them
    applyStatus(g, s1, 'shocked', { stacks: 3 });
    expect(s1.status('shocked')?.stacks).toBe(3);
    const hp2 = s2.hp;
    hit(p, s1, { storm: 50 }, { kind: 'spell' });
    expect(s1.hasStatus('shocked')).toBe(false);
    expect(s2.hp).toBeLessThan(hp2);

    // Virulence: poison passes from the dead to the nearest foe.
    g.ps.talents.thorn_virulence = 1;
    g.recalcPlayerNow();
    const v1 = foe(g, 'brute', 0, -200, 20), v2 = foe(g, 'brute', 16, -200, 20);
    run(g, 12);
    applyStatus(g, v1, 'poisoned', { power: 9, stacks: 4, source: p });
    g.kill(v1, p, { dmg: { physical: 1 }, kind: 'melee', crit: false });
    expect(v2.status('poisoned')?.stacks).toBe(4);

    // Barkskin: layers build up to the rank's cap.
    g.ps.talents.thorn_bark = 1;
    g.recalcPlayerNow();
    p.action = null;
    for (let k = 0; k < 8; k++) hit(brute, p, { physical: 3 }, { canBlock: false });
    expect(p.status('bark')?.stacks).toBe(4);
  });

  it('Plate-born lets heavy armour roll cheaply; Lanternheart makes spells cheaper by lantern-light', () => {
    const g = newGame({ seed: 'talents' });
    arena(g);
    setLevel(g, 20);
    const p = g.player;
    arm(g, 'longsword', 'common', 15);
    const cuirass = createEquipment(new RNG(3), 15, { baseId: 'cuirass', rarity: 'common' });
    addItem(g.ps, cuirass);
    expect(g.equip(cuirass.uid)).toBeNull();
    const rollCost = () => {
      p.stamina = p.maxStamina; p.action = null; g.ctl.dodgeBuf = 0;
      const s0 = p.stamina;
      run(g, 1, frame({ moveX: 1, press: ['dodge'] }));
      const c = s0 - p.stamina;
      run(g, 40);
      return c;
    };
    const heavy = rollCost();
    g.ps.talents.bul_plate = 1;
    g.recalcPlayerNow();
    const plate = rollCost();
    expect(plate).toBeLessThan(heavy * 0.85);

    g.ps.talents.pyre_bolt = 1;
    g.ps.talents.pyre_lanternheart = 2;
    g.recalcPlayerNow();
    g.aimX = p.x + 50; g.aimY = p.y;
    const cast = () => { p.will = p.maxWill; p.cooldowns.set('pyre_bolt', 0); p.action = null; const w = p.will; castAbility(g, 'pyre_bolt'); return w - p.will; };
    g.ps.lanternLit = false;
    const dark = cast();
    g.ps.lanternLit = true;
    const lit = cast();
    expect(lit / dark).toBeCloseTo(0.8, 2);
  });

  it('Shadow Veil loses the enemies around you; Shield Bash at rank 3 breaks a raised shield', () => {
    const g = newGame({ seed: 'talents' });
    arena(g, 30);
    setLevel(g, 20);
    const p = g.player;
    g.ps.talents.gloam_veil = 1;
    const far = foe(g, 'hollow', 90, 0, 20), near = foe(g, 'hollow', 20, 0, 20);
    run(g, 1);
    far.targetId = p.id; near.targetId = p.id;
    p.will = p.maxWill;
    expect(castAbility(g, 'gloam_veil')).toBe(true);
    expect(far.targetId).toBe(0);
    expect(near.targetId).toBe(p.id);

    g.ps.talents.bul_bash = 3;
    const knight = foe(g, 'skeleton_knight', -20, 0, 20);
    run(g, 1);
    knight.targetId = p.id;
    knight.facing = 0;
    let broken = false;
    g.events.on('callout', (c) => { if (c.text === 'GUARD BROKEN') broken = true; });
    p.stamina = p.maxStamina;
    p.action = null;
    g.aimX = knight.x; g.aimY = knight.y;
    expect(castAbility(g, 'bul_bash')).toBe(true);
    expect(broken).toBe(true);
  });

  it('every oath can be sworn and changes the character', () => {
    for (const o of OATHS) {
      const g = newGame({ seed: 'oaths' });
      arena(g);
      g.ps.equipment.chest = null; // the Ascetic forbids heavier armour
      const s0 = JSON.stringify(g.player.stats);
      const fx0 = (g.player.data.fx as Map<string, number[]>).size;
      expect(swearOath(g, o.id), o.id).toBeNull();
      g.recalcPlayerNow();
      const changed = JSON.stringify(g.player.stats) !== s0 || (g.player.data.fx as Map<string, number[]>).size !== fx0;
      expect(changed, o.id).toBe(true);
    }
  });
});
