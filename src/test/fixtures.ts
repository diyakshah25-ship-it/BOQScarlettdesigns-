import libraryJson from '../../seed/library.json';
import projectJson from '../../seed/project-mamta-verma.json';
import clausesJson from '../../seed/clauses.json';
import type { ClausesData, Library, Line } from '../types';
import { normalizeProject, productMap } from '../lib/projectIO';

export const library = libraryJson as unknown as Library;
export const clauses = clausesJson as unknown as ClausesData;
export const products = productMap(library.products);
export const seedProject = () => normalizeProject(projectJson, { specDefaults: library.projectSpecDefaults });

export function makeLine(partial: Partial<Line> = {}): Line {
  return {
    id: 'l1', code: 'FUR-SE-02', label: '', nos: null, measuredQty: null, rate: null,
    size: '', variant: '', slotValues: [], check: '', ...partial,
  };
}
