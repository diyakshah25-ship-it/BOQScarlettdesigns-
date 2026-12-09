import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import type { BBox } from './types';
import { layerPathBoxes, type OpsTable, type PdfTextItem } from './detect';

/** Everything Methods A and B and the room finder need from one page. Works with pdf.js in the browser or in Node. */
export interface PageData {
  page: number;
  /** Page box in PDF user space. */
  view: BBox;
  items: PdfTextItem[];
  /** All optional content group (layer) names in the document. */
  layerNames: string[];
  /** Layer name → bounding boxes of the paths drawn in it on this page. */
  layerBoxes: Map<string, BBox[]>;
  /** Number of path-drawing operations on the page (0 = no vector drawing). */
  pathOps: number;
  /** Number of image paints (a scanned drawing is one big image). */
  imageOps: number;
}

export async function readPage(doc: PDFDocumentProxy, pageNo: number, OPS: Record<string, number>): Promise<PageData> {
  const page: PDFPageProxy = await doc.getPage(pageNo);
  const tc = await page.getTextContent();
  const items: PdfTextItem[] = [];
  for (const it of tc.items) {
    if (!('str' in it) || !it.str.trim()) continue;
    const [, , c, d, e, f] = it.transform as number[];
    items.push({ str: it.str, x: e, y: f, w: it.width, h: it.height || Math.hypot(c, d) });
  }

  const names = new Map<string, string>();
  try {
    const config = await doc.getOptionalContentConfig();
    for (const [id, group] of config as unknown as Iterable<[string, { name: string | null }]>) {
      if (group?.name) names.set(id, group.name);
    }
  } catch { /* no optional content */ }

  const opList = await page.getOperatorList();
  const table = OPS as unknown as OpsTable;
  const layerBoxes = names.size ? layerPathBoxes(opList, table, (id) => names.get(id)) : new Map<string, BBox[]>();
  let pathOps = 0;
  let imageOps = 0;
  const imageFns = new Set([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject, OPS.paintImageXObjectRepeat].filter((n) => n != null));
  for (const fn of opList.fnArray) {
    if (fn === OPS.constructPath) pathOps++;
    else if (imageFns.has(fn)) imageOps++;
  }
  const v = page.view;
  return { page: pageNo, view: [v[0], v[1], v[2], v[3]], items, layerNames: [...new Set(names.values())], layerBoxes, pathOps, imageOps };
}

/** Image-only (scanned) pages: no vector paths at all. */
export function hasVectorData(d: PageData): boolean {
  return d.pathOps > 0;
}
