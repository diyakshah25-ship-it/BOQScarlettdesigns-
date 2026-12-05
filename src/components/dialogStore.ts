import { create } from 'zustand';

/** In-app replacements for window.confirm / window.prompt, which sandboxed viewers (such as the Claude app) ignore. */
export interface DialogRequest {
  kind: 'confirm' | 'prompt';
  title: string;
  message?: string;
  initial?: string;
  label?: string;
  confirmLabel?: string;
  danger?: boolean;
  multiline?: boolean;
  noCancel?: boolean;
  resolve: (value: string | boolean | null) => void;
}

export const useDialogStore = create<{ request: DialogRequest | null }>(() => ({ request: null }));

function open(req: Omit<DialogRequest, 'resolve'>): Promise<string | boolean | null> {
  return new Promise((resolve) => {
    const previous = useDialogStore.getState().request;
    previous?.resolve(previous.kind === 'confirm' ? false : null);
    useDialogStore.setState({ request: { ...req, resolve } });
  });
}

export async function confirmDialog(opts: { title: string; message?: string; confirmLabel?: string; danger?: boolean }): Promise<boolean> {
  return (await open({ kind: 'confirm', ...opts })) === true;
}

export async function infoDialog(opts: { title: string; message: string }): Promise<void> {
  await open({ kind: 'confirm', confirmLabel: 'OK', noCancel: true, ...opts });
}

export async function promptDialog(opts: { title: string; label: string; initial?: string; confirmLabel?: string; multiline?: boolean }): Promise<string | null> {
  const v = await open({ kind: 'prompt', ...opts });
  return typeof v === 'string' ? v : null;
}
