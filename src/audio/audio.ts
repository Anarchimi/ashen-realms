import { BIOME_BY_ID } from '../data/biomes';
import type { Game } from '../sim/game';
import { Birdsong, Song, synthSong } from './birds';
import { Buf, SR, noise, noiseBurst, pluck, tone } from './synth';
import { SFX } from './sfx';

/**
 * WebAudio engine: positional procedural SFX, ambient beds that follow biome,
 * time and weather, birdsong (birds.ts), and generative music that intensifies
 * in combat.
 */
interface Loop {
  src: AudioBufferSourceNode;
  gain: GainNode;
  target: number;
}

const SCALES: Record<string, { root: number; steps: number[] }> = {
  hollowpine: { root: 146.8, steps: [0, 2, 3, 5, 7, 9, 10] }, // D dorian
  gravenmoor: { root: 110, steps: [0, 2, 3, 5, 7, 8, 10] }, // A aeolian
  fen: { root: 164.8, steps: [0, 1, 3, 5, 7, 8, 10] }, // E phrygian
  steppe: { root: 196, steps: [0, 2, 4, 5, 7, 9, 10] }, // G mixolydian
  thornwild: { root: 138.6, steps: [0, 2, 3, 5, 7, 8, 10] },
  frostmarch: { root: 185, steps: [0, 2, 3, 5, 7, 9, 10] },
  cinderreach: { root: 146.8, steps: [0, 1, 4, 5, 7, 8, 10] }, // phrygian dominant
  coast: { root: 110, steps: [0, 2, 3, 5, 7, 9, 10] },
  barrens: { root: 123.5, steps: [0, 1, 3, 5, 6, 8, 10] }, // locrian
  gloamreach: { root: 130.8, steps: [0, 1, 3, 4, 6, 7, 9, 10] }, // diminished
  highlands: { root: 164.8, steps: [0, 2, 3, 5, 7, 9, 10] },
  dungeon: { root: 98, steps: [0, 1, 3, 5, 6, 8, 10] },
};

class AudioEngine {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private music!: GainNode;
  private amb!: GainNode;
  private reverb!: ConvolverNode;
  private buffers = new Map<string, AudioBuffer>();
  private last = new Map<string, number>();
  private loops = new Map<string, Loop>();
  private game: Game | null = null;
  private unsub: (() => void)[] = [];
  private musicT = 0;
  private beatT = 0;
  private padNodes: { osc: OscillatorNode[]; gain: GainNode } | null = null;
  private padRoot = 0;
  private pluckCache = new Map<number, AudioBuffer>();
  vol = { master: 0.8, sfx: 0.9, music: 0.55, amb: 0.7 };
  private eventT = 0;
  private birds = new Birdsong();
  /** Rendered phrases by bird and song (a bird sings the same few many times). */
  private songs = new Map<string, AudioBuffer>();

  /** Must be called from a user gesture. */
  init(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.connect(ctx.destination);
    this.sfx = ctx.createGain();
    this.music = ctx.createGain();
    this.amb = ctx.createGain();
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.impulse(2.6, 2.2);
    const wet = ctx.createGain();
    wet.gain.value = 0.35;
    this.reverb.connect(wet);
    wet.connect(this.master);
    this.sfx.connect(this.master);
    this.music.connect(this.master);
    this.music.connect(this.reverb);
    this.amb.connect(this.master);
    this.amb.connect(this.reverb);
    this.applyVolumes();
  }

  applyVolumes(): void {
    if (!this.ctx) return;
    this.master.gain.value = this.vol.master;
    this.sfx.gain.value = this.vol.sfx;
    this.music.gain.value = this.vol.music * 0.5;
    this.amb.gain.value = this.vol.amb * 0.6;
  }

  private impulse(seconds: number, decay: number): AudioBuffer {
    const ctx = this.ctx!;
    const len = Math.floor(ctx.sampleRate * seconds);
    const b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = noise() * Math.pow(1 - i / len, decay);
    }
    return b;
  }

  private toBuffer(b: Buf): AudioBuffer {
    const ctx = this.ctx!;
    const ab = ctx.createBuffer(1, b.n, SR);
    ab.getChannelData(0).set(b.d);
    return ab;
  }

  private buffer(id: string): AudioBuffer | null {
    if (!this.ctx) return null;
    let b = this.buffers.get(id);
    if (!b) {
      const make = SFX[id];
      if (!make) return null;
      b = this.toBuffer(make());
      this.buffers.set(id, b);
    }
    return b;
  }

  play(id: string, x?: number, y?: number, vol = 1, rate = 1): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const lastT = this.last.get(id) ?? -1;
    if (now - lastT < 0.035) return;
    this.last.set(id, now);
    const b = this.buffer(id);
    if (!b) return;
    let v = vol, pan = 0;
    const g = this.game;
    if (g && x !== undefined && y !== undefined) {
      const dx = x - g.player.x, dy = y - g.player.y;
      const d = Math.hypot(dx, dy);
      if (d > 420) return;
      v *= Math.max(0, 1 - d / 420);
      pan = Math.max(-1, Math.min(1, dx / 240));
    }
    if (v < 0.02) return;
    const src = this.ctx.createBufferSource();
    src.buffer = b;
    src.playbackRate.value = rate * (0.94 + Math.random() * 0.12);
    const gain = this.ctx.createGain();
    gain.gain.value = v;
    const panner = this.ctx.createStereoPanner();
    panner.pan.value = pan;
    src.connect(gain).connect(panner).connect(this.sfx);
    src.start();
  }

  attach(g: Game): void {
    for (const u of this.unsub) u();
    this.unsub = [];
    this.game = g;
    this.unsub.push(
      g.events.on('sound', (s) => this.play(s.id, s.x, s.y, s.vol ?? 1)),
      g.events.on('hit', (h) => {
        if (h.dot) return;
        const t = h.target;
        const id = h.blocked ? 'block' : t.family === 'undead' || t.family === 'construct' ? 'hit_bone' : t.family === 'gloam' || t.family === 'elemental' ? 'hit_magic' : 'hit_flesh';
        this.play(id, t.x, t.y, t.isPlayer ? 1 : 0.85, t.isPlayer ? 0.8 : 1);
        if (h.crit) this.play('crit', t.x, t.y, 0.8);
      }),
      g.events.on('parry', (p) => this.play('parry', p.actor.x, p.actor.y)),
      g.events.on('block', (b) => this.play('block', b.actor.x, b.actor.y, 0.8)),
      g.events.on('levelup', () => this.play('levelup')),
    );
  }

  stopAll(): void {
    for (const l of this.loops.values()) { try { l.src.stop(); } catch { /* already stopped */ } }
    this.loops.clear();
    if (this.padNodes) { for (const o of this.padNodes.osc) o.stop(); this.padNodes = null; }
    for (const u of this.unsub) u();
    this.unsub = [];
    this.game = null;
    this.birds.reset();
  }

  // ---------------------------------------------------------------- ambience
  private loopBuffer(kind: string): AudioBuffer {
    const key = 'loop:' + kind;
    let b = this.buffers.get(key);
    if (b) return b;
    const L = 4;
    const buf = new Buf(L);
    switch (kind) {
      case 'wind': {
        let y = 0;
        for (let i = 0; i < buf.n; i++) {
          const t = i / SR;
          const k = 0.012 + 0.01 * (1 + Math.sin(t * Math.PI * 2 / L * 2)) * 0.5;
          y += (noise() - y) * k;
          buf.d[i] = y * (0.6 + 0.4 * Math.sin(t * Math.PI * 2 / L));
        }
        break;
      }
      case 'rain': noiseBurst(buf, { vol: 0.5, a: 0.01, d: 0.01, s: 1, r: 0.01, lp: 0.5, hp: 0.4 }); break;
      case 'fire': for (let k = 0; k < 40; k++) noiseBurst(buf, { vol: 0.3 + Math.random() * 0.4, start: Math.random() * (L - 0.05), dur: 0.02 + Math.random() * 0.03, d: 0.01, s: 0.1, lp: 0.7 }); noiseBurst(buf, { vol: 0.15, s: 1, lp: 0.05 }); break;
      case 'crickets': for (let k = 0; k < 24; k++) { const s0 = Math.random() * (L - 0.3); for (let c = 0; c < 3; c++) tone(buf, { f0: 4200 + Math.random() * 300, vol: 0.06, start: s0 + c * 0.06, dur: 0.04, a: 0.005, d: 0.01, s: 0.5, r: 0.01 }); } break;
      case 'drips': for (let k = 0; k < 6; k++) tone(buf, { f0: 900 + Math.random() * 800, f1: 400, vol: 0.12, start: Math.random() * (L - 0.2), dur: 0.12, a: 0.002, d: 0.05, s: 0.2, r: 0.05 }); noiseBurst(buf, { vol: 0.08, s: 1, lp: 0.02 }); break;
      case 'swamp': for (let k = 0; k < 10; k++) tone(buf, { f0: 120 + Math.random() * 80, f1: 260, vol: 0.12, start: Math.random() * (L - 0.2), dur: 0.1, a: 0.01, d: 0.04, s: 0.3, r: 0.04 }); for (let k = 0; k < 3; k++) { const s0 = Math.random() * (L - 0.6); tone(buf, { f0: 220, f1: 180, vol: 0.06, start: s0, dur: 0.25, type: 'square', vib: 0.2 }); } break;
      case 'gloam': tone(buf, { f0: 55, vol: 0.25, s: 1, a: 0.5, r: 0.5, type: 'saw', vib: 0.01 }); tone(buf, { f0: 58.3, vol: 0.2, s: 1, a: 0.5, r: 0.5, type: 'saw' }); for (let k = 0; k < 4; k++) tone(buf, { f0: 1200 + Math.random() * 600, vol: 0.02, start: Math.random() * 3, dur: 0.8, a: 0.3, d: 0.2, s: 0.5, r: 0.3, vib: 0.05 }); break;
      case 'waves': { let y = 0; for (let i = 0; i < buf.n; i++) { const t = i / SR; y += (noise() - y) * 0.05; buf.d[i] = y * Math.pow(0.5 + 0.5 * Math.sin((t / L) * Math.PI * 2), 2); } break; }
      case 'lava': for (let k = 0; k < 14; k++) tone(buf, { f0: 60 + Math.random() * 60, f1: 30, vol: 0.2, start: Math.random() * (L - 0.3), dur: 0.25, a: 0.02, d: 0.1, s: 0.3, r: 0.1 }); noiseBurst(buf, { vol: 0.2, s: 1, lp: 0.02 }); break;
    }
    // Crossfade the loop seam.
    const fade = Math.floor(SR * 0.05);
    for (let i = 0; i < fade; i++) {
      const f = i / fade;
      buf.d[i] = buf.d[i] * f + buf.d[buf.n - fade + i] * (1 - f);
    }
    b = this.toBuffer(buf);
    this.buffers.set(key, b);
    return b;
  }

  private setLoop(kind: string, target: number): void {
    if (!this.ctx) return;
    let l = this.loops.get(kind);
    if (!l && target > 0.001) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.loopBuffer(kind);
      src.loop = true;
      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      src.connect(gain).connect(this.amb);
      src.start(0, Math.random() * 3);
      l = { src, gain, target };
      this.loops.set(kind, l);
    }
    if (l) {
      l.target = target;
      const cur = l.gain.gain.value;
      l.gain.gain.value = cur + (target - cur) * 0.05;
    }
  }

  update(g: Game, dt: number): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    this.eventT -= dt;
    const reg = g.currentRegion();
    const biome = reg ? BIOME_BY_ID[reg.biome] : null;
    const night = g.time.isNight;
    const w = g.weather;
    const inside = g.inDungeon;
    const amb = biome?.ambience ?? 'forest';
    const rain = !inside && (w.kind === 'rain' || w.kind === 'storm') ? w.intensity : 0;
    const windy = inside ? 0 : 0.3 + (w.kind === 'blizzard' || w.kind === 'storm' ? 0.6 : 0) * w.intensity + (amb === 'tundra' || amb === 'highland' || amb === 'plains' ? 0.2 : 0);
    this.setLoop('wind', windy * 0.8);
    this.setLoop('rain', rain * 0.7);
    this.setLoop('crickets', !inside && night && (amb === 'forest' || amb === 'plains' || amb === 'moor') && rain < 0.3 ? 0.5 : 0);
    this.setLoop('drips', inside ? 0.6 : 0);
    this.setLoop('swamp', !inside && amb === 'swamp' ? 0.5 : 0);
    this.setLoop('gloam', amb === 'gloam' || g.ps.dread > 60 ? 0.35 + (g.ps.dread > 60 ? 0.3 : 0) : 0);
    this.setLoop('waves', !inside && amb === 'coast' ? 0.45 : 0);
    this.setLoop('lava', !inside && amb === 'volcanic' ? 0.4 : 0);
    // Fire crackle near strong lights.
    let fire = 0;
    for (const l of g.lights) {
      if (l.lantern || l.r < 4 * 16) continue;
      const d = Math.hypot(l.x - g.player.x, l.y - g.player.y);
      fire = Math.max(fire, 1 - d / 160);
    }
    this.setLoop('fire', Math.max(0, fire) * 0.6);
    const combat = g.player.combatTimer < 5 && g.actors.some((a) => !a.dead && !a.isPlayer && a.targetId === g.player.id);
    // Birds: a fight nearby, or deep Dread, hushes them.
    const songs = this.birds.update(dt, { hour: g.time.hourOfDay, land: amb, weather: w.kind, intensity: w.intensity, inside, hush: combat || g.ps.dread >= 60 });
    for (const s of songs) this.sing(s);
    this.updateMusic(g, dt, inside ? 'dungeon' : biome?.key ?? 'hollowpine', combat);
  }

  /** One phrase of birdsong: farther birds are quieter and duller. */
  private sing(s: Song): void {
    const ctx = this.ctx!;
    const key = `${s.species}:${s.seed}:${s.variant}`;
    let b = this.songs.get(key);
    if (!b) {
      const p = synthSong(s.species, s.seed, s.variant);
      b = ctx.createBuffer(1, p.d.length, p.rate);
      b.getChannelData(0).set(p.d);
      this.songs.set(key, b);
      if (this.songs.size > 48) this.songs.delete(this.songs.keys().next().value!);
    }
    const src = ctx.createBufferSource();
    src.buffer = b;
    src.playbackRate.value = 0.97 + Math.random() * 0.06;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 9500 - 7000 * s.dist;
    const gain = ctx.createGain();
    gain.gain.value = 0.12 * (1 - 0.65 * s.dist);
    const pan = ctx.createStereoPanner();
    pan.pan.value = s.pan;
    src.connect(lp).connect(gain).connect(pan).connect(this.amb);
    src.start();
  }

  // ---------------------------------------------------------------- music
  private pluckBuffer(freq: number): AudioBuffer {
    const key = Math.round(freq);
    let b = this.pluckCache.get(key);
    if (!b) {
      const buf = new Buf(2.2);
      pluck(buf, freq, { vol: 0.5, decay: 0.9975, bright: 0.25 });
      for (let i = 0; i < buf.n; i++) buf.d[i] *= Math.min(1, (buf.n - i) / (SR * 0.3));
      b = this.toBuffer(buf);
      this.pluckCache.set(key, b);
    }
    return b;
  }

  private note(freq: number, vol: number, when = 0): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.pluckBuffer(freq);
    const gain = ctx.createGain();
    gain.gain.value = vol;
    const pan = ctx.createStereoPanner();
    pan.pan.value = (Math.random() - 0.5) * 0.8;
    src.connect(gain).connect(pan).connect(this.music);
    src.start(ctx.currentTime + when);
  }

  private drum(vol: number, when = 0, low = true): void {
    const ctx = this.ctx!;
    const key = low ? 'drum_low' : 'drum_tick';
    let b = this.buffers.get(key);
    if (!b) {
      const buf = new Buf(low ? 0.5 : 0.1);
      if (low) { tone(buf, { f0: 90, f1: 40, vol: 0.9, a: 0.002, d: 0.2, s: 0.2, r: 0.2 }); noiseBurst(buf, { vol: 0.3, d: 0.05, s: 0, lp: 0.1, dur: 0.08 }); }
      else noiseBurst(buf, { vol: 0.4, d: 0.03, s: 0, lp: 0.9, hp: 0.6 });
      b = this.toBuffer(buf);
      this.buffers.set(key, b);
    }
    const src = ctx.createBufferSource();
    src.buffer = b;
    const gain = ctx.createGain();
    gain.gain.value = vol;
    src.connect(gain).connect(this.music);
    src.start(ctx.currentTime + when);
  }

  private setPad(root: number): void {
    const ctx = this.ctx!;
    if (this.padNodes && Math.abs(this.padRoot - root) < 0.5) return;
    if (this.padNodes) {
      const old = this.padNodes;
      old.gain.gain.setTargetAtTime(0, ctx.currentTime, 1.5);
      setTimeout(() => { for (const o of old.osc) { try { o.stop(); } catch { /* */ } } }, 6000);
    }
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(0.06, ctx.currentTime, 2.5);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 500;
    filter.Q.value = 0.7;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 250;
    lfo.connect(lfoGain).connect(filter.frequency);
    const osc: OscillatorNode[] = [lfo];
    for (const [mult, det] of [[0.5, -6], [0.5, 7], [0.75, 3], [1, -4]] as [number, number][]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = root * mult;
      o.detune.value = det;
      o.connect(filter);
      o.start();
      osc.push(o);
    }
    lfo.start();
    filter.connect(gain).connect(this.music);
    this.padNodes = { osc, gain };
    this.padRoot = root;
  }

  private updateMusic(g: Game, dt: number, key: string, combat: boolean): void {
    const sc = SCALES[key] ?? SCALES.hollowpine;
    const night = g.time.isNight;
    const root = sc.root * (night ? 0.5 : 1);
    this.setPad(root);
    // Sparse melody.
    this.musicT -= dt;
    if (this.musicT <= 0) {
      this.musicT = combat ? 0.35 + Math.random() * 0.25 : 1.8 + Math.random() * 3.2;
      const deg = sc.steps[Math.floor(Math.random() * sc.steps.length)];
      const oct = Math.random() < 0.3 ? 2 : 1;
      const f = sc.root * Math.pow(2, deg / 12) * oct * (night ? 1 : 1);
      this.note(f, combat ? 0.32 : 0.22);
      if (!combat && Math.random() < 0.35) {
        const deg2 = sc.steps[Math.floor(Math.random() * sc.steps.length)];
        this.note(sc.root * Math.pow(2, deg2 / 12) * 2, 0.14, 0.45 + Math.random() * 0.3);
      }
    }
    if (combat) {
      this.beatT -= dt;
      if (this.beatT <= 0) {
        this.beatT = 0.6;
        this.drum(0.55);
        this.drum(0.15, 0.3, false);
      }
    }
  }
}

export const audio = new AudioEngine();
