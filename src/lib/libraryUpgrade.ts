import type { Library } from '../types';

/**
 * Bring a stored library up to a newer seed version without losing the office's own edits.
 * Only adds what is missing (BOQ types, products and brands, matched by code or material);
 * nothing already in the stored library is changed or removed. Returns null when no upgrade is needed.
 */
export function upgradeLibrary(stored: Library, seed: Library): { library: Library; added: string[] } | null {
  if ((stored.version ?? 0) >= seed.version) return null;
  const lib = structuredClone(stored);

  const typeCodes = new Set(lib.boqTypes.map((t) => t.code));
  seed.boqTypes.forEach((t, i) => {
    if (typeCodes.has(t.code)) return;
    // Insert next to the type that precedes it in the seed, so the order matches the seed.
    const before = seed.boqTypes.slice(0, i).reverse().find((s) => typeCodes.has(s.code));
    const at = before ? lib.boqTypes.findIndex((s) => s.code === before.code) + 1 : 0;
    lib.boqTypes.splice(at, 0, structuredClone(t));
    typeCodes.add(t.code);
  });

  const codes = new Set(lib.products.map((p) => p.code));
  const added: string[] = [];
  for (const p of seed.products) {
    if (codes.has(p.code)) continue;
    lib.products.push(structuredClone(p));
    codes.add(p.code);
    added.push(p.code);
  }

  const brands = new Set(lib.brands.map((b) => b.material));
  for (const b of seed.brands) {
    if (!brands.has(b.material)) lib.brands.push(structuredClone(b));
  }

  lib.version = seed.version;
  return { library: lib, added };
}
