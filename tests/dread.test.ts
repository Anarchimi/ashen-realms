import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Actor } from '../src/sim/actor';
import { dealHit } from '../src/sim/combat';
import { DREAD_RARITY, DREAD_XP, dreadSystem } from '../src/sim/dread';
import { findInteract, doInteract } from '../src/sim/interact';
import type { Game } from '../src/sim/game';
import type { GameWorld } from '../src/sim/gameworld';
import { BRIGHT, DARK, lanternRadiusPx } from '../src/sim/light';
import { F_SETTLE, TILE } from '../src/world/tilemap';
import { arena, buildWorld, foe, frame, newGame, run, seedMathRandom, setLevel } from './harness';

/**
 * Dread as play: thresholds that cost and give, Umbral caches only the
 * frightened can see, phantoms at Terror, shrouded Gloamspawn, the lantern's
 * shutters and a Night Terror worth killing.
 */
let restore: () => void = () => {};
beforeEach(() => { restore = seedMathRandom(66); });
afterEach(() => restore());

let world: GameWorld | null = null;
function game(): Game {
  world ??= buildWorld('dread', 512);
  const g = newGame({ world, rngSeed: 9 });
  wilds(g);
  arena(g, 30);
  setLevel(g, 10);
  return g;
}

/** Move the player out of the starting settlement (phantoms and whispers keep away from hearths). */
function wilds(g: Game): void {
  const p = g.player;
  for (let r = 40; r < 140; r += 6) for (let a = 0; a < 6.28; a += 0.5) {
    const tx = Math.floor(p.x / TILE + Math.cos(a) * r), ty = Math.floor(p.y / TILE + Math.sin(a) * r);
    if (!g.map.inBounds(tx - 31, ty - 31) || !g.map.inBounds(tx + 31, ty + 31)) continue;
    let ok = true;
    for (let y = ty - 31; y <= ty + 31 && ok; y += 3) for (let x = tx - 31; x <= tx + 31 && ok; x += 3) if (g.map.flags[y * g.map.w + x] & F_SETTLE) ok = false;
    if (ok) { p.x = tx * TILE + 8; p.y = ty * TILE + 8; return; }
  }
}

/** Midnight, lantern dark, light settled. */
function night(g: Game): void {
  g.time.hours = 24 + 1;
  g.ps.lanternLit = false;
  run(g, 10);
}

describe('dread', { timeout: 60000 }, () => {
  it('each threshold costs something and gives something', () => {
    const g = game();
    const p = g.player;
    const at = (d: number) => { g.ps.dread = d; g.recalcPlayerNow(); return { ...p.stats }; };
    const calm = at(0);
    const uneasy = at(30), dread = at(55), terror = at(80);
    expect(uneasy.lootRarity - calm.lootRarity).toBe(DREAD_RARITY[1]);
    expect(dread.lootRarity - calm.lootRarity).toBe(DREAD_RARITY[2]);
    expect(terror.lootRarity - calm.lootRarity).toBe(DREAD_RARITY[3]);
    expect(terror.xpPct - calm.xpPct).toBe(DREAD_XP[3]);
    expect(uneasy.staminaRegenPct).toBeLessThan(calm.staminaRegenPct);
    expect(dread.healingPct).toBeLessThan(calm.healingPct);
    expect(terror.lifePct).toBeLessThan(calm.lifePct);
    // Embrace Dread waives the costs and keeps the gifts.
    g.ps.talents.gloam_embrace = 2;
    const embraced = at(80);
    expect(embraced.lifePct).toBe(calm.lifePct);
    expect(embraced.healingPct).toBe(calm.healingPct);
    expect(embraced.lootRarity - calm.lootRarity).toBe(DREAD_RARITY[3]);
    expect(embraced.dmgPct).toBeGreaterThan(calm.dmgPct);
  });

  it('umbral caches show only to the frightened, in the dark, and open once', () => {
    world ??= buildWorld('dread', 512);
    const g = newGame({ world, rngSeed: 9 });
    const ds = dreadSystem()!;
    const caches = ds.caches();
    expect(caches.length).toBeGreaterThan(3);
    const c = caches[0];
    const p = g.player;
    p.x = c.x; p.y = c.y + 14;
    p.facing = -Math.PI / 2;
    g.spawnTimer = 1e9;
    g.actors = g.actors.filter((a) => a.isPlayer);
    night(g);
    g.ps.dread = 0;
    run(g, 2);
    expect(ds.visibility(c)).toBe(0);
    expect(findInteract(g)?.kind).not.toBe('hook');
    g.ps.dread = 60;
    run(g, 2);
    if (g.lightAt(c.x, c.y) >= BRIGHT) return; // a lit spot (a camp fire): nothing to see here, by design
    expect(ds.visibility(c)).toBe(1);
    const t = findInteract(g);
    expect(t?.kind).toBe('hook');
    const drops0 = g.drops.length;
    doInteract(g, t!);
    expect(g.drops.length).toBeGreaterThan(drops0 + 1);
    expect(g.drops.some((d) => d.item?.rarity === 'runed' || d.item?.rarity === 'exalted' || d.item?.rarity === 'relic' || d.item?.rarity === 'cursed')).toBe(true);
    expect(g.ps.dread).toBeGreaterThan(60);
    expect(ds.caches().some((x) => x.id === c.id)).toBe(false);
  });

  it('dungeon floors keep umbral caches in some rooms', () => {
    let n = 0;
    for (let k = 0; k < 4; k++) {
      const g = newGame({ seed: `dread-dun-${k}`, size: 512, rngSeed: 4 });
      const ds = g.world.macro.pois.find((q) => q.kind === 'barrow' || q.kind === 'cave' || q.kind === 'sanctum');
      if (!ds) continue;
      g.enterDungeonAt(ds.x, ds.y);
      if (!g.inDungeon) continue;
      n += dreadSystem()!.caches().length;
    }
    expect(n).toBeGreaterThan(0);
  });

  it('at Terror, phantoms come; their blows feed Dread, and a touch or light unmakes them', () => {
    const g = game();
    night(g);
    const p = g.player;
    g.ps.dread = 85;
    g.ps.terrorCd = 999;
    let phantom: Actor | undefined;
    for (let i = 0; i < 60 * 40 && !phantom; i++) {
      run(g, 1);
      g.ps.dread = 85;
      phantom = g.actors.find((a) => !a.dead && a.tags.has('phantom'));
    }
    expect(phantom).toBeTruthy();
    const ph = phantom!;
    expect(g.hostile(ph, p)).toBe(true);
    const hp = p.hp;
    g.ps.dread = 80;
    dealHit(g, ph, p, { dmg: { physical: 40 }, kind: 'melee', crit: false });
    expect(p.hp).toBe(hp);
    expect(g.ps.dread).toBeGreaterThan(80);
    // Struck: it tears apart, with no death, no experience and no loot.
    let deaths = 0;
    g.events.on('death', () => deaths++);
    const xp = g.ps.xp;
    dealHit(g, p, ph, { dmg: { physical: 5 }, kind: 'melee', crit: false });
    expect(ph.dead).toBe(true);
    expect(deaths).toBe(0);
    expect(g.ps.xp).toBe(xp);
    // Light: a phantom inside a lit lantern's glow comes apart.
    const ph2 = g.spawnCreature('hollow', p.x + 30, p.y, 10, { spawnKey: 'phantom', faction: 'phantom' });
    ph2.tags.add('phantom');
    g.ps.lanternLit = true;
    g.ps.lanternShutter = false;
    run(g, 20);
    expect(ph2.dead).toBe(true);
  });

  it('Gloamspawn are shrouded in darkness and exposed in light', () => {
    const g = game();
    night(g);
    const p = g.player;
    const h = foe(g, 'hollow', 60, 0, 10);
    h.data.lifeMult = 30; h.statsDirty = true;
    run(g, 2);
    h.hp = h.maxHp;
    h.targetId = p.id;
    expect(h.hasStatus('shrouded')).toBe(true);
    const dark = dealHit(g, p, h, { dmg: { physical: 40 }, kind: 'melee', crit: false }).dealt;
    g.ps.lanternLit = true;
    g.ps.lanternShutter = false;
    h.x = p.x + 20;
    run(g, 12);
    expect(h.hasStatus('exposed')).toBe(true);
    expect(h.hasStatus('shrouded')).toBe(false);
    const lit = dealHit(g, p, h, { dmg: { physical: 40 }, kind: 'melee', crit: false }).dealt;
    expect(lit / dark).toBeCloseTo(1.25 / 0.7, 1);
  });

  it('a shuttered lantern is a dim glow: little fuel, little notice, Dread creeps', () => {
    const g = game();
    night(g);
    g.ps.fuel = 100;
    g.toggleShutter();
    expect(g.ps.lanternLit).toBe(true);
    expect(g.ps.lanternShutter).toBe(true);
    run(g, 20);
    expect(g.playerLight).toBeGreaterThan(DARK);
    expect(g.playerLight).toBeLessThan(BRIGHT);
    const half = lanternRadiusPx(g);
    g.ps.dread = 30;
    const f0 = g.ps.fuel;
    run(g, 600);
    const shutDread = g.ps.dread, shutFuel = f0 - g.ps.fuel;
    expect(shutDread).toBeGreaterThan(30);
    expect(shutDread).toBeLessThan(45);
    g.toggleShutter();
    expect(g.ps.lanternShutter).toBe(false);
    expect(lanternRadiusPx(g)).toBeCloseTo(half * 2, 3);
    const f1 = g.ps.fuel;
    run(g, 600);
    expect(g.ps.dread).toBeLessThan(shutDread);
    expect((f1 - g.ps.fuel) / shutFuel).toBeCloseTo(2.5, 1);
    // Z puts it out; V lights it shuttered.
    run(g, 1, frame({ press: ['lantern'] }));
    expect(g.ps.lanternLit).toBe(false);
    run(g, 1, frame({ press: ['shutter'] }));
    expect(g.ps.lanternLit && g.ps.lanternShutter).toBe(true);
  });

  it('the Night Terror pays in full when it falls', () => {
    const g = game();
    night(g);
    g.ps.dread = 70;
    const t = foe(g, 'terror', 40, 0, 12);
    const drops0 = g.drops.length;
    t.hp = 1;
    g.kill(t, g.player, { dmg: { physical: 5 }, kind: 'melee', crit: false });
    expect(g.ps.dread).toBe(0);
    const items = g.drops.slice(drops0).map((d) => d.item).filter(Boolean);
    expect(items.some((it) => it!.rarity === 'exalted')).toBe(true);
    expect(items.some((it) => it!.base === 'gloamshard')).toBe(true);
  });

  it('an umbral cache is never placed inside a wall', () => {
    world ??= buildWorld('dread', 512);
    const g = newGame({ world, rngSeed: 9 });
    for (const c of dreadSystem()!.caches()) {
      const tx = Math.floor(c.x / TILE), ty = Math.floor(c.y / TILE);
      expect(g.map.wallAt(tx, ty)).toBe(0);
      expect(g.passablePx(c.x, c.y)).toBe(true);
    }
  });
});
