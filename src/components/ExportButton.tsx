import { useState } from 'react';
import { stageLabel } from '../lib/format';
import { useStore } from '../store/store';
import { saveFile } from './download';
import type { Project } from '../types';

export function ExportButton({ project }: { project: Project }) {
  const library = useStore((s) => s.library);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      const { exportXlsx } = await import('../lib/exportXlsx');
      const { buffer, fileName } = await exportXlsx(project, library);
      await saveFile(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), fileName);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" className="btn-primary btn-sm" disabled={busy} onClick={() => void run()}>
        {busy ? 'Exporting…' : `Export Excel (${stageLabel(project.stage)})`}
      </button>
      {error && <span role="alert" className="text-xs text-check">Export failed: {error}</span>}
    </span>
  );
}
