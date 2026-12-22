/** Private server IO only. No fetch, endpoint, deadline policy or authority. */
export type IoCheck = () => void;
export interface ProviderIoErrors {
  readonly interruption: (signal: AbortSignal) => Error;
  readonly invalid: () => Error;
  readonly outputLimit: () => Error;
}

/**
 * The caller's private check MUST reject an aborted signal and its absolute
 * deadline, including before invocation. An abort listener is not retroactive.
 * Losing IO stays observed; this does not cancel a filesystem transaction.
 */
export async function awaitObservedIo<T>(
  work: () => Promise<T>, signal: AbortSignal, check: IoCheck,
  interruption: ProviderIoErrors['interruption'],
): Promise<T> {
  check();
  let onAbort!: () => void;
  const stop = new Promise<never>((_, reject) => { onAbort = () => reject(interruption(signal)); signal.addEventListener('abort', onAbort, { once: true }); });
  try {
    // Observe the operation before its thunk runs; late FS/network failures stay handled.
    const value = await Promise.race([Promise.resolve().then(() => { check(); return work(); }), stop]);
    check();
    return value;
  }
  finally { signal.removeEventListener('abort', onAbort); }
}

/** The bound and frozen error factories come from a private server caller, not HTTP input. */
export async function readBoundedProviderJson(
  response: Response, maximum: number, signal: AbortSignal, check: IoCheck,
  errors: ProviderIoErrors,
): Promise<unknown> {
  const { interruption, invalid, outputLimit } = errors;
  check();
  const reader = response.body?.getReader();
  if (!reader) throw invalid();
  const chunks: Uint8Array[] = []; let size = 0, finished = false;
  try {
    const declared = response.headers.get('content-length');
    if (declared && (!/^\d+$/.test(declared) || Number(declared) > maximum)) throw outputLimit();
    if (!(response.headers.get('content-type') ?? '').toLowerCase().includes('application/json')) throw invalid();
    while (true) {
      const next = await awaitObservedIo(() => reader.read(), signal, check, interruption);
      if (next.done) { finished = true; break; }
      size += next.value.byteLength;
      if (size > maximum) throw outputLimit();
      // A stream may reuse its backing buffer on the next read. Own the bytes
      // while they are current, before yielding to any further pull.
      chunks.push(new Uint8Array(next.value));
    }
    let text: string;
    try { text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(Buffer.concat(chunks, size)); }
    catch { throw invalid(); }
    const value: unknown = JSON.parse(text);
    check();
    return value;
  } finally {
    if (!finished) {
      // Cleanup cannot replace the original refusal or keep it pending.
      try { void Promise.resolve(reader.cancel()).catch(() => undefined); } catch { /* Observe best effort only. */ }
    }
  }
}
