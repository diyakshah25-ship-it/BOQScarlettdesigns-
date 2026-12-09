import { useRef, useState } from 'react';
import { useStore } from '../store/store';
import { useProducts } from '../store/hooks';
import { grandTotal } from '../lib/quantities';
import { formatInr } from '../lib/currency';
import { stageLabel } from '../lib/format';
import { Field, Modal } from '../components/ui';
import { downloadJson, safeFileName } from '../components/download';
import { confirmDialog } from '../components/dialogStore';
import type { BoqType, Stage, UnitSystem } from '../types';

const TYPE_CHOICES: { code: BoqType; name: string; note: string }[] = [
  { code: 'FUR', name: 'Furniture', note: 'Loose and built-in furniture, joinery' },
  { code: 'STR', name: 'Structure & Civil', note: 'Earthwork, concrete, steel, masonry, plaster' },
  { code: 'FIN', name: 'Civil Finishes', note: 'Flooring, tiles, doors, windows, ceilings' },
  { code: 'LND', name: 'Landscape', note: 'Soil work, planting, hardscape, water features, irrigation' },
  { code: 'MEP', name: 'MEPF', note: 'Placeholder: items to be added' },
];

export function ProjectsScreen() {
  const projects = useStore((s) => s.projects);
  const { openProject, duplicateProject, deleteProject, importProject } = useStore();
  const products = useProducts();
  const [showNew, setShowNew] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const sorted = [...projects].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  async function onImport(file: File) {
    setError(null);
    try {
      const raw = JSON.parse(await file.text());
      if (!raw || !Array.isArray(raw.floors)) throw new Error('This file does not look like a BOQ project (no floors).');
      importProject(raw);
    } catch (e) {
      setError(`Could not import project: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  return (
    <div className="p-6">
      <div className="mb-4 flex flex-wrap gap-2">
        <button type="button" className="btn-primary" onClick={() => setShowNew(true)}>+ New project</button>
        <button type="button" className="btn" onClick={() => fileRef.current?.click()}>Import project JSON…</button>
        <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" aria-label="Import project JSON file"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void onImport(f); e.target.value = ''; }} />
      </div>
      {error && <p role="alert" className="mb-3 text-check">{error}</p>}

      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="bg-navy text-left text-white">
            <th className="px-3 py-2">Project</th>
            <th className="px-3 py-2">Client</th>
            <th className="px-3 py-2">Type</th>
            <th className="px-3 py-2">Stage</th>
            <th className="px-3 py-2">Last edited</th>
            <th className="px-3 py-2 text-right">Grand total</th>
            <th className="px-3 py-2"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          {sorted.length === 0 && (
            <tr><td colSpan={7} className="px-3 py-6 text-center text-slate-500">No projects yet. Create one to start.</td></tr>
          )}
          {sorted.map((p) => (
            <tr key={p.id} className="border-b border-slate-200 hover:bg-slate-50">
              <td className="px-3 py-2">
                <button type="button" className="font-semibold text-navy hover:underline" onClick={() => openProject(p.id)}>{p.name}</button>
              </td>
              <td className="px-3 py-2">{p.client}</td>
              <td className="px-3 py-2">{p.boqType}</td>
              <td className="px-3 py-2">{stageLabel(p.stage)}</td>
              <td className="px-3 py-2">{new Date(p.updatedAt).toLocaleString('en-IN')}</td>
              <td className="px-3 py-2 text-right tabular-nums">{formatInr(grandTotal(p.floors, products, p.numberOfUnits))}</td>
              <td className="px-3 py-2">
                <div className="flex justify-end gap-1">
                  <button type="button" className="btn btn-sm" onClick={() => openProject(p.id, 'setup')}>Setup</button>
                  <button type="button" className="btn btn-sm" onClick={() => duplicateProject(p.id)}>Duplicate</button>
                  <button type="button" className="btn btn-sm" onClick={() => downloadJson(p, `${safeFileName(p.name)}.boq.json`).catch((e) => setError(`Could not export: ${e instanceof Error ? e.message : String(e)}`))}>Export JSON</button>
                  <button type="button" className="btn-danger btn-sm" onClick={async () => {
                    const ok = await confirmDialog({ title: 'Delete project', message: `Delete project "${p.name}"? This cannot be undone. Export it first if you may need it.`, confirmLabel: 'Delete project', danger: true });
                    if (ok) deleteProject(p.id);
                  }}>Delete</button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {showNew && <NewProjectDialog onClose={() => setShowNew(false)} />}
    </div>
  );
}

function NewProjectDialog({ onClose }: { onClose: () => void }) {
  const createProject = useStore((s) => s.createProject);
  const [boqType, setBoqType] = useState<BoqType | null>(null);
  const [name, setName] = useState('');
  const [client, setClient] = useState('');
  const [stage, setStage] = useState<Stage>('Tentative');
  const [unitSystem, setUnitSystem] = useState<UnitSystem>('imperial');
  const [numberOfUnits, setNumberOfUnits] = useState(1);

  return (
    <Modal title={boqType ? 'New project — details' : 'New project — which BOQ type?'} onClose={onClose}>
      {!boqType ? (
        <div className="grid grid-cols-2 gap-3" role="group" aria-label="BOQ type">
          {TYPE_CHOICES.map((t, i) => (
            <button key={t.code} type="button" autoFocus={i === 0} onClick={() => setBoqType(t.code)}
              className="rounded-lg border-2 border-slate-200 p-4 text-left hover:border-navy hover:bg-band/40 focus-visible:border-navy">
              <div className="text-xs font-bold text-slate-500">{t.code}</div>
              <div className="text-base font-semibold text-navy">{t.name}</div>
              <div className="mt-1 text-xs text-slate-500">{t.note}</div>
            </button>
          ))}
        </div>
      ) : (
        <form className="grid grid-cols-2 gap-3" onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          createProject({ boqType, name: name.trim(), client: client.trim(), stage, unitSystem, numberOfUnits: Math.max(1, numberOfUnits) });
          onClose();
        }}>
          <div className="col-span-2 text-sm">BOQ type: <strong>{TYPE_CHOICES.find((t) => t.code === boqType)?.name}</strong>{' '}
            <button type="button" className="text-navy underline" onClick={() => setBoqType(null)}>change</button></div>
          <div className="col-span-2"><Field label="Project name">{(id) => <input id={id} className="input" required autoFocus value={name} onChange={(e) => setName(e.target.value)} />}</Field></div>
          <div className="col-span-2"><Field label="Client">{(id) => <input id={id} className="input" value={client} onChange={(e) => setClient(e.target.value)} />}</Field></div>
          <Field label="Stage">{(id) => (
            <select id={id} className="input" value={stage} onChange={(e) => setStage(e.target.value as Stage)}>
              <option value="Tentative">Cost Estimate</option><option value="Detailed">BOQ</option>
            </select>)}</Field>
          <Field label="Unit system">{(id) => (
            <select id={id} className="input" value={unitSystem} onChange={(e) => setUnitSystem(e.target.value as UnitSystem)}>
              <option value="imperial">Imperial (Sq ft, Rft)</option><option value="metric">Metric (Sqm, Rm)</option>
            </select>)}</Field>
          <Field label="Number of units">{(id) => <input id={id} type="number" min={1} className="input" value={numberOfUnits} onChange={(e) => setNumberOfUnits(Number(e.target.value) || 1)} />}</Field>
          <div className="col-span-2 mt-2 flex justify-end gap-2">
            <button type="button" className="btn" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn-primary">Create project</button>
          </div>
        </form>
      )}
    </Modal>
  );
}
