'use client';

/**
 * Le carnet de tampons de l'enfant (persisté dans le navigateur, un carnet par enfant, comme les leçons
 * et les astuces). On y range les tampons dérivés de ce que l'enfant a réellement fait : un tampon rangé
 * n'est jamais retiré, même si la source disparaît (mission supprimée, astuce relâchée…).
 *
 * `fresh` : les tampons que l'enfant n'a pas encore découverts. Ils servent à la petite carte
 * « Nouveau tampon dans ton carnet » de Ma Base, jamais à une fenêtre pendant le travail.
 * `milestonesNew` : les paliers qui viennent de s'ouvrir (extras à choisir), annoncés sur la même carte.
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { childJSONStorage, registerChildStore } from '@/stores/childStorage';
import { CHILD_STORAGE_KEYS } from '@/stores/storageKeys';
import type { ResolvedUnivers } from '@/ui/univers';
import { openMilestones, type RewardKind } from './milestones';
import { mergeStamps, type DerivedStamp, type StoredStamp } from './stamps';

/** Au plus ce nombre de tampons « nouveaux » est retenu (les plus récents). */
const FRESH_LIMIT = 24;

interface StampBookState {
  stamps: Record<string, StoredStamp>;
  /** Identifiants des tampons pas encore découverts, du plus ancien au plus récent. */
  fresh: string[];
  /** Vrai après le premier relevé : ce qui existait déjà ce jour-là n'est pas annoncé comme « nouveau ». */
  opened: boolean;
  /** Vrai si le carnet s'est ouvert avec des tampons déjà dedans : une seule carte d'accueil, puis plus rien. */
  welcome: boolean;
  /** Paliers déjà ouverts lors d'un relevé précédent (jamais annoncés deux fois). */
  milestonesSeen: RewardKind[];
  /** Paliers qui viennent de s'ouvrir et que l'enfant n'a pas encore vus. */
  milestonesNew: RewardKind[];

  /**
   * Range les tampons dérivés (idempotent) ; `today` = jour local AAAA-MM-JJ ; `universId` = l'univers du moment, que garde chaque tampon
   * vu arriver (un souvenir garde l'univers du jour où il a été gagné : Tome 14, K7).
   */
  absorb: (derived: readonly DerivedStamp[], today: string, universId?: ResolvedUnivers) => void;
  /** L'enfant a vu ses nouveaux tampons (ou fermé la carte). */
  dismissFresh: () => void;
}

export const useStampBook = create<StampBookState>()(
  persist(
    (set, get) => ({
      stamps: {},
      fresh: [],
      opened: false,
      welcome: false,
      milestonesSeen: [],
      milestonesNew: [],

      absorb: (derived, today, universId) => {
        const state = get();
        const { stamps, added } = mergeStamps(state.stamps, derived, today, !state.opened, universId);
        // Rien de neuf : aucune écriture (le middleware de sauvegarde réécrit à chaque `set`).
        if (state.opened && stamps === state.stamps) return;
        const open = openMilestones(Object.keys(stamps).length).map((m) => m.kind);
        if (!state.opened) {
          // Premier relevé : les tampons déjà gagnés (et les paliers qu'ils ouvrent) sont rangés sans être
          // annoncés un par un ; une seule carte d'accueil les mentionne.
          set({ stamps, opened: true, fresh: [], welcome: added.length > 0, milestonesSeen: open, milestonesNew: [] });
          return;
        }
        const opened = open.filter((kind) => !state.milestonesSeen.includes(kind));
        set({
          stamps,
          fresh: [...state.fresh, ...added].slice(-FRESH_LIMIT),
          milestonesSeen: open,
          milestonesNew: [...state.milestonesNew, ...opened],
        });
      },

      dismissFresh: () =>
        set((state) =>
          state.fresh.length === 0 && !state.welcome && state.milestonesNew.length === 0
            ? state
            : { fresh: [], welcome: false, milestonesNew: [] }
        ),
    }),
    {
      name: CHILD_STORAGE_KEYS.carnet,
      version: 1,
      storage: childJSONStorage<StampBookState>(),
    }
  )
);

registerChildStore(useStampBook);
