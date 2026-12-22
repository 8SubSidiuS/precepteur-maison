/**
 * « Refaire la rencontre » (depuis Mon espace) : on garde une trace très courte en session pour que
 * /bienvenue saute l'étape du parent. Le `ChildGate` renvoie vers /bienvenue dès que le profil n'est plus
 * « accueilli » : un paramètre d'URL se perdrait dans cette redirection, la session non.
 */

import { childSessionStorage } from '@/stores/childStorage';
import { CHILD_STORAGE_KEYS } from '@/stores/storageKeys';

/** Clé de base ; stockée par enfant (`precepteur-rencontre-enfant@<profil>`) en sessionStorage. */
export const RESTART_HINT_KEY = CHILD_STORAGE_KEYS.rencontre;

/** Appelé juste avant `restartWelcome()`. Sans stockage, la rencontre démarre par l'étape du parent. */
export function markRestartFromMoi(): void {
  void childSessionStorage.setItem(RESTART_HINT_KEY, '1');
}

/** Lecture sans effet de bord (sûre dans un initialiseur d'état, même rejoué en développement). */
export function peekRestartHint(): boolean {
  return childSessionStorage.getItem(RESTART_HINT_KEY) !== null;
}

export function clearRestartHint(): void {
  void childSessionStorage.removeItem(RESTART_HINT_KEY);
}
