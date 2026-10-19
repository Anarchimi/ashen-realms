import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { AFFIX_BY_ID, POWERS } from '../src/data/affixes';
import { WEAPON_PATTERNS } from '../src/data/attacks';
import { ALL_BASES } from '../src/data/items';
import type { Actor } from '../src/sim/actor';
import { castAbility } from '../src/sim/abilities';
import { dealHit } from '../src/sim/combat';
import { extractPower, imbue, reforge, sigilFits } from '../src/sim/crafting';
import { attackerFxMult, targetFxMult } from '../src/sim/effects';
import type { Game } from '../src/sim/game';
import type { GameWorld } from '../src/sim/gameworld';
import { Item, createEquipment, itemTags, powerOf, powersFor, rollPower } from '../src/sim/items';
import { addItem } from '../src/sim/player';
import { playerWeaponHit } from '../src/sim/playercontrol';
import { applyStatus } from '../src/sim/statusfx';
import { useFlask } from '../src/sim/consumables';
import { arena, buildWorld, foe, frame, newGame, run, seedMathRandom, setLevel } from './harness';

/**
 * Powers: the behaviour-changing effect on every Exalted and Cursed item.
 * Each test equips an item carrying one Power (its other affixes removed)
 * and checks the behaviour through the real game code.
 */
let restore: () => void = () => {};
beforeEach(() => { restore = seedMathRandom(77); });
afterEach(() => restore());

let world: GameWorld | null = null;
function game(): Game {
  world ??= buildWorld('powers', 512);
  const g = newGame({ world, rngSeed: 5 });
  arena(g, 14);
  setLevel(g, 22);
  return g;
}

/** Equip `baseId` carrying only the Power `power` (optionally with fixed values). */
function givePower(g: Game, baseId: string, power: string, vals?: number[]): Item {
  const it = createEquipment(new RNG(3), 20, { baseId, rarity: 'exalted' });
  it.affixes = [];
  expect(rollPower(it, new RNG(4), power)).toBe(true);
  if (vals) it.affixes[0].vals = vals;
  addItem(g.ps, it);
  const r = g.equip(it.uid);
  if (r) throw new Error(`equip ${baseId}: ${r}`);
  g.recalcPlayerNow();
  return it;
}

/** A sturdy target that does not fight back. */
function dummy(g: Game, id = 'skeleton_knight', dx = 22, dy = 0): Actor {
  const a = foe(g, id, dx, dy, 20);
  a.data.lifeMult = 30;
  a.statsDirty = true;
  run(g, 1);
  a.hp = a.maxHp;
  a.data.immune = [];
  a.tags.delete('reassemble');
  a.brain = { state: 'idle', stateT: 0, think: 99, perceive: 99, wx: a.x, wy: a.y, strafe: 1, retreatT: 0, lastSeenX: 0, lastSeenY: 0, lostT: 0, circleR: 50 };
  a.targetId = 0;
  return a;
}

/** Freeze an actor in place (no thinking, no attacking). */
function hold(a: Actor): void {
  a.cooldowns.set('*', 99);
  a.brain.think = 99;
  a.brain.perceive = 99;
}

function swordHit(g: Game, t: Actor, step = WEAPON_PATTERNS.longsword[0]): void {
  const p = g.player;
  playerWeaponHit(g, p, t, step, 0, Math.atan2(t.y - p.y, t.x - p.x));
}

describe('powers', { timeout: 60000 }, () => {
  it('every exalted and cursed item carries exactly one Power its base can use', () => {
    const rng = new RNG(11);
    for (let k = 0; k < 400; k++) {
      for (const rarity of ['exalted', 'cursed'] as const) {
        const it = createEquipment(rng, 5 + (k % 36), { rarity });
        const powers = it.affixes.filter((a) => AFFIX_BY_ID[a.id]?.power);
        expect(powers.length, it.base).toBe(1);
        const pw = AFFIX_BY_ID[powers[0].id];
        const b = ALL_BASES.find((x) => x.id === it.base)!;
        expect(pw.tags.some((t) => itemTags(b).includes(t)), `${pw.id} on ${it.base}`).toBe(true);
      }
    }
    // Every base can carry at least one Power.
    for (const b of ALL_BASES) expect(powersFor(itemTags(b), 40).length, b.id).toBeGreaterThan(0);
    // Powers never roll as ordinary affixes.
    for (let k = 0; k < 300; k++) {
      const it = createEquipment(rng, 30, { rarity: 'runed' });
      expect(it.affixes.some((a) => AFFIX_BY_ID[a.id]?.power)).toBe(false);
    }
  });

  it('runed items often carry a conditional or behavioural affix', () => {
    const rng = new RNG(12);
    let rare = 0;
    const n = 600;
    for (let k = 0; k < n; k++) {
      const it = createEquipment(rng, 20, { rarity: 'runed' });
      if (it.affixes.some((a) => AFFIX_BY_ID[a.id]?.rare)) rare++;
    }
    expect(rare / n).toBeGreaterThan(0.45);
  });

  it('a Power can be drawn into a sigil and bound into another item; reforging keeps it', () => {
    const g = game();
    const src = createEquipment(new RNG(5), 20, { baseId: 'longsword', rarity: 'exalted' });
    rollPower(src, new RNG(6), 'p_reaper');
    addItem(g.ps, src);
    g.ps.materials.essence = 20;
    g.ps.silver = 5000;
    expect(extractPower(g, src.uid)).toBeNull();
    expect(g.ps.inventory.some((x) => x?.uid === src.uid)).toBe(false);
    const sigil = g.ps.inventory.find((x) => x?.base === 'powersigil')!;
    expect(sigil.data?.power).toBe('p_reaper');
    // A ring cannot carry a melee Power; a runed axe can.
    const ring = createEquipment(new RNG(7), 20, { baseId: 'ring', rarity: 'runed' });
    const axe = createEquipment(new RNG(8), 20, { baseId: 'beardaxe', rarity: 'runed' });
    addItem(g.ps, ring);
    addItem(g.ps, axe);
    expect(sigilFits(ring, sigil)).toBe(false);
    expect(imbue(g, ring.uid, sigil.uid)).not.toBeNull();
    expect(imbue(g, axe.uid, sigil.uid)).toBeNull();
    expect(axe.rarity).toBe('exalted');
    expect(powerOf(axe)?.def.id).toBe('p_reaper');
    expect(g.ps.inventory.some((x) => x?.base === 'powersigil')).toBe(false);
    const before = powerOf(axe)!.vals.join();
    expect(reforge(g, axe.uid)).toBeNull();
    expect(powerOf(axe)?.def.id).toBe('p_reaper');
    expect(powerOf(axe)!.vals.join()).toBe(before);
  });

  it('target-dependent bonuses now apply to arrows and spells too', () => {
    const g = game();
    givePower(g, 'shortbow', 'p_bloodletter', [50]);
    const t = dummy(g);
    const hit = { dmg: { physical: 10 }, kind: 'ranged' as const, crit: false };
    expect(targetFxMult(g, g.player, t, hit)).toBeCloseTo(1, 5);
    applyStatus(g, t, 'bleeding', { power: 1 });
    expect(targetFxMult(g, g.player, t, hit)).toBeCloseTo(1.5, 5);
  });

  it('Reaping Arc: a killing blow sends a crescent through the enemy behind', () => {
    const g = game();
    givePower(g, 'longsword', 'p_reaper', [100]);
    const front = dummy(g, 'skeleton', 20, 0);
    const back = dummy(g, 'skeleton', 52, 0);
    front.hp = 1;
    swordHit(g, front);
    expect(front.dead).toBe(true);
    run(g, 6);
    expect(back.hp).toBeLessThan(back.maxHp);
  });

  it('Thunderclap: a combo finisher calls lightning, an opener does not', () => {
    const g = game();
    givePower(g, 'longsword', 'p_thunderclap', [100]);
    const t = dummy(g);
    let storm = 0;
    g.events.on('hit', (h) => { if (h.target === t && h.element === 'storm') storm++; });
    swordHit(g, t, WEAPON_PATTERNS.longsword[0]);
    run(g, 20);
    expect(storm).toBe(0);
    swordHit(g, t, WEAPON_PATTERNS.longsword[2]);
    run(g, 20);
    expect(storm).toBeGreaterThan(0);
  });

  it('Sunder: hits crack armour, stacking', () => {
    const g = game();
    givePower(g, 'mace', 'p_sunder', [10]);
    const t = dummy(g);
    run(g, 1);
    const armor0 = t.derived.armor;
    for (let k = 0; k < 3; k++) swordHit(g, t, WEAPON_PATTERNS.mace[0]);
    run(g, 10); // past the hit-stop
    expect(t.status('sundered')?.stacks).toBe(3);
    expect(t.derived.armor).toBeCloseTo(armor0 * 0.7, 3);
  });

  it('Echoing Edge: every third hit on the same enemy strikes again', () => {
    const g = game();
    givePower(g, 'longsword', 'p_echo', [100]);
    const t = dummy(g);
    let hits = 0;
    g.events.on('hit', (h) => { if (h.target === t && !h.dot) hits++; });
    for (let k = 0; k < 3; k++) swordHit(g, t);
    run(g, 12);
    expect(hits).toBe(4);
  });

  it('Cinderbrand: hitting a burning enemy spreads the fire', () => {
    const g = game();
    givePower(g, 'longsword', 'p_cinderbrand', [30]);
    const t = dummy(g);
    const n = dummy(g, 'skeleton', 40, 14);
    applyStatus(g, t, 'burning', { power: 5, dur: 10 });
    const hit = { dmg: { physical: 10 }, kind: 'melee' as const, crit: false };
    expect(targetFxMult(g, g.player, t, hit)).toBeCloseTo(1.3, 5);
    swordHit(g, t);
    expect(n.hasStatus('burning')).toBe(true);
  });

  it('Frostbite: hits on chilled enemies chill again; frozen take more', () => {
    const g = game();
    givePower(g, 'longsword', 'p_frostbite', [40]);
    const t = dummy(g);
    applyStatus(g, t, 'chilled', {});
    swordHit(g, t);
    expect(t.status('chilled')?.stacks ?? 0).toBeGreaterThanOrEqual(2);
    const t2 = dummy(g, 'skeleton', -30, 0);
    applyStatus(g, t2, 'frozen', {});
    expect(targetFxMult(g, g.player, t2, { dmg: { physical: 1 }, kind: 'melee', crit: false })).toBeCloseTo(1.4, 5);
  });

  it('Duskblade: Dread sharpens the blade', () => {
    const g = game();
    givePower(g, 'longsword', 'p_duskblade', [4]);
    g.ps.dread = 0;
    expect(attackerFxMult(g, g.player, 'melee')).toBeCloseTo(1, 5);
    g.ps.dread = 55;
    expect(attackerFxMult(g, g.player, 'melee')).toBeCloseTo(1.2, 5);
  });

  it('Dawnblade: hits expose Gloamspawn, and exposed enemies take more', () => {
    const g = game();
    givePower(g, 'longsword', 'p_dawnblade', [30]);
    const t = dummy(g, 'hollow');
    swordHit(g, t);
    const ex = t.status('exposed');
    expect(ex && ex.time).toBeGreaterThan(2);
    expect(targetFxMult(g, g.player, t, { dmg: { physical: 1 }, kind: 'melee', crit: false })).toBeCloseTo(1.3, 5);
  });

  it('First Blood: the opening hit on an unhurt enemy is stronger', () => {
    const g = game();
    givePower(g, 'longsword', 'p_firstblood', [100]);
    const t = dummy(g);
    const hit = { dmg: { physical: 1 }, kind: 'melee' as const, crit: false };
    expect(targetFxMult(g, g.player, t, hit)).toBeCloseTo(2, 5);
    t.hp -= 10;
    expect(targetFxMult(g, g.player, t, hit)).toBeCloseTo(1, 5);
  });

  it('Splitting Draw: a full draw looses three arrows; Heartseeker crits only long shots', () => {
    const g = game();
    givePower(g, 'shortbow', 'p_splitdraw', [70]);
    const p = g.player;
    g.aimX = p.x + 100; g.aimY = p.y - 8;
    const n0 = g.projectiles.length;
    run(g, 60, (i) => frame({ attack: i < 59, attackPressed: i === 0 }), { x: p.x + 100, y: p.y - 8 });
    expect(g.projectiles.length - n0).toBe(3);

    const g2 = game();
    givePower(g2, 'crossbow', 'p_heartseeker', [50]);
    const far = dummy(g2, 'skeleton_knight', 150, 0);
    const near = dummy(g2, 'skeleton_knight', 40, 40);
    let farCrit = false, nearCrit = true;
    g2.events.on('hit', (h) => { if (h.target === far) farCrit = h.crit; if (h.target === near) nearCrit = h.crit; });
    const p2 = g2.player;
    p2.derived.critChance = 0;
    g2.firePlayerProjectile(p2, Math.atan2(far.y - 7 - (p2.y - 8), far.x - p2.x), 1, 'bolt');
    run(g2, 40);
    expect(farCrit).toBe(true);
    p2.derived.critChance = 0;
    g2.firePlayerProjectile(p2, Math.atan2(near.y - 7 - (p2.y - 8), near.x - p2.x), 1, 'bolt');
    run(g2, 20);
    expect(nearCrit).toBe(false);
  });

  it('Hunter\'s Patience: holding a full draw builds damage in steps', () => {
    const shot = (frames: number): number => {
      const g = game();
      givePower(g, 'shortbow', 'p_patience', [30]);
      const p = g.player;
      const fixed = new RNG(1);
      fixed.next = () => 0.5;
      let cues = 0;
      g.events.on('explosion', (e) => { if (e.element === 'radiance') cues++; });
      run(g, frames, (i) => frame({ attack: true, attackPressed: i === 0 }), { x: p.x + 100, y: p.y - 8 });
      g.rng = fixed;
      run(g, 1, frame(), { x: p.x + 100, y: p.y - 8 });
      const pr = g.projectiles[g.projectiles.length - 1];
      expect(cues).toBe(frames > 100 ? 2 : 0);
      return Object.values(pr.hit.dmg).reduce((s, v) => s + (v ?? 0), 0);
    };
    const quick = shot(55);
    const held = shot(125);
    expect(held / quick).toBeCloseTo(1.6, 1);
  });

  it('Repeater: a kill reloads the crossbow at once', () => {
    const g = game();
    givePower(g, 'crossbow', 'p_repeater', [80]);
    const t = dummy(g, 'skeleton', 60, 0);
    t.hp = 1;
    g.ctl.crossbowLoaded = false;
    g.kill(t, g.player, { dmg: { physical: 5 }, kind: 'ranged', crit: false });
    expect(g.ctl.crossbowLoaded).toBe(true);
    expect(g.player.data.repeaterBonus).toBe(80);
  });

  it('Overflow: a killing bolt flies on to the next enemy', () => {
    const g = game();
    givePower(g, 'oakstaff', 'p_overflow', [100]);
    const p = g.player;
    p.will = p.maxWill;
    const a = dummy(g, 'skeleton', 40, 0);
    const b = dummy(g, 'skeleton', 40, 70);
    a.hp = 1;
    g.firePlayerProjectile(p, Math.atan2(a.y - 7 - (p.y - 8), a.x - p.x), 1, 'spell');
    run(g, 60);
    expect(a.dead).toBe(true);
    expect(b.hp).toBeLessThan(b.maxHp);
  });

  it('Twinned Bolts: every third bolt has a seeking twin', () => {
    const g = game();
    givePower(g, 'wand', 'p_twinbolt', [80]);
    const p = g.player;
    const counts: number[] = [];
    for (let k = 0; k < 3; k++) {
      const n0 = g.projectiles.length;
      g.firePlayerProjectile(p, 0, 1, 'spell');
      counts.push(g.projectiles.length - n0);
    }
    expect(counts).toEqual([1, 1, 2]);
  });

  it('Willspark and Conflux: spell crits restore Will; staff bolts cycle elements', () => {
    const g = game();
    givePower(g, 'oakstaff', 'p_conflux', [50]);
    const p = g.player;
    const els: string[] = [];
    for (let k = 0; k < 3; k++) {
      g.firePlayerProjectile(p, Math.PI, 1, 'spell');
      const pr = g.projectiles[g.projectiles.length - 1];
      els.push(Object.keys(pr.hit.dmg).find((e) => (pr.hit.dmg[e as 'fire'] ?? 0) > 0)!);
    }
    expect(els).toEqual(['fire', 'frost', 'storm']);
    const t = dummy(g);
    applyStatus(g, t, 'burning', { power: 2 });
    const tagged = { dmg: { frost: 10 }, kind: 'spell' as const, crit: false, tags: ['conflux'] };
    expect(targetFxMult(g, p, t, tagged)).toBeCloseTo(1.5, 5);
    expect(targetFxMult(g, p, t, { ...tagged, dmg: { fire: 10 } })).toBeCloseTo(1, 5);

    const g2 = game();
    givePower(g2, 'amulet', 'p_willspark', [8]);
    const p2 = g2.player;
    p2.will = 0;
    dealHit(g2, p2, dummy(g2), { dmg: { fire: 10 }, kind: 'spell', crit: true });
    expect(p2.will).toBeCloseTo(8, 0);
  });

  it('Embershell absorbs after a heavy blow and fades; Second Wind saves once', () => {
    const g = game();
    givePower(g, 'hauberk', 'p_embershell', [30]);
    const p = g.player;
    const brute = dummy(g, 'brute');
    dealHit(g, brute, p, { dmg: { physical: p.maxHp * 0.4 }, kind: 'melee', crit: false, canBlock: false });
    expect(p.data.ward).toBeGreaterThan(p.maxHp * 0.25);
    const hp = p.hp;
    dealHit(g, brute, p, { dmg: { physical: 5 }, kind: 'melee', crit: false, canBlock: false });
    expect(p.hp).toBe(hp);
    run(g, 6.5 * 60);
    expect(p.data.ward ?? 0).toBe(0);

    const g2 = game();
    givePower(g2, 'belt', 'p_secondwind', [40]);
    const p2 = g2.player;
    const b2 = dummy(g2, 'brute');
    p2.hp = p2.maxHp * 0.4;
    p2.stamina = 0;
    dealHit(g2, b2, p2, { dmg: { physical: p2.maxHp * 0.25 }, kind: 'melee', crit: false, canBlock: false, armorPen: 1 });
    expect(p2.hp).toBeGreaterThan(p2.maxHp * 0.4);
    expect(p2.stamina).toBe(p2.maxStamina);
    const hp2 = p2.hp;
    p2.hp = p2.maxHp * 0.35;
    dealHit(g2, b2, p2, { dmg: { physical: p2.maxHp * 0.1 }, kind: 'melee', crit: false, canBlock: false, armorPen: 1 });
    expect(p2.hp).toBeLessThan(hp2);
  });

  it('Battering Stride: rolling through an enemy staggers and strikes it', () => {
    const g = game();
    givePower(g, 'boots', 'p_bulldozer', [100]);
    const p = g.player;
    const t = dummy(g, 'skeleton', 18, 0);
    run(g, 24, (i) => frame({ moveX: 1, press: i === 0 ? ['dodge'] : [] }), { x: p.x + 60, y: p.y });
    expect(t.hp).toBeLessThan(t.maxHp);
  });

  it('Shadowstep: the attack after a perfect dodge is a critical strike', () => {
    const g = game();
    givePower(g, 'boots', 'p_shadowstep', [50]);
    const p = g.player;
    p.derived.critChance = 0;
    g.onPerfectDodge(p);
    const t = dummy(g);
    let crit = false;
    g.events.on('hit', (h) => { if (h.target === t) crit = h.crit; });
    swordHit(g, t);
    expect(crit).toBe(true);
    swordHit(g, t);
    expect(crit).toBe(false);
  });

  it('Spiked Guard reflects blocked damage; Mirrored Ward stuns on a parry', () => {
    const g = game();
    givePower(g, 'heater', 'p_spiked', [100]);
    const p = g.player;
    const att = dummy(g, 'brute', 20, 0);
    p.facing = 0;
    p.action = { kind: 'block', t: 1, dur: 99, dirX: 1, dirY: 0, moveMult: 0.4, lockFacing: false, hit: new Set(), data: { reduction: 0.7, parry: 0, ward: false } };
    const hp0 = att.hp;
    dealHit(g, att, p, { dmg: { physical: 30 }, kind: 'melee', crit: false });
    expect(att.hp).toBeLessThan(hp0);
    expect(att.hasStatus('bleeding')).toBe(true);

    const g2 = game();
    givePower(g2, 'buckler', 'p_mirror', [1.2]);
    const p2 = g2.player;
    const a2 = dummy(g2, 'brute', 20, 0);
    p2.facing = 0;
    p2.action = { kind: 'block', t: 0, dur: 99, dirX: 1, dirY: 0, moveMult: 0.4, lockFacing: false, hit: new Set(), data: { reduction: 0.7, parry: 0.3, ward: false } };
    const r = dealHit(g2, a2, p2, { dmg: { physical: 30 }, kind: 'melee', crit: false });
    expect(r.parried).toBe(true);
    expect(a2.hasStatus('stunned')).toBe(true);
  });

  it('Lightward and Cold Iron soften blows; Spiteful Spark strikes back', () => {
    const g = game();
    const p = g.player;
    const sk = dummy(g, 'skeleton', 20, 0);
    const hit = { dmg: { fire: 40 }, kind: 'melee' as const, crit: false, canBlock: false };
    p.hp = p.maxHp;
    const plain = dealHit(g, sk, p, { ...hit }).dealt;
    givePower(g, 'helm', 'p_lightward', [20]);
    g.ps.lanternLit = true;
    p.hp = p.maxHp;
    const lit = dealHit(g, sk, p, { ...hit }).dealt;
    expect(lit / plain).toBeCloseTo(0.8, 2);
    givePower(g, 'ring', 'p_coldiron', [10]);
    p.hp = p.maxHp;
    const both = dealHit(g, sk, p, { ...hit }).dealt;
    expect(both / plain).toBeCloseTo(0.72, 2);

    const g2 = game();
    givePower(g2, 'ring', 'p_spite', [30]);
    const a2 = dummy(g2, 'brute', 20, 0);
    const hp0 = a2.hp;
    dealHit(g2, a2, g2.player, { dmg: { physical: 10 }, kind: 'melee', crit: false, canBlock: false });
    expect(a2.hp).toBeLessThan(hp0);
  });

  it('Night-eyes: sharper in the dark, and hidden foes nearby show', () => {
    const g = game();
    const p = g.player;
    givePower(g, 'hood', 'p_nighteye', [10]);
    g.time.hours = 24 + 1;
    g.ps.lanternLit = false;
    run(g, 20);
    expect(g.playerLight).toBeLessThan(0.3);
    g.recalcPlayerNow();
    const crit = p.derived.critChance;
    const spider = foe(g, 'spider', 60, 0, 20, { hidden: true });
    run(g, 2);
    expect(spider.data.revealed).toBe(true);
    g.ps.lanternLit = true;
    run(g, 20);
    g.recalcPlayerNow();
    expect(crit - p.derived.critChance).toBeCloseTo(0.1, 3);
  });

  it('Ember Grasp feeds the lantern; Quickdraught hastes and cures', () => {
    const g = game();
    givePower(g, 'gloves', 'p_embergrasp', [1]);
    g.ps.fuel = 50;
    const t = dummy(g);
    swordHit(g, t);
    expect(g.ps.fuel).toBeCloseTo(51, 1);

    const g2 = game();
    givePower(g2, 'belt', 'p_quickdraught', [6]);
    const p2 = g2.player;
    p2.hp = p2.maxHp * 0.5;
    applyStatus(g2, p2, 'burning', { power: 3 });
    expect(useFlask(g2)).toBe(true);
    expect(p2.hasStatus('hasted')).toBe(true);
    expect(p2.hasStatus('burning')).toBe(false);
  });

  it('Bombardier widens a bomb\'s burst', () => {
    const radius = (power: boolean): number => {
      const g = game();
      if (power) givePower(g, 'belt', 'p_bombardier', [50]);
      g.bombBurst('fire', g.player.x + 60, g.player.y, g.player);
      return g.areas[g.areas.length - 1].radius;
    };
    expect(radius(true) / radius(false)).toBeCloseTo(1.5, 5);
  });

  it('Echoing Tome can spare an ability its cooldown', () => {
    const g = game();
    givePower(g, 'tome', 'p_echotome', [100]);
    g.ps.talents.pyre_bolt = 1;
    g.player.will = g.player.maxWill;
    g.aimX = g.player.x + 50; g.aimY = g.player.y;
    expect(castAbility(g, 'pyre_bolt')).toBe(true);
    expect(g.player.cooldown('pyre_bolt')).toBe(0);
  });

  it('Bloodbond stacks with kills; Kindled Heart heals from your fire', () => {
    const g = game();
    givePower(g, 'ring', 'p_bloodbond', [8]);
    for (let k = 0; k < 3; k++) {
      const v = dummy(g, 'skeleton', 30 + k * 10, 0);
      g.kill(v, g.player, { dmg: { physical: 1 }, kind: 'melee', crit: false });
    }
    expect(g.player.status('bloodbond')?.stacks).toBe(3);

    const g2 = game();
    givePower(g2, 'amulet', 'p_kindled', [50]);
    const p2 = g2.player;
    p2.hp = p2.maxHp * 0.5;
    const t = dummy(g2);
    applyStatus(g2, t, 'burning', { power: 20, source: p2, dur: 3 });
    const hp0 = p2.hp;
    run(g2, 70);
    expect(p2.hp).toBeGreaterThan(hp0);
  });

  it('Dread Anchor: Dread no longer weakens you and sharpens instead', () => {
    const g = game();
    const p = g.player;
    g.ps.dread = 60;
    g.recalcPlayerNow();
    const heal0 = p.stats.healingPct, crit0 = p.derived.critChance;
    givePower(g, 'amulet', 'p_dreadanchor', [4]);
    g.ps.dread = 60;
    g.recalcPlayerNow();
    expect(p.stats.healingPct).toBeGreaterThan(heal0);
    expect(p.derived.critChance - crit0).toBeCloseTo(0.08, 3);
  });

  it('Searing Light burns what stands in your light; Vigil Flame heals on a flare', () => {
    const g = game();
    givePower(g, 'tinlantern', 'p_searing', [12]);
    g.ps.lanternLit = true;
    g.ps.fuel = 100;
    const t = dummy(g, 'skeleton', 40, 0);
    hold(t);
    run(g, 120);
    expect(t.hp).toBeLessThan(t.maxHp);

    const g2 = game();
    givePower(g2, 'tinlantern', 'p_vigilflame', [5]);
    const p2 = g2.player;
    for (let k = 0; k < 3; k++) dummy(g2, 'skeleton', 30 + k * 8, k * 8);
    p2.hp = p2.maxHp * 0.5;
    g2.ps.fuel = 100;
    const hp0 = p2.hp;
    run(g2, 2, (i) => frame({ press: i === 0 ? ['flare'] : [] }));
    expect(p2.hp - hp0).toBeGreaterThan(p2.maxHp * 0.14);
  });

  it('every Power is listed with text and three tiers', () => {
    expect(POWERS.length).toBeGreaterThanOrEqual(35);
    for (const pw of POWERS) {
      expect(pw.text, pw.id).toBeTruthy();
      expect(pw.tiers.length, pw.id).toBe(3);
      expect(pw.effect).toBe(pw.id);
    }
  });
});
