/** Real, purpose-only parent UV. Never creates or renews an administrative session. */
import { createHash } from 'node:crypto';
import path from 'node:path';
import {
  generateAuthenticationOptions, verifyAuthenticationResponse,
  type AuthenticationResponseJSON, type PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/server';
import { authTransaction } from './auth';
import { readCookie } from '@/server/sync/pairing';
import { readSyncConfig } from '@/server/sync/config';
import { agentOrigin } from './service';
import { agentFamilyGeneration } from './lifecycle';
import { createPasskeyDeadline, PASSKEY_OPERATION_MAX_MS } from './passkey-deadline';
import {
  AUTH_CONTEXT_COOKIE, AUTH_CONTEXT_FRESHNESS_MS, AuthSafetyError, readParentApprovalContextEvidence,
  type AuthSafetyStore, type ParentApprovalContextEvidence, type ParentApprovalContextView,
} from './auth-safety';

export interface VerifiedParentAssertionView extends ParentApprovalContextView {
  readonly challengeSha256: string; readonly credentialIdSha256: string;
}
declare const assertionBrand: unique symbol;
export interface VerifiedParentAssertion { readonly [assertionBrand]: true }
const verified = new WeakMap<object, { view: VerifiedParentAssertionView; context: ParentApprovalContextEvidence; live(): boolean }>();
function denied(): never { throw new AuthSafetyError('fenced'); }
function time(v: number) { if (!Number.isSafeInteger(v) || v < 0) denied(); return v; }
function binary(value: unknown, maxBytes: number): Buffer {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/.test(value) || value.length > maxBytes * 2) denied();
  const bytes = Buffer.from(value, 'base64url');
  if (!bytes.length || bytes.length > maxBytes || bytes.toString('base64url') !== value) denied();
  return bytes;
}
const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
/** A take is consumed even if a later caller refuses its binding or persistence. */
export function takeVerifiedParentAssertion(raw: unknown, now: number): VerifiedParentAssertionView {
  const value = raw && typeof raw === 'object' ? verified.get(raw) : undefined;
  if (raw && typeof raw === 'object') verified.delete(raw);
  if (!value || !value.live() || now < value.view.verifiedAtMs || now >= value.view.expiresAtMs
    || time(now) - value.view.verifiedAtMs > AUTH_CONTEXT_FRESHNESS_MS) denied();
  const context = readParentApprovalContextEvidence(value.context, now);
  if (context.contextRef !== value.view.contextRef || context.authEpoch !== value.view.authEpoch
    || context.authGeneration !== value.view.authGeneration) denied();
  return value.view;
}

/** Inert bounded copies before the first await; no getters, prototypes, toJSON or caller methods. */
function copyResponse(raw: unknown): AuthenticationResponseJSON {
  let entries = 0, bytes = 0;
  function copy(value: unknown, depth: number): unknown {
    if (++entries > 512 || depth > 8) denied();
    if (typeof value === 'string') { bytes += Buffer.byteLength(value); if (bytes > 48 * 1024) denied(); return value; }
    if (value === null || typeof value === 'boolean') return value;
    if (typeof value === 'number') { if (!Number.isFinite(value)) denied(); return value; }
    if (!value || typeof value !== 'object' || Object.getOwnPropertySymbols(value).length) denied();
    const array = Array.isArray(value);
    if (Object.getPrototypeOf(value) !== (array ? Array.prototype : Object.prototype)
      && !(Object.getPrototypeOf(value) === null && !array)) denied();
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const result: Record<string, unknown> | unknown[] = array ? [] : {};
    for (const [key, descriptor] of Object.entries(descriptors)) {
      if (array && key === 'length') continue;
      bytes += Buffer.byteLength(key); if (bytes > 48 * 1024) denied();
      if (!('value' in descriptor) || ['__proto__', 'constructor', 'prototype', 'toJSON'].includes(key)) denied();
      Object.defineProperty(result, key, { value: copy(descriptor.value, depth + 1), enumerable: true });
    }
    return Object.freeze(result);
  }
  const value = copy(raw, 0);
  if (!value || typeof value !== 'object' || Array.isArray(value)) denied();
  const v = value as Record<string, unknown>;
  if (v.type !== 'public-key' || typeof v.id !== 'string' || v.id !== v.rawId
    || !v.response || typeof v.response !== 'object' || Array.isArray(v.response)
    || !v.clientExtensionResults || typeof v.clientExtensionResults !== 'object' || Array.isArray(v.clientExtensionResults)) denied();
  binary(v.id, 2048);
  const r = v.response as Record<string, unknown>;
  binary(r.clientDataJSON, 16 * 1024); binary(r.authenticatorData, 16 * 1024); binary(r.signature, 4096);
  if (r.userHandle !== undefined && r.userHandle !== null && r.userHandle !== '') binary(r.userHandle, 2048);
  return value as AuthenticationResponseJSON;
}

export function createAuthSafetyPasskeyService(options: { store: AuthSafetyStore; now?: () => number }) {
  const readContext = options.store.context.bind(options.store), sharedContext = options.store.sharedContext.bind(options.store);
  const promoteContext = options.store.promoteSharedContext.bind(options.store);
  const clock = options.now ?? Date.now;
  const source = () => { const config = readSyncConfig(); return { dataDir: path.resolve(config.dataDir),
    code: config.code, origin: agentOrigin(), generation: agentFamilyGeneration() }; };
  const credentialSource = source();
  function sameSource() { const current = source();
    if (current.dataDir !== credentialSource.dataDir || current.code !== credentialSource.code
      || current.origin !== credentialSource.origin || current.generation !== credentialSource.generation) denied();
  }
  function issue(view: VerifiedParentAssertionView, context: ParentApprovalContextEvidence, guard: () => void): VerifiedParentAssertion {
    const proof = Object.freeze({});
    verified.set(proof, { view, context, live: () => { try { sameSource(); guard(); return true; } catch { return false; } } });
    return proof as VerifiedParentAssertion;
  }
  async function current(request: Request, evidence: ParentApprovalContextEvidence) {
    sameSource();
    const view = readParentApprovalContextEvidence(evidence, time(clock()));
    if (view.origin !== credentialSource.origin || request.headers.get('origin') !== view.origin || new URL(request.url).origin !== view.origin) denied();
    const site = request.headers.get('sec-fetch-site');
    if (site !== null && site !== 'same-origin' && site !== 'none') denied();
    const token = readCookie(request, AUTH_CONTEXT_COOKIE); if (!token) denied();
    const state = await readContext(token);
    sameSource();
    readParentApprovalContextEvidence(evidence, time(clock()));
    if (state.mode !== 'shared' || state.contextRef !== view.contextRef || state.authEpoch !== view.authEpoch
      || state.authGeneration !== view.authGeneration) denied();
    return { view, token, reference: { contextRef: view.contextRef, authEpoch: view.authEpoch, authGeneration: view.authGeneration } };
  }
  return {
    async createParentApprovalOptions(request: Request, input: {
      context: ParentApprovalContextEvidence; expectedChallenge: string;
    }): Promise<PublicKeyCredentialRequestOptionsJSON> {
      const context = input.context, challenge = binary(input.expectedChallenge, 32); if (challenge.length !== 32) denied();
      const before = await current(request, context);
      const credentials = await authTransaction(data => data.credentials.map(c => {
        binary(c.id, 2048); binary(c.publicKey, 4096); if (!Number.isSafeInteger(c.counter) || c.counter < 0) denied();
        return { id: c.id };
      }), { write: false });
      if (!credentials.length) denied(); await current(request, context);
      const result = await generateAuthenticationOptions({ rpID: before.view.rpId, userVerification: 'required',
        challenge: new Uint8Array(challenge), allowCredentials: credentials, timeout: 90_000 });
      await current(request, context);
      if (result.challenge !== challenge.toString('base64url')) denied(); return result;
    },
    async verifyParentApprovalAssertion(request: Request, input: {
      context: ParentApprovalContextEvidence; expectedChallenge: string; response: unknown;
      /** Internal absolute nonce deadline, supplied only to shorten verification. Never a body permission. */
      nonceExpiresAtMs?: number;
    }): Promise<VerifiedParentAssertion> {
      const context = input.context, challenge = binary(input.expectedChallenge, 32), response = copyResponse(input.response);
      if (challenge.length !== 32) denied();
      const started = time(clock()), nonceExpiry = input.nonceExpiresAtMs;
      if (nonceExpiry !== undefined && (!Number.isSafeInteger(nonceExpiry) || nonceExpiry <= started)) denied();
      const initial = readParentApprovalContextEvidence(context, started);
      const req = new Request(request.url, { method: request.method, headers: new Headers(request.headers), signal: request.signal });
      const deadline = createPasskeyDeadline({ deadlineMs: Math.min(initial.verifiedAtMs + AUTH_CONTEXT_FRESHNESS_MS,
        initial.expiresAtMs, started + PASSKEY_OPERATION_MAX_MS, nonceExpiry ?? Number.MAX_SAFE_INTEGER), now: clock, signal: req.signal });
      deadline.guard(); const before = await current(req, context); deadline.guard();
      let credentialIdSha256: string;
      try {
        credentialIdSha256 = await authTransaction(async data => {
          deadline.guard();
          const credential = data.credentials.find(c => c.id === response.id); if (!credential) denied();
          const idBytes = binary(credential.id, 2048), publicKey = binary(credential.publicKey, 4096), counter = credential.counter;
          if (!Number.isSafeInteger(counter) || counter < 0) denied();
          await current(req, context); deadline.guard();
          const result = await deadline.run(() => verifyAuthenticationResponse({ response, expectedChallenge: challenge.toString('base64url'),
            expectedOrigin: before.view.origin, expectedRPID: before.view.rpId, requireUserVerification: true,
            credential: { id: credential.id, publicKey: new Uint8Array(publicKey), counter } }));
          deadline.guard(); if (!result.verified || !Number.isSafeInteger(result.authenticationInfo.newCounter)
            || result.authenticationInfo.newCounter < 0) denied();
          await current(req, context); deadline.guard();
          credential.counter = result.authenticationInfo.newCounter; return sha(idBytes);
        });
      } catch { return denied(); }
      deadline.guard(); await current(req, context); deadline.guard();
      const beforePromotion = await sharedContext(before.token, before.reference); deadline.guard();
      const provisionalView: VerifiedParentAssertionView = Object.freeze({ ...readParentApprovalContextEvidence(beforePromotion, time(clock())),
        expiresAtMs: Math.min(before.view.expiresAtMs, deadline.deadlineMs),
        verifiedAtMs: time(clock()), challengeSha256: sha(challenge), credentialIdSha256 });
      // Promotion consumes a genuine internal UV proof. It is not a body flag or
      // a long anonymous ACK; the returned proof is distinct and used by P4 once.
      deadline.guard();
      // The store takes this opaque proof under its own queue immediately BEFORE
      // promotion. A queued/late read therefore refuses before mutation. A save
      // already begun in time may finish later; no rollback of native FS is claimed.
      const promoted = await promoteContext(before.token, before.reference, issue(provisionalView, beforePromotion, deadline.guard));
      deadline.guard(); await current(req, context); deadline.guard();
      const latest = readParentApprovalContextEvidence(promoted, time(clock()));
      const view: VerifiedParentAssertionView = Object.freeze({ ...latest, verifiedAtMs: time(clock()),
        challengeSha256: sha(challenge), credentialIdSha256 });
      deadline.guard(); return issue(view, promoted, deadline.guard);
    },
    /** Server continuation checks the still-enrolled credential; this never authenticates a new approval. */
    async credentialByServerReference(credentialIdSha256: string): Promise<boolean> {
      if (!/^[a-f0-9]{64}$/.test(credentialIdSha256)) return false;
      sameSource();
      const found = await authTransaction(data => data.credentials.some(c => sha(binary(c.id, 2048)) === credentialIdSha256), { write: false });
      sameSource(); return found;
    },
  };
}
