import { useState } from 'react';
import { useStore } from '../../store/store';
import { generateRooms } from '../../drawing/generate';
import { reviewRows, shown } from '../../drawing/workflow';
import { TYPE_CHOICES } from '../../lib/boqTypes';
import { StepLayout, type StepProps } from './common';

export function GenerateStep({ session, update, boqType, products }: StepProps) {
  const projects = useStore((s) => s.projects);
  const createProject = useStore((s) => s.createProject);
  const applyDrawing = useStore((s) => s.applyDrawing);
  const openProject = useStore((s) => s.openProject);
  const [error, setError] = useState<string | null>(null);
  if (!boqType || !session.target) return null;

  const rows = reviewRows(session.detections, session.rooms, products, boqType, session.threshold);
  const roomCount = new Set(rows.map((r) => r.room)).size;
  const t = session.target;
  const targetProject = t.kind === 'existing' ? projects.find((p) => p.id === t.projectId) : null;
  const targetFloor = t.kind === 'existing' ? targetProject?.floors.find((f) => f.id === t.floorId) : null;
  const done = session.status === 'done' && session.projectId && projects.some((p) => p.id === session.projectId);

  const type = boqType;
  function generate() {
    setError(null);
    try {
      let projectId: string;
      let floorId: string;
      if (t.kind === 'new') {
        projectId = createProject({ boqType: t.boqType, name: t.name.trim(), client: t.client.trim(), stage: 'Detailed', unitSystem: t.unitSystem, numberOfUnits: t.numberOfUnits }, { emptySpec: true, open: false });
        const p = useStore.getState().projects.find((x) => x.id === projectId);
        if (!p?.floors[0]) throw new Error('The new project could not be created.');
        floorId = p.floors[0].id;
      } else {
        if (!targetProject || !targetFloor) throw new Error('The chosen project or floor no longer exists. Go back to step 1 and choose again.');
        projectId = targetProject.id;
        floorId = targetFloor.id;
      }
      const rooms = generateRooms({
        detections: session.detections.filter((d) => shown(d, session.threshold)),
        rooms: session.rooms, products, boqType: type, fileName: session.fileName, page: session.page, sessionId: session.id,
      });
      // Check notes edited on the Review step.
      for (const r of rooms) for (const l of r.lines) {
        const note = session.rowNotes?.[`${r.name}|${l.code}`];
        if (note !== undefined) l.check = note.trim();
      }
      update((s) => { s.status = 'done'; s.projectId = projectId; s.floorId = floorId; });
      applyDrawing(projectId, floorId, rooms);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <StepLayout step={5}>
      <div className="max-w-2xl space-y-3 text-sm">
        <p className="text-base">
          <strong>{rows.length}</strong> line{rows.length === 1 ? '' : 's'} in <strong>{roomCount}</strong> room{roomCount === 1 ? '' : 's'} will be written to{' '}
          {t.kind === 'new'
            ? <>a new project <strong>{t.name || '(no name)'}</strong> ({TYPE_CHOICES.find((c) => c.code === t.boqType)?.name}), Ground Floor.</>
            : <><strong>{targetProject?.name}</strong>, {targetFloor?.name}. Rooms with the same name get the new lines added.</>}
        </p>
        <p>The project opens in the BOQ editor at that floor, at the BOQ stage, so the blanks are visible straight away.</p>
        {error && <p role="alert" className="text-check">{error}</p>}
        {done ? (
          <div className="rounded border border-green-300 bg-green-50 p-3">
            <p className="font-semibold text-green-800">This drawing has been turned into a BOQ.</p>
            <button type="button" className="btn-primary mt-2" onClick={() => openProject(session.projectId!, 'boq')}>Open the BOQ</button>
          </div>
        ) : (
          <button type="button" className="btn-primary" disabled={rows.length === 0} onClick={generate}>Generate BOQ</button>
        )}
        {rows.length === 0 && !done && <p className="text-check">There are no accepted symbols to write. Go back and accept symbols first.</p>}
      </div>
    </StepLayout>
  );
}
