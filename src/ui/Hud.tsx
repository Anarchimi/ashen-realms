import { useEffect, useRef, useState } from 'preact/hooks';
import { STATUS_BY_ID } from '../data/statuses';
import { SIMPLE_BY_ID } from '../data/items';
import { BIOME_BY_ID } from '../data/biomes';
import { ActionName, input } from '../input/input';
import { GROUND_BY_ID, WALL_BY_ID, OBJ_BY_ID } from '../world/defs';
import { TILE } from '../world/tilemap';
import { MOON_PHASES } from '../sim/time';
import { countItem, xpToNext } from '../sim/player';
import { DREAD_TIER_INFO, dreadTier } from '../sim/dread';
import { createSimple } from '../sim/items';
import type { Actor } from '../sim/actor';
import { TutorialView, tutorialSystem } from '../sim/tutorial';
import { channel, frame, gameRef, interactHint, logLines, openPanel, pushLog, toasts, tutorialHint } from './store';
import { settings } from './settings';
import { ItemIcon } from './icons';
import { abilityIconUrl, ABILITY_BY_ID } from './abilityicons';
import { abilityCost } from '../sim/abilities';

function Bar({ cls, v, max, label, big, ward }: { cls: string; v: number; max: number; label?: string; big?: boolean; ward?: number }) {
  const pct = Math.max(0, Math.min(100, (v / Math.max(1, max)) * 100));
  return (
    <div class={`bar ${cls}${big ? ' big' : ''}`}>
      <div class="ghost" style={{ width: `${pct}%` }} />
      <div class="fill" style={{ width: `${pct}%` }} />
      {ward ? <div class="ward" style={{ width: `${Math.min(100, (ward / Math.max(1, max)) * 100)}%` }} /> : null}
      {label && <div class="label">{label}</div>}
    </div>
  );
}

function Statuses() {
  const g = gameRef.game!;
  const p = g.player;
  return (
    <div class="statuses">
      {p.statuses.filter((s) => s.id !== 'exposed').map((s) => {
        const d = STATUS_BY_ID[s.id];
        if (!d) return null;
        const frac = Math.min(1, s.time / Math.max(0.1, d.duration));
        return (
          <div class="status-icon" title={`${d.name}: ${d.desc}`} style={{ background: d.color, borderColor: d.kind === 'buff' ? '#2a3a20' : '#3a1a1a' }}>
            {d.name.slice(0, 2)}
            {s.stacks > 1 && <span class="stk">{s.stacks}</span>}
            <div class="tm" style={{ width: `${frac * 100}%` }} />
          </div>
        );
      })}
      {g.ps.coating && <div class="status-icon" title={`Weapon coated: ${g.ps.coating.hits} hits left`} style={{ background: '#c8a050' }}>Ct<span class="stk">{g.ps.coating.hits}</span></div>}
    </div>
  );
}

function Vitals() {
  const g = gameRef.game!;
  const p = g.player;
  const ps = g.ps;
  return (
    <div class="hud-bottom-left">
      <Statuses />
      <Bar cls="life" big v={p.hp} max={p.maxHp} ward={p.data.ward > 0 ? p.data.ward : 0} label={`${Math.ceil(p.hp)} / ${p.maxHp}${p.data.ward >= 1 ? ` (+${Math.floor(p.data.ward)})` : ''}`} />
      <Bar cls="stam" v={p.stamina} max={p.maxStamina} />
      <Bar cls="will" v={p.will} max={p.maxWill} label={p.maxWill > 0 ? `${Math.floor(p.will)}` : undefined} />
      <Bar cls="xp" v={ps.xp} max={xpToNext(ps.level)} />
      <div class="small muted" style={{ marginTop: '3px', textShadow: '0 1px 2px #000' }}>
        Level {ps.level} {ps.attrPoints + ps.talentPoints > 0 && <span style={{ color: 'var(--gold2)' }}>· {ps.attrPoints > 0 ? `${ps.attrPoints} attribute` : ''}{ps.attrPoints > 0 && ps.talentPoints > 0 ? ', ' : ''}{ps.talentPoints > 0 ? `${ps.talentPoints} talent` : ''} point{ps.attrPoints + ps.talentPoints > 1 ? 's' : ''} [C/K]</span>}
      </div>
    </div>
  );
}

/** Whether the player currently has the resource an ability costs (mirrors castAbility). */
function abilityAffordable(p: Actor, def: { resource?: string; cost: number }, cost: number): boolean {
  if (def.resource === 'stamina') return p.stamina >= Math.min(cost, 6);
  if (def.resource === 'life') return p.hp > p.maxHp * (cost / 100) + 1;
  return p.will >= cost;
}

function ActionBars() {
  const g = gameRef.game!;
  const ps = g.ps;
  const p = g.player;
  const fuel = ps.fuel;
  const lit = ps.lanternLit;
  return (
    <div class="hud-bottom-center">
      <div class="slotbar">
        {ps.abilitySlots.map((id, k) => {
          const keyName = input.bindingLabel(('ab' + (k + 1)) as 'ab1');
          const def = id ? ABILITY_BY_ID[id] : null;
          const cd = id ? p.cooldown(id) : 0;
          const max = def ? def.cooldown : 1;
          const cost = def ? Math.round(abilityCost(g, def)) : 0;
          return (
            <div class={`slot${id ? '' : ' empty'}`} title={def ? `${def.name} — ${def.desc}` : 'Empty ability slot (assign in Paths, K)'}>
              <span class="key">{keyName}</span>
              {def && <img src={abilityIconUrl(def.id)} width={40} height={40} style={{ imageRendering: 'pixelated' }} />}
              {cd > 0 && <div class="cd" style={{ height: `${Math.min(100, (cd / max) * 100)}%` }} />}
              {def && def.cost > 0 && <span class="cnt" style={{ color: abilityAffordable(p, def, cost) ? (def.resource === 'stamina' ? '#e8d27a' : def.resource === 'life' ? '#e89090' : '#a8c0ff') : '#e07070' }}>{def.resource === 'life' ? `${cost}%` : cost}</span>}
            </div>
          );
        })}
      </div>
      <div class="lantern-gauge" title={`Lantern [${input.bindingLabel('lantern')}] · Shutter [${input.bindingLabel('shutter')}]: a dim glow that burns little and draws little notice, but does not calm Dread · Flare [${input.bindingLabel('flare')}]`}>
        <div class="glow" style={{
          background: lit ? `radial-gradient(circle, rgba(255,190,90,${(0.35 + fuel / 220) * (ps.lanternShutter ? 0.45 : 1)}), rgba(255,120,40,0.08) 70%)` : 'radial-gradient(circle, rgba(80,70,60,0.25), transparent 70%)',
          boxShadow: lit ? `0 0 ${(8 + fuel / 6) * (ps.lanternShutter ? 0.4 : 1)}px rgba(255,150,60,0.6)` : 'none',
        }} />
        <div class="txt">{Math.ceil(fuel)}</div>
        <div class="sub">{ps.snuffed > 0 ? 'snuffed' : lit ? (ps.lanternShutter ? 'shuttered' : 'lit') : 'dark'}{ps.flareCd > 0 ? ` · ${Math.ceil(ps.flareCd)}s` : ''}</div>
      </div>
      <div class="slotbar">
        {ps.belt.map((id, k) => {
          const keyName = input.bindingLabel(('belt' + (k + 1)) as 'belt1');
          if (id === 'flask') {
            return (
              <div class="slot flask" title="Ember Flask — restores Life. Refills when you rest.">
                <span class="key">{keyName}</span>
                <FlaskIcon charges={ps.flask.charges} max={g.flaskMax()} />
                <span class="cnt">{ps.flask.charges}/{g.flaskMax()}</span>
              </div>
            );
          }
          const n = id ? countItem(ps, id) : 0;
          const proto = id ? createSimple(id, 1) : null;
          return (
            <div class={`slot${!id || n === 0 ? ' empty' : ''}`} title={id ? `${SIMPLE_BY_ID[id]?.name}: ${SIMPLE_BY_ID[id]?.desc}` : 'Empty belt slot (assign from the inventory)'}>
              <span class="key">{keyName}</span>
              {proto && <ItemIcon item={proto} size={36} />}
              {id && <span class="cnt">{n}</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function FlaskIcon({ charges, max }: { charges: number; max: number }) {
  const f = max > 0 ? charges / max : 0;
  return (
    <svg width="34" height="34" viewBox="0 0 34 34">
      <rect x="14" y="3" width="6" height="5" fill="#6a4a2a" />
      <path d="M12 8 h10 v5 l5 7 a10 10 0 0 1 -20 0 l5 -7 z" fill="#2a2228" stroke="#8a7060" stroke-width="1" />
      <clipPath id="fl"><path d="M12 8 h10 v5 l5 7 a10 10 0 0 1 -20 0 l5 -7 z" /></clipPath>
      <rect x="0" y={30 - 22 * f} width="34" height={22 * f} fill="#ff7a28" clip-path="url(#fl)" opacity="0.9" />
      <rect x="0" y={30 - 22 * f} width="34" height="2" fill="#ffd080" clip-path="url(#fl)" />
    </svg>
  );
}

function DreadEye() {
  const g = gameRef.game!;
  const d = g.ps.dread;
  const open = Math.min(1, d / 100);
  const col = d >= 75 ? '#e060ff' : d >= 50 ? '#b050e0' : d >= 25 ? '#8a50a8' : '#5a4a60';
  const lbl = d >= 100 ? 'CONSUMED' : d >= 75 ? 'Terror' : d >= 50 ? 'Dread' : d >= 25 ? 'Uneasy' : 'Calm';
  const h = 4 + open * 18;
  const info = DREAD_TIER_INFO[dreadTier(d)];
  const title = `Dread ${Math.floor(d)}/100 — ${info.name}. Rises in darkness at night and underground; light, fire and rest calm it.${info.cost ? `\nCosts: ${info.cost}` : ''}${info.gift ? `\nGives: ${info.gift}` : ''}${d >= 75 ? '\nAt 100 the Gloam sends something for you. Kill it, and the dark pays.' : ''}`;
  return (
    <div class="dread-eye" title={title}>
      <svg viewBox="0 0 64 64">
        <ellipse cx="32" cy="30" rx="26" ry={h} fill="#0a060c" stroke={col} stroke-width="2" />
        <circle cx="32" cy="30" r={Math.min(h, 4 + open * 8)} fill={col} opacity={0.4 + open * 0.6} />
        <circle cx="32" cy="30" r={Math.min(h * 0.5, 2 + open * 3)} fill="#000" />
      </svg>
      <div class="lbl">{lbl}</div>
    </div>
  );
}

function Clock() {
  const g = gameRef.game!;
  const reg = g.currentRegion();
  const weather = g.weather.kind;
  const wname: Record<string, string> = { clear: 'Clear', overcast: 'Overcast', fog: 'Fog', rain: 'Rain', storm: 'Thunderstorm', snow: 'Snow', blizzard: 'Blizzard', ashfall: 'Ashfall', emberstorm: 'Ember Storm', gloammist: 'Gloam Mist' };
  return (
    <div class="clock">
      <b>{g.time.clock}</b> · Day {g.time.day}<br />
      {g.time.phaseName}{g.time.isNight ? ` · ${MOON_PHASES[g.time.moonPhase]}` : ''}<br />
      {g.inDungeon ? 'Underground' : `${wname[weather] ?? weather}`}
      {reg && <><br /><span style={{ color: '#a89878' }}>{reg.name}</span> <span style={{ color: '#8a6a5a' }}>{'◆'.repeat(reg.danger)}</span></>}
      {(g.player.data.cold ?? 0) > 30 && <><br /><span style={{ color: '#9fd0ff' }}>Cold {Math.floor(g.player.data.cold)}%</span></>}
      {(g.player.data.heat ?? 0) > 30 && <><br /><span style={{ color: '#ffb070' }}>Heat {Math.floor(g.player.data.heat)}%</span></>}
    </div>
  );
}

function Minimap() {
  const ref = useRef<HTMLCanvasElement>(null);
  const g = gameRef.game!;
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext('2d')!;
    const S = 90;
    const img = ctx.createImageData(S, S);
    const buf = new Uint32Array(img.data.buffer);
    const colorCache: number[] = [];
    const toPacked = (hexs: string) => {
      const n = parseInt(hexs.slice(1), 16);
      return (255 << 24 | (n & 255) << 16 | ((n >> 8) & 255) << 8 | (n >> 16)) >>> 0;
    };
    let raf = 0, last = 0;
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      if (now - last < 250) return;
      last = now;
      const gm = gameRef.game;
      if (!gm) return;
      const map = gm.map;
      const p = gm.player;
      const ptx = Math.floor(p.x / TILE), pty = Math.floor(p.y / TILE);
      const x0 = ptx - S / 2, y0 = pty - S / 2;
      const dungeon = gm.inDungeon;
      for (let y = 0; y < S; y++) {
        for (let x = 0; x < S; x++) {
          const tx = x0 + x, ty = y0 + y;
          let c = 0xff0a080a;
          if (map.inBounds(tx, ty)) {
            const i = ty * map.w + tx;
            if (dungeon && !(gm.dungeonSeen?.[i])) { buf[y * S + x] = 0xff060406; continue; }
            const w = map.wall[i];
            if (w) c = colorCache[1000 + w] ?? (colorCache[1000 + w] = toPacked(WALL_BY_ID[w].map || '#2a2628'));
            else {
              const gid = map.ground[i];
              c = colorCache[gid] ?? (colorCache[gid] = toPacked(GROUND_BY_ID[gid].map));
              const o = map.obj[i];
              if (o && OBJ_BY_ID[o].kind === 'tree') c = (((c & 0xfefefe) >>> 1) | 0xff000000) >>> 0;
            }
          }
          buf[y * S + x] = c;
        }
      }
      ctx.putImageData(img, 0, 0);
      // Markers.
      const sx = (wx: number) => (wx / TILE - x0), sy = (wy: number) => (wy / TILE - y0);
      if (!dungeon) {
        for (const poi of gm.world.macro.pois) {
          const st = gm.poiStates.get(poi.id);
          if (!st?.discovered) continue;
          const px = poi.x - x0, py = poi.y - y0;
          if (px < 0 || py < 0 || px >= S || py >= S) continue;
          ctx.fillStyle = st.completed ? '#8a8070' : poi.kind === 'beacon' ? '#ffd070' : '#e8c070';
          ctx.fillRect(px - 1, py - 1, 3, 3);
        }
        for (const s of gm.world.macro.settlements) {
          const px = s.x - x0, py = s.y - y0;
          if (px < -4 || py < -4 || px >= S + 4 || py >= S + 4) continue;
          ctx.fillStyle = '#ffb050';
          ctx.fillRect(px - 2, py - 2, 4, 4);
        }
      }
      for (const a of gm.actors) {
        if (a.dead || a.isPlayer || a.hidden) continue;
        // Underground, only show what stands on explored ground.
        if (dungeon && !gm.dungeonSeen?.[Math.floor(a.y / TILE) * map.w + Math.floor(a.x / TILE)]) continue;
        const ax = sx(a.x), ay = sy(a.y);
        if (ax < 0 || ay < 0 || ax >= S || ay >= S) continue;
        ctx.fillStyle = gm.hostile(p, a) ? (a.rank !== 'normal' ? '#ff9040' : '#e04040') : a.npc ? '#e0d080' : '#a0a0a0';
        ctx.fillRect(Math.floor(ax), Math.floor(ay), 1, 1);
      }
      // Player arrow.
      ctx.save();
      ctx.translate(S / 2, S / 2);
      ctx.rotate(p.facing + Math.PI / 2);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(0, -3); ctx.lineTo(2, 2); ctx.lineTo(-2, 2);
      ctx.fill();
      ctx.restore();
      // Treasure crosses and fallen embers, pinned to the minimap's edge when far.
      if (!dungeon) for (const m of gm.worldMarks?.() ?? []) {
        const dx = m.x / TILE - ptx, dy = m.y / TILE - pty;
        const d = Math.hypot(dx, dy);
        const r = Math.min(d, S / 2 - 3);
        const ex = Math.round(S / 2 + (dx / (d || 1)) * r), ey = Math.round(S / 2 + (dy / (d || 1)) * r);
        ctx.fillStyle = m.kind === 'treasure' ? '#d03020' : m.kind === 'named' ? '#e0e0e0' : '#ffb050';
        if (m.kind === 'treasure') { ctx.fillRect(ex - 2, ey - 2, 1, 1); ctx.fillRect(ex + 1, ey - 2, 1, 1); ctx.fillRect(ex - 1, ey - 1, 2, 2); ctx.fillRect(ex - 2, ey + 1, 1, 1); ctx.fillRect(ex + 1, ey + 1, 1, 1); }
        else if (m.kind === 'named') { ctx.fillRect(ex - 1, ey - 2, 3, 3); ctx.fillStyle = '#000'; ctx.fillRect(ex - 1, ey - 1, 1, 1); ctx.fillRect(ex + 1, ey - 1, 1, 1); ctx.fillStyle = '#e0e0e0'; ctx.fillRect(ex, ey + 1, 1, 1); }
        else ctx.fillRect(ex - 1, ey - 1, 3, 3);
      }
      // Quest compass marker.
      const q = gm.compassTarget?.();
      if (q) {
        const dx = q.x / TILE - ptx, dy = q.y / TILE - pty;
        const d = Math.hypot(dx, dy);
        const r = Math.min(d, S / 2 - 3);
        const ex = S / 2 + (dx / (d || 1)) * r, ey = S / 2 + (dy / (d || 1)) * r;
        ctx.fillStyle = '#ffd040';
        ctx.fillRect(Math.round(ex) - 2, Math.round(ey) - 2, 4, 4);
        ctx.fillStyle = '#000';
        ctx.fillRect(Math.round(ex) - 1, Math.round(ey) - 1, 2, 2);
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);
  const reg = g.currentRegion();
  return (
    <div class="hud-top-right">
      <canvas ref={ref} width={90} height={90} class="minimap" />
      <div class="minimap-label">{g.inDungeon ? (g.dungeonName ?? 'Underground') : reg ? `${reg.name} · ${BIOME_BY_ID[reg.biome].name}` : ''}</div>
      <Objective />
    </div>
  );
}

/** A distance in paces (tiles), or in leagues (48 paces) when far. */
function paces(d: number): string {
  if (d < 150) return `${Math.max(1, Math.round(d))} paces`;
  const l = Math.round(d / 48);
  return `${l} league${l === 1 ? '' : 's'}`;
}

/**
 * The tracked objective under the minimap: the quest, its current step, which
 * way and how far, and a warning when it leads somewhere far above your level.
 * Clicking it opens the journal.
 */
function Objective() {
  const g = gameRef.game!;
  // The arrow's last angle: kept continuous so it never spins the long way round.
  const last = useRef(0);
  const o = g.objective?.() ?? null;
  if (!o) return null;
  const p = g.player;
  let where = null;
  if (o.target) {
    const dx = o.target.x - p.x, dy = o.target.y - p.y;
    const d = Math.hypot(dx, dy) / TILE;
    let deg = (Math.atan2(dy, dx) * 180) / Math.PI;
    deg += Math.round((last.current - deg) / 360) * 360;
    last.current = deg;
    where = d < 2.5 ? <div class="od">Here</div> : (
      <div class="od">
        <svg width="12" height="12" viewBox="0 0 12 12" style={{ transform: `rotate(${deg}deg)` }}><path d="M1 3.5 L7 3.5 L7 1 L11.5 6 L7 11 L7 8.5 L1 8.5 Z" fill="currentColor" /></svg>
        {paces(d)}
      </div>
    );
  }
  const over = o.level !== null ? o.level - g.ps.level : 0;
  return (
    <div class="objective" title={`${o.title}: open the journal (${input.bindingLabel('journal')})`} onClick={() => openPanel('journal')}>
      <div class={`ot qk-${o.kind}`}>{o.kind === 'main' ? '◆' : o.kind === 'contract' ? '✦' : '◇'} {o.title}</div>
      <div class="os" key={o.text}>{o.text}</div>
      {where}
      {over >= 3 && (
        <div class={`odanger${over >= 5 ? ' deadly' : ''}`} title={`What waits there is about level ${o.level}; you are level ${g.ps.level}.`}>
          {over >= 5 ? 'Deadly' : 'Dangerous'} for you · level {o.level}
        </div>
      )}
    </div>
  );
}

/** A key or mouse button by the name used in lesson texts. */
function keyLabel(name: string): string {
  if (name === 'lmb') return 'Left mouse';
  if (name === 'rmb') return 'Right mouse';
  return name in input.bindings ? input.bindingLabel(name as ActionName) : name;
}

/** Lesson text with {action} names drawn as the player's keys. */
function KeyText({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\{[a-z0-9]+\})/i).map((part) => {
        const m = /^\{([a-z0-9]+)\}$/i.exec(part);
        return m ? <span class="kc">{keyLabel(m[1])}</span> : part;
      })}
    </>
  );
}

/**
 * The tutorial's lesson card (top left). It does not pause the game: a
 * lesson leaves when you do what it asks, with a tick, and the next follows.
 */
function TutorialCard() {
  const v = tutorialHint.value;
  const [shown, setShown] = useState<TutorialView | null>(v);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (v) { setShown(v); setLeaving(false); return; }
    if (!shown) return;
    setLeaving(true);
    const t = setTimeout(() => { setShown(null); setLeaving(false); }, 900);
    return () => clearTimeout(t);
  }, [v?.id, v?.text]);
  if (!shown) return null;
  const close = () => { tutorialSystem()?.dismiss(); setShown(null); setLeaving(false); };
  // Off is not done: with tips on again, the lesson that was up comes back.
  const off = () => {
    settings.set('tutorialHints', false);
    setShown(null);
    setLeaving(false);
    pushLog('Tutorial tips are off. You can turn them on again in Settings.', 'info');
  };
  return (
    <div class={`tut${leaving ? ' done' : ''}`} key={shown.id}>
      <div class="tut-h">
        <span class="tut-mark">{leaving ? '✓' : '✦'}</span>
        <span>{shown.title}</span>
        {!leaving && <span class="tut-x" title="Done with this tip" onClick={close}>✕</span>}
      </div>
      <div class="tut-b"><KeyText text={shown.text} /></div>
      {!leaving && <div class="tut-f"><span class="tut-off" onClick={off}>Turn tips off</span></div>}
    </div>
  );
}

function TargetBar() {
  const g = gameRef.game!;
  const p = g.player;
  // Show the nearest engaged elite or boss.
  let best = null as null | (typeof g.actors)[number];
  let bd = 260;
  for (const a of g.actors) {
    if (a.dead || a.isPlayer || a.rank === 'normal' || !g.hostile(p, a)) continue;
    const d = Math.hypot(a.x - p.x, a.y - p.y);
    if (d < bd && (a.targetId === p.id || a.rank === 'boss' || a.hp < a.maxHp)) { bd = d; best = a; }
  }
  if (!best) return null;
  const a = best;
  const pct = (a.hp / a.maxHp) * 100;
  const wardPct = a.data.wardMax ? (a.data.ward / a.maxHp) * 100 : 0;
  return (
    <div class="target-bar">
      <div class={`nm${a.rank === 'boss' ? ' boss' : ''}`}>{a.name}{a.title && a.title !== a.name ? <span class="muted small"> · {a.title}</span> : null} <span class="muted small">Lv {a.level}</span></div>
      {a.eliteMods.length > 0 && <div class="mods">{a.eliteMods.map((m) => m[0].toUpperCase() + m.slice(1)).join(' · ')}</div>}
      {a.data.namedInfo ? <div class="mods named">{a.data.namedInfo}</div> : null}
      <div class="bar" style={{ position: 'relative' }}>
        <div class="fill" style={{ width: `${pct}%` }} />
        {wardPct > 0 && <div class="ward" style={{ width: `${Math.min(100, wardPct)}%` }} />}
      </div>
    </div>
  );
}

function Toasts() {
  return (
    <div class="toasts">
      {toasts.value.map((t) => (
        <div class={`toast ${t.kind}`} key={t.id}>
          <div class="t">{t.title}</div>
          {t.text && <div class="s">{t.text}</div>}
        </div>
      ))}
    </div>
  );
}

function Log() {
  return (
    <div class="log">
      {logLines.value.map((l) => <div class={`ln ${l.kind}`} key={l.id}>{l.text}</div>)}
    </div>
  );
}

function Hint() {
  const ch = channel.value;
  if (ch) {
    return (
      <div class="chan">
        {ch.text}
        <div class="bar"><div class="fill" style={{ width: `${Math.min(100, (ch.t / ch.dur) * 100)}%` }} /></div>
      </div>
    );
  }
  const h = interactHint.value;
  if (!h) return null;
  return <div class="hint"><span class="k">{input.bindingLabel('interact')}</span>{h}</div>;
}

function Vignette() {
  const g = gameRef.game!;
  const d = g.ps.dread;
  const p = g.player;
  const low = p.hp < p.maxHp * 0.3 ? (1 - p.hp / (p.maxHp * 0.3)) : 0;
  const parts: string[] = [];
  if (d > 20) parts.push(`inset 0 0 ${80 + d * 2.2}px rgba(40, 0, 60, ${Math.min(0.85, (d - 20) / 90)})`);
  if (low > 0) parts.push(`inset 0 0 ${60 + low * 120}px rgba(120, 0, 0, ${0.3 + low * 0.5})`);
  parts.push('inset 0 0 120px rgba(0,0,0,0.55)');
  return <div class="vignette" style={{ boxShadow: parts.join(', ') }} />;
}

export function Hud() {
  void frame.value;
  const g = gameRef.game;
  if (!g) return null;
  return (
    <div class="ui-layer">
      <Vignette />
      <Vitals />
      <ActionBars />
      <div class="hud-bottom-right">
        <Clock />
        <DreadEye />
      </div>
      <Minimap />
      <TargetBar />
      <TutorialCard />
      <Toasts />
      <Log />
      <Hint />
    </div>
  );
}
