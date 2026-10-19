import { useEffect, useRef, useState } from 'preact/hooks';
import { BIOME_BY_ID } from '../data/biomes';
import { POI_BY_KEY } from '../data/pois';
import type { Game } from '../sim/game';
import { GROUND_BY_ID, OBJ_BY_ID } from '../world/defs';
import { MRES, PoiPlan } from '../world/macro';
import { TILE } from '../world/tilemap';
import { closePanel, gameRef } from './store';
import { Window } from './menus';

/**
 * The world map: terrain rendered from the macro plan, hidden by the fog of
 * exploration; settlements, discovered places, rumours and the compass.
 */

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const baseCache = new WeakMap<object, HTMLCanvasElement>();

/** Terrain image at macro resolution (one pixel per macro cell). */
function terrainImage(g: Game): HTMLCanvasElement {
  const m = g.world.macro;
  const hit = baseCache.get(m);
  if (hit) return hit;
  const n = m.n;
  const cv = document.createElement('canvas');
  cv.width = n;
  cv.height = n;
  const ctx = cv.getContext('2d')!;
  const img = ctx.createImageData(n, n);
  const d = img.data;
  const cols = new Map<number, [number, number, number]>();
  for (let i = 0; i < n * n; i++) {
    const x = i % n, y = (i / n) | 0;
    let c: [number, number, number];
    if (!m.land[i]) {
      const cd = Math.min(12, m.coastDist[i] ?? 12);
      const t = cd / 12;
      c = [18 + (1 - t) * 18, 30 + (1 - t) * 22, 44 + (1 - t) * 22];
    } else {
      const r = m.regions[m.region[i]];
      const b = r ? r.biome : 1;
      let base = cols.get(b);
      if (!base) { base = rgb(BIOME_BY_ID[b]?.map ?? '#404040'); cols.set(b, base); }
      // Hillshade from the elevation gradient (light from the north-west).
      const e0 = m.elev[Math.max(0, (y - 1)) * n + Math.max(0, x - 1)], e1 = m.elev[Math.min(n - 1, y + 1) * n + Math.min(n - 1, x + 1)];
      const shade = 1 + (e0 - e1) * 6 + (m.mount[i] > 0.5 ? (m.mount[i] - 0.5) * 0.5 : 0);
      const mt = Math.max(0, Math.min(1, (m.mount[i] - 0.45) * 2.2));
      c = [base[0] * (1 - mt) + 120 * mt, base[1] * (1 - mt) + 116 * mt, base[2] * (1 - mt) + 112 * mt];
      c = [c[0] * shade, c[1] * shade, c[2] * shade];
    }
    d[i * 4] = Math.max(0, Math.min(255, c[0]));
    d[i * 4 + 1] = Math.max(0, Math.min(255, c[1]));
    d[i * 4 + 2] = Math.max(0, Math.min(255, c[2]));
    d[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  // Region borders, faintly.
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  for (let y = 1; y < n; y++) for (let x = 1; x < n; x++) {
    const i = y * n + x;
    if (!m.land[i]) continue;
    if (m.region[i] !== m.region[i - 1] || m.region[i] !== m.region[i - n]) ctx.fillRect(x, y, 1, 1);
  }
  baseCache.set(m, cv);
  return cv;
}

/** Fog mask: opaque where unexplored, soft at the edges. */
function fogImage(g: Game): HTMLCanvasElement {
  const n = g.world.macro.n;
  const cv = document.createElement('canvas');
  cv.width = n;
  cv.height = n;
  const ctx = cv.getContext('2d')!;
  const img = ctx.createImageData(n, n);
  const d = img.data;
  const ex = g.explored;
  for (let i = 0; i < n * n; i++) {
    let a = 255;
    if (ex[i]) a = 0;
    else {
      // Soften next to explored cells.
      const x = i % n, y = (i / n) | 0;
      let near = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx >= 0 && yy >= 0 && xx < n && yy < n && ex[yy * n + xx]) near++;
      }
      a = near ? 150 : 250;
    }
    d[i * 4] = 13; d[i * 4 + 1] = 10; d[i * 4 + 2] = 14; d[i * 4 + 3] = a;
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}

function poiGlyph(ctx: CanvasRenderingContext2D, kind: string, x: number, y: number, s: number, faded: boolean, lit: boolean): void {
  const def = POI_BY_KEY[kind];
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = faded ? 0.55 : 1;
  ctx.lineWidth = 1;
  const outline = '#0a0608';
  if (kind === 'beacon') {
    ctx.fillStyle = lit ? '#ffd060' : '#6a6050';
    ctx.beginPath(); ctx.moveTo(0, -s); ctx.lineTo(s * 0.6, s * 0.4); ctx.lineTo(-s * 0.6, s * 0.4); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = outline; ctx.stroke();
  } else if (def?.dungeon) {
    ctx.fillStyle = '#c8a06a';
    ctx.beginPath(); ctx.arc(0, 0, s * 0.75, Math.PI, 0); ctx.lineTo(s * 0.75, s * 0.6); ctx.lineTo(-s * 0.75, s * 0.6); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = outline; ctx.stroke();
    ctx.fillStyle = '#1a1014'; ctx.fillRect(-s * 0.3, -s * 0.2, s * 0.6, s * 0.8);
  } else if (kind === 'shrine' || kind === 'oathstone' || kind === 'standing_stones') {
    ctx.fillStyle = kind === 'oathstone' ? '#e8d090' : '#d8c8a8';
    ctx.fillRect(-s * 0.25, -s * 0.8, s * 0.5, s * 1.4);
    ctx.strokeStyle = outline; ctx.strokeRect(-s * 0.25, -s * 0.8, s * 0.5, s * 1.4);
  } else if (kind === 'bandit_camp' || kind === 'camp_abandoned') {
    ctx.fillStyle = kind === 'bandit_camp' ? '#c06a4a' : '#a08a70';
    ctx.beginPath(); ctx.moveTo(0, -s * 0.8); ctx.lineTo(s * 0.8, s * 0.6); ctx.lineTo(-s * 0.8, s * 0.6); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = outline; ctx.stroke();
  } else if (kind === 'lair' || kind === 'rift') {
    ctx.fillStyle = kind === 'rift' ? '#b050e0' : '#c05040';
    ctx.beginPath(); ctx.arc(0, 0, s * 0.6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = outline; ctx.stroke();
  } else {
    ctx.fillStyle = '#d8c090';
    ctx.beginPath(); ctx.moveTo(0, -s * 0.7); ctx.lineTo(s * 0.6, 0); ctx.lineTo(0, s * 0.7); ctx.lineTo(-s * 0.6, 0); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = outline; ctx.stroke();
  }
  ctx.restore();
}

interface View { cx: number; cy: number; zoom: number }

/** Underground: the current floor as far as it has been explored. */
function DungeonMap({ g }: { g: Game }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const W = 820, H = 560;
  useEffect(() => {
    const cv = ref.current!;
    const ctx = cv.getContext('2d')!;
    const map = g.map;
    const seen = g.dungeonSeen;
    const s = Math.max(2, Math.floor(Math.min(W / map.w, H / map.h)));
    const ox = Math.floor((W - map.w * s) / 2), oy = Math.floor((H - map.h * s) / 2);
    ctx.fillStyle = '#0a080a';
    ctx.fillRect(0, 0, W, H);
    for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) {
      const i = y * map.w + x;
      if (!seen?.[i]) continue;
      ctx.fillStyle = map.wall[i] ? '#3a3236' : GROUND_BY_ID[map.ground[i]].map;
      ctx.fillRect(ox + x * s, oy + y * s, s, s);
      if (!map.wall[i]) {
        // Faint grid on floors.
        ctx.fillStyle = 'rgba(0,0,0,0.18)';
        ctx.fillRect(ox + x * s, oy + y * s + s - 1, s, 1);
      }
    }
    // Things worth knowing about on explored tiles.
    for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) {
      const i = y * map.w + x;
      const o = map.obj[i];
      if (!o || !seen?.[i]) continue;
      const key = OBJ_BY_ID[o].key;
      const st = map.objState.get(i);
      const cx = ox + x * s + s / 2, cy = oy + y * s + s / 2;
      let col: string | null = null, r = s * 0.45;
      if (key === 'exit') col = '#e8e8f0';
      else if (key === 'stairsdown') col = '#8080ff';
      else if (key === 'gate' || key === 'sealdoor') { col = st === 1 ? '#6a6050' : '#ffd060'; r = s * 0.55; }
      else if (key === 'chest' || key === 'ironchest' || key === 'auricchest' || key === 'sack') col = st === 1 ? '#5a4a38' : '#e0a050';
      else if (key === 'brazier') col = st === 1 ? '#ff8a30' : '#80786c';
      else if (key === 'lever') col = st === 1 ? '#6a6050' : '#c8c0a0';
      else if (key === 'note') col = '#d8d0b8';
      else if (key === 'heartpyre') { col = '#fff0c0'; r = s * 1.2; }
      if (!col) continue;
      ctx.fillStyle = col;
      ctx.strokeStyle = '#000';
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(1.5, r), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    const p = g.player;
    ctx.save();
    ctx.translate(ox + (p.x / TILE) * s, oy + (p.y / TILE) * s);
    ctx.rotate(p.facing + Math.PI / 2);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#000';
    ctx.beginPath();
    ctx.moveTo(0, -7); ctx.lineTo(5, 5); ctx.lineTo(0, 2); ctx.lineTo(-5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }, []);
  return (
    <>
      <canvas ref={ref} width={W} height={H} class="world-map" style={{ cursor: 'default' }} />
      <div class="row map-legend small">
        <span style={{ color: '#e8e8f0' }}>● Stairs up</span>
        <span style={{ color: '#8080ff' }}>● Stairs down</span>
        <span style={{ color: '#ffd060' }}>● Sealed way</span>
        <span style={{ color: '#e0a050' }}>● Container</span>
        <span style={{ color: '#ff8a30' }}>● Brazier</span>
        <span style={{ color: '#d8d0b8' }}>● Writing</span>
        <div class="spacer" />
        <span class="muted">Only what you have seen is drawn.</span>
      </div>
    </>
  );
}

export function MapPanel() {
  const g = gameRef.game!;
  if (g.inDungeon) {
    return (
      <>
        <div class="overlay-dim" onClick={closePanel} />
        <Window title={g.dungeonName ?? 'Underground'} width={854}>
          <div class="body"><DungeonMap g={g} /></div>
        </Window>
      </>
    );
  }
  return <WorldMap />;
}

function WorldMap() {
  const g = gameRef.game!;
  const ref = useRef<HTMLCanvasElement>(null);
  const m = g.world.macro;
  const W = 820, H = 560;
  const [view, setView] = useState<View>(() => ({ cx: g.player.x / TILE, cy: g.player.y / TILE, zoom: Math.max(0.9, Math.min(4, 360 / (m.size / MRES) * 2)) }));
  const [hover, setHover] = useState<{ x: number; y: number; text: string } | null>(null);
  const [showAll, setShowAll] = useState(false);
  const fog = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<{ x: number; y: number; cx: number; cy: number; moved: boolean } | null>(null);
  // Zoom is in screen pixels per macro cell.
  const toScreen = (tx: number, ty: number, v: View) => [W / 2 + (tx - v.cx) / MRES * v.zoom, H / 2 + (ty - v.cy) / MRES * v.zoom];
  const toTile = (sx: number, sy: number, v: View) => [v.cx + (sx - W / 2) / v.zoom * MRES, v.cy + (sy - H / 2) / v.zoom * MRES];

  useEffect(() => { fog.current = fogImage(g); }, []);

  const known = (cellX: number, cellY: number) => {
    const n = m.n;
    const x = Math.floor(cellX), y = Math.floor(cellY);
    return x >= 0 && y >= 0 && x < n && y < n && g.explored[y * n + x] === 1;
  };

  useEffect(() => {
    const cv = ref.current!;
    const ctx = cv.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#0d0a0e';
    ctx.fillRect(0, 0, W, H);
    const terr = terrainImage(g);
    const n = m.n;
    const [ox, oy] = toScreen(0, 0, view);
    ctx.drawImage(terr, ox, oy, n * view.zoom, n * view.zoom);
    // Rivers and roads (in tile coordinates).
    const poly = (pts: number[], color: string, w: number) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = w;
      ctx.beginPath();
      for (let i = 0; i < pts.length; i += 2) {
        const [sx, sy] = toScreen(pts[i], pts[i + 1], view);
        if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
      }
      ctx.stroke();
    };
    for (const r of m.rivers) poly(r.pts, 'rgba(60,96,120,0.9)', Math.max(1, view.zoom * 0.35));
    ctx.setLineDash([Math.max(2, view.zoom), Math.max(2, view.zoom)]);
    for (const r of m.roads) poly(r.pts, 'rgba(150,120,80,0.75)', Math.max(1, view.zoom * 0.25));
    ctx.setLineDash([]);
    if (fog.current && !showAll) ctx.drawImage(fog.current, ox, oy, n * view.zoom, n * view.zoom);
    // Region names for explored regions.
    ctx.textAlign = 'center';
    ctx.font = `${Math.max(10, Math.min(16, view.zoom * 4))}px Palatino Linotype, Georgia, serif`;
    for (const r of m.regions) {
      if (!showAll && !known(r.cx / MRES, r.cy / MRES)) continue;
      if (!m.land[Math.floor(r.cy / MRES) * n + Math.floor(r.cx / MRES)]) continue;
      const [sx, sy] = toScreen(r.cx, r.cy, view);
      if (sx < -80 || sy < -20 || sx > W + 80 || sy > H + 20) continue;
      ctx.fillStyle = 'rgba(0,0,0,0.7)';
      ctx.fillText(r.name, sx + 1, sy + 1);
      ctx.fillStyle = g.beacons.has(r.id) ? 'rgba(255,220,150,0.9)' : 'rgba(230,215,190,0.75)';
      ctx.fillText(r.name, sx, sy);
    }
    // Settlements.
    ctx.font = '12px Palatino Linotype, Georgia, serif';
    for (const s of m.settlements) {
      const vis = showAll || known(s.x / MRES, s.y / MRES) || g.ps.flags['knownS_' + s.id];
      if (!vis) continue;
      const [sx, sy] = toScreen(s.x, s.y, view);
      const sz = s.kind === 'town' ? 6 : 4.5;
      ctx.fillStyle = '#ffb050';
      ctx.strokeStyle = '#0a0608';
      ctx.fillRect(sx - sz / 2, sy - sz / 2, sz, sz);
      ctx.strokeRect(sx - sz / 2, sy - sz / 2, sz, sz);
      ctx.fillStyle = 'rgba(0,0,0,0.75)';
      ctx.fillText(s.name, sx + 1, sy - 6);
      ctx.fillStyle = '#ffe0b0';
      ctx.fillText(s.name, sx, sy - 7);
    }
    // Points of interest.
    const gs = Math.max(4, Math.min(8, view.zoom * 2));
    for (const p of m.pois) {
      const st = g.poiStates.get(p.id);
      const disc = st?.discovered;
      const rumor = !disc && !!g.ps.flags['rumor_' + p.id];
      if (!showAll && !disc && !rumor) continue;
      if (!POI_BY_KEY[p.kind]?.mapped && !disc) continue;
      const [sx, sy] = toScreen(p.x, p.y, view);
      if (sx < -10 || sy < -10 || sx > W + 10 || sy > H + 10) continue;
      if (rumor && !showAll) {
        ctx.fillStyle = '#e8d080';
        ctx.font = 'bold 13px Georgia, serif';
        ctx.fillText('?', sx, sy + 4);
        continue;
      }
      poiGlyph(ctx, p.kind, sx, sy, gs, !!st?.completed, p.kind === 'beacon' && g.beacons.has(p.regionId));
    }
    // Rest point, remnant, waypoint, compass target.
    const rp = g.ps.restPoint;
    if (rp.mapId === 'overworld') {
      const [sx, sy] = toScreen(rp.x / TILE, rp.y / TILE, view);
      ctx.fillStyle = '#ff8a30';
      ctx.beginPath(); ctx.arc(sx, sy, 3, 0, Math.PI * 2); ctx.fill();
    }
    const rem = g.ps.remnant;
    if (rem && rem.mapId === 'overworld') {
      const [sx, sy] = toScreen(rem.x / TILE, rem.y / TILE, view);
      ctx.strokeStyle = '#ffb060'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(sx, sy, 5, 0, Math.PI * 2); ctx.stroke();
    }
    const wp = waypoint(g);
    if (wp) {
      const [sx, sy] = toScreen(wp.x, wp.y, view);
      ctx.strokeStyle = '#80d0ff'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(sx - 5, sy - 5); ctx.lineTo(sx + 5, sy + 5); ctx.moveTo(sx + 5, sy - 5); ctx.lineTo(sx - 5, sy + 5); ctx.stroke();
    }
    // Treasure-map crosses and fallen embers.
    for (const m of g.inDungeon ? [] : g.worldMarks?.() ?? []) {
      const [sx, sy] = toScreen(m.x / TILE, m.y / TILE, view);
      if (m.kind === 'treasure') {
        ctx.strokeStyle = '#d03020'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(sx - 5, sy - 5); ctx.lineTo(sx + 5, sy + 5); ctx.moveTo(sx + 5, sy - 5); ctx.lineTo(sx - 5, sy + 5); ctx.stroke();
      } else if (m.kind === 'named') {
        // A skull where a named foe was last seen.
        ctx.fillStyle = '#e8e0d0'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(sx, sy - 1, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillRect(sx - 3, sy + 2, 6, 3); ctx.strokeRect(sx - 3, sy + 2, 6, 3);
        ctx.fillStyle = '#000';
        ctx.fillRect(sx - 3, sy - 2, 2, 2); ctx.fillRect(sx + 1, sy - 2, 2, 2);
        ctx.save();
        ctx.font = '10px serif'; ctx.fillStyle = '#e8e0d0'; ctx.textAlign = 'center';
        ctx.fillText(m.label.replace(' (last seen)', ''), sx, sy - 9);
        ctx.restore();
      } else {
        ctx.fillStyle = '#ffb050'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(sx, sy, 4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    }
    const q = g.compassTarget?.();
    if (q) {
      const [sx, sy] = toScreen(q.x / TILE, q.y / TILE, view);
      ctx.fillStyle = '#ffd040'; ctx.strokeStyle = '#000';
      ctx.beginPath(); ctx.moveTo(sx, sy - 7); ctx.lineTo(sx + 5, sy); ctx.lineTo(sx, sy + 7); ctx.lineTo(sx - 5, sy); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    // Player.
    if (!g.inDungeon) {
      const [px, py] = toScreen(g.player.x / TILE, g.player.y / TILE, view);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(g.player.facing + Math.PI / 2);
      ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#000';
      ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(5, 5); ctx.lineTo(0, 2); ctx.lineTo(-5, 5); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
  }, [view, showAll]);

  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const r = ref.current!.getBoundingClientRect();
    const sx = e.clientX - r.left, sy = e.clientY - r.top;
    const [tx, ty] = toTile(sx, sy, view);
    const zoom = Math.max(0.6, Math.min(16, view.zoom * (e.deltaY < 0 ? 1.25 : 0.8)));
    // Keep the point under the cursor fixed.
    const cx = tx - (sx - W / 2) / zoom * MRES, cy = ty - (sy - H / 2) / zoom * MRES;
    setView({ cx, cy, zoom });
  };
  const onDown = (e: MouseEvent) => {
    dragRef.current = { x: e.clientX, y: e.clientY, cx: view.cx, cy: view.cy, moved: false };
  };
  const onMove = (e: MouseEvent) => {
    const d = dragRef.current;
    const r = ref.current!.getBoundingClientRect();
    if (d && (e.buttons & 1)) {
      const dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
      setView((v) => ({ ...v, cx: d.cx - dx / v.zoom * MRES, cy: d.cy - dy / v.zoom * MRES }));
      return;
    }
    const sx = e.clientX - r.left, sy = e.clientY - r.top;
    const [tx, ty] = toTile(sx, sy, view);
    setHover({ x: sx, y: sy, text: describeAt(g, tx, ty, showAll) });
  };
  const onUp = (e: MouseEvent) => {
    const d = dragRef.current;
    dragRef.current = null;
    if (d && !d.moved && e.button === 0) {
      const r = ref.current!.getBoundingClientRect();
      const [tx, ty] = toTile(e.clientX - r.left, e.clientY - r.top, view);
      const wp = waypoint(g);
      if (wp && Math.hypot(wp.x - tx, wp.y - ty) < 6 * MRES / Math.max(1, view.zoom / 2)) delete g.ps.flags.waypoint;
      else g.ps.flags.waypoint = `${Math.round(tx)},${Math.round(ty)}`;
      setView({ ...view });
    }
  };
  const debug = new URLSearchParams(location.search).has('debug');
  return (
    <>
      <div class="overlay-dim" onClick={closePanel} />
      <Window title={g.inDungeon ? `Map — ${g.dungeonName ?? 'Underground'} (overworld shown)` : 'Map of the Realms'} width={W + 34}>
        <div class="body" style={{ position: 'relative' }}>
          <canvas ref={ref} width={W} height={H} class="world-map" onWheel={onWheel} onMouseDown={onDown} onMouseMove={onMove} onMouseUp={onUp} onMouseLeave={() => { setHover(null); dragRef.current = null; }} onContextMenu={(e) => e.preventDefault()} />
          {hover && hover.text && <div class="map-hover" style={{ left: `${hover.x + 16}px`, top: `${hover.y + 10}px` }}>{hover.text}</div>}
          <div class="row map-legend small">
            <span><i class="lg set" /> Settlement</span>
            <span><i class="lg dun" /> Dungeon</span>
            <span><i class="lg bea" /> Beacon</span>
            <span><i class="lg rest" /> Rest point</span>
            <span style={{ color: '#ffd040' }}>◆ Quest</span>
            <span style={{ color: '#80d0ff' }}>✕ Waypoint</span>
            <span style={{ color: '#e8d080' }}>? Rumour</span>
            <span style={{ color: '#d03020' }}>✕ Marked cache</span>
            <span style={{ color: '#ffb050' }}>● Fallen ember</span>
            <span style={{ color: '#e8e0d0' }}>☠ Named foe</span>
            <div class="spacer" />
            <span class="muted">Scroll to zoom · drag to pan · click to set a waypoint</span>
            <button class="btn small" onClick={() => setView({ cx: g.player.x / TILE, cy: g.player.y / TILE, zoom: view.zoom })}>Centre</button>
            {debug && <button class="btn small" onClick={() => setShowAll(!showAll)}>{showAll ? 'Fog' : 'Reveal'}</button>}
          </div>
        </div>
      </Window>
    </>
  );
}

export function waypoint(g: Game): { x: number; y: number } | null {
  const w = g.ps.flags.waypoint;
  if (typeof w !== 'string') return null;
  const [x, y] = w.split(',').map(Number);
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

function describeAt(g: Game, tx: number, ty: number, all: boolean): string {
  const m = g.world.macro;
  const cx = Math.floor(tx / MRES), cy = Math.floor(ty / MRES);
  if (cx < 0 || cy < 0 || cx >= m.n || cy >= m.n) return '';
  const i = cy * m.n + cx;
  if (!all && !g.explored[i]) {
    const p = nearestPoi(g, tx, ty, (q) => !!g.ps.flags['rumor_' + q.id]);
    return p ? `Rumoured: ${p.name}` : 'Unexplored';
  }
  const s = m.settlements.find((q) => Math.hypot(q.x - tx, q.y - ty) < 8);
  if (s) return `${s.name} — ${s.kind}`;
  const p = nearestPoi(g, tx, ty, (q) => all || !!g.poiStates.get(q.id)?.discovered);
  if (p) {
    const st = g.poiStates.get(p.id);
    return `${p.name} — ${POI_BY_KEY[p.kind]?.label ?? p.kind}${st?.completed ? ' (cleared)' : ''} · Lv ${p.level}`;
  }
  if (!m.land[i]) return 'Water';
  const r = m.regions[m.region[i]];
  return r ? `${r.name} — ${BIOME_BY_ID[r.biome].name} · Danger ${r.danger}${g.beacons.has(r.id) ? ' · beacon lit' : ''}` : '';
}

function nearestPoi(g: Game, tx: number, ty: number, ok: (p: PoiPlan) => boolean): PoiPlan | null {
  let best: PoiPlan | null = null, bd = 7;
  for (const p of g.world.macro.pois) {
    if (!ok(p)) continue;
    const d = Math.hypot(p.x - tx, p.y - ty);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}
