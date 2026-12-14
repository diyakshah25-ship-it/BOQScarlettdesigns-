import { describe, expect, it } from 'vitest';
import { seedLibrary } from '../lib/seedData';
import { countTags, detectTags, findLabel, roomCandidates, textLabels, type PdfTextItem } from './detect';
import { tagKey } from './codes';
import { markFurniture } from './workflow';
import type { DrawingSession } from './types';

const lib = seedLibrary();
const PAGE: [number, number, number, number] = [0, 0, 1000, 800];
/** A word of capitals at (x, y), 8 pt high, about 5 pt a letter. */
const word = (str: string, x: number, y: number, h = 8): PdfTextItem => ({ str, x, y, w: str.length * 5, h });

/** Like a hotel room plan: room names, and furniture labelled by name, some split into words or lines. */
const plan: PdfTextItem[] = [
  word('BEDROOM', 100, 600, 12),
  word('TOILET', 600, 600, 12),
  word('KING SIZE BED', 120, 500),
  word('SIDE', 300, 520), word('TABLE', 300, 510), // on two lines
  word('SIDE', 400, 520), word('TABLE', 425, 520), // two words on one line
  word('LUGGAGE', 120, 300), word('BENCH', 162, 300),
  word('BATHTUB', 620, 500),
];

describe('text labels', () => {
  it('joins words on one line and lines stacked one under the other', () => {
    const names = textLabels(plan).map((l) => l.item.str);
    expect(names.filter((n) => n === 'SIDE TABLE')).toHaveLength(2);
    expect(names).toContain('LUGGAGE BENCH');
    expect(names).not.toContain('BEDROOM KING SIZE BED'); // different text heights
  });

  it('compares drawing tags without caring about case or spacing', () => {
    expect(tagKey(' sofa /  bed ')).toBe('SOFA/BED');
    expect(tagKey('King  size bed')).toBe('KING SIZE BED');
  });
});

describe('furniture labels with drawing tags', () => {
  const withTags = lib.products.map((p) =>
    p.code === 'FUR-TB-08' ? { ...p, drawingTags: ['Side table'] }
      : p.code === 'FUR-SE-01' ? { ...p, drawingTags: ['king size bed'] } : p);

  it('are counted as exact symbols, including labels split over words or lines', () => {
    const dets = detectTags(plan, withTags, 'FUR', 1, null);
    expect(dets.map((d) => d.code).sort()).toEqual(['FUR-SE-01', 'FUR-TB-08', 'FUR-TB-08']);
    expect(dets.every((d) => d.status === 'exact' && d.accepted)).toBe(true);
    expect(countTags(plan, withTags, 'FUR')).toBe(3);
  });

  it('are never room names; furniture without a tag still is, until marked', () => {
    const before = roomCandidates(plan, PAGE, null, lib.products, 'FUR').map((r) => r.name);
    expect(before).toEqual(expect.arrayContaining(['BEDROOM', 'TOILET', 'KING SIZE BED', 'SIDE TABLE', 'LUGGAGE BENCH', 'BATHTUB']));
    expect(before).not.toContain('SIDE');
    expect(before).not.toContain('TABLE');
    const after = roomCandidates(plan, PAGE, null, withTags, 'FUR').map((r) => r.name);
    expect(after.sort()).toEqual(['BATHTUB', 'BEDROOM', 'LUGGAGE BENCH', 'TOILET']);
  });
});

describe('Furniture… on the Rooms step', () => {
  const session = (): DrawingSession => ({
    id: 's', status: 'in-progress', createdAt: '', updatedAt: '', fileName: 'a.pdf', fileSize: 1, pageCount: 1, target: null,
    step: 2, page: 1, crop: null, colourFilter: null, threshold: 0.8, scan: null, detections: [],
    rooms: roomCandidates(plan, PAGE, null, lib.products, 'FUR'),
  });

  it('turns every SIDE TABLE on the plan into an exact symbol of the chosen product and drops it from the rooms', () => {
    const s = session();
    const room = s.rooms.find((r) => r.name === 'SIDE TABLE')!;
    markFurniture(s, room, findLabel(plan, room.name, null), 'FUR-TB-08');
    expect(s.rooms.map((r) => r.name)).not.toContain('SIDE TABLE');
    expect(s.detections.map((d) => [d.code, d.status, d.accepted])).toEqual([['FUR-TB-08', 'exact', true], ['FUR-TB-08', 'exact', true]]);
  });

  it('lists a label as not in library when no product fits', () => {
    const s = session();
    const room = s.rooms.find((r) => r.name === 'BATHTUB')!;
    markFurniture(s, room, findLabel(plan, room.name, null), null);
    expect(s.rooms.map((r) => r.name)).not.toContain('BATHTUB');
    expect(s.detections).toMatchObject([{ code: null, status: 'unmatched', accepted: false, label: 'BATHTUB (label on the drawing)' }]);
  });
});
