/**
 * Safari cannot loop over a ReadableStream with `for await`, which pdf.js uses to read a page's
 * text. This adds the standard `values()` / `Symbol.asyncIterator` where they are missing.
 * The other new features pdf.js needs come from its legacy build (core-js).
 */
type Reader = ReadableStreamDefaultReader<unknown>;
const proto = (globalThis as unknown as { ReadableStream?: { prototype: Record<PropertyKey, unknown> } }).ReadableStream?.prototype;

if (proto && typeof proto[Symbol.asyncIterator] !== 'function') {
  const values = async function* (this: ReadableStream<unknown>, options?: { preventCancel?: boolean }) {
    const reader: Reader = this.getReader();
    let finished = false;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) { finished = true; return; }
        yield value;
      }
    } finally {
      if (!finished && !options?.preventCancel) await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  };
  const define = (key: PropertyKey) => Object.defineProperty(proto, key, { value: values, writable: true, configurable: true });
  if (typeof proto.values !== 'function') define('values');
  define(Symbol.asyncIterator);
}

export {};
