import type { Floor, Line, Product, Project, Room, SpecKey } from '../types';
import { newId } from './ids';

/* eslint-disable @typescript-eslint/no-explicit-any */

function toNum(v: any): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function normalizeLine(raw: any): Line {
  const line: Line = {
    id: raw.id ?? newId(),
    code: String(raw.code ?? 'UNMAPPED'),
    label: String(raw.label ?? ''),
    nos: toNum(raw.nos),
    measuredQty: toNum(raw.measuredQty),
    rate: toNum(raw.rate),
    size: String(raw.size ?? ''),
    variant: String(raw.variant ?? ''),
    slotValues: Array.isArray(raw.slotValues) ? raw.slotValues.map((s: any) => String(s ?? '')) : [],
    check: String(raw.check ?? ''),
  };
  if (typeof raw.descriptionOverride === 'string') line.descriptionOverride = raw.descriptionOverride;
  if (raw.sourceDrawing && typeof raw.sourceDrawing === 'object') line.sourceDrawing = { ...raw.sourceDrawing };
  if (Array.isArray(raw.detectionIds)) line.detectionIds = raw.detectionIds.map(String);
  if (typeof raw.detectionSummary === 'string') line.detectionSummary = raw.detectionSummary;
  return line;
}

function normalizeRoom(raw: any): Room {
  const lines = raw.lines ?? raw.items ?? [];
  return { id: raw.id ?? newId(), name: String(raw.name ?? 'ROOM'), check: String(raw.check ?? ''), lines: lines.map(normalizeLine) };
}

function normalizeFloor(raw: any): Floor {
  return { id: raw.id ?? newId(), name: String(raw.name ?? 'Floor'), rooms: (raw.rooms ?? []).map(normalizeRoom) };
}

/**
 * Accepts the seed shape (rooms[].items, no ids) or an exported project, and returns a full Project.
 * Existing ids are kept so export/import round-trips; pass freshIds to force new ones (duplicate, import as copy).
 */
export function normalizeProject(raw: any, opts: { freshIds?: boolean; specDefaults?: Record<SpecKey, string> } = {}): Project {
  const src = opts.freshIds ? stripIds(raw) : raw;
  const spec = { ...(opts.specDefaults ?? {}), ...(src.spec ?? {}) } as Record<SpecKey, string>;
  return {
    id: src.id && !opts.freshIds ? String(src.id) : newId(),
    name: String(src.name ?? 'Untitled project'),
    client: String(src.client ?? ''),
    preparedBy: String(src.preparedBy ?? 'Scarlett Designs'),
    date: String(src.date ?? new Date().toISOString().slice(0, 10)),
    boqType: src.boqType ?? 'FUR',
    stage: src.stage === 'Detailed' ? 'Detailed' : 'Tentative',
    unitSystem: src.unitSystem === 'metric' ? 'metric' : 'imperial',
    numberOfUnits: Math.max(1, Number(src.numberOfUnits) || 1),
    spec,
    specSlotValues: src.specSlotValues ?? {},
    notes: Array.isArray(src.notes) ? src.notes.map(String) : [],
    floors: (src.floors ?? []).map(normalizeFloor),
    updatedAt: String(src.updatedAt ?? new Date().toISOString()),
  };
}

function stripIds(raw: any): any {
  return JSON.parse(JSON.stringify(raw, (k, v) => (k === 'id' ? undefined : v)));
}

export function productMap(products: Product[]): Map<string, Product> {
  return new Map(products.map((p) => [p.code, p]));
}

export function allLines(project: Pick<Project, 'floors'>): Line[] {
  return project.floors.flatMap((f) => f.rooms.flatMap((r) => r.lines));
}
