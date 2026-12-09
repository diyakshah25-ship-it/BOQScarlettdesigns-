import type { BoqType, Stage } from '../types';

const TITLES: Record<BoqType, string> = {
  FUR: 'FURNITURE',
  STR: 'STRUCTURE & CIVIL',
  FIN: 'CIVIL FINISHES',
  LND: 'LANDSCAPE',
  MEP: 'MEPF',
};

export function boqTypeTitle(t: BoqType): string {
  return TITLES[t];
}

const STAGE_LABELS: Record<Stage, string> = {
  Tentative: 'Cost Estimate',
  Detailed: 'BOQ',
};

/** What the office calls each stage. The stored values stay 'Tentative' / 'Detailed'. */
export function stageLabel(s: Stage): string {
  return STAGE_LABELS[s];
}

/** Document title, e.g. "FURNITURE COST ESTIMATE" or "FURNITURE BOQ". */
export function documentTitle(t: BoqType, s: Stage): string {
  return `${TITLES[t]} ${STAGE_LABELS[s].toUpperCase()}`;
}

function parts(iso: string): [string, string, string] {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return [d ?? '', m ?? '', y ?? ''];
}

/** dd-mm-yyyy */
export function formatDateDash(iso: string): string {
  return parts(iso).join('-');
}

/** dd.mm.yyyy */
export function formatDateDots(iso: string): string {
  return parts(iso).join('.');
}
