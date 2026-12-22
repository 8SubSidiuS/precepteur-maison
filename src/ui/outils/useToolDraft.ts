'use client';

/**
 * Le travail en cours dans un outil, gardé pour l'enfant (un brouillon par outil et par enfant, dans le navigateur).
 * Un enfant quitte souvent un outil pour relire sa consigne, puis revient : il retrouve son calcul,
 * sa figure ou son texte là où il les a laissés, au lieu d'une page vide.
 *
 * Usage : `const [draft, setDraft, clearDraft] = useToolDraft('operations', INITIAL, isOperationsDraft);`
 * - la clé est libre (une par outil, ou par sous-outil : 'geometrie/feuille') ;
 * - `isValid` protège contre un brouillon d'une ancienne version : s'il ne passe pas, on repart de `initial` ;
 * - rien n'est envoyé ailleurs, jamais.
 */

import { gameKey, recoverIsland } from '@/engines/piko/game';
import { migrateSketchDrafts } from '@/stores/backupFormat';
import { useCallback } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { childJSONStorage, registerChildStore } from '@/stores/childStorage';
import { CHILD_STORAGE_KEYS } from '@/stores/storageKeys';

/** Taille maximale d'un brouillon sérialisé (une figure ou un texte collé ne doit pas remplir le stockage). */
export const TOOL_DRAFT_MAX_CHARS = 60_000;

interface ToolDraftState {
  drafts: Record<string, unknown>;
  setDraft: (key: string, value: unknown) => void;
  clearDraft: (key: string) => void;
}

export const useToolDraftStore = create<ToolDraftState>()(
  persist(
    (set) => ({
      drafts: {},
      setDraft: (key, value) =>
        set((state) => {
          let size = 0;
          try {
            size = JSON.stringify(value)?.length ?? 0;
          } catch {
            return state;
          }
          if (size > TOOL_DRAFT_MAX_CHARS) return state;
          if (key.startsWith('revision/')) {
            // Les sélections abandonnées ne doivent pas grossir le profil chaque soir.
            const drafts = {...state.drafts};
            delete drafts[key];
            const previous = Object.keys(drafts).filter(k=>k.startsWith('revision/'));
            for (const old of previous.slice(0,Math.max(0,previous.length-11))) delete drafts[old];
            drafts[key]=value;
            return {drafts};
          }
          return { drafts: { ...state.drafts, [key]: value } };
        }),
      clearDraft: (key) =>
        set((state) => {
          if (!(key in state.drafts)) return state;
          const next = { ...state.drafts };
          delete next[key];
          return { drafts: next };
        }),
    }),
    {
      name: CHILD_STORAGE_KEYS.outils,
      version: 1,
      storage: childJSONStorage<ToolDraftState>(),
      merge: (saved, current) => {
        const persisted = (saved as Partial<ToolDraftState> | undefined)?.drafts;
        if (!persisted || typeof persisted !== 'object' || Array.isArray(persisted)) return current;
        const drafts = migrateSketchDrafts(persisted);
        const island = Object.hasOwn(drafts, gameKey) ? recoverIsland(drafts[gameKey]) : null;
        return { ...current, drafts: island && island !== drafts[gameKey] ? { ...drafts, [gameKey]: island } : drafts };
      },
      partialize: (state) => ({ drafts: state.drafts }) as ToolDraftState,
    }
  )
);

registerChildStore(useToolDraftStore);

/** Deux valeurs sont-elles identiques une fois écrites en JSON (c'est ainsi qu'elles sont gardées) ? */
function sameJson(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

/**
 * Lit et écrit le brouillon `key`. Renvoie `initial` tant qu'aucun brouillon valide n'existe.
 * `setDraft` accepte une valeur ou une fonction de mise à jour, comme `useState`.
 */
export function useToolDraft<T>(
  key: string,
  initial: T,
  isValid?: (value: unknown) => value is T
): [T, (next: T | ((prev: T) => T)) => void, () => void] {
  const stored = useToolDraftStore((s) => s.drafts[key]);
  const value: T = stored === undefined ? initial : isValid && !isValid(stored) ? initial : (stored as T);

  const set = useCallback(
    (next: T | ((prev: T) => T)) => {
      const store = useToolDraftStore.getState();
      const raw = store.drafts[key];
      const prev: T = raw === undefined ? initial : isValid && !isValid(raw) ? initial : (raw as T);
      const resolved = typeof next === 'function' ? (next as (p: T) => T)(prev) : next;
      // Revenir à l'état du départ (« Recommencer », la vue d'origine) n'est plus un travail à garder : sans cela,
      // l'accueil afficherait encore « Ton travail t'attend » pour un outil remis à zéro.
      if (sameJson(resolved, initial)) store.clearDraft(key);
      else store.setDraft(key, resolved);
    },
    // `initial` et `isValid` sont des constantes du module appelant.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key]
  );

  const clear = useCallback(() => useToolDraftStore.getState().clearDraft(key), [key]);
  return [value, set, clear];
}
