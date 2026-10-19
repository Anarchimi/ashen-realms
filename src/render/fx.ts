import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import { renderPrefs } from './prefs';
import { RARITY_COLORS, hex, PAL } from '../gfx/color';
import { renderText } from '../gfx/font';
import { Pixmap } from '../gfx/pixmap';
import { CREATURE_BY_ID, CreatureAttack } from '../data/creatures';
import { guardLeft, guardMax, guardUp } from '../sim/combat';
import type { Game } from '../sim/game';
import type { Actor } from '../sim/actor';
import { ELEMENT_COLORS, Element } from '../sim/types';
import { TILE } from '../world/tilemap';
import { atlas } from './atlas';
import { ICON, iconKey, itemIcon } from './art/icons';
import { dreadSystem } from '../sim/dread';
import { exploreSystem } from '../sim/explore';
import { mimicTell } from '../sim/mimic';

let emberTex: Texture | null = null;
/** A fallen ember: a shard of the sun, gold-white at the heart. */
function emberTexture(): Texture {
  if (emberTex) return emberTex;
  const pm = new Pixmap(9, 13);
  pm.poly([4, 0, 8, 6, 5, 12, 1, 7], (x) => (x < 4 ? PAL.gold[6] : PAL.ember[5]));
  pm.line(4, 1, 4, 10, PAL.gold[8]);
  pm.outline(PAL.ink);
  emberTex = atlas.add(pm, 'emberfall');
  return emberTex;
}

let umbralTex: Texture | null = null;
/** An Umbral cache: a small coffer wrapped in shadow, with a violet seam. */
function umbralTexture(): Texture {
  if (umbralTex) return umbralTex;
  const pm = new Pixmap(14, 12);
  const g = PAL.gloam;
  pm.rect(1, 4, 12, 7, g[2]);
  pm.rect(1, 4, 12, 2, g[3]);
  pm.rect(2, 2, 10, 2, g[3]);
  pm.rect(3, 1, 8, 1, g[4]);
  pm.hline(1, 12, 6, g[6]);
  pm.set(7, 7, g[8]); pm.set(6, 7, g[7]); pm.set(8, 7, g[7]);
  pm.outline(PAL.ink);
  umbralTex = atlas.add(pm, 'umbralcache');
  return umbralTex;
}

/** Short-lived visual effects driven by game events. */

interface Particle {
  sprite: Sprite;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  max: number;
  grav: number;
  drag: number;
  fade: boolean;
  shrink: boolean;
  active: boolean;
}

interface Floater {
  sprite: Sprite;
  x: number;
  y: number;
  vy: number;
  life: number;
  max: number;
}

interface Trail {
  actor: Actor;
  angle: number;
  arc: number;
  reach: number;
  dir: number;
  t: number;
  dur: number;
  thrust: boolean;
  heavy: boolean;
  color: number;
}

interface Ring {
  x: number;
  y: number;
  r: number;
  t: number;
  dur: number;
  color: number;
}

const tex: Record<string, Texture> = {};
function particleTextures(): void {
  if (tex.dot) return;
  const W = hex('#ffffff');
  tex.px = atlas.add(new Pixmap(1, 1).fill(W), 'p:px');
  tex.dot = atlas.add(new Pixmap(2, 2).fill(W), 'p:dot');
  const soft = new Pixmap(3, 3);
  soft.set(1, 0, W); soft.set(0, 1, W); soft.set(1, 1, W); soft.set(2, 1, W); soft.set(1, 2, W);
  tex.soft = atlas.add(soft, 'p:soft');
  const puff = new Pixmap(5, 5);
  puff.circle(2.5, 2.5, 2.4, hex('#ffffff', 160));
  puff.circle(2.5, 2.5, 1.4, hex('#ffffff', 220));
  tex.puff = atlas.add(puff, 'p:puff');
  const spark = new Pixmap(3, 1).fill(W);
  tex.spark = atlas.add(spark, 'p:spark');
}

const numberCache = new Map<string, Texture>();
function numberTexture(text: string, color: number, big: boolean): Texture {
  const key = `${text}|${color}|${big ? 1 : 0}`;
  let t = numberCache.get(key);
  if (!t) {
    const r = (color >> 16) & 255, g = (color >> 8) & 255, b = color & 255;
    const pm = renderText(text, (255 << 24 | b << 16 | g << 8 | r) >>> 0, PAL.ink, 1);
    t = atlas.add(pm, 'num:' + key);
    if (numberCache.size > 600) numberCache.clear();
    numberCache.set(key, t);
  }
  return t;
}

const iconTex = new Map<string, Texture>();
export function itemIconTexture(it: import('../sim/items').Item): Texture {
  const k = iconKey(it);
  let t = iconTex.get(k);
  if (!t) {
    t = atlas.add(itemIcon(it), 'icon:' + k);
    iconTex.set(k, t);
  }
  return t;
}

const projTex = new Map<string, Texture>();
function projectileTexture(sprite: string, color: number): Texture {
  const key = sprite + ':' + color;
  let t = projTex.get(key);
  if (t) return t;
  let pm: Pixmap;
  const c = hex(color);
  switch (sprite) {
    case 'arrow': case 'firearrow': {
      pm = new Pixmap(12, 3);
      pm.hline(0, 9, 1, PAL.wood[4]);
      pm.set(10, 1, PAL.steel[5]); pm.set(11, 1, PAL.steel[6]); pm.set(10, 0, PAL.steel[4]); pm.set(10, 2, PAL.steel[4]);
      pm.set(0, 0, PAL.ash[6]); pm.set(0, 2, PAL.ash[6]); pm.set(1, 0, PAL.ash[5]); pm.set(1, 2, PAL.ash[5]);
      if (sprite === 'firearrow') { pm.set(11, 0, PAL.ember[6]); pm.set(11, 2, PAL.ember[6]); }
      break;
    }
    case 'bolt': {
      pm = new Pixmap(10, 3);
      pm.hline(0, 7, 1, PAL.wood[3]);
      pm.set(8, 1, PAL.steel[6]); pm.set(9, 1, PAL.steel[6]); pm.set(8, 0, PAL.steel[4]); pm.set(8, 2, PAL.steel[4]);
      break;
    }
    case 'knife': {
      pm = new Pixmap(7, 3);
      pm.hline(0, 2, 1, PAL.leather[3]); pm.hline(3, 6, 1, PAL.steel[5]); pm.set(3, 0, PAL.steel[3]);
      break;
    }
    case 'thorn': {
      pm = new Pixmap(7, 3);
      pm.hline(0, 6, 1, PAL.moss[4]); pm.set(6, 1, PAL.moss[6]); pm.set(2, 0, PAL.moss[3]);
      break;
    }
    case 'web': {
      pm = new Pixmap(7, 7);
      pm.line(0, 0, 6, 6, hex('#d8d0c8')); pm.line(6, 0, 0, 6, hex('#d8d0c8')); pm.line(3, 0, 3, 6, hex('#d8d0c8')); pm.line(0, 3, 6, 3, hex('#d8d0c8'));
      break;
    }
    case 'bomb_fire': case 'bomb_frost': case 'bomb_flash': case 'bomb_oil': {
      pm = new Pixmap(6, 6);
      const col = sprite === 'bomb_fire' ? PAL.ember[4] : sprite === 'bomb_frost' ? PAL.frost[4] : sprite === 'bomb_flash' ? PAL.gold[5] : hex('#8a6a20');
      pm.circle(3, 3, 2.6, col);
      pm.set(2, 2, hex('#ffffff'));
      pm.outline(PAL.ink);
      break;
    }
    default: {
      // Magic orb in the projectile's colour.
      pm = new Pixmap(7, 7);
      pm.circle(3.5, 3.5, 3.2, c);
      pm.circle(3.5, 3.5, 1.8, hex('#ffffff', 230));
      break;
    }
  }
  t = atlas.add(pm, 'proj:' + key);
  projTex.set(key, t);
  return t;
}

const glowTex: Record<string, Texture> = {};
function glowTexture(): Texture {
  if (!glowTex.g) {
    const pm = new Pixmap(16, 16);
    pm.ellipse(8, 8, 7.5, 7.5, (_x, _y, nx, ny) => {
      const d = Math.sqrt(nx * nx + ny * ny);
      return hex('#ffffff', Math.round((1 - d) * (1 - d) * 255));
    });
    glowTex.g = atlas.add(pm, 'glow16');
  }
  return glowTex.g;
}

const ELEMENT_PARTICLE: Record<string, number> = {
  physical: 0xd8d0c0, fire: 0xff8a30, frost: 0xa8e0ff, storm: 0xc8c0ff, venom: 0x9ad040, radiance: 0xffe8a0, gloam: 0xb050e0,
  blood: 0xa02020, bone: 0xd8d0b8, ichor: 0x6a2a8a, spark: 0xffd080, light: 0xfff0c0, ember: 0xffa040, dust: 0x8a7a68,
};

export class FX {
  readonly ground = new Container();
  readonly air = new Container();
  readonly projectiles = new Container();
  readonly telegraphs = new Graphics();
  readonly trails = new Graphics();
  readonly rings = new Graphics();
  private particles: Particle[] = [];
  /** Inactive particles ready for reuse (spawning must not scan the whole pool). */
  private freeParticles: Particle[] = [];
  private floaters: Floater[] = [];
  private barks: { sprite: Sprite; actor: Actor; life: number }[] = [];
  private trailList: Trail[] = [];
  private ringList: Ring[] = [];
  private projSprites = new Map<number, Sprite>();
  private dropSprites = new Map<number, { icon: Sprite; glow: Sprite; beam: Graphics | null }>();
  private surfaceSprites = new Map<number, Sprite>();
  private umbralSprites = new Map<string, { body: Sprite; glow: Sprite }>();
  private emberSprite: { body: Sprite; glow: Sprite } | null = null;
  private streaks: { x: number; y: number; t: number }[] = [];
  shake = 0;
  flashColor = 0xffffff;
  flashAlpha = 0;
  game: Game | null = null;
  private arcs: { x1: number; y1: number; x2: number; y2: number; color: number; t: number }[] = [];
  private unsub: (() => void)[] = [];

  constructor() {
    particleTextures();
    this.ground.addChild(this.telegraphs);
  }

  attach(g: Game): void {
    this.detach();
    this.game = g;
    const e = g.events;
    this.unsub.push(
      e.on('arc', (a) => this.arcs.push({ ...a, t: 0 })),
      e.on('bark', (b) => this.bark(b.actor, b.text)),
      e.on('hit', (h) => this.onHit(h.target, h.amount, h.crit, h.element, h.blocked, h.dot, h.attackerId === g.player.id)),
      e.on('heal', (h) => { if (h.amount >= 2 && h.target.isPlayer) this.number(h.target.x, h.target.y - 26, '+' + Math.round(h.amount), 0x80e080, false); }),
      e.on('death', (d) => this.onDeath(d.actor)),
      e.on('swing', (s) => this.trailList.push({ actor: s.actor, angle: s.angle, arc: s.arc, reach: s.reach, dir: s.dir, t: 0, dur: Math.max(0.1, s.dur + 0.08), thrust: s.thrust, heavy: s.heavy, color: s.actor.isPlayer ? 0xf0e8d8 : 0xffc0a0 })),
      e.on('explosion', (x) => this.explosion(x.x, x.y, x.radius, x.element)),
      e.on('parry', (p) => { this.burst(p.actor.x, p.actor.y - 10, 14, 'spark', 90, 0.35); this.ring(p.actor.x, p.actor.y - 8, 18, 0.25, 0xfff0c0); this.shake = Math.max(this.shake, 3); }),
      e.on('block', (b) => {
        const bx = b.actor.x + Math.cos(b.actor.facing) * 8, by = b.actor.y - 10 + Math.sin(b.actor.facing) * 6;
        this.burst(bx, by, b.broken ? 18 : 6, 'spark', b.broken ? 110 : 60, b.broken ? 0.45 : 0.25);
        if (b.broken) { this.ring(bx, by, 16, 0.3, 0xffc070); this.shake = Math.max(this.shake, 2.5); }
      }),
      e.on('callout', (c) => this.number(c.x, c.y, c.text, c.color, true, 1.1)),
      e.on('streak', (s) => this.streaks.push({ x: s.x, y: s.y, t: 0 })),
      e.on('dodge', (d) => {
        if (d.perfect) { this.ring(d.actor.x, d.actor.y - 8, 20, 0.35, 0xffb050); this.number(d.actor.x, d.actor.y - 32, 'PERFECT', 0xffc060, true); }
        else this.burst(d.actor.x, d.actor.y, 4, 'dust', 30, 0.4, true);
      }),
      e.on('shake', (s) => { this.shake = Math.max(this.shake, s.amount); }),
      e.on('flash', (f) => { this.flashColor = f.color; this.flashAlpha = Math.max(this.flashAlpha, f.alpha * renderPrefs.flashes); }),
      e.on('xp', (x) => this.number(x.x, x.y, `+${x.amount} XP`, 0xb8a0ff, false, 1.4)),
      e.on('silver', (s) => this.number(s.x, s.y - 10, `+${s.amount}`, 0xe0d8c0, false)),
      e.on('ember', (m) => this.burst(m.x, m.y - 6, 6, 'ember', 40, 0.6)),
      e.on('flare', (f) => { this.ring(f.x, f.y - 8, f.radius, 0.45, 0xfff0c0); this.burst(f.x, f.y - 8, 30, 'light', 160, 0.7); }),
      e.on('levelup', () => { const p = g.player; this.ring(p.x, p.y - 8, 40, 0.8, 0xffd070); this.burst(p.x, p.y - 10, 40, 'light', 80, 1.2); }),
      e.on('status', (s) => {
        if (!s.applied) return;
        if (s.id === 'frozen') this.burst(s.target.x, s.target.y - 10, 10, 'frost', 40, 0.6);
        if (s.id === 'stunned') this.number(s.target.x, s.target.y - 34, 'STUN', 0xf0e0a0, false, 0.8);
      }),
    );
  }

  detach(): void {
    for (const u of this.unsub) u();
    this.unsub = [];
  }

  // ---------------------------------------------------------------- spawning
  private spawn(textureKey: string, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, color: number, layer: 'air' | 'ground' = 'air', grav = 0, drag = 2): void {
    let p = this.freeParticles.pop();
    if (!p) {
      if (this.particles.length > 1400) return;
      const s = new Sprite();
      s.anchor.set(0.5);
      p = { sprite: s, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, grav: 0, drag: 2, fade: true, shrink: false, active: false };
      this.particles.push(p);
    }
    p.sprite.texture = tex[textureKey] ?? tex.dot;
    p.sprite.tint = color;
    p.sprite.alpha = 1;
    p.sprite.scale.set(1);
    p.sprite.visible = true;
    p.sprite.blendMode = color === ELEMENT_PARTICLE.blood || color === ELEMENT_PARTICLE.dust ? 'normal' : 'add';
    const parent = layer === 'air' ? this.air : this.ground;
    if (p.sprite.parent !== parent) parent.addChild(p.sprite);
    Object.assign(p, { x, y, z, vx, vy, vz, life, max: life, grav, drag, active: true });
  }

  burst(x: number, y: number, n: number, kind: string, speed: number, life: number, ground = false): void {
    const color = ELEMENT_PARTICLE[kind] ?? 0xffffff;
    const key = kind === 'dust' ? 'puff' : kind === 'spark' ? 'spark' : kind === 'blood' || kind === 'bone' ? 'dot' : 'soft';
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = speed * (0.3 + Math.random() * 0.7);
      this.spawn(key, x, y, 0, Math.cos(a) * s, Math.sin(a) * s * 0.6, kind === 'blood' || kind === 'bone' ? 30 + Math.random() * 50 : 0,
        life * (0.6 + Math.random() * 0.6), color, ground ? 'ground' : 'air', kind === 'blood' || kind === 'bone' ? 160 : kind === 'ember' || kind === 'light' ? -20 : 0);
    }
  }

  /** A short line of speech above an actor (own texture, freed when it fades). */
  bark(actor: Actor, text: string): void {
    for (const b of this.barks) if (b.actor === actor) b.life = Math.min(b.life, 0.2);
    const t = renderText(text, hex('#f0e8d8'), PAL.ink, 1);
    const pm = new Pixmap(t.w + 4, t.h + 3);
    pm.rect(1, 0, t.w + 2, t.h + 1, hex('#100c10', 210));
    pm.rect(0, 1, t.w + 4, t.h - 1, hex('#100c10', 210));
    pm.blit(t, 2, 1);
    pm.set((t.w + 4) >> 1, t.h + 1, hex('#100c10', 210));
    const s = new Sprite(Texture.from(pm.toCanvas()));
    s.anchor.set(0.5, 1);
    this.air.addChild(s);
    this.barks.push({ sprite: s, actor, life: Math.min(5, 2 + text.length * 0.06) });
  }

  number(x: number, y: number, text: string, color: number, big: boolean, life = 0.9): void {
    const s = new Sprite(numberTexture(text, color, big));
    s.anchor.set(0.5, 1);
    if (big) s.scale.set(1);
    this.air.addChild(s);
    this.floaters.push({ sprite: s, x: x + (Math.random() - 0.5) * 6, y, vy: big ? -34 : -26, life, max: life });
  }

  ring(x: number, y: number, r: number, dur: number, color: number): void {
    this.ringList.push({ x, y, r, t: 0, dur, color });
  }

  private onHit(t: Actor, amount: number, crit: boolean, el: Element, blocked: boolean, dot: boolean, byPlayer: boolean): void {
    const shown = Math.round(amount);
    if (shown <= 0 && !blocked) return;
    const color = t.isPlayer ? 0xff6060 : dot ? 0xc8b8a8 : crit ? 0xffd040 : (el !== 'physical' ? Number('0x' + ELEMENT_COLORS[el].slice(1)) : 0xf0ece4);
    if (renderPrefs.damageNumbers && (!dot || shown >= 3)) this.number(t.x, t.y - 22 - Math.random() * 6, blocked && shown <= 0 ? 'BLOCK' : crit ? `${shown}!` : String(shown), color, crit, crit ? 1.1 : 0.8);
    if (dot) return;
    const kind = t.family === 'undead' || t.family === 'construct' ? 'bone' : t.family === 'gloam' ? 'ichor' : t.family === 'elemental' ? 'ember' : t.family === 'plant' ? 'dust' : 'blood';
    this.burst(t.x, t.y - 10, crit ? 10 : 5, kind, crit ? 90 : 60, 0.5);
    if (el !== 'physical') this.burst(t.x, t.y - 10, 4, el, 50, 0.4);
    if (byPlayer && crit) this.ring(t.x, t.y - 10, 12, 0.18, 0xffe0a0);
  }

  private onDeath(a: Actor): void {
    const kind = a.family === 'undead' || a.family === 'construct' ? 'bone' : a.family === 'gloam' ? 'ichor' : a.family === 'elemental' ? 'ember' : 'blood';
    this.burst(a.x, a.y - 8, a.rank === 'normal' ? 12 : 30, kind, 80, 0.8);
    if (a.family === 'gloam') this.burst(a.x, a.y - 8, 10, 'gloam', 50, 1, false);
  }

  explosion(x: number, y: number, r: number, el: string): void {
    const kind = el === 'light' ? 'light' : el === 'blood' ? 'blood' : el;
    const color = ELEMENT_PARTICLE[kind] ?? 0xffffff;
    this.ring(x, y, r, 0.3, color);
    this.burst(x, y, Math.min(40, 6 + r * 0.6), kind, r * 3, 0.55);
    if (el === 'fire') this.burst(x, y, Math.min(20, r * 0.4), 'dust', r * 1.5, 0.9);
  }

  // ---------------------------------------------------------------- per frame
  update(dt: number, g: Game): void {
    for (const p of this.particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) { p.active = false; p.sprite.visible = false; this.freeParticles.push(p); continue; }
      p.vx -= p.vx * p.drag * dt;
      p.vy -= p.vy * p.drag * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.grav !== 0 || p.vz !== 0) {
        p.vz -= p.grav * dt;
        p.z += p.vz * dt;
        if (p.z < 0 && p.grav > 0) { p.z = 0; p.vz = 0; p.vx *= 0.3; p.vy *= 0.3; }
      }
      p.sprite.position.set(Math.round(p.x), Math.round(p.y - p.z));
      const f = p.life / p.max;
      p.sprite.alpha = Math.min(1, f * 1.5);
    }
    for (let i = this.barks.length - 1; i >= 0; i--) {
      const b = this.barks[i];
      b.life -= dt;
      b.sprite.position.set(Math.round(b.actor.x), Math.round(b.actor.y - 30));
      b.sprite.alpha = Math.min(1, b.life * 2);
      if (b.life <= 0 || b.actor.dead) { b.sprite.texture.destroy(true); b.sprite.destroy(); this.barks.splice(i, 1); }
    }
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      f.life -= dt;
      f.vy *= 1 - 2.5 * dt;
      f.y += f.vy * dt;
      f.sprite.position.set(Math.round(f.x), Math.round(f.y));
      f.sprite.alpha = Math.min(1, (f.life / f.max) * 2.5);
      if (f.life <= 0) { f.sprite.destroy(); this.floaters.splice(i, 1); }
    }
    this.drawTrails(dt);
    this.drawRings(dt);
    this.drawTelegraphs(g);
    this.syncProjectiles(g);
    this.syncDrops(g, dt);
    this.syncSurfaces(g);
    this.syncUmbral(g);
    this.syncEmber(g, dt);
    this.syncMimicTells(g, dt);
    this.shake = Math.max(0, this.shake - dt * 18);
    this.flashAlpha = Math.max(0, this.flashAlpha - dt * 1.8);
  }

  private drawTrails(dt: number): void {
    const g = this.trails;
    g.clear();
    for (let i = this.trailList.length - 1; i >= 0; i--) {
      const t = this.trailList[i];
      t.t += dt;
      if (t.t >= t.dur || t.actor.dead) { this.trailList.splice(i, 1); continue; }
      const a = t.actor;
      const prog = Math.min(1, t.t / (t.dur * 0.8));
      const alpha = 0.7 * (1 - t.t / t.dur);
      const cx = a.x, cy = a.y - 9;
      if (t.thrust) {
        const r0 = t.reach * 0.3, r1 = t.reach * (0.5 + prog * 0.5);
        g.moveTo(cx + Math.cos(t.angle) * r0, cy + Math.sin(t.angle) * r0 * 0.75)
          .lineTo(cx + Math.cos(t.angle) * r1, cy + Math.sin(t.angle) * r1 * 0.75)
          .stroke({ width: t.heavy ? 3 : 2, color: t.color, alpha });
        continue;
      }
      const half = t.arc / 2;
      const start = t.angle - half * t.dir;
      const end = start + t.arc * t.dir * prog;
      const steps = 10;
      for (let band = 0; band < (t.heavy ? 3 : 2); band++) {
        const r = t.reach * (0.85 - band * 0.12);
        for (let k = 0; k < steps; k++) {
          const a0 = start + (end - start) * (k / steps), a1 = start + (end - start) * ((k + 1) / steps);
          const fade = (k + 1) / steps;
          g.moveTo(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r * 0.75)
            .lineTo(cx + Math.cos(a1) * r, cy + Math.sin(a1) * r * 0.75)
            .stroke({ width: band === 0 ? 2 : 1, color: t.color, alpha: alpha * fade * (band === 0 ? 1 : 0.5) });
        }
      }
    }
  }

  private drawRings(dt: number): void {
    const g = this.rings;
    g.clear();
    for (let i = this.arcs.length - 1; i >= 0; i--) {
      const a = this.arcs[i];
      a.t += dt;
      if (a.t > 0.22) { this.arcs.splice(i, 1); continue; }
      const segs = 7;
      let px = a.x1, py = a.y1;
      g.moveTo(px, py);
      for (let k = 1; k <= segs; k++) {
        const f = k / segs;
        const nx = a.x1 + (a.x2 - a.x1) * f + (k < segs ? (Math.random() - 0.5) * 10 : 0);
        const ny = a.y1 + (a.y2 - a.y1) * f + (k < segs ? (Math.random() - 0.5) * 10 : 0);
        g.lineTo(nx, ny);
        px = nx; py = ny;
      }
      g.stroke({ width: 2, color: a.color, alpha: 1 - a.t / 0.22 });
      void px; void py;
    }
    for (let i = this.ringList.length - 1; i >= 0; i--) {
      const r = this.ringList[i];
      r.t += dt;
      if (r.t >= r.dur) { this.ringList.splice(i, 1); continue; }
      const f = r.t / r.dur;
      g.ellipse(r.x, r.y, r.r * (0.4 + f * 0.6), r.r * (0.4 + f * 0.6) * 0.7).stroke({ width: 2, color: r.color, alpha: 1 - f });
    }
  }

  private drawTelegraphs(gm: Game): void {
    const g = this.telegraphs;
    g.clear();
    // Area warnings.
    for (const ar of gm.areas) {
      if (ar.t < ar.delay && ar.delay > 0.05) {
        const f = ar.t / ar.delay;
        const col = ar.visual === 'storm' ? 0xc0c8ff : ar.visual === 'heal' ? 0x80e080 : 0xd02818;
        g.ellipse(ar.x, ar.y, ar.radius, ar.radius * 0.72).fill({ color: col, alpha: 0.12 + f * 0.1 });
        g.ellipse(ar.x, ar.y, ar.radius * f, ar.radius * f * 0.72).fill({ color: col, alpha: 0.22 });
        g.ellipse(ar.x, ar.y, ar.radius, ar.radius * 0.72).stroke({ width: 1, color: col, alpha: 0.7 });
      } else if (ar.dur > 0 && ar.visual === 'poison') {
        g.ellipse(ar.x, ar.y, ar.radius, ar.radius * 0.72).fill({ color: 0x6a9a20, alpha: 0.18 });
        if (Math.random() < 0.3) this.spawn('puff', ar.x + (Math.random() - 0.5) * ar.radius * 1.6, ar.y + (Math.random() - 0.5) * ar.radius, 2, 0, -6, 4, 1, 0x8ab030, 'air');
      }
    }
    // Creature attack wind-ups.
    for (const a of gm.actors) {
      if (a.dead || a.isPlayer || a.action?.kind !== 'attack') continue;
      const d = a.action.data as { atk: CreatureAttack; phase: string; angle: number; windup: number };
      if (d.phase !== 'windup' || !d.atk) continue;
      const f = Math.min(1, a.action.t / d.windup);
      const k = d.atk;
      const scale = a.visual.type === 'creature' ? Math.max(1, a.visual.scale) : 1;
      if (k.kind === 'melee' && k.telegraph !== 'line') {
        // Every melee swing shows its arc; signature swings ('arc') more strongly than quick ones.
        const r = (k.reach ?? 24) * scale + 4;
        const half = (k.arc ?? 1.6) / 2;
        g.moveTo(a.x, a.y);
        const steps = 12;
        for (let s = 0; s <= steps; s++) {
          const an = d.angle - half + (half * 2 * s) / steps;
          g.lineTo(a.x + Math.cos(an) * r, a.y + Math.sin(an) * r * 0.72);
        }
        g.lineTo(a.x, a.y).fill({ color: 0xd02818, alpha: k.telegraph === 'arc' ? 0.1 + f * 0.18 : 0.04 + f * 0.13 });
      } else if (k.telegraph === 'line' || k.kind === 'charge' || k.kind === 'leap') {
        const len = k.kind === 'projectile' ? Math.min(k.range, 160) : (k.dist ?? 80);
        g.moveTo(a.x, a.y - (k.kind === 'projectile' ? 8 : 0))
          .lineTo(a.x + Math.cos(d.angle) * len, a.y + Math.sin(d.angle) * len * 0.9 - (k.kind === 'projectile' ? 8 : 0))
          .stroke({ width: k.kind === 'projectile' ? 1 : 3, color: 0xe03020, alpha: 0.25 + f * 0.45 });
      } else if (k.kind === 'snuff') {
        g.circle(a.x, a.y - 10, 6 + f * 8).stroke({ width: 1, color: 0xb050e0, alpha: 0.8 });
      }
      // Flash the attacker as a wind-up cue.
      if (f > 0.55) a.hitFlash = Math.max(a.hitFlash, 0.02);
    }
    // Raised shields: a steel arc over the guarded front, fading as the guard wears down.
    const pl = gm.player;
    for (const a of gm.actors) {
      if (a.dead || a.isPlayer || a.hidden) continue;
      const gd = CREATURE_BY_ID[a.defId]?.guard;
      if (!gd || Math.abs(a.x - pl.x) > 320 || Math.abs(a.y - pl.y) > 240) continue;
      if (!(a.targetId === pl.id || a.data.provoked) || !guardUp(gm, a)) continue;
      const frac = Math.max(0, guardLeft(gm, a) / guardMax(a));
      const scale = a.visual.type === 'creature' ? Math.max(1, a.visual.scale) : 1;
      const r = a.radius * scale + 11;
      const col = frac > 0.35 ? 0xa8c8e8 : 0xe8a060;
      const steps = 12;
      const pt = (s: number): [number, number] => {
        const an = a.facing - gd.arc + (gd.arc * 2 * s) / steps;
        return [a.x + Math.cos(an) * r, a.y + Math.sin(an) * r * 0.72];
      };
      // A pale fan over the guarded ground, and its rim brighter while the guard holds.
      g.moveTo(a.x, a.y);
      for (let s = 0; s <= steps; s++) g.lineTo(...pt(s));
      g.lineTo(a.x, a.y).fill({ color: col, alpha: 0.06 + frac * 0.08 });
      g.moveTo(...pt(0));
      for (let s = 1; s <= steps; s++) g.lineTo(...pt(s));
      g.stroke({ width: 2, color: col, alpha: 0.35 + frac * 0.45 });
    }
  }

  private syncProjectiles(g: Game): void {
    const seen = new Set<number>();
    for (const p of g.projectiles) {
      if (p.dead) continue;
      seen.add(p.id);
      let s = this.projSprites.get(p.id);
      if (!s) {
        s = new Sprite(projectileTexture(p.sprite, p.color));
        s.anchor.set(0.5);
        this.projectiles.addChild(s);
        this.projSprites.set(p.id, s);
        if (p.sprite !== 'arrow' && p.sprite !== 'bolt' && p.sprite !== 'knife' && !p.sprite.startsWith('bomb')) s.blendMode = 'add';
      }
      s.position.set(Math.round(p.x), Math.round(p.y - (p.lob ? p.z : 0)));
      s.rotation = p.lob ? p.age * 10 : Math.atan2(p.vy, p.vx);
      if (!p.lob && p.sprite !== 'arrow' && p.sprite !== 'bolt' && Math.random() < 0.5) {
        this.spawn('soft', p.x, p.y, 0, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10, 0, 0.25, p.color, 'air');
      }
    }
    for (const [id, s] of this.projSprites) if (!seen.has(id)) { s.destroy(); this.projSprites.delete(id); }
  }

  private syncDrops(g: Game, dt: number): void {
    const seen = new Set<number>();
    const t = g.simTime;
    for (const d of g.drops) {
      if (d.dead) continue;
      seen.add(d.id);
      let v = this.dropSprites.get(d.id);
      if (!v) {
        const glow = new Sprite(glowTexture());
        glow.anchor.set(0.5);
        glow.blendMode = 'add';
        let icon: Sprite;
        let beam: Graphics | null = null;
        if (d.ember > 0) {
          icon = new Sprite(tex.soft);
          icon.tint = 0xffb050;
          icon.scale.set(2);
          glow.tint = 0xff9a40;
          glow.scale.set(1.2);
        } else if (d.silver > 0) {
          const pm = new Pixmap(6, 5);
          pm.ellipse(3, 3, 2.6, 1.6, PAL.ash[6]); pm.set(2, 2, PAL.ash[8]); pm.set(4, 3, PAL.gold[4]);
          pm.outline(PAL.ink);
          icon = new Sprite(atlas.add(pm, 'silverpile'));
          glow.tint = 0xe0e0e0;
          glow.scale.set(0.8);
        } else {
          icon = new Sprite(itemIconTexture(d.item!));
          icon.scale.set(0.5);
          const col = Number('0x' + (RARITY_COLORS[d.item!.rarity] ?? '#ffffff').slice(1));
          glow.tint = col;
          glow.scale.set(d.item!.rarity === 'common' || d.item!.rarity === 'worn' ? 0.7 : 1.4);
          glow.alpha = d.item!.rarity === 'common' || d.item!.rarity === 'worn' ? 0.25 : 0.7;
          if (d.item!.rarity === 'relic' || d.item!.rarity === 'exalted' || d.item!.rarity === 'cursed') {
            beam = new Graphics();
            beam.rect(-1.5, -60, 3, 60).fill({ color: col, alpha: 0.35 });
            beam.rect(-0.5, -70, 1, 70).fill({ color: col, alpha: 0.6 });
            beam.blendMode = 'add';
            this.air.addChild(beam);
          }
        }
        icon.anchor.set(0.5, 0.5);
        this.ground.addChild(glow);
        this.air.addChild(icon);
        v = { icon, glow, beam };
        this.dropSprites.set(d.id, v);
      }
      const bob = d.z > 0 ? 0 : Math.sin(t * 3 + d.id) * 1;
      v.icon.position.set(Math.round(d.x), Math.round(d.y - 4 - d.z + bob));
      v.glow.position.set(Math.round(d.x), Math.round(d.y - 2));
      if (d.ember > 0) {
        v.icon.alpha = 0.7 + Math.sin(t * 9 + d.id) * 0.3;
        if (Math.random() < dt * 6) this.spawn('px', d.x, d.y - 4, 0, 0, -8, 0, 0.5, 0xffc060, 'air');
      }
      if (v.beam) {
        v.beam.position.set(Math.round(d.x), Math.round(d.y - 4));
        v.beam.alpha = 0.6 + Math.sin(t * 2) * 0.25;
      }
    }
    for (const [id, v] of this.dropSprites) {
      if (seen.has(id)) continue;
      v.icon.destroy(); v.glow.destroy(); v.beam?.destroy();
      this.dropSprites.delete(id);
    }
  }

  private syncSurfaces(g: Game): void {
    const seen = new Set<number>();
    const w = g.map.w;
    const t = g.simTime;
    for (const [i, s] of g.surfaces) {
      seen.add(i);
      let sp = this.surfaceSprites.get(i);
      if (!sp) {
        sp = new Sprite(surfaceTexture(s.type));
        sp.anchor.set(0.5);
        this.ground.addChild(sp);
        this.surfaceSprites.set(i, sp);
        if (s.type === 'fire') sp.blendMode = 'add';
      }
      sp.position.set((i % w) * TILE + 8, Math.floor(i / w) * TILE + 8);
      sp.alpha = Math.min(1, s.t * 1.5) * (s.type === 'fire' ? 0.8 + Math.sin(t * 14 + i) * 0.2 : 0.75);
      if (s.type === 'fire' && Math.random() < 0.18) {
        this.spawn('soft', (i % w) * TILE + 8 + (Math.random() - 0.5) * 12, Math.floor(i / w) * TILE + 10, 0, (Math.random() - 0.5) * 6, -18 - Math.random() * 18, 0, 0.6, Math.random() < 0.5 ? 0xff8a30 : 0xffc060, 'air', 0, 0.5);
      }
    }
    for (const [i, sp] of this.surfaceSprites) if (!seen.has(i)) { sp.destroy(); this.surfaceSprites.delete(i); }
  }

  /** A falling streak, then the ember on the ground until it is gathered or burns out. */
  private syncEmber(g: Game, dt: number): void {
    const gr = this.rings;
    for (let i = this.streaks.length - 1; i >= 0; i--) {
      const s = this.streaks[i];
      s.t += dt;
      const f = Math.min(1, s.t / 0.45);
      if (s.t > 0.6) { this.streaks.splice(i, 1); continue; }
      const sx = s.x - 160 * (1 - f), sy = s.y - 260 * (1 - f);
      gr.moveTo(sx, sy).lineTo(sx - 30, sy - 50).stroke({ width: 3, color: 0xffd080, alpha: 0.9 * (1 - Math.max(0, s.t - 0.45) / 0.15) });
      if (f < 1) this.spawn('soft', sx, sy, 0, 0, 0, 0, 0.4, 0xffb050, 'air');
    }
    const e = exploreSystem()?.ember;
    if (!e) {
      if (this.emberSprite) { this.emberSprite.body.destroy(); this.emberSprite.glow.destroy(); this.emberSprite = null; }
      return;
    }
    if (!this.emberSprite) {
      const glow = new Sprite(glowTexture());
      glow.anchor.set(0.5);
      glow.blendMode = 'add';
      glow.tint = 0xffb050;
      glow.scale.set(2.2);
      const body = new Sprite(emberTexture());
      body.anchor.set(0.5, 0.9);
      this.ground.addChild(glow);
      this.air.addChild(body);
      this.emberSprite = { body, glow };
    }
    const t = g.simTime;
    this.emberSprite.body.position.set(e.x, e.y + 2 + Math.sin(t * 2) * 1);
    this.emberSprite.glow.position.set(e.x, e.y);
    this.emberSprite.glow.alpha = 0.7 + Math.sin(t * 5) * 0.2;
    if (Math.random() < dt * 8) this.spawn('px', e.x + (Math.random() - 0.5) * 8, e.y - 6, 0, (Math.random() - 0.5) * 6, -16, 0, 0.9, Math.random() < 0.5 ? 0xffd080 : 0xff9040, 'air', 0, 0.5);
  }

  /** Umbral caches fade in as Dread rises, and only where it is dark. */
  private mimicT = 0;
  private mimicTiles: [number, number][] = [];
  /** The tell: a mimic chest near an open lantern drools now and then. */
  private syncMimicTells(g: Game, dt: number): void {
    this.mimicT -= dt;
    if (this.mimicT <= 0) {
      this.mimicT = 0.3;
      this.mimicTiles = mimicTell(g);
    }
    for (const [tx, ty] of this.mimicTiles) {
      if (Math.random() > dt * 1.6) continue;
      const x = tx * TILE + 4 + Math.random() * 8, y = ty * TILE + 9;
      this.spawn('px', x, y, 0, 0, 6, 0, 0.9, Math.random() < 0.5 ? 0x7a2a90 : 0xb050c0, 'air', 20, 1);
    }
  }

  private syncUmbral(g: Game): void {
    const list = dreadSystem()?.visibleCaches() ?? [];
    const seen = new Set<string>();
    const t = g.simTime;
    for (const c of list) {
      seen.add(c.id);
      let v = this.umbralSprites.get(c.id);
      if (!v) {
        const glow = new Sprite(glowTexture());
        glow.anchor.set(0.5);
        glow.blendMode = 'add';
        glow.tint = 0xa040e0;
        glow.scale.set(1.6);
        const body = new Sprite(umbralTexture());
        body.anchor.set(0.5, 0.8);
        this.ground.addChild(glow);
        this.air.addChild(body);
        v = { body, glow };
        this.umbralSprites.set(c.id, v);
      }
      const pulse = 0.75 + Math.sin(t * 2.2 + c.x * 0.01) * 0.25;
      v.body.position.set(c.x, c.y + 4);
      v.glow.position.set(c.x, c.y + 2);
      v.body.alpha = c.alpha * (c.alpha < 1 ? 0.5 * pulse : 1);
      v.glow.alpha = c.alpha * pulse * 0.8;
      if (c.alpha >= 1 && Math.random() < 0.08) this.spawn('px', c.x + (Math.random() - 0.5) * 10, c.y - 2, 0, 0, -10, 0, 0.8, 0xc070ff, 'air');
    }
    for (const [id, v] of this.umbralSprites) {
      if (seen.has(id)) continue;
      v.body.destroy(); v.glow.destroy();
      this.umbralSprites.delete(id);
    }
  }

  /** Remove everything (map change). */
  clear(): void {
    for (const v of this.umbralSprites.values()) { v.body.destroy(); v.glow.destroy(); }
    this.umbralSprites.clear();
    if (this.emberSprite) { this.emberSprite.body.destroy(); this.emberSprite.glow.destroy(); this.emberSprite = null; }
    this.streaks = [];
    for (const s of this.projSprites.values()) s.destroy();
    this.projSprites.clear();
    for (const v of this.dropSprites.values()) { v.icon.destroy(); v.glow.destroy(); v.beam?.destroy(); }
    this.dropSprites.clear();
    for (const s of this.surfaceSprites.values()) s.destroy();
    this.surfaceSprites.clear();
    for (const f of this.floaters) f.sprite.destroy();
    this.floaters = [];
    for (const b of this.barks) { b.sprite.texture.destroy(true); b.sprite.destroy(); }
    this.barks = [];
    this.trailList = [];
    this.ringList = [];
    for (const p of this.particles) { p.active = false; p.sprite.visible = false; }
    this.freeParticles = [...this.particles];
  }
}

const surfTex: Record<string, Texture> = {};
function surfaceTexture(type: string): Texture {
  if (surfTex[type]) return surfTex[type];
  const pm = new Pixmap(16, 16);
  const col: Record<string, string> = { fire: '#ff6a20', oil: '#2a2410', water: '#3a6a90', ice: '#c0e0f0', poison: '#6a9a20', web: '#d8d0c8' };
  const c = hex(col[type] ?? '#ffffff', type === 'oil' ? 200 : 170);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const d = Math.hypot(x - 7.5, y - 7.5);
    if (d < 7 + Math.sin(x * 1.3 + y) * 1.2) {
      if (type === 'web' && (x + y) % 3 !== 0 && (x - y) % 4 !== 0) continue;
      pm.set(x, y, c);
    }
  }
  if (type === 'oil') { pm.set(5, 5, hex('#8a7a40')); pm.set(9, 7, hex('#6a5a30')); }
  if (type === 'fire') { pm.circle(7.5, 7.5, 3, hex('#ffd060', 220)); }
  surfTex[type] = atlas.add(pm, 'surf:' + type);
  return surfTex[type];
}

export { ICON };
