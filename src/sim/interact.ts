import { dist } from '../core/math';
import { RNG, hash2 } from '../core/rng';
import { OBJ_BY_ID, O } from '../world/defs';
import { TILE } from '../world/tilemap';
import type { Game } from './game';
import { createSimple, itemName } from './items';
import { LootRank, rollLoot } from './loot';
import { spawnDrop } from './drops';
import { equipBase } from './items';

/**
 * Interacting with the world: containers, harvest nodes, fires, shrines,
 * beacons, braziers, caches and the rest. Channelled actions show a bar.
 */
export interface InteractTarget {
  kind: 'obj' | 'npc' | 'remnant' | 'hook';
  tx: number;
  ty: number;
  objId: number;
  npcId?: number;
  text: string;
  /** Seconds to channel (0 = instant). */
  time: number;
  /** For 'hook' targets supplied by world systems: what interacting does. */
  act?: () => void;
}

export function findInteract(g: Game): InteractTarget | null {
  const p = g.player;
  const map = g.map;
  let best: InteractTarget | null = null, bd = 26;
  const fx = p.x + Math.cos(p.facing) * 5, fy = p.y + Math.sin(p.facing) * 5;
  // NPCs first.
  for (const a of g.actorsNear(p.x, p.y, 30)) {
    if (a.dead || !a.npc || g.hostile(p, a)) continue;
    const d = dist(fx, fy, a.x, a.y);
    if (d < bd) { bd = d; best = { kind: 'npc', tx: 0, ty: 0, objId: 0, npcId: a.id, text: `Talk to ${a.name}${a.title && a.title !== a.name ? ' (' + a.title + ')' : ''}`, time: 0 }; }
  }
  if (best) return best;
  // World systems may offer targets that are not map objects (Umbral caches).
  const extra = g.extraInteract ? g.extraInteract(fx, fy) : null;
  if (extra) return extra;
  bd = 22;
  const tx0 = Math.floor((p.x - 24) / TILE), tx1 = Math.floor((p.x + 24) / TILE);
  const ty0 = Math.floor((p.y - 24) / TILE), ty1 = Math.floor((p.y + 24) / TILE);
  for (let ty = ty0; ty <= ty1; ty++) {
    for (let tx = tx0; tx <= tx1; tx++) {
      if (!map.inBounds(tx, ty)) continue;
      const i = ty * map.w + tx;
      const o = map.obj[i];
      if (!o) continue;
      const def = OBJ_BY_ID[o];
      const st = map.objState.get(i);
      let text = '';
      let time = 0;
      if (def.harvest) {
        if (st !== undefined && st > g.time.hours) continue;
        if (def.nocturnal && !g.time.isNight) continue;
        const verb = def.kind === 'tree' ? 'Chop' : def.kind === 'ore' || def.kind === 'rock' ? 'Mine' : def.kind === 'herb' ? 'Gather' : 'Gather';
        text = `${verb} ${def.name}`;
        time = harvestTime(g, def.harvest.time, def.harvest.tool);
      } else if (def.interact) {
        const r = describe(g, def.interact, def.name, st, def.key);
        if (!r) continue;
        text = r.text;
        time = r.time;
      } else continue;
      const cx = tx * TILE + 8, cy = ty * TILE + (def.tall ? 12 : 8);
      const d = dist(fx, fy, cx, cy);
      if (d < bd) { bd = d; best = { kind: 'obj', tx, ty, objId: o, text, time }; }
    }
  }
  return best;
}

function harvestTime(g: Game, base: number, tool?: 'axe' | 'pick'): number {
  const it = g.ps.equipment.mainhand;
  const b = it ? equipBase(it) : null;
  let m = 1;
  if (b && b.kind === 'weapon') {
    if (tool === 'axe' && (b.wclass === 'axe' || b.wclass === 'greataxe')) m = 0.5;
    if (tool === 'pick' && (b.wclass === 'mace' || b.wclass === 'warhammer')) m = 0.6;
  }
  return base * m;
}

function describe(g: Game, kind: string, name: string, st: number | undefined, key: string): { text: string; time: number } | null {
  switch (kind) {
    case 'chest': return st === 1 ? null : { text: `Open ${name}`, time: 0.25 };
    case 'search': return st === 1 ? null : { text: 'Search the remains', time: 0.7 };
    case 'break': return { text: `Smash ${name}`, time: 0 };
    case 'campfire': return st === 2 ? { text: 'Rekindle the fire', time: 0.8 } : { text: 'Rest at the fire', time: 0 };
    case 'kindle': return { text: 'Kindle a fire', time: 1 };
    case 'hearth': return st === 2 ? { text: 'Examine the dead hearth', time: 0 } : { text: 'Rest by the hearthfire', time: 0 };
    // Wall torches burn unless snuffed (state 2); braziers are cold until lit (state 1).
    case 'brazier': return (key === 'sconce' ? st !== 2 : st === 1) ? null : { text: `Light the ${name.toLowerCase()}`, time: 0.4 };
    case 'shrine': return { text: 'Pray at the shrine', time: 0.9 };
    case 'oathstone': return { text: 'Kneel at the Oathstone', time: 0 };
    case 'beacon': return st === 1 ? { text: 'Rest at the beacon', time: 0 } : { text: 'Rekindle the beacon', time: 1.6 };
    case 'enter': return { text: 'Enter', time: 0 };
    case 'exit': return { text: 'Leave', time: 0 };
    case 'noticeboard': return { text: 'Read the notice board', time: 0 };
    case 'lore': return { text: 'Read', time: 0 };
    case 'read_grave': return { text: 'Read the gravestone', time: 0 };
    case 'inspect': return { text: `Examine ${name.toLowerCase()}`, time: 0 };
    case 'signpost': return { text: 'Read the signpost', time: 0 };
    case 'well': return { text: 'Drink from the well', time: 0.5 };
    case 'dig': return st === 1 ? null : { text: 'Dig here', time: 1.4 };
    case 'bed': return { text: 'Sleep', time: 0 };
    case 'remnant': return { text: 'Reclaim your remnant', time: 0.4 };
    case 'sarcophagus': return st === 1 ? null : { text: 'Open the sarcophagus', time: 0.8 };
    case 'altar': return { text: 'Examine the altar', time: 0 };
    case 'rift': return { text: 'Seal the rift', time: 2 };
    case 'seal': return st === 1 ? null : { text: 'Examine the Auric seal', time: 0 };
    case 'lever': return { text: 'Pull the lever', time: 0.3 };
    case 'gate': return st === 1 ? null : { text: 'Locked gate', time: 0 };
    case 'mirror': return { text: 'Turn the mirror', time: 0.3 };
    case 'bookshelf': return { text: 'Browse the shelves', time: 0.6 };
    case 'heartpyre': return { text: 'Approach the Heartpyre', time: 0 };
    default:
      if (kind.startsWith('station:')) return { text: stationName(kind.slice(8)), time: 0 };
      return null;
  }
}

function stationName(s: string): string {
  return ({ forge: 'Use the forge', alchemy: 'Use the alchemy table', altar: 'Use the Ember Altar', workbench: 'Use the workbench', cooking: 'Cook' } as Record<string, string>)[s] ?? 'Use';
}

/** Perform an interaction after any channel completes. */
export function doInteract(g: Game, t: InteractTarget): void {
  const map = g.map;
  if (t.kind === 'hook') { t.act?.(); g.events.emit('interactHint', { text: null }); return; }
  if (t.kind === 'npc') {
    g.events.emit('openUI', { kind: 'dialogue', data: { npcId: t.npcId } });
    return;
  }
  const i = t.ty * map.w + t.tx;
  const def = OBJ_BY_ID[map.obj[i]];
  if (!def) return;
  const cx = t.tx * TILE + 8, cy = t.ty * TILE + 10;
  if (def.harvest) {
    harvest(g, t.tx, t.ty);
    return;
  }
  const level = g.levelAt(cx, cy);
  const lootAt = (rank: LootRank, seedSalt: number) => {
    const rng = new RNG(hash2(t.tx, t.ty, g.world.macro.seedNum ^ seedSalt ^ (g.mapSeed() * 31)));
    const r = rollLoot(rng, { ilvl: level, rank, lootRarity: g.player.stats.lootRarity, silverFind: g.player.stats.silverPct, foundRelics: new Set(g.ps.foundRelics), dice: g.hasPlayerFx('dice') });
    for (const it of r.items) spawnDrop(g, cx, cy, it);
    if (r.silver > 0) spawnDrop(g, cx, cy, null, r.silver);
    return r;
  };
  switch (def.interact) {
    case 'chest': {
      // Something may be waiting inside instead (sim/mimic.ts).
      if (g.chestTrap && g.chestTrap(t.tx, t.ty)) break;
      map.setState(t.tx, t.ty, 1);
      const rank: LootRank = def.key === 'auricchest' ? 'chest_auric' : def.key === 'ironchest' ? 'chest_rich' : 'chest';
      lootAt(rank, 0x1337);
      g.ps.stats.chests++;
      g.recordDeed('chests', 1);
      g.events.emit('sound', { id: 'chest', x: cx, y: cy });
      g.onChestOpened(t.tx, t.ty);
      break;
    }
    case 'search': {
      map.setState(t.tx, t.ty, 1);
      lootAt('corpse', 0x2a2a);
      g.recordDeed('chests', 1);
      g.maybeLoreNote(cx, cy);
      break;
    }
    case 'sarcophagus': {
      map.setState(t.tx, t.ty, 1);
      lootAt('chest_rich', 0x5a5a);
      if (g.rng.chance(0.35)) {
        g.spawnCreature(g.rng.chance(0.7) ? 'skeleton' : 'wight', cx, cy + 14, level, { rank: g.rng.chance(0.2) ? 'elite' : 'normal', spawnKey: 'amb' });
        g.events.emit('log', { text: 'Something stirs inside the stone.', kind: 'warn' });
      }
      break;
    }
    case 'break':
      g.breakObject(t.tx, t.ty);
      break;
    case 'campfire': case 'hearth': case 'bed':
      if (def.interact === 'campfire' && map.getState(t.tx, t.ty) === 2) {
        map.setState(t.tx, t.ty, undefined);
        break;
      }
      if (def.interact === 'hearth' && map.getState(t.tx, t.ty) === 2) {
        g.events.emit('openUI', { kind: 'text', data: { title: 'A Dead Hearth', text: 'The great brazier is cold. Ash has blown into the bowl and settled like snow. Without its fire, the Gloam walked in one night and did not leave.\n\nA hearth like this could be rekindled — with emberstones, and someone to defend it.' } });
        break;
      }
      g.events.emit('openUI', { kind: 'rest', data: { tx: t.tx, ty: t.ty, kind: def.interact } });
      break;
    case 'kindle':
      map.setObj(t.tx, t.ty, O.campfire);
      g.events.emit('log', { text: 'You coax the old firepit back to life.', kind: 'info' });
      g.events.emit('sound', { id: 'ignite', x: cx, y: cy });
      break;
    case 'brazier':
      map.setState(t.tx, t.ty, 1);
      g.events.emit('sound', { id: 'ignite', x: cx, y: cy });
      g.onBrazierLit(t.tx, t.ty);
      break;
    case 'shrine':
      g.prayAtShrine(t.tx, t.ty);
      break;
    case 'oathstone':
      g.events.emit('openUI', { kind: 'oaths', data: { tx: t.tx, ty: t.ty } });
      break;
    case 'beacon':
      if (map.getState(t.tx, t.ty) === 1) g.events.emit('openUI', { kind: 'rest', data: { tx: t.tx, ty: t.ty, kind: 'beacon' } });
      else g.lightBeacon(t.tx, t.ty);
      break;
    case 'enter':
      g.enterDungeonAt(t.tx, t.ty);
      break;
    case 'exit':
      g.exitDungeon();
      break;
    case 'noticeboard':
      g.events.emit('openUI', { kind: 'board', data: { tx: t.tx, ty: t.ty } });
      break;
    case 'lore': case 'read_grave': case 'inspect': case 'signpost': case 'altar': case 'bookshelf': case 'heartpyre':
      g.readObject(t.tx, t.ty, def.interact);
      break;
    case 'well':
      g.removeStatusFrom(g.player, 'hot');
      g.applyStatusTo(g.player, 'wet', null, 1, 6);
      g.heal(g.player, g.player.maxHp * 0.05, true);
      g.events.emit('log', { text: 'Cold, clean water. You feel a little better.', kind: 'info' });
      break;
    case 'dig': {
      map.setState(t.tx, t.ty, 1);
      lootAt('cache', 0x7777);
      if (g.onDig) g.onDig(t.tx, t.ty);
      g.events.emit('notify', { title: 'Cache Unearthed', text: 'Someone hid this well.', kind: 'discovery' });
      g.grantXp(25 + level * 4, cx, cy);
      break;
    }
    case 'remnant': {
      const rem = g.ps.remnant;
      // Only the remnant of your latest death holds silver; older markers are just ash.
      if (rem && rem.mapId === g.mapId && Math.floor(rem.x / TILE) === t.tx && Math.floor(rem.y / TILE) === t.ty) {
        g.ps.silver += rem.silver;
        g.events.emit('silver', { amount: rem.silver, x: cx, y: cy });
        g.events.emit('log', { text: `You reclaim your remnant: ${rem.silver} silver.`, kind: 'loot' });
        g.ps.remnant = null;
      } else g.events.emit('log', { text: 'Only cold ash remains — this remnant was lost when you fell again.', kind: 'info' });
      map.setObj(t.tx, t.ty, 0);
      break;
    }
    case 'rift':
      g.sealRift(t.tx, t.ty);
      break;
    case 'seal':
      g.events.emit('openUI', { kind: 'text', data: { title: 'Auric Seal', text: 'A disc of gold set into the stone, engraved with a sunburst. It is warm, faintly. It wants light — a great deal of it, all at once.' } });
      break;
    case 'lever':
      g.pullLever(t.tx, t.ty);
      break;
    case 'gate':
      g.tryGate(t.tx, t.ty);
      break;
    case 'mirror':
      g.turnMirror(t.tx, t.ty);
      break;
    default:
      if (def.interact?.startsWith('station:')) g.events.emit('openUI', { kind: 'craft', data: { station: def.interact.slice(8), tx: t.tx, ty: t.ty } });
  }
  g.events.emit('interactHint', { text: null });
}

export function harvest(g: Game, tx: number, ty: number): void {
  const map = g.map;
  const i = ty * map.w + tx;
  const def = OBJ_BY_ID[map.obj[i]];
  if (!def?.harvest) return;
  const h = def.harvest;
  const mult = 1 + g.player.stats.harvestPct / 100;
  let qty = g.rng.int(h.qty[0], h.qty[1]);
  qty = Math.max(1, Math.floor(qty * mult + (g.rng.next() < (qty * mult) % 1 ? 1 : 0)));
  const item = createSimple(h.item, qty);
  g.giveItem(item, tx * TILE + 8, ty * TILE + 8);
  if (h.xp) g.grantXp(h.xp, tx * TILE + 8, ty * TILE);
  map.setState(tx, ty, g.time.hours + (h.regrowHours ?? 96));
  g.events.emit('sound', { id: def.kind === 'tree' ? 'chop' : def.kind === 'ore' || def.kind === 'rock' ? 'mine' : 'gather', x: tx * TILE + 8, y: ty * TILE + 8 });
  g.events.emit('log', { text: `${itemName(item)} ×${qty}`, kind: 'loot' });
  if (def.kind === 'tree' && def.key !== 'emberwood' && g.rng.chance(0.25)) g.giveItem(createSimple('resin', 1), tx * TILE + 8, ty * TILE + 8);
  if (def.kind === 'ore' && g.rng.chance(0.15)) g.giveItem(createSimple('flint', 1), tx * TILE + 8, ty * TILE + 8);
  g.onHarvest(def.key, tx, ty);
}
