import { Application, Container, Sprite, Texture } from 'pixi.js';
import { PAL, hex } from '../gfx/color';
import { Pixmap } from '../gfx/pixmap';
import type { Game } from '../sim/game';
import { objectLit } from '../sim/light';
import { OBJ_BY_ID } from '../world/defs';
import { TILE } from '../world/tilemap';
import { ActorView } from './actorview';
import { atlas } from './atlas';
import { FX } from './fx';
import { Lighting } from './lighting';
import { QuestMarker } from './marker';
import { Viewport } from './pixiapp';
import { WeatherFX } from './weather';
import { WorldView } from './worldview';
import { renderPrefs } from './prefs';

/** Composes the world view, actors, effects, light, weather and camera. */

const FLAME_KEYS: Record<string, { scale: number; dy: number }> = {
  campfire: { scale: 1, dy: -6 }, brazier: { scale: 0.9, dy: -12 }, hearthfire: { scale: 1.9, dy: -8 }, forge: { scale: 0.8, dy: -8 },
  cookpot: { scale: 0.8, dy: 1 }, sconce: { scale: 0.6, dy: -12 }, candles: { scale: 0.35, dy: -5 }, beacon: { scale: 2, dy: -44 },
  emberaltar: { scale: 0.7, dy: -14 }, crater: { scale: 0.8, dy: -2 }, heartpyre: { scale: 3.2, dy: -6 },
};

let flameFrames: Texture[] | null = null;
function flames(): Texture[] {
  if (flameFrames) return flameFrames;
  flameFrames = [];
  for (let f = 0; f < 4; f++) {
    const pm = new Pixmap(10, 14);
    const sway = [0, 1, 0, -1][f];
    const h = [12, 11, 13, 11][f];
    for (let y = 0; y < h; y++) {
      const t = y / h;
      const w = Math.max(1, Math.round((1 - Math.pow(t, 1.4)) * 4.5 * (y < 2 ? 0.8 : 1)));
      const cx = 5 + Math.round(sway * t);
      for (let x = cx - w; x <= cx + w - 1; x++) {
        const edge = Math.abs(x + 0.5 - cx) / w;
        const c = t > 0.75 ? PAL.ember[4] : edge > 0.65 ? PAL.ember[5] : t < 0.3 && edge < 0.4 ? PAL.ember[8] : PAL.ember[6];
        pm.set(x, 13 - y, c);
      }
    }
    pm.set(5 + sway, 13 - h - 1, PAL.ember[5]);
    flameFrames.push(atlas.add(pm, 'flame' + f));
  }
  return flameFrames;
}

export class Scene {
  readonly stage = new Container();
  readonly worldLayer: WorldView;
  readonly fx = new FX();
  readonly lighting = new Lighting();
  readonly weather = new WeatherFX();
  readonly marker = new QuestMarker();
  readonly airLayer = new Container();
  private flash = new Sprite(Texture.WHITE);
  private actorViews = new Map<number, ActorView>();
  private flameSprites = new Map<number, Sprite>();
  private flameTimer = 0;
  camX = 0;
  camY = 0;
  /** The cursor on the canvas (internal pixels), for the camera's look-ahead. Set by the app each frame. */
  mouseX = 0;
  mouseY = 0;
  /** Where world (0, 0) lands on the canvas in the last frame (whole pixels): canvas = world + origin. */
  originX = 0;
  originY = 0;
  /**
   * The fraction of a world pixel the whole-pixel world position missed the
   * camera by: the app shifts the canvas by this much, so the camera moves
   * smoothly at screen resolution while the art stays on whole pixels.
   */
  shiftX = 0;
  shiftY = 0;
  /**
   * How far the display is between the previous simulation step and the latest
   * (0..1): actors are drawn in between, so motion is smooth at any refresh rate.
   */
  alpha = 1;
  private game: Game | null = null;
  private lookAhead = { x: 0, y: 0 };

  constructor(private app: Application) {
    this.worldLayer = new WorldView();
    const w = this.worldLayer;
    w.decalLayer.addChild(this.fx.ground);
    w.overLayer.addChild(this.fx.projectiles, this.fx.trails, this.fx.rings);
    this.stage.addChild(w.root);
    this.stage.addChild(this.lighting.overlay);
    this.airLayer.addChild(this.lighting.glow, this.fx.air, this.marker.layer);
    this.stage.addChild(this.airLayer);
    this.stage.addChild(this.weather.root);
    this.flash.alpha = 0;
    this.stage.addChild(this.flash);
    flames();
  }

  attach(g: Game): void {
    this.game = g;
    this.worldLayer.setMap(g.map, g.mapId);
    for (const v of this.actorViews.values()) v.destroy();
    this.actorViews.clear();
    for (const s of this.flameSprites.values()) s.destroy();
    this.flameSprites.clear();
    this.fx.clear();
    this.fx.attach(g);
    this.marker.reset();
    this.camX = g.player.x;
    this.camY = g.player.y;
  }

  /** Called after the game changes maps. */
  remap(): void {
    if (!this.game) return;
    const g = this.game;
    this.worldLayer.setMap(g.map, g.mapId);
    for (const v of this.actorViews.values()) v.destroy();
    this.actorViews.clear();
    for (const s of this.flameSprites.values()) s.destroy();
    this.flameSprites.clear();
    this.fx.clear();
    this.marker.reset();
    this.camX = g.player.x;
    this.camY = g.player.y;
  }

  update(dt: number, vp: Viewport, t: number): void {
    const g = this.game;
    if (!g) return;
    const p = g.player;
    // Camera: follow the player and lean toward the cursor. The lean is a share of the cursor's
    // distance from the middle of the screen (40% at the default setting, so up to 40% of the way
    // to the edge); it is measured on screen, not in the world, so moving the camera never feeds
    // back into it. Easing is exponential per rendered frame, so it is the same at any frame rate.
    const la = Math.max(0, renderPrefs.lookAhead) * 0.4;
    const halfW = vp.w / 2, halfH = vp.h / 2;
    const mx = Math.max(-halfW, Math.min(halfW, this.mouseX - halfW)), my = Math.max(-halfH, Math.min(halfH, this.mouseY - halfH));
    const ease = (rate: number) => 1 - Math.exp(-rate * dt);
    this.lookAhead.x += (mx * la - this.lookAhead.x) * ease(9);
    this.lookAhead.y += (my * la - this.lookAhead.y) * ease(9);
    const px = p.prevX + (p.x - p.prevX) * this.alpha, py = p.prevY + (p.y - p.prevY) * this.alpha;
    const tx = px + this.lookAhead.x, ty = py - 8 + this.lookAhead.y;
    this.camX += (tx - this.camX) * ease(12);
    this.camY += (ty - this.camY) * ease(12);
    const sh = this.fx.shake * renderPrefs.shake;
    const sx = sh > 0 ? (Math.random() - 0.5) * sh * 2 : 0, sy = sh > 0 ? (Math.random() - 0.5) * sh * 2 : 0;
    const cx = this.camX + sx, cy = this.camY + sy;
    this.worldLayer.openDoors = this.openDoors(g);
    this.worldLayer.update(cx, cy, vp.w, vp.h, p.x, p.y, 5, vp.seeW + 2, vp.seeH + 2);
    const root = this.worldLayer.root.position;
    this.airLayer.position.copyFrom(root);
    this.originX = root.x;
    this.originY = root.y;
    // The world sits on whole pixels; the canvas makes up the remaining fraction (see pixiapp).
    this.shiftX = (halfW - cx) - root.x;
    this.shiftY = (halfH - cy) - root.y;
    // Screen-space layers (light, weather) use the same whole-pixel camera as the world.
    const rcx = halfW - root.x, rcy = halfH - root.y;
    this.syncActors(dt, t, g, vp);
    this.updateFlames(g, vp, dt, t);
    this.fx.update(dt, g);
    this.marker.update(dt, g, cx, cy, vp.seeW, vp.seeH, px, py, t);
    this.lighting.update(this.app.renderer, g, rcx, rcy, vp.w, vp.h, t);
    this.lighting.overlay.position.set(0, 0);
    this.weather.update(dt, g, rcx, rcy, vp.w, vp.h);
    this.flash.width = vp.w;
    this.flash.height = vp.h;
    this.flash.tint = this.fx.flashColor;
    this.flash.alpha = this.fx.flashAlpha;
    // Dread distortion: vignette pulse via flash at high dread.
    if (g.ps.dread >= 75 && Math.random() < dt * 0.4) this.fx.flashAlpha = Math.max(this.fx.flashAlpha, 0.08), this.fx.flashColor = 0x301040;
  }

  private openDoors(g: Game): Set<number> {
    const s = new Set<number>();
    for (const a of g.actors) {
      if (a.dead) continue;
      const tx = Math.floor(a.x / TILE), ty = Math.floor(a.y / TILE);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const x = tx + dx, y = ty + dy;
        if (!g.map.inBounds(x, y)) continue;
        const i = y * g.map.w + x;
        const o = g.map.obj[i];
        if (o && OBJ_BY_ID[o].key === 'door') s.add(i);
      }
    }
    return s;
  }

  private syncActors(dt: number, t: number, g: Game, vp: Viewport): void {
    const seen = new Set<number>();
    // Cull views well outside the view (it grows when zoomed out).
    const cullX = vp.w / 2 + 100, cullY = vp.h / 2 + 100;
    for (const a of g.actors) {
      seen.add(a.id);
      let v = this.actorViews.get(a.id);
      if (!v) {
        v = new ActorView(a, this.worldLayer.shadowLayer, this.worldLayer.sorted);
        this.actorViews.set(a.id, v);
      }
      const far = Math.abs(a.x - this.camX) > cullX || Math.abs(a.y - this.camY) > cullY;
      v.container.visible = !far && !a.hidden;
      v.shadow.visible = !far && !a.hidden && !a.dead;
      if (!far) v.update(dt, t, this.alpha);
      if (a.dead && a.deathTime > 0) {
        const age = g.simTime - a.deathTime;
        v.container.alpha = Math.max(0, 1 - Math.max(0, age - 5) / 3);
      }
    }
    for (const [id, v] of this.actorViews) {
      if (!seen.has(id)) { v.destroy(); this.actorViews.delete(id); }
    }
  }

  private updateFlames(g: Game, vp: Viewport, dt: number, t: number): void {
    this.flameTimer -= dt;
    const frames = flames();
    if (this.flameTimer <= 0) {
      this.flameTimer = 0.25;
      const seen = new Set<number>();
      const map = g.map;
      const x0 = Math.floor((this.camX - vp.w / 2 - 32) / TILE), x1 = Math.ceil((this.camX + vp.w / 2 + 32) / TILE);
      const y0 = Math.floor((this.camY - vp.h / 2 - 32) / TILE), y1 = Math.ceil((this.camY + vp.h / 2 + 64) / TILE);
      for (let ty = y0; ty <= y1; ty++) {
        if (ty < 0 || ty >= map.h) continue;
        for (let tx = x0; tx <= x1; tx++) {
          if (tx < 0 || tx >= map.w) continue;
          const i = ty * map.w + tx;
          const o = map.obj[i];
          if (!o) continue;
          const def = OBJ_BY_ID[o];
          const fk = FLAME_KEYS[def.key];
          if (!fk || !objectLit(g, o, i)) continue;
          seen.add(i);
          if (!this.flameSprites.has(i)) {
            const s = new Sprite(frames[0]);
            s.anchor.set(0.5, 1);
            s.scale.set(fk.scale);
            s.position.set(tx * TILE + 8, ty * TILE + 13 + fk.dy);
            s.zIndex = ty * TILE + 13.5;
            s.blendMode = 'add';
            this.worldLayer.sorted.addChild(s);
            this.flameSprites.set(i, s);
          }
        }
      }
      for (const [i, s] of this.flameSprites) if (!seen.has(i)) { s.destroy(); this.flameSprites.delete(i); }
    }
    let k = 0;
    for (const s of this.flameSprites.values()) {
      s.texture = frames[Math.floor(t * 10 + k * 1.7) % 4];
      k++;
      if (Math.random() < dt * 3) this.fx.burst(s.x, s.y - 8 * s.scale.y, 1, 'ember', 14, 0.9);
    }
  }
}

export { hex };
