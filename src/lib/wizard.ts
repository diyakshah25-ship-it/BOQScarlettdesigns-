import type { BoqType, ClausesData, Product } from '../types';

export const GROUPS: Record<BoqType, { letters: string; name: string }[]> = {
  FUR: [
    { letters: 'SE', name: 'Seating' }, { letters: 'TB', name: 'Tables' }, { letters: 'BD', name: 'Beds' },
    { letters: 'SU', name: 'Storage & units' }, { letters: 'PN', name: 'Panelling & trims' }, { letters: 'MR', name: 'Mirrors' },
    { letters: 'KT', name: 'Kitchen' }, { letters: 'LD', name: 'Lighting & decor' }, { letters: 'MF', name: 'Metal fabrication' },
    { letters: 'BO', name: 'Bought-out' }, { letters: 'SP', name: 'Special' },
  ],
  STR: [
    { letters: 'EW', name: 'Earthwork' }, { letters: 'CC', name: 'Plain concrete' }, { letters: 'RC', name: 'RCC' },
    { letters: 'ST', name: 'Steel' }, { letters: 'MS', name: 'Masonry' }, { letters: 'PL', name: 'Plaster' },
  ],
  FIN: [
    { letters: 'FL', name: 'Flooring' }, { letters: 'WT', name: 'Wall tiles' }, { letters: 'SN', name: 'Stone work' },
    { letters: 'RF', name: 'Roofing' }, { letters: 'FC', name: 'Facade & railing' }, { letters: 'DR', name: 'Doors' },
    { letters: 'WN', name: 'Windows' }, { letters: 'CL', name: 'False ceiling' }, { letters: 'WF', name: 'Wall finishes' },
    { letters: 'WP', name: 'Waterproofing' },
  ],
  LND: [
    { letters: 'SL', name: 'Soft landscape' }, { letters: 'HL', name: 'Hard landscape' }, { letters: 'WF', name: 'Water features' },
    { letters: 'IR', name: 'Irrigation' }, { letters: 'FT', name: 'Features' },
  ],
  MEP: [{ letters: 'XX', name: 'To be added' }],
};

export const CODE_PATTERN = /^(FUR|STR|FIN|LND|MEP)-[A-Z]{2}-\d{2}$/;

export function groupLetters(boqType: BoqType, group: string): string | undefined {
  return GROUPS[boqType].find((g) => g.name === group)?.letters;
}

/** Returns an error message, or null when the code is valid and not used by another product. */
export function validateCode(code: string, products: Product[], ownCode?: string): string | null {
  if (!CODE_PATTERN.test(code)) return 'Code must look like FUR-SU-01: type (FUR, STR, FIN, LND or MEP), two capital letters, two digits.';
  if (code !== ownCode && products.some((p) => p.code === code)) return `${code} is already used by another product.`;
  return null;
}

/** Next number after the highest one used in the group, e.g. FUR-TB-13 when FUR-TB-12 is the last. */
export function suggestNextCode(boqType: BoqType, letters: string, products: Product[]): string | null {
  const prefix = `${boqType}-${letters}-`;
  let max = 0;
  for (const p of products) {
    if (p.code.startsWith(prefix)) {
      const n = Number(p.code.slice(prefix.length));
      if (Number.isFinite(n)) max = Math.max(max, n);
    }
  }
  if (max >= 99) return null;
  return `${prefix}${String(max + 1).padStart(2, '0')}`;
}

export function questionsFor(clauses: ClausesData, group: string) {
  return clauses.questionSets[group] ?? clauses.questionSets._default ?? [];
}

/**
 * Build a template from wizard answers: the opening (bought-out if any answer is BOUGHT_OUT) with {ITEM} replaced,
 * then the chosen clauses in question order without repeats. Hints of the chosen clauses become slotHints.
 */
export function buildWizardTemplate(clauses: ClausesData, group: string, item: string, answers: Record<number, string>): { template: string; slotHints: string[] } {
  const questions = questionsFor(clauses, group);
  const byId = new Map(clauses.clauses.map((c) => [c.id, c]));
  let boughtOut = false;
  const ids: string[] = [];
  questions.forEach((q, i) => {
    const choice = answers[i];
    if (choice == null) return;
    const mapped = q.options[choice];
    if (mapped === 'BOUGHT_OUT') boughtOut = true;
    else if (Array.isArray(mapped)) for (const id of mapped) if (!ids.includes(id)) ids.push(id);
  });
  const opening = (boughtOut ? clauses.opening.boughtOut : clauses.opening.made).split('{ITEM}').join(item);
  const chosen = ids.map((id) => byId.get(id)).filter((c) => c != null);
  return {
    template: [opening, ...chosen.map((c) => c.text)].join(' '),
    slotHints: chosen.flatMap((c) => c.hints ?? []),
  };
}
