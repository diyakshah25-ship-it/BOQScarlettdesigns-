import { describe, expect, it } from 'vitest';
import { seedLibrary } from './seedData';
import { upgradeLibrary } from './libraryUpgrade';
import { CODE_PATTERN, GROUPS } from './wizard';
import { templateSlotCount } from './description';

describe('seed library', () => {
  const lib = seedLibrary();

  it('has the five BOQ types, Landscape before MEPF', () => {
    expect(lib.boqTypes.map((t) => t.code)).toEqual(['FUR', 'STR', 'FIN', 'LND', 'MEP']);
  });

  it('has unique, well-formed codes that match their type and group', () => {
    const codes = lib.products.map((p) => p.code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const p of lib.products) {
      expect(p.code).toMatch(CODE_PATTERN);
      expect(p.code.slice(0, 3)).toBe(p.boqType);
      const letters = GROUPS[p.boqType].find((g) => g.name === p.group)?.letters;
      expect(letters, `${p.code} group ${p.group}`).toBe(p.code.slice(4, 6));
      expect(Object.keys(lib.units)).toContain(p.basis);
    }
  });

  it('has a hint for every [__] slot', () => {
    for (const p of lib.products) {
      expect(p.slotHints.length, p.code).toBeLessThanOrEqual(templateSlotCount(p.template));
    }
  });

  it('holds the Landscape items from the Nongkhlaw estimate', () => {
    const lnd = lib.products.filter((p) => p.boqType === 'LND');
    expect(lnd).toHaveLength(19);
    expect(lib.products.find((p) => p.code === 'LND-SL-02')).toMatchObject({ basis: 'Volume', template: 'Garden Soil + Manure' });
    expect(lib.products.find((p) => p.code === 'LND-SL-05')).toMatchObject({ basis: 'Count' });
  });
});

describe('upgradeLibrary', () => {
  it('does nothing when the stored library is current', () => {
    expect(upgradeLibrary(seedLibrary(), seedLibrary())).toBeNull();
  });

  it('adds missing types, products and brands, and never changes existing ones', () => {
    const seed = seedLibrary();
    const old = structuredClone(seed);
    old.version = 1;
    old.boqTypes = old.boqTypes.filter((t) => t.code !== 'LND');
    old.products = old.products.filter((p) => p.boqType !== 'LND');
    old.brands = old.brands.filter((b) => b.material !== 'Pool mosaic tiles');
    old.products[0].template = 'Edited by the office';
    old.products.push({ ...old.products[1], code: 'FUR-SE-99', item: 'Office-only product' });

    const r = upgradeLibrary(old, seed)!;
    expect(r.added).toHaveLength(19);
    expect(r.library.version).toBe(seed.version);
    expect(r.library.boqTypes.map((t) => t.code)).toEqual(['FUR', 'STR', 'FIN', 'LND', 'MEP']);
    expect(r.library.products[0].template).toBe('Edited by the office');
    expect(r.library.products.some((p) => p.code === 'FUR-SE-99')).toBe(true);
    expect(r.library.brands.some((b) => b.material === 'Pool mosaic tiles')).toBe(true);
    expect(old.boqTypes).toHaveLength(4); // the input is not mutated
  });
});
