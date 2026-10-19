import type { Actor } from './actor';
import type { Item } from './items';
import type { TutorialView } from './tutorial';
import type { Element } from './types';

/** Everything the simulation tells the outside world (render, audio, UI). */
export interface GameEvents {
  hit: { target: Actor; attackerId: number; amount: number; crit: boolean; element: Element; kind: string; blocked: boolean; x: number; y: number; dot: boolean };
  heal: { target: Actor; amount: number };
  death: { actor: Actor; killerId: number };
  dodge: { actor: Actor; perfect: boolean };
  parry: { actor: Actor; attackerId: number };
  block: { actor: Actor; broken: boolean };
  swing: { actor: Actor; angle: number; arc: number; reach: number; dir: number; dur: number; thrust: boolean; heavy: boolean };
  explosion: { x: number; y: number; radius: number; element: Element | 'light' | 'blood' };
  status: { target: Actor; id: string; applied: boolean };
  pickup: { item: Item; qty: number; x: number; y: number };
  silver: { amount: number; x: number; y: number };
  xp: { amount: number; x: number; y: number };
  levelup: { level: number };
  log: { text: string; kind?: 'info' | 'warn' | 'loot' | 'quest' | 'lore' | 'combat' | 'world' };
  notify: { title: string; text?: string; kind?: 'discovery' | 'quest' | 'level' | 'relic' | 'echo' | 'warning' | 'oath' | 'region' };
  sound: { id: string; x?: number; y?: number; vol?: number };
  shake: { amount: number };
  flash: { color: number; alpha: number };
  mapchange: { mapId: string };
  lantern: { lit: boolean };
  flare: { x: number; y: number; radius: number };
  spawn: { actor: Actor };
  ui: { topic: string };
  interactHint: { text: string | null };
  ember: { x: number; y: number; amount: number };
  openUI: { kind: string; data?: Record<string, unknown> };
  arc: { x1: number; y1: number; x2: number; y2: number; color: number };
  channel: { text: string; t: number; dur: number } | null;
  death_player: { cause: string };
  bark: { actor: Actor; text: string };
  /** Something falls from the sky to this spot (an ember-fall). */
  streak: { x: number; y: number };
  /** A word of combat feedback over a spot (AMBUSH, GUARD BROKEN...). */
  callout: { x: number; y: number; text: string; color: number };
  /** The tutorial lesson to show now, or null for none (sim/tutorial.ts). */
  tutorial: TutorialView | null;
}
