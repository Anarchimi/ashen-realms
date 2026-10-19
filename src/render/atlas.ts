import { Rectangle, Texture, TextureSource } from 'pixi.js';
import { Pixmap } from '../gfx/pixmap';

interface Page {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  source: TextureSource;
  x: number;
  y: number;
  rowH: number;
  dirty: boolean;
}

/** Shelf-packed texture atlas for procedurally generated sprites. */
export class Atlas {
  private pages: Page[] = [];
  private cache = new Map<string, Texture>();

  constructor(private size = 2048) {}

  private newPage(): Page {
    const canvas = document.createElement('canvas');
    canvas.width = this.size;
    canvas.height = this.size;
    const ctx = canvas.getContext('2d', { willReadFrequently: false })!;
    const source = TextureSource.from(canvas);
    source.scaleMode = 'nearest';
    const p: Page = { canvas, ctx, source, x: 0, y: 0, rowH: 0, dirty: false };
    this.pages.push(p);
    return p;
  }

  has(key: string): boolean {
    return this.cache.has(key);
  }
  get(key: string): Texture | undefined {
    return this.cache.get(key);
  }

  add(pm: Pixmap, key?: string): Texture {
    if (key) {
      const c = this.cache.get(key);
      if (c) return c;
    }
    const pad = 1;
    const w = pm.w + pad * 2, h = pm.h + pad * 2;
    let page = this.pages[this.pages.length - 1] ?? this.newPage();
    if (page.x + w > this.size) {
      page.x = 0;
      page.y += page.rowH;
      page.rowH = 0;
    }
    if (page.y + h > this.size) page = this.newPage();
    const x = page.x + pad, y = page.y + pad;
    const img = page.ctx.createImageData(pm.w, pm.h);
    new Uint32Array(img.data.buffer).set(pm.data);
    page.ctx.putImageData(img, x, y);
    page.x += w;
    page.rowH = Math.max(page.rowH, h);
    page.dirty = true;
    const tex = new Texture({ source: page.source, frame: new Rectangle(x, y, pm.w, pm.h) });
    if (key) this.cache.set(key, tex);
    return tex;
  }

  /** Upload any pages modified since the last flush. */
  flush(): void {
    for (const p of this.pages) {
      if (p.dirty) {
        p.source.update();
        p.dirty = false;
      }
    }
  }
}

export const atlas = new Atlas();
