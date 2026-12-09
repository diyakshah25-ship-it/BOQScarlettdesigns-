import { newId } from '../../lib/ids';
import { promptDialog } from '../../components/dialogStore';
import { mergeRooms } from '../../drawing/workflow';
import { PlanView } from './PlanView';
import { StepLayout, type StepProps } from './common';

export function RoomsStep({ session, update }: StepProps) {
  const rooms = session.rooms;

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
        <div className="w-80 shrink-0 overflow-auto">
          <h3 className="mb-1 text-sm font-semibold text-navy">Room names ({rooms.filter((r) => r.confirmed).length} of {rooms.length} ticked)</h3>
          {rooms.length === 0 && <p className="text-sm text-slate-500">No room names were found. Click on the plan to add each room.</p>}
          <ul className="space-y-1">
            {rooms.map((r) => (
              <li key={r.id} className="flex items-center gap-1.5 rounded border border-slate-200 px-2 py-1">
                <input type="checkbox" checked={r.confirmed} aria-label={`${r.name} is a room`}
                  onChange={(e) => update((s) => { const x = s.rooms.find((y) => y.id === r.id); if (x) x.confirmed = e.target.checked; })} />
                <input className="input py-0.5" value={r.name} aria-label={`Name of ${r.name}`}
                  onChange={(e) => update((s) => { const x = s.rooms.find((y) => y.id === r.id); if (x) x.name = e.target.value.toUpperCase(); })} />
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
    </StepLayout>
  );
}
