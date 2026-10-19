import { signal } from '@preact/signals';
import type { Game } from '../sim/game';
import type { TutorialView } from '../sim/tutorial';

/** Shared UI state. Components read `frame.value` to refresh with the game. */
export type Screen = 'title' | 'newgame' | 'loading' | 'game' | 'load';
export type Panel = null | 'inventory' | 'character' | 'skills' | 'oaths' | 'map' | 'journal' | 'menu' | 'settings' | 'controls' | 'craft' | 'trade' | 'dialogue' | 'rest' | 'text' | 'board' | 'save' | 'death' | 'stash';

export const screen = signal<Screen>('title');
export const panel = signal<Panel>(null);
export const panelData = signal<Record<string, unknown>>({});
export const frame = signal(0);
export const uiTick = signal(0);
export const loadingText = signal('');
export const gameRef: { game: Game | null } = { game: null };

export interface Toast {
  id: number;
  title: string;
  text?: string;
  kind: string;
  t: number;
}
export const toasts = signal<Toast[]>([]);
export const logLines = signal<{ id: number; text: string; kind: string; t: number }[]>([]);
export const interactHint = signal<string | null>(null);
/** A message for the title and load screens (e.g. a save that failed to load). */
export const menuNotice = signal<string | null>(null);
export const channel = signal<{ text: string; t: number; dur: number } | null>(null);
/** The tutorial lesson the game wants shown (sim/tutorial.ts), or null. */
export const tutorialHint = signal<TutorialView | null>(null);

let toastId = 1;
export function pushToast(title: string, text: string | undefined, kind: string): void {
  const now = performance.now();
  const list = toasts.value.filter((t) => now - t.t < 6000);
  // Avoid stacking duplicates.
  if (list.some((t) => t.title === title && now - t.t < 1500)) return;
  list.push({ id: toastId++, title, text, kind, t: now });
  toasts.value = list.slice(-4);
}

let logId = 1;
export function pushLog(text: string, kind = 'info'): void {
  const now = performance.now();
  const list = logLines.value.filter((l) => now - l.t < 12000);
  list.push({ id: logId++, text, kind, t: now });
  logLines.value = list.slice(-7);
}

export function openPanel(p: Panel, data: Record<string, unknown> = {}): void {
  panelData.value = data;
  panel.value = p;
}

export function closePanel(): void {
  panel.value = null;
  panelData.value = {};
}

export function bump(): void {
  uiTick.value++;
}
