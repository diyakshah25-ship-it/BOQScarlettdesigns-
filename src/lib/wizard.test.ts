import { describe, expect, it } from 'vitest';
import { buildWizardTemplate, groupLetters, questionsFor, suggestNextCode, validateCode } from './wizard';
import { clauses, library } from '../test/fixtures';

describe('new-product wizard', () => {
  it('builds the Nesting side table example exactly', () => {
    const qs = questionsFor(clauses, 'Tables');
    const pick = (q: string, a: string) => [qs.findIndex((x) => x.q === q), a] as const;
    const answers = Object.fromEntries([
      pick('Base?', 'Teakwood base'), pick('Top?', 'Veneer'), pick('Edge beading?', 'Yes'), pick('Drawers?', 'No'), pick('Finish?', 'Polish'),
    ]);
    const { template, slotHints } = buildWizardTemplate(clauses, 'Tables', 'Nesting side table', answers);
    expect(template).toBe(
      'Providing and fixing Nesting side table of size: {SIZE} as per the design drawing. The base shall be made of teakwood sections as per the design. The unit shall be made from [__] mm thk plywood of {PLY}. The top shall be cladded with {VENEER}. All edges shall have 1st quality BTC teakwood edge beading of thickness of the edges as per design. All exposed wooden and veneer surfaces shall be finished with {COATS} spray coats of first quality {POLISH} of approved shade and tint, complete as per the instructions given by the Architect.'
    );
    expect(slotHints).toEqual(['18 mm']);
  });

  it('uses the bought-out opening and de-duplicates clauses', () => {
    const { template } = buildWizardTemplate(clauses, 'Tables', 'Stool', { 0: 'Bought-out', 1: 'Veneer' });
    expect(template.startsWith('Supplying and placing bought-out Stool of size: {SIZE},')).toBe(true);
    const twice = buildWizardTemplate(clauses, 'Tables', 'Desk', { 0: 'Plywood carcass', 1: 'Veneer' });
    expect(twice.template.match(/\[__\] mm thk plywood/g)).toHaveLength(1);
    expect(twice.slotHints).toEqual(['18 mm']);
  });

  it('falls back to the _default question set', () => {
    expect(questionsFor(clauses, 'Mirrors')).toBe(clauses.questionSets._default);
  });
});

describe('codes', () => {
  it('validates pattern and uniqueness', () => {
    expect(validateCode('FUR-SU-99', library.products)).toBeNull();
    expect(validateCode('FUR-SU-01', library.products)).toMatch(/already used/);
    expect(validateCode('FUR-SU-01', library.products, 'FUR-SU-01')).toBeNull();
    for (const bad of ['FUR-SU-1', 'fur-su-01', 'ABC-SU-01', 'FUR-S1-01', 'FUR-SU-001']) {
      expect(validateCode(bad, library.products)).toMatch(/must look like/);
    }
  });

  it('suggests the next free number in a group', () => {
    const tables = library.products.filter((p) => p.code.startsWith('FUR-TB-')).map((p) => Number(p.code.slice(-2)));
    const expected = `FUR-TB-${String(Math.max(...tables) + 1).padStart(2, '0')}`;
    expect(suggestNextCode('FUR', 'TB', library.products)).toBe(expected);
    expect(suggestNextCode('FIN', 'ZZ', library.products)).toBe('FIN-ZZ-01');
    expect(groupLetters('FUR', 'Storage & units')).toBe('SU');
    expect(validateCode(suggestNextCode('FUR', 'TB', library.products)!, library.products)).toBeNull();
  });
});
