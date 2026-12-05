import type { Line, Product, Project, SpecKey } from '../types';

const SLOT_TOKEN = '[__]';
const SENTINEL = '\u0000SPEC_SLOT\u0000';
const SPEC_KEYS: SpecKey[] = ['PLY', 'FOAM', 'VENEER', 'POLISH', 'COATS', 'TOP'];

/** Fill a spec value's own [__] slots from the project's specSlotValues; unfilled ones become a sentinel. */
function resolveSpecValue(value: string, slotValues: string[] | undefined): string {
  let i = 0;
  return value.split(SLOT_TOKEN).map((part, idx) => {
    if (idx === 0) return part;
    const filled = slotValues?.[i];
    i++;
    return (filled && filled.trim() !== '' ? filled : SENTINEL) + part;
  }).join('');
}

function collapseSpaces(text: string): string {
  return text.replace(/ {2,}/g, ' ');
}

/** A spec value with its own [__] filled where the project has values; unfilled ones stay as [__]. */
export function resolvedSpecText(value: string, slotValues: string[] | undefined): string {
  return resolveSpecValue(value, slotValues).split(SENTINEL).join(SLOT_TOKEN);
}

export interface DescriptionResult {
  text: string;
  unfilledCount: number;
  overridden: boolean;
}

export function countSpecUnfilled(spec: Record<SpecKey, string>, specSlotValues: Record<string, string[]>): number {
  let count = 0;
  for (const key of SPEC_KEYS) {
    const resolved = resolveSpecValue(spec[key] ?? '', specSlotValues?.[key]);
    count += (resolved.match(new RegExp(SENTINEL, 'g')) ?? []).length;
  }
  return count;
}

export function renderDescription(
  product: Product,
  project: Pick<Project, 'spec' | 'specSlotValues'>,
  line: Line
): DescriptionResult {
  if (line.descriptionOverride != null) {
    return { text: line.descriptionOverride, unfilledCount: 0, overridden: true };
  }

  let text = product.template;
  let unfilledCount = 0;

  // 1. Project spec values, each resolved from its own [__] first.
  for (const key of SPEC_KEYS) {
    const token = `{${key}}`;
    if (!text.includes(token)) continue;
    const resolved = resolveSpecValue(project.spec[key] ?? '', project.specSlotValues?.[key]);
    text = text.split(token).join(resolved);
  }
  // Unfilled spec-level slots are counted once per project (Setup), not per line.

  // 2. {SIZE} and {VAR}.
  if (text.includes('{SIZE}')) {
    const sizeText = line.size.trim() !== '' ? line.size : '[size]';
    if (sizeText === '[size]') unfilledCount++;
    text = text.split('{SIZE}').join(sizeText);
  }
  if (text.includes('{VAR}')) {
    const varText = line.variant.trim() !== '' ? line.variant : '[variant]';
    if (varText === '[variant]') unfilledCount++;
    text = text.split('{VAR}').join(varText);
  }

  // 3. Remaining [__] slots, in order, from line.slotValues.
  let slotIndex = 0;
  text = text.split(SLOT_TOKEN).map((part, idx) => {
    if (idx === 0) return part;
    const filled = line.slotValues[slotIndex];
    slotIndex++;
    if (filled && filled.trim() !== '') return filled + part;
    unfilledCount++;
    return SLOT_TOKEN + part;
  }).join('');

  // Put back unfilled spec-level slots as the literal [__] text.
  text = text.split(SENTINEL).join(SLOT_TOKEN);
  text = collapseSpaces(text);

  return { text, unfilledCount, overridden: false };
}

export type DescriptionSegment =
  | { type: 'text'; value: string }
  | { type: 'size'; value: string }
  | { type: 'variant'; value: string; placeholder: string }
  | { type: 'slot'; value: string; hint: string; slotIndex: number }
  | { type: 'specSlot' };

/** Like renderDescription, but returns segments so the editor can render inline inputs for unfilled fields. */
export function descriptionSegments(product: Product, project: Pick<Project, 'spec' | 'specSlotValues'>, line: Line): DescriptionSegment[] {
  let text = product.template;

  for (const key of SPEC_KEYS) {
    const token = `{${key}}`;
    if (!text.includes(token)) continue;
    const resolved = resolveSpecValue(project.spec[key] ?? '', project.specSlotValues?.[key]);
    text = text.split(token).join(resolved);
  }

  const segments: DescriptionSegment[] = [];
  let slotIndex = 0;
  const pattern = new RegExp(`(\\{SIZE\\}|\\{VAR\\}|\\[__\\]|${SENTINEL})`);
  for (const part of text.split(pattern)) {
    if (part === '{SIZE}') {
      segments.push({ type: 'size', value: line.size });
    } else if (part === '{VAR}') {
      segments.push({ type: 'variant', value: line.variant, placeholder: product.varMeaning });
    } else if (part === SLOT_TOKEN) {
      segments.push({ type: 'slot', value: line.slotValues[slotIndex] ?? '', hint: product.slotHints[slotIndex] ?? '', slotIndex });
      slotIndex++;
    } else if (part === SENTINEL) {
      segments.push({ type: 'specSlot' });
    } else if (part !== '') {
      segments.push({ type: 'text', value: collapseSpaces(part) });
    }
  }
  return segments;
}

/** Number of [__] slots in a product template (per-line slots only, not spec-level ones). */
export function templateSlotCount(template: string): number {
  return template.split(SLOT_TOKEN).length - 1;
}
