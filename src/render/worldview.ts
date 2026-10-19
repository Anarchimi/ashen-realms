import { Container, Sprite, Texture } from 'pixi.js';
import { OBJ_BY_ID, O } from '../world/defs';
import { CHUNK, F_INDOOR, Roof, TILE, TileMap } from '../world/tilemap';
import { atlas } from './atlas';
import { objTexture, roofTexture, wallTexture } from './artcache';
import { CHUNK_PX, ChunkJob, beginChunk, renderChunk, stepChunk } from './chunkgen';
import { GroundFn, buildGroundStyles } from './groundstyle';
import { ROOF_OVERHANG, ROOF_RISE } from './art/roofs';
import { WALL_H } from './art/walls';
import { hash2 } from '../core/rng';

/** Scene management for the tile world: chunk textures, standing objects, walls, roofs. */

interface ObjSprite {
  sprite: Sprite;
  tile: number;
  objId: number;
  state: number | undefined;
  tree: boolean;
  door: boolean;
  footY: number;
}

interface ChunkView {
  cx: number;
  cy: number;
  version: number;
  /** objVersion the standing sprites were built at. */
  objVersion: number;
  ground: Sprite;
  canvas: HTMLCanvasElement;
  tex: Texture;
  objs: ObjSprite[];
  roofs: number[];
}

const pool: { canvas: HTMLCanvasElement; tex: Texture }[] = [];
const pixelBuf = new Uint32Array(CHUNK_PX * CHUNK_PX);
const jobBuf = new Uint32Array(CHUNK_PX * CHUNK_PX);
/** Ground rendering allowed per frame for streaming/rebuilds (ms). */
const SLICE_MS = 2.5;

export class WorldView {
  readonly root = new Container();
  readonly groundLayer = new Container();
  readonly decalLayer = new Container();
  readonly shadowLayer = new Container();
  readonly sorted = new Container();
  readonly overLayer = new Container();
  private styles: GroundFn[];
  private chunks = new Map<number, ChunkView>();
  map: TileMap | null = null;
  private roofSprites = new Map<number, { sprite: Sprite; refs: number; roof: Roof; alpha: number }>();
  private roofsByChunk = new Map<number, number[]>();
  /** Tiles whose door should render open this frame. */
  openDoors = new Set<number>();
  private fadedTrees: ObjSprite[] = [];
  /** The chunk whose ground is being rendered a few rows per frame. */
  private job: { k: number; job: ChunkJob; version: number } | null = null;

  constructor() {
    this.styles = buildGroundStyles();
    this.sorted.sortableChildren = true;
    this.root.addChild(this.groundLayer, this.decalLayer, this.shadowLayer, this.sorted, this.overLayer);
  }

  setMap(map: TileMap, _key: string): void {
    this.job = null;
    for (const c of [...this.chunks.keys()]) this.unloadChunk(c);
    for (const r of this.roofSprites.values()) r.sprite.destroy();
    this.roofSprites.clear();
    this.map = map;
    this.roofsByChunk.clear();
    for (const r of map.roofs) {
      const cx0 = Math.floor(r.x / CHUNK), cx1 = Math.floor((r.x + r.w) / CHUNK);
      const cy0 = Math.floor(r.y / CHUNK), cy1 = Math.floor((r.y + r.h) / CHUNK);
      for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
        const k = cy * 4096 + cx;
        let l = this.roofsByChunk.get(k);
        if (!l) { l = []; this.roofsByChunk.set(k, l); }
        l.push(r.id);
      }
    }
  }

  private key(cx: number, cy: number): number {
    return cy * 4096 + cx;
  }

  /** Synchronously build every chunk needed for the given view (used after teleports). */
  warm(camX: number, camY: number, vw: number, vh: number): void {
    this.update(camX, camY, vw, vh, camX, camY, 1e9);
  }

  /**
   * `vw` × `vh` is the canvas; `seeW` × `seeH` the part of it the window shows,
   * which is smaller while a zoom eases out: chunks the window does not show yet
   * are streamed a little per frame rather than built at once.
   */
  update(camX: number, camY: number, vw: number, vh: number, px: number, py: number, budgetMs = 5, seeW = vw, seeH = vh): void {
    const map = this.map;
    if (!map) return;
    this.root.position.set(Math.round(vw / 2 - camX), Math.round(vh / 2 - camY));
    const margin = 48;
    const range = (w: number, h: number) => ({
      x0: Math.max(0, Math.floor((camX - w / 2 - margin) / CHUNK_PX)),
      x1: Math.min(map.chunksW - 1, Math.floor((camX + w / 2 + margin) / CHUNK_PX)),
      y0: Math.max(0, Math.floor((camY - h / 2 - margin) / CHUNK_PX)),
      y1: Math.min(map.chunksH - 1, Math.floor((camY + h / 2 + margin + 64) / CHUNK_PX)),
    });
    const all = range(vw, vh);
    const { x0: cx0, x1: cx1, y0: cy0, y1: cy1 } = range(Math.min(vw, seeW), Math.min(vh, seeH));
    // Unload far chunks.
    for (const [k, c] of this.chunks) {
      if (c.cx < all.x0 - 2 || c.cx > all.x1 + 2 || c.cy < all.y0 - 2 || c.cy > all.y1 + 2) this.unloadChunk(k);
    }
    // A visible chunk with no ground at all must be built now (after a teleport, or faster-than-prefetch travel).
    const t0 = performance.now();
    let built = 0;
    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const k = this.key(cx, cy);
        if (this.chunks.has(k)) continue;
        if (built > 0 && performance.now() - t0 > budgetMs * 3) continue;
        if (this.job?.k === k) this.job = null;
        this.buildChunk(k);
        built++;
      }
    }
    // Standing sprites follow object changes immediately (chests, braziers, gates).
    for (const c of this.chunks.values()) {
      const v = map.objVersion[c.cy * map.chunksW + c.cx];
      if (c.objVersion !== v) { this.buildObjects(c); c.objVersion = v; }
    }
    // Everything else — prefetching the ring around the view and re-baking edited ground —
    // renders a few rows per frame; a stale chunk keeps its old texture until the new one is done.
    if (budgetMs < 1e8) this.streamGround(map, camX, camY, all.x0 - 1, all.x1 + 1, all.y0 - 1, all.y1 + 1);
    atlas.flush();
    this.updateDynamic(px, py);
  }

  private streamGround(map: TileMap, camX: number, camY: number, x0: number, x1: number, y0: number, y1: number): void {
    const t0 = performance.now();
    while (performance.now() - t0 < SLICE_MS) {
      if (!this.job) {
        let best = -1, bd = Infinity;
        for (let cy = Math.max(0, y0); cy <= Math.min(map.chunksH - 1, y1); cy++) {
          for (let cx = Math.max(0, x0); cx <= Math.min(map.chunksW - 1, x1); cx++) {
            const k = this.key(cx, cy);
            const c = this.chunks.get(k);
            if (c && c.version === map.chunkVersion[cy * map.chunksW + cx]) continue;
            const d = Math.hypot(cx * CHUNK_PX + CHUNK_PX / 2 - camX, cy * CHUNK_PX + CHUNK_PX / 2 - camY);
            if (d < bd) { bd = d; best = k; }
          }
        }
        if (best < 0) return;
        const cx = best % 4096, cy = Math.floor(best / 4096);
        this.job = { k: best, job: beginChunk(map, cx, cy, jobBuf), version: map.chunkVersion[cy * map.chunksW + cx] };
      }
      const j = this.job;
      if (stepChunk(j.job, this.styles, 2)) {
        this.job = null;
        const cx = j.k % 4096, cy = Math.floor(j.k / 4096);
        // Drop the result if the player has since moved far away from it.
        if (cx >= x0 - 1 && cx <= x1 + 1 && cy >= y0 - 1 && cy <= y1 + 1) this.commitChunk(j.k, jobBuf, j.version);
      }
    }
  }

  private buildChunk(k: number): void {
    const map = this.map!;
    const cx = k % 4096, cy = Math.floor(k / 4096);
    const version = map.chunkVersion[cy * map.chunksW + cx];
    renderChunk(map, cx, cy, this.styles, pixelBuf);
    this.commitChunk(k, pixelBuf, version);
  }

  /** Upload a rendered ground buffer into the chunk's texture (creating the chunk view if needed). */
  private commitChunk(k: number, buf: Uint32Array, version: number): void {
    const map = this.map!;
    const cx = k % 4096, cy = Math.floor(k / 4096);
    let c = this.chunks.get(k);
    if (!c) {
      const p = pool.pop() ?? (() => {
        const canvas = document.createElement('canvas');
        canvas.width = CHUNK_PX;
        canvas.height = CHUNK_PX;
        const tex = Texture.from(canvas);
        tex.source.scaleMode = 'nearest';
        return { canvas, tex };
      })();
      const ground = new Sprite(p.tex);
      ground.position.set(cx * CHUNK_PX, cy * CHUNK_PX);
      this.groundLayer.addChild(ground);
      c = { cx, cy, version: 0, objVersion: -1, ground, canvas: p.canvas, tex: p.tex, objs: [], roofs: [] };
      this.chunks.set(k, c);
      // Roofs touching this chunk.
      for (const rid of this.roofsByChunk.get(k) ?? []) {
        let rs = this.roofSprites.get(rid);
        if (!rs) {
          const roof = map.roofs[rid];
          const sprite = new Sprite(roofTexture(roof));
          sprite.position.set(roof.x * TILE - ROOF_OVERHANG, roof.y * TILE - WALL_H - ROOF_RISE);
          sprite.zIndex = (roof.y + roof.h) * TILE + 0.5;
          this.sorted.addChild(sprite);
          rs = { sprite, refs: 0, roof, alpha: 1 };
          this.roofSprites.set(rid, rs);
        }
        rs.refs++;
        c.roofs.push(rid);
      }
    }
    const ctx = c.canvas.getContext('2d')!;
    // putImageData copies the pixels, so the shared buffer can be viewed directly.
    ctx.putImageData(new ImageData(new Uint8ClampedArray(buf.buffer as ArrayBuffer, buf.byteOffset, buf.byteLength), CHUNK_PX, CHUNK_PX), 0, 0);
    c.tex.source.update();
    c.version = version;
    this.buildObjects(c);
    c.objVersion = map.objVersion[cy * map.chunksW + cx];
  }

  private buildObjects(c: ChunkView): void {
    const map = this.map!;
    for (const o of c.objs) o.sprite.destroy();
    c.objs = [];
    const x0 = c.cx * CHUNK, y0 = c.cy * CHUNK;
    const stumpId = O.stump;
    for (let ty = y0; ty < Math.min(map.h, y0 + CHUNK); ty++) {
      for (let tx = x0; tx < Math.min(map.w, x0 + CHUNK); tx++) {
        const i = ty * map.w + tx;
        const w = map.wall[i];
        if (w) {
          const n = map.wallAt(tx, ty - 1) !== 0, s = map.wallAt(tx, ty + 1) !== 0;
          if (n && s) continue; // baked interior
          const e = map.wallAt(tx + 1, ty) !== 0, wv = map.wallAt(tx - 1, ty) !== 0;
          const mask = (n ? 1 : 0) | (e ? 2 : 0) | (s ? 4 : 0) | (wv ? 8 : 0);
          const variant = hash2(tx, ty, 77) & 3;
          const sp = new Sprite(wallTexture(w, mask, variant));
          sp.anchor.set(0, 1);
          sp.position.set(tx * TILE, ty * TILE + TILE);
          sp.zIndex = ty * TILE + TILE;
          this.sorted.addChild(sp);
          c.objs.push({ sprite: sp, tile: i, objId: 0, state: undefined, tree: false, door: false, footY: ty * TILE + TILE });
          continue;
        }
        const o = map.obj[i];
        if (!o) continue;
        const def = OBJ_BY_ID[o];
        if (!def.tall) continue;
        const st = map.objState.get(i);
        let objId = o;
        if (def.kind === 'tree' && st !== undefined && st > 0) objId = stumpId;
        const t = objTexture(objId, map.objVar[i] & 15, st);
        const sp = new Sprite(t.tex);
        const isDoor = def.kind === 'door';
        sp.anchor.set(t.ax / t.w, t.ay / t.h);
        const jitter = def.kind === 'tree' || def.kind === 'plant' || def.kind === 'rock' ? ((map.objVar[i] >> 4) & 7) - 3 : 0;
        const footY = isDoor ? ty * TILE + TILE - 1 : ty * TILE + 13;
        sp.position.set(tx * TILE + 8 + (isDoor ? 0 : jitter * 0.5), footY);
        if (isDoor) sp.position.y = ty * TILE + TILE;
        if (def.key === 'sconce') sp.position.y = ty * TILE + 4;
        if ((map.objVar[i] >> 7) & 1 && (def.kind === 'tree' || def.kind === 'plant' || def.kind === 'rock')) sp.scale.x = -1;
        sp.zIndex = isDoor ? ty * TILE + TILE : footY;
        this.sorted.addChild(sp);
        c.objs.push({ sprite: sp, tile: i, objId: o, state: st, tree: def.kind === 'tree' && objId === o, door: isDoor, footY });
      }
    }
  }

  private unloadChunk(k: number): void {
    const c = this.chunks.get(k);
    if (!c) return;
    for (const o of c.objs) o.sprite.destroy();
    c.ground.destroy({ texture: false });
    pool.push({ canvas: c.canvas, tex: c.tex });
    for (const rid of c.roofs) {
      const rs = this.roofSprites.get(rid);
      if (!rs) continue;
      rs.refs--;
      if (rs.refs <= 0) {
        rs.sprite.destroy();
        this.roofSprites.delete(rid);
      }
    }
    this.chunks.delete(k);
  }

  /** Per-frame: doors, canopy fade, roof fade. */
  private updateDynamic(px: number, py: number): void {
    const map = this.map!;
    for (const o of this.fadedTrees) o.sprite.alpha = Math.min(1, o.sprite.alpha + 0.08);
    this.fadedTrees = this.fadedTrees.filter((o) => !o.sprite.destroyed && o.sprite.alpha < 1);
    const ptx = Math.floor(px / TILE), pty = Math.floor(py / TILE);
    const pck = this.key(Math.floor(ptx / CHUNK), Math.floor(pty / CHUNK));
    // Doors and canopy in nearby chunks.
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const c = this.chunks.get(pck + dy * 4096 + dx);
        if (!c) continue;
        for (const o of c.objs) {
          if (o.door) {
            const open = this.openDoors.has(o.tile);
            const t = objTexture(o.objId, map.objVar[o.tile] & 15, open ? 1 : (map.objState.get(o.tile) ?? 0));
            if (o.sprite.texture !== t.tex) o.sprite.texture = t.tex;
          } else if (o.tree) {
            const sp = o.sprite;
            const halfW = sp.texture.width * 0.42;
            const top = o.footY - sp.texture.height + 8;
            if (py < o.footY - 2 && py > top && Math.abs(px - sp.x) < halfW) {
              sp.alpha = Math.max(0.42, sp.alpha - 0.12);
              if (!this.fadedTrees.includes(o)) this.fadedTrees.push(o);
            }
          }
        }
      }
    }
    // Roofs.
    const pi = map.inBounds(ptx, pty) ? pty * map.w + ptx : -1;
    const indoor = pi >= 0 && (map.flags[pi] & F_INDOOR) !== 0;
    for (const rs of this.roofSprites.values()) {
      const r = rs.roof;
      const inside = indoor && ptx >= r.x && ptx < r.x + r.w && pty >= r.y && pty < r.y + r.h;
      const target = inside ? 0 : 1;
      rs.alpha += (target - rs.alpha) * 0.2;
      rs.sprite.alpha = rs.alpha;
      rs.sprite.visible = rs.alpha > 0.02;
    }
  }

  /** Force a chunk rebuild (e.g. object state changed without version bump). */
  invalidateTile(tx: number, ty: number): void {
    const map = this.map;
    if (!map) return;
    const cx = Math.floor(tx / CHUNK), cy = Math.floor(ty / CHUNK);
    map.chunkVersion[cy * map.chunksW + cx]++;
    map.objVersion[cy * map.chunksW + cx]++;
  }

  get loadedChunks(): number {
    return this.chunks.size;
  }
}
