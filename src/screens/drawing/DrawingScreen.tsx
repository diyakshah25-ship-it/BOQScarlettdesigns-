import { useState } from 'react';
import { useStore } from '../../store/store';
import { useProducts } from '../../store/hooks';
import { useActiveSession, useDrawingStore } from '../../drawing/sessionStore';
import { getPageData } from '../../drawing/runtime';
import { assignRooms, roomCandidates } from '../../drawing/detect';
import { scanExact, scanKey, sessionBoqType, targetReady } from '../../drawing/workflow';
import { STEP_NAMES, type DrawingSession } from '../../drawing/types';
import { NO_VECTOR_MESSAGE } from '../../drawing/helpText';
import { UploadPicker, UploadStep } from './UploadStep';
import { PageStep } from './PageStep';
import { RoomsStep } from './RoomsStep';
import { SymbolsStep } from './SymbolsStep';
import { ReviewStep } from './ReviewStep';
import { GenerateStep } from './GenerateStep';
import type { StepProps } from './common';

/** Full-screen six-step flow. Every change is saved to IndexedDB as it happens, so it can be left and resumed. */
export function DrawingScreen() {
  const session = useActiveSession();
  const updateSession = useDrawingStore((s) => s.update);
  const preset = useDrawingStore((s) => s.preset);
  const projects = useStore((s) => s.projects);
  const library = useStore((s) => s.library);
  const setScreen = useStore((s) => s.setScreen);
  const openProject = useStore((s) => s.openProject);
  const products = useProducts();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const step = session?.step ?? 0;
  const boqType = session ? sessionBoqType(session, projects) : null;
  const update = (m: (s: DrawingSession) => void) => { if (session) updateSession(session.id, m); };

  function close() {
    const t = session?.target ?? preset;
    if (t?.kind === 'existing' && projects.some((p) => p.id === t.projectId)) openProject(t.projectId, 'boq');
    else setScreen('projects');
  }

  const canNext = !!session && !busy && (
    step === 0 ? targetReady(session.target, projects) && !!boqType
      : step === 1 ? !!session.scan?.hasVector
        : step < 5
  );

  async function next() {
    if (!session || !boqType) return;
    setError(null);
    setBusy(true);
    try {
      if (step === 1) {
        // Find exact symbols (tags and layers) and room names for this page and plan area, unless already done.
        // "labels2": rooms and tags read with labels joined across words and lines (December 2026).
        const key = `${scanKey(session)}|${boqType}|labels2`;
        if (session.scanKey !== key) {
          const data = await getPageData(session.id, session.page);
          const exact = scanExact(data, library.products, boqType, session.crop);
          const rooms = roomCandidates(data.items, data.view, session.crop, library.products, boqType);
          update((s) => { s.detections = exact.detections; s.rooms = rooms; s.scanKey = key; s.rowNotes = {}; });
        }
      }
      if (step === 2) {
        const data = await getPageData(session.id, session.page);
        update((s) => { s.detections = assignRooms(s.detections, s.rooms, data.view[2] - data.view[0]); });
      }
      update((s) => { s.step = Math.min(5, s.step + 1); });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const props: StepProps | null = session ? { session, update, boqType, products, goTo: (n) => update((s) => { s.step = n; }) } : null;

  return (
    <div className="fixed inset-0 z-30 flex flex-col bg-white" role="region" aria-label="Drawing → BOQ">
      <header className="flex items-center gap-4 border-b border-slate-200 bg-navy px-4 py-2 text-white">
        <div className="shrink-0">
          <div className="text-base font-bold">Drawing → BOQ</div>
          <div className="max-w-56 truncate text-xs text-white/70">{session?.fileName ?? 'New drawing'}</div>
        </div>
        <ol className="flex flex-1 items-center justify-center gap-1 text-xs" aria-label="Steps">
          {STEP_NAMES.map((name, i) => {
            const reachable = !!session && i <= step && session.status !== 'done';
            return (
              <li key={name} className="flex items-center gap-1">
                <button type="button" disabled={!reachable || i === step} aria-current={i === step ? 'step' : undefined}
                  onClick={() => update((s) => { s.step = i; })}
                  className={`rounded-full px-2.5 py-1 ${i === step ? 'bg-white font-semibold text-navy' : i < step ? 'bg-white/20 hover:bg-white/30' : 'text-white/60'}`}>
                  {i + 1}. {name}
                </button>
                {i < STEP_NAMES.length - 1 && <span className="text-white/40" aria-hidden="true">›</span>}
              </li>
            );
          })}
        </ol>
        <button type="button" className="shrink-0 rounded border border-white/40 px-3 py-1 text-sm hover:bg-white/10" onClick={close} title="Progress is saved">Close</button>
      </header>

      {!session && <UploadPicker />}
      {props && step === 0 && <UploadStep session={props.session} update={update} />}
      {props && step === 1 && <PageStep {...props} />}
      {props && step === 2 && <RoomsStep {...props} />}
      {props && step === 3 && <SymbolsStep {...props} />}
      {props && step === 4 && <ReviewStep {...props} />}
      {props && step === 5 && <GenerateStep {...props} />}

      <footer className="flex items-center gap-3 border-t border-slate-200 px-4 py-2">
        <span className="text-xs text-slate-500">{session ? 'Progress is saved in this browser.' : 'The drawing stays in this browser. Nothing is uploaded.'}</span>
        {error && <span role="alert" className="text-sm text-check">{error}</span>}
        {step === 1 && session?.scan && !session.scan.hasVector && <span className="text-sm text-check">{NO_VECTOR_MESSAGE}</span>}
        <span className="ml-auto flex gap-2">
          <button type="button" className="btn" disabled={!session || step === 0 || session.status === 'done'} onClick={() => update((s) => { s.step = Math.max(0, s.step - 1); })}>Back</button>
          {step < 5 && <button type="button" className="btn-primary" disabled={!canNext} onClick={() => void next()}>{busy ? 'Working…' : 'Next'}</button>}
        </span>
      </footer>
    </div>
  );
}
