import { randomUUID } from 'node:crypto';

const actions = new Set(['status', 'context_bootstrap', 'context_ack', 'context_resume',
  'context_repair', 'context_repair_resume', 'context_handoff', 'login_options', 'login_verify',
  'register_options', 'register_verify', 'login_code', 'logout']);
type Phase = 'received' | 'owner' | 'body' | 'queued' | 'handling';

/** Fixed operational metadata only. No URL, header, body, credential, context ID or error text. */
export function browserAuthDiagnostics(request: Request, endpoint: 'auth' | 'family-code') {
  const requestId = randomUUID(), started = performance.now();
  let phase: Phase = 'received', action = endpoint === 'family-code' ? 'recover' : 'unknown', complete = false;
  const log = (event: 'started' | 'pending' | 'aborted' | 'completed', status?: number) => {
    try {
      console.info('[precepteur.browser-auth]', JSON.stringify({ event, request_id: requestId,
        endpoint, action, phase, duration_ms: Math.max(0, Math.round(performance.now() - started)), status }));
    } catch { /* Diagnostics never participate in authentication. */ }
  };
  const aborted = () => log('aborted');
  request.signal.addEventListener('abort', aborted, { once: true });
  const timer = setTimeout(() => log('pending'), 10_000);
  timer.unref?.();
  log('started');
  return {
    phase(value: Phase) { phase = value; },
    action(raw: unknown) { action = typeof raw === 'string' && actions.has(raw) ? raw : 'other'; },
    complete(response: Response) {
      if (!complete) {
        complete = true;
        clearTimeout(timer);
        request.signal.removeEventListener('abort', aborted);
        log('completed', response.status);
        response.headers.set('X-Precepteur-Request-Id', requestId);
      }
      return response;
    },
  };
}
export type BrowserAuthDiagnostics = ReturnType<typeof browserAuthDiagnostics>;
