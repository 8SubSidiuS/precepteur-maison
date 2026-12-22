/** Actual optional review/setup subunit of the complete AuthSafety owner. No grant/producer. */
import { lstat } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { captureProviderRequest } from './provider-request';
import { captureAuthorizedJson, authorizedCanonicalJson, AuthorizedPreparationError } from '@/engines/delegation/projection-json';
import type { AuthSafetyStore } from '@/server/agent/auth-safety';
import type { AuthSafetyHttpAdapter } from '@/server/agent/auth-safety-http';
import { assertParentReviewUvStore, readParentReviewContextEvidence, type createParentReviewPasskeyService, type ParentReviewContextView } from '@/server/agent/parent-review-passkey';
import { agentFamilyGeneration } from '@/server/agent/lifecycle';
import { readSyncConfig } from '@/server/sync/config';
import { readChildRunActor, childMetadata, childDigest, type ParentAuthority } from './child-authorization';
import { assertReviewedChildRunStore, type ReviewedChildRunStore } from './child-reviewed-run-store';
import { assertSelectedProjectionRegistry, type SelectedProjectionRegistry } from './selected-projection-registry';
import { createFamilyChildAuthorityResolver, FamilyChildHandoffError } from './family-child-authority-resolver';
import { createProviderSpendOwner, establishProviderSpendOwner, ProviderSpendOwnerError, type ProviderSpendOwner } from './provider-spend-owner';
import { createProviderPolicyRegistry, ProviderPolicyError, type ProviderPolicyRegistry } from './provider-policy-registry';
import { resumeRetiredProviderReviewJournal, establishProviderReviewJournal, reopenProviderReviewJournal,
  type OwnedProviderReviewJournal, type ProviderJournalRetirement, type ProviderJournalReopen, type ProviderJournalActors } from './provider-review-journal';
import { createProviderReviewCoordinator, ProviderReviewCoordinatorError, type ProviderReviewCoordinator,
  type ProviderReviewReply } from './provider-review-coordinator';
import { createProviderPaidIntentCoordinator, type ProviderPaidIntentCoordinator, type ProviderPaidIntentFacade,
  type ProviderPaidIntentDelivery, type ProviderRunGrant } from './provider-paid-intent';
import { readServerProviderConfiguration, ProviderServerConfigurationError, type ServerProviderConfiguration } from './provider-server-configuration';
import { serverProviderBudget, PROVIDER_SERVER_STATE_NAMES, rememberDelegationResponseClosure,
  type ServerProviderState, type ServerProviderStatus, type ProviderSetupFacade } from './server-composition';

type ParentReview = ReturnType<typeof createParentReviewPasskeyService>;
export class ProviderServerStateError extends Error {
  constructor(readonly code: 'closed' | 'state' | 'storage' | 'invalid-input' | 'full') { super('La relecture fournisseur est fermée.'); this.name = 'ProviderServerStateError'; }
}
function fail(code: ProviderServerStateError['code']): never { throw new ProviderServerStateError(code); }
export function providerServerErrorResponse(error: unknown): Response | null {
  let status: number;
  if (error instanceof ProviderReviewCoordinatorError) status = error.code === 'invalid-input' ? 400 : error.code === 'scope' ? 403
    : ['state', 'expired'].includes(error.code) ? 409 : error.code === 'capacity' ? 429 : 503;
  else if (error instanceof ProviderServerStateError) status = error.code === 'invalid-input' ? 400 : error.code === 'state' ? 409 : error.code === 'full' ? 429 : 503;
  else if (error instanceof AuthorizedPreparationError) status = 400;
  else if (error instanceof ProviderPolicyError) status = error.code === 'selection' ? 400 : error.code === 'handle' ? 403
    : error.code === 'expired' ? 409 : error.code === 'capacity' ? 429 : 503;
  else if (error instanceof ProviderServerConfigurationError || error instanceof ProviderSpendOwnerError) status = 503;
  else return null;
  return Response.json({ message: 'Cette relecture fournisseur doit être reprise depuis sa sélection actuelle.' },
    { status, headers: { 'Cache-Control': 'no-store' } });
}
export interface ProviderServerFacade { approval(request: Request, raw: unknown): Promise<Response> }
export interface ProviderServerReset {
  persistUnderLifecycle(): Promise<void>;
  completeAfterFinalGenerationUnderLifecycle(parentReview: ParentReview): Promise<void>;
  fail(): void;
}
export interface OwnedProviderServer {
  state(): ServerProviderState;
  readonly facade: ProviderServerFacade;
  readonly setup: ProviderSetupFacade;
  readonly paidIntent: ProviderPaidIntentFacade;
  assertResponseCurrent(response: Response): void;
  assertSetupResponseCurrent(response: Response): void;
  /** Private maintenance entry; actual parent resolved here, never a JSON initialization flag. */
  establish(request: Request): Promise<void>;
  beginResetUnderLifecycle(): ProviderServerReset;
  closeAdmission(): void;
  close(): Promise<void>;
}
export async function createProviderServerComposition(options: {
  authStore: AuthSafetyStore; authHttp: AuthSafetyHttpAdapter; runs: ReviewedChildRunStore;
  selectedRegistry: SelectedProjectionRegistry; parentReview: ParentReview; assertCurrent(): void;
}): Promise<OwnedProviderServer> {
  const { authStore, authHttp, runs, selectedRegistry, assertCurrent } = options;
  assertReviewedChildRunStore(runs); assertSelectedProjectionRegistry(selectedRegistry, runs); assertParentReviewUvStore(options.parentReview, authStore);
  const readNative = runs.context, readInstallation = authStore.childRunInstallation;
  const initialGate = serverProviderBudget(), root = path.join(path.resolve(readSyncConfig().dataDir), 'agent');
  let service = options.parentReview, generation = agentFamilyGeneration(), revision = 0, status: ServerProviderStatus = 'not-established';
  let readParentContext = service.readParentReviewContext.bind(service);
  let configuration: ServerProviderConfiguration | undefined, finance: ProviderSpendOwner | undefined;
  let closing: Promise<void> | null = null;
  let registry: ProviderPolicyRegistry | undefined, journal: OwnedProviderReviewJournal | undefined, coordinator: ProviderReviewCoordinator | undefined;
  let paid: ProviderPaidIntentCoordinator | undefined;
  let resolver = createFamilyChildAuthorityResolver({ runs, authStore, authHttp, registry: selectedRegistry, parentReview: service });
  const requests = new Set<AbortController>(), work = new Set<Promise<unknown>>();
  const responses = new WeakMap<Response, { coordinator: ProviderReviewCoordinator; confirmation: ProviderReviewReply['confirmation']; revision: number; signal: AbortSignal }>();
  interface SetupReceipt {
    readonly id: string; readonly tuple: string; readonly stamp: string; readonly revision: number;
    readonly configuration: ServerProviderConfiguration; readonly createdAtMs: number; readonly expiresAtMs: number; readonly monotonic: number;
  }
  const setupReceipts = new Map<string, SetupReceipt>(), setupResponses = new WeakMap<Response, () => void>();
  let setupWall = 0, setupMonotonic = 0;
  function track<T>(promise: Promise<T>): Promise<T> { work.add(promise); void promise.then(() => work.delete(promise), () => work.delete(promise)); return promise; }
  function stopCache(next: ServerProviderStatus) {
    setupReceipts.clear(); coordinator?.closeAdmission(); registry?.close(); for (const controller of requests) controller.abort(); requests.clear(); revision++; status = next;
  }
  function source() {
    assertCurrent(); const next = serverProviderBudget();
    if (initialGate.kind !== 'configured' || next.kind !== 'configured' || next.budgetUsdMicros !== initialGate.budgetUsdMicros
      || generation !== agentFamilyGeneration()) { stopCache('unavailable-closed'); return fail('closed'); }
  }
  function ready() { source(); if (status !== 'ready-review-only' || !coordinator || !registry || !journal) return fail('closed'); return coordinator; }
  async function discover(guard: () => void) {
    const present: string[] = [];
    for (const name of PROVIDER_SERVER_STATE_NAMES) {
      guard(); try { await lstat(path.join(root, name)); present.push(name); }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; } guard();
    }
    return present;
  }
  async function open(establish: boolean, parentReview: ParentReview, permission?: ProviderJournalReopen, parentGuard?: () => void) {
    const cfg = configuration; if (!cfg) return fail('storage');
    source(); parentGuard?.(); const captured = revision;
    let financial = finance, nextRegistry: ProviderPolicyRegistry | undefined, nextJournal: OwnedProviderReviewJournal | undefined;
    const check = () => { source(); parentGuard?.(); if (revision !== captured || ['closed', 'closing-closed'].includes(status)) return fail('closed'); };
    try {
      if (!financial) financial = await (establish ? establishProviderSpendOwner : createProviderSpendOwner)({ installationDirectory: root,
        authStore, budgetUsdMicros: cfg.value.installationBudgetUsdMicros }); check();
      nextRegistry = await createProviderPolicyRegistry({ authStore, spendOwner: financial, configuration: cfg.value }); check();
      const input = { installationDirectory: root, runs, registry: nextRegistry, authStore, parentReview };
      nextJournal = await (permission ? reopenProviderReviewJournal(input, permission) : establish
        ? establishProviderReviewJournal(input) : resumeRetiredProviderReviewJournal(input)); check();
      const nextCoordinator = createProviderReviewCoordinator(nextJournal); check();
      const nextPaid = createProviderPaidIntentCoordinator(nextJournal); check();
      finance = financial; registry = nextRegistry; journal = nextJournal; coordinator = nextCoordinator; paid = nextPaid; setupReceipts.clear(); status = 'ready-review-only';
    } catch (error) {
      stopCache('unavailable-closed'); const failures: unknown[] = [];
      const clean = async (operation: () => unknown) => { try { await operation(); } catch (failure) { failures.push(failure); } };
      await clean(() => nextRegistry?.close()); await clean(() => nextJournal?.journal.close());
      if (financial && financial !== finance) { const created = financial; await clean(() => created.close()); }
      if (failures.length) throw new AggregateError([error, ...failures], 'Provider setup cleanup refused.', { cause: error });
      throw error;
    }
  }
  try {
    if (initialGate.kind === 'disabled') status = 'disabled';
    else if (initialGate.kind !== 'configured') status = 'unavailable-closed';
    else {
      const installation = await readInstallation.call(authStore); source();
      if (!installation.established || installation.installationId !== readNative.call(runs).installationId) return fail('storage');
      configuration = await readServerProviderConfiguration(); source();
      const present = await discover(source);
      if (!present.length) status = 'not-established';
      else if (['provider-spend-established.json', 'provider-spend', 'provider-review-journal-established.json', 'provider-review-journal']
        .every(name => present.includes(name)) && !present.includes('.provider-spend-owner.lock')) await open(false, service);
      else status = 'unavailable-closed';
    }
  } catch { stopCache('unavailable-closed'); }
  function captureRequest(raw: Request) {
    if (!(raw instanceof Request)) return fail('invalid-input');
    return captureProviderRequest(raw, requests);
  }
  function assertResponseCurrent(response: Response) {
    const current = ready(), entry = responses.get(response);
    if (!entry || entry.coordinator !== current || entry.revision !== revision || entry.signal.aborted) return fail('closed');
    current.assertResponse(entry.confirmation);
  }
  async function approval(rawRequest: Request, raw: unknown): Promise<Response> {
    const input = captureAuthorizedJson(raw); if (Buffer.byteLength(authorizedCanonicalJson(input), 'utf8') > 65_536) return fail('invalid-input');
    if (!input || typeof input !== 'object' || Array.isArray(input)) return fail('invalid-input');
    const action = Object.getOwnPropertyDescriptor(input, 'action')?.value, body = input as Record<string, unknown>;
    const current = ready(), capturedRevision = revision, captured = captureRequest(rawRequest), request = captured.request;
    let closure: Headers | undefined;
    const check = () => { if (ready() !== current || revision !== capturedRevision || captured.sourceSignal.aborted) return fail('closed'); };
    const project = (names: readonly string[]) => {
      const value = childMetadata(body, ['action', ...names]); const { action: ignored, ...rest } = value; void ignored; return rest;
    };
    try {
      let reply: ProviderReviewReply;
      if (action === 'prepare') {
        const value = project(['childKey', 'selection', 'bindingSha256']);
        if (typeof value.childKey !== 'string' || !childDigest(value.bindingSha256)) return fail('invalid-input');
        const key = value.childKey, binding = value.bindingSha256;
        reply = await resolver.withChild(request, key, async child => {
          check(); const policyRegistry = registry; if (!policyRegistry) return fail('closed');
          const policy = await policyRegistry.register(value.selection, binding);
          try { check(); return await current.prepareUnderLifecycle(request, child, policy); }
          catch (error) {
            // A failed prepare never consumes cache capacity until expiry. Closing
            // this exact captured registry cannot affect a newer replacement.
            try { policyRegistry.forget(policy); } catch { /* A closed/expired registry already retired it. */ }
            throw error;
          }
        });
      } else if (action === 'shared_review') {
        const value = project(['childKey', 'runId']); if (typeof value.childKey !== 'string') return fail('invalid-input');
        const result = await resolver.withSharedHandoff(request, value.childKey, ({ child, context }) => current.reviewUnderLifecycle(request,
          { mode: 'shared-passkey', child, context }, value)); closure = result.headers; reply = result.value;
      } else {
        const shared = typeof action === 'string' && action.startsWith('shared_'), separate = typeof action === 'string' && action.startsWith('separate_');
        if (!shared && !separate) return fail('invalid-input');
        const suffix = String(action).slice(shared ? 7 : 9);
        const extra = suffix === 'review' ? [] : suffix === 'ack' ? ['deliveryId', 'reviewSha256', 'parentDeclarations']
          : suffix === 'options' ? ['deliveryId', 'reviewSha256'] : suffix === 'verify' ? ['deliveryId', 'reviewSha256', 'challengeId', 'response'] : null;
        if (!extra) return fail('invalid-input');
        const value = project(['childKey', 'runId', ...extra]);
        if (typeof value.childKey !== 'string' || typeof value.runId !== 'string') return fail('invalid-input');
        const apply = (actors: ProviderJournalActors) => {
          check(); return suffix === 'review' ? current.reviewUnderLifecycle(request, actors, value)
            : suffix === 'ack' ? current.acknowledgeUnderLifecycle(request, actors, value)
              : suffix === 'options' ? current.optionsUnderLifecycle(request, actors, value) : current.verifyUnderLifecycle(request, actors, value);
        };
        if (shared) reply = await resolver.withSharedChild(request, value.childKey, ({ child, context }) => apply({ mode: 'shared-passkey', child, context }));
        else {
          const key = value.childKey, runId = value.runId;
          const target = await resolver.withParent(request, async parent => current.targetUnderLifecycle(parent, runId)); check();
          if (target.childKey !== key) return fail('state');
          reply = await resolver.withApproval(request, target, async actors => {
            const context = await readParentContext(request); check(); return apply({ mode: 'separate-reviewed-passkey', actors, context });
          });
        }
      }
      check(); current.assertResponse(reply.confirmation);
      const headers = new Headers(closure); headers.set('Cache-Control', 'no-store');
      const response = Response.json(reply.body, { headers }); rememberDelegationResponseClosure(response);
      responses.set(response, { coordinator: current, confirmation: reply.confirmation, revision, signal: captured.sourceSignal });
      assertResponseCurrent(response); return response;
    } catch (error) { if (closure) throw new FamilyChildHandoffError(error, closure); throw error; }
    finally { captured.release(); }
  }
  const facade: ProviderServerFacade = Object.freeze({ approval(request: Request, raw: unknown) { return track(approval(request, raw)); } });
  function paidReady() { ready(); if (!paid) return fail('closed'); return paid; }
  async function paidActors<T>(rawRequest: Request, raw: ProviderPaidIntentDelivery | ProviderRunGrant,
    work: (current: ProviderPaidIntentCoordinator, request: Request, actual: ProviderJournalActors) => Promise<T>): Promise<T> {
    const current = paidReady(), target = current.target(raw), captured = captureRequest(rawRequest), capturedRevision = revision;
    const check = () => { if (paidReady() !== current || capturedRevision !== revision || captured.sourceSignal.aborted) return fail('closed'); };
    try {
      check(); let result: T;
      if (target.mode === 'shared-passkey') result = await resolver.withSharedChild(captured.request, target.childKey,
        ({ child, context }) => { check(); return work(current, captured.request, { mode: 'shared-passkey', child, context }); });
      else result = await resolver.withApproval(captured.request, { childKey: target.childKey, deviceId: target.deviceId }, async actors => {
        check(); const context = await readParentContext(captured.request); check();
        return work(current, captured.request, { mode: 'separate-reviewed-passkey', actors, context });
      });
      check(); return result;
    } finally { captured.release(); }
  }
  const paidIntent: ProviderPaidIntentFacade = Object.freeze<ProviderPaidIntentFacade>({
    open(rawRequest, rawSelector) { return track((async () => {
      const input = childMetadata(rawSelector, ['mode', 'childKey', 'runId']);
      if ((input.mode !== 'shared-passkey' && input.mode !== 'separate-reviewed-passkey')
        || typeof input.childKey !== 'string' || typeof input.runId !== 'string') return fail('invalid-input');
      const mode = input.mode, key = input.childKey, runId = input.runId;
      const current = paidReady(), capturedRevision = revision, captured = captureRequest(rawRequest); let closure: Headers | undefined;
      const check = () => { if (paidReady() !== current || revision !== capturedRevision || captured.sourceSignal.aborted) return fail('closed'); };
      try {
        check(); let delivery: ProviderPaidIntentDelivery;
        if (mode === 'shared-passkey') {
          const reply = await resolver.withSharedHandoff(captured.request, key, ({ child, context }) => {
            check(); return current.openUnderLifecycle(captured.request, { mode: 'shared-passkey', child, context }, runId);
          }); closure = reply.headers; delivery = reply.value;
        } else {
          const target = await resolver.withParent(captured.request, async parent => current.targetRun(parent, runId)); check();
          if (target.childKey !== key) return fail('state');
          delivery = await resolver.withApproval(captured.request, target, async actors => {
            const context = await readParentContext(captured.request); check();
            return current.openUnderLifecycle(captured.request, { mode: 'separate-reviewed-passkey', actors, context }, runId);
          });
        }
        check(); current.target(delivery); return Object.freeze({ delivery, headers: new Headers(closure) });
      } catch (error) { if (closure) throw new FamilyChildHandoffError(error, closure); throw error; }
      finally { captured.release(); }
    })()); },
    acknowledge(request, raw, declarations) {
      const captured = captureAuthorizedJson(declarations);
      return track(paidActors(request, raw, (current, req, actual) => current.acknowledgeUnderLifecycle(req, actual, raw, captured)));
    },
    options(request, raw) { return track(paidActors(request, raw, (current, req, actual) => current.optionsUnderLifecycle(req, actual, raw))); },
    authorize(request, raw, challengeId, assertion) {
      const captured = captureAuthorizedJson(assertion);
      if (Buffer.byteLength(authorizedCanonicalJson(captured), 'utf8') > 48 * 1024) return Promise.reject(new ProviderServerStateError('invalid-input'));
      return track(paidActors(request, raw, (current, req, actual) => current.authorizeUnderLifecycle(req, actual, raw, challengeId, captured)));
    },
    start(rawRequest, raw) { return track((async () => {
      const current = paidReady(), target = current.target(raw), captured = captureRequest(rawRequest), capturedRevision = revision;
      const check = () => { if (paidReady() !== current || capturedRevision !== revision || captured.sourceSignal.aborted) return fail('closed'); };
      try { check(); const result = await resolver.withChild(captured.request, target.childKey, child => {
        check(); return current.startUnderLifecycle(captured.request, child, raw);
      }); check(); current.readExecution(result); return result; }
      finally { captured.release(); }
    })()); },
    readExecution(raw) { return paidReady().readExecution(raw); },
  });
  function setupTime() {
    const wall = Date.now(), monotonic = performance.now();
    if (!Number.isSafeInteger(wall) || wall < 0 || !Number.isFinite(monotonic) || monotonic < 0 || wall < setupWall || monotonic < setupMonotonic) {
      stopCache('unavailable-closed'); return fail('closed');
    }
    setupWall = wall; setupMonotonic = monotonic; return { wall, monotonic };
  }
  function setupStamp() {
    const native = readNative.call(runs);
    return JSON.stringify([native.installationId, native.familyEpoch, native.bootId, native.keyId, generation]);
  }
  function parentTuple(auth: ParentReviewContextView) {
    return JSON.stringify([auth.parentAuthorityId, auth.parentDeviceId, auth.contextRef, auth.authEpoch, auth.authGeneration]);
  }
  function receiptCurrent(receipt: SetupReceipt) {
    source(); const time = setupTime();
    if (receipt.revision !== revision || receipt.configuration !== configuration || receipt.stamp !== setupStamp()
      || time.wall >= receipt.expiresAtMs || time.monotonic - receipt.monotonic >= receipt.expiresAtMs - receipt.createdAtMs) return false;
    return true;
  }
  async function setupRequest(rawRequest: Request, establish: boolean, rawViewId?: unknown): Promise<Response> {
    source();
    if (establish && (typeof rawViewId !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(rawViewId))) return fail('invalid-input');
    const captured = captureRequest(rawRequest), request = captured.request, expectedRevision = revision;
    const cfg = configuration; let stamp: string;
    try { stamp = setupStamp(); } catch (error) { captured.release(); throw error; }
    if (!cfg) { captured.release(); return fail('closed'); }
    const checkSource = () => {
      source(); setupTime();
      if (captured.sourceSignal.aborted || request.signal.aborted || revision !== expectedRevision || cfg !== configuration
        || setupStamp() !== stamp || !['not-established', 'ready-review-only'].includes(status)) return fail('closed');
    };
    try {
      checkSource();
      const response = await resolver.withParent(request, async parent => {
        checkSource();
        // Fresh auth5 for THIS request. Only its five scalar references enter a
        // receipt; this evidence is never retained for a later human intention.
        let context = await readParentContext(request); checkSource();
        const first = readParentReviewContextEvidence(context, setupTime().wall), tuple = parentTuple(first);
        const checkParent = () => {
          checkSource(); const at = setupTime().wall, actor = readChildRunActor(parent, at);
          const auth = readParentReviewContextEvidence(context, at), native = readNative.call(runs);
          if (actor.kind !== 'parent' || actor.authorityId !== auth.parentAuthorityId || actor.deviceId !== auth.parentDeviceId
            || actor.installationId !== native.installationId || actor.familyEpoch !== native.familyEpoch || parentTuple(auth) !== tuple) return fail('state');
          return { actor, auth };
        };
        checkParent(); let receipt: SetupReceipt | undefined, establishment: SetupReceipt | undefined;
        if (establish) {
          const held = typeof rawViewId === 'string' ? setupReceipts.get(rawViewId) : undefined;
          if (!held || held.tuple !== tuple || status !== 'not-established') return fail('state');
          // Consume the exact selector before discovery/establishment IO. A lost
          // response is recovered by a new view, never automatic replay/refill.
          setupReceipts.delete(held.id); if (!receiptCurrent(held)) return fail('state'); establishment = held;
          await establishUnderLifecycle(parent, request, () => { if (!receiptCurrent(held)) return fail('state'); }); checkParent();
          context = await readParentContext(request); checkParent();
          setupReceipts.clear();
        } else if (status === 'not-established') {
          const { actor, auth } = checkParent(), at = setupTime();
          for (const [id, entry] of setupReceipts) if (!receiptCurrent(entry) || entry.tuple === tuple) setupReceipts.delete(id);
          if (setupReceipts.size >= 64) return fail('full');
          const expiresAtMs = Math.min(at.wall + 300_000, actor.expiresAtMs, auth.expiresAtMs);
          if (!Number.isSafeInteger(expiresAtMs) || expiresAtMs <= at.wall) return fail('state');
          const id = randomBytes(32).toString('base64url');
          receipt = Object.freeze({ id, tuple, stamp, revision, configuration: cfg, createdAtMs: at.wall, expiresAtMs, monotonic: at.monotonic });
          setupReceipts.set(id, receipt);
        }
        checkParent(); const expectedStatus = status, issued = receipt;
        const confirm = () => {
          checkParent();
          if (status !== expectedStatus || (issued && (setupReceipts.get(issued.id) !== issued || !receiptCurrent(issued)))
            || (establishment && !receiptCurrent(establishment))) return fail('state');
        };
        const result = Response.json({ format: 'precepteur-provider-setup', version: 1, state: expectedStatus,
          configuration: cfg.value, configurationSha256: cfg.sha256, configuredTokenCeilingUsdMicros: cfg.configuredTokenCeilingUsdMicros,
          costScope: 'tokens-at-operator-declared-rates-only-not-invoice', permissionToEmit: 'none',
          view: issued ? { viewId: issued.id, expiresAtMs: issued.expiresAtMs } : null }, { headers: { 'Cache-Control': 'no-store' } });
        setupResponses.set(result, confirm); confirm(); return result;
      });
      assertSetupResponseCurrent(response); return response;
    } finally { captured.release(); }
  }
  function assertSetupResponseCurrent(response: Response) {
    const check = setupResponses.get(response); if (!check) return fail('state'); check();
  }
  const setup: ProviderSetupFacade = Object.freeze({
    view(request: Request) { return track(setupRequest(request, false)); },
    establish(request: Request, viewId: unknown) { return track(setupRequest(request, true, viewId)); },
  });
  /** This guard is built here over a genuine parent proof, never supplied by an HTTP caller. */
  async function establishUnderLifecycle(parent: ParentAuthority, request: Request, setupGuard?: () => void) {
    source(); const observe = readParentContext, context = await observe(request); source();
    const parentGuard = () => {
      source(); setupGuard?.(); const proof = readChildRunActor(parent, Date.now()), trust = readNative.call(runs);
      const auth = readParentReviewContextEvidence(context, Date.now());
      if (request.signal.aborted || proof.kind !== 'parent' || proof.installationId !== trust.installationId || proof.familyEpoch !== trust.familyEpoch
        || proof.authorityId !== auth.parentAuthorityId || proof.deviceId !== auth.parentDeviceId) return fail('state');
    };
    parentGuard(); if (status !== 'not-established' || !configuration) return fail('state');
    const present = await discover(parentGuard); if (present.length) { stopCache('unavailable-closed'); return fail('storage'); }
    parentGuard(); await open(true, service, undefined, parentGuard);
  }
  return Object.freeze({ state() {
    if (['ready-review-only', 'not-established'].includes(status)) { try { source(); } catch { /* Sticky closed, never a bootstrap. */ } }
    return Object.freeze({ status });
  }, facade, setup, paidIntent, assertResponseCurrent, assertSetupResponseCurrent,
  establish(request: Request): Promise<void> {
    source(); if (status !== 'not-established') return Promise.reject(new ProviderServerStateError('state'));
    const captured = captureRequest(request);
    return track(resolver.withParent(captured.request, parent => establishUnderLifecycle(parent, captured.request)).finally(() => captured.release()));
  },
  beginResetUnderLifecycle(): ProviderServerReset {
    const wasReady = status === 'ready-review-only', previous = status, capturedGeneration = agentFamilyGeneration();
    stopCache('resetting-closed'); const identity = revision, oldJournal = journal;
    let retirement: ProviderJournalRetirement | undefined, deferred: unknown, persisted = false, settled = false;
    try { retirement = oldJournal?.maintenance.beginRetirementUnderLifecycle(); } catch (error) { deferred = error; }
    const check = (final = false) => { assertCurrent(); if (settled || revision !== identity || status !== 'resetting-closed'
      || agentFamilyGeneration() !== capturedGeneration + (final ? 1 : 0)) return fail('closed'); };
    const failReset = () => {
      if (settled) return; settled = true;
      if (revision === identity && status === 'resetting-closed') stopCache('unavailable-closed');
    };
    return Object.freeze({
      persistUnderLifecycle(): Promise<void> { return track((async () => {
        try {
          check(); if (persisted || deferred) return fail('storage');
          if (oldJournal && retirement) await oldJournal.maintenance.persistRetirementUnderLifecycle(retirement);
          else if ((await discover(() => check())).length) return fail('storage');
          check(); persisted = true;
        } catch (error) { failReset(); throw error; }
      })()); },
      completeAfterFinalGenerationUnderLifecycle(nextService: ParentReview): Promise<void> { return track((async () => {
        try {
          check(true); if (!persisted) return fail('state'); assertParentReviewUvStore(nextService, authStore);
          const nextReadContext = nextService.readParentReviewContext.bind(nextService);
          const permission = oldJournal && retirement ? oldJournal.maintenance.completeRetirementUnderLifecycle(retirement) : undefined;
          await oldJournal?.journal.close(); check(true); registry?.close();
          service = nextService; readParentContext = nextReadContext; generation = agentFamilyGeneration();
          resolver = createFamilyChildAuthorityResolver({ runs, authStore, authHttp, registry: selectedRegistry, parentReview: service });
          journal = undefined; coordinator = undefined; paid = undefined; registry = undefined;
          const nextGate = serverProviderBudget(), unchangedGate = initialGate.kind === 'configured' && nextGate.kind === 'configured'
            && nextGate.budgetUsdMicros === initialGate.budgetUsdMicros;
          if (wasReady && unchangedGate) { if (!permission) return fail('state'); await open(false, service, permission); }
          // Authorized cleanup may retire an actually captured unit at budget0.
          // Its unused reopen cap is never rearmed: no provider/financial factory
          // runs here, and restoring a scalar cannot resurrect this old cache.
          else if (wasReady) status = 'unavailable-closed';
          else status = previous === 'not-established' ? 'not-established' : 'unavailable-closed';
          settled = true;
        } catch (error) { failReset(); throw error; }
      })()); },
      fail: failReset,
    });
  },
  closeAdmission() {
    if (status !== 'closed') { journal?.journal.closeAdmission(); stopCache('closing-closed'); }
  },
  close(): Promise<void> {
    if (closing) return closing;
    // Expected shutdown must reach the native closed guard before its policy
    // disappears. Reset keeps its separate, still-usable retirement admission.
    journal?.journal.closeAdmission(); stopCache('closing-closed');
    closing = (async () => {
      await Promise.allSettled([...work]); let failed = false, primary: unknown;
      const clean = async (operation: () => unknown) => { try { await operation(); } catch (error) { if (!failed) { failed = true; primary = error; } } };
      await clean(() => journal?.journal.close()); await clean(() => registry?.close()); await clean(() => finance?.close());
      status = failed ? 'unavailable-closed' : 'closed'; if (failed) throw primary;
    })(); return closing;
  } });
}
