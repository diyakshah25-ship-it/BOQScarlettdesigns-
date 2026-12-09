import { Fragment, useEffect, useId, useState } from 'react';
import { canRedo, canUndo, useStore } from '../store/store';
import { useProducts } from '../store/hooks';
import { formatAmountCell, formatInr } from '../lib/currency';
import { stageLabel } from '../lib/format';
import { MEASURE, floorTotal, isToMeasure, lineAmount, lineQty, roomTotal } from '../lib/quantities';
import { unitLabel } from '../lib/units';
import { lineUnfilled } from '../lib/stats';
import { cloneRoom, moveItem, newFloor, newLine, newRoom } from '../lib/projectOps';
import { DescriptionEditor } from '../components/DescriptionEditor';
import { ProductSearch } from '../components/ProductSearch';
import { NumberInput } from '../components/ui';
import { PrintBoq } from '../components/PrintBoq';
import { ExportButton } from '../components/ExportButton';
import { confirmDialog, infoDialog, promptDialog } from '../components/dialogStore';
import type { Line, Product, Project, Room, Stage } from '../types';
import { useDrawingStore } from '../drawing/sessionStore';
import { PlanViewerDialog } from './drawing/PlanViewerDialog';

type Filter = 'all' | 'notes' | 'measure' | 'unfilled' | 'draft';

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All lines' },
  { id: 'notes', label: 'Lines with check notes' },
  { id: 'measure', label: 'Lines to measure' },
  { id: 'unfilled', label: 'Lines with unfilled fields' },
  { id: 'draft', label: 'Draft products' },
];

export function BoqScreen({ project }: { project: Project }) {
  const update = useStore((s) => s.updateProject);
  const undo = useStore((s) => s.undo);
  const redo = useStore((s) => s.redo);
  const undoable = useStore(canUndo);
  const redoable = useStore(canRedo);
  const library = useStore((s) => s.library);
  const products = useProducts();
  const requestedFloor = useStore((s) => s.boqFloorId);
  const [floorId, setFloorId] = useState<string | undefined>(
    project.floors.some((f) => f.id === requestedFloor) ? requestedFloor ?? undefined : project.floors[0]?.id);
  // A floor asked for from elsewhere (Drawing → BOQ opens the floor it filled): switch to it once, then forget it.
  const [seenRequest, setSeenRequest] = useState(requestedFloor);
  if (requestedFloor !== seenRequest) {
    setSeenRequest(requestedFloor);
    if (requestedFloor && project.floors.some((f) => f.id === requestedFloor)) setFloorId(requestedFloor);
  }
  useEffect(() => {
    if (requestedFloor) useStore.setState({ boqFloorId: null });
  }, [requestedFloor]);
  const [filter, setFilter] = useState<Filter>('all');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [dragRoom, setDragRoom] = useState<number | null>(null);

  const floor = project.floors.find((f) => f.id === floorId) ?? project.floors[0];
  const set = (mutate: (p: Project) => void, key?: string) => update(project.id, mutate, key);
  const detailed = project.stage === 'Detailed';

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [contenteditable]')) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
      else if (mod && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) { e.preventDefault(); redo(); }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  const basisOf = (line: Line) => products.get(line.code)?.basis ?? 'Count';
  const matches = (line: Line): boolean => {
    switch (filter) {
      case 'notes': return line.check.trim() !== '';
      case 'measure': return isToMeasure(line, basisOf(line));
      case 'unfilled': return lineUnfilled(project, products, line) > 0;
      case 'draft': return products.get(line.code)?.status === 'draft';
      default: return true;
    }
  };

  function withFloor(mutate: (rooms: Room[], p: Project) => void, key?: string) {
    if (!floor) return;
    set((p) => {
      const f = p.floors.find((x) => x.id === floor.id);
      if (f) mutate(f.rooms, p);
    }, key);
  }

  function withRoom(roomId: string, mutate: (r: Room) => void, key?: string) {
    withFloor((rooms) => { const r = rooms.find((x) => x.id === roomId); if (r) mutate(r); }, key);
  }

  function withLine(roomId: string, lineId: string, mutate: (l: Line) => void, key?: string) {
    withRoom(roomId, (r) => { const l = r.lines.find((x) => x.id === lineId); if (l) mutate(l); }, key);
  }

  const colCount = 10;
  const serialStarts: number[] = [];
  floor?.rooms.reduce((n, r) => { serialStarts.push(n); return n + r.lines.length; }, 0);

  return (
    <div>
      <div className="no-print sticky top-0 z-10 border-b border-slate-200 bg-white px-6 py-2">
        <div className="flex flex-wrap items-center gap-3">
          <div role="group" aria-label="Stage" className="inline-flex overflow-hidden rounded border border-navy">
            {(['Tentative', 'Detailed'] as Stage[]).map((s) => (
              <button key={s} type="button" aria-pressed={project.stage === s}
                className={`px-3 py-1 text-sm ${project.stage === s ? 'bg-navy text-white' : 'bg-white text-navy hover:bg-band/50'}`}
                onClick={() => set((p) => { p.stage = s; })}>{stageLabel(s)}</button>
            ))}
          </div>
          <label className="flex items-center gap-1 text-xs text-slate-600">
            Show
            <select className="input w-auto" value={filter} onChange={(e) => setFilter(e.target.value as Filter)}>
              {FILTERS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
            </select>
          </label>
          <button type="button" className="btn btn-sm" disabled={!undoable} onClick={undo} title="Undo (Ctrl+Z)">↶ Undo</button>
          <button type="button" className="btn btn-sm" disabled={!redoable} onClick={redo} title="Redo (Ctrl+Shift+Z)">↷ Redo</button>
          <div className="ml-auto flex gap-2">
            <button type="button" className="btn btn-sm" onClick={() => {
              useDrawingStore.getState().begin({ kind: 'existing', projectId: project.id, floorId: floor?.id ?? project.floors[0]?.id ?? '' });
              useStore.getState().setScreen('drawing');
            }}>Add from drawing (PDF)</button>
            <button type="button" className="btn btn-sm" onClick={() => printBoq()}>Print / Save as PDF</button>
            <ExportButton project={project} />
          </div>
        </div>

        <div role="tablist" aria-label="Floors" className="mt-2 flex flex-wrap items-end gap-1">
          {project.floors.map((f, i) => (
            <div key={f.id} className="flex items-center">
              <button type="button" role="tab" aria-selected={f.id === floor?.id}
                className={`rounded-t border border-b-0 px-3 py-1.5 text-sm ${f.id === floor?.id ? 'border-navy bg-navy font-semibold text-white' : 'border-slate-300 bg-slate-50 hover:bg-band/50'}`}
                onClick={() => setFloorId(f.id)}>{f.name}</button>
              {f.id === floor?.id && (
                <span className="ml-1 flex gap-0.5">
                  <button type="button" className="btn btn-sm" aria-label={`Move ${f.name} left`} disabled={i === 0} onClick={() => set((p) => moveItem(p.floors, i, i - 1))}>←</button>
                  <button type="button" className="btn btn-sm" aria-label={`Move ${f.name} right`} disabled={i === project.floors.length - 1} onClick={() => set((p) => moveItem(p.floors, i, i + 1))}>→</button>
                  <button type="button" className="btn btn-sm" onClick={async () => {
                    const name = await promptDialog({ title: 'Rename floor', label: 'Floor name', initial: f.name });
                    if (name?.trim()) set((p) => { const x = p.floors.find((y) => y.id === f.id); if (x) x.name = name.trim(); });
                  }}>Rename</button>
                  <button type="button" className="btn-danger btn-sm" onClick={async () => {
                    const n = f.rooms.reduce((s, r) => s + r.lines.length, 0);
                    const ok = await confirmDialog({ title: 'Delete floor', message: `Delete floor "${f.name}" with ${f.rooms.length} rooms and ${n} lines? You can undo this.`, confirmLabel: 'Delete floor', danger: true });
                    if (ok) {
                      set((p) => { p.floors = p.floors.filter((y) => y.id !== f.id); });
                      setFloorId(project.floors[i === 0 ? 1 : i - 1]?.id);
                    }
                  }}>Delete</button>
                </span>
              )}
            </div>
          ))}
          <button type="button" className="btn btn-sm ml-2" onClick={async () => {
            const name = await promptDialog({ title: 'Add floor', label: 'Floor name', initial: project.floors.length ? 'First Floor' : 'Ground Floor', confirmLabel: 'Add floor' });
            if (!name?.trim()) return;
            const nf = newFloor(name.trim());
            set((p) => { p.floors.push(nf); });
            setFloorId(nf.id);
          }}>+ Floor</button>
        </div>
      </div>

      <div className="no-print px-6 py-4">
        {!floor ? (
          <p className="text-slate-600">This project has no floors yet. Add one with <strong>+ Floor</strong> above.</p>
        ) : (
          <table className="w-full min-w-[1000px] table-fixed border-collapse text-sm">
            <thead>
              <tr className="bg-navy text-left text-xs uppercase tracking-wide text-white">
                <th className="w-12 px-2 py-2">Sr. No.</th>
                <th className="w-24 px-2 py-2">Code</th>
                <th className="px-2 py-2">Item</th>
                <th className="w-16 px-2 py-2">Nos</th>
                <th className="w-14 px-2 py-2">Unit</th>
                <th className="w-24 px-2 py-2">Qty</th>
                <th className="w-24 px-2 py-2">Rate (₹)</th>
                <th className="w-32 px-2 py-2 text-right">Amount (₹)</th>
                <th className="w-44 px-2 py-2">Check</th>
                <th className="w-24 px-2 py-2"><span className="sr-only">Line actions</span></th>
              </tr>
            </thead>
            {floor.rooms.map((room, ri) => {
              const visible = room.lines.filter(matches);
              const startSerial = serialStarts[ri];
              if (filter !== 'all' && visible.length === 0 && !(filter === 'notes' && room.check.trim())) return null;
              const isCollapsed = collapsed.has(room.id);
              return (
                <tbody key={room.id}
                  onDragOver={(e) => { if (dragRoom !== null) e.preventDefault(); }}
                  onDrop={() => { if (dragRoom !== null) withFloor((rooms) => moveItem(rooms, dragRoom, ri)); setDragRoom(null); }}>
                  <tr className="bg-band">
                    <td colSpan={colCount} className="px-2 py-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span draggable onDragStart={() => setDragRoom(ri)} onDragEnd={() => setDragRoom(null)}
                          className="cursor-grab select-none px-1 text-slate-500" title="Drag to reorder rooms" aria-hidden>⋮⋮</span>
                        <button type="button" aria-expanded={!isCollapsed} className="font-bold text-navy"
                          onClick={() => setCollapsed((s) => { const n = new Set(s); if (n.has(room.id)) n.delete(room.id); else n.add(room.id); return n; })}>
                          {isCollapsed ? '▸' : '▾'} {room.name}
                        </button>
                        <span className="text-xs text-slate-600">{room.lines.length} line{room.lines.length === 1 ? '' : 's'}</span>
                        <span className="ml-auto font-semibold tabular-nums text-navy">{formatInr(roomTotal(room, products))}</span>
                        <span className="flex gap-0.5">
                          <button type="button" className="btn btn-sm" aria-label={`Move ${room.name} up`} disabled={ri === 0} onClick={() => withFloor((rs) => moveItem(rs, ri, ri - 1))}>↑</button>
                          <button type="button" className="btn btn-sm" aria-label={`Move ${room.name} down`} disabled={ri === floor.rooms.length - 1} onClick={() => withFloor((rs) => moveItem(rs, ri, ri + 1))}>↓</button>
                          <button type="button" className="btn btn-sm" onClick={async () => {
                            const name = await promptDialog({ title: 'Rename room', label: 'Room name', initial: room.name });
                            if (name?.trim()) withRoom(room.id, (r) => { r.name = name.trim().toUpperCase(); });
                          }}>Rename</button>
                          <button type="button" className="btn btn-sm" onClick={() => withFloor((rs) => { rs.splice(ri + 1, 0, cloneRoom(room)); })}>Duplicate</button>
                          <button type="button" className="btn btn-sm" onClick={async () => {
                            const note = await promptDialog({ title: `Check note for ${room.name}`, label: 'Check note (leave empty to clear)', initial: room.check, multiline: true });
                            if (note !== null) withRoom(room.id, (r) => { r.check = note.trim(); });
                          }}>Note</button>
                          <button type="button" className="btn-danger btn-sm" onClick={async () => {
                            const ok = await confirmDialog({ title: 'Delete room', message: `Delete room "${room.name}" and its ${room.lines.length} lines? You can undo this.`, confirmLabel: 'Delete room', danger: true });
                            if (ok) withFloor((rs) => { const k = rs.findIndex((x) => x.id === room.id); if (k >= 0) rs.splice(k, 1); });
                          }}>Delete</button>
                        </span>
                      </div>
                      {room.check && (
                        <div className="mt-1 flex items-start gap-2 text-sm text-check">
                          <span>⚠ {room.check}</span>
                          <button type="button" className="btn-danger btn-sm" onClick={() => withRoom(room.id, (r) => { r.check = ''; })}>Resolve</button>
                        </div>
                      )}
                    </td>
                  </tr>
                  {!isCollapsed && room.lines.map((line, li) => {
                    if (!matches(line)) return null;
                    return (
                      <LineRows key={line.id} serial={startSerial + li + 1} line={line} product={products.get(line.code)} project={project}
                        unit={unitLabel(library.units, basisOf(line), project.unitSystem)} detailed={detailed} colCount={colCount}
                        isFirst={li === 0} isLast={li === room.lines.length - 1}
                        onChange={(m, key) => withLine(room.id, line.id, m, key)}
                        onMove={(d) => withRoom(room.id, (r) => moveItem(r.lines, li, li + d))}
                        onDelete={() => withRoom(room.id, (r) => { r.lines.splice(li, 1); })} />
                    );
                  })}
                  {!isCollapsed && (
                    <tr>
                      <td />
                      <td colSpan={colCount - 1} className="py-1.5 pr-2">
                        <div className="max-w-xl">
                          <ProductSearch products={library.products} boqType={project.boqType}
                            label={`Add line to ${room.name}: search code, item, group or room`}
                            onPick={(prod: Product) => withRoom(room.id, (r) => { r.lines.push(newLine(prod)); })} />
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              );
            })}
            <tbody>
              <tr>
                <td colSpan={colCount} className="py-3">
                  {floor.rooms.length === 0 && (
                    <p className="mb-2 text-slate-600">No rooms on {floor.name} yet. Add the first room (for example LIVING ROOM or BEDROOM 1), then pick products into it.</p>
                  )}
                  <AddRoom onAdd={(name) => withFloor((rs) => { rs.push(newRoom(name)); })} />
                </td>
              </tr>
              <tr className="bg-navy font-bold text-white">
                <td colSpan={7} className="px-2 py-2">TOTAL {floor.name.toUpperCase()}</td>
                <td className="px-2 py-2 text-right tabular-nums">{formatInr(floorTotal(floor, products))}</td>
                <td colSpan={2} />
              </tr>
            </tbody>
          </table>
        )}
      </div>

      <PrintBoq project={project} />
    </div>
  );
}

function LineRows({ serial, line, product, project, unit, detailed, colCount, isFirst, isLast, onChange, onMove, onDelete }: {
  serial: number;
  line: Line;
  product: Product | undefined;
  project: Project;
  unit: string;
  detailed: boolean;
  colCount: number;
  isFirst: boolean;
  isLast: boolean;
  onChange: (mutate: (l: Line) => void, key?: string) => void;
  onMove: (delta: number) => void;
  onDelete: () => void;
}) {
  const basis = product?.basis ?? 'Count';
  const qty = lineQty(line, basis);
  const amount = lineAmount(line, basis);
  const k = `line:${line.id}`;
  const label = line.label || product?.item || line.code;
  const [planOpen, setPlanOpen] = useState(false);

  return (
    <Fragment>
      {planOpen && <PlanViewerDialog line={line} onClose={() => setPlanOpen(false)} />}
      <tr className={`border-b border-slate-200 align-top hover:bg-slate-50 ${detailed ? 'border-b-0' : ''}`}>
        <td className="px-2 py-1.5 text-slate-500 tabular-nums">{serial}</td>
        <td className="px-2 py-1.5 font-mono text-xs">
          <span className={line.code === 'UNMAPPED' ? 'font-bold text-check' : 'text-navy'}>{line.code}</span>
          {product?.status === 'draft' && <div><span className="mt-0.5 inline-block whitespace-nowrap rounded bg-amber-100 px-1 font-sans text-[10px] font-semibold text-amber-800">Draft wording</span></div>}
          {product?.status === 'obsolete' && <div><span className="mt-0.5 inline-block rounded bg-slate-200 px-1 text-[10px] font-semibold text-slate-700">Obsolete</span></div>}
          {line.code !== 'UNMAPPED' && !product && <div className="text-[10px] text-check">Not in library</div>}
          {line.detectionIds?.length ? (
            <div><button type="button" className="mt-0.5 whitespace-nowrap font-sans text-[10px] text-navy underline" title={line.detectionSummary}
              aria-label={`Show line ${serial} on the drawing`} onClick={() => setPlanOpen(true)}>On drawing</button></div>
          ) : null}
        </td>
        <td className="px-2 py-1">
          <input aria-label={`Item name, line ${serial}`} className="input" value={line.label} placeholder={product?.item}
            onChange={(e) => onChange((l) => { l.label = e.target.value; }, `${k}:label`)} />
        </td>
        <td className="px-2 py-1">
          <NumberInput aria-label={`Nos, line ${serial}`} min={0} value={line.nos} onChange={(v) => onChange((l) => { l.nos = v; }, `${k}:nos`)} />
        </td>
        <td className="px-2 py-1.5 text-slate-600">{unit}</td>
        <td className="px-2 py-1">
          {basis === 'Count' ? (
            <span className="block px-2 py-1 tabular-nums">{line.nos ?? '–'}</span>
          ) : (
            <NumberInput aria-label={`Measured quantity, line ${serial}`} min={0} placeholder={MEASURE}
              className={`input ${qty === MEASURE ? 'border-amber-400 bg-measure-bg font-semibold placeholder:text-xs placeholder:text-measure' : ''}`}
              value={line.measuredQty} onChange={(v) => onChange((l) => { l.measuredQty = v; }, `${k}:mq`)} />
          )}
        </td>
        <td className="px-2 py-1">
          <NumberInput aria-label={`Rate, line ${serial}`} min={0} value={line.rate} onChange={(v) => onChange((l) => { l.rate = v; }, `${k}:rate`)} />
        </td>
        <td className="px-2 py-1.5 text-right tabular-nums">{formatAmountCell(amount)}</td>
        <td className="px-2 py-1.5">
          {line.check ? (
            <div className="flex items-start gap-1 text-check">
              <span className="flex-1">{line.check}</span>
              <button type="button" className="btn-danger btn-sm" aria-label={`Resolve check note on line ${serial}`} onClick={() => onChange((l) => { l.check = ''; })}>Resolve</button>
            </div>
          ) : (
            <button type="button" className="text-xs text-slate-500 hover:text-check" onClick={async () => {
              const note = await promptDialog({ title: `Check note for ${label}`, label: 'Check note', multiline: true, confirmLabel: 'Add note' });
              if (note?.trim()) onChange((l) => { l.check = note.trim(); });
            }}>+ note</button>
          )}
        </td>
        <td className="px-2 py-1">
          <div className="flex justify-end gap-0.5">
            <button type="button" className="btn btn-sm" aria-label={`Move line ${serial} up`} disabled={isFirst} onClick={() => onMove(-1)}>↑</button>
            <button type="button" className="btn btn-sm" aria-label={`Move line ${serial} down`} disabled={isLast} onClick={() => onMove(1)}>↓</button>
            <button type="button" className="btn-danger btn-sm" aria-label={`Delete line ${serial}`} onClick={() => onDelete()}>✕</button>
          </div>
        </td>
      </tr>
      {detailed && (
        <tr className="border-b border-slate-200 bg-slate-50/60">
          <td />
          <td colSpan={colCount - 1} className="px-2 pb-3 pt-1">
            {product ? (
              <div className="flex gap-4">
                <div className="min-w-0 flex-1">
                  <div className="mb-2 flex gap-3">
                    <label className="flex-1 text-xs text-slate-600">Size
                      <input className="input mt-0.5" value={line.size} placeholder="e.g. 900 mm x 850 mm"
                        onChange={(e) => onChange((l) => { l.size = e.target.value; }, `${k}:size`)} />
                    </label>
                    <label className="flex-1 text-xs text-slate-600">Variant
                      <input className="input mt-0.5" value={line.variant} placeholder={product.varMeaning || 'No variant for this product'}
                        onChange={(e) => onChange((l) => { l.variant = e.target.value; }, `${k}:variant`)} />
                    </label>
                  </div>
                  <DescriptionEditor product={product} project={project} line={line} onChange={onChange} coalesce={k} />
                </div>
                <div className="w-28 shrink-0">
                  {product.referenceImage
                    ? <img src={product.referenceImage} alt={`Reference for ${product.item}`} className="max-h-28 w-full rounded border border-slate-200 object-contain" />
                    : <div className="flex h-20 items-center justify-center rounded border border-dashed border-slate-300 text-center text-[10px] text-slate-400">No reference image</div>}
                </div>
              </div>
            ) : (
              <div className="space-y-1">
                <p className="text-xs text-check">This line has no library product, so no description template. Write the description here, or replace the line with a library product.</p>
                <textarea aria-label={`Description, line ${serial}`} className="input min-h-16" value={line.descriptionOverride ?? ''}
                  onChange={(e) => onChange((l) => { l.descriptionOverride = e.target.value; }, `${k}:override`)} />
              </div>
            )}
          </td>
        </tr>
      )}
    </Fragment>
  );
}

function AddRoom({ onAdd }: { onAdd: (name: string) => void }) {
  const [name, setName] = useState('');
  const id = useId();
  return (
    <form className="flex max-w-md items-end gap-2" onSubmit={(e) => {
      e.preventDefault();
      if (!name.trim()) return;
      onAdd(name.trim().toUpperCase());
      setName('');
    }}>
      <div className="flex-1">
        <label htmlFor={id} className="label">New room</label>
        <input id={id} className="input" placeholder="e.g. LIVING ROOM" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <button type="submit" className="btn-primary" disabled={!name.trim()}>+ Add room</button>
    </form>
  );
}

function printBoq() {
  const framed = (() => { try { return window.self !== window.top; } catch { return true; } })();
  if (framed) {
    void infoDialog({
      title: 'Printing is not available here',
      message: 'This viewer blocks printing. Use Export Excel and print or save as PDF from Excel, or open BOQ Builder in a normal browser tab and print from there.',
    });
    return;
  }
  window.print();
}
