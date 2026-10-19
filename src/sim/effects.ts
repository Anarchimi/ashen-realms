import type { Actor } from './actor';
import type { Game } from './game';
import type { Hit } from './combat';
import { powerOnDamaged, powerOnHit, powerOnKill, powerTargetMult } from './powers';
import { applyStatus } from './statusfx';

/**
 * Behavioural effects from affixes, relics, talents and oaths.
 * Actors carry `data.fx`: effect id -> summed values.
 */
export function fx(a: Actor, id: string): number[] | null {
  const m = a.data.fx as Map<string, number[]> | undefined;
  return m?.get(id) ?? null;
}
export function hasFx(a: Actor, id: string): boolean {
  const m = a.data.fx as Map<string, number[]> | undefined;
  return !!m && m.has(id);
}

export function onHitEffects(g: Game, a: Actor, t: Actor, hit: Hit, dealt: number): void {
  if (hit.kind === 'dot' || hit.kind === 'thorns') return;
  const tempest = fx(a, 'tempest');
  if (tempest && g.rng.chance(tempest[0] / 100) && !hit.tags?.includes('proc')) {
    g.lightningStrike(t.x, t.y, a, 6 + a.level * 2.2 + dealt * 0.4);
  }
  if (hasFx(a, 'stormfork') && hit.kind === 'melee') {
    a.data.forkCount = (a.data.forkCount ?? 0) + 1;
    if (a.data.forkCount % 3 === 0) g.lightningStrike(t.x, t.y, a, 8 + a.level * 3 + dealt * 0.6);
  }
  if (hasFx(a, 'rookseye') && hit.tags?.includes('fulldraw')) g.applyStatusTo(t, 'marked', a);
  if (a.isPlayer && hit.tags?.includes('fulldraw')) g.recordDeed('fulldraw', 1);
  // Oath of the Pyre: your fire catches on the ground beneath the target.
  if (hasFx(a, 'pyreoath') && (hit.dmg.fire ?? 0) > 0 && g.rng.chance(0.35)) g.addSurface(t.x, t.y, 'fire', 3, a);
  // Star-iron Band: sunlight in the blow lays anything open, not only the Gloam.
  if (hasFx(a, 'stariron') && (hit.dmg.radiance ?? 0) > 0) applyStatus(g, t, 'exposed', { dur: 2 });
  if (a.hasStatus('retaliate') && hit.kind === 'melee') {
    // Consumed on the hit that benefited (bonus applied in damage roll).
    g.removeStatusFrom(a, 'retaliate');
  }
  // Overload: storm on a fully Shocked enemy bursts the charge into its neighbours.
  const ov = fx(a, 'overload');
  if (ov && (hit.dmg.storm ?? 0) > 0 && !hit.tags?.includes('proc') && (t.status('shocked')?.stacks ?? 0) >= 3) {
    g.removeStatusFrom(t, 'shocked');
    const share = [0, 0.5, 0.75, 1][Math.min(3, ov[0])];
    let n = 0;
    for (const o of g.actorsNear(t.x, t.y, 72)) {
      if (o === t || o.dead || !g.hostile(a, o) || n >= 3) continue;
      n++;
      g.dealDirect(a, o, { dmg: { storm: dealt * share }, kind: 'spell', crit: false, canBlock: false, tags: ['proc'], statuses: [{ id: 'shocked', chance: 0.5 }], attackerLevel: a.level });
      g.lightningArc(t.x, t.y - 8, o.x, o.y - 8);
    }
    g.events.emit('explosion', { x: t.x, y: t.y - 8, radius: 14, element: 'storm' });
  }
  powerOnHit(g, a, t, hit, dealt);
}

export function onDamagedEffects(g: Game, t: Actor, a: Actor | null, hit: Hit, dealt: number): void {
  if (!a || a === t) return;
  if (hit.kind === 'melee') {
    let reflect = t.stats.thorns;
    if (hasFx(t, 'thornheart')) reflect += dealt * 0.4;
    if (reflect > 0 && !a.dead) {
      g.dealDirect(t, a, { dmg: { physical: reflect }, kind: 'thorns', crit: false, canBlock: false, quiet: true, statuses: hasFx(t, 'thornheart') ? [{ id: 'bleeding', chance: 1, power: Math.max(1, reflect * 0.2) }] : undefined });
    }
  }
  if (t.isPlayer && hit.kind === 'melee') g.recordDeed('taken_melee', dealt);
  if (t.isPlayer && hit.dmg.fire) g.recordDeed('taken_fire', dealt);
  if (t.isPlayer && g.onPlayerHurt) g.onPlayerHurt(dealt, hit, a);
  if (t.isPlayer && hit.kind !== 'dot' && hasFx(t, 'vengeance')) g.applyStatusTo(t, 'vengeance', t);
  if (hit.kind === 'melee' && hasFx(t, 'rimemantle') && !a.dead) g.applyStatusTo(a, 'chilled', t);
  if (hit.kind === 'melee' && t.hasStatus('thornhide') && !a.dead) {
    g.dealDirect(t, a, { dmg: { physical: dealt * 0.5 }, kind: 'thorns', crit: false, canBlock: false, quiet: true });
  }
  // Barkskin: each blow grows a layer (more layers at rank 2).
  const bark = fx(t, 'barkskin');
  if (bark && hit.kind !== 'dot' && dealt > 0) {
    g.applyStatusTo(t, 'bark', t);
    const st = t.status('bark');
    if (st) st.stacks = Math.min(st.stacks, 2 + 2 * bark[0]);
  }
  powerOnDamaged(g, t, a, hit, dealt);
}

export function onKillEffects(g: Game, killer: Actor, victim: Actor, hit: Hit | null = null): void {
  const wild = fx(killer, 'wildfire');
  if (wild && (victim.hasStatus('burning') || g.rng.chance(wild[0] / 100 * 0.5))) {
    for (const o of g.actorsNear(victim.x, victim.y, 48)) {
      if (o !== victim && !o.dead && g.hostile(killer, o)) g.applyStatusTo(o, 'burning', killer, Math.max(2, killer.level * 1.5));
    }
    g.events.emit('explosion', { x: victim.x, y: victim.y, radius: 20, element: 'fire' });
  }
  const mom = fx(killer, 'momentum');
  if (mom) {
    g.applyStatusTo(killer, 'momentum', killer, mom[0]);
    killer.statsDirty = true;
  }
  if (victim.family === 'gloam') {
    const feed = fx(killer, 'emberfeed');
    if (feed && killer.isPlayer) g.addFuel(feed[0]);
  }
  if (hasFx(killer, 'lanterneater') && killer.isPlayer && !g.ps.lanternLit) g.addFuel(6);
  // Kiss of the Quiet: a kill from ambush and you are gone again.
  if (hasFx(killer, 'quietkiss') && killer.isPlayer && victim.data.quietT === g.simTime) {
    applyStatus(g, killer, 'veiled', { dur: 3, source: killer });
    loseTrack(g, killer, 40);
    g.events.emit('explosion', { x: killer.x, y: killer.y - 8, radius: 12, element: 'gloam' });
  }
  // Heart of the Terror: at Terror, every death feeds you and quiets the dark a little.
  if (hasFx(killer, 'terrorheart') && killer.isPlayer && g.ps.dread >= 75) {
    g.heal(killer, killer.maxHp * 0.06, true);
    g.ps.dread = Math.max(0, g.ps.dread - 5);
  }
  if (victim.hasStatus('frozen')) {
    const sh = fx(killer, 'shatter');
    const rime = hasFx(killer, 'rimeheart');
    if (sh || rime) {
      const dmg = victim.maxHp * (rime ? 0.25 : 0.15);
      g.explode(victim.x, victim.y, 40, { frost: dmg }, killer, 'frost');
    }
  }
  if (victim.hasStatus('poisoned') && hasFx(killer, 'widow')) {
    g.poisonCloud(victim.x, victim.y, killer, Math.max(3, killer.level * 1.6));
  }
  if (hasFx(killer, 'gravewarden') && killer.isPlayer && g.inPlayerLight(victim.x, victim.y)) {
    g.raiseShade(victim, killer);
  }
  if (hasFx(killer, 'phoenix') && victim.hasStatus('burning')) {
    g.explode(victim.x, victim.y, 34, { fire: 6 + killer.level * 2.4 }, killer, 'fire');
  }
  if (hasFx(killer, 'corpsebloom') && victim.hasStatus('poisoned')) g.spawnHealBloom(victim.x, victim.y);
  // Virulence: the poison leaps to the nearest foes.
  const vir = fx(killer, 'virulence');
  const poison = victim.status('poisoned');
  if (vir && poison) {
    const near = g.actorsNear(victim.x, victim.y, 80).filter((o) => o !== victim && !o.dead && g.hostile(killer, o))
      .sort((p, q) => Math.hypot(p.x - victim.x, p.y - victim.y) - Math.hypot(q.x - victim.x, q.y - victim.y)).slice(0, vir[0]);
    for (const o of near) {
      g.applyStatusTo(o, 'poisoned', killer, poison.power);
      const st = o.status('poisoned');
      if (st) st.stacks = Math.max(st.stacks, poison.stacks);
      g.events.emit('arc', { x1: victim.x, y1: victim.y - 6, x2: o.x, y2: o.y - 6, color: 0x9ad040 });
    }
  }
  powerOnKill(g, killer, victim, hit);
}

/**
 * Enemies hunting `p` from farther than `minDist` lose them (and can be
 * ambushed again). Neutral folk you angered stay angry but lose sight of you.
 */
export function loseTrack(g: Game, p: Actor, minDist: number): void {
  // All actors, not the spatial index: it is stale during hit-stop, which a killing blow usually starts.
  for (const o of g.actors) {
    if (o.dead || o.targetId !== p.id) continue;
    const d = Math.hypot(o.x - p.x, o.y - p.y);
    if (d < minDist || d > 220) continue;
    o.targetId = 0;
    const was = o.data.provoked;
    o.data.provoked = false;
    if (!g.hostile(o, p)) o.data.provoked = was;
  }
}

/**
 * Extra outgoing multiplier from the attacker's own state, rolled into an
 * attack. Anything that depends on the target belongs in `targetFxMult`,
 * which runs when the hit lands (projectiles have no target when fired).
 */
export function attackerFxMult(g: Game, a: Actor, kind: string): number {
  let m = 1;
  if (a.hasStatus('retaliate') && kind === 'melee') {
    const r = fx(a, 'retaliate');
    m *= 1 + (r ? r[0] : 50) / 100;
  }
  // Duskblade: Dread sharpens the edge.
  const db = fx(a, 'p_duskblade');
  if (db && a.isPlayer && (kind === 'melee' || kind === 'ranged')) m *= 1 + (db[0] * Math.floor(g.ps.dread / 10)) / 100;
  return m;
}

/** Multiplier from effects that depend on the target, applied as a hit lands (every attack kind). */
export function targetFxMult(g: Game, a: Actor, t: Actor, hit: Hit): number {
  if (hit.kind === 'dot' || hit.kind === 'thorns' || hit.kind === 'env' || hit.kind === 'trap' || !a.data.fx) return 1;
  let m = 1;
  const ex = fx(a, 'execute');
  if (ex && t.hp < t.maxHp * 0.3) m *= 1 + ex[0] / 100;
  if (t.hasStatus('frozen')) {
    const sh = fx(a, 'shatter');
    if (sh) m *= 1 + sh[0] / 100;
  }
  if (hasFx(a, 'splinter') && t.family === 'gloam' && hit.kind === 'spell') m *= 2;
  if (hasFx(a, 'pyreoath') && t.hasStatus('burning')) m *= 1.2;
  return m * powerTargetMult(g, a, t, hit);
}
