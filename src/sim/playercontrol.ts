import { approach } from '../core/math';
import { AttackStep, BOW_FULL_DRAW, COMBO_WINDOW, HEAVY_ATTACK, WEAPON_PATTERNS, rollStrikeFor } from '../data/attacks';
import { OffhandBase, WeaponBase } from '../data/items';
import { InputFrame } from '../input/input';
import { GROUND_BY_ID } from '../world/defs';
import type { Actor } from './actor';
import type { Game } from './game';
import { dealHit, rollDamage } from './combat';
import { attackerFxMult, fx, hasFx } from './effects';
import { equipBase, weaponStats } from './items';
import { groundAtPx, moveBody } from './physics';
import { powerRollThrough } from './powers';
import { isStunned, statusSlow } from './statusfx';

/**
 * Turns input into player actions: movement, weapon combos, dodge, block and
 * parry, charged heavies, bows, staves, and quick-use belt items.
 */

interface Buffered {
  kind: 'attack' | 'dodge' | 'heavy';
  t: number;
}

const BUFFER = 0.18;
/**
 * A roll pressed mid-swing waits for the swing to become cancellable (it used to
 * be dropped after 0.18 s, which lost presses during heavy wind-ups); the clock
 * only runs once the swing could be cancelled.
 */
const DODGE_BUFFER = 0.3;
/** An attack this soon after a roll ends becomes a roll strike. */
const ROLL_STRIKE_WINDOW = 0.35;
/** Fraction of a swing's recovery that must pass before the next swing can begin. */
export const CHAIN_AT = 0.65;

export interface PlayerControl {
  buffer: Buffered | null;
  /** Seconds a pressed roll keeps waiting for a moment it can happen. */
  dodgeBuf: number;
  comboStep: number;
  comboTimer: number;
  lastStepDir: number;
  crossbowLoaded: boolean;
  sprinting: boolean;
}

export function newControl(): PlayerControl {
  return { buffer: null, dodgeBuf: 0, comboStep: 0, comboTimer: 0, lastStepDir: 1, crossbowLoaded: true, sprinting: false };
}

function weaponBase(g: Game): WeaponBase | null {
  const it = g.ps.equipment.mainhand;
  const b = it ? equipBase(it) : null;
  return b && b.kind === 'weapon' ? b : null;
}
function offhandBase(g: Game): OffhandBase | null {
  const it = g.ps.equipment.offhand;
  const b = it ? equipBase(it) : null;
  return b && b.kind === 'offhand' ? b : null;
}

export function updatePlayer(g: Game, inp: InputFrame, dt: number): void {
  const p = g.player;
  const c = g.ctl;
  if (p.dead) return;
  const aim = Math.atan2(g.aimY - (p.y - 8), g.aimX - p.x);
  // Buffer presses so inputs made slightly early still register.
  // Rolls and attacks buffer separately, so mashing attack never swallows a roll.
  if (inp.pressed.has('dodge')) c.dodgeBuf = DODGE_BUFFER;
  if (inp.attackPressed) c.buffer = { kind: 'attack', t: BUFFER };
  const committed = p.action?.kind === 'attack' && p.action.data?.phase !== 'recovery';
  if (c.dodgeBuf > 0 && !committed) c.dodgeBuf -= dt;
  if (c.buffer) {
    c.buffer.t -= dt;
    if (c.buffer.t <= 0) c.buffer = null;
  }
  if (c.comboTimer > 0) {
    c.comboTimer -= dt;
    if (c.comboTimer <= 0) c.comboStep = 0;
  }
  const stunned = isStunned(p);
  const act = p.action;
  const wb = weaponBase(g);
  const ob = offhandBase(g);
  // ---- actions in progress
  if (act) {
    act.t += dt;
    switch (act.kind) {
      case 'attack': updatePlayerAttack(g, p, act.data, dt); break;
      case 'dodge': updateDodge(g, p, dt); break;
      case 'block':
        if (!inp.secondary || stunned) p.action = null;
        else p.facing = aim;
        break;
      case 'draw': {
        p.facing = aim;
        // Hunter's Patience (a Power): holding a full draw builds extra damage, with a cue at each step.
        const hp = fx(p, 'p_patience');
        if (hp) {
          const n = patienceStacks(g, p, act.t);
          if (n > (act.data.patience ?? 0)) {
            act.data.patience = n;
            g.events.emit('explosion', { x: p.x, y: p.y - 10, radius: 6 + n * 3, element: 'radiance' });
          }
        }
        if (!inp.attack) releaseBow(g, p, act.t);
        break;
      }
      case 'charge':
        p.facing = aim;
        if (!inp.secondary) releaseHeavy(g, p, act.t);
        break;
      default:
        break;
    }
    if (p.action && p.action === act && act.t >= act.dur && act.kind !== 'block' && act.kind !== 'draw' && act.kind !== 'charge') {
      if (act.kind === 'dodge') p.data.dodgeEndT = g.simTime;
      p.action = null;
    }
  }
  if (stunned) {
    p.moveX = p.moveY = 0;
    integrate(g, p, dt, 0);
    return;
  }
  // ---- new actions
  const cur = p.action;
  const canCancel = !cur || (cur.kind === 'attack' && cur.data.phase === 'recovery') || cur.kind === 'block' || cur.kind === 'draw' || cur.kind === 'charge';
  if (c.dodgeBuf > 0 && canCancel && (!cur || cur.kind !== 'dodge')) {
    if (tryDodge(g, p, inp)) c.dodgeBuf = 0;
  }
  // A roll may cut any recovery short, but the next swing only chains in the final third
  // of it — otherwise mashing skips recovery entirely and attack timings mean nothing.
  const a2 = p.action;
  const chainReady = !!a2 && a2.kind === 'attack' && a2.data.phase === 'recovery'
    && a2.t >= a2.data.windup + a2.data.active + a2.data.recovery * CHAIN_AT;
  if (!a2 || chainReady) {
    if (c.buffer?.kind === 'attack' || (inp.attack && !p.action)) {
      if (startPrimary(g, p, aim, inp)) c.buffer = null;
    }
  }
  if (!p.action && inp.secondary) startSecondary(g, p, wb, ob, aim);
  // ---- movement
  let speedMult = 1;
  let moveX = inp.moveX, moveY = inp.moveY;
  if (p.action) {
    speedMult = p.action.moveMult;
    if (p.action.lockFacing) { /* facing locked */ } else p.facing = aim;
  } else p.facing = aim;
  c.sprinting = inp.held.has('sprint') && (moveX !== 0 || moveY !== 0) && !p.action && p.stamina > 1;
  p.data.sprinting = c.sprinting;
  if (c.sprinting) {
    speedMult *= 1.45;
    p.stamina -= 14 * dt;
    p.staminaDelay = 0.5;
  }
  if (p.action?.kind === 'dodge') { moveX = 0; moveY = 0; }
  p.moveX = moveX;
  p.moveY = moveY;
  integrate(g, p, dt, speedMult);
}

function integrate(g: Game, p: Actor, dt: number, speedMult: number): void {
  const gr = GROUND_BY_ID[groundAtPx(g.map, p.x, p.y)];
  const speed = p.speed * gr.speed * speedMult * statusSlow(p);
  const dodging = p.action?.kind === 'dodge';
  if (!dodging) {
    const accel = (gr.slippery ? 260 : 1500) * dt;
    p.vx = approach(p.vx, p.moveX * speed, accel);
    p.vy = approach(p.vy, p.moveY * speed, accel);
  }
  const ox = p.x, oy = p.y;
  moveBody(g.map, p, p.vx * dt, p.vy * dt);
  g.ps.stats.distance += Math.hypot(p.x - ox, p.y - oy) / 16;
}

// ------------------------------------------------------------------ dodge

function tryDodge(g: Game, p: Actor, inp: InputFrame): boolean {
  if (hasFx(p, 'stillheart')) return false;
  // Plate-born ignores what heavy armour adds to a roll's cost.
  const dc = hasFx(p, 'plateborn') ? Math.max(0, p.stats.dodgeCostPct) : p.stats.dodgeCostPct;
  const cost = 22 * (1 - dc / 100);
  if (p.stamina < Math.min(cost, 8)) return false;
  p.stamina -= cost;
  p.staminaDelay = 0.6;
  let dx = inp.moveX, dy = inp.moveY;
  if (!dx && !dy) { dx = Math.cos(p.facing); dy = Math.sin(p.facing); }
  const l = Math.hypot(dx, dy) || 1;
  dx /= l; dy /= l;
  const dur = 0.36;
  const distPx = 52 * (1 + p.stats.dodgeDistPct / 100);
  p.action = { kind: 'dodge', t: 0, dur, dirX: dx, dirY: dy, moveMult: 0, lockFacing: true, hit: new Set(), data: { dist: distPx } };
  p.facing = Math.atan2(dy, dx);
  p.invuln = 0.27;
  g.ctl.comboStep = 0;
  g.recordDeed('dodge', 1);
  // Hit and Run: any roll primes the next shot.
  if (hasFx(p, 'kite')) g.applyStatusTo(p, 'kite', p);
  g.events.emit('dodge', { actor: p, perfect: false });
  g.events.emit('sound', { id: 'dodge', x: p.x, y: p.y });
  return true;
}

function updateDodge(g: Game, p: Actor, dt: number): void {
  const a = p.action!;
  const prog = a.t / a.dur;
  // Fast start, eased finish.
  const v = (a.data.dist / a.dur) * 1.6 * Math.max(0, 1 - prog * 0.95);
  p.vx = a.dirX * v;
  p.vy = a.dirY * v;
  if (prog > 0.8) p.invuln = 0;
  powerRollThrough(g, p);
  void dt;
}

// ------------------------------------------------------------------ primary attacks

function startPrimary(g: Game, p: Actor, aim: number, inp: InputFrame): boolean {
  const wb = weaponBase(g);
  const cls = wb?.wclass ?? 'unarmed';
  const steps = WEAPON_PATTERNS[cls] ?? WEAPON_PATTERNS.unarmed;
  if (cls === 'bow' || cls === 'longbow') {
    if (p.stamina < 3) return false;
    p.action = { kind: 'draw', t: 0, dur: 99, dirX: Math.cos(aim), dirY: Math.sin(aim), moveMult: 0.5, lockFacing: false, hit: new Set(), data: {} };
    g.events.emit('sound', { id: 'bowdraw', x: p.x, y: p.y, vol: 0.5 });
    void inp;
    return true;
  }
  if (cls === 'crossbow') {
    if (!g.ctl.crossbowLoaded) return false;
  }
  // An attack straight out of a roll is a roll strike: a lunging blow that flows into the combo.
  const melee = steps[0].kind === 'swing' || steps[0].kind === 'thrust' || steps[0].kind === 'smash';
  if (melee && g.simTime - (p.data.dodgeEndT ?? -9) < ROLL_STRIKE_WINDOW && p.stamina >= 2) {
    p.data.dodgeEndT = -9;
    startStep(g, p, rollStrikeFor(cls), aim, false);
    p.action!.data.rollStrike = true;
    g.ctl.comboStep = 1 % steps.length;
    return true;
  }
  const step = steps[g.ctl.comboStep % steps.length];
  if ((step.kind === 'swing' || step.kind === 'thrust' || step.kind === 'smash') && p.stamina < 2) return false;
  if (step.kind === 'bolt') {
    if (hasFx(p, 'ironoath')) { g.notifyOnce('ironcast', 'Your Oath of Iron forbids magic.'); return false; }
    const cost = boltCost(g, p);
    if (hasFx(p, 'whisperthread')) {
      if (p.hp <= cost + 1) return false;
    } else if (p.will < cost) {
      g.notifyOnce('nowill', 'Not enough Will.');
      return false;
    }
  }
  startStep(g, p, step, aim, false);
  g.ctl.comboStep = (g.ctl.comboStep + 1) % steps.length;
  return true;
}

function boltCost(g: Game, p: Actor): number {
  const wb = weaponBase(g);
  const lh = fx(p, 'lanternheart');
  // A staff's (or wand's) basic bolt is cheap; Will is for spells. (Costs fell with the bolt's
  // damage, to 0.65 of the weapon's, so a point of Will still buys the same damage.)
  return ((wb?.wclass === 'wand' ? 1 : 2) + p.level * (wb?.wclass === 'wand' ? 0.04 : 0.08)) * (lh && g.ps.lanternLit ? 1 - 0.1 * Math.min(2, lh[0]) : 1);
}

function startStep(g: Game, p: Actor, step: AttackStep, aim: number, heavy: boolean): void {
  // Staff and wand bolts are spells: they follow cast speed, not attack speed.
  // (Chilled already lowers both through its stat modifiers.)
  const rate = step.kind === 'bolt' ? p.derived.castSpeed : p.derived.attackSpeed;
  const sp = rate * (weaponBase(g)?.speed ?? 1.1);
  const windup = step.windup / sp, active = step.active / Math.min(1.4, sp), recovery = step.recovery / sp;
  p.stamina -= step.stamina;
  if (step.stamina > 0) p.staminaDelay = 0.55;
  const dir = step.dir;
  const half = step.arc / 2;
  const swing = step.kind === 'thrust' || step.kind === 'bolt' || step.kind === 'shoot'
    ? { from: aim, to: aim, thrust: true, prog: 0 }
    : { from: aim - half * dir, to: aim + half * dir, thrust: false, prog: 0 };
  p.facing = aim;
  p.action = {
    kind: 'attack', t: 0, dur: windup + active + recovery, dirX: Math.cos(aim), dirY: Math.sin(aim),
    moveMult: step.moveMult, lockFacing: true, hit: new Set(),
    data: { step, phase: 'windup', windup, active, recovery, aim, swing, heavy, fired: false },
    cancelAt: windup + active,
  };
  if (p.hasStatus('veiled')) g.removeStatusFrom(p, 'veiled');
}

function updatePlayerAttack(g: Game, p: Actor, d: Record<string, any>, dt: number): void {
  const act = p.action!;
  const step = d.step as AttackStep;
  const t = act.t;
  const sw = d.swing as { from: number; to: number; prog: number; thrust: boolean };
  if (t < d.windup) {
    d.phase = 'windup';
    sw.prog = -0.15 * (t / d.windup);
    // Lunge forward during the wind-up.
    if (step.lunge > 0) {
      const v = step.lunge / (d.windup + d.active);
      p.vx += act.dirX * v * 0.25;
      p.vy += act.dirY * v * 0.25;
    }
    return;
  }
  if (t < d.windup + d.active) {
    d.phase = 'active';
    sw.prog = (t - d.windup) / d.active;
    if (step.lunge > 0) {
      const v = step.lunge / (d.windup + d.active);
      p.vx = act.dirX * v * 1.4;
      p.vy = act.dirY * v * 1.4;
    }
    if (!d.fired) {
      d.fired = true;
      firePlayerStep(g, p, d);
    }
    if (step.kind === 'swing' || step.kind === 'thrust' || step.kind === 'smash') sweepPlayer(g, p, d);
    return;
  }
  d.phase = 'recovery';
  sw.prog = 1;
  if (!d.comboArmed) {
    d.comboArmed = true;
    g.ctl.comboTimer = COMBO_WINDOW + d.recovery;
  }
  void dt;
}

function firePlayerStep(g: Game, p: Actor, d: Record<string, any>): void {
  const step = d.step as AttackStep;
  const wb = weaponBase(g);
  const reach = (wb?.reach ?? 22) * step.reach;
  if (step.kind === 'swing' || step.kind === 'thrust' || step.kind === 'smash') {
    g.events.emit('swing', { actor: p, angle: d.aim, arc: step.kind === 'thrust' ? 0.3 : step.arc, reach, dir: step.dir, dur: d.active, thrust: step.kind === 'thrust', heavy: !!d.heavy || step.dmg >= 1.4 });
    g.events.emit('sound', { id: d.heavy || step.dmg >= 1.4 ? 'swing_heavy' : 'swing', x: p.x, y: p.y });
    if (hasFx(p, 'cinderwake')) g.fireTrail(p, d.aim, reach);
    if (step.burst || (hasFx(p, 'shatterspine') && (g.ctl.comboStep === 0 || d.heavy))) {
      const bx = p.x + Math.cos(d.aim) * reach * 0.8, by = p.y + Math.sin(d.aim) * reach * 0.8;
      if (step.burst) g.weaponBurst(p, bx, by, step.burst, step.dmg * 0.6, step);
      if (hasFx(p, 'shatterspine') && (g.ctl.comboStep === 0 || d.heavy)) g.fissure(p, d.aim, step.dmg);
    }
    return;
  }
  if (step.kind === 'shoot') {
    // Crossbow bolt (bows use the draw action).
    g.firePlayerProjectile(p, d.aim, 1, 'bolt');
    g.ctl.crossbowLoaded = false;
    g.schedule(d.recovery, () => { g.ctl.crossbowLoaded = true; });
    return;
  }
  if (step.kind === 'bolt') {
    const cost = boltCost(g, p);
    if (hasFx(p, 'whisperthread')) p.hp -= cost; else p.will -= cost;
    g.firePlayerProjectile(p, d.aim, 1, 'spell', step.dmg);
    g.recordDeed('cast', 1);
  }
}

function sweepPlayer(g: Game, p: Actor, d: Record<string, any>): void {
  const act = p.action!;
  const step = d.step as AttackStep;
  const wb = weaponBase(g);
  const reach = (wb?.reach ?? 20) * step.reach + 2;
  const thrust = step.kind === 'thrust';
  // Swings sweep progressively: only the arc covered so far can hit.
  const sw = d.swing as { from: number; to: number; prog: number };
  let center = d.aim as number, arc = step.arc;
  if (!thrust && step.kind === 'swing') {
    const cur = sw.from + (sw.to - sw.from) * Math.min(1, sw.prog + 0.25);
    const start = sw.from;
    center = (cur + start) / 2;
    arc = Math.abs(cur - start) + 0.3;
  }
  g.meleeSweep(p, center, arc, reach, step.width, thrust, (o) => {
    if (act.hit.has(o.id)) return;
    act.hit.add(o.id);
    playerWeaponHit(g, p, o, step, d.heavy ? 1 : 0, d.aim);
  });
  g.breakObjectsInArc(p, center, arc, reach, act.hit);
}

export function playerWeaponHit(g: Game, p: Actor, o: Actor, step: AttackStep, heavy: number, aim: number): void {
  const it = g.ps.equipment.mainhand;
  const ws = it ? weaponStats(it) : null;
  const wb = weaponBase(g);
  const baseMin = ws?.dmgMin ?? 2, baseMax = ws?.dmgMax ?? 4;
  // Backstabs: daggers crit hard on unaware or helpless foes.
  const unaware = o.targetId !== p.id || o.hasStatus('stunned') || o.hasStatus('frozen') || o.action?.kind === 'stagger';
  const riposte = p.hasStatus('riposte');
  let critMultBonus = 0;
  if (wb?.wclass === 'dagger' && unaware) critMultBonus = 1.5;
  const duel = fx(p, 'duelist');
  const veil = !!p.data.veilCrit;
  // Shadowstep (a Power): the first attack after a perfect dodge.
  const shadow = (p.data.shadowT ?? 0) > g.simTime;
  let mult = step.dmg * attackerFxMult(g, p, 'melee');
  if (shadow) { mult *= 1 + (p.data.shadowV ?? 0) / 100; p.data.shadowT = 0; }
  // Duelist: ripostes hit 25% harder per rank (on top of the guaranteed critical).
  if (riposte && duel) mult *= 1 + 0.25 * duel[0];
  // Executioner's Mark: triple damage on the marked target.
  const marked = o.data.execMark && o.data.execMark > g.simTime;
  if (marked) mult *= 3;
  // Polearm thrusts that land with the tip, at the far end of their reach, hit harder: keep foes at spear's length.
  if (wb && (wb.wclass === 'spear' || wb.wclass === 'halberd') && step.kind === 'thrust' && Math.hypot(o.x - p.x, o.y - p.y) > wb.reach * step.reach * 0.65) mult *= 1.25;
  const roll = rollDamage(g, p, {
    baseMin, baseMax, element: wb?.element ?? 'physical', mult,
    kind: 'melee', addFlat: true, critBonus: (ws?.crit ?? 3) + (wb?.wclass === 'dagger' && unaware ? 25 : 0), forceCrit: riposte || veil || shadow, critMultBonus,
  }, o);
  if (riposte) g.removeStatusFrom(p, 'riposte');
  if (veil) p.data.veilCrit = false;
  const coat = g.ps.coating;
  const statuses: { id: string; chance: number; power?: number }[] = [];
  if (p.hasStatus('sunbrand')) {
    (roll.dmg as Record<string, number>).radiance = ((roll.dmg as Record<string, number>).radiance ?? 0) + (4 + p.level * 1.5) * (1 + p.stats.dmg_radiance / 100);
    if ((p.data.sunbrandRank ?? 1) >= 2 && o.family === 'gloam') statuses.push({ id: 'exposed', chance: 1 });
  }
  if (p.hasStatus('thornhide')) statuses.push({ id: 'poisoned', chance: 0.6, power: 2 + p.level * 0.8 });
  const cruel = fx(p, 'cruel');
  if (cruel && roll.crit) statuses.push({ id: 'bleeding', chance: 1, power: (2 + p.level * 0.8) * (cruel[0] >= 2 ? 1.4 : 1) });
  if (coat) {
    const add = 3 + p.level * 1.2;
    (roll.dmg as Record<string, number>)[coat.element] = ((roll.dmg as Record<string, number>)[coat.element] ?? 0) + add;
    coat.hits--;
    if (coat.hits <= 0) { g.ps.coating = null; g.events.emit('log', { text: 'Your weapon coating has worn off.', kind: 'info' }); }
  }
  const emb = hasFx(p, 'embersworn');
  if (emb) (roll.dmg as Record<string, number>).fire = ((roll.dmg as Record<string, number>).fire ?? 0) + g.ps.fuel * 0.12;
  // Ember Grasp (a Power): a full lantern lends the blade its fire.
  if (hasFx(p, 'p_embergrasp') && g.ps.fuel >= 90) (roll.dmg as Record<string, number>).fire = ((roll.dmg as Record<string, number>).fire ?? 0) + (3 + p.level * 1.2) * (1 + p.stats.dmg_fire / 100);
  const tags: string[] = [];
  // The last step of a combo (or a charged heavy) is a finisher.
  const pat = WEAPON_PATTERNS[wb?.wclass ?? 'unarmed'] ?? WEAPON_PATTERNS.unarmed;
  if (heavy || (pat.length > 1 && step === pat[pat.length - 1])) tags.push('finisher');
  if (wb && (wb.wclass === 'axe' || wb.wclass === 'greataxe' || wb.wclass === 'dagger' || wb.wclass === 'sabre')) tags.push('bleed');
  if (wb && (wb.wclass === 'mace' || wb.wclass === 'warhammer' || wb.wclass === 'scepter')) tags.push('blunt');
  if (!wb) tags.push('blunt');
  if (hasFx(p, 'stormfork')) tags.push('wetbonus');
  const res = dealHit(g, p, o, {
    dmg: roll.dmg, kind: 'melee', crit: roll.crit, statuses, knock: step.knock * (heavy ? 1.3 : 1), poise: step.poise * (heavy ? 1.4 : 1),
    dirX: Math.cos(aim), dirY: Math.sin(aim), canBlock: true, tags, weaponTags: tags,
    armorPen: (p.stats.armorPen) / 100, resPen: p.stats.resPen, attackerLevel: p.level,
  });
  if (res.dealt > 0 && wb?.wclass === 'scepter' && g.rng.chance(0.3)) g.radianceBurst(p, o.x, o.y, 0.6);
  if (res.dealt > 0 && hasFx(p, 'bladedance')) g.applyStatusTo(p, 'bladedance', p);
  if (marked && !o.dead && o.hp < o.maxHp * 0.2) {
    o.hp = 0;
    g.kill(o, p, null);
    g.events.emit('log', { text: `${o.name} is executed.`, kind: 'combat' });
  }
  if (marked) o.data.execMark = 0;
}

// ------------------------------------------------------------------ secondary

function startSecondary(g: Game, p: Actor, wb: WeaponBase | null, ob: OffhandBase | null, aim: number): void {
  if (wb && wb.hands === 2 && (wb.tags.includes('melee'))) {
    if (p.stamina < 10) return;
    p.action = { kind: 'charge', t: 0, dur: 99, dirX: Math.cos(aim), dirY: Math.sin(aim), moveMult: 0.3, lockFacing: false, hit: new Set(), data: {} };
    return;
  }
  if (wb && (wb.wclass === 'bow' || wb.wclass === 'longbow' || wb.wclass === 'crossbow')) return;
  let reduction = 0.4, parry = 0.15, ward = false;
  if (ob && (ob.otype === 'buckler' || ob.otype === 'shield' || ob.otype === 'tower')) {
    reduction = ob.block;
    parry = ob.parry;
  } else if (!ob || ob.otype === 'tome' || ob.otype === 'torch') {
    if (wb?.tags.includes('caster') || ob?.otype === 'tome') { ward = true; reduction = 0.7; parry = 0.12; }
  }
  reduction = Math.min(0.95, reduction + p.stats.blockPct / 100);
  if (hasFx(p, 'stillheart')) parry *= 1.8;
  const duel = fx(p, 'duelist');
  if (duel) parry *= 1 + 0.3 * duel[0];
  if (ward && hasFx(p, 'ironoath')) return;
  p.action = { kind: 'block', t: 0, dur: 99, dirX: Math.cos(aim), dirY: Math.sin(aim), moveMult: 0.45, lockFacing: false, hit: new Set(), data: { reduction, parry, ward } };
}

function releaseHeavy(g: Game, p: Actor, held: number): void {
  p.action = null;
  const aim = p.facing;
  if (held < 0.45) {
    startPrimary(g, p, aim, g.lastInput!);
    return;
  }
  const charge = Math.min(1, (held - 0.45) / 0.5);
  const step: AttackStep = { ...HEAVY_ATTACK, dmg: HEAVY_ATTACK.dmg * (0.75 + charge * 0.35) };
  startStep(g, p, step, aim, true);
  g.ctl.comboStep = 0;
}

/** Seconds to a full bow draw. */
function fullDraw(g: Game, p: Actor): number {
  const wb = weaponBase(g);
  const steady = fx(p, 'steadydraw');
  return BOW_FULL_DRAW * (wb?.wclass === 'longbow' ? 1.2 : 1) * (steady ? 1 - 0.15 * Math.min(2, steady[0]) : 1) / p.derived.attackSpeed;
}

/** Half-seconds held past a full draw, up to three (Hunter's Patience). */
function patienceStacks(g: Game, p: Actor, held: number): number {
  return Math.max(0, Math.min(3, Math.floor((held - fullDraw(g, p)) / 0.5)));
}

function releaseBow(g: Game, p: Actor, held: number): void {
  p.action = null;
  const power = Math.max(0.25, Math.min(1, held / fullDraw(g, p)));
  if (p.stamina < 2) return;
  p.stamina -= 3;
  p.staminaDelay = 0.4;
  const hp = fx(p, 'p_patience');
  const extra = hp ? 1 + (hp[0] / 100) * patienceStacks(g, p, held) : 1;
  g.firePlayerProjectile(p, p.facing, power, 'arrow', extra);
  p.action = { kind: 'attack', t: 0, dur: 0.16, dirX: Math.cos(p.facing), dirY: Math.sin(p.facing), moveMult: 0.6, lockFacing: true, hit: new Set(), data: { step: WEAPON_PATTERNS.bow[0], phase: 'recovery', windup: 0, active: 0, recovery: 0.16, aim: p.facing, swing: { from: p.facing, to: p.facing, prog: 1, thrust: true }, fired: true } };
  if (p.hasStatus('veiled')) g.removeStatusFrom(p, 'veiled');
}

export { fx };
