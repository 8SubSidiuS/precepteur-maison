'use client';

/**
 * Gestion des profils enfants d'un même appareil (Tome 6, `profils/`).
 * Créer, activer, supprimer un profil, ouvrir la démonstration, et retenir « qui travaille ce soir »
 * pour la session. Activer un profil réinitialise puis relit tous les stores de l'enfant : la
 * progression d'un enfant ne se mélange jamais à celle d'un autre, ni sur le disque ni en mémoire.
 */

import { useMemo } from 'react';
import { create } from 'zustand';
import {
  childStoreHandles,
  withChildWritesSuspended,
} from './childStorage';
import {
  browserLocalStorage,
  browserSessionStorage,
  CHILD_STORAGE_KEYS,
  childStorageKey,
  generateProfileId,
  isChildStorageKeyOf,
  SESSION_CHOICE_KEY,
} from './storageKeys';
import { forgetRefusedStorageKeys, getStorageHealth, unwrittenValue } from './storageHealth';
import { useStorageHealth } from './useStorageHealth';
import { readProgressionRecord } from './progressionMerge';
import { keepSoleProfileOnDefault } from './syncRecipients';
import { useFamilyStore, type ChildProfileEntry } from './useFamilyStore';
import { gradeLevelForProfileCopy, usePrecepteurStore } from './usePrecepteurStore';
import { cleanChildName } from './childName';
import { cleanGradeLevel, DEFAULT_PROFILE_AGE, MAX_PROFILE_AGE, MIN_PROFILE_AGE, useProfileStore, type AccentId } from './useProfileStore';
import { resumeProjectDeletions, scheduleProfileProjectDeletion } from './projects/deletion';
import { resumeCartableDeletions, scheduleProfileCartableDeletion } from './cartable/deletion';
import { beginProfileCleanup, profileCleanupStatus } from './profileCleanup';
import { scheduleProfileCosmosDeletion } from '@/ui/cosmos/branchStorage';

// Les suppressions IDB interrompues sont reprises, sans restaurer de projet depuis le coffre.
if (typeof window !== 'undefined') void resumeProjectDeletions();
if (typeof window !== 'undefined') void resumeCartableDeletions();

/* ---------- Choix de la session (« Qui travaille ce soir ? ») ---------- */

function readSessionChoice(): string | null {
  try {
    return browserSessionStorage()?.getItem(SESSION_CHOICE_KEY) ?? null;
  } catch {
    return null;
  }
}

/** Profil choisi pour cette session de l'application (le sélecteur revient à la réouverture). */
export const useSessionChoice = create<{ chosenProfileId: string | null }>(() => ({
  chosenProfileId: readSessionChoice(),
}));

export function markProfileChosenThisSession(profileId: string): void {
  try {
    browserSessionStorage()?.setItem(SESSION_CHOICE_KEY, profileId);
  } catch {
    // Sans stockage de session, le choix vaut pour cet onglet seulement.
  }
  useSessionChoice.setState({ chosenProfileId: profileId });
}

/** « Changer d'enfant » : le sélecteur réapparaît. */
export function forgetSessionChoice(): void {
  try {
    browserSessionStorage()?.removeItem(SESSION_CHOICE_KEY);
  } catch {
    // idem
  }
  useSessionChoice.setState({ chosenProfileId: null });
}

/* ---------- Activation, création, suppression ---------- */

function resetChildStores(): void {
  for (const handle of childStoreHandles()) handle.reset();
}

/**
 * Bascule sur un profil : état neutre en mémoire (sans écrire), puis relecture des données de ce
 * profil. Le choix vaut pour la session en cours.
 */
export function activateProfile(profileId: string): boolean {
  const family = useFamilyStore.getState();
  if (!family.profiles.some((p) => p.id === profileId)) return false;
  withChildWritesSuspended(() => {
    family.setActiveProfileId(profileId);
    resetChildStores();
  });
  for (const handle of childStoreHandles()) handle.rehydrate();
  syncGradeLevelCopy();
  markProfileChosenThisSession(profileId);
  return true;
}

/**
 * Nouveau profil vierge, aussitôt actif (la rencontre complète ensuite prénom, âge et classe).
 * Il ne reçoit aucun devoir synchronisé tant qu'un parent n'a pas choisi son prénom (Réglages, « Appareils »).
 */
export function createChildProfile(): string {
  const id = generateProfileId();
  keepSoleProfileOnDefault();
  useFamilyStore.getState().addProfileEntry({ id, createdAt: new Date().toISOString() });
  activateProfile(id);
  return id;
}

function removeChildKeys(profileId: string): void {
  for (const storage of [browserLocalStorage(), browserSessionStorage()]) {
    if (!storage) continue;
    try {
      const keys: string[] = [];
      for (let i = 0; i < storage.length; i += 1) {
        const key = storage.key(i);
        if (key && isChildStorageKeyOf(key, profileId)) keys.push(key);
      }
      for (const key of keys) storage.removeItem(key);
    } catch {
      // Stockage indisponible : rien à effacer.
    }
  }
}

/**
 * Supprime un profil et toutes ses données sur cet appareil. Si c'était le profil actif, on bascule
 * d'abord sur un autre (ou sur aucun s'il n'en reste pas) pour qu'aucune écriture tardive ne recrée ses clés.
 */
export function deleteProfile(profileId: string): { status: 'pending' | 'confirmed' } {
  const family = useFamilyStore.getState();
  if (!family.profiles.some((p) => p.id === profileId)) return { status: profileCleanupStatus(profileId) };
  // Sans intention durable commune, aucun dépôt ni aucune clé du profil n'est touché.
  const result = beginProfileCleanup(profileId);
  scheduleProfileProjectDeletion(profileId);
  scheduleProfileCartableDeletion(profileId);
  void scheduleProfileCosmosDeletion(profileId);
  if (family.activeProfileId === profileId) {
    const next = family.profiles.find((p) => p.id !== profileId);
    if (next) {
      activateProfile(next.id);
      // « Le premier de la liste » n'est pas forcément celui qui travaille : avec plusieurs enfants restants, le
      // sélecteur « Qui travaille ce soir ? » revient au lieu de laisser l'un d'eux commencer dans le profil d'un autre
      // (annuler un profil créé par erreur, supprimer le profil suivi depuis les Réglages).
      if (family.profiles.length > 2) forgetSessionChoice();
    } else {
      withChildWritesSuspended(() => {
        family.setActiveProfileId(null);
        resetChildStores();
      });
      forgetSessionChoice();
    }
  }
  removeChildKeys(profileId);
  // Ses écritures refusées ne comptent plus : il n'y a plus rien à garder pour lui.
  forgetRefusedStorageKeys((key) => isChildStorageKeyOf(key, profileId));
  useFamilyStore.getState().removeProfileEntry(profileId);
  return result;
}

/**
 * Le profil créé par /bienvenue peut être retiré après une restauration seulement si les
 * données locales sont encore celles de départ. Une lecture impossible laisse le profil en place.
 */
export function isUntouchedProfile(profileId: string): boolean {
  const entry = useFamilyStore.getState().profiles.find((p) => p.id === profileId);
  if (!entry || entry.demo) return false;
  const storage = browserLocalStorage();
  if (!storage) return false;
  const profileKey = childStorageKey(CHILD_STORAGE_KEYS.profil, profileId);
  const progressKey = childStorageKey(CHILD_STORAGE_KEYS.progression, profileId);
  try {
    const neutral = (key: string, raw: string | null) => {
      if (key === profileKey) return matchesInitialState(raw, useProfileStore.getInitialState(), useProfileStore.persist.getOptions().version);
      if (key === progressKey) return matchesInitialState(raw, usePrecepteurStore.getInitialState(), usePrecepteurStore.persist.getOptions().version, true);
      return false;
    };
    for (const key of getStorageHealth().keys) {
      if (!isChildStorageKeyOf(key, profileId)) continue;
      const pending = unwrittenValue(key);
      if (pending === null || !neutral(key, pending)) return false;
    }
    for (let index = 0; index < storage.length; index++) {
      const key = storage.key(index);
      if (key && isChildStorageKeyOf(key, profileId) && key !== profileKey && key !== progressKey) return false;
    }
    return neutral(profileKey, storage.getItem(profileKey)) && neutral(progressKey, storage.getItem(progressKey));
  } catch {
    return false;
  }
}

function matchesInitialState(raw: string | null, initial: object, version = 0, allowDetectedPointer = false): boolean {
  if (raw === null) return true;
  const record = readProgressionRecord(raw);
  if (!record || (record.version ?? 0) > version) return false;
  return Object.entries(record.state).every(([key, value]) => {
    // La détection automatique peut reconnaître la souris dès l’écran de bienvenue.
    if (allowDetectedPointer && key === 'pointingDevice' && value === 'EXTERNAL_MOUSE') return true;
    if (!Object.hasOwn(initial, key)) return false;
    const original = (initial as Record<string, unknown>)[key];
    return value === original || JSON.stringify(value) === JSON.stringify(original);
  });
}

/* ---------- Résumés pour le sélecteur et les réglages ---------- */

export interface ChildProfileSummary {
  id: string;
  demo: boolean;
  childName: string;
  age: number;
  gradeLevel: string;
  accent: AccentId;
  /** Rencontre terminée : le profil est prêt à travailler. */
  welcomed: boolean;
  active: boolean;
}

function readStoredState(baseKey: string, profileId: string): Record<string, unknown> {
  try {
    const raw = browserLocalStorage()?.getItem(childStorageKey(baseKey, profileId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as { state?: Record<string, unknown> };
    return parsed.state ?? {};
  } catch {
    return {};
  }
}

const ACCENTS: readonly AccentId[] = ['corail', 'lagon', 'menthe', 'lilas', 'soleil'];

/**
 * Le sélecteur lit le petit profil d’affichage. Si la copie de la classe manque ou que son écriture
 * a été refusée, il consulte la progression sur disque. Les champs sont nettoyés comme à la relecture des stores.
 */
export function readProfileSummary(entry: ChildProfileEntry, activeProfileId: string | null, health = getStorageHealth()): ChildProfileSummary {
  const profile = readStoredState(CHILD_STORAGE_KEYS.profil, entry.id);
  const accent = ACCENTS.includes(profile.accent as AccentId) ? (profile.accent as AccentId) : 'lagon';
  const age =
    typeof profile.age === 'number' && Number.isFinite(profile.age)
      ? Math.min(MAX_PROFILE_AGE, Math.max(MIN_PROFILE_AGE, Math.round(profile.age)))
      : DEFAULT_PROFILE_AGE;
  // Une classe vide ici peut être celle d'un profil d'avant la copie (ou restauré d'une ancienne sauvegarde) : la progression, qui fait foi,
  // est alors relue. Un enfant qui n'a vraiment pas de classe a une progression légère.
  const profileKey = childStorageKey(CHILD_STORAGE_KEYS.profil, entry.id);
  const copyPending = health.keys.includes(profileKey) || health.earlier?.keys.includes(profileKey);
  const copied = copyPending ? '' : cleanGradeLevel(profile.gradeLevel);
  const gradeLevel = copied !== '' ? copied : cleanGradeLevel(readStoredState(CHILD_STORAGE_KEYS.progression, entry.id).gradeLevel);
  return {
    id: entry.id,
    demo: Boolean(entry.demo),
    childName: typeof profile.childName === 'string' ? cleanChildName(profile.childName) : '',
    age,
    gradeLevel,
    accent,
    welcomed: profile.hasCompletedWelcome === true,
    active: entry.id === activeProfileId,
  };
}

/**
 * La classe du profil d'affichage suit celle de la progression. `setGradeLevel` les tient d'accord ; ceci rattrape un profil d'avant la
 * copie, ou une classe posée autrement (la graine de démonstration). À appeler quand les deux stores sont relus.
 */
function syncGradeLevelCopy(): void {
  const grade = gradeLevelForProfileCopy();
  if (useProfileStore.getState().gradeLevel !== grade) useProfileStore.getState().rememberGradeLevel(grade);
}

/** Profils de l'appareil, dans l'ordre de création ; le profil actif est lu en direct dans ses stores. */
export function useChildProfiles(): ChildProfileSummary[] {
  const entries = useFamilyStore((s) => s.profiles);
  const activeId = useFamilyStore((s) => s.activeProfileId);
  const childName = useProfileStore((s) => s.childName);
  const age = useProfileStore((s) => s.age);
  const accent = useProfileStore((s) => s.accent);
  const welcomed = useProfileStore((s) => s.hasCompletedWelcome);
  const gradeLevel = usePrecepteurStore((s) => s.gradeLevel);
  const health = useStorageHealth();

  return useMemo(
    () =>
      entries.map((entry) =>
        entry.id === activeId
          ? { id: entry.id, demo: Boolean(entry.demo), childName, age, gradeLevel, accent, welcomed, active: true }
          : readProfileSummary(entry, activeId, health)
      ),
    [entries, activeId, childName, age, accent, welcomed, gradeLevel, health]
  );
}

// Au chargement de la page, les deux stores sont déjà relus : le profil actif d'avant la copie de la classe la reçoit dès maintenant.
if (useFamilyStore.getState().activeProfileId) syncGradeLevelCopy();
