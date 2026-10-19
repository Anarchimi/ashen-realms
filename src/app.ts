import { Application } from 'pixi.js';
import { effect } from '@preact/signals';
import { RNG } from './core/rng';
import { idbDel, idbGet, idbKeys, idbSet } from './core/idb';
import { ActionName, InputFrame, input } from './input/input';
import { DEFAULT_LOOK, HumanoidLook } from './render/art/humanoid';
import { Scene } from './render/scene';
import { Viewport, createApp, fitView, shiftCanvas } from './render/pixiapp';
import { ZOOM_NOTCHES, easeZoom } from './render/view';
import { Game } from './sim/game';
import { buildWorld, runAsync } from './sim/gameworld';
import { createPlayerState } from './sim/player';
import { SaveFile, SaveMeta, applySave, migrate, serialize, validateSave } from './sim/save';
import { audio } from './audio/audio';
import { installWorldSystems } from './sim/worldsystems';
import { tutorialSystem } from './sim/tutorial';
import {
  Panel, channel, closePanel, frame, gameRef, interactHint, loadingText, menuNotice, openPanel, panel, pushLog, pushToast, screen, tutorialHint, uiTick,
} from './ui/store';
import { settings } from './ui/settings';

/**
 * Owns the Pixi app, the running Game and its Scene, the fixed-step loop and
 * persistence. UI components call into this module.
 */
export interface NewGameOptions {
  name: string;
  lineage: string;
  origin: string;
  look: HumanoidLook;
  seed: string;
  size: number;
  difficulty: 'story' | 'normal' | 'hard';
  ironwake: boolean;
  /** Development test runs skip the opening save. */
  noSave?: boolean;
}

let app: Application;
let viewport: Viewport;
let scene: Scene;
let game: Game | null = null;
let currentSlot = 'slot1';
let autosaveT = 180;
/** Test runs (?autostart) never write saves on their own. */
let testRun = false;
const STEP = 1 / 60;

const BLOCKING: Panel[] = ['inventory', 'character', 'skills', 'oaths', 'map', 'journal', 'menu', 'settings', 'controls', 'craft', 'trade', 'dialogue', 'rest', 'text', 'board', 'save', 'death', 'stash'];

export async function initApp(): Promise<void> {
  const host = document.getElementById('game-host')!;
  // Settings first: the canvas is created at the remembered zoom.
  settings.load();
  const r = await createApp(host, settings.data.zoomOut);
  app = r.app;
  viewport = r.viewport;
  zoomTarget = viewport.zoom;
  scene = new Scene(app);
  app.stage.addChild(scene.stage);
  input.attach(app.canvas as HTMLCanvasElement, viewport.scale);
  input.onAction = onHotkey;
  input.onWheel = onWheel;
  if (settings.data.bindings) Object.assign(input.bindings, settings.data.bindings);
  // The tutorial notices which panels the player has found (however they were opened).
  effect(() => {
    const p = panel.value;
    if (p && game) game.onPanel?.(p);
  });
  let lastW = 0, lastH = 0;
  let last = performance.now();
  let acc = 0;
  let uiAcc = 0;
  const loop = (now: number) => {
    requestAnimationFrame(loop);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (window.innerWidth !== lastW || window.innerHeight !== lastH) {
      lastW = window.innerWidth;
      lastH = window.innerHeight;
      fitView(app, viewport, viewport.zoom, zoomTarget);
      input.setScale(viewport.scale);
    }
    tickZoom(dt);
    if (game && screen.value === 'game') {
      const blocking = panel.value !== null && BLOCKING.includes(panel.value);
      input.gameEnabled = !blocking;
      if (!blocking && !game.player.dead) {
        acc += dt;
        let steps = 0;
        while (acc >= STEP && steps < 6) {
          const f = input.frame();
          // The world point under the cursor, as last drawn.
          game.aimX = f.mouseX - scene.originX;
          game.aimY = f.mouseY - scene.originY;
          game.update(STEP, f);
          acc -= STEP;
          steps++;
        }
        if (steps >= 6) acc = 0;
        // How far the display is between the last step and the next (actors are drawn in between).
        scene.alpha = Math.min(1, acc / STEP);
        autosaveT -= dt;
        if (autosaveT <= 0) {
          // Never autosave mid-fight; try again shortly instead of waiting a full interval.
          if (testRun || game.player.combatTimer <= 5) autosaveT = 15;
          else {
            autosaveT = 180;
            // Ironwake keeps a single save: autosaves go to the character's own slot.
            void saveGame(game.ironwake ? currentSlot : 'auto', true);
          }
        }
      } else {
        input.frame();
        acc = 0;
        scene.alpha = 1;
      }
      input.refreshMouse();
      scene.mouseX = input.mouseX;
      scene.mouseY = input.mouseY;
      scene.update(blocking ? 0 : dt, viewport, now / 1000);
      shiftCanvas(app, viewport, scene.shiftX, scene.shiftY);
      tellView(game);
      audio.update(game, dt);
      uiAcc += dt;
      if (uiAcc > 0.08) { uiAcc = 0; frame.value++; }
    }
    app.render();
  };
  requestAnimationFrame(loop);
  (window as unknown as Record<string, unknown>).__app = { get game() { return game; }, scene, viewport, saveGame, newGame, step: debugStep, setZoom };
}

/**
 * Test hook: advance the simulation `n` fixed steps with a synthetic input,
 * then update the scene and render once. Lets automated play-testing run at
 * full speed even when the page's animation frames are throttled.
 */
function debugStep(n: number, inp: Partial<InputFrame> & { press?: ActionName[]; hold?: ActionName[]; aimX?: number; aimY?: number } = {}): void {
  if (!game) return;
  for (let i = 0; i < n; i++) {
    const f: InputFrame = {
      moveX: inp.moveX ?? 0, moveY: inp.moveY ?? 0, mouseX: 0, mouseY: 0,
      attack: inp.attack ?? false, attackPressed: (inp.attackPressed ?? false) && i === 0, attackReleased: (inp.attackReleased ?? false) && i === n - 1,
      secondary: inp.secondary ?? false, secondaryPressed: (inp.secondaryPressed ?? false) && i === 0, secondaryReleased: (inp.secondaryReleased ?? false) && i === n - 1,
      pressed: new Set(i === 0 ? inp.press ?? [] : []), held: new Set(inp.hold ?? []),
    };
    game.aimX = inp.aimX ?? game.player.x + Math.cos(game.player.facing) * 40;
    game.aimY = inp.aimY ?? game.player.y + Math.sin(game.player.facing) * 40;
    game.update(STEP, f);
    tickZoom(STEP);
    scene.update(STEP, viewport, performance.now() / 1000);
    tellView(game);
  }
  scene.alpha = 1;
  shiftCanvas(app, viewport, scene.shiftX, scene.shiftY);
  frame.value++;
  app.render();
}

/** The zoom-out amount asked for (0..1); the view eases toward it a little each frame. */
let zoomTarget = 0;

/** Ease the drawn zoom toward the one asked for, and remember it in the settings once it settles. */
function tickZoom(dt: number): void {
  if (viewport.zoom === zoomTarget) return;
  fitView(app, viewport, easeZoom(viewport.zoom, zoomTarget, dt), zoomTarget);
  input.setScale(viewport.scale);
  if (viewport.zoom === zoomTarget && settings.data.zoomOut !== zoomTarget) settings.set('zoomOut', zoomTarget);
}

/**
 * Zoom the camera out (toward 1, the farthest) or back in (toward 0, the
 * default view). The view eases there unless `instant`.
 */
export function setZoom(z: number, instant = false): void {
  zoomTarget = Math.max(0, Math.min(1, z));
  if (instant) tickZoom(1e3);
}

/** Zoom by wheel notches (positive is out); a notch is an eighth of the way from the default view to the farthest. */
function zoomBy(notches: number): void {
  if (canZoom()) setZoom(zoomTarget + notches / ZOOM_NOTCHES);
}

/**
 * Tell the simulation what the player can see (the whole canvas, which while
 * zooming out is already the size the zoom is heading for), so creatures never
 * appear or vanish on screen however far out the view is.
 */
function tellView(g: Game): void {
  g.view = { x: scene.camX, y: scene.camY, hw: viewport.w / 2, hh: viewport.h / 2 };
}

/** Zooming is for the world: not while a panel has the screen. */
function canZoom(): boolean {
  return !!game && screen.value === 'game' && !(panel.value !== null && BLOCKING.includes(panel.value));
}

/** A wheel notch is about 100; touchpads send many small deltas, each zooming by its share of a notch. */
function onWheel(deltaY: number): void {
  zoomBy(Math.max(-2, Math.min(2, deltaY / 100)));
}

function onHotkey(a: ActionName, e: KeyboardEvent): void {
  if (screen.value !== 'game' || !game) return;
  if (game.player.dead) return;
  const toggle = (p: Panel) => {
    if (panel.value === p) closePanel();
    else if (panel.value === null || BLOCKING.includes(panel.value)) openPanel(p);
  };
  switch (a) {
    case 'menu':
      if (panel.value) closePanel();
      else openPanel('menu');
      e.preventDefault();
      break;
    case 'inventory': toggle('inventory'); break;
    case 'character': toggle('character'); break;
    case 'skills': toggle('skills'); break;
    case 'oaths': toggle('oaths'); break;
    case 'map': toggle('map'); e.preventDefault(); break;
    case 'journal': toggle('journal'); break;
    case 'zoomIn': zoomBy(-1); break;
    case 'zoomOut': zoomBy(1); break;
    default: break;
  }
}

function hookEvents(g: Game): void {
  g.events.on('notify', (n) => pushToast(n.title, n.text, n.kind ?? 'discovery'));
  g.events.on('log', (l) => pushLog(l.text, l.kind ?? 'info'));
  g.events.on('interactHint', (h) => { interactHint.value = h.text; });
  g.events.on('channel', (c) => { channel.value = c; });
  g.events.on('openUI', (o) => {
    const map: Record<string, Panel> = { rest: 'rest', text: 'text', oaths: 'oaths', craft: 'craft', dialogue: 'dialogue', board: 'board', trade: 'trade', stash: 'stash' };
    const p = map[o.kind];
    if (p) openPanel(p, o.data ?? {});
  });
  g.events.on('death_player', (d) => {
    openPanel('death', { cause: d.cause });
    if (g.ironwake) void eraseIronwake(g);
  });
  g.events.on('ui', () => { uiTick.value++; });
  g.events.on('mapchange', () => scene.remap());
  g.events.on('tutorial', (v) => { tutorialHint.value = v; });
  // Lessons wait while the Hints setting is off.
  const tut = tutorialSystem();
  if (tut) tut.enabled = () => settings.data.tutorialHints;
  audio.attach(g);
}

/** Ironwake death: erase the character's slot and any autosave of the same journey. */
async function eraseIronwake(g: Game): Promise<void> {
  await idbDel('save:' + currentSlot);
  const auto = await idbGet<SaveFile>('save:auto');
  if (auto?.meta && auto.meta.name === g.ps.name && auto.meta.seed === g.world.macro.settings.seed) await idbDel('save:auto');
}

/** Drop the previous game's listeners before a new one takes over. */
function retire(): void {
  if (game) game.events.clear();
  game = null;
  gameRef.game = null;
  tutorialHint.value = null;
}

export async function newGame(o: NewGameOptions): Promise<void> {
  retire();
  screen.value = 'loading';
  loadingText.value = 'Waking the world…';
  await new Promise((r) => setTimeout(r, 30));
  const size = o.size;
  const world = await runAsync(buildWorld({ seed: o.seed, size }), (m) => (loadingText.value = m));
  loadingText.value = 'Lighting the hearths…';
  await new Promise((r) => setTimeout(r, 10));
  const rng = new RNG(o.seed + ':' + o.name);
  const ps = createPlayerState(o.name || 'Wayfarer', o.lineage, o.origin, o.look, rng);
  game = new Game(world, ps);
  game.difficulty = o.difficulty;
  game.ironwake = o.ironwake;
  installWorldSystems(game);
  world.overworld.recording = true;
  gameRef.game = game;
  hookEvents(game);
  scene.attach(game);
  scene.worldLayer.warm(game.player.x, game.player.y, viewport.w, viewport.h);
  currentSlot = await freeSlot();
  screen.value = 'game';
  closePanel();
  if (game.onNewGame) game.onNewGame();
  testRun = !!o.noSave;
  if (!testRun) void saveGame(currentSlot, true);
}

async function freeSlot(): Promise<string> {
  const keys = (await idbKeys()).map(String);
  for (let i = 1; i <= 8; i++) if (!keys.includes('save:slot' + i)) return 'slot' + i;
  return 'slot1';
}

export async function saveGame(slot = currentSlot, quiet = false): Promise<boolean> {
  if (!game || game.player.dead) return false;
  try {
    const data = serialize(game, slot);
    await idbSet('save:' + slot, data);
    if (slot !== 'auto') currentSlot = slot;
    if (!quiet) pushToast('Game Saved', undefined, 'discovery');
    return true;
  } catch (e) {
    console.error(e);
    pushLog('Saving failed: ' + String(e), 'warn');
    return false;
  }
}

export async function listSaves(): Promise<SaveMeta[]> {
  const keys = (await idbKeys()).map(String).filter((k) => k.startsWith('save:'));
  const metas: SaveMeta[] = [];
  for (const k of keys) {
    const s = await idbGet<SaveFile>(k);
    if (s?.meta) metas.push({ ...s.meta, slot: k.slice(5) });
  }
  metas.sort((a, b) => b.savedAt - a.savedAt);
  return metas;
}

export async function deleteSave(slot: string): Promise<void> {
  await idbDel('save:' + slot);
}

export async function loadGame(slot: string): Promise<boolean> {
  const raw = await idbGet<SaveFile>('save:' + slot);
  if (!raw) return false;
  const problem = validateSave(raw);
  if (problem) {
    menuNotice.value = `This journey cannot be loaded: ${problem}`;
    if (screen.value === 'game') pushToast('This journey cannot be loaded', problem, 'warning');
    return false;
  }
  menuNotice.value = null;
  retire();
  testRun = false;
  screen.value = 'loading';
  closePanel();
  loadingText.value = 'Remembering the world…';
  let g: Game;
  const s = raw;
  try {
    migrate(s);
    await new Promise((r) => setTimeout(r, 30));
    const world = await runAsync(buildWorld(s.settings), (m) => (loadingText.value = m));
    g = new Game(world, s.ps);
    game = g;
    installWorldSystems(g);
    gameRef.game = g;
    hookEvents(g);
    applySave(g, s);
    world.overworld.recording = true;
    scene.attach(g);
    scene.worldLayer.warm(g.player.x, g.player.y, viewport.w, viewport.h);
    currentSlot = slot === 'auto' ? await freeSlotFor(s) : slot;
  } catch (e) {
    // A save that breaks while loading must not strand the player on the loading screen.
    console.error(e);
    retire();
    menuNotice.value = `This journey could not be loaded: ${e instanceof Error ? e.message : String(e)}`;
    screen.value = 'title';
    return false;
  }
  screen.value = 'game';
  if (s.worldgenVersion !== undefined && s.worldgenVersion !== (await import('./world/macro')).WORLDGEN_VERSION) {
    pushLog('This save was made with an older world generator; some places may have changed.', 'warn');
  }
  pushToast(`Welcome back, ${g.ps.name}`, `Day ${g.time.day} · ${s.meta.region}`, 'region');
  return true;
}

async function freeSlotFor(s: SaveFile): Promise<string> {
  const metas = await listSaves();
  const same = metas.find((m) => m.slot !== 'auto' && m.name === s.meta.name && m.seed === s.meta.seed);
  return same?.slot ?? (await freeSlot());
}

/** The newest save of the character being played (its own slot or a matching autosave). */
export async function lastSaveOfCurrent(): Promise<SaveMeta | null> {
  if (!game) return null;
  const name = game.ps.name, seed = game.world.macro.settings.seed;
  const metas = await listSaves();
  return metas.find((m) => m.name === name && m.seed === seed) ?? null;
}

export async function continueLatest(): Promise<boolean> {
  const metas = await listSaves();
  if (!metas.length) return false;
  return loadGame(metas[0].slot);
}

export function quitToTitle(): void {
  retire();
  closePanel();
  screen.value = 'title';
  audio.stopAll();
}

export function respawn(): void {
  if (!game) return;
  if (game.ironwake) {
    quitToTitle();
    return;
  }
  game.respawnPlayer();
  closePanel();
  scene.remap();
}

export function currentGame(): Game | null {
  return game;
}

export function defaultLook(): HumanoidLook {
  return { ...DEFAULT_LOOK };
}
