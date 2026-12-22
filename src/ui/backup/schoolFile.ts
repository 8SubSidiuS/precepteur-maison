import { BACKUP_MAX_ARRAY_LENGTH, BACKUP_MAX_BYTES, backupBytes, backupFingerprint, utf8Length } from '@/stores/backupFormat';
import { isRecord } from '@/stores/persistedShape';
import { archiveBudget, type ProfileArchive } from '@/stores/profileArchiveFormat';
import { CHILD_STORAGE_KEYS } from '@/stores/storageKeys';

export const SCHOOL_FILE = 'precepteur-archive-scolaire';
const progress = CHILD_STORAGE_KEYS.progression;
const collections = [['importedLessons', 'lessonId'], ['ferryHoldMissions', 'missionId']] as const;
const damaged = () => new Error('Impossible de réunir les documents et la progression.');

// Un fichier autonome. L'ordre des références reste celui de la bibliothèque et
// de la soute. Les traces (réponses, révisions, etc.) restent dans la progression.
export function schoolFile(archive: ProfileArchive): string {
  const profile = archive.profile;
  const raw = profile.data[progress];
  if (!raw || backupBytes(profile) < BACKUP_MAX_BYTES * 0.8) return JSON.stringify(archive);
  const envelope = JSON.parse(raw);
  const documents = new Map<string, unknown>();
  for (const [field, key] of collections) {
    const rows = envelope.state?.[field];
    if (rows === undefined) continue;
    if (!Array.isArray(rows)) return JSON.stringify(archive);
    const ids: string[] = [];
    for (const row of rows) {
      // Un profil ancien sans identifiants uniques reste téléchargeable tel quel.
      if (typeof row?.[key] !== 'string' || collections.some(([, other]) => key !== other && typeof row[other] === 'string')) return JSON.stringify(archive);
      const ref = field + '/' + row[key];
      if (documents.has(ref)) return JSON.stringify(archive);
      documents.set(ref, row);
      ids.push(ref);
    }
    envelope.state[field] = ids;
  }
  if (!documents.size) return JSON.stringify(archive);
  const data = { ...profile.data, [progress]: JSON.stringify(envelope) };
  const fingerprint = backupFingerprint({ ...profile, data: { ...profile.data, [progress]: JSON.stringify(JSON.parse(raw)) } });
  const result = JSON.stringify({ format: SCHOOL_FILE, version: 1, fingerprint, documents: [...documents.values()],
    archive: { ...archive, profile: { ...profile, data } } });
  return utf8Length(result) <= archiveBudget('file') ? result : JSON.stringify(archive);
}

// Une référence n'est consommable qu'une fois, avant de repasser dans la
// validation intégrale du profil, des plafonds et des PDF. Aucune écriture ici.
export function unpackSchoolFile(file: Record<string, unknown>) {
  const { archive, documents } = file;
  if (file.format !== SCHOOL_FILE || file.version !== 1 || Object.keys(file).length !== 5 ||
    !Array.isArray(documents) || !documents.length || documents.length > 2 * BACKUP_MAX_ARRAY_LENGTH ||
    !isRecord(archive) || !isRecord(archive.profile) || !isRecord(archive.profile.data) ||
    typeof archive.profile.data[progress] !== 'string' || typeof archive.profile.childName !== 'string') throw damaged();
  const envelope = JSON.parse(archive.profile.data[progress]);
  if (!isRecord(envelope?.state)) throw damaged();
  const refs = new Map<string, unknown>();
  for (const row of documents) {
    if (!isRecord(row)) throw damaged();
    const keys = collections.filter(([, key]) => typeof row[key] === 'string');
    if (keys.length !== 1) throw damaged();
    const [field, key] = keys[0];
    const ref = field + '/' + row[key];
    if (refs.has(ref)) throw damaged();
    refs.set(ref, row);
  }
  for (const [field] of collections) {
    const ids = envelope.state[field];
    if (ids === undefined) continue;
    if (!Array.isArray(ids) || ids.length > BACKUP_MAX_ARRAY_LENGTH) throw damaged();
    envelope.state[field] = ids.map(id => {
      if (typeof id !== 'string' || !id.startsWith(field + '/') || !refs.has(id)) throw damaged();
      const row = refs.get(id);
      refs.delete(id);
      return row;
    });
  }
  if (refs.size) throw damaged();
  const data = { ...archive.profile.data, [progress]: JSON.stringify(envelope) };
  if (Object.values(data).some(value => typeof value !== 'string')) throw damaged();
  if (backupFingerprint({ childName: archive.profile.childName, data }) !== file.fingerprint) throw damaged();
  return { ...archive, profile: { ...archive.profile, data } };
}
