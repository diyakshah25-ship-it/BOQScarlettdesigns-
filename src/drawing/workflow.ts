/** Pure helpers behind the six steps, kept apart from React so they can be unit-tested. */
import { newId } from '../lib/ids';
import type { BoqType, Product, Project, UnitSystem } from '../types';
import { combineWithExact, countTags, detectLayers, detectTags, libraryLayerNames, mergeExact, statusForScore, suppress } from './detect';
import { countable, checkNote, detectionSummary, UNASSIGNED } from './generate';
import { iou, normBox } from './geometry';
import { tagKey } from './codes';
import type { RawHit } from './matcher';
import type { PageData } from './pdfRead';
import { LIKELY_SCORE, type BBox, type Detection, type DrawingSession, type DrawingTarget, type RoomLabel } from './types';

export function sessionBoqType(s: DrawingSession, projects: Project[]): BoqType | null {
  if (!s.target) return null;
  if (s.target.kind === 'new') return s.target.boqType;
  const target = s.target;
  return projects.find((p) => p.id === target.projectId)?.boqType ?? null;
}

/** Where scanning was last done; when page or crop change, detections and rooms are found again. */
/** Pages still offered for the BOQ, in order (the Upload step can remove pages). */
export function keptPages(s: Pick<DrawingSession, 'pageCount' | 'removedPages'>): number[] {
  const removed = new Set(s.removedPages ?? []);
  return Array.from({ length: s.pageCount }, (_, i) => i + 1).filter((p) => !removed.has(p));
}

/** Removes or restores a page. At least one page is always kept; the chosen page moves to a kept one. */
export function setPageRemoved(s: DrawingSession, page: number, removed: boolean): void {
  const set = new Set(s.removedPages ?? []);
  if (removed) {
    if (keptPages(s).length <= 1) return;
    set.add(page);
  } else set.delete(page);
  s.removedPages = [...set].sort((a, b) => a - b);
  if (set.has(s.page)) {
    s.page = keptPages(s)[0];
    s.crop = null;
    s.scan = null;
  }
}

export function scanKey(s: Pick<DrawingSession, 'page' | 'crop'>): string {
  return `${s.page}|${s.crop ? s.crop.map((n) => n.toFixed(1)).join(',') : ''}`;
}

export interface ExactScan {
  detections: Detection[];
  tags: number;
  layers: string[];
}

/** Methods A and B on one page, merged. */
export function scanExact(data: PageData, products: Product[], boqType: BoqType, crop: BBox | null): ExactScan {
  const tags = detectTags(data.items, products, boqType, data.page, crop);
  const layers = detectLayers(data.layerBoxes, products, boqType, data.page, crop);
  return {
    detections: mergeExact(tags, layers),
    tags: countTags(data.items, products, boqType),
    layers: libraryLayerNames(data.layerNames, products, boqType),
  };
}

export function scanMessage(tags: number, layers: number): string {
  if (tags === 0 && layers === 0) return 'No tags or layers found. You will need to teach symbols in step 4.';
  const parts: string[] = [];
  if (tags) parts.push(`${tags} code tag${tags === 1 ? '' : 's'}`);
  if (layers) parts.push(`${layers} library layer${layers === 1 ? '' : 's'}`);
  return `Found ${parts.join(' and ')}. Exact counting available.`;
}

/**
 * Method C hits → detections in PDF space. `toPdf` converts a pixel of the searched image to PDF user space.
 * Suppression runs across all samples and products; exact detections win at the same spot.
 */
export function matchesToDetections(hits: RawHit[], toPdf: (x: number, y: number) => [number, number], page: number, exact: Detection[]): Detection[] {
  const dets: Detection[] = hits.map((h) => {
    const [ax, ay] = toPdf(h.x, h.y);
    const [bx, by] = toPdf(h.x + h.w, h.y + h.h);
    const status = statusForScore(h.score, LIKELY_SCORE);
    return {
      id: newId(), page, bbox: normBox([ax, ay, bx, by]), code: h.code, method: 'C', score: h.score, status,
      roomId: null, accepted: status === 'likely', sampleId: h.sampleId,
    };
  });
  return combineWithExact(exact, suppress(dets, 0.3)).filter((d) => d.method === 'C');
}

/** Method C matches below the threshold slider are not shown and never counted. */
export function shown(d: Detection, threshold: number): boolean {
  return d.method !== 'C' || d.score >= threshold;
}

export function isUnreviewed(d: Detection): boolean {
  return d.status === 'review' && !d.accepted && !d.rejected;
}

export function notInLibrary(dets: Detection[]): Detection[] {
  return dets.filter((d) => d.status === 'unmatched' && !d.ignored && !d.rejected);
}

/** Assign a library code to a "Not in library" symbol: it becomes an accepted, reviewed detection. */
export function assignCode(d: Detection, code: string): void {
  d.code = code;
  d.status = 'review';
  d.accepted = true;
  d.rejected = false;
  d.ignored = false;
}

export function roomNameOf(id: string | null, rooms: RoomLabel[]): string {
  const r = id ? rooms.find((x) => x.id === id && x.confirmed) : undefined;
  return r ? r.name.trim().toUpperCase() : UNASSIGNED;
}

export interface ReviewRow {
  key: string;
  roomId: string | null;
  room: string;
  code: string;
  product: Product;
  nos: number;
  mix: string;
  check: string;
  ids: string[];
}

/** The Review table: one row per room and code, from accepted detections only (what Generate will write). */
export function reviewRows(dets: Detection[], rooms: RoomLabel[], products: Map<string, Product>, boqType: BoqType, threshold: number): ReviewRow[] {
  const groups = new Map<string, Detection[]>();
  for (const d of dets) {
    if (!shown(d, threshold) || !countable(d, products, boqType)) continue;
    const room = roomNameOf(d.roomId, rooms);
    const key = `${room}|${d.code}`;
    groups.set(key, [...(groups.get(key) ?? []), d]);
  }
  const order = [...rooms.filter((r) => r.confirmed).map((r) => r.name.trim().toUpperCase()), UNASSIGNED];
  return [...groups.entries()]
    .map(([key, ds]) => {
      const product = products.get(ds[0].code!)!;
      return {
        key, roomId: ds[0].roomId, room: roomNameOf(ds[0].roomId, rooms), code: product.code, product,
        nos: ds.length, mix: detectionSummary(ds), check: checkNote(product, ds), ids: ds.map((d) => d.id),
      };
    })
    .sort((a, b) => order.indexOf(a.room) - order.indexOf(b.room) || a.code.localeCompare(b.code));
}

export interface Warnings {
  unreviewed: number;
  emptyRooms: string[];
  unassigned: number;
  notInLibrary: number;
}

export function warnings(dets: Detection[], rooms: RoomLabel[], products: Map<string, Product>, boqType: BoqType, threshold: number): Warnings {
  const visible = dets.filter((d) => shown(d, threshold));
  const counted = visible.filter((d) => countable(d, products, boqType));
  const used = new Set(counted.map((d) => d.roomId));
  return {
    unreviewed: visible.filter(isUnreviewed).length,
    emptyRooms: rooms.filter((r) => r.confirmed && !used.has(r.id)).map((r) => r.name),
    unassigned: counted.filter((d) => !d.roomId || !rooms.some((r) => r.id === d.roomId && r.confirmed)).length,
    notInLibrary: notInLibrary(visible).length,
  };
}

/**
 * A label taken for a room is furniture: rooms with that name go, and each place the label is on the plan
 * becomes a symbol, exact for `code`, or "not in library" without one. With no place found, the room's point is used.
 */
export function markFurniture(s: DrawingSession, room: RoomLabel, boxes: BBox[], code: string | null): void {
  const key = tagKey(room.name);
  const gone = s.rooms.filter((r) => tagKey(r.name) === key || r.id === room.id);
  s.rooms = s.rooms.filter((r) => !gone.includes(r));
  const places = boxes.length ? boxes : gone.map((r): BBox => [r.x - 4, r.y - 4, r.x + 4, r.y + 4]);
  for (const bbox of places) {
    const same = s.detections.find((d) => d.method === 'A' && iou(d.bbox, bbox) > 0.8);
    if (same) s.detections = s.detections.filter((d) => d !== same);
    s.detections.push(code
      ? { id: newId(), page: s.page, bbox, code, method: 'A', score: 1, status: 'exact', roomId: null, accepted: true }
      : { id: newId(), page: s.page, bbox, code: null, method: 'A', score: 1, status: 'unmatched', roomId: null, accepted: false, label: `${room.name} (label on the drawing)` });
  }
}

/** Merge room labels: the first keeps its name and position, the others go, and their symbols move to it. */
export function mergeRooms(s: DrawingSession, keepId: string, ids: string[]): void {
  const gone = new Set(ids.filter((id) => id !== keepId));
  s.rooms = s.rooms.filter((r) => !gone.has(r.id));
  for (const d of s.detections) if (d.roomId && gone.has(d.roomId)) d.roomId = keepId;
}

/** Step 1 is complete when a new project has a name, or the chosen project and floor exist. */
export function targetReady(t: DrawingTarget | null, projects: { id: string; floors: { id: string }[] }[]): boolean {
  if (!t) return false;
  if (t.kind === 'new') return t.name.trim() !== '';
  const p = projects.find((x) => x.id === t.projectId);
  return !!p && p.floors.some((f) => f.id === t.floorId);
}

export function unitSystemOf(session: DrawingSession, projects: { id: string; unitSystem: UnitSystem }[]): UnitSystem {
  const t = session.target;
  if (t?.kind === 'new') return t.unitSystem;
  return projects.find((p) => p.id === t?.projectId)?.unitSystem ?? 'imperial';
}
