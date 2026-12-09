import ExcelJS from 'exceljs';
import type { Floor, Library, Line, Product, Project, SpecKey } from '../types';
import { MEASURE, floorTotal, lineAmount, lineQty, roomTotal } from './quantities';
import { unitLabel } from './units';
import { renderDescription, resolvedSpecText } from './description';
import { boqTypeTitle, documentTitle, formatDateDash, formatDateDots, stageLabel } from './format';
import { productMap } from './projectIO';
import { projectStats } from './stats';
import { parseDataUrlImage } from './imageSize';

const NAVY = 'FF1F3864';
const BAND = 'FFD9E1F2';
const RED = 'FFC00000';
const GREY_BORDER = 'FFBFBFBF';
const MONEY = '#,##0.00;(#,##0.00);"-"';
const FONT = { name: 'Arial', size: 10 } as const;
const BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: GREY_BORDER } },
  left: { style: 'thin', color: { argb: GREY_BORDER } },
  bottom: { style: 'thin', color: { argb: GREY_BORDER } },
  right: { style: 'thin', color: { argb: GREY_BORDER } },
};
const SPEC_KEYS: SpecKey[] = ['PLY', 'FOAM', 'VENEER', 'POLISH', 'COATS', 'TOP'];
const TYPE_NAMES = { FUR: 'Furniture', STR: 'Structure & Civil', FIN: 'Civil Finishes', LND: 'Landscape', MEP: 'MEPF' } as const;

function fill(argb: string): ExcelJS.Fill {
  return { type: 'pattern', pattern: 'solid', fgColor: { argb } };
}

function put(ws: ExcelJS.Worksheet, ref: string, value: ExcelJS.CellValue, style: Partial<ExcelJS.Style> = {}) {
  const c = ws.getCell(ref);
  c.value = value;
  c.font = { ...FONT, ...(style.font ?? {}) };
  if (style.fill) c.fill = style.fill;
  if (style.alignment) c.alignment = style.alignment;
  if (style.numFmt) c.numFmt = style.numFmt;
  if (style.border) c.border = style.border;
  return c;
}

function sheetNames(floors: Floor[]): string[] {
  const used = new Set(['summary']);
  return floors.map((f, i) => {
    const base = (f.name.replace(/[[\]:*?/\\]/g, '-').replace(/^'+|'+$/g, '').trim() || `Floor ${i + 1}`).slice(0, 31);
    let name = base;
    let n = 2;
    while (used.has(name.toLowerCase())) name = `${base.slice(0, 31 - String(n).length - 1)} ${n++}`;
    used.add(name.toLowerCase());
    return name;
  });
}

function sheetRef(name: string, cell: string): string {
  return `'${name.replace(/'/g, "''")}'!${cell}`;
}

function qtyCell(line: Line, product: Product | undefined): number | string | null {
  const q = lineQty(line, product?.basis ?? 'Count');
  if (q === MEASURE) return MEASURE;
  if ((product?.basis ?? 'Count') === 'Count' && line.nos == null) return null;
  return q;
}

export function exportFileName(project: Project, today = new Date()): string {
  const d = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const raw = `${project.name} - ${TYPE_NAMES[project.boqType]} ${stageLabel(project.stage)} - ${d}`;
  return `${raw.replace(/[^A-Za-z0-9 ._-]/g, '').replace(/ {2,}/g, ' ').trim()}.xlsx`;
}

interface FloorResult {
  sheet: string;
  totalCell: string;
}

function tentativeSheet(wb: ExcelJS.Workbook, name: string, project: Project, floor: Floor, lib: Library, products: Map<string, Product>): FloorResult {
  const ws = wb.addWorksheet(name, {
    views: [{ state: 'frozen', ySplit: 4 }],
    pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '4:4' },
  });
  [7, 12, 30, 7, 8, 11, 12, 14, 48].forEach((w, i) => { ws.getColumn(i + 1).width = w; });

  ws.mergeCells('A1:I1');
  put(ws, 'A1', `${project.name.toUpperCase()} | ${documentTitle(project.boqType, project.stage)}: ${floor.name.toUpperCase()}`, { font: { ...FONT, size: 14, bold: true, color: { argb: NAVY } } });
  ws.mergeCells('A2:I2');
  put(ws, 'A2', `Units: ${project.unitSystem === 'imperial' ? 'Imperial' : 'Metric'} | Date: ${formatDateDash(project.date)} | Prepared by: ${project.preparedBy}`,
    { font: { ...FONT, italic: true, color: { argb: 'FF7F7F7F' } } });

  const headers = ['SR. NO.', 'CODE', 'ITEM', 'NOS', 'UNIT', 'QTY', 'RATE (₹)', 'AMOUNT (₹)', 'CHECK'];
  headers.forEach((h, i) => {
    put(ws, `${String.fromCharCode(65 + i)}4`, h, { font: { ...FONT, bold: true, color: { argb: 'FFFFFFFF' } }, fill: fill(NAVY), border: BORDER, alignment: { vertical: 'middle', horizontal: 'center', wrapText: true } });
  });

  let r = 5;
  let serial = 0;
  for (const room of floor.rooms) {
    ws.mergeCells(`A${r}:H${r}`);
    put(ws, `A${r}`, room.name, { font: { ...FONT, bold: true, color: { argb: NAVY } }, fill: fill(BAND), border: BORDER, alignment: { vertical: 'top' } });
    put(ws, `I${r}`, room.check || null, { font: { ...FONT, color: { argb: RED } }, fill: fill(BAND), border: BORDER, alignment: { wrapText: true, vertical: 'top' } });
    r++;
    for (const line of room.lines) {
      serial++;
      const product = products.get(line.code);
      const basis = product?.basis ?? 'Count';
      const qty = qtyCell(line, product);
      const top = { vertical: 'top' as const };
      put(ws, `A${r}`, serial, { border: BORDER, alignment: { ...top, horizontal: 'center' } });
      put(ws, `B${r}`, line.code, { border: BORDER, alignment: top, font: line.code === 'UNMAPPED' ? { ...FONT, bold: true, color: { argb: RED } } : FONT });
      put(ws, `C${r}`, line.label || product?.item || line.code, { border: BORDER, alignment: { ...top, wrapText: true } });
      put(ws, `D${r}`, line.nos, { border: BORDER, alignment: { ...top, horizontal: 'center' } });
      put(ws, `E${r}`, unitLabel(lib.units, basis, project.unitSystem), { border: BORDER, alignment: { ...top, horizontal: 'center' } });
      put(ws, `F${r}`, qty, qty === MEASURE
        ? { border: BORDER, alignment: { ...top, horizontal: 'center' }, font: { ...FONT, bold: true, color: { argb: 'FFB45309' } }, fill: fill('FFFEF3C7') }
        : { border: BORDER, alignment: { ...top, horizontal: 'center' } });
      put(ws, `G${r}`, line.rate, { border: BORDER, alignment: top, numFmt: MONEY });
      put(ws, `H${r}`, { formula: `IF(AND(ISNUMBER(F${r}),ISNUMBER(G${r})),F${r}*G${r},0)`, result: lineAmount(line, basis) }, { border: BORDER, alignment: top, numFmt: MONEY });
      put(ws, `I${r}`, line.check || null, { border: BORDER, alignment: { ...top, wrapText: true }, font: { ...FONT, color: { argb: RED } } });
      r++;
    }
  }

  ws.mergeCells(`A${r}:G${r}`);
  const navyBold = { font: { ...FONT, bold: true, color: { argb: 'FFFFFFFF' } }, fill: fill(NAVY), border: BORDER };
  put(ws, `A${r}`, 'GRAND TOTAL', navyBold);
  put(ws, `H${r}`, { formula: r > 5 ? `SUM(H5:H${r - 1})` : '0', result: floorTotal(floor, products) }, { ...navyBold, numFmt: MONEY });
  put(ws, `I${r}`, null, navyBold);
  return { sheet: name, totalCell: `H${r}` };
}

function descriptionRichText(text: string, line: Line): ExcelJS.CellValue {
  const marker = 'of size: ';
  const idx = text.indexOf(marker);
  const size = line.size.trim() ? line.size : '[size]';
  if (idx >= 0 && text.startsWith(size, idx + marker.length)) {
    const start = idx + marker.length;
    return {
      richText: [
        { text: text.slice(0, start), font: FONT },
        { text: size, font: { ...FONT, bold: true } },
        { text: text.slice(start + size.length), font: FONT },
      ],
    };
  }
  return text;
}

const COL_C_PX = 210;
const MAX_IMG_H_PX = Math.round((7 / 2.54) * 96);

function detailedSheet(wb: ExcelJS.Workbook, name: string, project: Project, floor: Floor, lib: Library, products: Map<string, Product>): FloorResult {
  const ws = wb.addWorksheet(name, {
    views: [{ state: 'frozen', ySplit: 4 }],
    pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '4:4' },
  });
  [7, 80, 30, 10, 8, 12, 14].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  const center = { horizontal: 'center' as const, vertical: 'middle' as const };

  ws.mergeCells('A1:G1');
  put(ws, 'A1', `${project.name.toUpperCase()} ${boqTypeTitle(project.boqType)}`, { font: { ...FONT, size: 12, bold: true }, alignment: center });
  ws.mergeCells('A2:G2');
  put(ws, 'A2', `DT.: ${formatDateDots(project.date)}`, { alignment: center });

  ['Sr. No.', 'Particular', 'Reference Image', 'Quantity', 'Unit', 'Rate', 'Amount'].forEach((h, i) => {
    put(ws, `${String.fromCharCode(65 + i)}4`, h, { font: { ...FONT, bold: true }, fill: fill('FFD9D9D9'), border: BORDER, alignment: { ...center, wrapText: true } });
  });

  ws.mergeCells('A5:G5');
  put(ws, 'A5', floor.name.toUpperCase(), { font: { ...FONT, size: 13, bold: true }, fill: fill('FFFFF2CC'), alignment: center, border: BORDER });

  let r = 6;
  let serial = 0;
  const roomTotals: string[] = [];
  for (const room of floor.rooms) {
    ws.mergeCells(`A${r}:G${r}`);
    put(ws, `A${r}`, room.name, { font: { ...FONT, bold: true }, fill: fill('FFBDD7EE'), border: BORDER });
    r++;
    const first = r;
    for (const line of room.lines) {
      serial++;
      const product = products.get(line.code);
      const basis = product?.basis ?? 'Count';
      const top = { vertical: 'top' as const };
      put(ws, `A${r}`, serial, { border: BORDER, alignment: { ...top, horizontal: 'center' } });
      put(ws, `B${r}`, line.label || product?.item || line.code, { font: { ...FONT, bold: true }, border: BORDER, alignment: { ...top, wrapText: true } });
      put(ws, `C${r}`, null, { border: BORDER });
      put(ws, `D${r}`, qtyCell(line, product), { border: BORDER, alignment: { ...top, horizontal: 'center' } });
      put(ws, `E${r}`, unitLabel(lib.units, basis, project.unitSystem), { border: BORDER, alignment: { ...top, horizontal: 'center' } });
      put(ws, `F${r}`, line.rate, { border: BORDER, alignment: top, numFmt: MONEY });
      put(ws, `G${r}`, { formula: `IF(AND(ISNUMBER(D${r}),ISNUMBER(F${r})),D${r}*F${r},0)`, result: lineAmount(line, basis) }, { border: BORDER, alignment: top, numFmt: MONEY });
      r++;

      const text = product ? renderDescription(product, project, line).text : line.descriptionOverride ?? '';
      put(ws, `A${r}`, null, { border: BORDER });
      put(ws, `B${r}`, descriptionRichText(text, line), { border: BORDER, alignment: { vertical: 'top', horizontal: 'justify', wrapText: true } });
      put(ws, `C${r}`, null, { border: BORDER });
      for (const col of ['D', 'E', 'F', 'G']) put(ws, `${col}${r}`, null, { border: BORDER });
      let height = Math.max(1, Math.ceil(text.length / 95)) * 13 + 4;

      const img = product?.referenceImage ? parseDataUrlImage(product.referenceImage) : null;
      if (img) {
        const scale = Math.min(1, COL_C_PX / img.width, MAX_IMG_H_PX / img.height);
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const id = wb.addImage({ base64: img.base64, extension: img.extension });
        ws.addImage(id, { tl: { col: 2.05, row: r - 1 + 0.05 }, ext: { width: w, height: h }, editAs: 'oneCell' });
        height = Math.max(height, h * 0.75 + 8);
      }
      ws.getRow(r).height = Math.min(409, height);
      r++;
    }
    put(ws, `B${r}`, `TOTAL ${room.name}`, { font: { ...FONT, bold: true }, alignment: { horizontal: 'right' }, border: BORDER });
    put(ws, `G${r}`, { formula: r > first ? `SUM(G${first}:G${r - 1})` : '0', result: roomTotal(room, products) }, { font: { ...FONT, bold: true }, numFmt: MONEY, border: BORDER });
    roomTotals.push(`G${r}`);
    r += 2;
  }

  put(ws, `B${r}`, `TOTAL ${floor.name.toUpperCase()}`, { font: { ...FONT, bold: true }, alignment: { horizontal: 'right' }, fill: fill('FFFFF2CC'), border: BORDER });
  put(ws, `G${r}`, { formula: roomTotals.length ? `SUM(${roomTotals.join(',')})` : '0', result: floorTotal(floor, products) },
    { font: { ...FONT, bold: true }, numFmt: MONEY, fill: fill('FFFFF2CC'), border: BORDER });
  return { sheet: name, totalCell: `G${r}` };
}

function summarySheet(wb: ExcelJS.Workbook, project: Project, floors: FloorResult[], products: Map<string, Product>) {
  const ws = wb.addWorksheet('Summary', { pageSetup: { orientation: 'portrait', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  ws.getColumn(1).width = 34;
  ws.getColumn(2).width = 70;
  const stats = projectStats(project, products);
  const bold = { font: { ...FONT, bold: true } };
  const section = { font: { ...FONT, bold: true, color: { argb: NAVY } }, fill: fill(BAND) };

  ws.mergeCells('A1:B1');
  put(ws, 'A1', `${project.name.toUpperCase()} | ${documentTitle(project.boqType, project.stage)} — SUMMARY`, { font: { ...FONT, size: 14, bold: true, color: { argb: NAVY } } });
  let r = 3;
  const row = (label: string, value: ExcelJS.CellValue, style: Partial<ExcelJS.Style> = {}, labelStyle: Partial<ExcelJS.Style> = {}) => {
    put(ws, `A${r}`, label, { border: BORDER, ...labelStyle });
    put(ws, `B${r}`, value, { border: BORDER, alignment: { wrapText: true, horizontal: 'left' }, ...style });
    r++;
  };
  const heading = (label: string) => {
    put(ws, `A${r}`, label, section);
    put(ws, `B${r}`, null, section);
    r++;
  };

  heading('Project');
  row('Project name', project.name);
  row('Client', project.client);
  row('Prepared by', project.preparedBy);
  row('Date', formatDateDash(project.date));
  row('BOQ type', TYPE_NAMES[project.boqType]);
  row('Stage', stageLabel(project.stage));
  row('Unit system', project.unitSystem === 'imperial' ? 'Imperial' : 'Metric');
  r++;
  heading('Spec settings');
  for (const key of SPEC_KEYS) row(key, resolvedSpecText(project.spec[key] ?? '', project.specSlotValues[key]));
  r++;
  heading('Totals');
  const floorRows: number[] = [];
  project.floors.forEach((f, i) => {
    floorRows.push(r);
    row(f.name, { formula: sheetRef(floors[i].sheet, floors[i].totalCell), result: floorTotal(f, products) }, { numFmt: MONEY, alignment: { horizontal: 'right' } });
  });
  const totalRow = r;
  row('Project total', { formula: floorRows.length ? `SUM(${floorRows.map((n) => `B${n}`).join(',')})` : '0', result: stats.projectTotal },
    { ...bold, numFmt: MONEY, alignment: { horizontal: 'right' } }, bold);
  const unitsRow = r;
  row('Number of units', project.numberOfUnits, { alignment: { horizontal: 'right' } });
  row(`GRAND TOTAL FOR ${project.numberOfUnits} nos`, { formula: `B${totalRow}*B${unitsRow}`, result: stats.grandTotal },
    { font: { ...FONT, bold: true, color: { argb: 'FFFFFFFF' } }, fill: fill(NAVY), numFmt: MONEY, alignment: { horizontal: 'right' } },
    { font: { ...FONT, bold: true, color: { argb: 'FFFFFFFF' } }, fill: fill(NAVY) });
  r++;
  heading('Checks');
  row('Lines to measure', stats.linesToMeasure, { alignment: { horizontal: 'right' } });
  row('Unfilled description fields', stats.unfilledFields, { alignment: { horizontal: 'right' } });
  row('Open check notes', stats.openChecks, { alignment: { horizontal: 'right' }, font: { ...FONT, color: { argb: RED } } });
  if (project.notes.length) {
    r++;
    heading('Notes');
    project.notes.forEach((n, i) => row(`Note ${i + 1}`, n));
  }
}

export function buildWorkbook(project: Project, lib: Library): ExcelJS.Workbook {
  const products = productMap(lib.products);
  const wb = new ExcelJS.Workbook();
  wb.creator = project.preparedBy || 'Scarlett Designs';
  wb.created = new Date();
  wb.calcProperties.fullCalcOnLoad = true;
  const names = sheetNames(project.floors);
  const floors = project.floors.map((f, i) =>
    project.stage === 'Detailed' ? detailedSheet(wb, names[i], project, f, lib, products) : tentativeSheet(wb, names[i], project, f, lib, products));
  summarySheet(wb, project, floors, products);
  return wb;
}

export async function exportXlsx(project: Project, lib: Library): Promise<{ buffer: ArrayBuffer; fileName: string }> {
  const wb = buildWorkbook(project, lib);
  const buffer = (await wb.xlsx.writeBuffer()) as ArrayBuffer;
  return { buffer, fileName: exportFileName(project) };
}
