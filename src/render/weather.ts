import { Container, Sprite, Texture, TilingSprite } from 'pixi.js';
import { valueNoise } from '../core/noise';
import { hex } from '../gfx/color';
import { Pixmap } from '../gfx/pixmap';
import type { Game } from '../sim/game';
import { atlas } from './atlas';

/** Screen-space atmosphere: drifting ash (always), rain, snow, embers, gloam motes, fog. */
interface Drop {
  s: Sprite;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  kind: string;
}

let fogTex: Texture | null = null;
function fogTexture(): Texture {
  if (fogTex) return fogTex;
  const S = 128;
  const pm = new Pixmap(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    // Tileable noise via periodic sampling.
    const n = (valueNoise(x / 16, y / 16, 7) + valueNoise((x + S) / 16, y / 16, 7) * 0) * 0.7 + valueNoise(x / 6, y / 6, 9) * 0.3;
    const edge = Math.min(x, y, S - 1 - x, S - 1 - y) / 12;
    const a = Math.max(0, Math.min(1, (n - 0.35) * 1.8)) * Math.min(1, edge + 0.6);
    pm.set(x, y, hex('#d8d4dc', Math.round(a * 200)));
  }
  const cv = pm.toCanvas();
  fogTex = Texture.from(cv);
  fogTex.source.scaleMode = 'linear';
  return fogTex;
}

const texCache: Record<string, Texture> = {};
function dropTex(kind: string): Texture {
  if (texCache[kind]) return texCache[kind];
  let pm: Pixmap;
  switch (kind) {
    case 'rain': pm = new Pixmap(1, 5); pm.fill(hex('#a8c0d8', 150)); break;
    case 'snow': pm = new Pixmap(2, 2); pm.fill(hex('#f0f4f8', 220)); break;
    case 'ember': pm = new Pixmap(1, 1); pm.fill(hex('#ffa040')); break;
    case 'gloam': pm = new Pixmap(2, 2); pm.fill(hex('#c070e0', 200)); break;
    default: pm = new Pixmap(2, 1); pm.fill(hex('#9a9496', 190)); break; // ash
  }
  texCache[kind] = atlas.add(pm, 'wx:' + kind);
  return texCache[kind];
}

export class WeatherFX {
  readonly root = new Container();
  private drops: Drop[] = [];
  private fog: TilingSprite;
  private spawnAcc = 0;

  constructor() {
    this.fog = new TilingSprite({ texture: fogTexture(), width: 100, height: 100 });
    this.fog.alpha = 0;
    this.fog.tileScale.set(3);
    this.root.addChild(this.fog);
  }

  update(dt: number, g: Game, camX: number, camY: number, vw: number, vh: number): void {
    const w = g.weather;
    const k = w.kind;
    const I = w.intensity;
    const inside = g.inDungeon;
    // Fog layer.
    this.fog.width = vw;
    this.fog.height = vh;
    this.fog.tilePosition.set(-camX * 0.9 + g.simTime * 4, -camY * 0.9 + g.simTime * 1.5);
    let fogA = 0;
    if (!inside) {
      if (k === 'fog') fogA = 0.38 * I;
      else if (k === 'gloammist') { fogA = 0.32 * I; this.fog.tint = 0x9a70b0; }
      else if (k === 'blizzard') fogA = 0.35 * I;
      else if (k === 'ashfall') fogA = 0.12 * I;
      if (k !== 'gloammist') this.fog.tint = k === 'ashfall' ? 0x9a9090 : 0xd8d8e0;
    }
    this.fog.alpha += (fogA - this.fog.alpha) * Math.min(1, dt * 2);
    // Spawn particles.
    let rate = 0, kind = 'ash';
    if (!inside) {
      if (k === 'rain') { rate = 260 * I; kind = 'rain'; }
      else if (k === 'storm') { rate = 420 * I; kind = 'rain'; }
      else if (k === 'snow') { rate = 90 * I; kind = 'snow'; }
      else if (k === 'blizzard') { rate = 260 * I; kind = 'snow'; }
      else if (k === 'emberstorm') { rate = 70 * I; kind = 'ember'; }
      else if (k === 'gloammist') { rate = 30 * I; kind = 'gloam'; }
      else if (k === 'ashfall') { rate = 90 * I; kind = 'ash'; }
      else { rate = 10; kind = 'ash'; }
    } else { rate = 3; kind = 'ash'; }
    // Rates are for the default view (about 640 × 360); a zoomed-out view shows more sky, so more falls.
    const area = Math.max(1, (vw * vh) / (640 * 360));
    this.spawnAcc += rate * area * dt;
    const wind = Math.cos(w.windAngle);
    while (this.spawnAcc >= 1 && this.drops.length < 900 * area) {
      this.spawnAcc -= 1;
      const s = new Sprite(dropTex(kind));
      this.root.addChild(s);
      let vx = 0, vy = 0, life = 3;
      switch (kind) {
        case 'rain': vx = wind * 60 - 40; vy = 320 + Math.random() * 80; life = 1.2; break;
        case 'snow': vx = wind * (k === 'blizzard' ? 120 : 25) + (Math.random() - 0.5) * 20; vy = 30 + Math.random() * 25; life = 6; break;
        case 'ember': vx = wind * 30 + (Math.random() - 0.5) * 20; vy = -20 - Math.random() * 30; life = 4; break;
        case 'gloam': vx = (Math.random() - 0.5) * 10; vy = -6 - Math.random() * 8; life = 5; break;
        default: vx = wind * 18 + (Math.random() - 0.5) * 8; vy = 10 + Math.random() * 10; life = 7; break;
      }
      const x = Math.random() * (vw + 80) - 40, y = kind === 'ember' || kind === 'gloam' ? vh * (0.3 + Math.random() * 0.75) : -10 + Math.random() * (kind === 'rain' ? Math.max(vh * 0.3, vh - 380) : vh);
      this.drops.push({ s, x, y, vx, vy, life, kind });
    }
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.life -= dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      if (d.kind === 'snow' || d.kind === 'ash') d.x += Math.sin(g.simTime * 2 + i) * 6 * dt;
      d.s.position.set(Math.round(d.x), Math.round(d.y));
      d.s.alpha = Math.min(1, d.life);
      if (d.kind === 'rain') d.s.rotation = Math.atan2(d.vy, d.vx) - Math.PI / 2;
      if (d.life <= 0 || d.y > vh + 10 || d.x < -50 || d.x > vw + 50 || d.y < -40) {
        d.s.destroy();
        this.drops.splice(i, 1);
      }
    }
  }
}
