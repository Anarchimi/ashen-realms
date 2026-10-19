import { dist } from '../core/math';
import { RNG, hash2 } from '../core/rng';
import { B } from '../data/biomes';
import { F_NOSPAWN, F_SETTLE, F_STRUCT, TILE } from '../world/tilemap';
import { GROUND_BY_ID } from '../world/defs';
import { spawnDrop } from './drops';
import type { Game } from './game';
import type { InteractTarget } from './interact';
import { Item, createSimple } from './items';
import type { LightSource } from './light';
import { rollLoot } from './loot';
import { registerPersist } from './persist';
import { questSystem } from './quests';
import { START_LEVEL, inStartCountry } from './spawner';

/**
 * Reasons to go somewhere:
 *  - Treasure maps. Read one and it becomes a tracked side quest whose compass
 *    leads to an unopened hidden cache; digging it up completes it.
 *  - Ember-falls. Every so often a sliver of the sun streaks down within sight:
 *    it sets dry ground alight, draws fire-things (or, in the Gloamreach, the
 *    dark) and can be gathered for embers, a full lantern and gear.
 */
export interface WorldMark {
  x: number;
  y: number;
  kind: 'treasure' | 'ember' | 'named';
  label: string;
}

interface EmberFall {
  x: number;
  y: number;
  level: number;
  /** Simulated time it burns out. */
  until: number;
  guarded: boolean;
  gloam: boolean;
}

const DIRS = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
function direction(dx: number, dy: number): string {
  return DIRS[((Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) % 8) + 8) % 8];
}

class ExploreSystem {
  ember: EmberFall | null = null;
  private emberCheckT = 60;

  constructor(readonly g: Game) {}

  install(): void {
    const g = this.g;
    registerPersist(g, {
      key: 'explore',
      // An ember-fall is a passing event; only its cooldown is kept.
      save: () => ({ emberCheckT: this.emberCheckT }),
      load: (d) => { this.emberCheckT = Number((d as { emberCheckT?: number }).emberCheckT ?? 60); this.ember = null; },
    });
    const prevTick = g.onTick;
    g.onTick = (dt) => { if (prevTick) prevTick(dt); this.tick(dt); };
    const prevInteract = g.extraInteract;
    g.extraInteract = (fx, fy) => this.interactTarget(fx, fy) ?? (prevInteract ? prevInteract(fx, fy) : null);
    const prevRead = g.onReadMap;
    g.onReadMap = (it) => this.readMap(it) || (prevRead ? prevRead(it) : false);
    const prevDig = g.onDig;
    g.onDig = (tx, ty) => { if (prevDig) prevDig(tx, ty); this.dug(tx, ty); };
    const prevLights = g.extraLights;
    g.extraLights = () => [...(prevLights ? prevLights() : []), ...this.lights()];
    const prevMarks = g.worldMarks;
    g.worldMarks = () => [...(prevMarks ? prevMarks() : []), ...this.marks()];
    g.events.on('mapchange', () => { if (g.inDungeon) this.ember = null; });
  }

  // ---------------------------------------------------------------- treasure maps
  /** Read a map: mark the nearest unopened hidden cache of about your level. Returns false if the map is useless. */
  readMap(it: Item): boolean {
    const g = this.g;
    if (it.base !== 'treasuremap') return false;
    const qs = questSystem();
    if (!qs) return false;
    const p = g.player;
    const taken = new Set(qs.quests.filter((q) => q.id.startsWith('tmap_')).map((q) => q.id));
    const cands = g.world.macro.pois
      .filter((q) => q.kind === 'cache' && !taken.has('tmap_' + q.id) && g.world.overworld.getState(q.x, q.y) !== 1 && q.level <= g.ps.level + 6)
      .map((q) => ({ q, d: Math.hypot(q.x * TILE - p.x, q.y * TILE - p.y) }))
      .sort((a, b) => a.d - b.d);
    // Not always the nearest: a map is somebody else's secret, and they hid things where they hid them.
    const pick = cands[Math.min(cands.length - 1, Math.floor(g.rng.next() * Math.min(3, cands.length)))];
    if (!pick) {
      g.notifyOnce('mapfaded', 'The marks on this map have faded past reading.');
      return false;
    }
    const c = pick.q;
    const region = g.world.macro.regions[c.regionId]?.name ?? 'the wilds';
    const dir = direction(c.x * TILE - p.x, c.y * TILE - p.y);
    qs.start({
      id: 'tmap_' + c.id, title: 'A Weathered Map', kind: 'side', giver: 'a map',
      desc: `A hand-drawn map with a careful cross in ${region}, ${dir} of where you read it. Someone buried something there and never came back for it.`,
      steps: [{ text: `Dig where the map is marked, in ${region}`, kind: 'flag', flag: 'cache_' + c.id, x: c.x * TILE + 8, y: c.y * TILE + 8, mapId: 'overworld' }],
      step: 0, progress: 0, status: 'active', started: g.time.hours, reward: { xp: 40 + c.level * 10 },
    });
    qs.tracked = 'tmap_' + c.id;
    g.events.emit('sound', { id: 'discover' });
    return true;
  }

  /** A hidden cache was dug up (by map or by luck). */
  private dug(tx: number, ty: number): void {
    const g = this.g;
    const c = g.world.macro.pois.find((q) => q.kind === 'cache' && q.x === tx && q.y === ty);
    if (c) g.ps.flags['cache_' + c.id] = true;
  }

  // ---------------------------------------------------------------- ember-falls
  private tick(dt: number): void {
    const g = this.g;
    const e = this.ember;
    if (e) {
      if (g.simTime > e.until || g.inDungeon) {
        if (!g.inDungeon) g.events.emit('log', { text: 'The fallen ember gutters out.', kind: 'world' });
        this.ember = null;
        return;
      }
      if (!e.guarded && dist(g.player.x, g.player.y, e.x, e.y) < 13 * TILE) this.guard(e);
      return;
    }
    if (g.inDungeon || g.player.dead) return;
    this.emberCheckT -= dt;
    if (this.emberCheckT > 0) return;
    this.emberCheckT = 30;
    if (!g.rng.chance(0.09)) return;
    this.fall();
  }

  /** A sliver of the sun comes down within sight. */
  fall(): boolean {
    const g = this.g;
    const p = g.player;
    const map = g.map;
    for (let k = 0; k < 20; k++) {
      const ang = g.rng.next() * Math.PI * 2, r = (16 + g.rng.next() * 12) * TILE;
      const x = p.x + Math.cos(ang) * r, y = p.y + Math.sin(ang) * r;
      const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
      if (!map.inBounds(tx, ty) || !g.passablePx(x, y) || map.objAt(tx, ty)) continue;
      if (map.flags[ty * map.w + tx] & (F_SETTLE | F_STRUCT | F_NOSPAWN)) continue;
      if (GROUND_BY_ID[map.groundAt(tx, ty)].liquid) continue;
      const reg = g.regionAt(x, y);
      let level = Math.max(1, (reg?.level ?? g.ps.level) + 1);
      if (inStartCountry(g, x, y)) level = Math.min(level, START_LEVEL);
      const cx = tx * TILE + 8, cy = ty * TILE + 8;
      this.ember = { x: cx, y: cy, level, until: g.simTime + 420, guarded: false, gloam: reg?.biome === B.Gloamreach };
      g.events.emit('streak', { x: cx, y: cy });
      g.schedule(0.45, () => {
        g.events.emit('explosion', { x: cx, y: cy, radius: 26, element: 'fire' });
        g.events.emit('flash', { color: 0xffc070, alpha: 0.35 });
        g.events.emit('shake', { amount: 3 });
        g.events.emit('sound', { id: 'thunder', x: cx, y: cy });
        // It lands hot: dry ground around it may catch.
        g.igniteGround(cx, cy, 20);
      });
      g.events.emit('log', { text: `A sliver of the sun streaks down to the ${direction(cx - p.x, cy - p.y)}.`, kind: 'world' });
      g.events.emit('notify', { title: 'Ember-fall', text: 'A piece of the broken sun has come down nearby. Things will be drawn to it.', kind: 'discovery' });
      return true;
    }
    return false;
  }

  /** Coming close: what the light drew in shows itself. */
  private guard(e: EmberFall): void {
    const g = this.g;
    e.guarded = true;
    const kinds = e.gloam ? ['gloamhound', 'gloamhound', 'shade'] : e.level >= 8 ? ['cinderling', 'emberwisp', 'magma'] : ['cinderling', 'emberwisp', 'emberwisp'];
    const n = 2 + (e.level >= 12 ? 1 : 0);
    for (let k = 0; k < n; k++) {
      const ang = (k / n) * Math.PI * 2 + g.rng.next();
      const x = e.x + Math.cos(ang) * 26, y = e.y + Math.sin(ang) * 22;
      const a = g.spawnCreature(kinds[k % kinds.length], g.passablePx(x, y) ? x : e.x, g.passablePx(x, y) ? y : e.y, e.level, { spawnKey: 'emberfall', rank: k === 0 && g.rng.chance(0.35) ? 'elite' : 'normal' });
      a.homeX = e.x;
      a.homeY = e.y;
    }
  }

  private interactTarget(fx: number, fy: number): InteractTarget | null {
    const e = this.ember;
    if (!e || this.g.inDungeon || dist(fx, fy, e.x, e.y) > 22) return null;
    return { kind: 'hook', tx: Math.floor(e.x / TILE), ty: Math.floor(e.y / TILE), objId: 0, text: 'Gather the fallen ember', time: 1.5, act: () => this.gather() };
  }

  gather(): void {
    const g = this.g;
    const e = this.ember;
    if (!e) return;
    this.ember = null;
    const rng = new RNG(hash2(Math.floor(e.x), Math.floor(e.y), g.world.macro.seedNum ^ 0xe4be));
    const r = rollLoot(rng, { ilvl: e.level, rank: 'emberfall', lootRarity: g.player.stats.lootRarity, silverFind: g.player.stats.silverPct, foundRelics: new Set(g.ps.foundRelics), dice: g.hasPlayerFx('dice'), source: 'emberfall' });
    for (const it of r.items) spawnDrop(g, e.x, e.y, it);
    if (r.silver > 0) spawnDrop(g, e.x, e.y, null, r.silver);
    g.ps.fuel = 100;
    g.ps.dread = 0;
    g.grantXp(40 + e.level * 8, e.x, e.y - 14);
    g.recordDeed('emberfall', 1);
    g.events.emit('explosion', { x: e.x, y: e.y, radius: 20, element: 'light' });
    g.events.emit('sound', { id: 'relic', x: e.x, y: e.y });
    g.events.emit('notify', { title: 'A Fallen Ember', text: 'It is warm the way a hand is warm. Your lantern drinks its fill.', kind: 'discovery' });
  }

  private lights(): LightSource[] {
    const e = this.ember;
    if (!e || this.g.inDungeon) return [];
    return [{ x: e.x, y: e.y - 6, r: 6 * TILE, i: 1, color: 0xffb050, flicker: 0.25 }];
  }

  // ---------------------------------------------------------------- marks for the maps
  private marks(): WorldMark[] {
    const g = this.g;
    const out: WorldMark[] = [];
    const qs = questSystem();
    if (qs) {
      for (const q of qs.active()) {
        if (!q.id.startsWith('tmap_')) continue;
        const s = q.steps[q.step];
        if (s?.x !== undefined && s.y !== undefined) out.push({ x: s.x, y: s.y, kind: 'treasure', label: 'Marked cache' });
      }
    }
    if (this.ember && !g.inDungeon) out.push({ x: this.ember.x, y: this.ember.y, kind: 'ember', label: 'Fallen ember' });
    return out;
  }
}

let ref: ExploreSystem | null = null;
export function exploreSystem(): ExploreSystem | null {
  return ref;
}

export function installExplore(g: Game): ExploreSystem {
  const s = new ExploreSystem(g);
  s.install();
  ref = s;
  return s;
}

/** A treasure map, for loot tables. */
export function treasureMap(): Item {
  return createSimple('treasuremap', 1);
}
