import type { ReactNode } from 'react';
import { STEP_HELP } from '../../drawing/helpText';
import type { BoqType, Product } from '../../types';
import type { DrawingSession } from '../../drawing/types';

export interface StepProps {
  session: DrawingSession;
  update: (mutate: (s: DrawingSession) => void) => void;
  boqType: BoqType | null;
  products: Map<string, Product>;
  goTo: (step: number) => void;
}

export function HelpPanel({ step, children }: { step: number; children?: ReactNode }) {
  return (
    <details open className="rounded border border-slate-200 bg-band/30 text-sm">
      <summary className="cursor-pointer px-3 py-2 font-semibold text-navy">How this step works</summary>
      <div className="space-y-2 px-3 pb-3 text-slate-700">
        {STEP_HELP[step].map((p, i) => <p key={i}>{p}</p>)}
        {children}
      </div>
    </details>
  );
}

/** Main area with the help panel on the right. */
export function StepLayout({ step, help, children }: { step: number; help?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-0 flex-1 gap-3 p-3">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">{children}</div>
      <aside className="w-72 shrink-0 overflow-auto xl:w-80">
        <HelpPanel step={step}>{help}</HelpPanel>
      </aside>
    </div>
  );
}
