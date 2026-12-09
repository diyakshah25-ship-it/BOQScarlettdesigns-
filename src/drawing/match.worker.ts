/// <reference lib="webworker" />
/**
 * Method C worker (classic worker, so OpenCV.js can be loaded with importScripts only when it is needed).
 * Messages in:  { type: 'match', image, samples, minScore, cvUrl }
 * Messages out: { type: 'progress', done, total } | { type: 'done', hits, ms } | { type: 'error', message }
 * Cancelling terminates the worker; the client starts a fresh one next time.
 */
import { matchSamples, type GreyImage, type MatchSample } from './matcher';

declare const self: DedicatedWorkerGlobalScope & { cv?: unknown };

/* eslint-disable @typescript-eslint/no-explicit-any */
let ready: Promise<void> | null = null;

function loadCv(url: string): Promise<void> {
  if (!ready) {
    ready = new Promise<void>((resolve, reject) => {
      try {
        importScripts(url);
        const cv = self.cv as any;
        // The OpenCV module has a `then` method; never resolve a promise with it.
        if (cv?.Mat) resolve();
        else if (cv) cv.onRuntimeInitialized = () => resolve();
        else reject(new Error('OpenCV did not load'));
      } catch (e) {
        reject(e);
      }
    });
  }
  return ready;
}

self.onmessage = async (e: MessageEvent<{ type: 'match'; image: GreyImage; samples: MatchSample[]; minScore: number; cvUrl: string }>) => {
  const msg = e.data;
  if (msg.type !== 'match') return;
  try {
    await loadCv(msg.cvUrl);
    const t = performance.now();
    const hits = matchSamples(self.cv, msg.image, msg.samples, {
      minScore: msg.minScore,
      onProgress: (done, total) => self.postMessage({ type: 'progress', done, total }),
    });
    self.postMessage({ type: 'done', hits, ms: Math.round(performance.now() - t) });
  } catch (err) {
    self.postMessage({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  }
};
