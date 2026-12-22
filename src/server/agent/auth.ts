/** Single-household passkeys and OAuth grants. Secrets are random; only hashes are persisted. */
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
  type RegistrationResponseJSON,
  type AuthenticationResponseJSON,
} from "@simplewebauthn/server";
import { writeFileAtomically } from "@/server/sync/atomic";
import { readSyncConfig } from "@/server/sync/config";
import { checkFamilyCode, readCookie, readCookieValues, safeEqual } from "@/server/sync/pairing";
import { AgentError, hash, secret, DAY, isStorageRecord } from "./storage";
import { agentOrigin, configuredMcpOrigin } from "./service";
import { PARENT_SESSION_MAX_MS } from "@/shared/agent/auth-session";
import { consumeParentLoginCode } from "./parent-login";
import { takeOperatorTicketAdmission, type OperatorTicketAdmission } from "./auth-safety";
import { OAuthDiagnosticError } from './oauth-diagnostics';
import { verifyClaudeIdentity } from './claude-client';
import { CLAUDE_PUBLIC_CLIENT_ID, CLAUDE_PUBLIC_CALLBACK } from '@/shared/agent/claude-connection';
import { activeFamilyParent, familyAccount, type FamilyAccount } from '@/server/famille/sharing';

const SESSION_COOKIE = "precepteur_agent_parent";
/**
 * La confirmation parent (clé d’accès ou code de connexion parent, huit heures) vaut pour tout `/api` : les routes de
 * synchronisation (`/api/sync`, `/api/ingest`) en tirent les droits parent d’un appareil partagé, qui n’a plus de rôle.
 * Avant les appareils partagés, ce cookie n’allait qu’à `/api/agent`. L’ancien est effacé à chaque nouvelle confirmation
 * et à chaque fermeture : le navigateur envoie d’abord le cookie au chemin le plus long, un ancien jeton passerait avant.
 */
export const PARENT_SESSION_COOKIE_PATH = "/api";
const LEGACY_PARENT_SESSION_COOKIE_PATH = "/api/agent";
const CHALLENGE_COOKIE = "precepteur_agent_challenge";
export const SCOPE = "family:read drafts:write";
const MAX_CONSUMED_REFRESHES_PER_CLIENT = 5000;
// Claude Desktop peut demander de vérifier le compte dans le navigateur, puis d’ouvrir l’application.
const CLAUDE_DESKTOP_CODE_TTL_MS = 3 * 60_000;
const CALLBACKS = [
  "https://claude.ai/api/mcp/auth_callback",
  "https://claude.com/api/mcp/auth_callback",
];
type Credential = { id: string; publicKey: string; counter: number; accountId?: string };
type RegistrationAuthorization =
  { kind: "bootstrap" } | { kind: "parent_session"; sessionHash: string }
  | { kind: 'family_account'; accountId: string; familyGrantId: string };
type Challenge = { challenge: string; expires: number; accountId?: string; familyGrantId?: string } & (
  | { kind: "login" }
  | { kind: "register"; authorization: RegistrationAuthorization }
);
type AuthData = {
  version: 1;
  credentials: Credential[];
  challenges: Record<string, Challenge>;
  sessions: Record<string, number>;
  sessionAccounts?: Record<string, string>;
  sessionGrants?: Record<string, string>;
  clients: Array<{
    id: string;
    secretHash: string;
    authentication?: "none";
    label: string;
    redirect: string;
    accountId?: string;
  }>;
  codes: Record<
    string,
    {
      client: string;
      redirect: string;
      challenge: string;
      expires: number;
      scope: string;
      resource: string;
      accountId?: string;
      familyGrantId?: string;
    }
  >;
  tokens: Record<
    string,
    {
      client: string;
      expires: number;
      refreshHash: string;
      refreshExpires: number;
      scope: string;
      // A reduced access token does not narrow the consent carried by its rotating refresh.
      refreshScope?: string;
      resource: string;
      family?: string;
      accountId?: string;
      familyGrantId?: string;
      // Kept on the active chain so a redeemed authorization code cannot be replayed silently.
      authorizationCode?: { hash: string; redirect: string; challenge: string };
    }
  >;
  consumedRefreshes: Record<
    string,
    {
      client: string;
      family: string;
      resource: string;
      expires: number;
      accountId?: string;
    }
  >;
};
declare global {
  var __precepteurAgentAuthQueue: Map<string, Promise<unknown>> | undefined;
}
export async function authTransaction<T>(
  run: (data: AuthData) => Promise<T> | T,
  options: { write?: boolean } = {},
): Promise<T> {
  const c = readSyncConfig();
  if (!c.enabled || !c.code)
    throw new AgentError("Le partage entre les appareils de la famille n’est pas activé. Demandez à la personne qui a installé Précepteur de l’activer.", 503);
  const file = path.join(c.dataDir, "agent", `auth-${hash(c.code)}.json`);
  const queues = (globalThis.__precepteurAgentAuthQueue ??= new Map());
  const task = (queues.get(file) ?? Promise.resolve()).then(async () => {
    let data: AuthData;
    try {
      data = JSON.parse(await readFile(file, "utf8"));
      if (
        data.version !== 1 ||
        !Array.isArray(data.credentials) ||
        !Array.isArray(data.clients) ||
        !isStorageRecord(data.tokens) ||
        !isStorageRecord(data.challenges) ||
        !isStorageRecord(data.codes) ||
        !isStorageRecord(data.sessions) ||
        (data.sessionAccounts !== undefined && !isStorageRecord(data.sessionAccounts)) ||
        (data.sessionGrants !== undefined && !isStorageRecord(data.sessionGrants)) ||
        (Object.hasOwn(data, "consumedRefreshes") &&
          !isStorageRecord(data.consumedRefreshes))
      )
        throw new Error("Invalid auth data");
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT")
        throw new AgentError("Précepteur n’arrive pas à lire les accès parent enregistrés. Réessayez dans un instant. Si cela continue, prévenez la personne qui a installé Précepteur.", 503);
      data = {
        version: 1,
        credentials: [],
        challenges: {},
        sessions: {},
        clients: [],
        codes: {},
        tokens: {},
        consumedRefreshes: {},
      };
    }
    const now = Date.now();
    data.challenges = Object.fromEntries(
      Object.entries(data.challenges).filter(([, v]) => v.expires > now),
    );
    data.sessions = Object.fromEntries(
      Object.entries(data.sessions).filter(([, v]) => v > now),
    );
    data.sessionAccounts = Object.fromEntries(Object.entries(data.sessionAccounts ?? {}).filter(([key]) => key in data.sessions));
    data.sessionGrants = Object.fromEntries(Object.entries(data.sessionGrants ?? {}).filter(([key]) => key in data.sessions));
    data.codes = Object.fromEntries(
      Object.entries(data.codes).filter(([, v]) => v.expires > now),
    );
    data.tokens = Object.fromEntries(
      Object.entries(data.tokens).filter(([, v]) => v.refreshExpires > now),
    );
    // Optional in older files and ignored by releases that only know active tokens.
    data.consumedRefreshes = Object.fromEntries(
      Object.entries(data.consumedRefreshes ?? {}).filter(
        ([, v]) =>
          v.expires > now && data.clients.some((c) => c.id === v.client),
      ),
    );
    const result = await run(data);
    if (options.write !== false)
      await writeFileAtomically(file, JSON.stringify(data));
    return result;
  });
  const tail = task.catch(() => undefined);
  queues.set(file, tail);
  void tail.finally(() => {
    if (queues.get(file) === tail) queues.delete(file);
  });
  return task;
}
function cookie(name: string, value: string, path: string, maxAge: number, secure = agentOrigin().startsWith("https:")) {
  return `${name}=${value}; Path=${path}; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
}
/** Effacement de la confirmation parent : le cookie actuel d’abord, puis l’ancien (`/api/agent`). */
export function clearedParentSessionCookies(secure = agentOrigin().startsWith("https:")): [string, string] {
  return [cookie(SESSION_COOKIE, "", PARENT_SESSION_COOKIE_PATH, 0, secure), cookie(SESSION_COOKIE, "", LEGACY_PARENT_SESSION_COOKIE_PATH, 0, secure)];
}
/**
 * En-têtes `Set-Cookie` d’une réponse d’`authAction`. Une fermeture efface aussi l’ancien cookie `/api/agent` ; une
 * nouvelle confirmation l’efface quand ce navigateur a encore envoyé un cookie parent (sinon il n’y a rien à effacer) :
 * un ancien jeton, révoqué entre-temps, passerait avant la nouvelle confirmation sur les routes de l’assistant.
 * L’effacement passe en premier : un client qui ne tient pas compte des chemins garde ainsi la nouvelle valeur.
 */
export function authReplyCookies(reply: { cookie?: string }, request: Request): string[] {
  if (!reply.cookie) return [];
  if (!reply.cookie.startsWith(`${SESSION_COOKIE}=`)) return [reply.cookie];
  const closing = reply.cookie.startsWith(`${SESSION_COOKIE}=;`);
  if (!closing && readCookie(request, SESSION_COOKIE) === null) return [reply.cookie];
  return [cookie(SESSION_COOKIE, "", LEGACY_PARENT_SESSION_COOKIE_PATH, 0), reply.cookie];
}
export async function parentSession(request: Request) {
  const account = await familyAccount(request);
  if (/^[0-9a-f]{64}$/i.test(process.env.PRECEPTEUR_PORTE_ASSERTION_KEY ?? '') && !account)
    throw new AgentError('Reconnectez-vous au site Précepteur avec votre compte, puis relancez votre demande.', 401);
  if (account?.kind === 'uninvited')
    throw new AgentError('Votre accès parent a été retiré. Demandez une nouvelle invitation.', 403);
  const token = readCookie(request, SESSION_COOKIE);
  const valid =
    !!token &&
    (await authTransaction((d) => (d.sessions[hash(token)] ?? 0) > Date.now() && sessionBelongsTo(d, hash(token), account), {
      write: false,
    }));
  if (!valid)
    throw new AgentError(
      "Ouvrez votre accès parent avec une clé d’accès ou un code de connexion parent.",
      401,
    );
}

function sessionBelongsTo(data: AuthData, key: string, account: FamilyAccount | null): boolean {
  const owner = data.sessionAccounts?.[key];
  const grant = data.sessionGrants?.[key];
  return owner ? owner === account?.accountId && (account.kind === 'parent' ? !!grant && account.grantIds.includes(grant) : grant === undefined)
    : account?.kind !== 'parent';
}

/** A legacy family credential belongs to the responsible parent, never to an invitee. */
export function parentCredentials(data: AuthData, account: FamilyAccount | null): Credential[] {
  return data.credentials.filter(credential => credential.accountId
    ? credential.accountId === account?.accountId
    : account?.kind !== 'parent' && account?.kind !== 'uninvited');
}

export async function accountParentAuthStatus(request: Request, persistMigration = false) {
  const account = await familyAccount(request), token = readCookie(request, SESSION_COOKIE);
  return authTransaction(data => ({ enrolled: parentCredentials(data, account).length > 0,
    accountEnrollment: account?.kind === 'parent',
    expires: token && sessionBelongsTo(data, hash(token), account) && account?.kind !== 'uninvited'
      ? data.sessions[hash(token)] ?? 0 : 0 }), { write: persistMigration });
}

/** Called under the family lifecycle after a grant has been withdrawn. */
export async function revokeParentAccountAuthority(accountId: string, grantId: string) {
  const { familyAccountById } = await import('@/server/famille/sharing');
  const current = await familyAccountById(accountId);
  await authTransaction(data => {
    for (const [key, owner] of Object.entries(data.sessionAccounts ?? {})) {
      if (owner === accountId && (data.sessionGrants?.[key] === grantId || current?.kind !== 'parent')) {
        delete data.sessions[key]; delete data.sessionAccounts![key]; delete data.sessionGrants?.[key];
      }
    }
    data.tokens = Object.fromEntries(Object.entries(data.tokens).filter(([, token]) =>
      token.accountId !== accountId || token.familyGrantId !== grantId));
    data.codes = Object.fromEntries(Object.entries(data.codes).filter(([, code]) =>
      code.accountId !== accountId || code.familyGrantId !== grantId));
    if (current?.kind !== 'parent' && current?.kind !== 'responsible')
      data.credentials = data.credentials.filter(credential => credential.accountId !== accountId);
  });
}

/** Server identity only; never serialize the session cookie or accept a browser-declared role. */
export interface ParentSessionIdentity {
  readonly authorityId: string;
  readonly expiresAtMs: number;
}

/**
 * Trusted server-grant reference, represented as hex SHA256. Existing session
 * keys stay base64url: this is a lossless representation change, not a new token.
 * Internal readers must obtain this reference from server state, never child JSON.
 */
export async function readParentSessionIdentityByAuthorityId(
  authorityId: string,
): Promise<ParentSessionIdentity | null> {
  if (typeof authorityId !== "string" || !/^[a-f0-9]{64}$/.test(authorityId)) return null;
  const sessionHash = Buffer.from(authorityId, "hex").toString("base64url");
  return authTransaction(async (data) => {
    const expiresAtMs = data.sessions[sessionHash];
    if (!Number.isSafeInteger(expiresAtMs) || expiresAtMs <= Date.now()) return null;
    const accountId = data.sessionAccounts?.[sessionHash];
    if (accountId && !await activeFamilyParent(accountId, data.sessionGrants?.[sessionHash])) return null;
    return Object.freeze({ authorityId, expiresAtMs });
  }, { write: false });
}

/** Exact current server session referenced by this request's HttpOnly cookie. */
export async function readParentSessionIdentity(request: Request): Promise<ParentSessionIdentity | null> {
  const token = readCookie(request, SESSION_COOKIE);
  if (!token) return null;
  const account = await familyAccount(request);
  if (account?.kind === 'uninvited' || !await authTransaction(data => sessionBelongsTo(data, hash(token), account), { write: false }))
    return null;
  const authorityId = Buffer.from(hash(token), "base64url").toString("hex");
  return readParentSessionIdentityByAuthorityId(authorityId);
}
/** WebAuthn rejects untrusted ceremony data by throwing; these are refusals, not an outage. */
async function verifyPasskey<T>(verify: () => Promise<T>): Promise<T> {
  try {
    return await verify();
  } catch {
    throw new AgentError(
      "Votre clé d’accès n’a pas été reconnue. Recommencez la vérification.",
      403,
    );
  }
}
function createParentSession(data: AuthData, accountId?: string, familyGrantId?: string) {
  const token = secret();
  data.sessions[hash(token)] = Date.now() + PARENT_SESSION_MAX_MS;
  if (accountId) (data.sessionAccounts ??= {})[hash(token)] = accountId;
  if (familyGrantId) (data.sessionGrants ??= {})[hash(token)] = familyGrantId;
  return {
    body: { authenticated: true, expires_in_ms: PARENT_SESSION_MAX_MS },
    cookie: cookie(SESSION_COOKIE, token, PARENT_SESSION_COOKIE_PATH, PARENT_SESSION_MAX_MS / 1000),
  };
}
/** Internal port: only a consumed, durable contextual v2 operator ticket can enter. */
export async function parentSessionFromOperatorAdmission(admission: OperatorTicketAdmission, accountId?: string, familyGrantId?: string) {
  const accepted = takeOperatorTicketAdmission(admission, Date.now());
  return authTransaction((data) => {
    if (accepted.expiresAtMs <= Date.now())
      throw new AgentError("Ce code de connexion parent a expiré. Demandez-en un nouveau.", 403);
    return createParentSession(data, accountId, familyGrantId);
  });
}
export async function authAction(
  request: Request,
  body: Record<string, unknown>,
): Promise<{ body: unknown; cookie?: string }> {
  const origin = agentOrigin();
  const rpID = new URL(origin).hostname;
  const account = await familyAccount(request);
  const familyGrantId = account?.kind === 'parent' ? account.grantIds[0] : undefined;
  if (body.action === "status")
    return {
      body: await accountParentAuthStatus(request, true).then(s => ({ enrolled: s.enrolled,
        ...(s.accountEnrollment ? { account_enrollment: true } : {}), authenticated: s.expires > Date.now(), expires_in_ms: Math.max(0, s.expires - Date.now()) })),
    };
  if (body.action === "login_code") {
    const expires = await consumeParentLoginCode(body.code);
    return authTransaction((data) => {
      // Claiming or waiting for the identity file must not extend the ticket's deadline.
      if (expires <= Date.now())
        throw new AgentError("Ce code de connexion parent a expiré. Demandez-en un nouveau.", 403);
      return createParentSession(data);
    });
  }
  if (body.action === "register_options") {
    const invited = account?.kind === 'parent';
    const check = invited ? 'ok' : checkFamilyCode(request, body.family_code, readSyncConfig());
    if (check !== "ok")
      throw new AgentError(
        check === "too-many"
          ? "Trop de codes incorrects. Attendez dix minutes, puis réessayez."
          : "Ce code famille est incorrect. Vérifiez-le, puis réessayez.",
        check === "too-many" ? 429 : 403,
      );
    return authTransaction(async (d) => {
      let authorization: RegistrationAuthorization = invited ? { kind: 'family_account', accountId: account.accountId, familyGrantId: account.grantIds[0] } : { kind: "bootstrap" };
      if (d.credentials.length && (!invited || parentCredentials(d, account).length > 0)) {
        const token = readCookie(request, SESSION_COOKIE);
        if (!token || !(d.sessions[hash(token)] > Date.now()) || !sessionBelongsTo(d, hash(token), account))
          throw new AgentError(
            "Une clé d’accès parent existe déjà. Confirmez votre identité avec elle avant d’en ajouter une autre.",
            401,
          );
        authorization = { kind: "parent_session", sessionHash: hash(token) };
      }
      if (parentCredentials(d, account).length >= 5) throw new AgentError("Vous avez déjà cinq clés d’accès, le maximum pour un compte.");
      if (d.credentials.length >= 100) throw new AgentError('La famille a déjà cent clés d’accès, le maximum. Aucune clé n’a été ajoutée.');
      if (Object.keys(d.challenges).length >= 100)
        throw new AgentError("Trop de demandes de connexion. Attendez cinq minutes, puis réessayez.", 429);
      const options = await generateRegistrationOptions({
        rpName: "Précepteur parent",
        rpID,
        userName: account && 'name' in account ? account.name : "Parent",
        userID: new Uint8Array(
          Buffer.from(hash(`${readSyncConfig().code ?? 'family'}${account ? `:${account.accountId}` : ''}`)),
        ),
        attestationType: "none",
        excludeCredentials: parentCredentials(d, account).map((c) => ({ id: c.id })),
        authenticatorSelection: {
          residentKey: "required",
          userVerification: "required",
        },
      });
      const challengeId = secret();
      d.challenges[hash(challengeId)] = {
        challenge: options.challenge,
        kind: "register",
        ...(account ? { accountId: account.accountId, familyGrantId } : {}),
        authorization,
        expires: Date.now() + 300000,
      };
      return {
        body: options,
        cookie: cookie(CHALLENGE_COOKIE, challengeId, "/api/agent/auth", 300),
      };
    });
  }
  if (body.action === "login_options")
    return authTransaction(async (d) => {
      const credentials = parentCredentials(d, account);
      if (!credentials.length)
        throw new AgentError("Créez d’abord votre clé d’accès.");
      if (Object.keys(d.challenges).length >= 100)
        throw new AgentError("Trop de demandes de connexion. Attendez cinq minutes, puis réessayez.", 429);
      const options = await generateAuthenticationOptions({
        rpID,
        userVerification: "required",
        allowCredentials: credentials.map((c) => ({ id: c.id })),
      });
      const challengeId = secret();
      d.challenges[hash(challengeId)] = {
        challenge: options.challenge,
        kind: "login",
        ...(account ? { accountId: account.accountId, familyGrantId } : {}),
        expires: Date.now() + 300000,
      };
      return {
        body: options,
        cookie: cookie(CHALLENGE_COOKIE, challengeId, "/api/agent/auth", 300),
      };
    });
  if (body.action === "register_verify" || body.action === "login_verify") {
    // Consume even when verification fails: never replay a challenge.
    const challengeId = readCookie(request, CHALLENGE_COOKIE);
    const challenge = await authTransaction((d) => {
      const c = d.challenges[hash(challengeId ?? "")];
      delete d.challenges[hash(challengeId ?? "")];
      return c;
    });
    if (
      !challenge ||
      challenge.expires < Date.now() ||
      challenge.kind !==
        (body.action === "register_verify" ? "register" : "login")
    )
      throw new AgentError("Demande de connexion expirée. Recommencez.");
    if (challenge.accountId !== account?.accountId || challenge.familyGrantId !== familyGrantId)
      throw new AgentError('Cette confirmation appartient à un autre compte. Vérifiez le compte ouvert sur ce site, puis recommencez.', 403);
    return authTransaction(async (d) => {
      if (body.action === "register_verify") {
        if (challenge.kind !== "register")
          throw new AgentError("Demande de connexion expirée. Recommencez.");
        const authorization = challenge.authorization;
        const checkAuthorization = async () => {
          // Older pending challenges lack this binding and must be restarted.
          if (!authorization)
            throw new AgentError("Demande de connexion expirée. Recommencez.");
          if (authorization.kind === 'family_account') {
            const current = await familyAccount(request);
            if (current?.kind !== 'parent' || current.accountId !== authorization.accountId || !current.grantIds.includes(authorization.familyGrantId)
              || parentCredentials(d, current).length > 0)
              throw new AgentError('Votre invitation parent n’est plus active. Aucune clé n’a été ajoutée.', 403);
          } else if (authorization.kind === "bootstrap") {
            if (d.credentials.length)
              throw new AgentError(
                "Une clé d’accès parent existe déjà. Confirmez votre identité avec elle avant d’en ajouter une autre.",
                401,
              );
          } else {
            const token = readCookie(request, SESSION_COOKIE);
            if (
              authorization.kind !== "parent_session" ||
              !d.credentials.length ||
              !token ||
              hash(token) !== authorization.sessionHash ||
              !sessionBelongsTo(d, authorization.sessionHash, account) ||
              !(d.sessions[authorization.sessionHash] > Date.now())
            )
              throw new AgentError(
                "Confirmez à nouveau votre identité avant d’ajouter cette clé.",
                401,
              );
          }
        };
        await checkAuthorization();
        const v = await verifyPasskey(() =>
          verifyRegistrationResponse({
            response: body.response as RegistrationResponseJSON,
            expectedChallenge: challenge.challenge,
            expectedOrigin: origin,
            expectedRPID: rpID,
            requireUserVerification: true,
          }),
        );
        if (!v.verified || !v.registrationInfo)
          throw new AgentError("Votre clé d’accès n’a pas pu être vérifiée. Recommencez.", 403);
        const c = v.registrationInfo.credential;
        if (d.credentials.some((x) => x.id === c.id))
          throw new AgentError("Cette clé d’accès est déjà enregistrée. Vous pouvez vous connecter avec elle.");
        if (parentCredentials(d, account).length >= 5)
          throw new AgentError("Vous avez déjà cinq clés d’accès, le maximum pour un compte.");
        if (d.credentials.length >= 100) throw new AgentError('La famille a déjà cent clés d’accès, le maximum. Aucune clé n’a été ajoutée.');
        await checkAuthorization();
        d.credentials.push({
          id: c.id,
          publicKey: Buffer.from(c.publicKey).toString("base64url"),
          counter: c.counter,
          ...(account ? { accountId: account.accountId } : {}),
        });
        // Only one initial enrolment can win, including concurrent verifications.
        if (authorization.kind === "bootstrap")
          d.challenges = Object.fromEntries(
            Object.entries(d.challenges).filter(
              ([, c]) => c.kind !== "register",
            ),
          );
      } else {
        const response = body.response as AuthenticationResponseJSON;
        if (challenge.kind !== 'login' || challenge.accountId !== account?.accountId)
          throw new AgentError('Cette confirmation appartient à un autre compte. Vérifiez le compte ouvert sur ce site, puis recommencez.', 403);
        const c = parentCredentials(d, account).find((c) => c.id === response?.id);
        if (!c) throw new AgentError("Cette clé d’accès n’est pas enregistrée pour votre compte Précepteur. Choisissez-en une autre.", 403);
        const v = await verifyPasskey(() =>
          verifyAuthenticationResponse({
            response,
            expectedChallenge: challenge.challenge,
            expectedOrigin: origin,
            expectedRPID: rpID,
            requireUserVerification: true,
            credential: {
              id: c.id,
              publicKey: new Uint8Array(Buffer.from(c.publicKey, "base64url")),
              counter: c.counter,
            },
          }),
        );
        if (!v.verified) throw new AgentError("Votre clé d’accès n’a pas pu être vérifiée. Recommencez.", 403);
        c.counter = v.authenticationInfo.newCounter;
      }
      if (account && !await activeFamilyParent(account.accountId, familyGrantId))
        throw new AgentError('Votre accès parent n’est plus actif. Demandez une nouvelle invitation.', 403);
      return createParentSession(d, account?.accountId, familyGrantId);
    });
  }
  if (body.action === "logout") {
    // Ancien et nouveau chemin du cookie : chaque valeur envoyée est une session à fermer.
    await authTransaction((d) => {
      for (const token of readCookieValues(request, SESSION_COOKIE)) delete d.sessions[hash(token)];
    });
    return {
      body: { ok: true },
      cookie: cookie(SESSION_COOKIE, "", PARENT_SESSION_COOKIE_PATH, 0),
    };
  }
  await parentSession(request);
  const own = (record: { accountId?: string }) => record.accountId
    ? record.accountId === account?.accountId : account?.kind !== 'parent';
  if (body.action === "clients")
    return {
      body: await authTransaction((d) => {
        const resource = `${agentOrigin()}/mcp`;
        const activeGrant = (record: { accountId?: string; familyGrantId?: string; resource: string }) =>
          own(record) && record.resource === resource && (account?.kind === 'parent'
            ? !!record.familyGrantId && account.grantIds.includes(record.familyGrantId) : !record.familyGrantId);
        // authTransaction prunes expired grants and pending codes before this read.
        const tokens = Object.values(d.tokens).filter(activeGrant);
        const codes = Object.values(d.codes).filter(activeGrant);
        const clients = d.clients.flatMap(c => {
          const grants = tokens.filter(t => t.client === c.id);
          if (c.authentication === 'none' ? !grants.length && !codes.some(t => t.client === c.id) : !own(c)) return [];
          const consentScopes = grants.map(token => (token.refreshScope ?? token.scope).split(" "));
          const canPlan = consentScopes.some(scope => scope.includes("family:read"));
          const canPrepare = consentScopes.some(scope => scope.includes("family:read") && scope.includes("drafts:write"));
          return [{ id: c.id, label: c.label, connected: grants.length > 0, can_plan: canPlan, can_prepare: canPrepare }];
        });
        return { clients, callbacks: CALLBACKS };
      }, { write: false }),
    };
  if (body.action === "create_client")
    return authTransaction((d) => {
      if (d.clients.filter(client => client.authentication !== "none" && own(client)).length >= 5)
        throw new AgentError(
          "Vous avez déjà cinq connexions à Claude, le maximum. Retirez-en une avant d’en ajouter une nouvelle.",
        );
      const clientId = `precepteur-${secret()}`;
      const clientSecret = secret();
      const redirect = String(body.redirect ?? CALLBACKS[0]);
      if (!CALLBACKS.includes(redirect))
        throw new AgentError("Adresse de retour non autorisée.");
      const label =
        String(body.label ?? "Claude")
          .trim()
          .slice(0, 60) || "Claude";
      d.clients.push({
        id: clientId,
        secretHash: hash(clientSecret),
        label,
        redirect,
        ...(account ? { accountId: account.accountId } : {}),
      });
      return {
        body: {
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirect,
          mcp_url: `${origin}/mcp`,
        },
      };
    });
  if (body.action === "revoke_client")
    return authTransaction((d) => {
      const client = String(body.client_id);
      const registered = d.clients.find(c => c.id === client);
      if (registered && registered.authentication !== 'none' && !own(registered))
        throw new AgentError('Cette connexion Claude appartient à un autre parent.', 403);
      d.clients = d.clients.filter((c) => c.id !== client || c.authentication === 'none');
      d.tokens = Object.fromEntries(
        Object.entries(d.tokens).filter(([, t]) => t.client !== client || !own(t)),
      );
      d.consumedRefreshes = Object.fromEntries(
        Object.entries(d.consumedRefreshes).filter(
          ([, t]) => t.client !== client || !own(t),
        ),
      );
      d.codes = Object.fromEntries(
        Object.entries(d.codes).filter(([, t]) => t.client !== client || !own(t)),
      );
      return { body: { ok: true } };
    });
  throw new AgentError("Action inconnue.");
}
export async function bearer(request: Request, includeDocumentScope = false) {
  const value = request.headers
    .get("authorization")
    ?.match(/^Bearer +([A-Za-z0-9_-]{43})$/i)?.[1];
  if (!value) return null;
  return authTransaction(
    async (d) => {
      const token = d.tokens[hash(value)];
      return token &&
        token.expires > Date.now() &&
        token.resource === `${agentOrigin()}/mcp` &&
        (!token.accountId || await activeFamilyParent(token.accountId, token.familyGrantId)) &&
        d.clients.some((c) => c.id === token.client)
        ? {
            client: token.client, scope: token.scope,
            // A public OAuth client can be shared by different parents. A refresh
            // keeps the binding, a different account or invitation does not.
            ...(includeDocumentScope && { documentScope: hash(JSON.stringify([
              'school-document', token.client, token.accountId ?? null, token.familyGrantId ?? null,
            ])) }),
          }
        : null;
    },
    { write: false },
  );
}
export function authorizationParameters(params: URLSearchParams) {
  for (const key of [
    "client_id",
    "redirect_uri",
    "response_type",
    "code_challenge",
    "code_challenge_method",
    "resource",
    "scope",
    "state",
  ])
    if (params.getAll(key).length > 1)
      throw new AgentError("Cette demande de connexion est mal formée. Retournez dans Claude et relancez la connexion de Précepteur.");
  const p = Object.fromEntries(params);
  const resource = `${configuredMcpOrigin()}/mcp`;
  if (
    p.response_type !== "code" ||
    p.code_challenge_method !== "S256" ||
    !/^[-_a-zA-Z0-9]{43}$/.test(p.code_challenge ?? "") ||
    (p.resource && p.resource !== resource)
  )
    throw new AgentError(
      "Cette demande de connexion est incomplète ou vise une autre adresse. Retournez dans Claude, vérifiez l’adresse de Précepteur et relancez la connexion.",
    );
  if (p.scope && p.scope.split(" ").some((s) => !SCOPE.split(" ").includes(s)))
    throw new AgentError("Cette demande réclame un accès que Précepteur ne propose pas. Retournez dans Claude et relancez la connexion.");
  if (!p.state || p.state.length > 2000)
    throw new AgentError("Cette demande de connexion est incomplète. Retournez dans Claude et relancez la connexion de Précepteur.");
  return p;
}
export async function approveOAuth(request: Request, params: URLSearchParams) {
  await parentSession(request);
  const account = await familyAccount(request);
  const p = authorizationParameters(params);
  const publicClaude = await verifyClaudeIdentity(p.client_id, p.redirect_uri);
  return authTransaction((d) => {
    // A metadata fetch must not carry an approval beyond its parent session.
    const parent = readCookie(request, SESSION_COOKIE);
    if (!parent || !(d.sessions[hash(parent)] > Date.now()) || !sessionBelongsTo(d, hash(parent), account))
      throw new AgentError("Confirmez à nouveau votre accès parent.", 401);
    if (publicClaude && !d.clients.some(client => client.id === CLAUDE_PUBLIC_CLIENT_ID)) {
      d.clients.push({ id: CLAUDE_PUBLIC_CLIENT_ID, secretHash: "", authentication: "none", label: "Claude", redirect: CLAUDE_PUBLIC_CALLBACK });
    }
    const client = d.clients.find(
      (c) => c.id === p.client_id && c.redirect === p.redirect_uri
        && (c.authentication === 'none' || (c.accountId ? c.accountId === account?.accountId : account?.kind !== 'parent')),
    );
    if (!client)
      throw new AgentError(
        "Précepteur ne reconnaît pas cette demande de connexion. Retournez dans Claude et relancez la connexion de Précepteur.",
      );
    const issuer = configuredMcpOrigin();
    const code = secret();
    d.codes[hash(code)] = {
      client: client.id,
      redirect: client.redirect,
      challenge: p.code_challenge,
      expires: Date.now() + (publicClaude ? CLAUDE_DESKTOP_CODE_TTL_MS : 60_000),
      scope: p.scope || SCOPE,
      resource: `${issuer}/mcp`,
      ...(account ? { accountId: account.accountId, ...(account.kind === 'parent' ? { familyGrantId: account.grantIds[0] } : {}) } : {}),
    };
    const url = new URL(client.redirect);
    url.searchParams.set("code", code);
    url.searchParams.set("state", p.state);
    url.searchParams.set("iss", issuer);
    return { redirect: url.href };
  });
}
export async function oauthClientInfo(params: URLSearchParams) {
  const p = authorizationParameters(params);
  const client = await verifyClaudeIdentity(p.client_id, p.redirect_uri)
    ? { label: "Claude", redirect: CLAUDE_PUBLIC_CALLBACK }
    : await authTransaction(d => d.clients.find(c => c.id === p.client_id && c.redirect === p.redirect_uri), { write: false });
  if (!client) throw new AgentError("Précepteur ne reconnaît pas cette demande de connexion. Retournez dans Claude et relancez la connexion de Précepteur.");
  const denial = new URL(client.redirect);
  denial.searchParams.set("error", "access_denied");
  denial.searchParams.set("state", p.state);
  denial.searchParams.set("iss", configuredMcpOrigin());
  return { label: client.label, scope: p.scope || SCOPE, redirect_host: denial.hostname, denial_redirect: denial.href };
}
export async function tokenGrant(request: Request, params: URLSearchParams) {
  let serverResource: string;
  try {
    serverResource = `${configuredMcpOrigin()}/mcp`;
  } catch (error) {
    if (error instanceof AgentError && error.status === 503)
      throw new OAuthDiagnosticError("temporarily_unavailable", "connector_unavailable", 503);
    throw error;
  }
  // An OAuth token request is unambiguous: repeated security parameters and
  // two simultaneous client-authentication methods are rejected before use.
  for (const key of [
    "grant_type",
    "client_id",
    "client_secret",
    "code",
    "redirect_uri",
    "code_verifier",
    "refresh_token",
    "resource",
    "scope",
  ])
    if (params.getAll(key).length > 1) throw new AgentError("invalid_request");
  // RFC 6749 §3.2: an empty form value is an omitted parameter, including
  // optional Basic-auth placeholders and scope on a refresh. Check duplicates
  // first so normalizing empty values cannot hide an ambiguous request.
  params = new URLSearchParams(
    [...params].filter(([, value]) => value !== ""),
  );
  let clientId = params.get("client_id") ?? "";
  let clientSecret = params.get("client_secret") ?? "";
  const authorization = request.headers.get("authorization");
  if (authorization) {
    if (params.has("client_secret")) throw new OAuthDiagnosticError("invalid_request", 'client_authentication_conflict');
    try {
      const basic = authorization.match(
        /^Basic +([A-Za-z0-9+/]+={0,2})$/i,
      )?.[1];
      if (!basic) throw new Error("Invalid Basic credentials");
      const bytes = Buffer.from(basic, "base64");
      if (
        bytes.toString("base64").replace(/=+$/, "") !== basic.replace(/=+$/, "")
      )
        throw new Error("Invalid base64");
      const decoded = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      const colon = decoded.indexOf(":");
      if (colon < 0) throw new Error("Missing Basic separator");
      const decode = (value: string) =>
        decodeURIComponent(value.replace(/\+/g, " "));
      const basicId = decode(decoded.slice(0, colon));
      const basicSecret = decode(decoded.slice(colon + 1));
      if (params.has("client_id") && clientId !== basicId)
        throw new OAuthDiagnosticError("invalid_request", 'client_authentication_conflict');
      clientId = basicId;
      clientSecret = basicSecret;
    } catch (error) {
      if (error instanceof AgentError) throw error;
      throw new OAuthDiagnosticError("invalid_client", 'basic_authentication_invalid', 401);
    }
  }
  const resource = params.get("resource");
  if (resource && resource !== serverResource)
    throw new OAuthDiagnosticError("invalid_target", 'resource_mismatch');
  const result = await authTransaction(async (d) => {
    if (!clientId || (!clientSecret && clientId !== CLAUDE_PUBLIC_CLIENT_ID))
      throw new OAuthDiagnosticError("invalid_client", 'credentials_missing', 401);
    const client = d.clients.find((c) => c.id === clientId);
    if (!client) throw new OAuthDiagnosticError("invalid_client", 'client_unknown', 401);
    if (client.authentication === "none") {
      if (client.id !== CLAUDE_PUBLIC_CLIENT_ID || client.redirect !== CLAUDE_PUBLIC_CALLBACK || client.secretHash !== ""
        || authorization || clientSecret)
        throw new OAuthDiagnosticError("invalid_client", 'client_authentication_conflict', 401);
    } else {
      if (!clientSecret) throw new OAuthDiagnosticError("invalid_client", 'credentials_missing', 401);
      if (!safeEqual(client.secretHash, hash(clientSecret)))
        throw new OAuthDiagnosticError("invalid_client", 'client_secret_rejected', 401);
    }
    const grant = params.get("grant_type");
    if (!grant) throw new AgentError("invalid_request");
    const required =
      grant === "authorization_code"
        ? ["code", "redirect_uri", "code_verifier"]
        : grant === "refresh_token"
          ? ["refresh_token"]
          : [];
    if (required.some((key) => !params.get(key)))
      throw new AgentError("invalid_request");
    let refreshExpires = Date.now() + 30 * DAY;
    let scope = SCOPE;
    let refreshScope: string | undefined;
    let family: string | undefined;
    let accountId: string | undefined, familyGrantId: string | undefined;
    let authorizationCode: AuthData["tokens"][string]["authorizationCode"];
    const revokeFamily = (familyId: string) => {
      d.tokens = Object.fromEntries(
        Object.entries(d.tokens).filter(
          ([key, token]) =>
            token.client !== client.id || (token.family ?? key) !== familyId,
        ),
      );
      d.consumedRefreshes = Object.fromEntries(
        Object.entries(d.consumedRefreshes).filter(
          ([, token]) =>
            token.client !== client.id || token.family !== familyId,
        ),
      );
      // Return the refusal so the revocation is committed before it is thrown.
      return new AgentError("invalid_grant");
    };
    if (grant === "authorization_code") {
      const key = hash(params.get("code") ?? "");
      const code = d.codes[key];
      const verifier = params.get("code_verifier") ?? "";
      const validVerifier = /^[-._~a-zA-Z0-9]{43,128}$/.test(verifier);
      if (!code && validVerifier) {
        const previous = Object.entries(d.tokens).find(
          ([, token]) =>
            token.client === client.id &&
            token.resource === serverResource &&
            token.authorizationCode?.hash === key &&
            token.authorizationCode.redirect === params.get("redirect_uri") &&
            token.authorizationCode.challenge === hash(verifier),
        );
        if (previous) return revokeFamily(previous[1].family ?? previous[0]);
      }
      if (
        !code ||
        code.client !== client.id ||
        code.resource !== serverResource ||
        code.redirect !== params.get("redirect_uri") ||
        code.expires <= Date.now() ||
        !validVerifier ||
        hash(verifier) !== code.challenge
      )
        throw new OAuthDiagnosticError("invalid_grant", !code ? 'code_unknown_or_expired'
          : code.client !== client.id ? 'code_client_mismatch'
          : code.resource !== serverResource ? 'resource_mismatch'
          : code.redirect !== params.get("redirect_uri") ? 'redirect_mismatch'
          : code.expires <= Date.now() ? 'code_unknown_or_expired'
          : !validVerifier ? 'pkce_verifier_invalid' : 'pkce_mismatch');
      scope = code.scope;
      accountId = code.accountId; familyGrantId = code.familyGrantId;
      authorizationCode = {
        hash: key,
        redirect: code.redirect,
        challenge: code.challenge,
      };
      delete d.codes[key];
    } else if (grant === "refresh_token") {
      const refreshHash = hash(params.get("refresh_token") ?? "");
      const consumed = d.consumedRefreshes[refreshHash];
      if (
        consumed?.client === client.id &&
        consumed.resource === serverResource
      )
        return revokeFamily(consumed.family);
      const entry = Object.entries(d.tokens).find(
        ([, t]) =>
          t.client === client.id &&
          t.resource === serverResource &&
          t.refreshHash === refreshHash &&
          t.refreshExpires > Date.now(),
      );
      if (!entry) throw new OAuthDiagnosticError("invalid_grant", 'refresh_token_unknown_or_expired');
      family = entry[1].family ?? entry[0];
      accountId = entry[1].accountId; familyGrantId = entry[1].familyGrantId;
      authorizationCode = entry[1].authorizationCode;
      refreshExpires = entry[1].refreshExpires;
      // RFC 6749 §6: rotation preserves the refresh token's scope. Older
      // records know only their access scope, so never infer broader consent.
      refreshScope = entry[1].refreshScope ?? entry[1].scope;
      scope = refreshScope;
      if (params.has("scope")) {
        const requested = params.get("scope")!.split(" ");
        if (
          !requested.length ||
          requested.some((s) => !s || !scope.split(" ").includes(s))
        )
          throw new AgentError("invalid_scope");
        scope = requested.join(" ");
      }
      let history = Object.values(d.consumedRefreshes)
        .filter((t) => t.client === client.id)
        .sort((a, b) => a.expires - b.expires);
      while (history.length >= MAX_CONSUMED_REFRESHES_PER_CLIENT) {
        // The expiry is fixed at grant creation. Close the oldest chain with
        // history so a new consent can recover without waiting thirty days.
        const oldestFamily = history[0].family;
        const refusal = revokeFamily(oldestFamily);
        if (oldestFamily === family) return refusal;
        history = history.filter((token) => token.family !== oldestFamily);
      }
      // Keep active tokens compatible with older releases and their grant quota.
      delete d.tokens[entry[0]];
      d.consumedRefreshes[refreshHash] = {
        client: client.id,
        family,
        resource: serverResource,
        expires: refreshExpires,
        ...(accountId ? { accountId } : {}),
      };
    } else throw new AgentError("unsupported_grant_type");
    if (accountId && !await activeFamilyParent(accountId, familyGrantId)) throw new AgentError('invalid_grant');
    if (
      Object.values(d.tokens).filter((t) => t.client === client.id).length >=
      100
    )
      throw new AgentError("temporarily_unavailable", 429);
    const access = secret(),
      refresh = secret();
    const issuedAt = Date.now();
    // The grant has a fixed lifetime: its final access token must neither
    // advertise nor retain fifteen minutes beyond that deadline.
    const accessExpires = Math.min(issuedAt + 900000, refreshExpires);
    d.tokens[hash(access)] = {
      client: client.id,
      expires: accessExpires,
      refreshHash: hash(refresh),
      refreshExpires,
      scope,
      refreshScope: refreshScope ?? scope,
      resource: serverResource,
      family: family ?? hash(access),
      ...(accountId ? { accountId, familyGrantId } : {}),
      ...(authorizationCode ? { authorizationCode } : {}),
    };
    return {
      access_token: access,
      token_type: "Bearer",
      expires_in: Math.max(0, Math.floor((accessExpires - issuedAt) / 1000)),
      refresh_token: refresh,
      scope,
    };
  });
  if (result instanceof AgentError) throw result;
  return result;
}
