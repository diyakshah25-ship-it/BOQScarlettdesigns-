import { useMemo, useState } from 'react';
import { useStore } from '../store/store';
import { GROUPS, buildWizardTemplate, questionsFor, suggestNextCode, validateCode } from '../lib/wizard';
import { seedClauses } from '../lib/seedData';
import { previewDescription } from '../lib/preview';
import { Field, Modal } from './ui';
import type { Basis, BoqType, Product } from '../types';

const STEPS = ['Type & group', 'Details', 'Questions', 'Preview & save'];
const BASES: Basis[] = ['Count', 'Area', 'Length', 'Volume', 'Weight'];

export function NewProductWizard({ onClose, initialType, onSaved, lockType }: { onClose: () => void; initialType: BoqType; onSaved?: (code: string) => void; lockType?: boolean }) {
  const library = useStore((s) => s.library);
  const upsert = useStore((s) => s.upsertProduct);
  const [step, setStep] = useState(0);
  const [boqType, setBoqType] = useState<BoqType>(initialType);
  const [group, setGroup] = useState(GROUPS[initialType][0].name);
  const letters = GROUPS[boqType].find((g) => g.name === group)?.letters ?? GROUPS[boqType][0].letters;
  const suggested = suggestNextCode(boqType, letters, library.products) ?? '';
  const [codeEdit, setCodeEdit] = useState<string | null>(null);
  const code = codeEdit ?? suggested;
  const [item, setItem] = useState('');
  const [basis, setBasis] = useState<Basis>('Count');
  const [rooms, setRooms] = useState('');
  const [symbol, setSymbol] = useState('');
  const [varMeaning, setVarMeaning] = useState('');
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [template, setTemplate] = useState('');
  const [hints, setHints] = useState('');
  const [saved, setSaved] = useState<string | null>(null);

  const questions = useMemo(() => questionsFor(seedClauses, group), [group]);
  const codeError = validateCode(code, library.products);
  const canNext = [!codeError, item.trim() !== '', questions.every((_, i) => answers[i] != null), template.trim() !== ''][step];

  function next() {
    if (step === 2) {
      const built = buildWizardTemplate(seedClauses, group, item.trim(), answers);
      setTemplate(built.template);
      setHints(built.slotHints.join('\n'));
    }
    setStep((s) => s + 1);
  }

  const product: Product = {
    code, boqType, group, item: item.trim(), drawingSymbol: symbol.trim(),
    typicalRooms: rooms.split(',').map((s) => s.trim()).filter(Boolean), basis, cadBlockName: code, varMeaning: varMeaning.trim(),
    template, slotHints: hints.split('\n').map((h) => h.trim()).filter(Boolean),
    source: 'Wizard - review', status: 'draft', referenceImage: null,
  };

  if (saved) {
    return (
      <Modal title="Product added" onClose={onClose}>
        <p className="mb-4">Saved <strong className="font-mono">{saved}</strong> as a draft. It is now available in the BOQ code search, tagged “Draft wording” until the office approves it.</p>
        <div className="flex justify-end"><button type="button" className="btn-primary" autoFocus onClick={onClose}>Done</button></div>
      </Modal>
    );
  }

  return (
    <Modal title="Add product — new-product wizard" onClose={onClose} wide>
      <ol className="mb-4 flex gap-2 text-xs" aria-label="Steps">
        {STEPS.map((s, i) => (
          <li key={s} aria-current={i === step ? 'step' : undefined}
            className={`rounded-full px-3 py-1 ${i === step ? 'bg-navy text-white' : i < step ? 'bg-band text-navy' : 'bg-slate-100 text-slate-500'}`}>{i + 1}. {s}</li>
        ))}
      </ol>

      {step === 0 && (
        <div className="grid grid-cols-3 gap-3">
          <Field label="BOQ type">{(id) => (
            <select id={id} className="input" value={boqType} disabled={lockType} onChange={(e) => {
              const t = e.target.value as BoqType;
              setBoqType(t); setGroup(GROUPS[t][0].name); setCodeEdit(null); setAnswers({});
            }}>
              {library.boqTypes.map((t) => <option key={t.code} value={t.code}>{t.name}</option>)}
            </select>)}</Field>
          <Field label="Group">{(id) => (
            <select id={id} className="input" value={group} onChange={(e) => { setGroup(e.target.value); setCodeEdit(null); setAnswers({}); }}>
              {GROUPS[boqType].map((g) => <option key={g.letters} value={g.name}>{g.name} ({g.letters})</option>)}
            </select>)}</Field>
          <Field label="Code (suggested)" hint="Next free number in the group. A new code only when the construction differs.">{(id) => (
            <>
              <input id={id} className="input font-mono" value={code} aria-invalid={!!codeError} onChange={(e) => setCodeEdit(e.target.value.toUpperCase())} />
              {codeError && <p className="mt-1 text-xs text-check">{codeError}</p>}
            </>
          )}</Field>
        </div>
      )}

      {step === 1 && (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Item name">{(id) => <input id={id} className="input" autoFocus value={item} onChange={(e) => setItem(e.target.value)} placeholder="e.g. Nesting side table" />}</Field>
          <Field label="Measurement basis" hint="Built-in joinery by Area; shelves, counters, pelmets by Length; loose furniture by Count.">{(id) => (
            <select id={id} className="input" value={basis} onChange={(e) => setBasis(e.target.value as Basis)}>
              {BASES.map((b) => <option key={b}>{b}</option>)}
            </select>)}</Field>
          <Field label="Typical rooms" hint="Separate with commas.">{(id) => <input id={id} className="input" value={rooms} onChange={(e) => setRooms(e.target.value)} />}</Field>
          <Field label="Drawing symbol">{(id) => <input id={id} className="input" value={symbol} onChange={(e) => setSymbol(e.target.value)} />}</Field>
          <div className="col-span-2"><Field label="Variant meaning" hint="What the Variant field means for this product, e.g. “Number of seats, e.g. 3 Seater”. Leave empty if none.">{(id) => (
            <input id={id} className="input" value={varMeaning} onChange={(e) => setVarMeaning(e.target.value)} />)}</Field></div>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <p className="text-xs text-slate-500">Questions for <strong>{group}</strong>{seedClauses.questionSets[group] ? '' : ' (general questions: this group has no specific set)'}.</p>
          {questions.map((q, i) => (
            <fieldset key={i} className="rounded border border-slate-200 p-3">
              <legend className="px-1 text-sm font-semibold">{q.q}</legend>
              <div className="flex flex-wrap gap-4">
                {Object.keys(q.options).map((opt) => (
                  <label key={opt} className="flex items-center gap-1.5 text-sm">
                    <input type="radio" name={`q${i}`} checked={answers[i] === opt} onChange={() => setAnswers((a) => ({ ...a, [i]: opt }))} />
                    {opt}
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
        </div>
      )}

      {step === 3 && (
        <div className="grid grid-cols-3 gap-3">
          <div className="col-span-2"><Field label="Template (editable)">{(id) => (
            <textarea id={id} className="input min-h-48 font-mono text-xs leading-relaxed" value={template} onChange={(e) => setTemplate(e.target.value)} />)}</Field></div>
          <Field label="Slot hints (one per line)">{(id) => <textarea id={id} className="input min-h-48 text-xs" value={hints} onChange={(e) => setHints(e.target.value)} />}</Field>
          <div className="col-span-3 rounded border border-slate-200 bg-slate-50 p-3">
            <div className="mb-1 text-xs font-semibold text-slate-600">Preview with sample values</div>
            <p className="text-sm leading-relaxed">{previewDescription(product, library)}</p>
          </div>
          <p className="col-span-3 text-xs text-slate-500">Saved as <strong>draft</strong> with source “Wizard - review” for the office to check.</p>
        </div>
      )}

      <div className="mt-5 flex justify-between border-t border-slate-200 pt-3">
        <button type="button" className="btn" onClick={() => (step === 0 ? onClose() : setStep((s) => s - 1))}>{step === 0 ? 'Cancel' : 'Back'}</button>
        {step < 3 ? (
          <button type="button" className="btn-primary" disabled={!canNext} onClick={next}>Next</button>
        ) : (
          <button type="button" className="btn-primary" disabled={!canNext || !!codeError} onClick={() => { upsert(product); setSaved(product.code); onSaved?.(product.code); }}>Save draft product</button>
        )}
      </div>
    </Modal>
  );
}
