import libraryJson from '../../seed/library.json';
import projectJson from '../../seed/project-mamta-verma.json';
import clausesJson from '../../seed/clauses.json';
import type { ClausesData, Library, Project } from '../types';
import { normalizeProject } from './projectIO';

export const seedClauses = clausesJson as unknown as ClausesData;

export function seedLibrary(): Library {
  return structuredClone(libraryJson) as unknown as Library;
}

export function seedProject(): Project {
  return normalizeProject(structuredClone(projectJson), { freshIds: true, specDefaults: seedLibrary().projectSpecDefaults });
}
