import { Container, Sprite, Texture } from 'pixi.js';
import { PAL, hex } from '../gfx/color';
import { Pixmap } from '../gfx/pixmap';
import type { Game } from '../sim/game';
import { atlas } from './atlas';
import { renderPrefs } from './prefs';

/**
 * The quest marker. Over the tracked objective, when it is on screen, a gold
 * diamond floats (higher over a person than over a place). When it is off
 * screen, a small gold arrow at the player's feet points the way. Both fade
 * in and out, and the arrow swings round smoothly, so nothing snaps. It is
 * drawn in the air layer, above the night's darkness.
 */

/** The arrow is drawn ahead of time in this many directions: a rotated sprite this small breaks up. */
const ARROW_DIRS = 32;

let tex: { diamond: Texture; arrows: Texture[]; glow: Texture } | null = null;
function textures(): { diamond: Texture; arrows: Texture[]; glow: Texture } {
  if (tex) return tex;
  const g = PAL.gold;
  // A lozenge, lit from the top left.
  const d = new Pixmap(11, 11);
  for (let y = 0; y < 9; y++) {
    const half = 4 - Math.abs(y - 4);
    for (let x = 4 - half; x <= 4 + half; x++) {
      const c = x + y < 6 ? g[6] : x <= 4 && y <= 4 ? g[5] : x > 4 && y > 4 ? g[3] : g[4];
      d.set(x + 1, y + 1, c);
    }
  }
  d.outline(PAL.ink);
  // A dart, turned to each direction and filled pixel by pixel, lit on its upper flank.
  const arrows: Texture[] = [];
  const dart = [[5.5, 0], [-4.5, -3.3], [-2.4, 0], [-4.5, 3.3]];
  for (let k = 0; k < ARROW_DIRS; k++) {
    const an = (k / ARROW_DIRS) * Math.PI * 2, c = Math.cos(an), s = Math.sin(an);
    const pts = dart.flatMap(([x, y]) => [6.5 + x * c - y * s, 6.5 + x * s + y * c]);
    const a = new Pixmap(13, 13);
    a.poly(pts, (x, y) => ((x - 6.5) * -s + (y - 6.5) * c < 0 ? g[6] : g[4]));
    a.outline(PAL.ink);
    arrows.push(atlas.add(a, 'qm:arrow' + k));
  }
  const gl = new Pixmap(16, 16);
  gl.ellipse(8, 8, 7.5, 7.5, (_x, _y, nx, ny) => {
    const r = Math.sqrt(nx * nx + ny * ny);
    return hex('#ffffff', Math.round((1 - r) * (1 - r) * 200));
  });
  tex = { diamond: atlas.add(d, 'qm:diamond'), arrows, glow: atlas.add(gl, 'qm:glow') };
  return tex;
}

/** How high the diamond floats over what it marks (world pixels). */
const LIFT = { npc: 30, place: 16, item: 12 };
/** The arrow's distance from the player's middle (an ellipse, as the ground is seen at a slant). */
const ARROW_R = 22;

export class QuestMarker {
  readonly layer = new Container();
  private diamond: Sprite;
  private glow: Sprite;
  private arrow: Sprite;
  /** Eased opacity of the diamond and the arrow. */
  private dA = 0;
  private aA = 0;
  /** The arrow's drawn direction, easing toward the objective's. */
  private ang = 0;
  private fresh = true;
  private lastX = 0;
  private lastY = 0;
  private lastLift = 16;

  constructor() {
    const t = textures();
    this.glow = new Sprite(t.glow);
    this.glow.anchor.set(0.5);
    this.glow.tint = 0xffc860;
    this.glow.blendMode = 'add';
    this.diamond = new Sprite(t.diamond);
    this.diamond.anchor.set(0.5, 1);
    this.arrow = new Sprite(t.arrows[0]);
    this.arrow.anchor.set(0.5);
    this.layer.addChild(this.glow, this.diamond, this.arrow);
    this.hideAll();
  }

  private hideAll(): void {
    this.glow.visible = this.diamond.visible = this.arrow.visible = false;
  }

  /** A new map or game: start hidden (the last spot belongs to the old map). */
  reset(): void {
    this.dA = this.aA = 0;
    this.fresh = true;
    this.hideAll();
  }

  /**
   * camX/camY and seeW/seeH: the middle and size of the world the window
   * shows; px/py: where the player is drawn this frame.
   */
  update(dt: number, g: Game, camX: number, camY: number, seeW: number, seeH: number, px: number, py: number, t: number): void {
    const target = renderPrefs.questMarker && !g.player.dead ? g.compassTarget?.() ?? null : null;
    const ease = (rate: number) => 1 - Math.exp(-rate * dt);
    let wantD = 0, wantA = 0;
    if (target) {
      this.lastX = target.x;
      this.lastY = target.y;
      this.lastLift = LIFT[target.kind ?? 'place'];
      // On screen (with a margin, so the diamond is never half off the edge).
      const on = Math.abs(target.x - camX) < seeW / 2 - 10 && Math.abs(target.y - this.lastLift - camY) < seeH / 2 - 14;
      const far = Math.hypot(target.x - px, target.y - py) > 40;
      wantD = on ? 1 : 0;
      wantA = !on && far ? (g.player.combatTimer < 3 ? 0.35 : 0.9) : 0;
      const a = Math.atan2(target.y - py, target.x - px);
      if (this.fresh) { this.ang = a; this.fresh = false; }
      // Turn along the shorter way round.
      let da = a - this.ang;
      da -= Math.round(da / (Math.PI * 2)) * Math.PI * 2;
      this.ang += da * ease(10);
    }
    this.dA += (wantD - this.dA) * ease(wantD > this.dA ? 5 : 8);
    this.aA += (wantA - this.aA) * ease(wantA > this.aA ? 4 : 8);
    if (this.dA < 0.01 && this.aA < 0.01) {
      this.dA = this.aA = 0;
      if (!target) this.fresh = true;
      this.hideAll();
      return;
    }
    // The diamond stays where it last was while it fades (the objective may have just changed).
    const bob = Math.round(Math.sin(t * 2.2) * 1.2);
    const dx = Math.round(this.lastX), dy = Math.round(this.lastY - this.lastLift + bob);
    this.diamond.visible = this.glow.visible = this.dA > 0.01;
    this.diamond.position.set(dx, dy);
    this.diamond.alpha = this.dA;
    this.glow.position.set(dx, dy - 5);
    this.glow.alpha = this.dA * (0.55 + Math.sin(t * 2.2) * 0.15);
    this.arrow.visible = this.aA > 0.01;
    this.arrow.position.set(Math.round(px + Math.cos(this.ang) * ARROW_R), Math.round(py - 7 + Math.sin(this.ang) * ARROW_R * 0.72));
    const k = ((Math.round((this.ang / (Math.PI * 2)) * ARROW_DIRS) % ARROW_DIRS) + ARROW_DIRS) % ARROW_DIRS;
    this.arrow.texture = textures().arrows[k];
    this.arrow.alpha = this.aA;
  }
}
