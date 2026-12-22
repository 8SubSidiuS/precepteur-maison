/**
 * Fichier de sauvegarde, côté navigateur : le nom (« Sauvegarde l’enfant 2026-10-17.json »), le
 * téléchargement (Blob + lien, aucun réseau) et la lecture d'un fichier choisi par un parent.
 */

import { BACKUP_FORMAT, BACKUP_MAX_BYTES, BACKUP_VERSION, serializeBackup, type ProfileBackup } from '@/stores/backupFormat';
import {
  isProfileArchive,
  parseRestorableBackup,
  profileFromBackup,
  PROFILE_ARCHIVE_FORMAT,
  archiveBudget,
  PROFILE_ARCHIVE_VERSION,
  type RestorableBackup,
} from '@/stores/profileArchiveFormat';
import { SCHOOL_FILE, schoolFile, unpackSchoolFile } from './schoolFile';
import { CHILD_STORAGE_KEYS } from '@/stores/storageKeys';
import { formatClock } from '@/ui/lib/heure';
import { withFirstOrdinal } from '@/ui/text';

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** Jour local au format AAAA-MM-JJ. */
export function localDay(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Le prénom, débarrassé de ce qu'un nom de fichier n'accepte pas (`/ \ : * ? " < > |`, caractères de contrôle). */
function fileSafe(name: string): string {
  return name.replace(/[\\/:*?"<>|\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim() || 'enfant';
}

/** « Sauvegarde l’enfant 2026-10-17.json » (jour de la sauvegarde, heure locale). */
export function backupFileName(backup: RestorableBackup | Pick<ProfileBackup, 'childName' | 'createdAt'>): string {
  const profile = 'childName' in backup ? backup : profileFromBackup(backup);
  const created = new Date(backup.createdAt);
  const day = localDay(Number.isNaN(created.getTime()) ? new Date() : created);
  return `Sauvegarde ${fileSafe(profile.childName)} ${day}.json`;
}

/** Télécharge la sauvegarde sur l'appareil (aucune requête) ; renvoie le nom du fichier. */
export function downloadBackup(backup: RestorableBackup): string {
  const name = backupFileName(backup);
  const url = URL.createObjectURL(new Blob([isProfileArchive(backup) ? schoolFile(backup) : serializeBackup(backup)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  try { link.click(); } finally { link.remove(); }
  // Laisse au navigateur le temps de démarrer le téléchargement avant de libérer le fichier.
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return name;
}

function readText(file: Blob): Promise<string> {
  if (typeof file.text === 'function') return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}

export type ReadBackupFailure = 'too-big' | 'unreadable' | 'invalid' | 'newer';

/** Lit un fichier choisi par un parent : une sauvegarde de Précepteur valide, ou la raison du refus. */
export async function readBackupFile(
  file: File
): Promise<{ ok: true; backup: RestorableBackup } | { ok: false; reason: ReadBackupFailure }> {
  if (file.size > archiveBudget('file')) return { ok: false, reason: 'too-big' };
  let text: string;
  try {
    text = await readText(file);
  } catch {
    return { ok: false, reason: 'unreadable' };
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'invalid' };
  }
  const fields = typeof json === 'object' && json !== null && !Array.isArray(json) ? (json as Record<string, unknown>) : null;
  // Un ancien fichier de profil (sans PDF) garde sa limite de 1 Mo.
  if (fields?.format === BACKUP_FORMAT && file.size > BACKUP_MAX_BYTES) return { ok: false, reason: 'too-big' };
  let backup: RestorableBackup | null;
  try {
    if (fields?.format === SCHOOL_FILE && fields.version === 1) json = unpackSchoolFile(fields);
    backup = await parseRestorableBackup(json, 'file');
  } catch {
    return { ok: false, reason: 'invalid' };
  }
  if (backup) return { ok: true, backup };
  // Une sauvegarde valide d'une version plus récente de Précepteur n'est pas « abîmée » : on le dit.
  const looksNewer =
    typeof fields?.version === 'number' &&
    ((fields.format === SCHOOL_FILE && fields.version > 1) ||
      (fields.format === BACKUP_FORMAT && fields.version > BACKUP_VERSION) ||
      (fields.format === PROFILE_ARCHIVE_FORMAT && fields.version > PROFILE_ARCHIVE_VERSION));
  return { ok: false, reason: looksNewer ? 'newer' : 'invalid' };
}

export const READ_FAILURE_MESSAGES: Record<ReadBackupFailure, string> = {
  'too-big': 'Ce fichier est trop gros. Une sauvegarde fait au plus 42 Mo avec les PDF, ou 1 Mo si c’est un ancien fichier sans PDF. Rien n’a été restauré.',
  unreadable: 'Ce fichier n’a pas pu être lu. Rien n’a été modifié. Choisissez-le à nouveau.',
  invalid: 'Ce fichier n’est pas une sauvegarde de Précepteur, ou il est abîmé. Rien n’a été modifié.',
  newer: 'Cette sauvegarde vient d’une version plus récente de Précepteur : mettez l’application à jour avant de la restaurer. Rien n’a été modifié.',
};

/** Date et heure lisibles (« 17 octobre 2026 à 18 h 32 »). */
export function longDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const day = withFirstOrdinal(date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }), date);
  return `${day} à ${formatClock(date)}`;
}

/** « 180 Ko », « 1,2 Mo ». */
export function sizeLabel(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))}\u00A0Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')}\u00A0Mo`;
}

/** Ce qu'une sauvegarde dit de l'enfant, pour l'aperçu avant restauration (âge, classe, rencontre faite). */
export function describeBackup(input: RestorableBackup): { age: number | null; gradeLevel: string; welcomed: boolean } {
  const backup = profileFromBackup(input);
  const read = (key: string): Record<string, unknown> => {
    try {
      const parsed = JSON.parse(backup.data[key] ?? '{}') as { state?: Record<string, unknown> };
      return parsed.state ?? {};
    } catch {
      return {};
    }
  };
  const profile = read(CHILD_STORAGE_KEYS.profil);
  const progress = read(CHILD_STORAGE_KEYS.progression);
  return {
    age: typeof profile.age === 'number' ? profile.age : null,
    gradeLevel: typeof progress.gradeLevel === 'string' ? progress.gradeLevel : '',
    welcomed: profile.hasCompletedWelcome === true,
  };
}
