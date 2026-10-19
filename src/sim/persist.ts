import type { Game } from './game';

/**
 * World systems register their save/load functions here; the Game's
 * `saveExtra` / `loadExtra` hooks gather them into one block of the save file.
 */
export interface Persistable {
  key: string;
  save: () => unknown;
  load: (d: unknown) => void;
}

export function persistFor(g: Game): Persistable[] {
  const anyG = g as Game & { __persist?: Persistable[] };
  if (!anyG.__persist) {
    const parts: Persistable[] = [];
    anyG.__persist = parts;
    g.saveExtra = () => Object.fromEntries(parts.map((p) => [p.key, p.save()]));
    g.loadExtra = (d) => {
      for (const p of parts) if (d && d[p.key] !== undefined) p.load(d[p.key]);
    };
  }
  return anyG.__persist;
}

export function registerPersist(g: Game, p: Persistable): void {
  persistFor(g).push(p);
}
