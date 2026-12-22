'use client';

/**
 * Clé d'enfant avec laquelle un profil part au coffre de la famille. C'est celle que la synchronisation des devoirs utilise déjà
 * pour ce profil (`syncRecipients.ts`) : le coffre est cloisonné par enfant comme les devoirs, un appareil de l'enfant n'y range que
 * pour les clés que le serveur lui a confirmées.
 */

import { firmSyncChildKey, resolveSyncChildKey, syncLinkOf } from '@/stores/syncRecipients';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { fetchSyncFamily } from './client';

/**
 * La clé que le parent a choisie pour ce profil (`null` : « personne », ou profil inconnu), sans rien demander au réseau ;
 * `undefined` : aucun choix, la liste famille du serveur doit trancher (`resolveVaultChildKey`).
 */
export function firmVaultChildKey(profileId: string): string | null | undefined {
  const link = syncLinkOf(useFamilyStore.getState().profiles, profileId);
  return link ? firmSyncChildKey(link) : null;
}

/**
 * La clé de ce profil pour le coffre : `string`, ou `null` si le profil ne reçoit les devoirs d'aucun enfant (la copie part alors
 * sans clé, lisible des seuls parents) ; `undefined` si la liste famille est illisible et que le choix en dépend (on ne devine pas :
 * un appareil de l'enfant verrait sa copie refusée). `allowNetwork: false` (départ de la page) : la liste famille n'est pas demandée.
 */
export async function resolveVaultChildKey(
  profileId: string,
  childName: string,
  options: { allowNetwork?: boolean } = {}
): Promise<string | null | undefined> {
  const firm = firmVaultChildKey(profileId);
  if (firm !== undefined) return firm;
  if (options.allowNetwork === false) return undefined;
  const link = syncLinkOf(useFamilyStore.getState().profiles, profileId);
  if (!link) return null;
  const members = await fetchSyncFamily();
  return members === null ? undefined : resolveSyncChildKey(link, childName, members);
}
