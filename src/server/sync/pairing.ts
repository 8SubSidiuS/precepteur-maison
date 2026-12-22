/**
 * Association d'un appareil à la famille : le parent saisit une fois le code famille. Aucun rôle n'est
 * choisi : un appareil sert aux parents comme aux enfants. Les droits parent viennent de la confirmation
 * parent ouverte sur ce navigateur (clé d'accès ou code de connexion parent) ou du compte d'un parent
 * invité, jamais de l'association. Le serveur pose un cookie `HttpOnly` (jamais lisible par la page)
 * qui contient un jeton tiré au hasard pour cet appareil ; le serveur n'en garde que l'empreinte
 * (`devices.ts`). Révoquer l'appareil, ou changer `PRECEPTEUR_SYNC_CODE`, le dissocie.
 *
 * Avant (Tome 9), le cookie était une empreinte HMAC constante du code famille, la même pour tous
 * les appareils et valable un an. Elle est encore reconnue (`isLegacyDeviceToken`) pour être
 * échangée une seule fois contre un jeton d'appareil (voir `http.ts`).
 */

import { createHmac, timingSafeEqual } from 'node:crypto';
import { hitRateLimit, isRateLimited, rateLimitReopensInS } from '../rate-limit';
import type { SyncConfig } from './config';

export const SYNC_COOKIE = 'precepteur_sync';
const COOKIE_MAX_AGE_S = 365 * 24 * 60 * 60;

const PAIRING_WINDOW_MS = 10 * 60 * 1000;
const PAIRING_MAX_ATTEMPTS = 8;

/** Ancien cookie d'association (Tome 9) : empreinte HMAC du code, identique sur tous les appareils. */
export function legacyDeviceTokenFor(code: string): string {
  return createHmac('sha256', code).update('precepteur-sync/v1').digest('base64url');
}

export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function isValidSyncCode(candidate: unknown, config: SyncConfig): boolean {
  if (!config.enabled || !config.code || typeof candidate !== 'string') return false;
  // Comparaison des empreintes : même longueur, temps constant.
  return safeEqual(legacyDeviceTokenFor(candidate.trim()), legacyDeviceTokenFor(config.code));
}

/**
 * Toutes les valeurs d'un cookie, dans l'ordre de l'en-tête. Un même nom peut arriver deux fois (même cookie posé sous
 * deux chemins, l'ancien et le nouveau) : `readCookie` ne lit que la première, une fermeture doit les fermer toutes.
 */
export function readCookieValues(request: Request, name: string): string[] {
  const header = request.headers.get('cookie');
  if (!header) return [];
  const values: string[] = [];
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key !== name) continue;
    try {
      values.push(decodeURIComponent(rest.join('=')));
    } catch {
      // valeur illisible : elle ne désigne aucune session
    }
  }
  return values;
}

export function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get('cookie');
  if (!header) return null;
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) {
      try {
        return decodeURIComponent(rest.join('='));
      } catch {
        return null;
      }
    }
  }
  return null;
}

/** Le cookie de cette demande est-il l'ancien cookie constant (Tome 9) ? */
export function isLegacyDeviceToken(token: string | null, config: SyncConfig): boolean {
  return Boolean(token && config.enabled && config.code && safeEqual(token, legacyDeviceTokenFor(config.code)));
}

function isSecureRequest(request: Request): boolean {
  if (request.headers.get('x-forwarded-proto') === 'https') return true;
  try {
    return new URL(request.url).protocol === 'https:';
  } catch {
    return false;
  }
}

/** Cookie limité aux routes `/api`, inaccessible au JavaScript, jamais envoyé depuis un autre site. */
export function deviceCookie(request: Request, token: string): string {
  const secure = isSecureRequest(request) ? '; Secure' : '';
  return `${SYNC_COOKIE}=${token}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${COOKIE_MAX_AGE_S}${secure}`;
}

export function clearedPairingCookie(request: Request): string {
  const secure = isSecureRequest(request) ? '; Secure' : '';
  return `${SYNC_COOKIE}=; Path=/api; HttpOnly; SameSite=Strict; Max-Age=0${secure}`;
}

const CODE_ATTEMPTS = { limit: PAIRING_MAX_ATTEMPTS, windowMs: PAIRING_WINDOW_MS };

export type FamilyCodeCheck = 'ok' | 'wrong' | 'too-many';

/** Dans combien de secondes les essais de code famille de cette adresse reprennent (`null` : pas de limite en cours). */
export function familyCodeRetryAfterS(request: Request, now: number = Date.now()): number | null {
  return rateLimitReopensInS('sync-code', request, CODE_ATTEMPTS, now);
}

/**
 * Vérifie un code famille saisi (association, ou action d'un appareil de l'enfant qui le demande),
 * contre le devinage : après 8 codes faux depuis une adresse en 10 minutes, plus aucun essai n'est
 * examiné jusqu'à la fin de la tranche. Un code juste ne compte pas : une famille qui associe
 * plusieurs appareils derrière la même box n'est jamais bloquée.
 */
export function checkFamilyCode(
  request: Request,
  candidate: unknown,
  config: SyncConfig,
  now: number = Date.now()
): FamilyCodeCheck {
  if (isRateLimited('sync-code', request, CODE_ATTEMPTS, now)) return 'too-many';
  if (isValidSyncCode(candidate, config)) return 'ok';
  hitRateLimit('sync-code', request, CODE_ATTEMPTS, now);
  return 'wrong';
}
