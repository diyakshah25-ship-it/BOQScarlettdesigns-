// @vitest-environment node
import { describe, expect, it, beforeAll } from 'vitest';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { makeLayered, makeTagged } from '../../tests/fixtures/make-fixtures';
import { seedLibrary } from '../lib/seedData';
import { productMap } from '../lib/projectIO';
import { readPage, type PageData } from './pdfRead';
import { assignRooms, detectLayers, detectTags, mergeExact, roomCandidates, suppress } from './detect';
import { generateRooms, checkNote, NOTE_DRAFT, NOTE_LIKELY, NOTE_MEASURE, UNASSIGNED } from './generate';
import { isEligible } from './codes';
import type { Detection } from './types';

const lib = seedLibrary();
const products = productMap(lib.products);

async function load(bytes: Uint8Array): Promise<PageData> {
  const doc = await pdfjs.getDocument({ data: bytes, isEvalSupported: false, disableFontFace: true }).promise;
  return readPage(doc, 1, pdfjs.OPS as unknown as Record<string, number>);
}

function det(partial: Partial<Detection>): Detection {
  return { id: Math.random().toString(36).slice(2), page: 1, bbox: [0, 0, 10, 10], code: 'FUR-SE-02', method: 'C', score: 0.95, status: 'likely', roomId: null, accepted: true, ...partial };
}

describe('Method A on tagged.pdf', () => {
  let page: PageData;
  beforeAll(async () => { page = await load(await makeTagged()); });

  it('finds 5 exact detections and reports XX-99 as not in the library', () => {
    const dets = detectTags(page.items, lib.products, 'FUR', 1, null);
    const exact = dets.filter((d) => d.status === 'exact');
    expect(exact).toHaveLength(5);
    expect(exact.every((d) => d.accepted)).toBe(true);
    const unmatched = dets.filter((d) => d.status === 'unmatched');
    expect(unmatched).toHaveLength(1);
    expect(unmatched[0].label).toMatch(/XX-99/);
    expect(unmatched[0].accepted).toBe(false);
  });

  it('finds the room labels, not the scale note, dimension or title block', () => {
    const rooms = roomCandidates(page.items, page.view, null, lib.products, 'FUR');
    expect(rooms.map((r) => r.name).sort()).toEqual(['BEDROOM 1', 'LIVING ROOM']);
  });

  it('assigns rooms by nearest label and generates the expected lines', () => {
    const rooms = roomCandidates(page.items, page.view, null, lib.products, 'FUR');
    const dets = assignRooms(detectTags(page.items, lib.products, 'FUR', 1, null), rooms, page.view[2] - page.view[0]);
    const gen = generateRooms({ detections: dets, rooms, products, boqType: 'FUR', fileName: 'tagged.pdf', page: 1 });
    const summary = gen.map((r) => [r.name, r.lines.map((l) => [l.code, l.nos, l.measuredQty])]);
    expect(summary).toEqual([
      ['LIVING ROOM', [['FUR-SE-04', 2, null], ['FUR-TB-01', 1, null]]],
      ['BEDROOM 1', [['FUR-SU-01', 2, null]]],
    ]);
    expect(products.get('FUR-SU-01')!.basis).toBe('Area'); // so Qty shows MEASURE
    const su = gen[1].lines[0];
    expect(su.check).toContain(NOTE_MEASURE);
    expect(su.detectionSummary).toBe('2 exact');
    expect(su.sourceDrawing).toMatchObject({ fileName: 'tagged.pdf', page: 1 });
    // Blanks, not values.
    for (const l of gen.flatMap((r) => r.lines)) {
      expect(l.size).toBe('');
      expect(l.variant).toBe('');
      expect(l.slotValues).toEqual([]);
      expect(l.rate).toBeNull();
    }
  });

  it('only counts detections inside the plan area', () => {
    const dets = detectTags(page.items, lib.products, 'FUR', 1, [60, 200, 600, 720]);
    expect(dets.filter((d) => d.status === 'exact').map((d) => d.code).sort()).toEqual(['FUR-SE-04', 'FUR-SE-04', 'FUR-TB-01']);
  });
});

describe('Method B on layered.pdf', () => {
  let page: PageData;
  beforeAll(async () => { page = await load(await makeLayered()); });

  it('reads the layer names', () => {
    expect(page.layerNames.sort()).toEqual(['FUR-SE-04', 'FUR-TB-01', 'MISC']);
  });

  it('gives one exact detection per symbol in the library layers and nothing from MISC', () => {
    const dets = detectLayers(page.layerBoxes, lib.products, 'FUR', 1, null);
    expect(dets.map((d) => d.code).sort()).toEqual(['FUR-SE-04', 'FUR-SE-04', 'FUR-TB-01']);
    expect(dets.every((d) => d.status === 'exact' && d.method === 'B')).toBe(true);
    // Each sofa is two touching paths, counted once.
    const sofa = dets.find((d) => d.code === 'FUR-SE-04')!;
    expect(sofa.bbox[2] - sofa.bbox[0]).toBeCloseTo(90, 0);
  });
});

describe('merging and suppression', () => {
  it('merges a tag and a layer detection of the same symbol into one', () => {
    const tag = det({ bbox: [40, 15, 52, 21], method: 'A', status: 'exact', code: 'FUR-SE-04' });
    const layer = det({ bbox: [0, 0, 90, 40], method: 'B', status: 'exact', code: 'FUR-SE-04' });
    const other = det({ bbox: [200, 0, 290, 40], method: 'B', status: 'exact', code: 'FUR-SE-04' });
    const merged = mergeExact([tag], [layer, other]);
    expect(merged).toHaveLength(2);
  });

  it('keeps the higher score where two products claim the same spot and records the runner-up', () => {
    const a = det({ bbox: [0, 0, 20, 20], code: 'FUR-SE-09', score: 0.93 });
    const b = det({ bbox: [1, 1, 21, 21], code: 'FUR-SE-02', score: 0.86 });
    const kept = suppress([b, a]);
    expect(kept).toHaveLength(1);
    expect(kept[0].code).toBe('FUR-SE-09');
    expect(kept[0].runnerUp).toEqual({ code: 'FUR-SE-02', score: 0.86 });
  });
});

describe('generated lines', () => {
  const rooms = [{ id: 'r1', name: 'DRAWING ROOM', x: 0, y: 0, confirmed: true, source: 'text' as const }];

  it('never creates a line with a code outside the library or the BOQ type, and leaves "Not in library" out', () => {
    const dets = [
      det({ code: 'FUR-SE-02', roomId: 'r1' }),
      det({ code: 'FIN-FL-01', roomId: 'r1', status: 'exact' }), // another BOQ type
      det({ code: 'FUR-ZZ-99', roomId: 'r1', status: 'exact' }), // not in the library
      det({ code: null, roomId: 'r1', status: 'unmatched', accepted: true, label: 'XX-99' }),
      det({ code: 'FUR-SE-02', roomId: 'r1', accepted: false, status: 'review', score: 0.85 }),
    ];
    const gen = generateRooms({ detections: dets, rooms, products, boqType: 'FUR', fileName: 'x.pdf', page: 1 });
    const lines = gen.flatMap((r) => r.lines);
    expect(lines.map((l) => [l.code, l.nos])).toEqual([['FUR-SE-02', 1]]);
    expect(lines.every((l) => isEligible(products.get(l.code), 'FUR'))).toBe(true);
  });

  it('matches the worked example: 4 sofa chairs, 3 likely + 1 accepted review', () => {
    const dets = [
      ...[0.93, 0.93, 0.93].map((score) => det({ code: 'FUR-SE-02', score, status: 'likely', roomId: 'r1' })),
      det({ code: 'FUR-SE-02', score: 0.86, status: 'review', roomId: 'r1', accepted: true }),
    ];
    const [room] = generateRooms({ detections: dets, rooms, products, boqType: 'FUR', fileName: 'x.pdf', page: 1 });
    expect(room.name).toBe('DRAWING ROOM');
    expect(room.lines[0]).toMatchObject({ code: 'FUR-SE-02', label: 'Single sofa chair', nos: 4, check: NOTE_LIKELY, detectionSummary: '3 likely, 1 reviewed' });
  });

  it('puts detections without a room under UNASSIGNED', () => {
    const [room] = generateRooms({ detections: [det({ roomId: null })], rooms, products, boqType: 'FUR', fileName: 'x.pdf', page: 1 });
    expect(room.name).toBe(UNASSIGNED);
  });

  it('joins check notes with " · "', () => {
    const draftArea = { ...products.get('FUR-SU-01')!, status: 'draft' as const };
    expect(checkNote(draftArea, [det({ status: 'likely' })])).toBe(`${NOTE_LIKELY} · ${NOTE_MEASURE} · ${NOTE_DRAFT}`);
    expect(checkNote(products.get('FUR-SE-02')!, [det({ status: 'exact' })])).toBe('');
  });
});
