import { BACKUP_MAX_BYTES, backupBytes, parseProfileBackup, profileBudget, type ProfileBackup } from './backupFormat';
import { isRecord } from './persistedShape';
import { CHILD_STORAGE_KEYS } from './storageKeys';

// Une seule révision atomique par enfant. Les clients antérieurs détectent une
// clé inconnue et attendent une mise à jour au lieu de renvoyer un profil amputé.
export const SCHOOL_KEY = 'precepteur-documents-gzip-v1';
const progress = CHILD_STORAGE_KEYS.progression;
const fields = ['importedLessons','ferryHoldMissions'] as const;
const expandedLimit = profileBudget('file');

// Limiter la sortie pendant la lecture du flux, avant le décodage du JSON.
async function transform(input: Uint8Array<ArrayBuffer>, compress: boolean) {
  const codec = compress ? new CompressionStream('gzip') : new DecompressionStream('gzip');
  const bytes = new ReadableStream<Uint8Array<ArrayBuffer>>({
    start(c) { c.enqueue(input); c.close(); },
  });
  const reader = bytes.pipeThrough(codec).getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const next = await reader.read();
    if (next.done) break;
    length += next.value.length;
    if (length > (compress ? BACKUP_MAX_BYTES : expandedLimit)) {
      await reader.cancel();
      throw new Error('Dossier scolaire trop volumineux');
    }
    chunks.push(next.value);
  }
  const output = new Uint8Array(length);
  let index = 0;
  for (const chunk of chunks) { output.set(chunk,index); index += chunk.length; }
  return output;
}
function encode(data: Uint8Array) {
  let binary = '';
  for (let i=0; i<data.length; i+=8192) binary += String.fromCharCode(...data.subarray(i,i+8192));
  return btoa(binary);
}

// Le dictionnaire gzip est commun à toutes les fiches du même enfant. Les
// répétitions (supports, tableaux et consignes) ne coûtent que des références.
export async function packSharedBackup(profile: ProfileBackup): Promise<ProfileBackup | null> {
  const size = backupBytes(profile);
  const original = size <= BACKUP_MAX_BYTES ? profile : null;
  if (size < BACKUP_MAX_BYTES * 0.8 || !profile.data[progress]) return original;
  if (size > expandedLimit) return null;
  try {
    const envelope = JSON.parse(profile.data[progress]);
    const documents: Record<string, unknown> = {};
    for (const field of fields) {
      if (!Array.isArray(envelope.state[field]) || !envelope.state[field].length) continue;
      documents[field] = envelope.state[field];
      delete envelope.state[field];
    }
    if (!Object.keys(documents).length) return original;
    const bytes = await transform(new TextEncoder().encode(JSON.stringify(documents)), true);
    const packed = { ...profile, data: { ...profile.data, [progress]: JSON.stringify(envelope), [SCHOOL_KEY]: encode(bytes) } };
    return backupBytes(packed) <= BACKUP_MAX_BYTES ? packed : original;
  } catch { return original; }
}

export function hasSchoolDocuments(raw: unknown): raw is Record<string,unknown> & { data: Record<string,unknown> } {
  return isRecord(raw) && isRecord(raw.data) && Object.hasOwn(raw.data,SCHOOL_KEY);
}

export async function unpackSharedBackup(raw: unknown): Promise<ProfileBackup | null> {
  if (!hasSchoolDocuments(raw)) return parseProfileBackup(raw);
  try {
    const data = {...raw.data};
    const encoded = data[SCHOOL_KEY];
    if (typeof encoded !== 'string' || typeof data[progress] !== 'string' ||
      encoded.length > BACKUP_MAX_BYTES || new TextEncoder().encode(JSON.stringify(raw)).length > BACKUP_MAX_BYTES) return null;
    const envelope = JSON.parse(data[progress]);
    if (!isRecord(envelope?.state)) return null;
    const bytes = await transform(Uint8Array.from(atob(encoded), c=>c.charCodeAt(0)), false);
    const documents: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (!isRecord(documents) || !Object.keys(documents).length) return null;
    for (const [field,rows] of Object.entries(documents)) {
      if (!fields.some(name=>name===field) || Object.hasOwn(envelope.state,field) || !Array.isArray(rows) || !rows.length) return null;
      envelope.state[field] = rows;
    }
    delete data[SCHOOL_KEY];
    data[progress] = JSON.stringify(envelope);
    return parseProfileBackup({...raw,data},'file');
  } catch { return null; }
}

// Toujours régénérer le bloc reçu au PUT après la validation de tous les champs.
export async function validateSharedWrite(raw: unknown) {
  const profile = await unpackSharedBackup(raw);
  return profile && hasSchoolDocuments(raw) ? packSharedBackup(profile) : profile;
}
