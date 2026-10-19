import { dist } from '../core/math';
import { TALENT_BY_ID } from '../data/paths';
import { TILE } from '../world/tilemap';
import type { Actor } from './actor';
import type { Game } from './game';
import { equipBase } from './items';
import { npcSystem } from './npcs';
import { registerPersist } from './persist';
import { countItem } from './player';
import { questSystem } from './quests';
import { inStartCountry } from './spawner';

/**
 * The tutorial: short lessons that teach a new character by doing. First a
 * guided opening (walking, the hearth-warden, the road, the first fight, the
 * flask), then a tip the first time each system matters: nightfall and the
 * lantern, points to spend, loot, fires, notice boards, land far above your
 * level, a destination beyond you, dungeons, Dread, oil, the Flare, the
 * remnant and Oathstones.
 *
 * - One lesson shows at a time, in a card the UI draws. A lesson leaves when
 *   the player has done what it asks; a tip that only informs leaves once it
 *   has been up long enough to read. The next one waits a moment.
 * - Urgent lessons (the first fight, low Life) cut in on lesser ones and skip
 *   the pause. The one they displace comes back later.
 * - A lesson whose moment comes after the player has already done the thing
 *   is skipped without showing.
 * - Texts name actions in braces ({interact}, {lmb}); the UI shows them as the
 *   player's current keys.
 * - Progress is saved per character. A character from before the tutorial
 *   existed (a save without its block) counts as having finished it.
 */

export interface TutorialView {
  id: string;
  title: string;
  /** Action names in braces stand for keys: {interact}, {belt1}, {lmb}, {rmb}. */
  text: string;
}

interface Lesson {
  id: string;
  title: string;
  text: (g: Game, t: TutorialSystem) => string;
  /** Its moment has come (checked while it is not done). */
  when: (g: Game, t: TutorialSystem) => boolean;
  /** The player has done what it asks (or outgrown it). */
  done?: (g: Game, t: TutorialSystem) => boolean;
  /** As it appears: note where the player starts from. */
  start?: (g: Game, t: TutorialSystem) => void;
  /** Put it away for now without counting it done; it returns when its moment comes again. */
  until?: (g: Game, t: TutorialSystem) => boolean;
  /** A tip leaves by itself after this many seconds. */
  ttl?: number;
  /** It stays up at least this long, even when done at once. */
  min?: number;
  /** Urgent lessons cut in on less urgent ones and skip the pause between lessons. */
  prio?: number;
  /** Only when out of combat for a few seconds. */
  calm?: boolean;
  /** Part of the guided opening: the next lesson follows quickly. */
  opening?: boolean;
}

/** Seconds between tutorial checks. */
const TICK = 0.25;
/** The pause before the next lesson, after an opening lesson and after any other. */
const GAP_OPENING = 1;
const GAP = 3;

// ------------------------------------------------------------------ what the lessons look at

function mqStep(id: string): number | null {
  const q = questSystem()?.get(id);
  return q && q.status === 'active' ? q.step : null;
}

function home(g: Game) {
  const m = g.world.macro;
  return m.settlements.find((s) => s.isStart) ?? m.settlements[0];
}

/** Tiles from the starting settlement's centre (far when underground). */
function fromHome(g: Game): number {
  if (g.inDungeon) return Infinity;
  const h = home(g);
  return dist(g.player.x, g.player.y, h.x * TILE + 8, h.y * TILE + 8) / TILE;
}

function wardenName(g: Game): string {
  return npcSystem()?.wardenName(home(g)) ?? 'the hearth-warden';
}

/** A hostile that has the player as its target, close by (not phantoms or the hidden). */
function engagedBy(g: Game, pred?: (a: Actor) => boolean): boolean {
  const p = g.player;
  for (const a of g.actorsNear(p.x, p.y, 170)) {
    if (a.dead || a.isPlayer || a.hidden || a.targetId !== p.id || a.tags.has('phantom') || !g.hostile(p, a)) continue;
    if (!pred || pred(a)) return true;
  }
  return false;
}

/** What the interaction hint says right now. */
function hint(g: Game): string {
  return g.interactTarget?.text ?? '';
}

function pastWarden(t: TutorialSystem): boolean {
  return t.done.has('warden') || mqStep('mq_vey') !== 0;
}

function pastOpening(t: TutorialSystem): boolean {
  const s = mqStep('mq_vey');
  return t.done.has('road') || s === null || s >= 2;
}

/** How the player refills the lantern: the belt key holding Lamp Oil, if one does. */
function oilHow(g: Game): string {
  const k = g.ps.belt.indexOf('lampoil');
  if (k >= 0) return `Lamp Oil ({belt${k + 1}}) refills it`;
  return countItem(g.ps, 'lampoil') > 0 ? 'Lamp Oil from your pack refills it' : 'merchants sell Lamp Oil to refill it';
}

/** The reliquary the story leads to next, while the player has not found it. */
function reliquaryAhead(g: Game): { name: string; level: number } | null {
  const qs = questSystem();
  const q = qs?.get('mq_reliquary');
  if (!qs || !q || q.status !== 'active' || q.step !== 0) return null;
  const s = q.steps[0];
  const level = qs.stepLevel(s);
  const poi = s.poiId !== undefined ? g.world.macro.pois[s.poiId] : null;
  return poi && level !== null ? { name: poi.name, level } : null;
}

/** The first fight, in the words of the weapon in hand. */
function combatText(g: Game): string {
  const main = g.ps.equipment.mainhand, off = g.ps.equipment.offhand;
  const wb = main ? equipBase(main) : null;
  const ob = off ? equipBase(off) : null;
  const w = wb && wb.kind === 'weapon' ? wb : null;
  const shield = !!ob && ob.kind === 'offhand' && (ob.otype === 'shield' || ob.otype === 'buckler' || ob.otype === 'tower');
  const roll = '{dodge} rolls through attacks.';
  const tells = 'Red shapes on the ground show where a blow will land.';
  const slot1 = g.ps.abilitySlots[0];
  const ability = slot1 ? ` ${TALENT_BY_ID[slot1]?.name ?? 'Your ability'} is on {ab1}.` : '';
  if (w && (w.wclass === 'bow' || w.wclass === 'longbow')) return `Hold {lmb} to draw your bow and let go to loose: a full draw hits hardest. ${roll} ${tells}${ability}`;
  if (w && w.wclass === 'crossbow') return `{lmb} looses a bolt; it reloads by itself. ${roll} ${tells}${ability}`;
  if (w && w.tags.includes('caster')) return `{lmb} casts bolts for a little Will, the blue bar. Hold {rmb} to raise a ward. ${roll}${ability}`;
  if (w && w.hands === 2 && w.tags.includes('melee')) return `Strike with {lmb}. Hold {rmb} to wind up a heavy blow, and let go to swing. ${roll} ${tells}${ability}`;
  if (shield) return `Strike with {lmb}. Hold {rmb} to raise your shield; raise it just as a blow lands to parry. ${roll} ${tells}${ability}`;
  return `Strike with {lmb}, and hold {rmb} to guard. ${roll} ${tells}${ability}`;
}

// ------------------------------------------------------------------ the lessons, in order

const LESSONS: Lesson[] = [
  {
    id: 'move', title: 'Find your feet', opening: true,
    text: () => 'Walk with {up}{left}{down}{right}, and hold {sprint} to run. The camera leans toward your mouse.',
    when: () => true,
    start: (g, t) => { t.mark.walked = g.ps.stats.distance; },
    done: (g, t) => g.ps.stats.distance >= (t.mark.walked ?? Infinity) + 5,
    min: 2.5,
  },
  {
    id: 'warden', title: 'The hearth-warden', opening: true,
    text: (g) => `Your task is pinned at the top right, and the gold marker shows the way. ${wardenName(g)} ${npcSystem()?.wardenIndoors(home(g)) ? 'waits in the warden\'s hall: go in, walk up to the warden' : 'keeps the hearth: walk up to the warden by the fire'} and press {interact} to talk.`,
    when: (g) => mqStep('mq_vey') === 0 && fromHome(g) < 60,
    done: () => mqStep('mq_vey') !== 0,
    until: (g) => fromHome(g) >= 60,
  },
  {
    id: 'road', title: 'The road', opening: true,
    text: () => 'Follow the marker to the old watchtower. {map} opens your map, and {journal} your journal.',
    when: () => mqStep('mq_vey') === 1,
    done: (g) => mqStep('mq_vey') !== 1 || fromHome(g) > home(g).radius + 8,
    min: 6, ttl: 30,
  },
  {
    id: 'combat', title: 'Steel', prio: 2,
    text: (g) => combatText(g),
    when: (g) => engagedBy(g),
    done: (_g, t) => t.calmT >= 3,
    min: 7, ttl: 40,
  },
  {
    id: 'flask', title: 'The Ember Flask', prio: 3,
    text: () => 'Your Life is low. Press {belt1} to drink from your Ember Flask. Its draughts come back whenever you rest at a fire.',
    when: (g) => g.player.hp < g.player.maxHp * 0.5 && g.ps.flask.charges > 0 && !g.hasPlayerFx('bloodoath'),
    start: (g, t) => { t.mark.flask = g.ps.flask.charges; },
    done: (g, t) => g.ps.flask.charges < (t.mark.flask ?? -1) || g.player.hp >= g.player.maxHp * 0.75,
    ttl: 20,
  },
  {
    id: 'night', title: 'Nightfall',
    text: (g) => `Night is falling. Light your lantern with {lantern}: darkness feeds your Dread, and worse things walk at night. It burns oil; ${oilHow(g)}.`,
    when: (g) => !g.inDungeon && g.time.daylight < 0.4 && !g.ps.lanternLit && !!g.ps.equipment.lantern && !g.hasPlayerFx('unlit') && g.ps.fuel > 0,
    done: (g) => g.ps.lanternLit || g.time.daylight > 0.6,
  },
  {
    id: 'talent', title: 'Paths', calm: true,
    text: () => 'You have a talent point to spend. Open your Paths with {skills} and learn an ability: it goes on your bar, under {ab1} to {ab4}.',
    when: (g, t) => g.ps.talentPoints > 0 && pastOpening(t) && !g.inDungeon,
    done: (g, t) => g.ps.talentPoints === 0 || t.opened.has('skills'),
    min: 4,
  },
  {
    id: 'attrs', title: 'Growing stronger', calm: true,
    text: () => 'Each level brings two attribute points and a talent point. Spend attributes in your character sheet ({character}): Might for blades and hammers, Finesse for bows and quick hands, Vigor for Life, Arcana for spells, Resolve against Dread.',
    when: (g) => g.ps.attrPoints > 0,
    done: (g, t) => g.ps.attrPoints === 0 || t.opened.has('character'),
    min: 4,
  },
  {
    id: 'loot', title: 'Spoils', calm: true,
    text: () => 'Walk over loot to pick it up. Open your pack with {inventory}, and right-click a piece of gear to wear it.',
    when: (g) => g.ps.inventory.some((it) => !!it && it.isNew && !!equipBase(it))
      || g.drops.some((d) => !d.dead && !!d.item && !!equipBase(d.item) && dist(d.x, d.y, g.player.x, g.player.y) < 8 * TILE),
    done: (_g, t) => t.opened.has('inventory'),
    ttl: 30,
  },
  {
    id: 'rest', title: 'Fire and rest', calm: true,
    text: (g) => `Rest at a fire with {interact}: it heals you, refills your flask, calms your Dread and saves your journey. If you fall, you wake at the last fire you rested by.${countItem(g.ps, 'campkit') > 0 ? ' Your Campfire Kit builds one anywhere.' : ''}`,
    when: (g, t) => pastWarden(t) && /^Rest /.test(hint(g)),
    done: (_g, t) => t.rested,
    ttl: 24,
  },
  {
    id: 'board', title: 'Notice boards', calm: true,
    text: () => 'Notice boards post paid work: bounties, hunts, deliveries. Take what you can handle; it pays in silver, experience and standing.',
    when: (g, t) => pastWarden(t) && hint(g) === 'Read the notice board',
    done: (_g, t) => t.opened.has('board'),
    ttl: 18,
  },
  {
    id: 'danger', title: 'Dangerous land', prio: 1,
    text: (g) => {
      const r = g.currentRegion();
      return `${r?.name ?? 'This land'} is level ${r?.level ?? '?'}, and you are level ${g.ps.level}. The ◆ by a region's name shows its danger, and it rises the farther you go from ${home(g).name}. Go carefully, or come back stronger.`;
    },
    when: (g) => {
      const r = g.currentRegion();
      return !!r && r.level >= g.ps.level + 3 && !inStartCountry(g, g.player.x, g.player.y);
    },
    done: (g) => { const r = g.currentRegion(); return !r || r.level < g.ps.level + 3; },
    ttl: 18,
  },
  {
    id: 'growth', title: 'Not yet', calm: true,
    text: (g) => {
      const r = reliquaryAhead(g);
      return `The ${r?.name ?? 'reliquary'} lies in dangerous land: level ${r?.level ?? '?'}, and you are level ${g.ps.level}. Grow stronger first: take work from notice boards, and explore the country around ${home(g).name}.`;
    },
    when: (g) => { const r = reliquaryAhead(g); return !!r && r.level >= g.ps.level + 3 && !g.inDungeon; },
    done: (g) => { const r = reliquaryAhead(g); return !r || r.level < g.ps.level + 3; },
    ttl: 26,
  },
  {
    id: 'dungeon', title: 'Below',
    text: (g) => `Below ground it is always dark${g.ps.lanternLit ? '' : ': light your lantern with {lantern}'}. Stairs lead deeper, and something guards the deepest floor. The way you came in leads back out.`,
    when: (g) => g.inDungeon,
    ttl: 18,
  },
  {
    id: 'remnant', title: 'Your remnant',
    text: () => 'You rose again where you last rested. Half your silver lies where you fell, in your Ashen Remnant: reclaim it before you fall again, or it is lost.',
    when: (g) => !!g.ps.remnant && !g.player.dead,
    done: (g) => !g.ps.remnant,
    ttl: 22,
  },
  {
    id: 'dread', title: 'Dread',
    text: () => 'Dread, the eye at the bottom right, rises in the dark and falls in light, by fires and as you rest. It costs you as it climbs, but the dark pays those who brave it: rarer finds, more experience.',
    when: (g) => g.ps.dread >= 25,
    ttl: 16,
  },
  {
    id: 'fuel', title: 'Oil',
    text: (g) => `Your lantern is running dry: ${oilHow(g)}.`,
    when: (g) => g.ps.lanternLit && g.ps.fuel < 20 && !g.hasPlayerFx('lastcandle'),
    done: (g) => g.ps.fuel >= 35 || !g.ps.lanternLit,
    ttl: 18,
  },
  {
    id: 'flare', title: 'Flare',
    text: () => 'Gloamspawn shy from light. {flare} spends lantern oil on a flare that blinds them and stuns them where they stand.',
    when: (g) => engagedBy(g, (a) => a.family === 'gloam'),
    done: (_g, t) => t.flared,
    ttl: 18,
  },
  {
    id: 'oath', title: 'Oathstones', calm: true,
    text: () => 'Kneel at an Oathstone ({interact}) to swear an Oath: a great power bound to a hard rule. Break the rule and the oath breaks you.',
    when: (g) => hint(g) === 'Kneel at the Oathstone',
    done: (_g, t) => t.opened.has('oaths'),
    ttl: 18,
  },
];

/** Every lesson id, in order (tests and the dev bot). */
export const LESSON_IDS = LESSONS.map((l) => l.id);

/** A lesson's card as it would read now, whether or not its moment has come (tests and the dev bot). */
export function lessonView(g: Game, id: string): TutorialView | null {
  const L = LESSONS.find((l) => l.id === id);
  const t = tutorialSystem();
  return L && t ? { id: L.id, title: L.title, text: L.text(g, t) } : null;
}

export class TutorialSystem {
  /** Lessons done, skipped or dismissed. */
  readonly done = new Set<string>();
  /** UI panels the player has opened (the app reports them through `Game.onPanel`). */
  readonly opened = new Set<string>();
  /**
   * Everything counts as done. True for a character from before the tutorial
   * (a save without its block); a new journey clears it.
   */
  finished = true;
  /** The app ties this to the Hints setting. Lessons wait (and stay undone) while it is off. */
  enabled: () => boolean = () => true;
  active: Lesson | null = null;
  /** Where lessons measure from (distance walked, flask charges). Not saved. */
  readonly mark: Record<string, number> = {};
  /** Seconds since a hostile last had the player as its target. */
  calmT = 99;
  rested = false;
  flared = false;
  private shownT = 0;
  private gap = 0;
  private acc = 0;
  /** What the UI was last told (undefined: nothing yet). */
  private sent: string | null | undefined = undefined;

  constructor(readonly g: Game) {}

  install(): void {
    const g = this.g;
    registerPersist(g, {
      key: 'tutorial',
      save: () => ({ finished: this.finished, done: [...this.done], opened: [...this.opened] }),
      load: (d) => {
        const o = (d ?? {}) as { finished?: boolean; done?: string[]; opened?: string[] };
        this.finished = !!o.finished;
        this.done.clear();
        for (const id of o.done ?? []) this.done.add(id);
        this.opened.clear();
        for (const p of o.opened ?? []) this.opened.add(p);
      },
    });
    const prevNew = g.onNewGame;
    g.onNewGame = () => {
      if (prevNew) prevNew();
      this.finished = false;
      this.done.clear();
      this.opened.clear();
    };
    const prevTick = g.onTick;
    g.onTick = (dt) => { if (prevTick) prevTick(dt); this.tick(dt); };
    const prevPanel = g.onPanel;
    g.onPanel = (p) => { if (prevPanel) prevPanel(p); this.opened.add(p); };
    const prevRest = g.onRest;
    g.onRest = (h) => { if (prevRest) prevRest(h); this.rested = true; };
    g.events.on('flare', () => { this.flared = true; });
  }

  /** The lesson up now, as the UI shows it. */
  view(): TutorialView | null {
    const L = this.active;
    return L ? { id: L.id, title: L.title, text: L.text(this.g, this) } : null;
  }

  /** The player closed the card: that lesson counts as done. */
  dismiss(): void {
    if (this.active) this.complete(this.active);
    this.send();
  }

  private tick(dt: number): void {
    this.acc += dt;
    if (this.acc < TICK) return;
    const el = this.acc;
    this.acc = 0;
    const g = this.g;
    this.calmT = engagedBy(g) ? 0 : this.calmT + el;
    if (this.finished || !this.enabled() || g.player.dead) {
      this.active = null;
      this.send();
      return;
    }
    const a = this.active;
    if (a) {
      this.shownT += el;
      if ((a.done?.(g, this) && this.shownT >= (a.min ?? 0)) || (a.ttl !== undefined && this.shownT >= a.ttl)) this.complete(a);
      else if (a.until?.(g, this)) { this.active = null; this.gap = GAP_OPENING; }
      else {
        // Something more urgent cuts in; the lesson it displaces comes back later.
        const u = this.pick(a.prio ?? 0);
        if (u) this.show(u);
      }
    }
    if (!this.active) {
      this.gap -= el;
      const n = this.pick(null);
      if (n) this.show(n);
    }
    this.send();
  }

  /**
   * The first lesson whose moment has come. `over` null: any lesson (ordinary
   * ones wait out the pause); a number: only lessons more urgent than that.
   */
  private pick(over: number | null): Lesson | null {
    const g = this.g;
    const calm = g.player.combatTimer > 4;
    for (const L of LESSONS) {
      if (L === this.active || this.done.has(L.id)) continue;
      const prio = L.prio ?? 0;
      if (over !== null ? prio <= over : prio === 0 && this.gap > 0) continue;
      if (L.calm && !calm) continue;
      if (!L.when(g, this)) continue;
      // Its moment came, but the player has already done it.
      if (L.done?.(g, this)) { this.done.add(L.id); continue; }
      return L;
    }
    return null;
  }

  private show(L: Lesson): void {
    this.active = L;
    this.shownT = 0;
    L.start?.(this.g, this);
  }

  private complete(L: Lesson): void {
    this.done.add(L.id);
    if (this.active === L) this.active = null;
    this.gap = L.opening ? GAP_OPENING : GAP;
  }

  /** Tell the UI when the lesson (or its wording) changes. */
  private send(): void {
    const v = this.view();
    const key = v ? v.id + '|' + v.text : null;
    if (key === this.sent) return;
    this.sent = key;
    this.g.events.emit('tutorial', v);
  }
}

let systemRef: TutorialSystem | null = null;
export function tutorialSystem(): TutorialSystem | null {
  return systemRef;
}

export function installTutorial(g: Game): TutorialSystem {
  const t = new TutorialSystem(g);
  t.install();
  systemRef = t;
  return t;
}
