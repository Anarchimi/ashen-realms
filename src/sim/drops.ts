import type { Game } from './game';
import { Item, itemName } from './items';
import { addItem, canAdd } from './player';
import { passable } from './util';

/** Loot lying on the ground: equipment, consumables, silver and ember motes. */
export interface GroundItem {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  z: number;
  vz: number;
  item: Item | null;
  silver: number;
  ember: number;
  age: number;
  dead: boolean;
  fullWarned: boolean;
  /** Healing bloom: restores this fraction of max life. */
  heal?: number;
  /** Dropped by the player: not picked up again until they step away. */
  playerDropped?: boolean;
}

let nextId = 1;

export function spawnDrop(g: Game, x: number, y: number, item: Item | null, silver = 0, ember = 0): GroundItem {
  const ang = g.rng.next() * Math.PI * 2;
  const sp = 20 + g.rng.next() * 40;
  const d: GroundItem = {
    id: nextId++, x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, z: 4, vz: 60 + g.rng.next() * 40,
    item, silver, ember, age: 0, dead: false, fullWarned: false,
  };
  g.drops.push(d);
  return d;
}

/** What a save keeps of a ground item: loot and silver (ember motes and heal blooms are momentary). */
export interface SavedDrop {
  x: number;
  y: number;
  item: Item | null;
  silver: number;
}

export function saveDrops(list: GroundItem[]): SavedDrop[] {
  return list.filter((d) => !d.dead && !d.heal && (d.item || d.silver > 0)).map((d) => ({ x: d.x, y: d.y, item: d.item, silver: d.silver }));
}

/** Ground items restored from a save: settled, and pickable at once. */
export function restoreDrops(saved: SavedDrop[] | undefined): GroundItem[] {
  return (saved ?? []).filter((s) => s && Number.isFinite(s.x) && Number.isFinite(s.y) && (s.item || s.silver > 0)).map((s) => ({
    id: nextId++, x: s.x, y: s.y, vx: 0, vy: 0, z: 0, vz: 0, item: s.item, silver: s.silver ?? 0, ember: 0, age: 1, dead: false, fullWarned: false,
  }));
}

export function updateDrops(g: Game, dt: number): void {
  const p = g.player;
  for (const d of g.drops) {
    if (d.dead) continue;
    d.age += dt;
    // Pop physics.
    if (d.z > 0 || d.vz > 0) {
      d.vz -= 260 * dt;
      d.z += d.vz * dt;
      const nx = d.x + d.vx * dt, ny = d.y + d.vy * dt;
      if (passable(g.map, nx, ny)) { d.x = nx; d.y = ny; } else { d.vx *= -0.3; d.vy *= -0.3; }
      if (d.z <= 0) {
        d.z = 0;
        if (Math.abs(d.vz) > 30) { d.vz = -d.vz * 0.35; d.vx *= 0.5; d.vy *= 0.5; } else { d.vz = 0; d.vx = 0; d.vy = 0; }
      }
    }
    if (p.dead || d.age < 0.35) continue;
    const dx = p.x - d.x, dy = p.y - d.y;
    const dist = Math.hypot(dx, dy);
    if (d.playerDropped) {
      if (dist > 28) d.playerDropped = false;
      continue;
    }
    const magnet = d.heal ? 30 : d.ember > 0 || d.silver > 0 || (d.item && g.isMaterialItem(d.item)) ? 46 : 14;
    if (dist < magnet && dist > 6 && (d.ember > 0 || d.silver > 0 || dist < 14 || (d.item && g.isMaterialItem(d.item)))) {
      const pull = 160 * dt;
      d.x += (dx / dist) * Math.min(pull, dist);
      d.y += (dy / dist) * Math.min(pull, dist);
    }
    if (dist < 9) pickup(g, d);
  }
  if (g.drops.some((d) => d.dead)) g.drops = g.drops.filter((d) => !d.dead);
}

export function pickup(g: Game, d: GroundItem): void {
  if (d.dead) return;
  if (d.heal) {
    g.heal(g.player, g.player.maxHp * d.heal, true);
    g.events.emit('explosion', { x: d.x, y: d.y, radius: 10, element: 'venom' });
    d.dead = true;
    return;
  }
  if (d.ember > 0) {
    g.addFuel(d.ember);
    g.ps.dread = Math.max(0, g.ps.dread - d.ember * 1.5);
    g.events.emit('ember', { x: d.x, y: d.y, amount: d.ember });
    d.dead = true;
    return;
  }
  if (d.silver > 0) {
    g.ps.silver += d.silver;
    g.events.emit('silver', { amount: d.silver, x: d.x, y: d.y });
    g.events.emit('sound', { id: 'coins', x: d.x, y: d.y });
    d.dead = true;
    return;
  }
  if (!d.item) { d.dead = true; return; }
  if (!canAdd(g.ps, d.item)) {
    if (!d.fullWarned) {
      d.fullWarned = true;
      g.events.emit('log', { text: 'Your pack is full.', kind: 'warn' });
    }
    return;
  }
  const qty = d.item.qty;
  addItem(g.ps, d.item);
  g.events.emit('pickup', { item: d.item, qty, x: d.x, y: d.y });
  g.events.emit('log', { text: `Picked up ${itemName(d.item)}${qty > 1 ? ` ×${qty}` : ''}`, kind: 'loot' });
  g.events.emit('sound', { id: d.item.rarity === 'relic' || d.item.rarity === 'exalted' ? 'pickup_rare' : 'pickup', x: d.x, y: d.y });
  g.onItemAcquired(d.item);
  d.dead = true;
}
