/** Fixed review-only HTTP admission. No provider factory, setup, grant or network producer. */
import path from 'node:path';
import { serverAuthSafetyInstance, serverProviderReviewState, type AuthSafetyServerOwner } from '@/server/agent/auth-safety-http';
import { agentFamilyGeneration } from '@/server/agent/lifecycle';
import { agentOrigin } from '@/server/agent/service';
import { takeRateLimit } from '@/server/rate-limit';
import { readSyncConfig } from '@/server/sync/config';

export const PROVIDER_REVIEW_PATH = '/api/agent/delegation/provider-review';
const BODY_BYTES = 65_536, BODY_MS = 10_000;
const actions = new Set(['prepare', 'shared_review', 'separate_review', 'shared_ack', 'separate_ack',
  'shared_options', 'separate_options', 'shared_verify', 'separate_verify']);
class InputFailure extends Error { constructor(readonly status: number, message: string, readonly headers?: HeadersInit) { super(message); } }
function fail(status: number, message: string): never { throw new InputFailure(status, message); }
const noStore = (failure: InputFailure) => {
  const headers = new Headers(failure.headers); headers.set('Cache-Control', 'no-store');
  return Response.json({ message: failure.message }, { status: failure.status, headers });
};
/** Fixed monotonic ceiling from entry, never an injected clock or now+TTL refresh. */
function deadline(signal: AbortSignal) {
  const started = performance.now(), end = started + BODY_MS; let last = started;
  return () => {
    const now = performance.now();
    if (!Number.isFinite(started) || started < 0 || !Number.isFinite(now) || now < last || now >= end || signal.aborted)
      return fail(408, 'La demande a été interrompue ou est arrivée trop lentement. Relancez sa préparation.');
    last = now; return end - now;
  };
}
/** Authority-free body reader; its fixed private guard belongs to this request only. */
async function readBody(stream: ReadableStream<Uint8Array> | null, request: Request, remaining: ReturnType<typeof deadline>): Promise<unknown> {
  remaining();
  const declared = request.headers.get('content-length');
  if (declared !== null && !/^(0|[1-9][0-9]*)$/.test(declared)) return fail(400, 'Longueur de demande invalide.');
  if (declared !== null && Number(declared) > BODY_BYTES) return fail(413, 'Cette demande est trop volumineuse.');
  if (!stream) return fail(400, 'Un objet JSON de relecture est attendu.');
  const reader = stream.getReader(), chunks: Uint8Array[] = []; let bytes = 0, complete = false;
  let timer: ReturnType<typeof setTimeout> | undefined, interruption: InputFailure | undefined;
  let reject!: (error: InputFailure) => void;
  const stopped = new Promise<never>((_, rejectStop) => { reject = rejectStop; });
  const stop = () => {
    if (interruption) return;
    interruption = new InputFailure(408, 'La demande a été interrompue ou est arrivée trop lentement. Relancez sa préparation.');
    reject(interruption); try { void reader.cancel(interruption).catch(() => undefined); } catch { /* Untrusted cleanup never owns the refusal. */ }
  };
  try {
    // The entry guard already rejected an initial abort. This listener and the
    // watchdog are installed before the first physical read/race can settle.
    request.signal.addEventListener('abort', stop, { once: true }); timer = setTimeout(stop, Math.ceil(remaining()));
    if (request.signal.aborted) { stop(); await stopped; }
    for (;;) {
      remaining(); const part = await Promise.race([reader.read(), stopped]);
      if (interruption) throw interruption; remaining();
      if (part.done) break;
      if (!(part.value instanceof Uint8Array)) return fail(400, 'Le corps de cette demande est invalide.');
      bytes += part.value.byteLength; if (bytes > BODY_BYTES) return fail(413, 'Cette demande est trop volumineuse.');
      chunks.push(part.value);
    }
    remaining(); const bytesIn = new Uint8Array(bytes); let offset = 0;
    for (const chunk of chunks) { bytesIn.set(chunk, offset); offset += chunk.byteLength; }
    let value: unknown;
    try { value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytesIn)); }
    catch { return fail(400, 'Un objet JSON de relecture est attendu.'); }
    remaining(); complete = true; return value;
  } catch (error) {
    if (interruption) throw interruption;
    if (error instanceof InputFailure) throw error;
    return fail(400, 'Le corps de cette demande ne peut pas être lu.');
  } finally {
    clearTimeout(timer); request.signal.removeEventListener('abort', stop);
    if (!complete) { try { void reader.cancel().catch(() => undefined); } catch { /* Never wait for an untrusted source. */ } }
    try { reader.releaseLock(); } catch { /* Pending reads are observed by their race and cancelled. */ }
  }
}
function snapshot(owner: AuthSafetyServerOwner) {
  if (owner.providerReviewState().status !== 'ready-review-only') return fail(503, 'La relecture fournisseur est indisponible dans cet état.');
  const config = readSyncConfig(), trust = owner.closedDelegation().context();
  if (!config.enabled || !config.code) return fail(503, 'Cette relecture est indisponible.');
  return { code: config.code, directory: path.resolve(config.dataDir), origin: agentOrigin(), generation: agentFamilyGeneration(),
    installationId: trust.installationId, familyEpoch: trust.familyEpoch, bootId: trust.bootId, keyId: trust.keyId };
}
/**
 * Only agentRequest supplies the already copied authorization and REAL entry
 * generation with the original stream. None is selected by a body field.
 * This handler does not enter lifecycle: the actual owner's resolvers own it.
 */
export async function providerReviewRequest(stream: ReadableStream<Uint8Array> | null, request: Request, generation: number): Promise<Response> {
  try {
    const remaining = deadline(request.signal), url = new URL(request.url);
    if (url.pathname !== PROVIDER_REVIEW_PATH) return fail(404, 'Demande inconnue.');
    if (request.method !== 'POST') throw new InputFailure(405, 'Méthode refusée.', { Allow: 'POST' });
    const origin = agentOrigin(), site = request.headers.get('sec-fetch-site');
    if (url.origin !== origin || request.headers.get('origin') !== origin || (site !== null && site !== 'same-origin' && site !== 'none'))
      return fail(403, 'Origine refusée.');
    if (!/^application\/json(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8"))?\s*$/i.test(request.headers.get('content-type') ?? ''))
      return fail(415, 'Un corps application/json UTF-8 est attendu.');
    const limited = takeRateLimit('provider-review', request, { limit: 60, windowMs: 60_000 });
    if (!limited.allowed) throw new InputFailure(429, 'Trop de demandes. Réessayez plus tard.', { 'Retry-After': String(limited.retryAfterS) });
    remaining();
    if (generation !== agentFamilyGeneration()) return fail(409, 'La famille a changé pendant cette demande.');
    // Observation precedes the getter: no request may initialize an absent or
    // unestablished optional subsystem, even when its configured budget is positive.
    if (serverProviderReviewState().status !== 'ready-review-only') return fail(503, 'La relecture fournisseur est indisponible dans cet état.');
    const owner = await serverAuthSafetyInstance(); remaining();
    if (generation !== agentFamilyGeneration()) return fail(409, 'La famille a changé pendant cette demande.');
    const initial = snapshot(owner), facade = owner.providerReview();
    const raw = await readBody(stream, request, remaining); remaining();
    if (generation !== agentFamilyGeneration()) return fail(409, 'La famille a changé pendant cette demande.');
    const current = snapshot(owner);
    if (current.code !== initial.code || current.directory !== initial.directory || current.origin !== initial.origin
      || current.installationId !== initial.installationId || current.familyEpoch !== initial.familyEpoch || current.bootId !== initial.bootId || current.keyId !== initial.keyId
      || current.generation !== initial.generation || owner.providerReview() !== facade) return fail(409, 'Les droits ont changé pendant cette demande.');
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !('action' in raw) || typeof raw.action !== 'string' || !actions.has(raw.action))
      return fail(400, 'Action de relecture inconnue.');
    remaining();
    // Authorization linearizes at the genuine owner's LAST Response guard.
    // No transport guard/reboxing follows it: only that graph can retain a real
    // handoff closure on a late refusal. agentError normalizes its actual error.
    return await facade.approval(request, raw);
  } catch (error) {
    if (error instanceof InputFailure) return noStore(error);
    throw error;
  } finally {
    try { void stream?.cancel().catch(() => undefined); } catch { /* A locked/finished reader belongs to readBody; cancellation is never awaited. */ }
  }
}
