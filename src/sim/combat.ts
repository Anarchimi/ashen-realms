import { angleDiff, clamp } from '../core/math';
import { STATUS_BY_ID } from '../data/statuses';
import type { Actor } from './actor';
import type { Game } from './game';
import { StatKey } from './stats';
import { DamageMap, ELEMENTS, Element, Family } from './types';
import { applyStatus } from './statusfx';
import { onHitEffects, onDamagedEffects, fx, hasFx, targetFxMult } from './effects';
import { powerDefenderMult, powerOnBlock } from './powers';
import { CREATURE_BY_ID } from '../data/creatures';
import { DARK } from './light';
import { dispelPhantom, phantomStrike } from './dread';

/**
 * Damage pipeline. Attackers produce a pre-mitigation DamageMap; `dealHit`
 * resolves dodge, block/parry, mitigation, vulnerability, leech, ailments,
 * knockback, poise and death.
 */
export type HitKind = 'melee' | 'ranged' | 'spell' | 'dot' | 'env' | 'trap' | 'thorns';

export interface Hit {
  dmg: DamageMap;
  kind: HitKind;
  crit: boolean;
  statuses?: { id: string; chance: number; power?: number; dur?: number }[];
  knock?: number;
  dirX?: number;
  dirY?: number;
  poise?: number;
  canBlock?: boolean;
  /** Source position for block-direction checks (projectiles). */
  fromX?: number;
  fromY?: number;
  tags?: string[];
  /** Armour penetration fraction and resistance penetration (points). */
  armorPen?: number;
  resPen?: number;
  attackerLevel?: number;
  /** No hit-flash/hitstop (damage over time). */
  quiet?: boolean;
  /** A tick of a lingering area (arrow rain, burning ground): flashes, but no hit-stop or shake. */
  tick?: boolean;
  /** Already-applied multiplier for blunt/radiance/fire killing blows (reassemble checks). */
  weaponTags?: string[];
  ability?: string;
}

export interface HitResult {
  dealt: number;
  killed: boolean;
  blocked: boolean;
  parried: boolean;
  dodged: boolean;
}

/** Damage per second (per stack) of an ailment applied by a hit, as a fraction of the hit. */
export const DOT_FROM_HIT = 0.18;

/** Seconds after a poise-break stagger ends during which poise cannot break again. */
export const POISE_GRACE = 1.4;

/**
 * Ambush: the opening strike or arrow on an enemy that has not noticed you
 * deals this much more damage; striking from darkness with your lantern
 * unlit, more still.
 */
export const AMBUSH = 1.5;
export const AMBUSH_DARK = 2;

/** How much guard (in poise) a shield-bearer has before it breaks. */
export function guardMax(a: Actor): number {
  const rank = a.rank === 'boss' ? 3 : a.rank === 'champion' ? 1.8 : a.rank === 'elite' ? 1.4 : 1;
  return (24 + a.level * 2.5) * rank;
}

/** A shield-bearer's guard right now: it recovers 30% a second once 1.5 s pass without a blow. */
export function guardLeft(g: Game, a: Actor): number {
  const max = guardMax(a);
  const since = g.simTime - (a.data.guardT ?? -99);
  return Math.min(max, (a.data.guardHp ?? max) + Math.max(0, since - 1.5) * max * 0.3);
}

/** Is a shield-bearer's guard raised? (Not while it attacks, staggers, is stunned or broken.) */
export function guardUp(g: Game, a: Actor): boolean {
  if (a.dead || (a.data.guardDownUntil ?? 0) > g.simTime) return false;
  if (a.action && (a.action.kind === 'attack' || a.action.kind === 'stagger')) return false;
  return !a.statuses.some((s) => STATUS_BY_ID[s.id]?.stun);
}

/** Iron Guard: a blocked melee attacker is shoved back and loses its footing. */
function ironGuard(g: Game, t: Actor, a: Actor, rank: number): void {
  const d = Math.hypot(a.x - t.x, a.y - t.y) || 1;
  if (!a.tags.has('immovable')) { a.vx += ((a.x - t.x) / d) * 140 / Math.max(0.5, a.mass); a.vy += ((a.y - t.y) / d) * 140 / Math.max(0.5, a.mass); }
  a.poiseDamage += 20;
  a.data.poiseTimer = 1.2;
  if (rank >= 2) applyStatus(g, a, 'weakened', { dur: 3, source: t });
  if (rank >= 3) t.stamina = Math.min(t.maxStamina, t.stamina + 6);
}

export function breakGuard(g: Game, a: Actor, attacker: Actor | null): void {
  a.data.guardHp = guardMax(a);
  a.data.guardDownUntil = g.simTime + 4;
  g.stagger(a, a.rank === 'boss' ? 1.6 : 1.3);
  a.data.poiseGraceUntil = g.simTime + 1.6;
  g.events.emit('block', { actor: a, broken: true });
  g.events.emit('callout', { x: a.x, y: a.y - 34, text: 'GUARD BROKEN', color: 0xffc070 });
  g.events.emit('sound', { id: 'stagger', x: a.x, y: a.y });
  if (attacker?.isPlayer) g.recordDeed('guardbreak', 1);
  // Gatebreaker: the broken guard leaves its bearer's armour in pieces.
  if (attacker && hasFx(attacker, 'gatebreaker')) applyStatus(g, a, 'sundered', { stacks: 5, power: 12 });
}

const VS_FAMILY: Partial<Record<Family, StatKey>> ={ beast: 'dmgVsBeast', undead: 'dmgVsUndead', gloam: 'dmgVsGloam', human: 'dmgVsHuman' };

export interface AttackRoll {
  baseMin: number;
  baseMax: number;
  element: Element;
  mult: number;
  kind: 'melee' | 'ranged' | 'spell';
  addFlat: boolean;
  critBonus: number;
  forceCrit?: boolean;
  critMultBonus?: number;
}

/** Roll an attack's damage from the attacker's stats (pre-mitigation). */
export function rollDamage(g: Game, a: Actor, r: AttackRoll, target?: Actor): { dmg: DamageMap; crit: boolean } {
  const s = a.stats;
  const dmg: DamageMap = {};
  dmg[r.element] = g.rng.range(r.baseMin, r.baseMax + 1);
  if (r.addFlat) {
    for (const e of ELEMENTS) {
      const lo = s[`add_${e}_min` as StatKey], hi = s[`add_${e}_max` as StatKey];
      if (hi > 0) dmg[e] = (dmg[e] ?? 0) + g.rng.range(lo, hi + 1);
    }
  }
  const kindPct = r.kind === 'melee' ? s.meleePct : r.kind === 'ranged' ? s.rangedPct : s.spellPct;
  let vs = 0;
  if (target) {
    const k = VS_FAMILY[target.family];
    if (k) vs += s[k];
    if (target.rank !== 'normal') vs += s.dmgVsElite;
  }
  let outMult = 1;
  for (const st of a.statuses) {
    const d = STATUS_BY_ID[st.id];
    if (d?.outMult) outMult *= 1 + d.outMult * st.stacks;
  }
  for (const e of ELEMENTS) {
    const v = dmg[e];
    if (!v) continue;
    const inc = s.dmgPct + s[`dmg_${e}` as StatKey] + kindPct + vs;
    dmg[e] = v * Math.max(0.05, 1 + inc / 100) * r.mult * outMult;
  }
  const chance = a.derived.critChance + r.critBonus / 100;
  const crit = r.forceCrit || g.rng.chance(chance);
  if (crit) {
    const cm = a.derived.critMult + (r.critMultBonus ?? 0);
    for (const e of ELEMENTS) if (dmg[e]) dmg[e]! *= cm;
  }
  return { dmg, crit };
}

/** Damage a defender actually takes from one element. */
function mitigate(t: Actor, e: Element, amount: number, hit: Hit): number {
  if (e === 'physical') {
    const armor = t.derived.armor * (1 - clamp(hit.armorPen ?? 0, 0, 0.9));
    const lvl = hit.attackerLevel ?? t.level;
    const red = Math.min(0.8, armor / (armor + 10 * lvl + 30));
    let v = amount * (1 - red);
    const pr = t.derived.resist.physical;
    if (pr) v *= 1 - pr;
    return v;
  }
  const res = clamp(t.derived.resist[e] - (hit.resPen ?? 0) / 100, -1, 0.75);
  return amount * (1 - res);
}

export function vulnerability(t: Actor): number {
  let v = 1 + t.stats.damageTakenPct / 100;
  for (const st of t.statuses) {
    const d = STATUS_BY_ID[st.id];
    if (d?.vuln) v += d.vuln * st.stacks;
  }
  return Math.max(0.1, v);
}

function blockingFront(t: Actor, fromX: number, fromY: number, arc = 1.35): boolean {
  const a = Math.atan2(fromY - t.y, fromX - t.x);
  return Math.abs(angleDiff(t.facing, a)) < arc;
}

export function dealHit(g: Game, attacker: Actor | null, target: Actor, hit: Hit): HitResult {
  const res: HitResult = { dealt: 0, killed: false, blocked: false, parried: false, dodged: false };
  if (target.dead) return res;
  const isDot = hit.kind === 'dot';
  // Phantoms: their blows wound nothing but your nerve, and a touch unmakes them.
  if (attacker?.faction === 'phantom') { if (!isDot && target.invuln <= 0) phantomStrike(g, target); return res; }
  if (target.faction === 'phantom') { if (!isDot) dispelPhantom(g, target); return res; }
  // I-frames.
  if (!isDot && target.invuln > 0) {
    res.dodged = true;
    if (target.action?.kind === 'dodge' && !target.action.data?.perfect && attacker) {
      target.action.data = { ...(target.action.data ?? {}), perfect: true };
      g.onPerfectDodge(target);
    }
    return res;
  }
  // Block / parry.
  let blockMult = 1;
  const fromX = hit.fromX ?? attacker?.x ?? target.x, fromY = hit.fromY ?? attacker?.y ?? target.y;
  if (!isDot && hit.canBlock !== false && target.action?.kind === 'block' && blockingFront(target, fromX, fromY)) {
    const bd = target.action.data as { parry: number; reduction: number; ward?: boolean };
    if (target.action.t <= bd.parry && hit.kind !== 'spell') {
      res.parried = true;
      g.onParry(target, attacker);
      return res;
    }
    res.blocked = true;
    blockMult = 1 - bd.reduction;
  }
  // Shield-bearing creatures guard their front against foes they are facing (spells half pierce it).
  const gd = !isDot && hit.canBlock !== false && !res.blocked && !target.isPlayer && attacker ? CREATURE_BY_ID[target.defId]?.guard : undefined;
  // A blow that falls from above (arrow rain, a pillar of light, a burst at its feet) has no front to block.
  const overhead = Math.hypot(fromX - target.x, fromY - target.y) < 10;
  const guarded = !!gd && !overhead && (target.targetId === attacker!.id || !!target.data.provoked) && guardUp(g, target) && blockingFront(target, fromX, fromY, gd.arc);
  if (guarded) {
    res.blocked = true;
    blockMult = 1 - gd!.reduction * (hit.kind === 'spell' ? 0.5 : 1);
  }
  // Mitigation.
  let total = 0;
  let mainEl: Element = 'physical', mainV = 0;
  const vuln = vulnerability(target);
  for (const e of ELEMENTS) {
    const v = hit.dmg[e];
    if (!v || v <= 0) continue;
    let m = mitigate(target, e, v, hit) * vuln;
    if (hit.tags?.includes('wetbonus') && e === 'storm' && target.hasStatus('wet')) m *= 1.5;
    if (attacker && e === 'storm' && target.hasStatus('wet')) {
      const c = fx(attacker, 'conduct');
      if (c) m *= 1 + 0.25 * c[0];
    }
    total += m;
    if (m > mainV) { mainV = m; mainEl = e; }
  }
  // Conditional effects that depend on who was hit (execute, frozen, powers...), and the player's damage-taken powers.
  if (attacker && !isDot) total *= targetFxMult(g, attacker, target, hit);
  total *= powerDefenderMult(g, target, attacker, hit);
  // Ambush: the opening strike on an enemy that has not noticed you.
  if (attacker?.isPlayer && !target.isPlayer && !target.npc && (hit.kind === 'melee' || hit.kind === 'ranged')
    && !target.data.provoked && target.targetId !== attacker.id && !hit.tags?.includes('proc')) {
    const dark = g.playerLight < DARK && !g.ps.lanternLit;
    const quarry = fx(attacker, 'quarry');
    total *= (dark ? AMBUSH_DARK : AMBUSH) * (quarry ? 1 + 0.25 * quarry[0] : 1);
    g.events.emit('callout', { x: target.x, y: target.y - 30, text: dark ? 'AMBUSH!' : 'AMBUSH', color: dark ? 0xc890ff : 0xffd890 });
    g.recordDeed('ambush', 1);
    // Kiss of the Quiet: an ambush is always a critical strike, and what survives it runs.
    if (hasFx(attacker, 'quietkiss')) {
      if (!hit.crit) { total *= attacker.derived.critMult; hit.crit = true; }
      applyStatus(g, target, 'feared', { dur: 2.5, source: attacker });
      target.data.quietT = g.simTime;
    }
  }
  // Deadeye: fully drawn shots on unaware targets ("unaware" as for an ambush: it has not been
  // provoked and is not after you; a boss busy with your companion has still noticed you).
  if (attacker && hit.tags?.includes('deadeye') && target.targetId !== attacker.id && !target.data.provoked) {
    total *= 2;
    hit.crit = true;
  }
  if (guarded) {
    // The blow lands on the shield: it wears the guard down (blunt blows and finishers most), and breaks it at zero.
    let gh = guardLeft(g, target);
    const heavy = hit.weaponTags?.includes('blunt') || hit.tags?.includes('finisher');
    const gatebreaker = hasFx(attacker!, 'gatebreaker') ? 3 : 1;
    gh -= ((hit.poise ?? 8) * (heavy ? 1.6 : 1) + total * 0.05) * gatebreaker;
    target.data.guardHp = gh;
    target.data.guardT = g.simTime;
    total *= blockMult;
    if (gh <= 0) breakGuard(g, target, attacker);
    else {
      g.events.emit('block', { actor: target, broken: false });
      g.events.emit('sound', { id: 'block', x: target.x, y: target.y, vol: 0.6 });
    }
  } else if (res.blocked) {
    const raw = total;
    if (attacker && !attacker.dead && hasFx(target, 'retort') && g.rng.chance(0.35)) g.retortBash(target, attacker);
    if (attacker && !isDot) powerOnBlock(g, target, attacker, raw);
    const ig = fx(target, 'ironguard');
    if (ig && attacker && !attacker.dead && !isDot && hit.kind === 'melee') ironGuard(g, target, attacker, ig[0]);
    total *= blockMult;
    const bd = target.action!.data as { ward?: boolean };
    const cost = Math.max(4, raw * 0.55 * (1 - target.stats.blockStaminaPct / 100));
    if (bd.ward) {
      target.will -= cost;
      if (target.will < 0) { target.will = 0; g.guardBreak(target); }
    } else {
      target.stamina -= cost;
      target.staminaDelay = 0.8;
      if (target.stamina < 0) { target.stamina = 0; g.guardBreak(target); }
    }
    g.events.emit('block', { actor: target, broken: target.action?.kind === 'stagger' });
  }
  // Elite ward.
  if (target.data.ward > 0 && total > 0) {
    const absorbed = Math.min(target.data.ward, total);
    target.data.ward -= absorbed;
    target.data.wardRegen = 6;
    total -= absorbed;
  }
  if (target.isPlayer && g.godMode) total = 0;
  total = Math.max(0, total);
  const dealt = Math.min(total, target.hp);
  target.hp -= total;
  res.dealt = total;
  // Bookkeeping.
  target.combatTimer = 0;
  if (attacker) {
    attacker.combatTimer = 0;
    target.lastHitBy = attacker.id;
    if (attacker.isPlayer || attacker.ownerId === g.player.id) target.data.playerDamaged = true;
    if (!target.isPlayer && attacker.isPlayer && !target.data.provoked) {
      target.data.provoked = true;
      g.alertAllies(target, attacker);
    }
    if (!attacker.isPlayer && !target.isPlayer && attacker.faction !== target.faction) target.data.provokedBy = attacker.id;
  }
  if (!hit.quiet) target.hitFlash = 0.12;
  g.events.emit('hit', {
    target, attackerId: attacker?.id ?? 0, amount: total, crit: hit.crit, element: mainEl, kind: hit.kind,
    blocked: res.blocked, x: target.x, y: target.y, dot: isDot,
  });
  // Leech.
  if (attacker && !isDot && total > 0 && attacker.hp > 0) {
    const heal = attacker.stats.lifeOnHit + (dealt * attacker.stats.lifeSteal) / 100;
    if (heal > 0) g.heal(attacker, heal, true);
  }
  if (attacker && total > 0) {
    g.recordDamageDeeds(attacker, target, hit, total, mainEl);
  }
  // Ailments: explicit, then elemental defaults.
  if (attacker && !isDot && total > 0) {
    const sc = 1 + attacker.stats.statusChance / 100;
    if (hit.statuses) {
      for (const s of hit.statuses) {
        // Without an explicit power, a damage-over-time ailment deals ~90% of the hit again over its duration.
        if (g.rng.chance(s.chance * sc)) applyStatus(g, target, s.id, { power: s.power ?? Math.max(1, total * DOT_FROM_HIT), dur: s.dur, source: attacker });
      }
    }
    const fire = (hit.dmg.fire ?? 0), frost = (hit.dmg.frost ?? 0), storm = (hit.dmg.storm ?? 0), venom = (hit.dmg.venom ?? 0);
    const totalRaw = Object.values(hit.dmg).reduce((s2, v) => s2 + (v ?? 0), 0) || 1;
    // An element's own ailment is rolled only when the attack does not already carry it
    // (a poisoned bolt once rolled poison twice per hit, stacking 6 deep in one volley).
    const has = (id: string) => !!hit.statuses?.some((x) => x.id === id);
    if (fire > 0 && !has('burning') && g.rng.chance((0.12 + 0.3 * fire / totalRaw) * sc)) applyStatus(g, target, 'burning', { power: Math.max(1, fire * 0.35), source: attacker });
    if (frost > 0 && !has('chilled') && g.rng.chance((0.18 + 0.4 * frost / totalRaw) * sc)) applyStatus(g, target, 'chilled', { power: 1, source: attacker });
    if (storm > 0 && !has('shocked') && g.rng.chance((0.1 + 0.25 * storm / totalRaw) * sc)) applyStatus(g, target, 'shocked', { power: 1, source: attacker });
    if (venom > 0 && !has('poisoned') && g.rng.chance((0.2 + 0.4 * venom / totalRaw) * sc)) applyStatus(g, target, 'poisoned', { power: Math.max(1, venom * 0.3), source: attacker });
    if (hit.tags?.includes('bleed') && g.rng.chance(0.25 * sc)) applyStatus(g, target, 'bleeding', { power: Math.max(1, total * 0.2), source: attacker });
    onHitEffects(g, attacker, target, hit, total);
  }
  if (total > 0) onDamagedEffects(g, target, attacker, hit, total);
  // Knockback & poise.
  if (!isDot && total > 0 && !target.tags.has('immovable')) {
    const k = (hit.knock ?? 0) * (attacker ? 1 + attacker.stats.knockbackPct / 100 : 1) / Math.max(0.3, target.mass);
    if (k > 0) {
      let dx = hit.dirX ?? (target.x - fromX), dy = hit.dirY ?? (target.y - fromY);
      const l = Math.hypot(dx, dy) || 1;
      dx /= l; dy /= l;
      const scale = res.blocked ? 0.4 : 1;
      target.vx += dx * k * scale;
      target.vy += dy * k * scale;
    }
    const poise = (hit.poise ?? 0) * (res.blocked ? 0.3 : 1) * (hit.crit ? 1.5 : 1);
    if (poise > 0) {
      target.poiseDamage += poise;
      target.data.poiseTimer = 1.2;
      const threshold = (target.isPlayer ? 20 : 12) + target.stats.poise;
      // After a poise break, a short grace (from the end of the stagger) prevents stun-locks.
      const grace = (target.data.poiseGraceUntil ?? 0) > g.simTime;
      if (target.poiseDamage >= threshold && target.action?.kind !== 'stagger' && !grace) {
        target.poiseDamage = 0;
        const dur = target.rank === 'boss' ? 2.2 : 0.55;
        g.stagger(target, dur);
        target.data.poiseGraceUntil = g.simTime + dur + POISE_GRACE;
        if (attacker?.isPlayer) g.recordDeed('stagger', 1);
      }
    }
    // Hit-stop and shake are for impacts only; ticking hazards would stutter the whole simulation.
    const impact = !hit.quiet && !hit.tick && hit.kind !== 'env';
    if (impact && (attacker?.isPlayer || target.isPlayer)) {
      const frac = total / Math.max(1, target.maxHp);
      g.hitstop = Math.max(g.hitstop, Math.min(0.11, 0.03 + frac * 0.25 + (hit.crit ? 0.025 : 0)));
      if (target.isPlayer) g.events.emit('shake', { amount: Math.min(6, 1.5 + frac * 20) });
      else if (hit.crit || frac > 0.3) g.events.emit('shake', { amount: Math.min(4, 1 + frac * 6) });
    }
  }
  if (target.hp <= 0) {
    target.hp = 0;
    res.killed = true;
    g.kill(target, attacker, hit);
  }
  return res;
}

export { applyStatus };
