import { Container, Sprite, Texture } from 'pixi.js';
import { Actor } from '../sim/actor';
import { PAL, hex } from '../gfx/color';
import { Pixmap } from '../gfx/pixmap';
import { atlas } from './atlas';
import { FACINGS, Facing, HF_FOOT_Y, HF_H, HF_W, POSES, Pose, drawHumanoid, lookKey } from './art/humanoid';
import { creatureSheet, CreatureSheet } from './art/creatures';
import { weaponTexture } from './art/weapons';

/** Sprite sheets keyed by look; frames are textures in the atlas. */
interface Sheet {
  frames: Map<string, Texture>;
  flash: Map<string, Texture>;
  w: number;
  h: number;
  footY: number;
  facings: Facing[];
}

const humanoidSheets = new Map<string, Sheet>();

function buildHumanoidSheet(actor: Actor): Sheet {
  const v = actor.visual;
  if (v.type !== 'humanoid') throw new Error('not humanoid');
  const key = lookKey(v.look);
  let s = humanoidSheets.get(key);
  if (s) return s;
  const frames = new Map<string, Texture>();
  const flash = new Map<string, Texture>();
  const white = hex('#ffffff');
  for (const f of FACINGS) {
    for (const p of POSES) {
      const pm = drawHumanoid(v.look, f, p);
      frames.set(`${f}:${p}`, atlas.add(pm, `hum:${key}:${f}:${p}`));
      flash.set(`${f}:${p}`, atlas.add(pm.silhouette(white), `humf:${key}:${f}:${p}`));
    }
  }
  s = { frames, flash, w: HF_W, h: HF_H, footY: HF_FOOT_Y, facings: FACINGS };
  humanoidSheets.set(key, s);
  return s;
}

const creatureSheets = new Map<string, Sheet>();
function buildCreatureSheet(sprite: string): Sheet {
  let s = creatureSheets.get(sprite);
  if (s) return s;
  const cs: CreatureSheet = creatureSheet(sprite);
  const frames = new Map<string, Texture>();
  const flash = new Map<string, Texture>();
  const white = hex('#ffffff');
  for (const [k, pm] of cs.frames) {
    frames.set(k, atlas.add(pm, `cr:${sprite}:${k}`));
    flash.set(k, atlas.add(pm.silhouette(white), `crf:${sprite}:${k}`));
  }
  s = { frames, flash, w: cs.w, h: cs.h, footY: cs.footY, facings: cs.facings };
  creatureSheets.set(sprite, s);
  return s;
}

let shadowTex: Texture | null = null;
function shadowTexture(): Texture {
  if (!shadowTex) {
    const pm = new Pixmap(16, 6);
    pm.ellipse(8, 3, 7, 2.6, hex('#000000', 90));
    shadowTex = atlas.add(pm, 'shadow');
  }
  return shadowTex;
}
let barTex: Texture | null = null;
function whiteTexture(): Texture {
  if (!barTex) {
    const pm = new Pixmap(2, 2).fill(hex('#ffffff'));
    barTex = atlas.add(pm, 'white');
  }
  return barTex;
}

export function facingOf(angle: number, facings: Facing[]): { f: Facing; flip: boolean } {
  const c = Math.cos(angle), s = Math.sin(angle);
  if (facings.length === 1) return { f: facings[0], flip: c < 0 };
  if (Math.abs(c) > Math.abs(s) * 0.85) return { f: 'side', flip: c < 0 };
  return { f: s > 0 ? 'down' : 'up', flip: false };
}

export class ActorView {
  readonly container = new Container();
  readonly shadow: Sprite;
  readonly body: Sprite;
  readonly flash: Sprite;
  readonly weapon: Sprite;
  readonly offhand: Sprite;
  readonly hpBack: Sprite;
  readonly hpFill: Sprite;
  private sheet: Sheet | null = null;
  private visualVersion = -1;
  private walkPhase = 0;
  private lastX = 0;
  private lastY = 0;
  private idleT = 0;
  private hpShow = 0;

  constructor(readonly actor: Actor, shadowLayer: Container, sorted: Container) {
    this.shadow = new Sprite(shadowTexture());
    this.shadow.anchor.set(0.5, 0.5);
    shadowLayer.addChild(this.shadow);
    this.body = new Sprite();
    this.flash = new Sprite();
    this.flash.alpha = 0;
    this.weapon = new Sprite();
    this.offhand = new Sprite();
    this.weapon.visible = false;
    this.offhand.visible = false;
    this.hpBack = new Sprite(whiteTexture());
    this.hpFill = new Sprite(whiteTexture());
    this.hpBack.tint = 0x120c10;
    this.hpFill.tint = 0xc03030;
    this.hpBack.visible = this.hpFill.visible = false;
    this.container.addChild(this.weapon, this.body, this.flash, this.offhand, this.hpBack, this.hpFill);
    sorted.addChild(this.container);
    this.lastX = actor.x;
    this.lastY = actor.y;
  }

  destroy(): void {
    this.shadow.destroy();
    this.container.destroy({ children: true });
  }

  update(dt: number, time: number, alpha = 1): void {
    const a = this.actor;
    // Drawn between the last two simulation steps (see Scene.alpha); a jump of more than a few tiles is a teleport.
    const jump = Math.abs(a.x - a.prevX) + Math.abs(a.y - a.prevY) > 48;
    const rx = jump ? a.x : a.prevX + (a.x - a.prevX) * alpha, ry = jump ? a.y : a.prevY + (a.y - a.prevY) * alpha;
    if (this.visualVersion !== a.visualVersion || !this.sheet) {
      this.sheet = a.visual.type === 'humanoid' ? buildHumanoidSheet(a) : buildCreatureSheet(a.visual.sprite);
      this.visualVersion = a.visualVersion;
      this.body.anchor.set(0.5, this.sheet.footY / this.sheet.h);
      this.flash.anchor.set(0.5, this.sheet.footY / this.sheet.h);
      if (a.visual.type === 'humanoid') {
        const wv = a.visual.weapon;
        if (wv) {
          const wt = weaponTexture(wv.key);
          this.weapon.texture = wt.tex;
          this.weapon.anchor.set(wt.px / wt.w, wt.py / wt.h);
          this.weapon.visible = true;
        } else this.weapon.visible = false;
        const ov = a.visual.offhand;
        if (ov) {
          const ot = weaponTexture(ov.key);
          this.offhand.texture = ot.tex;
          this.offhand.anchor.set(ot.px / ot.w, ot.py / ot.h);
          this.offhand.visible = true;
        } else this.offhand.visible = false;
      }
      atlas.flush();
    }
    const sheet = this.sheet;
    const moved = Math.hypot(a.x - this.lastX, a.y - this.lastY);
    this.lastX = a.x;
    this.lastY = a.y;
    this.walkPhase += moved / 5.5;
    this.idleT += dt;
    const { f, flip } = facingOf(a.facing, sheet.facings);
    let pose: Pose = this.idleT % 1.2 < 0.6 ? 'idle0' : 'idle1';
    const act = a.action;
    if (a.dead) pose = 'dead';
    else if (act) {
      switch (act.kind) {
        case 'dodge': pose = act.t / act.dur < 0.5 ? 'roll0' : 'roll1'; break;
        case 'attack': pose = act.data?.phase === 'windup' ? 'wind' : 'strike'; break;
        case 'cast': case 'channel': pose = 'cast'; break;
        case 'block': pose = 'block'; break;
        case 'stagger': case 'stun': pose = 'hurt'; break;
        case 'charge': case 'leap': pose = 'strike'; break;
        default: pose = 'idle0';
      }
    } else if (moved > 0.15) {
      const ph = Math.floor(this.walkPhase) % 4;
      pose = (['walk0', 'walk1', 'walk2', 'walk3'] as Pose[])[ph];
      this.idleT = 0;
    }
    const fk = `${f}:${pose}`;
    const tex = sheet.frames.get(fk) ?? sheet.frames.get(`${f}:idle0`) ?? sheet.frames.values().next().value!;
    this.body.texture = tex;
    this.flash.texture = sheet.flash.get(fk) ?? sheet.flash.get(`${f}:idle0`) ?? tex;
    const sx = flip ? -1 : 1;
    const scale = a.visual.type === 'creature' ? a.visual.scale : 1;
    this.body.scale.set(sx * scale, scale);
    this.flash.scale.set(sx * scale, scale);
    this.flash.alpha = Math.min(1, a.hitFlash * 6);
    this.container.position.set(Math.round(rx), Math.round(ry));
    this.container.scale.set(a.visual.type === 'humanoid' ? a.visual.scale ?? 1 : 1);
    this.container.zIndex = ry;
    this.container.alpha = a.alpha;
    this.shadow.position.set(Math.round(rx), Math.round(ry));
    this.shadow.scale.set((a.radius / 5) * (a.visual.type === 'creature' ? 1.2 : 1), a.radius / 5);
    // Hidden actors stay invisible unless something lets the player see them (Night-eyes).
    const seen = a.hidden && !!a.data.revealed;
    this.shadow.visible = !a.dead && (!a.hidden || seen);
    this.container.visible = !a.hidden || seen;
    if (seen) this.container.alpha = 0.35;
    // Phantoms waver, and Night-eyes shows them for the smoke they are.
    if (a.tags.has('phantom') && !a.dead) this.container.alpha = a.data.seenPhantom ? 0.3 : 0.82 + Math.sin(time * 11 + a.id) * 0.18;
    // Status tints.
    let tint = 0xffffff;
    if (a.tags.has('phantom') && a.data.seenPhantom) tint = 0xb080ff;
    else if (a.hasStatus('frozen')) tint = 0x9fd8ff;
    else if (a.hasStatus('chilled')) tint = 0xc8e4ff;
    else if (a.hasStatus('burning')) tint = 0xffc8a0;
    else if (a.hasStatus('poisoned')) tint = 0xc8f0a0;
    else if (a.hasStatus('shocked')) tint = 0xe0d8ff;
    else if (a.hasStatus('veiled')) tint = 0x8080a0;
    else if (a.hasStatus('shrouded')) tint = 0x9a88b8;
    this.body.tint = tint;
    if (a.visual.type === 'humanoid') this.updateWeapon(f, flip, pose, time);
    // Health bar for wounded non-players.
    if (!a.isPlayer && !a.dead && a.hp < a.maxHp && a.rank !== 'boss') this.hpShow = 3;
    this.hpShow -= dt;
    const showHp = this.hpShow > 0 && !a.dead;
    this.hpBack.visible = this.hpFill.visible = showHp;
    if (showHp) {
      const w = Math.max(12, Math.min(28, a.radius * 2.6));
      const top = -sheet.footY * scale - 3;
      this.hpBack.position.set(-w / 2 - 1, top - 1);
      this.hpBack.scale.set((w + 2) / 2, 3 / 2);
      this.hpFill.position.set(-w / 2, top);
      this.hpFill.scale.set(Math.max(0, (a.hp / a.maxHp) * w) / 2, 1 / 2);
      this.hpFill.tint = a.rank === 'elite' || a.rank === 'champion' ? 0xe0a030 : 0xc03030;
    }
  }

  private updateWeapon(f: Facing, flip: boolean, pose: Pose, time: number): void {
    const a = this.actor;
    if (a.visual.type !== 'humanoid') return;
    const wv = a.visual.weapon;
    const act = a.action;
    // Hand anchor relative to feet.
    let hx = 0, hy = -11;
    if (f === 'side') hx = flip ? -3 : 3;
    else if (f === 'down') hx = 5;
    else hx = -5;
    let angle: number;
    let behind = f === 'up';
    const aim = a.facing;
    if (a.dead || pose === 'roll0' || pose === 'roll1') {
      this.weapon.visible = false;
      this.offhand.visible = false;
      return;
    }
    this.weapon.visible = !!wv;
    if (act && act.kind === 'attack' && act.data?.swing) {
      const sw = act.data.swing as { from: number; to: number; thrust?: boolean; prog: number };
      if (sw.thrust) {
        angle = aim;
        const reach = Math.sin(Math.min(1, sw.prog) * Math.PI) * 6;
        hx += Math.cos(aim) * (4 + reach);
        hy += Math.sin(aim) * (4 + reach) * 0.7;
      } else {
        angle = sw.from + (sw.to - sw.from) * Math.min(1, Math.max(0, sw.prog));
        hx += Math.cos(angle) * 3;
        hy += Math.sin(angle) * 2;
      }
      behind = Math.sin(angle) < -0.3;
    } else if (act && (act.kind === 'draw' || (wv && (wv.kind === 'bow' || wv.kind === 'crossbow')) && act?.kind === 'attack')) {
      angle = aim;
      hx = Math.cos(aim) * 5;
      hy = -11 + Math.sin(aim) * 3;
      behind = Math.sin(aim) < -0.3;
    } else if (wv && (wv.kind === 'bow' || wv.kind === 'crossbow')) {
      angle = f === 'side' ? (flip ? Math.PI * 0.62 : Math.PI * 0.38) : f === 'down' ? Math.PI * 0.5 : -Math.PI * 0.5;
    } else if (wv && (wv.kind === 'staff' || wv.kind === 'polearm')) {
      angle = -Math.PI / 2 + (flip ? -0.25 : 0.25) + Math.sin(time * 2) * 0.03;
      behind = f === 'up';
    } else {
      // Rest pose: blade angled down and forward.
      if (f === 'side') angle = flip ? Math.PI * 0.72 : Math.PI * 0.28;
      else if (f === 'down') angle = Math.PI * 0.42;
      else angle = -Math.PI * 0.6;
    }
    this.weapon.rotation = angle;
    this.weapon.position.set(hx, hy);
    // Keep the weapon behind the body when facing away.
    const idx = this.container.getChildIndex(this.body);
    const widx = this.container.getChildIndex(this.weapon);
    if (behind && widx > idx) this.container.setChildIndex(this.weapon, 0);
    else if (!behind && widx < idx) this.container.setChildIndex(this.weapon, this.container.getChildIndex(this.flash));
    // Off-hand (shields, tomes, torches) on the other side.
    const ov = a.visual.offhand;
    if (ov) {
      this.offhand.visible = true;
      let ox = f === 'side' ? (flip ? 3 : -3) : f === 'down' ? -5 : 5;
      let oy = -12;
      const blocking = act?.kind === 'block';
      if (blocking) {
        ox = Math.cos(aim) * 6;
        oy = -12 + Math.sin(aim) * 4;
      }
      this.offhand.position.set(ox, oy);
      this.offhand.rotation = 0;
      this.offhand.scale.x = flip ? -1 : 1;
      const front = f !== 'up' || blocking;
      const oi = this.container.getChildIndex(this.offhand);
      const bi = this.container.getChildIndex(this.body);
      if (!front && oi > bi) this.container.setChildIndex(this.offhand, 0);
      else if (front && oi < bi) this.container.setChildIndex(this.offhand, this.container.children.length - 3);
    }
  }
}

export { PAL };
