import { expect, test, type Request } from '@playwright/test';
import ExcelJS from 'exceljs';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeTagged, makeUntagged } from '../fixtures/make-fixtures';
import { SAFARI_GAPS } from './safari-gaps';

test('Drawing to BOQ: six steps on tagged.pdf, BOQ editor result and xlsx export', async ({ page }, testInfo) => {
  // The drawing must never leave the browser: record every request the page makes.
  const requests: Request[] = [];
  page.on('request', (r) => requests.push(r));

  // A plain temporary path: Playwright's output folder name would carry the test title.
  const pdfPath = join(await mkdtemp(join(tmpdir(), 'boq-e2e-')), 'tagged.pdf');
  await writeFile(pdfPath, await makeTagged());

  await page.goto('/');
  const start = page.getByRole('button', { name: 'New BOQ from drawing (PDF)' });
  await expect(start).toBeInViewport();
  await expect(page.getByRole('button', { name: /Drawing → BOQ/ })).toBeVisible();
  await expect(page.getByText("New: upload a floor plan PDF and get a BOQ from your library symbols.")).toBeVisible();
  await start.click();

  // Step 1 · Upload
  await expect(page.getByText('How this step works')).toBeVisible();
  await page.getByLabel('Choose a floor plan PDF').setInputFiles(pdfPath);
  await expect(page.getByText('1 page', { exact: false })).toBeVisible();
  await page.getByLabel('Project name').fill('Tagged plan test');
  await page.getByLabel('Client').fill('Test client');
  await page.getByRole('button', { name: 'Next', exact: true }).click();

  // Step 2 · Page & area
  await expect(page.getByText('Found 5 code tags. Exact counting available.')).toBeVisible();
  await page.getByRole('button', { name: 'Next', exact: true }).click();

  // Step 3 · Rooms: the two room labels, and no title block or scale note
  await expect(page.getByLabel('Name of LIVING ROOM')).toBeVisible();
  await expect(page.getByLabel('Name of BEDROOM 1')).toBeVisible();
  await expect(page.getByLabel(/SCALE/)).toHaveCount(0);
  await expect(page.getByLabel(/GROUND FLOOR PLAN/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Next', exact: true }).click();

  // Step 4 · Symbols
  await expect(page.getByText(/5 exact · .* 0 likely · .* 0 to check · .* 1 not in library/)).toBeVisible();
  await page.getByRole('button', { name: 'Next', exact: true }).click();

  // Step 5 · Review
  const rows = page.locator('table tbody tr');
  await expect(rows).toHaveCount(3);
  const row = (code: string) => rows.filter({ has: page.locator(`select[aria-label^="Code for ${code}"]`) });
  await expect(row('FUR-SE-04').locator('td').nth(3)).toHaveText('2');
  await expect(row('FUR-TB-01').locator('td').nth(3)).toHaveText('1');
  await expect(row('FUR-SU-01').locator('td').nth(3)).toHaveText('2');
  await expect(row('FUR-SU-01').getByLabel(/Check note/)).toHaveValue(/Measure from drawing/);
  const nil = page.getByRole('region', { name: 'Not in library' });
  await expect(nil.getByText('Not in library (1)')).toBeVisible();
  await expect(nil.getByText(/XX-99/)).toBeVisible();
  await page.getByRole('button', { name: 'Next', exact: true }).click();

  // Step 6 · Generate
  await page.getByRole('button', { name: 'Generate BOQ', exact: true }).click();

  // BOQ editor at that floor, BOQ (Detailed) stage, blanks visible
  await expect(page.getByRole('heading', { name: /BOQ — Tagged plan test/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'BOQ', pressed: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '▾ LIVING ROOM' })).toBeVisible();
  await expect(page.getByRole('button', { name: '▾ BEDROOM 1' })).toBeVisible();
  await expect(page.getByText('[plywood make]').first()).toBeVisible();
  await expect(page.getByText('Measure from drawing').first()).toBeVisible();
  await expect(page.getByText(/XX-99/)).toHaveCount(0);

  // The line links back to the drawing (read-only plan view)
  await page.getByRole('button', { name: /Show line 1 on the drawing/ }).click();
  await expect(page.getByText(/symbols? highlighted/)).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).last().click();

  // Excel export
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Export Excel/ }).click()]);
  const xlsxPath = testInfo.outputPath('boq.xlsx');
  await download.saveAs(xlsxPath);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(xlsxPath);
  // The Detailed export lists lines by item name, with the description in the row below.
  const library = JSON.parse(await readFile('seed/library.json', 'utf8')) as { products: { code: string; item: string }[] };
  const item = (code: string) => library.products.find((p) => p.code === code)!.item;
  const ws = wb.getWorksheet('Ground Floor')!;
  const text = (v: unknown): string => (v == null ? '' : typeof v === 'object' && v && 'richText' in v ? (v as { richText: { text: string }[] }).richText.map((t) => t.text).join('') : String(v));
  const sheet: string[][] = [];
  ws.eachRow((r) => sheet.push((r.values as unknown[]).slice(1).map(text)));
  const lineOf = (code: string) => {
    const i = sheet.findIndex((r) => r[1] === item(code));
    expect(i, `${code} in the export`).toBeGreaterThan(-1);
    return { row: sheet[i], description: sheet[i + 1][1] };
  };
  expect(lineOf('FUR-SE-04').row[3]).toBe('2');
  expect(lineOf('FUR-TB-01').row[3]).toBe('1');
  expect(lineOf('FUR-SU-01').row[3]).toBe('MEASURE');
  expect(lineOf('FUR-SE-04').description).toContain('[plywood make]');
  expect(lineOf('FUR-SE-04').description).toContain('[size]');
  expect(sheet.some((r) => r.join('|').includes('XX-99'))).toBe(false);

  // No request went anywhere but the local app, and none carried a body (the PDF was never uploaded).
  const origin = new URL(page.url()).origin;
  for (const r of requests) {
    const url = r.url();
    expect(url.startsWith(origin) || url.startsWith('blob:') || url.startsWith('data:'), url).toBe(true);
    expect(r.postDataBuffer()?.length ?? 0, `${r.method()} ${url}`).toBe(0);
  }
});

test('Upload step: removing pages of a multi-page PDF', async ({ page }) => {
  // Four copies of tagged.pdf as one PDF.
  const { PDFDocument } = await import('pdf-lib');
  const one = await PDFDocument.load(await makeTagged());
  const four = await PDFDocument.create();
  for (let i = 0; i < 4; i++) four.addPage((await four.copyPages(one, [0]))[0]);
  const pdfPath = join(await mkdtemp(join(tmpdir(), 'boq-e2e-')), 'four-pages.pdf');
  await writeFile(pdfPath, await four.save());

  await page.goto('/');
  await page.getByRole('button', { name: 'New BOQ from drawing (PDF)' }).click();
  await page.getByLabel('Choose a floor plan PDF').setInputFiles(pdfPath);
  await expect(page.getByText('4 pages', { exact: false })).toBeVisible();

  for (const n of [2, 3, 4]) await page.getByRole('button', { name: `Remove page ${n}` }).click();
  await expect(page.getByText('4 pages · 3 removed')).toBeVisible();
  await expect(page.getByAltText('Page 2')).toHaveCount(0);
  // The last page cannot be removed.
  await expect(page.getByRole('button', { name: 'Remove page 1' })).toHaveCount(0);

  // Removed pages survive a reload (changes are saved 400 ms after the last edit).
  await page.waitForTimeout(600);
  await page.reload();
  await page.getByRole('button', { name: 'Resume' }).first().click();
  await expect(page.getByText('4 pages · 3 removed')).toBeVisible();

  await page.getByRole('button', { name: 'Restore page 3' }).click();
  await expect(page.getByAltText('Page 3')).toBeVisible();
  await page.getByLabel('Project name').fill('Pages test');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  // Step 2 offers only the kept pages.
  await expect(page.locator('select').first().locator('option')).toHaveText(['1', '3']);
});

test('Safari: pages are read without the stream and Map features Safari lacks', async ({ page }) => {
  await page.addInitScript(SAFARI_GAPS);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const pdfPath = join(await mkdtemp(join(tmpdir(), 'boq-e2e-')), 'tagged.pdf');
  await writeFile(pdfPath, await makeTagged());

  await page.goto('/');
  await page.getByRole('button', { name: 'New BOQ from drawing (PDF)' }).click();
  await page.getByLabel('Choose a floor plan PDF').setInputFiles(pdfPath);
  await expect(page.getByAltText('Page 1')).toBeVisible();
  await page.getByLabel('Project name').fill('Safari test');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByText('Found 5 code tags. Exact counting available.')).toBeVisible();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByLabel('Name of LIVING ROOM')).toBeVisible();
  expect(errors).toEqual([]);
});

for (const safari of [false, true]) {
  test(`Symbols step: teach one chair and find all six${safari ? ' (Safari mode)' : ''}`, async ({ page }) => {
    if (safari) await page.addInitScript(SAFARI_GAPS);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const pdfPath = join(await mkdtemp(join(tmpdir(), 'boq-e2e-')), 'untagged.pdf');
    await writeFile(pdfPath, await makeUntagged());

    await page.goto('/');
    await page.getByRole('button', { name: 'New BOQ from drawing (PDF)' }).click();
    await page.getByLabel('Choose a floor plan PDF').setInputFiles(pdfPath);
    await expect(page.getByAltText('Page 1')).toBeVisible();
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.getByText('No tags or layers found. You will need to teach symbols in step 4.')).toBeVisible();
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.getByLabel('Name of DINING ROOM')).toBeVisible();
    await page.getByRole('button', { name: 'Next', exact: true }).click();

    // Step 4: nothing found until a symbol is taught.
    await page.getByRole('button', { name: 'Find matches' }).click();
    await expect(page.getByText('No symbols have been taught for this BOQ type yet.', { exact: false })).toBeVisible();

    // Teach: drag a box around the first chair (PDF box 140–182 × 494–536 on a 600 × 700 page).
    await page.getByRole('radio', { name: 'Teach symbol' }).click();
    const plan = page.getByTestId('plan').locator('img');
    await expect(plan).toBeVisible();
    const b = (await plan.boundingBox())!;
    const at = (x: number, y: number) => [b.x + (x / 600) * b.width, b.y + ((700 - y) / 700) * b.height] as const;
    const [x1, y1] = at(140, 536), [x2, y2] = at(182, 494);
    await page.mouse.move(x1, y1); await page.mouse.down(); await page.mouse.move(x2, y2, { steps: 5 }); await page.mouse.up();
    await expect(page.getByAltText('Taught symbol')).toBeVisible();
    await page.getByPlaceholder(/library code for this symbol/).fill('FUR-SE-01');
    await page.getByRole('option').first().click();
    await expect(page.getByText('Symbol saved to FUR-SE-01', { exact: false })).toBeVisible();

    await page.getByRole('button', { name: 'Find matches' }).click();
    await expect(page.getByText(/Found 6 matches at the current threshold/)).toBeVisible({ timeout: 60000 });
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    // Review: all six counted as FUR-SE-01 and nothing from the round table. The three lower chairs are
    // further from the only room label than the room limit (0.4 × page width), so they are left unassigned.
    await expect(page.getByRole('row', { name: /^DINING ROOM FUR-SE-01 .* 3 Nos 3 likely/ })).toBeVisible();
    await expect(page.getByRole('row', { name: /^UNASSIGNED FUR-SE-01 .* 3 Nos 3 likely/ })).toBeVisible();
    await expect(page.getByRole('row')).toHaveCount(3);
    expect(errors).toEqual([]);
  });
}

test('Rooms step: furniture names taken for rooms are linked to library products and counted', async ({ page }) => {
  const { PDFDocument, StandardFonts } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const p = doc.addPage([800, 600]);
  p.drawRectangle({ x: 40, y: 40, width: 700, height: 500, borderWidth: 1 });
  p.drawText('BEDROOM', { x: 300, y: 500, size: 16, font });
  for (const x of [120, 560]) { // two side tables, each labelled on two lines
    p.drawRectangle({ x, y: 300, width: 40, height: 40, borderWidth: 1 });
    p.drawText('SIDE', { x: x + 4, y: 322, size: 8, font });
    p.drawText('TABLE', { x: x + 4, y: 312, size: 8, font });
  }
  p.drawRectangle({ x: 250, y: 250, width: 200, height: 180, borderWidth: 1 });
  p.drawText('KING SIZE BED', { x: 300, y: 340, size: 8, font });
  const pdfPath = join(await mkdtemp(join(tmpdir(), 'boq-e2e-')), 'labelled.pdf');
  await writeFile(pdfPath, await doc.save());

  await page.goto('/');
  await page.getByRole('button', { name: 'New BOQ from drawing (PDF)' }).click();
  await page.getByLabel('Choose a floor plan PDF').setInputFiles(pdfPath);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByText('No tags or layers found.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Next', exact: true }).click();

  // Step 3: the furniture labels come up as rooms ("SIDE" over "TABLE" read as one).
  await expect(page.getByLabel('Name of SIDE TABLE')).toHaveCount(2);
  await expect(page.getByLabel('Name of KING SIZE BED')).toBeVisible();
  await page.getByRole('button', { name: 'SIDE TABLE is furniture' }).first().click();
  await page.getByPlaceholder(/library code for this label/).fill('FUR-TB-08');
  await page.getByRole('dialog').getByRole('option').first().click();
  await expect(page.getByText('"SIDE TABLE" is now a drawing tag of FUR-TB-08: 2 found on this plan.', { exact: false })).toBeVisible();
  await expect(page.getByLabel('Name of SIDE TABLE')).toHaveCount(0);
  await page.getByRole('button', { name: 'KING SIZE BED is furniture' }).click();
  await page.getByRole('button', { name: 'It is not in the library' }).click();
  await expect(page.getByLabel('Name of KING SIZE BED')).toHaveCount(0);
  await expect(page.getByLabel('Name of BEDROOM')).toBeVisible();
  await page.getByRole('button', { name: 'Next', exact: true }).click();

  // Step 4 and 5: two exact side tables in the bedroom; the bed waits under Not in library.
  await expect(page.getByText(/2 exact/)).toBeVisible();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByRole('row', { name: /^BEDROOM FUR-TB-08 .* 2 Nos/ })).toBeVisible();
  await expect(page.getByText('Not in library (1)')).toBeVisible();

  // The label is now a drawing tag in the library: the same drawing again is counted at step 2.
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: 'New BOQ from drawing (PDF)' }).click();
  await page.getByLabel('Choose a floor plan PDF').setInputFiles(pdfPath);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByText('Found 2 code tags. Exact counting available.')).toBeVisible();
});
