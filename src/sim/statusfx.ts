import { STATUS_BY_ID } from '../data/statuses';
import type { Actor } from './actor';
import type { Game } from './game';
import { dealHit } from './combat';
import { powerBurnHeal } from './powers';

/**
 * Applying and ticking status effects, including elemental interactions:
 * wet douses burning; frost freezes the wet; fire on oil explodes; burning thaws.
 */
export interface StatusOpts {
  power?: number;
  dur?: number;
  source?: Actor | null;
  stacks?: number;
}

export function applyStatus(g: Game, t: Actor, id: string, o: StatusOpts = {}): boolean {
  const def = STATUS_BY_ID[id];
  if (!def || t.dead) return false;
  const immune = (t.data.immune as string[] | undefined) ?? [];
  if (immune.includes(id)) return false;
  if (def.kind === 'debuff' && o.source && o.source !== t) {
    if (g.rng.chance(t.derived.statusResist)) return false;
  }
  const src = o.source ?? null;
  const durMult = def.kind === 'debuff' && src ? 1 + src.stats.statusDurPct / 100 : 1;
  let dur = (o.dur ?? def.duration) * durMult;
  if (def.kind === 'buff' && t.isPlayer && (id === 'lightdraught' || id === 'warmth' || id === 'coolbalm' || id === 'staminatonic' || id === 'veiled')) {
    dur *= 1 + t.stats.potionDurPct / 100;
  }
  const power = o.power ?? 1;
  if (id === 'burning' && src) {
    const kin = (src.data.fx as Map<string, number[]> | undefined)?.get('kindling');
    if (kin) dur *= 1 + 0.25 * kin[0];
  }
  // ---- interactions
  if (id === 'burning') {
    if (t.hasStatus('wet')) {
      removeStatus(g, t, 'wet');
      g.events.emit('explosion', { x: t.x, y: t.y - 6, radius: 10, element: 'frost' });
      return false;
    }
    if (t.hasStatus('oiled')) {
      removeStatus(g, t, 'oiled');
      g.explode(t.x, t.y, 34, { fire: power * 3 + 6 + t.level * 2 }, src, 'fire');
      dur *= 1.6;
    }
    if (t.hasStatus('frozen') || t.hasStatus('chilled')) {
      removeStatus(g, t, 'frozen');
      removeStatus(g, t, 'chilled');
    }
    if (t.data.ashmother) {
      // Burning heals Ashmother's chosen; handled in tick.
    }
  }
  if (id === 'chilled') {
    const bc = (src?.data.fx as Map<string, number[]> | undefined)?.get('bitingcold');
    if (bc) { t.data.chilledBy = src!.id; t.data.bitingCold = bc[0]; }
    if (t.hasStatus('burning')) {
      removeStatus(g, t, 'burning');
      return false;
    }
    if (t.hasStatus('wet') && !t.data.freezeImmune) {
      removeStatus(g, t, 'wet');
      return applyStatus(g, t, 'frozen', { source: src, power: 1 });
    }
  }
  if (id === 'frozen') {
    if (t.data.freezeImmune > 0) return applyStatus(g, t, 'chilled', { source: src });
    removeStatus(g, t, 'chilled');
    removeStatus(g, t, 'burning');
    t.action = null;
    t.data.freezeImmune = 4.5;
    if (src?.isPlayer) g.recordDeed('freeze', 1);
  }
  if (id === 'wet') removeStatus(g, t, 'burning');
  if (id === 'veiled' && t.isPlayer) t.alpha = 0.55;
  const ex = t.status(id);
  if (ex && id === 'regen') {
    // Heals pool: a second source adds its total instead of raising the rate for the longer duration.
    const total = ex.power * Math.max(0, ex.time) + power * dur;
    ex.time = Math.max(ex.time, dur);
    ex.power = total / Math.max(0.01, ex.time);
  } else if (ex) {
    const before = ex.stacks;
    ex.stacks = Math.min(def.maxStacks, ex.stacks + (o.stacks ?? 1));
    if (id === 'poisoned' && t.data.widowStacks && src?.isPlayer) ex.stacks = before + 1;
    ex.time = Math.max(ex.time, dur);
    ex.power = def.maxStacks > 1 ? (ex.power * before + power) / (before + 1) : Math.max(ex.power, power);
    if (src) ex.sourceId = src.id;
  } else {
    t.statuses.push({ id, stacks: Math.min(def.maxStacks, o.stacks ?? 1), time: dur, power, sourceId: src?.id ?? 0, tick: 0.5 });
    g.events.emit('status', { target: t, id, applied: true });
    if (src?.isPlayer) {
      if (id === 'burning') g.recordDeed('burn', 1);
      if (id === 'poisoned') g.recordDeed('poison', 1);
    }
  }
  if (id === 'chilled') {
    const ch = t.status('chilled')!;
    const freezeAt = src?.data.rimeheart ? 3 : 5;
    if (ch.stacks >= freezeAt && !t.data.freezeImmune) {
      return applyStatus(g, t, 'frozen', { source: src });
    }
  }
  if (id === 'stunned' || id === 'frozen') {
    if (t.action && t.action.kind !== 'stagger') t.action = null;
  }
  if (def.mods || def.recalc) t.statsDirty = true;
  return true;
}

export function removeStatus(g: Game, t: Actor, id: string): void {
  const i = t.statuses.findIndex((s) => s.id === id);
  if (i < 0) return;
  const def = STATUS_BY_ID[id];
  t.statuses.splice(i, 1);
  if (def?.mods || def?.recalc) t.statsDirty = true;
  if (id === 'veiled' && t.isPlayer) t.alpha = 1;
  g.events.emit('status', { target: t, id, applied: false });
}

export function tickStatuses(g: Game, t: Actor, dt: number): void {
  if (t.data.freezeImmune > 0) t.data.freezeImmune -= dt;
  for (let i = t.statuses.length - 1; i >= 0; i--) {
    const s = t.statuses[i];
    const def = STATUS_BY_ID[s.id];
    s.time -= dt;
    if (def?.dot) {
      s.tick -= dt;
      if (s.tick <= 0) {
        s.tick += 0.5;
        let dps = s.power * s.stacks;
        if (s.id === 'bleeding' && Math.hypot(t.vx, t.vy) > 20) dps *= 2;
        if (s.id === 'burning' && t.data.ashmother) {
          g.heal(t, t.maxHp * 0.01, false);
        } else if (dps > 0) {
          const src = s.sourceId ? g.actorById(s.sourceId) : null;
          const res = dealHit(g, src, t, { dmg: { [def.dot]: dps * 0.5 }, kind: 'dot', crit: false, canBlock: false, quiet: true });
          // Kindled Heart (a Power): the player's fire feeds them.
          if (s.id === 'burning') powerBurnHeal(g, src, res);
          if (t.dead) return;
        }
      }
    }
    if (s.id === 'regen') g.heal(t, s.power * dt, false);
    if (s.time <= 0) {
      t.statuses.splice(i, 1);
      if (def?.mods || def?.recalc) t.statsDirty = true;
      if (s.id === 'veiled' && t.isPlayer) t.alpha = 1;
      g.events.emit('status', { target: t, id: s.id, applied: false });
    }
  }
}

/** Movement multiplier from statuses. */
export function statusSlow(t: Actor): number {
  let m = 1;
  for (const s of t.statuses) {
    const d = STATUS_BY_ID[s.id];
    if (d?.slow) m *= Math.pow(d.slow, s.stacks);
  }
  return m;
}

export function isStunned(t: Actor): boolean {
  for (const s of t.statuses) {
    if (STATUS_BY_ID[s.id]?.stun) return true;
  }
  return false;
}
