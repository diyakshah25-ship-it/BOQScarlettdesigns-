import { useEffect, useId, useRef, type InputHTMLAttributes, type ReactNode } from 'react';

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
export function NumberInput({ value, onChange, className = 'input', ...rest }: {
  value: number | null;
  onChange: (v: number | null) => void;
  className?: string;
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  return (
    <input
      {...rest}
      type="number"
      inputMode="decimal"
      step="any"
      className={className}
      value={value ?? ''}
      onChange={(e) => {
        const v = e.target.value;
        if (v === '') onChange(null);
        else {
          const n = Number(v);
          if (Number.isFinite(n)) onChange(n);
        }
      }}
    />
  );
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadJson(data: unknown, filename: string) {
  downloadBlob(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), filename);
}

export function readFileText(file: File): Promise<string> {
  return file.text();
}

export function safeFileName(name: string): string {
  return name.replace(/[^A-Za-z0-9 ._-]/g, '').replace(/\s+/g, ' ').trim();
}
