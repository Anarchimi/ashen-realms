import { signal } from '@preact/signals';
import { audio } from '../audio/audio';
import { ActionName, DEFAULT_BINDINGS, input } from '../input/input';
import { renderPrefs } from '../render/prefs';

/**
 * Player preferences, persisted in localStorage (per browser). Applied to the
 * audio engine, renderer and input bindings.
 */
export interface SettingsData {
  master: number;
  sfx: number;
  music: number;
  ambience: number;
  shake: number;
  flashes: number;
  damageNumbers: boolean;
  showFps: boolean;
  bindings: Record<ActionName, string[]> | null;
  /** Last world size and difficulty chosen at New Game. */
  lastSize: number;
  lastDifficulty: 'story' | 'normal' | 'hard';
  /** Tutorial lessons (sim/tutorial.ts). */
  tutorialHints: boolean;
  /** The gold marker over the tracked objective and the arrow at your feet. */
  questMarker: boolean;
  /** Camera look-ahead toward the cursor (0 off, 1 normal, 1.5 far). */
  lookAhead: number;
  /** How far the camera is zoomed out: 0 is the default view, 1 the farthest. */
  zoomOut: number;
}

const KEY = 'ashen-realms-settings';

const DEFAULTS: SettingsData = {
  master: 0.8, sfx: 0.9, music: 0.55, ambience: 0.7, shake: 1, flashes: 1, damageNumbers: true, showFps: false,
  bindings: null, lastSize: 1536, lastDifficulty: 'normal', tutorialHints: true, questMarker: true, lookAhead: 1, zoomOut: 0,
};

class Settings {
  data: SettingsData = { ...DEFAULTS };
  readonly version = signal(0);

  load(): void {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) this.data = { ...DEFAULTS, ...JSON.parse(raw) };
    } catch {
      this.data = { ...DEFAULTS };
    }
    // The zoom was briefly kept as whole steps under another name; start from the default view.
    delete (this.data as unknown as Record<string, unknown>).zoom;
    this.data.zoomOut = Math.max(0, Math.min(1, Number(this.data.zoomOut) || 0));
    if (this.data.bindings) {
      // Keep new actions added since the bindings were saved.
      this.data.bindings = { ...structuredClone(DEFAULT_BINDINGS), ...this.data.bindings };
    }
    this.apply();
  }

  save(): void {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.data));
    } catch {
      /* storage unavailable (private mode); settings last for this session */
    }
    this.version.value++;
  }

  apply(): void {
    const d = this.data;
    audio.vol.master = d.master;
    audio.vol.sfx = d.sfx;
    audio.vol.music = d.music;
    audio.vol.amb = d.ambience;
    audio.applyVolumes();
    renderPrefs.shake = d.shake;
    renderPrefs.flashes = d.flashes;
    renderPrefs.damageNumbers = d.damageNumbers;
    renderPrefs.lookAhead = d.lookAhead;
    renderPrefs.questMarker = d.questMarker;
    if (d.bindings) input.bindings = structuredClone(d.bindings);
  }

  set<K extends keyof SettingsData>(k: K, v: SettingsData[K]): void {
    this.data[k] = v;
    this.apply();
    this.save();
  }

  rebind(a: ActionName, code: string): void {
    const b = structuredClone(input.bindings);
    // A key can only drive one action.
    for (const k of Object.keys(b) as ActionName[]) b[k] = b[k].filter((c) => c !== code);
    b[a] = [code, ...b[a].filter((c) => c !== code)].slice(0, 2);
    this.data.bindings = b;
    this.apply();
    this.save();
  }

  resetBindings(): void {
    this.data.bindings = null;
    input.bindings = structuredClone(DEFAULT_BINDINGS);
    this.save();
  }
}

export const settings = new Settings();
