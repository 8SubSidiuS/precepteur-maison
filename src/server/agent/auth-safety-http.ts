/** Mandatory browser HTTP admission. Legacy auth helpers are not an HTTP fallback. */
import { createHash, randomUUID } from 'node:crypto';
import { constants, type Stats } from 'node:fs';
import { lstat, mkdir, open, rename, rmdir, unlink, type FileHandle } from 'node:fs/promises';
import path from 'node:path';
import { authAction, authReplyCookies, authTransaction, clearedParentSessionCookies, parentSession, parentSessionFromOperatorAdmission,
  readParentSessionIdentity, readParentSessionIdentityByAuthorityId, accountParentAuthStatus } from './auth';
import { familyAccount } from '@/server/famille/sharing';
import { AgentError, hash } from './storage';
import { agentOrigin } from './service';
import { parentLoginDirectory } from './parent-login';
import { createAuthSafetyPasskeyService, takeVerifiedParentAssertion } from './auth-safety-passkey';
import { readSyncConfig } from '@/server/sync/config';
import { agentFamilyGeneration, withAgentLifecycle } from './lifecycle';
import { captureClosedFamilyDelegationBuilder, closedDelegationErrorResponse, preserveClosedDelegationClosure, type ClosedDelegationFacade, type ClosedDelegationState, type ClosedDelegationReset,
  PROVIDER_SERVER_STATE_NAMES, serverProviderBudget, type ServerProviderState, type OwnedClosedDelegation, type ProviderSetupFacade } from '@/server/delegation/server-composition';
import type { ProviderServerFacade } from '@/server/delegation/provider-server-composition';
import type { ProviderPaidIntentFacade } from '@/server/delegation/provider-paid-intent';
import { FamilyChildHandoffError } from '@/server/delegation/family-child-authority-resolver';
import { readCookie, safeEqual, readCookieValues } from '@/server/sync/pairing';
import {
  AUTH_CONTEXT_COOKIE, AUTH_CONTEXT_MAX_MS, AuthSafetyError, createFileAuthSafetyStore, readParentApprovalContextEvidence,
  type AuthContextReference, type AuthContextState, type AuthSafetyStore,
} from './auth-safety';

const SESSION_COOKIE = 'precepteur_agent_parent', CHALLENGE_COOKIE = 'precepteur_agent_challenge';
const CONTEXT_HEADER = 'x-precepteur-context', EPOCH_HEADER = 'x-precepteur-epoch', GENERATION_HEADER = 'x-precepteur-generation';
const hex = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
function denied(): never { throw new AgentError('Confirmez votre accès dans ce navigateur, puis relancez votre action.', 401); }
function ticketRefused(): never { throw new AgentError('Ce code de connexion parent est incorrect, expiré ou déjà utilisé. Préparez un nouveau code pour ce navigateur.', 403); }
function invalid(): never { throw new AgentError('Demande de connexion invalide.', 400); }
const ref = (c: AuthContextReference): AuthContextReference => ({ contextRef: c.contextRef, authEpoch: c.authEpoch, authGeneration: c.authGeneration });
export function authSafetyError(error: AuthSafetyError): AgentError {
  if (['invalid-input'].includes(error.code)) return new AgentError('Demande de connexion invalide.', 400);
  if (error.code === 'full') return new AgentError('Trop de demandes de connexion sont ouvertes en même temps. Fermez les autres onglets de Précepteur, attendez cinq minutes, puis réessayez.', 429);
  if (['context', 'ack-required', 'fenced', 'expired', 'replay'].includes(error.code)) return new AgentError('Votre confirmation d’identité est fermée ou a expiré sur ce navigateur. Confirmez à nouveau votre identité.', 401);
  if (error.code === 'already-acknowledged') return new AgentError('Ce navigateur a gardé une ancienne connexion. Ouvrez « Dépanner la connexion », puis choisissez « Réparer une connexion expirée ».', 409);
  if (error.code === 'context-valid') return new AgentError('La connexion de ce navigateur est encore valable, il n’y a rien à réparer. Confirmez votre identité, ou choisissez « Fermer la connexion parent ».', 409);
  return new AgentError('Précepteur ne peut pas vérifier votre connexion pour le moment. Par sécurité, aucune action n’a été autorisée. Réessayez dans quelques minutes.', 503);
}
function contextHeaders(context: AuthContextReference, headers = new Headers()): Headers {
  headers.set(CONTEXT_HEADER, context.contextRef); headers.set(EPOCH_HEADER, String(context.authEpoch)); headers.set(GENERATION_HEADER, context.authGeneration); return headers;
}
function expected(request: Request): AuthContextReference {
  const contextRef = request.headers.get(CONTEXT_HEADER), authGeneration = request.headers.get(GENERATION_HEADER), value = request.headers.get(EPOCH_HEADER);
  if (!hex(contextRef) || !hex(authGeneration) || value === null || !/^(0|[1-9][0-9]{0,15})$/.test(value)) denied();
  const authEpoch = Number(value); if (!Number.isSafeInteger(authEpoch)) denied(); return { contextRef, authEpoch, authGeneration };
}
function same(a: AuthContextReference, b: AuthContextReference) {
  if (a.contextRef !== b.contextRef || a.authEpoch !== b.authEpoch || a.authGeneration !== b.authGeneration) denied();
}
function cookieValue(header: string | undefined, name: string): string {
  const pair = header?.split(';', 1)[0], prefix = `${name}=`;
  if (!pair?.startsWith(prefix)) throw new AgentError('Le serveur n’a pas confirmé la connexion. Réessayez.', 503);
  const value = pair.slice(prefix.length);
  if (!/^[A-Za-z0-9_-]{43}$/.test(value) || Buffer.from(value, 'base64url').length !== 32) throw new AgentError('Le serveur n’a pas confirmé la connexion. Réessayez.', 503);
  return value;
}
function inertBody(raw: unknown): Record<string, unknown> {
  let count = 0, size = 0;
  function copy(value: unknown, depth: number): unknown {
    if (++count > 2048 || depth > 12) invalid();
    if (typeof value === 'string') { size += Buffer.byteLength(value); if (size > 256 * 1024) invalid(); return value; }
    if (value === null || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) return value;
    if (!value || typeof value !== 'object' || Object.getOwnPropertySymbols(value).length) invalid();
    const array = Array.isArray(value), prototype = Object.getPrototypeOf(value);
    if (prototype !== (array ? Array.prototype : Object.prototype) && !(prototype === null && !array)) invalid();
    const result: Record<string, unknown> | unknown[] = array ? [] : {};
    for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(value))) {
      if (array && key === 'length') continue;
      if (!('value' in descriptor) || ['__proto__', 'prototype', 'constructor', 'toJSON'].includes(key)) invalid();
      Object.defineProperty(result, key, { value: copy(descriptor.value, depth + 1), enumerable: true });
    }
    return Object.freeze(result);
  }
  const value = copy(raw, 0); if (!value || typeof value !== 'object' || Array.isArray(value)) invalid(); return value as Record<string, unknown>;
}
export interface AuthSafetyReply { body: unknown; headers: Headers }
/** The legacy jsonNoStore helper spreads a Record; use Headers directly to preserve independent Set-Cookie values. */
export function authSafetyJson(body: unknown, source: Headers, status = 200): Response {
  const headers = new Headers(source); headers.set('Cache-Control', 'no-store');
  return Response.json(body, { status, headers });
}
/** Durable fence already committed; cleanup failure must not discard its browser closure headers. */
export class AuthSafetyFenceError extends AgentError {
  private readonly values: ReadonlyArray<readonly [string, string]>;
  constructor(context: AuthContextState, clearAdminCookie: string, extraCookies: readonly string[] = []) {
    super('La connexion parent est fermée sur ce navigateur, mais le serveur n’a pas fini d’effacer l’ancienne connexion. Réessayez dans quelques minutes.', 503);
    this.name = 'AuthSafetyFenceError';
    this.values = Object.freeze([...contextHeaders(context).entries(), ...extraCookies.map(value => ['Set-Cookie', value]), ['Set-Cookie', clearAdminCookie],
      ['x-precepteur-auth-fenced', '1']].map(([key, value]) => Object.freeze([key, value] as const)));
  }
  get responseHeaders(): Headers { return new Headers(this.values.map(([key, value]): [string, string] => [key, value])); }
}

/** Only the real private adapter's reply reaches this helper, never request JSON. */
function closingHandoffReply(reply: AuthSafetyReply): AuthSafetyFenceError | null {
  const body = reply.body;
  if (!body || typeof body !== 'object') return null;
  const fields = Object.getOwnPropertyDescriptors(body), context = fields.context;
  if (!fields.ok || !('value' in fields.ok) || fields.ok.value !== true || !context || !('value' in context)
    || !context.value || typeof context.value !== 'object') return null;
  const d = Object.getOwnPropertyDescriptors(context.value);
  if (Object.values(d).some(field => !('value' in field))) return null;
  const value: Record<string, unknown> = Object.fromEntries(Object.entries(d).map(([key, field]) => [key, field.value]));
  if (!hex(value.contextRef) || !hex(value.authGeneration) || typeof value.authEpoch !== 'number' || !Number.isSafeInteger(value.authEpoch)
    || value.authEpoch < 0 || typeof value.acknowledged !== 'boolean' || (value.mode !== 'shared' && value.mode !== 'closed')
    || typeof value.expiresAtMs !== 'number' || !Number.isSafeInteger(value.expiresAtMs) || value.expiresAtMs < 0
    || reply.headers.get(CONTEXT_HEADER) !== value.contextRef || reply.headers.get(GENERATION_HEADER) !== value.authGeneration
    || reply.headers.get(EPOCH_HEADER) !== String(value.authEpoch)) return null;
  // The current parent cookie lives on /api; the legacy /api/agent clear travels with it when present.
  const clears = (path: RegExp) => reply.headers.getSetCookie().find(cookie => cookie.startsWith(`${SESSION_COOKIE}=;`)
    && path.test(cookie) && /; Max-Age=0(?:;|$)/.test(cookie));
  const clear = clears(/; Path=\/api(?:;|$)/), legacyClear = clears(/; Path=\/api\/agent(?:;|$)/);
  if (!clear) return null;
  return new AuthSafetyFenceError({ contextRef: value.contextRef, authGeneration: value.authGeneration, authEpoch: value.authEpoch,
    acknowledged: value.acknowledged, mode: value.mode, expiresAtMs: value.expiresAtMs }, clear, legacyClear ? [legacyClear] : []);
}

function ticketStorageRefused(): never {
  throw new AgentError('Ce code de connexion parent n’a pas pu être vérifié. Aucun accès n’a été ouvert. Préparez un nouveau code.', 503);
}
function safeTicketFile(stat: Stats): boolean {
  return stat.isFile() && stat.nlink === 1 && (stat.mode & 0o777) === 0o600 && (!process.getuid || stat.uid === process.getuid());
}
function sameTicketFile(actual: Stats, evaluated: Stats, compareChangeTime = true): boolean {
  return safeTicketFile(actual) && actual.dev === evaluated.dev && actual.ino === evaluated.ino
    && actual.size === evaluated.size && actual.mtimeMs === evaluated.mtimeMs
    && (!compareChangeTime || actual.ctimeMs === evaluated.ctimeMs);
}
/**
 * Consume only the safe inode actually evaluated. The random private directory
 * prevents an ordinary parallel emitter from replacing the claimed pathname.
 * A mismatch/ambiguous rename or fsync leaves quarantine intact and returns503;
 * unreadable/unsafe files are never claimed. No consumption is promised then.
 * This is not protection against a malicious process sharing the server UID.
 */
async function consumeEvaluatedTicket(filename: string, evaluated: Stats, directory: string, parentStat: Stats): Promise<void> {
  const quarantine = path.join(directory, `.consuming-${randomUUID()}`), claimed = path.join(quarantine, 'ticket.json');
  async function syncDirectory(target: string, expected?: Stats) {
    const handle = await open(target, constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      const actual = await handle.stat();
      if (!actual.isDirectory() || (actual.mode & 0o777) !== 0o700 || (process.getuid && actual.uid !== process.getuid())
        || (expected && (actual.dev !== expected.dev || actual.ino !== expected.ino))) ticketStorageRefused();
      await handle.sync();
    } finally { await handle.close(); }
  }
  try {
    await mkdir(quarantine, { mode: 0o700 });
    const quarantineStat = await lstat(quarantine);
    await syncDirectory(directory, parentStat);
    await rename(filename, claimed);
    // Never unlink a symlink, replacement, hard link or modified inode.
    const claimedStat = await lstat(claimed);
    // rename may legitimately update ctime; subsequent changes are refused.
    if (!sameTicketFile(claimedStat, evaluated, false)) ticketStorageRefused();
    await syncDirectory(quarantine, quarantineStat); await syncDirectory(directory, parentStat);
    if (!sameTicketFile(await lstat(claimed), claimedStat)) ticketStorageRefused();
    await unlink(claimed); await syncDirectory(quarantine, quarantineStat);
    await rmdir(quarantine); await syncDirectory(directory, parentStat);
  } catch {
    // Keep any remaining quarantine on ambiguous IO; no recursive/error-path
    // cleanup can unlink a replacement or claim durable consumption.
    return ticketStorageRefused();
  }
}

interface EvaluatedOperatorTicket extends AuthContextReference { readonly expires: number }
function evaluatedOperatorTicket(raw: unknown): EvaluatedOperatorTicket | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const ticket = raw as Record<string, unknown>, keys = ['version', 'purpose', 'contextRef', 'authEpoch', 'authGeneration', 'expires'];
  const { contextRef, authEpoch, authGeneration, expires } = ticket;
  if (Object.keys(ticket).length !== keys.length || keys.some(k => !Object.hasOwn(ticket, k))
    || ticket.version !== 2 || ticket.purpose !== 'admin-login' || !hex(contextRef) || !hex(authGeneration)
    || typeof authEpoch !== 'number' || !Number.isSafeInteger(authEpoch) || authEpoch < 0
    || typeof expires !== 'number' || !Number.isSafeInteger(expires) || expires < 0) return null;
  return { contextRef, authEpoch, authGeneration, expires };
}

/** v2 operator tickets are authoritative files, not caller-supplied bindings. v1 never enters the ledger. */
async function consumeBoundOperatorTicket(store: AuthSafetyStore, contextToken: string, current: AuthContextReference, candidate: unknown, now: () => number) {
  const code = typeof candidate === 'string' && candidate.length <= 128 ? candidate.trim() : '';
  if (!/^[A-Za-z0-9_-]{43}$/.test(code) || Buffer.from(code, 'base64url').length !== 32) ticketRefused();
  const config = readSyncConfig();
  if (config.code && safeEqual(hash(code), hash(config.code))) ticketRefused();
  const directory = parentLoginDirectory();
  let directoryStat: Stats;
  try { directoryStat = await lstat(directory); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') ticketRefused(); throw error; }
  if (!directoryStat.isDirectory() || (directoryStat.mode & 0o777) !== 0o700 || (process.getuid && directoryStat.uid !== process.getuid())) ticketStorageRefused();
  const filename = path.join(directory, `${hash(code)}.json`);
  let handle: FileHandle;
  try { handle = await open(filename, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') ticketRefused();
    // Includes symlinks, permissions and unreadable files: no arbitrary unlink.
    return ticketStorageRefused();
  }
  let evaluated: Stats | undefined, raw: unknown = undefined, malformed = false;
  try {
    const before = await handle.stat(); if (!safeTicketFile(before)) ticketStorageRefused();
    const buffer = Buffer.alloc(2049); let length = 0;
    while (length < buffer.length) { const part = await handle.read(buffer, length, buffer.length - length, length); if (!part.bytesRead) break; length += part.bytesRead; }
    evaluated = await handle.stat();
    if (!sameTicketFile(evaluated, before)) ticketStorageRefused();
    malformed = before.size > 2048 || length > 2048;
    if (!malformed) { try { raw = JSON.parse(buffer.subarray(0, length).toString('utf8')); } catch { malformed = true; } }
  } finally { await handle.close(); }
  if (!evaluated) ticketStorageRefused();
  const ticket = malformed ? null : evaluatedOperatorTicket(raw);
  if (!ticket) {
    await consumeEvaluatedTicket(filename, evaluated, directory, directoryStat); return ticketRefused();
  }
  // A structurally valid artifact from another context is not ours to consume,
  // even if its deadline is expired or too far away: scope precedes deadline.
  same(current, ticket);
  const expiresAtMs = ticket.expires;
  if (expiresAtMs > now() + 15 * 60_000) {
    await consumeEvaluatedTicket(filename, evaluated, directory, directoryStat); return ticketRefused();
  }
  let admission: Awaited<ReturnType<AuthSafetyStore['consumeOperatorTicket']>>;
  try { admission = await store.consumeOperatorTicket(contextToken, current, hash(code), expiresAtMs); }
  catch (error) {
    if (!(error instanceof AuthSafetyError) || error.code !== 'expired') throw error;
    await consumeEvaluatedTicket(filename, evaluated, directory, directoryStat); throw error;
  }
  // Ledger consumption precedes deletion. A restored valid ticket cannot replay.
  await consumeEvaluatedTicket(filename, evaluated, directory, directoryStat);
  return admission;
}

/** Caller supplies the one outer lifecycle lock. This adapter never nests it. */
export function createAuthSafetyHttpAdapter(options: { store: AuthSafetyStore; origin: string; now?: () => number }) {
  const store = options.store, origin = options.origin, clock = options.now ?? Date.now;
  function originCheck(request: Request) {
    if (new URL(request.url).origin !== origin || (request.method !== 'GET' && request.headers.get('origin') !== origin)) denied();
    const site = request.headers.get('sec-fetch-site'); if (site !== null && site !== 'same-origin' && site !== 'none') denied();
  }
  async function admission(request: Request): Promise<{ token: string; state: AuthContextState; reference: AuthContextReference }> {
    originCheck(request); const captured = expected(request), token = readCookie(request, AUTH_CONTEXT_COOKIE); if (!token) denied();
    const state = await store.context(token); same(state, captured); return { token, state, reference: captured };
  }
  async function assertAdmin(request: Request): Promise<AuthContextState> {
    const context = await admission(request), session = readCookie(request, SESSION_COOKIE); if (!session) denied();
    const binding = await store.session(context.token, hash(session)); if (!binding) denied();
    await parentSession(request);
    const identity = await readParentSessionIdentity(request);
    if (!identity || identity.expiresAtMs <= clock()) denied();
    const after = await store.context(context.token); same(after, context.reference); return after;
  }
  async function bindSession(context: Awaited<ReturnType<typeof admission>>, reply: { body: unknown; cookie?: string }, request: Request): Promise<AuthSafetyReply> {
    const token = cookieValue(reply.cookie, SESSION_COOKIE);
    const expires = await authTransaction(data => data.sessions[hash(token)], { write: false });
    if (!Number.isSafeInteger(expires) || expires <= clock()) denied();
    const opened = await store.openAdmin(context.token, context.reference, hash(token), expires);
    const headers = contextHeaders(opened); for (const value of authReplyCookies(reply, request)) headers.append('Set-Cookie', value);
    return { body: reply.body, headers };
  }
  return {
    assertAdmin,
    /** Actual browser cookies plus both registries; a body-supplied hash is never accepted here. */
    async assertAdminIdentity(request: Request) {
      const before = await assertAdmin(request), token = readCookie(request, SESSION_COOKIE), contextToken = readCookie(request, AUTH_CONTEXT_COOKIE);
      if (!token || !contextToken) denied();
      const identity = await readParentSessionIdentity(request), binding = await store.session(contextToken, hash(token));
      if (!identity || !binding) denied();
      same(await store.context(contextToken), before);
      return Object.freeze({ authorityId: identity.authorityId, expiresAtMs: Math.min(identity.expiresAtMs, binding.expiresAtMs, before.expiresAtMs) });
    },
    /** Trusted server grant continuation only; never authenticate a new approval by a browser-supplied hash. */
    async adminIdentityByServerReference(authorityId: string) {
      if (!hex(authorityId)) return null;
      const id = Buffer.from(authorityId, 'hex').toString('base64url'), before = await store.sessionByServerReference(id);
      if (!before) return null;
      const identity = await readParentSessionIdentityByAuthorityId(authorityId), after = await store.sessionByServerReference(id);
      if (!identity || !after) return null; same(before, after);
      return Object.freeze({ authorityId, expiresAtMs: Math.min(identity.expiresAtMs, after.expiresAtMs) });
    },
    /** Trusted family reset orchestration only; not exposed as a browser auth action. */
    resetFamily: () => store.reset(),
    async auth(request: Request, raw: unknown): Promise<AuthSafetyReply> {
      const body = inertBody(raw), action = body.action; originCheck(request);
      if (action === 'context_bootstrap') {
        if (typeof body.bootstrapId !== 'string') invalid();
        const result = await store.bootstrap(body.bootstrapId, readCookie(request, AUTH_CONTEXT_COOKIE) ?? undefined);
        const headers = contextHeaders(result.context);
        if (result.cookieToken) headers.append('Set-Cookie', `${AUTH_CONTEXT_COOKIE}=${result.cookieToken}; Path=/api/agent; HttpOnly; SameSite=Strict; Max-Age=${AUTH_CONTEXT_MAX_MS / 1000}${origin.startsWith('https:') ? '; Secure' : ''}`);
        return { body: { context: result.context }, headers };
      }
      if (action === 'context_resume') {
        const token = readCookie(request, AUTH_CONTEXT_COOKIE); if (!token) denied();
        const context = await store.context(token);
        return { body: { context }, headers: contextHeaders(context) };
      }
      if (action === 'context_repair' || action === 'context_repair_resume') {
        if (typeof body.bootstrapId !== 'string') invalid();
        const old = readCookie(request, SESSION_COOKIE);
        const result = await (action === 'context_repair' ? store.repair(body.bootstrapId, readCookie(request, AUTH_CONTEXT_COOKIE) ?? undefined, old ? hash(old) : undefined)
          : store.resumeRepair(body.bootstrapId, readCookie(request, AUTH_CONTEXT_COOKIE) ?? undefined, old ? hash(old) : undefined));
        // A same-issuance retry with an already installed cookie is observation
        // only, not a second closure or cookie reissue.
        if (!result.cookieToken) return { body: { context: result.context }, headers: contextHeaders(result.context) };
        const contextCookie = `${AUTH_CONTEXT_COOKIE}=${result.cookieToken}; Path=/api/agent; HttpOnly; SameSite=Strict; Max-Age=${AUTH_CONTEXT_MAX_MS / 1000}${origin.startsWith('https:') ? '; Secure' : ''}`;
        const [clear, legacyClear] = clearedParentSessionCookies(origin.startsWith('https:'));
        const olds = readCookieValues(request, SESSION_COOKIE);
        try { if (olds.length > 0) await authTransaction(data => { for (const value of olds) delete data.sessions[hash(value)]; }); }
        catch { throw new AuthSafetyFenceError(result.context, clear, [contextCookie, legacyClear]); }
        const headers = contextHeaders(result.context); headers.append('Set-Cookie', contextCookie); headers.append('Set-Cookie', clear);
        headers.append('Set-Cookie', legacyClear);
        return { body: { context: result.context }, headers };
      }
      if (action === 'context_ack') {
        if (!hex(body.contextRef)) invalid(); const token = readCookie(request, AUTH_CONTEXT_COOKIE); if (!token) denied();
        const result = await store.acknowledge(token, body.contextRef); return { body: { context: result }, headers: contextHeaders(result) };
      }
      const context = await admission(request);
      if (action === 'context_handoff' || action === 'logout') {
        const next = action === 'logout' ? await store.logout(context.token, context.reference) : await store.handoff(context.token, context.reference);
        // Ancien et nouveau chemin du cookie parent : chaque valeur envoyée est une session à fermer.
        const olds = readCookieValues(request, SESSION_COOKIE);
        const [clear, legacyClear] = clearedParentSessionCookies(origin.startsWith('https:'));
        try { if (olds.length > 0) await authTransaction(data => { for (const old of olds) delete data.sessions[hash(old)]; }); }
        catch { throw new AuthSafetyFenceError(next, clear, [legacyClear]); }
        const headers = contextHeaders(next);
        headers.append('Set-Cookie', clear); headers.append('Set-Cookie', legacyClear);
        return { body: { ok: true, context: next }, headers };
      }
      if (action === 'status') {
        const token = readCookie(request, SESSION_COOKIE), binding = token ? await store.session(context.token, hash(token)) : null;
        const status = await accountParentAuthStatus(request);
        const expires = binding && Number.isSafeInteger(status.expires) ? Math.min(binding.expiresAtMs, status.expires) : 0;
        const after = await store.context(context.token); same(after, context.reference);
        return { body: { enrolled: status.enrolled, ...(status.accountEnrollment ? { account_enrollment: true } : {}),
          authenticated: expires > clock(), expires_in_ms: Math.max(0, expires - clock()) }, headers: contextHeaders(after) };
      }
      if (action === 'login_code') {
        const ticket = await consumeBoundOperatorTicket(store, context.token, context.reference, body.code, clock);
        const account = await familyAccount(request);
        if (account?.kind === 'uninvited') throw new AgentError('Votre accès parent n’est plus actif. Demandez une nouvelle invitation.', 403);
        return bindSession(context, await parentSessionFromOperatorAdmission(ticket, account?.accountId,
          account?.kind === 'parent' ? account.grantIds[0] : undefined), request);
      }
      if (action === 'login_options' || action === 'register_options') {
        if (action === 'register_options') {
          const status = await accountParentAuthStatus(request);
          if (status.enrolled || !status.accountEnrollment && await authTransaction(data => data.credentials.length > 0, { write: false }))
            await assertAdmin(request);
        }
        const reply = await authAction(request, body), challenge = cookieValue(reply.cookie, CHALLENGE_COOKIE);
        const expires = await authTransaction(data => data.challenges[hash(challenge)]?.expires, { write: false });
        if (typeof expires !== 'number' || !Number.isSafeInteger(expires)) denied();
        await store.bindChallenge(context.token, context.reference, hash(challenge), action === 'login_options' ? 'login' : 'register', expires);
        const headers = contextHeaders(context.state); headers.append('Set-Cookie', reply.cookie!); return { body: reply.body, headers };
      }
      if (action === 'login_verify' || action === 'register_verify') {
        const challenge = readCookie(request, CHALLENGE_COOKIE); if (!challenge) denied();
        await store.consumeChallenge(context.token, context.reference, hash(challenge), action === 'login_verify' ? 'login' : 'register');
        return bindSession(context, await authAction(request, body), request);
      }
      await assertAdmin(request); const reply = await authAction(request, body);
      const after = await store.context(context.token); same(after, context.reference);
      const headers = contextHeaders(after); for (const value of authReplyCookies(reply, request)) headers.append('Set-Cookie', value);
      return { body: reply.body, headers };
    },
  };
}

type Adapter = ReturnType<typeof createAuthSafetyHttpAdapter>;
export type AuthSafetyHttpAdapter = Adapter;
export interface AuthSafetyServerOwner {
  readonly store: AuthSafetyStore;
  readonly http: Adapter;
  /** These readers/factory belong to the SAME graph as the real store's WeakMaps. */
  readonly readContextEvidence: typeof readParentApprovalContextEvidence;
  readonly takeVerifiedAssertion: typeof takeVerifiedParentAssertion;
  readonly createPasskeyService: () => ReturnType<typeof createAuthSafetyPasskeyService>;
  /** Only genuine errors from the owning graph are recognized; JSON-shaped values are not. */
  readonly errorResponse: (error: unknown) => Response | null;
  /** Startup only; all dependencies are constructed by THIS owner graph. */
  readonly bootstrapClosedDelegation: () => Promise<ClosedDelegationState>;
  /** Observation only. Neither getter initializes or resumes a registry. */
  readonly closedDelegationState: () => ClosedDelegationState;
  readonly closedDelegation: () => ClosedDelegationFacade;
  readonly providerReviewState: () => ServerProviderState;
  readonly providerReview: () => ProviderServerFacade;
  readonly providerSetup: () => ProviderSetupFacade;
  /** Private native purpose only. No HTTP route exposes grant/start. */
  readonly providerPaidIntent: () => ProviderPaidIntentFacade;
  /** Private actual-parent maintenance intention; no public route or budget/config argument. */
  readonly establishProviderReview: (request: Request) => Promise<void>;
  /** Private reset orchestration. Caller already holds the family lifecycle. */
  readonly beginFamilyResetUnderLifecycle: () => Promise<ServerFamilyReset>;
}
export interface ServerFamilyReset {
  persistChildFenceUnderLifecycle(): Promise<void>;
  completeUnderLifecycle(): Promise<void>;
  completeAfterFinalGenerationUnderLifecycle(): Promise<void>;
  fail(): void;
}
interface ServerOwnerSlot {
  readonly signature: string;
  readonly ready: Promise<AuthSafetyServerOwner>;
  readonly close: () => Promise<void>;
  phase: 'opening' | 'ready' | 'closing' | 'failed';
  value: AuthSafetyServerOwner | null;
}
interface ServerOwnerRegistry {
  slot: ServerOwnerSlot | null;
  startup: Promise<ClosedDelegationState> | null;
  startupDecision: ClosedDelegationState | null;
  // Identity only: keeps late failures normalizable even after explicit shutdown.
  readonly errorResponses: WeakMap<object, Response>;
}
declare global {
  var __precepteurAgentAuthSafetyServerV1: ServerOwnerRegistry | undefined;
}
function serverRegistry(): ServerOwnerRegistry {
  return globalThis.__precepteurAgentAuthSafetyServerV1 ??= { slot: null, startup: null, startupDecision: null, errorResponses: new WeakMap() };
}
function ownGraphErrorResponse(error: unknown): Response | null {
  if (error instanceof AuthSafetyFenceError)
    return authSafetyJson({ error: 'cleanup_incomplete', message: error.message }, error.responseHeaders, error.status);
  if (error instanceof AuthSafetyError) {
    const safe = authSafetyError(error), response = authSafetyJson({ error: safe.message, message: safe.message }, new Headers(), safe.status);
    if (error.retryAfterSeconds !== undefined) response.headers.set('Retry-After', String(error.retryAfterSeconds));
    return response;
  }
  if (error instanceof AgentError)
    return authSafetyJson({ error: error.message, message: error.message }, new Headers(), error.status);
  return closedDelegationErrorResponse(error, ownGraphErrorResponse);
}
function rememberServerError(error: unknown): void {
  const response = ownGraphErrorResponse(error);
  if (response && error && typeof error === 'object') serverRegistry().errorResponses.set(error, response);
}
function serverFenced(): never {
  const error = new AuthSafetyError('fenced'); rememberServerError(error); throw error;
}
/** Synchronous error port for catchalls in another bundle. No initialization or duck typing. */
export function authSafetyServerErrorResponse(error: unknown): Response | null {
  const registry = serverRegistry();
  const remembered = error && typeof error === 'object' ? registry.errorResponses.get(error) : undefined;
  if (remembered) return remembered.clone();
  return registry.slot?.value?.errorResponse(error) ?? null;
}
function serverConfiguration() {
  const config = readSyncConfig(), origin = agentOrigin(), directory = path.join(path.resolve(config.dataDir), 'agent', 'auth-safety');
  const signature = createHash('sha256').update(JSON.stringify({ directory, origin, family: hash(config.code ?? '') })).digest('hex');
  return { directory, origin, signature };
}
function createServerOwnerSlot(configuration: ReturnType<typeof serverConfiguration>): ServerOwnerSlot {
  const { directory, origin, signature } = configuration;
  // Captures the REAL scalar/import synchronously before any owner IO. This
  // Promise is awaited before ready publishes an owner to any other bundle.
  const delegationBuilderReady = captureClosedFamilyDelegationBuilder();
  let store: AuthSafetyStore | undefined, closePromise: Promise<void> | null = null;
  let delegation: OwnedClosedDelegation | undefined, delegationOpening: Promise<void> | null = null;
  let delegationState: ClosedDelegationState = Object.freeze({ status: 'not-started' });
  let delegationRevision = 0, resetIdentity: object | null = null;
  function ownerErrorResponse(error: unknown): Response | null {
    return delegation?.providerErrorResponse(error) ?? closedDelegationErrorResponse(error, ownerErrorResponse) ?? ownGraphErrorResponse(error);
  }
  function rememberOwnerError(error: unknown): void {
    const response = ownerErrorResponse(error);
    if (response && error && typeof error === 'object') serverRegistry().errorResponses.set(error, response);
  }
  const setDelegationState = (status: ClosedDelegationState['status']) => {
    if (['unavailable-closed', 'closing-closed', 'closed'].includes(status)) delegation?.closeAdmission();
    delegationState = Object.freeze({ status });
  };
  let slot: ServerOwnerSlot;
  const ready: Promise<AuthSafetyServerOwner> = Promise.resolve().then(async () => {
    try {
      const delegationBuilder = await delegationBuilderReady;
      await mkdir(path.dirname(directory), { recursive: true, mode: 0o700 });
      store = createFileAuthSafetyStore({ directory, origin, namespace: signature, takeVerifiedParentAssertion });
      try { await lstat(directory); await store.resume(); } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; await store.initialize();
      }
      if (serverConfiguration().signature !== signature) serverFenced();
      const ownedStore = Object.freeze(store), adapter = createAuthSafetyHttpAdapter({ store: ownedStore, origin });
      function assertCurrentOwner() {
        if (serverRegistry().slot !== slot || slot.phase !== 'ready' || serverConfiguration().signature !== signature) serverFenced();
      }
      const assertDelegation = () => {
        assertCurrentOwner();
        if (delegationState.status !== 'ready-closed' || !delegation) {
          const error = new AuthSafetyError('storage'); rememberOwnerError(error); throw error;
        }
      };
      // Stable, bounded facade. No raw actor/store/callback crosses bundle boundaries.
      const delegationFacade: ClosedDelegationFacade = Object.freeze({
        async approval(request: Request) {
          let response: Response | undefined;
          try {
            assertDelegation(); const revision = delegationRevision;
            response = await delegation!.facade.approval(request);
            assertDelegation(); if (revision !== delegationRevision) serverFenced();
            delegation!.assertResponseCurrent(response);
            if (response.status >= 500) setDelegationState('unavailable-closed');
            else try { delegation!.facade.context(); }
            catch (error) { setDelegationState('unavailable-closed'); throw error; }
            return response;
          } catch (error) {
            // A genuine internal admission failure closes its bytes. A stale
            // response after a successful newer reset must not close that reset.
            if (delegationState.status === 'ready-closed') {
              try { delegation!.facade.context(); } catch { setDelegationState('unavailable-closed'); }
            }
            const failure = preserveClosedDelegationClosure(response, error); rememberOwnerError(failure); throw failure;
          }
        },
        context() {
          assertDelegation();
          try { return delegation!.facade.context(); }
          catch (error) { setDelegationState('unavailable-closed'); rememberOwnerError(error); throw error; }
        },
      });
      const providerFacade: ProviderServerFacade = Object.freeze({
        async approval(request: Request, raw: unknown) {
          let response: Response | undefined;
          try {
            assertDelegation(); const revision = delegationRevision, facade = delegation!.providerReview();
            response = await facade.approval(request, raw);
            assertDelegation(); if (revision !== delegationRevision) serverFenced();
            delegation!.assertProviderResponseCurrent(response); return response;
          } catch (error) {
            const failure = preserveClosedDelegationClosure(response, error); rememberOwnerError(failure); throw failure;
          }
        },
      });
      const setupFacade: ProviderSetupFacade = Object.freeze({
        view: (request: Request) => setupCall(request),
        establish: (request: Request, viewId: unknown) => setupCall(request, viewId, true),
      });
      async function paidCall<T>(work: (facade: ProviderPaidIntentFacade) => Promise<T>): Promise<T> {
        try {
          assertDelegation(); const revision = delegationRevision, facade = delegation!.providerPaidIntent();
          const result = await work(facade);
          assertDelegation(); if (revision !== delegationRevision || delegation!.providerPaidIntent() !== facade) serverFenced();
          return result;
        } catch (error) { rememberOwnerError(error); throw error; }
      }
      const paidFacade: ProviderPaidIntentFacade = Object.freeze<ProviderPaidIntentFacade>({
        async open(request, selector) {
          let returned: Awaited<ReturnType<ProviderPaidIntentFacade['open']>> | undefined;
          try { return await paidCall(async facade => { returned = await facade.open(request, selector); return returned; }); }
          catch (error) {
            // Only headers returned by the actual same-graph handoff can reach
            // this closure. No caller-provided Response/JSON is recognized.
            const failure = returned ? new FamilyChildHandoffError(error, returned.headers) : error;
            rememberOwnerError(failure); throw failure;
          }
        },
        acknowledge: (request, delivery, declarations) => paidCall(facade => facade.acknowledge(request, delivery, declarations)),
        options: (request, delivery) => paidCall(facade => facade.options(request, delivery)),
        authorize: (request, delivery, challengeId, assertion) => paidCall(facade => facade.authorize(request, delivery, challengeId, assertion)),
        start: (request, grant) => paidCall(facade => facade.start(request, grant)),
        readExecution(raw) { assertDelegation(); return delegation!.providerPaidIntent().readExecution(raw); },
      });
      async function setupCall(request: Request, viewId?: unknown, establish = false): Promise<Response> {
        let response: Response | undefined;
        try {
          assertDelegation(); const revision = delegationRevision, setup = delegation!.providerSetup();
          response = await (establish ? setup.establish(request, viewId) : setup.view(request));
          assertDelegation(); if (revision !== delegationRevision) serverFenced();
          delegation!.assertProviderSetupResponseCurrent(response); return response;
        } catch (error) {
          const failure = preserveClosedDelegationClosure(response, error); rememberOwnerError(failure); throw failure;
        }
      }
      async function bootstrapClosedDelegation(): Promise<ClosedDelegationState> {
        assertCurrentOwner();
        if (!delegationOpening && delegationState.status === 'not-started') {
          delegationOpening = withAgentLifecycle(async () => {
            assertCurrentOwner(); if (delegationState.status !== 'not-started') return;
            try {
              delegation = await delegationBuilder.create({ directory: path.join(path.dirname(directory), 'child-runs'),
                authStore: ownedStore, authHttp: http, assertCurrent: assertCurrentOwner });
              assertCurrentOwner(); setDelegationState('ready-closed');
            } catch (error) { setDelegationState('unavailable-closed'); rememberOwnerError(error); }
          }).catch(error => { setDelegationState('unavailable-closed'); rememberOwnerError(error); });
        }
        await delegationOpening; assertCurrentOwner(); return delegationState;
      }
      async function beginFamilyResetUnderLifecycle(): Promise<ServerFamilyReset> {
        const previous = delegationState.status, service = delegation, identity = Object.freeze({});
        const generation = agentFamilyGeneration(), revision = ++delegationRevision;
        resetIdentity = identity; setDelegationState('resetting-closed');
        let persisted = false, completed = false, failed = false;
        let selectedReset: ClosedDelegationReset | undefined;
        let resetTrust: ReturnType<ClosedDelegationFacade['context']> | null = null;
        function failReset() {
          failed = true;
          if (resetIdentity === identity) { selectedReset?.fail(); setDelegationState('unavailable-closed'); }
        }
        function currentReset(afterFinalGeneration = false) {
          assertCurrentOwner();
          if (failed || completed || resetIdentity !== identity || delegationRevision !== revision
            || agentFamilyGeneration() !== generation + (afterFinalGeneration ? 1 : 0)
            || (afterFinalGeneration && !Number.isSafeInteger(generation + 1)) || delegationState.status !== 'resetting-closed') serverFenced();
        }
        try {
          // Real synchronous detach: no filesystem discovery or reset write has
          // started yet, and no old raw selection/lease remains admitted.
          selectedReset = service?.beginResetUnderLifecycle(); assertCurrentOwner();
        } catch (error) { failReset(); throw error; }
        return Object.freeze({
          async persistChildFenceUnderLifecycle() {
            try { currentReset(); if (persisted) serverFenced();
              // AuthSafety.reset has ALREADY persisted its fence when this port
              // is called. A later P4 preflight failure must not bypass it.
              const installation = await ownedStore.childRunInstallation();
              let present = true;
              try { await lstat(path.join(path.dirname(directory), 'child-runs')); }
              catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; present = false; }
              currentReset();
              if ((installation.established || present) && (!service || !installation.established || !present)) throw new AuthSafetyError('storage');
              if (selectedReset) resetTrust = await selectedReset.persistUnderLifecycle();
              else for (const name of PROVIDER_SERVER_STATE_NAMES) {
                try { await lstat(path.join(path.dirname(directory), name)); throw new AuthSafetyError('storage'); }
                catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
                currentReset();
              }
              currentReset(); persisted = true;
            } catch (error) { failReset(); rememberOwnerError(error); throw error; }
          },
          async completeUnderLifecycle() {
            try {
              currentReset(); if (!persisted) serverFenced();
              if (service) {
                if (!resetTrust || !selectedReset) serverFenced();
                // The owner identity/revision/generation check above and this
                // exact current-trust check are synchronous, after ALL cleanup.
                selectedReset.completeUnderLifecycle(resetTrust);
              }
              completed = true; resetIdentity = null;
              // A prior failure is sticky; a subsequent reset must not repair/reopen it.
              setDelegationState(previous === 'ready-closed' ? 'ready-closed'
                : previous === 'not-started' ? 'not-started' : 'unavailable-closed');
            } catch (error) { failReset(); rememberOwnerError(error); throw error; }
          },
          async completeAfterFinalGenerationUnderLifecycle() {
            try {
              currentReset(true); if (!persisted) serverFenced();
              if (service) {
                if (!resetTrust || !selectedReset) serverFenced();
                await selectedReset.completeAfterFinalGenerationUnderLifecycle(resetTrust);
                currentReset(true);
              }
              completed = true; resetIdentity = null;
              setDelegationState(previous === 'ready-closed' ? 'ready-closed'
                : previous === 'not-started' ? 'not-started' : 'unavailable-closed');
            } catch (error) { failReset(); rememberOwnerError(error); throw error; }
          },
          fail: failReset,
        });
      }
      async function owned<T>(work: () => Promise<T>): Promise<T> {
        try { assertCurrentOwner(); const result = await work(); assertCurrentOwner(); return result; }
        catch (error) { rememberOwnerError(error); throw error; }
      }
      async function ownedAuth(request: Request, raw: unknown): Promise<AuthSafetyReply> {
        let reply: AuthSafetyReply | undefined;
        try { assertCurrentOwner(); reply = await adapter.auth(request, raw); assertCurrentOwner(); return reply; }
        catch (error) {
          // The durable handoff may already have completed before this owner's
          // final guard failed. Retain ONLY its genuine closing headers, never
          // an opening cookie or a successful body from the retired owner.
          const failure = reply ? closingHandoffReply(reply) ?? error : error; rememberOwnerError(failure); throw failure;
        }
      }
      const http: Adapter = Object.freeze({
        assertAdmin: (request: Request) => owned(() => adapter.assertAdmin(request)),
        assertAdminIdentity: (request: Request) => owned(() => adapter.assertAdminIdentity(request)),
        adminIdentityByServerReference: (authorityId: string) => owned(() => adapter.adminIdentityByServerReference(authorityId)),
        resetFamily: () => owned(() => adapter.resetFamily()),
        auth: ownedAuth,
      });
      const value: AuthSafetyServerOwner = Object.freeze({ store: ownedStore, http,
        readContextEvidence: (raw: unknown, now: number) => { assertCurrentOwner(); return readParentApprovalContextEvidence(raw, now); },
        takeVerifiedAssertion: (raw: unknown, now: number) => { assertCurrentOwner(); return takeVerifiedParentAssertion(raw, now); },
        createPasskeyService: () => { assertCurrentOwner(); return createAuthSafetyPasskeyService({ store: ownedStore }); }, errorResponse: ownerErrorResponse,
        bootstrapClosedDelegation,
        closedDelegationState: () => { assertCurrentOwner(); return delegationState; },
        closedDelegation: () => { assertDelegation(); return delegationFacade; },
        providerReviewState: (): ServerProviderState => {
          assertCurrentOwner(); if (delegation) return delegation.providerState();
          return delegationBuilder.providerState();
        },
        providerReview: () => { assertDelegation(); delegation!.providerReview(); return providerFacade; },
        providerSetup: () => { assertDelegation(); delegation!.providerSetup(); return setupFacade; },
        providerPaidIntent: () => { assertDelegation(); delegation!.providerPaidIntent(); return paidFacade; },
        establishProviderReview: (request: Request) => owned(() => {
          assertDelegation(); return delegation!.establishProviderReview(request);
        }),
        beginFamilyResetUnderLifecycle,
      });
      slot.value = value; if (slot.phase !== 'closing') slot.phase = 'ready'; return value;
    } catch (error) {
      if (slot.phase !== 'closing') slot.phase = 'failed';
      rememberOwnerError(error); await store?.close(); throw error;
    }
  });
  slot = { signature, ready, phase: 'opening', value: null,
    close() {
      if (closePromise) return closePromise;
      slot.phase = 'closing';
      delegation?.closeAdmission(); delegationRevision++;
      closePromise = (async () => {
        // Failed initialization is still sticky until THIS explicit shutdown.
        await ready.catch(() => undefined); await delegationOpening; setDelegationState('closing-closed'); delegationRevision++;
        let failed = false, primary: unknown;
        try { await delegation?.close(); } catch (error) { failed = true; primary = error; }
        try { await store?.close(); } catch (error) { if (!failed) { failed = true; primary = error; } }
        setDelegationState('closed'); if (failed) throw primary;
        const registry = serverRegistry();
        if (registry.slot === slot) { registry.slot = null; registry.startup = null; registry.startupDecision = null; }
      })().catch(error => { slot.phase = 'failed'; rememberOwnerError(error); throw error; });
      return closePromise;
    },
  };
  return slot;
}
/** Mandatory initialization; one complete owner across bundles, never one copy per import. */
export async function serverAuthSafetyInstance(): Promise<AuthSafetyServerOwner> {
  const configuration = serverConfiguration(), registry = serverRegistry();
  let slot = registry.slot;
  if (!slot) { slot = createServerOwnerSlot(configuration); registry.slot = slot; }
  if (slot.signature !== configuration.signature || slot.phase === 'closing') return serverFenced();
  const value = await slot.ready;
  if (registry.slot !== slot || slot.phase !== 'ready' || serverConfiguration().signature !== slot.signature) return serverFenced();
  return value;
}
export async function serverAuthSafety(): Promise<Adapter> { return (await serverAuthSafetyInstance()).http; }
/**
 * Private shutdown/test port only. Captures one owner before waiting; never
 * retires a replacement and never runs automatically in response to a request.
 * Supplying an owner additionally prevents a stale caller from closing a newer one.
 */
export async function closeServerAuthSafety(expectedOwner?: AuthSafetyServerOwner): Promise<void> {
  const slot = serverRegistry().slot;
  if (!slot) { if (expectedOwner) return serverFenced(); serverRegistry().startup = null; serverRegistry().startupDecision = null; return; }
  if (expectedOwner && slot.value !== expectedOwner) return serverFenced();
  await slot.close();
}

/** Actual Node startup entry. An optional P4 failure cannot prevent the local ateliers from loading. */
export async function bootstrapServerClosedDelegation(): Promise<ClosedDelegationState> {
  const registry = serverRegistry();
  if (!registry.startup) registry.startup = Promise.resolve().then(async () => {
    const config = readSyncConfig();
    if (!config.enabled || !process.env.PRECEPTEUR_AGENT_ORIGIN) return Object.freeze({ status: 'not-configured' as const });
    try { return await (await serverAuthSafetyInstance()).bootstrapClosedDelegation(); }
    catch (error) { rememberServerError(error); return Object.freeze({ status: 'unavailable-closed' as const }); }
  });
  const startup = registry.startup, decision = await startup;
  if (registry.startup !== startup) return Object.freeze({ status: 'unavailable-closed' });
  registry.startupDecision = decision;
  try { return registry.slot?.value?.closedDelegationState() ?? decision; }
  catch { return Object.freeze({ status: 'unavailable-closed' }); }
}

/** Observe only; never starts AuthSafety or P4 in a request. */
export function serverClosedDelegationState(): ClosedDelegationState {
  const slot = serverRegistry().slot;
  if (!slot) return serverRegistry().startupDecision ?? Object.freeze({ status: 'not-started' });
  try { return slot.value?.closedDelegationState() ?? Object.freeze({ status: 'unavailable-closed' }); }
  catch { return Object.freeze({ status: 'unavailable-closed' }); }
}

/** Observe only. In particular, budget0 never imports/probes the provider subsystem. */
export function serverProviderReviewState(): ServerProviderState {
  const registry = serverRegistry(), gate = serverProviderBudget();
  if (!registry.slot) return Object.freeze({ status: gate.kind === 'disabled' ? 'disabled'
    : gate.kind === 'invalid' ? 'unavailable-closed' : registry.startupDecision?.status === 'not-configured' ? 'not-configured' : 'not-started' });
  try { return registry.slot.value?.providerReviewState() ?? Object.freeze({ status: 'not-started' }); }
  catch { return Object.freeze({ status: 'unavailable-closed' }); }
}

/** Private family reset entry. Existing state is never adopted/recreated here. Caller owns lifecycle. */
export async function beginServerFamilyResetUnderLifecycle(): Promise<ServerFamilyReset> {
  // Close an existing owner's admission BEFORE ANY fallible disk discovery.
  // Its later persist port runs only after the durable AuthSafety fence.
  const existing = serverRegistry().slot;
  if (existing?.value) return existing.value.beginFamilyResetUnderLifecycle();
  if (existing) return (await existing.ready).beginFamilyResetUnderLifecycle();
  const config = readSyncConfig(), agent = path.join(path.resolve(config.dataDir), 'agent');
  async function present(name: string) {
    try { await lstat(path.join(agent, name)); return true; }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; return false; }
  }
  const authPresent = await present('auth-safety');
  if (!authPresent && !serverRegistry().slot) {
    // No AuthSafety state exists to fence. Never manufacture an identity to
    // adopt an orphan child registry. With real auth state, ALL P4 preflight IO
    // is deferred until after that state's durable reset fence.
    if (await present('child-runs')) throw new AuthSafetyError('storage');
    for (const name of PROVIDER_SERVER_STATE_NAMES) if (await present(name)) throw new AuthSafetyError('storage');
    return Object.freeze({ persistChildFenceUnderLifecycle: async () => undefined,
      completeUnderLifecycle: async () => undefined, completeAfterFinalGenerationUnderLifecycle: async () => undefined, fail: () => undefined });
  }
  return (await serverAuthSafetyInstance()).beginFamilyResetUnderLifecycle();
}

/** Call under the existing outer family lifecycle guard, before any family content/key reuse. */
export async function resetExistingServerAuthSafety(): Promise<void> {
  const existing = serverRegistry().slot;
  if (existing) { await (await existing.ready).http.resetFamily(); return; }
  const directory = path.join(path.resolve(readSyncConfig().dataDir), 'agent', 'auth-safety');
  try { await lstat(directory); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return; throw error; }
  await (await serverAuthSafety()).resetFamily();
}
