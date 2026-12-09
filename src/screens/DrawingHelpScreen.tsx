import { useState } from 'react';
import { useCurrentProject, useStore } from '../store/store';
import { useDrawingStore } from '../drawing/sessionStore';
import { eligibleProducts } from '../drawing/codes';
import { PREPARING_POINTS, PREPARING_TITLE } from '../drawing/helpText';
import { TYPE_CHOICES } from '../lib/boqTypes';
import { saveFile } from '../components/download';
import type { BoqType } from '../types';
import { codeListCsv } from '../drawing/codeList';

/** Codes like SE-04 and FUR-SE-04 shown as code. */
function withCode(text: string) {
  return text.split(/(\b(?:[A-Z]{3}-)?[A-Z]{2}-\d{2}\b)/).map((part, i) => (i % 2 ? <code key={i} className="rounded bg-slate-100 px-1 font-mono text-xs">{part}</code> : part));
}

export function DrawingHelpScreen() {
  const project = useCurrentProject();
  const library = useStore((s) => s.library);
  const setScreen = useStore((s) => s.setScreen);
  const drawingOpen = useDrawingStore((s) => s.activeId !== null || s.preset !== null);
  const [type, setType] = useState<BoqType>(project?.boqType ?? 'FUR');
  const list = eligibleProducts(library.products, type).sort((a, b) => a.code.localeCompare(b.code));

  return (
    <div className="max-w-5xl p-6">
      <div className="mb-4 flex flex-wrap gap-2">
        <button type="button" className="btn" onClick={() => setScreen('drawing')}>{drawingOpen ? '← Back to Drawing → BOQ' : 'Open Drawing → BOQ'}</button>
        <button type="button" className="btn" onClick={() => setScreen('library')}>Library</button>
      </div>
      <h2 className="mb-3 text-xl font-semibold text-navy">{PREPARING_TITLE}</h2>
      <ol className="mb-6 list-decimal space-y-2 pl-6 text-sm">
        {PREPARING_POINTS.map(([lead, rest], i) => <li key={i}><strong>{lead}</strong> {withCode(rest)}</li>)}
      </ol>

      <div className="mb-2 flex flex-wrap items-center gap-3">
        <h3 className="text-base font-semibold text-navy">Library code list</h3>
        <label className="flex items-center gap-1 text-sm">BOQ type
          <select className="input w-48" value={type} onChange={(e) => setType(e.target.value as BoqType)}>
            {TYPE_CHOICES.map((c) => <option key={c.code} value={c.code}>{c.code} · {c.name}</option>)}
          </select>
        </label>
        <button type="button" className="btn-primary ml-auto" onClick={() => void saveFile(new Blob([codeListCsv(list)], { type: 'text/csv' }), `code-list-${type}.csv`)}>Download code list (CSV)</button>
      </div>
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="bg-navy text-left text-white">
            <th className="px-2 py-1.5">Code</th><th className="px-2 py-1.5">Item</th><th className="px-2 py-1.5">Drawing symbol</th><th className="px-2 py-1.5">Symbol sample</th>
          </tr>
        </thead>
        <tbody>
          {list.length === 0 && <tr><td colSpan={4} className="px-2 py-4 text-center text-slate-500">No products of this type yet.</td></tr>}
          {list.map((p) => (
            <tr key={p.code} className="border-b border-slate-200">
              <td className="px-2 py-1 font-mono text-xs text-navy">{p.code}</td>
              <td className="px-2 py-1">{p.item}{p.drawingTags?.length ? <div className="text-xs text-slate-500">Tags: {p.drawingTags.join(', ')}</div> : null}</td>
              <td className="px-2 py-1 text-slate-600">{p.drawingSymbol}</td>
              <td className="px-2 py-1">{p.symbolSamples?.[0] ? <img src={p.symbolSamples[0].imagePng} alt={`Symbol sample for ${p.code}`} className="max-h-12 max-w-24 border border-slate-200" /> : <span className="text-xs text-slate-400">none</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
