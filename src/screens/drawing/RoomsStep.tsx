import { useState } from 'react';
import { newId } from '../../lib/ids';
import { promptDialog } from '../../components/dialogStore';
import { Modal } from '../../components/ui';
import { ProductSearch } from '../../components/ProductSearch';
import { useStore } from '../../store/store';
import { markFurniture, mergeRooms } from '../../drawing/workflow';
import { tagKey } from '../../drawing/codes';
import { findLabel } from '../../drawing/detect';
import { getPageData } from '../../drawing/runtime';
import type { RoomLabel } from '../../drawing/types';
import type { BoqType, Product } from '../../types';
import { PlanView } from './PlanView';
import { StepLayout, type StepProps } from './common';

export function RoomsStep({ session, update, boqType }: StepProps) {
  const rooms = session.rooms;
  const upsertProduct = useStore((s) => s.upsertProduct);
  const [furniture, setFurniture] = useState<RoomLabel | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  /** A furniture label taken for a room: count it as `product` (saved as a drawing tag), or as not in the library. */
  async function asFurniture(r: RoomLabel, product: Product | null) {
    setFurniture(null);
    const data = await getPageData(session.id, session.page);
    const boxes = findLabel(data.items, r.name, session.crop);
    if (product && !(product.drawingTags ?? []).some((t) => tagKey(t) === tagKey(r.name))) {
      upsertProduct({ ...product, drawingTags: [...(product.drawingTags ?? []), r.name] });
    }
    update((s) => markFurniture(s, r, boxes, product?.code ?? null));
    const n = Math.max(1, boxes.length);
    setMessage(product
      ? `"${r.name}" is now a drawing tag of ${product.code}: ${n} found on this plan. Later drawings with this label are counted by themselves.`
      : `"${r.name}" (${n} on this plan) is listed under Not in library on the Review step.`);
  }

  async function addAt(x: number, y: number) {
    const name = await promptDialog({ title: 'Add a room', label: 'Room name', confirmLabel: 'Add room' });
    if (!name?.trim()) return;
    update((s) => { s.rooms.push({ id: newId(), name: name.trim().toUpperCase(), x, y, confirmed: true, source: 'manual' }); });
  }

  return (
    <StepLayout step={2}>
      <div className="flex min-h-0 flex-1 gap-3">
        <div className="min-h-0 min-w-0 flex-1 rounded border border-slate-200">
          <PlanView sessionId={session.id} page={session.page} mode="click" label="Click on the plan to add a missing room"
            onClick={(x, y) => void addAt(x, y)}
            overlay={(c) => rooms.map((r) => {
              const [px, py] = c.point(r.x, r.y);
              const colour = r.confirmed ? '#1f3864' : '#94a3b8';
              return (
                <g key={r.id}>
                  <circle cx={px} cy={py} r={6 * c.unit} fill={colour} />
                  <text x={px + 9 * c.unit} y={py + 4 * c.unit} fontSize={13 * c.unit} fill={colour} fontWeight={700}
                    stroke="#fff" strokeWidth={3 * c.unit} paintOrder="stroke">{r.name}</text>
                </g>
              );
            })}
          />
        </div>
        <div className="w-96 shrink-0 overflow-auto">
          <h3 className="mb-1 text-sm font-semibold text-navy">Room names ({rooms.filter((r) => r.confirmed).length} of {rooms.length} ticked)</h3>
          <p className="mb-2 text-xs text-slate-500">A furniture name taken for a room (KING SIZE BED, SIDE TABLE)? Click Furniture… and pick its library product, so it is counted instead.</p>
          {message && <p role="status" className="mb-2 rounded bg-band/60 px-2 py-1 text-xs text-navy">{message}</p>}
          {rooms.length === 0 && <p className="text-sm text-slate-500">No room names were found. Click on the plan to add each room.</p>}
          <ul className="space-y-1">
            {rooms.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-1.5 rounded border border-slate-200 px-2 py-1">
                <input type="checkbox" checked={r.confirmed} aria-label={`${r.name} is a room`}
                  onChange={(e) => update((s) => { const x = s.rooms.find((y) => y.id === r.id); if (x) x.confirmed = e.target.checked; })} />
                <input className="input min-w-0 flex-1 py-0.5" value={r.name} aria-label={`Name of ${r.name}`}
                  onChange={(e) => update((s) => { const x = s.rooms.find((y) => y.id === r.id); if (x) x.name = e.target.value.toUpperCase(); })} />
                {boqType && (
                  <button type="button" className="btn btn-sm" aria-label={`${r.name} is furniture`} title="This label names furniture, not a room"
                    onClick={() => setFurniture(r)}>Furniture…</button>
                )}
                <select className="input w-24 py-0.5 text-xs" value="" aria-label={`Merge ${r.name} into another room`}
                  onChange={(e) => { const keep = e.target.value; if (keep) update((s) => mergeRooms(s, keep, [r.id])); }}>
                  <option value="">Merge…</option>
                  {rooms.filter((o) => o.id !== r.id).map((o) => <option key={o.id} value={o.id}>into {o.name}</option>)}
                </select>
                {r.source === 'manual' && (
                  <button type="button" className="btn-danger btn-sm" aria-label={`Remove ${r.name}`} onClick={() => update((s) => { s.rooms = s.rooms.filter((x) => x.id !== r.id); })}>✕</button>
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>
      {furniture && boqType && (
        <FurnitureDialog label={furniture.name} boqType={boqType} onClose={() => setFurniture(null)}
          onPick={(p) => void asFurniture(furniture, p)} onNotInLibrary={() => void asFurniture(furniture, null)} />
      )}
    </StepLayout>
  );
}

function FurnitureDialog({ label, boqType, onClose, onPick, onNotInLibrary }: {
  label: string; boqType: BoqType; onClose: () => void; onPick: (p: Product) => void; onNotInLibrary: () => void;
}) {
  const products = useStore((s) => s.library.products);
  return (
    <Modal title={`"${label}" is furniture`} onClose={onClose}>
      <div className="space-y-3">
        <p className="text-sm text-slate-600">
          Choose the library product this label stands for. Only {boqType} products can be chosen. The label is saved as a
          drawing tag on that product, so every "{label}" on this plan is counted, and later drawings are counted by themselves.
        </p>
        <ProductSearch products={products} boqType={boqType} label="library code for this label" autoFocus inline onPick={onPick} />
        <div className="flex justify-between gap-2 border-t border-slate-200 pt-3">
          <button type="button" className="btn btn-sm" onClick={onNotInLibrary}>It is not in the library</button>
          <button type="button" className="btn btn-sm" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </Modal>
  );
}
