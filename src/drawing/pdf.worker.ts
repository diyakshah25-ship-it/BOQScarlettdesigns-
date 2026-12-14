/** The pdf.js worker: the legacy build (with core-js) behind the stream shim, so it runs in Safari. */
import './streamPolyfill';
import 'pdfjs-dist/legacy/build/pdf.worker.mjs';
