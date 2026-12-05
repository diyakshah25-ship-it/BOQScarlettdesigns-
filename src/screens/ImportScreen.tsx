import { useMemo, useState } from 'react';
import { useStore } from '../store/store';
import { buildImportRooms, matchRows, parseBlockCsv, UNASSIGNED, type MatchedRow, type Resolution } from '../lib/importCsv';
import { newFloor } from '../lib/projectOps';
import type { Project } from '../types';

const NEW_FLOOR = '__new__';

export function ImportScreen({ project }: { project: Project }) {
  const library = useStore((s) => s.library);
  const update = useStore((s) => s.updateProject);
  const setScreen = useStore((s) => s.setScreen);
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState<MatchedRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resolutions, setResolutions] = useState<Record<number, Resolution>>({});
  const [target, setTarget] = useState<string>(project.floors[0]?.id ?? NEW_FLOOR);
  const [newFloorName, setNewFloorName] = useState('Imported Floor');
  const [done, setDone] = useState<string | null>(null);

  const typeProducts = useMemo(
    () => library.products.filter((p) => p.boqType === project.boqType && p.status !== 'obsolete').sort((a, b) => a.code.localeCompare(b.code)),
    [library.products, project.boqType],
  );

  async function onFile(file: File) {
    setError(null);
    setDone(null);
    setResolutions({});
    setFileName(file.name);
    if (!/\.csv$/i.test(file.name) && file.type !== 'text/csv') {
      setRows(null);
      setError('Please upload a .csv file. PDFs, images and DWG drawings cannot be read; export block counts from AutoCAD instead.');
      return;
    }
    const { rows: parsed, error: err } = parseBlockCsv(await file.text());
    if (err) { setRows(null); setError(err); return; }
    setRows(matchRows(parsed, library.products));
  }

  function confirm() {
    if (!rows) return;
    const rooms = buildImportRooms(rows, library.products, resolutions);
    const lineCount = rooms.reduce((n, r) => n + r.lines.length, 0);
    let floorName = '';
    update(project.id, (p) => {
      let floor = p.floors.find((f) => f.id === target);
      if (!floor) {
        floor = newFloor(newFloorName.trim() || 'Imported Floor');
        p.floors.push(floor);
      }
      floorName = floor.name;
      for (const room of rooms) {
        // An existing room of the same name receives the new lines; nothing already there is changed.
        const existing = floor.rooms.find((r) => r.name.trim().toLowerCase() === room.name.toLowerCase());
        if (existing) existing.lines.push(...room.lines);
        else floor.rooms.push(room);
      }
    });
    setDone(`Imported ${lineCount} lines into ${rooms.length} rooms on “${floorName}”.`);
    setRows(null);
  }

  const matchedCount = rows?.filter((r) => r.product).length ?? 0;
  const unmapped = rows?.filter((r) => !r.product) ?? [];

  return (
    <div className="max-w-5xl p-6">
      <p className="mb-4 rounded border border-band bg-band/40 px-3 py-2 text-sm">
        Export block counts from AutoCAD with DATAEXTRACTION (Block Name, Count, ROOM attribute) and upload the CSV.
      </p>

      <label className="label" htmlFor="csv-file">Block-count CSV</label>
      <input id="csv-file" type="file" accept=".csv,text/csv" className="block text-sm file:btn file:mr-3"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) void onFile(f); e.target.value = ''; }} />
      {fileName && <p className="mt-1 text-xs text-slate-500">File: {fileName}</p>}
      {error && <p role="alert" className="mt-3 text-check">{error}</p>}
      {done && (
        <p role="status" className="mt-3 text-green-700">
          {done} <button type="button" className="text-navy underline" onClick={() => setScreen('boq')}>Open the BOQ</button>
        </p>
      )}

      {rows && (
        <>
          <p className="mt-4 text-sm">
            <strong>{rows.length}</strong> rows: <span className="text-green-700">{matchedCount} matched</span>,{' '}
            <span className="font-semibold text-check">{unmapped.length} UNMAPPED</span>. Rows with the same code in the same room are merged on import.
          </p>
          <table className="mt-2 w-full border-collapse text-sm">
            <thead>
              <tr className="bg-navy text-left text-white">
                <th className="px-2 py-1.5">Block name</th>
                <th className="px-2 py-1.5 text-right">Count</th>
                <th className="px-2 py-1.5">Room</th>
                <th className="px-2 py-1.5">Matched product</th>
                <th className="px-2 py-1.5">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const res = resolutions[r.index] ?? { kind: 'keep' };
                const value = res.kind === 'product' ? res.code : res.kind;
                return (
                  <tr key={r.index} className={`border-b border-slate-200 ${r.product ? '' : 'bg-red-50/50'}`}>
                    <td className="px-2 py-1.5 font-mono text-xs">{r.blockName}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{r.count}</td>
                    <td className="px-2 py-1.5">{r.room || <span className="italic text-slate-500">{UNASSIGNED}</span>}</td>
                    <td className="px-2 py-1.5">
                      {r.product ? (
                        <span><span className="font-mono text-xs text-navy">{r.product.code}</span> {r.product.item}</span>
                      ) : (
                        <select aria-label={`Resolve unmapped block ${r.blockName}`} className="input" value={value}
                          onChange={(e) => {
                            const v = e.target.value;
                            const next: Resolution = v === 'keep' ? { kind: 'keep' } : v === 'ignore' ? { kind: 'ignore' } : { kind: 'product', code: v };
                            setResolutions((s) => ({ ...s, [r.index]: next }));
                          }}>
                          <option value="keep">Keep as UNMAPPED line with a check note</option>
                          <option value="ignore">Ignore this row</option>
                          <optgroup label="Use library product">
                            {typeProducts.map((p) => <option key={p.code} value={p.code}>{p.code} — {p.item}</option>)}
                          </optgroup>
                        </select>
                      )}
                    </td>
                    <td className="px-2 py-1.5">
                      {r.product ? <span className="text-green-700">Matched</span>
                        : <span className="font-bold text-check">UNMAPPED{res.kind === 'ignore' ? ' (ignored)' : res.kind === 'product' ? ' → picked' : ''}</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <div className="mt-4 flex flex-wrap items-end gap-3 rounded border border-slate-200 p-3">
            <div>
              <label className="label" htmlFor="target-floor">Import into floor</label>
              <select id="target-floor" className="input w-64" value={target} onChange={(e) => setTarget(e.target.value)}>
                {project.floors.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                <option value={NEW_FLOOR}>New floor…</option>
              </select>
            </div>
            {target === NEW_FLOOR && (
              <div>
                <label className="label" htmlFor="new-floor-name">New floor name</label>
                <input id="new-floor-name" className="input w-64" value={newFloorName} onChange={(e) => setNewFloorName(e.target.value)} />
              </div>
            )}
            <button type="button" className="btn-primary" onClick={confirm}>Import into BOQ</button>
            <button type="button" className="btn" onClick={() => setRows(null)}>Cancel</button>
          </div>
        </>
      )}
    </div>
  );
}
