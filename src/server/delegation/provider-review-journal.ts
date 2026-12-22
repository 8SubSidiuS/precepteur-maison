/** Private provider nonce journal. Caller already owns the genuine family lifecycle.
 * Review evidence remains non-authorizing; the distinct paid purpose has its own durable
 * authorization/start and opaque maps. No HTTP factory, claim, reservation or dispatch.
 */
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { constants, type Stats } from 'node:fs';
import { lstat, mkdir, open, realpath, type FileHandle } from 'node:fs/promises';
import path from 'node:path';
import { captureProviderRequest } from './provider-request';
import { authorizedCanonicalJson, captureAuthorizedJson } from '@/engines/delegation/projection-json';
import { agentFamilyGeneration } from '../agent/lifecycle';
import { agentOrigin } from '../agent/service';
import { readSyncConfig } from '@/server/sync/config';
import { AUTH_CONTEXT_FRESHNESS_MS, AuthSafetyError, readParentApprovalContextEvidence,
  type AuthSafetyStore, type ParentApprovalContextEvidence } from '../agent/auth-safety';
import { createAuthSafetyPasskeyService, takeVerifiedParentAssertion } from '../agent/auth-safety-passkey';
import { assertParentReviewUvStore, readParentReviewUvPort, readParentReviewContextEvidence,
  type createParentReviewPasskeyService, type ParentReviewContextEvidence, type ParentReviewNonceContext } from '../agent/parent-review-passkey';
import { ChildAuthorizationError, readChildRunActor, readChildRunActors, childMetadata, childOpaqueId,
  type ChildAuthority, type ChildRunActors, type ParentAuthority, type ChildClaimTrust } from './child-authorization';
import { assertReviewedChildRunStore, type ReviewedChildRunStore } from './child-reviewed-run-store';
import { createChildRunFileIo, ChildRunStoreError } from './child-run-file-io';
import { ProviderPolicyError, readRecognizedProviderPolicy, type ProviderPolicyRegistry, type RecognizedProviderPolicy, type ProviderPolicyView } from './provider-policy-registry';
import { deriveProviderRunBindingV4, PROVIDER_RUN_SELECTION_MAX_MS, PROVIDER_RUNS_MAX,
  PROVIDER_RUN_FILE_MAX_BYTES, type ProviderPreparedRunV4, type ProviderRunBindingV4 } from './provider-run-schema';
// Real codec dependency from the independent journal-schema unit; never a stub or a v3 cast.
import { parseProviderReviewNonce, parseProviderJournalNonce, parseStoredProviderJournal,
  parseProviderPaidReviewNonce, PROVIDER_PAID_INTENT_PURPOSE,
  PROVIDER_REVIEW_ATTEMPTS_MAX, PROVIDER_REVIEW_NONCE_MAX_MS,
  type ProviderReviewNonce, type ProviderJournalNonce, type ProviderPaidReviewNonce, type ProviderPaidAuthorization, type ProviderJournalData } from './provider-review-journal-schema';
import type { ProviderPaidIntentDelivery, ProviderPaidIntentBody, ProviderRunGrant, ProviderExecution, ProviderExecutionView, ProviderPaidOptions } from './provider-paid-intent';

export const PROVIDER_REVIEW_JOURNAL_DIRECTORY = 'provider-review-journal';
export const PROVIDER_REVIEW_JOURNAL_MARKER = 'provider-review-journal-established.json';
export const PROVIDER_REVIEW_JOURNAL_FILENAME = 'journal.json';
const NONCE_MAX_MS = PROVIDER_REVIEW_NONCE_MAX_MS, RUNS_MAX = PROVIDER_RUNS_MAX,
  ATTEMPTS_MAX = PROVIDER_REVIEW_ATTEMPTS_MAX, FILE_MAX = PROVIDER_RUN_FILE_MAX_BYTES;
const sha = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex');
function fail(code: ConstructorParameters<typeof ChildRunStoreError>[0]): never { throw new ChildRunStoreError(code); }
const errno = (error: unknown, code: string) => (error as NodeJS.ErrnoException)?.code === code;
type ParentReviewService = ReturnType<typeof createParentReviewPasskeyService>;
export interface ProviderReviewJournalOptions {
  /** Fixed private installation root from server composition, never a body/run/config address. */
  installationDirectory: string; runs: ReviewedChildRunStore; registry: ProviderPolicyRegistry;
  authStore: AuthSafetyStore; parentReview: ParentReviewService; now?: () => number;
}
export type ProviderJournalActors =
  | { readonly mode: 'shared-passkey'; readonly child: ChildAuthority; readonly context: ParentApprovalContextEvidence }
  | { readonly mode: 'separate-reviewed-passkey'; readonly actors: ChildRunActors; readonly context: ParentReviewContextEvidence };
declare const pendingBrand: unique symbol;
declare const consumedBrand: unique symbol;
declare const evidenceBrand: unique symbol;
declare const retirementBrand: unique symbol;
declare const reopenBrand: unique symbol;
export interface PendingProviderReview { readonly [pendingBrand]: true }
export interface ConsumedProviderReview { readonly [consumedBrand]: true }
export interface ProviderJournalUvEvidence { readonly [evidenceBrand]: true }
export interface ProviderJournalRetirement { readonly [retirementBrand]: true }
export interface ProviderJournalReopen { readonly [reopenBrand]: true }
interface ReopenPermission {
  root: string; native: ReviewedChildRunStore; store: AuthSafetyStore; stamp: ReturnType<typeof stamp>;
  generation: number; identity: object; previousRegistry: ProviderPolicyRegistry; previousReview: ParentReviewService;
}
const retiredRoots = new Map<string, object>();
const unavailableRoots = new Set<string>();
const reopenPermissions = new WeakMap<object, ReopenPermission>();
export interface ProviderJournalUvView {
  readonly prepared: ProviderPreparedRunV4; readonly owner: Readonly<{ familyEpoch: string; bootId: string }>;
  readonly nonce: ProviderReviewNonce; readonly credentialIdSha256: string;
  readonly verifiedAtMs: number; readonly expiresAtMs: number;
}
interface Entry { policy: RecognizedProviderPolicy; prepared: ProviderPreparedRunV4; revision: number }
interface Ticket { run: Entry; nonce: ProviderJournalNonce; revision: number; actors: ProviderJournalActors }
const evidenceReaders = new WeakMap<object, () => ProviderJournalUvView>();
/** Nominal UV evidence only. There is no consumer turning it into grant/start/spend authority. */
export function readProviderJournalUvEvidence(raw: unknown): ProviderJournalUvView {
  const read = raw && typeof raw === 'object' ? evidenceReaders.get(raw) : undefined;
  if (!read) return fail('scope'); return read();
}
export interface ProviderReviewJournal {
  prepareUnderLifecycle(child: ChildAuthority, policy: RecognizedProviderPolicy): Promise<ProviderPreparedRunV4>;
  targetUnderLifecycle(parent: ParentAuthority, runId: string): Readonly<{ childKey: string; deviceId: string }>;
  /** Optional PRIVATE absolute ceiling only shortens the nonce; no HTTP mode or renewal. */
  beginUnderLifecycle(actors: ProviderJournalActors, runId: string, ceremonyEndMs?: number): Promise<{ pending: PendingProviderReview; challengeId: string }>;
  optionsUnderLifecycle(request: Request, actors: ProviderJournalActors, pending: PendingProviderReview): Promise<Awaited<ReturnType<ReturnType<typeof readParentReviewUvPort>['createOptions']>>>;
  consumeUnderLifecycle(actors: ProviderJournalActors, runId: string, challengeId: string): Promise<ConsumedProviderReview>;
  verifyUnderLifecycle(request: Request, actors: ProviderJournalActors, receipt: ConsumedProviderReview, response: unknown): Promise<ProviderJournalUvEvidence>;
  closeAdmission(): void; close(): Promise<void>;
}
export interface OwnedProviderReviewJournal {
  readonly journal: ProviderReviewJournal;
  readonly maintenance: {
    beginRetirementUnderLifecycle(): ProviderJournalRetirement;
    persistRetirementUnderLifecycle(retirement: ProviderJournalRetirement): Promise<void>;
    /** Actual successful family finalizer only, AFTER its final generation boundary. */
    completeRetirementUnderLifecycle(retirement: ProviderJournalRetirement): ProviderJournalReopen;
  };
}
/** Fixed composition, never an injected writer/identity/clock or a recognized JSON snapshot. */
export interface ProviderJournalCoordinatorPort {
  assertCurrent(): number;
  assertRequest(request: Request): void;
  readPolicy(policy: RecognizedProviderPolicy): ProviderPolicyView;
  deriveBinding(policy: RecognizedProviderPolicy): ProviderRunBindingV4;
  prepareUnderLifecycle: ProviderReviewJournal['prepareUnderLifecycle'];
  targetUnderLifecycle: ProviderReviewJournal['targetUnderLifecycle'];
  readPreparedUnderLifecycle(actors: ProviderJournalActors, runId: string): Promise<ProviderPreparedRunV4>;
  beginUnderLifecycle(actors: ProviderJournalActors, runId: string, ceremonyEndMs: number): Promise<{ pending: PendingProviderReview; challengeId: string }>;
  optionsUnderLifecycle: ProviderReviewJournal['optionsUnderLifecycle'];
  consumeUnderLifecycle: ProviderReviewJournal['consumeUnderLifecycle'];
  verifyUnderLifecycle: ProviderReviewJournal['verifyUnderLifecycle'];
  readUvEvidence(raw: unknown): ProviderJournalUvView;
  closeAdmission(): void;
  close(): Promise<void>;
}
const coordinatorPorts = new WeakMap<object, ProviderJournalCoordinatorPort>();
export interface ProviderPaidIntentPort {
  openUnderLifecycle(request: Request, actual: ProviderJournalActors, runId: string): Promise<ProviderPaidIntentDelivery>;
  acknowledgeUnderLifecycle(request: Request, actual: ProviderJournalActors, delivery: ProviderPaidIntentDelivery, declarations: unknown): Promise<void>;
  optionsUnderLifecycle(request: Request, actual: ProviderJournalActors, delivery: ProviderPaidIntentDelivery): Promise<ProviderPaidOptions>;
  authorizeUnderLifecycle(request: Request, actual: ProviderJournalActors, delivery: ProviderPaidIntentDelivery, challengeId: string, assertion: unknown): Promise<ProviderRunGrant>;
  startUnderLifecycle(request: Request, child: ChildAuthority, grant: ProviderRunGrant): Promise<ProviderExecution>;
  target(raw: unknown): Readonly<{ mode: ProviderJournalActors['mode']; childKey: string; deviceId: string; runId: string }>;
  readExecution(raw: unknown): ProviderExecutionView;
}
const paidPorts = new WeakMap<object, ProviderPaidIntentPort>();
export function readProviderPaidIntentPort(raw: unknown): ProviderPaidIntentPort {
  const port = raw && typeof raw === 'object' ? paidPorts.get(raw) : undefined;
  if (!port) return fail('scope'); return port;
}
/** Same owner graph ONLY. Reject copies/wrappers without reading their properties. */
export function readProviderReviewJournalCoordinatorPort(rawOwned: unknown): ProviderJournalCoordinatorPort {
  const port = rawOwned && typeof rawOwned === 'object' ? coordinatorPorts.get(rawOwned) : undefined;
  if (!port) return fail('scope'); port.assertCurrent(); return port;
}
function actors(raw: ProviderJournalActors): ProviderJournalActors {
  if (!raw || typeof raw !== 'object') return fail('invalid-input');
  const descriptor = Object.getOwnPropertyDescriptor(raw, 'mode');
  if (!descriptor || !('value' in descriptor)) return fail('invalid-input');
  const mode = childMetadata(raw, descriptor.value === 'shared-passkey' ? ['mode', 'child', 'context'] : ['mode', 'actors', 'context']);
  if (mode.mode === 'shared-passkey') {
    const value: ProviderJournalActors = { mode: 'shared-passkey', child: mode.child as ChildAuthority, context: mode.context as ParentApprovalContextEvidence };
    return Object.freeze(value);
  }
  if (mode.mode !== 'separate-reviewed-passkey') return fail('invalid-input');
  const pair = childMetadata(mode.actors, ['child', 'parent']);
  const value: ProviderJournalActors = { mode: 'separate-reviewed-passkey', actors: Object.freeze({ child: pair.child as ChildAuthority, parent: pair.parent as ParentAuthority }), context: mode.context as ParentReviewContextEvidence };
  return Object.freeze(value);
}
function nonceMinimum(nonce: Extract<ProviderJournalNonce, { mode: 'separate-reviewed-passkey' }>): ParentReviewNonceContext {
  return { contextRef: nonce.contextRef, authEpoch: nonce.authEpoch, authGeneration: nonce.authGeneration,
    parentAuthorityId: nonce.parentAuthorityId, parentDeviceId: nonce.parentDeviceId, origin: nonce.origin, rpId: nonce.rpId,
    challenge: nonce.challenge, createdAtMs: nonce.createdAtMs, expiresAtMs: nonce.expiresAtMs };
}
function stamp(trust: ChildClaimTrust) { return { installationId: trust.installationId, familyEpoch: trust.familyEpoch, bootId: trust.bootId, keyId: trust.keyId }; }
function sameStamp(a: ReturnType<typeof stamp>, b: ReturnType<typeof stamp>) {
  return a.installationId === b.installationId && a.familyEpoch === b.familyEpoch && a.bootId === b.bootId && a.keyId === b.keyId;
}
function privateFile(info: Stats) {
  return info.isFile() && info.nlink === 1 && (info.mode & 0o777) === 0o600 && (!process.getuid || info.uid === process.getuid());
}
/** Resume exact state only. No initialization, rebind, repair or adoption fallback. */
export function createProviderReviewJournal(options: ProviderReviewJournalOptions) { return openJournal(options, 'resume'); }
/** Explicit server-maintenance first establishment, never selected from an HTTP request. */
export function establishProviderReviewJournal(options: ProviderReviewJournalOptions) { return openJournal(options, 'establish'); }
/** Bootstrap maintenance AFTER actual native.resume. Valid existing marker/file required; retire all before rebind. */
export function resumeRetiredProviderReviewJournal(options: ProviderReviewJournalOptions) { return openJournal(options, 'retire'); }
/** Consumes the exact successful finalizer's local permission before any await. */
export function reopenProviderReviewJournal(options: ProviderReviewJournalOptions, raw: ProviderJournalReopen) {
  const permission = reopenPermissions.get(raw); reopenPermissions.delete(raw);
  if (!permission) return Promise.reject(new ChildRunStoreError('closed'));
  return openJournal(options, 'resume', permission);
}

async function openJournal(options: ProviderReviewJournalOptions, opening: 'resume' | 'establish' | 'retire', permission?: ReopenPermission): Promise<OwnedProviderReviewJournal> {
  const native = options.runs, store = options.authStore, registry = options.registry, parentReview = options.parentReview;
  assertReviewedChildRunStore(native); assertParentReviewUvStore(parentReview, store);
  const readNative = native.context, readInstallation = store.childRunInstallation;
  const parentUv = readParentReviewUvPort(parentReview), readParentCurrent = parentReview.contextByServerReference.bind(parentReview);
  const readCredential = parentReview.credentialByServerReference.bind(parentReview), refreshShared = store.sharedContextByServerReference.bind(store);
  const sharedUv = createAuthSafetyPasskeyService({ store });
  if (typeof options.installationDirectory !== 'string' || !options.installationDirectory.trim()) return fail('invalid-input');
  const clock = options.now ?? Date.now, root = path.resolve(options.installationDirectory);
  if (unavailableRoots.has(root)) return fail('storage');
  const directory = path.join(root, PROVIDER_REVIEW_JOURNAL_DIRECTORY), markerFile = path.join(root, PROVIDER_REVIEW_JOURNAL_MARKER);
  const config = readSyncConfig(), origin = agentOrigin(), generation = agentFamilyGeneration();
  const initial = stamp(readNative.call(native)); let expected = initial;
  if (retiredRoots.has(root)) {
    if (!permission || retiredRoots.get(root) !== permission.identity || permission.root !== root || permission.native !== native
      || permission.store !== store || permission.generation !== generation || !sameStamp(permission.stamp, initial)
      || permission.previousRegistry === registry || permission.previousReview === parentReview) return fail('closed');
  } else if (permission) return fail('closed');
  let seenV5 = false;
  let phase: 'opening' | 'ready' | 'retiring' | 'closed' | 'failed' = 'opening', version = 0;
  const activeRequests = new Set<AbortController>();
  const ownEvidence = new WeakSet<object>();
  const entries = new Map<string, Entry>(), currentNonces = new Map<string, ProviderJournalNonce>();
  let pending = new WeakMap<object, Ticket>(), consumed = new WeakMap<object, Ticket>();
  interface PaidIntent {
    entry: Entry; body: ProviderPaidIntentBody; scope: string; revision: number; monotonicEnd: number; grantMonotonicEnd: number; charge: number; handle?: object;
    phase: 'delivered' | 'acknowledged' | 'options' | 'verifying' | 'authorized' | 'failed'; pending?: object;
  }
  interface PaidGrant { intent: PaidIntent; authorization: ProviderPaidAuthorization; nonce: ProviderPaidReviewNonce; source: AbortSignal; used: boolean }
  let paidDeliveries = new WeakMap<object, PaidIntent>(), paidPending = new WeakMap<object, Ticket>(), paidConsumed = new WeakMap<object, Ticket>();
  let paidGrants = new WeakMap<object, PaidGrant>(), paidExecutions = new WeakMap<object, { grant: PaidGrant; view: ProviderExecutionView }>();
  const paidCurrent = new Map<string, PaidIntent>(); let paidBytes = 0, lastPaidMonotonic = performance.now();
  const retirements = new WeakMap<object, { persisting: boolean; persisted: boolean; completed: boolean; generation: number;
    identity: object; next: ReturnType<typeof stamp> | null }>();
  const io = createChildRunFileIo<ProviderJournalData>({ directory, installationId: initial.installationId,
    filename: PROVIDER_REVIEW_JOURNAL_FILENAME, lockFilename: '.provider-review-journal.lock', temporaryPrefix: '.provider-review-journal-',
    maximumBytes: FILE_MAX, strict: true, now: clock, readKeyId: () => expected.keyId,
    parse(raw) { try { const data = parseStoredProviderJournal(raw);
      if (seenV5 && data.version !== 5) return fail('corrupt'); if (data.version === 5) seenV5 = true; return data;
    } catch { return fail('corrupt'); } } });
  function detach(next: 'retiring' | 'closed' | 'failed') {
    if (next === 'failed') unavailableRoots.add(root);
    phase = next; version++; entries.clear(); currentNonces.clear(); pending = new WeakMap(); consumed = new WeakMap();
    paidDeliveries = new WeakMap(); paidPending = new WeakMap(); paidConsumed = new WeakMap();
    paidGrants = new WeakMap(); paidExecutions = new WeakMap(); paidCurrent.clear(); paidBytes = 0;
    for (const controller of activeRequests) controller.abort(); activeRequests.clear();
  }
  function operationRequest(raw: Request) {
    if (!(raw instanceof Request)) return fail('invalid-input');
    return captureProviderRequest(raw, activeRequests, phase !== 'ready');
  }
  function sourceConfiguration() {
    const next = readSyncConfig();
    if (!config.enabled || !config.code || !next.enabled || next.code !== config.code || path.resolve(next.dataDir) !== path.resolve(config.dataDir)
      || agentOrigin() !== origin) return fail('scope');
  }
  function sourceCurrent() { sourceConfiguration(); if (agentFamilyGeneration() !== generation) return fail('scope'); }
  function at() { try { return io.now(); } catch (error) { detach('failed'); throw error; } }
  function current() {
    if (phase === 'closed' || phase === 'retiring') return fail('closed'); if (phase === 'failed') return fail('storage');
    if (io.state.poisoned) { detach('failed'); return fail('storage'); }
    try { sourceCurrent(); if (!sameStamp(stamp(readNative.call(native)), expected)) return fail('scope'); return at(); }
    catch (error) { detach('failed'); throw error; }
  }
  function admission() { const t = current(); if (phase !== 'ready') return fail('not-initialized'); return t; }
  function checkedChild(raw: ChildAuthority, t: number) {
    const child = readChildRunActor(raw, t);
    if (child.kind !== 'child' || child.installationId !== expected.installationId || child.familyEpoch !== expected.familyEpoch) return fail('scope'); return child;
  }
  function checkedEntry(runId: string, t = admission()) {
    const entry = entries.get(runId); if (!entry || t >= entry.prepared.expiresAtMs || t >= entry.prepared.selectionExpiresAtMs) return fail('state');
    const policy = readRecognizedProviderPolicy(registry, entry.policy), binding = deriveProviderRunBindingV4(registry, entry.policy);
    if (JSON.stringify(binding) !== JSON.stringify(entry.prepared.binding) || policy.expiresAtMs < entry.prepared.selectionExpiresAtMs
      || binding.installationBudgetScopeSha256 !== sha(`precepteur/p4/provider-budget-description/v1\n${expected.installationId}`)) return fail('scope'); return entry;
  }
  function checkedActors(raw: ProviderJournalActors, entry: Entry, nonce?: ProviderJournalNonce) {
    const t = admission(), e = checkedEntry(entry.prepared.runId, t); if (e !== entry) return fail('scope');
    const child = checkedChild(raw.mode === 'shared-passkey' ? raw.child : raw.actors.child, t);
    if (child.deviceId !== entry.prepared.deviceId || child.childKey !== entry.prepared.childKey) return fail('scope');
    const context = raw.mode === 'shared-passkey' ? readParentApprovalContextEvidence(raw.context, t) : readParentReviewContextEvidence(raw.context, t);
    if (context.origin !== origin || context.rpId !== new URL(origin).hostname) return fail('scope');
    let parentExpiry = Number.MAX_SAFE_INTEGER;
    if (raw.mode === 'separate-reviewed-passkey') {
      const pair = readChildRunActors(raw.actors, t), view = readParentReviewContextEvidence(raw.context, t);
      if (pair.parent.deviceId === child.deviceId || pair.parent.authorityId !== view.parentAuthorityId || pair.parent.deviceId !== view.parentDeviceId) return fail('scope');
      parentExpiry = pair.parent.expiresAtMs;
    }
    if (nonce) {
      if (nonce.mode !== raw.mode || nonce.contextRef !== context.contextRef || nonce.authEpoch !== context.authEpoch
        || nonce.authGeneration !== context.authGeneration || nonce.origin !== context.origin || nonce.rpId !== context.rpId || t >= nonce.expiresAtMs) return fail('scope');
      if (nonce.mode === 'separate-reviewed-passkey' && raw.mode === 'separate-reviewed-passkey') {
        const view = readParentReviewContextEvidence(raw.context, t);
        if (nonce.parentAuthorityId !== view.parentAuthorityId || nonce.parentDeviceId !== view.parentDeviceId) return fail('scope');
      }
    }
    return { t, child, context, parentExpiry };
  }
  function liveTicket(ticket: Ticket, raw: ProviderJournalActors, status: 'pending' | 'consumed') {
    checkedActors(raw, ticket.run, ticket.nonce);
    const nonce = currentNonces.get(ticket.run.prepared.runId);
    if (ticket.revision !== ticket.run.revision || !nonce || nonce.challengeId !== ticket.nonce.challengeId || nonce.status !== status) return fail('state');
    if (ticket.nonce.purpose === PROVIDER_PAID_INTENT_PURPOSE) {
      const t = paidTime(), d = paidCurrent.get(ticket.run.prepared.runId);
      if (!d || d.phase === 'failed' || d.body.intentId !== ticket.nonce.intentId || d.body.intentSha256 !== ticket.nonce.intentSha256
        || t.wall >= d.body.expiresAtMs || t.monotonic >= d.monotonicEnd) return fail('state');
    }
  }
  async function syncRoot() {
    const file = await open(root, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
    try { await file.sync(); } finally { await file.close(); }
  }
  async function privateRoot() {
    const info = await lstat(root);
    if (!info.isDirectory() || (info.mode & 0o777) !== 0o700 || (process.getuid && info.uid !== process.getuid()) || await realpath(root) !== root) return fail('unsafe-storage');
  }
  async function readMarker(expectedText?: string) {
    let handle: FileHandle | undefined;
    try {
      handle = await open(markerFile, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      const info = await handle.stat(); if (!privateFile(info) || info.size > 1024) return fail('unsafe-storage');
      const buffer = Buffer.alloc(1025); let size = 0;
      while (size < buffer.length) { const part = await handle.read(buffer, size, buffer.length - size, size); if (!part.bytesRead) break; size += part.bytesRead; }
      const after = await handle.stat(), present = await lstat(markerFile);
      if (size > 1024 || size !== info.size || !privateFile(after) || !privateFile(present)
        || info.dev !== after.dev || info.ino !== after.ino || info.size !== after.size
        || info.dev !== present.dev || info.ino !== present.ino || info.size !== present.size) return fail('corrupt');
      const bytes = buffer.subarray(0, size);
      if (expectedText !== undefined && !bytes.equals(Buffer.from(expectedText, 'utf8'))) return fail('storage');
      const value = childMetadata(JSON.parse(bytes.toString('utf8')), ['version', 'purpose', 'installationId']);
      if (value.version !== 1 || value.purpose !== 'provider-review-journal-established' || value.installationId !== initial.installationId) return fail('scope');
    } catch (error) {
      if (error instanceof ChildRunStoreError) throw error;
      if (errno(error, 'ENOENT')) return fail('not-initialized'); if (errno(error, 'ELOOP')) return fail('unsafe-storage');
      if (error instanceof SyntaxError || error instanceof ChildAuthorizationError) return fail('corrupt'); throw error;
    } finally { await handle?.close(); }
  }
  function retireData(data: ProviderJournalData, t: number, next: ReturnType<typeof stamp>): ProviderJournalData {
    return { ...data, ...next, clockMs: t, runs: data.runs.map(row => ({ ...row, retiredAtMs: row.retiredAtMs ?? t })),
      nonces: data.nonces.map(n => parseProviderJournalNonce({ ...n, status: 'invalidated' })) };
  }
  async function guarded<T>(work: () => Promise<T>): Promise<T> {
    try { return await work(); }
    catch (error) {
      if (error instanceof ChildRunStoreError ? ['storage', 'corrupt', 'unsafe-storage', 'locked', 'clock'].includes(error.code)
        : !(error instanceof ChildAuthorizationError || error instanceof AuthSafetyError || error instanceof ProviderPolicyError)) detach('failed');
      throw error;
    }
  }
  try {
    const installation = await readInstallation.call(store); current();
    if (!installation.established || installation.installationId !== initial.installationId) return fail('scope');
    await privateRoot(); current();
    if (opening === 'establish') {
      let exists = false;
      for (const candidate of [markerFile, directory]) { try { await lstat(candidate); exists = true; } catch (error) { if (!errno(error, 'ENOENT')) throw error; } current(); }
      if (exists) return fail('already-initialized');
      const text = JSON.stringify({ version: 1, purpose: 'provider-review-journal-established', installationId: initial.installationId });
      const marker = await open(markerFile, 'wx', 0o600);
      try { await marker.writeFile(text); await marker.sync(); } finally { await marker.close(); }
      await syncRoot(); await readMarker(text); current();
      await mkdir(directory, { mode: 0o700 }); await syncRoot(); current();
      await io.serial(() => io.locked(async save => {
        const data = parseStoredProviderJournal({ format: 'precepteur-provider-review-journal', version: 4, ...expected, clockMs: at(), runs: [], nonces: [] });
        await save(data); current(); io.state.current = { familyEpoch: expected.familyEpoch, bootId: expected.bootId }; io.state.ready = true;
        io.afterCommit(current);
      }), true);
    } else {
      await readMarker(); current();
      await io.serial(() => io.locked(async save => {
        const { data } = await io.readStored(); const t = at(); current();
        if (opening === 'resume' && !sameStamp(data, expected)) return fail('scope');
        // Opening is not ready yet: validate the old parsed header without a live
        // native key reader. Only explicit bootstrap maintenance may retire it.
        if (opening === 'retire') { await save(retireData(data, t, expected)); current(); }
        io.state.current = { familyEpoch: expected.familyEpoch, bootId: expected.bootId }; io.state.ready = true; io.afterCommit(current);
      }), true);
    }
    phase = 'ready';
    if (permission) retiredRoots.delete(root);
  } catch (error) { detach('failed'); await io.close(); throw error; }
  function matchRow(data: ProviderJournalData, entry: Entry) {
    const row = data.runs.find(r => r.prepared.runId === entry.prepared.runId);
    if (!row || row.retiredAtMs !== null || row.owner.familyEpoch !== expected.familyEpoch || row.owner.bootId !== expected.bootId
      || JSON.stringify(row.prepared) !== JSON.stringify(entry.prepared)) return fail('scope'); return row;
  }
  function fileBound(data: ProviderJournalData) {
    // Reconstructed PRIVATE records only, matching the shared IO's raw preflight.
    if (Buffer.byteLength(JSON.stringify(data), 'utf8') > FILE_MAX) return fail('full');
  }
  function checkRequest(request: Request) {
    admission();
    if (request.signal.aborted || new URL(request.url).origin !== origin || request.headers.get('origin') !== origin) return fail('scope');
  }
  async function checkDiskTicket(ticket: Ticket, actual: ProviderJournalActors) {
    await io.serial(() => io.locked(async () => {
      liveTicket(ticket, actual, 'consumed'); const { data } = await io.readStored();
      liveTicket(ticket, actual, 'consumed'); matchRow(data, ticket.run);
      const stored = data.nonces.find(n => n.challengeId === ticket.nonce.challengeId && n.runId === ticket.nonce.runId);
      if (!stored || JSON.stringify(stored) !== JSON.stringify(ticket.nonce)) return fail('scope');
      io.afterCommit(() => liveTicket(ticket, actual, 'consumed'));
    }));
  }
  async function verifyTicket<N extends ProviderJournalNonce, T>(rawRequest: Request, rawActors: ProviderJournalActors, ticket: Ticket & { nonce: N }, response: unknown,
    finish: (view: Omit<ProviderJournalUvView, 'nonce'> & { readonly nonce: N }, guard: () => number,
      proofContext: ParentApprovalContextEvidence | ParentReviewContextEvidence) => T | Promise<T>): Promise<T> {
      const operation = operationRequest(rawRequest);
      try {
        const request = operation.request, actual = actors(rawActors), capturedResponse = captureAuthorizedJson(response);
        if (Buffer.byteLength(JSON.stringify(capturedResponse), 'utf8') > 48 * 1024) return fail('invalid-input');
        checkRequest(request); liveTicket(ticket, actual, 'consumed');
        const started = at(), proofVersion = version;
        const initialContext = actual.mode === 'shared-passkey' ? readParentApprovalContextEvidence(actual.context, started) : readParentReviewContextEvidence(actual.context, started);
        const observedAt = 'verifiedAtMs' in initialContext ? initialContext.verifiedAtMs : initialContext.observedAtMs;
        const child = readChildRunActor(actual.mode === 'shared-passkey' ? actual.child : actual.actors.child, started);
        const parent = actual.mode === 'separate-reviewed-passkey' ? readChildRunActors(actual.actors, started).parent : null;
        const deadline = Math.min(started + AUTH_CONTEXT_FRESHNESS_MS, observedAt + AUTH_CONTEXT_FRESHNESS_MS,
          initialContext.expiresAtMs, ticket.nonce.expiresAtMs, child.verifiedAtMs + AUTH_CONTEXT_FRESHNESS_MS, child.expiresAtMs,
          parent ? parent.verifiedAtMs + AUTH_CONTEXT_FRESHNESS_MS : Number.MAX_SAFE_INTEGER, parent?.expiresAtMs ?? Number.MAX_SAFE_INTEGER);
        const guard = () => { checkRequest(request); liveTicket(ticket, actual, 'consumed');
          const t = at(); if (operation.sourceSignal.aborted || proofVersion !== version || t >= deadline) return fail('state'); return t; };
        await checkDiskTicket(ticket, actual); guard();
        let credentialIdSha256: string;
        let proofContext: ParentApprovalContextEvidence | ParentReviewContextEvidence = actual.context;
        if (actual.mode === 'shared-passkey' && ticket.nonce.mode === 'shared-passkey') {
          const assertion = await sharedUv.verifyParentApprovalAssertion(request, { context: actual.context, expectedChallenge: ticket.nonce.challenge,
            response: capturedResponse, nonceExpiresAtMs: ticket.nonce.expiresAtMs }); guard();
          const verified = takeVerifiedParentAssertion(assertion, at());
          if (verified.challengeSha256 !== ticket.nonce.challengeSha256 || verified.contextRef !== ticket.nonce.contextRef
            || verified.authEpoch !== ticket.nonce.authEpoch || verified.authGeneration !== ticket.nonce.authGeneration
            || verified.origin !== ticket.nonce.origin || verified.rpId !== ticket.nonce.rpId) return fail('scope');
          credentialIdSha256 = verified.credentialIdSha256;
          const refreshed = await refreshShared({ contextRef: ticket.nonce.contextRef, authEpoch: ticket.nonce.authEpoch, authGeneration: ticket.nonce.authGeneration }); guard();
          if (!refreshed) return fail('scope');
          const current = readParentApprovalContextEvidence(refreshed, at());
          if (current.contextRef !== ticket.nonce.contextRef || current.authEpoch !== ticket.nonce.authEpoch
            || current.authGeneration !== ticket.nonce.authGeneration || current.origin !== ticket.nonce.origin || current.rpId !== ticket.nonce.rpId) return fail('scope');
          proofContext = refreshed;
        } else if (actual.mode === 'separate-reviewed-passkey' && ticket.nonce.mode === 'separate-reviewed-passkey') {
          const verified = await parentUv.verify(request, { context: actual.context, nonce: nonceMinimum(ticket.nonce), response: capturedResponse }); guard();
          if (verified.challengeSha256 !== ticket.nonce.challengeSha256 || verified.contextRef !== ticket.nonce.contextRef
            || verified.authEpoch !== ticket.nonce.authEpoch || verified.authGeneration !== ticket.nonce.authGeneration
            || verified.parentAuthorityId !== ticket.nonce.parentAuthorityId || verified.parentDeviceId !== ticket.nonce.parentDeviceId
            || verified.origin !== ticket.nonce.origin || verified.rpId !== ticket.nonce.rpId) return fail('scope');
          credentialIdSha256 = verified.credentialIdSha256;
          const refreshed = await readParentCurrent({ contextRef: ticket.nonce.contextRef, authEpoch: ticket.nonce.authEpoch, authGeneration: ticket.nonce.authGeneration,
            parentAuthorityId: ticket.nonce.parentAuthorityId, parentDeviceId: ticket.nonce.parentDeviceId }); guard();
          if (!refreshed) return fail('scope');
          const current = readParentReviewContextEvidence(refreshed, at());
          if (current.contextRef !== ticket.nonce.contextRef || current.authEpoch !== ticket.nonce.authEpoch || current.authGeneration !== ticket.nonce.authGeneration
            || current.parentAuthorityId !== ticket.nonce.parentAuthorityId || current.parentDeviceId !== ticket.nonce.parentDeviceId
            || current.origin !== ticket.nonce.origin || current.rpId !== ticket.nonce.rpId) return fail('scope');
          proofContext = refreshed;
        } else return fail('scope');
        if (!await readCredential(credentialIdSha256)) return fail('scope'); guard();
        await checkDiskTicket(ticket, actual);
        const verifiedAtMs = guard(), view = Object.freeze({ prepared: ticket.run.prepared,
          owner: Object.freeze({ familyEpoch: expected.familyEpoch, bootId: expected.bootId }), nonce: ticket.nonce,
          credentialIdSha256, verifiedAtMs, expiresAtMs: deadline });
        return finish(view, guard, proofContext);
      } finally { operation.release(); }
  }
  const journal: ProviderReviewJournal = Object.freeze({
    async prepareUnderLifecycle(rawChild: ChildAuthority, policy: RecognizedProviderPolicy): Promise<ProviderPreparedRunV4> {
      const child = rawChild, initialAt = admission(), identity = checkedChild(child, initialAt);
      const policyView = readRecognizedProviderPolicy(registry, policy), binding = deriveProviderRunBindingV4(registry, policy);
      if (binding.installationBudgetScopeSha256 !== sha(`precepteur/p4/provider-budget-description/v1\n${expected.installationId}`)) return fail('scope');
      const selectionExpiresAtMs = Math.min(initialAt + PROVIDER_RUN_SELECTION_MAX_MS, policyView.expiresAtMs, identity.expiresAtMs);
      const check = () => {
        const t = admission(), next = checkedChild(child, t), view = readRecognizedProviderPolicy(registry, policy);
        if (next.deviceId !== identity.deviceId || next.childKey !== identity.childKey || t >= selectionExpiresAtMs
          || view.expiresAtMs < selectionExpiresAtMs || JSON.stringify(deriveProviderRunBindingV4(registry, policy)) !== JSON.stringify(binding)) return fail('scope');
      };
      return guarded(async () => {
        const result = await io.serial(() => io.locked(async save => {
          check(); const { data } = await io.readStored(); check(); const t = at();
          const retired = new Set(data.runs.filter(row => row.retiredAtMs !== null || t >= row.prepared.expiresAtMs).map(row => row.prepared.runId));
          const removed = new Set(data.runs.filter(row => retired.has(row.prepared.runId) && t >= row.prepared.selectionExpiresAtMs).map(row => row.prepared.runId));
          const runs = data.runs.filter(row => !removed.has(row.prepared.runId)).map(row => retired.has(row.prepared.runId) ? { ...row, retiredAtMs: row.retiredAtMs ?? t } : row);
          if (runs.length >= RUNS_MAX) return fail('full');
          const run: ProviderPreparedRunV4 = { runId: randomUUID(), childKey: identity.childKey, deviceId: identity.deviceId,
            binding, status: 'prepared', createdAtMs: t, expiresAtMs: selectionExpiresAtMs, selectionExpiresAtMs };
          const candidate: ProviderJournalData = { ...data, clockMs: t, runs: [...runs,
            { prepared: run, owner: { familyEpoch: expected.familyEpoch, bootId: expected.bootId }, retiredAtMs: null, ...(data.version === 5 ? { authorization: null } : {}) }],
            nonces: data.nonces.filter(n => !removed.has(n.runId)).map(n => retired.has(n.runId) ? parseProviderJournalNonce({ ...n, status: 'invalidated' }) : n) };
          fileBound(candidate); const next = parseStoredProviderJournal(candidate);
          await save(next); io.afterCommit(check);
          return { prepared: next.runs[next.runs.length - 1].prepared, retired: [...retired] };
        }));
        check();
        for (const runId of result.retired) { entries.delete(runId); currentNonces.delete(runId); }
        const prepared = result.prepared; entries.set(prepared.runId, { policy, prepared, revision: 0 });
        return Object.freeze({ ...prepared });
      });
    },
    targetUnderLifecycle(parent: ParentAuthority, runId: string) {
      const t = admission(), proof = readChildRunActor(parent, t);
      if (proof.kind !== 'parent' || proof.installationId !== expected.installationId || proof.familyEpoch !== expected.familyEpoch) return fail('scope');
      const entry = checkedEntry(runId, t); return Object.freeze({ childKey: entry.prepared.childKey, deviceId: entry.prepared.deviceId });
    },
    async beginUnderLifecycle(rawActors: ProviderJournalActors, runId: string, ceremonyEndMs?: number): Promise<{ pending: PendingProviderReview; challengeId: string }> {
      const actual = actors(rawActors); if (!childOpaqueId(runId)) return fail('invalid-input');
      const ceiling = ceremonyEndMs;
      if (ceiling !== undefined && (!Number.isSafeInteger(ceiling) || ceiling <= admission())) return fail('invalid-input');
      return guarded(async () => {
        const entry = checkedEntry(runId); checkedActors(actual, entry); let revision = entry.revision;
        const nonce = await io.serial(() => io.locked(async save => {
          const before = checkedActors(actual, entry), { data } = await io.readStored(); checkedActors(actual, entry);
          if (matchRow(data, entry).authorization) return fail('state');
          if (data.nonces.filter(n => n.runId === runId).length >= ATTEMPTS_MAX) return fail('full');
          const t = at(), bytes = randomBytes(32), shared = actual.mode === 'shared-passkey';
          if (ceiling !== undefined && t >= ceiling) return fail('state');
          const parent = !shared && actual.mode === 'separate-reviewed-passkey' ? readParentReviewContextEvidence(actual.context, t) : null;
          const nonce = parseProviderReviewNonce({ purpose: 'provider-review-uv-v1', mode: actual.mode,
            challengeId: randomUUID(), runId, challenge: bytes.toString('base64url'), challengeSha256: sha(bytes),
            origin: before.context.origin, rpId: before.context.rpId, createdAtMs: t,
            expiresAtMs: Math.min(t + NONCE_MAX_MS, entry.prepared.expiresAtMs, entry.prepared.selectionExpiresAtMs,
              before.child.expiresAtMs, before.context.expiresAtMs, before.parentExpiry, ceiling ?? Number.MAX_SAFE_INTEGER), status: 'pending', consumedAtMs: null,
            contextRef: before.context.contextRef, authEpoch: before.context.authEpoch, authGeneration: before.context.authGeneration,
            parentAuthorityId: parent?.parentAuthorityId ?? randomBytes(32).toString('hex'), ...(parent ? { parentDeviceId: parent.parentDeviceId } : {}) });
          const next: ProviderJournalData = { ...data, clockMs: t, nonces: [...data.nonces.map(n => n.runId === runId ? parseProviderJournalNonce({ ...n, status: 'invalidated' }) : n), nonce] };
          fileBound(next);
          // Only an admissible new attempt retires old in-memory tickets. A full
          // refusal preserves the fourth current attempt; ambiguous save never rearms it.
          revision = ++entry.revision;
          await save(next); io.afterCommit(() => { checkedActors(actual, entry, nonce); if (entry.revision !== revision) return fail('state'); }); return nonce;
        }));
        checkedActors(actual, entry, nonce); if (entry.revision !== revision) return fail('state');
        currentNonces.set(runId, nonce); const ticket = Object.freeze({}) as PendingProviderReview;
        pending.set(ticket, { run: entry, nonce, revision, actors: actual }); return Object.freeze({ pending: ticket, challengeId: nonce.challengeId });
      });
    },
    async optionsUnderLifecycle(rawRequest: Request, rawActors: ProviderJournalActors, rawPending: PendingProviderReview) {
      const operation = operationRequest(rawRequest);
      try {
        const request = operation.request, actual = actors(rawActors), ticket = pending.get(rawPending);
        if (!ticket) return fail('scope'); checkRequest(request); liveTicket(ticket, actual, 'pending');
        const result = actual.mode === 'shared-passkey' && ticket.nonce.mode === 'shared-passkey'
          ? await sharedUv.createParentApprovalOptions(request, { context: actual.context, expectedChallenge: ticket.nonce.challenge })
          : actual.mode === 'separate-reviewed-passkey' && ticket.nonce.mode === 'separate-reviewed-passkey'
            ? await parentUv.createOptions(request, { context: actual.context, nonce: nonceMinimum(ticket.nonce) }) : fail('scope');
        checkRequest(request); liveTicket(ticket, actual, 'pending'); if (result.challenge !== ticket.nonce.challenge) return fail('scope');
        const remaining = ticket.nonce.expiresAtMs - at(); if (remaining <= 0) return fail('scope');
        return { ...result, timeout: Math.min(result.timeout ?? 90_000, remaining) };
      } finally { operation.release(); }
    },
    async consumeUnderLifecycle(rawActors: ProviderJournalActors, runId: string, challengeId: string): Promise<ConsumedProviderReview> {
      const actual = actors(rawActors); if (!childOpaqueId(runId) || !childOpaqueId(challengeId)) return fail('invalid-input');
      return guarded(async () => {
        const entry = checkedEntry(runId), revision = entry.revision;
        const nonce = await io.serial(() => io.locked(async save => {
          checkedActors(actual, entry); const { data } = await io.readStored(); checkedActors(actual, entry); matchRow(data, entry);
          const n = data.nonces.find(n => n.challengeId === challengeId && n.runId === runId), current = currentNonces.get(runId);
          if (!n || n.status !== 'pending' || !current || current.challengeId !== challengeId || current.status !== 'pending' || entry.revision !== revision) return fail('state');
          checkedActors(actual, entry, n); const t = at(), nonce = parseProviderReviewNonce({ ...n, status: 'consumed', consumedAtMs: t });
          await save({ ...data, clockMs: t, nonces: data.nonces.map(value => value.challengeId === challengeId ? nonce : value) });
          io.afterCommit(() => { checkedActors(actual, entry, nonce); if (entry.revision !== revision) return fail('state'); }); return nonce;
        }));
        checkedActors(actual, entry, nonce); if (entry.revision !== revision) return fail('state');
        currentNonces.set(runId, nonce); const receipt = Object.freeze({}) as ConsumedProviderReview;
        consumed.set(receipt, { run: entry, nonce, revision, actors: actual }); return receipt;
      });
    },
    async verifyUnderLifecycle(rawRequest: Request, rawActors: ProviderJournalActors, receipt: ConsumedProviderReview, response: unknown): Promise<ProviderJournalUvEvidence> {
      const ticket = consumed.get(receipt); consumed.delete(receipt);
      if (!ticket || ticket.nonce.purpose !== 'provider-review-uv-v1') return fail('scope');
      return verifyTicket<ProviderReviewNonce, ProviderJournalUvEvidence>(rawRequest, rawActors, { ...ticket, nonce: ticket.nonce }, response, (view, guard, proofContext) => {
        const actual = actors(rawActors), evidence = Object.freeze({}) as ProviderJournalUvEvidence;
        ownEvidence.add(evidence);
        evidenceReaders.set(evidence, () => {
          guard();
          if (actual.mode === 'shared-passkey') readParentApprovalContextEvidence(proofContext, at()); else readParentReviewContextEvidence(proofContext, at());
          return view;
        }); return evidence;
      });
    },
    closeAdmission() { if (phase !== 'failed') detach('closed'); },
    async close() { if (phase !== 'failed') detach('closed'); await io.close(); },
  });
  const maintenance = Object.freeze({
    beginRetirementUnderLifecycle(): ProviderJournalRetirement {
      if (phase === 'failed' || phase === 'closed' || phase === 'retiring') return fail('closed');
      const token = Object.freeze({}) as ProviderJournalRetirement, identity = Object.freeze({}); detach('retiring'); retiredRoots.set(root, identity);
      retirements.set(token, { persisting: false, persisted: false, completed: false, generation: agentFamilyGeneration(), identity, next: null }); return token;
    },
    async persistRetirementUnderLifecycle(token: ProviderJournalRetirement): Promise<void> {
      const record = retirements.get(token);
      if (!record || record.persisting || record.persisted || phase !== 'retiring') return fail('closed');
      record.persisting = true;
      const check = () => { sourceConfiguration(); if (agentFamilyGeneration() !== record.generation || retiredRoots.get(root) !== record.identity) return fail('closed'); };
      try {
        await io.serial(() => io.locked(async save => {
          check(); const { data } = await io.readStored(); check(); const next = stamp(readNative.call(native)), t = at();
          if (next.installationId !== initial.installationId) return fail('scope');
          await save(retireData(data, t, next));
          check(); if (!sameStamp(next, stamp(readNative.call(native)))) return fail('scope');
          expected = next; io.state.current = { familyEpoch: next.familyEpoch, bootId: next.bootId };
          io.afterCommit(() => { check(); at(); if (!sameStamp(next, stamp(readNative.call(native)))) return fail('scope'); }); record.next = next;
        }));
        record.persisted = true; detach('closed');
      } catch (error) { detach('failed'); throw error; }
    },
    completeRetirementUnderLifecycle(token: ProviderJournalRetirement): ProviderJournalReopen {
      const record = retirements.get(token);
      // The actual reset finalizer runs after its one final generation advance;
      // this is a consistency fence, never evidence that cleanup succeeded.
      if (!record || !record.persisted || record.completed || !record.next || phase !== 'closed' || io.state.poisoned
        || retiredRoots.get(root) !== record.identity || agentFamilyGeneration() !== record.generation + 1
        || !Number.isSafeInteger(record.generation + 1)) return fail('closed');
      sourceConfiguration(); at(); if (!sameStamp(record.next, stamp(readNative.call(native)))) return fail('scope');
      record.completed = true;
      const permit = Object.freeze({}) as ProviderJournalReopen;
      reopenPermissions.set(permit, { root, native, store, stamp: record.next, generation: agentFamilyGeneration(), identity: record.identity,
        previousRegistry: registry, previousReview: parentReview }); return permit;
    },
  });
  function paidTime() {
    const wall = admission(), monotonic = performance.now();
    if (!Number.isFinite(monotonic) || monotonic < 0 || monotonic < lastPaidMonotonic) { detach('failed'); return fail('clock'); }
    lastPaidMonotonic = monotonic;
    for (const [runId, d] of paidCurrent) if (wall >= d.body.grantDeadlineMs || monotonic >= d.grantMonotonicEnd
      || (d.phase !== 'authorized' && (wall >= d.body.expiresAtMs || monotonic >= d.monotonicEnd))) {
      if (d.handle) paidDeliveries.delete(d.handle); d.phase = 'failed'; paidBytes -= d.charge; paidCurrent.delete(runId);
    }
    return { wall, monotonic };
  }
  function paidScope(actual: ProviderJournalActors, entry: Entry) {
    const v = checkedActors(actual, entry), parent = actual.mode === 'separate-reviewed-passkey' ? readParentReviewContextEvidence(actual.context, v.t) : null;
    return JSON.stringify([actual.mode, v.child.childKey, v.child.deviceId, v.context.contextRef, v.context.authEpoch,
      v.context.authGeneration, parent?.parentAuthorityId ?? null, parent?.parentDeviceId ?? null]);
  }
  function intent(raw: unknown, actual?: ProviderJournalActors, request?: Request) {
    const d = raw && typeof raw === 'object' ? paidDeliveries.get(raw) : undefined;
    if (!d) return fail('scope'); const time = paidTime();
    if (paidCurrent.get(d.entry.prepared.runId) !== d || d.entry.revision !== d.revision || d.phase === 'failed'
      || time.wall >= d.body.expiresAtMs || time.monotonic >= d.monotonicEnd) return fail('state');
    checkedEntry(d.entry.prepared.runId);
    if (request) checkRequest(request); if (actual && paidScope(actual, d.entry) !== d.scope) return fail('scope'); return d;
  }
  async function refreshPaidGrant(grant: PaidGrant, child: ChildAuthority) {
    const n = grant.nonce, d = grant.intent;
    const check = () => {
      const t = paidTime(), c = checkedChild(child, t.wall); checkedEntry(d.entry.prepared.runId);
      if (grant.source.aborted || paidCurrent.get(d.entry.prepared.runId) !== d || d.entry.revision !== d.revision
        || t.monotonic >= d.grantMonotonicEnd
        || t.wall >= grant.authorization.expiresAtMs || c.childKey !== d.entry.prepared.childKey || c.deviceId !== d.entry.prepared.deviceId) return fail('scope');
    };
    check();
    const context = n.mode === 'shared-passkey'
      ? await refreshShared({ contextRef: n.contextRef, authEpoch: n.authEpoch, authGeneration: n.authGeneration })
      : await readParentCurrent({ contextRef: n.contextRef, authEpoch: n.authEpoch, authGeneration: n.authGeneration,
        parentAuthorityId: n.parentAuthorityId, parentDeviceId: n.parentDeviceId });
    check(); if (!context) return fail('scope');
    const view = n.mode === 'shared-passkey' ? readParentApprovalContextEvidence(context, at()) : readParentReviewContextEvidence(context, at());
    if (view.contextRef !== n.contextRef || view.authEpoch !== n.authEpoch || view.authGeneration !== n.authGeneration
      || view.origin !== n.origin || view.rpId !== n.rpId || view.expiresAtMs < grant.authorization.expiresAtMs) return fail('scope');
    if (n.mode === 'separate-reviewed-passkey') {
      const separate = readParentReviewContextEvidence(context, at());
      if (separate.parentAuthorityId !== n.parentAuthorityId || separate.parentDeviceId !== n.parentDeviceId) return fail('scope');
    }
    if (!await readCredential(grant.authorization.credentialIdSha256)) return fail('scope'); check();
    return () => { check(); if (n.mode === 'shared-passkey') readParentApprovalContextEvidence(context, at()); else readParentReviewContextEvidence(context, at()); };
  }
  const paidPort: ProviderPaidIntentPort = Object.freeze({
    async openUnderLifecycle(rawRequest: Request, rawActors: ProviderJournalActors, runId: string) {
      const operation = operationRequest(rawRequest);
      try {
        const request = operation.request, actual = actors(rawActors), entry = checkedEntry(runId), start = paidTime();
        checkRequest(request); const identity = checkedActors(actual, entry), scope = paidScope(actual, entry);
        const policy = readRecognizedProviderPolicy(registry, entry.policy), description = policy.description;
        const grantDeadlineMs = Math.min(entry.prepared.expiresAtMs, entry.prepared.selectionExpiresAtMs, policy.expiresAtMs,
          identity.child.expiresAtMs, identity.context.expiresAtMs, identity.parentExpiry);
        const expiresAtMs = Math.min(start.wall + NONCE_MAX_MS, grantDeadlineMs), intentId = randomUUID();
        const parent = captureAuthorizedJson({ selection: description.selection, childKey: entry.prepared.childKey,
          tools: description.tools, limits: description.limits,
          cost: { prices: description.prices, installationBudgetUsdMicros: description.budget.declaredCeilingUsdMicros,
            configuredTokenCeilingUsdMicros: description.budget.configuredTokenCeilingUsdMicros, balance: 'not-read', invoice: 'not-attested' },
          data: description.data, declarations: [...description.requiredParentDeclarations],
          statement: 'Autoriser le comptage et les réponses bornées de cette sélection, aux tarifs déclarés non vérifiés, dans les limites affichées. Aucun solde ou montant de facture n’est attesté.' });
        const manifest = captureAuthorizedJson({ format: 'precepteur-provider-paid-manifest', version: 1, purpose: PROVIDER_PAID_INTENT_PURPOSE,
          runId, intentId, mode: actual.mode, expiresAtMs, grantDeadlineMs, binding: entry.prepared.binding, reviewManifestSha256: policy.manifestSha256,
          owner: expected, recipient: { childKey: entry.prepared.childKey, deviceId: entry.prepared.deviceId }, parent,
          requests: policy.manifest.requests, limits: description.limits, prices: description.prices, data: description.data,
          budget: { installationScopeSha256: entry.prepared.binding.installationBudgetScopeSha256,
            installationBudgetUsdMicros: description.budget.declaredCeilingUsdMicros,
            configuredTokenCeilingUsdMicros: description.budget.configuredTokenCeilingUsdMicros,
            reserve: 'one-real-reservation-before-count-per-turn' },
          authority: 'new-fresh-UV-required-for-count-and-generation', invoiceAndAccount: 'not-attested' });
        const body = captureAuthorizedJson<ProviderPaidIntentBody>({ format: 'precepteur-provider-paid-intent', version: 1,
          purpose: PROVIDER_PAID_INTENT_PURPOSE, intentId, intentSha256: sha(authorizedCanonicalJson(manifest)),
          runId, childKey: entry.prepared.childKey, mode: actual.mode, expiresAtMs, grantDeadlineMs, manifest, parent });
        const charge = Buffer.byteLength(authorizedCanonicalJson(body), 'utf8'), previous = paidCurrent.get(runId);
        if (charge > FILE_MAX - paidBytes + (previous?.charge ?? 0)) return fail('full');
        if (expiresAtMs <= start.wall || !Number.isFinite(start.monotonic + grantDeadlineMs - start.wall)) return fail('state');
        const check = () => { checkRequest(request); if (paidScope(actual, entry) !== scope || paidTime().wall >= expiresAtMs
          || paidTime().monotonic >= start.monotonic + expiresAtMs - start.wall) return fail('scope'); };
        await guarded(() => io.serial(() => io.locked(async save => {
          check(); const { data } = await io.readStored(); check(); const row = matchRow(data, entry); if (row.authorization) return fail('state');
          if (data.nonces.filter(n => n.runId === runId).length >= ATTEMPTS_MAX) return fail('full');
          const t = at(); ++entry.revision; currentNonces.delete(runId);
          const next: ProviderJournalData = { ...data, version: 5, clockMs: t,
            runs: data.runs.map(r => ({ ...r, authorization: r.authorization ?? null })),
            nonces: data.nonces.map(n => n.runId === runId ? parseProviderJournalNonce({ ...n, status: 'invalidated' }) : n) };
          // Explicit native intention is the ONLY v4->v5 transition. No opening or bootstrap upgrades it.
          fileBound(next); await save(parseStoredProviderJournal(next)); io.afterCommit(check);
        })));
        check(); const d: PaidIntent = { entry, body, scope, revision: entry.revision, charge,
          monotonicEnd: start.monotonic + expiresAtMs - start.wall,
          grantMonotonicEnd: start.monotonic + grantDeadlineMs - start.wall, phase: 'delivered' };
        if (previous && paidCurrent.get(runId) === previous) { if (previous.handle) paidDeliveries.delete(previous.handle); previous.phase = 'failed'; paidBytes -= previous.charge; }
        paidCurrent.set(runId, d); const handle = Object.freeze({ body }) as ProviderPaidIntentDelivery;
        d.handle = handle; paidBytes += charge; paidDeliveries.set(handle, d); return handle;
      } finally { operation.release(); }
    },
    async acknowledgeUnderLifecycle(request: Request, rawActors: ProviderJournalActors, raw: ProviderPaidIntentDelivery, declarations: unknown) {
      const actual = actors(rawActors), d = intent(raw, actual, request), values = captureAuthorizedJson(declarations);
      if (d.phase !== 'delivered' || !Array.isArray(values) || values.length !== d.body.parent.declarations.length
        || new Set(values).size !== values.length || values.some(v => typeof v !== 'string' || !d.body.parent.declarations.includes(v))) return fail('scope');
      d.phase = 'acknowledged';
    },
    async optionsUnderLifecycle(rawRequest: Request, rawActors: ProviderJournalActors, raw: ProviderPaidIntentDelivery) {
      const operation = operationRequest(rawRequest);
      try {
        const request = operation.request, actual = actors(rawActors), d = intent(raw, actual, request);
        if (d.phase !== 'acknowledged') return fail('state'); d.phase = 'options';
        const nonce = await guarded(() => io.serial(() => io.locked(async save => {
          intent(raw, actual, request); const { data } = await io.readStored(); intent(raw, actual, request);
          if (data.version !== 5 || matchRow(data, d.entry).authorization) return fail('state');
          if (data.nonces.filter(n => n.runId === d.entry.prepared.runId).length >= ATTEMPTS_MAX) return fail('full');
          const checked = checkedActors(actual, d.entry), t = at(), bytes = randomBytes(32);
          const parent = actual.mode === 'separate-reviewed-passkey' ? readParentReviewContextEvidence(actual.context, t) : null;
          const n = parseProviderPaidReviewNonce({ purpose: PROVIDER_PAID_INTENT_PURPOSE, mode: actual.mode, intentId: d.body.intentId, intentSha256: d.body.intentSha256,
            challengeId: randomUUID(), runId: d.entry.prepared.runId, challenge: bytes.toString('base64url'), challengeSha256: sha(bytes),
            origin: checked.context.origin, rpId: checked.context.rpId, createdAtMs: t,
            expiresAtMs: Math.min(t + NONCE_MAX_MS, d.body.expiresAtMs, d.body.grantDeadlineMs, checked.child.expiresAtMs,
              checked.context.expiresAtMs, checked.parentExpiry), status: 'pending', consumedAtMs: null,
            contextRef: checked.context.contextRef, authEpoch: checked.context.authEpoch, authGeneration: checked.context.authGeneration,
            parentAuthorityId: parent?.parentAuthorityId ?? randomBytes(32).toString('hex'), ...(parent ? { parentDeviceId: parent.parentDeviceId } : {}) });
          const next = { ...data, clockMs: t, nonces: [...data.nonces.map(n => n.runId === d.entry.prepared.runId
            ? parseProviderJournalNonce({ ...n, status: 'invalidated' }) : n), n] };
          d.revision = ++d.entry.revision; fileBound(next); await save(next); io.afterCommit(() => intent(raw, actual, request)); return n;
        })));
        intent(raw, actual, request); currentNonces.set(nonce.runId, nonce);
        const pendingHandle = Object.freeze({}); paidPending.set(pendingHandle, { run: d.entry, nonce, revision: d.revision, actors: actual }); d.pending = pendingHandle;
        const options = actual.mode === 'shared-passkey' && nonce.mode === 'shared-passkey'
          ? await sharedUv.createParentApprovalOptions(request, { context: actual.context, expectedChallenge: nonce.challenge })
          : actual.mode === 'separate-reviewed-passkey' && nonce.mode === 'separate-reviewed-passkey'
            ? await parentUv.createOptions(request, { context: actual.context, nonce: nonceMinimum(nonce) }) : fail('scope');
        intent(raw, actual, request); const remaining = nonce.expiresAtMs - at();
        if (remaining <= 0 || options.challenge !== nonce.challenge) return fail('state');
        return Object.freeze({ challengeId: nonce.challengeId, options: { ...options, timeout: Math.min(options.timeout ?? 90_000, remaining) } });
      } catch (error) { const d = paidDeliveries.get(raw); if (d && error instanceof ChildRunStoreError && error.code !== 'full') d.phase = 'failed'; throw error; }
      finally { operation.release(); }
    },
    async authorizeUnderLifecycle(rawRequest: Request, rawActors: ProviderJournalActors, raw: ProviderPaidIntentDelivery, challengeId: string, assertion: unknown) {
      const d = intent(raw), pendingHandle = d.pending, ticket = pendingHandle && paidPending.get(pendingHandle);
      if (!ticket || ticket.nonce.purpose !== PROVIDER_PAID_INTENT_PURPOSE || ticket.nonce.challengeId !== challengeId || d.phase !== 'options') return fail('scope');
      paidPending.delete(pendingHandle!); d.pending = undefined; d.phase = 'verifying';
      const operation = operationRequest(rawRequest);
      try {
        const request = operation.request, actual = actors(rawActors); intent(raw, actual, request);
        const consumedNonce = await guarded(() => io.serial(() => io.locked(async save => {
          intent(raw, actual, request); const { data } = await io.readStored(); intent(raw, actual, request); matchRow(data, d.entry);
          const n = data.nonces.find(n => n.challengeId === challengeId && n.runId === d.entry.prepared.runId);
          liveTicket(ticket, actual, 'pending'); if (!n || JSON.stringify(n) !== JSON.stringify(ticket.nonce)) return fail('scope');
          const t = at(), consumedNonce = parseProviderPaidReviewNonce({ ...n, status: 'consumed', consumedAtMs: t });
          await save({ ...data, clockMs: t, nonces: data.nonces.map(n => n.challengeId === challengeId ? consumedNonce : n) });
          io.afterCommit(() => intent(raw, actual, request)); return consumedNonce;
        })));
        intent(raw, actual, request); currentNonces.set(consumedNonce.runId, consumedNonce);
        const receipt = Object.freeze({}); paidConsumed.set(receipt, { ...ticket, nonce: consumedNonce });
        const consumedTicket = paidConsumed.get(receipt); paidConsumed.delete(receipt); if (!consumedTicket) return fail('scope');
        return await verifyTicket(request, actual, consumedTicket, assertion, async (view, cryptoGuard) => {
          cryptoGuard(); intent(raw, actual, request);
          const auth: ProviderPaidAuthorization = Object.freeze({ purpose: PROVIDER_PAID_INTENT_PURPOSE, intentId: d.body.intentId,
            intentSha256: d.body.intentSha256, challengeId, credentialIdSha256: view.credentialIdSha256,
            authorizedAtMs: view.verifiedAtMs, expiresAtMs: d.body.grantDeadlineMs, status: 'authorized', startedAtMs: null, executionId: null });
          await guarded(() => io.serial(() => io.locked(async save => {
            cryptoGuard(); intent(raw, actual, request); const { data } = await io.readStored(); cryptoGuard();
            if (data.version !== 5 || matchRow(data, d.entry).authorization) return fail('state');
            const t = cryptoGuard(); await save(parseStoredProviderJournal({ ...data, clockMs: t,
              runs: data.runs.map(r => r.prepared.runId === d.entry.prepared.runId ? { ...r, authorization: auth } : r) }));
            io.afterCommit(() => { cryptoGuard(); intent(raw, actual, request); });
          })));
          const grant: PaidGrant = { intent: d, authorization: auth, nonce: consumedNonce, source: operation.sourceSignal, used: false };
          const child = actual.mode === 'shared-passkey' ? actual.child : actual.actors.child;
          const live = await refreshPaidGrant(grant, child); cryptoGuard(); live(); intent(raw, actual, request); d.phase = 'authorized';
          const handle = Object.freeze({}) as ProviderRunGrant;
          paidGrants.set(handle, grant); return handle;
        });
      } catch (error) { d.phase = 'failed'; throw error; } finally { operation.release(); }
    },
    async startUnderLifecycle(rawRequest: Request, child: ChildAuthority, raw: ProviderRunGrant) {
      const grant = raw && typeof raw === 'object' ? paidGrants.get(raw) : undefined;
      if (!grant || grant.used) return fail('scope'); grant.used = true;
      const operation = operationRequest(rawRequest);
      try {
        const request = operation.request, start = paidTime(), d = grant.intent;
        const end = Math.min(start.wall + 120_000, grant.authorization.expiresAtMs);
        const monotonicEnd = Math.min(start.monotonic + end - start.wall, d.grantMonotonicEnd);
        const checkSource = () => { checkRequest(request); const t = paidTime(); if (t.wall >= end || t.monotonic >= monotonicEnd) return fail('state'); };
        checkSource(); const live = await refreshPaidGrant(grant, child); checkSource(); live();
        const executionId = randomUUID();
        const startedAtMs = await guarded(() => io.serial(() => io.locked(async save => {
          live(); checkSource(); const { data } = await io.readStored(); live(); checkSource(); const row = matchRow(data, d.entry);
          if (data.version !== 5 || JSON.stringify(row.authorization) !== JSON.stringify(grant.authorization)) return fail('state');
          const t = at(), auth: ProviderPaidAuthorization = { ...grant.authorization, expiresAtMs: end, status: 'running', startedAtMs: t, executionId };
          await save(parseStoredProviderJournal({ ...data, clockMs: t,
            runs: data.runs.map(r => r.prepared.runId === d.entry.prepared.runId ? { ...r, authorization: auth } : r) }));
          io.afterCommit(() => { live(); checkSource(); }); return t;
        })));
        checkSource(); const final = await refreshPaidGrant(grant, child); final(); checkSource();
        const handle = Object.freeze({}) as ProviderExecution, view: ProviderExecutionView = Object.freeze({ runId: d.entry.prepared.runId,
          executionId, intentSha256: d.body.intentSha256, startedAtMs, expiresAtMs: end,
          monotonicDeadline: monotonicEnd, permission: 'native-run-only-no-dispatch' });
        paidExecutions.set(handle, { grant, view }); return handle;
      } finally { operation.release(); }
    },
    target(raw: unknown) {
      const d = raw && typeof raw === 'object' ? paidDeliveries.get(raw) ?? paidGrants.get(raw)?.intent : undefined;
      if (!d) return fail('scope'); admission(); checkedEntry(d.entry.prepared.runId);
      return Object.freeze({ mode: d.body.mode, childKey: d.entry.prepared.childKey, deviceId: d.entry.prepared.deviceId, runId: d.entry.prepared.runId });
    },
    readExecution(raw: unknown) {
      const record = raw && typeof raw === 'object' ? paidExecutions.get(raw) : undefined;
      if (!record) return fail('scope'); const t = paidTime(); checkedEntry(record.view.runId);
      if (record.grant.source.aborted || t.wall >= record.view.expiresAtMs || t.monotonic >= record.view.monotonicDeadline) return fail('state'); return record.view;
    },
  });
  const owned = Object.freeze({ journal, maintenance });
  const coordinatorPort: ProviderJournalCoordinatorPort = Object.freeze({
    assertCurrent: admission,
    assertRequest: checkRequest,
    readPolicy(policy: RecognizedProviderPolicy) { admission(); return readRecognizedProviderPolicy(registry, policy); },
    deriveBinding(policy: RecognizedProviderPolicy) { admission(); return deriveProviderRunBindingV4(registry, policy); },
    prepareUnderLifecycle: journal.prepareUnderLifecycle,
    targetUnderLifecycle: journal.targetUnderLifecycle,
    async readPreparedUnderLifecycle(rawActors: ProviderJournalActors, runId: string): Promise<ProviderPreparedRunV4> {
      const actual = actors(rawActors); if (!childOpaqueId(runId)) return fail('invalid-input');
      return guarded(async () => {
        const entry = checkedEntry(runId);
        await io.serial(() => io.locked(async () => {
          checkedActors(actual, entry); const { data } = await io.readStored();
          checkedActors(actual, entry); matchRow(data, entry);
          io.afterCommit(() => checkedActors(actual, entry));
        }));
        checkedActors(actual, entry); return Object.freeze({ ...entry.prepared });
      });
    },
    beginUnderLifecycle(actual: ProviderJournalActors, runId: string, ceremonyEndMs: number) {
      return journal.beginUnderLifecycle(actual, runId, ceremonyEndMs);
    },
    optionsUnderLifecycle: journal.optionsUnderLifecycle,
    consumeUnderLifecycle: journal.consumeUnderLifecycle,
    verifyUnderLifecycle: journal.verifyUnderLifecycle,
    readUvEvidence(raw: unknown) {
      admission(); if (!raw || typeof raw !== 'object' || !ownEvidence.has(raw)) return fail('scope');
      return readProviderJournalUvEvidence(raw);
    },
    closeAdmission: journal.closeAdmission,
    close: journal.close,
  });
  coordinatorPorts.set(owned, coordinatorPort); paidPorts.set(owned, paidPort); return owned;
}
