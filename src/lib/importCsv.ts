import Papa from 'papaparse';
import type { Line, Product, Room } from '../types';
import { newLine, newRoom } from './projectOps';

export const UNASSIGNED = 'UNASSIGNED';

export interface BlockRow {
  index: number;
  blockName: string;
  count: number;
  room: string;
}

export interface MatchedRow extends BlockRow {
  product: Product | null;
}

export type Resolution = { kind: 'product'; code: string } | { kind: 'ignore' } | { kind: 'keep' };

const NAME_HEADERS = ['block name', 'name'];
const COUNT_HEADERS = ['count', 'qty'];

export function parseBlockCsv(text: string): { rows: BlockRow[]; error: string | null } {
  const parsed = Papa.parse<Record<string, string>>(text.replace(/^﻿/, ''), {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.trim().toLowerCase(),
  });
  const fields = parsed.meta.fields ?? [];
  const nameKey = NAME_HEADERS.find((h) => fields.includes(h));
  const countKey = COUNT_HEADERS.find((h) => fields.includes(h));
  if (!nameKey || !countKey) {
    return { rows: [], error: 'The CSV needs a "Block Name" (or "Name") column and a "Count" (or "Qty") column.' };
  }
  const rows: BlockRow[] = [];
  parsed.data.forEach((r, i) => {
    const blockName = (r[nameKey] ?? '').trim();
    if (!blockName) return;
    const n = Number(String(r[countKey] ?? '').trim());
    rows.push({ index: i, blockName, count: Number.isFinite(n) ? n : 0, room: (r['room'] ?? '').trim() });
  });
  return { rows, error: null };
}

/** Match block names to cadBlockName: exact first, then case-insensitive. Obsolete products are not matched. */
export function matchRows(rows: BlockRow[], products: Product[]): MatchedRow[] {
  const live = products.filter((p) => p.status !== 'obsolete');
  const exact = new Map(live.map((p) => [p.cadBlockName, p]));
  const lower = new Map<string, Product>();
  for (const p of live) if (!lower.has(p.cadBlockName.toLowerCase())) lower.set(p.cadBlockName.toLowerCase(), p);
  return rows.map((r) => ({ ...r, product: exact.get(r.blockName) ?? lower.get(r.blockName.toLowerCase()) ?? null }));
}

/**
 * Turn matched rows into rooms of lines. Rows are grouped by ROOM (blank → UNASSIGNED) and rows with the same
 * code in the same room are merged by summing counts. Unmapped rows follow their resolution (default: keep).
 */
export function buildImportRooms(rows: MatchedRow[], products: Product[], resolutions: Record<number, Resolution> = {}): Room[] {
  const byCode = new Map(products.map((p) => [p.code, p]));
  const rooms = new Map<string, Room>();
  const lineIndex = new Map<string, Line>();

  for (const row of rows) {
    let product = row.product;
    if (!product) {
      const res = resolutions[row.index] ?? { kind: 'keep' };
      if (res.kind === 'ignore') continue;
      if (res.kind === 'product') product = byCode.get(res.code) ?? null;
    }
    const roomName = row.room || UNASSIGNED;
    let room = rooms.get(roomName);
    if (!room) {
      room = newRoom(roomName);
      rooms.set(roomName, room);
    }
    const key = `${roomName}\u0000${product ? product.code : `UNMAPPED:${row.blockName}`}`;
    const existing = lineIndex.get(key);
    if (existing) {
      existing.nos = (existing.nos ?? 0) + row.count;
      continue;
    }
    const line = product
      ? newLine(product, { nos: row.count })
      : newLine(null, { label: row.blockName, nos: row.count, check: `UNMAPPED block "${row.blockName}": pick a library product.` });
    room.lines.push(line);
    lineIndex.set(key, line);
  }
  return [...rooms.values()];
}
