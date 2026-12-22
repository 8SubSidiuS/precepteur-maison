/** Closed, separate-device review UV. No login, handoff, promotion, route or spend. */
import { createHash } from 'node:crypto';
import path from 'node:path';
import type { AuthenticationResponseJSON, PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/server';
import { authTransaction, readParentSessionIdentityByAuthorityId } from './auth';
import { agentOrigin } from './service';
import { agentFamilyGeneration } from './lifecycle';
import { AUTH_CONTEXT_COOKIE, AUTH_CONTEXT_FRESHNESS_MS, AuthSafetyError, readParentReviewSessionEvidence,
  type AuthContextReference, type AuthSafetyStore, type ParentReviewSessionEvidence } from './auth-safety';
import type { AuthSafetyHttpAdapter } from './auth-safety-http';
import { readSyncConfig } from '@/server/sync/config';
import { readCookie, SYNC_COOKIE } from '@/server/sync/pairing';
import { DEVICE_IDLE_EXPIRY_MS, getDeviceRegistry, isDeviceToken, type SyncDevice } from '@/server/sync/devices';
import type { ChildRunBinding } from '../delegation/child-authorization';
import { createParentReviewUvKernel } from './parent-review-uv-kernel';

export interface ParentReviewScope extends ChildRunBinding {
  readonly installationId: string; readonly familyEpoch: string; readonly bootId: string;
  readonly runId: string; readonly deviceId: string; readonly childKey: string;
  readonly parentAuthorityId: string; readonly parentDeviceId: string;
  readonly contextRef: string; readonly authEpoch: number; readonly authGeneration: string;
  readonly policyId: string; readonly revisionToken: string; readonly deliveryId: string; readonly reviewSha256: string;
}
export interface SeparateReviewChallenge extends ParentReviewScope {
  readonly version: 1; readonly purpose: 'separate-selected-review-v1';
  readonly challengeId: string; readonly challenge: string; readonly challengeSha256: string;
  readonly origin: string; readonly rpId: string; readonly createdAtMs: number; readonly expiresAtMs: number;
  readonly status: 'pending' | 'consumed' | 'invalidated';
  readonly consumedAtMs: number | null; readonly credentialIdSha256: string | null;
}
export interface ParentReviewContextView extends AuthContextReference {
  readonly parentAuthorityId: string; readonly parentDeviceId: string; readonly origin: string; readonly rpId: string;
  readonly observedAtMs: number; readonly expiresAtMs: number;
}
/** Crypto-unit metadata only. It never attests a durable nonce, run or approval. */
export interface ParentReviewNonceContext extends Pick<ParentReviewContextView,
  'contextRef' | 'authEpoch' | 'authGeneration' | 'parentAuthorityId' | 'parentDeviceId'> {
  readonly origin: string; readonly rpId: string; readonly challenge: string;
  readonly createdAtMs: number; readonly expiresAtMs: number;
}
/** Descriptive result of THIS call, not a proof accepted by any authorization reader. */
export interface ParentReviewUvObservation extends Pick<ParentReviewNonceContext,
  'contextRef' | 'authEpoch' | 'authGeneration' | 'parentAuthorityId' | 'parentDeviceId' | 'origin' | 'rpId'> {
  readonly challengeSha256: string; readonly credentialIdSha256: string;
  readonly verifiedAtMs: number; readonly expiresAtMs: number;
}
export interface ParentReviewUvPort {
  createOptions(request: Request, input: { context: ParentReviewContextEvidence; nonce: ParentReviewNonceContext }): Promise<PublicKeyCredentialRequestOptionsJSON>;
  verify(request: Request, input: { context: ParentReviewContextEvidence; nonce: ParentReviewNonceContext; response: unknown }): Promise<ParentReviewUvObservation>;
}
export interface VerifiedParentReviewAssertionView extends ParentReviewScope {
  readonly challengeId: string; readonly challengeSha256: string; readonly origin: string; readonly rpId: string;
  readonly credentialIdSha256: string; readonly verifiedAtMs: number; readonly expiresAtMs: number;
}
declare const reviewContextBrand: unique symbol;
declare const reviewAssertionBrand: unique symbol;
export interface ParentReviewContextEvidence { readonly [reviewContextBrand]: true }
export interface VerifiedParentReviewAssertion { readonly [reviewAssertionBrand]: true }
const contexts = new WeakMap<object, { view: ParentReviewContextView; ledger: ParentReviewSessionEvidence; live(): boolean }>();
const assertions = new WeakMap<object, { view: VerifiedParentReviewAssertionView; context: ParentReviewContextEvidence }>();
const uvPorts = new WeakMap<object, { port: ParentReviewUvPort; store: AuthSafetyStore }>();
function denied(): never { throw new AuthSafetyError('fenced'); }
/** Exact real service identity only. In particular, composition wrappers are not services. */
export function readParentReviewUvPort(rawService: unknown): ParentReviewUvPort {
  const entry = rawService && typeof rawService === 'object' ? uvPorts.get(rawService) : undefined;
  if (!entry) denied(); return entry.port;
}
/** Same actual AuthSafety object captured by the real service factory, not a JSON installation claim. */
export function assertParentReviewUvStore(rawService: unknown, rawStore: unknown): void {
  const entry = rawService && typeof rawService === 'object' ? uvPorts.get(rawService) : undefined;
  if (!entry || entry.store !== rawStore) denied();
}
const hex = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
const id = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{1,120}$/.test(v);
const deviceId = (v: unknown): v is string => typeof v === 'string' && /^app-[a-f0-9]{10}$/.test(v);
const time = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const sha = (v: Uint8Array | string) => createHash('sha256').update(v).digest('hex');
export const PARENT_REVIEW_SCOPE_KEYS = Object.freeze(['activityId', 'projectionSha256', 'bindingSha256', 'manifestSha256',
  'installationId', 'familyEpoch', 'bootId', 'runId', 'deviceId', 'childKey', 'parentAuthorityId', 'parentDeviceId',
  'contextRef', 'authEpoch', 'authGeneration', 'policyId', 'revisionToken', 'deliveryId', 'reviewSha256'] as const);
function fields(raw: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || ![Object.prototype, null].includes(Object.getPrototypeOf(raw))
    || Object.getOwnPropertySymbols(raw).length) denied();
  const d = Object.getOwnPropertyDescriptors(raw);
  if (Object.keys(d).length !== keys.length || keys.some(k => !d[k])
    || Object.values(d).some(v => !('value' in v) || !v.enumerable)) denied();
  return Object.fromEntries(keys.map(k => [k, d[k].value]));
}
function binary(raw: unknown, limit: number): Buffer {
  if (typeof raw !== 'string' || !/^[A-Za-z0-9_-]+$/.test(raw) || raw.length > limit * 2) denied();
  const bytes = Buffer.from(raw, 'base64url');
  if (!bytes.length || bytes.length > limit || bytes.toString('base64url') !== raw) denied();
  return bytes;
}
export function parseParentReviewScope(raw: unknown): ParentReviewScope {
  const v = fields(raw, PARENT_REVIEW_SCOPE_KEYS);
  if (!id(v.activityId) || !hex(v.projectionSha256) || !hex(v.bindingSha256) || !hex(v.manifestSha256)
    || !id(v.installationId) || !hex(v.familyEpoch) || !hex(v.bootId) || !id(v.runId)
    || !deviceId(v.deviceId) || typeof v.childKey !== 'string' || !/^[a-z0-9-]{1,40}$/.test(v.childKey)
    || !hex(v.parentAuthorityId) || !deviceId(v.parentDeviceId) || v.deviceId === v.parentDeviceId
    || !hex(v.contextRef) || !time(v.authEpoch) || !hex(v.authGeneration) || !id(v.policyId)
    || !id(v.revisionToken) || !id(v.deliveryId) || !hex(v.reviewSha256)) denied();
  return Object.freeze(v) as unknown as ParentReviewScope;
}
export function parseSeparateReviewChallenge(raw: unknown): SeparateReviewChallenge {
  const v = fields(raw, [...PARENT_REVIEW_SCOPE_KEYS, 'version', 'purpose', 'challengeId', 'challenge', 'challengeSha256',
    'origin', 'rpId', 'createdAtMs', 'expiresAtMs', 'status', 'consumedAtMs', 'credentialIdSha256']);
  parseParentReviewScope(Object.fromEntries(PARENT_REVIEW_SCOPE_KEYS.map(k => [k, v[k]])));
  if (v.version !== 1 || v.purpose !== 'separate-selected-review-v1' || !id(v.challengeId)
    || !hex(v.challengeSha256) || typeof v.origin !== 'string' || v.origin.length > 2048
    || typeof v.rpId !== 'string' || v.rpId.length > 253 || !time(v.createdAtMs) || !time(v.expiresAtMs)
    || v.expiresAtMs <= v.createdAtMs || v.expiresAtMs - v.createdAtMs > 120_000
    || typeof v.status !== 'string' || !['pending', 'consumed', 'invalidated'].includes(v.status)
    || (v.consumedAtMs !== null && (!time(v.consumedAtMs) || v.consumedAtMs < v.createdAtMs || v.consumedAtMs >= v.expiresAtMs))
    || (v.status === 'pending' && (v.consumedAtMs !== null || v.credentialIdSha256 !== null))
    || (v.status === 'consumed' && v.consumedAtMs === null)
    || (v.credentialIdSha256 !== null && !hex(v.credentialIdSha256))) denied();
  try {
    const url = new URL(v.origin);
    if (url.origin !== v.origin || url.hostname !== v.rpId
      || (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))) denied();
  } catch { return denied(); }
  const bytes = binary(v.challenge, 32);
  if (bytes.length !== 32 || sha(bytes) !== v.challengeSha256) denied();
  return Object.freeze(v) as unknown as SeparateReviewChallenge;
}
export function readParentReviewContextEvidence(raw: unknown, now: number): ParentReviewContextView {
  const entry = raw && typeof raw === 'object' ? contexts.get(raw) : undefined;
  if (!entry || !time(now) || now < entry.view.observedAtMs || now >= entry.view.expiresAtMs
    || now - entry.view.observedAtMs > AUTH_CONTEXT_FRESHNESS_MS || !entry.live()) denied();
  const ledger = readParentReviewSessionEvidence(entry.ledger, now), view = entry.view;
  if (ledger.contextRef !== view.contextRef || ledger.authEpoch !== view.authEpoch || ledger.authGeneration !== view.authGeneration
    || Buffer.from(ledger.sessionHash, 'base64url').toString('hex') !== view.parentAuthorityId) denied();
  return view;
}
export function takeVerifiedParentReviewAssertion(raw: unknown, now: number): VerifiedParentReviewAssertionView {
  const entry = raw && typeof raw === 'object' ? assertions.get(raw) : undefined;
  if (raw && typeof raw === 'object') assertions.delete(raw);
  if (!entry || !time(now) || now < entry.view.verifiedAtMs || now >= entry.view.expiresAtMs
    || now - entry.view.verifiedAtMs > AUTH_CONTEXT_FRESHNESS_MS) denied();
  const context = readParentReviewContextEvidence(entry.context, now);
  checkContext(entry.view, context); return entry.view;
}
function checkContext(scope: Pick<ParentReviewScope, 'contextRef' | 'authEpoch' | 'authGeneration' | 'parentAuthorityId' | 'parentDeviceId'>,
  context: ParentReviewContextView) {
  for (const key of ['contextRef', 'authEpoch', 'authGeneration', 'parentAuthorityId', 'parentDeviceId'] as const)
    if (scope[key] !== context[key]) denied();
}
function captureResponse(raw: unknown): AuthenticationResponseJSON {
  let nodes = 0, bytes = 0;
  function copy(v: unknown, depth: number): unknown {
    if (++nodes > 512 || depth > 8) denied();
    if (typeof v === 'string') { bytes += Buffer.byteLength(v); if (bytes > 48 * 1024) denied(); return v; }
    if (v === null || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))) return v;
    if (!v || typeof v !== 'object' || Object.getOwnPropertySymbols(v).length) denied();
    const array = Array.isArray(v), proto = Object.getPrototypeOf(v), d = Object.getOwnPropertyDescriptors(v);
    if (proto !== (array ? Array.prototype : Object.prototype) && !(proto === null && !array)) denied();
    if (array && (v.length > 128 || Object.keys(d).length !== v.length + 1)) denied();
    const result: Record<string, unknown> | unknown[] = array ? [] : {};
    for (const [key, field] of Object.entries(d)) {
      if (array && key === 'length') continue;
      bytes += Buffer.byteLength(key);
      if (bytes > 48 * 1024 || !('value' in field) || !field.enumerable || ['__proto__', 'constructor', 'prototype', 'toJSON'].includes(key)
        || (array && (!/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= v.length))) denied();
      Object.defineProperty(result, key, { value: copy(field.value, depth + 1), enumerable: true });
    }
    return Object.freeze(result);
  }
  const v = copy(raw, 0);
  if (!v || typeof v !== 'object' || Array.isArray(v)) denied();
  const root = v as Record<string, unknown>;
  if (root.type !== 'public-key' || root.id !== root.rawId || !root.response || typeof root.response !== 'object'
    || Array.isArray(root.response) || !root.clientExtensionResults || typeof root.clientExtensionResults !== 'object'
    || Array.isArray(root.clientExtensionResults)) denied();
  binary(root.id, 2048); const r = root.response as Record<string, unknown>;
  binary(r.clientDataJSON, 16 * 1024); binary(r.authenticatorData, 16 * 1024); binary(r.signature, 4096);
  if (r.userHandle !== undefined && r.userHandle !== null && r.userHandle !== '') binary(r.userHandle, 2048);
  return v as AuthenticationResponseJSON;
}
function captureReviewNonce(raw: unknown): ParentReviewNonceContext {
  const v = fields(raw, ['contextRef', 'authEpoch', 'authGeneration', 'parentAuthorityId', 'parentDeviceId',
    'origin', 'rpId', 'challenge', 'createdAtMs', 'expiresAtMs']);
  if (!hex(v.contextRef) || !time(v.authEpoch) || !hex(v.authGeneration) || !hex(v.parentAuthorityId)
    || !deviceId(v.parentDeviceId) || typeof v.origin !== 'string' || v.origin.length > 2048
    || typeof v.rpId !== 'string' || v.rpId.length > 253 || !time(v.createdAtMs) || !time(v.expiresAtMs)
    || v.expiresAtMs <= v.createdAtMs || v.expiresAtMs - v.createdAtMs > 120_000) denied();
  try {
    const url = new URL(v.origin);
    if (url.origin !== v.origin || url.hostname !== v.rpId
      || (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))) denied();
  } catch { return denied(); }
  if (binary(v.challenge, 32).length !== 32) denied();
  return Object.freeze(v) as unknown as ParentReviewNonceContext;
}

/** Owner graph only. Caller holds the shared family lifecycle; this service never enters it recursively. */
export function createParentReviewPasskeyService(options: { store: AuthSafetyStore;
  authHttp: Pick<AuthSafetyHttpAdapter, 'assertAdminIdentity'>; now?: () => number }) {
  const assertAdmin = options.authHttp.assertAdminIdentity.bind(options.authHttp), store = options.store;
  const adminSession = store.adminReviewSession.bind(store), byReference = store.adminReviewSessionByServerReference.bind(store);
  const clock = options.now ?? Date.now;
  const source = () => { const config = readSyncConfig(); if (!config.enabled || !config.code) denied();
    return { code: config.code, directory: path.resolve(config.dataDir), origin: agentOrigin(), generation: agentFamilyGeneration() }; };
  const initial = source(); let highWater = 0;
  function now() { const v = clock(); if (!time(v) || v < highWater) denied(); highWater = v; return v; }
  function sameSource() { const next = source(); for (const k of ['code', 'directory', 'origin', 'generation'] as const)
    if (next[k] !== initial[k]) denied(); }
  function alive() { try { sameSource(); now(); return true; } catch { return false; } }
  function expiry(device: SyncDevice) {
    const seen = Date.parse(device.lastSeenAtUtc), value = seen + DEVICE_IDLE_EXPIRY_MS, at = now();
    if (!time(seen) || seen > at || !time(value) || value <= at) denied(); return value;
  }
  function captureRequest(request: Request) {
    if (!(request instanceof Request)) denied();
    return new Request(request.url, { method: request.method, headers: new Headers(request.headers), signal: request.signal });
  }
  function origin(request: Request) {
    sameSource(); now();
    const site = request.headers.get('sec-fetch-site');
    if (request.signal.aborted || new URL(request.url).origin !== initial.origin || request.headers.get('origin') !== initial.origin
      || (site !== null && site !== 'none' && site !== 'same-origin')) denied();
  }
  function issue(ledger: ParentReviewSessionEvidence, identity: { authorityId: string; expiresAtMs: number }, device: SyncDevice) {
    const at = now(), view = readParentReviewSessionEvidence(ledger, at);
    // Appareils partagés : la confirmation parent (assertAdmin) fait le parent, pas l'appareil associé de ce navigateur.
    if (!deviceId(device.id) || !hex(identity.authorityId)
      || Buffer.from(view.sessionHash, 'base64url').toString('hex') !== identity.authorityId) denied();
    const proof = Object.freeze({}), value: ParentReviewContextView = Object.freeze({ contextRef: view.contextRef,
      authEpoch: view.authEpoch, authGeneration: view.authGeneration, parentAuthorityId: identity.authorityId,
      parentDeviceId: device.id, origin: initial.origin, rpId: new URL(initial.origin).hostname,
      observedAtMs: at, expiresAtMs: Math.min(view.expiresAtMs, identity.expiresAtMs, expiry(device)) });
    if (value.expiresAtMs <= at) denied(); contexts.set(proof, { view: value, ledger, live: alive });
    return proof as ParentReviewContextEvidence;
  }
  async function observe(request: Request): Promise<ParentReviewContextEvidence> {
    origin(request); const identity = await assertAdmin(request); origin(request);
    const token = readCookie(request, AUTH_CONTEXT_COOKIE), parentToken = readCookie(request, 'precepteur_agent_parent');
    const contextRef = request.headers.get('x-precepteur-context'), authGeneration = request.headers.get('x-precepteur-generation');
    const epoch = request.headers.get('x-precepteur-epoch'), deviceToken = readCookie(request, SYNC_COOKIE);
    if (!token || !parentToken || !hex(contextRef) || !hex(authGeneration) || epoch === null || !/^(0|[1-9][0-9]{0,15})$/.test(epoch)
      || !isDeviceToken(deviceToken) || sha(parentToken) !== identity.authorityId) denied();
    const authEpoch = Number(epoch); if (!time(authEpoch)) denied();
    const ledger = await adminSession(token, { contextRef, authEpoch, authGeneration }, createHash('sha256').update(parentToken).digest('base64url'));
    origin(request);
    const device = await getDeviceRegistry(initial.directory, initial.code).findByToken(deviceToken); origin(request);
    if (!device) denied();
    const after = await assertAdmin(request); origin(request);
    if (after.authorityId !== identity.authorityId || after.expiresAtMs !== identity.expiresAtMs) denied();
    const latest = await getDeviceRegistry(initial.directory, initial.code).get(device.id); origin(request);
    if (!latest) denied();
    return issue(ledger, after, latest);
  }
  async function current(request: Request, context: ParentReviewContextEvidence) {
    const before = readParentReviewContextEvidence(context, now()), latest = await observe(request);
    const after = readParentReviewContextEvidence(latest, now()); checkContext(before, after);
    readParentReviewContextEvidence(context, now()); return before;
  }
  function challengeContext(challenge: ParentReviewNonceContext, context: ParentReviewContextView) {
    checkContext(challenge, context);
    const at = now();
    if (challenge.origin !== context.origin || challenge.rpId !== context.rpId || at < challenge.createdAtMs
      || at >= challenge.expiresAtMs || challenge.expiresAtMs > context.expiresAtMs) denied();
  }
  const uv = createParentReviewUvKernel<ParentReviewContextEvidence, ParentReviewContextView, ParentReviewNonceContext>({
    current, challengeContext, origin, readContext: readParentReviewContextEvidence, now, time, binary, sha,
  });
  const service = {
    async readParentReviewContext(request: Request) { return observe(captureRequest(request)); },
    async createParentReviewOptions(request: Request, input: { context: ParentReviewContextEvidence; challenge: SeparateReviewChallenge }): Promise<PublicKeyCredentialRequestOptionsJSON> {
      const captured = fields(input, ['context', 'challenge']), context = captured.context as ParentReviewContextEvidence;
      const challenge = parseSeparateReviewChallenge(captured.challenge), req = captureRequest(request);
      if (challenge.status !== 'pending') denied();
      return uv.createOptions(req, context, challenge);
    },
    async verifyParentReviewAssertion(request: Request, input: { context: ParentReviewContextEvidence; challenge: SeparateReviewChallenge; response: unknown }): Promise<VerifiedParentReviewAssertion> {
      const captured = fields(input, ['context', 'challenge', 'response']), context = captured.context as ParentReviewContextEvidence;
      const challenge = parseSeparateReviewChallenge(captured.challenge), response = captureResponse(captured.response), req = captureRequest(request);
      if (challenge.status !== 'consumed' || challenge.credentialIdSha256 !== null) denied();
      return uv.verify(req, context, challenge, response, (before, credentialIdSha256) => {
        const at = now(), scope = parseParentReviewScope(Object.fromEntries(PARENT_REVIEW_SCOPE_KEYS.map(k => [k, challenge[k]])));
        const view: VerifiedParentReviewAssertionView = Object.freeze({ ...scope, challengeId: challenge.challengeId,
          challengeSha256: challenge.challengeSha256, origin: challenge.origin, rpId: challenge.rpId, credentialIdSha256,
          verifiedAtMs: at, expiresAtMs: Math.min(challenge.expiresAtMs, before.expiresAtMs, before.observedAtMs + AUTH_CONTEXT_FRESHNESS_MS, at + AUTH_CONTEXT_FRESHNESS_MS) });
        if (view.expiresAtMs <= at) denied();
        const proof = Object.freeze({}); assertions.set(proof, { view, context }); return proof as VerifiedParentReviewAssertion;
      });
    },
    /** Server-loaded grant references ONLY. This never authenticates a fresh browser approval. */
    async contextByServerReference(raw: Pick<ParentReviewScope, 'parentAuthorityId' | 'parentDeviceId' | 'contextRef' | 'authEpoch' | 'authGeneration'>): Promise<ParentReviewContextEvidence | null> {
      const v = fields(raw, ['parentAuthorityId', 'parentDeviceId', 'contextRef', 'authEpoch', 'authGeneration']);
      if (!hex(v.parentAuthorityId) || !deviceId(v.parentDeviceId) || !hex(v.contextRef) || !time(v.authEpoch) || !hex(v.authGeneration)) denied();
      sameSource(); now(); const identity = await readParentSessionIdentityByAuthorityId(v.parentAuthorityId); sameSource(); now();
      if (!identity) return null;
      const ledger = await byReference({ contextRef: v.contextRef, authEpoch: v.authEpoch, authGeneration: v.authGeneration }, Buffer.from(v.parentAuthorityId, 'hex').toString('base64url'));
      sameSource(); now(); if (!ledger) return null;
      const device = await getDeviceRegistry(initial.directory, initial.code).get(v.parentDeviceId); sameSource(); now();
      if (!device) return null;
      const after = await readParentSessionIdentityByAuthorityId(v.parentAuthorityId); sameSource(); now();
      if (!after || after.expiresAtMs !== identity.expiresAtMs) return null;
      const latest = await getDeviceRegistry(initial.directory, initial.code).get(v.parentDeviceId); sameSource(); now();
      if (!latest) return null;
      return issue(ledger, after, latest);
    },
    async credentialByServerReference(credentialIdSha256: string): Promise<boolean> {
      if (!hex(credentialIdSha256)) return false; sameSource(); now();
      const exists = await authTransaction(data => data.credentials.some(c => sha(binary(c.id, 2048)) === credentialIdSha256), { write: false });
      sameSource(); now(); return exists;
    },
  };
  // No caller-supplied finish or proof map. A future owner MUST invoke this real port
  // after its own durable consumption, then recheck its current references/deadline
  // after await before sealing anything. Importing this DTO can never mint authority.
  const port: ParentReviewUvPort = Object.freeze({
    async createOptions(request: Request, input: Parameters<ParentReviewUvPort['createOptions']>[1]): Promise<PublicKeyCredentialRequestOptionsJSON> {
      const captured = fields(input, ['context', 'nonce']), context = captured.context as ParentReviewContextEvidence;
      const nonce = captureReviewNonce(captured.nonce), req = captureRequest(request);
      return uv.createOptions(req, context, nonce);
    },
    async verify(request: Request, input: Parameters<ParentReviewUvPort['verify']>[1]): Promise<ParentReviewUvObservation> {
      const captured = fields(input, ['context', 'nonce', 'response']), context = captured.context as ParentReviewContextEvidence;
      const nonce = captureReviewNonce(captured.nonce), response = captureResponse(captured.response), req = captureRequest(request);
      const challengeSha256 = sha(binary(nonce.challenge, 32));
      return uv.verify(req, context, nonce, response, (before, credentialIdSha256) => {
        const at = now(), expiresAtMs = Math.min(nonce.expiresAtMs, before.expiresAtMs,
          before.observedAtMs + AUTH_CONTEXT_FRESHNESS_MS, at + AUTH_CONTEXT_FRESHNESS_MS);
        if (expiresAtMs <= at) denied();
        return Object.freeze({ contextRef: nonce.contextRef, authEpoch: nonce.authEpoch, authGeneration: nonce.authGeneration,
          parentAuthorityId: nonce.parentAuthorityId, parentDeviceId: nonce.parentDeviceId, origin: nonce.origin, rpId: nonce.rpId,
          challengeSha256, credentialIdSha256, verifiedAtMs: at, expiresAtMs });
      });
    },
  });
  uvPorts.set(service, { port, store }); return service;
}
