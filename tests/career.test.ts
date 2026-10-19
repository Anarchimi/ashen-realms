import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RNG } from '../src/core/rng';
import type { Game } from '../src/sim/game';
import { Item, equipBase, itemValue, levelReq, slotsFor } from '../src/sim/items';
import { tileBlocks } from '../src/sim/physics';
import { learnTalent } from '../src/sim/progression';
import { TILE } from '../src/world/tilemap';
import { OBJ_BY_ID } from '../src/world/defs';
import { doInteract } from '../src/sim/interact';
import { countItem } from '../src/sim/player';
import { useItemById } from '../src/sim/consumables';
import { newGame, seedMathRandom } from './harness';
import { PlayerBot } from './playerbot';

/**
 * A simulated career from level 1: the scripted player explores toward
 * undiscovered places, fights what it meets, picks up and equips better
 * gear, spends its points like a melee character and rests when spent.
 * Reports pacing: level, experience sources, silver, loot and deaths over
 * game time. Long; opt in with CAREER_MINUTES=<n>.
 */
const MINUTES = Number(process.env.CAREER_MINUTES ?? 0);

let restore: () => void = () => {};
beforeEach(() => { restore = seedMathRandom(4321); });
afterEach(() => restore());

const RARITY_SCORE: Record<string, number> = { worn: 0.6, common: 1, tempered: 1.4, runed: 1.9, exalted: 2.6, cursed: 0, relic: 2.4 };
function score(it: Item): number {
  return it.ilvl * (RARITY_SCORE[it.rarity] ?? 1) + it.upgrade * 3;
}

const TALENTS = ['blade_whirl', 'bul_bash', 'bul_cry', 'bul_guard', 'blade_whirl', 'bul_bash', 'bul_plate', 'bul_guard', 'blade_cruel', 'bul_quake', 'bul_quake', 'bul_plate', 'blade_whirl', 'bul_guard', 'bul_retort', 'blade_duelist', 'blade_duelist', 'bul_unyielding', 'bul_bastion', 'blade_flurry'];

function spendPoints(g: Game): void {
  while (g.ps.attrPoints > 0) {
    const a = g.ps.attrPoints % 3 === 0 ? 'vigor' : g.ps.attrPoints % 5 === 0 ? 'finesse' : 'might';
    g.spendAttribute(a);
  }
  for (const t of TALENTS) { if (g.ps.talentPoints <= 0) break; learnTalent(g, t); }
}

function upgradeGear(g: Game): number {
  let n = 0;
  for (const it of [...g.ps.inventory]) {
    if (!it || !equipBase(it) || it.rarity === 'cursed' || levelReq(it) > g.ps.level) continue;
    const b = equipBase(it)!;
    if (b.kind === 'weapon' && !(b.tags.includes('melee') && b.hands === 1)) continue; // stay sword-and-board
    if (b.kind === 'offhand' && b.otype !== 'shield' && b.otype !== 'buckler' && b.otype !== 'tower') continue;
    const slot = slotsFor(it).reduce((worst, s) => (score(g.ps.equipment[worst] ?? ({ ilvl: 0, rarity: 'worn', upgrade: 0 } as Item)) <= score(g.ps.equipment[s] ?? ({ ilvl: 0, rarity: 'worn', upgrade: 0 } as Item)) ? worst : s));
    const cur = g.ps.equipment[slot];
    if (!cur || score(it) > score(cur) * 1.1) { if (!g.equip(it.uid, slot)) n++; }
  }
  // Sell what is not worn at a merchant's usual rate (30% of value) so the pack never fills.
  for (let i = 0; i < g.ps.inventory.length; i++) {
    const it = g.ps.inventory[i];
    if (it && equipBase(it)) { g.ps.silver += Math.floor(itemValue(it) * 0.3); g.ps.inventory[i] = null; }
  }
  return n;
}

interface Snapshot { min: number; level: number; kills: number; silver: number; deaths: number; discovered: number; gearIlvl: number; xpKill: number; xpOther: number; picked: number; equipped: number; opened: number; deathNotes: string[]; rare: Record<string, number> }

function career(seed: string, minutes: number): Snapshot[] {
  const g = newGame({ seed, size: 768 });
  const bot = new PlayerBot(g, { skill: 0.65 });
  const rng = new RNG(9);
  const out: Snapshot[] = [];
  let xpKill = 0, xpOther = 0, picked = 0, equipped = 0, opened = 0;
  const deathNotes: string[] = [];
  const rare: Record<string, number> = {};
  g.events.on('pickup', (e) => {
    if (e.item && equipBase(e.item)) { picked++; if (['runed', 'exalted', 'cursed', 'relic'].includes(e.item.rarity)) rare[e.item.rarity] = (rare[e.item.rarity] ?? 0) + 1; }
    if (e.item?.base === 'treasuremap') rare.maps = (rare.maps ?? 0) + 1;
  });
  const bump = (k: string) => { rare[k] = (rare[k] ?? 0) + 1; };
  g.events.on('notify', (n) => {
    if (n.title === 'Umbral Cache') bump('umbral');
    if (n.title === 'Ember-fall') bump('emberfalls');
    if (n.title === 'The Dark Recoils') bump('terrorsSlain');
    // Named foes: risen (from a death or an escape), met again, slain.
    if (n.text?.startsWith('It took your measure') || n.text?.startsWith('It got away')) bump('namedRisen');
    if (n.text?.includes('found you')) bump('namedHunts');
    if (n.title.endsWith(' is dead')) bump('namedSlain');
  });
  g.events.on('death_player', (d) => { deathNotes.push(`L${g.ps.level} vs area L${g.levelAt(g.player.x, g.player.y)} ${g.time.isNight ? 'night' : 'day'} ${d.cause}`); });
  g.events.on('xp', (x) => { if (bot.lastKillT === g.simTime) xpKill += x.amount; else xpOther += x.amount; });
  g.events.on('death', () => { bot.lastKillT = g.simTime; });
  let goalT = 0, steps = 0;
  const total = minutes * 3600;
  // Loot it has chased: seconds spent on each, and what it gave up on (a drop wedged against a trunk or wall).
  const chased = new Map<number, number>();
  while (steps < total) {
    if (g.player.dead) { g.respawnPlayer(); bot.goal = null; }
    if (g.ps.attrPoints > 0 || g.ps.talentPoints > 0) spendPoints(g);
    // A person keeps a light at night and underground, and tops it up with oil.
    if ((g.time.isNight || g.inDungeon) && !g.ps.lanternLit && g.ps.fuel > 5) g.toggleLantern();
    if (g.ps.fuel < 30 && countItem(g.ps, 'lampoil') > 0) useItemById(g, 'lampoil');
    // Pick up nearby loot after fights, but not loot it cannot get to (it used to stand beside such a drop for half an hour).
    if (!bot.nearestFoe(120)) {
      const d = g.drops.find((x) => x.item && (chased.get(x.id) ?? 0) < 15 && Math.hypot(x.x - g.player.x, x.y - g.player.y) < 90);
      if (d) {
        chased.set(d.id, (chased.get(d.id) ?? 0) + 4 / 60);
        if (!bot.goal || bot.goal[0] !== (d.x / TILE | 0)) bot.setGoal(d.x / TILE | 0, d.y / TILE | 0);
      }
    }
    if (!bot.goal || bot.atGoal() || goalT <= 0) {
      equipped += upgradeGear(g);
      // Rest when spent (a campfire kit or a nearby fire).
      if (g.ps.flask.charges === 0 && g.player.hp < g.player.maxHp * 0.6) g.rest(0, g.player.x / TILE | 0, g.player.y / TILE | 0, 'campfire');
      // Open containers close by (a real player loots as they go).
      const p = g.player;
      const ptx = p.x / TILE | 0, pty = p.y / TILE | 0;
      for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) {
        const tx = ptx + dx, ty = pty + dy;
        if (!g.map.inBounds(tx, ty)) continue;
        const o = g.map.objAt(tx, ty);
        if (!o) continue;
        const def = OBJ_BY_ID[o];
        if ((def.interact === 'chest' || def.interact === 'search' || def.interact === 'sarcophagus') && g.map.getState(tx, ty) !== 1) {
          doInteract(g, { kind: 'obj', tx, ty, objId: o, text: '', time: 0 });
          opened++;
        }
      }
      // Head for the nearest undiscovered place of about your level, else wander somewhere not too dangerous.
      const poi = g.world.macro.pois
        .filter((q) => !q.hidden && !g.poiStates.get(q.id)?.discovered && q.level <= g.ps.level + 2)
        .map((q) => ({ q, d: Math.hypot(q.x * TILE - p.x, q.y * TILE - p.y) }))
        .sort((a, b) => a.d - b.d)[0];
      let ok = false;
      if (poi && poi.d < 120 * TILE && rng.chance(0.7)) {
        const ang = Math.atan2(poi.q.y * TILE - p.y, poi.q.x * TILE - p.x), d = Math.min(50, poi.d / TILE);
        ok = bot.setGoal(Math.floor(p.x / TILE + Math.cos(ang) * d), Math.floor(p.y / TILE + Math.sin(ang) * d));
      }
      for (let k = 0; k < 30 && !ok; k++) {
        const ang = rng.next() * Math.PI * 2, d = 25 + rng.next() * 30;
        const tx = Math.floor(p.x / TILE + Math.cos(ang) * d), ty = Math.floor(p.y / TILE + Math.sin(ang) * d);
        if (!g.map.inBounds(tx, ty) || tileBlocks(g.map, tx, ty)) continue;
        if (k < 25 && g.levelAt(tx * TILE, ty * TILE) > g.ps.level + 3) continue;
        ok = bot.setGoal(tx, ty);
      }
      goalT = 45;
    }
    bot.tick(4);
    steps += 4;
    goalT -= 4 / 60;
    if (steps % (3600 * 10) === 0) {
      const eq = Object.values(g.ps.equipment).filter((x): x is Item => !!x && !!equipBase(x) && equipBase(x)!.kind !== 'lantern');
      out.push({
        min: steps / 3600, level: g.ps.level, kills: g.ps.stats.kills, silver: g.ps.silver, deaths: g.ps.stats.deaths,
        discovered: g.ps.discovered.length, gearIlvl: Math.round(eq.reduce((s, x) => s + x.ilvl, 0) / Math.max(1, eq.length)), xpKill, xpOther, picked, equipped, opened, deathNotes: deathNotes.splice(0), rare: { ...rare },
      });
    }
  }
  return out;
}

describe('career pacing', () => {
  it.skipIf(!MINUTES)(`plays ${MINUTES} game-minutes from level 1`, () => {
    const snaps = career('career-a', MINUTES);
    for (const s of snaps) console.log(`${String(s.min).padStart(4)} min | level ${String(s.level).padStart(2)} | kills ${String(s.kills).padStart(4)} | xp from kills ${s.xpKill}, other ${s.xpOther} | silver ${s.silver} | gear ilvl ${s.gearIlvl} | places ${s.discovered} | deaths ${s.deaths} | gear picked ${s.picked} equipped ${s.equipped} | containers ${s.opened} | finds ${JSON.stringify(s.rare)}`);
    console.log('deaths:', snaps.flatMap((s) => s.deathNotes).slice(0, 30).join('; '));
    expect(snaps.length).toBeGreaterThan(0);
  }, 3600000);
});
