import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { buildWorkbook, exportFileName } from './exportXlsx';
import { library, seedProject } from '../test/fixtures';
import type { Project } from '../types';

async function roundTrip(project: Project): Promise<ExcelJS.Workbook> {
  const buf = await buildWorkbook(project, library).xlsx.writeBuffer();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as ArrayBuffer);
  return wb;
}

function itemRows(ws: ExcelJS.Worksheet): number {
  let n = 0;
  ws.eachRow((row, i) => { if (i > 4 && typeof row.getCell(1).value === 'number') n++; });
  return n;
}

function formulaOf(cell: ExcelJS.Cell): string | undefined {
  const v = cell.value as { formula?: string } | null;
  return v && typeof v === 'object' ? v.formula : undefined;
}

describe('Excel export — Cost Estimate (Tentative)', () => {
  it('has the right sheets, header row, GF grand total formula and FF item rows', async () => {
    const wb = await roundTrip(seedProject());
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Ground Floor', 'First Floor', 'Summary']);

    const gf = wb.getWorksheet('Ground Floor')!;
    expect(gf.getCell('A1').value).toBe('MAMTA VERMA RESIDENCE | FURNITURE COST ESTIMATE: GROUND FLOOR');
    expect((gf.getRow(4).values as unknown[]).slice(1)).toEqual(['SR. NO.', 'CODE', 'ITEM', 'QTY', 'UNIT', 'UNIT RATE (₹)', 'AMOUNT (₹)', 'CHECK']);

    const last = gf.rowCount;
    expect(gf.getCell(`A${last}`).value).toBe('GRAND TOTAL');
    expect(formulaOf(gf.getCell(`G${last}`))).toBe(`SUM(G5:G${last - 1})`);
    expect(formulaOf(gf.getCell('G6'))).toBe('IF(AND(ISNUMBER(D6),ISNUMBER(F6)),D6*F6,0)');

    expect(itemRows(gf)).toBe(79);
    expect(itemRows(wb.getWorksheet('First Floor')!)).toBe(109);

    let measures = 0;
    for (const name of ['Ground Floor', 'First Floor']) {
      wb.getWorksheet(name)!.eachRow((row, i) => { if (i > 4 && row.getCell(4).value === 'MEASURE') measures++; });
    }
    expect(measures).toBe(59);
  });

  it('summary grand total references the floor sheets', async () => {
    const p = { ...seedProject(), numberOfUnits: 11 };
    const wb = await roundTrip(p);
    const s = wb.getWorksheet('Summary')!;
    const formulas: string[] = [];
    let grandLabel = '';
    s.eachRow((row) => {
      const f = formulaOf(row.getCell(2));
      if (f) formulas.push(f);
      const a = row.getCell(1).value;
      if (typeof a === 'string' && a.startsWith('GRAND TOTAL')) grandLabel = a;
    });
    expect(formulas.some((f) => f.startsWith("'Ground Floor'!G"))).toBe(true);
    expect(formulas.some((f) => f.startsWith("'First Floor'!G"))).toBe(true);
    expect(grandLabel).toBe('GRAND TOTAL FOR 11 nos');
  });
});

describe('Excel export — BOQ (Detailed)', () => {
  it('has the office header, item rows and a bold size in the description', async () => {
    const p = seedProject();
    p.stage = 'Detailed';
    p.floors[1].rooms[0].lines[0].size = '600 mm dia';
    const wb = await roundTrip(p);
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Ground Floor', 'First Floor', 'Summary']);
    const ff = wb.getWorksheet('First Floor')!;
    expect(ff.getCell('A1').value).toBe('MAMTA VERMA RESIDENCE FURNITURE');
    expect(ff.getCell('A2').value).toMatch(/^DT\.: \d\d\.\d\d\.\d{4}$/);
    expect((ff.getRow(4).values as unknown[]).slice(1)).toEqual(['Sr. No.', 'Particular', 'Reference Image', 'Quantity', 'Unit', 'Unit Rate', 'Amount']);
    expect(ff.getCell('A5').value).toBe('FIRST FLOOR');
    expect(itemRows(ff)).toBe(109);
    expect(itemRows(wb.getWorksheet('Ground Floor')!)).toBe(79);

    const desc = ff.getCell('B8').value as ExcelJS.CellRichTextValue;
    expect(desc.richText.some((t) => t.text === '600 mm dia' && t.font?.bold)).toBe(true);

    const last = ff.rowCount;
    expect(ff.getCell(`B${last}`).value).toBe('TOTAL FIRST FLOOR');
    expect(formulaOf(ff.getCell(`G${last}`))).toMatch(/^SUM\(G\d+(,G\d+)*\)$/);
  });
});

describe('export file name', () => {
  it('follows the office pattern and strips other characters', () => {
    const p = seedProject();
    expect(exportFileName(p, new Date(2026, 11, 5))).toBe('Mamta Verma Residence - Furniture Cost Estimate - 2026-12-05.xlsx');
    expect(exportFileName({ ...p, name: 'A/B: "C"', boqType: 'STR' }, new Date(2026, 0, 2))).toBe('AB C - Structure Civil Cost Estimate - 2026-01-02.xlsx');
  });
});
