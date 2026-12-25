import { useEffect, useId, useRef, useState, type InputHTMLAttributes, type ReactNode } from 'react';

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal?.();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className={`m-auto rounded-lg border border-slate-300 p-0 shadow-xl backdrop:bg-slate-900/40 ${wide ? 'w-[min(960px,95vw)]' : 'w-[min(560px,95vw)]'}`}
    >
      <div className="flex items-center justify-between border-b border-slate-200 bg-navy px-4 py-2 text-white">
        <h2 id={titleId} className="text-base font-semibold">{title}</h2>
        <button type="button" className="rounded px-2 text-lg leading-none hover:bg-white/10" aria-label="Close" onClick={onClose}>×</button>
      </div>
      <div className="max-h-[80vh] overflow-auto p-4">{children}</div>
    </dialog>
  );
}

export function Field({ label, children, hint }: { label: string; children: (id: string) => ReactNode; hint?: string }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="label">{label}</label>
      {children(id)}
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

/** Number input that stores null when empty. */
/**
 * A number box that the mouse wheel and arrow keys cannot change: a text box that accepts only digits
 * (and one decimal point unless `integer`). Commas may be typed and are ignored. Empty is null.
 */
export function NumberInput({ value, onChange, className = 'input', integer, onBlur, ...rest }: {
  value: number | null;
  onChange: (v: number | null) => void;
  className?: string;
  integer?: boolean;
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type' | 'min' | 'max' | 'step'>) {
  // What is being typed ("12." on the way to "12.5"); null shows the value itself.
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      {...rest}
      type="text"
      inputMode={integer ? 'numeric' : 'decimal'}
      autoComplete="off"
      className={className}
      value={draft ?? (value == null ? '' : String(value))}
      onChange={(e) => {
        const typed = e.target.value;
        const v = typed.replace(/[,\s]/g, '');
        if (!(integer ? /^\d*$/ : /^\d*\.?\d*$/).test(v)) return;
        setDraft(typed);
        onChange(v === '' || v === '.' ? null : Number(v));
      }}
      onBlur={(e) => { setDraft(null); onBlur?.(e); }}
    />
  );
}
