import { CreatureAttack } from '../src/data/creatures';
import type { Actor } from '../src/sim/actor';
import type { Game } from '../src/sim/game';
import { findPath } from '../src/sim/path';
import { TILE } from '../src/world/tilemap';
import { ActionName } from '../src/input/input';
import { frame } from './harness';
import { equipBase } from '../src/sim/items';
import { BOW_FULL_DRAW } from '../src/data/attacks';
import { TALENT_BY_ID } from '../src/data/paths';

/**
 * A scripted player for headless play: walks paths, fights with its weapon
 * and abilities, rolls away from telegraphed attacks with probability `skill`,
 * drinks from the flask when hurt. Drives the game only through input frames
 * (plus the aim point), like a person would.
 */
export interface BotOpts {
  /** Chance to roll away from a telegraphed attack that would hit. */
  skill?: number;
  /** Use abilities in slots 1–4 when they are ready. */
  abilities?: boolean;
  /** Drink below this life fraction. */
  flaskAt?: number;
  /** Preferred fighting distance (ranged builds keep away). */
  range?: number;
}

export interface BotStats {
  steps: number;
  damageTaken: number;
  dodges: number;
  flasks: number;
  kills: number;
  deaths: number;
  /** Roll presses that produced no roll (no stamina, mid-swing). */
  rollsFailed: number;
}

export class PlayerBot {
  path: [number, number][] | null = null;
  pathI = 0;
  goal: [number, number] | null = null;
  stats: BotStats = { steps: 0, damageTaken: 0, dodges: 0, flasks: 0, kills: 0, deaths: 0, rollsFailed: 0 };
  /** Set by callers to attribute experience to kills. */
  lastKillT = -1;
  private dodgeCd = 0;
  private blockT = 0;
  private blockAim: { x: number; y: number } | null = null;
  private decided = new Set<string>();
  private lastHp = 0;
  private attackT = 0;
  /** Foes it made no progress against (out of reach over water, say), ignored for a while: id -> step. */
  private ignore = new Map<number, number>();
  private stuck = { x: 0, y: 0, t: 0, foe: 0, hp: 0 };
  readonly skill: number;
  readonly opts: Required<BotOpts>;

  constructor(readonly g: Game, o: BotOpts = {}) {
    this.opts = { skill: o.skill ?? 0.5, abilities: o.abilities ?? true, flaskAt: o.flaskAt ?? 0.35, range: o.range ?? 0 };
    this.skill = this.opts.skill;
    this.lastHp = g.player.hp;
  }

  /** Nearest living hostile in line of sight within `r` pixels. */
  nearestFoe(r: number): Actor | null {
    const g = this.g, p = g.player;
    let best: Actor | null = null, bd = r;
    for (const a of g.actors) {
      if (a.isPlayer || a.dead || a.hidden || !g.hostile(p, a)) continue;
      if ((this.ignore.get(a.id) ?? -1) > this.stats.steps) continue;
      const d = Math.hypot(a.x - p.x, a.y - p.y);
      if (d < bd && g.losPx(p.x, p.y, a.x, a.y)) { bd = d; best = a; }
    }
    return best;
  }

  /** An enemy wind-up about to land on the player, if any. */
  private threat(): Actor | null {
    const g = this.g, p = g.player;
    for (const a of g.actorsNear(p.x, p.y, 160)) {
      if (a.dead || a.isPlayer || !g.hostile(a, p)) continue;
      const act = a.action;
      if (!act || act.kind !== 'attack' || act.data?.phase !== 'windup') continue;
      const atk = act.data.atk as CreatureAttack;
      const left = act.data.windup - act.t;
      // React in the last ~0.3 s of the wind-up (a roll's i-frames last ~0.29 s).
      if (left > 0.3) continue;
      const d = Math.hypot(a.x - p.x, a.y - p.y);
      const reach = atk.kind === 'projectile' ? atk.range + 40 : atk.kind === 'charge' || atk.kind === 'leap' ? (atk.dist ?? 120) + 30
        : (atk.radius ?? atk.reach ?? 24) * 1.4 + 20;
      if (d > reach) continue;
      const key = `${a.id}:${act.data.angle}`;
      if (this.decided.has(key)) continue;
      this.decided.add(key);
      if (this.decided.size > 200) this.decided.clear();
      if (this.g.rng.next() < this.skill) return a;
    }
    return null;
  }

  /** One decision + `n` simulated steps. Returns false when the player is dead. */
  tick(n = 2): boolean {
    const g = this.g, p = g.player;
    if (p.dead) { this.stats.deaths++; return false; }
    this.dodgeCd -= n / 60;
    this.attackT -= n / 60;
    const press: ActionName[] = [];
    let moveX = 0, moveY = 0, attack = false, attackPressed = false, secondary = false, sprint = false;
    let aim = { x: p.x + Math.cos(p.facing) * 40, y: p.y + Math.sin(p.facing) * 40 };
    let foe = this.nearestFoe(this.opts.range ? 260 : 150);
    // A ranged build focuses a boss in sight and deals with its adds only when they come close.
    if (this.opts.range && foe && foe.rank !== 'boss' && Math.hypot(foe.x - p.x, foe.y - p.y) > 50) {
      const boss = g.actors.find((a) => a.rank === 'boss' && !a.dead && g.hostile(p, a) && Math.hypot(a.x - p.x, a.y - p.y) < 260 && g.losPx(p.x, p.y, a.x, a.y));
      if (boss) foe = boss;
    }
    // A fight that goes nowhere (a foe over water or behind a fence, or one it keeps rolling away
    // from): 12 s without dealing 5% of the foe's life and it gives up on that foe for 20 s.
    // Line of sight flickering does not reset the count; only progress does.
    if (foe && foe.id === this.stuck.foe) {
      this.stuck.t += n / 60;
      if (foe.hp < this.stuck.hp - foe.maxHp * 0.05) { this.stuck.t = 0; this.stuck.hp = foe.hp; }
      if (this.stuck.t > 12) { this.ignore.set(foe.id, this.stats.steps + 60 * 20); this.stuck.t = 0; }
    } else if (foe) {
      this.stuck = { x: p.x, y: p.y, t: 0, foe: foe.id, hp: foe.hp };
    }
    const t = this.dodgeCd <= 0 ? this.threat() : null;
    if (p.hp < p.maxHp * this.opts.flaskAt && g.ps.flask.charges > 0 && !g.hasPlayerFx('bloodoath')) {
      press.push('belt1');
    }
    const shield = g.ps.equipment.offhand?.base === 'heater' || g.ps.equipment.offhand?.base === 'buckler' || g.ps.equipment.offhand?.base === 'tower';
    if (t && (p.stamina >= 24 || !shield)) {
      // Roll sideways across the attack line.
      const ang = Math.atan2(p.y - t.y, p.x - t.x) + (g.rng.next() < 0.5 ? 1.2 : -1.2);
      moveX = Math.cos(ang); moveY = Math.sin(ang);
      press.push('dodge');
      this.dodgeCd = 0.6;
      this.stats.dodges++;
    } else if (t) {
      // Too tired to roll: raise the shield toward the blow.
      this.blockT = 0.45;
      this.blockAim = { x: t.x, y: t.y };
    } else if (foe && this.dodgeCd > 0.35) {
      // Just rolled: let the roll finish instead of swinging into the next blow.
      aim = { x: foe.x, y: foe.y - 4 };
    } else if (foe) {
      const d = Math.hypot(foe.x - p.x, foe.y - p.y);
      // Ranged builds lead a moving target by the shot's flight time (as a person would).
      const lead = this.opts.range ? d / 330 : 0;
      aim = { x: foe.x + foe.vx * lead, y: foe.y - 4 + foe.vy * lead };
      const want = this.opts.range || 18;
      if (d > want + 6) { moveX = (foe.x - p.x) / d; moveY = (foe.y - p.y) / d; }
      // Run down something that keeps its distance, while there is stamina to spare for a roll.
      if (!this.opts.range && d > 60 && p.stamina > p.maxStamina * 0.6) sprint = true;
      else if (this.opts.range && d < want * 0.6) { moveX = -(foe.x - p.x) / d; moveY = -(foe.y - p.y) / d; }
      const inReach = this.opts.range ? d < this.opts.range + 60 : d < 34;
      // A careful player keeps enough stamina for a roll (skill scales how careful).
      const reserve = 30 * this.skill;
      if (inReach && p.stamina > reserve) {
        const wb = g.ps.equipment.mainhand ? equipBase(g.ps.equipment.mainhand) : null;
        const bow = wb?.kind === 'weapon' && (wb.wclass === 'bow' || wb.wclass === 'longbow');
        if (bow && p.action?.kind === 'draw') {
          // Hold to a full draw, then let go (the button release looses the arrow).
          const steady = (g.player.data.fx as Map<string, number[]> | undefined)?.get('steadydraw')?.[0] ?? 0;
          const full = (BOW_FULL_DRAW * (wb.wclass === 'longbow' ? 1.2 : 1) * (1 - 0.15 * Math.min(2, steady))) / p.derived.attackSpeed;
          attack = p.action.t < full + 0.03;
        } else {
          attack = true;
          if (this.attackT <= 0) { attackPressed = true; this.attackT = 0.12; }
        }
      }
      if (this.opts.abilities && d < (this.opts.range ? 160 : 44)) {
        for (let k = 0; k < 4; k++) {
          const id = g.ps.abilitySlots[k];
          if (!id || p.cooldown(id) > 0) continue;
          // A ranged build keeps bursts "around you" for foes that come close.
          if (this.opts.range && d > 50 && /around you|bursts from you/.test(TALENT_BY_ID[id]?.desc ?? '')) continue;
          press.push(('ab' + (k + 1)) as 'ab1');
          break;
        }
      }
    } else if (this.goal) {
      const [mx, my] = this.steer();
      moveX = mx; moveY = my;
    }
    if (this.blockT > 0) {
      this.blockT -= n / 60;
      secondary = true;
      attack = false;
      attackPressed = false;
      if (this.blockAim) aim = this.blockAim;
    }
    const f = frame({ moveX, moveY, attack, attackPressed, press, secondary, hold: sprint ? ['sprint'] : [] });
    const charges0 = g.ps.flask.charges;
    for (let i = 0; i < n; i++) {
      g.aimX = aim.x; g.aimY = aim.y;
      const kills0 = g.ps.stats.kills;
      g.update(1 / 60, i === 0 ? f : { ...f, pressed: new Set(), attackPressed: false });
      this.stats.kills += g.ps.stats.kills - kills0;
      if (p.hp < this.lastHp) this.stats.damageTaken += this.lastHp - p.hp;
      this.lastHp = p.hp;
      this.stats.steps++;
      if (p.dead) { this.stats.deaths++; return false; }
      if (i === 0 && t && p.action?.kind !== 'dodge') this.stats.rollsFailed++;
    }
    // Count drinks, not presses (a press waits until the player is free to drink).
    if (g.ps.flask.charges < charges0) this.stats.flasks += charges0 - g.ps.flask.charges;
    return true;
  }

  setGoal(tx: number, ty: number): boolean {
    const g = this.g, p = g.player;
    const path = findPath(g.map, Math.floor(p.x / TILE), Math.floor(p.y / TILE), tx, ty, 40000);
    this.goal = [tx, ty];
    this.path = path;
    this.pathI = 0;
    return !!path;
  }

  atGoal(): boolean {
    if (!this.goal) return true;
    const p = this.g.player;
    return Math.hypot(this.goal[0] * TILE + 8 - p.x, this.goal[1] * TILE + 8 - p.y) < 14;
  }

  private steer(): [number, number] {
    const p = this.g.player;
    if (!this.path || this.pathI >= this.path.length) {
      if (!this.goal) return [0, 0];
      const gx = this.goal[0] * TILE + 8, gy = this.goal[1] * TILE + 8;
      const d = Math.hypot(gx - p.x, gy - p.y) || 1;
      if (this.path && this.pathI >= this.path.length) return [(gx - p.x) / d, (gy - p.y) / d];
      this.setGoal(this.goal[0], this.goal[1]);
      return [0, 0];
    }
    const [wx, wy] = this.path[this.pathI];
    const x = wx * TILE + 8, y = wy * TILE + 8;
    const d = Math.hypot(x - p.x, y - p.y);
    if (d < 6) { this.pathI++; return this.steer(); }
    return [(x - p.x) / d, (y - p.y) / d];
  }
}
