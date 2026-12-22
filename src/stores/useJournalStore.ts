'use client';

/**
 * Journal des séances de l'enfant actif (Tome 3 §3.2, Tome 7 §5.2) : la mémoire locale qui nourrit les
 * courbes et le résumé de la semaine de l'Espace Parents. Un journal par enfant, rangé sous
 * `precepteur-journal@<profil>` comme tout le reste (voir `childStorage.ts`) : changer de profil le remet
 * à neuf puis le relit, « Effacer les données » et la suppression d'un profil le retrouvent d'eux-mêmes.
 *
 * Il ne dépend ni du store pédagogique ni d'aucun écran : les flux de l'enfant l'alimentent par de
 * petits appels discrets (`recordJournal`), les agrégats le relisent (`journalAggregates.ts`).
 */

import { create } from 'zustand';
import { CURRENT_CRAN_SEMANTICS, readCranSemantics } from './cranSemantics';
import { persist } from 'zustand/middleware';
import { eveningDayKey } from '@/engines/daily-life/day-clock';
import { childJSONStorage, registerChildStore } from './childStorage';
import { createForeignHold } from './foreignRecords';
import {
  isDay,
  isJournalEvent,
  pruneDays,
  pruneEvents,
  pruneReferenceDay,
  sanitizeDays,
  sanitizeEvents,
  type JournalEvent,
  type JournalEventBody,
} from './journalEvents';
import { isRecord } from './persistedShape';
import { CHILD_STORAGE_KEYS } from './storageKeys';
import { useFamilyStore } from './useFamilyStore';

/** Les événements d'un genre que cette version ne connaît pas (écrits par une version plus récente) : gardés, jamais comptés ni montrés. */
const foreign = createForeignHold();

/** Qui a mis une soirée de côté : le parent (Espace Parents) ou l'enfant (« Ne pas compter ce soir »). */
export type QuarantineAuthor = 'parent' | 'enfant';

interface PersistedJournal {
  events: JournalEvent[];
  /** Jours (AAAA-MM-JJ) dont la soirée « ne compte pas » : leurs événements restent mais sont ignorés des agrégats. */
  quarantinedDays: string[];
  /**
   * Parmi `quarantinedDays`, les soirées que le PARENT a mises de côté : l'enfant ne peut pas les reprendre en compte (il les voit comme
   * une information). Une soirée absente d'ici (les journaux d'avant ce champ aussi) est celle de l'enfant : lui, et le parent, peuvent la défaire.
   */
  parentQuarantinedDays: string[];
}

interface JournalState extends PersistedJournal {
  /**
   * Ajoute un événement daté (de la soirée en cours par défaut : jusqu'à 4 h du matin, c'est encore celle de la veille,
   * voir `eveningDayKey`) ; sans profil actif, rien n'est enregistré.
   */
  record: (event: JournalEventBody, day?: string) => void;
  /**
   * Met une soirée en quarantaine (ou la reprend en compte). Réversible. Celui qui la met de côté est mémorisé (`by`) : l'enfant ne reprend
   * pas en compte une soirée que le parent a mise de côté (sans effet), le parent reprend toutes les soirées.
   */
  setDayQuarantined: (day: string, quarantined: boolean, by?: QuarantineAuthor) => void;
  /**
   * Efface les séances de cet enfant. La soirée EN COURS mise de côté le reste : « Soirée mise de côté » est un réglage de ce soir
   * (l'interrupteur du Laboratoire le lit ici), pas une séance : l'effacer ferait compter la suite de la soirée alors qu'il dit le contraire.
   */
  clear: () => void;
}

export const useJournalStore = create<JournalState>()(
  persist(
    (set) => ({
      events: [],
      quarantinedDays: [],
      parentQuarantinedDays: [],

      record: (event, day) => {
        // Sans profil actif, il n'y a personne à qui rattacher la séance.
        if (!useFamilyStore.getState().activeProfileId) return;
        const d = day ?? eveningDayKey(new Date());
        // Une étape reprise peut encore utiliser un ancien cran ambigu : conserver sa provenance.
        // Seuls les enregistreurs sans provenance explicite utilisent l'échelle actuelle par défaut.
        const observed = event.k === 'st'
          ? { ...event, cs: event.cs === undefined ? CURRENT_CRAN_SEMANTICS : readCranSemantics(event.cs) }
          : event;
        set((state) => ({
          events: pruneEvents([...state.events, { ...observed, d } as JournalEvent], pruneReferenceDay(state.events, d)),
        }));
      },

      setDayQuarantined: (day, quarantined, by = 'parent') => {
        if (!useFamilyStore.getState().activeProfileId) return;
        set((state) => {
          const has = state.quarantinedDays.includes(day);
          if (quarantined === has) return state;
          // Une soirée que le parent a mise de côté ne se reprend pas en compte depuis l'espace de l'enfant.
          if (!quarantined && by === 'enfant' && state.parentQuarantinedDays.includes(day)) return state;
          const reference = pruneReferenceDay(state.events, day);
          const next = quarantined ? [...state.quarantinedDays, day] : state.quarantinedDays.filter((d) => d !== day);
          const byParent = quarantined
            ? by === 'parent'
              ? [...state.parentQuarantinedDays, day]
              : state.parentQuarantinedDays
            : state.parentQuarantinedDays.filter((d) => d !== day);
          return { quarantinedDays: pruneDays(next, reference), parentQuarantinedDays: pruneDays(byParent, reference) };
        });
      },

      clear: () =>
        set((state) => {
          // « Effacer le journal » efface tout, y compris ce que cette version ne sait pas lire : rien ne revient d'une version plus récente.
          foreign.begin();
          const tonight = eveningDayKey(new Date());
          const keep = state.quarantinedDays.includes(tonight);
          return {
            events: [],
            quarantinedDays: keep ? [tonight] : [],
            parentQuarantinedDays: keep && state.parentQuarantinedDays.includes(tonight) ? [tonight] : [],
          };
        }),
    }),
    {
      name: CHILD_STORAGE_KEYS.journal,
      version: 1,
      // Une autre version : l'état est gardé tel quel (voir `useFamilyStore`) ; `merge` écarte ensuite ce qui est abîmé.
      migrate: (persisted) => persisted as PersistedJournal,
      storage: childJSONStorage<PersistedJournal>(),
      partialize: (state): PersistedJournal => ({
        events: foreign.withHeld('events', state.events),
        quarantinedDays: state.quarantinedDays,
        parentQuarantinedDays: state.parentQuarantinedDays,
      }),
      // Ce qui vient du disque n'est jamais cru sur parole : un événement abîmé est écarté, pas affiché.
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Partial<PersistedJournal>;
        foreign.begin();
        // Un événement bien daté mais d'un genre inconnu vient d'une version plus récente : il reste sur le disque (un événement
        // abîmé, sans jour valide, ou daté d'une horloge déréglée, n'est pas gardé).
        if (Array.isArray(saved.events)) {
          foreign.holdItems(
            'events',
            saved.events.filter((event) => isRecord(event) && isDay(event.d) && typeof event.k === 'string' && !isJournalEvent(event))
          );
        }
        const quarantinedDays = sanitizeDays(saved.quarantinedDays);
        // Un journal d'avant ce champ n'a pas de soirée « du parent » : toutes sont celles de l'enfant, comme avant.
        const parentQuarantinedDays = sanitizeDays(saved.parentQuarantinedDays).filter((day) => quarantinedDays.includes(day));
        return { ...current, events: sanitizeEvents(saved.events), quarantinedDays, parentQuarantinedDays };
      },
    }
  )
);

registerChildStore(useJournalStore);

/* ---------- Appels discrets pour les flux de l'enfant ---------- */

/** Enregistre un événement dans le journal de l'enfant actif. Ne lève jamais d'erreur : le journal ne doit rien casser. */
export function recordJournal(event: JournalEventBody, day?: string): void {
  try {
    useJournalStore.getState().record(event, day);
  } catch {
    // Le suivi est un plus : une erreur de stockage ne doit jamais gêner l'enfant.
  }
}

/**
 * « Ce soir ne compte pas » : la soirée en cours sort (ou revient) dans les agrégats. Le journal date ses événements de la
 * soirée (voir `record`) : avant 4 h du matin, c'est celle de la veille, et ce qui s'est fait depuis minuit en fait partie.
 * Le jour de calendrier qui commence n'est donc jamais touché : sa vraie soirée, plus tard, compte.
 */
export function markTodayQuarantined(quarantined: boolean, by: QuarantineAuthor = 'parent', day?: string): void {
  try {
    useJournalStore.getState().setDayQuarantined(day ?? eveningDayKey(new Date()), quarantined, by);
  } catch {
    // idem
  }
}

/** La soirée en cours est-elle mise de côté ? C'est le journal qui le dit : il est enregistré, l'interrupteur du Laboratoire le suit. */
export function isEveningQuarantined(now: Date = new Date()): boolean {
  return useJournalStore.getState().quarantinedDays.includes(eveningDayKey(now));
}

/** La soirée en cours a-t-elle été mise de côté par le PARENT (l'enfant ne peut alors pas la reprendre en compte) ? */
export function isEveningQuarantinedByParent(now: Date = new Date()): boolean {
  return useJournalStore.getState().parentQuarantinedDays.includes(eveningDayKey(now));
}

/** Pour l'écran de l'enfant : la soirée en cours est-elle mise de côté par le parent ? */
export function useEveningQuarantinedByParent(): boolean {
  const days = useJournalStore((s) => s.parentQuarantinedDays);
  return days.includes(eveningDayKey(new Date()));
}
