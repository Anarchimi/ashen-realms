/**
 * Keyboard and mouse state with rebindable actions. The game reads a fresh
 * snapshot every simulation tick; "pressed" edges are latched until consumed.
 */
export type ActionName =
  | 'up' | 'down' | 'left' | 'right' | 'dodge' | 'sprint' | 'interact'
  | 'ab1' | 'ab2' | 'ab3' | 'ab4' | 'belt1' | 'belt2' | 'belt3' | 'belt4'
  | 'lantern' | 'shutter' | 'flare' | 'map' | 'inventory' | 'character' | 'skills' | 'oaths' | 'journal' | 'menu' | 'minimap'
  | 'zoomIn' | 'zoomOut';

export const DEFAULT_BINDINGS: Record<ActionName, string[]> = {
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  dodge: ['Space'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  interact: ['KeyF'],
  ab1: ['KeyQ'],
  ab2: ['KeyE'],
  ab3: ['KeyR'],
  ab4: ['KeyT'],
  belt1: ['Digit1'],
  belt2: ['Digit2'],
  belt3: ['Digit3'],
  belt4: ['Digit4'],
  lantern: ['KeyZ'],
  shutter: ['KeyV'],
  flare: ['KeyX'],
  map: ['KeyM', 'Tab'],
  inventory: ['KeyI', 'KeyB'],
  character: ['KeyC'],
  skills: ['KeyK'],
  oaths: ['KeyO'],
  journal: ['KeyJ'],
  menu: ['Escape'],
  minimap: ['KeyN'],
  zoomIn: ['Equal', 'NumpadAdd'],
  zoomOut: ['Minus', 'NumpadSubtract'],
};

export const ACTION_LABELS: Record<ActionName, string> = {
  up: 'Move up', down: 'Move down', left: 'Move left', right: 'Move right', dodge: 'Dodge roll', sprint: 'Sprint',
  interact: 'Interact', ab1: 'Ability 1', ab2: 'Ability 2', ab3: 'Ability 3', ab4: 'Ability 4',
  belt1: 'Belt slot 1 (Flask)', belt2: 'Belt slot 2', belt3: 'Belt slot 3', belt4: 'Belt slot 4',
  lantern: 'Toggle lantern', shutter: 'Shutter lantern', flare: 'Lantern flare', map: 'World map', inventory: 'Inventory', character: 'Character',
  skills: 'Paths & abilities', oaths: 'Oaths', journal: 'Journal', menu: 'Menu / close', minimap: 'Toggle minimap',
  zoomIn: 'Zoom in', zoomOut: 'Zoom out',
};

export interface InputFrame {
  moveX: number;
  moveY: number;
  /** Screen-space mouse position in internal pixels. */
  mouseX: number;
  mouseY: number;
  attack: boolean;
  attackPressed: boolean;
  attackReleased: boolean;
  secondary: boolean;
  secondaryPressed: boolean;
  secondaryReleased: boolean;
  pressed: Set<ActionName>;
  held: Set<ActionName>;
}

export class Input {
  bindings: Record<ActionName, string[]> = structuredClone(DEFAULT_BINDINGS);
  private keysDown = new Set<string>();
  private keysPressed = new Set<string>();
  private mouseDown = [false, false, false];
  private mousePressed = [false, false, false];
  private mouseReleased = [false, false, false];
  mouseX = 0;
  mouseY = 0;
  /** When false, game actions are suppressed (UI has focus). */
  gameEnabled = true;
  /** Listeners for UI-level hotkeys (always active). */
  onAction: ((a: ActionName, e: KeyboardEvent) => void) | null = null;
  /** The mouse wheel turned over the game canvas, in pixels (negative: away from you). */
  onWheel: ((deltaY: number) => void) | null = null;
  /** Last known pointer position in window coordinates. */
  private clientX = -1;
  private clientY = -1;
  private scale = 1;
  private canvas: HTMLElement | null = null;
  /** Set by the UI when a text field is focused. */
  typing = false;

  attach(canvas: HTMLElement, scale: number): void {
    this.canvas = canvas;
    this.scale = scale;
    window.addEventListener('keydown', (e) => {
      if (this.typing) return;
      if (e.code === 'Tab' || e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      if (!e.repeat) this.keysPressed.add(e.code);
      this.keysDown.add(e.code);
      const a = this.actionForKey(e.code);
      if (a && !e.repeat && this.onAction) this.onAction(a, e);
    });
    window.addEventListener('keyup', (e) => {
      this.keysDown.delete(e.code);
    });
    window.addEventListener('blur', () => {
      this.keysDown.clear();
      this.mouseDown = [false, false, false];
    });
    window.addEventListener('mousemove', (e) => {
      this.clientX = e.clientX;
      this.clientY = e.clientY;
      this.refreshMouse();
    });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      // In pixels (about 100 a notch); some browsers count lines or pages instead.
      const k = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 100 : 1;
      if (this.onWheel && e.deltaY !== 0) this.onWheel(e.deltaY * k);
    }, { passive: false });
    canvas.addEventListener('mousedown', (e) => {
      if (e.button > 2) return;
      this.mouseDown[e.button] = true;
      this.mousePressed[e.button] = true;
      e.preventDefault();
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button > 2) return;
      if (this.mouseDown[e.button]) this.mouseReleased[e.button] = true;
      this.mouseDown[e.button] = false;
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  setScale(s: number): void {
    this.scale = s;
    this.refreshMouse();
  }

  /**
   * Recompute the pointer's canvas position from where it last was in the
   * window: the canvas moves under a still mouse (the smooth camera shifts it by
   * fractions of a pixel, and zooming resizes it).
   */
  refreshMouse(): void {
    if (!this.canvas || this.clientX < 0) return;
    const r = this.canvas.getBoundingClientRect();
    this.mouseX = (this.clientX - r.left) / this.scale;
    this.mouseY = (this.clientY - r.top) / this.scale;
  }

  actionForKey(code: string): ActionName | null {
    for (const a in this.bindings) {
      if (this.bindings[a as ActionName].includes(code)) return a as ActionName;
    }
    return null;
  }

  isHeld(a: ActionName): boolean {
    for (const k of this.bindings[a]) if (this.keysDown.has(k)) return true;
    return false;
  }

  /** Build a snapshot and clear edge state. */
  frame(): InputFrame {
    this.refreshMouse();
    const pressed = new Set<ActionName>();
    const held = new Set<ActionName>();
    for (const a in this.bindings) {
      const name = a as ActionName;
      for (const k of this.bindings[name]) {
        if (this.keysPressed.has(k)) pressed.add(name);
        if (this.keysDown.has(k)) held.add(name);
      }
    }
    let mx = (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0);
    let my = (held.has('down') ? 1 : 0) - (held.has('up') ? 1 : 0);
    const l = Math.hypot(mx, my);
    if (l > 0) { mx /= l; my /= l; }
    const en = this.gameEnabled;
    const f: InputFrame = {
      moveX: en ? mx : 0,
      moveY: en ? my : 0,
      mouseX: this.mouseX,
      mouseY: this.mouseY,
      attack: en && this.mouseDown[0],
      attackPressed: en && this.mousePressed[0],
      attackReleased: this.mouseReleased[0],
      secondary: en && this.mouseDown[2],
      secondaryPressed: en && this.mousePressed[2],
      secondaryReleased: this.mouseReleased[2],
      pressed: en ? pressed : new Set(),
      held: en ? held : new Set(),
    };
    this.keysPressed.clear();
    this.mousePressed = [false, false, false];
    this.mouseReleased = [false, false, false];
    return f;
  }

  clearMouse(): void {
    this.mouseDown = [false, false, false];
  }

  keyName(code: string): string {
    if (code.startsWith('Key')) return code.slice(3);
    if (code.startsWith('Digit')) return code.slice(5);
    const map: Record<string, string> = { Space: 'Space', ShiftLeft: 'Shift', ShiftRight: 'R-Shift', Escape: 'Esc', Tab: 'Tab', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', ControlLeft: 'Ctrl', AltLeft: 'Alt', Minus: '−', Equal: '=', NumpadAdd: 'Num +', NumpadSubtract: 'Num −' };
    return map[code] ?? code;
  }

  bindingLabel(a: ActionName): string {
    return this.bindings[a].length ? this.keyName(this.bindings[a][0]) : '—';
  }
}

export const input = new Input();
