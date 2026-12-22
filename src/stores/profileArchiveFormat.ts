/**
 * Sauvegarde complète, fichier et coffre : profil v1 et octets des PDF du cartable.
 * Les anciennes sauvegardes v1 restent lisibles. Ce module ne lit ni n'écrit aucun stockage ;
 * un import est entièrement contrôlé avant que le service de restauration ne commence.
 */
import { SubjectBridgeColorSchema } from '@/ai/schemas/monoconsigne.schema';
import { backupFingerprint, isIsoDateTime, parseProfileBackup, sameBackupContent, utf8Length, type BackupDestination, type ProfileBackup } from './backupFormat';
import { validAnswerVersion, CARTABLE_LIMITS, type StoredPdfMetadata } from './cartable/types';

export const PROFILE_ARCHIVE_FORMAT = 'precepteur-sauvegarde-complete' as const;
export const PROFILE_ARCHIVE_VERSION = 2 as const;
/** Le JSON inclut l'expansion base64 (4/3), les métadonnées et le profil de 1 Mo. */
export const PROFILE_ARCHIVE_MAX_BYTES = 36 * 1024 * 1024;
export const archiveBudget = (destination: BackupDestination) => destination === 'file' ? 42 * 1024 * 1024 : PROFILE_ARCHIVE_MAX_BYTES;
export const PROFILE_ARCHIVE_PDF_TOTAL_MAX_BYTES = CARTABLE_LIMITS.bytesPerArchive;

export interface ProfileArchiveDocument {
  metadata: StoredPdfMetadata;
  base64: string;
  /** Empreinte de tous les octets ; ce contrôle d'intégrité n'est pas une signature. */
  sha256: string;
}
export interface ProfileArchive {
  format: typeof PROFILE_ARCHIVE_FORMAT;
  version: typeof PROFILE_ARCHIVE_VERSION;
  createdAt: string;
  profile: ProfileBackup;
  cartable: { version: 1; documents: ProfileArchiveDocument[] };
}
export type RestorableBackup = ProfileBackup | ProfileArchive;
export interface ArchivePdfDocument { metadata: StoredPdfMetadata; bytes: Uint8Array }

/** À utiliser sur le résultat validé de parseRestorableBackup, pas pour valider une entrée inconnue. */
export function isProfileArchive(backup: RestorableBackup): backup is ProfileArchive {
  return backup.format === PROFILE_ARCHIVE_FORMAT;
}
export function profileFromBackup(backup: RestorableBackup): ProfileBackup {
  return isProfileArchive(backup) ? backup.profile : backup;
}

export function restorableBackupBytes(backup: RestorableBackup): number {
  return utf8Length(JSON.stringify(backup));
}

function sortedDocuments(archive: ProfileArchive): ProfileArchiveDocument[] {
  return [...archive.cartable.documents].sort((a, b) => a.metadata.id < b.metadata.id ? -1 : a.metadata.id > b.metadata.id ? 1 : 0);
}
function documentManifest(document: ProfileArchiveDocument): unknown[] {
  const m = document.metadata;
  return [m.id, m.ownerId, m.missionId, m.title, m.filename, m.subjectBridgeColor, m.createdAt, m.byteLength, document.sha256,
    ...(m.answerVersion ? [m.answerVersion] : [])];
}

/** Détection de changements, après validation des SHA-256. Ce n'est pas un contrôle d'intégrité. */
export function restorableBackupFingerprint(backup: RestorableBackup): string {
  if (!isProfileArchive(backup)) return backupFingerprint(backup);
  const manifest = JSON.stringify([backup.profile.profile, sortedDocuments(backup).map(documentManifest)]);
  return `v2-${backupFingerprint(backup.profile)}-${backupFingerprint({ childName: manifest, data: {} })}`;
}

/** Comparaison exacte pour la rotation du coffre, sans se fier à l'empreinte de détection. */
export function sameRestorableBackupContent(a: RestorableBackup, b: RestorableBackup): boolean {
  if (isProfileArchive(a) !== isProfileArchive(b)) return false;
  if (!sameBackupContent(profileFromBackup(a), profileFromBackup(b))) return false;
  if (!isProfileArchive(a) || !isProfileArchive(b)) return true;
  if (a.profile.profile.id !== b.profile.profile.id || a.profile.profile.createdAt !== b.profile.profile.createdAt) return false;
  const left = sortedDocuments(a);
  const right = sortedDocuments(b);
  return left.length === right.length && left.every((document, index) =>
    document.base64 === right[index].base64
    && JSON.stringify(documentManifest(document)) === JSON.stringify(documentManifest(right[index])));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}
function validId(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= 200 && !/[\p{Cc}\p{Cf}]/u.test(value);
}
function cleanMetadata(raw: unknown, ownerId: string): StoredPdfMetadata | null {
  if (!isRecord(raw) || !hasExactKeys(raw, ['id', 'ownerId', 'missionId', 'title', 'filename', 'subjectBridgeColor', 'createdAt', 'byteLength', ...(validAnswerVersion(raw.answerVersion) ? ['answerVersion'] : [])])) return null;
  if (!validId(raw.id) || raw.ownerId !== ownerId || !validId(raw.missionId)
    || typeof raw.title !== 'string' || !raw.title.trim() || raw.title.length > 500 || /[\p{Cc}]/u.test(raw.title)
    || typeof raw.filename !== 'string' || !raw.filename.trim() || raw.filename.length > 240 || !/\.pdf$/iu.test(raw.filename) || /[\\/\p{Cc}\p{Cf}]/u.test(raw.filename)
    || !isIsoDateTime(raw.createdAt) || typeof raw.byteLength !== 'number' || !Number.isSafeInteger(raw.byteLength)
    || raw.byteLength < 12 || raw.byteLength > CARTABLE_LIMITS.bytesPerPdf) return null;
  const color = SubjectBridgeColorSchema.safeParse(raw.subjectBridgeColor);
  if (!color.success) return null;
  return { id: raw.id, ownerId, missionId: raw.missionId, ...(validAnswerVersion(raw.answerVersion) && {answerVersion:raw.answerVersion}), title: raw.title, filename: raw.filename, subjectBridgeColor: color.data, createdAt: raw.createdAt, byteLength: raw.byteLength };
}
function isPdf(bytes: Uint8Array): boolean {
  return bytes.length >= 12 && String.fromCharCode(...bytes.subarray(0, 5)) === '%PDF-'
    && String.fromCharCode(...bytes.subarray(Math.max(0, bytes.length - 1024))).includes('%%EOF');
}
function isByteArray(value: unknown): value is Uint8Array {
  return ArrayBuffer.isView(value) && Object.prototype.toString.call(value) === '[object Uint8Array]';
}
function encodeBase64(bytes: Uint8Array): string {
  const chunks: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += 8192) chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 8192)));
  return btoa(chunks.join(''));
}
/** Pas de regexp répétée sur plusieurs Mo : certaines implémentations y épuisent la pile. */
function decodeBase64(text: string, byteLength: number): Uint8Array | null {
  if (text.length !== Math.ceil(byteLength / 3) * 4) return null;
  try {
    const binary = atob(text);
    if (binary.length !== byteLength) return null;
    const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
    // Refuse les espaces, les caractères ignorés par atob et les bits de padding non canoniques.
    return encodeBase64(bytes) === text ? bytes : null;
  } catch { return null; }
}
async function sha256(bytes: Uint8Array): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new Error('Ce navigateur ne peut pas vérifier les PDF. Mettez-le à jour ou utilisez un autre navigateur.');
  const hash = await globalThis.crypto.subtle.digest('SHA-256', new Uint8Array(bytes).buffer);
  return Array.from(new Uint8Array(hash), value => value.toString(16).padStart(2, '0')).join('');
}
function invalidArchive(): Error {
  return new Error('La sauvegarde complète ne peut pas être créée. Le profil ou un PDF du cartable dépasse peut-être la limite : 5 Mo par PDF, 25 Mo au total et 100 PDF au maximum.');
}

/** Capture toutes les données avant le premier await : un changement de profil ne change pas le fichier en cours. */
export async function buildProfileArchive(profile: ProfileBackup, documents: readonly ArchivePdfDocument[], destination: BackupDestination = 'server'): Promise<ProfileArchive> {
  const cleanProfile = parseProfileBackup(profile, destination);
  if (!cleanProfile || !Array.isArray(documents) || documents.length > CARTABLE_LIMITS.documentsPerOwner) throw invalidArchive();
  const ids = new Set<string>();
  let total = 0;
  const captured = documents.map(document => {
    const metadata = cleanMetadata(document?.metadata, cleanProfile.profile.id);
    const bytes = document?.bytes;
    if (!metadata || ids.has(metadata.id) || !isByteArray(bytes)
      || bytes.byteLength !== metadata.byteLength || !isPdf(bytes)) throw invalidArchive();
    ids.add(metadata.id);
    total += metadata.byteLength;
    if (total > PROFILE_ARCHIVE_PDF_TOTAL_MAX_BYTES) throw invalidArchive();
    return { metadata, bytes: new Uint8Array(bytes) };
  });
  const archive: ProfileArchive = {
    format: PROFILE_ARCHIVE_FORMAT, version: PROFILE_ARCHIVE_VERSION, createdAt: cleanProfile.createdAt,
    profile: cleanProfile, cartable: { version: 1, documents: [] },
  };
  for (const document of captured) archive.cartable.documents.push({ metadata: document.metadata, base64: encodeBase64(document.bytes), sha256: await sha256(document.bytes) });
  if (utf8Length(JSON.stringify(archive)) > archiveBudget(destination)) throw invalidArchive();
  return archive;
}

/** Accepte aussi les anciens fichiers v1. Une corruption de n'importe quel PDF refuse le fichier entier. */
export async function parseRestorableBackup(raw: unknown, destination: BackupDestination = 'server'): Promise<RestorableBackup | null> {
  try {
    if (!isRecord(raw) || raw.format !== PROFILE_ARCHIVE_FORMAT) return parseProfileBackup(raw);
    if (!hasExactKeys(raw, ['format', 'version', 'createdAt', 'profile', 'cartable']) || raw.version !== PROFILE_ARCHIVE_VERSION || !isIsoDateTime(raw.createdAt)) return null;
    const profile = parseProfileBackup(raw.profile, destination);
    const cartable = raw.cartable;
    if (!profile || !isRecord(cartable) || !hasExactKeys(cartable, ['version', 'documents']) || cartable.version !== 1
      || !Array.isArray(cartable.documents) || cartable.documents.length > CARTABLE_LIMITS.documentsPerOwner) return null;
    const documents: ProfileArchiveDocument[] = [];
    const ids = new Set<string>();
    let total = 0;
    // Les bornes et les copies précèdent tous les décodages et tous les calculs asynchrones.
    for (const rawDocument of cartable.documents) {
      if (!isRecord(rawDocument) || !hasExactKeys(rawDocument, ['metadata', 'base64', 'sha256'])) return null;
      const metadata = cleanMetadata(rawDocument.metadata, profile.profile.id);
      if (!metadata || ids.has(metadata.id) || typeof rawDocument.base64 !== 'string' || rawDocument.base64.length !== Math.ceil(metadata.byteLength / 3) * 4
        || typeof rawDocument.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(rawDocument.sha256)) return null;
      ids.add(metadata.id);
      total += metadata.byteLength;
      if (total > PROFILE_ARCHIVE_PDF_TOTAL_MAX_BYTES) return null;
      documents.push({ metadata, base64: rawDocument.base64, sha256: rawDocument.sha256 });
    }
    const archive: ProfileArchive = { format: PROFILE_ARCHIVE_FORMAT, version: PROFILE_ARCHIVE_VERSION, createdAt: raw.createdAt, profile, cartable: { version: 1, documents } };
    if (utf8Length(JSON.stringify(archive)) > archiveBudget(destination)) return null;
    for (const document of documents) {
      const bytes = decodeBase64(document.base64, document.metadata.byteLength);
      if (!bytes || !isPdf(bytes) || await sha256(bytes) !== document.sha256) return null;
    }
    return archive;
  } catch { return null; }
}

/** Uniquement après buildProfileArchive / parseRestorableBackup ; rend des octets et métadonnées indépendants. */
export function decodeArchiveDocuments(archive: ProfileArchive): ArchivePdfDocument[] {
  return archive.cartable.documents.map(document => {
    const bytes = decodeBase64(document.base64, document.metadata.byteLength);
    if (!bytes || !isPdf(bytes)) throw new Error('Le PDF de cette sauvegarde est illisible.');
    return { metadata: { ...document.metadata }, bytes };
  });
}
