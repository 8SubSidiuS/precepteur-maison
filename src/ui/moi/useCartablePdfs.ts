'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { cartableRepository, getCartableRevision, subscribeCartableChanges, type StoredPdfMetadata } from '@/stores/cartable';
import { useFamilyStore } from '@/stores/useFamilyStore';

/** Une lecture tardive ne peut jamais remplir le cartable d'un autre profil. */
export function useCartablePdfs() {
  const ownerId = useFamilyStore((s) => s.activeProfileId);
  const revision = useSyncExternalStore(subscribeCartableChanges, getCartableRevision, () => 0);
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState<{
    ownerId: string | null; files: StoredPdfMetadata[]; loading: boolean; error: string | null;
  }>({ ownerId: null, files: [], loading: true, error: null });
  const reload = useCallback(() => setRetry((n) => n + 1), []);

  useEffect(() => {
    let active = true;
    // Invalide aussi un aller-retour de profil effectué dans le même rendu React.
    const unsubscribe = useFamilyStore.subscribe((next, previous) => {
      if (next.activeProfileId !== previous.activeProfileId) {
        active = false;
        setRetry((n) => n + 1);
      }
    });
    setState({ ownerId, files: [], loading: Boolean(ownerId), error: null });
    if (ownerId) {
      cartableRepository.list(ownerId).then(
        (files) => {
          if (active && useFamilyStore.getState().activeProfileId === ownerId) {
            setState({ ownerId, files, loading: false, error: null });
          }
        },
        () => {
          if (active && useFamilyStore.getState().activeProfileId === ownerId) {
            setState({ ownerId, files: [], loading: false, error: 'Je n’ai pas pu lire les PDF du cartable. Réessaie dans un instant.' });
          }
        }
      );
    }
    return () => { active = false; unsubscribe(); };
  }, [ownerId, revision, retry]);

  return { ...(state.ownerId === ownerId ? state : { files: [], loading: Boolean(ownerId), error: null }), ownerId, reload };
}
