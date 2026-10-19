import { useEffect, useState } from 'preact/hooks';
import { ACTION_LABELS, ActionName, input } from '../input/input';
import { audio } from '../audio/audio';
import { quitToTitle, respawn, saveGame, loadGame, lastSaveOfCurrent } from '../app';
import type { TextAction } from '../sim/lore';
import { TILE } from '../world/tilemap';
import { settings } from './settings';
import { bump, closePanel, gameRef, openPanel, panelData, uiTick } from './store';
import { SaveList, fmtTime } from './screens';

function click(): void {
  audio.play('click', undefined, undefined, 0.6);
}

export function Window({ title, width, children, onClose, cls }: { title: string; width?: number; children: preact.ComponentChildren; onClose?: () => void; cls?: string }) {
  return (
    <div class={`panel center ${cls ?? ''}`} style={{ width: width ? `${width}px` : undefined }} onMouseDown={(e) => e.stopPropagation()}>
      <h2>{title} <span class="close" onClick={() => { click(); (onClose ?? closePanel)(); }}>✕</span></h2>
      {children}
    </div>
  );
}

// ------------------------------------------------------------------ pause menu

export function MenuPanel() {
  const g = gameRef.game!;
  const [msg, setMsg] = useState<string | null>(null);
  const resting = g.nearRestingFire(g.player.x, g.player.y);
  const inCombat = g.player.combatTimer < 5;
  return (
    <>
      <div class="overlay-dim" onClick={closePanel} />
      <Window title="Paused" width={320}>
        <div class="body">
          <div class="menu-buttons" style={{ width: '100%' }}>
            <button class="btn" onClick={() => { click(); closePanel(); }}>Resume</button>
            <button class="btn" disabled={inCombat} title={inCombat ? 'You cannot save in combat.' : ''} onClick={() => { click(); openPanel('save', { mode: 'save' }); }}>Save Journey</button>
            <button class="btn" disabled={inCombat || g.ironwake} onClick={() => { click(); void saveGame(undefined, false).then((ok) => setMsg(ok ? 'Saved.' : 'Could not save.')); }}>Quick Save</button>
            <button class="btn" disabled={g.ironwake} onClick={() => { click(); openPanel('save', { mode: 'load' }); }}>Load Journey</button>
            <button class="btn" onClick={() => { click(); openPanel('settings'); }}>Settings</button>
            <button class="btn" onClick={() => { click(); openPanel('controls'); }}>Controls</button>
            <button class="btn danger" onClick={() => { click(); void saveGame('auto', true).finally(quitToTitle); }}>Save &amp; Quit to Title</button>
          </div>
          {msg && <div class="muted small" style={{ marginTop: '8px', textAlign: 'center' }}>{msg}</div>}
          <div class="muted small" style={{ marginTop: '10px', lineHeight: 1.5 }}>
            Day {g.time.day}, {g.time.clock} · {fmtTime(g.ps.stats.playTime)} played<br />
            {g.ironwake ? 'Ironwake: the journey is saved automatically and ends with your death.' : resting ? 'You are by a fire.' : 'Autosaves happen every few minutes out of combat.'}
          </div>
        </div>
      </Window>
    </>
  );
}

export function SavePanel() {
  const mode = (panelData.value.mode as 'save' | 'load') ?? 'save';
  return (
    <>
      <div class="overlay-dim" onClick={closePanel} />
      <Window title={mode === 'save' ? 'Save Journey' : 'Load Journey'} width={620}>
        <div class="body scroll" style={{ maxHeight: '70vh' }}><SaveList mode={mode} onDone={mode === 'save' ? closePanel : undefined} /></div>
      </Window>
    </>
  );
}

// ------------------------------------------------------------------ settings

function Slider({ label, k, max = 1 }: { label: string; k: 'master' | 'sfx' | 'music' | 'ambience' | 'shake' | 'flashes' | 'lookAhead'; max?: number }) {
  void settings.version.value;
  const v = settings.data[k];
  return (
    <>
      <span class="k">{label}</span>
      <span class="row">
        <input type="range" min={0} max={max} step={0.05} value={v} onInput={(e) => settings.set(k, Number((e.target as HTMLInputElement).value))} style={{ flex: 1 }} />
        <span class="small" style={{ width: '36px', textAlign: 'right' }}>{Math.round(v * 100)}%</span>
      </span>
    </>
  );
}

export function SettingsBody() {
  void settings.version.value;
  const d = settings.data;
  return (
    <div class="kv settings-grid">
      <h3 style={{ gridColumn: '1 / 3' }}>Sound</h3>
      <Slider label="Master" k="master" />
      <Slider label="Effects" k="sfx" />
      <Slider label="Music" k="music" />
      <Slider label="Ambience" k="ambience" />
      <h3 style={{ gridColumn: '1 / 3' }}>Display</h3>
      <Slider label="Screen shake" k="shake" max={1.5} />
      <Slider label="Flashes" k="flashes" />
      <Slider label="Camera look-ahead" k="lookAhead" max={1.5} />
      <span class="k">Zoom</span>
      <span class="small muted">Mouse wheel, or {input.bindingLabel('zoomOut')} / {input.bindingLabel('zoomIn')}</span>
      <span class="k">Damage numbers</span>
      <span><input type="checkbox" checked={d.damageNumbers} onChange={() => settings.set('damageNumbers', !d.damageNumbers)} /></span>
      <span class="k">Show FPS</span>
      <span><input type="checkbox" checked={d.showFps} onChange={() => settings.set('showFps', !d.showFps)} /></span>
      <span class="k">Quest marker</span>
      <span><input type="checkbox" checked={d.questMarker} onChange={() => settings.set('questMarker', !d.questMarker)} /> <span class="small muted">Gold marker on your objective</span></span>
      <span class="k">Tutorial</span>
      <span><input type="checkbox" checked={d.tutorialHints} onChange={() => settings.set('tutorialHints', !d.tutorialHints)} /> <span class="small muted">Lessons for a new journey</span></span>
    </div>
  );
}

export function SettingsPanel() {
  return (
    <>
      <div class="overlay-dim" onClick={() => openPanel('menu')} />
      <Window title="Settings" width={480} onClose={() => openPanel('menu')}>
        <div class="body"><SettingsBody /></div>
      </Window>
    </>
  );
}

const ACTION_ORDER: ActionName[] = ['up', 'down', 'left', 'right', 'dodge', 'sprint', 'interact', 'ab1', 'ab2', 'ab3', 'ab4', 'belt1', 'belt2', 'belt3', 'belt4', 'lantern', 'shutter', 'flare', 'inventory', 'character', 'skills', 'oaths', 'map', 'minimap', 'journal', 'zoomIn', 'zoomOut', 'menu'];

export function ControlsBody() {
  void settings.version.value;
  const [listening, setListening] = useState<ActionName | null>(null);
  useEffect(() => {
    if (!listening) return;
    const h = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code !== 'Escape' || listening === 'menu') settings.rebind(listening, e.code);
      setListening(null);
    };
    window.addEventListener('keydown', h, { capture: true });
    return () => window.removeEventListener('keydown', h, { capture: true });
  }, [listening]);
  return (
    <div>
      <div class="kv controls-grid">
        <span class="k">Attack</span><span>Left mouse (hold to charge heavy weapons)</span>
        <span class="k">Block / aim / ward</span><span>Right mouse</span>
        {ACTION_ORDER.map((a) => (
          <>
            <span class="k">{ACTION_LABELS[a]}</span>
            <span>
              <button class={`btn small keycap${listening === a ? ' primary' : ''}`} onClick={() => { click(); setListening(a); }}>
                {listening === a ? 'Press a key…' : input.bindings[a].map((c) => input.keyName(c)).join(' / ') || '—'}
              </button>
            </span>
          </>
        ))}
      </div>
      <div class="row" style={{ marginTop: '10px' }}>
        <span class="muted small">Click a binding, then press the new key. Esc cancels.</span>
        <div class="spacer" />
        <button class="btn small" onClick={() => { settings.resetBindings(); bump(); }}>Reset to defaults</button>
      </div>
    </div>
  );
}

export function ControlsPanel() {
  return (
    <>
      <div class="overlay-dim" onClick={() => openPanel('menu')} />
      <Window title="Controls" width={560} onClose={() => openPanel('menu')}>
        <div class="body scroll" style={{ maxHeight: '72vh' }}><ControlsBody /></div>
      </Window>
    </>
  );
}

// ------------------------------------------------------------------ text / reading

export function TextPanel() {
  void uiTick.value;
  const d = panelData.value as { title?: string; text?: string; style?: string; actions?: TextAction[] };
  const style = d.style ?? 'plain';
  return (
    <>
      <div class="overlay-dim" onClick={closePanel} />
      <Window title={d.title ?? ''} width={style === 'book' ? 600 : 540} cls={`text-panel style-${style}`}>
        <div class={`body prose scroll ${style === 'book' ? 'book' : ''}`} style={{ maxHeight: '64vh' }}>{d.text}</div>
        <div class="row" style={{ padding: '8px 16px 12px' }}>
          {(d.actions ?? []).map((a) => <button class="btn" disabled={a.disabled} onClick={() => { click(); a.run(); closePanel(); }}>{a.label}</button>)}
          <div class="spacer" />
          <button class="btn" onClick={() => { click(); closePanel(); }}>Close</button>
        </div>
      </Window>
    </>
  );
}

// ------------------------------------------------------------------ rest

export function RestPanel() {
  const g = gameRef.game!;
  const d = panelData.value as { tx: number; ty: number; kind: string };
  const [saved, setSaved] = useState(false);
  const h = g.time.hourOfDay;
  const untilDawn = h < 7 ? 7 - h : 31 - h;
  const untilDusk = h < 19 ? 19 - h : 43 - h;
  const rest = (hours: number) => {
    click();
    g.rest(hours, d.tx, d.ty, d.kind);
    if (hours > 0) audio.play('shrine');
    if (!g.ironwake) void saveGame(undefined, true);
    closePanel();
  };
  const name = d.kind === 'hearth' ? 'Hearthfire' : d.kind === 'bed' ? 'Bed' : d.kind === 'beacon' ? 'Beacon' : 'Campfire';
  return (
    <>
      <div class="overlay-dim" onClick={closePanel} />
      <Window title={`Rest — ${name}`} width={440}>
        <div class="body">
          <div class="prose small" style={{ marginBottom: '10px' }}>
            {d.kind === 'bed' ? 'A real bed. Sleeping here leaves you Rested.' : 'The warmth soaks into your bones.'} Resting restores your Life, Stamina and Will, refills your Ember Flask, clears your Dread, and you will wake here if you fall.
            {'\n'}Passing time lets the wild things wander off — and come back.
          </div>
          <div class="menu-buttons" style={{ width: '100%' }}>
            <button class="btn primary" onClick={() => rest(0)}>Catch your breath</button>
            <button class="btn" onClick={() => rest(1)}>Rest one hour</button>
            <button class="btn" onClick={() => rest(Math.ceil(untilDawn))}>Rest until dawn ({Math.ceil(untilDawn)}h)</button>
            <button class="btn" onClick={() => rest(Math.ceil(untilDusk))}>Rest until dusk ({Math.ceil(untilDusk)}h)</button>
            {(d.kind === 'campfire' || d.kind === 'hearth') && <button class="btn" onClick={() => { click(); openPanel('craft', { station: 'cooking', tx: d.tx, ty: d.ty }); }}>Cook…</button>}
            {!g.ironwake && <button class="btn" disabled={saved} onClick={() => { click(); void saveGame(undefined, false).then(() => setSaved(true)); }}>{saved ? 'Saved' : 'Save journey'}</button>}
          </div>
          <div class="muted small" style={{ marginTop: '8px' }}>It is {g.time.clock} ({g.time.phaseName}), day {g.time.day}.</div>
        </div>
      </Window>
    </>
  );
}

// ------------------------------------------------------------------ death

export function DeathPanel() {
  const g = gameRef.game!;
  const cause = String(panelData.value.cause ?? 'the dark');
  const [hasSave, setHasSave] = useState(false);
  // Only this character's own saves: the newest save overall may belong to someone else.
  useEffect(() => { void lastSaveOfCurrent().then((m) => setHasSave(!!m)); }, []);
  const rem = g.ps.remnant;
  const rp = g.ps.restPoint;
  return (
    <div class="death">
      <h1>{g.ironwake ? 'The Journey Ends' : 'You Have Fallen'}</h1>
      <div class="muted" style={{ marginBottom: '6px' }}>Slain by {cause}.</div>
      {!g.ironwake && rem && <div class="small" style={{ color: 'var(--ember)', marginBottom: '6px' }}>Your Ashen Remnant ({rem.silver} silver) waits where you fell. Die again before reclaiming it and it is lost.</div>}
      {g.ironwake && (
        <div class="small muted" style={{ textAlign: 'center', lineHeight: 1.6, marginBottom: '10px' }}>
          {g.ps.name}, level {g.ps.level} · {g.ps.stats.kills} foes slain · {g.ps.discovered.length} places discovered · {fmtTime(g.ps.stats.playTime)}
        </div>
      )}
      <div class="menu-buttons" style={{ marginTop: '18px' }}>
        {!g.ironwake && <button class="btn primary" onClick={() => { click(); respawn(); }}>Rise again{rp.mapId === 'overworld' ? '' : ''}</button>}
        {!g.ironwake && hasSave && <button class="btn" onClick={() => { click(); void lastSaveOfCurrent().then((m) => m && loadGame(m.slot)); }}>Load last save</button>}
        <button class="btn" onClick={() => { click(); quitToTitle(); }}>Quit to title</button>
      </div>
      {!g.ironwake && <div class="muted small" style={{ marginTop: '12px' }}>You will wake at the last fire you rested by ({Math.round(Math.hypot(rp.x - g.player.x, rp.y - g.player.y) / TILE)} paces away).</div>}
    </div>
  );
}
