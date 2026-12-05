import type { Library, Line, Product } from '../types';
import { renderDescription } from './description';

function leadingNumber(hint: string): string {
  const m = /^\s*([\d.]+)/.exec(hint);
  return m ? m[1] : hint;
}

/** Template preview for the Library: sample size and variant, hint numbers in the slots, spec defaults with their hints. */
export function previewDescription(product: Product, library: Library): string {
  const eg = /e\.g\.\s*(.+)$/i.exec(product.varMeaning);
  const line: Line = {
    id: 'preview', code: product.code, label: product.item, nos: 1, measuredQty: null, rate: null,
    size: '1200 mm x 600 mm',
    variant: eg ? eg[1].trim() : product.varMeaning ? 'Sample variant' : '',
    slotValues: product.slotHints.map(leadingNumber),
    check: '',
  };
  const specSlotValues = Object.fromEntries(Object.entries(library.projectSpecHints).map(([k, v]) => [k, v.map(leadingNumber)]));
  return renderDescription(product, { spec: library.projectSpecDefaults, specSlotValues }, line).text;
}
