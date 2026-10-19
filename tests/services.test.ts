import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import { RECIPES } from '../src/data/recipes';
import type { Actor } from '../src/sim/actor';
import { cleanse, craft, reforge, salvage, temper } from '../src/sim/crafting';
import { DialogueNode } from '../src/sim/dialogue';
import { choose } from '../src/sim/ending';
import type { Game } from '../src/sim/game';
import { createEquipment, createSimple, isCursed } from '../src/sim/items';
import { npcSystem } from '../src/sim/npcs';
import { addItem, countItem } from '../src/sim/player';
import { breakOath, learnTalent, swearOath } from '../src/sim/progression';
import { useItem } from '../src/sim/consumables';
import { TILE } from '../src/world/tilemap';
import { newGame, run, seedMathRandom } from './harness';
import { questSystem } from '../src/sim/quests';

let restore: () => void = () => {};
beforeEach(() => { restore = seedMathRandom(55); });
afterEach(() => restore());

/** Spawn every settlement's folk (as when the player walks in) and find one of a role. */
function npcOfRole(g: Game, role: string): Actor | null {
  const ns = npcSystem()!;
  for (const s of g.world.macro.settlements) {
    g.player.x = s.x * TILE + 8;
    g.player.y = (s.y + 4) * TILE + 8;
    run(g, 120); // settlement folk appear on the NPC system's next pass
    const a = g.actors.find((x) => x.npc && ns.info(x)?.role === role);
    if (a) return a;
  }
  return null;
}

function option(node: DialogueNode | null, match: RegExp): NonNullable<DialogueNode['options'][number]> {
  const o = node?.options.find((x) => match.test(x.label));
  if (!o) throw new Error(`no option ${match} in ${node?.options.map((x) => x.label).join(' | ')}`);
  return o;
}

describe('NPC services', { timeout: 60000 }, () => {
  it('a sun-priest blesses, lifts curses and hears atonement', () => {
    const g = newGame({ seed: 'svc-priest', size: 768 });
    const priest = npcOfRole(g, 'priest');
    expect(priest).toBeTruthy();
    const ns = npcSystem()!;
    g.ps.silver = 2000;
    g.ps.dread = 60;
    let node = ns.dialogue(priest!);
    option(node, /Bless me/).next!();
    expect(g.player.hasStatus('blessed')).toBe(true);
    expect(g.ps.dread).toBe(0);
    expect(g.ps.silver).toBe(1985);
    // A cursed ring is bound once worn; the priest burns the curse out.
    const ring = createEquipment(new RNG(4), 8, { baseId: 'ring', rarity: 'cursed' });
    g.ps.level = 10;
    addItem(g.ps, ring);
    expect(g.equip(ring.uid)).toBeNull();
    expect(ring.bound).toBe(true);
    node = ns.dialogue(priest!);
    const offer = option(node, /lift a curse/).next!();
    option(offer, /Cleanse/).next!();
    expect(isCursed(ring)).toBe(false);
    expect(ring.bound).toBe(false);
    expect(ring.rarity).toBe('runed');
    // Breaking an oath curses you; the priest can lift it.
    swearOath(g, 'glass');
    breakOath(g, 'glass', 'test');
    expect(g.player.hasStatus('oathbroken')).toBe(true);
    node = ns.dialogue(priest!);
    option(node, /atone/i).next!();
    expect(g.player.hasStatus('oathbroken')).toBe(false);
  });

  it('a weapon-master refunds every talent point', () => {
    const g = newGame({ seed: 'svc-trainer', size: 768 });
    const trainer = npcOfRole(g, 'trainer');
    expect(trainer).toBeTruthy();
    while (g.ps.level < 6) g.grantXp(2000, g.player.x, g.player.y);
    const points = g.ps.talentPoints + Object.values(g.ps.talents).reduce((a, b) => a + b, 0);
    learnTalent(g, 'blade_whirl');
    learnTalent(g, 'bul_bash');
    g.ps.silver = 5000;
    const node = npcSystem()!.dialogue(trainer!);
    const confirm = option(node, /unlearn/).next!();
    option(confirm, /^Yes/).next!();
    expect(Object.keys(g.ps.talents)).toEqual([]);
    expect(g.ps.talentPoints).toBe(points);
    expect(g.ps.abilitySlots.every((s) => s === null)).toBe(true);
  });

  it('"Any news?" gives one or two pieces of news, then nothing new until a few days pass', () => {
    const g = newGame({ seed: 'services' });
    const ns = npcSystem()!;
    const a = npcOfRole(g, 'innkeeper') ?? npcOfRole(g, 'smith');
    expect(a).toBeTruthy();
    const info = ns.info(a!)!;
    const ask = () => option(ns.dialogue(a!), /Any news/).next!()!.text;
    const exhausted = (t: string) => /all I have heard|Nothing new since|told you all I know/.test(t);
    const limit = ns.newsLimit(info);
    expect([1, 2]).toContain(limit);
    const replies = Array.from({ length: 6 }, () => ask());
    expect(replies.slice(0, limit).every((t) => !exhausted(t))).toBe(true);
    expect(replies.slice(limit).every((t) => exhausted(t))).toBe(true);
    // Only as many places are marked on the map as there were pieces of news.
    const marked = Object.keys(g.ps.flags).filter((k) => k.startsWith('rumor_')).length;
    expect(marked).toBeLessThanOrEqual(limit);
    // A few days later there is news again.
    g.time.hours += 24 * 3;
    expect(exhausted(ask())).toBe(false);
  });

  it('a caravan carries you to a known settlement (and refuses a Pilgrim)', () => {
    // Caravan masters work the Guild's trading posts, factors the towns.
    const g = newGame({ seed: 'svc-travel', size: 768 });
    const npc = npcOfRole(g, 'caravaner') ?? npcOfRole(g, 'factor');
    expect(npc).toBeTruthy();
    for (const s of g.world.macro.settlements) g.ps.flags['knownS_' + s.id] = true;
    g.ps.silver = 5000;
    const h0 = g.time.hours;
    const node = npcSystem()!.dialogue(npc!);
    const trip = option(node, /caravan/).next!();
    const dest = trip!.options.find((o) => /leagues/.test(o.label))!;
    expect(dest).toBeTruthy();
    const x0 = g.player.x, y0 = g.player.y;
    dest.next!();
    expect(Math.hypot(g.player.x - x0, g.player.y - y0)).toBeGreaterThan(20 * TILE);
    expect(g.time.hours).toBeGreaterThan(h0);
    expect(g.ps.silver).toBeLessThan(5000);
    // A Pilgrim must walk.
    swearOath(g, 'pilgrim');
    const npc2 = npcOfRole(g, 'caravaner') ?? npcOfRole(g, 'factor');
    const refusal = option(npcSystem()!.dialogue(npc2!), /caravan/).next!();
    expect(refusal!.options.some((o) => /leagues/.test(o.label))).toBe(false);
  });
});

describe('crafting stations', { timeout: 60000 }, () => {
  function stocked(): Game {
    const g = newGame({ seed: 'svc-craft', size: 512 });
    g.ps.silver = 10000;
    for (const r of RECIPES) for (const [id, q] of r.inputs) {
      const have = countItem(g.ps, id);
      if (have < q * 3) addItem(g.ps, createSimple(id, q * 3 - have));
    }
    for (const r of RECIPES) if (r.learned) g.ps.knownRecipes.push(r.id);
    return g;
  }

  it('every recipe at every station can be crafted from its inputs', () => {
    const failures: string[] = [];
    const g = stocked();
    for (const r of RECIPES) {
      for (const [id, q] of r.inputs) { const have = countItem(g.ps, id); if (have < q) addItem(g.ps, createSimple(id, q - have)); }
      const before = countItem(g.ps, r.out);
      const err = craft(g, r);
      if (err) { failures.push(`${r.id}: ${err}`); continue; }
      if (countItem(g.ps, r.out) - before < r.qty && !r.inputs.some(([id]) => id === r.out)) failures.push(`${r.id}: produced nothing`);
    }
    expect(failures).toEqual([]);
  });

  it('salvage, temper, reforge and cleanse change items as described', () => {
    const g = stocked();
    g.ps.level = 12;
    const sword = createEquipment(new RNG(8), 10, { baseId: 'longsword', rarity: 'runed' });
    addItem(g.ps, sword);
    const affixes = JSON.stringify(sword.affixes);
    expect(temper(g, sword.uid)).toBeNull();
    expect(sword.upgrade).toBe(1);
    let rerolled = false;
    for (let k = 0; k < 5 && !rerolled; k++) { expect(reforge(g, sword.uid)).toBeNull(); rerolled = JSON.stringify(sword.affixes) !== affixes; }
    expect(rerolled).toBe(true);
    expect(sword.rarity).toBe('runed');
    expect(sword.upgrade).toBe(1);
    addItem(g.ps, createSimple('gloamshard', 2));
    addItem(g.ps, createSimple('essence', 6));
    const cursed = createEquipment(new RNG(9), 10, { baseId: 'ring', rarity: 'cursed' });
    addItem(g.ps, cursed);
    expect(cleanse(g, cursed.uid)).toBeNull();
    expect(isCursed(cursed)).toBe(false);
    const iron0 = g.ps.materials.iron ?? 0;
    expect(salvage(g, sword.uid)).toBeNull();
    expect(g.ps.inventory.some((x) => x?.uid === sword.uid)).toBe(false);
    expect((g.ps.materials.iron ?? 0) + (g.ps.materials.steel ?? 0) + (g.ps.materials.essence ?? 0)).toBeGreaterThan(iron0);
  });

  it('a recipe scroll teaches its recipe once', () => {
    const g = newGame({ seed: 'svc-scroll', size: 512 });
    const scroll = createSimple('recipescroll', 1, { recipe: 'shadowveil', title: 'Recipe: Shadowveil' });
    addItem(g.ps, scroll);
    expect(useItem(g, scroll)).toBe(true);
    expect(g.ps.knownRecipes).toContain('shadowveil');
    expect(g.ps.inventory.some((x) => x?.uid === scroll.uid)).toBe(false);
    const again = createSimple('recipescroll', 1, { recipe: 'shadowveil' });
    addItem(g.ps, again);
    expect(useItem(g, again)).toBe(false);
  });
});

describe('the Heartpyre', { timeout: 60000 }, () => {
  for (const c of ['rekindle', 'extinguish', 'bind'] as const) {
    it(`${c}: consumes the shards, ends the main quest and changes the world's light`, () => {
      const g = newGame({ seed: 'svc-end', size: 512 });
      for (const tag of ['dawn', 'tides', 'rime', 'embers']) addItem(g.ps, createSimple('sunshard', 1, { tag }));
      // The last chapter is under way (earlier chapters are exercised in the browser and by other tests).
      const qs = questSystem()!;
      for (const q of qs.active().filter((x) => x.kind === 'main')) q.status = 'done';
      const finale = qs.mainQuest('mq_solmara')!;
      expect(finale).toBeTruthy();
      qs.start(finale);
      finale.step = 1;
      g.time.hours = 12;
      run(g, 10);
      const dayBefore = g.ambient;
      const xp0 = g.ps.xp, level0 = g.ps.level;
      choose(g, c);
      expect(g.ps.flags.ending).toBe(c);
      expect(countItem(g.ps, 'sunshard')).toBe(0);
      expect(g.ps.level > level0 || g.ps.xp > xp0).toBe(true);
      run(g, 45);
      const dayAfter = g.ambient;
      if (c === 'extinguish') expect(dayAfter).toBeLessThan(dayBefore);
      else expect(dayAfter).toBeGreaterThanOrEqual(dayBefore - 0.01);
      expect(qs.get('mq_solmara')?.status).toBe('done');
    });
  }
});
