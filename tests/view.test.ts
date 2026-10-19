import { describe, expect, it } from 'vitest';
import { MIN_ZOOM, ZOOM_NOTCHES, baseScale, canvasFor, easeZoom, minScale, viewportFor, zoomScale } from '../src/render/view';

/** The view's size and zoom (render/view.ts). */
describe('view and zoom', () => {
  it('the default scale fits about 360 world pixels in the window height', () => {
    expect(baseScale(1920, 1080)).toBe(3);
    expect(baseScale(2560, 1440)).toBe(4);
    expect(baseScale(1280, 720)).toBe(2);
    expect(baseScale(1280, 720, 5)).toBe(5);
  });

  it('zooming out lowers the scale to half the default (never below 1x), by the same proportion each notch', () => {
    expect(MIN_ZOOM).toBe(0.5);
    expect(zoomScale(3, 0)).toBe(3);
    expect(zoomScale(3, 1)).toBeCloseTo(1.5, 9);
    expect(zoomScale(4, 1)).toBeCloseTo(2, 9);
    expect(zoomScale(2, 1)).toBeCloseTo(1, 9);
    expect(zoomScale(1, 1)).toBe(1);
    expect(minScale(1)).toBe(1);
    // Out of range asks are clamped.
    expect(zoomScale(3, 7)).toBeCloseTo(1.5, 9);
    expect(zoomScale(3, -1)).toBe(3);
    // Every notch widens the view by the same ratio.
    const ratios = Array.from({ length: ZOOM_NOTCHES }, (_, k) => zoomScale(3, k / ZOOM_NOTCHES) / zoomScale(3, (k + 1) / ZOOM_NOTCHES));
    for (const r of ratios) expect(r).toBeCloseTo(ratios[0], 9);
    expect(ratios[0]).toBeGreaterThan(1.05);
    expect(ratios[0]).toBeLessThan(1.15);
  });

  it('the farthest view shows twice the default width and height', () => {
    const near = viewportFor(1920, 1080, 0), far = viewportFor(1920, 1080, 1);
    expect(near.scale).toBe(3);
    expect(far.scale).toBeCloseTo(1.5, 9);
    expect(far.seeW / near.seeW).toBeCloseTo(2, 5);
    expect(far.w / near.w).toBeCloseTo(2, 1);
    expect(viewportFor(1920, 1080, 9).zoom).toBe(1);
    expect(viewportFor(1920, 1080, -3).zoom).toBe(0);
  });

  it('the canvas is even-sized with a one-pixel margin, and covers the window at every zoom', () => {
    for (const [ww, wh] of [[1920, 1080], [1366, 768], [2560, 1440], [1280, 720], [1025, 767]]) {
      for (let z = 0; z <= 1.0001; z += 0.05) {
        const v = viewportFor(ww, wh, z);
        expect(v.w % 2).toBe(0);
        expect(v.h % 2).toBe(0);
        // Even after a shift of half a pixel either way, the canvas still covers the window.
        expect((v.w - 1) * v.scale).toBeGreaterThanOrEqual(ww);
        expect((v.h - 1) * v.scale).toBeGreaterThanOrEqual(wh);
      }
    }
  });

  it('a zoom eases in smoothly, at the same pace at any frame rate, and lands exactly', () => {
    const run = (fps: number, seconds: number) => { let z = 0; for (let i = 0; i < Math.round(fps * seconds); i++) z = easeZoom(z, 1, 1 / fps); return z; };
    // Moving within the first frame, most of the way in a fifth of a second, there by 0.7 s.
    expect(run(60, 1 / 60)).toBeGreaterThan(0.1);
    expect(run(60, 1 / 60)).toBeLessThan(0.3);
    expect(run(60, 0.2)).toBeGreaterThan(0.8);
    expect(run(60, 0.7)).toBe(1);
    expect(Math.abs(run(30, 0.2) - run(144, 0.2))).toBeLessThan(0.01);
  });

  it('while a zoom eases, the canvas covers the window every frame and is resized only a few times', () => {
    for (const [ww, wh] of [[1920, 1080], [2560, 1440], [1366, 768]]) {
      for (const [from, to] of [[0, 1], [1, 0], [0, 1 / ZOOM_NOTCHES], [0.5, 0.25]]) {
        let v = viewportFor(ww, wh, from);
        let z = from, resizes = 0;
        for (let frame = 0; frame < 120; frame++) {
          z = easeZoom(z, to, 1 / 60);
          const size = canvasFor(ww, wh, v.base, z, to, v);
          if (size.w !== v.w || size.h !== v.h) resizes++;
          v = { ...v, ...size, scale: zoomScale(v.base, z), zoom: z };
          expect(v.w % 2).toBe(0);
          expect((v.w - 1) * v.scale).toBeGreaterThanOrEqual(ww);
          expect((v.h - 1) * v.scale).toBeGreaterThanOrEqual(wh);
        }
        expect(z).toBe(to);
        // Settled on the exact size for the new zoom.
        const exact = viewportFor(ww, wh, to);
        expect([v.w, v.h]).toEqual([exact.w, exact.h]);
        expect(resizes).toBeLessThanOrEqual(2);
      }
    }
  });
});
