'use client';

/**
 * « Je garde l'astuce » : les astuces que l'enfant a choisi de garder après un débriefing.
 * Persistées dans le navigateur, par enfant (aucune sanction, aucune échéance) et relues sur l'écran « Ma copie ».
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { childJSONStorage, registerChildStore } from '@/stores/childStorage';
import { isRecord, repairToTemplate } from '@/stores/persistedShape';
import { CHILD_STORAGE_KEYS } from '@/stores/storageKeys';
import type { SubjectBridgeColor } from '@/ai/schemas/monoconsigne.schema';

export interface KeptTip {
  copyId: string;
  subject: SubjectBridgeColor;
  /** Titre court du contrôle d'où vient l'astuce. */
  title: string;
  text: string;
  keptAt: string;
}

interface KeptTipsState {
  tips: Record<string, KeptTip>;
  keep: (tip: Omit<KeptTip, 'keptAt'>) => void;
  release: (copyId: string) => void;
}

export const useKeptTips = create<KeptTipsState>()(
  persist(
    (set) => ({
      tips: {},
      keep: (tip) =>
        set((state) => ({
          tips: { ...state.tips, [tip.copyId]: { ...tip, keptAt: new Date().toISOString() } },
        })),
      release: (copyId) =>
        set((state) => {
          const { [copyId]: _removed, ...tips } = state.tips;
          return { tips };
        }),
    }),
    {
      name: CHILD_STORAGE_KEYS.astuces,
      version: 1,
      storage: childJSONStorage<KeptTipsState>(),
      merge: (saved, current) => {
        if (!isRecord(saved) || !isRecord(saved.tips)) return current;
        const tips: Record<string, KeptTip> = Object.create(null);
        for (const [copyId, entry] of Object.entries(saved.tips)) {
          if (!copyId || !isRecord(entry) || typeof entry.text !== 'string') continue;
          const template: KeptTip = { copyId, text: entry.text, subject: 'GRIS_AUTRE', title: '', keptAt: '' };
          tips[copyId] = { ...repairToTemplate(entry, template), copyId };
        }
        return { ...current, tips };
      },
    }
  )
);

registerChildStore(useKeptTips);
