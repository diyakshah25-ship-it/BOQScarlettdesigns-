import { useStore } from '../store/store';
import { useProducts } from '../store/hooks';
import { projectStats } from '../lib/stats';
import { formatInr } from '../lib/currency';
import { allLines } from '../lib/projectIO';
import { Field } from '../components/ui';
import { confirmDialog } from '../components/dialogStore';
import { SPEC_BLANKS } from '../lib/description';
import type { BoqType, Project, SpecKey, Stage, UnitSystem } from '../types';

const SPEC_KEYS: SpecKey[] = ['PLY', 'FOAM', 'VENEER', 'POLISH', 'COATS', 'TOP'];
const SPEC_LABELS: Record<SpecKey, string> = {
  PLY: 'Plywood make (PLY)', FOAM: 'Foam make (FOAM)', VENEER: 'Veneer (VENEER)',
  POLISH: 'Polish (POLISH)', COATS: 'Number of coats (COATS)', TOP: 'Stone top (TOP)',
};

export function SetupScreen({ project }: { project: Project }) {
  const update = useStore((s) => s.updateProject);
  const library = useStore((s) => s.library);
  const products = useProducts();
  const stats = projectStats(project, products);
  const hasLines = allLines(project).length > 0;
  const set = (mutate: (p: Project) => void, key?: string) => update(project.id, mutate, key);

  return (
    <div className="grid max-w-6xl grid-cols-1 gap-8 p-6 lg:grid-cols-[1fr_340px]">
      <div className="space-y-8">
        <section aria-labelledby="proj-h">
          <h2 id="proj-h" className="mb-3 text-base font-semibold text-navy">Project</h2>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Project name">{(id) => <input id={id} className="input" value={project.name} onChange={(e) => set((p) => { p.name = e.target.value; }, 'name')} />}</Field>
            <Field label="Client">{(id) => <input id={id} className="input" value={project.client} onChange={(e) => set((p) => { p.client = e.target.value; }, 'client')} />}</Field>
            <Field label="Prepared by">{(id) => <input id={id} className="input" value={project.preparedBy} onChange={(e) => set((p) => { p.preparedBy = e.target.value; }, 'preparedBy')} />}</Field>
            <Field label="Date">{(id) => <input id={id} type="date" className="input" value={project.date.slice(0, 10)} onChange={(e) => set((p) => { p.date = e.target.value; })} />}</Field>
            <Field label="BOQ type" hint={hasLines ? 'Locked: this project already has lines. Start a new project for another BOQ type.' : undefined}>{(id) => (
              <select id={id} className="input" disabled={hasLines} value={project.boqType} onChange={(e) => set((p) => { p.boqType = e.target.value as BoqType; })}>
                {library.boqTypes.map((t) => <option key={t.code} value={t.code}>{t.name}</option>)}
              </select>)}</Field>
            <Field label="Stage" hint="Cost Estimate or BOQ. Switching keeps every line.">{(id) => (
              <select id={id} className="input" value={project.stage} onChange={(e) => set((p) => { p.stage = e.target.value as Stage; })}>
                <option value="Tentative">Cost Estimate</option><option value="Detailed">BOQ</option>
              </select>)}</Field>
            <Field label="Unit system">{(id) => (
              <select id={id} className="input" value={project.unitSystem} onChange={async (e) => {
                const v = e.target.value as UnitSystem;
                const ok = await confirmDialog({ title: 'Change unit system', message: 'Unit labels will change on every line. Measured quantities are NOT converted — re-check them after switching.', confirmLabel: 'Change units' });
                if (ok) set((p) => { p.unitSystem = v; });
              }}>
                <option value="imperial">Imperial (Sq ft, Rft, Cft)</option><option value="metric">Metric (Sqm, Rm, Cum)</option>
              </select>)}</Field>
            <Field label="Number of units" hint="Grand total = project total × number of units.">{(id) => (
              <input id={id} type="number" min={1} className="input" value={project.numberOfUnits}
                onChange={(e) => set((p) => { p.numberOfUnits = Math.max(1, Math.floor(Number(e.target.value)) || 1); }, 'units')} />)}</Field>
          </div>
        </section>

        <section aria-labelledby="spec-h">
          <h2 id="spec-h" className="mb-1 text-base font-semibold text-navy">Spec settings</h2>
          <p className="mb-3 text-xs text-slate-500">These fill {'{PLY}'}, {'{FOAM}'} etc. in every description of this project. Fill the [__] fields once here.</p>
          <div className="space-y-4">
            {SPEC_KEYS.map((key) => (
              <SpecRow key={key} specKey={key} project={project} hints={library.projectSpecHints[key] ?? []} officeDefault={library.projectSpecDefaults[key] ?? ''} onChange={set} />
            ))}
          </div>
        </section>
      </div>

      <aside aria-labelledby="sum-h" className="h-fit rounded border border-slate-200">
        <h2 id="sum-h" className="bg-navy px-4 py-2 text-sm font-semibold text-white">Summary</h2>
        <table className="w-full text-sm">
          <tbody>
            {stats.floorTotals.map((f, i) => (
              <tr key={i} className="border-b border-slate-100"><td className="px-4 py-1.5">{f.name}</td><td className="px-4 py-1.5 text-right tabular-nums">{formatInr(f.total)}</td></tr>
            ))}
            <tr className="border-b border-slate-200 font-semibold"><td className="px-4 py-1.5">Project total</td><td className="px-4 py-1.5 text-right tabular-nums">{formatInr(stats.projectTotal)}</td></tr>
            <tr className="border-b border-slate-200"><td className="px-4 py-1.5">× Number of units</td><td className="px-4 py-1.5 text-right">{project.numberOfUnits}</td></tr>
            <tr className="bg-band font-bold text-navy"><td className="px-4 py-2">Grand total</td><td className="px-4 py-2 text-right tabular-nums">{formatInr(stats.grandTotal)}</td></tr>
            <tr className="border-b border-slate-100"><td className="px-4 py-1.5">Lines</td><td className="px-4 py-1.5 text-right">{stats.lineCount}</td></tr>
            <tr className="border-b border-slate-100"><td className="px-4 py-1.5">Lines to measure</td><td className="px-4 py-1.5 text-right font-semibold text-measure">{stats.linesToMeasure}</td></tr>
            <tr className="border-b border-slate-100"><td className="px-4 py-1.5">Unfilled description fields</td><td className="px-4 py-1.5 text-right">{stats.unfilledFields}</td></tr>
            <tr><td className="px-4 py-1.5">Open check notes</td><td className="px-4 py-1.5 text-right font-semibold text-check">{stats.openChecks}</td></tr>
          </tbody>
        </table>
        {project.notes.length > 0 && (
          <div className="border-t border-slate-200 px-4 py-3">
            <h3 className="mb-1 text-xs font-semibold text-slate-600">Project notes</h3>
            <ul className="list-disc space-y-1 pl-4 text-xs text-slate-700">{project.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
          </div>
        )}
      </aside>
    </div>
  );
}

function SpecRow({ specKey, project, hints, officeDefault, onChange }: {
  specKey: SpecKey; project: Project; hints: string[]; officeDefault: string; onChange: (m: (p: Project) => void, key?: string) => void;
}) {
  const text = project.spec[specKey] ?? '';
  const parts = text.split('[__]');
  const values = project.specSlotValues[specKey] ?? [];
  return (
    <div className="rounded border border-slate-200 p-3">
      <Field label={SPEC_LABELS[specKey]}>{(id) => (
        <input id={id} className="input" value={text} placeholder={officeDefault ? `Office default: ${officeDefault}` : undefined}
          onChange={(e) => onChange((p) => { p.spec[specKey] = e.target.value; }, `spec:${specKey}`)} />
      )}</Field>
      {text.trim() === '' && (
        <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-measure">
          Empty: descriptions show {SPEC_BLANKS[specKey]}.
          {officeDefault && (
            <button type="button" className="text-navy underline" onClick={() => onChange((p) => { p.spec[specKey] = officeDefault; })}>Use office default</button>
          )}
        </p>
      )}
      {parts.length > 1 && (
        <p className="mt-2 leading-8">
          <span className="mr-1 text-xs text-slate-500">Reads as:</span>
          {parts.map((part, i) => (
            <span key={i}>
              {part}
              {i < parts.length - 1 && (
                <input
                  aria-label={`${SPEC_LABELS[specKey]} field ${i + 1}${hints[i] ? `, office used ${hints[i]}` : ''}`}
                  className={`slot-input w-20 ${values[i] ? 'filled' : ''}`}
                  placeholder={hints[i] ?? '[__]'}
                  value={values[i] ?? ''}
                  onChange={(e) => onChange((p) => {
                    const arr = [...(p.specSlotValues[specKey] ?? [])];
                    arr[i] = e.target.value;
                    p.specSlotValues[specKey] = arr;
                  }, `specslot:${specKey}:${i}`)}
                />
              )}
            </span>
          ))}
        </p>
      )}
    </div>
  );
}
