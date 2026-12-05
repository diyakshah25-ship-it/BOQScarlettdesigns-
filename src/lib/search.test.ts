import { describe, expect, it } from 'vitest';
import { searchProducts } from './search';
import { library } from '../test/fixtures';

describe('product search', () => {
  it('finds the wardrobe by name and by partial code', () => {
    expect(searchProducts(library.products, 'FUR', 'wardrobe')[0].code).toBe('FUR-SU-01');
    expect(searchProducts(library.products, 'FUR', 'SU-01')[0].code).toBe('FUR-SU-01');
  });
  it('only returns products of the project BOQ type', () => {
    const all = searchProducts(library.products, 'FIN', '', 1000);
    expect(all.length).toBe(23);
    expect(all.every((p) => p.boqType === 'FIN')).toBe(true);
  });
  it('hides obsolete products', () => {
    const products = library.products.map((p) => (p.code === 'FUR-SU-01' ? { ...p, status: 'obsolete' as const } : p));
    expect(searchProducts(products, 'FUR', 'SU-01').some((p) => p.code === 'FUR-SU-01')).toBe(false);
  });
});
