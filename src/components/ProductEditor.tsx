import { useState } from 'react';
import { useStore, usedCodes } from '../store/store';
import { GROUPS, validateCode } from '../lib/wizard';
import { templateSlotCount } from '../lib/description';
import { previewDescription } from '../lib/preview';
import { imageFileToDataUrl } from './imageResize';
import { Field, Modal } from './ui';
import { confirmDialog } from './dialogStore';
import { TeachFromPdf } from './TeachFromPdf';
import type { Basis, BoqType, Product, ProductStatus } from '../types';

const BASES: Basis[] = ['Count', 'Area', 'Length', 'Volume', 'Weight'];
const STATUSES: ProductStatus[] = ['approved', 'draft', 'pending', 'obsolete'];

export function ProductEditor({ product, onClose }: { product: Product; onClose: () => void }) {
  const library = useStore((s) => s.library);
  const projects = useStore((s) => s.projects);
  const upsert = useStore((s) => s.upsertProduct);
  const remove = useStore((s) => s.deleteProduct);
  const [draft, setDraft] = useState<Product>(structuredClone(product));
  const [imgError, setImgError] = useState<string | null>(null);
  const [teaching, setTeaching] = useState(false);
  const [tagsText, setTagsText] = useState((product.drawingTags ?? []).join(', '));
  const used = usedCodes(projects).has(product.code);
  const codeError = validateCode(draft.code, library.products, product.code);
  const slots = templateSlotCount(draft.template);
  const setField = <K extends keyof Product>(k: K, v: Product[K]) => setDraft((d) => ({ ...d, [k]: v }));

  function save(next: Product = draft) {
    if (codeError) return;
    const hints = [...next.slotHints];
    while (hints.length && !hints[hints.length - 1].trim()) hints.pop();
    upsert({ ...next, slotHints: hints }, product.code);
    onClose();
  }

  return (
    <Modal title={`${product.code} — ${product.item}`} onClose={onClose} wide>
      <div className="grid grid-cols-3 gap-3">
        <Field label="Code" hint={used ? 'Locked: this product is used in a project.' : undefined}>{(id) => (
          <>
            <input id={id} className="input font-mono" value={draft.code} disabled={used} aria-invalid={!!codeError}
              onChange={(e) => setField('code', e.target.value.toUpperCase())} />
            {codeError && <p className="mt-1 text-xs text-check">{codeError}</p>}
          </>
        )}</Field>
        <Field label="BOQ type">{(id) => (
          <select id={id} className="input" value={draft.boqType} disabled={used} onChange={(e) => setField('boqType', e.target.value as BoqType)}>
            {library.boqTypes.map((t) => <option key={t.code} value={t.code}>{t.name}</option>)}
          </select>)}</Field>
        <Field label="Group">{(id) => (
          <select id={id} className="input" value={draft.group} onChange={(e) => setField('group', e.target.value)}>
            {!GROUPS[draft.boqType].some((g) => g.name === draft.group) && <option>{draft.group}</option>}
            {GROUPS[draft.boqType].map((g) => <option key={g.letters} value={g.name}>{g.name} ({g.letters})</option>)}
          </select>)}</Field>
        <Field label="Item name">{(id) => <input id={id} className="input" value={draft.item} onChange={(e) => setField('item', e.target.value)} />}</Field>
        <Field label="Measurement basis">{(id) => (
          <select id={id} className="input" value={draft.basis} onChange={(e) => setField('basis', e.target.value as Basis)}>
            {BASES.map((b) => <option key={b}>{b}</option>)}
          </select>)}</Field>
        <Field label="Status">{(id) => (
          <select id={id} className="input" value={draft.status} onChange={(e) => setField('status', e.target.value as ProductStatus)}>
            {STATUSES.map((s) => <option key={s}>{s}</option>)}
          </select>)}</Field>
        <Field label="CAD block name">{(id) => <input id={id} className="input font-mono" value={draft.cadBlockName} onChange={(e) => setField('cadBlockName', e.target.value)} />}</Field>
        <Field label="Typical rooms" hint="Separate with commas.">{(id) => (
          <input id={id} className="input" value={draft.typicalRooms.join(', ')}
            onChange={(e) => setField('typicalRooms', e.target.value.split(',').map((s) => s.trim()).filter(Boolean))} />)}</Field>
        <Field label="Source">{(id) => <input id={id} className="input" value={draft.source} onChange={(e) => setField('source', e.target.value)} />}</Field>
        <div className="col-span-3"><Field label="Drawing symbol">{(id) => <input id={id} className="input" value={draft.drawingSymbol} onChange={(e) => setField('drawingSymbol', e.target.value)} />}</Field></div>
        <div className="col-span-3"><Field label="Drawing tags" hint="Other texts that mean this product on a drawing (Drawing → BOQ), separated by commas, e.g. SOFA-3, S3. Matched exactly, ignoring case.">{(id) => (
          <input id={id} className="input font-mono" value={tagsText} onChange={(e) => {
            setTagsText(e.target.value);
            const tags = [...new Set(e.target.value.split(',').map((t) => t.trim()).filter(Boolean))];
            setField('drawingTags', tags.length ? tags : undefined);
          }} />)}</Field></div>
        <div className="col-span-3"><Field label="Variant meaning">{(id) => <input id={id} className="input" value={draft.varMeaning} onChange={(e) => setField('varMeaning', e.target.value)} />}</Field></div>
        <div className="col-span-2">
          <Field label="Template" hint="Placeholders: {SIZE} {VAR} {PLY} {FOAM} {VENEER} {POLISH} {COATS} {TOP}, and [__] for per-line numbers.">{(id) => (
            <textarea id={id} className="input min-h-40 font-mono text-xs leading-relaxed" value={draft.template} onChange={(e) => setField('template', e.target.value)} />)}</Field>
        </div>
        <div>
          <Field label={`Slot hints (one per line, ${slots} [__] in template)`}>{(id) => (
            <textarea id={id} className="input min-h-40 text-xs" value={draft.slotHints.join('\n')}
              onChange={(e) => setField('slotHints', e.target.value.split('\n'))} />)}</Field>
          {draft.slotHints.filter((h) => h.trim()).length !== slots && <p className="mt-1 text-xs text-measure">Hint count does not match the number of [__] slots.</p>}
        </div>
        <div className="col-span-3 rounded border border-slate-200 bg-slate-50 p-3">
          <div className="mb-1 text-xs font-semibold text-slate-600">Preview with sample values</div>
          <p className="text-sm leading-relaxed">{previewDescription({ ...draft, slotHints: draft.slotHints.filter((h) => h.trim()) }, library)}</p>
        </div>
        <section className="col-span-3 rounded border border-slate-200 p-3" aria-label="Symbol samples">
          <div className="mb-2 flex items-center gap-2">
            <h3 className="text-xs font-semibold text-slate-600">Symbol samples ({draft.symbolSamples?.length ?? 0})</h3>
            <span className="text-xs text-slate-500">Used by Drawing → BOQ to find this symbol on drawings without tags or layers.</span>
            <button type="button" className="btn btn-sm ml-auto" onClick={() => setTeaching(true)}>Teach from a PDF…</button>
          </div>
          {!draft.symbolSamples?.length && <p className="text-xs text-slate-400">No symbol sample yet.</p>}
          <ul className="flex flex-wrap gap-3">
            {draft.symbolSamples?.map((sm) => (
              <li key={sm.id} className="w-36 rounded border border-slate-200 p-1.5 text-xs">
                <img src={sm.imagePng} alt={`Symbol sample from ${sm.sourceDrawing}`} className="mx-auto h-20 max-w-full object-contain" />
                <div className="mt-1 truncate" title={sm.sourceDrawing}>{sm.sourceDrawing}</div>
                <div className="text-slate-500">{sm.widthPx}×{sm.heightPx} px · {sm.renderDpi} DPI</div>
                <div className="text-slate-500">{new Date(sm.createdAt).toLocaleDateString('en-IN')}</div>
                <button type="button" className="btn-danger btn-sm mt-1" aria-label={`Delete symbol sample from ${sm.sourceDrawing}`}
                  onClick={() => setField('symbolSamples', draft.symbolSamples!.filter((x) => x.id !== sm.id))}>Delete</button>
              </li>
            ))}
          </ul>
        </section>
        <div className="col-span-3 flex items-start gap-4">
          {draft.referenceImage
            ? <img src={draft.referenceImage} alt={`Reference for ${draft.item}`} className="h-28 rounded border border-slate-200 object-contain" />
            : <div className="flex h-28 w-36 items-center justify-center rounded border border-dashed border-slate-300 text-xs text-slate-400">No reference image</div>}
          <div className="space-y-2">
            <label className="label" htmlFor="ref-img">Reference image (resized to 300 KB max)</label>
            <input id="ref-img" type="file" accept="image/*" className="block text-sm file:btn file:mr-3"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                setImgError(null);
                try { setField('referenceImage', await imageFileToDataUrl(f)); } catch (err) { setImgError(err instanceof Error ? err.message : String(err)); }
              }} />
            {draft.referenceImage && <button type="button" className="btn btn-sm" onClick={() => setField('referenceImage', null)}>Remove image</button>}
            {imgError && <p role="alert" className="text-xs text-check">{imgError}</p>}
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3">
        {draft.status === 'draft' && (
          <button type="button" className="btn" disabled={!!codeError} onClick={() => save({ ...draft, status: 'approved' })}>Approve wording</button>
        )}
        {draft.status === 'obsolete' ? (
          <button type="button" className="btn" onClick={() => save({ ...draft, status: 'approved' })}>Restore (not obsolete)</button>
        ) : (
          <button type="button" className="btn" onClick={() => save({ ...draft, status: 'obsolete' })}
            title="Hidden from search and import matching; kept on existing lines">Mark obsolete</button>
        )}
        {!used && (
          <button type="button" className="btn-danger" onClick={async () => {
            const ok = await confirmDialog({ title: 'Delete product', message: `Delete ${product.code} from the library? It is not used in any project.`, confirmLabel: 'Delete', danger: true });
            if (ok) { remove(product.code); onClose(); }
          }}>Delete</button>
        )}
        <span className="ml-auto flex gap-2">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="button" className="btn-primary" disabled={!!codeError} onClick={() => save()}>Save</button>
        </span>
      </div>
      {teaching && (
        <TeachFromPdf code={draft.code} onClose={() => setTeaching(false)}
          onAdd={(sm) => setDraft((d) => ({ ...d, symbolSamples: [...(d.symbolSamples ?? []), sm] }))} />
      )}
    </Modal>
  );
}
