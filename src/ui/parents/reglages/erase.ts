/**
 * Effacement des données locales de l’appareil (registre de la famille et données de chaque enfant).
 * Fonction pure côté stockage : testable sans navigateur.
 */

import type { PersistStorage } from 'zustand/middleware';
import { CHILD_STORAGE_KEYS, FAMILY_STORAGE_KEY } from '@/stores/storageKeys';

/** Clés de base des stores persistés (les données d'un enfant sont suffixées par `@<profil>`). */
export const PROFILE_STORAGE_KEY = CHILD_STORAGE_KEYS.profil;
export const PROGRESS_STORAGE_KEY = CHILD_STORAGE_KEYS.progression;
export const ERASED_KEYS = [FAMILY_STORAGE_KEY, PROFILE_STORAGE_KEY, PROGRESS_STORAGE_KEY] as const;

/** Stockage « muet » : une fois branché, plus aucun état ne se réécrit sur le disque. */
export function createSilentStorage<S>(): PersistStorage<S> {
  return {
    getItem: () => null,
    setItem: () => undefined,
    removeItem: () => undefined,
  };
}

/** Toutes les clés de l'application (famille, puis profil, progression, leçons, astuces… de chaque enfant). */
export function allPrecepteurKeys(storage: Pick<Storage, 'length' | 'key'>): string[] {
  const keys = new Set<string>(ERASED_KEYS);
  try {
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key?.startsWith('precepteur-')) keys.add(key);
    }
  } catch {
    // stockage indisponible : on garde les clés connues
  }
  return Array.from(keys);
}

/** Supprime les clés données ; renvoie celles qui ont réellement été retirées. */
export function eraseDeviceData(
  storage: Pick<Storage, 'removeItem' | 'getItem'>,
  keys: readonly string[] = ERASED_KEYS
): string[] {
  const removed: string[] = [];
  for (const key of keys) {
    try {
      if (storage.getItem(key) !== null) removed.push(key);
      storage.removeItem(key);
    } catch {
      // stockage indisponible : rien à effacer
    }
  }
  return removed;
}
