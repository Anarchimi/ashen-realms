import { dist } from '../core/math';
import { TALENT_BY_ID, TalentDef } from '../data/paths';
import { W } from '../world/defs';
import { TILE } from '../world/tilemap';
import type { Actor } from './actor';
import type { Game } from './game';
import { Hit, breakGuard, dealHit, rollDamage } from './combat';
import { CREATURE_BY_ID } from '../data/creatures';
import { attackerFxMult, fx, hasFx, loseTrack } from './effects';
import { equipBase, weaponStats } from './items';
import { spawnProjectile } from './projectiles';
import { spawnArea } from './areas';
import { playerWeaponHit } from './playercontrol';
import { WEAPON_PATTERNS } from '../data/attacks';
import { applyStatus } from './statusfx';
import { Element } from './types';
import { passable } from './util';
import { pointBlocked } from './physics';
import { powerEchoTome } from './powers';

/**
 * Executing the active talents bound to Q/E/R/T.
 */
export function castAbility(g: Game, id: string): boolean {
  const def = TALENT_BY_ID[id];
  const p = g.player;
  const rank = g.ps.talents[id] ?? 0;
  if (!def || def.kind !== 'active' || rank <= 0 || p.dead) return false;
  if (p.action && p.action.kind !== 'block' && !(p.action.kind === 'attack' && p.action.data?.phase === 'recovery')) return false;
  if (p.cooldown(id) > 0) return false;
  // Oath restrictions.
  if (def.resource === 'will' && hasFx(p, 'ironoath')) { g.notifyOnce('ironcast', 'Your Oath of Iron forbids magic.'); return false; }
  if ((def.path === 'rime' || def.path === 'gloam') && hasFx(p, 'pyreoath')) { g.notifyOnce('pyrecast', 'Your Oath of the Pyre forbids it.'); return false; }
  let cost = abilityCost(g, def);
  const free = def.path === 'pyre' && hasFx(p, 'livingflame') && g.ps.lanternLit && g.rng.chance(0.1);
  if (free) cost = 0;
  if (def.resource === 'will') {
    if (hasFx(p, 'whisperthread')) {
      if (p.hp <= cost + 1) return false;
    } else if (p.will < cost) { g.notifyOnce('nowill', 'Not enough Will.'); return false; }
  } else if (def.resource === 'stamina' && p.stamina < Math.min(cost, 6)) { g.notifyOnce('nostam', 'Too exhausted.'); return false; }
  else if (def.resource === 'life' && p.hp <= p.maxHp * (cost / 100) + 1) return false;
  const aim = Math.atan2(g.aimY - (p.y - 8), g.aimX - p.x);
  // Spells (Will abilities) follow cast speed.
  castRate = def.resource === 'will' ? Math.max(0.3, p.derived.castSpeed) : 1;
  const ok = execute(g, p, def, rank, aim);
  if (!ok) return false;
  if (def.resource === 'will') { if (hasFx(p, 'whisperthread')) p.hp -= cost; else p.will -= cost; }
  else if (def.resource === 'stamina') { p.stamina -= cost; p.staminaDelay = 0.6; }
  else if (def.resource === 'life') p.hp -= p.maxHp * (cost / 100);
  p.cooldowns.set(id, (def.cooldown ?? 1) * p.derived.cooldownMult);
  powerEchoTome(g, p, id);
  if (def.resource === 'will') g.recordDeed('cast', 1);
  if (p.hasStatus('veiled') && id !== 'gloam_veil') g.removeStatusFrom(p, 'veiled');
  p.facing = aim;
  g.events.emit('ui', { topic: 'abilities' });
  return true;
}

/**
 * What an ability costs the player right now: its listed cost, less with
 * Lanternheart while the lantern is lit. (Pass 3 tried costs that grew 4% a
 * level; Will recovery does not grow that fast, and level-30 casters ran dry.)
 */
export function abilityCost(g: Game, def: TalentDef): number {
  let cost = def.cost ?? 0;
  if (def.resource !== 'will') return cost;
  const p = g.player;
  const lh = fx(p, 'lanternheart');
  if (lh && g.ps.lanternLit) cost *= 1 - 0.1 * Math.min(2, lh[0]);
  return cost;
}

/** Base damage of a spell at the player's level, before scaling. */
export function spellBase(p: Actor): number {
  return 7 + p.level * 2.6;
}

function spellRoll(g: Game, p: Actor, el: Element, mult: number, target?: Actor) {
  const b = spellBase(p);
  let m = mult * attackerFxMult(g, p, 'spell');
  if (p.hasStatus('static')) { m *= 1.5; }
  if (hasFx(p, 'lightningrod') && g.raining()) m *= 1.3;
  return rollDamage(g, p, { baseMin: b * 0.8, baseMax: b * 1.2, element: el, mult: m, kind: 'spell', addFlat: false, critBonus: 5 }, target);
}

function spellHit(g: Game, p: Actor, el: Element, mult: number, extra: Partial<Hit> = {}): Hit {
  const r = spellRoll(g, p, el, mult);
  return { dmg: r.dmg, kind: 'spell', crit: r.crit, knock: 60, poise: 12, canBlock: true, attackerLevel: p.level, resPen: p.stats.resPen, ...extra };
}

function consumeStatic(g: Game, p: Actor): void {
  if (p.hasStatus('static')) g.removeStatusFrom(p, 'static');
}

/** Cast-speed divisor for the ability being executed. */
let castRate = 1;

function castAnim(p: Actor, dur = 0.28, aim?: number): void {
  dur /= castRate;
  p.action = { kind: 'cast', t: 0, dur, dirX: Math.cos(aim ?? p.facing), dirY: Math.sin(aim ?? p.facing), moveMult: 0.45, lockFacing: true, hit: new Set(), data: {} };
}

function targetAtCursor(g: Game, p: Actor, maxRange = 260): Actor | null {
  let best: Actor | null = null, bd = 36;
  for (const a of g.actorsNear(g.aimX, g.aimY, 40)) {
    if (a.dead || !g.hostile(p, a)) continue;
    const d = dist(a.x, a.y - 8, g.aimX, g.aimY);
    if (d < bd && dist(a.x, a.y, p.x, p.y) < maxRange) { bd = d; best = a; }
  }
  return best;
}

function cursorPoint(g: Game, p: Actor, maxRange: number): [number, number] {
  const dx = g.aimX - p.x, dy = g.aimY - p.y;
  const d = Math.hypot(dx, dy);
  if (d <= maxRange) return [g.aimX, g.aimY];
  return [p.x + (dx / d) * maxRange, p.y + (dy / d) * maxRange];
}

/** No wall, closed gate or door between two points (sampled every 4 px at foot level). */
function clearPath(g: Game, x0: number, y0: number, x1: number, y1: number): boolean {
  const d = Math.hypot(x1 - x0, y1 - y0);
  const n = Math.max(1, Math.ceil(d / 4));
  for (let k = 1; k <= n; k++) {
    const t = k / n;
    if (pointBlocked(g.map, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, false)) return false;
  }
  return true;
}

function hasShield(g: Game): boolean {
  const it = g.ps.equipment.offhand;
  const b = it ? equipBase(it) : null;
  return !!b && b.kind === 'offhand' && (b.otype === 'buckler' || b.otype === 'shield' || b.otype === 'tower');
}

function weaponReach(g: Game): number {
  const it = g.ps.equipment.mainhand;
  const b = it ? equipBase(it) : null;
  return b && b.kind === 'weapon' && b.tags.includes('melee') ? b.reach : 24;
}

function boltProjectile(g: Game, p: Actor, ang: number, el: Element, mult: number, sprite: string, color: number, extra: Partial<Parameters<typeof spawnProjectile>[2]> = {}) {
  const h = spellHit(g, p, el, mult);
  return spawnProjectile(g, p, {
    x: p.x + Math.cos(ang) * 8, y: p.y - 8 + Math.sin(ang) * 8, vx: Math.cos(ang) * 240, vy: Math.sin(ang) * 240, hit: h, sprite, color,
    radius: 4, life: 1.2, light: 1.6, ...extra,
  });
}

function execute(g: Game, p: Actor, def: TalentDef, rank: number, aim: number): boolean {
  const L = p.level;
  switch (def.id) {
    // ---------------------------------------------------------------- BLADE
    case 'blade_whirl': {
      const spins = rank >= 2 ? 2 : 1;
      const reach = weaponReach(g) + 8;
      castAnim(p, 0.25 * spins + 0.1, aim);
      const act = p.action;
      for (let s = 0; s < spins; s++) {
        g.schedule(0.05 + s * 0.25, () => {
          // A stagger, stun or freeze ends the spin.
          if (p.dead || p.action !== act) return;
          const hitSet = new Set<number>();
          g.events.emit('swing', { actor: p, angle: aim + s * Math.PI, arc: Math.PI * 2, reach, dir: 1, dur: 0.22, thrust: false, heavy: true });
          g.meleeSweep(p, aim, Math.PI * 2, reach, 8, false, (o) => {
            if (hitSet.has(o.id)) return;
            hitSet.add(o.id);
            playerWeaponHit(g, p, o, { ...WEAPON_PATTERNS.sword[0], dmg: 1.3, knock: 120, poise: 18 }, 0, Math.atan2(o.y - p.y, o.x - p.x));
            if (rank >= 3) applyStatus(g, o, 'bleeding', { power: 2 + L * 0.8, source: p });
          });
          g.events.emit('sound', { id: 'swing_heavy', x: p.x, y: p.y });
        });
      }
      return true;
    }
    case 'blade_lunge': {
      const len = 72;
      const dx = Math.cos(aim), dy = Math.sin(aim);
      p.invuln = 0.3;
      p.action = { kind: 'dodge', t: 0, dur: 0.22, dirX: dx, dirY: dy, moveMult: 0, lockFacing: true, hit: new Set(), data: { dist: len / 1.25, perfect: true } };
      const sx = p.x, sy = p.y;
      const act = p.action;
      g.schedule(0.2, () => {
        if (p.dead || p.action !== act) return;
        let killed = false;
        for (const o of g.actorsNear((sx + p.x) / 2, (sy + p.y) / 2, len)) {
          if (o.dead || !g.hostile(p, o)) continue;
          // Distance from the dash segment.
          const t = Math.max(0, Math.min(1, ((o.x - sx) * dx + (o.y - sy) * dy) / len));
          const px = sx + dx * len * t, py = sy + dy * len * t;
          if (dist(o.x, o.y, px, py) > 16 + o.radius) continue;
          playerWeaponHit(g, p, o, { ...WEAPON_PATTERNS.sword[2], dmg: 1.2 }, 0, aim);
          if (rank >= 3) applyStatus(g, o, 'bleeding', { power: 2 + L, source: p });
          if (o.dead) killed = true;
        }
        if (killed && rank >= 2) p.cooldowns.set('blade_lunge', 0.3);
      });
      g.events.emit('swing', { actor: p, angle: aim, arc: 0.3, reach: len, dir: 1, dur: 0.2, thrust: true, heavy: true });
      g.events.emit('sound', { id: 'dash', x: p.x, y: p.y });
      return true;
    }
    case 'blade_flurry': {
      const n = rank >= 2 ? 7 : 5;
      const reach = weaponReach(g) + 4;
      castAnim(p, n * 0.09 + 0.15, aim);
      p.action!.moveMult = 0.25;
      const act = p.action;
      for (let k = 0; k < n; k++) {
        g.schedule(k * 0.09, () => {
          if (p.dead || p.action !== act) return;
          const last = k === n - 1;
          const a2 = aim + (k % 2 ? 0.35 : -0.35);
          g.events.emit('swing', { actor: p, angle: a2, arc: 1.2, reach, dir: k % 2 ? -1 : 1, dur: 0.08, thrust: false, heavy: last });
          const hitSet = new Set<number>();
          g.meleeSweep(p, a2, 1.4, reach, 8, false, (o) => {
            if (hitSet.has(o.id)) return;
            hitSet.add(o.id);
            if (last && rank >= 3) applyStatus(g, p, 'riposte', { source: p });
            playerWeaponHit(g, p, o, { ...WEAPON_PATTERNS.dagger[0], dmg: 0.6, knock: 30, poise: 6 }, 0, aim);
          });
        });
      }
      return true;
    }
    case 'blade_execute': {
      const t = targetAtCursor(g, p, 220);
      if (!t) { g.notifyOnce('notarget', 'No target under your cursor.'); return false; }
      t.data.execMark = g.simTime + 5;
      g.events.emit('explosion', { x: t.x, y: t.y - 12, radius: 10, element: 'blood' });
      g.events.emit('log', { text: `${t.name} is marked for death.`, kind: 'combat' });
      return true;
    }
    // ---------------------------------------------------------------- BULWARK
    case 'bul_bash': {
      const shield = hasShield(g);
      castAnim(p, 0.3, aim);
      g.meleeSweep(p, aim, 1.7, 28, 10, false, (o) => {
        playerWeaponHit(g, p, o, { ...WEAPON_PATTERNS.mace[0], dmg: shield ? 0.8 : 0.5, knock: rank >= 3 ? 320 : 180, poise: rank >= 3 ? 120 : 40 }, 0, aim);
        applyStatus(g, o, 'stunned', { dur: (rank >= 2 ? 1.8 : 1.2) * (shield ? 1 : 0.5), source: p });
        if (rank >= 3 && CREATURE_BY_ID[o.defId]?.guard && !o.dead) breakGuard(g, o, p);
      });
      g.events.emit('swing', { actor: p, angle: aim, arc: 0.4, reach: 26, dir: 1, dur: 0.15, thrust: true, heavy: true });
      g.events.emit('sound', { id: 'bash', x: p.x, y: p.y });
      return true;
    }
    case 'bul_cry': {
      castAnim(p, 0.35, aim);
      applyStatus(g, p, 'fortified', { source: p, dur: 6 });
      if (rank >= 2) applyStatus(g, p, 'regen', { power: (p.maxHp * 0.15) / 6, dur: 6, source: p });
      for (const o of g.actorsNear(p.x, p.y, 140)) {
        if (o.dead || !g.hostile(p, o)) continue;
        o.targetId = p.id;
        o.data.provoked = true;
      }
      g.events.emit('explosion', { x: p.x, y: p.y - 6, radius: 50, element: 'radiance' });
      g.events.emit('sound', { id: 'warcry', x: p.x, y: p.y });
      return true;
    }
    case 'bul_quake': {
      castAnim(p, 0.4, aim);
      const it = g.ps.equipment.mainhand;
      const ws = it ? weaponStats(it) : null;
      const mult = rank >= 2 ? 2.2 : 1.6;
      for (let k = 1; k <= 5; k++) {
        const x = p.x + Math.cos(aim) * k * 16, y = p.y + Math.sin(aim) * k * 16;
        const r = rollDamage(g, p, { baseMin: ws?.dmgMin ?? 3, baseMax: ws?.dmgMax ?? 6, element: 'physical', mult: mult * 0.6, kind: 'melee', addFlat: true, critBonus: 0 });
        spawnArea(g, {
          x, y, radius: 14 + k * 2, delay: 0.15 + k * 0.05, ownerId: p.id, visual: 'slam',
          hit: { dmg: r.dmg, kind: 'melee', crit: r.crit, knock: 160, poise: 50, canBlock: true, attackerLevel: L, statuses: rank >= 3 ? [{ id: 'slowed', chance: 1 }] : undefined },
        });
      }
      g.schedule(0.15, () => g.events.emit('shake', { amount: 4 }));
      return true;
    }
    case 'bul_bastion':
      applyStatus(g, p, 'bastion', { source: p });
      g.events.emit('explosion', { x: p.x, y: p.y - 8, radius: 20, element: 'radiance' });
      g.events.emit('sound', { id: 'bastion', x: p.x, y: p.y });
      return true;
    // ---------------------------------------------------------------- HUNT
    case 'hunt_volley': {
      const it = g.ps.equipment.mainhand;
      const b = it ? equipBase(it) : null;
      const ranged = !!b && b.kind === 'weapon' && (b.wclass === 'bow' || b.wclass === 'longbow' || b.wclass === 'crossbow');
      const n = rank >= 2 ? 7 : 5;
      const ws = it ? weaponStats(it) : null;
      castAnim(p, 0.25, aim);
      for (let k = 0; k < n; k++) {
        const a2 = aim + (k - (n - 1) / 2) * 0.12;
        const r = rollDamage(g, p, { baseMin: ranged ? ws?.dmgMin ?? 3 : 2 + L, baseMax: ranged ? ws?.dmgMax ?? 6 : 4 + L * 1.5, element: 'physical', mult: 0.6, kind: 'ranged', addFlat: ranged, critBonus: 4 });
        spawnProjectile(g, p, {
          x: p.x + Math.cos(a2) * 8, y: p.y - 8 + Math.sin(a2) * 8, vx: Math.cos(a2) * 360, vy: Math.sin(a2) * 360,
          hit: { dmg: r.dmg, kind: 'ranged', crit: r.crit, knock: 60, poise: 8, canBlock: true, attackerLevel: L },
          sprite: ranged ? 'arrow' : 'knife', radius: 3, life: 0.8, pierce: rank >= 3 ? 1 : 0,
        });
      }
      g.events.emit('sound', { id: 'bow', x: p.x, y: p.y });
      return true;
    }
    case 'hunt_trap': {
      const [tx, ty] = cursorPoint(g, p, 120);
      if (!passable(g.map, tx, ty)) return false;
      const traps = g.areas.filter((a) => a.ownerId === p.id && a.visual === 'roots' && a.dur > 20);
      if (traps.length >= 3) traps[0].dead = true;
      const ar = spawnArea(g, { x: tx, y: ty, radius: 12, delay: 0.3, dur: 40, tick: 0.1, ownerId: p.id, visual: 'roots', hit: null });
      ar.onHit = (gg, a) => {
        if (ar.dead) return;
        ar.dead = true;
        applyStatus(gg, a, 'webbed', { dur: rank >= 2 ? 4 : 2.5, source: p });
        applyStatus(gg, a, 'bleeding', { power: 2 + L, source: p });
        dealHit(gg, p, a, { dmg: { physical: 4 + L * 1.5 }, kind: 'ranged', crit: false, canBlock: false, knock: 0 });
        gg.events.emit('explosion', { x: a.x, y: a.y, radius: 10, element: 'physical' });
        if (rank >= 2) spawnArea(gg, { x: a.x, y: a.y, radius: 30, delay: 0, dur: 5, tick: 0.5, ownerId: p.id, visual: 'roots', hit: { dmg: { physical: 2 + L * 0.5 }, kind: 'dot', crit: false, canBlock: false, quiet: true, statuses: [{ id: 'slowed', chance: 1 }] } });
      };
      g.events.emit('sound', { id: 'throw', x: p.x, y: p.y });
      return true;
    }
    case 'hunt_mark': {
      const t = targetAtCursor(g, p, 320);
      if (!t) { g.notifyOnce('notarget', 'No target under your cursor.'); return false; }
      applyStatus(g, t, 'marked', { dur: 8, source: p });
      t.data.huntMark = g.simTime + 8;
      return true;
    }
    case 'hunt_rain': {
      const [tx, ty] = cursorPoint(g, p, 220);
      const it = g.ps.equipment.mainhand;
      const ws = it ? weaponStats(it) : null;
      const r = rollDamage(g, p, { baseMin: ws?.dmgMin ?? 4, baseMax: ws?.dmgMax ?? 8, element: 'physical', mult: 0.35, kind: 'ranged', addFlat: true, critBonus: 0 });
      spawnArea(g, { x: tx, y: ty, radius: 46, delay: 0.4, dur: 3, tick: 0.25, ownerId: p.id, visual: 'storm', hit: { dmg: r.dmg, kind: 'ranged', crit: false, knock: 20, poise: 4, canBlock: true, attackerLevel: L } });
      for (let k = 0; k < 12; k++) g.schedule(0.4 + k * 0.25, () => g.events.emit('explosion', { x: tx + (g.rng.next() - 0.5) * 70, y: ty + (g.rng.next() - 0.5) * 50, radius: 4, element: 'physical' }));
      castAnim(p, 0.3, aim);
      return true;
    }
    // ---------------------------------------------------------------- PYRE
    case 'pyre_bolt': {
      castAnim(p, 0.18, aim);
      const pr = boltProjectile(g, p, aim, 'fire', 0.75, 'fire', 0xff7a30, { aoe: rank >= 3 ? 26 : 0 });
      pr.hit.statuses = [{ id: 'burning', chance: 0.6 }];
      if (rank >= 2) {
        pr.onHitFn = (gg, t) => {
          for (let k = 0; k < 3; k++) {
            const a2 = gg.rng.next() * Math.PI * 2;
            spawnProjectile(gg, p, { x: t.x, y: t.y - 8, vx: Math.cos(a2) * 160, vy: Math.sin(a2) * 160, hit: spellHit(gg, p, 'fire', 0.3), sprite: 'fire', color: 0xff9a40, radius: 3, life: 0.5, light: 1, hitIds: new Set([t.id]) });
          }
        };
      }
      consumeStatic(g, p);
      g.events.emit('sound', { id: 'cast_fire', x: p.x, y: p.y });
      return true;
    }
    case 'pyre_nova': {
      castAnim(p, 0.3, aim);
      spawnArea(g, { x: p.x, y: p.y, radius: 56, delay: 0.05, ownerId: p.id, visual: 'fire', hit: spellHit(g, p, 'fire', 1.25, { knock: rank >= 2 ? 200 : 80, statuses: [{ id: 'burning', chance: 0.9 }] }), light: { radius: 5, color: 0xff8030 } });
      g.events.emit('explosion', { x: p.x, y: p.y, radius: 56, element: 'fire' });
      g.igniteGround(p.x, p.y, 50);
      if (rank >= 2) for (let k = 0; k < 10; k++) { const a2 = (k / 10) * Math.PI * 2; g.addSurface(p.x + Math.cos(a2) * 40, p.y + Math.sin(a2) * 30, 'fire', 5, p); }
      consumeStatic(g, p);
      return true;
    }
    case 'pyre_brand':
      applyStatus(g, p, 'sunbrand', { source: p });
      p.data.sunbrandRank = rank;
      g.events.emit('explosion', { x: p.x, y: p.y - 8, radius: 16, element: 'radiance' });
      return true;
    case 'pyre_pillar': {
      const [tx, ty] = cursorPoint(g, p, 240);
      castAnim(p, 0.45, aim);
      spawnArea(g, { x: tx, y: ty, radius: 40, delay: 0.6, ownerId: p.id, visual: 'radiance', hit: spellHit(g, p, 'radiance', 2.6, { knock: 120, poise: 60 }), light: { radius: 7, color: 0xfff0c0 } });
      spawnArea(g, { x: tx, y: ty, radius: 40, delay: 0.6, dur: 8, tick: 0, ownerId: p.id, visual: 'none', hit: null, light: { radius: 7, color: 0xffe0a0 } });
      g.schedule(0.6, () => { g.events.emit('flash', { color: 0xfff0d0, alpha: 0.35 }); g.events.emit('explosion', { x: tx, y: ty, radius: 40, element: 'radiance' }); g.events.emit('shake', { amount: 3 }); });
      consumeStatic(g, p);
      return true;
    }
    // ---------------------------------------------------------------- RIME
    case 'rime_shard': {
      castAnim(p, 0.2, aim);
      const n = rank >= 2 ? 5 : 3;
      for (let k = 0; k < n; k++) {
        const a2 = aim + (k - (n - 1) / 2) * 0.18;
        const pr = boltProjectile(g, p, a2, 'frost', 0.55, 'frost', 0x9fd8ff, { light: 1.1, life: 0.9 });
        pr.hit.statuses = [{ id: 'chilled', chance: 0.8 }];
        if (rank >= 3) pr.onHitFn = (gg, t) => { if (t.hasStatus('frozen')) dealHit(gg, p, t, spellHit(gg, p, 'frost', 0.6)); };
      }
      consumeStatic(g, p);
      return true;
    }
    case 'rime_nova': {
      castAnim(p, 0.3, aim);
      spawnArea(g, { x: p.x, y: p.y, radius: 58, delay: 0.05, ownerId: p.id, visual: 'frost', hit: spellHit(g, p, 'frost', 0.9, { statuses: [{ id: 'chilled', chance: 1 }, { id: 'chilled', chance: 1 }, { id: 'chilled', chance: 1 }] }),
        onHit: (gg, a) => { if (rank >= 2 && (a.hasStatus('wet') || a.hasStatus('chilled'))) applyStatus(gg, a, 'frozen', { source: p }); } });
      g.events.emit('explosion', { x: p.x, y: p.y, radius: 58, element: 'frost' });
      for (let k = 0; k < 12; k++) g.addSurface(p.x + (g.rng.next() - 0.5) * 100, p.y + (g.rng.next() - 0.5) * 70, 'ice', 6, p);
      consumeStatic(g, p);
      return true;
    }
    case 'rime_wall': {
      const [cx, cy] = cursorPoint(g, p, 140);
      const perp = aim + Math.PI / 2;
      const placed: [number, number][] = [];
      const map = g.map;
      g.map.recording = false;
      for (let k = -3; k <= 3; k++) {
        const tx = Math.floor((cx + Math.cos(perp) * k * 14) / TILE), ty = Math.floor((cy + Math.sin(perp) * k * 14) / TILE);
        if (!g.map.inBounds(tx, ty) || g.map.wallAt(tx, ty) || g.map.objAt(tx, ty)) continue;
        if (Math.floor(p.x / TILE) === tx && Math.floor(p.y / TILE) === ty) continue;
        if (g.actors.some((a) => !a.dead && Math.floor(a.x / TILE) === tx && Math.floor(a.y / TILE) === ty)) continue;
        g.map.setWall(tx, ty, W.Ice);
        placed.push([tx, ty]);
      }
      g.map.recording = true;
      if (!placed.length) return false;
      g.schedule(8, () => {
        // The wall melts on the map it was raised on, even if the player has since left it.
        const rec = map.recording;
        map.recording = false;
        for (const [tx, ty] of placed) if (map.wallAt(tx, ty) === W.Ice) map.setWall(tx, ty, 0);
        map.recording = rec;
      });
      castAnim(p, 0.3, aim);
      g.events.emit('explosion', { x: cx, y: cy, radius: 30, element: 'frost' });
      return true;
    }
    case 'rime_tomb': {
      const t = targetAtCursor(g, p, 220);
      if (!t) { g.notifyOnce('notarget', 'No target under your cursor.'); return false; }
      castAnim(p, 0.3, aim);
      if (t.rank === 'boss') applyStatus(g, t, 'chilled', { source: p, stacks: 3 });
      else { t.action = null; applyStatus(g, t, 'entombed', { dur: 3, source: p }); }
      g.schedule(3, () => {
        if (t.dead) return;
        dealHit(g, p, t, spellHit(g, p, 'frost', 2.6, { poise: 40 }));
        g.events.emit('explosion', { x: t.x, y: t.y - 8, radius: 26, element: 'frost' });
      });
      return true;
    }
    // ---------------------------------------------------------------- TEMPEST
    case 'storm_spark': {
      castAnim(p, 0.18, aim);
      const n = 2 + rank;
      for (let k = 0; k < n; k++) {
        const a2 = aim + (g.rng.next() - 0.5) * 0.9;
        const tgt = g.nearestHostile(p, g.aimX, g.aimY, 140);
        const pr = boltProjectile(g, p, a2, 'storm', 0.45, 'storm', 0xc0b8ff, { homing: 7, targetId: tgt?.id ?? 0, life: 1.4, light: 1 });
        pr.vx *= 0.8 + g.rng.next() * 0.4;
        pr.vy *= 0.8 + g.rng.next() * 0.4;
        if (rank >= 3) pr.hit.statuses = [{ id: 'shocked', chance: 0.6 }];
      }
      consumeStatic(g, p);
      return true;
    }
    case 'storm_chain': {
      let t = targetAtCursor(g, p, 220) ?? g.nearestHostile(p, g.aimX, g.aimY, 80);
      if (!t) { g.notifyOnce('notarget', 'No target.'); return false; }
      castAnim(p, 0.25, aim);
      const jumps = rank >= 3 ? 8 : rank >= 2 ? 6 : 4;
      const hit = new Set<number>();
      let fromX = p.x, fromY = p.y - 8;
      let mult = 1.1;
      for (let k = 0; k <= jumps && t; k++) {
        hit.add(t.id);
        const h = spellHit(g, p, 'storm', mult, { statuses: [{ id: 'shocked', chance: 0.5 }], tags: rank >= 3 ? ['wetbonus'] : [] });
        if (rank >= 3 && t.hasStatus('wet')) for (const key in h.dmg) (h.dmg as Record<string, number>)[key] *= 1.33;
        dealHit(g, p, t, h);
        g.events.emit('explosion', { x: t.x, y: t.y - 8, radius: 8, element: 'storm' });
        g.lightningArc(fromX, fromY, t.x, t.y - 8);
        fromX = t.x; fromY = t.y - 8;
        mult *= 0.85;
        t = g.nearestHostile(p, t.x, t.y, 90, hit);
      }
      g.events.emit('sound', { id: 'cast_storm', x: p.x, y: p.y });
      consumeStatic(g, p);
      return true;
    }
    case 'storm_step': {
      const [tx, ty] = cursorPoint(g, p, 120);
      if (!passable(g.map, tx, ty) || !clearPath(g, p.x, p.y, tx, ty)) { g.notifyOnce('noblink', 'Cannot step there.'); return false; }
      const ox = p.x, oy = p.y;
      spawnArea(g, { x: ox, y: oy, radius: 30, delay: 0, ownerId: p.id, visual: 'storm', hit: spellHit(g, p, 'storm', 0.8, { statuses: [{ id: 'shocked', chance: 0.8 }] }) });
      p.x = tx; p.y = ty;
      p.invuln = 0.2;
      spawnArea(g, { x: tx, y: ty, radius: 30, delay: 0.05, ownerId: p.id, visual: 'storm', hit: spellHit(g, p, 'storm', 0.8, { statuses: [{ id: 'shocked', chance: 0.8 }] }) });
      g.lightningArc(ox, oy - 8, tx, ty - 8);
      g.events.emit('explosion', { x: ox, y: oy, radius: 18, element: 'storm' });
      g.events.emit('explosion', { x: tx, y: ty, radius: 18, element: 'storm' });
      g.events.emit('sound', { id: 'thunder', x: tx, y: ty });
      return true;
    }
    case 'storm_call':
      applyStatus(g, p, 'stormcall', { source: p });
      g.events.emit('flash', { color: 0xc0c8ff, alpha: 0.2 });
      return true;
    // ---------------------------------------------------------------- GLOAM
    case 'gloam_drain': {
      castAnim(p, 0.18, aim);
      const pr = boltProjectile(g, p, aim, 'gloam', 0.9, 'gloam', 0xb050e0);
      const heal = rank >= 2 ? 0.45 : 0.3;
      pr.onHitFn = (gg, t, dealt) => {
        gg.heal(p, dealt * heal, true);
        if (rank >= 3) applyStatus(gg, t, 'withered', { source: p });
      };
      consumeStatic(g, p);
      return true;
    }
    case 'gloam_veil':
      applyStatus(g, p, 'veiled', { dur: rank >= 2 ? 10 : 6, source: p });
      // Enemies not right beside you lose you in the shadow (and can be ambushed again).
      loseTrack(g, p, 40);
      if (rank >= 2) applyStatus(g, p, 'hasted', { dur: 4, source: p });
      p.data.veilCrit = true;
      g.events.emit('explosion', { x: p.x, y: p.y - 8, radius: 14, element: 'gloam' });
      return true;
    case 'gloam_shades': {
      const n = rank >= 2 ? 3 : 2;
      for (let k = 0; k < n; k++) {
        const a2 = (k / n) * Math.PI * 2;
        const s = g.spawnCreature('shade', p.x + Math.cos(a2) * 18, p.y + Math.sin(a2) * 18, p.level, { ownerId: p.id, lifetime: 15, faction: 'player' });
        s.data.noLoot = true;
        s.data.xp = 0;
        s.name = 'Bound Shade';
      }
      g.events.emit('explosion', { x: p.x, y: p.y, radius: 26, element: 'gloam' });
      return true;
    }
    case 'gloam_eclipse': {
      const [tx, ty] = cursorPoint(g, p, 200);
      castAnim(p, 0.35, aim);
      spawnArea(g, {
        x: tx, y: ty, radius: 60, delay: 0.2, dur: 6, tick: 0.5, ownerId: p.id, visual: 'gloam',
        hit: { dmg: { gloam: spellBase(p) * 0.3 * (1 + p.stats.dmg_gloam / 100 + p.stats.spellPct / 100) }, kind: 'dot', crit: false, canBlock: false, quiet: true, statuses: [{ id: 'withered', chance: 0.5 }] },
        onHit: (gg, a) => { if (!a.hasStatus('feared') && a.rank !== 'boss') applyStatus(gg, a, 'feared', { dur: 2, source: p }); applyStatus(gg, a, 'slowed', { dur: 1, source: p }); },
      });
      g.ps.dread = Math.min(100, g.ps.dread + 10);
      return true;
    }
    // ---------------------------------------------------------------- THORN
    case 'thorn_spray': {
      castAnim(p, 0.2, aim);
      const n = rank >= 2 ? 7 : 5;
      for (let k = 0; k < n; k++) {
        const a2 = aim + (k - (n - 1) / 2) * 0.13;
        const r = spellRoll(g, p, 'venom', 0.4);
        (r.dmg as Record<string, number>).physical = spellBase(p) * 0.2;
        spawnProjectile(g, p, {
          x: p.x + Math.cos(a2) * 8, y: p.y - 8 + Math.sin(a2) * 8, vx: Math.cos(a2) * 280, vy: Math.sin(a2) * 280,
          hit: { dmg: r.dmg, kind: 'spell', crit: r.crit, knock: 30, poise: 4, canBlock: true, statuses: [{ id: 'bleeding', chance: 0.3 }, { id: 'poisoned', chance: 0.5 }], attackerLevel: L },
          sprite: 'thorn', radius: 3, life: 0.6, pierce: rank >= 3 ? 1 : 0,
        });
      }
      consumeStatic(g, p);
      return true;
    }
    case 'thorn_roots': {
      const [tx, ty] = cursorPoint(g, p, 200);
      castAnim(p, 0.3, aim);
      spawnArea(g, {
        x: tx, y: ty, radius: rank >= 2 ? 46 : 34, delay: 0.25, dur: rank >= 2 ? 4 : 2.5, tick: 0.5, ownerId: p.id, visual: 'roots',
        hit: { dmg: { venom: spellBase(p) * 0.25 * (1 + p.stats.dmg_venom / 100) }, kind: 'dot', crit: false, canBlock: false, quiet: true, statuses: [{ id: 'poisoned', chance: 0.6, power: 1 + L * 0.5 }] },
        onHit: (gg, a) => applyStatus(gg, a, 'webbed', { dur: 1, source: p }),
      });
      return true;
    }
    case 'thorn_regrowth':
      applyStatus(g, p, 'regen', { power: (p.maxHp * (rank >= 2 ? 0.45 : 0.3)) / 6, dur: 6, source: p });
      g.removeStatusFrom(p, 'poisoned');
      g.events.emit('explosion', { x: p.x, y: p.y - 8, radius: 20, element: 'venom' });
      return true;
    case 'thorn_hide':
      applyStatus(g, p, 'thornhide', { source: p });
      g.events.emit('explosion', { x: p.x, y: p.y - 8, radius: 22, element: 'venom' });
      return true;
  }
  return false;
}
