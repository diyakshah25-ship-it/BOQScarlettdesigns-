import Dexie, { type Table } from 'dexie';
import type { Library, Project } from '../types';

interface MetaRecord {
  key: string;
  value: unknown;
}

class BoqDb extends Dexie {
  projects!: Table<Project, string>;
  meta!: Table<MetaRecord, string>;

  constructor() {
    super('boq-builder');
    this.version(1).stores({ projects: 'id, updatedAt', meta: 'key' });
  }
}

export const db = new BoqDb();

export async function loadAll(): Promise<{ library: Library | null; projects: Project[] }> {
  const [libRec, projects] = await Promise.all([db.meta.get('library'), db.projects.toArray()]);
  return { library: (libRec?.value as Library) ?? null, projects };
}

export async function saveLibrary(library: Library): Promise<void> {
  await db.meta.put({ key: 'library', value: library });
}

export async function saveProject(project: Project): Promise<void> {
  await db.projects.put(project);
}

export async function deleteProjectRecord(id: string): Promise<void> {
  await db.projects.delete(id);
}
