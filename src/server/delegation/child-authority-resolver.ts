/**
 * Closed server wiring: no route, flag, provider or ledger. Each with* callback
 * runs under the existing lifecycle lock and MUST contain only short server work,
 * never network/body reads or a nested withAgentLifecycle call.
 * Shared devices: a paired device has no role. Child authority = the device receives
 * that child (`childAuthorityKeys`); parent authority = the server parent session of
 * this browser, on any paired device. Temporary restriction kept from the role era:
 * the approving parent device and the child device are distinct (a single shared
 * browser approval flow still needs an explicit strong parent-session mode).
 * Neither that required family mode nor reset/abort orchestration is delivered here.
 */
import path from 'node:path';
import { readParentSessionIdentity, readParentSessionIdentityByAuthorityId } from '@/server/agent/auth';
import { agentFamilyGeneration, withAgentLifecycle } from '@/server/agent/lifecycle';
import { agentOrigin } from '@/server/agent/service';
import { DEFAULT_CHILD_KEY, isChildKey, readSyncConfig } from '@/server/sync/config';
import { childAuthorityKeys, DEVICE_IDLE_EXPIRY_MS, getDeviceRegistry, isDeviceToken, type SyncDevice } from '@/server/sync/devices';
import { getFamilyRegistry } from '@/server/sync/family';
import { readCookie, SYNC_COOKIE } from '@/server/sync/pairing';
import {
  ChildAuthorizationError, childDigest, childMetadata, childOpaqueId, childTime, createChildAuthorizationBridge,
  type ChildAuthority, type ChildRunActors, type ChildServerPrincipal, type ParentAuthority, type ParentServerPrincipal,
} from './child-authorization';

export interface ChildAuthorityServerContext { readonly installationId: string; readonly familyEpoch: string }
/** Only a trusted loadGrant callback may provide this reference, not HTTP JSON. */
export interface ChildGrantAuthorityReference extends ChildAuthorityServerContext {
  readonly childKey: string; readonly deviceId: string;
  readonly parentAuthorityId: string | null; readonly parentDeviceId: string | null;
}
function denied(): never { throw new ChildAuthorizationError('unauthorized'); }
class OperationFailure { constructor(readonly error: unknown) {} }
const validDeviceId = (value: unknown): value is string => typeof value === 'string' && /^app-[a-f0-9]{10}$/.test(value);
function explicitChild(value: unknown): asserts value is string {
  // Temporary initial restriction: excludes the historical default recipient, even
  // when named/adopted. No implicit key or name-based mapping becomes an AI right.
  if (!isChildKey(value) || value === DEFAULT_CHILD_KEY) denied();
}

export function createChildAuthorityResolver(options: {
  /** Exact two-field private context projected from the current child-run store. */
  serverContext(): ChildAuthorityServerContext;
  /** Read server storage and project EXACTLY the six reference fields from store.get. */
  loadGrant?(child: ChildAuthority, runId: string): Promise<ChildGrantAuthorityReference>;
}) {
  const serverContext = options.serverContext.bind(options), loadGrant = options.loadGrant?.bind(options);
  const privateContext = (): ChildAuthorityServerContext => {
    const value = childMetadata(serverContext(), ['installationId', 'familyEpoch']);
    if (!childOpaqueId(value.installationId) || !childDigest(value.familyEpoch)) denied();
    return { installationId: value.installationId, familyEpoch: value.familyEpoch };
  };
  const snapshot = () => {
    const config = readSyncConfig(), code = config.code;
    if (!config.enabled || !code) denied();
    return { context: privateContext(), code, dataDir: path.resolve(config.dataDir),
      generation: agentFamilyGeneration(), origin: agentOrigin(), capturedAtMs: Date.now() };
  };
  type Snapshot = ReturnType<typeof snapshot>;
  function unchanged(initial: Snapshot) {
    const current = snapshot();
    if (current.code !== initial.code || current.dataDir !== initial.dataDir || current.generation !== initial.generation
      || current.origin !== initial.origin || current.context.installationId !== initial.context.installationId
      || current.context.familyEpoch !== initial.context.familyEpoch || current.capturedAtMs < initial.capturedAtMs) denied();
  }
  function origin(request: Request, initial: Snapshot) {
    if (request.headers.get('origin') !== initial.origin || new URL(request.url).origin !== initial.origin) denied();
    const site = request.headers.get('sec-fetch-site');
    if (site !== null && site !== 'same-origin' && site !== 'none') denied();
  }
  async function observed<T>(initial: Snapshot, work: () => Promise<T>): Promise<T> {
    unchanged(initial); const result = await work(); unchanged(initial); return result;
  }
  function registry(initial: Snapshot) { return getDeviceRegistry(initial.dataDir, initial.code); }
  function deviceExpiry(device: SyncDevice) {
    const seen = Date.parse(device.lastSeenAtUtc), now = Date.now(), expiresAtMs = seen + DEVICE_IDLE_EXPIRY_MS;
    if (!Number.isSafeInteger(seen) || !childTime(now) || !Number.isSafeInteger(expiresAtMs)
      || seen > now || expiresAtMs <= now) denied();
    return expiresAtMs;
  }
  /** This browser's paired device. It is neither child nor parent by itself (shared devices). */
  async function requestDevice(request: Request, initial: Snapshot) {
    const token = readCookie(request, SYNC_COOKIE);
    if (!isDeviceToken(token)) denied(); // No legacy exchange or body/header role fallback.
    const device = await observed(initial, () => registry(initial).findByToken(token));
    if (!device || !validDeviceId(device.id)) denied();
    deviceExpiry(device); return device;
  }
  async function knownChild(initial: Snapshot, key: string) {
    explicitChild(key);
    const members = await observed(initial, () => getFamilyRegistry(initial.dataDir).list());
    if (!members.some(member => member.key === key)) denied();
  }
  async function selectedChild(initial: Snapshot, key: string, device: SyncDevice): Promise<ChildServerPrincipal> {
    await knownChild(initial, key);
    const current = await observed(initial, () => registry(initial).get(device.id));
    if (!current || !childAuthorityKeys(current).includes(key)) denied();
    return { ...initial.context, deviceId: current.id, role: 'child', childKeys: [key], expiresAtMs: deviceExpiry(current) };
  }
  async function parentFromRequest(initial: Snapshot, request: Request): Promise<ParentServerPrincipal> {
    const identity = await observed(initial, () => readParentSessionIdentity(request));
    if (!identity) denied();
    // The server parent session makes the parent; the paired device only says which browser acted.
    const device = await requestDevice(request, initial);
    const current = await observed(initial, () => readParentSessionIdentityByAuthorityId(identity.authorityId));
    if (!current) denied();
    return { ...initial.context, deviceId: device.id, role: 'parent', authorityId: current.authorityId,
      expiresAtMs: Math.min(current.expiresAtMs, deviceExpiry(device)) };
  }
  async function mintChild(initial: Snapshot, principal: ChildServerPrincipal, key: string) {
    unchanged(initial);
    const bridge = createChildAuthorizationBridge({ resolveChild: async () => principal, resolveParent: async () => null });
    return bridge.child(undefined, key);
  }
  async function mintPair(initial: Snapshot, child: ChildServerPrincipal, parent: ParentServerPrincipal, key: string): Promise<ChildRunActors> {
    // Roles used to keep these two devices apart; shared devices keep the separation explicitly.
    if (child.deviceId === parent.deviceId) denied();
    unchanged(initial);
    const bridge = createChildAuthorizationBridge({ resolveChild: async () => child, resolveParent: async () => parent });
    const proofs = { child: await bridge.child(undefined, key), parent: await bridge.parent(undefined) };
    unchanged(initial); return proofs;
  }
  async function guarded<T>(request: Request, work: (initial: Snapshot) => Promise<T>): Promise<T> {
    try {
      const initial = snapshot(); origin(request, initial);
      return await withAgentLifecycle(async () => {
        unchanged(initial); const result = await work(initial); unchanged(initial); return result;
      });
    } catch (error) {
      // Authentication/storage-reader details are hidden. A future service still
      // needs its own error boundary for domain errors from its authorized work.
      if (error instanceof OperationFailure) throw error.error;
      return denied();
    }
  }
  async function operate<A, T>(work: (authority: A) => Promise<T>, authority: A): Promise<T> {
    try { return await work(authority); } catch (error) { throw new OperationFailure(error); }
  }
  return {
    withChild<T>(request: Request, key: string, work: (child: ChildAuthority) => Promise<T>): Promise<T> {
      return guarded(request, async initial => {
        explicitChild(key);
        const device = await requestDevice(request, initial);
        const principal = await selectedChild(initial, key, device);
        const proof = await mintChild(initial, principal, key); unchanged(initial);
        return operate(work, proof);
      });
    },
    withParent<T>(request: Request, work: (parent: ParentAuthority) => Promise<T>): Promise<T> {
      return guarded(request, async initial => {
        const principal = await parentFromRequest(initial, request);
        const bridge = createChildAuthorizationBridge({ resolveChild: async () => null, resolveParent: async () => principal });
        const proof = await bridge.parent(undefined); unchanged(initial); return operate(work, proof);
      });
    },
    /** Parent approves an explicit existing child device; no child cookie is delegated. */
    withApproval<T>(request: Request, target: { childKey: string; deviceId: string }, work: (actors: ChildRunActors) => Promise<T>): Promise<T> {
      let captured: Record<string, unknown>;
      try { captured = childMetadata(target, ['childKey', 'deviceId']); } catch { return Promise.reject(new ChildAuthorizationError('unauthorized')); }
      return guarded(request, async initial => {
        const key = captured.childKey, id = captured.deviceId;
        explicitChild(key); if (!validDeviceId(id)) denied();
        const parent = await parentFromRequest(initial, request);
        const device = await observed(initial, () => registry(initial).get(id));
        if (!device) denied();
        const child = await selectedChild(initial, key, device);
        return operate(work, await mintPair(initial, child, parent, key));
      });
    },
    /**
     * Child-side continuation: parent authority is re-read by the opaque hash in
     * a SERVER grant. The child's body or parent-session cookie cannot select it.
     * This resolves identities only: authorized work must still enforce the run's
     * state, expiration and one-shot transition in the run store before continuing.
     */
    withRun<T>(request: Request, key: string, runId: string, work: (actors: ChildRunActors) => Promise<T>): Promise<T> {
      return guarded(request, async initial => {
        explicitChild(key); if (!childOpaqueId(runId)) denied();
        const readGrant = loadGrant; if (!readGrant) denied();
        const device = await requestDevice(request, initial);
        let child = await selectedChild(initial, key, device);
        const proof = await mintChild(initial, child, key);
        const raw = await observed(initial, () => readGrant(proof, runId));
        const grant = childMetadata(raw, ['installationId', 'familyEpoch', 'childKey', 'deviceId', 'parentAuthorityId', 'parentDeviceId']);
        if (grant.installationId !== initial.context.installationId || grant.familyEpoch !== initial.context.familyEpoch
          || grant.childKey !== key || grant.deviceId !== device.id || !childDigest(grant.parentAuthorityId)
          || !validDeviceId(grant.parentDeviceId)) denied();
        const authorityId = grant.parentAuthorityId, parentId = grant.parentDeviceId;
        const identity = await observed(initial, () => readParentSessionIdentityByAuthorityId(authorityId));
        const parentDevice = await observed(initial, () => registry(initial).get(parentId));
        if (!identity || !parentDevice) denied();
        child = await selectedChild(initial, key, device);
        const parent: ParentServerPrincipal = { ...initial.context, deviceId: parentId, role: 'parent', authorityId,
          expiresAtMs: Math.min(identity.expiresAtMs, deviceExpiry(parentDevice)) };
        return operate(work, await mintPair(initial, child, parent, key));
      });
    },
  };
}
