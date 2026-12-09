import { useEffect } from 'react';
import { useCurrentProject, useStore, type Screen } from './store/store';
import { ProjectsScreen } from './screens/ProjectsScreen';
import { SetupScreen } from './screens/SetupScreen';
import { BoqScreen } from './screens/BoqScreen';
import { LibraryScreen } from './screens/LibraryScreen';
import { ImportScreen } from './screens/ImportScreen';
import { DialogHost } from './components/DialogHost';
import { DrawingScreen } from './screens/drawing/DrawingScreen';
import { DrawingHelpScreen } from './screens/DrawingHelpScreen';
import { useDrawingStore } from './drawing/sessionStore';
import { PREPARING_TITLE } from './drawing/helpText';
import { stageLabel } from './lib/format';

const NAV: { id: Screen; label: string; needsProject: boolean; tag?: string }[] = [
  { id: 'projects', label: 'Projects', needsProject: false },
  { id: 'setup', label: 'Setup', needsProject: true },
  { id: 'boq', label: 'BOQ', needsProject: true },
  { id: 'drawing', label: 'Drawing → BOQ', needsProject: false, tag: 'PDF' },
  { id: 'library', label: 'Library', needsProject: false },
  { id: 'import', label: 'Import', needsProject: true },
];

export default function App() {
  const { ready, init, screen, setScreen, saveState, storageError } = useStore();
  const project = useCurrentProject();

  useEffect(() => {
    void init();
    void useDrawingStore.getState().load();
  }, [init]);

  if (!ready) {
    return <div className="p-8 text-slate-500">Loading BOQ Builder…</div>;
  }

  return (
    <div className="flex h-full">
      <nav aria-label="Main" className="no-print flex w-36 shrink-0 flex-col bg-navy text-white lg:w-48">
        <div className="px-4 py-4">
          <div className="text-base font-bold tracking-wide">BOQ Builder</div>
          <div className="text-xs text-white/70">Scarlett Designs</div>
        </div>
        <ul className="flex flex-col gap-0.5 px-2">
          {NAV.map((n) => {
            const disabled = n.needsProject && !project;
            return (
              <li key={n.id}>
                <button
                  type="button"
                  disabled={disabled}
                  aria-current={screen === n.id ? 'page' : undefined}
                  onClick={() => {
                    if (n.id === 'drawing') {
                      // Continue the drawing in progress, or start a new one.
                      const d = useDrawingStore.getState();
                      const active = d.sessions.find((x) => x.id === d.activeId);
                      if (!active || active.status === 'done') d.begin(null);
                    }
                    setScreen(n.id);
                  }}
                  className={`w-full rounded px-3 py-2 text-left text-sm ${screen === n.id ? 'bg-white font-semibold text-navy' : 'hover:bg-white/10'} disabled:cursor-not-allowed disabled:opacity-40`}
                  title={disabled ? 'Open a project first' : undefined}
                >
                  {n.label}
                  {n.tag && <span className={`ml-1.5 rounded px-1 py-px text-[10px] font-bold ${screen === n.id ? 'bg-navy text-white' : 'bg-white/20'}`}>{n.tag}</span>}
                </button>
              </li>
            );
          })}
        </ul>
        {project && (
          <div className="mt-auto border-t border-white/20 px-4 py-3 text-xs">
            <div className="text-white/60">Open project</div>
            <div className="font-semibold">{project.name}</div>
            <div className="text-white/70">{project.boqType} · {stageLabel(project.stage)}</div>
          </div>
        )}
      </nav>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print flex items-center justify-between border-b border-slate-200 px-6 py-2">
          <h1 className="text-lg font-semibold text-navy">{screen === 'drawingHelp' ? PREPARING_TITLE : NAV.find((n) => n.id === screen)?.label}{project && !['projects', 'library', 'drawing', 'drawingHelp'].includes(screen) ? ` — ${project.name}` : ''}</h1>
          <span role="status" aria-live="polite" className={`text-xs ${saveState === 'error' ? 'text-check' : 'text-slate-500'}`}>
            {saveState === 'saving' ? 'Saving…' : saveState === 'saved' ? 'Saved' : 'Not saved'}
          </span>
        </header>
        {storageError && (
          <div role="alert" className="no-print border-b border-red-200 bg-red-50 px-6 py-2 text-sm text-check">{storageError}</div>
        )}
        <DialogHost />
        <main className="print-area min-h-0 flex-1 overflow-auto">
          {screen === 'projects' && <ProjectsScreen />}
          {screen === 'setup' && project && <SetupScreen project={project} />}
          {screen === 'boq' && project && <BoqScreen project={project} />}
          {screen === 'library' && <LibraryScreen />}
          {screen === 'import' && project && <ImportScreen project={project} />}
          {screen === 'drawingHelp' && <DrawingHelpScreen />}
        </main>
        {screen === 'drawing' && <DrawingScreen />}
      </div>
    </div>
  );
}
