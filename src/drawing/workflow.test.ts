import { describe, expect, it } from 'vitest';
import { seedLibrary } from '../lib/seedData';
import { productMap } from '../lib/projectIO';
import { newLine } from '../lib/projectOps';
import { renderDescription } from '../lib/description';
import { codeListCsv } from './codeList';
import { generateRooms } from './generate';
import { assignCode, keptPages, mergeRooms, notInLibrary, reviewRows, scanMessage, setPageRemoved, shown, targetReady, warnings } from './workflow';
import type { Detection, DrawingSession, RoomLabel } from './types';
import type { SpecKey } from '../types';

const library = seedLibrary();
const products = productMap(library.products);
const EMPTY_SPEC: Record<SpecKey, string> = { PLY: '', FOAM: '', VENEER: '', POLISH: '', COATS: '', TOP: '' };

let n = 0;
function det(p: Partial<Detection>): Detection {
  return { id: `d${++n}`, page: 1, bbox: [0, 0, 10, 10], code: 'FUR-SE-04', method: 'A', score: 1, status: 'exact', roomId: 'r1', accepted: true, ...p };
}
const rooms: RoomLabel[] = [
  { id: 'r1', name: 'LIVING ROOM', x: 0, y: 0, confirmed: true, source: 'text' },
  { id: 'r2', name: 'BEDROOM 1', x: 100, y: 0, confirmed: true, source: 'text' },
];

describe('blanks in generated descriptions', () => {
  const sofa = products.get('FUR-TB-01')!;
  const line = generateRooms({ detections: [det({ code: 'FUR-TB-01' })], rooms, products, boqType: 'FUR', fileName: 'a.pdf', page: 1 })[0].lines[0];

  it('shows [plywood make] for an empty {PLY}, [size] for {SIZE} and [__] for slots, with nothing filled in', () => {
    const { text } = renderDescription(sofa, { spec: EMPTY_SPEC, specSlotValues: {} }, line);
    expect(text).toContain('[plywood make]');
    expect(text).toContain('[size]');
    expect(text).toContain('[__]');
    expect(line.slotValues.every((v) => v === '')).toBe(true);
    expect(line.size).toBe('');
    expect(line.variant).toBe('');
  });

  it('uses the project value once it is filled on Setup', () => {
    const { text } = renderDescription(sofa, { spec: { ...EMPTY_SPEC, PLY: 'Century' }, specSlotValues: {} }, line);
    expect(text).toContain('plywood of Century');
    expect(text).not.toContain('[plywood make]');
  });

  it('shows [variant: …] with the variant meaning for {VAR}', () => {
    const p = products.get('FUR-SE-04')!;
    const { text } = renderDescription(p, { spec: EMPTY_SPEC, specSlotValues: {} }, newLine(p));
    expect(text).toContain(`[variant: ${p.varMeaning}]`);
  });
});

describe('review rows and warnings', () => {
  it('counts accepted detections only, per room and code, and hides matches below the threshold', () => {
    const dets = [
      det({}), det({}), det({ roomId: 'r2', code: 'FUR-SU-01' }),
      det({ method: 'C', status: 'likely', score: 0.93 }),
      det({ method: 'C', status: 'review', score: 0.82, accepted: true }),
      det({ method: 'C', status: 'review', score: 0.7, accepted: true }), // below the 0.8 threshold
      det({ method: 'C', status: 'review', score: 0.85, accepted: false }), // not accepted
      det({ status: 'unmatched', code: null, accepted: false, label: 'XX-99' }),
    ];
    const rows = reviewRows(dets, rooms, products, 'FUR', 0.8);
    expect(rows.map((r) => [r.room, r.code, r.nos, r.mix])).toEqual([
      ['LIVING ROOM', 'FUR-SE-04', 4, '2 exact, 1 likely, 1 reviewed'],
      ['BEDROOM 1', 'FUR-SU-01', 1, '1 exact'],
    ]);
    expect(rows[1].check).toContain('Measure from drawing');
    expect(shown(dets[5], 0.8)).toBe(false);
    const w = warnings(dets, rooms, products, 'FUR', 0.8);
    expect(w.unreviewed).toBe(1);
    expect(w.notInLibrary).toBe(1);
    expect(w.emptyRooms).toEqual([]);
  });

  it('a "Not in library" symbol only counts once a library code is assigned', () => {
    const d = det({ status: 'unmatched', code: null, accepted: false, label: 'Swing chair' });
    expect(reviewRows([d], rooms, products, 'FUR', 0.8)).toHaveLength(0);
    expect(notInLibrary([d])).toHaveLength(1);
    assignCode(d, 'FUR-SE-09');
    expect(notInLibrary([d])).toHaveLength(0);
    expect(reviewRows([d], rooms, products, 'FUR', 0.8).map((r) => [r.code, r.nos, r.mix])).toEqual([['FUR-SE-09', 1, '1 reviewed']]);
  });

  it('reports empty rooms and unassigned symbols', () => {
    const w = warnings([det({ roomId: null })], rooms, products, 'FUR', 0.8);
    expect(w.unassigned).toBe(1);
    expect(w.emptyRooms).toEqual(['LIVING ROOM', 'BEDROOM 1']);
  });
});

describe('flow helpers', () => {
  it('words the step 2 report', () => {
    expect(scanMessage(42, 3)).toBe('Found 42 code tags and 3 library layers. Exact counting available.');
    expect(scanMessage(0, 0)).toBe('No tags or layers found. You will need to teach symbols in step 4.');
    expect(scanMessage(1, 0)).toBe('Found 1 code tag. Exact counting available.');
  });

  it('needs a project name or an existing project and floor before leaving step 1', () => {
    const projects = [{ id: 'p', floors: [{ id: 'f' }] }];
    expect(targetReady(null, projects)).toBe(false);
    expect(targetReady({ kind: 'new', boqType: 'FUR', name: ' ', client: '', unitSystem: 'metric', numberOfUnits: 1 }, projects)).toBe(false);
    expect(targetReady({ kind: 'new', boqType: 'FUR', name: 'Flat 4', client: '', unitSystem: 'metric', numberOfUnits: 1 }, projects)).toBe(true);
    expect(targetReady({ kind: 'existing', projectId: 'p', floorId: 'f' }, projects)).toBe(true);
    expect(targetReady({ kind: 'existing', projectId: 'p', floorId: 'x' }, projects)).toBe(false);
  });

  it('merging rooms moves their symbols to the room kept', () => {
    const s = { rooms: structuredClone(rooms), detections: [det({ roomId: 'r2' })] } as DrawingSession;
    mergeRooms(s, 'r1', ['r2']);
    expect(s.rooms.map((r) => r.id)).toEqual(['r1']);
    expect(s.detections[0].roomId).toBe('r1');
  });

  it('writes the code list CSV for the CAD team', () => {
    const csv = codeListCsv([products.get('FUR-SE-04')!]);
    const [head, row] = csv.trim().split('\r\n');
    expect(head).toBe('Code,Short code,Item,Drawing symbol,CAD block name,Drawing tags,Typical rooms');
    expect(row.startsWith('FUR-SE-04,SE-04,')).toBe(true);
  });
});

describe('removing pages on the Upload step', () => {
  const base = (): DrawingSession => ({
    id: 's', status: 'in-progress', createdAt: '', updatedAt: '', fileName: 'a.pdf', fileSize: 1, pageCount: 4, target: null,
    step: 0, page: 2, crop: [0, 0, 5, 5], colourFilter: null, rooms: [], detections: [], threshold: 0.8, scan: null,
  });

  it('drops removed pages, moves the chosen page to a kept one and always keeps one page', () => {
    const s = base();
    setPageRemoved(s, 2, true);
    expect(keptPages(s)).toEqual([1, 3, 4]);
    expect(s.page).toBe(1);
    expect(s.crop).toBeNull();
    setPageRemoved(s, 3, true);
    setPageRemoved(s, 4, true);
    setPageRemoved(s, 1, true);
    expect(keptPages(s)).toEqual([1]);
    setPageRemoved(s, 3, false);
    expect(keptPages(s)).toEqual([1, 3]);
    expect(s.removedPages).toEqual([2, 4]);
  });
});
