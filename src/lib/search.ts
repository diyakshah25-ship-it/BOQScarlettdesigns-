import type { BoqType, Product } from '../types';

/** Products of one BOQ type matching every word of the query against code, item, group and typical rooms. */
export function searchProducts(products: Product[], boqType: BoqType, query: string, limit = 12): Product[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const pool = products.filter((p) => p.boqType === boqType && p.status !== 'obsolete');
  if (words.length === 0) return pool.slice(0, limit);
  const scored: { p: Product; score: number }[] = [];
  for (const p of pool) {
    const code = p.code.toLowerCase();
    const item = p.item.toLowerCase();
    const hay = [code, item, p.group.toLowerCase(), ...p.typicalRooms.map((r) => r.toLowerCase())].join(' | ');
    if (!words.every((w) => hay.includes(w))) continue;
    let score = 0;
    for (const w of words) {
      if (code === w || code.endsWith(w)) score += 4;
      else if (code.includes(w)) score += 3;
      if (item.startsWith(w)) score += 3;
      else if (item.includes(w)) score += 2;
    }
    scored.push({ p, score });
  }
  scored.sort((a, b) => b.score - a.score || a.p.code.localeCompare(b.p.code));
  return scored.slice(0, limit).map((s) => s.p);
}
