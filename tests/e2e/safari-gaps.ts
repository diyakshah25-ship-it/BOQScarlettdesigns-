/**
 * Removes browser features that Safari lacks (or only has in its newest versions) so Chromium
 * behaves like Safari for pdf.js. Run in the page before the app starts.
 */
export const SAFARI_GAPS = `(() => {
  const rs = globalThis.ReadableStream && ReadableStream.prototype;
  if (rs) { delete rs[Symbol.asyncIterator]; delete rs.values; }
  delete Map.prototype.getOrInsertComputed; delete Map.prototype.getOrInsert;
  delete WeakMap.prototype.getOrInsertComputed; delete WeakMap.prototype.getOrInsert;
  delete Math.sumPrecise; delete Promise.try;
  delete Uint8Array.fromBase64; delete Uint8Array.prototype.toBase64;
})();`;
