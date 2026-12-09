// @vitest-environment node
import { describe, expect, it, beforeAll } from 'vitest';
import { createRequire } from 'node:module';
import { createCanvas, DOMMatrix, ImageData, Path2D } from '@napi-rs/canvas';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { CHAIRS, makeUntagged } from '../../tests/fixtures/make-fixtures';
import { cropGrey, matchSamples, toGrey, type GreyImage } from './matcher';

const g = globalThis as Record<string, unknown>;
// pdf.js in Node draws on @napi-rs/canvas, which needs its own Path2D.
g.Path2D = Path2D; g.DOMMatrix ??= DOMMatrix; g.ImageData ??= ImageData;

/* eslint-disable @typescript-eslint/no-explicit-any */
// The OpenCV module object has a `then` method, so it must never be returned from an async function directly.
async function loadCv(): Promise<{ cv: any }> {
  const cv = createRequire(import.meta.url)('@techstark/opencv-js');
  if (!cv.Mat) await new Promise<void>((resolve) => { cv.onRuntimeInitialized = () => resolve(); });
  return { cv };
}

const DPI = 150;

describe('Method C on untagged.pdf', () => {
  let cv: any;
  let image: GreyImage;
  let toPx: (x: number, y: number) => [number, number];

  beforeAll(async () => {
    ({ cv } = await loadCv());
    const doc = await pdfjs.getDocument({ data: await makeUntagged(), isEvalSupported: false, disableFontFace: true }).promise;
    const page = await doc.getPage(1);
    const vp = page.getViewport({ scale: DPI / 72 });
    const canvas = createCanvas(Math.ceil(vp.width), Math.ceil(vp.height));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas: canvas as unknown as HTMLCanvasElement, viewport: vp }).promise;
    image = toGrey(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, null);
    toPx = (x, y) => vp.convertToViewportPoint(x, y) as [number, number];
  }, 60000);

  it('finds all 6 chairs (2 rotated, 1 mirrored) from one taught sample and does not label the round table', () => {
    const c = CHAIRS[0];
    const [x0, y1] = toPx(c.x - 5 - 3, c.y - 3);
    const [x1, y0] = toPx(c.x + 26 + 3, c.y + 30 + 3);
    const sample = cropGrey(image, x0, y0, x1 - x0, y1 - y0);
    const t = performance.now();
    const hits = matchSamples(cv, image, [{ id: 's1', code: 'FUR-SE-09', image: sample, scale: 1 }], { minScore: 0.6 });
    const ms = performance.now() - t;
    const good = hits.filter((h) => h.score >= 0.8);
    expect(good).toHaveLength(6);
    // Every hit is on a chair, none on the round table at (300, 180).
    const [tx, ty] = toPx(300, 180);
    expect(hits.some((h) => tx >= h.x && tx <= h.x + h.w && ty >= h.y && ty <= h.y + h.h)).toBe(false);
    for (const ch of CHAIRS) {
      const [cx, cy] = toPx(ch.x + ch.m[0] * 10 + ch.m[2] * 12, ch.y + ch.m[1] * 10 + ch.m[3] * 12);
      expect(good.some((h) => cx >= h.x - 4 && cx <= h.x + h.w + 4 && cy >= h.y - 4 && cy <= h.y + h.h + 4), `chair at ${ch.x},${ch.y}`).toBe(true);
    }
    console.log('scores', good.map((h) => h.score.toFixed(3)).join(' '), `${Math.round(ms)} ms`);
  }, 60000);
});
