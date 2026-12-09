import { newLine, newRoom } from '../lib/projectOps';
import type { BoqType, Floor, Line, Product, Room } from '../types';
import { isEligible } from './codes';
import type { Detection, RoomLabel } from './types';

export const UNASSIGNED = 'UNASSIGNED';

export const NOTE_LIKELY = 'Includes symbol matches: check count on drawing';
export const NOTE_MEASURE = 'Measure from drawing';
export const NOTE_DRAFT = 'Draft wording: needs office approval';

/** Detections that will become BOQ lines: accepted, with an eligible library code. "Not in library" never counts. */
export function countable(d: Detection, products: Map<string, Product>, boqType: BoqType): boolean {
  return d.accepted && !d.rejected && d.status !== 'unmatched' && d.code != null && isEligible(products.get(d.code), boqType);
}

const STATUS_WORDS: Record<string, string> = { exact: 'exact', likely: 'likely', review: 'reviewed' };

/** e.g. "3 exact, 1 likely" */
export function detectionSummary(dets: Detection[]): string {
  const counts = new Map<string, number>();
  for (const d of dets) counts.set(d.status, (counts.get(d.status) ?? 0) + 1);
  return ['exact', 'likely', 'review'].filter((s) => counts.get(s)).map((s) => `${counts.get(s)} ${STATUS_WORDS[s]}`).join(', ');
}

export function checkNote(product: Product, dets: Detection[]): string {
  const notes: string[] = [];
  if (dets.some((d) => d.status === 'likely')) notes.push(NOTE_LIKELY);
  if (product.basis === 'Area' || product.basis === 'Length') notes.push(NOTE_MEASURE);
  if (product.status === 'draft') notes.push(NOTE_DRAFT);
  return notes.join(' · ');
}

export interface GeneratedRoom {
  name: string;
  lines: Line[];
}

export interface GenerateInput {
  detections: Detection[];
  rooms: RoomLabel[];
  products: Map<string, Product>;
  boqType: BoqType;
  fileName: string;
  page: number;
  sessionId?: string;
  importedAt?: string;
}

/**
 * One line per code per room. Nos = number of accepted detections. Sizes, variants, slots and measured quantities
 * are left empty so the description shows blanks; nothing is pre-filled.
 */
export function generateRooms(input: GenerateInput): GeneratedRoom[] {
  const { detections, rooms, products, boqType } = input;
  const importedAt = input.importedAt ?? new Date().toISOString();
  const roomName = (id: string | null) => {
    const r = id ? rooms.find((x) => x.id === id && x.confirmed) : undefined;
    return r ? r.name.trim().toUpperCase() : UNASSIGNED;
  };
  // Room order: as the confirmed labels are listed, then UNASSIGNED last.
  const order = [...rooms.filter((r) => r.confirmed).map((r) => r.name.trim().toUpperCase()), UNASSIGNED];
  const byRoom = new Map<string, Map<string, Detection[]>>();
  for (const d of detections) {
    if (!countable(d, products, boqType)) continue;
    const name = roomName(d.roomId);
    const codes = byRoom.get(name) ?? new Map<string, Detection[]>();
    const list = codes.get(d.code!) ?? [];
    list.push(d);
    codes.set(d.code!, list);
    byRoom.set(name, codes);
  }
  const out: GeneratedRoom[] = [];
  for (const name of order) {
    const codes = byRoom.get(name);
    if (!codes || out.some((r) => r.name === name)) continue;
    const lines: Line[] = [];
    for (const [code, dets] of codes) {
      const product = products.get(code)!;
      lines.push(newLine(product, {
        nos: dets.length,
        check: checkNote(product, dets),
        sourceDrawing: { fileName: input.fileName, page: input.page, importedAt, ...(input.sessionId ? { sessionId: input.sessionId } : {}) },
        detectionIds: dets.map((d) => d.id),
        detectionSummary: detectionSummary(dets),
      }));
    }
    out.push({ name, lines });
  }
  return out;
}

/** Add generated rooms to a floor: lines go into a room with the same name (ignoring case), or a new room. */
export function addToFloor(floor: Floor, generated: GeneratedRoom[]): void {
  for (const g of generated) {
    const existing: Room | undefined = floor.rooms.find((r) => r.name.trim().toUpperCase() === g.name);
    if (existing) existing.lines.push(...g.lines);
    else floor.rooms.push({ ...newRoom(g.name), lines: g.lines });
  }
}
