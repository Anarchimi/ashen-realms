import type { Actor } from './actor';
import type { Game } from './game';
import { Hit, dealHit } from './combat';
import { pointBlocked } from './physics';
import { fx } from './effects';
import { powerLongShot, powerOverflow } from './powers';

/** Projectiles: arrows, bolts, spells and thrown bombs. */
export interface Projectile {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  life: number;
  age: number;
  ownerId: number;
  hit: Hit;
  pierce: number;
  bounce: number;
  hitIds: Set<number>;
  sprite: string;
  color: number;
  light: number;
  aoe: number;
  aoeElement?: string;
  homing: number;
  targetId: number;
  dead: boolean;
  /** Thrown lob: flies to (tx, ty) over dur and bursts. */
  lob?: { sx: number; sy: number; tx: number; ty: number; dur: number };
  /** Effect on burst for bombs. */
  burst?: string;
  /** Damage grows per enemy pierced (Gallowglass). */
  pierceGrowth?: number;
  pierced: number;
  /** Ricochets remaining. */
  ricochet: number;
  /** Status applied on impact regardless of damage (webs). */
  onImpact?: string;
  /** Visual height above the ground (for rendering). */
  z: number;
  /** Where it was loosed from (Heartseeker measures the flight). */
  ox: number;
  oy: number;
  /** Called after a successful hit. */
  onHitFn?: (g: Game, target: Actor, dealt: number) => void;
}

let nextId = 1;

export function spawnProjectile(g: Game, owner: Actor | null, p: Partial<Projectile> & { x: number; y: number; vx: number; vy: number; hit: Hit; sprite: string }): Projectile {
  const pr: Projectile = {
    id: nextId++, radius: 3, life: 1.6, age: 0, ownerId: owner?.id ?? 0, pierce: 0, bounce: 0, hitIds: new Set(), color: 0xffffff,
    light: 0, aoe: 0, homing: 0, targetId: 0, dead: false, pierced: 0, ricochet: 0, z: 10, ox: p.x, oy: p.y, ...p,
  };
  g.projectiles.push(pr);
  return pr;
}

export function updateProjectiles(g: Game, dt: number): void {
  const q: Actor[] = [];
  for (const p of g.projectiles) {
    if (p.dead) continue;
    p.age += dt;
    const owner = p.ownerId ? g.actorById(p.ownerId) : null;
    if (p.lob) {
      const t = Math.min(1, p.age / p.lob.dur);
      p.x = p.lob.sx + (p.lob.tx - p.lob.sx) * t;
      p.y = p.lob.sy + (p.lob.ty - p.lob.sy) * t;
      p.z = 6 + Math.sin(t * Math.PI) * 26;
      if (t >= 1) {
        p.dead = true;
        g.burstProjectile(p, owner);
      }
      continue;
    }
    if (p.age >= p.life) {
      p.dead = true;
      if (p.aoe > 0) g.burstProjectile(p, owner);
      continue;
    }
    if (p.homing > 0) {
      let tgt = p.targetId ? g.actorById(p.targetId) : null;
      if (!tgt || tgt.dead) tgt = null;
      if (tgt) {
        const sp = Math.hypot(p.vx, p.vy);
        const want = Math.atan2(tgt.y - 6 - p.y, tgt.x - p.x);
        const cur = Math.atan2(p.vy, p.vx);
        let d = want - cur;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        const na = cur + Math.max(-p.homing * dt, Math.min(p.homing * dt, d));
        p.vx = Math.cos(na) * sp;
        p.vy = Math.sin(na) * sp;
      }
    }
    const steps = Math.max(1, Math.ceil((Math.hypot(p.vx, p.vy) * dt) / 4));
    for (let s = 0; s < steps && !p.dead; s++) {
      p.x += (p.vx * dt) / steps;
      p.y += (p.vy * dt) / steps;
      if (pointBlocked(g.map, p.x, p.y, true)) {
        p.dead = true;
        if (p.aoe > 0) g.burstProjectile(p, owner);
        else g.events.emit('explosion', { x: p.x, y: p.y, radius: 4, element: (p.hit.dmg.fire ? 'fire' : p.hit.dmg.frost ? 'frost' : 'physical') as never });
        break;
      }
      g.spatial.query(p.x, p.y, p.radius + 12, q);
      for (const a of q) {
        if (a.dead || a.hidden || p.hitIds.has(a.id) || a.id === p.ownerId) continue;
        if (owner && !g.hostileFrom(owner, a)) continue;
        if (!owner && a.faction === 'gloam') continue;
        const dx = a.x - p.x, dy = (a.y - 7) - p.y;
        const rr = p.radius + a.radius + 2;
        if (dx * dx + dy * dy > rr * rr) continue;
        p.hitIds.add(a.id);
        const l = Math.hypot(p.vx, p.vy) || 1;
        const growth = p.pierceGrowth ? 1 + p.pierceGrowth * p.pierced : 1;
        const h: Hit = { ...p.hit, dirX: p.vx / l, dirY: p.vy / l, fromX: p.x - (p.vx / l) * 20, fromY: p.y - (p.vy / l) * 20 };
        if (growth !== 1) {
          h.dmg = { ...h.dmg };
          for (const k in h.dmg) (h.dmg as Record<string, number>)[k] *= growth;
        }
        if (owner?.isPlayer && h.kind === 'ranged') powerLongShot(owner, h, Math.hypot(p.x - p.ox, p.y - p.oy));
        if (a.hasStatus('bastion') && owner && owner.id !== a.id) {
          p.vx = -p.vx; p.vy = -p.vy; p.ownerId = a.id; p.hitIds.clear(); p.hitIds.add(a.id);
          g.events.emit('block', { actor: a, broken: false });
          break;
        }
        // Rolling through a shot: it flies on past an invulnerable target.
        if (a.invuln > 0) {
          dealHit(g, owner, a, h);
          continue;
        }
        if (p.onImpact) g.applyStatusTo(a, p.onImpact, owner);
        const r = dealHit(g, owner, a, h);
        if (p.onHitFn && r.dealt > 0) p.onHitFn(g, a, r.dealt);
        p.pierced++;
        // Overflow (a staff or wand Power): a killing bolt flies on.
        if (r.killed && owner?.isPlayer && !p.aoe && powerOverflow(g, owner, p)) continue;
        if (owner?.isPlayer && p.pierced >= 3 && p.pierceGrowth) g.recordDeed('multipierce', p.pierced === 3 ? 1 : 0);
        if (r.parried) {
          // Deflected back (twice as hard off a Mirrored Ward).
          if (fx(a, 'p_mirror')) { p.hit = { ...p.hit, dmg: { ...p.hit.dmg } }; for (const k in p.hit.dmg) (p.hit.dmg as Record<string, number>)[k] *= 2; }
          p.vx = -p.vx; p.vy = -p.vy;
          p.ownerId = a.id;
          p.hitIds.clear();
          continue;
        }
        if (p.aoe > 0) {
          // The burst spares whoever the projectile struck directly (it used to hit them twice).
          p.dead = true;
          g.burstProjectile(p, owner, new Set([a.id]));
          break;
        }
        if (p.ricochet > 0) {
          p.ricochet--;
          const next = g.nearestHostile(owner, p.x, p.y, 140, p.hitIds);
          if (next) {
            const sp = Math.hypot(p.vx, p.vy);
            const ang = Math.atan2(next.y - 7 - p.y, next.x - p.x);
            p.vx = Math.cos(ang) * sp;
            p.vy = Math.sin(ang) * sp;
            p.age = Math.min(p.age, p.life * 0.5);
            continue;
          }
        }
        if (p.pierce > 0) {
          p.pierce--;
          continue;
        }
        p.dead = true;
        break;
      }
    }
  }
  if (g.projectiles.length > 300 || g.projectiles.some((p) => p.dead)) g.projectiles = g.projectiles.filter((p) => !p.dead);
}
