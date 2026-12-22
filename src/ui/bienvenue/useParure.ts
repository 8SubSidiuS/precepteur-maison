'use client';

/**
 * Ce que porte Cap, et de quelle couleur : une ÉCHARPE (Moussaillon, Navigateur) ou un ANNEAU (Hublot, 13 ans et plus). La couleur que
 * l'enfant choisit est celle de cette parure, jamais celle du pelage (naturel pour tous : Tome 11 § 1 révisé, Tome 14 C-02, K6). Les écrans
 * disent donc « Cap · écharpe Soleil » ou « Comme l'écharpe de Cap », et « anneau » au Hublot ; jamais « Cap · Soleil » ni « halo ».
 */

import { useProfileStore, type AccentId } from '@/stores/useProfileStore';
import { useAgeUi } from '@/ui/age';
import { resolveMascotStage } from '@/ui/mascotte/contract';
import { accentLabel } from './catalog';

export type NomParure = 'écharpe' | 'anneau';

/** Le nom de ce que Cap porte, selon l'allure qui s'affiche (celle de l'âge, ou celle que l'enfant a choisie). */
export function useNomParure(): NomParure {
  const look = useProfileStore((s) => s.mascotLook);
  const { companionStyle } = useAgeUi();
  return resolveMascotStage(look, companionStyle) === 'hublot' ? 'anneau' : 'écharpe';
}

/** « écharpe Soleil » ou « anneau Soleil » : la couleur de la parure de Cap, nommée avec elle. */
export function parureLabel(nom: NomParure, accent: AccentId): string {
  return `${nom} ${accentLabel(accent)}`;
}
