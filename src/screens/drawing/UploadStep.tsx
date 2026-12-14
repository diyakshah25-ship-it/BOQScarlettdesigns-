import { useEffect, useRef, useState } from 'react';
import { useStore } from '../../store/store';
import { useDrawingStore } from '../../drawing/sessionStore';
import { openPdf, PdfOpenError } from '../../drawing/pdfBrowser';
import { pageThumbnail } from '../../drawing/runtime';
import { MAX_PDF_BYTES, type DrawingSession, type DrawingTarget } from '../../drawing/types';
import { NO_VECTOR_MESSAGE, PREPARING_TITLE } from '../../drawing/helpText';
import { TYPE_CHOICES } from '../../lib/boqTypes';
import { keptPages, setPageRemoved } from '../../drawing/workflow';
import { Field } from '../../components/ui';
import { StepLayout } from './common';
import type { BoqType, UnitSystem } from '../../types';

function sizeText(bytes: number): string {
  return bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** Step 1 before a file is chosen. */
export function UploadPicker() {
  const { create, preset, sessions, resume, discard } = useDrawingStore();
  const projects = useStore((s) => s.projects);
  const setScreen = useStore((s) => s.setScreen);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const inProgress = sessions.filter((s) => s.status === 'in-progress').sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  async function choose(file: File) {
    setError(null);
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') { setError('Choose a PDF file.'); return; }
    if (file.size > MAX_PDF_BYTES) { setError(`This PDF is ${sizeText(file.size)}. The limit is 50 MB: export one floor per PDF.`); return; }
    setBusy(true);
    try {
      const data = await file.arrayBuffer();
      const doc = await openPdf(data);
      const pages = doc.numPages;
      await doc.destroy();
      // With no target from the entry point, start as a new Furniture project named after the file.
      const target: DrawingTarget = preset ?? { kind: 'new', boqType: 'FUR', name: file.name.replace(/\.pdf$/i, ''), client: '', unitSystem: 'imperial', numberOfUnits: 1 };
      await create({ name: file.name, size: file.size, data }, pages, target);
    } catch (e) {
      setError(e instanceof PdfOpenError && e.kind === 'password' ? `${e.message} ${NO_VECTOR_MESSAGE}` : e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const presetProject = preset?.kind === 'existing' ? projects.find((p) => p.id === preset.projectId) : null;

  return (
    <StepLayout step={0} help={<HelpLink onOpen={() => setScreen('drawingHelp')} />}>
      <div className="overflow-auto">
        {presetProject && <p className="mb-3 text-sm">Adding to <strong>{presetProject.name}</strong>.</p>}
        <div
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) void choose(f); }}
          className={`flex flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed p-10 text-center ${over ? 'border-navy bg-band/40' : 'border-slate-300'}`}
        >
          <div className="text-base font-semibold text-navy">Drop a floor plan PDF here</div>
          <div className="text-sm text-slate-500">One floor per PDF, up to 50 MB. The file stays in this browser.</div>
          <button type="button" className="btn-primary" disabled={busy} onClick={() => inputRef.current?.click()}>{busy ? 'Reading the PDF…' : 'Choose PDF…'}</button>
          <input ref={inputRef} type="file" accept="application/pdf,.pdf" className="hidden" aria-label="Choose a floor plan PDF"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) void choose(f); e.target.value = ''; }} />
        </div>
        {error && <p role="alert" className="mt-3 text-check">{error}</p>}

        {inProgress.length > 0 && (
          <div className="mt-6">
            <h3 className="mb-2 text-sm font-semibold text-navy">Drawings in progress</h3>
            <ul className="divide-y divide-slate-200 rounded border border-slate-200">
              {inProgress.map((s) => (
                <li key={s.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <span className="font-medium">{s.fileName}</span>
                  <span className="text-slate-500">step {s.step + 1} of 6 · {new Date(s.updatedAt).toLocaleString('en-IN')}</span>
                  <span className="ml-auto flex gap-1">
                    <button type="button" className="btn btn-sm" onClick={() => resume(s.id)}>Resume</button>
                    <button type="button" className="btn-danger btn-sm" onClick={() => void discard(s.id)}>Discard</button>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </StepLayout>
  );
}

function HelpLink({ onOpen }: { onOpen: () => void }) {
  return <p><button type="button" className="font-semibold text-navy underline" onClick={onOpen}>{PREPARING_TITLE}</button></p>;
}

/** Step 1 once a file is chosen: file details, page thumbnails and the target. */
export function UploadStep({ session, update }: { session: DrawingSession; update: (m: (s: DrawingSession) => void) => void }) {
  const projects = useStore((s) => s.projects);
  const setScreen = useStore((s) => s.setScreen);
  const discard = useDrawingStore((s) => s.discard);
  const [thumbs, setThumbs] = useState<string[]>([]);

  useEffect(() => {
    let live = true;
    (async () => {
      const out: string[] = [];
      for (let p = 1; p <= Math.min(session.pageCount, 24); p++) {
        try { out.push(await pageThumbnail(session.id, p)); } catch { out.push(''); }
        if (live) setThumbs([...out]);
      }
    })();
    return () => { live = false; };
  }, [session.id, session.pageCount]);

  const removed = session.removedPages ?? [];
  const removedSet = new Set(removed);
  const kept = keptPages(session);
  const t = session.target;
  const setTarget = (next: DrawingTarget) => update((s) => { s.target = next; });
  const newTarget = (patch: Partial<Extract<DrawingTarget, { kind: 'new' }>>) => {
    const base = t?.kind === 'new' ? t : { kind: 'new' as const, boqType: 'FUR' as BoqType, name: session.fileName.replace(/\.pdf$/i, ''), client: '', unitSystem: 'imperial' as UnitSystem, numberOfUnits: 1 };
    setTarget({ ...base, ...patch });
  };
  const existing = t?.kind === 'existing' ? t : null;
  const existingProject = existing ? projects.find((p) => p.id === existing.projectId) : null;

  return (
    <StepLayout step={0} help={<HelpLink onOpen={() => setScreen('drawingHelp')} />}>
      <div className="min-h-0 overflow-auto">
        <div className="flex flex-wrap items-baseline gap-3">
          <h3 className="text-base font-semibold text-navy">{session.fileName}</h3>
          <span className="text-sm text-slate-500">{sizeText(session.fileSize)} · {session.pageCount} page{session.pageCount === 1 ? '' : 's'}{removed.length > 0 && ` · ${removed.length} removed`}</span>
          <button type="button" className="btn btn-sm ml-auto" onClick={() => void discard(session.id)}>Choose a different file</button>
        </div>
        {session.pageCount > 1 && <p className="mt-1 text-xs text-slate-500">Remove the pages you don't need. A removed page is not offered in the next steps.</p>}
        <div className="mt-2 flex flex-wrap gap-2" aria-label="Pages">
          {thumbs.map((src, i) => (removedSet.has(i + 1) ? null : (
            <figure key={i} className="relative w-28 text-center text-xs text-slate-500">
              {src ? <img src={src} alt={`Page ${i + 1}`} className="w-28 rounded border border-slate-300 bg-white" /> : <div className="h-20 rounded border border-slate-200 bg-slate-50" />}
              {kept.length > 1 && (
                <button type="button" aria-label={`Remove page ${i + 1}`} title="Remove this page"
                  className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full border border-slate-300 bg-white text-sm leading-none text-slate-600 shadow-sm hover:border-check hover:text-check"
                  onClick={() => update((s) => setPageRemoved(s, i + 1, true))}>×</button>
              )}
              <figcaption>Page {i + 1}</figcaption>
            </figure>
          )))}
          {session.pageCount > 24 && <p className="self-center text-xs text-slate-500">and {session.pageCount - 24} more</p>}
        </div>
        {removed.length > 0 && (
          <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            Removed: {removed.map((p) => (
              <button key={p} type="button" className="btn btn-sm" onClick={() => update((s) => setPageRemoved(s, p, false))}>Restore page {p}</button>
            ))}
          </p>
        )}

        <fieldset className="mt-5">
          <legend className="mb-2 text-sm font-semibold text-navy">Where should the BOQ go?</legend>
          <div className="flex gap-4 text-sm">
            <label className="flex items-center gap-1.5"><input type="radio" name="target" checked={t?.kind === 'new'} onChange={() => newTarget({})} /> A new project</label>
            <label className="flex items-center gap-1.5"><input type="radio" name="target" checked={t?.kind === 'existing'} disabled={projects.length === 0}
              onChange={() => { const p = projects[0]; if (p) setTarget({ kind: 'existing', projectId: p.id, floorId: p.floors[0]?.id ?? '' }); }} /> A floor of an existing project</label>
          </div>

          {t?.kind === 'new' && (
            <div className="mt-3 grid max-w-2xl grid-cols-2 gap-3">
              <div className="col-span-2">
                <div className="label">BOQ type</div>
                <div className="grid grid-cols-5 gap-2" role="radiogroup" aria-label="BOQ type">
                  {TYPE_CHOICES.map((c) => (
                    <button key={c.code} type="button" role="radio" aria-checked={t.boqType === c.code} onClick={() => newTarget({ boqType: c.code })}
                      className={`rounded border-2 p-2 text-left ${t.boqType === c.code ? 'border-navy bg-band/50' : 'border-slate-200 hover:border-slate-400'}`}>
                      <div className="text-xs font-bold text-slate-500">{c.code}</div>
                      <div className="text-sm font-semibold text-navy">{c.name}</div>
                    </button>
                  ))}
                </div>
              </div>
              <div className="col-span-2"><Field label="Project name">{(id) => <input id={id} className="input" value={t.name} onChange={(e) => newTarget({ name: e.target.value })} />}</Field></div>
              <div className="col-span-2"><Field label="Client">{(id) => <input id={id} className="input" value={t.client} onChange={(e) => newTarget({ client: e.target.value })} />}</Field></div>
              <Field label="Unit system">{(id) => (
                <select id={id} className="input" value={t.unitSystem} onChange={(e) => newTarget({ unitSystem: e.target.value as UnitSystem })}>
                  <option value="imperial">Imperial (Sq ft, Rft)</option><option value="metric">Metric (Sqm, Rm)</option>
                </select>)}</Field>
              <Field label="Number of units">{(id) => <input id={id} type="number" min={1} className="input" value={t.numberOfUnits} onChange={(e) => newTarget({ numberOfUnits: Math.max(1, Number(e.target.value) || 1) })} />}</Field>
              <p className="col-span-2 text-xs text-slate-500">The project is created at the last step, with every specification left empty.</p>
            </div>
          )}

          {existing && (
            <div className="mt-3 grid max-w-2xl grid-cols-2 gap-3">
              <Field label="Project">{(id) => (
                <select id={id} className="input" value={existing.projectId} onChange={(e) => {
                  const p = projects.find((x) => x.id === e.target.value);
                  if (p) setTarget({ kind: 'existing', projectId: p.id, floorId: p.floors[0]?.id ?? '' });
                }}>
                  {projects.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.boqType})</option>)}
                </select>)}</Field>
              <Field label="Floor">{(id) => (
                <select id={id} className="input" value={existing.floorId} onChange={(e) => setTarget({ ...existing, floorId: e.target.value })}>
                  {existingProject?.floors.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                </select>)}</Field>
              {existingProject && existingProject.floors.length === 0 && <p className="col-span-2 text-check">This project has no floors. Add a floor in the BOQ editor first.</p>}
            </div>
          )}
        </fieldset>
      </div>
    </StepLayout>
  );
}
