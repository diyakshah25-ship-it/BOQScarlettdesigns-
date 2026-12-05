import { beforeEach, describe, expect, it } from 'vitest';
import { useStore } from './store';
import { db, loadAll } from './db';
import { normalizeProject } from '../lib/projectIO';

async function freshStore() {
  await db.delete();
  await db.open();
  useStore.setState({ ready: false, projects: [], currentProjectId: null, history: {}, storageError: null });
  await useStore.getState().init();
}

const flush = () => new Promise((r) => setTimeout(r, 30));

describe('store', () => {
  beforeEach(freshStore);

  it('seeds the library and the test project on first run', async () => {
    const s = useStore.getState();
    expect(s.library.products).toHaveLength(98);
    expect(s.projects).toHaveLength(1);
    expect(s.projects[0].name).toBe('Mamta Verma Residence');
    const stored = await loadAll();
    expect(stored.library?.products).toHaveLength(98);
    expect(stored.projects).toHaveLength(1);
  });

  it('keeps at least 20 undo steps and redoes them', () => {
    const id = useStore.getState().projects[0].id;
    useStore.getState().openProject(id);
    for (let i = 1; i <= 25; i++) {
      useStore.getState().updateProject(id, (p) => { p.floors[0].rooms[0].lines[0].rate = i; });
    }
    const rate = () => useStore.getState().projects[0].floors[0].rooms[0].lines[0].rate;
    expect(rate()).toBe(25);
    for (let i = 0; i < 20; i++) useStore.getState().undo();
    expect(rate()).toBe(5);
    for (let i = 0; i < 3; i++) useStore.getState().redo();
    expect(rate()).toBe(8);
  });

  it('merges rapid typing in one field into a single undo step', () => {
    const id = useStore.getState().projects[0].id;
    useStore.getState().openProject(id);
    for (const v of ['G', 'Gr', 'Gre']) useStore.getState().updateProject(id, (p) => { p.spec.PLY = v; }, 'spec:PLY');
    useStore.getState().undo();
    expect(useStore.getState().projects[0].spec.PLY).toBe('Green/ Century/ equivalent make');
  });

  it('persists edits so they survive a reload', async () => {
    const id = useStore.getState().projects[0].id;
    useStore.getState().updateProject(id, (p) => { p.floors[0].rooms[0].lines[0].measuredQty = 84; });
    await flush();
    useStore.setState({ ready: false, projects: [], history: {} });
    await useStore.getState().init();
    expect(useStore.getState().projects[0].floors[0].rooms[0].lines[0].measuredQty).toBe(84);
  });

  it('round-trips project JSON without loss', () => {
    const p = useStore.getState().projects[0];
    const again = normalizeProject(JSON.parse(JSON.stringify(p)));
    expect(again).toEqual(p);
  });

  it('imports a project JSON as a copy when the same id already exists', () => {
    const p = useStore.getState().projects[0];
    const newId = useStore.getState().importProject(JSON.parse(JSON.stringify(p)));
    expect(newId).not.toBe(p.id);
    expect(useStore.getState().projects).toHaveLength(2);
  });

  it('library reset keeps products that are still used on a line', async () => {
    const s = useStore.getState();
    const custom = { ...s.library.products[0], code: 'FUR-SP-90', item: 'Custom' };
    s.upsertProduct(custom);
    s.updateProject(s.projects[0].id, (p) => { p.floors[0].rooms[0].lines[0].code = 'FUR-SP-90'; });
    s.upsertProduct({ ...custom, code: 'FUR-SP-91' });
    useStore.getState().resetLibrary();
    const codes = useStore.getState().library.products.map((p) => p.code);
    expect(codes).toContain('FUR-SP-90');
    expect(codes).not.toContain('FUR-SP-91');
    expect(codes).toHaveLength(99);
  });
});
