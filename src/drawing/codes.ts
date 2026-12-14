import type { BoqType, Product } from '../types';

const FULL_CODE = /^[A-Z]{3}-[A-Z]{2}-\d{2}$/;
const SHORT_CODE = /^[A-Z]{2}-\d{2}$/;

/** Rule 1: a BOQ line may only carry a code that is in the library, of the project's BOQ type, and not obsolete. */
export function isEligible(product: Product | undefined, boqType: BoqType): boolean {
  return !!product && product.boqType === boqType && product.status !== 'obsolete';
}

export function eligibleProducts(products: Product[], boqType: BoqType): Product[] {
  return products.filter((p) => isEligible(p, boqType));
}

/** Text that is shaped like a code (full FUR-SE-04 or short SE-04), whether or not it is in the library. */
export function looksLikeCode(text: string): boolean {
  const t = text.trim().toUpperCase();
  return FULL_CODE.test(t) || SHORT_CODE.test(t);
}

export type TagResult =
  | { kind: 'code'; code: string }
  | { kind: 'unmatched'; label: string }
  | null;

export interface TagIndex {
  lookup(text: string): TagResult;
}

/** How drawing tags are compared: capitals, with runs of spaces (and spaces around / and -) made one. */
export function tagKey(text: string): string {
  return text.trim().toUpperCase().replace(/\s*([/-])\s*/g, '$1').replace(/\s+/g, ' ');
}

/**
 * Method A lookup. Exact (case-insensitive) matches only, no fuzzy matching:
 * - a full library code (FUR-SE-04),
 * - a short code (SE-04) read as <projectType>-SE-04,
 * - an entry in a product's drawingTags.
 * Code-shaped text that is not an eligible library code is reported as "not in library" with a reason.
 */
export function buildTagIndex(products: Product[], boqType: BoqType): TagIndex {
  const byCode = new Map(products.map((p) => [p.code.toUpperCase(), p]));
  const aliases = new Map<string, string>();
  for (const p of eligibleProducts(products, boqType)) {
    for (const t of p.drawingTags ?? []) {
      const k = tagKey(t);
      if (k && !aliases.has(k)) aliases.set(k, p.code);
    }
  }
  return {
    lookup(text: string): TagResult {
      const t = text.trim().toUpperCase();
      if (!t) return null;
      const alias = aliases.get(tagKey(t));
      if (alias) return { kind: 'code', code: alias };
      let full: string | null = null;
      if (FULL_CODE.test(t)) full = t;
      else if (SHORT_CODE.test(t)) full = `${boqType}-${t}`;
      if (!full) return null;
      const p = byCode.get(full);
      if (p && isEligible(p, boqType)) return { kind: 'code', code: p.code };
      if (!p) return { kind: 'unmatched', label: `${text.trim()} (no such code in the library)` };
      if (p.status === 'obsolete') return { kind: 'unmatched', label: `${p.code} (obsolete in the library)` };
      return { kind: 'unmatched', label: `${p.code} (a ${p.boqType} product, not this BOQ type)` };
    },
  };
}

/** Method B: a layer is a library layer when its name equals a product's cadBlockName or code. */
export function layerCode(layerName: string, products: Product[], boqType: BoqType): TagResult {
  const n = layerName.trim().toUpperCase();
  if (!n) return null;
  const p = products.find((x) => x.code.toUpperCase() === n || x.cadBlockName.trim().toUpperCase() === n);
  if (p && isEligible(p, boqType)) return { kind: 'code', code: p.code };
  if (p) return { kind: 'unmatched', label: `Layer ${layerName} (${p.status === 'obsolete' ? 'obsolete' : `a ${p.boqType} product`})` };
  if (looksLikeCode(n)) return { kind: 'unmatched', label: `Layer ${layerName} (no such code in the library)` };
  return null;
}
