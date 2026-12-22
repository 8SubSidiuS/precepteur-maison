'use client';

import { prepareProfileArchiveRestore, readSafetyCopy, restoreProfile, snapshotProfileResult } from './backup';
import { sameBackupContent, type BackupDestination } from './backupFormat';
import { CARTABLE_LIMITS, cartableRepository, prepareCartableRestore } from './cartable';
import {
  buildProfileArchive, decodeArchiveDocuments, isProfileArchive, parseRestorableBackup,
  type ProfileArchive, type RestorableBackup,
} from './profileArchiveFormat';
import { useFamilyStore } from './useFamilyStore';
import { errorMessage } from '@/shared/errorMessage';

export class ProfileArchiveError extends Error {
  constructor(message: string, public readonly code?: 'quota') { super(message); this.name = 'ProfileArchiveError'; }
}

/** Archive fichier/coffre : jamais de repli silencieux vers une sauvegarde sans les PDF. */
export async function snapshotProfileArchive(profileId: string, destination: BackupDestination = 'server'): Promise<ProfileArchive> {
  const initial = snapshotProfileResult(profileId, destination);
  if ('failure' in initial) throw new ProfileArchiveError(initial.failure === 'too-big'
    ? `Les données de ce profil dépassent ${destination === 'file' ? 6 : 1} Mo. La sauvegarde complète n’a pas pu être créée.`
    : 'Le profil n’a pas pu être lu pour préparer la sauvegarde.');
  const documents = await cartableRepository.exportOwner(profileId);
  if (documents.length > CARTABLE_LIMITS.documentsPerOwner || documents.reduce((total, document) => total + document.bytes.byteLength, 0) > CARTABLE_LIMITS.bytesPerArchive) {
    throw new ProfileArchiveError('Le cartable dépasse 25 Mo de PDF ou 100 documents. La sauvegarde complète n’a pas pu être créée.', 'quota');
  }
  const after = snapshotProfileResult(profileId, destination);
  if ('failure' in after || !sameBackupContent(initial.backup, after.backup) ||
      initial.backup.profile.createdAt !== after.backup.profile.createdAt) {
    throw new ProfileArchiveError('Le profil a changé pendant la préparation de la sauvegarde. Réessayez pour avoir une copie à jour.');
  }
  try { return await buildProfileArchive(initial.backup, documents, destination); }
  catch (error) { throw new ProfileArchiveError(errorMessage(error, 'La sauvegarde complète n’a pas pu être créée.')); }
}

let restoring = false;

/** Validation complète avant écriture ; le parent garde son contrôle jusqu'à l'application synchrone. */
export async function restoreProfileArchive(
  input: RestorableBackup,
  options: { replace?: boolean; isCurrent?: () => boolean } = {},
): Promise<{ profileId: string }> {
  if (restoring) throw new ProfileArchiveError('Une restauration est déjà en cours. Attendez sa fin avant de recommencer.');
  restoring = true;
  const checkCurrent = () => {
    if (options.isCurrent && !options.isCurrent()) throw new ProfileArchiveError('La restauration a été annulée : l’Espace Parents a été fermé ou le profil a changé. Rien n’a été modifié.');
  };
  try {
    checkCurrent();
    const backup = await parseRestorableBackup(input, 'file');
    if (!backup) throw new ProfileArchiveError('Cette sauvegarde est abîmée, ou l’un de ses PDF est abîmé. Rien n’a été modifié.');
    checkCurrent();
    if (!isProfileArchive(backup)) return restoreProfile(backup, { replace: options.replace });

    const profileId = backup.profile.profile.id;
    const plan = prepareProfileArchiveRestore(backup.profile, { replace: options.replace });
    const documents = decodeArchiveDocuments(backup);
    await prepareCartableRestore(profileId);
    // Le dépôt libère le verrou même si la session se ferme pendant sa préparation.
    await cartableRepository.restoreOwner(profileId, documents, {
      applyProfile: (cartable) => {
        checkCurrent();
        return plan.apply(cartable);
      },
      rollbackProfile: plan.rollback,
    });
    plan.finish();
    return { profileId };
  } finally { restoring = false; }
}

/** La copie précédente complète suit le marqueur local ; un ancien coffre/fichier v1 reste lisible. */
export async function readArchiveSafetyCopy(profileId: string): Promise<{ savedAt: string; backup: RestorableBackup } | null> {
  const local = readSafetyCopy(profileId);
  if (!local || !useFamilyStore.getState().profiles.some((entry) => entry.id === profileId)) return null;
  const stored = await cartableRepository.readSafetySnapshot(profileId);
  const current = readSafetyCopy(profileId);
  if (!current || current.savedAt !== local.savedAt || !sameBackupContent(current.backup, local.backup)) return null;
  if (!stored || stored.savedAt !== local.savedAt || !sameBackupContent(stored.backup, local.backup)) return local;
  return { savedAt: stored.savedAt, backup: await buildProfileArchive(stored.backup, stored.documents, 'file') };
}
