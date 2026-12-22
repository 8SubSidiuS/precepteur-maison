'use client';

/**
 * Le signal de stockage refusé (`storageHealth.ts`) pour l'interface : `refused` vaut `true` tant qu'une écriture de
 * l'appareil a été refusée par le navigateur (stockage plein ou bloqué) et n'a pas été refaite. À afficher aux parents
 * (bandeau de l'Espace Parents, à côté de `UpdateBanner`, et section « Sauvegarde » des Réglages), pas à l'enfant.
 */

import { useSyncExternalStore } from 'react';
import { getStorageHealth, subscribeStorageHealth, type StorageHealth } from './storageHealth';

const SERVER_SNAPSHOT: StorageHealth = { refused: false, keys: [], sinceUtc: null, earlier: null };

export function useStorageHealth(): StorageHealth {
  return useSyncExternalStore(subscribeStorageHealth, getStorageHealth, () => SERVER_SNAPSHOT);
}
