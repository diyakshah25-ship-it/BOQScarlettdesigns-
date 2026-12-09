/**
 * Method C: symbol matching from taught samples, with OpenCV (normalised cross-correlation, TM_CCOEFF_NORMED).
 * Pure apart from the `cv` object passed in, so it runs in the browser worker and in Node tests alike.
 *
 * Search is coarse-to-fine: every orientation and a coarse set of scales is matched on a downscaled page, then each
 * candidate is re-scored at full resolution, at its scale and the neighbouring 0.05 steps, in a small window.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
type CV = any;

/** Greyscale image, one byte per pixel: 0 = ink, 255 = paper. */
export interface GreyImage {
  width: number;
  height: number;
  data: Uint8Array | Uint8ClampedArray;
}

export interface MatchSample {
  id: string;
  code: string;
  image: GreyImage;
  /** Current render DPI ÷ the DPI the sample was taught at. */
  scale: number;
}

export interface RawHit {
  sampleId: string;
  code: string;
  /** Box in pixels of the image that was searched. */
  x: number;
  y: number;
  w: number;
  h: number;
  score: number;
  orientation: number;
  scale: number;
}

export interface MatchOptions {
  /** Lowest score kept (the bottom of the threshold slider). */
  minScore?: number;
  minScale?: number;
  maxScale?: number;
  onProgress?: (done: number, total: number) => void;
  shouldCancel?: () => boolean;
}

export const ORIENTATIONS = 8; // 0°, 90°, 180°, 270°, each also mirrored

export function fineScales(min = 0.8, max = 1.25): number[] {
  const out: number[] = [];
  for (let s = min; s <= max + 1e-9; s += 0.05) out.push(Math.round(s * 100) / 100);
  return out;
}

function coarseScales(min: number, max: number): number[] {
  const out: number[] = [];
  for (let s = min; s <= max + 1e-9; s += 0.1) out.push(Math.round(s * 100) / 100);
  if (out[out.length - 1] < max - 0.04) out.push(max);
  return out;
}

/** Keep only pixels within `tolerance` of a colour (furniture colour filter); everything else becomes paper. */
export function toGrey(rgba: Uint8ClampedArray | Uint8Array, width: number, height: number,
  filter: { r: number; g: number; b: number; tolerance: number } | null): GreyImage {
  const out = new Uint8Array(width * height);
  for (let i = 0, p = 0; p < out.length; i += 4, p++) {
    const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2], a = rgba[i + 3];
    if (a === 0) { out[p] = 255; continue; }
    if (filter) {
      const near = Math.abs(r - filter.r) <= filter.tolerance && Math.abs(g - filter.g) <= filter.tolerance && Math.abs(b - filter.b) <= filter.tolerance;
      out[p] = near ? 0 : 255;
    } else {
      out[p] = (r * 299 + g * 587 + b * 114) / 1000;
    }
  }
  return { width, height, data: out };
}

export function cropGrey(img: GreyImage, x: number, y: number, w: number, h: number): GreyImage {
  x = Math.max(0, Math.round(x)); y = Math.max(0, Math.round(y));
  w = Math.min(img.width - x, Math.round(w)); h = Math.min(img.height - y, Math.round(h));
  const out = new Uint8Array(Math.max(0, w * h));
  for (let row = 0; row < h; row++) out.set(img.data.subarray((y + row) * img.width + x, (y + row) * img.width + x + w), row * w);
  return { width: w, height: h, data: out };
}

function toMat(cv: CV, img: GreyImage) {
  const m = new cv.Mat(img.height, img.width, cv.CV_8UC1);
  m.data.set(img.data);
  return m;
}

/** The 8 orientations of a template. Identical ones (symmetric symbols) are dropped. */
function orientations(cv: CV, base: any): { mat: any; o: number }[] {
  const out: { mat: any; o: number }[] = [];
  const keys = new Set<string>();
  for (let o = 0; o < ORIENTATIONS; o++) {
    const m = new cv.Mat();
    if (o >= 4) cv.flip(base, m, 1); else base.copyTo(m);
    const rot = o % 4;
    if (rot) cv.rotate(m, m, [cv.ROTATE_90_CLOCKWISE, cv.ROTATE_180, cv.ROTATE_90_COUNTERCLOCKWISE][rot - 1]);
    const key = `${m.cols}x${m.rows}:${hash(m.data)}`;
    if (keys.has(key)) { m.delete(); continue; }
    keys.add(key);
    out.push({ mat: m, o });
  }
  return out;
}

function hash(data: Uint8Array): number {
  let h = 2166136261;
  for (let i = 0; i < data.length; i++) h = Math.imul(h ^ data[i], 16777619);
  return h >>> 0;
}

/** Downscale for the coarse level, thickening ink first so thin lines are not averaged away. */
function coarsened(cv: CV, src: any, factor: number, f: number) {
  if (f <= 1) return resized(cv, src, factor);
  const k = Math.max(2, Math.round(f * 0.75));
  const kernel = cv.Mat.ones(k, k, cv.CV_8U);
  const thick = new cv.Mat();
  cv.erode(src, thick, kernel);
  const out = resized(cv, thick, factor);
  kernel.delete(); thick.delete();
  return out;
}

function resized(cv: CV, src: any, factor: number) {
  const w = Math.max(1, Math.round(src.cols * factor));
  const h = Math.max(1, Math.round(src.rows * factor));
  const dst = new cv.Mat();
  cv.resize(src, dst, new cv.Size(w, h), 0, 0, factor < 1 ? cv.INTER_AREA : cv.INTER_LINEAR);
  return dst;
}

function hasContrast(cv: CV, m: any): boolean {
  const mean = new cv.Mat();
  const std = new cv.Mat();
  cv.meanStdDev(m, mean, std);
  const s = std.data64F[0];
  mean.delete(); std.delete();
  return s > 2;
}

/**
 * Peaks of a match result at or above `threshold`: pixels above it, strongest first, each one kept unless a
 * stronger kept peak lies within half a template of it. At most `limit` peaks.
 */
function peaks(res: any, tw: number, th: number, threshold: number, limit = 400): { x: number; y: number; score: number }[] {
  const r: Float32Array = res.data32F;
  const cols = res.cols;
  const above: number[] = [];
  for (let i = 0; i < r.length; i++) if (r[i] >= threshold && r[i] <= 1.0001) above.push(i);
  if (!above.length) return [];
  above.sort((a, b) => r[b] - r[a]);
  const hw = Math.max(1, Math.floor(tw / 2));
  const hh = Math.max(1, Math.floor(th / 2));
  // Bucket grid of kept peaks, cell = suppression size, so each check looks at 9 cells.
  const grid = new Map<number, number[]>();
  const out: { x: number; y: number; score: number }[] = [];
  for (const i of above) {
    const x = i % cols, y = (i / cols) | 0;
    const gx = Math.floor(x / hw), gy = Math.floor(y / hh);
    let near = false;
    for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1 && !near; dx++) {
      const cell = grid.get((gy + dy) * 100003 + gx + dx);
      if (cell) for (const k of cell) { const p = out[k]; if (Math.abs(p.x - x) <= hw && Math.abs(p.y - y) <= hh) { near = true; break; } }
    }
    if (near) continue;
    const key = gy * 100003 + gx;
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key)!.push(out.length);
    out.push({ x, y, score: r[i] });
    if (out.length >= limit) break;
  }
  return out;
}

function boxIou(a: RawHit, b: RawHit): number {
  const ix = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const iy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const inter = ix * iy;
  return inter / (a.w * a.h + b.w * b.h - inter);
}

/** NMS among hits of one sample. */
function nms(hits: RawHit[], threshold = 0.3): RawHit[] {
  const kept: RawHit[] = [];
  for (const h of [...hits].sort((a, b) => b.score - a.score)) if (!kept.some((k) => boxIou(k, h) > threshold)) kept.push(h);
  return kept;
}

export function matchSamples(cv: CV, image: GreyImage, samples: MatchSample[], opts: MatchOptions = {}): RawHit[] {
  const minScore = opts.minScore ?? 0.6;
  const minScale = opts.minScale ?? 0.8;
  const maxScale = opts.maxScale ?? 1.25;
  const usable = samples.filter((s) => s.image.width >= 4 && s.image.height >= 4);
  if (!usable.length) return [];

  const full = toMat(cv, image);
  // Downscaled copies of the page, one per factor in use.
  const pyramid = new Map<number, any>([[1, full]]);
  const page = (f: number) => {
    if (!pyramid.has(f)) pyramid.set(f, coarsened(cv, full, 1 / f, f));
    return pyramid.get(f);
  };
  const coarseThreshold = Math.max(0.35, minScore - 0.2);
  const scalesC = coarseScales(minScale, maxScale);
  const scalesF = fineScales(minScale, maxScale);
  const result: RawHit[] = [];
  const res = new cv.Mat();

  try {
    for (let si = 0; si < usable.length; si++) {
      if (opts.shouldCancel?.()) break;
      const s = usable[si];
      const base = toMat(cv, s.image);
      const variants = orientations(cv, base);
      // Coarse level: downscale so this template's short side is still about 12 px.
      const f = Math.max(1, Math.min(6, Math.floor((Math.min(s.image.width, s.image.height) * s.scale * minScale) / 12)));
      const coarse = page(f);
      let candidates: RawHit[] = [];
      for (const v of variants) {
        for (const sc of scalesC) {
          const tpl = coarsened(cv, v.mat, (sc * s.scale) / f, f);
          if (tpl.cols < 4 || tpl.rows < 4 || tpl.cols > coarse.cols || tpl.rows > coarse.rows || !hasContrast(cv, tpl)) { tpl.delete(); continue; }
          cv.matchTemplate(coarse, tpl, res, cv.TM_CCOEFF_NORMED);
          for (const p of peaks(res, tpl.cols, tpl.rows, coarseThreshold)) {
            candidates.push({ sampleId: s.id, code: s.code, x: p.x * f, y: p.y * f, w: tpl.cols * f, h: tpl.rows * f, score: p.score, orientation: v.o, scale: sc });
          }
          tpl.delete();
        }
      }
      // One candidate per spot across orientations and scales, strongest first.
      candidates = nms(candidates, 0.3).slice(0, 600);

      // Refine at full resolution: the coarse scale first, its 0.05 neighbours only when that came close.
      const tplCache = new Map<string, any>();
      const fullTpl = (o: number, sc: number) => {
        const key = `${o}:${sc}`;
        if (!tplCache.has(key)) {
          const t = resized(cv, variants.find((x) => x.o === o)!.mat, sc * s.scale);
          tplCache.set(key, hasContrast(cv, t) ? t : (t.delete(), null));
        }
        return tplCache.get(key);
      };
      const pad = 2 * f + 3;
      const scoreAt = (c: RawHit, sc: number): RawHit | null => {
        const tpl = fullTpl(c.orientation, sc);
        if (!tpl) return null;
        const x0 = Math.max(0, c.x - pad);
        const y0 = Math.max(0, c.y - pad);
        const x1 = Math.min(full.cols, c.x + Math.max(c.w, tpl.cols) + pad);
        const y1 = Math.min(full.rows, c.y + Math.max(c.h, tpl.rows) + pad);
        if (x1 - x0 < tpl.cols || y1 - y0 < tpl.rows) return null;
        const roi = full.roi(new cv.Rect(x0, y0, x1 - x0, y1 - y0));
        cv.matchTemplate(roi, tpl, res, cv.TM_CCOEFF_NORMED);
        const mm = cv.minMaxLoc(res);
        roi.delete();
        if (!Number.isFinite(mm.maxVal)) return null;
        return { ...c, x: x0 + mm.maxLoc.x, y: y0 + mm.maxLoc.y, w: tpl.cols, h: tpl.rows, score: mm.maxVal, scale: sc };
      };
      for (const c of candidates) {
        const near = scalesF.reduce((a, b) => (Math.abs(b - c.scale) < Math.abs(a - c.scale) ? b : a));
        let best = scoreAt(c, near);
        if (!best || best.score < minScore - 0.12) continue;
        for (const sc of scalesF) {
          if (sc === near || Math.abs(sc - c.scale) > 0.076) continue;
          const h = scoreAt(c, sc);
          if (h && h.score > best.score) best = h;
        }
        if (best.score >= minScore) result.push(best);
      }
      for (const t of tplCache.values()) t?.delete();
      for (const v of variants) v.mat.delete();
      base.delete();
      opts.onProgress?.(si + 1, usable.length);
    }
  } finally {
    res.delete();
    for (const m of pyramid.values()) m.delete();
  }
  // Same sample found twice at one spot (two orientations or scales): keep the best.
  const bySample = new Map<string, RawHit[]>();
  for (const h of result) bySample.set(h.sampleId, [...(bySample.get(h.sampleId) ?? []), h]);
  return [...bySample.values()].flatMap((hs) => nms(hs, 0.3));
}
