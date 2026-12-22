/**
 * Réponses communes des routes de synchronisation (jamais mises en cache, refus explicites) et
 * contrôle d'accès des appareils (Tome 10 §4.5) :
 * - `requirePairedDevice` : synchronisation activée et appareil associé (jeton d'appareil, ou ancien
 *   cookie pas encore échangé) ; `{ parent: true }` réserve la route aux droits parent ;
 * - `requireChildAccess` : un appareil n'atteint que les enfants qu'il reçoit ; avec les droits parent,
 *   il les atteint tous. C'est là que l'ancien cookie est échangé, une seule fois, contre un jeton
 *   d'appareil (en-tête `Set-Cookie` à joindre à la réponse : `access.headers`) ;
 * - toute écriture (POST, PUT, DELETE) venue d'une autre origine est refusée (`crossOriginRefusal`).
 *
 * Appareils partagés : un appareil n'a plus de rôle. Parents et enfants se servent des mêmes ; ce qui
 * fait un parent, c'est l'Espace Parents protégé. Côté serveur, les droits parent d'une demande viennent
 * de la confirmation parent ouverte sur ce navigateur (clé d'accès ou code de connexion parent, huit
 * heures, liée au compte connecté), ou d'un appareil que le compte d'un parent invité a lui-même associé,
 * tant que ce compte est connecté. Jamais du code parent à quatre chiffres, qui n'est vérifié que sur
 * l'appareil, ni du seul rôle du compte : sur un appareil partagé, la session du site d'un adulte reste
 * ouverte pendant que l'enfant s'en sert.
 */

import { NextResponse } from 'next/server';
import { DEFAULT_CHILD_KEY, readSyncConfig, shortCodeMessage, type SyncConfig } from './config';
import { deviceLabelFromUserAgent, getDeviceRegistry, isDeviceToken, type DeviceRegistry, type SyncDevice } from './devices';
import { getFamilyRegistry } from './family';
import { deviceCookie, familyCodeRetryAfterS, isLegacyDeviceToken, readCookie, SYNC_COOKIE, type FamilyCodeCheck } from './pairing';

/** Cookie de la confirmation parent (`src/server/agent/auth.ts`), lu ici sans en dépendre. */
const PARENT_SESSION_COOKIE = 'precepteur_agent_parent';
import { familyAccount } from '@/server/famille/sharing';

export function jsonNoStore(body: unknown, init: { status?: number; headers?: Record<string, string> } = {}) {
  return NextResponse.json(body, {
    status: init.status ?? 200,
    headers: { 'Cache-Control': 'no-store', ...init.headers },
  });
}

/**
 * D'où viennent les droits parent d'une demande. `confirmation` : la confirmation parent ouverte sur ce
 * navigateur (référence opaque de la session serveur, jamais son cookie). `account` : appareil associé par le
 * compte d'un parent invité, ce compte étant connecté.
 */
export type ParentStanding =
  | { via: 'confirmation'; authorityId: string; expiresAtMs: number }
  | { via: 'account'; accountId: string };

/** Qui fait la demande. `device` est `null` pour un ancien cookie pas encore échangé. */
export interface DevicePrincipal {
  /** Present only for an invited account: parent rights are limited to these children. */
  accountChildKeys?: string[];
  familyAccountId?: string;
  device: SyncDevice | null;
  /** Droits parent de cette demande ; `null` : seulement les enfants de `childKeys`. */
  parent: ParentStanding | null;
  /** Enfants que l'appareil reçoit (devoirs, leçons, coffre). */
  childKeys: string[];
  /** Ancien cookie (Tome 9) : il sera échangé à la première demande de devoirs d'un enfant. */
  legacyPending: boolean;
}

export interface DeviceAccess {
  config: SyncConfig & { code: string };
  devices: DeviceRegistry;
  principal: DevicePrincipal;
  /** En-têtes à joindre à la réponse (nouveau jeton après l'échange de l'ancien cookie). */
  headers: Record<string, string>;
}

export type Refusal = { refusal: Response };

export function syncDisabledRefusal(config: SyncConfig): Refusal {
  return {
    refusal: jsonNoStore(
      {
        status: 'SYNC_DISABLED',
        codeTooShort: config.codeTooShort,
        message: config.codeTooShort
          ? shortCodeMessage((process.env.PRECEPTEUR_SYNC_CODE ?? '').trim().length)
          : 'Le partage entre appareils n’est pas activé sur ce serveur.',
      },
      { status: 404 }
    ),
  };
}

const notPaired = (): Refusal => ({
  refusal: jsonNoStore({ status: 'NOT_PAIRED', message: 'Cet appareil n’est pas relié à la famille.' }, { status: 401 }),
});

export const PARENT_CONFIRMATION_MESSAGE =
  'Réservé à un parent : confirmez votre accès parent sur ce navigateur (clé d’accès ou code de connexion parent).';

/** Droits parent requis. Le statut reste `PARENT_ONLY` pour les écrans déjà installés ; `confirm` dit quoi faire. */
export const parentOnly = (): Refusal => ({
  refusal: jsonNoStore({ status: 'PARENT_ONLY', confirm: 'parent-session', message: PARENT_CONFIRMATION_MESSAGE }, { status: 403 }),
});

const notThisChild = (headers: Record<string, string> = {}): Refusal => ({
  refusal: jsonNoStore(
    { status: 'NOT_THIS_CHILD', message: 'Cet appareil ne reçoit pas les devoirs de cet enfant.' },
    { status: 403, headers }
  ),
});

/**
 * CSRF : `SameSite=Strict` arrête les autres sites, pas une page d'un autre port ou d'un
 * sous-domaine du même site, qui peut poster un corps `text/plain` avec le cookie. Les
 * navigateurs disent d'où vient la demande (`Sec-Fetch-Site`) : une écriture qui ne vient pas de
 * cette application est refusée. Sans l'en-tête (outil en ligne de commande, démon), rien ne change.
 */
export function crossOriginRefusal(request: Request): Response | null {
  const site = request.headers.get('sec-fetch-site');
  if (site === null || site === 'same-origin' || site === 'none') return null;
  return jsonNoStore(
    { status: 'CROSS_ORIGIN', message: 'Demande refusée : elle ne vient pas de cette application.' },
    { status: 403 }
  );
}

// Lecture bornée du corps d'une demande : voir `src/server/body.ts` (ré-exportée pour les routes de synchronisation).
export { readBodyTextLimited } from '../body';

/**
 * Confirmation parent ouverte sur ce navigateur, ou `null`. Même règle que l'assistant (`readParentSessionIdentity`) :
 * session serveur en cours, liée au compte connecté, compte ni retiré ni compte d'enfant. Sans cookie, rien n'est lu.
 * Une panne du registre d'identité ne donne aucun droit (refus, jamais d'erreur 500 pour la synchronisation).
 */
export async function parentConfirmation(request: Request): Promise<Extract<ParentStanding, { via: 'confirmation' }> | null> {
  if (readCookie(request, PARENT_SESSION_COOKIE) === null) return null;
  try {
    // Import tardif : l'identité parent dépend de l'assistant, qui dépend lui-même de la synchronisation.
    const { readParentSessionIdentity } = await import('@/server/agent/auth');
    const identity = await readParentSessionIdentity(request);
    return identity && identity.expiresAtMs > Date.now()
      ? { via: 'confirmation', authorityId: identity.authorityId, expiresAtMs: identity.expiresAtMs }
      : null;
  } catch (error) {
    console.error('[synchro] confirmation parent illisible :', (error as NodeJS.ErrnoException)?.code ?? 'erreur inconnue');
    return null;
  }
}

/**
 * Enfants que reçoit un ancien appareil « parent » (rôle choisi à l'association avant les appareils partagés) :
 * tous ceux de la famille, comme avant. Son rôle ne lui donne plus aucun droit parent ; il garde la réception, sans
 * perte pour l'enfant qui s'en sert. Liste famille illisible : seulement ses propres clés (rien de plus).
 */
async function legacyParentReception(device: SyncDevice, dataDir: string): Promise<string[]> {
  try {
    const members = await getFamilyRegistry(dataDir).list();
    return [...new Set([...device.childKeys, DEFAULT_CHILD_KEY, ...members.map((member) => member.key)])];
  } catch {
    return device.childKeys;
  }
}

/** Appareil de cette demande, ou `null` (pas de cookie, jeton inconnu ou révoqué, ancien cookie déjà échangé). */
export async function authenticateDevice(
  request: Request,
  config: SyncConfig & { code: string },
  devices: DeviceRegistry
): Promise<DevicePrincipal | null> {
  const token = readCookie(request, SYNC_COOKIE);
  const account = await familyAccount(request);
  if (/^[0-9a-f]{64}$/i.test(process.env.PRECEPTEUR_PORTE_ASSERTION_KEY ?? '') && !account) return null;
  if (isDeviceToken(token)) {
    const device = await devices.findByToken(token);
    if (!device) return null;
    if (device.familyAccountId && (account?.kind !== 'parent' || account.accountId !== device.familyAccountId)) return null;
    // A child's ordinary paired device still works with a child's site account. That account never inherits a former
    // parent device (its reception of every child included).
    if (account?.kind === 'uninvited' && device.role === 'parent') return null;
    // Appareil associé par le compte d'un parent invité : ses droits parent suivent ce compte, connecté ici.
    if (device.familyAccountId && account?.kind === 'parent') {
      return { device, parent: { via: 'account', accountId: account.accountId },
        childKeys: device.childKeys.filter(k => account.childKeys.includes(k)), familyAccountId: account.accountId, legacyPending: false };
    }
    const parent = await parentConfirmation(request);
    if (account?.kind === 'parent') {
      return { device, parent, childKeys: account.childKeys, familyAccountId: account.accountId, legacyPending: false };
    }
    const childKeys = device.role === 'parent' ? await legacyParentReception(device, config.dataDir) : device.childKeys;
    return { device, parent, childKeys, legacyPending: false };
  }
  if (account?.kind === 'parent') return null;
  if (isLegacyDeviceToken(token, config) && (await devices.legacyOpen())) {
    // L'ancien cookie partagé ne porte jamais de droits parent, même avec une confirmation : il est échangé d'abord.
    return { device: null, parent: null, childKeys: [], legacyPending: true };
  }
  return null;
}

/**
 * Synchronisation activée et appareil associé, ou la réponse de refus à renvoyer telle quelle
 * (404 si l'option est éteinte, 401 si l'appareil n'est pas associé, 403 si la route demande les
 * droits parent et qu'aucune confirmation parent n'est ouverte sur ce navigateur).
 */
export async function requirePairedDevice(
  request: Request,
  options: { parent?: true } = {}
): Promise<DeviceAccess | Refusal> {
  const config = readSyncConfig();
  if (!config.enabled || !config.code) return syncDisabledRefusal(config);
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    const crossOrigin = crossOriginRefusal(request);
    if (crossOrigin) return { refusal: crossOrigin };
  }
  const enabled = { ...config, code: config.code };
  const devices = getDeviceRegistry(config.dataDir, config.code);
  const principal = await authenticateDevice(request, enabled, devices);
  if (!principal) return notPaired();
  if (options.parent && !principal.parent) return parentOnly();
  return { config: enabled, devices, principal, headers: {} };
}

/** `default` ou un enfant de la liste famille. */
export async function isKnownChildKey(childKey: string, dataDir: string): Promise<boolean> {
  if (childKey === DEFAULT_CHILD_KEY) return true;
  return (await getFamilyRegistry(dataDir).list()).some((member) => member.key === childKey);
}

/**
 * L'appareil peut-il lire, accuser ou effacer les devoirs de `childKey` ? Avec les droits parent : toujours.
 * Sinon : seulement les enfants qu'il reçoit.
 *
 * Un ancien cookie (`exchangeLegacy`) est échangé ici contre un jeton d'appareil `child` ; `access`
 * est mis à jour et le nouveau cookie part avec la réponse, même un refus. Le jeton n'est lié à la
 * clé demandée que dans une famille à un seul enfant (`default`, aucun autre prénom dans la liste
 * famille) : l'ancien cookie y recevait déjà tout, rien n'est ouvert de plus. Dès qu'il y a un
 * frère ou une sœur, l'ancien cookie (le même sur tous les appareils) ne dit pas à qui est
 * l'appareil : il reçoit un jeton sans clé, et un parent confirme ses destinataires avec le code
 * famille (Réglages › Appareils, « À confirmer »).
 *
 * `receiveOnly` (flux SSE) : seulement les enfants que l'appareil reçoit, même avec les droits parent. Un flux reste
 * ouvert longtemps ; il ne doit pas survivre à la fin d'une confirmation parent ni à sa fermeture.
 */
export async function requireChildAccess(
  access: DeviceAccess,
  request: Request,
  childKey: string,
  options: { exchangeLegacy?: boolean; receiveOnly?: boolean } = {}
): Promise<DeviceAccess | Refusal> {
  const { principal } = access;
  if (principal.accountChildKeys && !principal.accountChildKeys.includes(childKey)) return notThisChild();
  if (principal.parent && !options.receiveOnly) return access;
  if (principal.legacyPending) {
    if (!options.exchangeLegacy) return notThisChild();
    if (!(await isKnownChildKey(childKey, access.config.dataDir))) return notThisChild();
    const members = await getFamilyRegistry(access.config.dataDir).list();
    const soleChild = childKey === DEFAULT_CHILD_KEY && members.every((member) => member.key === DEFAULT_CHILD_KEY);
    const exchanged = await access.devices.exchangeLegacy({
      childKeys: soleChild ? [childKey] : [],
      label: deviceLabelFromUserAgent(request.headers.get('user-agent')),
    });
    // Un autre appareil a déjà échangé l'ancien cookie entre-temps : celui-ci doit être réassocié.
    if (!exchanged) return notPaired();
    const headers = { ...access.headers, 'Set-Cookie': deviceCookie(request, exchanged.token) };
    if (!exchanged.device.childKeys.includes(childKey)) return notThisChild(headers);
    return {
      ...access,
      principal: { device: exchanged.device, parent: null, childKeys: exchanged.device.childKeys, legacyPending: false },
      headers,
    };
  }
  return principal.childKeys.includes(childKey) ? access : notThisChild();
}

/**
 * Ce que l'appareil dit de lui-même dans les réponses (jamais le jeton ni son empreinte). Plus de rôle : un appareil
 * sert aux parents comme aux enfants. `account` : associé par le compte d'un parent invité.
 */
export function devicePublicView(device: SyncDevice) {
  return {
    id: device.id,
    account: Boolean(device.familyAccountId),
    // Associé autrefois comme « appareil d'un parent » : il reçoit encore tous les enfants tant que ses destinataires ne sont pas confirmés.
    formerParent: device.role === 'parent' && !device.familyAccountId,
    childKeys: device.childKeys,
    label: device.label,
    pairedAtUtc: device.pairedAtUtc,
    lastSeenAtUtc: device.lastSeenAtUtc,
    legacy: device.legacy,
  };
}

/**
 * Réponse à un code famille refusé (`checkFamilyCode`), ou `null` s'il est juste. Avec `request`, un trop-plein d'essais dit
 * combien attendre (`Retry-After`, en secondes) : l'écran peut annoncer « réessayez dans 7 minutes » au lieu de « quelques minutes ».
 */
export function familyCodeRefusal(check: FamilyCodeCheck, request?: Request): Response | null {
  if (check === 'ok') return null;
  if (check === 'too-many') {
    const retryAfterS = request ? familyCodeRetryAfterS(request) : null;
    return jsonNoStore(
      { status: 'TOO_MANY_ATTEMPTS', message: 'Trop d’essais. Réessayez dans quelques minutes.' },
      { status: 429, ...(retryAfterS === null ? {} : { headers: { 'Retry-After': String(retryAfterS) } }) }
    );
  }
  return jsonNoStore({ status: 'WRONG_CODE', message: 'Ce code ne correspond pas.' }, { status: 401 });
}
