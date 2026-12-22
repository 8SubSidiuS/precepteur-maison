'use client';

/**
 * Profil de démonstration « l’enfant » (niveau collège), activable depuis les réglages parents.
 * Module à part : la graine de démonstration n'est chargée que là où on peut l'ouvrir.
 */

import { activateProfile } from './profiles';
import { createNeutralProgressState } from './seeds/neutral';
import { ATELIER_GENERATION_KEY, browserLocalStorage, CHILD_STORAGE_KEYS, childStorageKey } from './storageKeys';
import { DEMO_PROFILE_ID, useFamilyStore } from './useFamilyStore';
import { usePrecepteurStore } from './usePrecepteurStore';
import { useProfileStore } from './useProfileStore';
import { scheduleProjectOwnerReactivation } from './projects/deletion';
import { newProjectIdentifier } from './projects/types';
import { scheduleCartableOwnerReactivation } from './cartable/deletion';

/**
 * Ouvre le profil de démonstration (l’enfant, niveau collège). Créé et semé au premier appel ; ensuite,
 * il garde sa propre progression comme n'importe quel profil. Il ne touche jamais aux autres enfants.
 */
export function openDemoProfile(): void {
  const family = useFamilyStore.getState();
  if (!family.profiles.some((p) => p.id === DEMO_PROFILE_ID)) {
    const createdAt = new Date().toISOString();
    const atelierGeneration = newProjectIdentifier();
    try {
      browserLocalStorage()?.setItem(childStorageKey(ATELIER_GENERATION_KEY, DEMO_PROFILE_ID), atelierGeneration);
    } catch { /* La démonstration reste accessible en mémoire. */ }
    family.addProfileEntry({ id: DEMO_PROFILE_ID, createdAt, demo: true, atelierGeneration });
    scheduleProjectOwnerReactivation(DEMO_PROFILE_ID);
    scheduleCartableOwnerReactivation(DEMO_PROFILE_ID);
  }
  activateProfile(DEMO_PROFILE_ID);
  const seeded = browserLocalStorage()?.getItem(childStorageKey(CHILD_STORAGE_KEYS.progression, DEMO_PROFILE_ID));
  if (!seeded) {
    useProfileStore.setState({childName:'Démo', gradeLevel:'6e', hasCompletedWelcome:true, readAloudOn:false});
    usePrecepteurStore.setState(createNeutralProgressState({learnerName:'Démo',gradeLevel:'6e'}));
  }
}
