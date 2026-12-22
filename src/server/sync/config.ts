/**
 * Synchronisation parent → enfant (Tome 6 §1) : option du serveur, désactivée par défaut.
 *
 * Elle s'active en définissant `PRECEPTEUR_SYNC_CODE` (code famille, 16 caractères au moins) :
 * chaque appareil de la famille est associé une fois avec ce code. `PRECEPTEUR_SYNC_DIR` choisit
 * le dossier où sont rangés les devoirs en attente, les appareils associés et, si un parent
 * l'allume, le coffre de sauvegarde des profils (`backups/`, voir `backups.ts`). Par défaut
 * `.precepteur-sync/` à la racine. Sans code, ou avec un code trop court, rien n'est stocké côté
 * serveur et chaque appareil reste autonome.
 */

import path from 'node:path';

/** Tome 10 §4.5 : le code famille protège l'association des appareils, il doit résister au devinage. */
export const SYNC_CODE_MIN_LENGTH = 16;

/**
 * Destinataire d'une famille à un seul enfant et des appareils associés avant la liste famille
 * (voir `family.ts`) : le premier enfant nommé depuis un tel appareil la reprend.
 */
export const DEFAULT_CHILD_KEY = 'default';

const CHILD_KEY_PATTERN = /^[a-z0-9-]{1,40}$/;

export interface SyncConfig {
  enabled: boolean;
  code: string | null;
  dataDir: string;
  /** Un code est réglé mais il est trop court : la synchronisation reste éteinte, et on le dit. */
  codeTooShort: boolean;
}

let warnedShortCode = false;

/** Message affiché (journal du serveur, réglages « Appareils ») quand le code famille est trop court. */
export function shortCodeMessage(length: number): string {
  return `Le code famille (PRECEPTEUR_SYNC_CODE) fait ${length} caractère${length > 1 ? 's' : ''} : il en faut ${SYNC_CODE_MIN_LENGTH} au moins. Le partage entre appareils reste désactivé tant qu’il n’est pas allongé.`;
}

export function readSyncConfig(env: Record<string, string | undefined> = process.env): SyncConfig {
  const code = (env.PRECEPTEUR_SYNC_CODE ?? '').trim();
  const dataDir = env.PRECEPTEUR_SYNC_DIR?.trim() || path.join(process.cwd(), '.precepteur-sync');
  const codeTooShort = code.length > 0 && code.length < SYNC_CODE_MIN_LENGTH;
  if (codeTooShort && !warnedShortCode) {
    warnedShortCode = true;
    console.warn(`[synchro] ${shortCodeMessage(code.length)}`);
  }
  const enabled = code.length >= SYNC_CODE_MIN_LENGTH;
  return { enabled, code: enabled ? code : null, dataDir, codeTooShort };
}

export function isChildKey(raw: unknown): raw is string {
  return typeof raw === 'string' && CHILD_KEY_PATTERN.test(raw);
}

/** Identifiant d'enfant accepté dans une URL ou un corps JSON (`default` si absent ou invalide). */
export function parseChildKey(raw: unknown): string {
  return isChildKey(raw) ? raw : DEFAULT_CHILD_KEY;
}

/** Numéro de séquence lu dans une URL ou un en-tête `Last-Event-ID` (0 si absent ou invalide). */
export function parseSeq(raw: unknown): number {
  const value = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw) : Number.NaN;
  return Number.isSafeInteger(value) && value > 0 ? value : 0;
}
