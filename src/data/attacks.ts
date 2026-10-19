import { WeaponClass } from './items';

/**
 * Weapon attack patterns. Each step is one swing/thrust of a combo. Timings
 * (seconds) are divided by the wielder's attack speed.
 */
export interface AttackStep {
  kind: 'swing' | 'thrust' | 'smash' | 'shoot' | 'bolt';
  windup: number;
  active: number;
  recovery: number;
  /** Total swing arc in radians, centred on the aim direction. */
  arc: number;
  /** Multiplier on the weapon's reach. */
  reach: number;
  /** Thrust half-width in pixels. */
  width: number;
  dmg: number;
  knock: number;
  poise: number;
  /** Pixels moved forward during windup+active. */
  lunge: number;
  moveMult: number;
  stamina: number;
  /** Swing direction: 1 = clockwise (left to right when facing up). */
  dir: 1 | -1;
  /** Radius of an impact burst at the end of the reach (smashes). */
  burst?: number;
}

const S = (s: Partial<AttackStep> & Pick<AttackStep, 'kind'>): AttackStep => ({
  windup: 0.1, active: 0.1, recovery: 0.2, arc: 2.2, reach: 1, width: 7, dmg: 1, knock: 90, poise: 10, lunge: 6,
  moveMult: 0.35, stamina: 8, dir: 1, ...s,
});

export const WEAPON_PATTERNS: Record<WeaponClass | 'unarmed', AttackStep[]> = {
  unarmed: [
    S({ kind: 'thrust', windup: 0.06, active: 0.07, recovery: 0.14, dmg: 1, width: 7, knock: 60, poise: 6, stamina: 5 }),
    S({ kind: 'thrust', windup: 0.06, active: 0.07, recovery: 0.14, dmg: 1, width: 7, knock: 60, poise: 6, stamina: 5 }),
    S({ kind: 'thrust', windup: 0.1, active: 0.08, recovery: 0.24, dmg: 1.6, width: 8, knock: 140, poise: 14, stamina: 8, lunge: 10 }),
  ],
  dagger: [
    S({ kind: 'thrust', windup: 0.05, active: 0.07, recovery: 0.12, dmg: 0.85, width: 6, knock: 40, poise: 5, stamina: 5, lunge: 5 }),
    S({ kind: 'swing', windup: 0.05, active: 0.08, recovery: 0.12, arc: 1.6, dmg: 0.85, knock: 40, poise: 5, stamina: 5, dir: -1 }),
    S({ kind: 'thrust', windup: 0.07, active: 0.08, recovery: 0.2, dmg: 1.35, width: 7, knock: 90, poise: 10, stamina: 7, lunge: 12 }),
  ],
  sword: [
    S({ kind: 'swing', arc: 2.1, dmg: 1, dir: 1 }),
    S({ kind: 'swing', arc: 2.1, dmg: 1, dir: -1 }),
    S({ kind: 'thrust', windup: 0.12, active: 0.1, recovery: 0.26, dmg: 1.45, width: 8, knock: 150, poise: 18, lunge: 14, stamina: 10 }),
  ],
  sabre: [
    S({ kind: 'swing', windup: 0.07, active: 0.08, recovery: 0.15, arc: 2.2, dmg: 0.9, dir: 1, stamina: 6 }),
    S({ kind: 'swing', windup: 0.07, active: 0.08, recovery: 0.15, arc: 2.2, dmg: 0.9, dir: -1, stamina: 6 }),
    S({ kind: 'swing', windup: 0.08, active: 0.09, recovery: 0.2, arc: 2.6, dmg: 1.2, dir: 1, stamina: 8, lunge: 10 }),
    S({ kind: 'swing', windup: 0.1, active: 0.1, recovery: 0.26, arc: 3.4, dmg: 1.35, dir: -1, stamina: 9, knock: 130 }),
  ],
  longsword: [
    S({ kind: 'swing', windup: 0.11, active: 0.1, recovery: 0.2, arc: 2.3, dmg: 1, dir: 1 }),
    S({ kind: 'swing', windup: 0.11, active: 0.1, recovery: 0.2, arc: 2.3, dmg: 1, dir: -1 }),
    S({ kind: 'swing', windup: 0.16, active: 0.12, recovery: 0.3, arc: 3.0, dmg: 1.6, dir: 1, knock: 170, poise: 22, lunge: 12, stamina: 12 }),
  ],
  greatsword: [
    S({ kind: 'swing', windup: 0.2, active: 0.13, recovery: 0.3, arc: 3.2, dmg: 1, dir: 1, knock: 170, poise: 24, stamina: 15, moveMult: 0.2 }),
    S({ kind: 'swing', windup: 0.2, active: 0.13, recovery: 0.32, arc: 3.2, dmg: 1.1, dir: -1, knock: 170, poise: 24, stamina: 15, moveMult: 0.2 }),
    S({ kind: 'smash', windup: 0.3, active: 0.1, recovery: 0.42, arc: 1.0, dmg: 1.8, knock: 240, poise: 45, stamina: 20, moveMult: 0.1, burst: 22, lunge: 10 }),
  ],
  axe: [
    S({ kind: 'swing', windup: 0.12, active: 0.1, recovery: 0.22, arc: 1.9, dmg: 1.05, dir: 1, poise: 14 }),
    S({ kind: 'swing', windup: 0.14, active: 0.1, recovery: 0.28, arc: 2.0, dmg: 1.35, dir: -1, poise: 20, knock: 130, stamina: 10 }),
  ],
  greataxe: [
    S({ kind: 'swing', windup: 0.24, active: 0.13, recovery: 0.34, arc: 2.9, dmg: 1.1, dir: 1, knock: 200, poise: 34, stamina: 17, moveMult: 0.18 }),
    S({ kind: 'smash', windup: 0.34, active: 0.1, recovery: 0.46, arc: 1.0, dmg: 1.9, knock: 260, poise: 55, stamina: 22, moveMult: 0.1, burst: 24, lunge: 8 }),
  ],
  mace: [
    S({ kind: 'swing', windup: 0.13, active: 0.1, recovery: 0.22, arc: 1.8, dmg: 1, dir: 1, poise: 22, knock: 140 }),
    S({ kind: 'smash', windup: 0.2, active: 0.09, recovery: 0.3, arc: 1.0, dmg: 1.45, poise: 34, knock: 190, stamina: 11, burst: 14 }),
  ],
  warhammer: [
    S({ kind: 'smash', windup: 0.34, active: 0.1, recovery: 0.42, arc: 1.2, dmg: 1.25, knock: 260, poise: 55, stamina: 20, moveMult: 0.12, burst: 26, lunge: 6 }),
    S({ kind: 'swing', windup: 0.28, active: 0.14, recovery: 0.4, arc: 3.0, dmg: 1.1, dir: -1, knock: 230, poise: 45, stamina: 18, moveMult: 0.15 }),
  ],
  spear: [
    S({ kind: 'thrust', windup: 0.1, active: 0.1, recovery: 0.2, dmg: 1, width: 6, knock: 110, poise: 12, lunge: 6 }),
    S({ kind: 'thrust', windup: 0.1, active: 0.1, recovery: 0.2, dmg: 1, width: 6, knock: 110, poise: 12, lunge: 6 }),
    S({ kind: 'thrust', windup: 0.16, active: 0.12, recovery: 0.3, dmg: 1.6, width: 8, knock: 200, poise: 26, lunge: 22, stamina: 12, reach: 1.15 }),
  ],
  halberd: [
    S({ kind: 'swing', windup: 0.22, active: 0.13, recovery: 0.32, arc: 3.0, dmg: 1, dir: 1, knock: 180, poise: 28, stamina: 15, moveMult: 0.2 }),
    S({ kind: 'thrust', windup: 0.18, active: 0.12, recovery: 0.32, dmg: 1.5, width: 8, knock: 220, poise: 30, lunge: 16, stamina: 14, reach: 1.1 }),
  ],
  scepter: [
    S({ kind: 'swing', windup: 0.12, active: 0.1, recovery: 0.22, arc: 1.8, dmg: 1, dir: 1, poise: 16 }),
    S({ kind: 'smash', windup: 0.18, active: 0.09, recovery: 0.3, arc: 1.0, dmg: 1.4, poise: 26, burst: 20, stamina: 10 }),
  ],
  // A bolt costs no stamina, ignores armour and flies 230 px: it hits for 0.65 of the weapon's damage
  // (at 1.0 a staff out-damaged a longsword twofold before any spell).
  staff: [S({ kind: 'bolt', windup: 0.14, active: 0.04, recovery: 0.26, dmg: 0.65, stamina: 0, moveMult: 0.45, lunge: 0 })],
  wand: [S({ kind: 'bolt', windup: 0.07, active: 0.03, recovery: 0.16, dmg: 0.65, stamina: 0, moveMult: 0.7, lunge: 0 })],
  bow: [S({ kind: 'shoot', windup: 0.12, active: 0.03, recovery: 0.16, dmg: 1, stamina: 3, moveMult: 0.5, lunge: 0 })],
  longbow: [S({ kind: 'shoot', windup: 0.16, active: 0.03, recovery: 0.2, dmg: 1, stamina: 3, moveMult: 0.45, lunge: 0 })],
  crossbow: [S({ kind: 'shoot', windup: 0.08, active: 0.03, recovery: 0.75, dmg: 1, stamina: 4, moveMult: 0.6, lunge: 0 })],
};

/** Heavy (charged) attacks for two-handed melee weapons on the secondary button. */
export const HEAVY_ATTACK: AttackStep = S({
  kind: 'swing', windup: 0.05, active: 0.16, recovery: 0.4, arc: 4.2, dmg: 2.4, knock: 300, poise: 70, stamina: 26, moveMult: 0.1, lunge: 16, dir: 1,
});

/**
 * Roll strikes: an attack pressed as a roll ends. One-handers lunge with a
 * quick thrust, polearms reach farther, two-handers sweep up out of the roll.
 */
const ROLL_THRUST = S({ kind: 'thrust', windup: 0.05, active: 0.1, recovery: 0.22, dmg: 1.25, width: 8, knock: 110, poise: 16, lunge: 16, stamina: 8 });
const ROLL_POLE = S({ kind: 'thrust', windup: 0.06, active: 0.11, recovery: 0.24, dmg: 1.35, width: 7, knock: 150, poise: 20, lunge: 18, stamina: 9, reach: 1.15 });
const ROLL_SWEEP = S({ kind: 'swing', windup: 0.12, active: 0.13, recovery: 0.34, arc: 2.6, dmg: 1.5, knock: 200, poise: 34, lunge: 12, stamina: 14, moveMult: 0.2 });

export function rollStrikeFor(cls: WeaponClass | 'unarmed'): AttackStep {
  if (cls === 'spear') return ROLL_POLE;
  if (cls === 'greatsword' || cls === 'greataxe' || cls === 'warhammer' || cls === 'halberd') return ROLL_SWEEP;
  return ROLL_THRUST;
}

export const COMBO_WINDOW = 0.32;
/** Bow draw: seconds to reach full power. */
export const BOW_FULL_DRAW = 0.75;
