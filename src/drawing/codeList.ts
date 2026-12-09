import type { Product } from '../types';

function csvCell(v: string): string {
  return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

/** The library code list for the CAD team (block names, tags). */
export function codeListCsv(products: Product[]): string {
  const rows = [['Code', 'Short code', 'Item', 'Drawing symbol', 'CAD block name', 'Drawing tags', 'Typical rooms']];
  for (const p of products) {
    rows.push([p.code, p.code.slice(4), p.item, p.drawingSymbol, p.cadBlockName, (p.drawingTags ?? []).join('; '), p.typicalRooms.join('; ')]);
  }
  return rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

