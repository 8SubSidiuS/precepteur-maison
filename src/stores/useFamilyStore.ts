'use client';

/**
 * Registre des profils enfants de cet appareil (Tome 6, gestion multi-enfants).
 * Seul ce qui est commun à la famille vit ici : la liste des profils, le profil actif et le code parent.
 * Les données de chaque enfant sont rangées sous des clés suffixées par son identifiant (voir
 * `childStorage.ts`). Pour créer, activer ou supprimer un profil, passer par `profiles.ts`, qui
 * réinitialise et relit aussi les stores de l'enfant.
 */

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { migrateLegacyChildStorage } from './legacyStorage';
import { keepSameShape } from './persistedShape';
import {
  browserLocalStorage,
  DEMO_PROFILE_ID,
  FAMILY_STORAGE_KEY,
  rebuildFamilyJson,
  tolerantStateStorage,
} from './storageKeys';

// Défini dans `storageKeys.ts` (sans dépendance au navigateur : le format de sauvegarde, importable
// côté serveur, doit pouvoir refuser ce profil) ; ré-exporté ici pour les écrans qui le connaissent déjà.
export { DEMO_PROFILE_ID };

export interface ChildProfileEntry {
  id: string;
  createdAt: string;
  /** Identité de cette installation du profil pour les secours d’Atelier. Jamais exportée. */
  atelierGeneration?: string;
  /** Profil de démonstration : ses données sont des exemples, jamais celles d'un enfant réel. */
  demo?: boolean;
  /**
   * Devoirs envoyés par la synchronisation que ce profil reçoit, choisis par un parent : clé d'un
   * enfant de la liste famille du serveur (la même sur tous ses appareils), `null` pour aucun.
   * Absent : pas encore choisi, la liste famille tranche (`resolveSyncChildKey`, `syncRecipients.ts`).
   */
  syncChildKey?: string | null;
  /** Profil qui recevait seul les devoirs `default` quand un autre enfant a été ajouté sur l'appareil. */
  syncLegacyDefault?: boolean;
}

export interface FamilyState {
  profiles: ChildProfileEntry[];
  /** `null` uniquement quand aucun profil n'existe encore sur l'appareil. */
  activeProfileId: string | null;
  /** Code de l'Espace Parents, commun à tous les enfants de l'appareil. */
  parentPin: string | null;
  /**
   * Coffre de la famille allumé sur CET appareil : une copie du profil actif est envoyée au serveur de
   * la famille (jamais ailleurs). Éteint par défaut ; propre à l'appareil, absent de toute sauvegarde.
   */
  serverBackup: boolean;

  setParentPin: (pin: string | null) => void;
  setServerBackup: (on: boolean) => void;
  /** Bas niveau : utiliser `createChildProfile` / `activateProfile` / `deleteProfile` (`profiles.ts`). */
  addProfileEntry: (entry: ChildProfileEntry) => void;
  removeProfileEntry: (id: string) => void;
  setActiveProfileId: (id: string | null) => void;
  /** Bas niveau : utiliser `setProfileSyncRecipient` / `keepSoleProfileOnDefault` (`syncRecipients.ts`). */
  patchProfileSync: (id: string, patch: Pick<ChildProfileEntry, 'syncChildKey' | 'syncLegacyDefault'>) => void;
}

let adoptingOtherTab = false;

// Les anciennes données (un seul enfant, clés sans suffixe) deviennent le premier profil, avant toute lecture.
{
  const storage = browserLocalStorage();
  if (storage) {
    try {
      migrateLegacyChildStorage(storage);
    } catch {
      // Stockage plein ou illisible : on démarre simplement sans profil.
    }
  }
}

export const useFamilyStore = create<FamilyState>()(
  persist(
    (set) => ({
      profiles: [],
      activeProfileId: null,
      parentPin: null,
      serverBackup: false,

      setParentPin: (parentPin) => set({ parentPin }),
      setServerBackup: (serverBackup) => set({ serverBackup }),
      addProfileEntry: (entry) =>
        set((state) =>
          state.profiles.some((p) => p.id === entry.id) ? state : { profiles: [...state.profiles, entry] }
        ),
      removeProfileEntry: (id) =>
        set((state) => ({
          profiles: state.profiles.filter((p) => p.id !== id),
          activeProfileId: state.activeProfileId === id ? null : state.activeProfileId,
        })),
      setActiveProfileId: (activeProfileId) => set({ activeProfileId }),
      patchProfileSync: (id, patch) =>
        set((state) => ({
          profiles: state.profiles.map((p) => (p.id === id ? { ...p, ...patch } : p)),
        })),
    }),
    {
      name: FAMILY_STORAGE_KEY,
      version: 1,
      // Une autre version (un bundle resté en cache qui lit ce qu'un plus récent a écrit) : on garde l'état tel quel.
      // Sans `migrate`, zustand le jette et le premier changement l'écrase : tous les enfants disparaissent des listes.
      migrate: (persisted) => persisted as FamilyState,
      // Sans stockage (rendu serveur, tests Node) : pas de persistance, comme avant.
      storage: createJSONStorage(() => {
        const storage = browserLocalStorage();
        if (!storage) throw new Error('stockage indisponible');
        // Registre illisible : mis de côté, puis refait à partir des profils dont les données sont encore là.
        const familyStorage = tolerantStateStorage(storage, { json: true, heal: () => rebuildFamilyJson(storage) });
        return {
          ...familyStorage,
          setItem: (key, value) => {
            if (!adoptingOtherTab) familyStorage.setItem(key, value);
          },
        };
      }),
      // Un registre écrit avant le coffre n'a pas `serverBackup` : il reste éteint. Une valeur étrangère aussi.
      merge: (persisted, current) => {
        // Un champ mal typé est écarté (voir `persistedShape.ts`) : seuls les profils bien formés, un profil actif en texte et un
        // code parent de quatre chiffres sont relus.
        const stored = keepSameShape(persisted, current) as Partial<FamilyState>;
        return {
          ...current,
          ...stored,
          profiles: Array.isArray(stored.profiles) ? stored.profiles.filter(isProfileEntry) : current.profiles,
          activeProfileId: typeof stored.activeProfileId === 'string' ? stored.activeProfileId : null,
          parentPin: typeof stored.parentPin === 'string' && /^\d{4}$/.test(stored.parentPin) ? stored.parentPin : null,
          serverBackup: stored.serverBackup === true,
        };
      },
    }
  )
);

/* ---------- Un autre onglet (ou la fenêtre installée) change le registre ---------- */

function isProfileEntry(raw: unknown): raw is ChildProfileEntry {
  if (!raw || typeof raw !== 'object') return false;
  const entry = raw as Record<string, unknown>;
  return typeof entry.id === 'string' && entry.id !== '' && typeof entry.createdAt === 'string';
}

/** Le registre de l'autre onglet est déjà sur le disque. On l'adopte seulement en mémoire. */
function updateFamilyFromOtherTab(state: Partial<FamilyState>): void {
  adoptingOtherTab = true;
  try {
    useFamilyStore.setState(state);
  } finally {
    adoptingOtherTab = false;
  }
}

/**
 * Reprend le registre écrit par un autre onglet du même navigateur (`newValue` : sa valeur ; `null` : effacé, ou
 * tout le stockage vidé). Chaque onglet écrit le registre ENTIER : sans cela, un onglet resté ouvert qui n'a pas vu
 * l'enfant ajouté ailleurs le retirait du registre à son prochain changement (code parent, destinataire des
 * devoirs, changement d'enfant), et le profil, dont les données restaient sur l'appareil, disparaissait des listes.
 *
 * On reprend la liste des profils, le code parent et l'état du coffre ; jamais le profil actif de l'autre onglet
 * (chaque onglet garde le sien, ses données en mémoire sont celles de ce profil). Si le profil actif de cet onglet a
 * disparu du registre, plus aucune écriture ne lui est rangée (comme `removeProfileEntry`) : la porte d'entrée de
 * l'espace enfant redemande qui travaille. Sans rien de nouveau, rien n'est écrit : deux onglets ne se renvoient
 * jamais la balle.
 */
export function adoptFamilyFromOtherTab(newValue: string | null): void {
  const current = useFamilyStore.getState();
  if (newValue === null) {
    if (current.profiles.length === 0 && current.activeProfileId === null && current.parentPin === null && !current.serverBackup) return;
    updateFamilyFromOtherTab({ profiles: [], activeProfileId: null, parentPin: null, serverBackup: false });
    return;
  }
  let state: Partial<FamilyState> | undefined;
  try {
    state = (JSON.parse(newValue) as { state?: Partial<FamilyState> } | null)?.state;
  } catch {
    return;
  }
  if (!state || !Array.isArray(state.profiles)) return;
  const profiles = state.profiles.filter(isProfileEntry);
  const parentPin = state.parentPin === null || (typeof state.parentPin === 'string' && /^\d{4}$/.test(state.parentPin)) ? state.parentPin : current.parentPin;
  const serverBackup = state.serverBackup === true;
  const activeGone = current.activeProfileId !== null && !profiles.some((p) => p.id === current.activeProfileId);
  if (
    !activeGone &&
    parentPin === current.parentPin &&
    serverBackup === current.serverBackup &&
    JSON.stringify(profiles) === JSON.stringify(current.profiles)
  ) {
    return;
  }
  updateFamilyFromOtherTab({
    profiles,
    parentPin: parentPin ?? null,
    serverBackup,
    ...(activeGone ? { activeProfileId: null } : {}),
  });
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('storage', (event) => {
    // `key` nul : le stockage entier a été vidé ailleurs (« Effacer les données »).
    if (event.key !== null && event.key !== FAMILY_STORAGE_KEY) return;
    const storage = browserLocalStorage();
    if (event.storageArea && event.storageArea !== storage) return;
    let value = event.key === null ? null : event.newValue;
    try {
      // Plusieurs écritures peuvent s'être succédé avant le traitement de cet événement.
      if (storage) value = storage.getItem(FAMILY_STORAGE_KEY);
    } catch {
      // La valeur de l'événement reste disponible si la lecture du navigateur échoue.
    }
    adoptFamilyFromOtherTab(value);
  });
}

export function selectActiveProfile(state: Pick<FamilyState, 'profiles' | 'activeProfileId'>): ChildProfileEntry | null {
  return state.profiles.find((p) => p.id === state.activeProfileId) ?? null;
}

/** Vrai quand le profil actif est la démonstration (données d'exemple de l’enfant). */
export function useIsDemoProfile(): boolean {
  return useFamilyStore((s) => Boolean(selectActiveProfile(s)?.demo));
}
