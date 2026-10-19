import { dist } from '../core/math';
import { RNG, hash2 } from '../core/rng';
import { BIOME_BY_ID } from '../data/biomes';
import { CREATURE_BY_ID, SPAWN_TABLES } from '../data/creatures';
import { DUNGEON_THEMES } from '../data/dungeons';
import { GROUND_BY_ID } from '../world/defs';
import { F_SETTLE, TILE } from '../world/tilemap';
import type { Actor } from './actor';
import { dungeonSystem } from './dungeon';
import { spawnDrop } from './drops';
import type { Game } from './game';
import type { InteractTarget } from './interact';
import { createEquipment, createSimple } from './items';
import { BRIGHT, DARK, lightLevelAt } from './light';
import { pickRelic, rollLoot } from './loot';
import { tileBlocks } from './physics';

/**
 * Dread as play, not only a penalty. The dark takes (stamina, healing, life)
 * and also gives:
 *  - richer finds and more experience as Dread climbs (player.ts);
 *  - Umbral caches: hidden containers that only the frightened can see —
 *    visible at 50+ Dread, in darkness;
 *  - at Terror (75+), phantoms: hallucinated enemies whose blows feed your
 *    Dread instead of wounding you, dispelled by a touch or by light;
 *  - whispers;
 *  - and a Night Terror worth killing.
 */
export const DREAD_TIERS = [25, 50, 75] as const;

export function dreadTier(d: number): 0 | 1 | 2 | 3 {
  return d >= 75 ? 3 : d >= 50 ? 2 : d >= 25 ? 1 : 0;
}

/** What each tier costs and gives (player.ts applies it; the HUD explains it). */
export const DREAD_TIER_INFO = [
  { name: 'Calm', cost: '', gift: '' },
  { name: 'Uneasy', cost: 'Stamina recovers 10% slower.', gift: 'The dark hides things: finds are 15% rarer.' },
  { name: 'Dread', cost: 'Healing is 25% weaker.', gift: 'Finds 35% rarer, 10% more experience, and you see Umbral caches in the dark.' },
  { name: 'Terror', cost: 'Maximum Life 15% lower, and the dark shows you things that are not there.', gift: 'Finds 60% rarer, 25% more experience.' },
] as const;
export const DREAD_RARITY = [0, 15, 35, 60];
export const DREAD_XP = [0, 0, 10, 25];

/** Kinds of places whose shadows keep an Umbral cache more often than not. */
const UMBRAL_KINDS = new Set(['graveyard', 'lost_village', 'standing_stones', 'battlefield', 'ruins', 'camp_abandoned', 'rift', 'colossus', 'giant_bones', 'watchtower', 'wreck', 'barrow', 'shipwreck', 'lair']);

export interface UmbralCache {
  id: string;
  x: number;
  y: number;
}

const WHISPERS = [
  'Someone is walking behind you. They stop when you stop.',
  'Put out the light. Rest. It is so much quieter in the dark.',
  'You hear your name, said kindly, from very far below.',
  'The lantern-flame leans away from something you cannot see.',
  'There were more of you a moment ago.',
  'Something counts your steps, and gets the number wrong on purpose.',
  'The Long Quiet is patient. It is the most patient thing there is.',
  'A hand on your shoulder. Nobody there.',
];

class DreadSystem {
  private overworld: UmbralCache[] | null = null;
  private floorKey = '';
  private floor: UmbralCache[] = [];
  private phantomT = 8;
  private whisperT = 20;
  private tipShown = false;
  private terrorAcc = 0;

  constructor(readonly g: Game) {}

  install(): void {
    const g = this.g;
    const prevTick = g.onTick;
    g.onTick = (dt) => { if (prevTick) prevTick(dt); this.tick(dt); };
    const prevKill = g.onKill;
    g.onKill = (a) => { prevKill(a); this.onKill(a); };
    const prevInteract = g.extraInteract;
    g.extraInteract = (fx, fy) => this.interactTarget(fx, fy) ?? (prevInteract ? prevInteract(fx, fy) : null);
  }

  // ---------------------------------------------------------------- umbral caches
  /** Every unopened Umbral cache on the current map. */
  caches(): UmbralCache[] {
    const g = this.g;
    const list = g.inDungeon ? this.floorCaches() : this.overworldCaches();
    return list.filter((c) => !g.ps.flags['umbral_' + c.id]);
  }

  private overworldCaches(): UmbralCache[] {
    if (this.overworld) return this.overworld;
    const g = this.g;
    const map = g.world.overworld;
    const out: UmbralCache[] = [];
    for (const poi of g.world.macro.pois) {
      if (!UMBRAL_KINDS.has(poi.kind)) continue;
      const rng = new RNG(hash2(poi.id, 7331, g.world.macro.seedNum));
      if (!rng.chance(0.55)) continue;
      for (let k = 0; k < 14; k++) {
        const tx = poi.x + rng.int(-5, 5), ty = poi.y + rng.int(-5, 5);
        if (!freeTile(map, tx, ty)) continue;
        out.push({ id: `ow:${tx},${ty}`, x: tx * TILE + 8, y: ty * TILE + 8 });
        break;
      }
    }
    this.overworld = out;
    return out;
  }

  private floorCaches(): UmbralCache[] {
    const g = this.g;
    if (this.floorKey === g.mapId) return this.floor;
    this.floorKey = g.mapId;
    this.floor = [];
    const cur = dungeonSystem()?.current();
    if (!cur) return this.floor;
    const plan = cur.plan;
    const [, poiId, floor] = g.mapId.split(':').map(Number);
    plan.rooms.forEach((r, i) => {
      if (i === plan.bossRoom) return;
      if (plan.arrive.x >= r.x && plan.arrive.x < r.x + r.w && plan.arrive.y >= r.y && plan.arrive.y < r.y + r.h) return;
      const rng = new RNG(hash2(poiId * 31 + floor, i, g.world.macro.seedNum ^ 0x6d6d));
      if (!rng.chance(0.22)) return;
      for (let k = 0; k < 12; k++) {
        const tx = r.x + 1 + rng.int(0, Math.max(0, r.w - 3)), ty = r.y + 1 + rng.int(0, Math.max(0, r.h - 3));
        if (!freeTile(plan.map, tx, ty)) continue;
        this.floor.push({ id: `${g.mapId}:${tx},${ty}`, x: tx * TILE + 8, y: ty * TILE + 8 });
        return;
      }
    });
    return this.floor;
  }

  /** Dread at which caches show plainly and can be opened (the Hollow Lantern lowers it to 25). */
  openAt(): number {
    return this.g.hasPlayerFx('hollowlantern') ? 25 : 50;
  }

  /** How clearly a cache shows: a shimmer from 25 Dread, plain at 50, only where it is dark. */
  visibility(c: UmbralCache): number {
    const g = this.g;
    const d = g.ps.dread;
    if (d < 25 || lightLevelAt(g, c.x, c.y) >= BRIGHT) return 0;
    const full = this.openAt();
    return d >= full ? 1 : Math.min(1, 0.15 + (d - 25) / (full - 25) * 0.85);
  }

  /** Caches near the player with how visible each is (for the renderer). */
  visibleCaches(): (UmbralCache & { alpha: number })[] {
    const p = this.g.player;
    const out: (UmbralCache & { alpha: number })[] = [];
    for (const c of this.caches()) {
      if (Math.abs(c.x - p.x) > 260 || Math.abs(c.y - p.y) > 200) continue;
      const alpha = this.visibility(c);
      if (alpha > 0) out.push({ ...c, alpha });
    }
    return out;
  }

  private interactTarget(fx: number, fy: number): InteractTarget | null {
    const g = this.g;
    if (g.ps.dread < this.openAt()) return null;
    let best: UmbralCache | null = null, bd = 22;
    for (const c of this.caches()) {
      const d = dist(fx, fy, c.x, c.y);
      if (d < bd && this.visibility(c) >= 1) { bd = d; best = c; }
    }
    if (!best) return null;
    const c = best;
    return { kind: 'hook', tx: Math.floor(c.x / TILE), ty: Math.floor(c.y / TILE), objId: 0, text: 'Open the Umbral cache', time: 1.2, act: () => this.open(c) };
  }

  open(c: UmbralCache): void {
    const g = this.g;
    if (g.ps.flags['umbral_' + c.id] || g.ps.dread < this.openAt()) return;
    g.ps.flags['umbral_' + c.id] = true;
    const level = g.levelAt(c.x, c.y);
    const rng = new RNG(hash2(Math.floor(c.x), Math.floor(c.y), g.world.macro.seedNum ^ 0x0b5c));
    const r = rollLoot(rng, { ilvl: level, rank: 'umbral', lootRarity: g.player.stats.lootRarity, silverFind: g.player.stats.silverPct, foundRelics: new Set(g.ps.foundRelics), dice: g.hasPlayerFx('dice') });
    for (const it of r.items) spawnDrop(g, c.x, c.y, it);
    if (r.silver > 0) spawnDrop(g, c.x, c.y, null, r.silver);
    g.ps.dread = Math.min(100, g.ps.dread + 8);
    g.recordDeed('umbral', 1);
    g.grantXp(30 + level * 6, c.x, c.y - 12);
    g.events.emit('explosion', { x: c.x, y: c.y, radius: 22, element: 'gloam' });
    g.events.emit('sound', { id: 'seal', x: c.x, y: c.y });
    g.events.emit('notify', { title: 'Umbral Cache', text: 'Things the dark keeps, for those who walk in it.', kind: 'discovery' });
  }

  // ---------------------------------------------------------------- per tick
  private tick(dt: number): void {
    const g = this.g;
    const p = g.player;
    if (p.dead) return;
    const d = g.ps.dread;
    if (d >= 50 && !this.tipShown && !g.ps.flags.tip_umbral) {
      this.tipShown = true;
      g.ps.flags.tip_umbral = true;
      g.events.emit('log', { text: 'Your Dread sharpens your eyes: in the dark you notice things the light hides.', kind: 'lore' });
    }
    // Time spent at Terror (a relic's trial counts it).
    if (d >= 75) {
      this.terrorAcc += dt;
      if (this.terrorAcc >= 1) { this.terrorAcc -= 1; g.recordDeed('terror_s', 1); }
    }
    // Whispers.
    this.whisperT -= dt;
    if (d >= 60 && this.whisperT <= 0) {
      this.whisperT = 25 + g.rng.next() * 30;
      g.events.emit('log', { text: g.rng.pick(WHISPERS), kind: 'lore' });
    }
    this.updatePhantoms(dt);
  }

  private updatePhantoms(dt: number): void {
    const g = this.g;
    const p = g.player;
    const phantoms = g.actors.filter((a) => !a.dead && a.tags.has('phantom'));
    // Light unmakes them; Night-eyes sees through them.
    const sees = g.hasPlayerFx('p_nighteye');
    for (const a of phantoms) {
      a.data.seenPhantom = sees;
      if (lightLevelAt(g, a.x, a.y) >= BRIGHT) dispelPhantom(g, a);
    }
    if (g.ps.dread < 75) { this.phantomT = Math.max(this.phantomT, 6); return; }
    const settled = !g.inDungeon && (g.map.flags[Math.floor(p.y / TILE) * g.map.w + Math.floor(p.x / TILE)] & F_SETTLE) !== 0;
    if (settled || (!g.inDungeon && !g.time.isNight)) return;
    this.phantomT -= dt;
    if (this.phantomT > 0 || phantoms.length >= 3) return;
    this.phantomT = 10 + g.rng.next() * 14;
    const id = this.phantomKind();
    if (!id || !CREATURE_BY_ID[id]) return;
    for (let k = 0; k < 10; k++) {
      const ang = g.rng.next() * Math.PI * 2, r = 90 + g.rng.next() * 60;
      const x = p.x + Math.cos(ang) * r, y = p.y + Math.sin(ang) * r;
      if (!g.passablePx(x, y) || lightLevelAt(g, x, y) >= DARK) continue;
      const a = g.spawnCreature(id, x, y, g.levelAt(p.x, p.y), { spawnKey: 'phantom', faction: 'phantom', lifetime: 30 });
      a.tags.add('phantom');
      a.data.noLoot = true;
      a.data.xp = 0;
      a.data.provoked = true;
      a.targetId = p.id;
      g.events.emit('sound', { id: 'ambush', x, y, vol: 0.4 });
      return;
    }
  }

  /** Something that belongs here: a creature of this region's night, or of this dungeon. */
  private phantomKind(): string | null {
    const g = this.g;
    if (g.inDungeon) {
      const kind = dungeonSystem()?.cur?.kind;
      const groups = kind ? DUNGEON_THEMES[kind].groups : [];
      const grp = g.rng.weighted(groups, (x) => x.weight);
      return grp ? g.rng.pick(grp.members)[0] : null;
    }
    const reg = g.currentRegion();
    const table = reg ? SPAWN_TABLES[BIOME_BY_ID[reg.biome].key] ?? SPAWN_TABLES.hollowpine : SPAWN_TABLES.hollowpine;
    const grp = g.rng.weighted(table.night, (x) => x.weight);
    const id = grp ? g.rng.pick(grp.members)[0] : null;
    // Big things are not convincing hallucinations of one's own size; keep to the ordinary.
    return id && (CREATURE_BY_ID[id]?.life ?? 999) <= 120 ? id : 'hollow';
  }

  // ---------------------------------------------------------------- the Night Terror
  private onKill(a: Actor): void {
    const g = this.g;
    if (!a.tags.has('terror')) return;
    // A Night Terror is a trial the dark sets you: it pays like one.
    const rng = new RNG(hash2(a.id, Math.floor(g.simTime), 0x7e44));
    const lvl = a.level;
    spawnDrop(g, a.x, a.y, createEquipment(rng, lvl, { rarity: 'exalted', quality: 0.25 }));
    spawnDrop(g, a.x, a.y, createSimple('gloamshard', 2 + rng.int(0, 2)));
    spawnDrop(g, a.x, a.y, createSimple('essence', 2));
    // Its heart, often; otherwise, now and then, some other relic the dark was keeping.
    const found = new Set(g.ps.foundRelics);
    const relicId = !found.has('terrorheart') && rng.chance(0.5) ? 'terrorheart'
      : rng.chance(0.15) ? pickRelic(rng, { ilvl: lvl, rank: 'boss', lootRarity: 0, silverFind: 0, foundRelics: found, source: 'terror' }) : null;
    if (relicId) spawnDrop(g, a.x, a.y, createEquipment(rng, lvl, { relicId }));
    g.ps.dread = 0;
    g.ps.terrorCd = Math.max(g.ps.terrorCd, 240);
    g.recordDeed('terror', 1);
    g.events.emit('notify', { title: 'The Dark Recoils', text: 'You faced what the Gloam sent for you, and it is the one lying in the ash.', kind: 'discovery' });
    g.events.emit('flash', { color: 0xc0a0ff, alpha: 0.35 });
  }
}

function freeTile(map: { inBounds(x: number, y: number): boolean; objAt(x: number, y: number): number; groundAt(x: number, y: number): number }, tx: number, ty: number): boolean {
  if (!map.inBounds(tx, ty) || tileBlocks(map as never, tx, ty) || map.objAt(tx, ty)) return false;
  return !GROUND_BY_ID[map.groundAt(tx, ty)].liquid;
}

/** A phantom touched or lit: it tears apart like smoke (no death, no loot, no quest credit). */
export function dispelPhantom(g: Game, a: Actor): void {
  if (a.dead) return;
  g.events.emit('explosion', { x: a.x, y: a.y - 6, radius: 12, element: 'gloam' });
  g.despawn(a, false);
}

/** A phantom's blow: no wound, only fear. */
export function phantomStrike(g: Game, t: Actor): void {
  if (!t.isPlayer) return;
  g.ps.dread = Math.min(100, g.ps.dread + 5);
  g.events.emit('flash', { color: 0x401060, alpha: 0.2 });
  g.notifyOnce('phantomhit', 'It passes through you like cold breath. It was never there.');
}

let ref: DreadSystem | null = null;
export function dreadSystem(): DreadSystem | null {
  return ref;
}

export function installDread(g: Game): DreadSystem {
  const s = new DreadSystem(g);
  s.install();
  ref = s;
  return s;
}
