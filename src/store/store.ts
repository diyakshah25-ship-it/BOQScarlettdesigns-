import { create } from 'zustand';
import type { BoqType, Library, Product, Project, Stage, UnitSystem } from '../types';
import { deleteProjectRecord, loadAll, saveLibrary, saveProject } from './db';
import { seedLibrary, seedProject } from '../lib/seedData';
import { normalizeProject } from '../lib/projectIO';
import { upgradeLibrary } from '../lib/libraryUpgrade';
import { newId } from '../lib/ids';
import { addToFloor, type GeneratedRoom } from '../drawing/generate';

export type Screen = 'projects' | 'setup' | 'boq' | 'drawing' | 'drawingHelp' | 'library' | 'import';
export type SaveState = 'saved' | 'saving' | 'error';

const HISTORY_LIMIT = 50;
const COALESCE_MS = 1000;

interface History {
  past: Project[];
  future: Project[];
  lastKey?: string;
  lastAt?: number;
}

export interface NewProjectInput {
  boqType: BoqType;
  name: string;
  client: string;
  stage: Stage;
  unitSystem: UnitSystem;
  numberOfUnits: number;
}

interface State {
  ready: boolean;
  storageError: string | null;
  saveState: SaveState;
  library: Library;
  projects: Project[];
  currentProjectId: string | null;
  screen: Screen;
  history: Record<string, History>;
  /** Floor the BOQ screen should open on (set by Drawing → BOQ). */
  boqFloorId: string | null;

  init: () => Promise<void>;
  setScreen: (s: Screen) => void;
  openProject: (id: string, screen?: Screen) => void;
  createProject: (input: NewProjectInput, opts?: { emptySpec?: boolean; open?: boolean }) => string;
  /** Write Drawing → BOQ rooms into a floor, switch the project to the BOQ (Detailed) stage and open it there. */
  applyDrawing: (projectId: string, floorId: string, rooms: GeneratedRoom[]) => void;
  duplicateProject: (id: string) => void;
  deleteProject: (id: string) => void;
  importProject: (raw: unknown) => string;
  /** Apply a mutation to a copy of a project; pass a coalesceKey so rapid typing in one field becomes one undo step. */
  updateProject: (id: string, mutate: (p: Project) => void, coalesceKey?: string) => void;
  undo: () => void;
  redo: () => void;
  updateLibrary: (mutate: (lib: Library) => void) => void;
  upsertProduct: (product: Product, previousCode?: string) => void;
  deleteProduct: (code: string) => void;
  replaceLibrary: (lib: Library) => void;
  resetLibrary: () => void;
}

const LAST_KEY = 'boq-builder:lastProject';
function rememberProject(id: string) {
  try { localStorage.setItem(LAST_KEY, id); } catch { /* not critical */ }
}
function recallProject(): string | null {
  try { return localStorage.getItem(LAST_KEY); } catch { return null; }
}

function storageMessage(e: unknown): string {
  const detail = e instanceof Error ? e.message : String(e);
  return `Browser storage is unavailable, so changes will not be saved after you close this tab. (${detail}) Export your project JSON to keep a copy.`;
}

export const useStore = create<State>((set, get) => {
  async function persistProject(p: Project) {
    set({ saveState: 'saving' });
    try {
      await saveProject(p);
      set({ saveState: 'saved' });
    } catch (e) {
      set({ saveState: 'error', storageError: storageMessage(e) });
    }
  }

  async function persistLibrary(lib: Library) {
    set({ saveState: 'saving' });
    try {
      await saveLibrary(lib);
      set({ saveState: 'saved' });
    } catch (e) {
      set({ saveState: 'error', storageError: storageMessage(e) });
    }
  }

  function addProject(p: Project) {
    set((s) => ({ projects: [...s.projects, p] }));
    void persistProject(p);
  }

  return {
    ready: false,
    storageError: null,
    saveState: 'saved',
    library: seedLibrary(),
    projects: [],
    currentProjectId: null,
    screen: 'projects',
    history: {},
    boqFloorId: null,

    init: async () => {
      try {
        const loaded = await loadAll();
        const { projects } = loaded;
        let library = loaded.library;
        if (!library) {
          const lib = seedLibrary();
          const proj = seedProject();
          await saveLibrary(lib);
          await saveProject(proj);
          set({ library: lib, projects: [proj], ready: true });
        } else {
          // A newer seed library (new BOQ types or products) is merged in once; the office's own edits are kept.
          const upgraded = upgradeLibrary(library, seedLibrary());
          if (upgraded) {
            library = upgraded.library;
            await saveLibrary(library);
          }
          const last = recallProject();
          const open = projects.some((p) => p.id === last) ? last : null;
          set({ library, projects, ready: true, currentProjectId: open, screen: open ? 'boq' : 'projects' });
        }
      } catch (e) {
        set({ library: seedLibrary(), projects: [seedProject()], ready: true, storageError: storageMessage(e), saveState: 'error' });
      }
    },

    setScreen: (screen) => set({ screen }),
    openProject: (id, screen = 'boq') => {
      rememberProject(id);
      set({ currentProjectId: id, screen });
    },

    createProject: (input, opts = {}) => {
      const lib = get().library;
      // Drawing → BOQ starts with every spec empty: the office defaults only show as hints on Setup.
      const spec = opts.emptySpec
        ? { PLY: '', FOAM: '', VENEER: '', POLISH: '', COATS: '', TOP: '' }
        : { ...lib.projectSpecDefaults };
      const p = normalizeProject({
        ...input,
        preparedBy: 'Scarlett Designs',
        spec,
        floors: [{ name: 'Ground Floor', rooms: [] }],
      });
      addProject(p);
      if (opts.open !== false) {
        rememberProject(p.id);
        set({ currentProjectId: p.id, screen: 'setup' });
      }
      return p.id;
    },

    applyDrawing: (projectId, floorId, rooms) => {
      get().updateProject(projectId, (p) => {
        const floor = p.floors.find((f) => f.id === floorId) ?? p.floors[0];
        if (!floor) return;
        addToFloor(floor, rooms);
        p.stage = 'Detailed';
      });
      rememberProject(projectId);
      set({ currentProjectId: projectId, screen: 'boq', boqFloorId: floorId });
    },

    duplicateProject: (id) => {
      const src = get().projects.find((p) => p.id === id);
      if (!src) return;
      const copy = normalizeProject({ ...src, name: `${src.name} (copy)`, updatedAt: new Date().toISOString() }, { freshIds: true });
      addProject(copy);
    },

    deleteProject: (id) => {
      set((s) => ({
        projects: s.projects.filter((p) => p.id !== id),
        currentProjectId: s.currentProjectId === id ? null : s.currentProjectId,
        screen: s.currentProjectId === id ? 'projects' : s.screen,
      }));
      deleteProjectRecord(id).catch((e) => set({ saveState: 'error', storageError: storageMessage(e) }));
    },

    importProject: (raw) => {
      const exists = (id: unknown) => get().projects.some((p) => p.id === id);
      const obj = raw as { id?: unknown };
      // Keep ids on a clean round-trip; give fresh ids if the project is already here, so nothing is overwritten.
      const p = normalizeProject(raw, { freshIds: exists(obj?.id), specDefaults: get().library.projectSpecDefaults });
      addProject(p);
      return p.id;
    },

    updateProject: (id, mutate, coalesceKey) => {
      const current = get().projects.find((p) => p.id === id);
      if (!current) return;
      const next = structuredClone(current);
      mutate(next);
      next.updatedAt = new Date().toISOString();

      const now = Date.now();
      const h = get().history[id] ?? { past: [], future: [] };
      const coalesce = coalesceKey != null && h.lastKey === coalesceKey && now - (h.lastAt ?? 0) < COALESCE_MS;
      const past = coalesce ? h.past : [...h.past, current].slice(-HISTORY_LIMIT);

      set((s) => ({
        projects: s.projects.map((p) => (p.id === id ? next : p)),
        history: { ...s.history, [id]: { past, future: [], lastKey: coalesceKey, lastAt: now } },
      }));
      void persistProject(next);
    },

    undo: () => {
      const id = get().currentProjectId;
      if (!id) return;
      const h = get().history[id];
      const current = get().projects.find((p) => p.id === id);
      if (!h || h.past.length === 0 || !current) return;
      const prev = h.past[h.past.length - 1];
      set((s) => ({
        projects: s.projects.map((p) => (p.id === id ? prev : p)),
        history: { ...s.history, [id]: { past: h.past.slice(0, -1), future: [current, ...h.future] } },
      }));
      void persistProject(prev);
    },

    redo: () => {
      const id = get().currentProjectId;
      if (!id) return;
      const h = get().history[id];
      const current = get().projects.find((p) => p.id === id);
      if (!h || h.future.length === 0 || !current) return;
      const next = h.future[0];
      set((s) => ({
        projects: s.projects.map((p) => (p.id === id ? next : p)),
        history: { ...s.history, [id]: { past: [...h.past, current], future: h.future.slice(1) } },
      }));
      void persistProject(next);
    },

    updateLibrary: (mutate) => {
      const next = structuredClone(get().library);
      mutate(next);
      set({ library: next });
      void persistLibrary(next);
    },

    upsertProduct: (product, previousCode) => {
      get().updateLibrary((lib) => {
        const idx = lib.products.findIndex((p) => p.code === (previousCode ?? product.code));
        if (idx >= 0) lib.products[idx] = product;
        else lib.products.push(product);
      });
    },

    deleteProduct: (code) => {
      get().updateLibrary((lib) => {
        lib.products = lib.products.filter((p) => p.code !== code);
      });
    },

    replaceLibrary: (incoming) => {
      const lib = structuredClone(incoming);
      // Products still used on a line but missing from the imported library are kept.
      const used = usedCodes(get().projects);
      const codes = new Set(lib.products.map((p) => p.code));
      for (const p of get().library.products) {
        if (!codes.has(p.code) && used.has(p.code)) lib.products.push(p);
      }
      set({ library: lib });
      void persistLibrary(lib);
    },

    resetLibrary: () => {
      const lib = seedLibrary();
      // Products added since seeding that are still used on a line are kept, so no project loses its items.
      const used = usedCodes(get().projects);
      const seedCodes = new Set(lib.products.map((p) => p.code));
      for (const p of get().library.products) {
        if (!seedCodes.has(p.code) && used.has(p.code)) lib.products.push(p);
      }
      set({ library: lib });
      void persistLibrary(lib);
    },
  };
});

export function useCurrentProject(): Project | null {
  return useStore((s) => s.projects.find((p) => p.id === s.currentProjectId) ?? null);
}

export function canUndo(s: State): boolean {
  const id = s.currentProjectId;
  return !!id && (s.history[id]?.past.length ?? 0) > 0;
}

export function canRedo(s: State): boolean {
  const id = s.currentProjectId;
  return !!id && (s.history[id]?.future.length ?? 0) > 0;
}

export function usedCodes(projects: Project[]): Set<string> {
  const codes = new Set<string>();
  for (const p of projects) for (const f of p.floors) for (const r of f.rooms) for (const l of r.lines) codes.add(l.code);
  return codes;
}

export { newId };
