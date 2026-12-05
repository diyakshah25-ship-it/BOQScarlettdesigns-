interface DownloadsNamespace {
  save(req: { filename: string; data: Blob | string }): Promise<{ status: string }>;
}
interface ClaudeHost {
  use(name: string): Promise<unknown>;
}

/** The Claude viewer's downloads capability, or null outside Claude (plain browser download is used then). */
async function downloadsNamespace(): Promise<DownloadsNamespace | null> {
  const host = (window as unknown as { claude?: ClaudeHost }).claude;
  if (!host || typeof host.use !== 'function') return null;
  try {
    return ((await host.use('downloads')) as DownloadsNamespace | null) ?? null;
  } catch {
    return null;
  }
}

function anchorDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Save a file. Resolves quietly if the viewer declines; rejects with a readable message otherwise. */
export async function saveFile(blob: Blob, filename: string): Promise<void> {
  const ns = await downloadsNamespace();
  if (!ns) {
    anchorDownload(blob, filename);
    return;
  }
  try {
    await ns.save({ filename, data: blob });
  } catch (e) {
    const err = e as { code?: string; message?: string };
    if (err?.code === 'declined') return;
    if (err?.code === 'host_unavailable') throw new Error('This app cannot save files. Open BOQ Builder in a browser or on a computer to download.');
    if (err?.code === 'rate_limited') throw new Error('A download prompt is already open. Finish it, then try again.');
    throw new Error(err?.message || err?.code || String(e));
  }
}

export function downloadJson(data: unknown, filename: string): Promise<void> {
  return saveFile(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), filename);
}

export function safeFileName(name: string): string {
  return name.replace(/[^A-Za-z0-9 ._-]/g, '').replace(/\s+/g, ' ').trim();
}
