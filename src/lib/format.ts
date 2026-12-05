import type { BoqType } from '../types';

const TITLES: Record<BoqType, string> = {
  FUR: 'FURNITURE',
  STR: 'STRUCTURE & CIVIL',
  FIN: 'CIVIL FINISHES',
  MEP: 'MEPF',
};

export function boqTypeTitle(t: BoqType): string {
  return TITLES[t];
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
