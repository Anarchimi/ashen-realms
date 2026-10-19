import type { HumanoidLook } from '../render/art/humanoid';
import { Derived, StatBlock, emptyStats, finalize } from './stats';
import { ActorKind, Family } from './types';

export type ActionKind = 'attack' | 'dodge' | 'cast' | 'block' | 'stagger' | 'stun' | 'interact' | 'channel' | 'charge' | 'leap' | 'recover' | 'draw';

export interface ActionState {
  kind: ActionKind;
  t: number;
  dur: number;
  dirX: number;
  dirY: number;
  moveMult: number;
  lockFacing: boolean;
  /** Ids of actors already hit by this action. */
  hit: Set<number>;
  /** Free-form payload: attack spec, ability id, combo step... */
  data?: any;
  /** Earliest time a dodge may cancel this action. */
  cancelAt?: number;
}

export interface StatusInst {
  id: string;
  stacks: number;
  time: number;
  power: number;
  sourceId: number;
  tick: number;
}

export interface WeaponVisual {
  key: string;
  /** Pixel length of the in-hand sprite; used for swing trails. */
  length: number;
  kind: 'blade' | 'blunt' | 'axe' | 'polearm' | 'bow' | 'crossbow' | 'staff' | 'wand' | 'claw' | 'none';
}

export type Visual =
  | { type: 'humanoid'; look: HumanoidLook; weapon: WeaponVisual | null; offhand: WeaponVisual | null; scale?: number }
  | { type: 'creature'; sprite: string; scale: number };

let nextId = 1;
export function resetActorIds(n = 1): void {
  nextId = n;
}

export class Actor {
  readonly id: number;
  name: string;
  kind: ActorKind;
  defId: string;
  family: Family;
  faction: string;
  level = 1;
  x: number;
  y: number;
  /** Position at the start of the latest simulation step (the renderer interpolates from it). */
  prevX: number;
  prevY: number;
  vx = 0;
  vy = 0;
  radius = 5;
  mass = 1;
  facing = Math.PI / 2;
  moveX = 0;
  moveY = 0;
  /** Base movement speed in px/s before stats. */
  baseSpeed = 80;
  hp = 100;
  stamina = 100;
  will = 50;
  /** Aggregated raw stats (before finalize). */
  stats: StatBlock = emptyStats();
  derived: Derived = finalize(emptyStats());
  statsDirty = true;
  statuses: StatusInst[] = [];
  action: ActionState | null = null;
  cooldowns = new Map<string, number>();
  invuln = 0;
  hitFlash = 0;
  poiseDamage = 0;
  staminaDelay = 0;
  dead = false;
  deathTime = 0;
  /** Seconds since the actor last took or dealt damage. */
  combatTimer = 99;
  visual: Visual;
  visualVersion = 0;
  alpha = 1;
  /** Elite / boss display. */
  rank: 'normal' | 'elite' | 'champion' | 'boss' = 'normal';
  eliteMods: string[] = [];
  title = '';
  /** AI brain state (opaque to everything but ai/*). */
  brain: any = null;
  targetId = 0;
  homeX = 0;
  homeY = 0;
  /** Persistence link (settlement NPC id, POI spawn key...). */
  spawnKey = '';
  tags = new Set<string>();
  /** Last attacker (for kill credit and retaliation). */
  lastHitBy = 0;
  /** Accumulated in-light timer for Gloamspawn exposure etc. */
  inLight = 0;
  /** Burrowed/hidden ambushers. */
  hidden = false;
  /** Summoned creatures expire. */
  lifetime = -1;
  ownerId = 0;
  /** NPC dialogue / merchant ids. */
  npc: { role: string; dialogue: string; merchant?: string; settlementId?: number; questGiver?: boolean; homeBuilding?: number } | null = null;
  /** Free-form per-actor data used by systems. */
  data: Record<string, any> = {};

  constructor(kind: ActorKind, defId: string, name: string, x: number, y: number, visual: Visual, family: Family = 'human', faction = 'neutral') {
    this.id = nextId++;
    this.kind = kind;
    this.defId = defId;
    this.name = name;
    this.x = x;
    this.y = y;
    this.prevX = x;
    this.prevY = y;
    this.homeX = x;
    this.homeY = y;
    this.visual = visual;
    this.family = family;
    this.faction = faction;
  }

  get isPlayer(): boolean {
    return this.kind === 'player';
  }
  get maxHp(): number {
    return this.derived.maxLife;
  }
  get maxStamina(): number {
    return this.derived.maxStamina;
  }
  get maxWill(): number {
    return this.derived.maxWill;
  }
  hasStatus(id: string): boolean {
    for (const s of this.statuses) if (s.id === id) return true;
    return false;
  }
  status(id: string): StatusInst | undefined {
    for (const s of this.statuses) if (s.id === id) return s;
    return undefined;
  }
  get busy(): boolean {
    return this.action !== null;
  }
  get speed(): number {
    return this.baseSpeed * this.derived.moveSpeed;
  }
  cooldown(id: string): number {
    return this.cooldowns.get(id) ?? 0;
  }
}
