import { useEffect, useRef, useState } from 'react';
import { newId } from '../lib/ids';
import { cropGrey } from '../drawing/matcher';
import { greyToPng, PdfOpenError } from '../drawing/pdfBrowser';
import { forget, getMatchImage, registerDoc } from '../drawing/runtime';
import { normBox } from '../drawing/geometry';
import { MAX_PDF_BYTES, type BBox } from '../drawing/types';
import { PlanView } from '../screens/drawing/PlanView';
import { Modal } from './ui';
import type { SymbolSample } from '../types';

/** Library → "Teach from a PDF": open a drawing in this browser, draw a box around one symbol, keep it as a sample. */
export function TeachFromPdf({ code, onAdd, onClose }: { code: string; onAdd: (s: SymbolSample) => void; onClose: () => void }) {
  const [id] = useState(() => `teach-${newId()}`);
  const [file, setFile] = useState<{ name: string; pages: number } | null>(null);
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => () => forget(id), [id]);

  async function open(f: File) {
    setError(null);
    if (f.size > MAX_PDF_BYTES) { setError('The limit is 50 MB.'); return; }
    try {
      const doc = await registerDoc(id, await f.arrayBuffer());
      setFile({ name: f.name, pages: doc.numPages });
      setPage(1);
    } catch (e) {
      setError(e instanceof PdfOpenError || e instanceof Error ? e.message : String(e));
    }
  }

  async function take(b: BBox) {
    setError(null);
    const mi = await getMatchImage(id, page, null);
    const [x0, y0, x1, y1] = normBox(mi.viewport.convertToViewportRectangle(b) as BBox);
    if (x1 - x0 < 6 || y1 - y0 < 6) { setError('That box is too small. Draw it around a whole symbol.'); return; }
    const crop = cropGrey(mi.image, x0, y0, x1 - x0, y1 - y0);
    onAdd({ id: newId(), imagePng: greyToPng(crop), widthPx: crop.width, heightPx: crop.height, renderDpi: mi.dpi, sourceDrawing: file!.name, createdAt: new Date().toISOString() });
    setAdded((n) => n + 1);
  }

  return (
    <Modal title={`Teach ${code} from a PDF`} onClose={onClose} wide>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
        <button type="button" className="btn" onClick={() => inputRef.current?.click()}>{file ? 'Choose another PDF…' : 'Choose PDF…'}</button>
        <input ref={inputRef} type="file" accept="application/pdf,.pdf" className="hidden" aria-label="Choose a PDF to teach from"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void open(f); e.target.value = ''; }} />
        {file && <span>{file.name}</span>}
        {file && file.pages > 1 && (
          <label className="flex items-center gap-1">Page
            <select className="input w-20" value={page} onChange={(e) => setPage(Number(e.target.value))}>
              {Array.from({ length: file.pages }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
            </select>
          </label>
        )}
        {added > 0 && <span className="text-green-700" role="status">{added} sample{added === 1 ? '' : 's'} added. Save the product to keep {added === 1 ? 'it' : 'them'}.</span>}
        <button type="button" className="btn-primary ml-auto" onClick={onClose}>Done</button>
      </div>
      {error && <p role="alert" className="mb-2 text-sm text-check">{error}</p>}
      {file ? (
        <div className="h-[65vh] rounded border border-slate-200">
          <PlanView sessionId={id} page={page} mode="box" label="Draw a box tightly around one clean example of the symbol" onBox={(b) => void take(b)} />
        </div>
      ) : (
        <p className="text-sm text-slate-500">The PDF is opened in this browser only. Nothing is uploaded.</p>
      )}
    </Modal>
  );
}
