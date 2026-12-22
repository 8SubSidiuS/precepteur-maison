'use client';

/**
 * Sauvegarde et restauration d'un profil d'enfant (côté navigateur). Le format, lui, est pur
 * (`backupFormat.ts`) : le serveur le valide avec le même code.
 *
 * - `snapshotProfile` lit les clés `precepteur-*@<profil>` du `localStorage`. Chaque store d'enfant y
 *   écrit de façon synchrone à chaque changement (`persist`) : le stockage est donc aussi à jour que la
 *   mémoire, y compris pour le profil actif, sauf quand le navigateur a refusé l'écriture (stockage plein) :
 *   la sauvegarde part alors de la mémoire pour les clés concernées (`getStorageHealth`).
 * - `restoreProfile` écrit les clés puis passe par `activateProfile` (mémoire remise à neuf sans rien
 *   écrire, puis relecture du stockage) : aucune écriture venue de la mémoire ne peut écraser ce qui vient
 *   d'être restauré. Elle ne remplace jamais un profil existant sans `replace: true`, et jamais la démonstration.
 * - Avant un remplacement, l'état actuel est mis de côté : une seule copie de sécurité par profil. Deux restaurations de suite, sans
 *   que l'enfant ait rien fait entre-temps, ne perdent pas l'état d'origine : tant que l'état courant n'est que le résultat non
 *   modifié d'une restauration, la copie garde l'état d'AVANT la première (voir `keepSafetyCopy`).
 */

import { cleanChildName } from './childName';
import { childStoreHandles, serializeChildStore, withChildWritesSuspended } from './childStorage';
import {
  backupBytes,
  BACKUP_KEYS,
  profileBudget, type BackupDestination,
  BACKUP_VERSION,
  BACKUP_FORMAT,
  backupFingerprint,
  isIsoDateTime,
  parseProfileBackup,
  PROFILE_ID_PATTERN,
  stripForbiddenState,
  type ProfileBackup,
} from './backupFormat';
import { activateProfile, forgetSessionChoice, isUntouchedProfile, useSessionChoice } from './profiles';
import { markSharedRestore } from './sharedStateBase';
import { scheduleProjectOwnerReactivation } from './projects/deletion';
import { newProjectIdentifier } from './projects/types';
import { scheduleCartableOwnerReactivation } from './cartable/deletion';
import type { CartableRestoreSafety, RestoreOwnerCallbacks } from './cartable/types';
import { forgetRefusedStorageKeys, getStorageHealth, reportStorageWriteDone, reportStorageWriteRefused, unwrittenValue } from './storageHealth';
import { keepSoleProfileOnDefault } from './syncRecipients';
import {
  ATELIER_GENERATION_KEY,
  browserLocalStorage,
  CHILD_STORAGE_KEYS,
  childStorageKey,
  DEMO_PROFILE_ID,
  FAMILY_STORAGE_KEY,
  generateProfileId,
  SAFETY_STATE_KEY,
  SHARED_SAFETY_KEY,
} from './storageKeys';
import { adoptFamilyFromOtherTab, useFamilyStore, type ChildProfileEntry, type FamilyState } from './useFamilyStore';

export type BackupRestoreFailure = 'invalid' | 'demo' | 'exists' | 'changed' | 'storage' | 'safety' | 'too-big';

const FAILURE_MESSAGES: Record<BackupRestoreFailure, string> = {
  invalid: 'Ce fichier n’est pas une sauvegarde de Précepteur, ou il est abîmé. Rien n’a été modifié.',
  demo: 'Cette sauvegarde contient le profil de démonstration. Elle ne peut pas être remise en place.',
  exists: 'Cet enfant a déjà un profil sur cet appareil. Il faut confirmer pour le remplacer.',
  changed: 'La liste des profils a changé dans un autre onglet. Rechargez cette page avant de réessayer.',
  storage: 'Cet appareil n’a pas pu enregistrer les données. Sa mémoire est pleine, ou le navigateur bloque l’enregistrement. Rien n’a été modifié.',
  safety:
    'Avant de remplacer un profil, Précepteur en garde une copie de sécurité. Elle n’a pas pu être faite, sans doute faute de place. Le profil n’a pas été remplacé et rien n’a été modifié.',
  'too-big':
    'Le profil déjà présent est trop gros pour la copie de sécurité faite avant un remplacement (1 Mo pour un ancien fichier, 6 Mo pour un fichier complet). Rien n’a été modifié.',
};

/** Restauration refusée ; `code` dit pourquoi (l'interface choisit ses mots). */
export class BackupRestoreError extends Error {
  readonly code: BackupRestoreFailure;
  constructor(code: BackupRestoreFailure) {
    super(FAILURE_MESSAGES[code]);
    this.name = 'BackupRestoreError';
    this.code = code;
  }
}

/**
 * Prénom enregistré dans le profil d'affichage de l'enfant, tel quel (`''` s'il n'y en a pas) : l'enveloppe
 * de la sauvegarde doit porter exactement celui du profil.
 */
function storedChildName(rawProfile: string | undefined): string {
  if (!rawProfile) return '';
  try {
    const parsed = JSON.parse(rawProfile) as { state?: { childName?: unknown } };
    const name = parsed.state?.childName;
    return typeof name === 'string' ? cleanChildName(name) : '';
  } catch {
    return '';
  }
}

/**
 * Le profil d'affichage tel qu'il part dans la sauvegarde : le prénom qu'il porte doit être celui de
 * l'enveloppe (`parseProfileBackup`), et sans caractère invisible. Un prénom enregistré avec un tel
 * caractère (profil d'avant le nettoyage de `setChildName`) est donc nettoyé ici aussi, au lieu de rendre
 * le profil impossible à sauvegarder.
 */
function profileWithCleanName(rawProfile: string, childName: string): string {
  try {
    const parsed = JSON.parse(rawProfile) as { state?: { childName?: unknown } };
    if (parsed.state && parsed.state.childName !== childName) {
      return JSON.stringify({ ...parsed, state: { ...parsed.state, childName } });
    }
  } catch {
    // illisible : la validation le refusera
  }
  return rawProfile;
}

/**
 * Pourquoi un profil n'a pas de sauvegarde : `too-big` (plus d'un mégaoctet : l'interface doit le dire, pas
 * répondre « rien à envoyer »), ou `unavailable` (profil inconnu, de démonstration, sans prénom, stockage
 * indisponible ou valeur illisible : rien à garder).
 */
export type SnapshotFailure = 'too-big' | 'unavailable';

/** Sauvegarde d'un profil tel qu'enregistré sur l'appareil, ou la raison pour laquelle il n'y en a pas. */
export function snapshotProfileResult(profileId: string, destination: BackupDestination = 'server'): { backup: ProfileBackup } | { failure: SnapshotFailure } {
  const unavailable = { failure: 'unavailable' } as const;
  const storage = browserLocalStorage();
  if (!storage || !PROFILE_ID_PATTERN.test(profileId)) return unavailable;
  const entry = useFamilyStore.getState().profiles.find((p) => p.id === profileId);
  if (!entry || entry.demo) return unavailable;

  // Le stockage est aussi à jour que la mémoire, sauf quand le navigateur a refusé une écriture (espace plein) : la progression
  // de l'enfant actif n'est alors qu'en mémoire, et c'est le moment où le parent a le plus besoin d'une sauvegarde. Pour les clés
  // dont l'écriture est refusée, la sauvegarde part de la mémoire.
  const refused = useFamilyStore.getState().activeProfileId === profileId ? new Set(getStorageHealth().keys) : new Set<string>();
  const data: Record<string, string> = {};
  try {
    for (const base of BACKUP_KEYS) {
      const key = childStorageKey(base, profileId);
      // Les valeurs refusées survivent au changement d'enfant : le profil inactif en a besoin lui aussi,
      // notamment pour sa copie de sécurité avant une restauration qui le remplacerait.
      const raw = unwrittenValue(key) ?? (refused.has(key) ? serializeChildStore(base) : null) ?? storage.getItem(key);
      if (raw !== null) data[base] = stripForbiddenState(raw);
    }
  } catch {
    return unavailable;
  }
  const childName = storedChildName(data[CHILD_STORAGE_KEYS.profil]);
  if (!childName) return unavailable;
  data[CHILD_STORAGE_KEYS.profil] = profileWithCleanName(data[CHILD_STORAGE_KEYS.profil], childName);

  const candidate: ProfileBackup = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    createdAt: new Date().toISOString(),
    profile: { id: profileId, createdAt: entry.createdAt },
    childName,
    data,
  };
  if (backupBytes(candidate) > profileBudget(destination)) return { failure: 'too-big' };
  // Ce qui part est revalidé comme si cela arrivait de l'extérieur : jamais un fichier que l'on ne saurait relire.
  const backup = parseProfileBackup(candidate, destination);
  return backup ? { backup } : unavailable;
}

/**
 * Sauvegarde d'un profil d'enfant tel qu'enregistré sur l'appareil, ou `null` : profil inconnu, de
 * démonstration, sans prénom (rien à garder), stockage indisponible, ou plus d'un mégaoctet
 * (`snapshotProfileResult` dit laquelle).
 */
export function snapshotProfile(profileId: string): ProfileBackup | null {
  const result = snapshotProfileResult(profileId);
  return 'backup' in result ? result.backup : null;
}

/**
 * Écrit (ou retire) toutes les clés de l'enfant d'un seul bloc ; au moindre échec, l'état d'avant revient. Rend de
 * quoi défaire l'écriture, si une étape suivante échoue (le registre de la famille qui ne s'écrit pas).
 */
function writeProfileKeys(storage: Storage, profileId: string, data: Record<string, string>, atelierGeneration?: string): () => void {
  const previous = new Map<string, string | null>();
  const undo = () => {
    for (const [key, value] of previous) {
      try {
        if (value === null) storage.removeItem(key);
        else storage.setItem(key, value);
      } catch {
        // Le stockage ne répond plus : on a fait ce qu'on pouvait.
      }
    }
  };
  try {
    for (const base of BACKUP_KEYS) {
      const key = childStorageKey(base, profileId);
      previous.set(key, storage.getItem(key));
      const next = data[base];
      if (next === undefined) storage.removeItem(key);
      else storage.setItem(key, next);
    }
    if (atelierGeneration) {
      const key = childStorageKey(ATELIER_GENERATION_KEY, profileId);
      previous.set(key, storage.getItem(key));
      storage.setItem(key, atelierGeneration);
      if (storage.getItem(key) !== atelierGeneration) throw new BackupRestoreError('storage');
    }
  } catch {
    undo();
    throw new BackupRestoreError('storage');
  }
  return undo;
}

/** Le registre de la famille, tel qu'il est vraiment enregistré sur l'appareil, contient-il ce profil ? */
function registryOnDeviceHolds(storage: Storage, profileId: string, atelierGeneration?: string): boolean {
  try {
    if (atelierGeneration !== undefined && storage.getItem(childStorageKey(ATELIER_GENERATION_KEY, profileId)) !== atelierGeneration) {
      return false;
    }
    const parsed = JSON.parse(storage.getItem(FAMILY_STORAGE_KEY) ?? 'null') as { state?: { profiles?: unknown } } | null;
    const profiles = parsed?.state?.profiles;
    return Array.isArray(profiles) && profiles.some((value) => {
      const entry = value as { id?: unknown; atelierGeneration?: unknown } | null;
      return entry?.id === profileId && (atelierGeneration === undefined || entry.atelierGeneration === atelierGeneration);
    });
  } catch {
    return false;
  }
}

function readRegistryForRestore(storage: Storage) {
  const raw = storage.getItem(FAMILY_STORAGE_KEY);
  const state: { profiles?: unknown; parentPin?: unknown; serverBackup?: unknown } | undefined =
    raw === null ? { profiles: [] } : JSON.parse(raw)?.state;
  if (!state || !Array.isArray(state.profiles) ||
      !state.profiles.every(entry => typeof entry?.id === 'string' && entry.id && typeof entry.createdAt === 'string')) {
    throw new Error('Registre de la famille illisible');
  }
  return { raw, profiles: state.profiles as ChildProfileEntry[], parentPin: state.parentPin, serverBackup: state.serverBackup };
}

function verifyProfileBeforeRestore(storage: Storage, profileId: string, expected: FamilyState): void {
  let changed: boolean;
  try {
    const state = readRegistryForRestore(storage);
    const target = expected.profiles.find(entry => entry.id === profileId);
    const marker = storage.getItem(childStorageKey(ATELIER_GENERATION_KEY, profileId));
    // Ajouter ou activer un enfant réécrit aussi les autres profils et réglages partagés.
    // Chaque onglet garde en revanche son propre choix de profil actif.
    changed = JSON.stringify(state.profiles) !== JSON.stringify(expected.profiles) ||
      (state.parentPin ?? null) !== expected.parentPin || (state.serverBackup ?? false) !== expected.serverBackup ||
      marker !== (target?.atelierGeneration ?? null);
  } catch {
    throw new BackupRestoreError('storage');
  }
  if (changed) throw new BackupRestoreError('changed');
}

/* ---------- Copie de sécurité avant un remplacement ---------- */

export interface SafetyCopy {
  /** Moment où l'état a été mis de côté (ISO). */
  savedAt: string;
  backup: ProfileBackup;
  /**
   * Empreinte de l'état que la dernière restauration a laissé sur l'appareil (relevée juste après). Tant que l'état courant a
   * cette empreinte, il n'est que le résultat non modifié d'une restauration : la copie garde l'état d'avant la première.
   */
  restoredFingerprint?: string;
}

/** La copie de sécurité d'un profil (état d'avant la restauration qui l'a remplacé), ou `null`. */
export function readSafetyCopy(profileId: string): SafetyCopy | null {
  try {
    const raw = browserLocalStorage()?.getItem(childStorageKey(SAFETY_STATE_KEY, profileId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt?: unknown; backup?: unknown; restoredFingerprint?: unknown };
    const backup = parseProfileBackup(parsed.backup, 'file');
    if (!backup || backup.profile.id !== profileId || !isIsoDateTime(parsed.savedAt)) return null;
    return {
      savedAt: parsed.savedAt,
      backup,
      ...(typeof parsed.restoredFingerprint === 'string' ? { restoredFingerprint: parsed.restoredFingerprint } : {}),
    };
  } catch {
    return null;
  }
}

/** Écrit une copie de sécurité ; si le stockage déborde, l'ancienne cède sa place. `false` : impossible, l'ancienne est rétablie. */
function writeSafetyCopy(storage: Storage, key: string, value: string, previous: string | null): boolean {
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    try {
      // Pas la place pour deux copies : l'ancienne cède sa place à la plus récente.
      storage.removeItem(key);
      storage.setItem(key, value);
      return true;
    } catch {
      try {
        if (previous !== null) storage.setItem(key, previous);
      } catch {
        // Le stockage ne répond plus.
      }
      return false;
    }
  }
}

/**
 * Met de côté l'état actuel d'un profil avant qu'une restauration le remplace. Un profil resté vierge n'a
 * rien à garder. Si la copie ne peut pas être faite, le remplacement n'a pas lieu (`safety`) : on ne remplace
 * jamais sans filet. La copie d'avant, s'il y en avait une, n'est perdue qu'une fois la nouvelle écrite.
 * Renvoie de quoi la défaire (la restauration échoue ensuite : rien ne doit avoir changé), ou `null`.
 *
 * Il n'y a qu'UNE copie par profil. Deux restaurations de suite la remplaçaient par l'état laissé par la première, et l'état d'origine
 * (celui de l'enfant) était perdu. Elle garde donc l'état d'avant la première restauration tant que l'état courant n'est que le
 * résultat non modifié d'une restauration (`restoredFingerprint`) : rien d'autre à mettre de côté, l'enfant n'a rien fait depuis.
 * Exception : revenir en arrière (la sauvegarde à restaurer EST la copie) met de côté l'état que ce retour remplace, comme avant, pour
 * qu'on puisse revenir sur ses pas.
 */
function keepSafetyCopy(
  storage: Storage, profileId: string, reverting: boolean, canKeep?: CartableRestoreSafety['canKeep'], destination: BackupDestination = 'server'
): { undo: () => void; kept: boolean } | null {
  const snapshot = snapshotProfileResult(profileId, destination);
  if ('failure' in snapshot) {
    // Trop gros pour une copie de sécurité : on le dit tel quel (ce n'est pas « espace plein »).
    if (snapshot.failure === 'too-big') throw new BackupRestoreError('too-big');
    if (isUntouchedProfile(profileId)) return null;
    throw new BackupRestoreError('safety');
  }
  const current = snapshot.backup;
  const kept = readSafetyCopy(profileId);
  if (kept?.restoredFingerprint && !reverting && backupFingerprint(current) === kept.restoredFingerprint &&
      (canKeep?.(kept) ?? true)) return { undo: () => undefined, kept: true };

  const key = childStorageKey(SAFETY_STATE_KEY, profileId);
  const value = JSON.stringify({ savedAt: new Date().toISOString(), backup: current });
  const previous = storage.getItem(key);
  if (!writeSafetyCopy(storage, key, value, previous)) throw new BackupRestoreError('safety');
  const undo = () => {
    try {
      if (previous === null) storage.removeItem(key);
      else storage.setItem(key, previous);
    } catch {
      // Le stockage ne répond plus : on a fait ce qu'on pouvait.
    }
  };
  return { undo, kept: false };
}

/**
 * La restauration est faite : l'empreinte de l'état qu'elle a laissé est retenue dans la copie de sécurité, pour que la restauration
 * suivante sache que l'état courant n'a pas bougé depuis. Sans effet s'il n'y a pas de copie. Si l'écriture échoue, l'empreinte
 * d'avant reste : elle ne correspond plus à rien, la prochaine restauration met alors l'état courant de côté, comme avant.
 */
function recordRestoredState(storage: Storage, profileId: string): void {
  const kept = readSafetyCopy(profileId);
  if (!kept) return;
  const after = snapshotProfileResult(profileId, 'file');
  if ('failure' in after) return;
  try {
    storage.setItem(
      childStorageKey(SAFETY_STATE_KEY, profileId),
      JSON.stringify({ savedAt: kept.savedAt, backup: kept.backup, restoredFingerprint: backupFingerprint(after.backup) })
    );
  } catch {
    // Stockage plein : la copie reste telle quelle.
  }
}

/**
 * Restaure un profil depuis une sauvegarde, puis le suit (`activateProfile`).
 * - aucun profil de cet identifiant : les clés sont écrites, le profil est ajouté à l'appareil ;
 * - le même identifiant existe : refus (`exists`) sauf `replace: true`, que l'interface ne passe qu'après
 *   une confirmation explicite ; l'état actuel est d'abord mis de côté (`readSafetyCopy`, pour revenir en
 *   arrière), puis ses clés sont remplacées d'un bloc ;
 * - jamais de profil de démonstration.
 * Lève `BackupRestoreError` sans rien modifier en cas de refus ou d'échec d'écriture.
 */
function restoreProfileState(
  input: ProfileBackup, options: { replace?: boolean } = {},
  archive?: { cartable?: CartableRestoreSafety; beforeWrite: () => void },
): { profileId: string; keepSafetyDocuments: boolean } {
  const backup = parseProfileBackup(input, archive ? 'file' : 'server');
  if (!backup) throw new BackupRestoreError('invalid');
  const profileId = backup.profile.id;
  if (profileId === DEMO_PROFILE_ID) throw new BackupRestoreError('demo');

  const storage = browserLocalStorage();
  if (!storage) throw new BackupRestoreError('storage');
  const family = useFamilyStore.getState();
  const existing = family.profiles.find((p) => p.id === profileId);
  if (existing?.demo) throw new BackupRestoreError('demo');
  if (existing && !options.replace) throw new BackupRestoreError('exists');
  verifyProfileBeforeRestore(storage, profileId, family);
  const atelierGeneration = existing ? undefined : newProjectIdentifier();

  // 0. Avant tout remplacement, l'état actuel est mis de côté : rien ne se perd sans filet.
  // Revenir en arrière : la sauvegarde à restaurer EST la copie de sécurité (même contenu).
  const keptBefore = existing ? readSafetyCopy(profileId) : null;
  const reverting = keptBefore !== null && backupFingerprint(backup) === backupFingerprint(keptBefore.backup) &&
    (archive?.cartable?.restoringCopy(keptBefore) ?? true);
  archive?.beforeWrite();
  const safety = existing ? keepSafetyCopy(storage, profileId, reverting, archive?.cartable?.canKeep, archive ? 'file' : 'server') : null;

  // 1. Le disque d'abord, d'un bloc. Aucun store n'écrit pendant ce temps (écritures suspendues).
  let undoKeys = () => {};
  try {
    withChildWritesSuspended(() => {
      undoKeys = writeProfileKeys(storage, profileId, backup.data, atelierGeneration);
    });
  } catch (error) {
    safety?.undo();
    throw error;
  }

  // Le disque porte désormais l'état restauré, et la mémoire va le relire : les écritures refusées d'avant sont caduques.
  forgetRefusedStorageKeys((key) => key.endsWith(`@${profileId}`) && key.startsWith('precepteur-'));
  // L'état partagé de la famille garde sa base (`sharedStateBase.ts`) : l'état restauré est un changement de cet appareil, qui
  // l'emporte sur ce que les autres appareils n'ont pas touché depuis, sans effacer ce qu'ils ont fait entre-temps ; une même avancée
  // de la sauvegarde et du serveur n'y compte qu'une fois. Un profil sans base (jamais réuni, ou venu d'un autre appareil) : la
  // prochaine fusion est une réunion, rien n'est retiré ailleurs.
  if (existing) markSharedRestore(profileId);

  // 2. Le profil rejoint l'appareil. Un enfant déjà seul sur l'appareil garde ses devoirs `default`.
  if (!existing) {
    if (!archive) keepSoleProfileOnDefault();
    useFamilyStore.getState().addProfileEntry({ id: profileId, createdAt: backup.profile.createdAt, atelierGeneration });
    // Le registre se garde en mémoire quand le navigateur refuse de l'écrire (stockage plein, voir `tolerantStateStorage`) :
    // le profil disparaîtrait au prochain chargement, ses clés restant sur l'appareil sans que rien ne les liste, alors
    // que l'écran aurait annoncé la réussite. On le vérifie, et sinon tout est défait.
    if (!registryOnDeviceHolds(storage, profileId, atelierGeneration)) {
      withChildWritesSuspended(undoKeys);
      useFamilyStore.getState().removeProfileEntry(profileId);
      throw new BackupRestoreError('storage');
    }
  }

  // 3. La mémoire repart à neuf sans rien écrire, puis relit le disque restauré : un profil déjà actif ne
  // peut pas réécrire son ancien état par-dessus (`activateProfile` : écritures suspendues, `reset`, `rehydrate`).
  activateProfile(profileId);
  // Un retour en arrière (la sauvegarde restaurée est la copie elle-même) rend l'état d'origine de l'enfant, pas le résultat d'une
  // restauration : rien à retenir, la restauration suivante le mettra de côté. Sinon, l'état laissé est retenu.
  if (!reverting) recordRestoredState(storage, profileId);
  if (!archive) {
    scheduleProjectOwnerReactivation(profileId);
    scheduleCartableOwnerReactivation(profileId);
  }
  return { profileId, keepSafetyDocuments: safety?.kept === true };
}

export function restoreProfile(input: ProfileBackup, options: { replace?: boolean } = {}): { profileId: string } {
  const { profileId } = restoreProfileState(input, options);
  return { profileId };
}

/* ---------- État partagé de la famille (voir `src/ui/sync/sharedState.ts`) ---------- */

/**
 * Avant la première réunion d'un profil avec l'état partagé de la famille (sans base), l'état de l'appareil est mis de côté
 * (`SHARED_SAFETY_KEY`), une seule fois : la première copie reste. `false` : elle n'a pas pu être faite, la réunion attend (jamais de
 * changement sans filet).
 */
export function keepCopyBeforeSharedMerge(profileId: string): boolean {
  const storage = browserLocalStorage();
  if (!storage) return false;
  const key = childStorageKey(SHARED_SAFETY_KEY, profileId);
  try {
    if (storage.getItem(key) !== null) return true;
    const snapshot = snapshotProfileResult(profileId, 'file');
    if ('failure' in snapshot) return false;
    storage.setItem(key, JSON.stringify({ savedAt: new Date().toISOString(), backup: snapshot.backup }));
    return true;
  } catch {
    return false;
  }
}

/**
 * Un enfant de la famille arrive sur cet appareil avec son état partagé : nouveau profil (identifiant propre à l'appareil), ses
 * données écrites d'un bloc, rattaché à sa clé de la liste famille, puis suivi. Lève `BackupRestoreError` sans rien laisser.
 */
export function addSharedChildProfile(input: ProfileBackup, syncChildKey: string): string {
  const backup = parseProfileBackup(input, 'file');
  if (!backup) throw new BackupRestoreError('invalid');
  const storage = browserLocalStorage();
  if (!storage) throw new BackupRestoreError('storage');
  const profileId = generateProfileId();
  let undoKeys = () => {};
  withChildWritesSuspended(() => {
    undoKeys = writeProfileKeys(storage, profileId, backup.data);
  });
  keepSoleProfileOnDefault();
  useFamilyStore.getState().addProfileEntry({ id: profileId, createdAt: backup.profile.createdAt });
  useFamilyStore.getState().patchProfileSync(profileId, { syncChildKey });
  // Comme pour une restauration : un registre que le navigateur refuse d'écrire perdrait le profil au prochain chargement.
  if (!registryOnDeviceHolds(storage, profileId)) {
    withChildWritesSuspended(undoKeys);
    useFamilyStore.getState().removeProfileEntry(profileId);
    throw new BackupRestoreError('storage');
  }
  activateProfile(profileId);
  return profileId;
}

/**
 * Partie synchrone d'une restauration complète. Le dépôt IndexedDB appelle apply dans sa
 * transaction puis rollback si son commit échoue. Les autres profils ne sont jamais réécrits.
 * La copie de sécurité locale reste disponible même si l'onglet ferme avant le commit IDB.
 */
export function prepareProfileArchiveRestore(input: ProfileBackup, options: { replace?: boolean } = {}) {
  const backup = parseProfileBackup(input, 'file');
  if (!backup) throw new BackupRestoreError('invalid');
  const profileId = backup.profile.id;
  const storage = browserLocalStorage();
  if (!storage) throw new BackupRestoreError('storage');
  const family = useFamilyStore.getState();
  const previousEntry = family.profiles.find((entry) => entry.id === profileId);
  if (previousEntry && !options.replace) throw new BackupRestoreError('exists');
  verifyProfileBeforeRestore(storage, profileId, family);
  const previousActive = family.activeProfileId;
  const previousChoice = useSessionChoice.getState().chosenProfileId;
  const realProfiles = family.profiles.filter((entry) => !entry.demo);
  const soleBefore = !previousEntry && realProfiles.length === 1 ? realProfiles[0] : null;
  const keys = [...BACKUP_KEYS, SAFETY_STATE_KEY, ATELIER_GENERATION_KEY].map((base) => childStorageKey(base, profileId));
  const previous = new Map(keys.map((key) => [key, storage.getItem(key)]));
  const previousUnwritten = new Map(keys.map((key) => [key, unwrittenValue(key)]));
  const refusedSince = getStorageHealth().sinceUtc;
  let applied = false;
  let after: Map<string, string | null> | null = null;
  let afterUnwritten: Map<string, string | null> | null = null;
  let afterEntry: ChildProfileEntry | undefined;
  const marker = childStorageKey(ATELIER_GENERATION_KEY, profileId);
  const rollbackFailure = 'La restauration a échoué et certaines données n’ont pas pu être remises comme avant. Gardez bien votre fichier de sauvegarde. Libérez de la place sur cet appareil, puis réessayez.';

  const lireRegistrePourAnnulation = () => {
    const registry = readRegistryForRestore(storage);
    const target = registry.profiles.find(entry => entry.id === profileId);
    if (JSON.stringify(target) !== JSON.stringify(afterEntry)) throw new Error(rollbackFailure);
    return registry.raw;
  };

  return {
    apply: (cartable?: CartableRestoreSafety): ReturnType<RestoreOwnerCallbacks['applyProfile']> => {
      // Pendant la lecture des PDF, un autre onglet peut avoir changé ce profil.
      if (keys.some((key) => storage.getItem(key) !== previous.get(key) || unwrittenValue(key) !== previousUnwritten.get(key)) ||
          JSON.stringify(useFamilyStore.getState().profiles.find((entry) => entry.id === profileId)) !== JSON.stringify(previousEntry)) {
        throw new Error('Le profil a changé pendant la préparation. Relisez la sauvegarde avant de réessayer.');
      }
      try {
        const { keepSafetyDocuments } = restoreProfileState(backup, options, { cartable, beforeWrite: () => { applied = true; } });
        return { safety: previousEntry ? readSafetyCopy(profileId) : null, keepSafetyDocuments };
      } finally {
        if (applied) {
          afterEntry = useFamilyStore.getState().profiles.find(entry => entry.id === profileId);
          after = new Map(keys.map((key) => [key, storage.getItem(key)]));
          afterUnwritten = new Map(keys.map((key) => [key, unwrittenValue(key)]));
        }
      }
    },
    rollback: () => {
      if (!applied) return;
      try {
        lireRegistrePourAnnulation();
        if (storage.getItem(marker) !== after?.get(marker)) throw new Error(rollbackFailure);
      } catch {
        throw new Error(rollbackFailure);
      }
      let failed = false;
      withChildWritesSuspended(() => {
        for (const [key, value] of previous) {
          try {
            const current = storage.getItem(key);
            const pending = unwrittenValue(key);
            if ((current !== after?.get(key) && current !== value) ||
                (pending !== afterUnwritten?.get(key) && pending !== previousUnwritten.get(key))) { failed = true; continue; }
            // apply a oublié les écritures refusées du profil remplacé. Un échec du cartable doit aussi
            // rendre cet état en mémoire, plus récent que le disque, avant la relecture des stores.
            const beforePending = previousUnwritten.get(key);
            if (beforePending != null) reportStorageWriteRefused(key, refusedSince ? new Date(refusedSince) : undefined, beforePending);
            else reportStorageWriteDone(key);
            if (value === null) storage.removeItem(key);
            else storage.setItem(key, value);
            if (storage.getItem(key) !== value) failed = true;
          } catch { failed = true; }
        }
      });
      // L'état partagé garde sa base : l'état remis est, pour la fusion suivante, un remplacement d'un bloc comme la restauration
      // (ce qu'une synchronisation aurait envoyé entre-temps est un changement de plus qu'il remplace).
      if (previousEntry) markSharedRestore(profileId);
      try {
        // L’autre onglet a pu modifier le registre pendant l’écriture du cartable, ou pendant le rollback.
        adoptFamilyFromOtherTab(lireRegistrePourAnnulation());
      } catch {
        throw new Error(rollbackFailure);
      }
      const currentFamily = useFamilyStore.getState();
      const profiles = previousEntry ? currentFamily.profiles : currentFamily.profiles.filter((entry) => entry.id !== profileId);
      const candidat = currentFamily.activeProfileId === profileId ? previousActive : currentFamily.activeProfileId;
      const activeProfileId = profiles.some(entry => entry.id === candidat) ? candidat : null;
      useFamilyStore.setState({ profiles, activeProfileId });
      if (activeProfileId && profiles.some((entry) => entry.id === activeProfileId)) activateProfile(activeProfileId);
      else withChildWritesSuspended(() => { for (const handle of childStoreHandles()) handle.reset(); });
      if (previousChoice === null || activeProfileId === null) forgetSessionChoice();
      if (registryOnDeviceHolds(storage, profileId, previousEntry?.atelierGeneration) !== Boolean(previousEntry)) failed = true;
      if (failed) throw new Error(rollbackFailure);
    },
    finish: () => {
      // L'héritage du destinataire concerne l'autre enfant : seulement après confirmation IDB.
      if (soleBefore && soleBefore.syncChildKey === undefined) {
        let current: ChildProfileEntry | undefined;
        try {
          adoptFamilyFromOtherTab(readRegistryForRestore(storage).raw);
          current = useFamilyStore.getState().profiles.find((entry) => entry.id === soleBefore.id);
        } catch { /* Un registre illisible ne doit pas être réécrit par une ancienne fenêtre. */ }
        if (current && JSON.stringify(current) === JSON.stringify(soleBefore)) {
          useFamilyStore.getState().patchProfileSync(current.id, { syncLegacyDefault: true });
        }
      }
      scheduleProjectOwnerReactivation(profileId);
    },
  };
}
