import { Container, RenderTexture, Renderer, Sprite, Texture } from 'pixi.js';
import { BIOME_BY_ID } from '../data/biomes';
import type { Game } from '../sim/game';

/**
 * Light map: ambient darkness with additive light sprites, rendered at half
 * resolution (chunky pixel light) and multiplied over the world.
 */
let gradTex: Texture | null = null;
function gradient(): Texture {
  if (gradTex) return gradTex;
  const S = 128;
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = S;
  const ctx = cv.getContext('2d')!;
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.75)');
  g.addColorStop(0.7, 'rgba(255,255,255,0.25)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  gradTex = Texture.from(cv);
  gradTex.source.scaleMode = 'linear';
  return gradTex;
}

export class Lighting {
  readonly overlay = new Sprite();
  readonly glow = new Container();
  private rt: RenderTexture | null = null;
  private layer = new Container();
  private lights = new Container();
  private darks = new Container();
  private pool: Sprite[] = [];
  private darkPool: Sprite[] = [];
  private glowPool: Sprite[] = [];
  private w = 0;
  private h = 0;
  ambientRGB: [number, number, number] = [1, 1, 1];

  constructor() {
    this.overlay.blendMode = 'multiply';
    this.glow.blendMode = 'add';
    // Darkness auras are drawn after every light, so they swallow light as well as ambient.
    this.layer.addChild(this.lights, this.darks);
  }

  private ensure(vw: number, vh: number): void {
    const w = Math.ceil(vw / 2), h = Math.ceil(vh / 2);
    if (this.rt && w === this.w && h === this.h) return;
    this.rt?.destroy(true);
    this.rt = RenderTexture.create({ width: w, height: h, scaleMode: 'nearest' });
    this.w = w;
    this.h = h;
    this.overlay.texture = this.rt;
    this.overlay.scale.set(2);
  }

  /** Ambient light colour from time, biome grade, weather and depth. */
  computeAmbient(g: Game): [number, number, number] {
    if (g.inDungeon) return [0.07, 0.06, 0.09];
    const r = g.currentRegion();
    const b = r ? BIOME_BY_ID[r.biome] : BIOME_BY_ID[1];
    const day = g.time.daylight * b.daylight;
    const wl = g.weatherLight();
    const moon = 0.55 + g.time.moonlight * 0.7;
    const out: [number, number, number] = [0, 0, 0];
    for (let i = 0; i < 3; i++) {
      const night = b.grade.night[i] * moon * (0.7 + wl * 0.3);
      const d = b.grade.day[i] * wl;
      out[i] = night + (d - night) * day;
    }
    // Dusk and dawn warmth.
    const h = g.time.hourOfDay;
    const warm = Math.max(0, 1 - Math.abs(h - 19.2) / 1.6) + Math.max(0, 1 - Math.abs(h - 6.2) / 1.4);
    out[0] += warm * 0.12;
    out[1] += warm * 0.03;
    out[2] -= warm * 0.04;
    if (g.weather.kind === 'emberstorm') { out[0] += 0.08 * g.weather.intensity; out[2] -= 0.05 * g.weather.intensity; }
    if (g.weather.kind === 'gloammist') { out[0] -= 0.04 * g.weather.intensity; out[2] += 0.04 * g.weather.intensity; }
    return out.map((v) => Math.max(0.02, Math.min(1.1, v))) as [number, number, number];
  }

  update(renderer: Renderer, g: Game, camX: number, camY: number, vw: number, vh: number, t: number): void {
    this.ensure(vw, vh);
    const amb = this.computeAmbient(g);
    this.ambientRGB = amb;
    const ox = camX - vw / 2, oy = camY - vh / 2;
    let used = 0, glowUsed = 0, darkUsed = 0;
    const dark = (amb[0] + amb[1] + amb[2]) / 3;
    for (const l of g.lights) {
      const sx = l.x - ox, sy = l.y - oy;
      if (sx < -l.r || sy < -l.r || sx > vw + l.r || sy > vh + l.r) continue;
      if (l.dark) {
        let d = this.darkPool[darkUsed];
        if (!d) {
          d = new Sprite(gradient());
          d.anchor.set(0.5);
          d.blendMode = 'multiply';
          this.darkPool.push(d);
          this.darks.addChild(d);
        }
        darkUsed++;
        d.visible = true;
        d.position.set(sx / 2, sy / 2);
        d.scale.set((l.r * 2) / 128 / 2);
        const keep = Math.round(255 * (1 - l.i));
        d.tint = (keep << 16) | (keep << 8) | keep;
        d.alpha = 1;
        continue;
      }
      let s = this.pool[used];
      if (!s) {
        s = new Sprite(gradient());
        s.anchor.set(0.5);
        s.blendMode = 'add';
        this.pool.push(s);
        this.lights.addChild(s);
      }
      used++;
      s.visible = true;
      const flick = 1 + Math.sin(t * 13 + l.x * 0.1) * l.flicker * 0.5 + Math.sin(t * 7.3 + l.y) * l.flicker * 0.3;
      const r = l.r * flick;
      s.position.set(sx / 2, sy / 2);
      s.scale.set((r * 2) / 128 / 2);
      s.tint = l.color;
      s.alpha = Math.min(1, l.i);
      // Additive glow over the scene for strong lights when it is dark.
      if (dark < 0.6 && l.r >= 3 * 16) {
        let gs = this.glowPool[glowUsed];
        if (!gs) {
          gs = new Sprite(gradient());
          gs.anchor.set(0.5);
          gs.blendMode = 'add';
          this.glowPool.push(gs);
          this.glow.addChild(gs);
        }
        glowUsed++;
        gs.visible = true;
        gs.position.set(l.x, l.y);
        gs.scale.set((r * 1.1) / 128);
        gs.tint = l.color;
        gs.alpha = (0.6 - dark) * 0.22 * Math.min(1, l.i);
      }
    }
    for (let i = used; i < this.pool.length; i++) this.pool[i].visible = false;
    for (let i = glowUsed; i < this.glowPool.length; i++) this.glowPool[i].visible = false;
    for (let i = darkUsed; i < this.darkPool.length; i++) this.darkPool[i].visible = false;
    renderer.render({
      container: this.layer,
      target: this.rt!,
      clear: true,
      clearColor: [amb[0], amb[1], amb[2], 1],
    });
  }
}
