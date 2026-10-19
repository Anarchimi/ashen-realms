import type { Actor } from './actor';
import type { Game } from './game';

/**
 * Dialogue trees are built on demand from closures, so they always reflect
 * the current world state. Systems (quests, factions) add topics through
 * topic providers.
 */
export interface DialogueOption {
  label: string;
  /** Builds the next node; returning null closes the conversation. */
  next?: () => DialogueNode | null;
  disabled?: boolean;
  hint?: string;
  kind?: 'quest' | 'trade' | 'service' | 'talk' | 'leave';
}

export interface DialogueNode {
  speaker: string;
  title?: string;
  text: string;
  options: DialogueOption[];
}

export type TopicProvider = (g: Game, npc: Actor) => DialogueOption[];

// Kept per game, so a retired game (and its world) is not held alive by a module-level list.
const providers = new WeakMap<Game, TopicProvider[]>();

export function addTopicProvider(g: Game, p: TopicProvider): void {
  const list = providers.get(g) ?? [];
  if (!list.includes(p)) list.push(p);
  providers.set(g, list);
}

export function extraTopics(g: Game, npc: Actor): DialogueOption[] {
  const out: DialogueOption[] = [];
  for (const p of providers.get(g) ?? []) out.push(...p(g, npc));
  return out;
}

/** A node that says something and returns to `back`. */
export function say(speaker: string, title: string | undefined, text: string, back: () => DialogueNode | null, more: DialogueOption[] = []): DialogueNode {
  return { speaker, title, text, options: [...more, { label: 'Let me ask something else.', next: back, kind: 'talk' }] };
}
