import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../../store/store';
import { newId } from '../../lib/ids';
import { promptDialog } from '../../components/dialogStore';
import { Modal } from '../../components/ui';
import { ProductSearch } from '../../components/ProductSearch';
import { eligibleProducts } from '../../drawing/codes';
import { assignRooms } from '../../drawing/detect';
import { area, centre, normBox, pointInBox } from '../../drawing/geometry';
import { cropGrey } from '../../drawing/matcher';
import { greyToPng, pngToGrey } from '../../drawing/pdfBrowser';
import { getMatchImage, getPageData } from '../../drawing/runtime';
import { runMatch, type MatchRun } from '../../drawing/matchClient';
import { assignCode, isUnreviewed, matchesToDetections, roomNameOf, shown } from '../../drawing/workflow';
import type { BBox, Detection, DrawingSession } from '../../drawing/types';
import type { Product, SymbolSample } from '../../types';
import { PlanThumb, PlanView } from './PlanView';
import { StepLayout, type StepProps } from './common';
import { STATUS_COLOURS, STATUS_NAMES } from './status';

type Tool = 'select' | 'teach' | 'mark';

/** Match pixels of a PDF box in the page image used for matching. */
function boxToMatchPx(b: BBox, vp: { convertToViewportRectangle: (r: number[]) => number[] }): [number, number, number, number] {
  const [x0, y0, x1, y1] = normBox(vp.convertToViewportRectangle(b) as BBox);
  return [x0, y0, x1 - x0, y1 - y0];
}

export function SymbolsStep({ session, update, boqType, products }: StepProps) {
  const library = useStore((s) => s.library);
  const upsertProduct = useStore((s) => s.upsertProduct);
  const [tool, setTool] = useState<Tool>('select');
  const [selected, setSelected] = useState<string[]>([]);
  const [teachBox, setTeachBox] = useState<BBox | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const runRef = useRef<MatchRun | null>(null);

  const visible = session.detections.filter((d) => shown(d, session.threshold));
  const taught = useMemo(() => boqType ? eligibleProducts(library.products, boqType).filter((p) => p.symbolSamples?.length) : [], [library.products, boqType]);
  const sel = new Set(selected);
  const selDets = visible.filter((d) => sel.has(d.id));

  const edit = (ids: string[], fn: (d: Detection) => void) => update((s) => { for (const d of s.detections) if (ids.includes(d.id)) fn(d); });
  const accept = (ids: string[]) => edit(ids, (d) => { if (d.status !== 'unmatched' && d.code) { d.accepted = true; d.rejected = false; } });
  const reject = (ids: string[]) => edit(ids, (d) => { d.accepted = false; d.rejected = true; });

  function nextUnreviewed() {
    const order = [...visible].sort((a, b) => centre(b.bbox)[1] - centre(a.bbox)[1] || centre(a.bbox)[0] - centre(b.bbox)[0]);
    const pending = order.filter(isUnreviewed);
    if (!pending.length) { setMessage('Every match has been reviewed.'); return; }
    const at = selected.length === 1 ? order.findIndex((d) => d.id === selected[0]) : -1;
    const next = order.slice(at + 1).find(isUnreviewed) ?? pending[0];
    setSelected([next.id]);
  }

  // Keyboard: A accept, R reject, N next unreviewed.
  const keyState = useRef({ selected, accept, reject, nextUnreviewed });
  useEffect(() => { keyState.current = { selected, accept, reject, nextUnreviewed }; });
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement;
      if (t.closest('input, select, textarea, dialog') || e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      const st = keyState.current;
      if (k === 'a' && st.selected.length) { e.preventDefault(); st.accept(st.selected); }
      else if (k === 'r' && st.selected.length) { e.preventDefault(); st.reject(st.selected); }
      else if (k === 'n') { e.preventDefault(); st.nextUnreviewed(); }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => () => runRef.current?.cancel(), []);

  function hitTest(x: number, y: number): Detection | null {
    const under = visible.filter((d) => pointInBox(x, y, d.bbox, 1));
    return under.sort((a, b) => area(a.bbox) - area(b.bbox))[0] ?? null;
  }

  async function findMatches() {
    if (!boqType) return;
    setMessage(null);
    if (!taught.length) { setMessage('No symbols have been taught for this BOQ type yet. Click "Teach symbol" first.'); return; }
    const samplesOf: { code: string; s: SymbolSample }[] = taught.flatMap((p) => (p.symbolSamples ?? []).map((s) => ({ code: p.code, s })));
    setProgress({ done: 0, total: samplesOf.length });
    try {
      const mi = await getMatchImage(session.id, session.page, session.colourFilter);
      let ox = 0, oy = 0, image = mi.image;
      if (session.crop) {
        const [x, y, w, h] = boxToMatchPx(session.crop, mi.viewport);
        ox = Math.max(0, Math.floor(x)); oy = Math.max(0, Math.floor(y));
        image = cropGrey(mi.image, ox, oy, w, h);
      }
      const samples = await Promise.all(samplesOf.map(async ({ code, s }) => ({ id: s.id, code, image: await pngToGrey(s.imagePng), scale: mi.dpi / (s.renderDpi || mi.dpi) })));
      const run = runMatch(image, samples, 0.6, (done, total) => setProgress({ done, total }));
      runRef.current = run;
      const { hits, ms } = await run.promise;
      const exact = session.detections.filter((d) => d.method !== 'C');
      const found = matchesToDetections(hits, (x, y) => mi.viewport.convertToPdfPoint(x + ox, y + oy) as [number, number], session.page, exact);
      const data = await getPageData(session.id, session.page);
      const placed = assignRooms(found, session.rooms, data.view[2] - data.view[0]);
      update((s) => { s.detections = [...s.detections.filter((d) => d.method !== 'C'), ...placed]; });
      const over = placed.filter((d) => d.score >= session.threshold);
      setMessage(`Found ${over.length} match${over.length === 1 ? '' : 'es'} at the current threshold (${over.filter((d) => d.status === 'likely').length} likely, ${over.filter((d) => d.status === 'review').length} to check) in ${(ms / 1000).toFixed(1)} s.`);
    } catch (e) {
      const text = e instanceof Error ? e.message : String(e);
      setMessage(text === 'cancelled' ? 'Matching cancelled. Nothing was changed.' : `Matching failed: ${text}`);
    } finally {
      runRef.current = null;
      setProgress(null);
    }
  }

  async function markNotInLibrary(b: BBox) {
    const note = await promptDialog({ title: 'Not in library', label: 'What is it? (optional note, e.g. "Swing chair")', confirmLabel: 'Add to Not in library' });
    if (note === null) return;
    const data = await getPageData(session.id, session.page);
    const d: Detection = { id: newId(), page: session.page, bbox: b, code: null, method: 'manual', score: 1, status: 'unmatched', roomId: null, accepted: false, label: note.trim() || 'Marked on the plan' };
    const [placed] = assignRooms([d], session.rooms, data.view[2] - data.view[0]);
    update((s) => { s.detections.push(placed); });
    setSelected([d.id]);
  }

  const groups = useMemo(() => {
    const m = new Map<string, Detection[]>();
    for (const d of visible) {
      const k = d.status === 'unmatched' ? '' : d.code ?? '';
      m.set(k, [...(m.get(k) ?? []), d]);
    }
    return [...m.entries()].sort((a, b) => (a[0] === '' ? 1 : b[0] === '' ? -1 : a[0].localeCompare(b[0])));
  }, [visible]);

  const counts = {
    exact: visible.filter((d) => d.status === 'exact').length,
    likely: visible.filter((d) => d.status === 'likely').length,
    review: visible.filter((d) => d.status === 'review').length,
    unmatched: visible.filter((d) => d.status === 'unmatched').length,
  };

  return (
    <StepLayout step={3} help={<Legend />}>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
        <div role="radiogroup" aria-label="Tool" className="flex gap-1">
          {([['select', 'Select'], ['teach', 'Teach symbol'], ['mark', 'Mark not in library']] as [Tool, string][]).map(([t, l]) => (
            <button key={t} type="button" role="radio" aria-checked={tool === t} className={tool === t ? 'btn-primary btn-sm' : 'btn btn-sm'} onClick={() => setTool(t)}>{l}</button>
          ))}
        </div>
        {progress ? (
          <span className="flex items-center gap-2" role="status">
            <progress max={progress.total} value={progress.done} className="w-32" aria-label="Matching progress" />
            Matching {progress.done} of {progress.total} sample{progress.total === 1 ? '' : 's'}…
            <button type="button" className="btn-danger btn-sm" onClick={() => runRef.current?.cancel()}>Cancel</button>
          </span>
        ) : (
          <button type="button" className="btn-primary btn-sm" onClick={() => void findMatches()}>Find matches</button>
        )}
        <label className="ml-auto flex items-center gap-2 text-xs">Match threshold
          <input type="range" min={0.6} max={0.95} step={0.01} value={session.threshold} aria-label="Match threshold"
            onChange={(e) => update((s) => { s.threshold = Number(e.target.value); })} />
          <span className="w-8 tabular-nums">{session.threshold.toFixed(2)}</span>
        </label>
      </div>
      {message && <p className="mb-2 text-sm text-navy" role="status">{message}</p>}
      <p className="mb-1 text-xs text-slate-500">
        <Dot c="exact" /> {counts.exact} exact · <Dot c="likely" /> {counts.likely} likely · <Dot c="review" /> {counts.review} to check · <Dot c="unmatched" /> {counts.unmatched} not in library · {taught.length} product{taught.length === 1 ? '' : 's'} with taught symbols
      </p>

      <div className="flex min-h-0 flex-1 gap-3">
        <div className="min-h-0 min-w-0 flex-1 rounded border border-slate-200">
          <PlanView sessionId={session.id} page={session.page} mode="box"
            label={tool === 'teach' ? 'Draw a box tightly around one clean example' : tool === 'mark' ? 'Draw a box around a symbol that is not in the library' : 'Click a symbol, or drag to select several'}
            onClick={(x, y) => { if (tool === 'select') { const d = hitTest(x, y); setSelected(d ? [d.id] : []); } }}
            onBox={(b) => {
              if (tool === 'teach') setTeachBox(b);
              else if (tool === 'mark') void markNotInLibrary(b);
              else setSelected(visible.filter((d) => pointInBox(...centre(d.bbox), b)).map((d) => d.id));
            }}
            overlay={(c) => <Overlay c={c} session={session} visible={visible} selected={sel} />}
          />
        </div>

        <div className="w-80 shrink-0 space-y-3 overflow-auto text-sm">
          {selDets.length === 1 && <Details d={selDets[0]} session={session} products={products} boqType={boqType} edit={edit} accept={accept} reject={reject} />}
          {selDets.length > 1 && (
            <div className="rounded border border-navy p-2">
              <div className="mb-2 font-semibold">{selDets.length} symbols selected</div>
              <div className="flex flex-wrap gap-1">
                <button type="button" className="btn btn-sm" onClick={() => accept(selected)}>Accept all</button>
                <button type="button" className="btn-danger btn-sm" onClick={() => reject(selected)}>Reject all</button>
              </div>
              <RoomSelect session={session} value="" label="Move to room" onChange={(roomId) => edit(selected, (d) => { d.roomId = roomId; d.roomManual = true; })} />
            </div>
          )}
          <div>
            <div className="mb-1 flex items-center justify-between">
              <h3 className="font-semibold text-navy">By code</h3>
              <button type="button" className="btn btn-sm" onClick={nextUnreviewed} title="N">Next to check (N)</button>
            </div>
            {groups.length === 0 && <p className="text-slate-500">No symbols yet. Teach a symbol, then click Find matches.</p>}
            <ul className="divide-y divide-slate-100 rounded border border-slate-200">
              {groups.map(([code, ds]) => {
                const p = products.get(code);
                const acc = ds.filter((d) => d.accepted && !d.rejected).length;
                return (
                  <li key={code || 'none'}>
                    <button type="button" className="flex w-full items-baseline gap-2 px-2 py-1 text-left hover:bg-slate-50" onClick={() => setSelected(ds.map((d) => d.id))}>
                      <span className={`w-24 shrink-0 font-mono text-xs ${code ? 'text-navy' : 'text-check'}`}>{code || 'Not in library'}</span>
                      <span className="min-w-0 flex-1 truncate">{p?.item ?? ''}</span>
                      <span className="tabular-nums text-xs text-slate-500">{code ? `${acc} of ${ds.length} accepted` : ds.length}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </div>

      {teachBox && boqType && (
        <TeachDialog session={session} box={teachBox} boqType={boqType} onClose={() => setTeachBox(null)}
          onSave={(product, sample) => {
            upsertProduct({ ...product, symbolSamples: [...(product.symbolSamples ?? []), sample] });
            setTeachBox(null);
            setMessage(`Symbol saved to ${product.code}. Teach more symbols or click Find matches.`);
          }} />
      )}
    </StepLayout>
  );
}

function Dot({ c }: { c: string }) {
  return <span className="inline-block h-2.5 w-2.5 rounded-sm align-middle" style={c === 'unmatched' ? { border: `2px solid ${STATUS_COLOURS[c]}` } : { background: STATUS_COLOURS[c] }} aria-hidden="true" />;
}

function Legend() {
  return (
    <ul className="space-y-0.5 text-xs">
      {Object.keys(STATUS_COLOURS).map((k) => <li key={k}><Dot c={k} /> {STATUS_NAMES[k]}</li>)}
      <li className="text-slate-500">Solid fill = accepted. Grey dashed = rejected.</li>
    </ul>
  );
}

function Overlay({ c, session, visible, selected }: { c: import('./PlanView').PlanCoords; session: DrawingSession; visible: Detection[]; selected: Set<string> }) {
  const rooms = new Map(session.rooms.filter((r) => r.confirmed).map((r) => [r.id, r]));
  return (
    <g>
      {visible.map((d) => {
        const r = d.roomId ? rooms.get(d.roomId) : undefined;
        if (!r || d.rejected) return null;
        const [cx, cy] = c.point(...centre(d.bbox));
        const [rx, ry] = c.point(r.x, r.y);
        return <line key={`l${d.id}`} x1={cx} y1={cy} x2={rx} y2={ry} stroke="#64748b" strokeOpacity={0.45} strokeWidth={c.unit} />;
      })}
      {[...rooms.values()].map((r) => {
        const [px, py] = c.point(r.x, r.y);
        // A marker on the label, with the name just below so it does not cover the drawing's own text.
        return (
          <g key={r.id}>
            <circle cx={px} cy={py} r={4 * c.unit} fill="#1f3864" />
            <text x={px} y={py + 16 * c.unit} fontSize={10 * c.unit} textAnchor="middle" fill="#1f3864" fontWeight={700} stroke="#fff" strokeWidth={3 * c.unit} paintOrder="stroke">{r.name}</text>
          </g>
        );
      })}
      {visible.map((d) => {
        const [x, y, w, h] = c.rect(d.bbox);
        const colour = d.rejected ? '#94a3b8' : STATUS_COLOURS[d.status];
        const isSel = selected.has(d.id);
        return (
          <g key={d.id}>
            <rect x={x} y={y} width={w} height={h}
              fill={d.accepted && !d.rejected ? colour : 'none'} fillOpacity={0.18}
              stroke={colour} strokeWidth={(isSel ? 3.5 : 1.75) * c.unit}
              strokeDasharray={d.rejected || d.status === 'unmatched' ? `${4 * c.unit} ${3 * c.unit}` : undefined} />
            {isSel && <rect x={x - 3 * c.unit} y={y - 3 * c.unit} width={w + 6 * c.unit} height={h + 6 * c.unit} fill="none" stroke="#1f3864" strokeWidth={1.5 * c.unit} />}
          </g>
        );
      })}
    </g>
  );
}

function RoomSelect({ session, value, label, onChange }: { session: DrawingSession; value: string; label: string; onChange: (roomId: string | null) => void }) {
  return (
    <label className="mt-2 block text-xs font-semibold text-slate-600">{label}
      <select className="input mt-1" value={value} onChange={(e) => { if (e.target.value) onChange(e.target.value === '__none' ? null : e.target.value); }}>
        <option value="">Choose a room…</option>
        {session.rooms.filter((r) => r.confirmed).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        <option value="__none">UNASSIGNED</option>
      </select>
    </label>
  );
}

function Details({ d, session, products, boqType, edit, accept, reject }: {
  d: Detection; session: DrawingSession; products: Map<string, Product>; boqType: import('../../types').BoqType | null;
  edit: (ids: string[], fn: (d: Detection) => void) => void; accept: (ids: string[]) => void; reject: (ids: string[]) => void;
}) {
  const p = d.code ? products.get(d.code) : undefined;
  const allProducts = useStore((s) => s.library.products);
  return (
    <div className="rounded border border-navy p-2">
      <div className="flex gap-2">
        <PlanThumb sessionId={session.id} page={session.page} bbox={d.bbox} size={72} />
        <div className="min-w-0">
          <div className="font-mono text-xs" style={{ color: STATUS_COLOURS[d.status] }}>{STATUS_NAMES[d.status]}{d.method === 'C' ? ` · score ${d.score.toFixed(2)}` : d.method === 'manual' ? ' · marked by hand' : ` · ${d.method === 'A' ? 'code tag' : 'layer'}`}</div>
          <div className="font-semibold">{d.code ?? d.label ?? 'Not in library'}</div>
          <div className="text-xs text-slate-600">{p?.item}</div>
          {d.runnerUp && <div className="text-xs text-slate-500">Runner-up: {d.runnerUp.code} ({d.runnerUp.score.toFixed(2)})</div>}
          <div className="text-xs text-slate-500">Room: {roomNameOf(d.roomId, session.rooms)}</div>
          <div className="text-xs">{d.rejected ? 'Rejected' : d.accepted ? 'Accepted' : 'Not accepted yet'}</div>
        </div>
      </div>
      <div className="mt-2 flex gap-1">
        <button type="button" className="btn btn-sm" disabled={d.status === 'unmatched'} onClick={() => accept([d.id])}>Accept (A)</button>
        <button type="button" className="btn-danger btn-sm" onClick={() => reject([d.id])}>Reject (R)</button>
      </div>
      {boqType && (
        <div className="mt-2">
          <div className="label">{d.status === 'unmatched' ? 'Assign a library code' : 'Change code'}</div>
          <ProductSearch products={allProducts} boqType={boqType} label="library code" inline onPick={(np) => edit([d.id], (x) => {
            if (x.status === 'unmatched') assignCode(x, np.code);
            else { x.code = np.code; x.accepted = true; x.rejected = false; }
          })} />
        </div>
      )}
      <RoomSelect session={session} value={d.roomId ?? ''} label="Room" onChange={(roomId) => edit([d.id], (x) => { x.roomId = roomId; x.roomManual = true; })} />
    </div>
  );
}

function TeachDialog({ session, box, boqType, onClose, onSave }: {
  session: DrawingSession; box: BBox; boqType: import('../../types').BoqType;
  onClose: () => void; onSave: (p: Product, s: SymbolSample) => void;
}) {
  const allProducts = useStore((s) => s.library.products);
  const [sample, setSample] = useState<{ png: string; w: number; h: number; dpi: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    getMatchImage(session.id, session.page, session.colourFilter).then((mi) => {
      const [x, y, w, h] = boxToMatchPx(box, mi.viewport);
      if (w < 6 || h < 6) { setError('That box is too small. Draw it around a whole symbol.'); return; }
      const crop = cropGrey(mi.image, x, y, w, h);
      if (live) setSample({ png: greyToPng(crop), w: crop.width, h: crop.height, dpi: mi.dpi });
    }).catch((e) => { if (live) setError(String(e)); });
    return () => { live = false; };
  }, [session.id, session.page, session.colourFilter, box]);

  return (
    <Modal title="Teach symbol" onClose={onClose}>
      {error && <p role="alert" className="text-check">{error}</p>}
      {sample && (
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <img src={sample.png} alt="Taught symbol" className="max-h-40 max-w-40 rounded border border-slate-300" />
            <p className="text-sm text-slate-600">{sample.w} × {sample.h} px at {sample.dpi} DPI. Choose the library product this symbol stands for. Only {boqType} products can be chosen.</p>
          </div>
          <ProductSearch products={allProducts} boqType={boqType} label="library code for this symbol" autoFocus inline onPick={(p) => onSave(p, {
            id: newId(), imagePng: sample.png, widthPx: sample.w, heightPx: sample.h, renderDpi: sample.dpi,
            sourceDrawing: session.fileName, createdAt: new Date().toISOString(),
          })} />
        </div>
      )}
      {!sample && !error && <p className="text-slate-500">Cutting out the symbol…</p>}
    </Modal>
  );
}
