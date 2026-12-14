/** pdf.js in the browser, loaded only when Drawing → BOQ is used. Nothing is sent anywhere: files are read locally. */
import type { PDFDocumentProxy, PDFPageProxy, PageViewport } from 'pdfjs-dist';
import './streamPolyfill';
import { readPage, type PageData } from './pdfRead';
import { toGrey, type GreyImage } from './matcher';
import type { ColourFilter } from './types';

type PdfJs = typeof import('pdfjs-dist');
let lib: Promise<PdfJs> | null = null;

/**
 * The legacy build carries polyfills for features Safari lacks (Map.getOrInsertComputed,
 * Math.sumPrecise, Promise.try…), which the modern build of pdf.js 5 calls directly.
 */
export function pdfjs(): Promise<PdfJs> {
  if (!lib) {
    lib = import('pdfjs-dist/legacy/build/pdf.mjs').then((mod) => {
      const m = mod as unknown as PdfJs;
      m.GlobalWorkerOptions.workerPort = new Worker(new URL('./pdf.worker.ts', import.meta.url), { type: 'module' });
      return m;
    });
  }
  return lib;
}

export class PdfOpenError extends Error {
  kind: 'password' | 'invalid';
  constructor(message: string, kind: 'password' | 'invalid') { super(message); this.kind = kind; }
}

export async function openPdf(data: ArrayBuffer): Promise<PDFDocumentProxy> {
  const m = await pdfjs();
  try {
    // pdf.js takes ownership of the buffer it is given, so pass a copy.
    return await m.getDocument({ data: new Uint8Array(data.slice(0)) }).promise;
  } catch (e) {
    const name = (e as { name?: string })?.name;
    if (name === 'PasswordException') throw new PdfOpenError('This PDF is password-protected. Export it again from AutoCAD without a password, as a vector PDF.', 'password');
    throw new PdfOpenError('This file could not be read as a PDF.', 'invalid');
  }
}

export async function readPageData(doc: PDFDocumentProxy, pageNo: number): Promise<PageData> {
  const m = await pdfjs();
  return readPage(doc, pageNo, m.OPS as unknown as Record<string, number>);
}

export const MATCH_DPI = 150;
export const LARGE_PAGE_DPI = 100;
export const MAX_SIDE_PX = 12000;

/** 150 DPI, or 100 DPI for pages over 12,000 px on a side at 150 DPI. */
export function matchDpi(page: PDFPageProxy): number {
  const vp = page.getViewport({ scale: MATCH_DPI / 72 });
  return Math.max(vp.width, vp.height) > MAX_SIDE_PX ? LARGE_PAGE_DPI : MATCH_DPI;
}

export async function renderToCanvas(page: PDFPageProxy, scale: number, canvas: HTMLCanvasElement = document.createElement('canvas')) {
  const viewport = page.getViewport({ scale });
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas, canvasContext: ctx, viewport }).promise;
  return { canvas, viewport, ctx };
}

export interface MatchImage {
  image: GreyImage;
  viewport: PageViewport;
  dpi: number;
}

/** The page as a greyscale image for matching and teaching, with the furniture colour filter applied. */
export async function renderForMatching(doc: PDFDocumentProxy, pageNo: number, filter: ColourFilter | null): Promise<MatchImage> {
  const page = await doc.getPage(pageNo);
  const dpi = matchDpi(page);
  const { canvas, viewport, ctx } = await renderToCanvas(page, dpi / 72);
  const { width, height } = canvas;
  const data = ctx.getImageData(0, 0, width, height).data;
  canvas.width = canvas.height = 0; // free the pixels
  return { image: toGrey(data, width, height, filter), viewport, dpi };
}

/** Greyscale crop → PNG data URL (for symbol samples and thumbnails). */
export function greyToPng(img: GreyImage): string {
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const ctx = c.getContext('2d')!;
  const out = ctx.createImageData(img.width, img.height);
  for (let i = 0; i < img.data.length; i++) {
    out.data[i * 4] = out.data[i * 4 + 1] = out.data[i * 4 + 2] = img.data[i];
    out.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(out, 0, 0);
  return c.toDataURL('image/png');
}

/** PNG data URL → greyscale image. */
export async function pngToGrey(dataUrl: string): Promise<GreyImage> {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(img, 0, 0);
  return toGrey(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height, null);
}
