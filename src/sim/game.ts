import { EventBus } from '../core/events';
import { dist } from '../core/math';
import { RNG, hash2 } from '../core/rng';
import { BIOME_BY_ID, B, WeatherKind } from '../data/biomes';
import { CreatureAttack, CREATURE_BY_ID } from '../data/creatures';
import { POI_BY_KEY } from '../data/pois';
import { RELIC_BY_ID } from '../data/relics';
import { ActionName, InputFrame } from '../input/input';
import { GROUND_BY_ID, O, OBJ_BY_ID } from '../world/defs';
import { MRES, PoiPlan, Region } from '../world/macro';
import { TILE, TileMap } from '../world/tilemap';
import { Actor } from './actor';
import { brainOf, chainAttack, thinkCreature, updateCreatureAttack } from './ai';
import { AreaEffect, spawnArea, updateAreas } from './areas';
import * as atk from './attacks';
import { Hit, HitResult, dealHit } from './combat';
import { useFlask, useItemById } from './consumables';
import { SpawnOpts, makeCreature, recalcCreature } from './creatures';
import { GroundItem, spawnDrop, updateDrops } from './drops';
import { fx, hasFx, onKillEffects } from './effects';
import { powerOnParry, updatePowers } from './powers';
import { GameEvents } from './events';
import { actorsHostile } from './factions';
import { FlowField } from './flowfield';
import { GameWorld } from './gameworld';
import { InteractTarget, doInteract, findInteract } from './interact';
import { Item, createSimple, equipBase, itemName, powerOf, relicOf } from './items';
import { LightSource, ambientLevel, gatherLights, lanternRadiusPx, lightLevelAt, updateLight, DARK } from './light';
import { rollLoot } from './loot';
import { moveBody, pointBlocked, tileBlocks, groundAtPx } from './physics';
import { PlayerControl, newControl, updatePlayer } from './playercontrol';
import {
  PlayerState, addItem, buildPlayerVisual, canAdd, isMaterial, recalcPlayer, xpToNext,
} from './player';
import { Projectile, updateProjectiles } from './projectiles';
import { SpatialHash } from './spatial';
import { PoiState, onPoiCreatureDeath, poiState, updateSpawner } from './spawner';
import { applyStatus, removeStatus, statusSlow, tickStatuses, isStunned } from './statusfx';
import { Surface, SurfaceType, addSurface, igniteGround, surfaceLights, updateSurfaces } from './surfaces';
import { GameTime } from './time';
import { ATTRIBUTES } from './types';
import { passable } from './util';
import { updateProgression, installProgression } from './progression';
import { equipItem, unequip, EquipFail } from './player';
import { Slot } from '../data/items';
import { WEAPON_PATTERNS } from '../data/attacks';
import { playerWeaponHit } from './playercontrol';

export type { GameEvents };

/** Life multiplier for creatures summoned by others (adds, boss phase reinforcements). */
export const SUMMON_LIFE = 0.5;

interface Scheduled {
  t: number;
  fn: () => void;
}

/** Where the compass points, and what stands there (the world marker floats higher over a person). */
export interface CompassPoint {
  x: number;
  y: number;
  kind?: 'npc' | 'place' | 'item';
}

/** The tracked quest's current objective, as the HUD shows it (filled by the quest system). */
export interface ObjectiveView {
  questId: string;
  title: string;
  kind: 'main' | 'side' | 'contract';
  /** The current step, with its progress count. */
  text: string;
  /** Where it is on this map, when the compass knows. */
  target: CompassPoint | null;
  /** The level of the land or foe it leads to (for a danger warning); null where that means nothing. */
  level: number | null;
}

/** A quest as the journal shows it (filled by the quest system). */
export interface QuestView {
  id: string;
  title: string;
  kind: 'main' | 'side' | 'contract';
  status: 'active' | 'done' | 'failed';
  desc: string;
  steps: { text: string; done: boolean }[];
  giver?: string;
  reward?: string;
  tracked?: boolean;
}

export interface WeatherState {
  kind: WeatherKind;
  intensity: number;
  target: WeatherKind;
  timer: number;
  windAngle: number;
}

/**
 * The simulation root. Owns all mutable game state and steps every system.
 * Rendering and UI observe it through `events` and by reading state.
 */
export class Game {
  readonly events = new EventBus<GameEvents>();
  readonly time = new GameTime();
  rng = new RNG((Date.now() ^ 0x5eed) >>> 0);
  map: TileMap;
  mapId = 'overworld';
  inDungeon = false;
  player: Actor;
  ctl: PlayerControl = newControl();
  actors: Actor[] = [];
  projectiles: Projectile[] = [];
  areas: AreaEffect[] = [];
  drops: GroundItem[] = [];
  surfaces = new Map<number, Surface>();
  spatial = new SpatialHash(64);
  flow = new FlowField(26);
  lights: LightSource[] = [];
  ambient = 1;
  playerLight = 1;
  poiStates = new Map<number, PoiState>();
  beacons = new Set<number>();
  explored: Uint8Array;
  hitstop = 0;
  slowmo = 0;
  godMode = false;
  aimX = 0;
  aimY = 0;
  /**
   * The rectangle of the world on screen (centre and half-size in pixels), set
   * by the app each frame and null when nothing is drawn (headless runs).
   * Spawning and despawning keep out of it, so nothing appears or vanishes in
   * plain sight however far out the camera is zoomed. Not saved.
   */
  view: { x: number; y: number; hw: number; hh: number } | null = null;
  lastInput: InputFrame | null = null;
  spawnTimer = 0;
  interactTarget: InteractTarget | null = null;
  channel: { text: string; t: number; dur: number; fn: () => void; startX: number; startY: number } | null = null;
  playerConcealed = false;
  weather: WeatherState = { kind: 'overcast', intensity: 0.5, target: 'overcast', timer: 120, windAngle: 0.6 };
  regionId = -1;
  /** Dungeon: tiles the player has seen (for the minimap fog). */
  dungeonSeen: Uint8Array | null = null;
  dungeonName: string | null = null;
  /** Quest compass target in world pixels. */
  compassTarget: (() => CompassPoint | null) | null = null;
  /** The tracked objective for the HUD (sim/quests.ts). */
  objective: (() => ObjectiveView | null) | null = null;
  private scheduled: Scheduled[] = [];
  /** Presses made during hit-stop, replayed on the next simulated step. */
  private latched = { pressed: new Set<ActionName>(), attack: false, secondary: false };
  /** A belt item pressed while busy (rolling, staggered, mid-swing) waits briefly for a free moment. */
  private beltQueue: { k: number; t: number } | null = null;
  private lightTimer = 0;
  private flowTimer = 0;
  private statTimer = 0;
  private discoverTimer = 0;
  private notified = new Map<string, number>();
  private corpseTimers = new Map<number, number>();
  /** Real seconds simulated (for timers independent of game clock). */
  simTime = 0;
  difficulty = 'normal';
  ironwake = false;
  saveDungeons: (() => Record<string, unknown>) | null = null;
  loadDungeons: ((d: Record<string, unknown>) => void) | null = null;
  saveExtra: (() => Record<string, unknown>) | null = null;
  loadExtra: ((d: Record<string, unknown>) => void) | null = null;

  /** Difficulty scaling for enemy damage and life. */
  difficultyMults(): { dmg: number; life: number } {
    switch (this.difficulty) {
      case 'story': return { dmg: 0.55, life: 0.8 };
      case 'hard': return { dmg: 1.35, life: 1.2 };
      default: return { dmg: 1, life: 1 };
    }
  }

  constructor(readonly world: GameWorld, public ps: PlayerState) {
    this.map = world.overworld;
    this.explored = new Uint8Array(world.macro.n * world.macro.n);
    const s = world.macro.start;
    this.player = new Actor('player', 'player', ps.name, s.x * TILE + 8, s.y * TILE + 8, buildPlayerVisual(ps), 'human', 'player');
    this.player.radius = 5;
    this.player.level = ps.level;
    if (ps.restPoint.x === 0 && ps.restPoint.y === 0) ps.restPoint = { mapId: 'overworld', x: this.player.x, y: this.player.y };
    this.recalcPlayerNow();
    this.player.hp = this.player.maxHp;
    this.player.stamina = this.player.maxStamina;
    this.player.will = this.player.maxWill;
    this.actors.push(this.player);
    installProgression(this);
  }

  // ================================================================ main loop

  update(dt: number, inp: InputFrame): void {
    // Where everyone stood before this step: the renderer draws between this and the new position.
    for (const a of this.actors) { a.prevX = a.x; a.prevY = a.y; }
    if (this.hitstop > 0) {
      // The world is frozen for a beat, but presses made now must not be lost.
      this.hitstop -= dt;
      for (const a of inp.pressed) this.latched.pressed.add(a);
      if (inp.attackPressed) this.latched.attack = true;
      if (inp.secondaryPressed) this.latched.secondary = true;
      this.lastInput = inp;
      return;
    }
    if (this.latched.pressed.size || this.latched.attack || this.latched.secondary) {
      inp = {
        ...inp, pressed: new Set([...inp.pressed, ...this.latched.pressed]),
        attackPressed: inp.attackPressed || this.latched.attack, secondaryPressed: inp.secondaryPressed || this.latched.secondary,
      };
      this.latched.pressed.clear();
      this.latched.attack = this.latched.secondary = false;
    }
    this.lastInput = inp;
    if (this.slowmo > 0) {
      this.slowmo -= dt;
      dt *= 0.45;
    }
    this.simTime += dt;
    this.time.advance(dt);
    this.ps.stats.playTime += dt;
    this.runScheduled(dt);
    this.spatial.rebuild(this.actors);
    this.updateFlow(dt);
    this.lightTimer -= dt;
    if (this.lightTimer <= 0) {
      this.lightTimer = 0.12;
      this.ambient = ambientLevel(this);
      this.lights = gatherLights(this);
    }
    this.updateWeather(dt);
    this.updatePlayerSide(dt, inp);
    for (let i = 0; i < this.actors.length; i++) {
      const a = this.actors[i];
      if (a.isPlayer) continue;
      this.updateCreature(a, dt);
    }
    updateProjectiles(this, dt);
    updateAreas(this, dt);
    updateSurfaces(this, dt);
    updateDrops(this, dt);
    updateLight(this, dt);
    updateSpawner(this, dt);
    this.updateDiscovery(dt);
    this.cleanupCorpses(dt);
    if (this.onTick) this.onTick(dt);
  }

  private runScheduled(dt: number): void {
    if (!this.scheduled.length) return;
    for (const s of this.scheduled) s.t -= dt;
    const due = this.scheduled.filter((s) => s.t <= 0);
    this.scheduled = this.scheduled.filter((s) => s.t > 0);
    for (const s of due) s.fn();
  }

  schedule(t: number, fn: () => void): void {
    this.scheduled.push({ t, fn });
  }

  private updateFlow(dt: number): void {
    this.flowTimer -= dt;
    const tx = Math.floor(this.player.x / TILE), ty = Math.floor(this.player.y / TILE);
    if (this.flowTimer <= 0 && (tx !== this.flow.gx || ty !== this.flow.gy)) {
      this.flowTimer = 0.2;
      this.flow.build(this.map, tx, ty);
    }
  }

  // ================================================================ player

  recalcPlayerNow(): void {
    const p = this.player;
    const night = this.ambientDark();
    recalcPlayer(p, this.ps, {
      night: this.time.isNight,
      dark: this.playerLight < DARK && night,
      lit: this.playerLight >= 0.5,
      lanternLit: this.ps.lanternLit,
      lowLife: p.hp < p.maxHp * 0.35,
      fullLife: p.hp >= p.maxHp - 0.5,
      moving: Math.hypot(p.vx, p.vy) > 10,
      wet: p.hasStatus('wet'),
      cold: p.hasStatus('cold') || p.hasStatus('freezing'),
    }, this.oathMods(), this.oathFx());
    p.level = this.ps.level;
  }

  /** Hooks for oath/talent modifiers (filled by progression systems). */
  oathMods(): import('./stats').StatMod[] {
    return this.extraPlayerMods ? this.extraPlayerMods() : [];
  }
  oathFx(): { id: string; vals: number[] }[] {
    return this.extraPlayerFx ? this.extraPlayerFx() : [];
  }
  extraPlayerMods: (() => import('./stats').StatMod[]) | null = null;
  extraPlayerFx: (() => { id: string; vals: number[] }[]) | null = null;

  refreshPlayerVisual(): void {
    this.player.visual = buildPlayerVisual(this.ps);
    this.player.visualVersion++;
    this.player.statsDirty = true;
  }

  private updatePlayerSide(dt: number, inp: InputFrame): void {
    const p = this.player;
    const ps = this.ps;
    this.statTimer -= dt;
    if (p.statsDirty || this.statTimer <= 0) {
      this.statTimer = 0.25;
      this.recalcPlayerNow();
    }
    if (p.dead) return;
    tickStatuses(this, p, dt);
    if (p.dead) return;
    if (p.invuln > 0) p.invuln -= dt;
    if (p.hitFlash > 0) p.hitFlash -= dt;
    p.combatTimer += dt;
    for (const [k, v] of p.cooldowns) if (v > 0) p.cooldowns.set(k, v - dt);
    this.decayPoise(p, dt);
    // Regeneration.
    let regen = p.derived.lifeRegen;
    if (p.combatTimer > 8 && !hasFx(p, 'vengeance')) regen += p.maxHp * 0.006;
    if (ps.lineage === 'thornkin' && this.nearTrees(p.x, p.y)) regen += 1;
    if (regen > 0 && p.hp < p.maxHp) this.heal(p, regen * dt, false);
    else if (regen < 0) p.hp = Math.max(1, p.hp + regen * dt);
    if (p.staminaDelay > 0) p.staminaDelay -= dt;
    else if (p.action?.kind !== 'block' && !this.ctl.sprinting) p.stamina = Math.min(p.maxStamina, p.stamina + p.derived.staminaRegen * dt);
    p.will = Math.min(p.maxWill, p.will + p.derived.willRegen * dt);
    // Channelled interaction.
    if (this.channel) {
      const moved = dist(p.x, p.y, this.channel.startX, this.channel.startY) > 6;
      if (moved || p.combatTimer < 0.05) {
        this.channel = null;
        this.events.emit('channel', null);
      } else {
        this.channel.t += dt;
        this.events.emit('channel', { text: this.channel.text, t: this.channel.t, dur: this.channel.dur });
        if (this.channel.t >= this.channel.dur) {
          const fn = this.channel.fn;
          this.channel = null;
          this.events.emit('channel', null);
          fn();
        }
      }
    }
    // Discrete actions.
    for (let k = 0; k < 4; k++) {
      if (inp.pressed.has(('belt' + (k + 1)) as 'belt1')) this.beltQueue = { k, t: 0.35 };
    }
    if (this.beltQueue) {
      this.beltQueue.t -= dt;
      if (this.beltQueue.t <= 0) this.beltQueue = null;
    }
    if (!isStunned(p)) {
      if (inp.pressed.has('interact') && !this.channel) this.tryInteract();
      if (inp.pressed.has('lantern')) this.toggleLantern();
      if (inp.pressed.has('shutter')) this.toggleShutter();
      if (inp.pressed.has('flare')) atk.flare(this);
      if (this.beltQueue && this.canQuickUse()) {
        const k = this.beltQueue.k;
        this.beltQueue = null;
        this.useBelt(k);
      }
      for (let k = 0; k < 4; k++) {
        if (inp.pressed.has(('ab' + (k + 1)) as 'ab1')) this.useAbilitySlot(k);
      }
    }
    if (p.action?.kind === 'interact') {
      p.action.t += dt;
      if (p.action.t >= p.action.dur) p.action = null;
    }
    updatePlayer(this, inp, dt);
    updateProgression(this, dt);
    updatePowers(this, dt);
    // Concealment in tall grass / reeds.
    const ti = Math.floor(p.y / TILE) * this.map.w + Math.floor(p.x / TILE);
    const o = this.map.obj[ti];
    this.playerConcealed = !!o && !!OBJ_BY_ID[o].conceal && Math.hypot(p.vx, p.vy) < 50;
    // Interaction hint.
    const it = this.channel ? null : findInteract(this);
    const text = it ? it.text : null;
    if ((this.interactTarget?.text ?? null) !== text) this.events.emit('interactHint', { text });
    this.interactTarget = it;
    // Environmental hazards.
    this.environmentHazards(dt);
  }

  useAbilitySlot(k: number): void {
    const id = this.ps.abilitySlots[k];
    if (!id) return;
    if (this.castAbility) this.castAbility(id);
  }
  castAbility: ((id: string) => void) | null = null;

  private tryInteract(): void {
    const t = this.interactTarget;
    if (!t) return;
    if (t.time > 0) this.beginChannel(t.text + '…', t.time, () => doInteract(this, t));
    else doInteract(this, t);
  }

  beginChannel(text: string, dur: number, fn: () => void): void {
    this.channel = { text, t: 0, dur, fn, startX: this.player.x, startY: this.player.y };
    this.events.emit('channel', { text, t: 0, dur });
  }

  /**
   * Belt items (flask, bombs, oils) can be used when free, while blocking or
   * drawing, or in an attack's recovery — never to cancel a roll, a stagger,
   * a swing in progress or another drink.
   */
  canQuickUse(): boolean {
    const a = this.player.action;
    if (!a) return true;
    return a.kind === 'block' || a.kind === 'draw' || a.kind === 'charge' || (a.kind === 'attack' && a.data?.phase === 'recovery');
  }

  /** Flask capacity: the flask's own charges plus gear that adds more (girdles). */
  flaskMax(): number {
    return this.ps.flask.max + Math.max(0, Math.round(this.player.stats.flaskCharges));
  }

  useBelt(k: number): void {
    const id = this.ps.belt[k];
    if (!id) return;
    if (!this.canQuickUse()) { this.beltQueue = { k, t: 0.35 }; return; }
    if (id === 'flask') useFlask(this);
    else useItemById(this, id);
    this.events.emit('ui', { topic: 'inventory' });
  }

  toggleLantern(): void {
    const ps = this.ps;
    if (!ps.equipment.lantern) { this.notifyOnce('nolantern', 'You have no lantern equipped.'); return; }
    if (this.hasPlayerFx('unlit')) { this.notifyOnce('unlit', 'Your Oath of the Unlit forbids it.'); return; }
    if (!ps.lanternLit) {
      if (ps.snuffed > 0) { this.notifyOnce('snuffed', 'The wick will not catch. Something is smothering it.'); return; }
      if (ps.fuel <= 0 && !this.hasPlayerFx('lastcandle')) { this.notifyOnce('nofuel', 'Your lantern is out of oil.'); return; }
    }
    ps.lanternLit = !ps.lanternLit;
    this.player.statsDirty = true;
    this.events.emit('lantern', { lit: ps.lanternLit });
    this.events.emit('sound', { id: ps.lanternLit ? 'lantern_on' : 'lantern_off' });
    this.lightTimer = 0;
  }

  /**
   * Close or open the lantern's shutters (lighting it shuttered if it was dark):
   * a dim, close glow that burns 40% of the fuel and draws far less notice, but
   * neither calms Dread nor lays the Gloam open.
   */
  toggleShutter(): void {
    const ps = this.ps;
    if (!ps.lanternLit) {
      ps.lanternShutter = true;
      this.toggleLantern();
      if (!ps.lanternLit) ps.lanternShutter = false;
      return;
    }
    ps.lanternShutter = !ps.lanternShutter;
    this.player.statsDirty = true;
    this.lightTimer = 0;
    this.events.emit('lantern', { lit: true });
    this.events.emit('sound', { id: ps.lanternShutter ? 'lantern_off' : 'lantern_on', vol: 0.5 });
  }

  snuffLantern(sec: number): void {
    if (this.hasPlayerFx('lastcandle')) return;
    if (this.ps.lanternLit) {
      this.ps.lanternLit = false;
      this.events.emit('lantern', { lit: false });
      this.events.emit('log', { text: 'The Choir\'s hymn smothers your lantern!', kind: 'warn' });
    }
    this.ps.snuffed = Math.max(this.ps.snuffed, sec);
    this.lightTimer = 0;
  }

  addFuel(n: number): void {
    this.ps.fuel = Math.min(100, this.ps.fuel + n);
  }

  hasPlayerFx(id: string): boolean {
    return hasFx(this.player, id);
  }

  notifyOnce(key: string, text: string): void {
    const last = this.notified.get(key) ?? -99;
    if (this.simTime - last < 2.5) return;
    this.notified.set(key, this.simTime);
    this.events.emit('log', { text, kind: 'warn' });
  }

  // ================================================================ creatures

  spawnCreature(id: string, x: number, y: number, level: number, opts: SpawnOpts = {}): Actor {
    const a = makeCreature(id, x, y, level, this.rng, opts);
    const def = CREATURE_BY_ID[id];
    if (def?.light) a.data.light = def.light;
    if (!opts.ownerId) {
      const dm = this.difficultyMults();
      a.data.dmgBase *= dm.dmg;
      a.data.lifeMult = dm.life;
      recalcCreature(a);
      a.hp = a.maxHp;
    }
    this.actors.push(a);
    brainOf(a, this.rng);
    this.events.emit('spawn', { actor: a });
    return a;
  }

  private updateCreature(a: Actor, dt: number): void {
    if (a.dead) return;
    if (a.statsDirty) recalcCreature(a);
    tickStatuses(this, a, dt);
    if (a.dead) return;
    if (a.invuln > 0) a.invuln -= dt;
    if (a.hitFlash > 0) a.hitFlash -= dt;
    a.combatTimer += dt;
    for (const [k, v] of a.cooldowns) if (v > 0) a.cooldowns.set(k, v - dt);
    this.decayPoise(a, dt);
    // Regeneration (trolls stop regenerating while burning).
    if (a.derived.lifeRegen > 0 && !a.hasStatus('burning')) a.hp = Math.min(a.maxHp, a.hp + a.derived.lifeRegen * dt);
    if (a.tags.has('regenerate') && !a.hasStatus('burning') && a.combatTimer > 0.8) {
      if (!a.data.burnedT || this.simTime - a.data.burnedT > 4) a.hp = Math.min(a.maxHp, a.hp + a.maxHp * 0.02 * dt);
    }
    if (a.hasStatus('burning')) a.data.burnedT = this.simTime;
    if (a.data.wardMax) {
      if (a.data.wardRegen > 0) a.data.wardRegen -= dt;
      else a.data.ward = Math.min(a.data.wardMax, a.data.ward + a.data.wardMax * 0.2 * dt);
    }
    // Actions.
    const act = a.action;
    if (act) {
      act.t += dt;
      if (act.kind === 'attack') updateCreatureAttack(this, a, dt);
      if (a.action && a.action.t >= a.action.dur) {
        const done = a.action;
        a.action = null;
        if (a.data.retreatAfter && a.brain) { (a.brain as { retreatT: number }).retreatT = 0.7; a.data.retreatAfter = false; }
        chainAttack(this, a, done);
      }
    }
    thinkCreature(this, a, dt);
    if (a.dead) return;
    // Integrate movement.
    const charging = a.action?.kind === 'attack' && (a.action.data?.atk as CreatureAttack | undefined)?.kind && ['charge', 'leap'].includes((a.action.data.atk as CreatureAttack).kind) && a.action.data.phase === 'active';
    const stunned = isStunned(a) || a.action?.kind === 'stagger';
    let speed = a.speed * (a.data.speedMult ?? 1) * statusSlow(a);
    if (a.hasStatus('feared')) speed *= 1.1;
    const gr = GROUND_BY_ID[groundAtPx(this.map, a.x, a.y)];
    if (!a.tags.has('flying')) speed *= gr.speed || 1;
    if (!charging) {
      const tvx = stunned ? 0 : a.moveX * speed, tvy = stunned ? 0 : a.moveY * speed;
      const accel = 900 * dt;
      a.vx += Math.max(-accel, Math.min(accel, tvx - a.vx));
      a.vy += Math.max(-accel, Math.min(accel, tvy - a.vy));
    }
    const bx = a.x, by = a.y;
    const hit = moveBody(this.map, a, a.vx * dt, a.vy * dt, true);
    a.data.blocked = hit && charging && Math.hypot(a.x - bx - a.vx * dt, a.y - by - a.vy * dt) > 1;
    // Feared creatures run from the player.
    if (a.hasStatus('feared')) {
      const ang = Math.atan2(a.y - this.player.y, a.x - this.player.x);
      a.moveX = Math.cos(ang); a.moveY = Math.sin(ang);
    }
    // Molten elites leave fire; magma crawlers too.
    if ((a.eliteMods.includes('molten') || a.tags.has('firetrail')) && Math.hypot(a.vx, a.vy) > 15 && this.rng.chance(dt * 3)) addSurface(this, a.x, a.y, 'fire', 3, a, 3 + a.level);
    if (a.eliteMods.includes('frozen') && this.rng.chance(dt * 2)) {
      // "Its presence slows": anyone hostile close by feels the cold.
      for (const o of this.actorsNear(a.x, a.y, 56)) if (!o.dead && this.hostile(a, o)) applyStatus(this, o, 'cold', { dur: 1.2 });
    }
    if (a.eliteMods.includes('storming') && a.targetId && this.rng.chance(dt * 0.4)) {
      const t = this.actorById(a.targetId);
      if (t) atk.lightningStrike(this, t.x + this.rng.range(-30, 30), t.y + this.rng.range(-30, 30), a, a.data.dmgBase * 0.8);
    }
  }

  private decayPoise(a: Actor, dt: number): void {
    if (a.data.poiseTimer > 0) a.data.poiseTimer -= dt;
    else if (a.poiseDamage > 0) a.poiseDamage = Math.max(0, a.poiseDamage - 40 * dt);
  }

  despawn(a: Actor, fade: boolean): void {
    a.dead = true;
    a.data.despawned = true;
    if (fade) this.events.emit('explosion', { x: a.x, y: a.y, radius: 12, element: 'gloam' });
    this.corpseTimers.set(a.id, 0);
  }

  private cleanupCorpses(dt: number): void {
    let any = false;
    for (const a of this.actors) {
      if (!a.dead || a.isPlayer) continue;
      const t = (this.corpseTimers.get(a.id) ?? 8) - dt;
      this.corpseTimers.set(a.id, t);
      if (t <= 0 || a.data.despawned) any = true;
    }
    if (any) {
      this.actors = this.actors.filter((a) => {
        if (!a.dead || a.isPlayer) return true;
        const t = this.corpseTimers.get(a.id) ?? 1;
        const keep = t > 0 && !a.data.despawned;
        if (!keep) this.corpseTimers.delete(a.id);
        return keep;
      });
    }
  }

  actorById(id: number): Actor | null {
    if (!id) return null;
    if (id === this.player.id) return this.player;
    for (const a of this.actors) if (a.id === id) return a;
    return null;
  }

  actorsNear(x: number, y: number, r: number): Actor[] {
    return this.spatial.query(x, y, r, []);
  }

  /** Is (x, y) on screen, or within `margin` of it? Always false when nothing is drawn. */
  inView(x: number, y: number, margin = 2 * TILE): boolean {
    const v = this.view;
    return !!v && Math.abs(x - v.x) < v.hw + margin && Math.abs(y - v.y) < v.hh + margin;
  }

  /**
   * The distance from (x, y) along `ang` at which something can appear unseen:
   * `r` itself when that point is off screen, else just past the screen's edge
   * (plus `margin`) along the same line.
   */
  offscreenRadius(x: number, y: number, ang: number, r: number, margin = 2 * TILE): number {
    const v = this.view;
    if (!v) return r;
    const dir = [Math.cos(ang), Math.sin(ang)], lo = [v.x - v.hw - margin - x, v.y - v.hh - margin - y], hi = [v.x + v.hw + margin - x, v.y + v.hh + margin - y];
    // Where the line enters and leaves the rectangle (slab clipping).
    let t0 = -Infinity, t1 = Infinity;
    for (let k = 0; k < 2; k++) {
      if (Math.abs(dir[k]) < 1e-9) {
        if (lo[k] > 0 || hi[k] < 0) return r;
        continue;
      }
      const a = lo[k] / dir[k], b = hi[k] / dir[k];
      t0 = Math.max(t0, Math.min(a, b));
      t1 = Math.min(t1, Math.max(a, b));
    }
    return t0 < t1 && r > t0 && r < t1 ? t1 + 1 : r;
  }

  hostile(a: Actor, b: Actor): boolean {
    return actorsHostile(a, b, this.ps.rep, this.hasPlayerFx('palecrown'));
  }

  /** Would an attack made by `owner` (alive or since killed) hurt `t`? */
  hostileFrom(owner: Actor, t: Actor): boolean {
    return actorsHostile(owner, t, this.ps.rep, this.hasPlayerFx('palecrown'), true);
  }

  nearestHostile(owner: Actor | null, x: number, y: number, r: number, exclude?: Set<number>): Actor | null {
    let best: Actor | null = null, bd = r;
    for (const a of this.actorsNear(x, y, r)) {
      if (a.dead || exclude?.has(a.id)) continue;
      if (owner ? !this.hostile(owner, a) : a.isPlayer) continue;
      const d = dist(x, y, a.x, a.y);
      if (d < bd) { bd = d; best = a; }
    }
    return best;
  }

  alertAllies(a: Actor, target: Actor): void {
    for (const o of this.actorsNear(a.x, a.y, 150)) {
      if (o === a || o.dead || o.isPlayer || o.targetId) continue;
      if (o.faction !== a.faction && !(a.data.packId && o.data.packId === a.data.packId)) continue;
      if (!this.hostile(o, target) && !(target.isPlayer && a.data.provoked)) continue;
      if (target.isPlayer && a.data.provoked && o.faction === a.faction) o.data.provoked = true;
      o.targetId = target.id;
      if (o.brain && o.brain.state === 'hidden' && dist(o.x, o.y, target.x, target.y) > 60) continue;
      if (o.hidden) { o.hidden = false; if (o.brain) o.brain.state = 'engage'; }
    }
  }

  packAttackers(a: Actor): number {
    if (!a.data.packId) return 0;
    let n = 0;
    for (const o of this.actorsNear(a.x, a.y, 200)) if (o !== a && !o.dead && o.data.packId === a.data.packId && o.action?.kind === 'attack') n++;
    return n;
  }

  countMinions(a: Actor, id: string): number {
    let n = 0;
    for (const o of this.actors) if (!o.dead && o.data.master === a.id && o.defId === id) n++;
    return n;
  }

  woundedAllyNear(a: Actor, r: number): boolean {
    return this.actorsNear(a.x, a.y, r).some((o) => !o.dead && o !== a && !this.hostile(a, o) && o.hp < o.maxHp * 0.6);
  }

  summonMinion(owner: Actor, id: string, x: number, y: number): void {
    if (!passable(this.map, x, y)) { x = owner.x; y = owner.y; }
    const m = this.spawnCreature(id, x, y, Math.max(1, owner.level - 1), { spawnKey: owner.spawnKey || 'amb', faction: owner.faction });
    // Summoned adds are meant to be cleared quickly: half the life of their kind.
    m.data.lifeMult = (m.data.lifeMult ?? 1) * SUMMON_LIFE;
    recalcCreature(m);
    m.hp = m.maxHp;
    m.data.summonedBy = owner.id;
    m.targetId = owner.targetId;
    m.data.xp = Math.round(m.data.xp * 0.3);
    m.data.noLoot = true;
    m.ownerId = 0;
    m.data.master = owner.id;
    this.events.emit('explosion', { x, y, radius: 10, element: 'gloam' });
  }

  // Override countMinions semantics: summoned creatures record their master.
  countMinionsOf(a: Actor, id: string): number {
    let n = 0;
    for (const o of this.actors) if (!o.dead && o.data.master === a.id && o.defId === id) n++;
    return n;
  }

  // ================================================================ combat hooks

  heal(a: Actor, amount: number, show: boolean): void {
    if (a.dead || amount <= 0) return;
    const mult = 1 + a.stats.healingPct / 100;
    const before = a.hp;
    a.hp = Math.min(a.maxHp, a.hp + amount * mult);
    if (show && a.hp - before >= 1) this.events.emit('heal', { target: a, amount: a.hp - before });
  }

  stagger(a: Actor, dur: number): void {
    if (a.tags.has('immovable')) return;
    if (a.action?.data?.areaId) {
      const ar = this.areas.find((x) => x.id === a.action!.data.areaId);
      if (ar && ar.t < ar.delay) ar.dead = true;
    }
    a.action = { kind: 'stagger', t: 0, dur, dirX: 0, dirY: 0, moveMult: 0, lockFacing: true, hit: new Set() };
    this.events.emit('sound', { id: 'stagger', x: a.x, y: a.y });
  }

  guardBreak(a: Actor): void {
    this.stagger(a, 0.9);
    this.events.emit('log', { text: a.isPlayer ? 'Your guard is broken!' : `${a.name}'s guard breaks!`, kind: 'combat' });
  }

  onPerfectDodge(a: Actor): void {
    if (!a.isPlayer) return;
    applyStatus(this, a, 'emberstep', { source: a });
    this.slowmo = 0.3;
    this.events.emit('dodge', { actor: a, perfect: true });
    this.recordDeed('perfect_dodge', 1);
    // Shadowstep: the next attack within two seconds is a heavier critical strike.
    const ss = fx(a, 'p_shadowstep');
    if (ss) { a.data.shadowT = this.simTime + 2; a.data.shadowV = ss[0]; }
    const nova = hasFx(a, 'frostnova') ? (a.data.fx as Map<string, number[]>).get('frostnova')! : null;
    if (nova) atk.explode(this, a.x, a.y, 44, { frost: nova[0] + a.level * 2 }, a, 'frost', [{ id: 'chilled', chance: 1 }, { id: 'chilled', chance: 1 }]);
    if (hasFx(a, 'afterimage')) {
      const ax = a.x, ay = a.y;
      this.schedule(0.25, () => {
        this.events.emit('explosion', { x: ax, y: ay, radius: 30, element: 'gloam' });
        for (const o of this.actorsNear(ax, ay, 40)) {
          if (o.dead || !this.hostile(a, o)) continue;
          playerWeaponHit(this, a, o, { ...WEAPON_PATTERNS.sword[2], dmg: 1.5 }, 0, Math.atan2(o.y - ay, o.x - ax));
        }
      });
    }
  }

  retortBash(defender: Actor, attacker: Actor): void {
    if (!defender.isPlayer) return;
    this.schedule(0.05, () => {
      if (attacker.dead) return;
      playerWeaponHit(this, defender, attacker, { ...WEAPON_PATTERNS.mace[1], dmg: 1 }, 0, Math.atan2(attacker.y - defender.y, attacker.x - defender.x));
      applyStatus(this, attacker, 'stunned', { dur: 0.8, source: defender });
      this.events.emit('sound', { id: 'bash', x: defender.x, y: defender.y });
    });
  }

  spawnHealBloom(x: number, y: number): void {
    const d = spawnDrop(this, x, y, null, 0, 0);
    d.heal = 0.06;
  }

  /** Visual lightning between two points. */
  lightningArc(x1: number, y1: number, x2: number, y2: number): void {
    this.events.emit('arc', { x1, y1, x2, y2, color: 0xc8c0ff });
  }

  /** Equip with oath checks and visual refresh. */
  equip(uid: number, slot?: Slot): EquipFail | 'oath' {
    const ps = this.ps;
    const it = ps.inventory.find((x) => x && x.uid === uid);
    if (it && ps.oaths.some((o) => o.id === 'ascetic' && !o.broken)) {
      const b = equipBase(it);
      if (b && b.kind === 'armor' && b.slot === 'chest' && b.weight !== 'light') {
        this.notifyOnce('ascetic', 'Your Oath of the Ascetic forbids heavier armour.');
        return 'oath';
      }
    }
    const r = equipItem(ps, uid, slot);
    if (!r) this.afterEquipChange();
    else if (r === 'level') this.notifyOnce('eqlvl', 'You are not experienced enough to use that.');
    else if (r === 'bound') this.notifyOnce('eqbound', 'A cursed item binds you. Cleanse it at an Ember Altar.');
    else if (r === 'full') this.notifyOnce('eqfull', 'No room in your pack.');
    return r;
  }

  unequipSlot(slot: Slot): EquipFail {
    const r = unequip(this.ps, slot);
    if (!r) this.afterEquipChange();
    else if (r === 'bound') this.notifyOnce('eqbound', 'A cursed item binds you. Cleanse it at an Ember Altar.');
    else if (r === 'full') this.notifyOnce('eqfull', 'No room in your pack.');
    return r;
  }

  afterEquipChange(): void {
    if (!this.ps.equipment.lantern && this.ps.lanternLit) this.ps.lanternLit = false;
    this.refreshPlayerVisual();
    this.recalcPlayerNow();
    this.ps.flask.charges = Math.min(this.ps.flask.charges, this.flaskMax());
    this.events.emit('ui', { topic: 'inventory' });
    this.events.emit('sound', { id: 'equip' });
  }

  onParry(defender: Actor, attacker: Actor | null): void {
    this.events.emit('parry', { actor: defender, attackerId: attacker?.id ?? 0 });
    this.events.emit('sound', { id: 'parry', x: defender.x, y: defender.y });
    this.hitstop = Math.max(this.hitstop, 0.09);
    if (attacker && !attacker.dead) {
      this.stagger(attacker, attacker.rank === 'boss' ? 1.2 : 1.1);
      attacker.poiseDamage = 0;
    }
    if (defender.isPlayer) {
      applyStatus(this, defender, 'riposte', { source: defender });
      if (hasFx(defender, 'retaliate')) applyStatus(this, defender, 'retaliate', { source: defender });
      this.recordDeed('parry', 1);
      defender.stamina = Math.min(defender.maxStamina, defender.stamina + (hasFx(defender, 'stillheart') ? 30 : 10));
      const nova = (defender.data.fx as Map<string, number[]> | undefined)?.get('frostnova');
      if (nova) atk.explode(this, defender.x, defender.y, 44, { frost: nova[0] + defender.level * 2 }, defender, 'frost', [{ id: 'chilled', chance: 1 }]);
      if (hasFx(defender, 'hearthkeeper')) atk.radianceBurst(this, defender, defender.x, defender.y, 2.2);
      powerOnParry(this, defender, attacker);
    }
  }

  dealDirect(src: Actor | null, t: Actor, hit: Hit): HitResult {
    return dealHit(this, src, t, hit);
  }

  applyStatusTo(t: Actor, id: string, src: Actor | null, power = 1, dur?: number): boolean {
    return applyStatus(this, t, id, { power, dur, source: src });
  }

  removeStatusFrom(t: Actor, id: string): void {
    removeStatus(this, t, id);
  }

  kill(a: Actor, killer: Actor | null, hit: Hit | null): void {
    if (a.dead) return;
    if (a.isPlayer) {
      // Saltwife's Promise.
      if (hasFx(a, 'saltwife') && this.ps.saltwifeDay !== this.time.day) {
        this.ps.saltwifeDay = this.time.day;
        a.hp = a.maxHp * 0.5;
        this.events.emit('notify', { title: 'Saltwife\'s Promise', text: '"Come home," she said.', kind: 'relic' });
        this.events.emit('flash', { color: 0xa0d8ff, alpha: 0.4 });
        return;
      }
      // Pact of Shadows: the dark takes your Dread instead.
      if (hasFx(a, 'pact') && this.ps.dread >= 50 && (a.data.pactT ?? -999) < this.simTime - 120) {
        a.data.pactT = this.simTime;
        this.ps.dread = 0;
        a.hp = Math.max(1, a.maxHp * 0.15);
        a.invuln = 1;
        this.events.emit('notify', { title: 'Pact of Shadows', text: 'The dark takes its due. Not yet.', kind: 'warning' });
        this.events.emit('flash', { color: 0x401060, alpha: 0.5 });
        return;
      }
      this.playerDeath(killer, hit);
      return;
    }
    // Skeletons reassemble unless destroyed properly.
    if (a.tags.has('reassemble') && !a.data.reassembled && hit) {
      const proper = hit.weaponTags?.includes('blunt') || (hit.dmg.fire ?? 0) > 0 || (hit.dmg.radiance ?? 0) > 0 || hit.kind === 'spell';
      if (!proper) {
        a.data.reassembled = true;
        a.dead = true;
        a.action = null;
        this.events.emit('death', { actor: a, killerId: killer?.id ?? 0 });
        this.schedule(4.5, () => {
          if (!this.actors.includes(a)) return;
          a.dead = false;
          a.hp = a.maxHp * 0.5;
          this.corpseTimers.delete(a.id);
          this.events.emit('log', { text: 'The bones pull themselves back together.', kind: 'warn' });
          this.events.emit('explosion', { x: a.x, y: a.y, radius: 12, element: 'gloam' });
        });
        this.corpseTimers.set(a.id, 9);
        return;
      }
    }
    a.dead = true;
    a.hp = 0;
    a.action = null;
    a.deathTime = this.simTime;
    this.corpseTimers.set(a.id, 8);
    this.events.emit('death', { actor: a, killerId: killer?.id ?? 0 });
    this.events.emit('sound', { id: 'death_' + a.family, x: a.x, y: a.y });
    const byPlayer = killer?.isPlayer || killer?.ownerId === this.player.id || a.data.playerDamaged;
    if (killer) onKillEffects(this, killer, a, hit);
    if (a.eliteMods.includes('vengeful')) atk.explode(this, a.x, a.y, 40, { fire: a.data.dmgBase * 1.4 }, null, 'fire');
    if (byPlayer && !a.ownerId) {
      this.ps.stats.kills++;
      if (a.data.xp) this.grantXp(a.data.xp, a.x, a.y - 16);
      this.recordKillDeeds(a);
      this.dropLoot(a);
      if (killer?.isPlayer || killer?.ownerId === this.player.id) {
        const h = this.player;
        if (h.stats.lifeOnKill > 0) this.heal(h, h.stats.lifeOnKill, true);
        if (h.stats.willOnKill > 0) h.will = Math.min(h.maxWill, h.will + h.stats.willOnKill);
        if (hasFx(h, 'bloodoath')) this.heal(h, h.maxHp * 0.08, true);
        if (a.data.huntMark && a.data.huntMark > this.simTime) h.stamina = h.maxStamina;
      }
      if ((a.rank === 'champion' || a.rank === 'boss') && !a.data.named) {
        this.events.emit('notify', { title: `${a.name} has fallen`, text: a.rank === 'boss' ? 'The way forward is open.' : 'A name the region will remember.', kind: 'discovery' });
      }
      this.onKill(a);
    }
    if (a.family === 'gloam' && !a.ownerId && !a.data.noLoot) {
      const motes = a.rank === 'normal' ? 1 : 3;
      for (let k = 0; k < motes; k++) spawnDrop(this, a.x, a.y, null, 0, a.rank === 'normal' ? 3 : 6);
    }
    onPoiCreatureDeath(this, a);
  }

  /** Quest and world hooks set by higher-level systems. */
  onKill: (a: Actor) => void = () => {};

  private dropLoot(a: Actor): void {
    if (a.data.noLoot) return;
    const def = CREATURE_BY_ID[a.defId];
    const rank = a.rank === 'boss' ? 'boss' : a.rank === 'champion' ? 'champion' : a.rank === 'elite' ? 'elite' : 'normal';
    const r = rollLoot(this.rng, {
      ilvl: a.level, rank, family: a.family, lootRarity: this.player.stats.lootRarity, silverFind: this.player.stats.silverPct,
      foundRelics: new Set(this.ps.foundRelics), extra: def?.drops, source: a.data.relicSource, dice: this.hasPlayerFx('dice'),
    });
    for (const it of r.items) spawnDrop(this, a.x, a.y, it);
    if (r.silver > 0) spawnDrop(this, a.x, a.y, null, r.silver);
  }

  explode(x: number, y: number, r: number, dmg: Record<string, number>, owner: Actor | null, el: string): void {
    atk.explode(this, x, y, r, dmg, owner, el as never);
  }
  lightningStrike(x: number, y: number, owner: Actor | null, dmg: number): void {
    atk.lightningStrike(this, x, y, owner, dmg);
  }
  poisonCloud(x: number, y: number, owner: Actor | null, dps: number): void {
    atk.poisonCloud(this, x, y, owner, dps);
  }
  radianceBurst(p: Actor, x: number, y: number, mult: number): void {
    atk.radianceBurst(this, p, x, y, mult);
  }
  meleeSweep(a: Actor, center: number, arc: number, reach: number, width: number, thrust: boolean, cb: (t: Actor) => void): void {
    atk.meleeSweep(this, a, center, arc, reach, width, thrust, cb);
  }
  breakObjectsInArc(a: Actor, center: number, arc: number, reach: number, hit: Set<number>): void {
    atk.breakObjectsInArc(this, a, center, arc, reach, hit);
  }
  firePlayerProjectile(p: Actor, angle: number, power: number, kind: 'arrow' | 'bolt' | 'spell', extra = 1): void {
    atk.firePlayerProjectile(this, p, angle, power, kind, extra);
  }
  fireCreatureProjectile(a: Actor, k: CreatureAttack, x: number, y: number, angle: number, targetId: number): void {
    atk.fireCreatureProjectile(this, a, k, x, y, angle, targetId);
  }
  spawnCreatureArea(a: Actor, k: CreatureAttack, cx: number, cy: number, windup: number, scale: number, follow = false): AreaEffect {
    return atk.spawnCreatureArea(this, a, k, cx, cy, windup, scale, follow);
  }
  burstProjectile(p: Projectile, owner: Actor | null, spare?: Set<number>): void {
    atk.burstProjectile(this, p, owner, spare);
  }
  weaponBurst(p: Actor, x: number, y: number, r: number, mult: number, step: import('../data/attacks').AttackStep): void {
    atk.weaponBurst(this, p, x, y, r, mult, step);
  }
  fissure(p: Actor, aim: number, mult: number): void {
    atk.fissure(this, p, aim, mult);
  }
  fireTrail(p: Actor, aim: number, reach: number): void {
    atk.fireTrail(this, p, aim, reach);
  }
  addSurface(x: number, y: number, type: SurfaceType, dur: number, owner: Actor | null): void {
    addSurface(this, x, y, type, dur, owner);
  }
  igniteGround(x: number, y: number, r: number): void {
    igniteGround(this, x, y, r);
  }
  surfaceLights(): LightSource[] {
    return surfaceLights(this);
  }
  playerFireImmune(): boolean {
    return this.hasPlayerFx('cinderwake') || this.hasPlayerFx('ashmother');
  }

  bombBurst(kind: string, x: number, y: number, owner: Actor | null): void {
    const L = owner?.level ?? 1;
    // Bombardier (a belt or glove Power): wider bursts, longer-lasting ground.
    const bd = owner ? fx(owner, 'p_bombardier') : null;
    const R = 1 + (bd ? bd[0] / 100 : 0), D = bd ? 2 : 1;
    const n = bd ? 9 : 6;
    switch (kind) {
      case 'fire':
        atk.explode(this, x, y, 34 * R, { fire: 12 + L * 3.2 }, owner, 'fire', [{ id: 'burning', chance: 1, power: 3 + L }]);
        igniteGround(this, x, y, 30 * R);
        for (let k = 0; k < n; k++) addSurface(this, x + this.rng.range(-20, 20) * R, y + this.rng.range(-20, 20) * R, 'fire', 5 * D, owner);
        break;
      case 'frost':
        atk.explode(this, x, y, 36 * R, { frost: 10 + L * 2.6 }, owner, 'frost', [{ id: 'chilled', chance: 1 }, { id: 'chilled', chance: 1 }, { id: 'chilled', chance: 1 }]);
        for (let k = 0; k < n; k++) addSurface(this, x + this.rng.range(-24, 24) * R, y + this.rng.range(-24, 24) * R, 'ice', 8 * D, owner);
        break;
      case 'flash':
        spawnArea(this, {
          x, y, radius: 60 * R, delay: 0, ownerId: owner?.id ?? 0, visual: 'radiance', light: { radius: 8, color: 0xfff0c0 },
          hit: { dmg: { radiance: 8 + L * 2.5 }, kind: 'spell', crit: false, canBlock: false, knock: 80 },
          onHit: (g, a) => { if (a.family === 'gloam') g.applyStatusTo(a, 'stunned', owner, 1, 2.5); a.hidden = false; a.alpha = 1; },
        });
        this.events.emit('flash', { color: 0xfff4d0, alpha: 0.3 });
        this.events.emit('explosion', { x, y, radius: 60 * R, element: 'radiance' });
        this.revealSeals(x, y, 60 * R);
        break;
      case 'oil':
        for (let k = 0; k < n + 4; k++) addSurface(this, x + this.rng.range(-26, 26) * R, y + this.rng.range(-26, 26) * R, 'oil', 30 * D, owner);
        for (const a of this.actorsNear(x, y, 34 * R)) if (!a.dead) this.applyStatusTo(a, 'oiled', owner, 1, 15 * D);
        this.events.emit('explosion', { x, y, radius: 26 * R, element: 'physical' });
        break;
    }
  }

  // ================================================================ deeds, xp, items

  recordDeed(kind: string, n: number): void {
    if (n <= 0) return;
    this.ps.deeds[kind] = (this.ps.deeds[kind] ?? 0) + n;
    if (this.onDeed) this.onDeed(kind, n);
  }
  onDeed: ((kind: string, n: number) => void) | null = null;

  recordDamageDeeds(attacker: Actor, target: Actor, hit: Hit, total: number, el: string): void {
    if (attacker.isPlayer) this.recordDeed('dmg_' + el, total);
    // What hurt an elite most (a named foe learns to resist it).
    if ((attacker.isPlayer || attacker.ownerId === this.player.id) && target.rank !== 'normal') {
      const by = (target.data.dmgByEl ??= {}) as Record<string, number>;
      by[el] = (by[el] ?? 0) + total;
    }
    void hit;
  }

  private recordKillDeeds(a: Actor): void {
    this.recordDeed('kill', 1);
    this.recordDeed('kill_' + a.family, 1);
    this.recordDeed('slain_' + a.defId, 1);
    if (this.playerLight < DARK) this.recordDeed('kill_dark', 1);
    if (this.time.isNight) this.recordDeed('kill_night', 1);
    if (a.rank !== 'normal') this.recordDeed('kill_elite', 1);
  }

  grantXp(amount: number, x: number, y: number): void {
    const ps = this.ps;
    if (ps.level >= 40) return;
    const gain = Math.max(1, Math.round(amount * (1 + this.player.stats.xpPct / 100)));
    ps.xp += gain;
    this.events.emit('xp', { amount: gain, x, y });
    while (ps.xp >= xpToNext(ps.level) && ps.level < 40) {
      ps.xp -= xpToNext(ps.level);
      ps.level++;
      ps.attrPoints += 2;
      ps.talentPoints += 1;
      this.player.level = ps.level;
      this.player.statsDirty = true;
      this.recalcPlayerNow();
      this.player.hp = this.player.maxHp;
      this.player.stamina = this.player.maxStamina;
      this.player.will = this.player.maxWill;
      this.events.emit('levelup', { level: ps.level });
      this.events.emit('notify', { title: `Level ${ps.level}`, text: '+2 attribute points, +1 talent point', kind: 'level' });
      this.events.emit('sound', { id: 'levelup' });
      if (ps.level % 10 === 0 && ps.oathSlots < 3) {
        ps.oathSlots++;
        this.events.emit('notify', { title: 'A New Vow', text: 'You may now keep another Oath.', kind: 'oath' });
      }
    }
  }

  spendAttribute(a: (typeof ATTRIBUTES)[number]): boolean {
    if (this.ps.attrPoints <= 0) return false;
    this.ps.attrPoints--;
    this.ps.attrs[a]++;
    this.player.statsDirty = true;
    this.recalcPlayerNow();
    this.events.emit('ui', { topic: 'character' });
    return true;
  }

  giveItem(item: Item, x: number, y: number): void {
    if (canAdd(this.ps, item)) {
      addItem(this.ps, item);
      this.events.emit('pickup', { item, qty: item.qty, x, y });
      this.onItemAcquired(item);
    } else {
      spawnDrop(this, x, y, item);
      this.notifyOnce('fullpack', 'Your pack is full — it falls to the ground.');
    }
    this.events.emit('ui', { topic: 'inventory' });
  }

  isMaterialItem(it: Item): boolean {
    return isMaterial(it);
  }

  onItemAcquired(it: Item): void {
    if (it.relic && !this.ps.foundRelics.includes(it.relic)) {
      this.ps.foundRelics.push(it.relic);
      const r = RELIC_BY_ID[it.relic];
      this.events.emit('notify', { title: 'A Dormant Relic', text: `${r?.name ?? 'Something old'} — its power sleeps. Trial: ${r?.trial.text ?? ''}`, kind: 'relic' });
      this.events.emit('sound', { id: 'relic' });
    } else if (it.rarity === 'exalted' || it.rarity === 'cursed') {
      // Name the Power: it is what makes the find matter.
      const pw = powerOf(it);
      const text = pw ? `◆ ${pw.def.names[0]}${it.rarity === 'cursed' ? ' — power, with a price.' : ''}` : it.rarity === 'cursed' ? 'Power, with a price.' : 'An exalted find.';
      this.events.emit('notify', { title: itemName(it), text, kind: 'discovery' });
    }
    if (this.onAcquire) this.onAcquire(it);
    this.events.emit('ui', { topic: 'inventory' });
  }
  onAcquire: ((it: Item) => void) | null = null;

  advanceRelic(it: Item, frac: number): void {
    const r = relicOf(it);
    if (!r || it.dormant === undefined) return;
    it.dormant = Math.min(r.trial.goal, it.dormant + r.trial.goal * frac);
    if (it.dormant >= r.trial.goal) this.awakenRelic(it);
    else this.events.emit('log', { text: `${r.name}: trial ${Math.floor(it.dormant)}/${r.trial.goal}`, kind: 'info' });
  }

  awakenRelic(it: Item): void {
    const r = relicOf(it);
    if (!r) return;
    it.dormant = undefined;
    it.name = r.name;
    this.events.emit('notify', { title: `${r.name} Awakens`, text: r.powerText, kind: 'relic' });
    this.events.emit('flash', { color: 0xffc060, alpha: 0.3 });
    this.events.emit('sound', { id: 'awaken' });
    this.player.statsDirty = true;
  }

  // ================================================================ player death

  private playerDeath(killer: Actor | null, hit: Hit | null): void {
    const p = this.player;
    p.dead = true;
    p.hp = 0;
    p.action = null;
    this.ps.stats.deaths++;
    this.ps.lanternLit = false;
    const lost = Math.floor(this.ps.silver / 2);
    // A second death before reclaiming loses the old remnant (its marker may linger on another map; it is inert).
    if (this.ps.remnant) { this.removeRemnantObject(); this.ps.remnant = null; }
    this.ps.silver -= lost;
    if (lost > 0) {
      this.ps.remnant = { mapId: this.mapId, x: p.x, y: p.y, silver: lost };
      const spot = this.findFreeTileNear(Math.floor(p.x / TILE), Math.floor(p.y / TILE));
      if (spot) {
        this.map.setObj(spot[0], spot[1], O.remnant, 0);
        this.ps.remnant.x = spot[0] * TILE + 8;
        this.ps.remnant.y = spot[1] * TILE + 8;
      }
    }
    const cause = killer ? killer.name : hit?.kind === 'dot' ? 'your wounds' : 'the Realms';
    this.events.emit('death_player', { cause });
    this.events.emit('sound', { id: 'player_death' });
    if (this.onPlayerDeath) this.onPlayerDeath(killer);
  }
  /** World systems that care who killed the player (named foes). */
  onPlayerDeath: ((killer: Actor | null) => void) | null = null;
  /** A chest about to be opened; a system may claim it instead (a mimic). Returns true if it did. */
  chestTrap: ((tx: number, ty: number) => boolean) | null = null;
  /** The player's Flare went off (mimics spring in its light). */
  onFlare: ((x: number, y: number, r: number) => void) | null = null;

  private removeRemnantObject(): void {
    const r = this.ps.remnant;
    if (!r || r.mapId !== this.mapId) return;
    const tx = Math.floor(r.x / TILE), ty = Math.floor(r.y / TILE);
    if (this.map.objAt(tx, ty) === O.remnant) this.map.setObj(tx, ty, 0);
  }

  respawnPlayer(): void {
    const p = this.player;
    const rp = this.ps.restPoint;
    if (rp.mapId !== this.mapId && this.changeMapTo) this.changeMapTo(rp.mapId);
    p.x = rp.x;
    p.y = rp.y;
    p.vx = p.vy = 0;
    p.dead = false;
    p.statuses = [];
    p.statsDirty = true;
    this.recalcPlayerNow();
    p.hp = p.maxHp;
    p.stamina = p.maxStamina;
    p.will = p.maxWill;
    this.ps.flask.charges = this.flaskMax();
    this.ps.dread = 0;
    this.time.hours += 2;
    // Clear nearby hostiles so the player does not respawn into a fight.
    for (const a of this.actors) if (!a.isPlayer && !a.dead && dist(a.x, a.y, p.x, p.y) < 200 && this.hostile(a, p)) this.despawn(a, false);
    this.events.emit('flash', { color: 0xffffff, alpha: 0.5 });
  }
  changeMapTo: ((mapId: string) => void) | null = null;

  // ================================================================ world queries

  currentRegion(): Region | null {
    if (this.inDungeon) return null;
    const r = this.map.region;
    if (!r) return null;
    const tx = Math.floor(this.player.x / TILE), ty = Math.floor(this.player.y / TILE);
    if (!this.map.inBounds(tx, ty)) return null;
    return this.world.macro.regions[r[ty * this.map.w + tx]] ?? null;
  }

  regionAt(x: number, y: number): Region | null {
    const r = this.world.overworld.region;
    const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
    if (!r || !this.world.overworld.inBounds(tx, ty)) return null;
    return this.world.macro.regions[r[ty * this.world.overworld.w + tx]] ?? null;
  }

  levelAt(x: number, y: number): number {
    if (this.inDungeon && this.dungeonLevel) return this.dungeonLevel;
    return this.regionAt(x, y)?.level ?? 1;
  }
  dungeonLevel = 0;

  mapSeed(): number {
    return this.mapId === 'overworld' ? 0 : hash2(this.mapId.length, this.mapId.charCodeAt(this.mapId.length - 1), 7);
  }

  inGloamreach(): boolean {
    return this.currentRegion()?.biome === B.Gloamreach;
  }

  ambientDark(): boolean {
    return this.ambient < 0.45;
  }

  isDarkFor(t: Actor): boolean {
    return lightLevelAt(this, t.x, t.y) < DARK;
  }

  lightAt(x: number, y: number): number {
    return lightLevelAt(this, x, y);
  }

  inPlayerLight(x: number, y: number): boolean {
    if (!this.ps.lanternLit) return false;
    return dist(x, y, this.player.x, this.player.y) < lanternRadiusPx(this);
  }

  lanternGlare(): number {
    const it = this.ps.equipment.lantern;
    const b = it ? equipBase(it) : null;
    return b && b.kind === 'lantern' ? b.glare : 1.8;
  }

  losPx(x1: number, y1: number, x2: number, y2: number): boolean {
    return this.map.lineOfSight(Math.floor(x1 / TILE), Math.floor(y1 / TILE), Math.floor(x2 / TILE), Math.floor(y2 / TILE));
  }

  passablePx(x: number, y: number): boolean {
    return passable(this.map, x, y);
  }

  blockedAhead(a: Actor, dx: number, dy: number, ahead: number): boolean {
    const x = a.x + dx * (ahead + a.radius), y = a.y + dy * (ahead + a.radius);
    return tileBlocks(this.map, Math.floor(x / TILE), Math.floor(y / TILE)) || pointBlocked(this.map, x, y, true);
  }

  nearRestingFire(x: number, y: number): boolean {
    for (const l of this.lights) {
      if (l.r >= 6 * TILE && !l.lantern && dist(x, y, l.x, l.y) < l.r * 0.8) return true;
    }
    return false;
  }

  nearTrees(x: number, y: number): boolean {
    const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
    let n = 0;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      const o = this.map.objAt(tx + dx, ty + dy);
      if (o && OBJ_BY_ID[o].kind === 'tree') n++;
    }
    return n >= 3;
  }

  findFreeTileNear(tx: number, ty: number): [number, number] | null {
    for (let r = 0; r < 4; r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = tx + dx, y = ty + dy;
        if (!this.map.inBounds(x, y) || tileBlocks(this.map, x, y) || this.map.objAt(x, y)) continue;
        if (GROUND_BY_ID[this.map.groundAt(x, y)].liquid) continue;
        return [x, y];
      }
    }
    return null;
  }

  beaconLitIn(regionId: number): boolean {
    return this.beacons.has(regionId);
  }

  poiFamilyHint(kind: string): string {
    switch (kind) {
      case 'bandit_camp': case 'hideout': return 'ashrunners';
      case 'lair': return 'beast';
      case 'ember_crater': return 'elemental';
      case 'rift': case 'lost_village': return 'gloam';
      case 'sanctum': return 'choir';
      case 'pale_tomb': case 'solmara': return 'pale';
      default: return 'undead';
    }
  }

  // ================================================================ discovery

  private updateDiscovery(dt: number): void {
    this.discoverTimer -= dt;
    if (this.discoverTimer > 0) return;
    this.discoverTimer = 0.5;
    if (this.inDungeon) return;
    const p = this.player;
    // Map fog.
    const n = this.world.macro.n;
    const cx = Math.floor(p.x / TILE / MRES), cy = Math.floor(p.y / TILE / MRES);
    const R = 4;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      if (dx * dx + dy * dy > R * R) continue;
      const x = cx + dx, y = cy + dy;
      if (x >= 0 && y >= 0 && x < n && y < n) this.explored[y * n + x] = 1;
    }
    // Region entry.
    const reg = this.currentRegion();
    if (reg && reg.id !== this.regionId) {
      this.regionId = reg.id;
      this.events.emit('notify', { title: reg.name, text: `${BIOME_BY_ID[reg.biome].name} · Danger ${'◆'.repeat(Math.min(8, reg.danger))}`, kind: 'region' });
      if (!this.ps.flags['region_' + reg.id]) {
        this.ps.flags['region_' + reg.id] = true;
        this.grantXp(20 + reg.danger * 10, p.x, p.y - 20);
      }
    }
    // Points of interest.
    for (const poi of this.world.macro.pois) {
      const def = POI_BY_KEY[poi.kind];
      if (!def || poi.hidden) continue;
      const st = poiState(this, poi.id);
      if (st.discovered) continue;
      const d = dist(p.x, p.y, poi.x * TILE + 8, poi.y * TILE + 8);
      if (d < 11 * TILE) this.discoverPoi(poi);
    }
  }

  discoverPoi(poi: PoiPlan): void {
    const st = poiState(this, poi.id);
    if (st.discovered) return;
    st.discovered = true;
    if (!this.ps.discovered.includes(poi.id)) this.ps.discovered.push(poi.id);
    const def = POI_BY_KEY[poi.kind];
    this.events.emit('notify', { title: `Discovered: ${poi.name}`, text: def?.desc, kind: 'discovery' });
    this.events.emit('sound', { id: 'discover' });
    this.grantXp(Math.round((def?.discoverXp ?? 15) * (1 + poi.level * 0.12) * (hasFx(this.player, 'pilgrim') ? 1.4 : 1)), poi.x * TILE + 8, poi.y * TILE);
    if (this.onDiscover) this.onDiscover(poi);
  }
  onDiscover: ((poi: PoiPlan) => void) | null = null;

  onPoiCleared(poi: PoiPlan): void {
    const def = POI_BY_KEY[poi.kind];
    this.events.emit('notify', { title: `${poi.name} cleared`, text: def?.label ?? '', kind: 'discovery' });
    this.grantXp(40 + poi.level * 8, poi.x * TILE + 8, poi.y * TILE);
    if (this.onClear) this.onClear(poi);
  }
  onClear: ((poi: PoiPlan) => void) | null = null;

  // ================================================================ weather

  private updateWeather(dt: number): void {
    const w = this.weather;
    w.windAngle += dt * 0.01;
    w.timer -= dt;
    if (w.kind !== w.target) {
      w.intensity -= dt * 0.08;
      if (w.intensity <= 0) { w.kind = w.target; w.intensity = 0; }
    } else w.intensity = Math.min(1, w.intensity + dt * 0.05);
    if (w.timer <= 0) {
      w.timer = 150 + this.rng.next() * 250;
      const r = this.currentRegion();
      const weights = r ? BIOME_BY_ID[r.biome].weather : { overcast: 1 };
      const kinds = Object.keys(weights) as WeatherKind[];
      w.target = this.rng.weighted(kinds, (k) => weights[k] ?? 0) ?? 'overcast';
    }
  }

  weatherLight(): number {
    const w = this.weather;
    const k: Record<WeatherKind, number> = { clear: 1, overcast: 0.86, fog: 0.8, rain: 0.74, storm: 0.6, snow: 0.86, blizzard: 0.62, ashfall: 0.72, emberstorm: 0.8, gloammist: 0.6 };
    return 1 - (1 - k[w.kind]) * w.intensity;
  }

  raining(): boolean {
    return !this.inDungeon && (this.weather.kind === 'rain' || this.weather.kind === 'storm') && this.weather.intensity > 0.3;
  }

  dryWeather(): boolean {
    return !this.inDungeon && (this.weather.kind === 'clear' || this.weather.kind === 'emberstorm');
  }

  windDir(): [number, number] {
    return [Math.cos(this.weather.windAngle), Math.sin(this.weather.windAngle)];
  }

  private environmentHazards(dt: number): void {
    if (this.inDungeon) return;
    const p = this.player;
    const g = GROUND_BY_ID[groundAtPx(this.map, p.x, p.y)];
    if (g.wet) applyStatus(this, p, 'wet', { dur: 6 });
    if (g.hazard === 'bog' && this.rng.chance(dt * 0.25)) applyStatus(this, p, 'miasma', { power: 1 + p.level * 0.4, dur: 2 });
    if (g.hazard === 'gloam') this.ps.dread = Math.min(100, this.ps.dread + dt * 1.2 * (1 - p.derived.dreadResist));
    // Climate exposure.
    const reg = this.currentRegion();
    const hz = reg ? BIOME_BY_ID[reg.biome].hazard : undefined;
    const nearFire = this.nearRestingFire(p.x, p.y) || this.ps.lanternLit && false;
    if (hz === 'cold') {
      const severity = (this.time.isNight ? 1 : 0.4) * (this.weather.kind === 'blizzard' ? 2 : this.weather.kind === 'snow' ? 1.3 : 1);
      const resist = p.stats.coldResist / 100;
      p.data.cold = Math.max(0, Math.min(100, (p.data.cold ?? 0) + (nearFire || p.hasStatus('warmth') ? -20 : severity * 2.2 * (1 - resist) - 0.5) * dt));
      if (p.data.cold > 80) applyStatus(this, p, 'freezing', { power: 1 + p.level * 0.5, dur: 1.5 });
      else if (p.data.cold > 40) applyStatus(this, p, 'cold', { dur: 1.5 });
    } else if (p.data.cold) p.data.cold = Math.max(0, p.data.cold - 10 * dt);
    if (hz === 'heat') {
      const severity = (this.time.isNight ? 0.3 : 1) * (this.weather.kind === 'emberstorm' ? 1.6 : 1);
      const resist = p.stats.heatResist / 100;
      p.data.heat = Math.max(0, Math.min(100, (p.data.heat ?? 0) + (severity * 1.6 * (1 - resist) - 0.4 - (p.hasStatus('wet') ? 3 : 0)) * dt));
      if (p.data.heat > 60) applyStatus(this, p, 'hot', { dur: 1.5 });
    } else if (p.data.heat) p.data.heat = Math.max(0, p.data.heat - 10 * dt);
    if (this.weather.kind === 'emberstorm' && this.weather.intensity > 0.5 && this.rng.chance(dt * 0.15)) {
      addSurface(this, p.x + this.rng.range(-120, 120), p.y + this.rng.range(-90, 90), 'fire', 4, null);
    }
    if (this.weather.kind === 'storm' && this.weather.intensity > 0.6 && hasFx(p, 'lightningrod') && this.rng.chance(dt * 0.3)) {
      const t = this.nearestHostile(p, p.x, p.y, 180);
      if (t) atk.lightningStrike(this, t.x, t.y, p, 12 + p.level * 4);
    } else if (this.weather.kind === 'storm' && this.weather.intensity > 0.6 && this.rng.chance(dt * 0.02)) {
      const heavy = this.ps.equipment.chest && equipBase(this.ps.equipment.chest)?.kind === 'armor' && (equipBase(this.ps.equipment.chest) as { weight?: string }).weight === 'heavy';
      const tx = heavy && this.rng.chance(0.35) ? p.x : p.x + this.rng.range(-140, 140);
      const ty = heavy && this.rng.chance(0.35) ? p.y : p.y + this.rng.range(-100, 100);
      atk.lightningStrike(this, tx, ty, null, 10 + p.level * 3);
      if (heavy && tx === p.x) this.events.emit('log', { text: 'Lightning seeks your armour!', kind: 'warn' });
    }
  }

  // ================================================================ world objects

  breakObject(tx: number, ty: number): void {
    const i = ty * this.map.w + tx;
    const def = OBJ_BY_ID[this.map.obj[i]];
    if (!def) return;
    this.map.setObj(tx, ty, 0);
    const cx = tx * TILE + 8, cy = ty * TILE + 10;
    this.events.emit('explosion', { x: cx, y: cy, radius: 8, element: 'physical' });
    this.events.emit('sound', { id: 'break_wood', x: cx, y: cy });
    const rng = new RNG(hash2(tx, ty, this.world.macro.seedNum ^ 0xb4ea));
    if (rng.chance(0.4)) {
      const r = rollLoot(rng, { ilvl: this.levelAt(cx, cy), rank: 'chest', lootRarity: this.player.stats.lootRarity, silverFind: this.player.stats.silverPct });
      if (rng.chance(0.5) && r.items.length) spawnDrop(this, cx, cy, r.items[0]);
      else if (r.silver) spawnDrop(this, cx, cy, null, Math.max(1, Math.round(r.silver * 0.5)));
      else spawnDrop(this, cx, cy, createSimple(rng.pick(['wood', 'cloth', 'lampoil', 'bread']), 1));
    }
  }

  crackWall(tx: number, ty: number): void {
    this.map.setWall(tx, ty, 0);
    this.events.emit('explosion', { x: tx * TILE + 8, y: ty * TILE + 8, radius: 14, element: 'physical' });
    this.events.emit('log', { text: 'The cracked wall crumbles, revealing a hidden passage!', kind: 'info' });
    this.events.emit('sound', { id: 'crumble' });
    this.recordDeed('secrets', 1);
  }

  revealSeals(x: number, y: number, r: number): void {
    const map = this.map;
    const tx0 = Math.floor((x - r) / TILE), tx1 = Math.floor((x + r) / TILE);
    const ty0 = Math.floor((y - r) / TILE), ty1 = Math.floor((y + r) / TILE);
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
      if (!map.inBounds(tx, ty)) continue;
      const o = map.obj[ty * map.w + tx];
      if (o === O.sealdoor && map.getState(tx, ty) !== 1) {
        map.setState(tx, ty, 1);
        this.events.emit('notify', { title: 'The Seal Opens', text: 'Gold drinks the light and the stone slides aside.', kind: 'discovery' });
        this.events.emit('sound', { id: 'seal' });
      }
    }
  }

  onBrazierLit(tx: number, ty: number): void {
    if (this.onBrazier) this.onBrazier(tx, ty);
  }
  onBrazier: ((tx: number, ty: number) => void) | null = null;
  onChestOpened(tx: number, ty: number): void { if (this.onChest) this.onChest(tx, ty); }
  onChest: ((tx: number, ty: number) => void) | null = null;
  onHarvest(key: string, tx: number, ty: number): void {
    // Thornkin take offence at felling their trees.
    if ((key === 'thornwood' || key === 'emberwood') && this.currentRegion()?.biome === B.Thornwild) {
      this.ps.rep.thornkin = (this.ps.rep.thornkin ?? 0) - 2;
      this.notifyOnce('thornrep', 'The Thornkin will hear of this. (−Thornkin reputation)');
    }
    void tx; void ty;
  }

  prayAtShrine(tx: number, ty: number): void {
    const key = `shrine_${this.mapId}_${tx}_${ty}`;
    applyStatus(this, this.player, 'blessed', { source: this.player });
    this.ps.dread = Math.max(0, this.ps.dread - 40);
    if (this.ps.flags[key] !== this.time.day) {
      this.ps.flags[key] = this.time.day;
      if (this.ps.flask.charges < this.flaskMax()) this.ps.flask.charges++;
      if (!this.ps.flags['prayed_' + key]) { this.ps.flags['prayed_' + key] = true; this.recordDeed('shrines', 1); }
      this.events.emit('log', { text: 'A quiet warmth. Your flask gains a charge, and the dark feels farther away.', kind: 'info' });
    } else this.events.emit('log', { text: 'You pray. The shrine has given what it can today.', kind: 'info' });
    this.events.emit('sound', { id: 'shrine' });
  }

  lightBeacon(tx: number, ty: number): void {
    const ps = this.ps;
    const hasStone = (ps.materials.emberstone ?? 0) > 0;
    if (!hasStone && ps.fuel < 40) {
      this.events.emit('openUI', { kind: 'text', data: { title: 'A Cold Beacon', text: 'The great bowl is full of old ash. A Dominion beacon could drive the Gloam back from this whole region — if it had fire enough.\n\nIt will take an Emberstone, or most of your lantern\'s oil (40 fuel).' } });
      return;
    }
    if (hasStone) ps.materials.emberstone--; else ps.fuel -= 40;
    if ((ps.materials.emberstone ?? 1) <= 0) delete ps.materials.emberstone;
    this.map.setState(tx, ty, 1);
    const reg = this.regionAt(tx * TILE, ty * TILE);
    if (reg) this.beacons.add(reg.id);
    this.events.emit('notify', { title: 'Beacon Rekindled', text: `${reg?.name ?? 'The region'}: the Gloam recoils. Nights here will be safer, and this beacon is now a place of rest.`, kind: 'discovery' });
    this.events.emit('flash', { color: 0xffe0a0, alpha: 0.45 });
    this.events.emit('sound', { id: 'beacon' });
    this.grantXp(80 + (reg?.level ?? 1) * 10, tx * TILE, ty * TILE);
    this.ps.rep.hearthward = (this.ps.rep.hearthward ?? 0) + 3;
    // Reveal the region on the map.
    if (reg) {
      const n = this.world.macro.n;
      for (let i = 0; i < n * n; i++) if (this.world.macro.region[i] === reg.id) this.explored[i] = 1;
    }
    // Banish nearby Gloamspawn.
    for (const a of this.actorsNear(tx * TILE, ty * TILE, 260)) if (a.family === 'gloam' && !a.dead) this.despawn(a, true);
    if (this.onBeacon) this.onBeacon(reg?.id ?? -1);
  }
  onBeacon: ((regionId: number) => void) | null = null;

  spawnNightTerror(): void {
    const p = this.player;
    for (let k = 0; k < 12; k++) {
      const ang = this.rng.next() * Math.PI * 2;
      const x = p.x + Math.cos(ang) * 18 * TILE, y = p.y + Math.sin(ang) * 18 * TILE;
      if (!passable(this.map, x, y)) continue;
      if (lightLevelAt(this, x, y) > 0.4) continue;
      const lvl = Math.max(this.ps.level, this.levelAt(p.x, p.y)) + 2;
      const t = this.spawnCreature('terror', x, y, lvl, { spawnKey: 'amb' });
      t.targetId = p.id;
      t.data.provoked = true;
      this.events.emit('notify', { title: 'The Gloam has noticed you', text: 'Something is coming. Find light.', kind: 'warning' });
      this.events.emit('sound', { id: 'terror' });
      return;
    }
  }

  raiseShade(victim: Actor, killer: Actor): void {
    const alive = this.actors.filter((a) => !a.dead && a.ownerId === killer.id).length;
    if (alive >= 3) return;
    const s = this.spawnCreature('shade', victim.x, victim.y, killer.level, { ownerId: killer.id, lifetime: 12, faction: 'player' });
    s.data.noLoot = true;
    s.data.xp = 0;
    s.name = 'Bound Shade';
  }

  sealRift(tx: number, ty: number): void {
    const cx = tx * TILE + 8, cy = ty * TILE + 8;
    const near = this.actorsNear(cx, cy, 160).filter((a) => !a.dead && a.family === 'gloam');
    if (near.length > 0) {
      this.events.emit('log', { text: 'The rift pulses. Things are still crawling out of it — clear them first.', kind: 'warn' });
      return;
    }
    this.map.setObj(tx, ty, 0);
    this.events.emit('notify', { title: 'Rift Sealed', text: 'The wound in the world closes, for now.', kind: 'discovery' });
    this.events.emit('explosion', { x: cx, y: cy, radius: 40, element: 'radiance' });
    this.events.emit('flash', { color: 0xfff0d0, alpha: 0.3 });
    this.grantXp(60 + this.levelAt(cx, cy) * 8, cx, cy);
    spawnDrop(this, cx, cy, createSimple('gloamshard', 2 + this.rng.int(0, 2)));
    spawnDrop(this, cx, cy, createSimple('essence', 1 + this.rng.int(0, 1)));
    this.ps.rep.hearthward = (this.ps.rep.hearthward ?? 0) + 2;
    this.ps.rep.choir = (this.ps.rep.choir ?? 0) - 2;
  }

  // Dungeon, lore and puzzle hooks — implemented by the dungeon/lore systems.
  enterDungeonAt(tx: number, ty: number): void { if (this.onEnter) this.onEnter(tx, ty); }
  exitDungeon(): void { if (this.onExit) this.onExit(); }
  readObject(tx: number, ty: number, kind: string): void { if (this.onRead) this.onRead(tx, ty, kind); }
  maybeLoreNote(x: number, y: number): void { if (this.onLoreNote) this.onLoreNote(x, y); }
  pullLever(tx: number, ty: number): void { if (this.onLever) this.onLever(tx, ty); }
  tryGate(tx: number, ty: number): void { if (this.onGate) this.onGate(tx, ty); }
  turnMirror(tx: number, ty: number): void { if (this.onMirror) this.onMirror(tx, ty); }
  recall(): void {
    const rp = this.ps.restPoint;
    if (rp.mapId !== this.mapId && this.changeMapTo) this.changeMapTo(rp.mapId);
    this.player.x = rp.x;
    this.player.y = rp.y;
    this.events.emit('flash', { color: 0xffe0a0, alpha: 0.4 });
    this.events.emit('mapchange', { mapId: this.mapId });
  }
  onEnter: ((tx: number, ty: number) => void) | null = null;
  onExit: (() => void) | null = null;
  onRead: ((tx: number, ty: number, kind: string) => void) | null = null;
  onLoreNote: ((x: number, y: number) => void) | null = null;
  onLever: ((tx: number, ty: number) => void) | null = null;
  onGate: ((tx: number, ty: number) => void) | null = null;
  onMirror: ((tx: number, ty: number) => void) | null = null;

  /** Rest at a fire/hearth/bed: heal, refill flask, set respawn point, optionally pass time. */
  rest(hours: number, tx: number, ty: number, kind: string): void {
    const p = this.player;
    p.hp = p.maxHp;
    p.stamina = p.maxStamina;
    p.will = p.maxWill;
    p.statuses = p.statuses.filter((s) => s.id === 'wellfed' || s.id === 'blessed');
    this.ps.flask.charges = this.flaskMax();
    this.ps.dread = 0;
    this.ps.restPoint = { mapId: this.mapId, x: tx * TILE + 8, y: ty * TILE + 22 };
    if (hours > 0) {
      this.time.hours += hours;
      for (const a of this.actors) if (!a.isPlayer && !a.dead && a.spawnKey === 'amb') this.despawn(a, false);
    }
    if (kind === 'bed') applyStatus(this, p, 'rested', { source: p });
    p.statsDirty = true;
    this.events.emit('log', { text: hours > 0 ? `You rest for ${hours} hours.` : 'You catch your breath by the fire.', kind: 'info' });
    if (this.onRest) this.onRest(hours);
  }
  onRest: ((hours: number) => void) | null = null;
  /** Called once when a brand-new character enters the world. */
  onNewGame: (() => void) | null = null;
  /** The UI opened one of its panels ('inventory', 'skills', 'board'…); the tutorial listens. */
  onPanel: ((panel: string) => void) | null = null;
  /** Reading a treasure map (sim/explore.ts). Returns true if the map was used up. */
  onReadMap: ((it: Item) => boolean) | null = null;
  /** A hidden cache at this tile was dug up. */
  onDig: ((tx: number, ty: number) => void) | null = null;
  /** Lights belonging to world systems (a fallen ember). */
  extraLights: (() => LightSource[]) | null = null;
  /** Places world systems mark on the maps (treasure, ember-falls, where named foes were last seen). */
  worldMarks: (() => { x: number; y: number; kind: 'treasure' | 'ember' | 'named'; label: string }[]) | null = null;
  /** World systems' own interaction targets (Umbral caches), near the point the player faces. */
  extraInteract: ((fx: number, fy: number) => InteractTarget | null) | null = null;
  /** Called when the player takes damage from an attacker. */
  onPlayerHurt: ((dealt: number, hit: Hit, src: Actor) => void) | null = null;
  /** Per-frame hook for world systems (NPCs, dungeons, quests). */
  onTick: ((dt: number) => void) | null = null;
  onLoreLearned: ((id: string) => void) | null = null;
  onBookRead: ((id: string) => void) | null = null;
  /** World systems may assign specific lore to a tile (dungeon notes, quest props). */
  loreForTile: ((tx: number, ty: number) => string | null) | null = null;
  /** Settlement NPC behaviour when they have no target (schedules). */
  npcIdle: ((a: Actor, dt: number) => boolean) | null = null;
  /** Journal hooks provided by the quest system. */
  questLog: (() => QuestView[]) | null = null;
  trackQuest: ((id: string) => void) | null = null;
}

export { relicOf };
