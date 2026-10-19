import { RNG, hash2 } from '../core/rng';
import { OBJ_BY_ID } from '../world/defs';
import { TILE } from '../world/tilemap';
import type { Actor } from './actor';
import { spawnDrop } from './drops';
import type { Game } from './game';
import { rollLoot } from './loot';

/**
 * Mimics: the Gloam learned that people open boxes. Some plain wooden chests
 * (never iron or Auric ones, and none in the gentlest regions) are Gloamspawn
 * waiting to be opened.
 *  - Opening one springs it, and it gets the first bite.
 *  - A Flare springs any mimic it washes over, stunned and Exposed.
 *  - An open lantern held within a few tiles sometimes catches it drooling
 *    (the renderer shows it; `mimicTell` says where).
 *  - Killed, it gives up what a rich chest would.
 * Which chests are mimics is fixed by the world seed, the map and the tile.
 */
export const MIMIC_CHANCE = 0.07;
export const MIMIC_MIN_LEVEL = 4;

export function isMimic(g: Game, tx: number, ty: number): boolean {
  const map = g.map;
  if (!map.inBounds(tx, ty)) return false;
  const o = map.objAt(tx, ty);
  if (!o || OBJ_BY_ID[o]?.key !== 'chest' || map.getState(tx, ty) === 1) return false;
  if (g.levelAt(tx * TILE + 8, ty * TILE + 8) < MIMIC_MIN_LEVEL) return false;
  return new RNG(hash2(tx, ty, g.world.macro.seedNum ^ 0x3131 ^ (g.mapSeed() * 17))).next() < MIMIC_CHANCE;
}

/** Mimic chests within `r` tiles of a point on the current map. */
export function mimicsNear(g: Game, x: number, y: number, r: number): [number, number][] {
  const out: [number, number][] = [];
  const cx = Math.floor(x / TILE), cy = Math.floor(y / TILE);
  for (let ty = cy - r; ty <= cy + r; ty++) {
    for (let tx = cx - r; tx <= cx + r; tx++) {
      if ((tx - cx) ** 2 + (ty - cy) ** 2 > r * r) continue;
      if (isMimic(g, tx, ty)) out.push([tx, ty]);
    }
  }
  return out;
}

/** The tell: mimics an open lantern within 4 tiles can catch drooling. */
export function mimicTell(g: Game): [number, number][] {
  if (!g.ps.lanternLit || g.ps.lanternShutter) return [];
  return mimicsNear(g, g.player.x, g.player.y, 4);
}

/** A mimic chest becomes a mimic: the chest is gone, and something with teeth is here. */
export function springMimic(g: Game, tx: number, ty: number, surprised: boolean): Actor {
  const x = tx * TILE + 8, y = ty * TILE + 8;
  g.map.setObj(tx, ty, 0);
  const level = g.levelAt(x, y);
  const a = g.spawnCreature('mimic', x, y, level, { spawnKey: 'mimic' });
  a.data.mimic = true;
  a.data.noLoot = true;
  a.data.provoked = true;
  a.targetId = g.player.id;
  a.facing = Math.atan2(g.player.y - y, g.player.x - x);
  if (surprised) {
    // Caught in the Flare's light: it cannot keep up the pretence.
    g.applyStatusTo(a, 'stunned', null, 1, 1.5);
    g.applyStatusTo(a, 'exposed', null, 1, 3);
  } else if (a.brain) {
    // It has been waiting for this: it gets the first bite.
    a.brain.think = 0;
    a.cooldowns.clear();
  }
  g.events.emit('callout', { x, y: y - 26, text: 'MIMIC!', color: 0xe070ff });
  g.events.emit('sound', { id: 'ambush', x, y });
  g.events.emit('explosion', { x, y: y - 4, radius: 12, element: 'gloam' });
  g.recordDeed('mimic', 1);
  return a;
}

export function installMimics(g: Game): void {
  const prevTrap = g.chestTrap;
  g.chestTrap = (tx, ty) => {
    if (isMimic(g, tx, ty)) { springMimic(g, tx, ty, false); return true; }
    return prevTrap ? prevTrap(tx, ty) : false;
  };
  const prevFlare = g.onFlare;
  g.onFlare = (x, y, r) => {
    if (prevFlare) prevFlare(x, y, r);
    for (const [tx, ty] of mimicsNear(g, x, y, Math.ceil(r / TILE))) springMimic(g, tx, ty, true);
  };
  const prevKill = g.onKill;
  g.onKill = (a) => {
    prevKill(a);
    if (!a.data.mimic) return;
    // What it was guarding all along: a rich chest's worth.
    const rng = new RNG(hash2(Math.floor(a.x), Math.floor(a.y), g.world.macro.seedNum ^ 0x31c1));
    const r = rollLoot(rng, { ilvl: a.level, rank: 'chest_rich', lootRarity: g.player.stats.lootRarity, silverFind: g.player.stats.silverPct, foundRelics: new Set(g.ps.foundRelics), dice: g.hasPlayerFx('dice') });
    for (const it of r.items) spawnDrop(g, a.x, a.y, it);
    if (r.silver > 0) spawnDrop(g, a.x, a.y, null, r.silver);
  };
}
