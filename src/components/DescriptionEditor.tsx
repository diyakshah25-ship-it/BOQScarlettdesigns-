import { descriptionSegments, renderDescription, variantBlank } from '../lib/description';
import type { Line, Product, Project } from '../types';

function width(value: string, placeholder: string): number {
  return Math.max(4, value.length, placeholder.length) + 1;
}

export function DescriptionEditor({ product, project, line, onChange, coalesce }: {
  product: Product;
  project: Project;
  line: Line;
  onChange: (mutate: (l: Line) => void, key?: string) => void;
  coalesce: string;
}) {
  const overridden = line.descriptionOverride != null;

  if (overridden) {
    return (
      <div>
        <div className="mb-1 flex items-center gap-2">
          <span className="rounded bg-slate-700 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">Edited</span>
          <button type="button" className="text-xs text-navy underline" onClick={() => onChange((l) => { delete l.descriptionOverride; })}>
            Revert to template
          </button>
        </div>
        <textarea
          aria-label={`Description text for ${line.label}`}
          className="input min-h-24 leading-relaxed"
          value={line.descriptionOverride}
          onChange={(e) => onChange((l) => { l.descriptionOverride = e.target.value; }, `${coalesce}:override`)}
        />
      </div>
    );
  }

  const segments = descriptionSegments(product, project, line);
  const { unfilledCount } = renderDescription(product, project, line);

  return (
    <div>
      <p className="leading-7 text-slate-800">
        {segments.map((seg, i) => {
          if (seg.type === 'text') return <span key={i}>{seg.value}</span>;
          if (seg.type === 'specSlot') {
            return <span key={i} className="rounded-sm bg-amber-100 px-0.5 text-slate-500" title="Fill this on the Setup screen (project spec)">[__]</span>;
          }
          if (seg.type === 'specBlank') {
            return <span key={i} className="rounded-sm bg-amber-100 px-0.5 text-slate-500" title="Fill this once on the Setup screen (project spec)">{seg.label}</span>;
          }
          if (seg.type === 'size') {
            return (
              <input key={i} aria-label="Size" className={`slot-input font-semibold ${seg.value ? 'filled' : ''}`} placeholder="[size]"
                size={width(seg.value, '[size]')} value={seg.value}
                onChange={(e) => onChange((l) => { l.size = e.target.value; }, `${coalesce}:size`)} />
            );
          }
          if (seg.type === 'variant') {
            return (
              <input key={i} aria-label={`Variant${seg.placeholder ? ` (${seg.placeholder})` : ''}`} className={`slot-input ${seg.value ? 'filled' : ''}`}
                placeholder={variantBlank(seg.placeholder)} title={seg.placeholder} size={width(seg.value, variantBlank(seg.placeholder))} value={seg.value}
                onChange={(e) => onChange((l) => { l.variant = e.target.value; }, `${coalesce}:variant`)} />
            );
          }
          const placeholder = seg.hint || '[__]';
          return (
            <input key={i} aria-label={`Field ${seg.slotIndex + 1}${seg.hint ? `, office used ${seg.hint}` : ''}`}
              className={`slot-input ${seg.value ? 'filled' : ''}`} placeholder={placeholder} size={width(seg.value, placeholder)} value={seg.value}
              onChange={(e) => onChange((l) => {
                const arr = [...l.slotValues];
                while (arr.length < seg.slotIndex) arr.push('');
                arr[seg.slotIndex] = e.target.value;
                l.slotValues = arr;
              }, `${coalesce}:slot${seg.slotIndex}`)} />
          );
        })}
      </p>
      <div className="mt-1 flex items-center gap-3 text-xs">
        {unfilledCount > 0
          ? <span className="font-semibold text-measure">{unfilledCount} field{unfilledCount === 1 ? '' : 's'} to fill</span>
          : <span className="text-green-700">All fields filled</span>}
        <button type="button" className="text-navy underline" onClick={() => onChange((l) => { l.descriptionOverride = renderDescription(product, project, l).text; })}>
          Edit text
        </button>
      </div>
    </div>
  );
}
