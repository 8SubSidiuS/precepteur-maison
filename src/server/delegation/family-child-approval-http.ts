/** Private transport composition. Not mounted, and does not activate an AI route. */
import path from 'node:path';
import { AuthSafetyError } from '@/server/agent/auth-safety';
import { AuthSafetyFenceError, authSafetyError } from '@/server/agent/auth-safety-http';
import { agentFamilyGeneration } from '@/server/agent/lifecycle';
import { agentOrigin } from '@/server/agent/service';
import { AgentError } from '@/server/agent/storage';
import { takeRateLimit } from '@/server/rate-limit';
import { readSyncConfig } from '@/server/sync/config';
import { ChildAuthorizationError, childMetadata } from './child-authorization';
import { ChildRunStoreError } from './child-run-store';
import { assertReviewedChildRunStore, type ReviewedChildRunStore } from './child-reviewed-run-store';
import { createFamilyChildApprovalCoordinator } from './family-child-approval';
import { FamilyChildHandoffError } from './family-child-authority-resolver';
import { assertSelectedProjectionRegistry, SelectedProjectionError, type SelectedProjectionRegistry, type SelectedConfirmation } from './selected-projection-registry';

export const FAMILY_CHILD_APPROVAL_PATH = '/api/agent/delegation/approval';
export const FAMILY_CHILD_APPROVAL_BODY_BYTES = 64 * 1024;
export const FAMILY_CHILD_APPROVAL_BODY_MS = 10_000;
class InputFailure extends Error { constructor(readonly status: number, message: string) { super(message); } }
const noStore = (body: unknown, status = 200, headers?: HeadersInit) => {
  const result = new Headers(headers); result.set('Cache-Control', 'no-store');
  return Response.json(body, { status, headers: result });
};
function refused(): never { throw new ChildAuthorizationError('unauthorized'); }

/** Own the reader so a stalled/aborted body can be cancelled before any auth work. */
async function readApprovalBody(request: Request): Promise<unknown> {
  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > FAMILY_CHILD_APPROVAL_BODY_BYTES) throw new InputFailure(413, 'Cette demande est trop volumineuse.');
  if (!request.body) throw new InputFailure(400, 'Demande de confirmation invalide.');
  const reader = request.body.getReader(), chunks: Uint8Array[] = [];
  let bytes = 0, timer: ReturnType<typeof setTimeout> | undefined, complete = false;
  let interruption: InputFailure | null = null;
  let rejectDeadline!: (error: InputFailure) => void;
  const interrupted = new Promise<never>((_, reject) => { rejectDeadline = reject; });
  function stop(message: string) {
    const error = new InputFailure(408, message); interruption = error; rejectDeadline(error);
    void reader.cancel(error).catch(() => undefined);
  }
  const abort = () => stop('La demande a été interrompue. Aucune confirmation n’a été créée.');
  try {
    request.signal.addEventListener('abort', abort, { once: true });
    timer = setTimeout(() => stop('La demande est arrivée trop lentement. Relancez sa préparation.'), FAMILY_CHILD_APPROVAL_BODY_MS);
    if (request.signal.aborted) { abort(); await interrupted; }
    for (;;) {
      const { done, value } = await Promise.race([reader.read(), interrupted]);
      // A chunk/EOF may already be resolved when abort rejects the other race
      // branch. Cancellation must still win before decoding or starting auth.
      if (interruption) throw interruption;
      if (done) break;
      bytes += value.byteLength;
      if (bytes > FAMILY_CHILD_APPROVAL_BODY_BYTES) throw new InputFailure(413, 'Cette demande est trop volumineuse.');
      chunks.push(value);
    }
    const body = new Uint8Array(bytes); let offset = 0;
    for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength; }
    let parsed: unknown;
    try { parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body)); }
    catch { throw new InputFailure(400, 'Demande de confirmation invalide.'); }
    complete = true; return parsed;
  } catch (error) {
    if (interruption) throw interruption;
    if (error instanceof InputFailure) throw error;
    throw new InputFailure(400, 'La demande ne peut pas être lue.');
  } finally {
    clearTimeout(timer); request.signal.removeEventListener('abort', abort);
    if (!complete) void reader.cancel().catch(() => undefined);
    try { reader.releaseLock(); } catch { /* A pending read is cancelled; it cannot start auth work. */ }
  }
}

function errorResponse(error: unknown): Response {
  let headers: Headers | undefined;
  if (error instanceof FamilyChildHandoffError) { headers = error.headers; error = error.cause; }
  if (error instanceof AuthSafetyFenceError) {
    const closure = error.responseHeaders;
    for (const [key, value] of headers ?? []) closure.set(key, value);
    return noStore({ message: error.message }, error.status, closure);
  }
  if (error instanceof AuthSafetyError) {
    const safe = authSafetyError(error); return noStore({ message: safe.message }, safe.status, headers);
  }
  if (error instanceof AgentError) {
    const status = [400, 401, 403, 409, 429].includes(error.status) ? error.status : 503;
    return noStore({ message: status === 503 ? 'La confirmation parent est indisponible.' : 'Cette confirmation parent est absente, fermée ou périmée.' }, status, headers);
  }
  if (error instanceof InputFailure) return noStore({ message: error.message }, error.status, headers);
  if (error instanceof ChildAuthorizationError) {
    const status = error.code === 'invalid-input' ? 400 : error.code === 'scope' ? 403 : 401;
    return noStore({ message: status === 400 ? 'Demande de confirmation invalide.' : 'Cette confirmation est absente, fermée ou périmée.' }, status, headers);
  }
  if (error instanceof ChildRunStoreError) {
    const status = error.code === 'invalid-input' ? 400 : error.code === 'not-found' ? 404
      : error.code === 'scope' ? 403 : ['state', 'altered'].includes(error.code) ? 409 : error.code === 'full' ? 429 : 503;
    return noStore({ message: status === 503 ? 'La conservation des confirmations est indisponible.' : 'La confirmation ne peut pas être utilisée dans son état actuel.' }, status, headers);
  }
  if (error instanceof SelectedProjectionError) {
    const status = error.code === 'invalid-input' ? 400 : error.code === 'not-found' ? 404
      : ['expired', 'state', 'altered'].includes(error.code) ? 409 : error.code === 'full' ? 429 : 503;
    return noStore({ message: status === 503 ? 'La sélection est indisponible.' : 'Cette sélection ou sa relecture est absente, différente ou périmée.' }, status, headers);
  }
  // Storage paths, verifier exceptions, cookies and assertions are never returned/logged.
  return noStore({ message: 'La confirmation est indisponible. Vérifiez son état avant de réessayer.' }, 503, headers);
}
/** No initialization here: the server must supply its already initialized real instances. */
export function createFamilyChildApprovalHttp(options: {
  runs: ReviewedChildRunStore;
  coordinator: ReturnType<typeof createFamilyChildApprovalCoordinator>;
  registry: SelectedProjectionRegistry;
}) {
  const runs = options.runs, coordinator = options.coordinator, registry = options.registry;
  assertReviewedChildRunStore(runs);
  assertSelectedProjectionRegistry(registry, runs);
  function confirmed(request: Request, reply: { body: unknown; confirmation: SelectedConfirmation }, headers?: Headers) {
    try {
      if (request.signal.aborted) throw new InputFailure(408, 'La demande a été interrompue. Aucune confirmation n’a été remise.');
      const response = noStore(reply.body, 200, headers); registry.attachResponse(response, reply.confirmation);
      if (request.signal.aborted) throw new InputFailure(408, 'La demande a été interrompue. Aucune confirmation n’a été remise.');
      return response;
    } catch (error) { if (headers) throw new FamilyChildHandoffError(error, headers); throw error; }
  }
  function snapshot() {
    registry.assertOpen();
    const config = readSyncConfig(), trust = runs.context();
    if (!config.enabled || !config.code) refused();
    return { code: config.code, directory: path.resolve(config.dataDir), origin: agentOrigin(),
      generation: agentFamilyGeneration(), installationId: trust.installationId, familyEpoch: trust.familyEpoch, bootId: trust.bootId };
  }
  return async function handle(request: Request): Promise<Response> {
    try {
      const url = new URL(request.url);
      if (url.pathname !== FAMILY_CHILD_APPROVAL_PATH) return noStore({ message: 'Demande inconnue.' }, 404);
      if (request.method !== 'POST') return noStore({ message: 'Méthode refusée.' }, 405, { Allow: 'POST' });
      const initial = snapshot();
      if (url.origin !== initial.origin || request.headers.get('origin') !== initial.origin) return noStore({ message: 'Origine refusée.' }, 403);
      const site = request.headers.get('sec-fetch-site');
      if (site !== null && site !== 'same-origin' && site !== 'none') return noStore({ message: 'Origine refusée.' }, 403);
      const limited = takeRateLimit('family-child-approval', request, { limit: 60, windowMs: 60_000 });
      if (!limited.allowed) return noStore({ message: 'Trop de demandes. Réessayez plus tard.' }, 429, { 'Retry-After': String(limited.retryAfterS) });
      // Capture cookies/headers before waiting for an attacker-controlled body.
      const authorization = new Request(request.url, { method: request.method, headers: new Headers(request.headers), signal: request.signal });
      const raw = await readApprovalBody(request), current = snapshot();
      if (Object.keys(initial).some(key => current[key as keyof typeof current] !== initial[key as keyof typeof initial])) refused();
      if (request.signal.aborted) throw new InputFailure(408, 'La demande a été interrompue. Aucune confirmation n’a été créée.');
      const action = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>).action : undefined;
      if (action === 'prepare') {
        return confirmed(authorization, await coordinator.prepare(authorization, raw));
      }
      if (action === 'observe') {
        const body = childMetadata(raw, ['action', 'childKey', 'runId']);
        return confirmed(authorization, await coordinator.observe(authorization, { childKey: body.childKey, runId: body.runId }));
      }
      if (action === 'separate_approve') {
        throw new ChildAuthorizationError('scope');
      }
      if (action === 'shared_review') {
        const body = childMetadata(raw, ['action', 'childKey', 'runId']);
        const reply = await coordinator.sharedReview(authorization, { childKey: body.childKey, runId: body.runId });
        return confirmed(authorization, reply, reply.headers);
      }
      if (action === 'review_ack') {
        const body = childMetadata(raw, ['action', 'childKey', 'runId', 'deliveryId', 'reviewSha256']);
        return confirmed(authorization, await coordinator.reviewAck(authorization, { childKey: body.childKey, runId: body.runId,
          deliveryId: body.deliveryId, reviewSha256: body.reviewSha256 }));
      }
      if (action === 'shared_options') {
        const body = childMetadata(raw, ['action', 'childKey', 'runId', 'deliveryId', 'reviewSha256']);
        return confirmed(authorization, await coordinator.sharedOptions(authorization, { childKey: body.childKey, runId: body.runId,
          deliveryId: body.deliveryId, reviewSha256: body.reviewSha256 }));
      }
      if (action === 'shared_verify') {
        const body = childMetadata(raw, ['action', 'childKey', 'runId', 'deliveryId', 'reviewSha256', 'challengeId', 'response']);
        return confirmed(authorization, await coordinator.sharedVerify(authorization, { childKey: body.childKey, runId: body.runId,
          deliveryId: body.deliveryId, reviewSha256: body.reviewSha256, challengeId: body.challengeId, response: body.response }));
      }
      if (action === 'separate_review') {
        const body = childMetadata(raw, ['action', 'childKey', 'runId']);
        return confirmed(authorization, await coordinator.separateReview(authorization, { childKey: body.childKey, runId: body.runId }));
      }
      if (action === 'separate_ack' || action === 'separate_options') {
        const body = childMetadata(raw, ['action', 'childKey', 'runId', 'deliveryId', 'reviewSha256']);
        const input = { childKey: body.childKey, runId: body.runId, deliveryId: body.deliveryId, reviewSha256: body.reviewSha256 };
        return confirmed(authorization, action === 'separate_ack'
          ? await coordinator.separateAck(authorization, input)
          : await coordinator.separateOptions(authorization, input));
      }
      if (action === 'separate_verify') {
        const body = childMetadata(raw, ['action', 'childKey', 'runId', 'deliveryId', 'reviewSha256', 'challengeId', 'response']);
        return confirmed(authorization, await coordinator.separateVerify(authorization, { childKey: body.childKey, runId: body.runId,
          deliveryId: body.deliveryId, reviewSha256: body.reviewSha256, challengeId: body.challengeId, response: body.response }));
      }
      throw new InputFailure(400, 'Action de confirmation inconnue.');
    } catch (error) { return errorResponse(error); }
    finally {
      // Also discard bodies rejected before the reader is acquired (declared
      // length, method, origin or rate limit). Cancellation is never awaited.
      try { void request.body?.cancel().catch(() => undefined); } catch { /* No auth work depends on cleanup. */ }
    }
  };
}
