'use client';

/**
 * Quelles compétences du Permis PC l'enfant a déjà ouvertes, pour que le bouton principal de la carte
 * dise « Commencer » quand elle n'y a jamais touché et « Continuer » quand elle y est déjà passée.
 * Mémoire locale, une par enfant (la progression du Précepteur, elle, ne connaît que les réussites).
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { childJSONStorage, registerChildStore } from '@/stores/childStorage';
import { CHILD_STORAGE_KEYS } from '@/stores/storageKeys';

/** Clé de base : toutes les clés d'un enfant commencent par `precepteur-` et finissent par `@<profil>`. */
export const DOJO_ATTEMPTS_KEY = CHILD_STORAGE_KEYS.dojoEssais;

interface DojoAttemptsState {
  /** Compétences ouvertes au moins une fois. */
  attempted: Record<string, true>;
  markAttempted: (skillId: string) => void;
}

/** Ne garde que des identifiants de compétence bien formés (ce qui vient du disque peut être abîmé). */
function sanitize(value: unknown): Record<string, true> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const clean: Record<string, true> = {};
  for (const [id, flag] of Object.entries(value as Record<string, unknown>)) {
    if (flag === true && /^dojo-\d-\d$/.test(id)) clean[id] = true;
  }
  return clean;
}

export const useDojoAttempts = create<DojoAttemptsState>()(
  persist(
    (set) => ({
      attempted: {},
      markAttempted: (skillId) =>
        set((state) => (state.attempted[skillId] ? state : { attempted: { ...state.attempted, [skillId]: true } })),
    }),
    {
      name: DOJO_ATTEMPTS_KEY,
      version: 1,
      storage: childJSONStorage<DojoAttemptsState>(),
      merge: (persisted, current) => ({
        ...current,
        attempted: sanitize((persisted as Partial<DojoAttemptsState> | undefined)?.attempted),
      }),
    }
  )
);

registerChildStore(useDojoAttempts);

/** « Commencer » tant que la compétence n'a jamais été ouverte, « Continuer » ensuite. */
export function startOrContinue(attempted: boolean): 'Commencer' | 'Continuer' {
  return attempted ? 'Continuer' : 'Commencer';
}
