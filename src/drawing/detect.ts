import { newId } from '../lib/ids';
import type { Product, BoqType } from '../types';
import { buildTagIndex, layerCode, looksLikeCode } from './codes';
import { centre, groupTouching, iou, multiply, normBox, pointInBox, transformBox } from './geometry';
import type { BBox, Detection, RoomLabel } from './types';

/** A text item from the PDF text layer, in PDF user space. (x, y) is the lower-left corner. */
export interface PdfTextItem {
  str: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export function textBox(t: PdfTextItem): BBox {
  return normBox([t.x, t.y, t.x + t.w, t.y + Math.max(t.h, 1)]);
}

function inCrop(b: BBox, crop: BBox | null): boolean {
  if (!crop) return true;
  const [cx, cy] = centre(b);
  return pointInBox(cx, cy, crop);
}

function detection(partial: Omit<Detection, 'id' | 'roomId' | 'accepted'> & { accepted?: boolean }): Detection {
  return { id: newId(), roomId: null, accepted: partial.accepted ?? partial.status !== 'unmatched', ...partial };
}

// ---------------------------------------------------------------- Method A: code tags in the text layer

export function detectTags(items: PdfTextItem[], products: Product[], boqType: BoqType, page: number, crop: BBox | null): Detection[] {
  const index = buildTagIndex(products, boqType);
  const out: Detection[] = [];
  for (const t of items) {
    const r = index.lookup(t.str);
    if (!r) continue;
    const bbox = textBox(t);
    if (!inCrop(bbox, crop)) continue;
    if (r.kind === 'code') out.push(detection({ page, bbox, code: r.code, method: 'A', score: 1, status: 'exact' }));
    else out.push(detection({ page, bbox, code: null, method: 'A', score: 1, status: 'unmatched', label: r.label, accepted: false }));
  }
  return out;
}

/** How many text items are tags of any kind (for the step 2 report). */
export function countTags(items: PdfTextItem[], products: Product[], boqType: BoqType): number {
  const index = buildTagIndex(products, boqType);
  return items.filter((t) => index.lookup(t.str)?.kind === 'code').length;
}

// ---------------------------------------------------------------- Method B: PDF layers (optional content groups)

/** The pdf.js OPS numbers this walk needs (passed in so this module does not import pdf.js). */
export interface OpsTable {
  save: number;
  restore: number;
  transform: number;
  constructPath: number;
  beginMarkedContent: number;
  beginMarkedContentProps: number;
  endMarkedContent: number;
  paintFormXObjectBegin: number;
  paintFormXObjectEnd: number;
}

export interface OperatorListLike {
  fnArray: number[];
  argsArray: unknown[];
}

interface OcData {
  type?: string;
  id?: string;
  ids?: string[];
}

/**
 * Walk the operator list and collect the bounding box of every path drawn inside each optional content group.
 * Returns layer name → path boxes in PDF user space.
 */
export function layerPathBoxes(opList: OperatorListLike, ops: OpsTable, groupName: (id: string) => string | undefined): Map<string, BBox[]> {
  const result = new Map<string, BBox[]>();
  let ctm = [1, 0, 0, 1, 0, 0];
  const ctmStack: number[][] = [];
  const formStack: number[][] = [];
  // Each marked-content level: the layer name for an OC group, or null for other marked content.
  const mc: (string | null)[] = [];
  const currentLayer = () => {
    for (let i = mc.length - 1; i >= 0; i--) if (mc[i]) return mc[i];
    return null;
  };

  for (let i = 0; i < opList.fnArray.length; i++) {
    const fn = opList.fnArray[i];
    const args = opList.argsArray[i] as unknown[] | null;
    if (fn === ops.save) ctmStack.push(ctm);
    else if (fn === ops.restore) ctm = ctmStack.pop() ?? ctm;
    else if (fn === ops.transform && args) ctm = multiply(args as number[], ctm);
    else if (fn === ops.paintFormXObjectBegin && args) {
      formStack.push(ctm);
      const m = args[0] as number[] | null;
      if (m) ctm = multiply(Array.from(m), ctm);
    } else if (fn === ops.paintFormXObjectEnd) ctm = formStack.pop() ?? ctm;
    else if (fn === ops.beginMarkedContent) mc.push(null);
    else if (fn === ops.beginMarkedContentProps && args) {
      let name: string | null = null;
      if (args[0] === 'OC' && args[1]) {
        const oc = args[1] as OcData;
        const id = oc.id ?? oc.ids?.[0];
        if (id) name = groupName(id) ?? null;
      }
      mc.push(name);
    } else if (fn === ops.endMarkedContent) mc.pop();
    else if (fn === ops.constructPath && args) {
      const layer = currentLayer();
      if (!layer) continue;
      const mm = args[2] as ArrayLike<number> | null;
      if (!mm || mm.length < 4 || !Number.isFinite(mm[0])) continue;
      const box = transformBox(ctm, [mm[0], mm[1], mm[2], mm[3]]);
      const list = result.get(layer) ?? [];
      list.push(box);
      result.set(layer, list);
    }
  }
  return result;
}

/** One piece per separate group of touching paths in each library layer. */
export function detectLayers(layerBoxes: Map<string, BBox[]>, products: Product[], boqType: BoqType, page: number, crop: BBox | null): Detection[] {
  const out: Detection[] = [];
  for (const [name, boxes] of layerBoxes) {
    const r = layerCode(name, products, boqType);
    if (!r) continue;
    for (const bbox of groupTouching(boxes)) {
      if (!inCrop(bbox, crop)) continue;
      if (r.kind === 'code') out.push(detection({ page, bbox, code: r.code, method: 'B', score: 1, status: 'exact' }));
      else out.push(detection({ page, bbox, code: null, method: 'B', score: 1, status: 'unmatched', label: r.label, accepted: false }));
    }
  }
  return out;
}

/** Library layers found (for the step 2 report). */
export function libraryLayerNames(names: string[], products: Product[], boqType: BoqType): string[] {
  return names.filter((n) => layerCode(n, products, boqType)?.kind === 'code');
}

// ---------------------------------------------------------------- merging and suppression

/** A tag inside a layer box, or boxes with IoU > 0.3, are the same symbol: keep one (the layer's box, the tag's code). */
export function mergeExact(tags: Detection[], layers: Detection[]): Detection[] {
  const used = new Set<string>();
  const merged: Detection[] = [];
  for (const b of layers) {
    const a = tags.find((t) => !used.has(t.id) && (iou(t.bbox, b.bbox) > 0.3 || pointInBox(...centre(t.bbox), b.bbox)));
    if (a) {
      used.add(a.id);
      merged.push({ ...b, code: a.code ?? b.code, status: a.code || b.code ? 'exact' : 'unmatched', label: a.label ?? b.label, accepted: !!(a.code ?? b.code) });
    } else merged.push(b);
  }
  return [...merged, ...tags.filter((t) => !used.has(t.id))];
}

/**
 * Non-maximum suppression across all samples and products: of boxes with IoU > threshold, keep the highest score,
 * recording the best other product as runner-up.
 */
export function suppress(dets: Detection[], threshold = 0.3): Detection[] {
  const sorted = [...dets].sort((a, b) => b.score - a.score);
  const kept: Detection[] = [];
  for (const d of sorted) {
    const winner = kept.find((k) => iou(k.bbox, d.bbox) > threshold);
    if (!winner) { kept.push({ ...d }); continue; }
    if (d.code && d.code !== winner.code && (!winner.runnerUp || winner.runnerUp.score < d.score)) {
      winner.runnerUp = { code: d.code, score: d.score };
    }
  }
  return kept;
}

/** Exact detections win over symbol matches at the same spot. */
export function combineWithExact(exact: Detection[], matched: Detection[]): Detection[] {
  return [...exact, ...matched.filter((m) => !exact.some((e) => iou(e.bbox, m.bbox) > 0.3 || pointInBox(...centre(e.bbox), m.bbox)))];
}

export function statusForScore(score: number, likely: number): Detection['status'] {
  return score >= likely ? 'likely' : 'review';
}

// ---------------------------------------------------------------- rooms

const SIZE_PATTERN = /\d+(\.\d+)?\s*[xX×]\s*\d+/;
const SCALE_PATTERN = /\bSCALE\b|\b1\s*:\s*\d+/i;

/** Room label candidates: mostly capital letters, 3–40 characters, not numbers, sizes, tags, scale notes or title block text. */
export function roomCandidates(items: PdfTextItem[], pageBox: BBox, crop: BBox | null, products: Product[], boqType: BoqType): RoomLabel[] {
  const index = buildTagIndex(products, boqType);
  const [px0, py0, px1, py1] = pageBox;
  const w = px1 - px0;
  const h = py1 - py0;
  const out: RoomLabel[] = [];
  for (const t of items) {
    const s = t.str.trim().replace(/\s+/g, ' ');
    if (s.length < 3 || s.length > 40) continue;
    if (/^\d/.test(s)) continue;
    if (/\bmm\b/i.test(s) || SIZE_PATTERN.test(s) || SCALE_PATTERN.test(s)) continue;
    if (looksLikeCode(s) || index.lookup(s)) continue;
    const letters = s.replace(/[^A-Za-z]/g, '');
    if (letters.length < 3) continue;
    const upper = letters.replace(/[^A-Z]/g, '').length;
    if (upper / letters.length < 0.8) continue;
    const [cx, cy] = centre(textBox(t));
    // Title block: the bottom-right 20% of the page (PDF y runs upwards).
    if (cx > px0 + 0.8 * w && cy < py0 + 0.2 * h) continue;
    if (crop && !pointInBox(cx, cy, crop)) continue;
    if (out.some((r) => r.name === s && Math.hypot(r.x - cx, r.y - cy) < 5)) continue;
    out.push({ id: newId(), name: s, x: cx, y: cy, confirmed: true, source: 'text' });
  }
  return out;
}

/**
 * Each detection goes to the nearest confirmed room label (centre to centre). Further than 40% of the page width
 * from every label: no room (UNASSIGNED). Detections the designer moved by hand keep their room.
 */
export function assignRooms(dets: Detection[], rooms: RoomLabel[], pageWidth: number): Detection[] {
  const confirmed = rooms.filter((r) => r.confirmed);
  const limit = 0.4 * pageWidth;
  return dets.map((d) => {
    if (d.roomManual && (d.roomId === null || confirmed.some((r) => r.id === d.roomId))) return d;
    const [x, y] = centre(d.bbox);
    let best: RoomLabel | null = null;
    let bestDist = Infinity;
    for (const r of confirmed) {
      const dist = Math.hypot(r.x - x, r.y - y);
      if (dist < bestDist) { bestDist = dist; best = r; }
    }
    return { ...d, roomId: best && bestDist <= limit ? best.id : null };
  });
}
