import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AFFIXES } from '../src/data/affixes';
import { OATHS } from '../src/data/oaths';
import { TALENTS } from '../src/data/paths';
import { BOSSES } from '../src/data/bosses';
import { CREATURE_BY_ID, ELITE_LEADERS, FACTION_GROUPS, SPAWN_TABLES } from '../src/data/creatures';
import { DUNGEON_THEMES } from '../src/data/dungeons';
import { ECHOES } from '../src/data/echoes';
import { BASE_BY_ID, SIMPLE_BY_ID } from '../src/data/items';
import { LORE } from '../src/data/lore';
import { ROLES, SHOP_STOCK } from '../src/data/npcs';
import { RECIPES, TEMPER_MATERIAL } from '../src/data/recipes';
import { RELICS } from '../src/data/relics';
import { O } from '../src/world/defs';

const item = (id: string) => !!SIMPLE_BY_ID[id] || !!BASE_BY_ID[id];

describe('content integrity', () => {
  it('recipes use real items', () => {
    for (const r of RECIPES) {
      expect(SIMPLE_BY_ID[r.out], `${r.id} output ${r.out}`).toBeTruthy();
      for (const [id] of r.inputs) expect(item(id), `${r.id} input ${id}`).toBe(true);
    }
    for (const mats of Object.values(TEMPER_MATERIAL)) for (const id of mats) expect(SIMPLE_BY_ID[id], `temper ${id}`).toBeTruthy();
  });

  it('shops stock real items', () => {
    for (const [k, s] of Object.entries(SHOP_STOCK)) for (const [id] of s.simple) expect(SIMPLE_BY_ID[id], `${k} sells ${id}`).toBeTruthy();
    for (const r of Object.values(ROLES)) expect(r.greet.length, `${r.id} greetings`).toBeGreaterThan(0);
  });

  it('spawn tables, elites and bosses name real creatures', () => {
    const groups = [...Object.values(SPAWN_TABLES).flatMap((t) => [...t.day, ...t.night]), ...Object.values(FACTION_GROUPS).flat()];
    for (const t of Object.values(DUNGEON_THEMES)) groups.push(...t.groups);
    for (const gr of groups) for (const [id] of gr.members) expect(CREATURE_BY_ID[id], `creature ${id}`).toBeTruthy();
    for (const ids of Object.values(ELITE_LEADERS)) for (const id of ids) expect(CREATURE_BY_ID[id], `leader ${id}`).toBeTruthy();
    for (const t of Object.values(DUNGEON_THEMES)) for (const id of t.elites) expect(CREATURE_BY_ID[id], `${t.kind} elite ${id}`).toBeTruthy();
    for (const [k, b] of Object.entries(BOSSES)) {
      expect(CREATURE_BY_ID[b.creature], `${k} boss`).toBeTruthy();
      for (const ph of b.phases) for (const [id] of ph.summon ?? []) expect(CREATURE_BY_ID[id], `${k} summons ${id}`).toBeTruthy();
    }
    for (const c of Object.values(CREATURE_BY_ID)) {
      for (const a of c.attacks) if (a.summon) expect(CREATURE_BY_ID[a.summon.creature], `${c.id} summons ${a.summon.creature}`).toBeTruthy();
      for (const d of c.drops ?? []) expect(item(d.id), `${c.id} drops ${d.id}`).toBe(true);
    }
  });

  it('dungeon themes use real objects', () => {
    for (const t of Object.values(DUNGEON_THEMES)) {
      for (const [k] of [...t.decor, ...t.wallDecor]) expect(O[k], `${t.kind} decor ${k}`).toBeDefined();
      expect(O[t.light.key], `${t.kind} light`).toBeDefined();
      expect(O[t.chest], `${t.kind} chest`).toBeDefined();
      for (const k of t.traps) expect(O[k], `${t.kind} trap ${k}`).toBeDefined();
      for (const k of t.ores ?? []) expect(O[k], `${t.kind} ore ${k}`).toBeDefined();
      expect(t.floorNames.length, `${t.kind} floor names`).toBeGreaterThanOrEqual(t.floors);
    }
  });

  it('lore ids are unique and story entries exist', () => {
    const ids = LORE.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ['vey_journal_1', 'vey_journal_2', 'vey_journal_3', 'vey_journal_4', 'vey_reliq_tides', 'vey_reliq_rime', 'vey_reliq_embers']) {
      expect(ids.includes(id), id).toBe(true);
    }
  });

  it('every named behaviour (affix effects, relic powers, talent and oath effects) is implemented', () => {
    // An effect id that no simulation code mentions is a power that silently does nothing.
    const dir = join(__dirname, '..', 'src', 'sim');
    const code = readdirSync(dir).filter((f) => f.endsWith('.ts')).map((f) => readFileSync(join(dir, f), 'utf8')).join('\n');
    const has = (id: string) => code.includes(`'${id}'`);
    const missing: string[] = [];
    for (const a of AFFIXES) if (a.effect && !has(a.effect)) missing.push('affix ' + a.effect);
    for (const r of RELICS) if (!has(r.power)) missing.push('relic ' + r.power);
    // Talents may be implemented by their effect id or by their own id (conditional mods).
    for (const t of TALENTS) if (t.fx && !has(t.fx) && !has(t.id)) missing.push('talent ' + t.id);
    // An oath whose whole boon is stat mods needs no behaviour code.
    for (const o of OATHS) if (!has(o.fx) && !has(o.id) && !o.mods.length) missing.push('oath ' + o.id);
    expect(missing).toEqual([]);
  });

  it('relics and echoes are well-formed', () => {
    for (const r of RELICS) expect(BASE_BY_ID[r.base], `${r.id} base`).toBeTruthy();
    const echoIds = ECHOES.map((e) => e.id);
    expect(new Set(echoIds).size).toBe(echoIds.length);
  });
});
