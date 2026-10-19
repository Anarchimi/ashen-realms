import { angleDiff, dist } from '../core/math';
import type { RNG } from '../core/rng';
import { CREATURE_BY_ID, CreatureAttack, CreatureDef } from '../data/creatures';
import { OBJ_BY_ID } from '../world/defs';
import { TILE } from '../world/tilemap';
import type { Actor } from './actor';
import type { Game } from './game';
import { dealHit } from './combat';
import { hasFx } from './effects';
import { isStunned } from './statusfx';
import { pointBlocked } from './physics';

/**
 * Creature behaviour. Decisions run a few times per second; steering and
 * attack execution run every tick.
 */
export interface Brain {
  state: 'idle' | 'wander' | 'engage' | 'flee' | 'return' | 'hidden';
  stateT: number;
  think: number;
  perceive: number;
  wx: number;
  wy: number;
  strafe: number;
  retreatT: number;
  lastSeenX: number;
  lastSeenY: number;
  lostT: number;
  circleR: number;
}

export function brainOf(a: Actor, rng: RNG): Brain {
  if (!a.brain) {
    a.brain = {
      state: a.hidden ? 'hidden' : 'idle', stateT: 0, think: rng.next() * 0.3, perceive: rng.next() * 0.25, wx: a.x, wy: a.y,
      strafe: rng.next() < 0.5 ? -1 : 1, retreatT: 0, lastSeenX: 0, lastSeenY: 0, lostT: 0, circleR: 46 + rng.next() * 18,
    } as Brain;
  }
  return a.brain as Brain;
}

const LEASH = 420;

/** How far creature `a` can notice actor `t`. */
function detectRange(g: Game, a: Actor, def: CreatureDef, t: Actor, engaged: boolean): number {
  let r = def.sight ?? 135;
  if (engaged) return r * 1.8;
  if (t.isPlayer) {
    const dark = g.isDarkFor(t);
    if (g.ps.lanternLit && g.ambientDark()) r *= hasFx(t, 'mothwing') ? 1 : g.ps.lanternShutter ? 1 + (g.lanternGlare() - 1) * 0.3 : g.lanternGlare();
    else if (dark && !def.nightVision) r *= 0.45;
    r *= t.derived.stealth;
    if (g.playerConcealed) r *= 0.55;
    if (t.data.sprinting) r *= 1.2;
    if (hasFx(t, 'lambswool') && a.family === 'beast') r = 0;
    if (hasFx(t, 'unlit') && dark) r *= 0.6;
  }
  return r;
}

function perceive(g: Game, a: Actor, def: CreatureDef, b: Brain): Actor | null {
  const cur = a.targetId ? g.actorById(a.targetId) : null;
  const engaged = !!cur && !cur.dead;
  let best: Actor | null = null, bd = Infinity;
  const near = g.actorsNear(a.x, a.y, (def.sight ?? 135) * 2.2);
  for (const t of near) {
    if (t === a || t.dead || t.hidden || !g.hostile(a, t)) continue;
    const d = dist(a.x, a.y, t.x, t.y);
    const r = detectRange(g, a, def, t, engaged && t.id === cur!.id);
    if (d > r) continue;
    if (d > 28 && !g.map.lineOfSight(Math.floor(a.x / TILE), Math.floor(a.y / TILE), Math.floor(t.x / TILE), Math.floor(t.y / TILE))) continue;
    const score = d - (t.id === a.targetId ? 40 : 0) - (t.isPlayer ? 10 : 0);
    if (score < bd) { bd = score; best = t; }
  }
  if (best) {
    b.lastSeenX = best.x;
    b.lastSeenY = best.y;
    b.lostT = 0;
  }
  return best;
}

function pickAttack(g: Game, a: Actor, def: CreatureDef, t: Actor, d: number): CreatureAttack | null {
  const opts = def.attacks.filter((k) => {
    if (a.cooldown(k.id) > 0) return false;
    if (k.kind === 'summon' && k.summon && g.countMinions(a, k.summon.creature) >= k.summon.max) return false;
    if (k.kind === 'heal' && !g.woundedAllyNear(a, k.radius ?? 150)) return false;
    if (k.kind === 'buff' && g.actorsNear(a.x, a.y, k.radius ?? 120).filter((o) => !o.dead && !g.hostile(a, o) && o !== a).length === 0) return false;
    if (k.kind === 'snuff' && !(t.isPlayer && g.ps.lanternLit)) return false;
    if (k.kind === 'blink') return d < (k.range ?? 50);
    const reach = k.range * (a.visual.type === 'creature' ? Math.max(1, a.visual.scale) : 1) + t.radius;
    return d <= reach && d >= (k.minRange ?? 0);
  });
  if (!opts.length) return null;
  return g.rng.weighted(opts, (k) => k.weight) ?? null;
}

function attackRangeOf(def: CreatureDef): number {
  let r = 0;
  for (const k of def.attacks) if (k.kind === 'melee' || k.kind === 'explode') r = Math.max(r, k.range);
  return r || 22;
}

export function thinkCreature(g: Game, a: Actor, dt: number): void {
  const def = CREATURE_BY_ID[a.defId];
  if (!def) return;
  const b = brainOf(a, g.rng);
  b.stateT += dt;
  if (b.retreatT > 0) b.retreatT -= dt;
  if (isStunned(a) || a.action?.kind === 'stagger' || a.action?.kind === 'stun') { a.moveX = a.moveY = 0; return; }
  if (a.action && a.action.kind !== 'block') { a.moveX = a.moveY = 0; return; }
  // Summons expire.
  if (a.lifetime > 0) {
    a.lifetime -= dt;
    if (a.lifetime <= 0) { g.despawn(a, true); return; }
  }
  b.perceive -= dt;
  let target = a.targetId ? g.actorById(a.targetId) : null;
  if (target && (target.dead || !g.hostile(a, target))) { target = null; a.targetId = 0; }
  if (b.perceive <= 0) {
    b.perceive = 0.22 + g.rng.next() * 0.1;
    if (b.state !== 'hidden' || true) {
      const seen = perceive(g, a, def, b);
      if (seen) {
        if (a.targetId !== seen.id) {
          a.targetId = seen.id;
          target = seen;
          if (b.state !== 'hidden') g.alertAllies(a, seen);
          if (def.aggro === 'timid') b.state = 'flee';
        }
      } else if (target) {
        b.lostT += 0.25;
        if (b.lostT > 4) { a.targetId = 0; target = null; }
      }
    }
  }
  // Ambushers wait hidden.
  if (b.state === 'hidden') {
    a.moveX = a.moveY = 0;
    if (target && dist(a.x, a.y, target.x, target.y) < 46) {
      a.hidden = false;
      b.state = 'engage';
      g.events.emit('explosion', { x: a.x, y: a.y, radius: 10, element: 'physical' });
      g.events.emit('sound', { id: 'ambush', x: a.x, y: a.y });
      const atk = def.attacks.find((k) => k.kind === 'leap') ?? def.attacks[0];
      startCreatureAttack(g, a, atk, target);
    }
    return;
  }
  // Leash.
  const homeD = dist(a.x, a.y, a.homeX, a.homeY);
  if (b.state !== 'return' && homeD > LEASH && def.behavior !== 'hunter' && a.rank !== 'boss' && !a.ownerId) {
    b.state = 'return';
    a.targetId = 0;
    target = null;
  }
  if (b.state === 'return') {
    steerTo(g, a, a.homeX, a.homeY, 1.1);
    a.hp = Math.min(a.maxHp, a.hp + a.maxHp * 0.1 * dt);
    if (homeD < 30) b.state = 'idle';
    return;
  }
  // Light-shy creatures.
  if (a.tags.has('flee_light') && g.lightAt(a.x, a.y) > 0.55) {
    const p = g.player;
    const ang = Math.atan2(a.y - p.y, a.x - p.x);
    a.moveX = Math.cos(ang);
    a.moveY = Math.sin(ang);
    a.data.speedMult = 1.15;
    return;
  }
  // Night Terrors belong to the dark: daylight unmakes them (they otherwise circled forever, harmless).
  if (def.behavior === 'hunter' && !g.inDungeon && g.ambient > 0.6) {
    g.events.emit('log', { text: `${a.name} comes apart in the daylight.`, kind: 'info' });
    g.despawn(a, true);
    return;
  }
  if (def.behavior === 'hunter' && g.lightAt(a.x, a.y) > 0.62) {
    // Night Terrors circle at the edge of strong light.
    const p = g.player;
    const ang = Math.atan2(a.y - p.y, a.x - p.x) + 0.6 * b.strafe;
    a.moveX = Math.cos(ang);
    a.moveY = Math.sin(ang);
    return;
  }
  // Morale: humans may flee at low life.
  if (def.family === 'human' && a.rank === 'normal' && a.hp < a.maxHp * 0.2 && !a.data.moraleChecked) {
    a.data.moraleChecked = true;
    if (g.rng.chance(0.4)) { b.state = 'flee'; b.stateT = 0; }
  }
  if (b.state === 'flee') {
    const from = target ?? g.player;
    const ang = Math.atan2(a.y - from.y, a.x - from.x);
    steerDir(g, a, Math.cos(ang), Math.sin(ang), 1.15);
    if (b.stateT > (def.aggro === 'timid' ? 6 : 4) || (target && dist(a.x, a.y, target.x, target.y) > 260)) { b.state = 'idle'; if (def.aggro === 'timid') a.targetId = 0; }
    return;
  }
  if (!target) {
    if (a.npc && g.npcIdle && g.npcIdle(a, dt)) return;
    // Travellers (a caravan on the road) walk to the point they are given while nothing troubles them.
    const tr = a.data.travel as { x: number; y: number } | undefined;
    if (tr) {
      a.data.speedMult = 0.6;
      if (dist(a.x, a.y, tr.x, tr.y) > 4) steerTo(g, a, tr.x, tr.y, 1);
      else a.moveX = a.moveY = 0;
      return;
    }
    a.data.speedMult = 0.45;
    wander(g, a, b, dt);
    return;
  }
  b.state = 'engage';
  a.data.speedMult = 1;
  engage(g, a, def, b, target, dt);
}

function wander(g: Game, a: Actor, b: Brain, dt: number): void {
  b.think -= dt;
  if (b.think <= 0) {
    b.think = 2 + g.rng.next() * 4;
    if (g.rng.chance(0.45)) {
      const ang = g.rng.next() * Math.PI * 2, r = 16 + g.rng.next() * 70;
      b.wx = a.homeX + Math.cos(ang) * r;
      b.wy = a.homeY + Math.sin(ang) * r;
      b.state = 'wander';
    } else b.state = 'idle';
  }
  if (b.state === 'wander' && dist(a.x, a.y, b.wx, b.wy) > 6) steerTo(g, a, b.wx, b.wy, 1);
  else { a.moveX = a.moveY = 0; }
}

function engage(g: Game, a: Actor, def: CreatureDef, b: Brain, t: Actor, dt: number): void {
  const d = dist(a.x, a.y, t.x, t.y);
  // Shield-bearers turn toward their target at a limited rate, so they can be flanked.
  const want = Math.atan2(t.y - a.y, t.x - a.x);
  if (def.guard) {
    const diff = angleDiff(a.facing, want);
    a.facing += Math.max(-def.guard.turn * dt, Math.min(def.guard.turn * dt, diff));
  } else a.facing = want;
  b.think -= dt;
  const meleeR = attackRangeOf(def) + t.radius;
  // Light-drawn things (wisps) cannot keep away from an open lantern: they hover close, in reach.
  const drawn = t.isPlayer && g.ps.lanternLit && !g.ps.lanternShutter && !!def.tags?.includes('lightdrawn');
  const keep = drawn ? 34 : def.keepAway ?? 110;
  const canAttack = b.think <= 0;
  if (canAttack) b.think = 0.18 + g.rng.next() * 0.15;
  switch (def.behavior) {
    case 'archer': case 'caster': case 'summoner': {
      if (canAttack) {
        const atk = pickAttack(g, a, def, t, d);
        if (atk && (atk.kind !== 'projectile' || g.losPx(a.x, a.y, t.x, t.y))) { startCreatureAttack(g, a, atk, t); return; }
      }
      // Casters back away from a close foe, slower than you walk (you can run one down); bosses give
      // ground slower still (they hold their arena and punish with novas).
      if (d < keep * 0.65) steerDir(g, a, (a.x - t.x) / d, (a.y - t.y) / d, a.rank === 'boss' ? 0.55 : 0.75);
      else if (d > keep * 1.35 || !g.losPx(a.x, a.y, t.x, t.y)) steerTo(g, a, t.x, t.y, 1);
      else strafe(g, a, t, b, 0.55);
      return;
    }
    case 'pack': {
      const attackers = g.packAttackers(a);
      if (canAttack && (attackers < 2 || d < meleeR * 0.9)) {
        const atk = pickAttack(g, a, def, t, d);
        if (atk) { startCreatureAttack(g, a, atk, t); return; }
      }
      if (attackers >= 2 && d < b.circleR + 30) { circle(g, a, t, b); return; }
      if (d > meleeR * 0.9) steerTo(g, a, t.x, t.y, 1.05);
      else a.moveX = a.moveY = 0;
      return;
    }
    case 'skirmisher': case 'stalker': {
      if (def.behavior === 'stalker') a.alpha = d > 70 && !a.action ? 0.35 : 1;
      if (b.retreatT > 0) { steerDir(g, a, (a.x - t.x) / d, (a.y - t.y) / d, 1.05); return; }
      if (canAttack) {
        const atk = pickAttack(g, a, def, t, d);
        if (atk) { startCreatureAttack(g, a, atk, t); b.retreatT = 0; a.data.retreatAfter = true; return; }
      }
      if (d < 70 && a.cooldown(def.attacks[0].id) > 0) { circle(g, a, t, b); return; }
      steerTo(g, a, t.x, t.y, 1);
      return;
    }
    case 'guardian': {
      if (canAttack) {
        const atk = pickAttack(g, a, def, t, d);
        if (atk) { startCreatureAttack(g, a, atk, t); return; }
      }
      if (d > meleeR * 0.9) steerTo(g, a, t.x, t.y, 0.8);
      else a.moveX = a.moveY = 0;
      return;
    }
    case 'charger': {
      if (canAttack) {
        const atk = pickAttack(g, a, def, t, d);
        if (atk) { startCreatureAttack(g, a, atk, t); return; }
      }
      if (d > meleeR * 0.9) steerTo(g, a, t.x, t.y, 1);
      else a.moveX = a.moveY = 0;
      return;
    }
    case 'flyer': {
      if (canAttack && d < meleeR + 6) {
        const atk = pickAttack(g, a, def, t, d);
        if (atk) { startCreatureAttack(g, a, atk, t); b.retreatT = 0.6; return; }
      }
      if (b.retreatT > 0) { circle(g, a, t, b); return; }
      steerTo(g, a, t.x + Math.cos(g.time.hours * 40 + a.id) * 10, t.y + Math.sin(g.time.hours * 40 + a.id) * 10, 1);
      return;
    }
    case 'wildlife': {
      if (a.data.provoked) {
        if (canAttack) {
          const atk = pickAttack(g, a, def, t, d);
          if (atk) { startCreatureAttack(g, a, atk, t); return; }
        }
        steerTo(g, a, t.x, t.y, 1);
      } else {
        b.state = 'flee';
        b.stateT = 0;
      }
      return;
    }
    default: {
      // brute, swarm, hunter, ambusher (after reveal), guard
      if (canAttack) {
        const atk = pickAttack(g, a, def, t, d);
        if (atk) { startCreatureAttack(g, a, atk, t); return; }
      }
      if (d > meleeR * 0.85) {
        const jitter = def.behavior === 'swarm' ? Math.sin(g.time.hours * 30 + a.id * 1.7) * 0.5 : 0;
        const ang = Math.atan2(t.y - a.y, t.x - a.x) + jitter;
        if (jitter) steerDir(g, a, Math.cos(ang), Math.sin(ang), 1.05);
        else steerTo(g, a, t.x, t.y, 1);
      } else a.moveX = a.moveY = 0;
    }
  }
}

function strafe(g: Game, a: Actor, t: Actor, b: Brain, speed: number): void {
  if (g.rng.chance(0.01)) b.strafe *= -1;
  const ang = Math.atan2(a.y - t.y, a.x - t.x) + (Math.PI / 2) * b.strafe;
  steerDir(g, a, Math.cos(ang), Math.sin(ang), speed);
}

function circle(g: Game, a: Actor, t: Actor, b: Brain): void {
  const ang = Math.atan2(a.y - t.y, a.x - t.x);
  const d = dist(a.x, a.y, t.x, t.y);
  const want = ang + 0.5 * b.strafe;
  const tx = t.x + Math.cos(want) * b.circleR, ty = t.y + Math.sin(want) * b.circleR;
  if (g.rng.chance(0.006)) b.strafe *= -1;
  void d;
  steerTo(g, a, tx, ty, 0.85);
}

/** Steer toward a point, using the flow field around the player when blocked. */
export function steerTo(g: Game, a: Actor, tx: number, ty: number, speed: number): void {
  let dx = tx - a.x, dy = ty - a.y;
  const l = Math.hypot(dx, dy) || 1;
  dx /= l; dy /= l;
  const flying = a.tags.has('flying');
  if (!flying && l > 20) {
    const ahead = 14;
    if (g.blockedAhead(a, dx, dy, ahead)) {
      const p = g.player;
      const nearPlayerGoal = Math.abs(tx - p.x) < 60 && Math.abs(ty - p.y) < 60;
      const fd = nearPlayerGoal ? g.flow.dir(Math.floor(a.x / TILE), Math.floor(a.y / TILE)) : null;
      if (fd) { dx = fd[0]; dy = fd[1]; }
      else {
        // Whisker search.
        for (const off of [0.6, -0.6, 1.2, -1.2, 1.8, -1.8]) {
          const ang = Math.atan2(dy, dx) + off;
          const cx = Math.cos(ang), cy = Math.sin(ang);
          if (!g.blockedAhead(a, cx, cy, ahead)) { dx = cx; dy = cy; break; }
        }
      }
    }
  }
  steerDir(g, a, dx, dy, speed);
}

export function steerDir(g: Game, a: Actor, dx: number, dy: number, speed: number): void {
  // Separation from nearby allies.
  let sx = 0, sy = 0;
  for (const o of g.actorsNear(a.x, a.y, a.radius + 14)) {
    if (o === a || o.dead || o.isPlayer) continue;
    const ox = a.x - o.x, oy = a.y - o.y;
    const d = Math.hypot(ox, oy) || 0.01;
    const min = a.radius + o.radius + 3;
    if (d < min) { sx += (ox / d) * (min - d) / min; sy += (oy / d) * (min - d) / min; }
  }
  let mx = dx + sx * 1.2, my = dy + sy * 1.2;
  const l = Math.hypot(mx, my) || 1;
  mx /= l; my /= l;
  a.moveX = mx;
  a.moveY = my;
  a.data.speedMult = speed;
}

// ------------------------------------------------------------------ attacks

export function startCreatureAttack(g: Game, a: Actor, atk: CreatureAttack, t: Actor, chainN = 0): void {
  // Chilled already lowers attack speed through recalcCreature. Follow-up swings of a chain wind up faster.
  const sp = a.derived.attackSpeed;
  const windup = (atk.windup / sp) * (chainN ? 0.62 : 1), active = atk.active, recovery = atk.recovery / sp;
  const ang = Math.atan2(t.y - a.y, t.x - a.x);
  a.facing = ang;
  if (!chainN) a.cooldowns.set(atk.id, atk.cooldown);
  const data: Record<string, any> = { atk, phase: 'windup', windup, active, recovery, angle: ang, tx: t.x, ty: t.y, targetId: t.id, fired: false, chainN };
  a.action = { kind: 'attack', t: 0, dur: windup + active + recovery, dirX: Math.cos(ang), dirY: Math.sin(ang), moveMult: 0, lockFacing: true, hit: new Set(), data };
  const scale = a.visual.type === 'creature' ? Math.max(1, a.visual.scale) : 1;
  if (atk.kind === 'aoe') {
    const reach = Math.min(dist(a.x, a.y, t.x, t.y), (atk.range ?? 30) * scale);
    const cx = a.x + Math.cos(ang) * reach * 0.8, cy = a.y + Math.sin(ang) * reach * 0.8;
    const ar = g.spawnCreatureArea(a, atk, cx, cy, windup, scale);
    data.areaId = ar.id;
  } else if (atk.kind === 'nova' || atk.kind === 'explode') {
    const ar = g.spawnCreatureArea(a, atk, a.x, a.y, windup, scale, true);
    data.areaId = ar.id;
  }
  // Announce signature moves (not every swing) so the log stays readable.
  if (atk.name && a.rank !== 'normal' && atk.cooldown >= 4 && !chainN) g.events.emit('log', { text: `${a.name} — ${atk.name}`, kind: 'combat' });
  g.events.emit('sound', { id: 'windup_' + (atk.kind === 'projectile' ? 'cast' : 'melee'), x: a.x, y: a.y, vol: 0.5 });
}

/**
 * A finished melee swing with chain follow-ups strikes again, faster, while
 * its target is still in reach (each swing telegraphs on its own).
 */
export function chainAttack(g: Game, a: Actor, done: { kind: string; data?: any }): void {
  if (done.kind !== 'attack' || a.dead || isStunned(a)) return;
  const atk = done.data?.atk as CreatureAttack | undefined;
  const n = (done.data?.chainN ?? 0) + 1;
  if (!atk?.chain || n > atk.chain) return;
  const t = g.actorById(done.data.targetId);
  if (!t || t.dead || !g.hostile(a, t)) return;
  const scale = a.visual.type === 'creature' ? Math.max(1, a.visual.scale) : 1;
  if (dist(a.x, a.y, t.x, t.y) > atk.range * scale + t.radius + 8) return;
  startCreatureAttack(g, a, atk, t, n);
}

/** Advance a creature's attack action. Called every tick while attacking. */
export function updateCreatureAttack(g: Game, a: Actor, dt: number): void {
  const act = a.action!;
  const d = act.data as Record<string, any>;
  const atk = d.atk as CreatureAttack;
  const t = g.actorById(d.targetId);
  if (act.t < d.windup) {
    d.phase = 'windup';
    // Track the target during most of the wind-up so the telegraph is honest.
    if (t && !t.dead && act.t < d.windup * 0.7 && atk.kind !== 'aoe') {
      const want = Math.atan2(t.y - a.y, t.x - a.x);
      const turn = (atk.kind === 'charge' || atk.kind === 'leap' ? 3.2 : 5) * dt;
      const diff = angleDiff(d.angle, want);
      d.angle += Math.max(-turn, Math.min(turn, diff));
      a.facing = d.angle;
      act.dirX = Math.cos(d.angle);
      act.dirY = Math.sin(d.angle);
      d.tx = t.x; d.ty = t.y;
    }
    return;
  }
  if (act.t < d.windup + d.active) {
    d.phase = 'active';
    if (!d.fired) {
      d.fired = true;
      // The wind-up completed: its telegraphed area now lands even if the attacker dies (bombers).
      if (d.areaId) { const ar = g.areas.find((x) => x.id === d.areaId); if (ar) ar.committed = true; }
      fireCreatureAttack(g, a, atk, t, d);
    }
    if (atk.kind === 'charge' || atk.kind === 'leap') {
      const speed = (atk.dist ?? 120) / Math.max(0.05, d.active);
      a.vx = act.dirX * speed;
      a.vy = act.dirY * speed;
      if (atk.kind === 'charge') {
        for (const o of g.actorsNear(a.x, a.y, a.radius + 16)) {
          if (o === a || o.dead || act.hit.has(o.id) || !g.hostile(a, o)) continue;
          if (dist(a.x, a.y, o.x, o.y) > a.radius + o.radius + 4) continue;
          act.hit.add(o.id);
          dealHit(g, a, o, creatureHit(a, atk, act.dirX, act.dirY, g.rng));
        }
        if (a.data.blocked) {
          // Crashed into something solid.
          a.action = null;
          a.vx *= -0.2; a.vy *= -0.2;
          g.applyStatusTo(a, 'stunned', null, 1, 1.4);
          g.events.emit('explosion', { x: a.x + act.dirX * 8, y: a.y + act.dirY * 8, radius: 12, element: 'physical' });
          g.events.emit('shake', { amount: 2 });
          g.events.emit('sound', { id: 'crash', x: a.x, y: a.y });
        }
      }
    }
    return;
  }
  d.phase = 'recovery';
  if (atk.kind === 'leap' && !d.landed) {
    d.landed = true;
    a.vx *= 0.2; a.vy *= 0.2;
    for (const o of g.actorsNear(a.x, a.y, a.radius + 24)) {
      if (o === a || o.dead || !g.hostile(a, o)) continue;
      if (dist(a.x, a.y, o.x, o.y) > a.radius + o.radius + 12) continue;
      dealHit(g, a, o, creatureHit(a, atk, act.dirX, act.dirY, g.rng));
    }
    g.events.emit('explosion', { x: a.x, y: a.y, radius: 14, element: 'physical' });
  }
  if (atk.kind === 'charge') { a.vx *= 0.85; a.vy *= 0.85; }
}

export function creatureHit(a: Actor, atk: CreatureAttack, dx: number, dy: number, rng: RNG) {
  const base = (a.data.dmgBase as number) * atk.dmg;
  const el = atk.element ?? 'physical';
  let mult = 1 + a.stats.dmgPct / 100;
  for (const s of a.statuses) {
    if (s.id === 'weakened') mult *= 0.75;
    if (s.id === 'chilled' && a.data.chilledBy && (a.data.bitingCold ?? 0) > 0) mult *= 1 - 0.05 * a.data.bitingCold * s.stacks;
  }
  const extra: Record<string, number> = {};
  if (a.eliteMods.includes('molten')) extra.fire = base * 0.25;
  if (a.eliteMods.includes('frozen')) extra.frost = base * 0.2;
  if (a.eliteMods.includes('gloamtouched')) extra.gloam = base * 0.2;
  const statuses = [...(atk.statuses ?? [])];
  if (a.eliteMods.includes('molten')) statuses.push({ id: 'burning', chance: 0.3 });
  if (a.eliteMods.includes('frozen')) statuses.push({ id: 'chilled', chance: 0.5 });
  return {
    dmg: { [el]: base * mult * (0.9 + rng.next() * 0.2), ...extra },
    kind: (atk.kind === 'projectile' ? (el === 'physical' ? 'ranged' : 'spell') : 'melee') as 'melee' | 'ranged' | 'spell',
    crit: false,
    statuses,
    knock: atk.knock ?? 80,
    poise: atk.poise ?? 12,
    dirX: dx,
    dirY: dy,
    canBlock: true,
    attackerLevel: a.level,
  };
}

function fireCreatureAttack(g: Game, a: Actor, atk: CreatureAttack, t: Actor | null, d: Record<string, any>): void {
  const ang = d.angle as number;
  const scale = a.visual.type === 'creature' ? Math.max(1, a.visual.scale) : 1;
  switch (atk.kind) {
    case 'melee': {
      const reach = (atk.reach ?? 24) * scale + 2;
      g.meleeSweep(a, ang, atk.arc ?? 1.6, reach, 8, false, (o) => {
        dealHit(g, a, o, creatureHit(a, atk, Math.cos(ang), Math.sin(ang), g.rng));
      });
      g.events.emit('swing', { actor: a, angle: ang, arc: atk.arc ?? 1.6, reach, dir: 1, dur: atk.active, thrust: false, heavy: atk.dmg >= 1.4 });
      break;
    }
    case 'projectile': {
      const p = atk.projectile!;
      const n = p.count ?? 1;
      const spread = p.spread ?? 0;
      const tx = t ? t.x : d.tx, ty = t ? t.y - 6 : d.ty;
      const base = Math.atan2(ty - (a.y - 8), tx - a.x);
      for (let i = 0; i < n; i++) {
        const off = n > 1 ? (i - (n - 1) / 2) * spread : 0;
        const aa = base + off;
        g.fireCreatureProjectile(a, atk, a.x + Math.cos(aa) * 6, a.y - 8 + Math.sin(aa) * 6, aa, t?.id ?? 0);
      }
      break;
    }
    case 'summon': {
      const s = atk.summon!;
      const alive = g.countMinions(a, s.creature);
      for (let i = 0; i < Math.min(s.count, s.max - alive); i++) {
        const aa = g.rng.next() * Math.PI * 2;
        g.summonMinion(a, s.creature, a.x + Math.cos(aa) * 20, a.y + Math.sin(aa) * 20);
      }
      g.events.emit('explosion', { x: a.x, y: a.y, radius: 24, element: a.family === 'undead' ? 'gloam' : 'physical' });
      break;
    }
    case 'buff': {
      for (const o of g.actorsNear(a.x, a.y, atk.radius ?? 120)) {
        if (o.dead || g.hostile(a, o)) continue;
        for (const s of atk.statuses ?? []) g.applyStatusTo(o, s.id, a, 1, s.dur);
      }
      g.events.emit('explosion', { x: a.x, y: a.y, radius: 30, element: 'radiance' });
      break;
    }
    case 'heal': {
      for (const o of g.actorsNear(a.x, a.y, atk.radius ?? 150)) {
        if (o.dead || g.hostile(a, o)) continue;
        g.heal(o, o.maxHp * 0.22, true);
      }
      g.events.emit('explosion', { x: a.x, y: a.y, radius: 26, element: 'venom' });
      break;
    }
    case 'blink': {
      if (!t) break;
      let best: [number, number] | null = null, bd = 0;
      for (let k = 0; k < 10; k++) {
        const aa = g.rng.next() * Math.PI * 2;
        const nx = a.x + Math.cos(aa) * (atk.dist ?? 90), ny = a.y + Math.sin(aa) * (atk.dist ?? 90);
        // Only along a clear line: a blink never passes through walls or shut gates (it once left boss arenas).
        if (!g.passablePx(nx, ny) || !clearLine(g, a.x, a.y, nx, ny)) continue;
        const dd = dist(nx, ny, t.x, t.y);
        if (dd > bd) { bd = dd; best = [nx, ny]; }
      }
      if (best) {
        g.events.emit('explosion', { x: a.x, y: a.y, radius: 12, element: 'gloam' });
        a.x = best[0]; a.y = best[1];
        g.events.emit('explosion', { x: a.x, y: a.y, radius: 12, element: 'gloam' });
      }
      break;
    }
    case 'snuff': {
      if (t?.isPlayer && dist(a.x, a.y, t.x, t.y) < (atk.range ?? 160) + 20) g.snuffLantern(6);
      break;
    }
    case 'explode': {
      a.hp = 0;
      g.kill(a, null, null);
      break;
    }
    default:
      break;
  }
}

/** No wall, closed gate or solid object between two points (sampled every 4 px at foot level). */
function clearLine(g: Game, x0: number, y0: number, x1: number, y1: number): boolean {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 4));
  for (let k = 1; k <= n; k++) if (pointBlocked(g.map, x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n, true)) return false;
  return true;
}

/** Objects the creature physically bumps into (for charge crashes). */
export function isSolidObjectAt(g: Game, tx: number, ty: number): boolean {
  const o = g.map.objAt(tx, ty);
  return o !== 0 && OBJ_BY_ID[o].solid > 0;
}
