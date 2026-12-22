'use client';

/**
 * Comment nommer l'enfant suivi dans une phrase adressée au parent. Un profil qui vient d'être ajouté n'a pas encore de
 * prénom (la rencontre le recueille) : on dit alors « votre enfant », jamais une phrase trouée (« les repères de  »).
 */

import { useProfileStore } from '@/stores/useProfileStore';

/** Ce qu'on dit à la place du prénom tant qu'un profil n'en a pas. */
export const UNNAMED_CHILD = 'votre enfant';

export function childLabelOf(name: string | null | undefined): string {
  return name?.trim() || UNNAMED_CHILD;
}

/** Prénom de l'enfant suivi, ou « votre enfant » s'il n'en a pas encore. */
export function useChildLabel(): string {
  return childLabelOf(useProfileStore((s) => s.childName));
}
