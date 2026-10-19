import { angleDiff } from '../core/math';
import type { Actor } from './actor';
import type { Game } from './game';
import { Hit, dealHit } from './combat';

/**
 * Area effects: telegraphed slams, novas, explosions and lingering hazards
 * (fire patches, poison clouds). A `delay` shows the warning before it lands.
 */
export type AreaVisual = 'slam' | 'nova' | 'fire' | 'poison' | 'frost' | 'radiance' | 'gloam' | 'storm' | 'explosion' | 'roots' | 'heal' | 'none';

export interface AreaEffect {
  id: number;
  x: number;
  y: number;
  radius: number;
  /** Cone areas: facing angle and half-width (radians). */
  angle?: number;
  halfArc?: number;
  /** Warning time before the first hit. */
  delay: number;
  t: number;
  /** Lifetime after the delay (0 = single hit). */
  dur: number;
  /** Seconds between ticks for lingering areas. */
  tick: number;
  tickT: number;
  ownerId: number;
  hit: Hit | null;
  hitIds: Set<number>;
  visual: AreaVisual;
  /** Hostile-only (default) or hits everyone (environment). */
  hitsAll?: boolean;
  /** Heal allies of the owner instead. */
  heal?: number;
  dead: boolean;
  followId?: number;
  /** Light emitted while active. */
  light?: { radius: number; color: number };
  fired: boolean;
  /** Called on each actor hit. */
  onHit?: (g: Game, a: Actor) => void;
  /**
   * A creature attack's telegraph: it only lands if the attack it belongs to
   * is still being performed when the wind-up ends (stagger, stun, freeze or
   * death during the wind-up cancel it).
   */
  bindAction?: boolean;
  /** Set when the owning attack reaches its active phase. */
  committed?: boolean;
}

let nextId = 1;

export function spawnArea(g: Game, a: Partial<AreaEffect> & { x: number; y: number; radius: number }): AreaEffect {
  const ar: AreaEffect = {
    id: nextId++, delay: 0, t: 0, dur: 0, tick: 0, tickT: 0, ownerId: 0, hit: null, hitIds: new Set(), visual: 'none',
    dead: false, fired: false, ...a,
  };
  g.areas.push(ar);
  return ar;
}

function inArea(ar: AreaEffect, a: Actor): boolean {
  const dx = a.x - ar.x, dy = a.y - ar.y;
  const d = Math.hypot(dx, dy);
  if (d > ar.radius + a.radius) return false;
  if (ar.angle !== undefined && ar.halfArc !== undefined && d > 4) {
    if (Math.abs(angleDiff(ar.angle, Math.atan2(dy, dx))) > ar.halfArc) return false;
  }
  return true;
}

export function updateAreas(g: Game, dt: number): void {
  const q: Actor[] = [];
  for (const ar of g.areas) {
    if (ar.dead) continue;
    ar.t += dt;
    const owner = ar.ownerId ? g.actorById(ar.ownerId) : null;
    if (ar.followId) {
      const f = g.actorById(ar.followId);
      if (f && !f.dead) { ar.x = f.x; ar.y = f.y; }
    }
    // A telegraphed attack whose owner was interrupted (or is gone) never lands.
    if (ar.bindAction && !ar.fired && !ar.committed && (!owner || owner.dead || owner.action?.data?.areaId !== ar.id)) { ar.dead = true; continue; }
    if (ar.t < ar.delay) continue;
    const doHit = (lingering: boolean) => {
      g.spatial.query(ar.x, ar.y, ar.radius + 16, q);
      for (const a of q) {
        if (a.dead || (!lingering && ar.hitIds.has(a.id))) continue;
        if (!inArea(ar, a)) continue;
        if (ar.heal) {
          if (owner && !g.hostileFrom(owner, a) && a.id !== ar.ownerId) g.heal(a, ar.heal, true);
          continue;
        }
        if (!ar.hitsAll) {
          if (owner ? !g.hostileFrom(owner, a) : a.faction === 'gloam') continue;
        }
        if (ar.hit && ar.tick > 0 && a.invuln > 0) continue;
        ar.hitIds.add(a.id);
        if (ar.hit) {
          const dx = a.x - ar.x, dy = a.y - ar.y;
          const l = Math.hypot(dx, dy) || 1;
          dealHit(g, owner, a, { ...ar.hit, dirX: dx / l, dirY: dy / l, fromX: ar.x, fromY: ar.y, tick: ar.hit.tick || ar.dur > 0 });
        }
        ar.onHit?.(g, a);
      }
    };
    if (!ar.fired) {
      ar.fired = true;
      doHit(false);
      if (ar.dur <= 0) { ar.dead = true; continue; }
      ar.tickT = ar.tick;
    }
    if (ar.dur > 0) {
      if (ar.tick > 0) {
        ar.tickT -= dt;
        if (ar.tickT <= 0) {
          ar.tickT += ar.tick;
          doHit(true);
        }
      }
      if (ar.t >= ar.delay + ar.dur) ar.dead = true;
    }
  }
  if (g.areas.some((a) => a.dead)) g.areas = g.areas.filter((a) => !a.dead);
}
