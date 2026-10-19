import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CREATURE_BY_ID } from '../src/data/creatures';
import { TALENT_BY_ID } from '../src/data/paths';
import { startCreatureAttack } from '../src/sim/ai';
import { spawnArea } from '../src/sim/areas';
import { castAbility } from '../src/sim/abilities';
import { createEquipment } from '../src/sim/items';
import { addItem } from '../src/sim/player';
import { addSurface } from '../src/sim/surfaces';
import { RNG } from '../src/core/rng';
import { W } from '../src/world/defs';
import { TILE } from '../src/world/tilemap';
import { arena, arm, frame, foe, newGame, run, seedMathRandom } from './harness';

let restore: () => void = () => {};
beforeEach(() => { restore = seedMathRandom(4242); });
afterEach(() => restore());

describe('combat integration', { timeout: 60000 }, () => {
  it('harness: a fresh game steps without errors', () => {
    const g = newGame();
    arena(g);
    run(g, 120);
    expect(g.player.dead).toBe(false);
    expect(g.simTime).toBeGreaterThan(1.9);
  });

  it('burning ground hurts but never freezes the simulation with hit-stop or shake', () => {
    const g = newGame();
    arena(g);
    let shakes = 0;
    g.events.on('shake', () => shakes++);
    const p = g.player;
    addSurface(g, p.x, p.y, 'fire', 30, null, 6);
    const hp0 = p.hp;
    let frozen = 0;
    for (let i = 0; i < 120; i++) {
      run(g, 1);
      if (g.hitstop > 0) frozen++;
    }
    expect(p.hp).toBeLessThan(hp0);
    expect(frozen).toBe(0);
    expect(shakes).toBe(0);
  });

  it('lingering player areas (arrow rain) tick without hit-stop', () => {
    const g = newGame();
    arena(g);
    const p = g.player;
    g.godMode = true; // the wolves' own bites must not count
    const wolves = [foe(g, 'wolf', 40, 0, 1), foe(g, 'wolf', 44, 8, 1), foe(g, 'wolf', 36, -8, 1)];
    for (const w of wolves) { w.data.lifeMult = 50; w.statsDirty = true; }
    run(g, 1);
    for (const w of wolves) w.hp = w.maxHp;
    spawnArea(g, { x: p.x + 40, y: p.y, radius: 40, delay: 0, dur: 3, tick: 0.25, ownerId: p.id, visual: 'storm', hit: { dmg: { physical: 5 }, kind: 'ranged', crit: false, knock: 0, poise: 0, canBlock: false } });
    let frozen = 0;
    for (let i = 0; i < 120; i++) { run(g, 1); if (g.hitstop > 0) frozen++; }
    expect(wolves.some((w) => w.hp < w.maxHp)).toBe(true);
    expect(frozen).toBe(0);
  });

  it('projectiles pass through a dodging player', () => {
    const g = newGame();
    arena(g);
    const p = g.player;
    const archer = foe(g, 'bowman', 90, 0);
    const atk = CREATURE_BY_ID.bowman.attacks[0];
    g.fireCreatureProjectile(archer, atk, archer.x - 6, archer.y - 8, Math.PI, p.id);
    const pr = g.projectiles[g.projectiles.length - 1];
    const hp0 = p.hp;
    for (let k = 0; k < 60 && !pr.dead; k++) { p.invuln = 0.5; run(g, 1); if (pr.x < p.x - 10) break; }
    expect(p.hp).toBe(hp0);
    expect(pr.dead).toBe(false);
    expect(pr.x).toBeLessThan(p.x);
  });

  it('a shot that is not dodged still hits', () => {
    const g = newGame();
    arena(g);
    const p = g.player;
    const archer = foe(g, 'bowman', 90, 0);
    g.fireCreatureProjectile(archer, CREATURE_BY_ID.bowman.attacks[0], archer.x - 6, archer.y - 8, Math.PI, p.id);
    const hp0 = p.hp;
    run(g, 60);
    expect(p.hp).toBeLessThan(hp0);
  });

  it('interrupting a telegraphed slam (stun, freeze, stagger, death) cancels its area', () => {
    for (const how of ['stun', 'freeze', 'stagger', 'kill'] as const) {
      const g = newGame();
      arena(g);
      const p = g.player;
      const brute = foe(g, 'brute', 22, 0, 5);
      brute.targetId = p.id;
      const smash = CREATURE_BY_ID.brute.attacks.find((k) => k.id === 'smash')!;
      startCreatureAttack(g, brute, smash, p);
      expect(g.areas.length).toBe(1);
      run(g, 10);
      if (how === 'stun') g.applyStatusTo(brute, 'stunned', p, 1, 2);
      else if (how === 'freeze') g.applyStatusTo(brute, 'frozen', p, 1);
      else if (how === 'stagger') g.stagger(brute, 1.5);
      else g.kill(brute, p, null);
      const hp0 = p.hp;
      run(g, 50);
      expect(p.hp, how).toBe(hp0);
      expect(g.areas.length, how).toBe(0);
    }
  });

  it('an uninterrupted slam lands when its wind-up ends', () => {
    const g = newGame();
    arena(g);
    const p = g.player;
    const brute = foe(g, 'brute', 22, 0, 5);
    brute.targetId = p.id;
    startCreatureAttack(g, brute, CREATURE_BY_ID.brute.attacks.find((k) => k.id === 'smash')!, p);
    const hp0 = p.hp;
    run(g, 70);
    expect(p.hp).toBeLessThan(hp0);
  });

  it('a cinder beetle still bursts when its wind-up completes (it dies doing it)', () => {
    const g = newGame();
    arena(g);
    const p = g.player;
    const b = foe(g, 'beetle', 14, 0, 3);
    b.targetId = p.id;
    startCreatureAttack(g, b, CREATURE_BY_ID.beetle.attacks[0], p);
    const hp0 = p.hp;
    run(g, 60);
    expect(b.dead).toBe(true);
    expect(p.hp).toBeLessThan(hp0);
  });

  it('belt items cannot cancel a stagger or a roll; a press made while busy is used once free', () => {
    const g = newGame();
    arena(g);
    const p = g.player;
    p.hp = p.maxHp * 0.5;
    g.stagger(p, 0.2);
    run(g, 1, frame({ press: ['belt1'] }));
    expect(p.action?.kind).toBe('stagger');
    expect(g.ps.flask.charges).toBe(3);
    // The queued drink happens as soon as the stagger ends.
    run(g, 16);
    expect(g.ps.flask.charges).toBe(2);
  });

  it('presses made during hit-stop are not lost', () => {
    const g = newGame();
    arena(g);
    const p = g.player;
    g.hitstop = 0.08;
    run(g, 1, frame({ press: ['dodge'], moveX: 1 }));
    expect(p.action).toBeNull();
    run(g, 6, frame({ moveX: 1 }));
    expect(p.action?.kind).toBe('dodge');
  });

  it('heals pool: a draught and the flask together heal no more than both separately', () => {
    const g = newGame();
    arena(g);
    const p = g.player;
    p.hp = 1;
    g.applyStatusTo(p, 'regen', null, 10, 4); // 40 total
    g.applyStatusTo(p, 'regen', null, 30, 1.4); // 42 total
    run(g, 6 * 60);
    // 40 + 42 from the two sources, plus six seconds of ordinary regeneration.
    const natural = 6 * (p.derived.lifeRegen + p.maxHp * 0.006);
    expect(p.hp).toBeLessThanOrEqual(1 + 82 + natural + 0.5);
    expect(p.hp).toBeGreaterThan(1 + 82 - 0.5);
  });

  it('cast speed shortens staff bolts; attack speed does not', () => {
    const dur = (castPct: number, atkPct: number) => {
      const g = newGame();
      arena(g);
      arm(g, 'oakstaff');
      const p = g.player;
      g.ps.attrs.arcana = 30;
      g.extraPlayerMods = () => [{ stat: 'castSpeedPct', value: castPct }, { stat: 'attackSpeedPct', value: atkPct }];
      g.recalcPlayerNow();
      p.will = p.maxWill;
      run(g, 1, frame({ attackPressed: true, attack: true }), { x: p.x + 50, y: p.y });
      return p.action?.dur ?? 0;
    };
    const base = dur(0, 0);
    expect(base).toBeGreaterThan(0);
    expect(dur(50, 0)).toBeLessThan(base * 0.75);
    expect(dur(0, 50)).toBeCloseTo(base, 5);
  });

  it('a girdle adds a flask charge', () => {
    const g = newGame();
    arena(g);
    const girdle = createEquipment(new RNG(3), 8, { baseId: 'girdle', rarity: 'common' });
    g.ps.level = 8;
    addItem(g.ps, girdle);
    expect(g.equip(girdle.uid)).toBeNull();
    g.rest(0, Math.floor(g.player.x / TILE), Math.floor(g.player.y / TILE), 'campfire');
    expect(g.flaskMax()).toBe(4);
    expect(g.ps.flask.charges).toBe(4);
    g.unequipSlot('belt');
    expect(g.flaskMax()).toBe(3);
    expect(g.ps.flask.charges).toBe(3);
  });

  it('Storm Step cannot pass through a wall', () => {
    const g = newGame();
    arena(g);
    const p = g.player;
    g.ps.talents.storm_step = 1;
    p.will = p.maxWill;
    const tx = Math.floor(p.x / TILE) + 2, ty = Math.floor(p.y / TILE);
    for (let dy = -3; dy <= 3; dy++) g.map.setWall(tx, ty + dy, W.StoneBrick);
    g.aimX = p.x + 6 * TILE;
    g.aimY = p.y;
    const x0 = p.x;
    expect(castAbility(g, 'storm_step')).toBe(false);
    expect(p.x).toBe(x0);
    // With the wall gone the step works.
    for (let dy = -3; dy <= 3; dy++) g.map.setWall(tx, ty + dy, 0);
    expect(castAbility(g, 'storm_step')).toBe(true);
    expect(p.x).toBeGreaterThan(x0 + 4 * TILE);
  });

  it('a stagger interrupts Whirling Edge', () => {
    const g = newGame();
    arena(g);
    const p = g.player;
    g.ps.talents.blade_whirl = 2;
    const w = foe(g, 'wolf', 20, 0, 1);
    w.data.lifeMult = 50; w.statsDirty = true;
    run(g, 1);
    w.hp = w.maxHp;
    g.aimX = w.x; g.aimY = w.y;
    expect(castAbility(g, 'blade_whirl')).toBe(true);
    g.stagger(p, 1);
    run(g, 40);
    expect(w.hp).toBe(w.maxHp);
    expect(TALENT_BY_ID.blade_whirl).toBeTruthy();
  });

  it('Shield Bash leaves a clean action and combo state', () => {
    const g = newGame();
    arena(g);
    const p = g.player;
    g.ps.talents.bul_bash = 1;
    foe(g, 'wolf', 16, 0, 1);
    g.aimX = p.x + 16; g.aimY = p.y;
    expect(castAbility(g, 'bul_bash')).toBe(true);
    run(g, 30);
    expect(Number.isFinite(g.ctl.comboTimer)).toBe(true);
    expect(p.action).toBeNull();
  });
});
