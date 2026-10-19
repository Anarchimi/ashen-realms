import { RNG, hash2, hashString } from '../core/rng';
import { B, BIOME_BY_ID } from '../data/biomes';
import { EPITAPHS, INSPECT_TEXT, LORE, LORE_BY_ID, LoreEntry, SIGNPOST_FLAVOUR } from '../data/lore';
import { POI_BY_KEY } from '../data/pois';
import { OBJ_BY_ID } from '../world/defs';
import { personName } from '../world/names';
import { TILE } from '../world/tilemap';
import type { Game } from './game';

/**
 * Reading the world: signposts, gravestones, monuments, bookshelves, notes
 * and lecterns. Every entry read is kept in the journal.
 */
export interface TextAction {
  label: string;
  run: () => void;
  disabled?: boolean;
}

export function showText(g: Game, title: string, text: string, style: 'note' | 'book' | 'stone' | 'plain' = 'plain', actions?: TextAction[]): void {
  g.events.emit('openUI', { kind: 'text', data: { title, text, style, actions } });
}

export function installLore(g: Game): void {
  g.onRead = (tx, ty, kind) => readObject(g, tx, ty, kind);
  g.onLoreNote = (x, y) => searchRemains(g, x, y);
}

/** Record an entry as read; returns true the first time. */
export function learnLore(g: Game, e: LoreEntry): boolean {
  if (g.ps.loreRead.includes(e.id)) return false;
  g.ps.loreRead.push(e.id);
  g.grantXp(e.kind === 'book' ? 15 : 10, g.player.x, g.player.y - 20);
  g.events.emit('log', { text: `Added to your journal: ${e.title}`, kind: 'lore' });
  g.recordDeed('lore', 1);
  if (g.onLoreLearned) g.onLoreLearned(e.id);
  return true;
}

export function openLore(g: Game, e: LoreEntry): void {
  learnLore(g, e);
  showText(g, e.title, e.text, e.kind === 'book' ? 'book' : e.kind === 'inscription' ? 'stone' : 'note');
  g.events.emit('sound', { id: 'open' });
}

function tileRng(g: Game, tx: number, ty: number, salt: string): RNG {
  return new RNG(hash2(tx, ty, g.world.macro.seedNum ^ hashString(salt + g.mapId)));
}

function biomeTheme(g: Game, x: number, y: number): string | null {
  const reg = g.inDungeon ? null : g.regionAt(x, y);
  if (!reg) return null;
  switch (reg.biome) {
    case B.Frostmarch: return 'frost';
    case B.Cinderreach: return 'cinder';
    case B.Fen: return 'fen';
    case B.Coast: return 'coast';
    case B.Thornwild: return 'thornkin';
    case B.Gloamreach: return 'gloam';
    case B.Barrens: return 'aurelian';
    default: return null;
  }
}

function poiTheme(kind: string): string {
  switch (kind) {
    case 'wreck': return 'caravan';
    case 'lost_village': return 'fallen';
    case 'battlefield': return 'battle';
    case 'ruins': case 'colossus': case 'standing_stones': return 'aurelian';
    case 'bandit_camp': case 'hideout': return 'ashrunners';
    case 'sanctum': return 'choir';
    case 'pale_tomb': return 'pale';
    case 'barrow': case 'graveyard': return 'barrow';
    case 'mine': return 'mine';
    case 'cave': return 'cave';
    case 'hermit': return 'hermit';
    case 'shrine': return 'shrine';
    case 'rift': return 'gloam';
    case 'frost_vault': return 'frost';
    case 'sunken_temple': return 'fen';
    case 'shipwreck': return 'coast';
    default: return 'any';
  }
}

/** Pick an entry for a theme, preferring ones not yet read. Deterministic per call site. */
export function pickLore(g: Game, themes: string[], rng: RNG, kinds?: string[]): LoreEntry | null {
  const pool = LORE.filter((e) => !e.unique && e.themes.some((t) => themes.includes(t)) && (!kinds || kinds.includes(e.kind)));
  if (!pool.length) return null;
  const unread = pool.filter((e) => !g.ps.loreRead.includes(e.id));
  return rng.pick(unread.length ? unread : pool);
}

/** Lore marker near a tile in the overworld index (for theme/explicit id). */
function markerNear(g: Game, tx: number, ty: number): { lore?: string; theme?: string; poiKind?: string } | null {
  if (g.inDungeon) return null;
  for (const info of g.world.index.pois) {
    if (tx < info.x0 - 2 || tx > info.x1 + 2 || ty < info.y0 - 2 || ty > info.y1 + 2) continue;
    for (const m of info.markers) {
      if (m.type !== 'lore' || Math.abs(m.x - tx) > 1 || Math.abs(m.y - ty) > 1) continue;
      const d = (m.data ?? {}) as Record<string, unknown>;
      return { lore: d.lore as string | undefined, theme: d.theme as string | undefined, poiKind: g.world.macro.pois[info.id].kind };
    }
  }
  return null;
}

function readObject(g: Game, tx: number, ty: number, kind: string): void {
  const i = ty * g.map.w + tx;
  const def = OBJ_BY_ID[g.map.obj[i]];
  switch (kind) {
    case 'signpost': return readSignpost(g, tx, ty);
    case 'read_grave': return readGrave(g, tx, ty);
    case 'inspect': return inspect(g, tx, ty, def?.key ?? '');
    case 'altar': return altar(g, tx, ty);
    case 'bookshelf': return bookshelf(g, tx, ty);
    case 'lore': return readNote(g, tx, ty, def?.key ?? 'note');
  }
}

function readNote(g: Game, tx: number, ty: number, key: string): void {
  const flag = `note_${g.mapId}_${tx}_${ty}`;
  const known = g.ps.flags[flag];
  let e: LoreEntry | null = typeof known === 'string' ? LORE_BY_ID[known] ?? null : null;
  if (!e) {
    const rng = tileRng(g, tx, ty, 'note');
    const custom = g.loreForTile ? g.loreForTile(tx, ty) : null;
    if (custom) e = LORE_BY_ID[custom] ?? null;
    if (!e) {
      const m = markerNear(g, tx, ty);
      if (m?.lore) e = LORE_BY_ID[m.lore] ?? null;
      if (!e) {
        const themes = [m?.theme ?? (m?.poiKind ? poiTheme(m.poiKind) : 'any')];
        const bt = biomeTheme(g, tx * TILE, ty * TILE);
        if (bt) themes.push(bt);
        if (key === 'lectern') e = pickLore(g, [...themes, 'library', 'any'], rng, ['book']);
        else if (key === 'telescope') e = pickLore(g, ['aurelian', 'library'], rng);
        else e = pickLore(g, themes, rng, ['note', 'letter', 'inscription', 'journal']) ?? pickLore(g, ['any'], rng);
      }
    }
    if (!e) return;
    g.ps.flags[flag] = e.id;
  }
  openLore(g, e);
}

function readSignpost(g: Game, tx: number, ty: number): void {
  const m = g.world.macro;
  const dirName = (dx: number, dy: number) => {
    const a = Math.atan2(dy, dx);
    const names = ['East', 'South-east', 'South', 'South-west', 'West', 'North-west', 'North', 'North-east'];
    const arrows = ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'];
    const k = ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
    return { name: names[k], arrow: arrows[k] };
  };
  const leagues = (d: number) => {
    const l = d / 48;
    return l < 0.75 ? 'close by' : `${Math.max(1, Math.round(l))} league${Math.round(l) === 1 ? '' : 's'}`;
  };
  const lines: string[] = [];
  const near = m.settlements
    .map((s) => ({ s, d: Math.hypot(s.x - tx, s.y - ty) }))
    .filter((x) => x.d > 6)
    .sort((a, b) => a.d - b.d)
    .slice(0, 3);
  for (const { s, d } of near) {
    const dn = dirName(s.x - tx, s.y - ty);
    lines.push(`${dn.arrow}  ${dn.name} — ${s.name} (${s.kind}), ${leagues(d)}`);
    g.ps.flags['knownS_' + s.id] = true;
  }
  // One landmark: the nearest major place not yet discovered.
  const land = m.pois
    .filter((p) => !p.hidden && POI_BY_KEY[p.kind]?.major && !g.poiStates.get(p.id)?.discovered)
    .map((p) => ({ p, d: Math.hypot(p.x - tx, p.y - ty) }))
    .filter((x) => x.d < 200)
    .sort((a, b) => a.d - b.d)[0];
  if (land) {
    const dn = dirName(land.p.x - tx, land.p.y - ty);
    lines.push(`${dn.arrow}  ${dn.name} — ${land.p.name}, ${leagues(land.d)}`);
    g.ps.flags['rumor_' + land.p.id] = true;
  }
  const rng = tileRng(g, tx, ty, 'sign');
  const reg = g.regionAt(tx * TILE, ty * TILE);
  showText(g, reg ? `Signpost — ${reg.name}` : 'Signpost', `${lines.join('\n')}\n\n${rng.pick(SIGNPOST_FLAVOUR)}`, 'plain');
  if (!g.ps.flags['sign_' + tx + '_' + ty]) {
    g.ps.flags['sign_' + tx + '_' + ty] = true;
    g.events.emit('log', { text: 'The places on the signpost are now marked on your map.', kind: 'info' });
  }
}

function readGrave(g: Game, tx: number, ty: number): void {
  const rng = tileRng(g, tx, ty, 'grave');
  const reg = g.regionAt(tx * TILE, ty * TILE);
  const culture = reg?.biome === B.Thornwild ? 'thorn' : reg?.biome === B.Barrens ? 'auric' : 'common';
  const name = personName(rng, culture);
  const born = rng.int(380, 590);
  const died = Math.min(598, born + rng.int(1, 70));
  const ep = rng.pick(EPITAPHS).replace('{n}', name.split(' ')[0]);
  const text = culture === 'auric'
    ? `Here was laid ${name}, citizen of the Dominion,\nin the ${rng.int(40, 200)}th year of the Light.\n\nThe rest of the inscription has been worn away by six centuries of ash.`
    : `${name}\nH.S. ${born} – ${died}\n\n"${ep}"`;
  showText(g, 'Gravestone', text, 'stone');
}

function inspect(g: Game, tx: number, ty: number, key: string): void {
  const rng = tileRng(g, tx, ty, 'inspect');
  const texts = INSPECT_TEXT[key] ?? [`A ${OBJ_BY_ID[g.map.obj[ty * g.map.w + tx]]?.name.toLowerCase() ?? 'thing'} of uncertain purpose.`];
  const t = rng.pick(texts);
  const flag = `insp_${g.mapId}_${tx}_${ty}`;
  if (!g.ps.flags[flag] && (key === 'obelisk' || key === 'statue')) {
    g.ps.flags[flag] = true;
    g.grantXp(8 + g.levelAt(tx * TILE, ty * TILE) * 2, tx * TILE + 8, ty * TILE);
    if (key === 'obelisk') g.recordDeed('secrets', 1);
  }
  showText(g, OBJ_BY_ID[g.map.obj[ty * g.map.w + tx]]?.name ?? 'Monument', t, 'stone');
}

function altar(g: Game, tx: number, ty: number): void {
  const reg = g.inDungeon ? null : g.regionAt(tx * TILE, ty * TILE);
  const choir = g.inDungeon ? hash2(tx, ty, 3) % 2 === 0 : reg?.biome === B.Gloamreach || reg?.biome === B.Fen && hash2(tx, ty, 5) % 3 === 0;
  if (choir) {
    showText(g, 'Black Altar', INSPECT_TEXT.altar[1] + '\n\nThe Choir pays well for those who sing here. You decline, for now.', 'stone');
    return;
  }
  const flag = `altar_${g.mapId}_${tx}_${ty}`;
  const today = g.time.day;
  const offered = g.ps.flags[flag] === today;
  showText(g, 'Altar of Solenne', INSPECT_TEXT.altar[0] + (offered ? '\n\nYou have already left an offering today.' : '\n\nA small offering might buy a blessing for the road.'), 'stone', [
    {
      label: 'Leave an offering (10 silver)',
      disabled: offered || g.ps.silver < 10,
      run: () => {
        if (g.ps.silver < 10 || g.ps.flags[flag] === today) return;
        g.ps.silver -= 10;
        g.ps.flags[flag] = today;
        g.applyStatusTo(g.player, 'blessed', g.player);
        g.ps.dread = Math.max(0, g.ps.dread - 20);
        g.events.emit('sound', { id: 'shrine' });
        g.events.emit('log', { text: 'The bowl takes your coins. You feel watched over.', kind: 'info' });
        g.ps.rep.hearthward = (g.ps.rep.hearthward ?? 0) + 1;
      },
    },
  ]);
}

function bookshelf(g: Game, tx: number, ty: number): void {
  const flag = `shelf_${g.mapId}_${tx}_${ty}`;
  const known = g.ps.flags[flag];
  let e = typeof known === 'string' ? LORE_BY_ID[known] : null;
  if (!e) {
    const rng = tileRng(g, tx, ty, 'shelf');
    const bt = biomeTheme(g, tx * TILE, ty * TILE);
    e = pickLore(g, bt ? [bt, 'library'] : ['library'], rng, ['book']);
    if (!e) { showText(g, 'Bookshelf', 'Mildewed ledgers and nothing worth reading.', 'plain'); return; }
    g.ps.flags[flag] = e.id;
  }
  openLore(g, e);
  if (g.onBookRead) g.onBookRead(e.id);
}

function searchRemains(g: Game, x: number, y: number): void {
  const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
  const rng = tileRng(g, tx, ty, 'remains');
  if (!rng.chance(0.3)) return;
  const bt = biomeTheme(g, x, y);
  const e = pickLore(g, bt ? ['any', bt] : ['any'], rng, ['note', 'letter', 'journal']);
  if (!e) return;
  g.events.emit('log', { text: 'Among the remains you find something written.', kind: 'lore' });
  g.schedule(0.2, () => openLore(g, e));
}

export function biomeName(id: number): string {
  return BIOME_BY_ID[id]?.name ?? '';
}
