import { describe, expect, it } from 'vitest';
import { unitLabel } from './units';
import { MEASURE, countLinesToMeasure, floorTotal, grandTotal, lineAmount, lineQty, projectTotal, roomTotal } from './quantities';
import { formatAmountCell, formatInr } from './currency';
import { countSpecUnfilled, descriptionSegments, renderDescription } from './description';
import { library, makeLine, products, seedProject } from '../test/fixtures';
import type { Basis, Floor, UnitSystem } from '../types';

describe('unit labels', () => {
  const expected: Record<Basis, Record<UnitSystem, string>> = {
    Count: { metric: 'nos', imperial: 'Nos' },
    Area: { metric: 'Sqm', imperial: 'Sq ft' },
    Length: { metric: 'Rm', imperial: 'Rft' },
    Volume: { metric: 'Cum', imperial: 'Cft' },
    Weight: { metric: 'Kg', imperial: 'Kg' },
  };
  for (const basis of Object.keys(expected) as Basis[]) {
    for (const sys of ['metric', 'imperial'] as UnitSystem[]) {
      it(`${basis} / ${sys} → ${expected[basis][sys]}`, () => {
        expect(unitLabel(library.units, basis, sys)).toBe(expected[basis][sys]);
      });
    }
  }
});

describe('quantities', () => {
  it('Count copies nos', () => {
    expect(lineQty(makeLine({ nos: 4 }), 'Count')).toBe(4);
  });
  it('Area without measuredQty gives MEASURE', () => {
    expect(lineQty(makeLine({ nos: 2 }), 'Area')).toBe(MEASURE);
  });
  it('Area with measuredQty gives that number', () => {
    expect(lineQty(makeLine({ nos: 2, measuredQty: 84 }), 'Area')).toBe(84);
  });
  it('wardrobe example from the brief', () => {
    const wardrobe = products.get('FUR-SU-01')!;
    expect(wardrobe.basis).toBe('Area');
    expect(unitLabel(library.units, wardrobe.basis, 'imperial')).toBe('Sq ft');
    const line = makeLine({ code: 'FUR-SU-01', nos: 2, rate: 1850 });
    expect(lineQty(line, wardrobe.basis)).toBe(MEASURE);
    expect(formatAmountCell(lineAmount(line, wardrobe.basis))).toBe('–');
    const measured = { ...line, measuredQty: 84 };
    expect(lineAmount(measured, wardrobe.basis)).toBe(155400);
    expect(formatInr(155400)).toBe('₹ 1,55,400.00');
  });
});

describe('amounts and totals', () => {
  const floors: Floor[] = [
    {
      id: 'f1', name: 'GF', rooms: [
        { id: 'r1', name: 'A', check: '', lines: [
          makeLine({ id: 'a', code: 'FUR-SE-02', nos: 2, rate: 1000 }),
          makeLine({ id: 'b', code: 'FUR-SU-01', nos: 1, rate: 500 }),
          makeLine({ id: 'c', code: 'FUR-SU-01', measuredQty: 10, rate: 100 }),
        ] },
        { id: 'r2', name: 'B', check: '', lines: [makeLine({ id: 'd', code: 'FUR-SE-02', nos: 3, rate: null })] },
      ],
    },
    { id: 'f2', name: 'FF', rooms: [{ id: 'r3', name: 'C', check: '', lines: [makeLine({ id: 'e', code: 'FUR-SE-02', nos: 1, rate: 250.5 })] }] },
  ];
  it('line amount is 0 without a rate', () => {
    expect(lineAmount(floors[0].rooms[1].lines[0], 'Count')).toBe(0);
  });
  it('room, floor, project and grand totals', () => {
    expect(roomTotal(floors[0].rooms[0], products)).toBe(3000);
    expect(floorTotal(floors[0], products)).toBe(3000);
    expect(projectTotal(floors, products)).toBe(3250.5);
    expect(grandTotal(floors, products, 11)).toBeCloseTo(35755.5);
    expect(countLinesToMeasure(floors, products)).toBe(1);
  });
  it('formats Indian rupees', () => {
    expect(formatInr(1234567)).toBe('₹ 12,34,567.00');
    expect(formatAmountCell(0)).toBe('–');
  });
});

describe('description resolution', () => {
  const product = products.get('FUR-SE-02')!;
  const spec = { ...library.projectSpecDefaults, PLY: 'Green/ Century/ equivalent make', COATS: '3', POLISH: 'melamine polish' };

  it('worked example gives the exact text', () => {
    const line = makeLine({ size: '900 mm x 850 mm', slotValues: ['18', '48', '32'] });
    const { text, unfilledCount } = renderDescription(product, { spec, specSlotValues: {} }, line);
    expect(text).toBe(
      'Providing and fixing Sofa Chair of size: 900 mm x 850 mm as per design. The seat shall be made of 18 mm thk plywood of Green/ Century/ equivalent make padded with high resilience polyurethane foam having density 48 kg/m³ and the back shall be made of plywood padded with high resilience polyurethane foam having density 32 kg/m³. The seat and back shall be upholstered with fabric as per the shade and sample approved by the Architect. The backrest shall be at an adequate angle to the seat in order to provide proper lumbar support. The Sofa Chair shall have wooden fixed armrests completely jointed with seat and back as shown in the design. All exposed wooden and veneer surfaces shall be finished with 3 spray coats of first quality melamine polish of approved shade and tint, complete as per the instructions given by the Architect.'
    );
    expect(unfilledCount).toBe(0);
  });

  it('empty fields show [size], [__] and hints, nothing pre-filled', () => {
    const { text, unfilledCount } = renderDescription(product, { spec, specSlotValues: {} }, makeLine());
    expect(text).toContain('of size: [size] as per design');
    expect(text.match(/\[__\]/g)).toHaveLength(3);
    expect(unfilledCount).toBe(4);
    const slots = descriptionSegments(product, { spec, specSlotValues: {} }, makeLine()).filter((s) => s.type === 'slot');
    expect(slots.map((s) => s.type === 'slot' && s.hint)).toEqual(['18 mm', '48 kg/m³', '32 kg/m³']);
    expect(slots.every((s) => s.type === 'slot' && s.value === '')).toBe(true);
  });

  it('empty variant shows [variant: <meaning>]', () => {
    const sofaBed = products.get('FUR-SE-01')!;
    const { text } = renderDescription(sofaBed, { spec, specSlotValues: {} }, makeLine({ code: 'FUR-SE-01' }));
    expect(text.startsWith('Providing and fixing [variant: Number of seats, e.g. 3 Seater] Sofa cum Bed of size: [size].')).toBe(true);
  });

  it('spec [__] are filled from specSlotValues, not from line slots', () => {
    const p = { ...product, template: 'A {VENEER}; B [__] mm; C {COATS} coats.' };
    const line = makeLine({ slotValues: ['18'] });
    const unfilled = renderDescription(p, { spec: library.projectSpecDefaults, specSlotValues: {} }, line);
    expect(unfilled.text).toBe('A [__] mm thk veneer of approved shade; B 18 mm; C [__] coats.');
    const filled = renderDescription(p, { spec: library.projectSpecDefaults, specSlotValues: { VENEER: ['4'], COATS: ['3'] } }, line);
    expect(filled.text).toBe('A 4 mm thk veneer of approved shade; B 18 mm; C 3 coats.');
    expect(countSpecUnfilled(library.projectSpecDefaults, {})).toBe(3);
    expect(countSpecUnfilled(library.projectSpecDefaults, { VENEER: ['4'], COATS: ['3'], TOP: ['15'] })).toBe(0);
  });

  it('collapses double spaces only', () => {
    const p = { ...product, template: 'Sofa {VAR}  of size: {SIZE}.' };
    expect(renderDescription(p, { spec, specSlotValues: {} }, makeLine({ variant: '3 Seater', size: '2 m' })).text).toBe('Sofa 3 Seater of size: 2 m.');
  });

  it('respects a manual override', () => {
    const r = renderDescription(product, { spec, specSlotValues: {} }, makeLine({ descriptionOverride: 'Custom text.' }));
    expect(r).toEqual({ text: 'Custom text.', unfilledCount: 0, overridden: true });
  });
});

describe('seed project', () => {
  it('loads 79 GF and 109 FF lines, 59 to measure in Imperial', () => {
    const p = seedProject();
    expect(p.floors.map((f) => f.name)).toEqual(['Ground Floor', 'First Floor']);
    const counts = p.floors.map((f) => f.rooms.reduce((n, r) => n + r.lines.length, 0));
    expect(counts).toEqual([79, 109]);
    expect(p.unitSystem).toBe('imperial');
    expect(countLinesToMeasure(p.floors, products)).toBe(59);
    expect(p.floors[0].rooms[0].id).toBeTruthy();
  });
  it('keeps null nos as null', () => {
    const p = seedProject();
    const anyNull = p.floors.flatMap((f) => f.rooms.flatMap((r) => r.lines)).some((l) => l.nos === null);
    expect(anyNull).toBe(true);
  });
});
