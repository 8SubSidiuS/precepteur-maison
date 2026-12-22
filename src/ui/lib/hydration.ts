'use client';

/**
 * « Les stores de la famille et du profil actif sont-ils relus ? » pour les portes de l'espace de l'enfant et de l'Espace Parents.
 *
 * `useProfileHydrated` (stores) démarre à faux et ne passe à vrai que dans un effet : à chaque entrée dans une porte déjà relue (de Ma
 * base vers une mission, une leçon, le Dojo, et au retour : chaque groupe de routes a sa porte), l'écran d'attente de la mascotte
 * s'affichait un instant avant la page, alors que les stores étaient relus depuis longtemps. Ici, `useSyncExternalStore` : au rendu
 * d'hydratation (page chargée), React utilise l'instantané du serveur (faux, comme le HTML rendu) puis relit l'état réel ; à un
 * montage côté client seul (navigation), l'état réel est lu tout de suite. Pendant un changement de profil, la relecture est synchrone (un
 * stockage synchrone) : aucun rendu ne voit « faux ».
 */

import { useSyncExternalStore } from 'react';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { useProfileStore } from '@/stores/useProfileStore';

function subscribe(listener: () => void): () => void {
  // Sans stockage disponible (rendu serveur, tests), `persist` est absent : rien à attendre.
  const off = [
    useProfileStore.persist?.onHydrate(listener),
    useProfileStore.persist?.onFinishHydration(listener),
    useFamilyStore.persist?.onHydrate(listener),
    useFamilyStore.persist?.onFinishHydration(listener),
  ];
  return () => {
    for (const unsubscribe of off) unsubscribe?.();
  };
}

function hydratedNow(): boolean {
  return (useFamilyStore.persist?.hasHydrated() ?? true) && (useProfileStore.persist?.hasHydrated() ?? true);
}

export function useStoresHydrated(): boolean {
  return useSyncExternalStore(subscribe, hydratedNow, () => false);
}
