/**
 * In-memory caches for the drawing being worked on: the opened PDF, page data and rendered images.
 * The PDF bytes come from this browser's IndexedDB; nothing is fetched from or sent to a server.
 */
import type { PDFDocumentProxy, PageViewport } from 'pdfjs-dist';
import { loadDrawingFile } from '../store/db';
import { openPdf, readPageData, renderForMatching, renderToCanvas, type MatchImage } from './pdfBrowser';
import type { PageData } from './pdfRead';
import type { ColourFilter } from './types';

export interface Display {
  canvas: HTMLCanvasElement;
  viewport: PageViewport;
  url: string;
}

interface Entry {
  doc?: Promise<PDFDocumentProxy>;
  pages: Map<number, Promise<PageData>>;
  displays: Map<number, Promise<Display>>;
  match?: { key: string; image: Promise<MatchImage> };
}

const cache = new Map<string, Entry>();

function entry(id: string): Entry {
  let e = cache.get(id);
  if (!e) {
    e = { pages: new Map(), displays: new Map() };
    cache.set(id, e);
  }
  return e;
}

export function getDoc(sessionId: string): Promise<PDFDocumentProxy> {
  const e = entry(sessionId);
  if (!e.doc) {
    e.doc = loadDrawingFile(sessionId).then((data) => {
      if (!data) throw new Error('The drawing file for this session is no longer stored in this browser.');
      return openPdf(data);
    });
    e.doc.catch(() => { e.doc = undefined; });
  }
  return e.doc;
}

/** Open a PDF that is not part of a drawing session (Library → "Teach from a PDF"), under a temporary id. */
export function registerDoc(id: string, data: ArrayBuffer): Promise<PDFDocumentProxy> {
  forget(id);
  const e = entry(id);
  e.doc = openPdf(data);
  return e.doc;
}

export function getPageData(sessionId: string, page: number): Promise<PageData> {
  const e = entry(sessionId);
  if (!e.pages.has(page)) e.pages.set(page, getDoc(sessionId).then((d) => readPageData(d, page)));
  return e.pages.get(page)!;
}

/** Pixels per PDF point for on-screen display: sharp enough to zoom, small enough for memory. */
export function displayScale(width: number, height: number): number {
  return Math.min(2, 3000 / Math.max(width, height));
}

export function getDisplay(sessionId: string, page: number): Promise<Display> {
  const e = entry(sessionId);
  if (!e.displays.has(page)) {
    e.displays.set(page, (async () => {
      const doc = await getDoc(sessionId);
      const p = await doc.getPage(page);
      const [x0, y0, x1, y1] = p.view;
      const { canvas, viewport } = await renderToCanvas(p, displayScale(x1 - x0, y1 - y0));
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
      // A blob: URL points at memory in this tab, not at a server.
      return { canvas, viewport, url: blob ? URL.createObjectURL(blob) : canvas.toDataURL() };
    })());
  }
  return e.displays.get(page)!;
}

/** Page thumbnails for step 1 (small, not cached). */
export async function pageThumbnail(sessionId: string, page: number, width = 160): Promise<string> {
  const doc = await getDoc(sessionId);
  const p = await doc.getPage(page);
  const [x0, , x1] = p.view;
  const { canvas } = await renderToCanvas(p, width / (x1 - x0));
  return canvas.toDataURL('image/png');
}

export function getMatchImage(sessionId: string, page: number, filter: ColourFilter | null): Promise<MatchImage> {
  const e = entry(sessionId);
  const key = `${page}|${filter ? `${filter.r},${filter.g},${filter.b},${filter.tolerance}` : ''}`;
  if (e.match?.key !== key) e.match = { key, image: getDoc(sessionId).then((d) => renderForMatching(d, page, filter)) };
  return e.match.image;
}

export function forget(sessionId: string): void {
  const e = cache.get(sessionId);
  if (!e) return;
  for (const d of e.displays.values()) d.then((x) => { if (x.url.startsWith('blob:')) URL.revokeObjectURL(x.url); }).catch(() => {});
  e.doc?.then((d) => d.destroy()).catch(() => {});
  cache.delete(sessionId);
}
