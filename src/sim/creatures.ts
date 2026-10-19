import { RNG } from '../core/rng';
import { CREATURE_BY_ID, CreatureDef, ELITE_MODS, ELITE_MOD_BY_ID } from '../data/creatures';
import { enemyLook } from '../data/looks';
import { eliteName } from '../world/names';
import { Actor, Visual } from './actor';
import { StatBlock, StatKey, addMods, emptyStats, finalize } from './stats';
import { ELEMENTS } from './types';

/** Instantiating creatures from definitions, scaled by level and rank. */

export type Rank = 'normal' | 'elite' | 'champion' | 'boss';

export const RANK_MULT: Record<Rank, { life: number; dmg: number; scale: number; xp: number }> = {
  normal: { life: 1, dmg: 1, scale: 1, xp: 1 },
  elite: { life: 2.6, dmg: 1.25, scale: 1.16, xp: 3 },
  champion: { life: 3.4, dmg: 1.4, scale: 1.26, xp: 6 },
  boss: { life: 0.5, dmg: 0.8, scale: 1, xp: 0.7 },
};

/**
 * Creature life = definition life × LIFE_SCALE × (1 + (level − 1) × LIFE_PER_LEVEL) × rank.
 * Tuned with tests/balance.test.ts: a typical build kills an equal-level normal
 * enemy in ~2–4 s, an elite in ~10–20 s and a boss in ~45–90 s.
 */
export const LIFE_SCALE = 2.4;
export const LIFE_PER_LEVEL = 0.2;
/** Resistance a named foe gains for each element it has learned from (sim/named.ts). */
export const SCAR_RES = 35;

export function creatureBaseDamage(level: number): number {
  return 4 + level * 2.3;
}

export interface SpawnOpts {
  rank?: Rank;
  mods?: string[];
  spawnKey?: string;
  name?: string;
  faction?: string;
  ownerId?: number;
  lifetime?: number;
  packId?: number;
  hidden?: boolean;
}

export function creatureVisual(def: CreatureDef): Visual {
  const look = enemyLook(def.sprite);
  if (look) {
    return {
      type: 'humanoid', look,
      weapon: def.weapon ? { key: def.weapon, length: 14, kind: def.weapon.startsWith('bow') ? 'bow' : def.weapon.startsWith('staff') ? 'staff' : def.weapon.startsWith('wand') ? 'wand' : 'blade' } : null,
      offhand: def.offhand ? { key: def.offhand, length: 10, kind: 'none' } : null,
      scale: def.scale,
    };
  }
  return { type: 'creature', sprite: def.sprite, scale: def.scale ?? 1 };
}

export function makeCreature(defId: string, x: number, y: number, level: number, rng: RNG, o: SpawnOpts = {}): Actor {
  const def = CREATURE_BY_ID[defId];
  if (!def) throw new Error('Unknown creature ' + defId);
  const rank = o.rank ?? 'normal';
  const vis = creatureVisual(def);
  const a = new Actor('creature', def.id, o.name ?? def.name, x, y, vis, def.family, o.faction ?? def.faction);
  a.level = Math.max(1, level);
  a.rank = rank;
  a.radius = def.radius * (rank === 'normal' ? 1 : RANK_MULT[rank].scale);
  a.mass = def.mass * (rank === 'normal' ? 1 : 1.5);
  a.baseSpeed = def.speed;
  vis.scale = (def.scale ?? 1) * RANK_MULT[rank].scale;
  a.spawnKey = o.spawnKey ?? '';
  a.ownerId = o.ownerId ?? 0;
  a.lifetime = o.lifetime ?? -1;
  a.hidden = o.hidden ?? false;
  for (const t of def.tags ?? []) a.tags.add(t);
  a.data.aggro = def.aggro;
  a.data.immune = def.immune ?? [];
  a.data.packId = o.packId ?? 0;
  a.data.xp = Math.round(def.xp * (1 + (a.level - 1) * 0.3) * RANK_MULT[rank].xp);
  a.data.dmgBase = creatureBaseDamage(a.level) * RANK_MULT[rank].dmg;
  a.eliteMods = o.mods ?? [];
  if (rank === 'elite' || rank === 'champion') {
    if (!o.mods) {
      // Fewer modifiers while the world is young: a level-3 champion with three of them was
      // a coin-flip death for a level-appropriate character.
      const n = rank === 'champion' ? (a.level < 8 ? rng.int(1, 2) : rng.int(2, 3)) : (a.level < 5 ? 1 : rng.int(1, 2));
      const pool = [...ELITE_MODS];
      rng.shuffle(pool);
      a.eliteMods = pool.slice(0, n).map((m) => m.id);
    }
    if (rank === 'champion' && !o.name) a.name = eliteName(rng);
    else if (rank === 'elite' && !o.name) a.name = `${ELITE_MOD_BY_ID[a.eliteMods[0]]?.name ?? ''} ${def.name}`.trim();
    a.title = def.name;
  }
  recalcCreature(a);
  a.hp = a.maxHp;
  a.stamina = a.maxStamina;
  a.will = a.maxWill;
  if (a.eliteMods.includes('shielded')) a.data.ward = a.maxHp * 0.3, a.data.wardMax = a.maxHp * 0.3;
  return a;
}

export function recalcCreature(a: Actor): void {
  const def = CREATURE_BY_ID[a.defId];
  if (!def) return;
  const s: StatBlock = emptyStats();
  const L = a.level;
  const rm = RANK_MULT[a.rank];
  s.life = def.life * LIFE_SCALE * (1 + (L - 1) * LIFE_PER_LEVEL) * rm.life * (a.data.lifeMult ?? 1);
  s.stamina = 100;
  s.staminaRegen = 30;
  s.will = 100;
  s.willRegen = 5;
  s.armor = def.armor * (1 + L * 0.12);
  s.poise = def.poise * (1 + L * 0.05);
  for (const e of ELEMENTS) {
    const v = def.res?.[e];
    if (v) s[('res_' + e) as StatKey] += v;
  }
  // Higher-level creatures gain a little resistance across the board.
  s.allRes += Math.min(20, L * 0.4);
  for (const m of a.eliteMods) {
    switch (m) {
      case 'swift': s.moveSpeedPct += 30; s.attackSpeedPct += 20; break;
      case 'armored': s.armor *= 2; s.poise *= 1.5; break;
      case 'molten': s.res_fire += 60; break;
      case 'frozen': s.res_frost += 60; break;
      case 'storming': s.res_storm += 60; break;
      case 'gloamtouched': s.res_gloam += 50; break;
      case 'regenerating': s.lifeRegen += s.life * 0.025; break;
      case 'thorned': s.thorns += 4 + L * 1.2; break;
      case 'vampiric': s.lifeSteal += 20; break;
      case 'brutal': s.dmgPct += 40; break;
    }
  }
  for (const st of a.statuses) {
    // Status stat mods for creatures (slows handled separately).
    if (st.id === 'hasted') { s.moveSpeedPct += 20; s.attackSpeedPct += 15; }
    if (st.id === 'fortified') { s.armorPct += 40; s.poise += 15; }
    if (st.id === 'chilled') { s.attackSpeedPct -= 6 * st.stacks; }
    if (st.id === 'wet') { s.res_fire += 25; s.res_storm -= 25; }
    if (st.id === 'oiled') s.res_fire -= 40;
    if (st.id === 'withered') s.res_gloam -= 5 * st.stacks;
    if (st.id === 'sundered') s.armorPct -= st.power * st.stacks;
  }
  if (a.tags.has('darkfury') && a.data.inDark) s.dmgPct += 35;
  // A named foe's scars: what hurt it most, it has learned to resist (sim/named.ts).
  for (const e of (a.data.scars as string[] | undefined) ?? []) s[('res_' + e) as StatKey] += SCAR_RES;
  addMods(s, []);
  a.stats = s;
  const before = a.derived.maxLife;
  a.derived = finalize(s);
  if (before > 1 && a.derived.maxLife !== before) a.hp = Math.min(a.derived.maxLife, a.hp * (a.derived.maxLife / before));
  a.statsDirty = false;
}

export function creatureDef(a: Actor): CreatureDef | null {
  return CREATURE_BY_ID[a.defId] ?? null;
}
