import { dist } from '../core/math';
import type { Actor } from './actor';
import type { Game } from './game';
import { Hit, HitResult, dealHit, rollDamage } from './combat';
import { fx } from './effects';
import { equipBase, weaponStats } from './items';
import { spawnArea } from './areas';
import { applyStatus, removeStatus } from './statusfx';
import { DamageMap, Element } from './types';
import { DARK, lanternRadiusPx } from './light';

/**
 * Powers: the behaviour-changing effect carried by every Exalted and Cursed
 * item (data/affixes.ts, `power: true`). Each function here is called from
 * the existing combat hooks; the effect ids double as the affix ids.
 */

/** The element each damaging ailment belongs to (for Conflux). */
const AILMENT_ELEMENT: Record<string, Element> = {
  burning: 'fire', chilled: 'frost', frozen: 'frost', shocked: 'storm', poisoned: 'venom', bleeding: 'physical', withered: 'gloam',
};

/** A roll of the player's main-hand weapon at `mult`, as `element` (defaults to the weapon's own). */
export function weaponRoll(g: Game, p: Actor, mult: number, element?: Element): { dmg: DamageMap; crit: boolean } {
  const it = g.ps.equipment.mainhand;
  const ws = it ? weaponStats(it) : null;
  const b = it ? equipBase(it) : null;
  const el = element ?? (b && b.kind === 'weapon' ? b.element : undefined) ?? 'physical';
  return rollDamage(g, p, { baseMin: ws?.dmgMin ?? 2, baseMax: ws?.dmgMax ?? 4, element: el, mult, kind: 'melee', addFlat: true, critBonus: 0 });
}

function total(d: DamageMap): number {
  let s = 0;
  for (const v of Object.values(d)) s += v ?? 0;
  return s;
}

function proc(hit: Hit): boolean {
  return !!hit.tags?.includes('proc');
}

/** Extra multiplier for a hit by `a` that depends on its target `t` (applied as the hit lands). */
export function powerTargetMult(g: Game, a: Actor, t: Actor, hit: Hit): number {
  let m = 1;
  const pf = (id: string) => fx(a, id);
  if (t.hasStatus('frozen')) { const v = pf('p_frostbite'); if (v) m *= 1 + v[0] / 100; }
  if (t.hasStatus('burning') && hit.kind === 'melee') { const v = pf('p_cinderbrand'); if (v) m *= 1 + v[0] / 100; }
  if (t.hasStatus('bleeding')) { const v = pf('p_bloodletter'); if (v) m *= 1 + v[0] / 100; }
  if (t.hasStatus('exposed')) { const v = pf('p_dawnblade'); if (v) m *= 1 + v[0] / 100; }
  if (t.hp >= t.maxHp - 0.5) { const v = pf('p_firstblood'); if (v) m *= 1 + v[0] / 100; }
  if (hit.tags?.includes('conflux')) {
    const v = pf('p_conflux');
    const el = (Object.keys(hit.dmg).find((k) => (hit.dmg[k as Element] ?? 0) > 0) ?? 'physical') as Element;
    if (v && t.statuses.some((s) => AILMENT_ELEMENT[s.id] && AILMENT_ELEMENT[s.id] !== el)) m *= 1 + v[0] / 100;
  }
  return m;
}

/** Multiplier on damage the player takes from `a`. */
export function powerDefenderMult(g: Game, t: Actor, a: Actor | null, hit: Hit): number {
  if (!t.isPlayer || !a || hit.kind === 'dot') return 1;
  let m = 1;
  const lw = fx(t, 'p_lightward');
  if (lw && g.inPlayerLight(a.x, a.y)) m *= 1 - lw[0] / 100;
  const ci = fx(t, 'p_coldiron');
  if (ci && (a.family === 'gloam' || a.family === 'undead')) m *= 1 - ci[0] / 100;
  return m;
}

/** After a hit by `a` lands on `t` (not damage over time or reflected damage). */
export function powerOnHit(g: Game, a: Actor, t: Actor, hit: Hit, dealt: number): void {
  if (!a.data.fx) return;
  const melee = hit.kind === 'melee';
  // Thunderclap: finishers call lightning.
  const tc = fx(a, 'p_thunderclap');
  if (tc && melee && hit.tags?.includes('finisher') && !proc(hit)) {
    const r = weaponRoll(g, a, tc[0] / 100, 'storm');
    g.lightningStrike(t.x, t.y, a, total(r.dmg));
  }
  const bl = fx(a, 'p_bloodletter');
  if (bl && hit.crit && !t.dead) applyStatus(g, t, 'bleeding', { power: Math.max(1, dealt * 0.2), source: a });
  const su = fx(a, 'p_sunder');
  if (su && (melee || hit.kind === 'ranged') && !t.dead) applyStatus(g, t, 'sundered', { power: su[0], source: a });
  // Echoing Edge: every third hit on the same enemy strikes again.
  const ec = fx(a, 'p_echo');
  if (ec && melee && !proc(hit)) {
    if (a.data.echoTarget !== t.id) { a.data.echoTarget = t.id; a.data.echoN = 0; }
    a.data.echoN = (a.data.echoN ?? 0) + 1;
    if (a.data.echoN >= 3) {
      a.data.echoN = 0;
      g.schedule(0.1, () => {
        if (t.dead || a.dead) return;
        const r = weaponRoll(g, a, ec[0] / 100);
        dealHit(g, a, t, { dmg: r.dmg, kind: 'melee', crit: r.crit, knock: 40, poise: 6, canBlock: true, tags: ['proc', 'echo'], attackerLevel: a.level });
        g.events.emit('explosion', { x: t.x, y: t.y - 10, radius: 8, element: 'physical' });
      });
    }
  }
  // Cinderbrand: the fire jumps to a neighbour.
  if (fx(a, 'p_cinderbrand') && melee && t.hasStatus('burning')) {
    const burn = t.status('burning')!;
    let best: Actor | null = null, bd = 56;
    for (const o of g.actorsNear(t.x, t.y, 56)) {
      if (o === t || o.dead || o.hasStatus('burning') || !g.hostile(a, o)) continue;
      const d = dist(o.x, o.y, t.x, t.y);
      if (d < bd) { bd = d; best = o; }
    }
    if (best) {
      applyStatus(g, best, 'burning', { power: Math.max(1, burn.power), source: a });
      g.events.emit('arc', { x1: t.x, y1: t.y - 8, x2: best.x, y2: best.y - 8, color: 0xff8a30 });
    }
  }
  if (fx(a, 'p_frostbite') && !t.dead && t.hasStatus('chilled')) applyStatus(g, t, 'chilled', { source: a });
  if (fx(a, 'p_dawnblade') && t.family === 'gloam' && !t.dead) applyStatus(g, t, 'exposed', { source: a, dur: 3 });
  const ws = fx(a, 'p_willspark');
  if (ws && hit.kind === 'spell' && hit.crit) a.will = Math.min(a.maxWill, a.will + ws[0]);
  const eg = fx(a, 'p_embergrasp');
  if (eg && melee && a.isPlayer) g.addFuel(eg[0]);
  if (fx(a, 'p_coldiron') && (t.family === 'gloam' || t.family === 'undead') && !t.dead) applyStatus(g, t, 'weakened', { source: a });
}

/** When `t` takes damage from `a`. */
export function powerOnDamaged(g: Game, t: Actor, a: Actor | null, hit: Hit, dealt: number): void {
  if (!t.isPlayer || !t.data.fx) return;
  const now = g.simTime;
  const es = fx(t, 'p_embershell');
  if (es && dealt > t.maxHp * 0.15 && (t.data.shellCd ?? 0) <= now && t.hp > 0) {
    t.data.shellCd = now + 12;
    t.data.ward = t.maxHp * es[0] / 100;
    t.data.wardT = now + 6;
    g.events.emit('explosion', { x: t.x, y: t.y - 8, radius: 16, element: 'fire' });
    g.events.emit('log', { text: 'Embershell: a crust of ember closes over you.', kind: 'combat' });
  }
  const sw = fx(t, 'p_secondwind');
  if (sw && t.hp > 0 && t.hp < t.maxHp * 0.3 && (t.data.windCd ?? 0) <= now) {
    t.data.windCd = now + 90;
    g.heal(t, t.maxHp * sw[0] / 100, true);
    t.stamina = t.maxStamina;
    g.events.emit('explosion', { x: t.x, y: t.y - 8, radius: 18, element: 'light' });
    g.events.emit('log', { text: 'Second Wind!', kind: 'combat' });
  }
  const sp = fx(t, 'p_spite');
  if (sp && a && !a.dead && hit.kind !== 'dot' && hit.kind !== 'thorns' && hit.kind !== 'env' && hit.kind !== 'trap') {
    g.dealDirect(t, a, { dmg: { storm: sp[0] }, kind: 'thorns', crit: false, canBlock: false, quiet: true, statuses: [{ id: 'shocked', chance: 0.3 }] });
    g.events.emit('arc', { x1: t.x, y1: t.y - 8, x2: a.x, y2: a.y - 8, color: 0xc0b8ff });
  }
}

/** When the player blocks (not parries) `raw` damage from `a`. */
export function powerOnBlock(g: Game, t: Actor, a: Actor | null, raw: number): void {
  const sk = fx(t, 'p_spiked');
  if (!sk || !a || a.dead) return;
  g.dealDirect(t, a, { dmg: { physical: raw * sk[0] / 100 }, kind: 'thorns', crit: false, canBlock: false, quiet: true, statuses: [{ id: 'bleeding', chance: 1, power: Math.max(1, raw * 0.15) }] });
}

/** When the player parries `a` (projectiles are handled where they fly). */
export function powerOnParry(g: Game, t: Actor, a: Actor | null): void {
  const mi = fx(t, 'p_mirror');
  if (mi && a && !a.dead) g.applyStatusTo(a, 'stunned', t, 1, mi[0]);
}

/** When the player kills `victim` (`hit` is the killing blow, if any). */
export function powerOnKill(g: Game, killer: Actor, victim: Actor, hit: Hit | null): void {
  if (!killer.isPlayer || !killer.data.fx) return;
  const rp = fx(killer, 'p_reaper');
  if (rp && hit?.kind === 'melee' && !hit.tags?.includes('proc')) {
    const ang = Math.atan2(victim.y - killer.y, victim.x - killer.x);
    const r = weaponRoll(g, killer, rp[0] / 100);
    spawnArea(g, {
      x: victim.x, y: victim.y, radius: 48, angle: ang, halfArc: 0.75, delay: 0.05, ownerId: killer.id, visual: 'slam',
      hit: { dmg: r.dmg, kind: 'melee', crit: r.crit, knock: 120, poise: 20, canBlock: true, attackerLevel: killer.level, tags: ['proc', 'reaper'] },
    });
    for (let k = 1; k <= 3; k++) g.events.emit('explosion', { x: victim.x + Math.cos(ang) * k * 14, y: victim.y + Math.sin(ang) * k * 10, radius: 6 + k * 2, element: 'physical' });
  }
  const re = fx(killer, 'p_repeater');
  if (re) {
    const it = g.ps.equipment.mainhand;
    const b = it ? equipBase(it) : null;
    if (b && b.kind === 'weapon' && b.wclass === 'crossbow') {
      g.ctl.crossbowLoaded = true;
      killer.data.repeaterBonus = re[0];
      if (killer.action?.kind === 'attack' && killer.action.data?.step?.kind === 'shoot') killer.action = null;
    }
  }
  const bb = fx(killer, 'p_bloodbond');
  if (bb) applyStatus(g, killer, 'bloodbond', { source: killer, dur: bb[0] });
}

/** A projectile fired by the player killed its target: Overflow sends it on. Returns true if it flies on. */
export function powerOverflow(g: Game, owner: Actor, pr: { x: number; y: number; vx: number; vy: number; age: number; life: number; hit: Hit; hitIds: Set<number> }): boolean {
  const of = fx(owner, 'p_overflow');
  if (!of || pr.hit.kind !== 'spell') return false;
  const next = g.nearestHostile(owner, pr.x, pr.y, 160, pr.hitIds);
  if (!next) return false;
  const sp = Math.hypot(pr.vx, pr.vy);
  const ang = Math.atan2(next.y - 7 - pr.y, next.x - pr.x);
  pr.vx = Math.cos(ang) * sp;
  pr.vy = Math.sin(ang) * sp;
  pr.age = Math.min(pr.age, pr.life * 0.4);
  const dmg: DamageMap = {};
  for (const [k, v] of Object.entries(pr.hit.dmg)) dmg[k as Element] = (v ?? 0) * of[0] / 100;
  pr.hit = { ...pr.hit, dmg };
  return true;
}

/** Heartseeker: a long shot becomes a critical strike. Mutates the hit. */
export function powerLongShot(owner: Actor, h: Hit, flown: number): void {
  const hs = fx(owner, 'p_heartseeker');
  if (!hs || flown < 7 * 16) return;
  const m = (h.crit ? 1 : owner.derived.critMult) * (1 + hs[0] / 100);
  h.dmg = { ...h.dmg };
  for (const k in h.dmg) (h.dmg as Record<string, number>)[k] *= m;
  h.crit = true;
}

/** Rolling through enemies with Battering Stride (a Power) or Plate-born at rank 2. */
export function powerRollThrough(g: Game, p: Actor): void {
  const bs = fx(p, 'p_bulldozer');
  const plate = (fx(p, 'plateborn')?.[0] ?? 0) >= 2;
  const act = p.action;
  if ((!bs && !plate) || !act || act.kind !== 'dodge') return;
  for (const o of g.actorsNear(p.x, p.y, p.radius + 16)) {
    if (o.dead || o.isPlayer || act.hit.has(o.id) || !g.hostile(p, o)) continue;
    if (dist(o.x, o.y, p.x, p.y) > p.radius + o.radius + 3) continue;
    act.hit.add(o.id);
    if (bs) {
      const r = weaponRoll(g, p, bs[0] / 100);
      dealHit(g, p, o, { dmg: r.dmg, kind: 'melee', crit: r.crit, knock: 90, poise: 30, canBlock: false, tags: ['proc'], attackerLevel: p.level, dirX: act.dirX, dirY: act.dirY });
    } else if (!o.tags.has('immovable')) {
      // Plate-born: a shove, no wound.
      o.vx += act.dirX * 160 / Math.max(0.5, o.mass);
      o.vy += act.dirY * 160 / Math.max(0.5, o.mass);
    }
    if (!o.dead && o.rank === 'normal') g.stagger(o, 0.6);
    else if (!o.dead && o.rank !== 'boss' && bs) g.stagger(o, 0.6);
  }
}

/** Flask drunk with Quickdraught. */
export function powerOnFlask(g: Game, p: Actor): void {
  const qd = fx(p, 'p_quickdraught');
  if (!qd) return;
  applyStatus(g, p, 'hasted', { source: p, dur: qd[0] });
  for (const id of ['burning', 'poisoned', 'bleeding', 'withered']) removeStatus(g, p, id);
}

/** Echoing Tome: an ability may skip its cooldown. */
export function powerEchoTome(g: Game, p: Actor, abilityId: string): void {
  const et = fx(p, 'p_echotome');
  if (!et || !g.rng.chance(et[0] / 100)) return;
  p.cooldowns.set(abilityId, 0);
  g.events.emit('explosion', { x: p.x, y: p.y - 14, radius: 10, element: 'radiance' });
}

/** Kindled Heart: a Burning tick the player caused heals them. */
export function powerBurnHeal(g: Game, src: Actor | null, res: HitResult): void {
  if (!src || !src.isPlayer || res.dealt <= 0) return;
  const kh = fx(src, 'p_kindled');
  if (kh) g.heal(src, res.dealt * kh[0] / 100, false);
}

/** Per-tick power upkeep for the player: Embershell expiry, Searing Light. */
export function updatePowers(g: Game, dt: number): void {
  const p = g.player;
  if (p.data.wardT && g.simTime > p.data.wardT) { p.data.ward = 0; p.data.wardT = 0; }
  // Night-eyes: in darkness, hidden foes close by show as faint shapes.
  const ne = !!fx(p, 'p_nighteye') && g.playerLight < DARK;
  for (const a of g.actors) if (a.hidden) a.data.revealed = ne && dist(a.x, a.y, p.x, p.y) < 110;
  const sl = fx(p, 'p_searing');
  if (!sl || !g.ps.lanternLit) return;
  p.data.searT = (p.data.searT ?? 0) - dt;
  if (p.data.searT > 0) return;
  p.data.searT = 0.5;
  const r = lanternRadiusPx(g);
  for (const o of g.actorsNear(p.x, p.y, r)) {
    if (o.dead || o.isPlayer || !g.hostile(p, o) || dist(o.x, o.y, p.x, p.y) > r) continue;
    dealHit(g, p, o, { dmg: { radiance: sl[0] * 0.5 }, kind: 'dot', crit: false, canBlock: false, quiet: true, attackerLevel: p.level });
  }
}
