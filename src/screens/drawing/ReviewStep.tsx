import { useState } from 'react';
import { useStore } from '../../store/store';
import { unitLabel } from '../../lib/units';
import { NewProductWizard } from '../../components/NewProductWizard';
import { ProductSearch } from '../../components/ProductSearch';
import { eligibleProducts } from '../../drawing/codes';
import { assignCode, notInLibrary, reviewRows, shown, unitSystemOf, warnings } from '../../drawing/workflow';
import type { DrawingSession } from '../../drawing/types';
import { PlanThumb } from './PlanView';
import { StepLayout, type StepProps } from './common';

export function ReviewStep({ session, update, boqType, products, goTo }: StepProps) {
  const library = useStore((s) => s.library);
  const projects = useStore((s) => s.projects);
  const [wizardFor, setWizardFor] = useState<string | null>(null);
  const [assigning, setAssigning] = useState<string | null>(null);
  if (!boqType) return null;

  const rows = reviewRows(session.detections, session.rooms, products, boqType, session.threshold);
  const warn = warnings(session.detections, session.rooms, products, boqType, session.threshold);
  const nil = notInLibrary(session.detections.filter((d) => shown(d, session.threshold)));
  const ignored = session.detections.filter((d) => d.status === 'unmatched' && d.ignored);
  const units = unitSystemOf(session, projects);
  const codes = eligibleProducts(library.products, boqType);
  const edit = (ids: string[], fn: (d: DrawingSession['detections'][number]) => void) =>
    update((s) => { for (const d of s.detections) if (ids.includes(d.id)) fn(d); });

  return (
    <StepLayout step={4}>
      <div className="flex min-h-0 flex-1 gap-3">
        <div className="min-h-0 min-w-0 flex-1 overflow-auto">
          {(warn.unreviewed > 0 || warn.emptyRooms.length > 0 || warn.unassigned > 0) && (
            <ul className="mb-3 space-y-1 rounded border border-amber-300 bg-measure-bg px-3 py-2 text-sm text-measure" aria-label="Warnings">
              {warn.unreviewed > 0 && (
                <li>⚠ {warn.unreviewed} match{warn.unreviewed === 1 ? '' : 'es'} still to check (amber). They are not counted until accepted.{' '}
                  <button type="button" className="underline" onClick={() => goTo(3)}>Go to Symbols</button></li>
              )}
              {warn.emptyRooms.length > 0 && <li>⚠ No items in: {warn.emptyRooms.join(', ')}.</li>}
              {warn.unassigned > 0 && <li>⚠ {warn.unassigned} symbol{warn.unassigned === 1 ? ' has' : 's have'} no room and will go to UNASSIGNED.</li>}
            </ul>
          )}
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="bg-navy text-left text-xs uppercase tracking-wide text-white">
                <th className="px-2 py-1.5">Room</th><th className="px-2 py-1.5">Code</th><th className="px-2 py-1.5">Item</th>
                <th className="px-2 py-1.5 text-right">Count</th><th className="px-2 py-1.5">Unit</th><th className="px-2 py-1.5">Status mix</th>
                <th className="px-2 py-1.5">Check note</th><th className="px-2 py-1.5"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={8} className="px-2 py-6 text-center text-slate-500">No accepted symbols yet. Nothing will be written to the BOQ.</td></tr>}
              {rows.map((r) => {
                const noteKey = `${r.room}|${r.code}`;
                const note = session.rowNotes?.[noteKey] ?? r.check;
                return (
                  <tr key={r.key} className="border-b border-slate-200 align-top">
                    <td className="px-2 py-1">
                      <select className="input min-w-36 py-0.5" value={r.roomId ?? ''} aria-label={`Room for ${r.code} in ${r.room}`}
                        onChange={(e) => edit(r.ids, (d) => { d.roomId = e.target.value || null; d.roomManual = true; })}>
                        {session.rooms.filter((x) => x.confirmed).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                        <option value="">UNASSIGNED</option>
                      </select>
                    </td>
                    <td className="px-2 py-1">
                      <select className="input min-w-28 py-0.5 font-mono text-xs" value={r.code} aria-label={`Code for ${r.code} in ${r.room}`}
                        onChange={(e) => edit(r.ids, (d) => { d.code = e.target.value; })}>
                        {codes.map((p) => <option key={p.code} value={p.code} title={p.item}>{p.code}</option>)}
                      </select>
                    </td>
                    <td className="px-2 py-1">{r.product.item}{r.product.status === 'draft' && <span className="ml-1 text-xs text-measure">draft</span>}</td>
                    <td className="px-2 py-1 text-right tabular-nums">{r.nos}</td>
                    <td className="px-2 py-1">{unitLabel(library.units, r.product.basis, units)}</td>
                    <td className="px-2 py-1 text-xs">{r.mix}</td>
                    <td className="px-2 py-1">
                      <textarea rows={2} className="input min-w-52 py-0.5 text-xs text-check" value={note} aria-label={`Check note for ${r.code} in ${r.room}`}
                        onChange={(e) => update((s) => { s.rowNotes = { ...(s.rowNotes ?? {}), [noteKey]: e.target.value }; })} />
                    </td>
                    <td className="px-2 py-1">
                      <button type="button" className="btn-danger btn-sm" aria-label={`Remove ${r.code} from ${r.room}`} onClick={() => edit(r.ids, (d) => { d.accepted = false; d.rejected = true; })}>✕</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-slate-500">Count is the number of accepted symbols; it becomes the Qty of counted items. Quantities for Area and Length items are measured later, in the BOQ.</p>
        </div>

        <section className="w-80 shrink-0 overflow-auto rounded border border-red-200 p-2" aria-label="Not in library">
          <h3 className="mb-1 font-semibold text-check">Not in library ({nil.length})</h3>
          <p className="mb-2 text-xs text-slate-500">These will not appear in the BOQ until you assign a library code or add the product to the library.</p>
          <ul className="space-y-2">
            {nil.map((d) => (
              <li key={d.id} className="rounded border border-slate-200 p-1.5 text-sm">
                <div className="flex gap-2">
                  <PlanThumb sessionId={session.id} page={session.page} bbox={d.bbox} />
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">{d.label ?? 'Symbol'}</div>
                    <div className="mt-1 flex flex-wrap gap-1">
                      <button type="button" className="btn btn-sm" onClick={() => setAssigning(assigning === d.id ? null : d.id)}>Assign code</button>
                      <button type="button" className="btn btn-sm" onClick={() => setWizardFor(d.id)}>New product…</button>
                      <button type="button" className="btn btn-sm" onClick={() => edit([d.id], (x) => { x.ignored = true; })}>Ignore</button>
                    </div>
                  </div>
                </div>
                {assigning === d.id && (
                  <div className="mt-1">
                    <ProductSearch products={library.products} boqType={boqType} label="library code" autoFocus inline
                      onPick={(p) => { edit([d.id], (x) => assignCode(x, p.code)); setAssigning(null); }} />
                  </div>
                )}
              </li>
            ))}
          </ul>
          {ignored.length > 0 && (
            <details className="mt-2 text-xs">
              <summary className="cursor-pointer text-slate-500">Ignored ({ignored.length})</summary>
              <ul className="mt-1 space-y-1">
                {ignored.map((d) => (
                  <li key={d.id} className="flex items-center gap-2">{d.label ?? 'Symbol'}
                    <button type="button" className="btn btn-sm" onClick={() => edit([d.id], (x) => { x.ignored = false; })}>Undo</button></li>
                ))}
              </ul>
            </details>
          )}
        </section>
      </div>

      {wizardFor && (
        <NewProductWizard initialType={boqType} lockType onClose={() => setWizardFor(null)}
          onSaved={(code) => { edit([wizardFor], (x) => assignCode(x, code)); }} />
      )}
    </StepLayout>
  );
}
