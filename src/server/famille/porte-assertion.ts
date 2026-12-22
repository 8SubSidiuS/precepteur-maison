/**
 * Attestation de la porte du site (Tome 15 §5) : quel compte est connecté pour cette demande.
 *
 * Devant l'application, la porte du site connaît le compte connecté. Elle le dit à l'application par un en-tête
 * qu'elle signe pour chaque demande : `X-Porte-Assertion: v1.<accountId>.<0|1>.<échéance ms>.<HMAC-SHA256 hex>`.
 * La chaîne signée est `porte-assertion-v1`, l'identifiant, le drapeau, l'échéance, la méthode et le chemin (avant
 * `?`), séparés par des retours à la ligne. La clé (32 octets) est celle de cette instance :
 * `PRECEPTEUR_PORTE_ASSERTION_KEY`, 64 caractères hexadécimaux.
 *
 * Sans clé, ou avec une clé mal formée, aucune identité n'est lue : l'application se comporte comme avant ce tome.
 * Une attestation invalide (absente, répétée, mal formée, périmée, datée trop loin, signée pour une autre méthode ou
 * un autre chemin, mal signée) est une absence d'identité, jamais une erreur : la lecture rend `null` et ne lève pas.
 * Ni l'en-tête ni la clé ne sont jamais écrits dans le journal. L'application ne fait confiance à aucun autre en-tête
 * d'identité, et c'est le serveur web qui retire celui-ci des demandes venues du client avant de recopier celui de la
 * porte.
 */

import { createHmac, timingSafeEqual } from 'node:crypto';

export const PORTE_ASSERTION_HEADER = 'x-porte-assertion';
export const PORTE_ASSERTION_KEY_ENV = 'PRECEPTEUR_PORTE_ASSERTION_KEY';
/** Durée de validité d'une attestation : son échéance n'est ni passée, ni plus loin que cela. */
export const PORTE_ASSERTION_VALIDITY_MS = 30_000;

const SIGNED_PREFIX = 'porte-assertion-v1';
const KEY_PATTERN = /^[0-9a-fA-F]{64}$/;
const ACCOUNT_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** `v1`, l'identifiant, le drapeau, l'échéance (entier décimal sans zéro de tête), la signature (64 hexadécimaux). */
const ASSERTION_PATTERN = /^v1\.([^.]+)\.([01])\.([1-9][0-9]{0,15})\.([0-9a-fA-F]{64})$/;

/** Le compte que la porte atteste pour cette demande. */
export interface PorteIdentity {
  /** Identifiant opaque du compte à la porte : un UUID, en minuscules. */
  accountId: string;
}

/** Identifiant de compte tel que l'application le garde : un UUID écrit en minuscules. */
export function isAccountId(raw: unknown): raw is string {
  return typeof raw === 'string' && ACCOUNT_ID_PATTERN.test(raw);
}

let warnedMalformedKey = false;

/** La clé de cette instance (32 octets), ou `null` si le réglage est absent, vide ou mal formé. */
export function readPorteAssertionKey(env: Record<string, string | undefined> = process.env): Buffer | null {
  const raw = (env[PORTE_ASSERTION_KEY_ENV] ?? '').trim();
  if (!raw) return null;
  if (!KEY_PATTERN.test(raw)) {
    if (!warnedMalformedKey) {
      warnedMalformedKey = true;
      // Le réglage est nommé, sa valeur jamais.
      console.warn(`[porte] ${PORTE_ASSERTION_KEY_ENV} n’a pas la forme attendue (64 caractères hexadécimaux) : aucune identité n’est lue.`);
    }
    return null;
  }
  return Buffer.from(raw, 'hex');
}

/**
 * Le compte attesté par la porte pour cette demande, ou `null`. `now` (millisecondes) est l'horloge de la
 * vérification : l'échéance doit tomber dans les 30 secondes qui suivent.
 */
export function readPorteIdentity(
  request: Request,
  now: number = Date.now(),
  env: Record<string, string | undefined> = process.env
): PorteIdentity | null {
  try {
    const key = readPorteAssertionKey(env);
    if (!key) return null;
    const raw = request.headers.get(PORTE_ASSERTION_HEADER);
    // Un en-tête répété arrive réuni par des virgules : deux attestations ne valent aucune identité.
    if (raw === null || raw.includes(',')) return null;
    const match = ASSERTION_PATTERN.exec(raw);
    if (!match) return null;
    const [, signedAccountId, flag, signedExpires, signatureHex] = match;
    const accountId = signedAccountId.toLowerCase();
    if (!isAccountId(accountId)) return null;

    // La signature porte sur le texte reçu, tel quel, et sur la méthode et le chemin de CETTE demande.
    const path = new URL(request.url).pathname;
    const signed = [SIGNED_PREFIX, signedAccountId, flag, signedExpires, request.method, path].join('\n');
    const expected = createHmac('sha256', key).update(signed).digest();
    const provided = Buffer.from(signatureHex, 'hex');
    if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) return null;

    const expires = Number(signedExpires);
    if (!Number.isSafeInteger(expires) || !Number.isFinite(now)) return null;
    if (expires <= now || expires - now > PORTE_ASSERTION_VALIDITY_MS) return null;
    return { accountId };
  } catch {
    return null;
  }
}
