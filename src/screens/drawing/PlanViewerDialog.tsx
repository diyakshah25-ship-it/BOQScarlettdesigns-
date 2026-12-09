import { useDrawingStore } from '../../drawing/sessionStore';
import { Modal } from '../../components/ui';
import type { Line } from '../../types';
import { PlanView } from './PlanView';

/** Read-only plan for a BOQ line made by Drawing → BOQ, with that line's symbols highlighted. */
export function PlanViewerDialog({ line, onClose }: { line: Line; onClose: () => void }) {
  const sessionId = line.sourceDrawing?.sessionId;
  const session = useDrawingStore((s) => s.sessions.find((x) => x.id === sessionId));
  const ids = new Set(line.detectionIds ?? []);
  const dets = session?.detections.filter((d) => ids.has(d.id)) ?? [];

  return (
    <Modal title={`${line.code} on ${line.sourceDrawing?.fileName ?? 'the drawing'}`} onClose={onClose} wide>
      {!session ? (
        <p className="text-sm text-slate-600">The drawing for this line is no longer stored in this browser, so it cannot be shown. ({line.detectionSummary || `${ids.size} symbols`} from {line.sourceDrawing?.fileName}, page {line.sourceDrawing?.page}.)</p>
      ) : (
        <div className="h-[70vh]">
          <PlanView sessionId={session.id} page={line.sourceDrawing?.page ?? session.page} mode="none"
            label={`${dets.length} symbol${dets.length === 1 ? '' : 's'} highlighted${line.detectionSummary ? ` (${line.detectionSummary})` : ''}. Read only.`}
            overlay={(c) => dets.map((d) => {
              const [x, y, w, h] = c.rect(d.bbox);
              return <rect key={d.id} x={x - 4 * c.unit} y={y - 4 * c.unit} width={w + 8 * c.unit} height={h + 8 * c.unit} fill="rgba(192,0,0,0.12)" stroke="#c00000" strokeWidth={2.5 * c.unit} />;
            })}
          />
        </div>
      )}
    </Modal>
  );
}
