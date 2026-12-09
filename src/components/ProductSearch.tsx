import { useId, useMemo, useState } from 'react';
import { searchProducts } from '../lib/search';
import type { BoqType, Product } from '../types';

export function ProductSearch({ products, boqType, onPick, label = 'Add line: search code, item, group or room', autoFocus, inline }: {
  products: Product[];
  boqType: BoqType;
  onPick: (p: Product) => void;
  label?: string;
  autoFocus?: boolean;
  /** Show the results in the page flow (inside dialogs and narrow panels) instead of a floating list. */
  inline?: boolean;
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const inputId = useId();
  const results = useMemo(() => searchProducts(products, boqType, query), [products, boqType, query]);

  function pick(p: Product) {
    onPick(p);
    setQuery('');
    setActive(0);
    setOpen(false);
  }

  return (
    <div className="relative">
      <label htmlFor={inputId} className="sr-only">{label}</label>
      <input
        id={inputId}
        role="combobox"
        aria-expanded={open && results.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && results[active] ? `${listId}-${active}` : undefined}
        autoFocus={autoFocus}
        className="input"
        placeholder={`+ ${label}`}
        value={query}
        onChange={(e) => { setQuery(e.target.value); setActive(0); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((a) => Math.min(a + 1, results.length - 1)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
          else if (e.key === 'Enter') { e.preventDefault(); if (results[active]) pick(results[active]); }
          else if (e.key === 'Escape') { setOpen(false); }
        }}
      />
      {open && results.length > 0 && (
        <ul id={listId} role="listbox" className={`${inline ? 'relative max-h-56' : 'absolute z-20 max-h-72 shadow-lg'} mt-1 w-full overflow-auto rounded border border-slate-300 bg-white`}>
          {results.map((p, i) => (
            <li
              key={p.code}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => { e.preventDefault(); pick(p); }}
              onMouseEnter={() => setActive(i)}
              className={`flex cursor-pointer items-baseline gap-3 px-3 py-1.5 ${inline ? 'flex-wrap gap-x-2 gap-y-0' : ''} ${i === active ? 'bg-band' : ''}`}
            >
              <span className="w-24 shrink-0 font-mono text-xs text-navy">{p.code}</span>
              <span className="font-medium">{p.item}</span>
              {!inline && <span className="ml-auto text-xs text-slate-500">{p.group} · {p.basis}{p.status === 'draft' ? ' · draft' : ''}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
