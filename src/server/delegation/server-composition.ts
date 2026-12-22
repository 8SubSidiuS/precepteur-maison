/** Complete private delegation graph; provider review/setup never grant emission or network. */
import { lstat } from 'node:fs/promises';
import path from 'node:path';
import type { AuthSafetyStore } from '@/server/agent/auth-safety';
import type { AuthSafetyHttpAdapter } from '@/server/agent/auth-safety-http';
import { createParentReviewPasskeyService, readParentReviewContextEvidence } from '@/server/agent/parent-review-passkey';
import { agentFamilyGeneration } from '@/server/agent/lifecycle';
import { ChildAuthorizationError, readChildRunActor, type ChildClaimTrust } from './child-authorization';
import { ChildRunStoreError } from './child-run-store';
import { createOwnedReviewedChildRunStore } from './child-reviewed-run-store';
import { createFamilyChildAuthorityResolver } from './family-child-authority-resolver';
import { FamilyChildHandoffError } from './family-child-authority-resolver';
import { createFamilyChildApprovalCoordinator } from './family-child-approval';
import { createFamilyChildApprovalHttp } from './family-child-approval-http';
import { createSelectedProjectionRegistry, SelectedProjectionError, type SelectedProjectionRegistry } from './selected-projection-registry';
import type { OwnedProviderServer, ProviderServerFacade, ProviderServerReset } from './provider-server-composition';
import type { ProviderPaidIntentFacade } from './provider-paid-intent';

/** Synchronous non-secret gate lives in the already loaded owner graph. No provider import at0. */
export function serverProviderBudget(): { kind: 'disabled'; budgetUsdMicros: 0 } | { kind: 'configured'; budgetUsdMicros: number } | { kind: 'invalid' } {
  const raw = (process.env.PRECEPTEUR_CHILD_PROVIDER_BUDGET_USD_MICROS ?? '').trim();
  if (!raw || raw === '0') return { kind: 'disabled', budgetUsdMicros: 0 };
  if (raw.length > 13 || !/^[1-9][0-9]*$/.test(raw)) return { kind: 'invalid' };
  const budgetUsdMicros = Number(raw);
  return Number.isSafeInteger(budgetUsdMicros) && budgetUsdMicros <= 1_000_000_000_000
    ? { kind: 'configured', budgetUsdMicros } : { kind: 'invalid' };
}
/** Only authorized reset maintenance probes these fixed names after the AuthSafety fence. */
export const PROVIDER_SERVER_STATE_NAMES = Object.freeze(['provider-spend-established.json', 'provider-spend', '.provider-spend-owner.lock',
  'provider-review-journal-established.json', 'provider-review-journal']);
export type ServerProviderStatus = 'not-started' | 'not-configured' | 'disabled' | 'not-established' | 'ready-review-only' | 'unavailable-closed'
  | 'resetting-closed' | 'closing-closed' | 'closed';
export interface ServerProviderState { readonly status: ServerProviderStatus }
/** Same complete owner, with fresh real parent admission on each operation. */
export interface ProviderSetupFacade {
  view(request: Request): Promise<Response>;
  establish(request: Request, viewId: unknown): Promise<Response>;
}

export type ClosedDelegationStatus = 'not-started' | 'not-configured' | 'ready-closed'
  | 'unavailable-closed' | 'resetting-closed' | 'closing-closed' | 'closed';
export interface ClosedDelegationState { readonly status: ClosedDelegationStatus }
/** Internal server operations only. This value is never serialized or mounted by instrumentation. */
export interface ClosedDelegationFacade {
  approval(request: Request): Promise<Response>;
  context(): ChildClaimTrust;
}
export interface OwnedClosedDelegation {
  readonly facade: ClosedDelegationFacade;
  /** Same-graph response identity, checked again at the outer owner boundary. */
  assertResponseCurrent(response: Response): void;
  assertProviderResponseCurrent(response: Response): void;
  providerState(): ServerProviderState;
  providerReview(): ProviderServerFacade;
  providerSetup(): ProviderSetupFacade;
  providerPaidIntent(): ProviderPaidIntentFacade;
  assertProviderSetupResponseCurrent(response: Response): void;
  establishProviderReview(request: Request): Promise<void>;
  providerErrorResponse(error: unknown): Response | null;
  /** Synchronous detach before any reset IO. Only the actual owner receives this port. */
  beginResetUnderLifecycle(): ClosedDelegationReset;
  closeAdmission(): void;
  close(): Promise<void>;
}
export interface ClosedDelegationReset {
  persistUnderLifecycle(): Promise<ChildClaimTrust>;
  completeUnderLifecycle(expected: ChildClaimTrust): void;
  completeAfterFinalGenerationUnderLifecycle(expected: ChildClaimTrust): Promise<void>;
  fail(): void;
}
interface ClosedFamilyDelegationOptions {
  directory: string; authStore: AuthSafetyStore; authHttp: AuthSafetyHttpAdapter;
  assertCurrent(): void;
}
type ProviderModule = typeof import('./provider-server-composition');
interface CapturedProviderGraph {
  readonly create: ProviderModule['createProviderServerComposition'];
  readonly normalize: ProviderModule['providerServerErrorResponse'];
}
interface ClosedFamilyDelegationBuilder {
  providerState(): ServerProviderState;
  create(options: ClosedFamilyDelegationOptions): Promise<OwnedClosedDelegation>;
}
/**
 * Called synchronously by the complete owner's constructor, before its first
 * IO. Its real gate and optional import are captured HERE, never at a later
 * request/bootstrap. AuthSafety awaits this result before publishing that owner.
 * No caller supplies configuration, a provider factory or a trusted reader.
 */
export function captureClosedFamilyDelegationBuilder(): Promise<ClosedFamilyDelegationBuilder> {
  const gate = serverProviderBudget();
  // Rejection is observed immediately. Optional import failure closes only this
  // subunit; it cannot prevent mandatory AuthSafety or local ateliers loading.
  const loading: Promise<ProviderModule | null> = gate.kind === 'configured'
    ? import('./provider-server-composition').catch(() => null) : Promise.resolve(null);
  return loading.then(module => {
    const provider: CapturedProviderGraph | null = module ? Object.freeze({
      create: module.createProviderServerComposition, normalize: module.providerServerErrorResponse,
    }) : null;
    let drifted = false;
    const providerState = (): ServerProviderState => {
      const current = serverProviderBudget();
      if (gate.kind === 'invalid' || current.kind !== gate.kind
        || (gate.kind === 'configured' && current.kind === 'configured' && gate.budgetUsdMicros !== current.budgetUsdMicros)) drifted = true;
      return Object.freeze({ status: drifted ? 'unavailable-closed' : gate.kind === 'disabled' ? 'disabled'
        : provider ? 'not-started' : 'unavailable-closed' });
    };
    return Object.freeze({ providerState,
      create(options: ClosedFamilyDelegationOptions) { return createClosedFamilyDelegation(options, provider, providerState); },
    });
  });
}
const responseClosures = new WeakMap<Response, ReadonlyArray<readonly [string, string]>>();
class ClosedDelegationFenceError extends Error {
  constructor(readonly closure: ReadonlyArray<readonly [string, string]>, cause: unknown) {
    super('La confirmation a été fermée pendant la demande.', { cause });
  }
}
/** Only invoked with a Response returned by our real private handler, never HTTP-supplied headers. */
function rememberResponseClosure(response: Response) {
  const headers = response.headers, context = headers.get('x-precepteur-context'), generation = headers.get('x-precepteur-generation'), epoch = headers.get('x-precepteur-epoch');
  if (!context || !/^[a-f0-9]{64}$/.test(context) || !generation || !/^[a-f0-9]{64}$/.test(generation)
    || epoch === null || !/^(0|[1-9][0-9]{0,15})$/.test(epoch) || !Number.isSafeInteger(Number(epoch))) return;
  // Parent confirmation clears: the current /api cookie, plus the legacy /api/agent one sent with it.
  const cookies = headers.getSetCookie().filter(value => value.startsWith('precepteur_agent_parent=;')
    && /; Path=\/api(?:\/agent)?(?:;|$)/.test(value) && /; Max-Age=0(?:;|$)/.test(value));
  if (!cookies.some(value => /; Path=\/api(?:;|$)/.test(value))) return;
  responseClosures.set(response, Object.freeze([
    Object.freeze(['x-precepteur-context', context] as const), Object.freeze(['x-precepteur-generation', generation] as const),
    Object.freeze(['x-precepteur-epoch', epoch] as const), Object.freeze(['x-precepteur-auth-fenced', '1'] as const),
    ...cookies.map(value => Object.freeze(['Set-Cookie', value] as const)),
  ]));
}
/** Same-graph actual handlers only; the identity map accepts no HTTP header capability. */
export { rememberResponseClosure as rememberDelegationResponseClosure };
/** Identity/capability lookup only. An invented Response/JSON cannot supply a closing header capability. */
export function preserveClosedDelegationClosure(response: Response | undefined, error: unknown): unknown {
  const closure = response && responseClosures.get(response);
  return closure ? new ClosedDelegationFenceError(closure, error) : error;
}

/** Same owning graph only; recognizes real classes, never names/codes from JSON. */
export function closedDelegationErrorResponse(error: unknown, normalizeAuth: (cause: unknown) => Response | null): Response | null {
  if (error instanceof ClosedDelegationFenceError) {
    const cause = normalizeAuth(error.cause), headers = new Headers();
    for (const [key, value] of error.closure) headers.append(key, value);
    headers.set('Cache-Control', 'no-store');
    // Never forward a successful response body or a cookie opening authority.
    return Response.json({ message: 'La confirmation a été fermée. Vérifiez son état avant de réessayer.' },
      { status: cause && cause.status >= 400 ? cause.status : 503, headers });
  }
  if (error instanceof FamilyChildHandoffError) {
    const response = normalizeAuth(error.cause) ?? closedDelegationErrorResponse(error.cause, normalizeAuth)
      ?? Response.json({ message: 'La confirmation est indisponible.' }, { status: 503 });
    for (const [key, value] of error.headers) if (key.toLowerCase() !== 'set-cookie') response.headers.set(key, value);
    for (const value of error.headers.getSetCookie()) response.headers.append('Set-Cookie', value);
    response.headers.set('Cache-Control', 'no-store'); return response;
  }
  let status: number;
  if (error instanceof ChildAuthorizationError) status = error.code === 'invalid-input' ? 400 : error.code === 'scope' ? 403 : 401;
  else if (error instanceof ChildRunStoreError) status = error.code === 'invalid-input' ? 400 : error.code === 'not-found' ? 404
    : error.code === 'scope' ? 403 : ['state', 'altered'].includes(error.code) ? 409 : error.code === 'full' ? 429 : 503;
  else if (error instanceof SelectedProjectionError) status = error.code === 'invalid-input' ? 400 : error.code === 'not-found' ? 404
    : ['expired', 'state', 'altered'].includes(error.code) ? 409 : error.code === 'full' ? 429 : 503;
  else return null;
  return Response.json({ message: 'La confirmation ne peut pas être utilisée dans son état actuel.' },
    { status, headers: { 'Cache-Control': 'no-store' } });
}

/**
 * Invoked ONLY by a closure created in the owning AuthSafety graph. A second
 * bundle must ask that owner; passing its store to a local builder is invalid.
 * Caller holds lifecycle; no method here enters it during initialization/reset.
 */
async function createClosedFamilyDelegation(options: ClosedFamilyDelegationOptions, capturedProvider: CapturedProviderGraph | null,
  capturedProviderState: () => ServerProviderState): Promise<OwnedClosedDelegation> {
  const { directory, authStore, authHttp, assertCurrent } = options;
  assertCurrent();
  const installation = await authStore.childRunInstallation();
  assertCurrent();
  let present = true;
  try { await lstat(directory); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; present = false; }
  // A prior marker with a missing directory, or an orphan directory without its
  // marker, is NOT first boot. Neither case permits implicit adoption/recovery.
  if (present !== installation.established) throw new ChildRunStoreError('scope');
  if (!present) { await authStore.establishChildRunInstallation(); assertCurrent(); }
  const owned = createOwnedReviewedChildRunStore({ directory, installationId: installation.installationId });
  let selected: SelectedProjectionRegistry | undefined;
  let provider: OwnedProviderServer | undefined;
  let providerDecision: ServerProviderState = Object.freeze({ status: 'disabled' });
  let normalizeProviderError: (error: unknown) => Response | null = () => null;
  async function closeChildren() {
    let failed = false, primary: unknown;
    try { await provider?.close(); } catch (error) { failed = true; primary = error; }
    try { await owned.runs.close(); } catch (error) { if (!failed) { failed = true; primary = error; } }
    if (failed) throw primary;
  }
  try {
    if (present) await owned.runs.resume(); else await owned.runs.initialize();
    assertCurrent();
    const registry = createSelectedProjectionRegistry({ runs: owned.runs, assertCurrent }); selected = registry;
    type ParentReview = ReturnType<typeof createParentReviewPasskeyService>;
    let reviewService = createParentReviewPasskeyService({ store: authStore, authHttp });
    let reviewEpoch = owned.runs.context().familyEpoch, reviewGeneration = agentFamilyGeneration();
    let authorizedRebindEpoch: string | null = null;
    function currentReviewService() {
      assertCurrent(); registry.assertOpen(); const epoch = owned.runs.context().familyEpoch;
      if (authorizedRebindEpoch !== null) {
        if (epoch !== authorizedRebindEpoch) throw new SelectedProjectionError('storage');
        // All callers of this PRIVATE port hold lifecycle. Real DELETE's final
        // generation advance has therefore finished before this first new call.
        // Rebinding code provenance never renews a session, nonce or grant.
        reviewService = createParentReviewPasskeyService({ store: authStore, authHttp });
        reviewEpoch = epoch; reviewGeneration = agentFamilyGeneration(); authorizedRebindEpoch = null;
      }
      if (epoch !== reviewEpoch || agentFamilyGeneration() !== reviewGeneration) throw new SelectedProjectionError('storage');
      return reviewService;
    }
    async function reviewCall<T>(work: (service: ParentReview) => Promise<T>): Promise<T> {
      const captured = currentReviewService(), result = await work(captured);
      assertCurrent(); registry.assertOpen();
      if (reviewService !== captured || reviewEpoch !== owned.runs.context().familyEpoch
        || reviewGeneration !== agentFamilyGeneration()) throw new SelectedProjectionError('storage');
      return result;
    }
    const parentReview: ParentReview = {
      readParentReviewContext: request => reviewCall(service => service.readParentReviewContext(request)),
      createParentReviewOptions: (request, input) => reviewCall(service => service.createParentReviewOptions(request, input)),
      verifyParentReviewAssertion: (request, input) => reviewCall(service => service.verifyParentReviewAssertion(request, input)),
      contextByServerReference: reference => reviewCall(service => service.contextByServerReference(reference)),
      credentialByServerReference: credential => reviewCall(service => service.credentialByServerReference(credential)),
    }; Object.freeze(parentReview);
    const resolver = createFamilyChildAuthorityResolver({ runs: owned.runs, authStore, authHttp, registry, parentReview });
    const coordinator = createFamilyChildApprovalCoordinator({ runs: owned.runs, resolver, authStore, registry, parentReview });
    const approval = createFamilyChildApprovalHttp({ runs: owned.runs, coordinator, registry });
    const facade: ClosedDelegationFacade = Object.freeze({
      async approval(request: Request) {
        assertCurrent(); registry.assertOpen(); const response = await approval(request); rememberResponseClosure(response);
        try { assertCurrent(); registry.assertOpen(); registry.assertResponseCurrent(response); return response; }
        catch (error) { throw preserveClosedDelegationClosure(response, error); }
      },
      context() { assertCurrent(); registry.assertOpen(); return owned.runs.context(); },
    });
    providerDecision = capturedProviderState();
    if (providerDecision.status === 'not-started' && capturedProvider) {
      try {
        // The complete owner already awaited and captured these exact functions
        // in its graph. A later bundle never supplies its own brands or builder.
        assertCurrent(); normalizeProviderError = capturedProvider.normalize;
        provider = await capturedProvider.create({ authStore, authHttp, runs: owned.runs,
          selectedRegistry: registry, parentReview: currentReviewService(), assertCurrent });
        assertCurrent(); providerDecision = provider.state();
      } catch { providerDecision = Object.freeze({ status: 'unavailable-closed' }); }
    }
    function providerState(): ServerProviderState {
      assertCurrent(); if (provider) return provider.state();
      if (providerDecision.status === 'disabled') providerDecision = capturedProviderState();
      return providerDecision;
    }
    const disabledSetupResponses = new WeakMap<Response, () => void>();
    async function disabledSetup(raw: Request, establish: boolean): Promise<Response> {
      // Even the disabled presentation authenticates the genuine parent/device.
      // It never imports a provider module or reads a prospective configuration.
      if (!(raw instanceof Request)) throw new ChildRunStoreError('invalid-input');
      const request = new Request(raw.url, { method: raw.method, headers: new Headers(raw.headers), signal: raw.signal });
      return resolver.withParent(request, async parent => {
        const service = currentReviewService(), context = await service.readParentReviewContext(request);
        const trust = owned.runs.context();
        const check = () => {
          assertCurrent(); registry.assertOpen();
          if (request.signal.aborted || currentReviewService() !== service || providerState().status !== 'disabled')
            throw new ChildRunStoreError('state');
          const current = owned.runs.context(), actor = readChildRunActor(parent, Date.now());
          const auth = readParentReviewContextEvidence(context, Date.now());
          if (actor.kind !== 'parent' || actor.authorityId !== auth.parentAuthorityId || actor.deviceId !== auth.parentDeviceId
            || actor.installationId !== current.installationId || actor.familyEpoch !== current.familyEpoch
            || current.installationId !== trust.installationId || current.familyEpoch !== trust.familyEpoch
            || current.bootId !== trust.bootId || current.keyId !== trust.keyId) throw new ChildRunStoreError('scope');
        };
        check(); if (establish) throw new ChildRunStoreError('state');
        const response = Response.json({ format: 'precepteur-provider-setup', version: 1, state: 'disabled',
          effectiveBudgetUsdMicros: 0, configurationLoaded: false, permissionToEmit: 'none' }, { headers: { 'Cache-Control': 'no-store' } });
        disabledSetupResponses.set(response, check); check(); return response;
      });
    }
    const disabledSetupFacade: ProviderSetupFacade = Object.freeze({
      view: (request: Request) => disabledSetup(request, false), establish: (request: Request) => disabledSetup(request, true),
    });
    return Object.freeze({ facade,
      assertResponseCurrent(response: Response) { assertCurrent(); registry.assertOpen(); registry.assertResponseCurrent(response); },
      assertProviderResponseCurrent(response: Response) {
        assertCurrent(); registry.assertOpen(); if (!provider) throw new ChildRunStoreError('storage'); provider.assertResponseCurrent(response);
      },
      providerState,
      providerReview() {
        assertCurrent(); registry.assertOpen();
        if (!provider || provider.state().status !== 'ready-review-only') throw new ChildRunStoreError('storage');
        return provider.facade;
      },
      providerSetup() {
        assertCurrent(); registry.assertOpen();
        if (provider) return provider.setup;
        if (providerState().status !== 'disabled') throw new ChildRunStoreError('storage');
        return disabledSetupFacade;
      },
      providerPaidIntent() {
        assertCurrent(); registry.assertOpen();
        if (!provider || provider.state().status !== 'ready-review-only') throw new ChildRunStoreError('storage');
        return provider.paidIntent;
      },
      assertProviderSetupResponseCurrent(response: Response) {
        assertCurrent(); registry.assertOpen();
        if (provider) return provider.assertSetupResponseCurrent(response);
        const check = disabledSetupResponses.get(response); if (!check) throw new ChildRunStoreError('scope'); check();
      },
      establishProviderReview(request: Request) {
        assertCurrent(); registry.assertOpen(); if (!provider) return Promise.reject(new ChildRunStoreError('storage'));
        return provider.establish(request);
      },
      providerErrorResponse(error: unknown) { return normalizeProviderError(error); },
      beginResetUnderLifecycle(): ClosedDelegationReset {
        // Both memory fences run synchronously, before the caller starts its AuthSafety reset IO.
        const providerReset: ProviderServerReset | undefined = provider?.beginResetUnderLifecycle();
        const reset = registry.beginReset(); authorizedRebindEpoch = null; let persisted = false, settled = false;
        try { assertCurrent(); } catch (error) { providerReset?.fail(); registry.failReset(reset); throw error; }
        return Object.freeze({
          async persistUnderLifecycle() {
            try {
              assertCurrent(); if (persisted || settled) throw new SelectedProjectionError('state');
              const trust = await owned.maintenance.resetFamilyUnderLifecycle(); assertCurrent();
              if (providerReset) await providerReset.persistUnderLifecycle();
              else {
                // Authorized reset maintenance only, AFTER the real AuthSafety fence and native reset.
                // Disabled startup never probes these files. An unowned orphan is not new/empty state.
                for (const name of PROVIDER_SERVER_STATE_NAMES) {
                  try { await lstat(path.join(path.dirname(directory), name)); throw new ChildRunStoreError('storage'); }
                  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
                  assertCurrent();
                }
              }
              assertCurrent(); persisted = true; return trust;
            } catch (error) { providerReset?.fail(); registry.failReset(reset); settled = true; throw error; }
          },
          completeUnderLifecycle(expected: ChildClaimTrust) {
            if (!persisted || settled) throw new SelectedProjectionError('state'); assertCurrent();
            registry.completeReset(reset, expected);
            if (registry.state().phase === 'open') authorizedRebindEpoch = expected.familyEpoch;
            // Historical internal completion is not the real post-final-generation boundary.
            providerReset?.fail();
            settled = true;
          },
          async completeAfterFinalGenerationUnderLifecycle(expected: ChildClaimTrust) {
            try {
              if (!persisted || settled) throw new SelectedProjectionError('state'); assertCurrent();
              registry.completeReset(reset, expected);
              if (registry.state().phase === 'open') authorizedRebindEpoch = expected.familyEpoch;
              // Consume this authorization ONCE now, at the true final generation.
              // The CLOSED wrapper's first later call sees this very SAME raw nominal service.
              if (providerReset) await providerReset.completeAfterFinalGenerationUnderLifecycle(currentReviewService());
              assertCurrent(); settled = true;
            } catch (error) { providerReset?.fail(); registry.closeAdmission(); settled = true; throw error; }
          },
          fail() { if (!settled) { providerReset?.fail(); registry.failReset(reset); settled = true; } },
        });
      },
      closeAdmission() { authorizedRebindEpoch = null; provider?.closeAdmission(); registry.closeAdmission(); },
      async close() { authorizedRebindEpoch = null; provider?.closeAdmission(); registry.closeAdmission(); await closeChildren(); },
    });
  } catch (error) {
    selected?.closeAdmission();
    try { await closeChildren(); } catch (cleanup) { throw new AggregateError([error, cleanup], 'Delegation initialization cleanup refused.', { cause: error }); }
    throw error;
  }
}
