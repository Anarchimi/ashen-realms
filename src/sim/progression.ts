import { TALENT_BY_ID, TIER_REQ, pathPoints } from '../data/paths';
import { OATH_BY_ID } from '../data/oaths';
import type { Game } from './game';
import { StatMod } from './stats';
import { equipBase } from './items';
import { applyStatus } from './statusfx';
import { DARK } from './light';
import { castAbility } from './abilities';

/**
 * Talents and oaths: what they add to the player's stats and behaviour, and
 * the rules for learning, swearing and breaking them.
 */
export function installProgression(g: Game): void {
  g.extraPlayerMods = () => progressionMods(g);
  g.extraPlayerFx = () => progressionFx(g);
  g.castAbility = (id) => { castAbility(g, id); };
}

export function progressionMods(g: Game): StatMod[] {
  const ps = g.ps;
  const p = g.player;
  const out: StatMod[] = [];
  for (const [id, rank] of Object.entries(ps.talents)) {
    const t = TALENT_BY_ID[id];
    if (!t || t.kind !== 'passive' || !t.mods) continue;
    for (const m of t.mods) out.push({ stat: m.stat, value: m.value * rank });
  }
  const dark = g.ambientDark() && g.playerLight < DARK;
  const fxRank = (id: string) => ps.talents[id] ?? 0;
  // Conditional talent effects.
  if (fxRank('bul_unyielding') && p.hp < p.maxHp * 0.3) out.push({ stat: 'damageTakenPct', value: -30 }, { stat: 'poise', value: 999 });
  if (fxRank('gloam_nightborn') && dark) out.push({ stat: 'moveSpeedPct', value: 20 }, { stat: 'stealth', value: 20 });
  if (fxRank('thorn_heart') && g.nearTrees(p.x, p.y)) out.push({ stat: 'dmgPct', value: 25 }, { stat: 'lifeRegen', value: 2 + p.level * 0.12 });
  // Hunger feeds twice as greedily in darkness.
  if (fxRank('gloam_hunger') && dark) out.push({ stat: 'lifeSteal', value: 1.5 * fxRank('gloam_hunger') });
  if (fxRank('pyre_living') && ps.lanternLit) out.push({ stat: 'dmg_fire', value: 15 }, { stat: 'dmg_radiance', value: 15 });
  // Embrace Dread: its costs are waived in player.ts; the climb itself becomes damage.
  const ed = fxRank('gloam_embrace');
  if (ed) out.push({ stat: 'dmgPct', value: (ps.dread / 100) * 15 * ed });
  // Oaths.
  for (const o of ps.oaths) {
    const d = OATH_BY_ID[o.id];
    if (!d || o.broken) continue;
    out.push(...d.mods);
    if (o.id === 'unlit' && dark) out.push({ stat: 'dmgPct', value: 35 }, { stat: 'critChance', value: 10 });
    if (o.id === 'iron') {
      out.push({ stat: 'willPct', value: -100 });
      const mh = ps.equipment.mainhand;
      const b = mh ? equipBase(mh) : null;
      if (b && b.kind === 'weapon' && b.hands === 2 && b.tags.includes('melee')) out.push({ stat: 'attackSpeedPct', value: 15 });
    }
  }
  return out;
}

export function progressionFx(g: Game): { id: string; vals: number[] }[] {
  const ps = g.ps;
  const out: { id: string; vals: number[] }[] = [];
  for (const [id, rank] of Object.entries(ps.talents)) {
    const t = TALENT_BY_ID[id];
    if (!t || t.kind !== 'passive' || !t.fx) continue;
    out.push({ id: t.fx, vals: t.fx === 'shatter' ? [25 * rank] : [rank] });
  }
  for (const o of ps.oaths) {
    const d = OATH_BY_ID[o.id];
    if (d && !o.broken) out.push({ id: d.fx, vals: [1] });
  }
  return out;
}

export type LearnFail = 'points' | 'tier' | 'max' | null;

export function canLearn(g: Game, id: string): LearnFail {
  const t = TALENT_BY_ID[id];
  if (!t) return 'max';
  const rank = g.ps.talents[id] ?? 0;
  if (rank >= t.maxRank) return 'max';
  if (g.ps.talentPoints <= 0) return 'points';
  if (pathPoints(g.ps.talents, t.path) < TIER_REQ[t.tier]) return 'tier';
  return null;
}

export function learnTalent(g: Game, id: string): boolean {
  if (canLearn(g, id)) return false;
  const t = TALENT_BY_ID[id];
  g.ps.talentPoints--;
  g.ps.talents[id] = (g.ps.talents[id] ?? 0) + 1;
  if (t.kind === 'active' && !g.ps.abilitySlots.includes(id)) {
    const free = g.ps.abilitySlots.indexOf(null);
    if (free >= 0) g.ps.abilitySlots[free] = id;
  }
  g.player.statsDirty = true;
  g.events.emit('ui', { topic: 'skills' });
  g.events.emit('sound', { id: 'learn' });
  return true;
}

export function assignAbility(g: Game, slot: number, id: string | null): void {
  if (id) {
    const old = g.ps.abilitySlots.indexOf(id);
    if (old >= 0) g.ps.abilitySlots[old] = g.ps.abilitySlots[slot];
  }
  g.ps.abilitySlots[slot] = id;
  g.events.emit('ui', { topic: 'skills' });
}

/** Unlearn everything (paid at trainers). */
export function respecTalents(g: Game): void {
  let pts = 0;
  for (const r of Object.values(g.ps.talents)) pts += r;
  g.ps.talents = {};
  g.ps.talentPoints += pts;
  g.ps.abilitySlots = [null, null, null, null];
  g.player.statsDirty = true;
}

export function respecCost(g: Game): number {
  return 40 + g.ps.level * 25;
}

// ------------------------------------------------------------------ oaths

export function swearOath(g: Game, id: string): string | null {
  const ps = g.ps;
  const d = OATH_BY_ID[id];
  if (!d) return 'Unknown oath.';
  if (ps.oaths.some((o) => o.id === id && !o.broken)) return 'You already keep this oath.';
  if (ps.oaths.filter((o) => !o.broken).length >= ps.oathSlots) return 'You cannot keep any more oaths. Renounce one first.';
  if (g.player.hasStatus('oathbroken')) return 'You are Oathbroken. Atone before swearing again.';
  if (id === 'ascetic') {
    const ch = ps.equipment.chest;
    const b = ch ? equipBase(ch) : null;
    if (b && b.kind === 'armor' && b.weight !== 'light') return 'Remove your medium or heavy body armour first.';
  }
  if (id === 'unlit' && ps.lanternLit) g.toggleLantern();
  ps.oaths = ps.oaths.filter((o) => o.id !== id);
  ps.oaths.push({ id, since: g.time.hours });
  g.player.statsDirty = true;
  g.events.emit('notify', { title: d.name, text: `"${d.vow}"`, kind: 'oath' });
  g.events.emit('flash', { color: 0xffe0a0, alpha: 0.3 });
  g.events.emit('sound', { id: 'oath' });
  if (!ps.flags['oath_first_' + id]) { ps.flags['oath_first_' + id] = true; g.grantXp(60, g.player.x, g.player.y - 20); }
  return null;
}

export function breakOath(g: Game, id: string, reason: string): void {
  const ps = g.ps;
  const o = ps.oaths.find((x) => x.id === id && !x.broken);
  if (!o) return;
  ps.oaths = ps.oaths.filter((x) => x !== o);
  applyStatus(g, g.player, 'oathbroken', { source: g.player });
  g.player.statsDirty = true;
  g.events.emit('notify', { title: 'Oath Broken', text: `${OATH_BY_ID[id]?.name}: ${reason}`, kind: 'warning' });
  g.events.emit('sound', { id: 'oathbreak' });
}

export function atoneCost(g: Game): { silver: number; emberstone: number } {
  return { silver: 60 + g.ps.level * 15, emberstone: 1 };
}

export function atone(g: Game, withEmberstone: boolean): boolean {
  const ps = g.ps;
  if (!g.player.hasStatus('oathbroken')) return false;
  const c = atoneCost(g);
  if (withEmberstone) {
    if ((ps.materials.emberstone ?? 0) < 1) return false;
    ps.materials.emberstone--;
    if (ps.materials.emberstone <= 0) delete ps.materials.emberstone;
  } else {
    if (ps.silver < c.silver) return false;
    ps.silver -= c.silver;
  }
  g.removeStatusFrom(g.player, 'oathbroken');
  g.events.emit('log', { text: 'You kneel and are forgiven. The stone is warm again.', kind: 'info' });
  return true;
}

// ------------------------------------------------------------------ per tick

let strainT = 0;
let stormT = 0;
let moveT = 0;

export function updateProgression(g: Game, dt: number): void {
  const ps = g.ps;
  const p = g.player;
  if (p.dead) return;
  // Lamplighter: the light must not go out at night.
  if (ps.oaths.some((o) => o.id === 'lamplighter' && !o.broken)) {
    if (g.time.isNight && !ps.lanternLit && !g.inDungeon) {
      strainT += dt;
      if (strainT > 15 && strainT - dt <= 15) g.events.emit('log', { text: 'Your vow strains. Light your lantern!', kind: 'warn' });
      if (strainT > 20) { breakOath(g, 'lamplighter', 'Your light went out in the night.'); strainT = 0; }
    } else strainT = Math.max(0, strainT - dt * 2);
  }
  // Call the Storm.
  if (p.hasStatus('stormcall')) {
    stormT -= dt;
    if (stormT <= 0) {
      stormT = 0.6;
      const near = g.actorsNear(p.x, p.y, 150).filter((a) => !a.dead && g.hostile(p, a));
      if (near.length) {
        const t = near[Math.floor(g.rng.next() * near.length)];
        g.lightningStrike(t.x, t.y, p, 8 + p.level * 3 * (1 + (p.stats.dmg_storm + p.stats.spellPct) / 100));
      }
    }
  }
  // Static Charge builds while moving.
  if ((ps.talents.storm_static ?? 0) > 0) {
    if (Math.hypot(p.vx, p.vy) > 30) {
      moveT += dt;
      if (moveT > 3 && !p.hasStatus('static')) applyStatus(g, p, 'static', { source: p });
    } else moveT = 0;
  }
}


export { DARK };
