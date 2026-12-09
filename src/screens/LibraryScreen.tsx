import { useMemo, useRef, useState } from 'react';
import { useCurrentProject, useStore } from '../store/store';
import { GROUPS } from '../lib/wizard';
import { ProductEditor } from '../components/ProductEditor';
import { NewProductWizard } from '../components/NewProductWizard';
import { saveFile } from '../components/download';
import { confirmDialog } from '../components/dialogStore';
import type { BoqType, Library, Product } from '../types';

const STATUS_STYLE: Record<string, string> = {
  approved: 'bg-green-100 text-green-800',
  draft: 'bg-amber-100 text-amber-800',
  pending: 'bg-slate-200 text-slate-700',
  obsolete: 'bg-slate-200 text-slate-500 line-through',
};

/** Warn before exporting a library file bigger than this. */
const EXPORT_WARN_BYTES = 20 * 1024 * 1024;

function isLibrary(x: unknown): x is Library {
  const l = x as Library;
  return !!l && Array.isArray(l.products) && !!l.units && Array.isArray(l.boqTypes)
    && l.products.every((p) => typeof p.code === 'string' && typeof p.template === 'string' && typeof p.basis === 'string');
}

export function LibraryScreen() {
  const library = useStore((s) => s.library);
  const replaceLibrary = useStore((s) => s.replaceLibrary);
  const resetLibrary = useStore((s) => s.resetLibrary);
  const project = useCurrentProject();
  const [type, setType] = useState<BoqType | 'ALL'>(project?.boqType ?? 'FUR');
  const [group, setGroup] = useState('ALL');
  const [query, setQuery] = useState('');
  const [showObsolete, setShowObsolete] = useState(false);
  const [noSample, setNoSample] = useState(false);
  const setScreen = useStore((s) => s.setScreen);
  const [editing, setEditing] = useState<Product | null>(null);
  const [wizard, setWizard] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return library.products.filter((p) =>
      (type === 'ALL' || p.boqType === type)
      && (group === 'ALL' || p.group === group)
      && (showObsolete || p.status !== 'obsolete')
      && (!noSample || !p.symbolSamples?.length)
      && (!q || [p.code, p.item, p.group, p.drawingSymbol, ...p.typicalRooms].join(' ').toLowerCase().includes(q)));
  }, [library.products, type, group, query, showObsolete, noSample]);

  async function onImport(file: File) {
    setMessage(null);
    try {
      const raw = JSON.parse(await file.text());
      if (!isLibrary(raw)) throw new Error('This file does not look like a BOQ library (needs products, units and boqTypes).');
      const ok = await confirmDialog({ title: 'Import library', message: `Replace the library with ${raw.products.length} products from "${file.name}"? Products used in your projects are kept even if missing from the file.`, confirmLabel: 'Replace library' });
      if (!ok) return;
      replaceLibrary(raw);
      setMessage({ kind: 'ok', text: `Library imported: ${raw.products.length} products.` });
    } catch (e) {
      setMessage({ kind: 'error', text: `Could not import library: ${e instanceof Error ? e.message : String(e)}` });
    }
  }

  async function onExport() {
    setMessage(null);
    try {
      // Symbol samples and drawing tags are part of the library, so they travel with the export.
      const blob = new Blob([JSON.stringify(library, null, 2)], { type: 'application/json' });
      if (blob.size > EXPORT_WARN_BYTES) {
        const mb = (blob.size / 1024 / 1024).toFixed(1);
        const ok = await confirmDialog({ title: 'Large library file', message: `This library export is ${mb} MB, mostly symbol samples and reference images. Large files are slow to share and import. Export anyway?`, confirmLabel: 'Export' });
        if (!ok) return;
      }
      await saveFile(blob, 'boq-library.json');
    } catch (e) {
      setMessage({ kind: 'error', text: `Could not export: ${e instanceof Error ? e.message : String(e)}` });
    }
  }

  const live = editing ? library.products.find((p) => p.code === editing.code) ?? editing : null;

  return (
    <div className="p-6">
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <div>
          <label className="label" htmlFor="lib-type">BOQ type</label>
          <select id="lib-type" className="input w-44" value={type} onChange={(e) => { setType(e.target.value as BoqType | 'ALL'); setGroup('ALL'); }}>
            <option value="ALL">All types</option>
            {library.boqTypes.map((t) => <option key={t.code} value={t.code}>{t.name}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="lib-group">Group</label>
          <select id="lib-group" className="input w-48" value={group} onChange={(e) => setGroup(e.target.value)} disabled={type === 'ALL'}>
            <option value="ALL">All groups</option>
            {type !== 'ALL' && GROUPS[type].map((g) => <option key={g.letters} value={g.name}>{g.name}</option>)}
          </select>
        </div>
        <div className="min-w-56 flex-1">
          <label className="label" htmlFor="lib-search">Search</label>
          <input id="lib-search" className="input" placeholder="Code, item, room, symbol…" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <label className="flex items-center gap-1.5 pb-1.5 text-xs">
          <input type="checkbox" checked={showObsolete} onChange={(e) => setShowObsolete(e.target.checked)} /> Show obsolete
        </label>
        <label className="flex items-center gap-1.5 pb-1.5 text-xs">
          <input type="checkbox" checked={noSample} onChange={(e) => setNoSample(e.target.checked)} /> Products with no symbol sample
        </label>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-primary" onClick={() => setWizard(true)}>+ Add product</button>
          <button type="button" className="btn" onClick={() => void onExport()}>Export library JSON</button>
          <button type="button" className="btn" onClick={() => fileRef.current?.click()}>Import library JSON…</button>
          <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" aria-label="Import library JSON file"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) void onImport(f); e.target.value = ''; }} />
          <button type="button" className="btn-danger" onClick={async () => {
            if (await confirmDialog({ title: 'Reset library to seed', message: 'Reset the library to the original seed data? Your edits, approvals and new products will be lost (products used in a project are kept). Export the library first if you may need it.', confirmLabel: 'Reset library', danger: true })) {
              resetLibrary();
              setMessage({ kind: 'ok', text: 'Library reset to seed.' });
            }
          }}>Reset to seed</button>
        </div>
      </div>
      {message && <p role={message.kind === 'error' ? 'alert' : 'status'} className={`mb-3 text-sm ${message.kind === 'error' ? 'text-check' : 'text-green-700'}`}>{message.text}</p>}

      <p className="mb-2 flex flex-wrap gap-x-3 text-xs text-slate-500">
        <span>{rows.length} products. Click a code to view or edit.</span>
        <button type="button" className="text-navy underline" onClick={() => setScreen('drawingHelp')}>Preparing drawings for Drawing → BOQ</button>
      </p>
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="bg-navy text-left text-xs uppercase tracking-wide text-white">
            <th className="px-2 py-2">Code</th>
            <th className="px-2 py-2">Item</th>
            <th className="px-2 py-2">Basis</th>
            <th className="px-2 py-2">Status</th>
            <th className="px-2 py-2">Source</th>
            <th className="px-2 py-2">Typical rooms</th>
            <th className="px-2 py-2">Drawing symbol</th>
            <th className="px-2 py-2">Symbol samples</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.code} className="border-b border-slate-200 align-top hover:bg-slate-50">
              <td className="px-2 py-1.5"><button type="button" className="font-mono text-xs font-semibold text-navy hover:underline" onClick={() => setEditing(p)}>{p.code}</button></td>
              <td className="px-2 py-1.5">{p.item}{p.referenceImage && <span className="ml-1 text-xs text-slate-400" title="Has reference image">▣</span>}</td>
              <td className="px-2 py-1.5">{p.basis}</td>
              <td className="px-2 py-1.5"><span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${STATUS_STYLE[p.status] ?? ''}`}>{p.status}</span></td>
              <td className="px-2 py-1.5 text-xs text-slate-600">{p.source}</td>
              <td className="px-2 py-1.5 text-xs">{p.typicalRooms.join(', ')}</td>
              <td className="px-2 py-1.5 text-xs text-slate-600">{p.drawingSymbol}{p.drawingTags?.length ? <div className="text-slate-400">Tags: {p.drawingTags.join(', ')}</div> : null}</td>
              <td className="px-2 py-1.5">
                {p.symbolSamples?.length
                  ? <span className="flex items-center gap-1"><img src={p.symbolSamples[0].imagePng} alt="" className="h-8 max-w-14 border border-slate-200 object-contain" /><span className="text-xs text-slate-500">{p.symbolSamples.length}</span></span>
                  : <span className="text-xs text-slate-400">none</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {live && <ProductEditor key={live.code} product={live} onClose={() => setEditing(null)} />}
      {wizard && <NewProductWizard initialType={type === 'ALL' ? project?.boqType ?? 'FUR' : type} onClose={() => setWizard(false)} />}
    </div>
  );
}
