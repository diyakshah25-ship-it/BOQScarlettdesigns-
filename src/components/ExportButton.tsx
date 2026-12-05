import type { Project } from '../types';

export function ExportButton(_props: { project: Project }) {
  return <button type="button" className="btn-primary btn-sm" disabled title="Available in a later stage">Export Excel</button>;
}
