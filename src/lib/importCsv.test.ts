import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { UNASSIGNED, buildImportRooms, matchRows, parseBlockCsv } from './importCsv';
import { library } from '../test/fixtures';

const csv = readFileSync(resolve(__dirname, '../../seed/sample-block-extraction.csv'), 'utf8');

describe('CSV import', () => {
  const { rows, error } = parseBlockCsv(csv);
  const matched = matchRows(rows, library.products);

  it('parses the sample and finds 12 matched and 2 UNMAPPED rows', () => {
    expect(error).toBeNull();
    expect(rows).toHaveLength(14);
    expect(matched.filter((r) => r.product)).toHaveLength(12);
    expect(matched.filter((r) => !r.product).map((r) => r.blockName)).toEqual(['CHAIR_OLD_V2', 'FUR-XX-99']);
  });

  it('merges the two FUR-SE-09 rows in DINING ROOM into nos 12', () => {
    const rooms = buildImportRooms(matched, library.products);
    const dining = rooms.find((r) => r.name === 'DINING ROOM')!;
    const chairs = dining.lines.filter((l) => l.code === 'FUR-SE-09');
    expect(chairs).toHaveLength(1);
    expect(chairs[0].nos).toBe(12);
  });

  it('puts the blank-room row in UNASSIGNED and keeps UNMAPPED lines with a check note', () => {
    const rooms = buildImportRooms(matched, library.products);
    const unassigned = rooms.find((r) => r.name === UNASSIGNED)!;
    expect(unassigned.lines).toHaveLength(1);
    expect(unassigned.lines[0]).toMatchObject({ code: 'UNMAPPED', label: 'FUR-XX-99', nos: 1 });
    expect(unassigned.lines[0].check).toContain('UNMAPPED');
    expect(rooms.map((r) => r.name)).toEqual(['BEDROOM 1', 'DINING ROOM', 'DRAWING ROOM', 'OFFICE', UNASSIGNED]);
  });

  it('applies ignore and pick-a-product resolutions', () => {
    const old = matched.find((r) => r.blockName === 'CHAIR_OLD_V2')!;
    const xx = matched.find((r) => r.blockName === 'FUR-XX-99')!;
    const rooms = buildImportRooms(matched, library.products, {
      [old.index]: { kind: 'product', code: 'FUR-SE-08' },
      [xx.index]: { kind: 'ignore' },
    });
    expect(rooms.find((r) => r.name === UNASSIGNED)).toBeUndefined();
    const office = rooms.find((r) => r.name === 'OFFICE')!;
    expect(office.lines.find((l) => l.code === 'FUR-SE-08')!.nos).toBe(6);
  });

  it('accepts Name/Qty headers in any case and matches case-insensitively', () => {
    const r = parseBlockCsv('name,QTY,Room\nfur-su-01,2,BED\n');
    expect(r.rows[0]).toMatchObject({ blockName: 'fur-su-01', count: 2, room: 'BED' });
    expect(matchRows(r.rows, library.products)[0].product?.code).toBe('FUR-SU-01');
  });

  it('reports missing columns', () => {
    expect(parseBlockCsv('foo,bar\n1,2').error).toMatch(/Block Name/);
  });
});
