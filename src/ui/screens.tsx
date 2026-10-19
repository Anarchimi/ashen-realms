import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { RNG } from '../core/rng';
import { LINEAGES, ORIGINS } from '../data/origins';
import { PAL } from '../gfx/color';
import { input } from '../input/input';
import { DEFAULT_LOOK, Facing, HumanoidLook, Pose, drawHumanoid } from '../render/art/humanoid';
import { buildPlayerVisual, createPlayerState } from '../sim/player';
import { SaveMeta } from '../sim/save';
import { GAME_VERSION } from '../sim/save';
import { continueLatest, deleteSave, listSaves, loadGame, newGame } from '../app';
import { audio } from '../audio/audio';
import { settings } from './settings';
import { loadingText, menuNotice, screen } from './store';
import { SettingsBody, ControlsBody } from './menus';

/** Front-end screens: title, new journey, load, loading. */

function click(): void {
  audio.init();
  audio.play('click', undefined, undefined, 0.6);
}

// ------------------------------------------------------------------ title art

function hollowSunScene(cv: HTMLCanvasElement, t: number, ash: { x: number; y: number; s: number }[]): void {
  const ctx = cv.getContext('2d')!;
  const W = cv.width, H = cv.height;
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#0b080d');
  sky.addColorStop(0.45, '#1c1418');
  sky.addColorStop(0.75, '#3a2418');
  sky.addColorStop(1, '#120c0c');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  // The Hollow Sun: a pale ring with a dim core and a slow corona pulse.
  const sx = W * 0.68, sy = H * 0.34, r = H * 0.16;
  const pulse = 0.5 + 0.5 * Math.sin(t * 0.6);
  const glow = ctx.createRadialGradient(sx, sy, r * 0.6, sx, sy, r * 2.6);
  glow.addColorStop(0, `rgba(255,170,90,${0.18 + pulse * 0.06})`);
  glow.addColorStop(1, 'rgba(255,120,40,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  ctx.beginPath();
  ctx.arc(sx, sy, r, 0, Math.PI * 2);
  ctx.fillStyle = '#d8b88a';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(sx + r * 0.08, sy - r * 0.05, r * 0.78, 0, Math.PI * 2);
  ctx.fillStyle = '#2a2024';
  ctx.fill();
  // Cracks in the ring.
  ctx.strokeStyle = '#2a2024';
  ctx.lineWidth = 1;
  for (const a of [0.4, 2.1, 3.6, 5.2]) {
    ctx.beginPath();
    ctx.moveTo(sx + Math.cos(a) * r * 0.78, sy + Math.sin(a) * r * 0.78);
    ctx.lineTo(sx + Math.cos(a + 0.05) * r * 1.02, sy + Math.sin(a + 0.05) * r * 1.02);
    ctx.stroke();
  }
  // Mountain ridges.
  const ridge = (base: number, amp: number, freq: number, seed: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 2) {
      const y = base - amp * (0.55 * Math.sin(x * freq + seed) + 0.3 * Math.sin(x * freq * 2.3 + seed * 1.7) + 0.15 * Math.sin(x * freq * 5.1 + seed * 3.1));
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H);
    ctx.fill();
  };
  ridge(H * 0.62, H * 0.1, 0.018, 1.3, '#21161a');
  ridge(H * 0.72, H * 0.08, 0.03, 4.1, '#170f12');
  // Pine silhouettes.
  ctx.fillStyle = '#0c0809';
  const rng = new RNG('title-pines');
  for (let k = 0; k < 60; k++) {
    const x = rng.next() * W, h = 10 + rng.next() * 22, base = H * 0.8 + rng.next() * H * 0.1;
    ctx.beginPath();
    ctx.moveTo(x, base - h);
    ctx.lineTo(x - h * 0.28, base);
    ctx.lineTo(x + h * 0.28, base);
    ctx.fill();
  }
  ctx.fillRect(0, H * 0.88, W, H * 0.12);
  // A wayfarer with a lantern on the near hill.
  const wx = W * 0.27, wy = H * 0.86;
  ctx.fillStyle = '#060405';
  ctx.fillRect(wx - 2, wy - 11, 4, 9);
  ctx.fillRect(wx - 1, wy - 14, 3, 3);
  ctx.fillRect(wx - 2, wy - 2, 2, 3);
  ctx.fillRect(wx + 1, wy - 2, 2, 3);
  const flick = 0.85 + Math.sin(t * 9) * 0.05 + Math.sin(t * 23) * 0.04;
  const lg = ctx.createRadialGradient(wx + 4, wy - 6, 0, wx + 4, wy - 6, 22 * flick);
  lg.addColorStop(0, 'rgba(255,200,110,0.9)');
  lg.addColorStop(0.2, 'rgba(255,150,60,0.35)');
  lg.addColorStop(1, 'rgba(255,120,40,0)');
  ctx.fillStyle = lg;
  ctx.fillRect(wx - 30, wy - 40, 70, 60);
  ctx.fillStyle = '#ffd890';
  ctx.fillRect(wx + 3, wy - 7, 2, 2);
  // Ash drifting down.
  ctx.fillStyle = 'rgba(200,190,180,0.55)';
  for (const a of ash) {
    a.y += a.s * 0.25;
    a.x += Math.sin(t + a.s * 10) * 0.12 - 0.05;
    if (a.y > H) { a.y = -2; a.x = Math.random() * W; }
    if (a.x < 0) a.x = W;
    ctx.fillRect(Math.round(a.x), Math.round(a.y), 1, 1);
  }
}

function TitleArt() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!;
    const ash = Array.from({ length: 90 }, () => ({ x: Math.random() * 320, y: Math.random() * 180, s: 0.4 + Math.random() }));
    let raf = 0;
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      hollowSunScene(cv, now / 1000, ash);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} width={320} height={180} class="title-art" />;
}

// ------------------------------------------------------------------ title

export function TitleScreen() {
  const [saves, setSaves] = useState<SaveMeta[] | null>(null);
  const [sub, setSub] = useState<null | 'settings' | 'controls' | 'about'>(null);
  useEffect(() => { void listSaves().then(setSaves).catch(() => setSaves([])); }, []);
  return (
    <div class="menu-screen title-screen">
      <TitleArt />
      <div class="title-block">
        <h1 class="title">Ashen Realms</h1>
        <div class="subtitle">Oaths of the Hollow Sun</div>
        {menuNotice.value && <div class="menu-notice" onClick={() => { menuNotice.value = null; }}>{menuNotice.value}</div>}
        {!sub && (
          <div class="menu-buttons">
            {saves && saves.length > 0 && <button class="btn primary" onClick={() => { click(); void continueLatest(); }}>Continue <span class="muted small">— {saves[0].name}, Lv {saves[0].level}</span></button>}
            <button class="btn" onClick={() => { click(); screen.value = 'newgame'; }}>New Journey</button>
            <button class="btn" disabled={!saves?.length} onClick={() => { click(); screen.value = 'load'; }}>Load Journey</button>
            <button class="btn" onClick={() => { click(); setSub('settings'); }}>Settings</button>
            <button class="btn" onClick={() => { click(); setSub('controls'); }}>Controls</button>
            <button class="btn" onClick={() => { click(); setSub('about'); }}>About</button>
          </div>
        )}
        {sub === 'settings' && <div class="panel inline" style={{ width: '520px' }}><h2>Settings <span class="close" onClick={() => setSub(null)}>✕</span></h2><div class="body"><SettingsBody /></div></div>}
        {sub === 'controls' && <div class="panel inline" style={{ width: '560px' }}><h2>Controls <span class="close" onClick={() => setSub(null)}>✕</span></h2><div class="body scroll" style={{ maxHeight: '60vh' }}><ControlsBody /></div></div>}
        {sub === 'about' && (
          <div class="panel inline" style={{ width: '560px' }}>
            <h2>About <span class="close" onClick={() => setSub(null)}>✕</span></h2>
            <div class="body prose small">
              {'A top-down dark-fantasy action RPG in a seeded, persistent world.\n\nEvery tile, sprite, icon, sound and note of music is generated in code at runtime — there are no art or audio files.\n\nThe world, its regions, settlements, ruins and dungeons are built from the seed you choose; the same seed always makes the same world.\n\nSaves are kept in this browser (IndexedDB).'}
            </div>
          </div>
        )}
      </div>
      <div class="footer">v{GAME_VERSION} · all art and audio procedurally generated</div>
    </div>
  );
}

// ------------------------------------------------------------------ new game

const SEED_A = ['ember', 'ash', 'hollow', 'grey', 'cinder', 'dusk', 'pale', 'wick', 'thorn', 'salt', 'rime', 'gloam', 'iron', 'vesper', 'candle', 'raven'];
const SEED_B = ['crown', 'road', 'vale', 'mere', 'hearth', 'march', 'reach', 'fall', 'watch', 'wood', 'barrow', 'spire', 'ford', 'moor'];

function randomSeed(): string {
  const r = new RNG((Math.random() * 0xffffffff) >>> 0);
  return `${r.pick(SEED_A)}-${r.pick(SEED_B)}-${r.int(100, 9999)}`;
}

const HAIR_NAMES = ['Black', 'Brown', 'Auburn', 'Ash-blond', 'Grey', 'White', 'Violet'];
const SKIN_NAMES = ['Warm', 'Fair', 'Deep', 'Ashen grey', 'Dusk-blue', 'Bark'];

function Preview({ look, origin, lineage }: { look: HumanoidLook; origin: string; lineage: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const full = useMemo(() => {
    const ps = createPlayerState('preview', lineage, origin, look, new RNG(1));
    const v = buildPlayerVisual(ps);
    return v.type === 'humanoid' ? v.look : look;
  }, [look, origin, lineage]);
  useEffect(() => {
    const cv = ref.current!;
    const ctx = cv.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    const frames: { f: Facing; p: Pose; flip: boolean }[] = [
      { f: 'down', p: 'idle0', flip: false }, { f: 'down', p: 'idle1', flip: false }, { f: 'side', p: 'walk0', flip: false },
      { f: 'side', p: 'walk1', flip: false }, { f: 'side', p: 'walk2', flip: false }, { f: 'side', p: 'walk3', flip: false },
      { f: 'up', p: 'idle0', flip: false }, { f: 'side', p: 'idle0', flip: true },
    ];
    const cache = frames.map((fr) => drawHumanoid(full, fr.f, fr.p).toCanvas());
    let k = 0, raf = 0, last = 0;
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      if (now - last < 280) return;
      last = now;
      const fr = frames[k], img = cache[k];
      ctx.clearRect(0, 0, cv.width, cv.height);
      const g = ctx.createRadialGradient(cv.width / 2, cv.height * 0.75, 4, cv.width / 2, cv.height * 0.75, cv.width * 0.6);
      g.addColorStop(0, 'rgba(255,160,80,0.25)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.save();
      const s = 5;
      ctx.translate(cv.width / 2, cv.height - 10);
      if (fr.flip) ctx.scale(-1, 1);
      ctx.drawImage(img, -12 * s, -30 * s, 24 * s, 32 * s);
      ctx.restore();
      k = (k + 1) % frames.length;
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [full]);
  return <canvas ref={ref} width={160} height={180} class="preview" />;
}

function Choice({ on, name, desc, perk, onClick }: { on: boolean; name: string; desc: string; perk?: string; onClick: () => void }) {
  return (
    <div class={`choice${on ? ' on' : ''}`} onClick={() => { click(); onClick(); }}>
      <div class="cn">{name}</div>
      {on && <div class="cd">{desc}</div>}
      {perk && <div class="cp">{perk}</div>}
    </div>
  );
}

export function NewGameScreen() {
  const [name, setName] = useState('');
  const [lineage, setLineage] = useState('human');
  const [origin, setOrigin] = useState('warden');
  const [skin, setSkin] = useState(0);
  const [hair, setHair] = useState(1);
  const [hairStyle, setHairStyle] = useState(0);
  const [beard, setBeard] = useState(false);
  const [broad, setBroad] = useState(false);
  const [seed, setSeed] = useState(randomSeed);
  const [size, setSize] = useState(settings.data.lastSize);
  const [difficulty, setDifficulty] = useState<'story' | 'normal' | 'hard'>(settings.data.lastDifficulty);
  const [ironwake, setIronwake] = useState(false);
  const lin = LINEAGES.find((l) => l.id === lineage)!;
  useEffect(() => {
    if (!lin.skinRange.includes(skin)) setSkin(lin.skinRange[0]);
    if (!lin.hairRange.includes(hair)) setHair(lin.hairRange[0]);
  }, [lineage]);
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.code === 'Escape' && !input.typing) screen.value = 'title'; };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);
  const look: HumanoidLook = useMemo(() => ({ ...DEFAULT_LOOK, skin, hair, hairStyle, beard, broad }), [skin, hair, hairStyle, beard, broad]);
  const begin = () => {
    click();
    settings.set('lastSize', size);
    settings.set('lastDifficulty', difficulty);
    void newGame({ name: name.trim() || 'Wayfarer', lineage, origin, look, seed: seed.trim() || randomSeed(), size, difficulty, ironwake });
  };
  const focus = { onFocus: () => { input.typing = true; }, onBlur: () => { input.typing = false; } };
  return (
    <div class="menu-screen newgame">
      <div class="panel ng-panel">
        <h2>A New Journey <span class="close" onClick={() => { screen.value = 'title'; }}>✕</span></h2>
        <div class="ng-cols">
          <div class="ng-col">
            <h3>Name</h3>
            <input class="txt" maxLength={20} placeholder="Wayfarer" value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} {...focus} />
            <h3>Lineage</h3>
            <div class="choice-list">
              {LINEAGES.map((l) => <Choice on={l.id === lineage} name={l.name} desc={l.desc} perk={l.perk} onClick={() => setLineage(l.id)} />)}
            </div>
          </div>
          <div class="ng-col">
            <h3>Origin</h3>
            <div class="choice-list scroll" style={{ maxHeight: '58vh' }}>
              {ORIGINS.map((o) => <Choice on={o.id === origin} name={o.name} desc={o.desc} perk={o.perk} onClick={() => setOrigin(o.id)} />)}
            </div>
          </div>
          <div class="ng-col">
            <h3>Appearance</h3>
            <div class="row" style={{ alignItems: 'flex-start' }}>
              <Preview look={look} origin={origin} lineage={lineage} />
              <div class="kv appearance">
                <span class="k">Skin</span>
                <span class="swatches">{lin.skinRange.map((s) => <i class={s === skin ? 'on' : ''} style={{ background: css(PAL.skin[s][4]) }} title={SKIN_NAMES[s]} onClick={() => setSkin(s)} />)}</span>
                <span class="k">Hair</span>
                <span class="swatches">{PAL.hair.map((h, i) => <i class={i === hair ? 'on' : ''} style={{ background: css(h[1]) }} title={HAIR_NAMES[i]} onClick={() => setHair(i)} />)}</span>
                <span class="k">Style</span>
                <span><button class="btn small" onClick={() => setHairStyle((hairStyle + 5) % 6)}>‹</button> {hairStyle + 1} <button class="btn small" onClick={() => setHairStyle((hairStyle + 1) % 6)}>›</button></span>
                <span class="k">Beard</span>
                <span><input type="checkbox" checked={beard} onChange={() => setBeard(!beard)} /></span>
                <span class="k">Build</span>
                <span><button class={`btn small${!broad ? ' primary' : ''}`} onClick={() => setBroad(false)}>Slight</button> <button class={`btn small${broad ? ' primary' : ''}`} onClick={() => setBroad(true)}>Broad</button></span>
              </div>
            </div>
            <h3>World</h3>
            <div class="kv">
              <span class="k">Seed</span>
              <span class="row" style={{ gap: '4px' }}>
                <input class="txt" style={{ width: '170px' }} value={seed} onInput={(e) => setSeed((e.target as HTMLInputElement).value)} {...focus} />
                <button class="btn small" title="Random seed" onClick={() => setSeed(randomSeed())}>⟳</button>
              </span>
              <span class="k">Size</span>
              <span>
                {([[1024, 'Small'], [1536, 'Standard'], [2048, 'Vast']] as [number, string][]).map(([v, l]) => (
                  <button class={`btn small${size === v ? ' primary' : ''}`} onClick={() => setSize(v)} style={{ marginRight: '4px' }}>{l}</button>
                ))}
              </span>
              <span class="k">Difficulty</span>
              <span>
                {([['story', 'Story'], ['normal', 'Wayfarer'], ['hard', 'Ashen']] as ['story' | 'normal' | 'hard', string][]).map(([v, l]) => (
                  <button class={`btn small${difficulty === v ? ' primary' : ''}`} onClick={() => setDifficulty(v)} style={{ marginRight: '4px' }}>{l}</button>
                ))}
              </span>
              <span class="k">Ironwake</span>
              <span class="small"><label><input type="checkbox" checked={ironwake} onChange={() => setIronwake(!ironwake)} /> One life. Death erases the save.</label></span>
            </div>
            <div class="muted small" style={{ marginTop: '6px' }}>
              {difficulty === 'story' ? 'Enemies hit softer and fall faster. For the story and the sights.' : difficulty === 'hard' ? 'Enemies hit much harder and endure longer. Mistakes are punished.' : 'The intended experience: dangerous but fair.'}
            </div>
          </div>
        </div>
        <div class="row" style={{ padding: '10px 16px', borderTop: '1px solid var(--line)' }}>
          <button class="btn" onClick={() => { click(); screen.value = 'title'; }}>Back</button>
          <div class="spacer" />
          <button class="btn primary" style={{ fontSize: '17px', padding: '8px 26px' }} onClick={begin}>Begin</button>
        </div>
      </div>
    </div>
  );
}

function css(c: number): string {
  return `rgb(${c & 255},${(c >>> 8) & 255},${(c >>> 16) & 255})`;
}

// ------------------------------------------------------------------ load

export function fmtTime(sec: number): string {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export function SaveList({ mode, onDone }: { mode: 'load' | 'save'; onDone?: () => void }) {
  const [saves, setSaves] = useState<SaveMeta[] | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const refresh = () => { void listSaves().then(setSaves); };
  useEffect(refresh, []);
  if (!saves) return <div class="muted">Reading the archive…</div>;
  const slots = mode === 'save' ? Array.from({ length: 8 }, (_, i) => 'slot' + (i + 1)) : saves.map((s) => s.slot);
  if (!slots.length) return <div class="muted">No journeys recorded yet.</div>;
  return (
    <div class="save-list">
      {slots.map((slot) => {
        const m = saves.find((s) => s.slot === slot);
        return (
          <div class={`save-row${m ? '' : ' empty'}`}>
            <div class="save-info">
              {m ? (
                <>
                  <div class="cn">{m.name} <span class="muted small">Lv {m.level} · {slot === 'auto' ? 'Autosave' : slot.replace('slot', 'Slot ')}</span>{m.ironwake && <span class="tag-iron">Ironwake</span>}</div>
                  <div class="muted small">{m.region || 'The Realms'} · Day {m.day} · {fmtTime(m.playTime)} played · {m.difficulty}</div>
                  <div class="muted small">Seed "{m.seed}" · saved {new Date(m.savedAt).toLocaleString()}</div>
                </>
              ) : <div class="muted">{slot.replace('slot', 'Slot ')} — empty</div>}
            </div>
            <div class="row" style={{ gap: '4px' }}>
              {mode === 'load' && m && <button class="btn small primary" onClick={() => { click(); void loadGame(m.slot); onDone?.(); }}>Load</button>}
              {mode === 'save' && (
                confirm === slot
                  ? <><button class="btn small primary" onClick={async () => { click(); const { saveGame } = await import('../app'); await saveGame(slot); setConfirm(null); refresh(); onDone?.(); }}>Overwrite?</button><button class="btn small" onClick={() => setConfirm(null)}>No</button></>
                  : <button class="btn small primary" onClick={async () => { click(); if (m) { setConfirm(slot); return; } const { saveGame } = await import('../app'); await saveGame(slot); refresh(); onDone?.(); }}>Save here</button>
              )}
              {m && mode === 'load' && (
                confirm === slot
                  ? <><button class="btn small danger" onClick={async () => { await deleteSave(m.slot); setConfirm(null); refresh(); }}>Delete?</button><button class="btn small" onClick={() => setConfirm(null)}>No</button></>
                  : <button class="btn small danger" onClick={() => setConfirm(slot)}>✕</button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function LoadScreen() {
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.code === 'Escape') screen.value = 'title'; };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);
  return (
    <div class="menu-screen">
      <div class="panel" style={{ position: 'relative', width: '640px', maxHeight: '86vh', display: 'flex', flexDirection: 'column' }}>
        <h2>Load a Journey <span class="close" onClick={() => { screen.value = 'title'; }}>✕</span></h2>
        <div class="body scroll" style={{ flex: 1 }}><SaveList mode="load" /></div>
      </div>
    </div>
  );
}

export function LoadingScreen() {
  return (
    <div class="menu-screen loading">
      <div class="loading-sun" />
      <div class="loading-text">{loadingText.value}</div>
      <div class="muted small" style={{ marginTop: '10px' }}>Tip: {TIPS[Math.floor((Date.now() / 6000) % TIPS.length)]}</div>
    </div>
  );
}

const TIPS = [
  'A lit lantern keeps Dread down and exposes Gloamspawn — but everything else sees you coming.',
  'Rest at campfires and hearths to refill your Ember Flask and set where you wake.',
  'Right-click blocks with a shield. Block just as a blow lands to parry.',
  'Dodge through an attack at the last moment for a perfect dodge.',
  'Skeletons rise again unless destroyed with fire, radiance or a blunt weapon.',
  'Oaths grant great power for a hard price. Kneel at an Oathstone to swear one.',
  'Your gear remembers. Weapons and armour awaken Echoes from what they have been through.',
  'Signposts mark nearby places on your map.',
  'Throw an oil flask, then fire. Wet enemies conduct storm damage.',
  'Relighting a region\'s beacon pushes the Gloam back from all of it.',
];
