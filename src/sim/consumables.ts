import { SIMPLE_BY_ID } from '../data/items';
import { TILE } from '../world/tilemap';
import { O } from '../world/defs';
import type { Game } from './game';
import { Item, simpleDef } from './items';
import { countItem, removeItemById, removeItemUid } from './player';
import { learnRecipe } from './crafting';
import { StatMod } from './stats';
import { spawnProjectile } from './projectiles';
import { relicOf } from './items';
import { powerOnFlask } from './powers';

/** Using consumables from the inventory or belt. Returns true if consumed. */

const FOODS: Record<string, { mods: StatMod[]; dur: number; heal: number; text: string; warm?: boolean }> = {
  snack: { mods: [], dur: 0, heal: 6, text: 'Tart and sharp.' },
  roast: { mods: [{ stat: 'life', value: 20 }, { stat: 'lifeRegen', value: 2 }], dur: 480, heal: 15, text: 'Well Fed.' },
  stew: { mods: [{ stat: 'staminaRegenPct', value: 30 }, { stat: 'stamina', value: 15 }], dur: 600, heal: 20, text: 'Well Fed.' },
  pie: { mods: [{ stat: 'res_frost', value: 15 }, { stat: 'res_storm', value: 15 }, { stat: 'life', value: 25 }], dur: 600, heal: 20, text: 'Well Fed.' },
  bread: { mods: [{ stat: 'life', value: 10 }, { stat: 'willRegen', value: 1 }], dur: 480, heal: 10, text: 'Well Fed.' },
  wine: { mods: [{ stat: 'dreadResist', value: 15 }, { stat: 'coldResist', value: 50 }, { stat: 'dmgPct', value: 5 }, { stat: 'statusResist', value: -10 }], dur: 360, heal: 5, text: 'Warm and slightly reckless.', warm: true },
};

export function useFlask(g: Game): boolean {
  const ps = g.ps, p = g.player;
  if (g.hasPlayerFx('bloodoath')) { g.notifyOnce('flaskoath', 'Your Oath of Blood forbids the flask.'); return false; }
  if (ps.flask.charges <= 0) { g.notifyOnce('flaskempty', 'Your Ember Flask is empty. Rest at a fire to refill it.'); return false; }
  if (p.hp >= p.maxHp - 0.5) return false;
  ps.flask.charges--;
  const heal = p.maxHp * ps.flask.heal * (1 + p.stats.flaskHealPct / 100);
  g.applyStatusTo(p, 'regen', null, heal / 1.4, 1.4);
  g.heal(p, heal * 0.15, true);
  g.events.emit('sound', { id: 'drink', x: p.x, y: p.y });
  g.events.emit('explosion', { x: p.x, y: p.y - 8, radius: 10, element: 'light' });
  p.action = { kind: 'interact', t: 0, dur: 0.45, dirX: 0, dirY: 0, moveMult: 0.5, lockFacing: false, hit: new Set(), data: { drink: true } };
  powerOnFlask(g, p);
  return true;
}

export function useItemById(g: Game, id: string): boolean {
  if (id === 'flask') return useFlask(g);
  if (countItem(g.ps, id) <= 0) {
    const d = SIMPLE_BY_ID[id];
    g.notifyOnce('none' + id, `You have no ${d?.name ?? id}.`);
    return false;
  }
  const it = g.ps.inventory.find((x) => x && x.base === id) ?? null;
  if (!it) return false;
  return useItem(g, it);
}

export function useItem(g: Game, it: Item): boolean {
  const def = simpleDef(it);
  const ps = g.ps, p = g.player;
  if (!def?.use) {
    const r = relicOf(it);
    if (r) return false;
    return false;
  }
  const use = def.use;
  let ok = true;
  const [kind, arg] = use.split(':');
  // Recipe scrolls differ only by their data, so they are removed by uid.
  if (kind === 'learn') {
    const id = String(it.data?.recipe ?? '');
    if (!id || !learnRecipe(g, id)) { g.notifyOnce('knownrecipe', 'You already know that recipe.'); return false; }
    removeItemUid(ps, it.uid, 1);
    g.events.emit('ui', { topic: 'inventory' });
    return true;
  }
  switch (kind) {
    case 'fuel':
      if (ps.fuel >= 99) { ok = false; g.notifyOnce('fuelfull', 'Your lantern is already full.'); break; }
      g.addFuel(34);
      g.events.emit('sound', { id: 'oil', x: p.x, y: p.y });
      break;
    case 'heal':
      if (g.hasPlayerFx('bloodoath')) { ok = false; g.notifyOnce('bloodheal', 'Your Oath of Blood forbids it.'); break; }
      g.applyStatusTo(p, 'regen', null, (p.maxHp * 0.4) / 4, 4); g.events.emit('sound', { id: 'drink' });
      break;
    case 'stamina': g.applyStatusTo(p, 'staminatonic', null, 1); p.stamina = p.maxStamina; g.events.emit('sound', { id: 'drink' }); break;
    case 'will': p.will = Math.min(p.maxWill, p.will + 60); g.events.emit('sound', { id: 'drink' }); break;
    case 'lightdraught': g.applyStatusTo(p, 'lightdraught', null, 1); ps.dread = Math.max(0, ps.dread - 30); g.events.emit('sound', { id: 'drink' }); break;
    case 'veil': g.applyStatusTo(p, 'veiled', null, 1); g.events.emit('sound', { id: 'drink' }); break;
    case 'warmth': g.applyStatusTo(p, 'warmth', null, 1); g.removeStatusFrom(p, 'cold'); g.removeStatusFrom(p, 'freezing'); g.events.emit('sound', { id: 'drink' }); break;
    case 'coolbalm': g.applyStatusTo(p, 'coolbalm', null, 1); g.removeStatusFrom(p, 'hot'); g.events.emit('sound', { id: 'drink' }); break;
    case 'antidote':
      g.removeStatusFrom(p, 'poisoned'); g.removeStatusFrom(p, 'withered'); g.applyStatusTo(p, 'antidote', null, 1);
      g.events.emit('sound', { id: 'drink' });
      break;
    case 'bomb': throwBomb(g, arg); break;
    case 'coat':
      ps.coating = { element: arg, hits: 40 };
      g.events.emit('log', { text: `Your weapon is coated in ${def.name.toLowerCase()}.`, kind: 'info' });
      g.events.emit('sound', { id: 'coat' });
      break;
    case 'campfire': {
      const tx = Math.floor(p.x / TILE), ty = Math.floor(p.y / TILE);
      const spot = g.findFreeTileNear(tx, ty + 1);
      if (!spot) { ok = false; g.notifyOnce('nocamp', 'No room to build a fire here.'); break; }
      g.map.setObj(spot[0], spot[1], O.campfire, 0);
      g.events.emit('log', { text: 'You build a campfire.', kind: 'info' });
      g.events.emit('sound', { id: 'ignite' });
      break;
    }
    case 'recall':
      if (g.hasPlayerFx('pilgrim')) { ok = false; g.notifyOnce('pilgrimrecall', 'Your Oath of the Pilgrim forbids it. Walk.'); break; }
      g.beginChannel('Reading the Hearth Scroll…', 2, () => g.recall());
      break;
    case 'insight': {
      const relic = [...Object.values(ps.equipment), ...ps.inventory].find((x) => x && x.relic && x.dormant !== undefined);
      if (!relic) { ok = false; g.notifyOnce('noinsight', 'You carry no dormant relic.'); break; }
      g.advanceRelic(relic, 0.25);
      break;
    }
    case 'food': {
      const f = FOODS[arg];
      if (!f) break;
      g.heal(p, f.heal, true);
      if (f.dur > 0) {
        p.data.wellfedMods = f.mods;
        g.removeStatusFrom(p, 'wellfed');
        g.applyStatusTo(p, 'wellfed', null, 1, f.dur);
        p.statsDirty = true;
        if (f.warm) g.applyStatusTo(p, 'warmth', null, 1, 120);
      }
      g.events.emit('log', { text: `${def.name}: ${f.text}`, kind: 'info' });
      g.events.emit('sound', { id: 'eat' });
      break;
    }
    case 'readmap':
      ok = g.onReadMap ? g.onReadMap(it) : false;
      break;
    case 'flaskshard':
      if (ps.flask.max >= 8) { ok = false; g.notifyOnce('flaskmax', 'Your flask can hold no more.'); break; }
      ps.flask.max++;
      ps.flask.charges++;
      g.events.emit('notify', { title: 'Ember Flask Strengthened', text: `Your flask now holds ${ps.flask.max} charges.`, kind: 'level' });
      break;
    case 'cinderheart':
      ps.flask.heal = Math.min(0.8, ps.flask.heal + 0.05);
      g.events.emit('notify', { title: 'Ember Flask Strengthened', text: `Each draught now restores ${Math.round(ps.flask.heal * 100)}% Life.`, kind: 'level' });
      break;
    default:
      ok = false;
  }
  if (ok) removeItemById(ps, it.base, 1);
  g.events.emit('ui', { topic: 'inventory' });
  return ok;
}

function throwBomb(g: Game, kind: string): void {
  const p = g.player;
  const dx = g.aimX - p.x, dy = g.aimY - p.y;
  const d = Math.min(150, Math.hypot(dx, dy));
  const ang = Math.atan2(dy, dx);
  const tx = p.x + Math.cos(ang) * d, ty = p.y + Math.sin(ang) * d;
  const sprite = kind === 'fire' ? 'bomb_fire' : kind === 'frost' ? 'bomb_frost' : kind === 'flash' ? 'bomb_flash' : 'bomb_oil';
  spawnProjectile(g, p, {
    x: p.x, y: p.y - 8, vx: 0, vy: 0, hit: { dmg: {}, kind: 'spell', crit: false }, sprite, lob: { sx: p.x, sy: p.y - 4, tx, ty, dur: 0.25 + d / 400 },
    burst: kind, life: 3,
  });
  g.events.emit('sound', { id: 'throw', x: p.x, y: p.y });
}
