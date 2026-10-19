/**
 * The size and scale of the view, with no renderer attached (so it can be
 * tested). The default scale is the whole number that fits about 360 world
 * pixels in the window's height. Zooming out lowers the scale smoothly, to half
 * the default at the farthest (and never below 1×): the zoom amount runs from 0
 * (the default view) to 1 (the farthest), and the scale follows it
 * geometrically, so every wheel notch widens the view by the same proportion.
 * The view eases toward the zoom asked for rather than jumping to it. The
 * canvas is one world pixel larger than the window on every side so the smooth
 * camera can shift it by fractions of a pixel.
 */
export const TARGET_H = 360;
/** The farthest zoom-out, as a share of the default scale. */
export const MIN_ZOOM = 0.5;
/** Mouse-wheel notches (or presses of − and =) from the default view to the farthest. */
export const ZOOM_NOTCHES = 8;
/** How quickly the view eases toward the zoom asked for, per second (95% of the way in 0.3 s). */
export const ZOOM_RATE = 10;

export interface Viewport {
  /**
   * Canvas size in world pixels: the visible area plus a one-pixel margin all
   * round. While a zoom eases in, the canvas keeps the larger size until it
   * settles, so it is resized a few times per zoom rather than every frame.
   */
  w: number;
  h: number;
  /** Screen (CSS) pixels per world pixel; fractional when zoomed out. */
  scale: number;
  /** The default (whole-number) scale for this window. */
  base: number;
  /** Zoom-out amount as drawn now: 0 is the default view, 1 the farthest. */
  zoom: number;
  /** World pixels the window shows at this scale (at most w × h). */
  seeW: number;
  seeH: number;
}

/** The whole-number scale that fits about 360 world pixels in the window's height (`forced` > 0 overrides it). */
export function baseScale(ww: number, wh: number, forced = 0): number {
  let scale = Math.max(1, Math.round(wh / TARGET_H));
  while (scale > 1 && ww / scale < 480) scale--;
  if (forced > 0) scale = forced;
  return scale;
}

/** The smallest scale zooming out reaches: half the default, never below 1×. */
export function minScale(base: number): number {
  return Math.max(1, base * MIN_ZOOM);
}

/** The scale at a zoom-out amount (0 is the default view, 1 the farthest). */
export function zoomScale(base: number, zoom: number): number {
  const z = Math.max(0, Math.min(1, zoom));
  return base * Math.pow(minScale(base) / base, z);
}

/** The canvas that covers a window at a scale: even-sized (the view's centre on a whole pixel) plus the shift's margin. */
export function canvasSize(ww: number, wh: number, scale: number): { w: number; h: number } {
  const even = (n: number) => n + (n % 2);
  return { w: even(Math.ceil(ww / scale)) + 2, h: even(Math.ceil(wh / scale)) + 2 };
}

/**
 * The canvas size while the zoom moves from `zoom` toward `toward`, given the
 * current size: big enough for the farther of the two (so the window stays
 * covered), grown in steps of 32 pixels, never shrunk until the zoom settles,
 * then exact.
 */
export function canvasFor(ww: number, wh: number, base: number, zoom: number, toward: number, cur: { w: number; h: number }): { w: number; h: number } {
  const need = canvasSize(ww, wh, Math.min(zoomScale(base, zoom), zoomScale(base, toward)));
  if (zoom === toward) return need;
  const up = (n: number) => Math.ceil(n / 32) * 32 + 2;
  return { w: need.w <= cur.w ? cur.w : up(need.w), h: need.h <= cur.h ? cur.h : up(need.h) };
}

/** The settled view for a window at a zoom-out amount. */
export function viewportFor(ww: number, wh: number, zoom = 0, forced = 0): Viewport {
  const base = baseScale(ww, wh, forced);
  const z = Math.max(0, Math.min(1, zoom));
  const scale = zoomScale(base, z);
  return { ...canvasSize(ww, wh, scale), scale, base, zoom: z, seeW: ww / scale, seeH: wh / scale };
}

/**
 * One frame of easing from the zoom drawn toward the zoom asked for:
 * exponential, so it starts briskly and settles softly at any frame rate, and
 * it lands exactly on the target once within a hair of it.
 */
export function easeZoom(cur: number, target: number, dt: number, rate = ZOOM_RATE): number {
  const next = cur + (target - cur) * (1 - Math.exp(-rate * Math.max(0, dt)));
  return Math.abs(target - next) < 0.002 ? target : next;
}
