import Dexie, { type Table } from 'dexie';
import type { Library, Project } from '../types';
import type { DrawingSession } from '../drawing/types';

interface DrawingFileRecord {
  id: string;
  data: ArrayBuffer;
}

interface MetaRecord {
  key: string;
  value: unknown;
}

class BoqDb extends Dexie {
  projects!: Table<Project, string>;
  meta!: Table<MetaRecord, string>;
  drawingSessions!: Table<DrawingSession, string>;
  drawingFiles!: Table<DrawingFileRecord, string>;

  constructor() {
    super('boq-builder');
    this.version(1).stores({ projects: 'id, updatedAt', meta: 'key' });
    // Drawing → BOQ: sessions (small) and the PDF bytes (kept apart so listing sessions stays fast).
    this.version(2).stores({ projects: 'id, updatedAt', meta: 'key', drawingSessions: 'id, updatedAt, status', drawingFiles: 'id' });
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

export async function getMeta<T>(key: string): Promise<T | undefined> {
  return (await db.meta.get(key))?.value as T | undefined;
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  await db.meta.put({ key, value });
}

export async function loadDrawingSessions(): Promise<DrawingSession[]> {
  return db.drawingSessions.toArray();
}

export async function saveDrawingSession(s: DrawingSession): Promise<void> {
  await db.drawingSessions.put(s);
}

export async function deleteDrawingSession(id: string): Promise<void> {
  await db.transaction('rw', db.drawingSessions, db.drawingFiles, async () => {
    await db.drawingSessions.delete(id);
    await db.drawingFiles.delete(id);
  });
}

export async function saveDrawingFile(id: string, data: ArrayBuffer): Promise<void> {
  await db.drawingFiles.put({ id, data });
}

export async function loadDrawingFile(id: string): Promise<ArrayBuffer | undefined> {
  return (await db.drawingFiles.get(id))?.data;
}
