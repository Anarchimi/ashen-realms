import { ECHO_BY_ID, ECHO_THRESHOLDS, MAX_ECHOES } from '../data/echoes';
import { SLOTS, Slot } from '../data/items';
import type { Actor } from './actor';
import type { Hit } from './combat';
import type { Game } from './game';
import { Item, equipBase, itemName, relicOf } from './items';
import { ELEMENTS } from './types';

/**
 * Resonance: equipped items remember what they were used for. Dormant relics
 * advance their trials from the player's deeds; ordinary items accumulate
 * deed counters and awaken Echoes at thresholds.
 */
export function installResonance(g: Game): void {
  const prevDeed = g.onDeed;
  g.onDeed = (kind, n) => {
    if (prevDeed) prevDeed(kind, n);
    advanceTrials(g, kind, n);
    if (kind === 'night_lit') {
      const l = g.ps.equipment.lantern;
      if (l) addDeed(g, l, 'nightlit', n, 'lantern');
    }
  };
  const prevKill = g.onKill;
  g.onKill = (a) => {
    prevKill(a);
    onPlayerKill(g, a);
  };
  const prevHurt = g.onPlayerHurt;
  g.onPlayerHurt = (dealt, hit, src) => {
    if (prevHurt) prevHurt(dealt, hit, src);
    onPlayerHurt(g, dealt, hit);
  };
}

function advanceTrials(g: Game, kind: string, n: number): void {
  for (const s of SLOTS) {
    const it = g.ps.equipment[s];
    if (!it || it.dormant === undefined) continue;
    const r = relicOf(it);
    if (!r || r.trial.deed !== kind) continue;
    const before = it.dormant;
    it.dormant = Math.min(r.trial.goal, it.dormant + n);
    if (it.dormant >= r.trial.goal) {
      g.awakenRelic(it);
      g.events.emit('ui', { topic: 'inventory' });
      continue;
    }
    // Report progress at each quarter.
    const q0 = Math.floor((before / r.trial.goal) * 4), q1 = Math.floor((it.dormant / r.trial.goal) * 4);
    if (q1 > q0) g.events.emit('log', { text: `${r.name} stirs (${q1 * 25}% of its trial).`, kind: 'loot' });
  }
}

function onPlayerKill(g: Game, victim: Actor): void {
  const eq = g.ps.equipment;
  const weapon = eq.mainhand;
  if (weapon) {
    addDeed(g, weapon, 'k_' + victim.family, 1, null);
    if (g.isDarkFor(g.player)) addDeed(g, weapon, 'k_dark', 1, null);
    if (victim.rank !== 'normal') addDeed(g, weapon, 'k_elite', 1, null);
    addDeed(g, weapon, 'kills', 1, 'weapon');
  }
  for (const s of ['amulet', 'ring1', 'ring2'] as Slot[]) {
    const it = eq[s];
    if (it) addDeed(g, it, 'kills', 1, 'jewel');
  }
}

function onPlayerHurt(g: Game, dealt: number, hit: Hit): void {
  if (dealt <= 0) return;
  let el: string = 'physical', best = 0;
  for (const e of ELEMENTS) {
    const v = hit.dmg[e] ?? 0;
    if (v > best) { best = v; el = e; }
  }
  const eq = g.ps.equipment;
  for (const s of ['head', 'chest', 'hands', 'feet', 'belt', 'offhand'] as Slot[]) {
    const it = eq[s];
    if (!it) continue;
    const b = equipBase(it);
    if (!b || (b.kind !== 'armor' && !(b.kind === 'offhand' && b.armor > 0))) continue;
    addDeed(g, it, 't_' + el, dealt, null);
    addDeed(g, it, 'taken', dealt, 'armor');
  }
}

function addDeed(g: Game, it: Item, key: string, n: number, track: keyof typeof ECHO_THRESHOLDS | null): void {
  if (it.rarity === 'relic' && it.dormant !== undefined) return;
  const d = (it.deeds ??= {});
  d[key] = (d[key] ?? 0) + n;
  if (!track) return;
  const echoes = (it.echoes ??= []);
  if (echoes.length >= MAX_ECHOES) return;
  const need = ECHO_THRESHOLDS[track][echoes.length];
  if (d[key] < need) return;
  const id = chooseEcho(it, track);
  if (!id) return;
  echoes.push(id);
  const e = ECHO_BY_ID[id];
  g.events.emit('notify', { title: `${itemName(it)} resonates`, text: `Echo of ${e.name} — ${e.text}`, kind: 'echo' });
  g.events.emit('sound', { id: 'awaken' });
  g.player.statsDirty = true;
  g.events.emit('ui', { topic: 'inventory' });
}

/** The echo an item earns reflects its dominant history. */
function chooseEcho(it: Item, track: keyof typeof ECHO_THRESHOLDS): string | null {
  const d = it.deeds ?? {};
  switch (track) {
    case 'weapon': {
      const kills = d.kills ?? 1;
      if ((d.k_elite ?? 0) / kills > 0.25) return 'w_elite';
      if ((d.k_dark ?? 0) / kills > 0.6) return 'w_dark';
      let fam = 'other', best = 0;
      for (const [k, v] of Object.entries(d)) {
        if (!k.startsWith('k_') || k === 'k_dark' || k === 'k_elite') continue;
        if (v > best) { best = v; fam = k.slice(2); }
      }
      return ECHO_BY_ID['w_' + fam] ? 'w_' + fam : 'w_other';
    }
    case 'armor': {
      let el = 'physical', best = 0;
      for (const [k, v] of Object.entries(d)) {
        if (!k.startsWith('t_')) continue;
        if (v > best) { best = v; el = k.slice(2); }
      }
      return ECHO_BY_ID['a_' + el] ? 'a_' + el : 'a_physical';
    }
    case 'lantern': return 'l_vigil';
    case 'jewel': return 'j_witness';
  }
}

/** Progress towards the next echo, for tooltips. */
export function echoProgress(it: Item): { have: number; next: number; label: string } | null {
  const b = equipBase(it);
  if (!b || it.rarity === 'relic' && it.dormant !== undefined) return null;
  const n = it.echoes?.length ?? 0;
  if (n >= MAX_ECHOES) return null;
  const d = it.deeds ?? {};
  switch (b.kind) {
    case 'weapon': return { have: d.kills ?? 0, next: ECHO_THRESHOLDS.weapon[n], label: 'kills' };
    case 'armor': return { have: Math.floor(d.taken ?? 0), next: ECHO_THRESHOLDS.armor[n], label: 'damage endured' };
    case 'offhand': return b.armor > 0 ? { have: Math.floor(d.taken ?? 0), next: ECHO_THRESHOLDS.armor[n], label: 'damage endured' } : null;
    case 'lantern': return { have: Math.floor(d.nightlit ?? 0), next: ECHO_THRESHOLDS.lantern[n], label: 'minutes of night kept' };
    case 'accessory': return { have: d.kills ?? 0, next: ECHO_THRESHOLDS.jewel[n], label: 'deaths witnessed' };
  }
}
