import { create } from 'zustand';
import { newId } from '../lib/ids';
import { deleteDrawingSession, getMeta, loadDrawingSessions, saveDrawingFile, saveDrawingSession, setMeta } from '../store/db';
import { forget } from './runtime';
import { DEFAULT_THRESHOLD, type DrawingSession, type DrawingTarget } from './types';

const TIP_KEY = 'drawingTipDismissed';
const SAVE_DELAY = 400;

interface DrawingState {
  loaded: boolean;
  sessions: DrawingSession[];
  /** The session the stepper shows; null = step 1 with no file yet. */
  activeId: string | null;
  /** Target chosen by the entry point before a file is picked (e.g. "Add from drawing" in a project). */
  preset: DrawingTarget | null;
  tipDismissed: boolean;
  storageError: string | null;

  load: () => Promise<void>;
  /** Start a new drawing (no file yet). */
  begin: (preset: DrawingTarget | null) => void;
  resume: (id: string) => void;
  create: (file: { name: string; size: number; data: ArrayBuffer }, pageCount: number, target: DrawingTarget | null) => Promise<string>;
  update: (id: string, mutate: (s: DrawingSession) => void) => void;
  discard: (id: string) => Promise<void>;
  dismissTip: () => void;
}

const timers = new Map<string, ReturnType<typeof setTimeout>>();

export const useDrawingStore = create<DrawingState>((set, get) => {
  function persist(s: DrawingSession) {
    const t = timers.get(s.id);
    if (t) clearTimeout(t);
    timers.set(s.id, setTimeout(() => {
      timers.delete(s.id);
      const current = get().sessions.find((x) => x.id === s.id);
      if (current) saveDrawingSession(current).catch((e) => set({ storageError: String(e) }));
    }, SAVE_DELAY));
  }

  // Save waiting changes straight away when the page is closed or refreshed.
  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', () => {
      for (const [id, t] of timers) {
        clearTimeout(t);
        const current = get().sessions.find((x) => x.id === id);
        if (current) void saveDrawingSession(current).catch(() => {});
      }
      timers.clear();
    });
  }

  return {
    loaded: false,
    sessions: [],
    activeId: null,
    preset: null,
    tipDismissed: false,
    storageError: null,

    load: async () => {
      try {
        const [sessions, tip] = await Promise.all([loadDrawingSessions(), getMeta<boolean>(TIP_KEY)]);
        set({ sessions, tipDismissed: !!tip, loaded: true });
      } catch (e) {
        set({ loaded: true, storageError: String(e) });
      }
    },

    begin: (preset) => set({ activeId: null, preset }),
    resume: (id) => set({ activeId: id, preset: null }),

    create: async (file, pageCount, target) => {
      const now = new Date().toISOString();
      const s: DrawingSession = {
        id: newId(), status: 'in-progress', createdAt: now, updatedAt: now,
        fileName: file.name, fileSize: file.size, pageCount, target, step: 0, page: 1,
        crop: null, colourFilter: null, rooms: [], detections: [], threshold: DEFAULT_THRESHOLD, scan: null,
      };
      // The file is stored only in this browser's IndexedDB.
      await saveDrawingFile(s.id, file.data);
      await saveDrawingSession(s);
      set((st) => ({ sessions: [...st.sessions, s], activeId: s.id, preset: null }));
      return s.id;
    },

    update: (id, mutate) => {
      const cur = get().sessions.find((s) => s.id === id);
      if (!cur) return;
      const next = structuredClone(cur);
      mutate(next);
      next.updatedAt = new Date().toISOString();
      set((st) => ({ sessions: st.sessions.map((s) => (s.id === id ? next : s)) }));
      persist(next);
    },

    discard: async (id) => {
      const t = timers.get(id);
      if (t) clearTimeout(t);
      timers.delete(id);
      forget(id);
      set((st) => ({ sessions: st.sessions.filter((s) => s.id !== id), activeId: st.activeId === id ? null : st.activeId }));
      await deleteDrawingSession(id);
    },

    dismissTip: () => {
      set({ tipDismissed: true });
      void setMeta(TIP_KEY, true);
    },
  };
});

export function useActiveSession(): DrawingSession | null {
  return useDrawingStore((s) => s.sessions.find((x) => x.id === s.activeId) ?? null);
}
