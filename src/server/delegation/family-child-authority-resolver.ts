/**
 * Private family composition for both approval modes. No mounted route/provider.
 * All callbacks run under one lifecycle guard: no body reads, network, human wait
 * or nested lifecycle entry. Grant references come only from the real run store.
 */
import path from 'node:path';
import { readParentSessionIdentity, readParentSessionIdentityByAuthorityId } from '@/server/agent/auth';
import { AUTH_CONTEXT_COOKIE, AuthSafetyError, type AuthSafetyStore, type ParentApprovalContextEvidence } from '@/server/agent/auth-safety';
import { AuthSafetyFenceError, authSafetyError, createAuthSafetyHttpAdapter } from '@/server/agent/auth-safety-http';
import { createAuthSafetyPasskeyService } from '@/server/agent/auth-safety-passkey';
import { createParentReviewPasskeyService, readParentReviewContextEvidence, type ParentReviewContextEvidence } from '@/server/agent/parent-review-passkey';
import { agentFamilyGeneration, withAgentLifecycle } from '@/server/agent/lifecycle';
import { agentOrigin } from '@/server/agent/service';
import { isChildKey, readSyncConfig } from '@/server/sync/config';
import { childAuthorityKeys, DEVICE_IDLE_EXPIRY_MS, getDeviceRegistry, isDeviceToken, type SyncDevice } from '@/server/sync/devices';
import { getFamilyRegistry } from '@/server/sync/family';
import { readCookie, SYNC_COOKIE } from '@/server/sync/pairing';
import {
  ChildAuthorizationError, childDigest, childMetadata, childOpaqueId, childTime, createChildAuthorizationBridge,
  type ChildAuthority, type ChildRunActors, type ChildServerPrincipal, type ParentAuthority, type ParentServerPrincipal,
} from './child-authorization';
import { assertReviewedChildRunStore, type ReviewedChildRunStore } from './child-reviewed-run-store';
import type { ReviewedChildRunSnapshot } from './child-reviewed-run-schema';
import { createChildSharedAuthorizationBridge, type ChildSharedRunActors, type SharedApprovalScope } from './child-shared-authorization';
import { createChildReviewedAuthorizationBridge, type ChildReviewedRunActors } from './child-reviewed-authorization';
import { assertSelectedProjectionRegistry, SelectedProjectionError, type SelectedProjectionRegistry, type SelectedReviewEvidence, type SelectedContinuation } from './selected-projection-registry';

export type FamilyChildRunActors = ChildSharedRunActors | ChildReviewedRunActors;
/** A future HTTP boundary MUST forward these headers on its sanitized error response. */
export class FamilyChildHandoffError extends Error {
  private readonly values: ReadonlyArray<readonly [string, string]>;
  constructor(cause: unknown, headers: Headers) {
    super('La préparation a échoué après la fermeture de l’accès administrateur.', { cause });
    this.name = 'FamilyChildHandoffError';
    const closure = new Headers(headers); closure.set('x-precepteur-auth-fenced', '1');
    this.values = Object.freeze([...closure.entries()].map(([key, value]) => Object.freeze([key, value] as const)));
  }
  get headers(): Headers { return new Headers(this.values.map(([key, value]): [string, string] => [key, value])); }
}
function denied(): never { throw new ChildAuthorizationError('unauthorized'); }
class OperationFailure { constructor(readonly error: unknown) {} }
const validDeviceId = (v: unknown): v is string => typeof v === 'string' && /^app-[a-f0-9]{10}$/.test(v);
function explicitChild(v: unknown): asserts v is string { if (!isChildKey(v)) denied(); }

/** These instances are private startup dependencies, never request options. */
export function createFamilyChildAuthorityResolver(options: {
  runs: ReviewedChildRunStore; authStore: AuthSafetyStore;
  authHttp: ReturnType<typeof createAuthSafetyHttpAdapter>;
  registry: SelectedProjectionRegistry; parentReview: ReturnType<typeof createParentReviewPasskeyService>;
}) {
  const runs = options.runs, authStore = options.authStore, authHttp = options.authHttp;
  const selected = options.registry, parentReview = options.parentReview;
  assertReviewedChildRunStore(runs); assertSelectedProjectionRegistry(selected, runs);
  function snapshot(request?: Request) {
    const config = readSyncConfig(), trust = runs.context();
    if (!config.enabled || !config.code || !childOpaqueId(trust.installationId)
      || !childDigest(trust.familyEpoch) || !childDigest(trust.bootId)) denied();
    selected.assertOpen();
    return { code: config.code, dataDir: path.resolve(config.dataDir), generation: agentFamilyGeneration(), signal: request?.signal,
      origin: agentOrigin(), capturedAtMs: Date.now(), installationId: trust.installationId,
      familyEpoch: trust.familyEpoch, bootId: trust.bootId };
  }
  type Snapshot = ReturnType<typeof snapshot>;
  function unchanged(initial: Snapshot) {
    const current = snapshot();
    if (current.code !== initial.code || current.dataDir !== initial.dataDir || current.generation !== initial.generation
      || current.origin !== initial.origin || current.installationId !== initial.installationId
      || current.familyEpoch !== initial.familyEpoch || current.bootId !== initial.bootId
      || !childTime(current.capturedAtMs) || current.capturedAtMs < initial.capturedAtMs || initial.signal?.aborted) denied();
  }
  function origin(request: Request, initial: Snapshot) {
    if (request.signal.aborted || request.headers.get('origin') !== initial.origin || new URL(request.url).origin !== initial.origin) denied();
    const site = request.headers.get('sec-fetch-site');
    if (site !== null && site !== 'same-origin' && site !== 'none') denied();
  }
  async function observed<T>(initial: Snapshot, work: () => Promise<T>): Promise<T> {
    unchanged(initial); const result = await work(); unchanged(initial); return result;
  }
  const registry = (initial: Snapshot) => getDeviceRegistry(initial.dataDir, initial.code);
  function deviceExpiry(device: SyncDevice) {
    const seen = Date.parse(device.lastSeenAtUtc), now = Date.now(), expires = seen + DEVICE_IDLE_EXPIRY_MS;
    if (!Number.isSafeInteger(seen) || !childTime(now) || !Number.isSafeInteger(expires) || seen > now || expires <= now) denied();
    return expires;
  }
  async function knownChild(initial: Snapshot, key: string) {
    explicitChild(key);
    // Literal membership is mandatory, including a named/adopted default row.
    const members = await observed(initial, () => getFamilyRegistry(initial.dataDir).list());
    if (!members.some(member => member.key === key)) denied();
  }
  /** This browser's paired device. Shared devices: child authority = receives the child; parent = server session. */
  async function requestDevice(request: Request, initial: Snapshot) {
    const token = readCookie(request, SYNC_COOKIE); if (!isDeviceToken(token)) denied();
    const device = await observed(initial, () => registry(initial).findByToken(token));
    if (!device || !validDeviceId(device.id)) denied();
    deviceExpiry(device); return device;
  }
  async function childPrincipal(initial: Snapshot, key: string, device: SyncDevice): Promise<ChildServerPrincipal> {
    await knownChild(initial, key);
    const current = await observed(initial, () => registry(initial).get(device.id));
    if (!current || !childAuthorityKeys(current).includes(key)) denied();
    return { installationId: initial.installationId, familyEpoch: initial.familyEpoch,
      deviceId: current.id, role: 'child', childKeys: [key], expiresAtMs: deviceExpiry(current) };
  }
  async function mintChild(initial: Snapshot, principal: ChildServerPrincipal, key: string) {
    unchanged(initial);
    const proof = await createChildAuthorizationBridge({ resolveChild: async () => principal, resolveParent: async () => null }).child(undefined, key);
    unchanged(initial); return proof;
  }
  async function boundSession(initial: Snapshot, authorityId: string) {
    if (!childDigest(authorityId)) denied();
    const identity = await observed(initial, () => readParentSessionIdentityByAuthorityId(authorityId));
    const binding = await observed(initial, () => authStore.sessionByServerReference(Buffer.from(authorityId, 'hex').toString('base64url')));
    if (!identity || !binding) denied();
    return { authorityId: identity.authorityId, expiresAtMs: Math.min(identity.expiresAtMs, binding.expiresAtMs) };
  }
  async function parentPrincipal(initial: Snapshot, request: Request): Promise<ParentServerPrincipal> {
    await observed(initial, () => authHttp.assertAdmin(request));
    const identity = await observed(initial, () => readParentSessionIdentity(request)); if (!identity) denied();
    const device = await requestDevice(request, initial);
    const bound = await boundSession(initial, identity.authorityId);
    await observed(initial, () => authHttp.assertAdmin(request));
    return { installationId: initial.installationId, familyEpoch: initial.familyEpoch,
      deviceId: device.id, role: 'parent', ...bound, expiresAtMs: Math.min(bound.expiresAtMs, deviceExpiry(device)) };
  }
  async function mintPair(initial: Snapshot, child: ChildServerPrincipal, parent: ParentServerPrincipal, key: string): Promise<ChildRunActors> {
    if (child.deviceId === parent.deviceId) denied();
    const bridge = createChildAuthorizationBridge({ resolveChild: async () => child, resolveParent: async () => parent });
    const pair = { child: await bridge.child(undefined, key), parent: await bridge.parent(undefined) }; unchanged(initial); return pair;
  }
  async function sharedContext(request: Request, initial: Snapshot, headers = request.headers): Promise<ParentApprovalContextEvidence> {
    const token = readCookie(request, AUTH_CONTEXT_COOKIE), contextRef = headers.get('x-precepteur-context');
    const authGeneration = headers.get('x-precepteur-generation'), epoch = headers.get('x-precepteur-epoch');
    if (!token || !childDigest(contextRef) || !childDigest(authGeneration) || epoch === null || !/^(0|[1-9][0-9]{0,15})$/.test(epoch)) denied();
    const authEpoch = Number(epoch); if (!Number.isSafeInteger(authEpoch)) denied();
    return observed(initial, () => authStore.sharedContext(token, { contextRef, authEpoch, authGeneration }));
  }
  function sharedScope(run: ReviewedChildRunSnapshot): SharedApprovalScope {
    if (!childDigest(run.parentAuthorityId) || !childDigest(run.contextRef) || !childTime(run.authEpoch) || !childDigest(run.authGeneration)) denied();
    return { installationId: run.installationId, familyEpoch: run.familyEpoch, bootId: run.bootId,
      runId: run.runId, deviceId: run.deviceId, childKey: run.childKey, parentAuthorityId: run.parentAuthorityId,
      activityId: run.activityId, projectionSha256: run.projectionSha256, bindingSha256: run.bindingSha256, manifestSha256: run.manifestSha256,
      contextRef: run.contextRef, authEpoch: run.authEpoch, authGeneration: run.authGeneration };
  }
  async function guarded<T>(request: Request, work: (initial: Snapshot) => Promise<T>, finish?: () => void): Promise<T> {
    try {
      const initial = snapshot(request); origin(request, initial);
      return await withAgentLifecycle(async () => { unchanged(initial); const result = await work(initial); unchanged(initial); finish?.(); return result; });
    } catch (error) {
      if (error instanceof OperationFailure) throw error.error;
      if (error instanceof AuthSafetyFenceError) throw error;
      if ((error instanceof AuthSafetyError && authSafetyError(error).status >= 500) || error instanceof SelectedProjectionError) throw error;
      return denied();
    }
  }
  async function operate<A, T>(work: (value: A) => Promise<T>, authority: A): Promise<T> {
    try { return await work(authority); } catch (error) { throw new OperationFailure(error); }
  }
  async function currentChild(request: Request, initial: Snapshot, key: string, expectedDeviceId: string) {
    const device = await requestDevice(request, initial); if (device.id !== expectedDeviceId) denied();
    return mintChild(initial, await childPrincipal(initial, key, device), key);
  }
  async function separateActors(request: Request, initial: Snapshot, key: string, runId: string) {
    const parent = await parentPrincipal(initial, request);
    const proof = await createChildAuthorizationBridge({ resolveChild: async () => null, resolveParent: async () => parent }).parent(undefined);
    unchanged(initial); const target = selected.reviewTarget(proof, key, runId);
    const device = await observed(initial, () => registry(initial).get(target.deviceId)); if (!device) denied();
    const pair = await mintPair(initial, await childPrincipal(initial, key, device), parent, key);
    const context = await observed(initial, () => parentReview.readParentReviewContext(request));
    const view = readParentReviewContextEvidence(context, Date.now());
    if (view.parentAuthorityId !== parent.authorityId || view.parentDeviceId !== parent.deviceId) denied();
    return { actors: pair, context };
  }
  return {
    withChild<T>(request: Request, key: string, work: (child: ChildAuthority) => Promise<T>): Promise<T> {
      return guarded(request, async initial => {
        explicitChild(key); const device = await requestDevice(request, initial);
        const result = await operate(work, await mintChild(initial, await childPrincipal(initial, key, device), key));
        await currentChild(request, initial, key, device.id); return result;
      });
    },
    withSeparateReview<T>(request: Request, key: string, runId: string,
      work: (value: { actors: ChildRunActors; context: ParentReviewContextEvidence }) => Promise<T>): Promise<T> {
      return guarded(request, async initial => {
        explicitChild(key); if (!childOpaqueId(runId)) denied();
        const before = await separateActors(request, initial, key, runId);
        const run = await observed(initial, () => runs.get(before.actors.child, runId)); selected.assertPrepared(before.actors.child, run);
        const result = await operate(work, before), after = await separateActors(request, initial, key, runId);
        const latest = await observed(initial, () => runs.get(after.actors.child, runId));
        selected.assertApprovalRun(after.actors.child, { mode: 'separate-reviewed-passkey', context: after.context }, latest);
        return result;
      });
    },
    withParent<T>(request: Request, work: (parent: ParentAuthority) => Promise<T>): Promise<T> {
      return guarded(request, async initial => {
        const principal = await parentPrincipal(initial, request);
        const proof = await createChildAuthorizationBridge({ resolveChild: async () => null, resolveParent: async () => principal }).parent(undefined);
        unchanged(initial); return operate(work, proof);
      });
    },
    withApproval<T>(request: Request, target: { childKey: string; deviceId: string }, work: (actors: ChildRunActors) => Promise<T>): Promise<T> {
      let captured: Record<string, unknown>;
      try { captured = childMetadata(target, ['childKey', 'deviceId']); } catch { return Promise.reject(new ChildAuthorizationError('unauthorized')); }
      return guarded(request, async initial => {
        const key = captured.childKey, id = captured.deviceId; explicitChild(key); if (!validDeviceId(id)) denied();
        const parent = await parentPrincipal(initial, request), device = await observed(initial, () => registry(initial).get(id));
        if (!device) denied(); const child = await childPrincipal(initial, key, device);
        return operate(work, await mintPair(initial, child, parent, key));
      });
    },
    /** Handoff must already have durably fenced this browser's general admin. */
    withSharedChild<T>(request: Request, key: string, work: (value: { child: ChildAuthority; context: ParentApprovalContextEvidence }) => Promise<T>): Promise<T> {
      return guarded(request, async initial => {
        explicitChild(key); const device = await requestDevice(request, initial);
        const child = await mintChild(initial, await childPrincipal(initial, key, device), key);
        const context = await sharedContext(request, initial), result = await operate(work, { child, context });
        await currentChild(request, initial, key, device.id); await sharedContext(request, initial); return result;
      });
    },
    /** Fence and close general admin before a new shared approval can be offered. */
    withSharedHandoff<T>(request: Request, key: string, work: (value: { child: ChildAuthority; context: ParentApprovalContextEvidence }) => Promise<T>): Promise<{ value: T; headers: Headers }> {
      let closure: Headers | undefined;
      return guarded(request, async initial => {
        explicitChild(key); const device = await requestDevice(request, initial);
        const child = await mintChild(initial, await childPrincipal(initial, key, device), key);
        const fenced = await observed(initial, async () => {
          const reply = await authHttp.auth(request, { action: 'context_handoff' }); closure = reply.headers; return reply;
        });
        try {
          const context = await sharedContext(request, initial, fenced.headers);
          const value = await operate(work, { child, context });
          await currentChild(request, initial, key, device.id); await sharedContext(request, initial, fenced.headers);
          return { value, headers: fenced.headers };
        } catch (error) {
          const cause = error instanceof OperationFailure ? error.error : new ChildAuthorizationError('unauthorized');
          throw new OperationFailure(new FamilyChildHandoffError(cause, fenced.headers));
        }
      }).catch(error => { if (closure && !(error instanceof FamilyChildHandoffError)) throw new FamilyChildHandoffError(error, closure); throw error; });
    },
    withRun<T>(request: Request, key: string, runId: string, work: (actors: FamilyChildRunActors, continuation: SelectedContinuation) => Promise<T>): Promise<T> {
      const completed: { value?: { proof: SelectedContinuation; child: ChildAuthority; evidence: SelectedReviewEvidence; run: ReviewedChildRunSnapshot } } = {};
      return guarded(request, async initial => {
        explicitChild(key); if (!childOpaqueId(runId)) denied();
        let continuation: SelectedContinuation | undefined;
        const observation: { latest?: { child: ChildAuthority; evidence: SelectedReviewEvidence; run: ReviewedChildRunSnapshot } } = {};
        async function load(): Promise<FamilyChildRunActors> {
          const device = await requestDevice(request, initial);
          const child = await mintChild(initial, await childPrincipal(initial, key, device), key);
          const grant = await observed(initial, () => runs.get(child, runId));
          if (grant.installationId !== initial.installationId || grant.familyEpoch !== initial.familyEpoch || grant.bootId !== initial.bootId
            || grant.childKey !== key || grant.deviceId !== device.id || !['approved', 'running', 'proposed', 'claimed'].includes(grant.status)
            || grant.expiresAtMs <= Date.now() || !childDigest(grant.approvalCredentialIdSha256)) denied();
          const credentialId = grant.approvalCredentialIdSha256;
          let evidence: SelectedReviewEvidence, actors: FamilyChildRunActors;
          if (grant.approvalMode === 'shared-passkey') {
            const scope = sharedScope(grant);
            const context = await observed(initial, () => authStore.sharedContextByServerReference({ contextRef: scope.contextRef,
              authEpoch: scope.authEpoch, authGeneration: scope.authGeneration }));
            if (!context) denied(); evidence = { mode: 'shared-passkey', context };
            const passkeys = createAuthSafetyPasskeyService({ store: authStore });
            if (!await observed(initial, () => passkeys.credentialByServerReference(credentialId))) denied();
            continuation ??= selected.beginContinuation(child, evidence, grant);
            selected.assertContinuation(continuation, child, evidence, grant);
            const parent = await createChildSharedAuthorizationBridge({ resolveRun: async () => ({ child, context, scope,
              credentialIdSha256: credentialId, expiresAtMs: grant.expiresAtMs }) }).parentRun(undefined);
            unchanged(initial); actors = { child, parent };
            const latest = await observed(initial, () => runs.get(child, runId)); selected.assertContinuation(continuation, child, evidence, latest);
            if (!await observed(initial, () => passkeys.credentialByServerReference(credentialId))) denied();
            selected.assertContinuation(continuation, child, evidence, latest);
            observation.latest = { child, evidence, run: latest };
          } else {
            const authorityId = grant.parentAuthorityId, parentDeviceId = grant.parentDeviceId, contextRef = grant.contextRef,
              authEpoch = grant.authEpoch, authGeneration = grant.authGeneration;
            if (grant.approvalMode !== 'separate-reviewed-passkey' || !childDigest(authorityId) || !validDeviceId(parentDeviceId)
              || parentDeviceId === device.id || !childDigest(contextRef) || !childTime(authEpoch) || !childDigest(authGeneration)) denied();
            // Exact five-field SERVER reference, never the full scope or request JSON.
            const context = await observed(initial, () => parentReview.contextByServerReference({ parentAuthorityId: authorityId,
              parentDeviceId, contextRef, authEpoch, authGeneration }));
            if (!context || !await observed(initial, () => parentReview.credentialByServerReference(credentialId))) denied();
            evidence = { mode: 'separate-reviewed-passkey', context };
            continuation ??= selected.beginContinuation(child, evidence, grant);
            const checked = selected.assertContinuation(continuation, child, evidence, grant), scope = checked.scope;
            if (!scope) denied();
            const parent = await createChildReviewedAuthorizationBridge({ resolveRun: async () => ({ child, context, scope,
              credentialIdSha256: credentialId, expiresAtMs: grant.expiresAtMs }) }).parentRun(undefined);
            unchanged(initial); actors = { child, parent };
            const latest = await observed(initial, () => runs.get(child, runId)); selected.assertContinuation(continuation, child, evidence, latest);
            if (!await observed(initial, () => parentReview.credentialByServerReference(credentialId))) denied();
            selected.assertContinuation(continuation, child, evidence, latest);
            observation.latest = { child, evidence, run: latest };
          }
          unchanged(initial); return actors;
        }
        const actors = await load(), proof = continuation;
        if (!proof) denied();
        const result = await operate(value => work(value, proof), actors);
        // Actual grant + devices + session/context + credential + same registry
        // entry are read AGAIN after the callback. No observation renews a grant.
        await load(); unchanged(initial);
        const last = observation.latest; if (!last) denied();
        completed.value = { proof, ...last }; return result;
      }, () => {
        // Only after guarded's final post-await authority/config/signal check,
        // still under the same lifecycle, with no subsequent awaited operation.
        const last = completed.value; if (!last) denied();
        selected.sealObservedContinuation(last.proof, last.child, last.evidence, last.run);
      });
    },
  };
}
