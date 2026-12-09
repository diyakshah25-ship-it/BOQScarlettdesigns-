import { useEffect, useState } from 'react';
import { useStore } from '../../store/store';
import { getDoc, getPageData } from '../../drawing/runtime';
import { matchDpi, MATCH_DPI } from '../../drawing/pdfBrowser';
import { hasVectorData } from '../../drawing/pdfRead';
import { scanExact, scanMessage } from '../../drawing/workflow';
import { NO_VECTOR_MESSAGE } from '../../drawing/helpText';
import type { ScanReport } from '../../drawing/types';
import { PlanView } from './PlanView';
import { StepLayout, type StepProps } from './common';

type Tool = 'area' | 'colour';

function hex(r: number, g: number, b: number) {
  return `#${[r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
}

export function PageStep({ session, update, boqType }: StepProps) {
  const library = useStore((s) => s.library);
  const [tool, setTool] = useState<Tool>('area');
  const [failure, setFailure] = useState<{ page: number; message: string } | null>(null);
  const error = failure?.page === session.page ? failure.message : null;
  const scan = session.scan;

  // Report for the chosen page: vector data, code tags, library layers, render DPI.
  useEffect(() => {
    if (!boqType) return;
    let live = true;
    (async () => {
      const data = await getPageData(session.id, session.page);
      const doc = await getDoc(session.id);
      const dpi = matchDpi(await doc.getPage(session.page));
      const exact = scanExact(data, library.products, boqType, null);
      const report: ScanReport = {
        tags: exact.tags, layers: exact.layers.length, layerNames: exact.layers, textItems: data.items.length,
        hasVector: hasVectorData(data), dpi,
      };
      if (live) update((s) => { s.scan = report; });
    })().catch((e) => { if (live) setFailure({ page: session.page, message: e instanceof Error ? e.message : String(e) }); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.id, session.page, boqType, library.products]);

  const f = session.colourFilter;

  return (
    <StepLayout step={1}>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
        {session.pageCount > 1 && (
          <label className="flex items-center gap-1">Page
            <select className="input w-20" value={session.page} onChange={(e) => update((s) => { s.page = Number(e.target.value); s.crop = null; s.scan = null; })}>
              {Array.from({ length: session.pageCount }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
            </select>
          </label>
        )}
        <div role="radiogroup" aria-label="Tool" className="flex gap-1">
          <button type="button" role="radio" aria-checked={tool === 'area'} className={tool === 'area' ? 'btn-primary btn-sm' : 'btn btn-sm'} onClick={() => setTool('area')}>Draw plan area</button>
          <button type="button" role="radio" aria-checked={tool === 'colour'} className={tool === 'colour' ? 'btn-primary btn-sm' : 'btn btn-sm'} onClick={() => setTool('colour')}>Pick furniture colour</button>
        </div>
        {session.crop && <button type="button" className="btn btn-sm" onClick={() => update((s) => { s.crop = null; })}>Clear area</button>}
        {f && (
          <span className="flex items-center gap-2">
            <span className="inline-block h-4 w-4 rounded border border-slate-400" style={{ background: hex(f.r, f.g, f.b) }} aria-hidden="true" />
            <label className="flex items-center gap-1 text-xs">Tolerance
              <input type="range" min={10} max={120} value={f.tolerance} aria-label="Colour tolerance"
                onChange={(e) => update((s) => { if (s.colourFilter) s.colourFilter.tolerance = Number(e.target.value); })} />
            </label>
            <button type="button" className="btn btn-sm" onClick={() => update((s) => { s.colourFilter = null; })}>Clear colour</button>
          </span>
        )}
      </div>

      <div className="min-h-0 flex-1 rounded border border-slate-200">
        <PlanView sessionId={session.id} page={session.page} label={tool === 'area' ? 'Drag a box around the plan' : 'Click on a furniture line to pick its colour'}
          mode={tool === 'area' ? 'box' : 'click'}
          onBox={(b) => update((s) => { s.crop = b; })}
          onClick={(_x, _y, [r, g, b]) => { if (tool === 'colour') update((s) => { s.colourFilter = { r, g, b, tolerance: s.colourFilter?.tolerance ?? 60 }; }); }}
          overlay={(c) => {
            if (!session.crop) return null;
            const [x, y, w, h] = c.rect(session.crop);
            return (
              <g>
                <path fillRule="evenodd" fill="rgba(15,23,42,0.35)" d={`M-99999 -99999H99999V99999H-99999Z M${x} ${y}h${w}v${h}h${-w}Z`} />
                <rect x={x} y={y} width={w} height={h} fill="none" stroke="#1f3864" strokeWidth={2 * c.unit} />
              </g>
            );
          }}
        />
      </div>

      <div className="mt-2 text-sm" role="status" aria-live="polite">
        {error && <p className="text-check">{error}</p>}
        {!scan && !error && <p className="text-slate-500">Reading the page…</p>}
        {scan && !scan.hasVector && <p className="font-semibold text-check" role="alert">{NO_VECTOR_MESSAGE}</p>}
        {scan && scan.hasVector && (
          <>
            <p className={scan.tags || scan.layers ? 'font-semibold text-green-700' : 'font-semibold text-measure'}>{scanMessage(scan.tags, scan.layers)}</p>
            {scan.layerNames.length > 0 && <p className="text-xs text-slate-500">Library layers: {scan.layerNames.join(', ')}</p>}
            {scan.dpi < MATCH_DPI && <p className="text-measure">This page is very large, so symbols are matched at {scan.dpi} DPI instead of {MATCH_DPI} DPI.</p>}
            <p className="text-xs text-slate-500">Changing the page or the plan area finds rooms and symbols again.</p>
          </>
        )}
      </div>
    </StepLayout>
  );
}
