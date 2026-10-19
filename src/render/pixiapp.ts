import { Application, TextureSource } from 'pixi.js';
import { Viewport, baseScale, canvasFor, viewportFor, zoomScale } from './view';

/**
 * Pixi application rendered at a low internal resolution and scaled up with
 * CSS for crisp pixel art.
 *
 * The camera is smooth although the world is drawn on whole pixels: the canvas
 * is one world pixel larger than the window on every side, and each frame it
 * is shifted by the camera's leftover fraction of a pixel at screen resolution
 * (`shiftCanvas`). Zooming changes the CSS scale every frame as it eases, and
 * the canvas size only when it must (`fitView`). Sizes and zoom are in `view.ts`.
 */
export type { Viewport } from './view';
export { MIN_ZOOM, TARGET_H, ZOOM_NOTCHES } from './view';

export function windowSize(): { ww: number; wh: number } {
  const ww = window.innerWidth || document.documentElement.clientWidth || 1280;
  const wh = window.innerHeight || document.documentElement.clientHeight || 720;
  return { ww, wh };
}

/** `?scale=N` forces the default scale. */
function forcedScale(): number {
  return Number(new URLSearchParams(location.search).get('scale')) || 0;
}

/** The settled view for the current window at a zoom-out amount. */
export function computeViewport(zoom = 0): Viewport {
  const { ww, wh } = windowSize();
  return viewportFor(ww, wh, zoom, forcedScale());
}

function placeCanvas(cv: HTMLCanvasElement, v: Viewport): void {
  const { ww, wh } = windowSize();
  const set = (k: 'width' | 'height' | 'left' | 'top', val: string) => { if (cv.style[k] !== val) cv.style[k] = val; };
  set('width', `${v.w * v.scale}px`);
  set('height', `${v.h * v.scale}px`);
  // Centred on the window (the margin hangs just outside it).
  set('left', `${Math.round((ww - v.w * v.scale) / 2)}px`);
  set('top', `${Math.round((wh - v.h * v.scale) / 2)}px`);
}

export async function createApp(host: HTMLElement, zoom = 0): Promise<{ app: Application; viewport: Viewport }> {
  TextureSource.defaultOptions.scaleMode = 'nearest';
  const viewport = computeViewport(zoom);
  const app = new Application();
  await app.init({
    width: viewport.w,
    height: viewport.h,
    antialias: false,
    resolution: 1,
    autoDensity: false,
    backgroundColor: 0x0d0a0e,
    autoStart: false,
    preference: 'webgl',
    powerPreference: 'high-performance',
  });
  const cv = app.canvas as HTMLCanvasElement;
  cv.id = 'game-canvas';
  cv.style.imageRendering = 'pixelated';
  placeCanvas(cv, viewport);
  host.appendChild(cv);
  return { app, viewport };
}

/**
 * Fit the canvas to the window and the zoom: `zoom` is the amount drawn this
 * frame, `toward` the amount it is easing to. The CSS scale follows `zoom`
 * exactly; the renderer is resized only when the canvas must grow, and once
 * more when the zoom settles (see `canvasFor`).
 */
export function fitView(app: Application, viewport: Viewport, zoom: number, toward = zoom): void {
  const { ww, wh } = windowSize();
  const base = baseScale(ww, wh, forcedScale());
  const scale = zoomScale(base, zoom);
  const size = canvasFor(ww, wh, base, zoom, toward, viewport);
  if (size.w !== viewport.w || size.h !== viewport.h) app.renderer.resize(size.w, size.h);
  Object.assign(viewport, { w: size.w, h: size.h, scale, base, zoom, seeW: ww / scale, seeH: wh / scale });
  placeCanvas(app.canvas as HTMLCanvasElement, viewport);
}

/**
 * Shift the canvas by a fraction of a world pixel (dx, dy in world pixels,
 * each within ±0.5), rounded to whole device pixels so the art stays crisp.
 */
export function shiftCanvas(app: Application, viewport: Viewport, dx: number, dy: number): void {
  const dpr = window.devicePixelRatio || 1;
  const px = Math.round(dx * viewport.scale * dpr) / dpr, py = Math.round(dy * viewport.scale * dpr) / dpr;
  const cv = app.canvas as HTMLCanvasElement;
  const t = `translate(${px}px, ${py}px)`;
  if (cv.style.transform !== t) cv.style.transform = t;
}
