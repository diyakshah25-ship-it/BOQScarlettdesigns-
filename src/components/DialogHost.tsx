import { useState } from 'react';
import { useDialogStore, type DialogRequest } from './dialogStore';
import { Modal } from './ui';

export function DialogHost() {
  const request = useDialogStore((s) => s.request);
  if (!request) return null;
  return <DialogBody key={`${request.kind}:${request.title}:${request.initial ?? ''}`} request={request} />;
}

function DialogBody({ request }: { request: DialogRequest }) {
  const [value, setValue] = useState(request.initial ?? '');

  function finish(result: string | boolean | null) {
    useDialogStore.setState({ request: null });
    request.resolve(result);
  }

  return (
    <Modal title={request.title} onClose={() => finish(request.kind === 'confirm' ? false : null)}>
      <form onSubmit={(e) => { e.preventDefault(); finish(request.kind === 'confirm' ? true : value); }}>
        {request.message && <p className="mb-3 whitespace-pre-line text-sm text-slate-700">{request.message}</p>}
        {request.kind === 'prompt' && (
          <div className="mb-3">
            <label htmlFor="dialog-input" className="label">{request.label}</label>
            {request.multiline ? (
              <textarea id="dialog-input" className="input min-h-24" autoFocus value={value} onChange={(e) => setValue(e.target.value)} />
            ) : (
              <input id="dialog-input" className="input" autoFocus value={value} onChange={(e) => setValue(e.target.value)}
                onFocus={(e) => e.currentTarget.select()} />
            )}
          </div>
        )}
        <div className="flex justify-end gap-2">
          {!request.noCancel && <button type="button" className="btn" onClick={() => finish(request.kind === 'confirm' ? false : null)}>Cancel</button>}
          <button type="submit" autoFocus={request.kind === 'confirm'} className={request.danger ? 'btn-danger' : 'btn-primary'}>
            {request.confirmLabel ?? (request.kind === 'confirm' ? 'OK' : 'Save')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
