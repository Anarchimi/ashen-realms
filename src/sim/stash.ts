import type { Game } from './game';
import { Item, equipBase, simpleDef, stackLimit } from './items';
import { PlayerState, STASH_SIZE, addItem, canAdd, sortedItems } from './player';

/**
 * The stash: sixty slots kept for you at every inn (the innkeepers send things
 * on by carter, so it is one stash wherever you open it). Quest items and keys
 * stay in your pack: they belong to the journey at hand.
 */
export function stashSlots(ps: PlayerState): (Item | null)[] {
  if (!Array.isArray(ps.stash)) ps.stash = new Array(STASH_SIZE).fill(null);
  while (ps.stash.length < STASH_SIZE) ps.stash.push(null);
  return ps.stash;
}

export function canStash(it: Item): boolean {
  const k = simpleDef(it)?.kind;
  return k !== 'quest' && k !== 'key';
}

/** Put a whole stack into a list of slots, topping up matching stacks first. */
function putInto(slots: (Item | null)[], it: Item): boolean {
  const lim = stackLimit(it);
  if (lim > 1 && !it.data) {
    let room = 0;
    for (const o of slots) if (o && o.base === it.base && !o.data) room += lim - o.qty;
    if (room < it.qty && !slots.includes(null)) return false;
    for (const o of slots) {
      if (!o || o.base !== it.base || o.data || o.qty >= lim) continue;
      const take = Math.min(lim - o.qty, it.qty);
      o.qty += take;
      it.qty -= take;
      if (it.qty <= 0) return true;
    }
  }
  const i = slots.indexOf(null);
  if (i < 0) return false;
  slots[i] = it;
  return true;
}

/** Move an item from the pack into the stash. Returns why not, or null. */
export function stashItem(g: Game, uid: number): string | null {
  const ps = g.ps;
  const i = ps.inventory.findIndex((x) => x?.uid === uid);
  if (i < 0) return 'That is not in your pack.';
  const it = ps.inventory[i]!;
  if (!canStash(it)) return 'Keep that with you: it belongs to the road ahead.';
  if (!putInto(stashSlots(ps), it)) return 'The stash is full.';
  ps.inventory[i] = null;
  it.isNew = false;
  g.events.emit('ui', { topic: 'inventory' });
  return null;
}

/** Move an item from the stash into the pack. Returns why not, or null. */
export function unstashItem(g: Game, uid: number): string | null {
  const ps = g.ps;
  const slots = stashSlots(ps);
  const i = slots.findIndex((x) => x?.uid === uid);
  if (i < 0) return 'That is not in the stash.';
  const it = slots[i]!;
  if (!canAdd(ps, it)) return 'Your pack is full.';
  slots[i] = null;
  addItem(ps, it);
  g.events.emit('ui', { topic: 'inventory' });
  return null;
}

/** What "sort into stash" puts away: gear you are not wearing, trophies, sigils, maps and recipes. */
export function stashWorthy(it: Item): boolean {
  if (!canStash(it) || it.bound) return false;
  if (equipBase(it)) return true;
  const s = simpleDef(it);
  return !!s && (s.kind === 'misc' || s.kind === 'recipe') && it.base !== 'cinderheart';
}

/** Put away everything stash-worthy that fits, then tidy the stash. Returns how many items moved. */
export function sortIntoStash(g: Game): number {
  const ps = g.ps;
  let n = 0;
  for (const it of [...ps.inventory]) {
    if (!it || !stashWorthy(it)) continue;
    if (!stashItem(g, it.uid)) n++;
  }
  sortStash(ps);
  return n;
}

/** Merge stacks and order the stash like the pack's Sort. */
export function sortStash(ps: PlayerState): void {
  const merged = sortedItems(stashSlots(ps));
  ps.stash = new Array(STASH_SIZE).fill(null);
  merged.forEach((it, i) => { if (i < STASH_SIZE) ps.stash[i] = it; });
}
