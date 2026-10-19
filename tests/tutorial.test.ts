import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { LORE_BY_ID } from '../src/data/lore';
import { POI_BY_KEY } from '../src/data/pois';
import { ACTION_LABELS } from '../src/input/input';
import type { Actor } from '../src/sim/actor';
import { spawnDrop } from '../src/sim/drops';
import { dungeonSystem } from '../src/sim/dungeon';
import { Game } from '../src/sim/game';
import { createEquipment } from '../src/sim/items';
import { learnLore } from '../src/sim/lore';
import { namedSystem } from '../src/sim/named';
import { npcSystem } from '../src/sim/npcs';
import { questSystem } from '../src/sim/quests';
import { SaveFile, applySave, migrate, serialize } from '../src/sim/save';
import { START_COUNTRY_R, START_LEVEL, inStartCountry, placeLevel } from '../src/sim/spawner';
import { LESSON_IDS, lessonView, tutorialSystem } from '../src/sim/tutorial';
import { installWorldSystems } from '../src/sim/worldsystems';
import { O } from '../src/world/defs';
import { VEY_TOWER_LEVEL, generateMacroSync } from '../src/world/macro';
import { TILE } from '../src/world/tilemap';
import { arena, buildWorld, foe, frame, newGame, run, seedMathRandom, setLevel } from './harness';

let restore: () => void = () => {};
beforeEach(() => { restore = seedMathRandom(4242); });
afterEach(() => restore());

/** A brand-new journey, begun as the app begins one (the intro, the first quest, the tutorial). */
function journey(seed: string): Game {
  const g = newGame({ seed, size: 512 });
  g.onNewGame!();
  return g;
}

/** The lesson up now. */
function lesson(): string | null {
  return tutorialSystem()!.view()?.id ?? null;
}

/** Step until the lesson up is `id` (null: none), for at most `secs` seconds. */
function until(g: Game, id: string | null, secs: number): boolean {
  for (let i = 0; i < secs * 60 && lesson() !== id; i++) run(g, 1);
  return lesson() === id;
}

function home(g: Game) {
  return g.world.macro.settlements.find((s) => s.isStart)!;
}

/** The starting settlement's hearth-warden (settlement folk appear on the NPC system's next pass). */
function warden(g: Game): Actor {
  const h = home(g);
  for (let i = 0; i < 300; i++) {
    const a = g.actors.find((x) => !x.dead && x.npc?.role === 'elder' && x.npc.settlementId === h.id);
    if (a) return a;
    run(g, 1);
  }
  throw new Error(`the warden never appeared (folk: ${g.actors.filter((a) => a.npc).map((a) => `${a.npc!.role}:${a.npc!.settlementId}${a.dead ? ' dead' : ''}`).join(', ')}; home ${h.id}; player ${Math.round(g.player.x / TILE)},${Math.round(g.player.y / TILE)})`);
}

/** Choose a dialogue line with someone (the quest's own lines come first). */
function say(npc: Actor, line: RegExp): void {
  const node = npcSystem()!.dialogue(npc);
  const o = node?.options.find((x) => line.test(x.label));
  if (!o) throw new Error(`no line ${line} in ${node?.options.map((x) => x.label).join(' | ')}`);
  o.next!();
}

/** Walk until `tiles` more tiles lie behind the player, turning when something is in the way. */
function walk(g: Game, tiles: number): void {
  const start = g.ps.stats.distance;
  const dirs = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  let k = 0;
  for (let i = 0; i < 400 && g.ps.stats.distance < start + tiles; i++) {
    const before = g.ps.stats.distance;
    run(g, 10, frame({ moveX: dirs[k][0], moveY: dirs[k][1] }));
    if (g.ps.stats.distance - before < 0.2) k = (k + 1) % dirs.length;
  }
}

/** Put the player on open ground near a tile. */
function place(g: Game, tx: number, ty: number): void {
  const spot = g.findFreeTileNear(tx, ty) ?? [tx, ty];
  g.player.x = spot[0] * TILE + 8;
  g.player.y = spot[1] * TILE + 8;
}

function load(s: SaveFile): Game {
  const world = buildWorld(s.settings.seed, s.settings.size);
  const g = new Game(world, s.ps);
  installWorldSystems(g);
  applySave(g, migrate(s));
  world.overworld.recording = true;
  return g;
}

describe('the tutorial', { timeout: 60000 }, () => {
  it('a new journey teaches walking, then finding the warden, then the road, then Paths', () => {
    const g = journey('tutorial-open');
    const t = tutorialSystem()!;
    expect(t.finished).toBe(false);
    run(g, 20);
    expect(lesson()).toBe('move');
    walk(g, 6);
    expect(until(g, 'warden', 6)).toBe(true);
    const w = warden(g);
    expect(lessonView(g, 'warden')!.text).toContain(w.name);
    // The tracked objective (and so the marker) leads to the warden in person.
    const o = g.objective!()!;
    expect(o.questId).toBe('mq_vey');
    expect(o.text).toContain(w.name);
    expect(o.target?.kind).toBe('npc');
    expect(Math.hypot(o.target!.x - w.x, o.target!.y - w.y)).toBeLessThan(1);
    say(w, /sent for me/);
    expect(until(g, 'road', 5)).toBe(true);
    // Leaving the village finishes the road lesson (it stays up at least six seconds).
    const h = home(g);
    place(g, h.x + h.radius + 12, h.y);
    expect(until(g, null, 8)).toBe(true);
    expect(t.done.has('road')).toBe(true);
    // The Exiled Warden begins with a talent point to spend.
    expect(g.ps.talentPoints).toBe(1);
    expect(until(g, 'talent', 6)).toBe(true);
    g.onPanel!('skills');
    expect(until(g, null, 6)).toBe(true);
    expect(t.done.has('talent')).toBe(true);
  });

  it('the first fight and low Life cut in, and the lesson they displace comes back', () => {
    const g = journey('tutorial-fight');
    const t = tutorialSystem()!;
    for (const id of ['move', 'warden', 'road', 'talent']) t.done.add(id);
    arena(g);
    g.godMode = true;
    run(g, 30);
    expect(lesson()).toBe(null);
    const wolf = foe(g, 'wolf', 70, 0);
    wolf.targetId = g.player.id;
    expect(until(g, 'combat', 2)).toBe(true);
    // In the words of the weapon in hand: the Exiled Warden carries a sword and shield.
    expect(lessonView(g, 'combat')!.text).toMatch(/raise your shield/);
    g.player.hp = g.player.maxHp * 0.4;
    expect(until(g, 'flask', 2)).toBe(true);
    const charges = g.ps.flask.charges;
    g.useBelt(0);
    expect(g.ps.flask.charges).toBe(charges - 1);
    run(g, 30);
    expect(t.done.has('flask')).toBe(true);
    // Still in the fight: the combat lesson comes back, and leaves once the fight is over.
    expect(until(g, 'combat', 2)).toBe(true);
    g.kill(wolf, g.player, null);
    expect(until(g, null, 12)).toBe(true);
    expect(t.done.has('combat')).toBe(true);
  });

  it('nightfall, points to spend, loot and fires each get a tip when their moment comes', () => {
    const g = journey('tutorial-tips');
    const t = tutorialSystem()!;
    for (const id of ['move', 'warden', 'road', 'talent', 'combat', 'flask']) t.done.add(id);
    arena(g);
    g.godMode = true;
    // Night falls with the lantern dark.
    g.time.hours = 20;
    run(g, 20);
    expect(lesson()).toBe('night');
    expect(lessonView(g, 'night')!.text).toContain('{belt3}'); // Lamp Oil starts on the third belt slot
    g.toggleLantern();
    expect(until(g, null, 2)).toBe(true);
    expect(t.done.has('night')).toBe(true);
    // A level brings attribute points.
    setLevel(g, 2);
    expect(until(g, 'attrs', 6)).toBe(true);
    g.onPanel!('character');
    expect(until(g, null, 6)).toBe(true);
    // Gear on the ground.
    spawnDrop(g, g.player.x + 60, g.player.y, createEquipment(new RNG(3), 2, { baseId: 'longsword', rarity: 'tempered' }));
    expect(until(g, 'loot', 6)).toBe(true);
    g.onPanel!('inventory');
    expect(until(g, null, 2)).toBe(true);
    // A fire: resting there finishes it.
    const tx = Math.floor(g.player.x / TILE) + 1, ty = Math.floor(g.player.y / TILE);
    g.map.setObj(tx, ty, O.campfire);
    g.player.facing = 0;
    expect(until(g, 'rest', 6)).toBe(true);
    g.rest(0, tx, ty, 'campfire');
    expect(until(g, null, 2)).toBe(true);
    expect(t.done.has('rest')).toBe(true);
  });

  it('a lesson whose moment comes after you have already done the thing is skipped unseen', () => {
    const g = journey('tutorial-skip');
    const t = tutorialSystem()!;
    for (const id of ['move', 'warden', 'road', 'talent']) t.done.add(id);
    arena(g);
    const shown: string[] = [];
    g.events.on('tutorial', (v) => { if (v) shown.push(v.id); });
    // Rested before ever standing at a fire with the tutorial watching.
    g.rest(0, Math.floor(g.player.x / TILE), Math.floor(g.player.y / TILE), 'campfire');
    g.map.setObj(Math.floor(g.player.x / TILE) + 1, Math.floor(g.player.y / TILE), O.campfire);
    g.player.facing = 0;
    // Opened the pack before any loot fell.
    g.onPanel!('inventory');
    spawnDrop(g, g.player.x - 60, g.player.y, createEquipment(new RNG(4), 1, { baseId: 'shortsword', rarity: 'common' }));
    run(g, 8 * 60);
    expect(t.done.has('rest')).toBe(true);
    expect(t.done.has('loot')).toBe(true);
    expect(shown).not.toContain('rest');
    expect(shown).not.toContain('loot');
  });

  it('lessons wait while tips are off, and a character from before the tutorial sees none', () => {
    const g = journey('tutorial-off');
    const t = tutorialSystem()!;
    let on = false;
    t.enabled = () => on;
    run(g, 60);
    expect(lesson()).toBe(null);
    expect(t.done.size).toBe(0);
    on = true;
    run(g, 20);
    expect(lesson()).toBe('move');
    // No new journey began (as when loading a save made before the tutorial existed).
    const old = newGame({ seed: 'tutorial-old', size: 512 });
    run(old, 120);
    expect(tutorialSystem()!.finished).toBe(true);
    expect(tutorialSystem()!.view()).toBe(null);
  });

  it('progress is saved with the character; a save without it counts as finished', () => {
    const g = journey('tutorial-save');
    const t = tutorialSystem()!;
    run(g, 20);
    walk(g, 6);
    expect(until(g, 'warden', 6)).toBe(true);
    g.onPanel!('journal');
    const s = JSON.parse(JSON.stringify(serialize(g, 'test'))) as SaveFile;
    expect(s.extra.tutorial).toBeTruthy();
    load(JSON.parse(JSON.stringify(s)));
    const t2 = tutorialSystem()!;
    expect(t2).not.toBe(t);
    expect(t2.finished).toBe(false);
    expect([...t2.done].sort()).toEqual([...t.done].sort());
    expect(t2.done.has('move')).toBe(true);
    expect(t2.opened.has('journal')).toBe(true);
    delete s.extra.tutorial;
    load(s);
    expect(tutorialSystem()!.finished).toBe(true);
  });

  it('every lesson names only keys the game has, and the first fight is taught for each weapon', () => {
    const world = buildWorld('tutorial-text', 512);
    const known = new Set([...Object.keys(ACTION_LABELS), 'lmb', 'rmb']);
    const fight: Record<string, RegExp> = {
      warden: /raise your shield/, cutpurse: /hold \{rmb\} to guard/, novice: /casts bolts.*Ember Bolt is on \{ab1\}/,
      gravedigger: /hold \{rmb\} to guard/, huntsman: /draw your bow/, apostate: /casts bolts/,
    };
    for (const [origin, words] of Object.entries(fight)) {
      const g = newGame({ world, origin });
      g.onNewGame!();
      for (const id of LESSON_IDS) {
        const v = lessonView(g, id)!;
        expect(v.title.length, id).toBeGreaterThan(0);
        for (const m of v.text.matchAll(/\{([a-z0-9]+)\}/gi)) expect(known.has(m[1]), `${id}: {${m[1]}}`).toBe(true);
        expect(v.text.replace(/\{[a-z0-9]+\}/gi, ''), id).not.toMatch(/[{}]/);
      }
      expect(lessonView(g, 'combat')!.text, origin).toMatch(words);
    }
  });
});

describe('the first quest leads somewhere you can go', { timeout: 60000 }, () => {
  it('the compass and the objective lead through Maren Vey\'s camp, and rest underground', () => {
    const g = journey('tutorial-compass');
    g.godMode = true;
    const qs = questSystem()!;
    say(warden(g), /sent for me/);
    const tower = g.world.macro.pois.find((p) => p.kind === 'watchtower_vey')!;
    let o = g.objective!()!;
    expect(o.target).toMatchObject({ x: tower.x * TILE + 8, y: tower.y * TILE + 8, kind: 'place' });
    expect(o.level).toBe(VEY_TOWER_LEVEL);
    // At the camp: first the Shardseeker on the floor, then Vey's journal.
    place(g, tower.x, tower.y);
    run(g, 60);
    expect(qs.get('mq_vey')!.step).toBe(2);
    const seeker = g.drops.find((d) => !d.dead && d.item?.base === 'shardseeker');
    expect(seeker).toBeTruthy();
    o = g.objective!()!;
    expect(o.target?.kind).toBe('item');
    expect(Math.hypot(o.target!.x - seeker!.x, o.target!.y - seeker!.y)).toBeLessThan(1);
    g.player.x = seeker!.x;
    g.player.y = seeker!.y;
    run(g, 60);
    expect(qs.get('mq_vey')!.step).toBe(3);
    const mk = g.world.index.pois[tower.id].markers.find((m) => m.type === 'lore')!;
    expect(g.objective!()!.target).toMatchObject({ x: mk.x * TILE + 8, y: mk.y * TILE + 8, kind: 'item' });
    learnLore(g, LORE_BY_ID.vey_journal_1);
    run(g, 40);
    expect(qs.get('mq_vey')!.step).toBe(4);
    expect(g.objective!()!.target).not.toBe(null);
    // Underground, an objective on the surface has nothing to point at.
    const dun = g.world.macro.pois.find((p) => POI_BY_KEY[p.kind]?.dungeon && p.kind !== 'reliquary')!;
    dungeonSystem()!.enterFloor(dun.id, 1, 'top');
    expect(g.inDungeon).toBe(true);
    expect(g.compassTarget!()).toBe(null);
    expect(g.objective!()!.target).toBe(null);
    expect(g.objective!()!.text).toContain('Return to');
    dungeonSystem()!.toOverworld(true);
    // Back with the warden: the reliquary is next, and the tracker knows it is beyond a new character.
    const h = home(g);
    place(g, h.x, h.y + 4);
    say(warden(g), /found Vey's camp/);
    const rel = qs.get('mq_reliquary')!;
    expect(rel.status).toBe('active');
    const relPoi = g.world.macro.pois[rel.steps[0].poiId!];
    o = g.objective!()!;
    expect(o.questId).toBe('mq_reliquary');
    expect(o.level).toBe(placeLevel(g, relPoi));
    // Far above you, the next lesson says so (and what to do instead).
    const t = tutorialSystem()!;
    for (const id of LESSON_IDS) if (id !== 'growth') t.done.add(id);
    // (The fight at the camp may still have its lesson up.)
    if (t.view()) t.dismiss();
    g.ps.level = Math.min(g.ps.level, o.level! - 3);
    expect(until(g, 'growth', 15)).toBe(true);
    expect(t.view()!.text).toContain(relPoi.name);
    g.ps.level = o.level!;
    expect(until(g, null, 2)).toBe(true);
  });

  it('every starting village has a hearth-warden: in a hall, or by the hearth when the hall found no room', () => {
    // In these worlds the starting village has no room for the warden's hall (the quest could not begin).
    for (const seed of ['wp8', 'wp9']) {
      const g = newGame({ seed, size: 512 });
      g.onNewGame!();
      const h = home(g);
      const w = warden(g);
      expect(npcSystem()!.wardenIndoors(h), seed).toBe(false);
      expect(Math.hypot(w.x - (h.x * TILE + 8), w.y - (h.y * TILE + 8)), seed).toBeLessThan(6 * TILE);
      expect(lessonView(g, 'warden')!.text, seed).toContain('keeps the hearth');
      say(w, /sent for me/);
      expect(questSystem()!.get('mq_vey')!.step, seed).toBe(1);
    }
  });

  it('the starting country is gentle to its edges, and the land beyond it is not', () => {
    // On this seed Vey's camp stands in the next region's plan, where the land is level 6.
    const g = newGame({ seed: 'ashen', size: 1024 });
    g.godMode = true;
    const m = g.world.macro;
    const start = m.settlements.find((s) => s.isStart)!;
    const tower = m.pois.find((p) => p.kind === 'watchtower_vey')!;
    expect(inStartCountry(g, tower.x * TILE + 8, tower.y * TILE + 8)).toBe(true);
    // No place in it fights above START_LEVEL; outside, places keep their own level.
    const near = m.pois.filter((p) => inStartCountry(g, p.x * TILE + 8, p.y * TILE + 8));
    expect(near.some((p) => p.level > START_LEVEL)).toBe(true);
    for (const p of near) expect(placeLevel(g, p), p.kind).toBeLessThanOrEqual(START_LEVEL);
    const far = m.pois.find((p) => !inStartCountry(g, p.x * TILE + 8, p.y * TILE + 8) && p.level > START_LEVEL)!;
    expect(placeLevel(g, far)).toBe(far.level);
    // Wanderers: around Vey's camp they come at most a level below; out in level-6 land, at its level.
    // (The tutorial watches too: only the lesson on dangerous land is left to show.)
    const t = tutorialSystem()!;
    t.finished = false;
    for (const id of LESSON_IDS) if (id !== 'danger') t.done.add(id);
    const shown: string[] = [];
    g.events.on('tutorial', (v) => { if (v) shown.push(v.id); });
    const seen: { level: number; gentle: boolean }[] = [];
    g.events.on('spawn', ({ actor }) => { if (actor.spawnKey === 'amb') seen.push({ level: actor.level, gentle: inStartCountry(g, actor.x, actor.y) }); });
    place(g, tower.x, tower.y + 6);
    run(g, 90 * 60);
    expect(seen.length).toBeGreaterThan(2);
    for (const s of seen) expect(s.level).toBeLessThanOrEqual(START_LEVEL - 1);
    expect(shown).toEqual([]);
    seen.length = 0;
    const wild = m.regions.find((r) => r.level >= 6 && Math.hypot(r.cx - start.x, r.cy - start.y) > START_COUNTRY_R + 60)!;
    place(g, Math.round(wild.cx), Math.round(wild.cy));
    g.actors = g.actors.filter((a) => a.isPlayer);
    run(g, 90 * 60);
    expect(seen.filter((s) => !s.gentle).some((s) => s.level >= wild.level - 1)).toBe(true);
    expect(shown).toContain('danger');
    expect(lessonView(g, 'danger')!.text).toContain(`level ${wild.level}`);
    // The world's notorious named foes keep out of it, however long they roam.
    g.time.hours += 48;
    run(g, 60);
    const notorious = namedSystem()!.foes.filter((f) => f.origin === 'notorious');
    for (const f of notorious) expect(inStartCountry(g, f.x, f.y), f.name).toBe(false);
  });

  it('Vey\'s watchtower is level 2 in every world, and so are its guards', () => {
    for (const size of [1024, 1536]) {
      for (let k = 0; k < 4; k++) {
        const tower = generateMacroSync({ seed: 'vey' + k, size }).pois.find((p) => p.kind === 'watchtower_vey');
        expect(tower?.level, `vey${k}@${size}`).toBe(VEY_TOWER_LEVEL);
      }
    }
    // On this seed the tower stands across the first border, where its guards used to be level 7.
    const g = newGame({ seed: 'ashen', size: 1024 });
    g.godMode = true;
    const tower = g.world.macro.pois.find((p) => p.kind === 'watchtower_vey')!;
    expect(g.world.macro.regions[tower.regionId].level).toBeGreaterThan(VEY_TOWER_LEVEL + 2);
    place(g, tower.x - 14, tower.y);
    run(g, 120);
    const guards = g.actors.filter((a) => !a.dead && a.spawnKey.startsWith(`poi:${tower.id}:`));
    expect(guards.length).toBeGreaterThan(0);
    for (const a of guards) expect(a.level, a.name).toBeLessThanOrEqual(VEY_TOWER_LEVEL + 1);
  });
});
