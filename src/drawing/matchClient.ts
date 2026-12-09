import cvUrl from '@techstark/opencv-js/dist/opencv.js?url';
import type { GreyImage, MatchSample, RawHit } from './matcher';

/**
 * Method C runs in a small pool of workers (one per spare core, at most 4), each with its own copy of OpenCV.
 * Nothing leaves the browser.
 */
let pool: Worker[] = [];

function poolSize(): number {
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 2 : 2;
  return Math.max(1, Math.min(4, cores - 1));
}

function getPool(n: number): Worker[] {
  while (pool.length < n) pool.push(new Worker(new URL('./match.worker.ts', import.meta.url)));
  return pool.slice(0, n);
}

export interface MatchRun {
  promise: Promise<{ hits: RawHit[]; ms: number }>;
  cancel: () => void;
}

/**
 * Share samples out round-robin. The coarse level is scaled to each template, so every sample costs about the
 * same: 8 orientations × the coarse scales, each one match over the page.
 */
function shareOut(samples: MatchSample[], n: number): MatchSample[][] {
  const groups: MatchSample[][] = Array.from({ length: n }, () => []);
  samples.forEach((s, i) => groups[i % n].push(s));
  return groups.filter((g) => g.length);
}

export function runMatch(image: GreyImage, samples: MatchSample[], minScore: number, onProgress: (done: number, total: number) => void): MatchRun {
  const started = performance.now();
  const groups = shareOut(samples, Math.min(poolSize(), samples.length || 1));
  const workers = getPool(groups.length);
  const done = new Array(groups.length).fill(0);
  let cancelled = false;
  let rejectAll: (e: Error) => void = () => {};

  const parts = groups.map((group, i) => new Promise<RawHit[]>((resolve, reject) => {
    const w = workers[i];
    w.onmessage = (e: MessageEvent) => {
      const m = e.data;
      if (m.type === 'progress') {
        done[i] = m.done;
        onProgress(done.reduce((a, b) => a + b, 0), samples.length);
      } else if (m.type === 'done') resolve(m.hits);
      else if (m.type === 'error') reject(new Error(m.message));
    };
    w.onerror = (e) => reject(new Error(e.message || 'The matching worker stopped.'));
    w.postMessage({ type: 'match', image, samples: group, minScore, cvUrl: new URL(cvUrl, location.href).href });
  }));

  const promise = new Promise<{ hits: RawHit[]; ms: number }>((resolve, reject) => {
    rejectAll = reject;
    Promise.all(parts).then(
      (lists) => { if (!cancelled) resolve({ hits: lists.flat(), ms: Math.round(performance.now() - started) }); },
      (err) => { if (!cancelled) reject(err); },
    );
  });

  return {
    promise,
    cancel: () => {
      // Matching is synchronous inside each worker, so the only way to stop it is to end the workers.
      cancelled = true;
      for (const w of workers) w.terminate();
      pool = pool.filter((w) => !workers.includes(w));
      rejectAll(new Error('cancelled'));
    },
  };
}
