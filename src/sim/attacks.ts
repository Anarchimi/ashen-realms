import { angleDiff, dist } from '../core/math';
import { AttackStep } from '../data/attacks';
import { CreatureAttack } from '../data/creatures';
import { OBJ_BY_ID, W } from '../world/defs';
import { TILE } from '../world/tilemap';
import type { Actor } from './actor';
import type { Game } from './game';
import { Hit, dealHit, rollDamage } from './combat';
import { attackerFxMult, fx, hasFx } from './effects';
import { equipBase, lanternStats, weaponStats } from './items';
import { Projectile, spawnProjectile } from './projectiles';
import { spawnArea } from './areas';
import { creatureHit } from './ai';
import { DamageMap, Element } from './types';

/** Melee sweep: arc (or thrust box) hit test against hostile actors. */
export function meleeSweep(g: Game, a: Actor, center: number, arc: number, reach: number, width: number, thrust: boolean, onHit: (t: Actor) => void): void {
  const cos = Math.cos(center), sin = Math.sin(center);
  for (const t of g.actorsNear(a.x, a.y, reach + 24)) {
    if (t === a || t.dead || t.hidden || !g.hostile(a, t)) continue;
    const dx = t.x - a.x, dy = t.y - a.y;
    const d = Math.hypot(dx, dy);
    if (thrust) {
      const along = dx * cos + dy * sin;
      const perp = Math.abs(-dx * sin + dy * cos);
      if (along < -6 || along > reach + t.radius || perp > width + t.radius) continue;
    } else {
      if (d > reach + t.radius) continue;
      if (d > 6 && Math.abs(angleDiff(center, Math.atan2(dy, dx))) > arc / 2 + Math.atan2(t.radius, d)) continue;
    }
    if (d > 18 && !g.losPx(a.x, a.y - 6, t.x, t.y - 6)) continue;
    onHit(t);
  }
}

/** Break crates, barrels, urns and cracked walls caught in a swing. */
export function breakObjectsInArc(g: Game, a: Actor, center: number, arc: number, reach: number, hit: Set<number>): void {
  const map = g.map;
  const tx0 = Math.floor((a.x - reach) / TILE), tx1 = Math.floor((a.x + reach) / TILE);
  const ty0 = Math.floor((a.y - reach) / TILE), ty1 = Math.floor((a.y + reach) / TILE);
  for (let ty = ty0; ty <= ty1; ty++) {
    for (let tx = tx0; tx <= tx1; tx++) {
      if (!map.inBounds(tx, ty)) continue;
      const i = ty * map.w + tx;
      const key = -1000000 - i;
      if (hit.has(key)) continue;
      const cx = tx * TILE + 8, cy = ty * TILE + 10;
      const d = dist(a.x, a.y, cx, cy);
      if (d > reach + 8) continue;
      if (d > 8 && Math.abs(angleDiff(center, Math.atan2(cy - a.y, cx - a.x))) > arc / 2 + 0.4) continue;
      const o = map.obj[i];
      if (o && OBJ_BY_ID[o].interact === 'break') {
        hit.add(key);
        g.breakObject(tx, ty);
      } else if (map.wall[i] === W.Cracked) {
        hit.add(key);
        g.crackWall(tx, ty);
      }
    }
  }
}

// ------------------------------------------------------------------ player projectiles

const CONFLUX: Element[] = ['fire', 'frost', 'storm'];

/**
 * Arrows, crossbow bolts and staff/wand bolts. `extra` multiplies the damage
 * (Hunter's Patience). Several Powers change what a shot does here.
 */
export function firePlayerProjectile(g: Game, p: Actor, angle: number, power: number, kind: 'arrow' | 'bolt' | 'spell', extra = 1): void {
  const it = g.ps.equipment.mainhand;
  const wb = it ? equipBase(it) : null;
  const ws = it ? weaponStats(it) : null;
  const weapon = wb && wb.kind === 'weapon' ? wb : null;
  let element: Element = weapon?.element ?? 'physical';
  const splinter = hasFx(p, 'splinter');
  if (kind === 'spell' && splinter) element = 'radiance';
  // Conflux (a staff Power): bolts cycle through fire, frost and storm.
  const conflux = kind === 'spell' && weapon?.wclass === 'staff' && hasFx(p, 'p_conflux');
  if (conflux) {
    p.data.confluxN = ((p.data.confluxN ?? -1) + 1) % 3;
    element = CONFLUX[p.data.confluxN];
  }
  let n = 1 + Math.round(p.stats.extraProj);
  // Splitting Draw (a bow Power): a full draw looses three arrows.
  const split = kind === 'arrow' && power >= 1 ? fx(p, 'p_splitdraw') : null;
  if (split) n += 2;
  const spread = split ? 0.18 : 0.14;
  const baseSpeed = kind === 'arrow' ? 300 + power * 160 : kind === 'bolt' ? 420 : 230;
  const speed = baseSpeed * (1 + p.stats.projSpeedPct / 100);
  const ricochet = fx(p, 'ricochet')?.[0] ?? 0;
  const kite = p.hasStatus('kite') && kind !== 'spell';
  if (kite) g.removeStatusFrom(p, 'kite');
  const staticCharge = kind === 'spell' && p.hasStatus('static');
  if (staticCharge) g.removeStatusFrom(p, 'static');
  const steady = fx(p, 'steadydraw');
  // Shadowstep: the shot after a perfect dodge. Repeater: the bolt after a kill.
  const shadow = (p.data.shadowT ?? 0) > g.simTime;
  if (shadow) { extra *= 1 + (p.data.shadowV ?? 0) / 100; p.data.shadowT = 0; }
  if (kind === 'bolt' && p.data.repeaterBonus) { extra *= 1 + p.data.repeaterBonus / 100; p.data.repeaterBonus = 0; }
  const each = split ? split[0] / 100 : n > 1 ? 0.8 : 1;
  for (let k = 0; k < n; k++) {
    const off = n > 1 ? (k - (n - 1) / 2) * spread : 0;
    const ang = angle + off;
    const roll = rollDamage(g, p, {
      baseMin: ws?.dmgMin ?? 2, baseMax: ws?.dmgMax ?? 4, element,
      // A full draw hits for 1.2x. (Pass 3 tried 1.4x when early archers looked weak; that was the
      // scripted player shooting a boss's adds instead of the boss, and 1.4x let archers outpace swords twofold.)
      mult: (kind === 'arrow' ? 0.35 + power * 0.85 : 1) * each * extra * attackerFxMult(g, p, kind === 'spell' ? 'spell' : 'ranged') * (kite ? 1.5 : 1) * (staticCharge ? 1.5 : 1),
      kind: kind === 'spell' ? 'spell' : 'ranged', addFlat: kind !== 'spell', critBonus: (ws?.crit ?? 4) + (kind === 'arrow' && power >= 1 ? 8 : 0), forceCrit: shadow,
    });
    const tags: string[] = [];
    if (kind === 'arrow' && power >= 1) tags.push('fulldraw');
    if (kind === 'arrow' && power >= 1 && hasFx(p, 'deadeye')) tags.push('deadeye');
    if (conflux) tags.push('conflux');
    const hit: Hit = {
      dmg: roll.dmg, kind: kind === 'spell' ? 'spell' : 'ranged', crit: roll.crit, knock: kind === 'bolt' ? 160 : 70, poise: kind === 'bolt' ? 22 : 10,
      canBlock: true, tags, armorPen: p.stats.armorPen / 100 + (kind === 'bolt' ? 0.25 : 0), resPen: p.stats.resPen, attackerLevel: p.level,
    };
    const sprite = kind === 'spell' ? (element === 'physical' ? 'arcane' : element) : kind === 'bolt' ? 'bolt' : 'arrow';
    const color = { fire: 0xff7a30, frost: 0x9fd8ff, storm: 0xb0a0ff, venom: 0x9ad040, radiance: 0xffe080, gloam: 0xb050e0, physical: 0xd0c8ff }[element];
    const pr = spawnProjectile(g, p, {
      x: p.x + Math.cos(ang) * 8, y: p.y - 8 + Math.sin(ang) * 8, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed, hit, sprite,
      radius: kind === 'spell' ? 4 : 3, life: (weapon?.reach ?? 220) / speed + 0.15, color, light: kind === 'spell' ? 1.6 : 0,
      pierce: kind === 'bolt' ? (hasFx(p, 'gallowglass') ? 99 : 1) : splinter ? 3 : kind === 'arrow' && power >= 1 && steady && steady[0] >= 3 ? 2 : 0, ricochet, z: 10,
      pierceGrowth: hasFx(p, 'gallowglass') && kind === 'bolt' ? 0.25 : undefined,
    });
    if (kind === 'spell' && element !== 'physical') pr.aoe = 0;
  }
  // Twinned Bolts (a staff or wand Power): every third bolt has a seeking twin.
  const twin = kind === 'spell' ? fx(p, 'p_twinbolt') : null;
  if (twin) {
    p.data.twinN = (p.data.twinN ?? 0) + 1;
    if (p.data.twinN % 3 === 0) {
      const main = g.nearestHostile(p, g.aimX, g.aimY, 60);
      const other = g.nearestHostile(p, p.x, p.y, 220, main ? new Set([main.id]) : undefined);
      const ta = other ? Math.atan2(other.y - 7 - (p.y - 8), other.x - p.x) : angle + 0.35;
      const roll = rollDamage(g, p, { baseMin: ws?.dmgMin ?? 2, baseMax: ws?.dmgMax ?? 4, element, mult: twin[0] / 100 * attackerFxMult(g, p, 'spell'), kind: 'spell', addFlat: false, critBonus: ws?.crit ?? 4 });
      const color = { fire: 0xff7a30, frost: 0x9fd8ff, storm: 0xb0a0ff, venom: 0x9ad040, radiance: 0xffe080, gloam: 0xb050e0, physical: 0xd0c8ff }[element];
      spawnProjectile(g, p, {
        x: p.x + Math.cos(ta) * 8, y: p.y - 8 + Math.sin(ta) * 8, vx: Math.cos(ta) * speed, vy: Math.sin(ta) * speed, sprite: element === 'physical' ? 'arcane' : element,
        hit: { dmg: roll.dmg, kind: 'spell', crit: roll.crit, knock: 50, poise: 8, canBlock: true, tags: conflux ? ['conflux'] : [], resPen: p.stats.resPen, attackerLevel: p.level },
        radius: 4, life: (weapon?.reach ?? 220) / speed + 0.3, color, light: 1.2, homing: 5, targetId: other?.id ?? 0, z: 10,
      });
    }
  }
  g.events.emit('sound', { id: kind === 'spell' ? 'cast_' + element : kind === 'bolt' ? 'crossbow' : 'bow', x: p.x, y: p.y });
}

// ------------------------------------------------------------------ creature projectiles & areas

export function fireCreatureProjectile(g: Game, a: Actor, atk: CreatureAttack, x: number, y: number, angle: number, targetId: number): void {
  const p = atk.projectile!;
  const hit = creatureHit(a, atk, Math.cos(angle), Math.sin(angle), g.rng);
  const pr = spawnProjectile(g, a, {
    x, y, vx: Math.cos(angle) * p.speed, vy: Math.sin(angle) * p.speed, hit, sprite: p.sprite, radius: 3,
    life: (atk.range + 60) / p.speed, color: p.color ?? 0xffffff, light: p.light ?? 0, pierce: p.pierce ?? 0, homing: p.homing ?? 0,
    targetId, aoe: p.aoe ?? 0, onImpact: p.sprite === 'web' ? 'webbed' : undefined,
  });
  if (p.aoe) pr.aoeElement = atk.element ?? 'physical';
  g.events.emit('sound', { id: p.sprite === 'arrow' ? 'bow' : 'cast_' + (atk.element ?? 'physical'), x: a.x, y: a.y, vol: 0.6 });
}

export function spawnCreatureArea(g: Game, a: Actor, atk: CreatureAttack, cx: number, cy: number, windup: number, scale: number, follow = false) {
  const el = atk.element ?? 'physical';
  const visual = el === 'fire' ? 'fire' : el === 'frost' ? 'frost' : el === 'gloam' ? 'gloam' : el === 'venom' ? 'poison' : el === 'radiance' ? 'radiance' : el === 'storm' ? 'storm' : 'slam';
  const hit = creatureHit(a, atk, 0, 0, g.rng);
  return spawnArea(g, {
    x: cx, y: cy, radius: (atk.radius ?? 30) * Math.min(1.6, scale), delay: windup, ownerId: a.id, hit, visual, followId: follow ? a.id : undefined,
    hitsAll: false, bindAction: true,
  });
}

/**
 * Burst for bombs and AoE projectiles. `spare`: actors the projectile already
 * struck directly, so its burst does not hit them a second time.
 */
export function burstProjectile(g: Game, p: Projectile, owner: Actor | null, spare?: Set<number>): void {
  const el = (p.aoeElement ?? (Object.keys(p.hit.dmg)[0] ?? 'physical')) as Element;
  if (p.burst) {
    g.bombBurst(p.burst, p.x, p.y, owner);
    return;
  }
  explode(g, p.x, p.y, p.aoe, p.hit.dmg, owner, el, p.hit.statuses, spare);
}

export function explode(g: Game, x: number, y: number, r: number, dmg: DamageMap, owner: Actor | null, el: Element, statuses?: Hit['statuses'], spare?: Set<number>): void {
  spawnArea(g, {
    x, y, radius: r, delay: 0, ownerId: owner?.id ?? 0, visual: 'explosion',
    hit: { dmg, kind: 'spell', crit: false, knock: 140, poise: 20, canBlock: true, statuses, attackerLevel: owner?.level },
    hitsAll: !owner, hitIds: spare ? new Set(spare) : new Set(),
  });
  g.events.emit('explosion', { x, y, radius: r, element: el });
  g.events.emit('sound', { id: 'explode_' + el, x, y });
  if (el === 'fire') g.igniteGround(x, y, r);
}

export function lightningStrike(g: Game, x: number, y: number, owner: Actor | null, dmg: number): void {
  spawnArea(g, {
    x, y, radius: 18, delay: 0.12, ownerId: owner?.id ?? 0, visual: 'storm',
    hit: { dmg: { storm: dmg }, kind: 'spell', crit: false, knock: 60, poise: 15, canBlock: false, tags: ['proc'], statuses: [{ id: 'shocked', chance: 0.6 }], attackerLevel: owner?.level },
    light: { radius: 4, color: 0xc0c8ff },
  });
  g.events.emit('explosion', { x, y, radius: 18, element: 'storm' });
  g.events.emit('flash', { color: 0xd0d8ff, alpha: 0.15 });
  g.events.emit('sound', { id: 'thunder', x, y });
}

export function weaponBurst(g: Game, p: Actor, x: number, y: number, r: number, mult: number, step: AttackStep): void {
  const it = g.ps.equipment.mainhand;
  const ws = it ? weaponStats(it) : null;
  const roll = rollDamage(g, p, { baseMin: ws?.dmgMin ?? 2, baseMax: ws?.dmgMax ?? 4, element: 'physical', mult, kind: 'melee', addFlat: true, critBonus: 0 });
  spawnArea(g, {
    x, y, radius: r, delay: 0, ownerId: p.id, visual: 'slam',
    hit: { dmg: roll.dmg, kind: 'melee', crit: roll.crit, knock: step.knock, poise: step.poise * 0.6, canBlock: true, attackerLevel: p.level },
  });
  g.events.emit('explosion', { x, y, radius: r, element: 'physical' });
  g.events.emit('shake', { amount: 2.5 });
}

export function fissure(g: Game, p: Actor, aim: number, mult: number): void {
  const it = g.ps.equipment.mainhand;
  const ws = it ? weaponStats(it) : null;
  for (let k = 1; k <= 5; k++) {
    const x = p.x + Math.cos(aim) * k * 18, y = p.y + Math.sin(aim) * k * 18;
    const roll = rollDamage(g, p, { baseMin: ws?.dmgMin ?? 2, baseMax: ws?.dmgMax ?? 4, element: 'physical', mult: mult * 0.7, kind: 'melee', addFlat: true, critBonus: 0 });
    spawnArea(g, { x, y, radius: 14, delay: k * 0.06, ownerId: p.id, visual: 'slam', hit: { dmg: roll.dmg, kind: 'melee', crit: roll.crit, knock: 120, poise: 30, canBlock: true, attackerLevel: p.level } });
  }
  g.events.emit('shake', { amount: 3 });
}

export function fireTrail(g: Game, p: Actor, aim: number, reach: number): void {
  for (let k = 0; k < 3; k++) {
    const a = aim + (k - 1) * 0.5;
    const x = p.x + Math.cos(a) * reach * 0.8, y = p.y + Math.sin(a) * reach * 0.8;
    g.addSurface(x, y, 'fire', 4, p);
  }
}

export function radianceBurst(g: Game, p: Actor, x: number, y: number, mult: number): void {
  const dmg = (6 + p.level * 2) * mult * (1 + (p.stats.dmg_radiance + p.stats.dmgPct) / 100);
  spawnArea(g, {
    x, y, radius: 22, delay: 0, ownerId: p.id, visual: 'radiance',
    hit: { dmg: { radiance: dmg }, kind: 'spell', crit: false, knock: 60, poise: 10, canBlock: false, attackerLevel: p.level },
    light: { radius: 3, color: 0xffe0a0 },
  });
  g.events.emit('explosion', { x, y, radius: 22, element: 'radiance' });
}

export function poisonCloud(g: Game, x: number, y: number, owner: Actor | null, dps: number): void {
  spawnArea(g, {
    x, y, radius: 30, delay: 0, dur: 4, tick: 0.5, ownerId: owner?.id ?? 0, visual: 'poison',
    hit: { dmg: { venom: dps * 0.5 }, kind: 'dot', crit: false, canBlock: false, quiet: true, statuses: [{ id: 'poisoned', chance: 0.5, power: dps * 0.3 }] },
  });
}

// ------------------------------------------------------------------ lantern flare

export function flare(g: Game): boolean {
  const ps = g.ps, p = g.player;
  const lt = ps.equipment.lantern ? lanternStats(ps.equipment.lantern) : null;
  if (!lt) { g.events.emit('log', { text: 'You have no lantern.', kind: 'warn' }); return false; }
  if (ps.flareCd > 0) return false;
  const cost = 20;
  if (ps.fuel < cost && !hasFx(p, 'lastcandle')) { g.events.emit('log', { text: 'Not enough fuel to flare.', kind: 'warn' }); return false; }
  if (!hasFx(p, 'lastcandle')) ps.fuel -= cost;
  const warden = hasFx(p, 'wardenheart');
  ps.flareCd = 12 * (warden ? 0.5 : 1) * (hasFx(p, 'lamplighter') ? 0.5 : 1);
  const power = lt.flare * (1 + p.stats.flarePct / 100);
  const r = 5 * TILE * Math.min(1.8, 0.8 + power * 0.3);
  const dmg = (8 + p.level * 2.2) * power * (1 + (p.stats.dmg_radiance + p.stats.spellPct * 0.5) / 100);
  const vigil = fx(p, 'p_vigilflame');
  let healed = 0;
  spawnArea(g, {
    x: p.x, y: p.y, radius: r, delay: 0, ownerId: p.id, visual: 'radiance',
    hit: { dmg: { radiance: dmg }, kind: 'spell', crit: false, knock: 100, poise: 25, canBlock: false, attackerLevel: p.level },
    light: { radius: 9, color: 0xfff0c0 },
    onHit: (gg, a) => {
      if (a.family === 'gloam' || warden) gg.applyStatusTo(a, 'stunned', p, 1, a.family === 'gloam' ? 2 : 1.2);
      if (a.family === 'gloam' && a.tags.has('flee_light')) gg.applyStatusTo(a, 'feared', p, 1, 3);
      // Lanternheart at rank 2: the flare sets what it strikes alight.
      if ((fx(p, 'lanternheart')?.[0] ?? 0) >= 2 && gg.hostile(p, a)) gg.applyStatusTo(a, 'burning', p, Math.max(2, dmg * 0.2));
      // Vigil Flame (a lantern Power): each enemy struck heals you, up to five.
      if (vigil && healed < 5 && gg.hostile(p, a)) { healed++; gg.heal(p, p.maxHp * vigil[0] / 100, true); }
    },
  });
  // Reveal the hidden and open Auric seals.
  for (const a of g.actorsNear(p.x, p.y, r)) {
    if (a.hidden) { a.hidden = false; if (a.brain) a.brain.state = 'engage'; }
    if (a.alpha < 1 && !a.isPlayer) a.alpha = 1;
  }
  g.revealSeals(p.x, p.y, r);
  // Mimics caught in the light spring, stunned (sim/mimic.ts).
  if (g.onFlare) g.onFlare(p.x, p.y, r);
  g.recordDeed('flare', 1);
  g.events.emit('flare', { x: p.x, y: p.y, radius: r });
  g.events.emit('flash', { color: 0xfff0c0, alpha: 0.35 });
  g.events.emit('sound', { id: 'flare', x: p.x, y: p.y });
  ps.dread = Math.max(0, ps.dread - 15);
  return true;
}

export { spawnArea, dealHit };
