// Node's Request owns the controller that forwards upstream aborts. Keep that
// Request alive while its signal is in use, including after release().
const signalOwners = new WeakMap<AbortSignal, Request>();

export function captureProviderRequest(source: Request, active?: Set<AbortController>, closed = false) {
  const signal = source.signal;
  signalOwners.set(signal, source);
  const controller = new AbortController();
  const request = new Request(source.url, { method: source.method, headers: source.headers, signal: controller.signal });
  const abort = () => controller.abort();
  signal.addEventListener('abort', abort, { once: true });
  active?.add(controller);
  if (closed || signal.aborted) controller.abort();

  return {
    sourceSignal: signal, request, controller,
    release() {
      signal.removeEventListener('abort', abort);
      active?.delete(controller);
    },
  };
}
