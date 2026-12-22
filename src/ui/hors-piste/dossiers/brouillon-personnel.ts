'use client';

import { useSyncExternalStore } from 'react';
import { childLocalStorage, readChildValue, writeChildValue } from '@/stores/childStorage';
import { useFamilyStore } from '@/stores/useFamilyStore';

// Les textes privés restent dans le stockage du profil, hors du coffre familial.
const MODIFIE = 'precepteur-brouillon-personnel-modifie';
const notifier = () => window.dispatchEvent(new Event(MODIFIE));
function suivre(actualiser: () => void) {
  window.addEventListener('storage', actualiser);
  window.addEventListener(MODIFIE, actualiser);
  return () => {
    window.removeEventListener('storage', actualiser);
    window.removeEventListener(MODIFIE, actualiser);
  };
}

export function effacerTextePersonnel(cle: string) {
  void childLocalStorage.removeItem(cle);
  // Garder une copie vide pour la visite si le navigateur refuse la suppression.
  if (readChildValue(cle)) writeChildValue(cle, '');
  notifier();
}

export function useBrouillonPersonnel(cle: string, limite: number) {
  const profil = useFamilyStore(s => s.activeProfileId);
  const texte = useSyncExternalStore(suivre, () => (readChildValue(cle) ?? '').slice(0, limite), () => '');
  function garder(valeur: string) {
    if (!profil || useFamilyStore.getState().activeProfileId !== profil) return;
    if (!valeur) { effacerTextePersonnel(cle); return; }
    writeChildValue(cle, valeur.slice(0, limite));
    notifier();
  }
  return { texte, garder };
}
