/** Fixed parent setup intentions. No configuration/budget/initialization from JSON. */
import path from 'node:path';
import { serverAuthSafetyInstance, serverClosedDelegationState, type AuthSafetyServerOwner } from '@/server/agent/auth-safety-http';
import { agentFamilyGeneration } from '@/server/agent/lifecycle';
import { agentOrigin } from '@/server/agent/service';
import { readSyncConfig } from '@/server/sync/config';
import { takeRateLimit } from '@/server/rate-limit';

export const PROVIDER_SETUP_VIEW_PATH = '/api/agent/delegation/provider-setup/view';
export const PROVIDER_SETUP_ESTABLISH_PATH = '/api/agent/delegation/provider-setup/establish';
const BODY_BYTES = 1024, BODY_MS = 10_000;
class InputFailure extends Error {
  constructor(readonly status: number, message: string, readonly headers?: HeadersInit) { super(message); }
}
function fail(status: number, message: string): never { throw new InputFailure(status, message); }
function deadline(signal: AbortSignal) {
  const start = performance.now(), end = start + BODY_MS; let last = start;
  return () => {
    const now = performance.now();
    if (!Number.isFinite(start) || start < 0 || !Number.isFinite(now) || now < last || now >= end || signal.aborted)
      return fail(408, 'La demande a été interrompue. Relisez la configuration avant de réessayer.');
    last = now; return end - now;
  };
}
async function readBody(stream: ReadableStream<Uint8Array> | null, request: Request, remaining: ReturnType<typeof deadline>): Promise<unknown> {
  remaining(); const declared = request.headers.get('content-length');
  if (declared !== null && !/^(0|[1-9][0-9]*)$/.test(declared)) return fail(400, 'Longueur de demande invalide.');
  if (declared !== null && Number(declared) > BODY_BYTES) return fail(413, 'Cette demande est trop volumineuse.');
  if (!stream) return fail(400, 'Un objet JSON est attendu.');
  const reader = stream.getReader(), chunks: Uint8Array[] = []; let bytes = 0, complete = false;
  let timer: ReturnType<typeof setTimeout> | undefined, interruption: InputFailure | undefined;
  let reject!: (error: InputFailure) => void;
  const stopped = new Promise<never>((_, stop) => { reject = stop; });
  void stopped.catch(() => undefined);
  const stop = () => {
    if (interruption) return;
    interruption = new InputFailure(408, 'La demande a été interrompue. Relisez la configuration avant de réessayer.');
    reject(interruption); try { void reader.cancel(interruption).catch(() => undefined); } catch { /* No untrusted cleanup wait. */ }
  };
  try {
    request.signal.addEventListener('abort', stop, { once: true }); timer = setTimeout(stop, Math.ceil(remaining()));
    if (request.signal.aborted) { stop(); await stopped; }
    for (;;) {
      remaining(); const part = await Promise.race([reader.read(), stopped]);
      if (interruption) throw interruption; remaining(); if (part.done) break;
      if (!(part.value instanceof Uint8Array)) return fail(400, 'Le corps ne peut pas être lu.');
      bytes += part.value.byteLength; if (bytes > BODY_BYTES) return fail(413, 'Cette demande est trop volumineuse.');
      chunks.push(new Uint8Array(part.value));
    }
    const all = new Uint8Array(bytes); let offset = 0;
    for (const chunk of chunks) { all.set(chunk, offset); offset += chunk.byteLength; }
    let value: unknown;
    try { value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(all)); }
    catch { return fail(400, 'Un objet JSON est attendu.'); }
    remaining(); complete = true; return value;
  } catch (error) {
    if (interruption) throw interruption;
    if (error instanceof InputFailure) throw error;
    return fail(400, 'Le corps ne peut pas être lu.');
  } finally {
    clearTimeout(timer); request.signal.removeEventListener('abort', stop);
    if (!complete) { try { void reader.cancel().catch(() => undefined); } catch { /* A refusal does not await cancellation. */ } }
    try { reader.releaseLock(); } catch { /* A pending native read is observed by the race. */ }
  }
}
function snapshot(owner: AuthSafetyServerOwner) {
  const state = owner.providerReviewState().status;
  if (!['disabled', 'not-established', 'ready-review-only'].includes(state)) return fail(503, 'Cette configuration est indisponible.');
  const config = readSyncConfig(), native = owner.closedDelegation().context();
  if (!config.enabled || !config.code) return fail(503, 'Cette configuration est indisponible.');
  return { state, directory: path.resolve(config.dataDir), code: config.code, origin: agentOrigin(), generation: agentFamilyGeneration(),
    installationId: native.installationId, familyEpoch: native.familyEpoch, bootId: native.bootId, keyId: native.keyId };
}
/** Original authorization and stream arrive from agentRequest before its first await. */
export async function providerSetupRequest(stream: ReadableStream<Uint8Array> | null, request: Request, generation: number): Promise<Response> {
  try {
    const remaining = deadline(request.signal), url = new URL(request.url), establish = url.pathname === PROVIDER_SETUP_ESTABLISH_PATH;
    if (url.pathname !== PROVIDER_SETUP_VIEW_PATH && !establish) return fail(404, 'Demande inconnue.');
    if (request.method !== 'POST') throw new InputFailure(405, 'Méthode refusée.', { Allow: 'POST' });
    const origin = agentOrigin(), site = request.headers.get('sec-fetch-site');
    if (url.origin !== origin || request.headers.get('origin') !== origin || (site !== null && site !== 'same-origin' && site !== 'none'))
      return fail(403, 'Origine refusée.');
    if (url.search) return fail(400, 'Cette demande ne prend aucun paramètre.');
    if (!/^application\/json(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8"))?\s*$/i.test(request.headers.get('content-type') ?? ''))
      return fail(415, 'Un corps application/json UTF-8 est attendu.');
    const limited = takeRateLimit('provider-setup', request, { limit: 60, windowMs: 60_000 });
    if (!limited.allowed) throw new InputFailure(429, 'Trop de demandes. Réessayez plus tard.', { 'Retry-After': String(limited.retryAfterS) });
    remaining(); if (generation !== agentFamilyGeneration()) return fail(409, 'La famille a changé.');
    // Observation before getter: neither setup entry initializes a missing owner.
    if (serverClosedDelegationState().status !== 'ready-closed') return fail(503, 'Cette configuration est indisponible.');
    const owner = await serverAuthSafetyInstance(); remaining();
    if (generation !== agentFamilyGeneration()) return fail(409, 'La famille a changé.');
    const initial = snapshot(owner), facade = owner.providerSetup();
    const raw = await readBody(stream, request, remaining); remaining();
    if (generation !== agentFamilyGeneration()) return fail(409, 'La famille a changé.');
    const latest = snapshot(owner);
    const sameKeys = ['state', 'directory', 'code', 'origin', 'generation', 'installationId', 'familyEpoch', 'bootId', 'keyId'] as const;
    if (sameKeys.some(key => initial[key] !== latest[key])
      || owner.providerSetup() !== facade) return fail(409, 'La configuration a changé. Relisez-la.');
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fail(400, 'Un objet JSON est attendu.');
    const keys = Object.keys(raw);
    if (establish) {
      if (keys.length !== 1 || keys[0] !== 'viewId' || !('viewId' in raw) || typeof raw.viewId !== 'string'
        || !/^[A-Za-z0-9_-]{43}$/.test(raw.viewId)) return fail(400, 'Relisez la configuration avant de confirmer.');
      remaining(); return await facade.establish(request, raw.viewId);
    }
    if (keys.length) return fail(400, 'Cette lecture ne prend aucun paramètre.');
    remaining(); return await facade.view(request);
  } catch (error) {
    if (!(error instanceof InputFailure)) throw error;
    const headers = new Headers(error.headers); headers.set('Cache-Control', 'no-store');
    return Response.json({ message: error.message }, { status: error.status, headers });
  } finally {
    try { void stream?.cancel().catch(() => undefined); } catch { /* Handler-owned readers close their own stream. */ }
  }
}
