/**
 * Ce qu'un appareil retient de l'état partagé d'un de ses profils (`precepteur-partage@<profil>`) :
 * - `base` : la dernière version de l'état de l'enfant reçue du serveur et fondue dans celle de l'appareil. Ce qui diffère entre
 *   elle et l'appareil a été changé ici ; entre elle et le serveur, ailleurs. Jamais une version 0 (copie du coffre, rien encore) ;
 * - `pending` : ce que l'appareil est en train d'envoyer, avec sa marque et la version dont il part. Si la réponse se perd, le serveur
 *   dit ensuite si cet envoi est arrivé (c'est alors la base, à la version qu'il a produite), s'il ne l'est pas, ou qu'il ne le sait
 *   plus (la base est alors oubliée) : rien n'est compté deux fois.
 *
 * - `restored` : l'état de l'appareil a été remplacé d'un bloc depuis la base (restauration, ou son annulation). La base reste :
 *   l'état restauré est un changement de cet appareil, qui l'emporte sur ce que les autres n'ont pas touché depuis, sans effacer ce
 *   qu'ils ont fait entre-temps. Mais la sauvegarde peut venir d'un autre appareil ou du coffre, et porter ce que le serveur a déjà :
 *   à la fusion suivante, une même avancée des deux côtés ne compte qu'une fois (voir `mergeSharedData`).
 *
 * Sans base, la fusion est une réunion : rien n'est retiré. Supprimer le profil ou effacer l'appareil l'emporte (clé d'un enfant) ;
 * la sauvegarde ne l'emporte jamais.
 */

import type { SharedData } from './sharedStateMerge';
import { browserLocalStorage, childStorageKey, SHARED_STATE_KEY } from './storageKeys';

export interface SharedBase {
  /** Clé de l'enfant dans la liste famille (`default`, `dest-…`). */
  child: string;
  /** Identifiant du document du serveur. */
  state: string;
  /** Version du document (1 ou plus). */
  revision: number;
  data: SharedData;
}

export interface SharedPending {
  child: string;
  writer: string;
  /** Version du document dont l'envoi part (0 : aucune). Arrivé, il a produit la suivante. */
  from: number;
  data: SharedData;
}

export interface SharedRecord {
  base: SharedBase | null;
  pending: SharedPending | null;
  restored: boolean;
}

const EMPTY: SharedRecord = { base: null, pending: null, restored: false };

function isSharedData(raw: unknown): raw is SharedData {
  return typeof raw === 'object' && raw !== null && !Array.isArray(raw) &&
    Object.values(raw).every((value) => typeof value === 'string');
}

function readBaseField(raw: unknown): SharedBase | null {
  const base = raw as Partial<SharedBase> | null;
  if (!base || typeof base.child !== 'string' || typeof base.state !== 'string' || !base.state ||
      !Number.isSafeInteger(base.revision) || (base.revision ?? 0) < 1 || !isSharedData(base.data)) return null;
  return { child: base.child, state: base.state, revision: base.revision as number, data: base.data };
}

function readPendingField(raw: unknown): SharedPending | null {
  const pending = raw as Partial<SharedPending> | null;
  if (!pending || typeof pending.child !== 'string' || typeof pending.writer !== 'string' || !Number.isSafeInteger(pending.from) ||
      (pending.from ?? -1) < 0 || !isSharedData(pending.data)) return null;
  return { child: pending.child, writer: pending.writer, from: pending.from as number, data: pending.data };
}

export function readSharedRecord(profileId: string): SharedRecord {
  try {
    const raw = browserLocalStorage()?.getItem(childStorageKey(SHARED_STATE_KEY, profileId));
    if (!raw) return EMPTY;
    const parsed = JSON.parse(raw) as { base?: unknown; pending?: unknown; restored?: unknown } | null;
    return { base: readBaseField(parsed?.base), pending: readPendingField(parsed?.pending), restored: parsed?.restored === true };
  } catch {
    return EMPTY;
  }
}

/** La base seule (`null` : aucune). */
export function readSharedBase(profileId: string): SharedBase | null {
  return readSharedRecord(profileId).base;
}

/** Ce profil a déjà échangé son état avec la famille (sans relire la base, qui peut peser un mégaoctet). */
export function hasSharedState(profileId: string): boolean {
  try {
    return Boolean(browserLocalStorage()?.getItem(childStorageKey(SHARED_STATE_KEY, profileId)));
  } catch {
    return false;
  }
}

/**
 * `false` : le stockage refuse (plein). Tout est alors oublié : sans base ni envoi en attente, la prochaine fusion est une réunion,
 * qui ne retire rien et ne compte rien deux fois.
 */
export function writeSharedRecord(profileId: string, record: Partial<SharedRecord>): boolean {
  const storage = browserLocalStorage();
  if (!storage) return false;
  const key = childStorageKey(SHARED_STATE_KEY, profileId);
  const value = { ...EMPTY, ...record };
  try {
    if (!value.base && !value.pending) storage.removeItem(key);
    else storage.setItem(key, JSON.stringify(value.restored ? value : { base: value.base, pending: value.pending }));
    return true;
  } catch {
    forgetSharedBase(profileId);
    return false;
  }
}

/** Oublie tout : la prochaine fusion sera une réunion. */
export function forgetSharedBase(profileId: string): void {
  try {
    browserLocalStorage()?.removeItem(childStorageKey(SHARED_STATE_KEY, profileId));
  } catch {
    // Le stockage ne répond plus.
  }
}

/**
 * L'état de ce profil vient d'être remplacé d'un bloc (restauration, ou son annulation) : la base reste, la fusion suivante le
 * sait. Sans base, rien à retenir (la fusion suivante est une réunion).
 */
export function markSharedRestore(profileId: string): void {
  const record = readSharedRecord(profileId);
  if (record.base && !record.restored) writeSharedRecord(profileId, { ...record, restored: true });
}
