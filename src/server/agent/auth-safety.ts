/** Browser authentication fence. No provider, P4 store, sync-device role or HTTP fallback. */
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { constants, type Stats } from 'node:fs';
import { lstat, mkdir, open, rename, unlink, type FileHandle } from 'node:fs/promises';
import path from 'node:path';
import { PARENT_SESSION_MAX_MS } from '@/shared/agent/auth-session';

export const AUTH_CONTEXT_COOKIE = 'precepteur_agent_context';
export const AUTH_CONTEXT_MAX_MS = 365 * 24 * 60 * 60_000;
export const AUTH_ANONYMOUS_CONTEXT_MS = 5 * 60_000;
export const AUTH_CONTEXT_FRESHNESS_MS = 5_000;
export const AUTH_SAFETY_FILENAME = 'auth-safety.json';
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_ANONYMOUS_CONTEXTS = 64, MAX_AUTHENTICATED_CONTEXTS = 128;
const MAX_SESSIONS = 2048, MAX_CHALLENGES = 256, MAX_CODES = 2048;
type Mode = 'closed' | 'shared' | 'admin';
type Purpose = 'login' | 'register';
export type AuthSafetyCode = 'invalid-input' | 'not-initialized' | 'already-initialized' | 'already-open'
  | 'closed' | 'locked' | 'unsafe-storage' | 'corrupt' | 'storage' | 'clock' | 'context'
  | 'ack-required' | 'already-acknowledged' | 'context-valid' | 'fenced' | 'expired' | 'full' | 'replay';
export class AuthSafetyError extends Error {
  constructor(readonly code: AuthSafetyCode, readonly retryAfterSeconds?: number) { super(`Browser authentication refused: ${code}.`); this.name = 'AuthSafetyError'; }
}
function fail(code: AuthSafetyCode): never { throw new AuthSafetyError(code); }
const hex = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
const integer = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const optionalTime = (v: unknown): v is number | null => v === null || integer(v);
const textHash = (v: string | Buffer) => createHash('sha256').update(v).digest('hex');
const opaqueHash = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{43}$/.test(v);
const errno = (e: unknown, code: string) => (e as NodeJS.ErrnoException)?.code === code;
function bytes32(v: unknown): Buffer {
  if (!opaqueHash(v)) fail('invalid-input');
  const value = Buffer.from(v, 'base64url');
  if (value.length !== 32 || value.toString('base64url') !== v) fail('invalid-input');
  return value;
}
function fields(raw: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)
    || ![Object.prototype, null].includes(Object.getPrototypeOf(raw)) || Object.getOwnPropertySymbols(raw).length) fail('invalid-input');
  const descriptors = Object.getOwnPropertyDescriptors(raw);
  if (Object.keys(descriptors).length !== keys.length || keys.some(k => !Object.hasOwn(descriptors, k))
    || Object.values(descriptors).some(d => !('value' in d))) fail('invalid-input');
  return Object.fromEntries(keys.map(k => [k, descriptors[k].value]));
}
export interface AuthContextReference { readonly contextRef: string; readonly authEpoch: number; readonly authGeneration: string }
export interface AuthContextState extends AuthContextReference {
  readonly acknowledged: boolean; readonly mode: Mode; readonly expiresAtMs: number;
}
export interface ParentApprovalContextView extends AuthContextReference {
  readonly origin: string; readonly rpId: string; readonly verifiedAtMs: number; readonly expiresAtMs: number;
}
declare const contextBrand: unique symbol;
export interface ParentApprovalContextEvidence { readonly [contextBrand]: true }
declare const ticketBrand: unique symbol;
export interface OperatorTicketAdmission { readonly [ticketBrand]: true }
interface TicketAdmissionView extends AuthContextReference { readonly verifiedAtMs: number; readonly expiresAtMs: number }
const ticketAdmissions = new WeakMap<object, { view: TicketAdmissionView; live(): boolean }>();
export function takeOperatorTicketAdmission(raw: unknown, now: number): TicketAdmissionView {
  const proof = raw && typeof raw === 'object' ? ticketAdmissions.get(raw) : undefined;
  if (raw && typeof raw === 'object') ticketAdmissions.delete(raw);
  if (!proof || !integer(now) || now < proof.view.verifiedAtMs || now >= proof.view.expiresAtMs
    || now - proof.view.verifiedAtMs > AUTH_CONTEXT_FRESHNESS_MS || !proof.live()) fail('fenced');
  return proof.view;
}
const contextProofs = new WeakMap<object, { view: ParentApprovalContextView; live(): boolean }>();
export function readParentApprovalContextEvidence(raw: unknown, now: number): ParentApprovalContextView {
  const proof = raw && typeof raw === 'object' ? contextProofs.get(raw) : undefined;
  if (!proof || !integer(now) || now < proof.view.verifiedAtMs || now >= proof.view.expiresAtMs
    || now - proof.view.verifiedAtMs > AUTH_CONTEXT_FRESHNESS_MS || !proof.live()) fail('fenced');
  return proof.view;
}
/** Observer-only admin binding. Neither this proof nor its reader grants general administration. */
export interface ParentReviewSessionView extends AuthContextReference {
  readonly sessionHash: string; readonly observedAtMs: number; readonly expiresAtMs: number;
}
declare const reviewSessionBrand: unique symbol;
export interface ParentReviewSessionEvidence { readonly [reviewSessionBrand]: true }
const reviewSessions = new WeakMap<object, { view: ParentReviewSessionView; live(): boolean }>();
export function readParentReviewSessionEvidence(raw: unknown, now: number): ParentReviewSessionView {
  const proof = raw && typeof raw === 'object' ? reviewSessions.get(raw) : undefined;
  if (!proof || !integer(now) || now < proof.view.observedAtMs || now >= proof.view.expiresAtMs
    || now - proof.view.observedAtMs > AUTH_CONTEXT_FRESHNESS_MS || !proof.live()) fail('fenced');
  return proof.view;
}
interface Context { contextRef: string; bootstrapIdHash: string; issuanceSalt: string; authEpoch: number;
  acknowledged: boolean; mode: Mode; createdAtMs: number; anonymousSinceMs: number | null;
  authenticatedAtMs: number | null; expiresAtMs: number }
interface Binding extends AuthContextReference { id: string; expiresAtMs: number }
interface ChallengeBinding extends Binding { purpose: Purpose }
interface State {
  version: 2; bindingRequired: true; namespace: string; bootstrapKey: string; authGeneration: string; clockMs: number;
  contexts: Context[]; sessions: Binding[]; challenges: ChallengeBinding[]; codes: Binding[];
  /** Additive private v2 marker. Historical files without it mean P4 has never been initialized. */
  childRunInstallationId: string | null;
}
const contextKeys = ['contextRef', 'bootstrapIdHash', 'issuanceSalt', 'authEpoch', 'acknowledged', 'mode', 'createdAtMs', 'anonymousSinceMs', 'authenticatedAtMs', 'expiresAtMs'];
const bindingKeys = ['contextRef', 'authEpoch', 'authGeneration', 'id', 'expiresAtMs'];
function reference(raw: unknown): AuthContextReference {
  const v = fields(raw, ['contextRef', 'authEpoch', 'authGeneration']);
  if (!hex(v.contextRef) || !integer(v.authEpoch) || !hex(v.authGeneration)) fail('invalid-input');
  return Object.freeze({ contextRef: v.contextRef, authEpoch: v.authEpoch, authGeneration: v.authGeneration });
}
function parse(raw: unknown): State {
  try {
    const keys = ['version', 'bindingRequired', 'namespace', 'bootstrapKey', 'authGeneration', 'clockMs', 'contexts', 'sessions', 'challenges', 'codes'];
    const marked = !!raw && typeof raw === 'object' && Object.hasOwn(raw, 'childRunInstallationId');
    const d = fields(raw, marked ? [...keys, 'childRunInstallationId'] : keys);
    if (d.version !== 2 || d.bindingRequired !== true || !hex(d.namespace) || !hex(d.authGeneration) || !integer(d.clockMs)) fail('corrupt');
    const clockMs = d.clockMs;
    const bootstrapKey = bytes32(d.bootstrapKey).toString('base64url');
    const childRunInstallationId = marked ? d.childRunInstallationId : null;
    if (childRunInstallationId !== null && (typeof childRunInstallationId !== 'string'
      || childRunInstallationId !== installationIdentity(bootstrapKey))) fail('corrupt');
    if (!Array.isArray(d.contexts) || d.contexts.length > MAX_ANONYMOUS_CONTEXTS + MAX_AUTHENTICATED_CONTEXTS || !Array.isArray(d.sessions) || d.sessions.length > MAX_SESSIONS
      || !Array.isArray(d.challenges) || d.challenges.length > MAX_CHALLENGES || !Array.isArray(d.codes) || d.codes.length > MAX_CODES) fail('corrupt');
    const contextIds = new Set<string>(), bootstrapIds = new Set<string>();
    const contexts = d.contexts.map(rawContext => {
      const c = fields(rawContext, contextKeys);
      if (!hex(c.contextRef) || !hex(c.bootstrapIdHash) || !hex(c.issuanceSalt) || !integer(c.authEpoch) || typeof c.acknowledged !== 'boolean'
        || typeof c.mode !== 'string' || !['closed', 'shared', 'admin'].includes(c.mode) || !integer(c.expiresAtMs)
        || !integer(c.createdAtMs) || c.createdAtMs > clockMs
        || !optionalTime(c.authenticatedAtMs)
        || contextIds.has(c.contextRef) || bootstrapIds.has(c.bootstrapIdHash)) fail('corrupt');
      if (c.authenticatedAtMs === null) {
        if (!integer(c.anonymousSinceMs) || c.anonymousSinceMs < c.createdAtMs || c.anonymousSinceMs > clockMs
          || c.expiresAtMs > c.anonymousSinceMs + AUTH_ANONYMOUS_CONTEXT_MS || c.mode === 'admin') fail('corrupt');
      } else if (c.anonymousSinceMs !== null || c.authenticatedAtMs < c.createdAtMs || c.authenticatedAtMs > clockMs
        || c.expiresAtMs > c.authenticatedAtMs + AUTH_CONTEXT_MAX_MS || c.mode === 'closed') fail('corrupt');
      contextIds.add(c.contextRef); bootstrapIds.add(c.bootstrapIdHash); return c as unknown as Context;
    });
    const bindings = (values: unknown[], challenge = false): Binding[] | ChallengeBinding[] => {
      const ids = new Set<string>();
      return values.map(rawBinding => {
        const b = fields(rawBinding, challenge ? [...bindingKeys, 'purpose'] : bindingKeys);
        const bound = reference({ contextRef: b.contextRef, authEpoch: b.authEpoch, authGeneration: b.authGeneration });
        if (!opaqueHash(b.id) || ids.has(b.id) || !integer(b.expiresAtMs)
          || !contextIds.has(bound.contextRef)
          || (challenge && b.purpose !== 'login' && b.purpose !== 'register')) fail('corrupt');
        ids.add(b.id); return b as unknown as ChallengeBinding;
      });
    };
    if (contexts.filter(c => c.authenticatedAtMs !== null).length > MAX_AUTHENTICATED_CONTEXTS) fail('corrupt');
    return { version: 2, bindingRequired: true, namespace: d.namespace, bootstrapKey,
      authGeneration: d.authGeneration, clockMs, contexts, childRunInstallationId,
      sessions: bindings(d.sessions) as Binding[], challenges: bindings(d.challenges, true) as ChallengeBinding[], codes: bindings(d.codes) as Binding[] };
  } catch { return fail('corrupt'); }
}
/** Private identity, independent of credentials, context epochs, namespace and mutable configuration. */
function installationIdentity(bootstrapKey: string): string {
  return `p4-${createHmac('sha256', bytes32(bootstrapKey)).update('precepteur/p4/installation-id/v1', 'utf8').digest('hex')}`;
}
const directories = new Set<string>();
const listeners = new Map<string, Set<() => void>>();
export function subscribeAuthContextChanged(contextRef: string, listener: () => void): () => void {
  const set = listeners.get(contextRef) ?? new Set<() => void>(); listeners.set(contextRef, set); set.add(listener);
  return () => { set.delete(listener); if (!set.size) listeners.delete(contextRef); };
}
function publish(contextRef: string) { for (const listener of listeners.get(contextRef) ?? []) { try { listener(); } catch { /* State fences remain authoritative. */ } } }

/** Directory/configuration are private server inputs. This factory does not require SYNC enabled or a paired device. */
export function createFileAuthSafetyStore(options: { directory: string; origin: string; namespace: string; now?: () => number;
  /** Private real-verifier port; never populated from HTTP JSON. The reader consumes an actual UV proof. */
  takeVerifiedParentAssertion?: (raw: unknown, now: number) => ParentApprovalContextView & { readonly challengeSha256: string; readonly credentialIdSha256: string };
}) {
  const directory = path.resolve(options.directory), origin = new URL(options.origin).origin, rpId = new URL(origin).hostname;
  if (!options.directory || origin !== options.origin || !hex(options.namespace)
    || (new URL(origin).protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(rpId))) fail('invalid-input');
  const namespace = options.namespace, clock = options.now ?? Date.now, takeAssertion = options.takeVerifiedParentAssertion;
  if (directories.has(directory)) fail('already-open'); directories.add(directory);
  const file = path.join(directory, AUTH_SAFETY_FILENAME), lockFile = path.join(directory, '.auth-safety.lock');
  let ready = false, closed = false, poisoned = false, expected: string | null = null, highWater = 0, proofRevision = 0;
  let current: State | null = null, queue: Promise<unknown> = Promise.resolve();
  function now() { const time = clock(); if (!integer(time) || time < highWater) fail('clock'); highWater = time; return time; }
  async function syncDirectory(target = directory) { const handle = await open(target, constants.O_RDONLY); try { await handle.sync(); } finally { await handle.close(); } }
  async function privateDirectory() {
    const stat = await lstat(directory);
    if (!stat.isDirectory() || (stat.mode & 0o777) !== 0o700 || (process.getuid && stat.uid !== process.getuid())) fail('unsafe-storage');
  }
  async function read(textToConfirm?: string) {
    let handle: FileHandle | undefined;
    try {
      handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW);
      const stat = await handle.stat();
      if (!stat.isFile() || stat.nlink !== 1 || (stat.mode & 0o777) !== 0o600 || (process.getuid && stat.uid !== process.getuid())) fail('unsafe-storage');
      if (stat.size > MAX_BYTES) fail('corrupt');
      const buffer = Buffer.alloc(MAX_BYTES + 1); let size = 0;
      while (size < buffer.length) { const part = await handle.read(buffer, size, buffer.length - size, size); if (!part.bytesRead) break; size += part.bytesRead; }
      if (size > MAX_BYTES) fail('corrupt');
      const bytes = buffer.subarray(0, size);
      if (textToConfirm !== undefined && !bytes.equals(Buffer.from(textToConfirm, 'utf8'))) fail('storage');
      const text = bytes.toString('utf8');
      const data = parse(JSON.parse(text));
      if (data.namespace !== namespace || (expected !== null && textHash(text) !== expected)) fail('corrupt');
      highWater = Math.max(highWater, data.clockMs); current = parse(JSON.parse(text)); return data;
    } catch (error) { current = null; proofRevision++; throw error; }
    finally { try { await handle?.close(); } catch (error) { current = null; proofRevision++; throw error; } }
  }
  async function locked<T>(work: (save: (data: State) => Promise<void>) => Promise<T>): Promise<T> {
    let lock: FileHandle | undefined, identity: Stats | undefined, uncertain = false;
    try {
      await privateDirectory();
      try { lock = await open(lockFile, 'wx', 0o600); } catch (error) { if (errno(error, 'EEXIST')) fail('locked'); throw error; }
      uncertain = true; await lock.writeFile(randomUUID()); await lock.sync(); await syncDirectory(); identity = await lock.stat(); uncertain = false;
      const save = async (data: State) => {
        data.clockMs = now(); const text = JSON.stringify(data); if (Buffer.byteLength(text) > MAX_BYTES) fail('full'); parse(data);
        const temporary = path.join(directory, `.auth-safety-${randomUUID()}.tmp`); let output: FileHandle | undefined;
        uncertain = true;
        try {
          output = await open(temporary, 'wx', 0o600); await output.writeFile(text); await output.sync(); await output.close(); output = undefined;
          await rename(temporary, file); await syncDirectory();
          const previous = expected; expected = null;
          // The parser normalizes field order (notably challenge purpose).
          // Confirm the exact bytes, never a reserialization of parsed metadata.
          try { await read(text); }
          catch (error) { expected = previous; throw error; }
          expected = textHash(text); current = data; uncertain = false;
        } finally { await output?.close().catch(() => undefined); if (!uncertain) await unlink(temporary).catch(() => undefined); }
      };
      return await work(save);
    } catch (error) {
      if (!(error instanceof AuthSafetyError) || ['locked', 'unsafe-storage', 'corrupt', 'storage', 'not-initialized', 'clock'].includes(error.code)) {
        current = null; proofRevision++;
      }
      if (uncertain) poisoned = true;
      if (error instanceof AuthSafetyError) throw error;
      if (errno(error, 'ENOENT')) throw new AuthSafetyError('not-initialized');
      throw new AuthSafetyError('storage');
    } finally {
      try { await lock?.close(); } catch { poisoned = true; uncertain = true; throw new AuthSafetyError('storage'); }
      if (identity && !uncertain) {
        try { const stat = await lstat(lockFile); if (stat.dev !== identity.dev || stat.ino !== identity.ino) fail('storage'); await unlink(lockFile); await syncDirectory(); }
        catch { poisoned = true; throw new AuthSafetyError('storage'); }
      }
    }
  }
  function serial<T>(work: () => Promise<T>, initializing = false): Promise<T> {
    const task = queue.then(async () => { if (closed) fail('closed'); if (poisoned) fail('storage'); if (!initializing && !ready) fail('not-initialized'); return work(); });
    queue = task.catch(() => undefined); return task;
  }
  function find(data: State, token: string, acknowledged = true): Context {
    const ref = textHash(bytes32(token)), context = data.contexts.find(c => c.contextRef === ref);
    if (!context) fail('context'); if (context.expiresAtMs <= now()) fail('expired');
    if (acknowledged && !context.acknowledged) fail('ack-required'); return context;
  }
  function same(data: State, context: Context, raw: AuthContextReference) {
    const ref = reference(raw);
    if (ref.contextRef !== context.contextRef || ref.authEpoch !== context.authEpoch || ref.authGeneration !== data.authGeneration) fail('fenced');
  }
  function view(data: State, context: Context): AuthContextState {
    return Object.freeze({ contextRef: context.contextRef, authEpoch: context.authEpoch, authGeneration: data.authGeneration,
      acknowledged: context.acknowledged, mode: context.mode, expiresAtMs: context.expiresAtMs });
  }
  function reviewSession(data: State, context: Context, binding: Binding): ParentReviewSessionEvidence {
    const value: ParentReviewSessionView = Object.freeze({ contextRef: context.contextRef, authEpoch: context.authEpoch,
      authGeneration: data.authGeneration, sessionHash: binding.id, observedAtMs: now(),
      expiresAtMs: Math.min(context.expiresAtMs, binding.expiresAtMs) });
    const proof = Object.freeze({}), revision = proofRevision;
    reviewSessions.set(proof, { view: value, live: () => {
      const time = clock();
      return revision === proofRevision && !closed && !poisoned && !!current && integer(time)
        && current.authGeneration === value.authGeneration && current.contexts.some(c => c.contextRef === value.contextRef
          && c.authEpoch === value.authEpoch && c.acknowledged && c.mode === 'admin' && c.expiresAtMs >= value.expiresAtMs)
        && current.sessions.some(b => b.id === value.sessionHash && b.contextRef === value.contextRef
          && b.authEpoch === value.authEpoch && b.authGeneration === value.authGeneration && b.expiresAtMs >= value.expiresAtMs)
        && time >= value.observedAtMs && time < value.expiresAtMs;
    } });
    return proof as ParentReviewSessionEvidence;
  }
  function prune(data: State) {
    const time = now(); data.contexts = data.contexts.filter(c => c.expiresAtMs > time);
    const retained = new Set(data.contexts.map(c => c.contextRef));
    data.sessions = data.sessions.filter(b => b.expiresAtMs > time && retained.has(b.contextRef));
    data.challenges = data.challenges.filter(b => b.expiresAtMs > time && retained.has(b.contextRef));
    data.codes = data.codes.filter(b => b.expiresAtMs > time && retained.has(b.contextRef));
  }
  function promote(data: State, context: Context) {
    const verifiedAtMs = now();
    if (context.expiresAtMs <= verifiedAtMs) fail('expired');
    if (context.authenticatedAtMs === null && data.contexts.filter(c => c.authenticatedAtMs !== null && c.expiresAtMs > verifiedAtMs).length >= MAX_AUTHENTICATED_CONTEXTS) fail('full');
    context.authenticatedAtMs = verifiedAtMs; context.anonymousSinceMs = null; context.expiresAtMs = verifiedAtMs + AUTH_CONTEXT_MAX_MS;
  }
  function downgrade(context: Context) {
    if (context.authenticatedAtMs !== null) context.anonymousSinceMs = now();
    context.authenticatedAtMs = null;
    if (context.anonymousSinceMs === null) fail('corrupt');
    context.expiresAtMs = Math.min(context.expiresAtMs, context.anonymousSinceMs + AUTH_ANONYMOUS_CONTEXT_MS);
  }
  async function issue(data: State, bootstrapId: string, save: (data: State) => Promise<void>) {
    const bootstrapIdHash = textHash(bytes32(bootstrapId));
    const existing = data.contexts.find(c => c.bootstrapIdHash === bootstrapIdHash && c.expiresAtMs > now());
    if (existing) {
      if (existing.acknowledged) fail('already-acknowledged');
      const token = createHmac('sha256', bytes32(data.bootstrapKey)).update(bytes32(bootstrapId)).update(Buffer.from(existing.issuanceSalt, 'hex')).digest('base64url');
      if (textHash(bytes32(token)) !== existing.contextRef) fail('corrupt');
      await save(data); return { context: view(data, existing), cookieToken: token };
    }
    prune(data);
    const anonymous = data.contexts.filter(c => c.authenticatedAtMs === null);
    if (anonymous.length >= MAX_ANONYMOUS_CONTEXTS) {
      const retry = Math.max(1, Math.min(300, Math.ceil((Math.min(...anonymous.map(c => c.expiresAtMs)) - now()) / 1000)));
      throw new AuthSafetyError('full', retry);
    }
    const issuanceSalt = randomBytes(32).toString('hex');
    const token = createHmac('sha256', bytes32(data.bootstrapKey)).update(bytes32(bootstrapId)).update(Buffer.from(issuanceSalt, 'hex')).digest('base64url');
    const createdAtMs = now();
    const context: Context = { contextRef: textHash(bytes32(token)), bootstrapIdHash, issuanceSalt, authEpoch: 0,
      acknowledged: false, mode: 'closed', createdAtMs, anonymousSinceMs: createdAtMs,
      authenticatedAtMs: null, expiresAtMs: createdAtMs + AUTH_ANONYMOUS_CONTEXT_MS };
    data.contexts.push(context); await save(data); return { context: view(data, context), cookieToken: token };
  }
  async function repairAdmission(bootstrapId: string, cookie: string | undefined, presentedSessionId: string | undefined, resume: boolean) {
    bytes32(bootstrapId); if (presentedSessionId !== undefined && !opaqueHash(presentedSessionId)) fail('invalid-input');
    return serial(() => locked(async save => { const data = await read();
      if (cookie) { let existing: Context | undefined;
        try { existing = data.contexts.find(c => c.contextRef === textHash(bytes32(cookie))); } catch { /* Invalid cookie is not an identity. */ }
        if (existing && existing.expiresAtMs > now()) {
          if (resume && existing.bootstrapIdHash === textHash(bytes32(bootstrapId)))
            return { context: view(data, existing), cookieToken: null };
          fail('context-valid');
        }
      }
      const binding = presentedSessionId ? data.sessions.find(b => b.id === presentedSessionId) : undefined;
      const residual = binding ? data.contexts.find(c => c.contextRef === binding.contextRef) : undefined;
      if (residual) { fence(data, residual, 'closed'); downgrade(residual); }
      return issue(data, bootstrapId, save);
    }));
  }
  function fence(data: State, context: Context, mode: Mode) {
    if (context.authEpoch >= Number.MAX_SAFE_INTEGER) fail('full'); context.authEpoch++; context.mode = mode;
    data.sessions = data.sessions.filter(b => b.contextRef !== context.contextRef); data.challenges = data.challenges.filter(b => b.contextRef !== context.contextRef);
  }
  function proof(data: State, context: Context): ParentApprovalContextEvidence {
    if (context.mode !== 'shared') fail('fenced');
    const value: ParentApprovalContextView = Object.freeze({ contextRef: context.contextRef, authEpoch: context.authEpoch,
      authGeneration: data.authGeneration, origin, rpId, verifiedAtMs: now(), expiresAtMs: context.expiresAtMs });
    const token = Object.freeze({}), revision = proofRevision;
    contextProofs.set(token, { view: value, live: () => revision === proofRevision && !closed && !poisoned && ready && !!current
      && current.authGeneration === value.authGeneration && current.contexts.some(c => c.contextRef === value.contextRef
        && c.authEpoch === value.authEpoch && c.mode === 'shared' && c.acknowledged && c.expiresAtMs > clock()) });
    return token as ParentApprovalContextEvidence;
  }
  async function transition(token: string, raw: AuthContextReference, mode: Mode) {
    const ref = reference(raw);
    return serial(() => locked(async save => { const data = await read(), context = find(data, token); same(data, context, ref);
      fence(data, context, mode); if (mode === 'closed') downgrade(context);
      await save(data); publish(context.contextRef); return view(data, context); }));
  }
  return {
    async initialize(): Promise<void> { return serial(async () => {
      try { await mkdir(directory, { mode: 0o700 }); await syncDirectory(path.dirname(directory)); }
      catch (error) { if (errno(error, 'EEXIST')) fail('already-initialized'); poisoned = true; throw new AuthSafetyError('storage'); }
      await locked(async save => { const data: State = { version: 2, bindingRequired: true, namespace,
        bootstrapKey: randomBytes(32).toString('base64url'), authGeneration: randomBytes(32).toString('hex'), clockMs: now(),
        contexts: [], sessions: [], challenges: [], codes: [], childRunInstallationId: null }; await save(data); ready = true; });
    }, true); },
    async resume(): Promise<void> { return serial(() => locked(async () => { if (ready) fail('already-initialized'); await read(); ready = true; }), true); },
    /** Server composition only. Never include the bootstrap key or this marker in browser JSON. */
    async childRunInstallation(): Promise<Readonly<{ installationId: string; established: boolean }>> {
      return serial(() => locked(async () => { const data = await read(); return Object.freeze({
        installationId: installationIdentity(data.bootstrapKey), established: data.childRunInstallationId !== null,
      }); }));
    },
    /** Persist BEFORE creating child-runs: an interrupted first boot must never be mistaken for a new installation. */
    async establishChildRunInstallation(): Promise<void> {
      return serial(() => locked(async save => { const data = await read();
        if (data.childRunInstallationId !== null) fail('already-initialized');
        data.childRunInstallationId = installationIdentity(data.bootstrapKey); await save(data);
      }));
    },
    async bootstrap(bootstrapId: string, cookie?: string): Promise<{ context: AuthContextState; cookieToken: string | null }> {
      bytes32(bootstrapId);
      return serial(() => locked(async save => { const data = await read();
        if (cookie) return { context: view(data, find(data, cookie, false)), cookieToken: null };
        return issue(data, bootstrapId, save);
      }));
    },
    /** Explicit recovery only. A still-valid cookie is never replaced, even by this action. */
    async repair(bootstrapId: string, cookie?: string, presentedSessionId?: string): Promise<{ context: AuthContextState; cookieToken: string | null }> {
      return repairAdmission(bootstrapId, cookie, presentedSessionId, false);
    },
    /** Explicit retry of the SAME uncertain issuance; never replaces a different valid cookie. */
    async resumeRepair(bootstrapId: string, cookie?: string, presentedSessionId?: string): Promise<{ context: AuthContextState; cookieToken: string | null }> {
      return repairAdmission(bootstrapId, cookie, presentedSessionId, true);
    },
    async acknowledge(token: string, expectedContextRef: string): Promise<AuthContextState> {
      return serial(() => locked(async save => { const data = await read(), context = find(data, token, false);
        if (context.contextRef !== expectedContextRef) fail('context'); if (!context.acknowledged) { context.acknowledged = true; await save(data); }
        return view(data, context); }));
    },
    async context(token: string): Promise<AuthContextState> { return serial(() => locked(async () => { const data = await read(); return view(data, find(data, token)); })); },
    handoff(token: string, ref: AuthContextReference): Promise<AuthContextState> { return transition(token, ref, 'shared'); },
    logout(token: string, ref: AuthContextReference): Promise<AuthContextState> { return transition(token, ref, 'closed'); },
    async sharedContext(token: string, raw: AuthContextReference): Promise<ParentApprovalContextEvidence> {
      const ref = reference(raw);
      return serial(() => locked(async () => { const data = await read(), context = find(data, token); same(data, context, ref); return proof(data, context); }));
    },
    async sharedContextByServerReference(raw: AuthContextReference): Promise<ParentApprovalContextEvidence | null> {
      const ref = reference(raw);
      return serial(() => locked(async () => { const data = await read(), context = data.contexts.find(c => c.contextRef === ref.contextRef);
        if (!context || !context.acknowledged || context.mode !== 'shared' || context.expiresAtMs <= now()
          || context.authEpoch !== ref.authEpoch || data.authGeneration !== ref.authGeneration) return null;
        return proof(data, context); }));
    },
    /** Actual opaque UV is consumed through the private verifier port before durable promotion. */
    async promoteSharedContext(token: string, raw: AuthContextReference, assertion: unknown): Promise<ParentApprovalContextEvidence> {
      const ref = reference(raw);
      return serial(() => locked(async save => { const data = await read(); prune(data); const context = find(data, token); same(data, context, ref);
        if (context.mode !== 'shared' || !takeAssertion) fail('fenced');
        const verified = takeAssertion(assertion, now());
        same(data, context, { contextRef: verified.contextRef, authEpoch: verified.authEpoch, authGeneration: verified.authGeneration });
        if (verified.origin !== origin || verified.rpId !== rpId || !hex(verified.credentialIdSha256) || !hex(verified.challengeSha256)) fail('fenced');
        promote(data, context); await save(data); return proof(data, context);
      }));
    },
    async bindChallenge(token: string, raw: AuthContextReference, id: string, purpose: Purpose, expiresAtMs: number): Promise<void> {
      const ref = reference(raw); if (!opaqueHash(id) || !integer(expiresAtMs) || !['login', 'register'].includes(purpose)) fail('invalid-input');
      return serial(() => locked(async save => { const data = await read(); prune(data); const context = find(data, token); same(data, context, ref);
        if (expiresAtMs <= now() || expiresAtMs > now() + 300_000) fail('expired');
        if (data.challenges.some(c => c.id === id)) fail('replay'); if (data.challenges.length >= MAX_CHALLENGES) fail('full');
        data.challenges.push({ ...ref, id, purpose, expiresAtMs }); await save(data); }));
    },
    async consumeChallenge(token: string, raw: AuthContextReference, id: string, purpose: Purpose): Promise<void> {
      const ref = reference(raw);
      return serial(() => locked(async save => { const data = await read(), context = find(data, token); same(data, context, ref);
        const binding = data.challenges.find(c => c.id === id);
        if (!binding || binding.purpose !== purpose || binding.expiresAtMs <= now()) fail('replay');
        same(data, context, { contextRef: binding.contextRef, authEpoch: binding.authEpoch, authGeneration: binding.authGeneration });
        data.challenges = data.challenges.filter(c => c.id !== id); await save(data); }));
    },
    async openAdmin(token: string, raw: AuthContextReference, sessionId: string, expiresAtMs: number): Promise<AuthContextState> {
      const ref = reference(raw); if (!opaqueHash(sessionId) || !integer(expiresAtMs)) fail('invalid-input');
      return serial(() => locked(async save => { const data = await read(); prune(data); const context = find(data, token); same(data, context, ref);
        if (expiresAtMs <= now() || expiresAtMs > now() + PARENT_SESSION_MAX_MS) fail('expired');
        if (data.sessions.some(b => b.id === sessionId)) fail('replay'); promote(data, context); fence(data, context, 'admin');
        if (data.sessions.length >= MAX_SESSIONS) fail('full'); const next = view(data, context);
        data.sessions.push({ contextRef: next.contextRef, authEpoch: next.authEpoch, authGeneration: next.authGeneration, id: sessionId, expiresAtMs });
        await save(data); publish(context.contextRef); return view(data, context); }));
    },
    async session(token: string, sessionId: string): Promise<Binding | null> {
      return serial(() => locked(async () => { const data = await read(), context = find(data, token);
        const binding = data.sessions.find(b => b.id === sessionId);
        if (!binding || context.mode !== 'admin' || binding.expiresAtMs <= now() || binding.contextRef !== context.contextRef
          || binding.authEpoch !== context.authEpoch || binding.authGeneration !== data.authGeneration) return null;
        return Object.freeze({ ...binding }); }));
    },
    /** Current browser cookie/session binding only; core identity and device are checked by the private UV service. */
    async adminReviewSession(token: string, raw: AuthContextReference, sessionHash: string): Promise<ParentReviewSessionEvidence> {
      const ref = reference(raw); bytes32(sessionHash);
      return serial(() => locked(async () => { const data = await read(), context = find(data, token); same(data, context, ref);
        const binding = data.sessions.find(b => b.id === sessionHash);
        if (!binding || context.mode !== 'admin' || binding.expiresAtMs <= now() || binding.contextRef !== context.contextRef
          || binding.authEpoch !== context.authEpoch || binding.authGeneration !== data.authGeneration) fail('fenced');
        return reviewSession(data, context, binding);
      }));
    },
    /** References exclusively from a server-loaded grant, never authentication of a new HTTP approval. */
    async adminReviewSessionByServerReference(raw: AuthContextReference, sessionHash: string): Promise<ParentReviewSessionEvidence | null> {
      const ref = reference(raw); bytes32(sessionHash);
      return serial(() => locked(async () => { const data = await read(), binding = data.sessions.find(b => b.id === sessionHash);
        const context = data.contexts.find(c => c.contextRef === ref.contextRef);
        if (!binding || !context || !context.acknowledged || context.mode !== 'admin' || context.expiresAtMs <= now()
          || binding.expiresAtMs <= now() || binding.contextRef !== ref.contextRef || binding.authEpoch !== ref.authEpoch
          || context.authEpoch !== ref.authEpoch || binding.authGeneration !== ref.authGeneration
          || data.authGeneration !== ref.authGeneration) return null;
        return reviewSession(data, context, binding);
      }));
    },
    /** Trusted grant continuation, never authentication of a new browser approval from a supplied hash. */
    async sessionByServerReference(sessionId: string): Promise<Binding | null> {
      return serial(() => locked(async () => { const data = await read(), binding = data.sessions.find(b => b.id === sessionId);
        if (!binding || binding.expiresAtMs <= now()) return null;
        const context = data.contexts.find(c => c.contextRef === binding.contextRef);
        if (!context || !context.acknowledged || context.mode !== 'admin' || context.expiresAtMs <= now()
          || binding.authEpoch !== context.authEpoch || binding.authGeneration !== data.authGeneration) return null;
        return Object.freeze({ ...binding }); }));
    },
    /** Only a hash taken from the actual presented admin cookie, never a client-declared context reference. */
    async retirePresentedSessionContext(sessionId: string): Promise<void> {
      if (!opaqueHash(sessionId)) fail('invalid-input');
      return serial(() => locked(async save => { const data = await read(), binding = data.sessions.find(b => b.id === sessionId);
        if (!binding) return; const context = data.contexts.find(c => c.contextRef === binding.contextRef);
        if (!context) return; fence(data, context, 'closed'); downgrade(context); await save(data); publish(context.contextRef);
      }));
    },
    /** Caller has opened/validated a real operator-issued v2 ticket, not HTTP-declared metadata. */
    async consumeOperatorTicket(token: string, raw: AuthContextReference, id: string, expiresAtMs: number): Promise<OperatorTicketAdmission> {
      const ref = reference(raw); if (!opaqueHash(id) || !integer(expiresAtMs)) fail('invalid-input');
      return serial(() => locked(async save => { const data = await read(); prune(data); const context = find(data, token); same(data, context, ref);
        if (expiresAtMs <= now() || expiresAtMs > now() + 15 * 60_000) fail('expired');
        if (data.codes.some(code => code.id === id)) fail('replay'); if (data.codes.length >= MAX_CODES) fail('full');
        data.codes.push({ ...ref, id, expiresAtMs }); await save(data);
        const value: TicketAdmissionView = Object.freeze({ ...ref, expiresAtMs, verifiedAtMs: now() }), admission = Object.freeze({}), revision = proofRevision;
        ticketAdmissions.set(admission, { view: value, live: () => revision === proofRevision && !closed && !poisoned && !!current
          && current.authGeneration === value.authGeneration && current.contexts.some(c => c.contextRef === value.contextRef
            && c.authEpoch === value.authEpoch && c.acknowledged && c.expiresAtMs > clock()) });
        return admission as OperatorTicketAdmission;
      }));
    },
    async reset(): Promise<void> { return serial(() => locked(async save => { const data = await read(); data.authGeneration = randomBytes(32).toString('hex');
      for (const context of data.contexts) { fence(data, context, 'closed'); downgrade(context); }
      prune(data); data.sessions = []; data.challenges = []; data.codes = [];
      await save(data); for (const context of data.contexts) publish(context.contextRef); })); },
    async close(): Promise<void> { if (closed) return; const task = queue.then(() => { closed = true; current = null; directories.delete(directory); }); queue = task.catch(() => undefined); await task; },
  };
}

export type AuthSafetyStore = ReturnType<typeof createFileAuthSafetyStore>;
/** Server composition installs the private instance; no HTTP/environment flag can substitute an uninitialized ledger. */
let installed: AuthSafetyStore | null = null;
export function installAuthSafetyStore(store: AuthSafetyStore): void { if (installed && installed !== store) fail('already-open'); installed = store; }
export function installedAuthSafetyStore(): AuthSafetyStore { if (!installed) fail('not-initialized'); return installed; }
/** Only from a server-loaded scoped grant. Its reference is not a browser credential. */
export function readSharedApprovalContextByServerReference(ref: AuthContextReference): Promise<ParentApprovalContextEvidence | null> {
  return installedAuthSafetyStore().sharedContextByServerReference(ref);
}
