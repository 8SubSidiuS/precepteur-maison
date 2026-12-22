import { SubjectBridgeColorSchema } from '@/ai/schemas/monoconsigne.schema';
import { isIsoDateTime, parseProfileBackup, sameBackupContent } from '../backupFormat';
import { isCurrentProfileCleanup, profileCleanupBlocksRestore } from '../profileCleanup';
import { validAnswerVersion, CARTABLE_LIMITS, CartableStorageError, newCartableIdentifier, type CartableRestoreSafety, type CartableSafetySnapshot, type RestoreOwnerCallbacks, type SavePdfInput, type StoredPdf, type StoredPdfMetadata } from './types';

export const CARTABLE_DATABASE_NAME = 'precepteur-cartable-v1';
const DOCUMENTS = 'documents';
const CONTENTS = 'contents';
const OWNERS = 'owners';
const SAFETY_COPIES = 'safetyCopies';
interface MetadataRecord extends StoredPdfMetadata { fingerprint: string }
interface OwnerRecord {
  ownerId: string;
  deleted: boolean;
  generation: number;
  restorationToken?: string;
  completeRestore?: true;
  /** Les PDF sont immuables. Un PDF ajouté après la restauration change cet ensemble. */
  restoredDocumentIds?: string[];
}
interface StoredSafetyCopy { ownerId: string; savedAt: string; backup: CartableSafetySnapshot['backup']; documents: Array<{ metadata: StoredPdfMetadata; bytes: ArrayBuffer }> }
interface RestoreLock { token: string; epoch: number; wasSuppressed: boolean }
export interface CartableRepositoryOptions {
  indexedDB?: IDBFactory;
  databaseName?: string;
  now?: () => string;
  randomId?: () => string;
  ownerAvailable?: (ownerId: string) => boolean;
  onChange?: () => void;
}
function storageError(error: unknown): CartableStorageError {
  if (error instanceof CartableStorageError) return error;
  if (error instanceof DOMException && error.name === 'QuotaExceededError') return new CartableStorageError('quota', 'Il n’y a plus assez de place sur cet appareil pour ce PDF. Les PDF déjà rangés sont gardés. Il faut libérer de la place, puis réessayer.');
  return new CartableStorageError('storage', 'Le PDF n’a peut-être pas été enregistré. Il faut réessayer sans fermer cette page.');
}
function request<T>(operation: IDBRequest<T>): Promise<T> { return new Promise((resolve, reject) => { operation.onsuccess = () => resolve(operation.result); operation.onerror = () => reject(operation.error); }); }
function publicMetadata(record: MetadataRecord): StoredPdfMetadata { const { fingerprint: _fingerprint, ...metadata } = record; return metadata; }
function sameBytes(left: ArrayBuffer, right: Uint8Array): boolean { const bytes = new Uint8Array(left); return bytes.length === right.length && bytes.every((value, index) => value === right[index]); }
/** Empreinte de recherche seulement : la déduplication compare ensuite tous les octets. */
function fingerprint(bytes: Uint8Array): string {
  let left = 2166136261; let right = 0x9e3779b9;
  for (const byte of bytes) { left = Math.imul(left ^ byte, 16777619); right = Math.imul(right ^ byte, 2246822507); }
  return `${bytes.byteLength}:${left >>> 0}:${right >>> 0}`;
}
function validId(id: string): boolean { return typeof id === 'string' && id.trim().length > 0 && id.length <= 200 && !/[\p{Cc}\p{Cf}]/u.test(id); }
function checkedInput(input: SavePdfInput): SavePdfInput {
  if ((input.answerVersion !== undefined && !validAnswerVersion(input.answerVersion)) || !validId(input.ownerId) || !validId(input.missionId) || typeof input.title !== 'string' || !input.title.trim() || input.title.length > 500 || /[\p{Cc}]/u.test(input.title)
    || typeof input.filename !== 'string' || !input.filename.trim() || input.filename.length > 240 || !/\.pdf$/iu.test(input.filename) || /[\\/\p{Cc}\p{Cf}]/u.test(input.filename)
    || !SubjectBridgeColorSchema.safeParse(input.subjectBridgeColor).success) throw new CartableStorageError('invalid', 'Les informations de ce PDF sont incomplètes.');
  if (!ArrayBuffer.isView(input.bytes) || Object.prototype.toString.call(input.bytes) !== '[object Uint8Array]' || input.bytes.byteLength < 12 || input.bytes.byteLength > CARTABLE_LIMITS.bytesPerPdf) throw new CartableStorageError('invalid', 'Ce PDF est incomplet ou trop lourd (5 Mo au plus).');
  // Un fichier généré en interne est attendu, jamais une URL ni un HTML renommé.
  if (String.fromCharCode(...input.bytes.subarray(0, 5)) !== '%PDF-' || !String.fromCharCode(...input.bytes.subarray(Math.max(0, input.bytes.length - 1024))).includes('%%EOF')) throw new CartableStorageError('invalid', 'Ce fichier ne contient pas un PDF complet.');
  return { ...input, title: input.title.trim(), filename: input.filename.trim(), bytes: new Uint8Array(input.bytes) };
}
function checkedDocuments(ownerId: string, documents: readonly StoredPdf[]): StoredPdf[] {
  if (!validId(ownerId) || !Array.isArray(documents) || documents.length > CARTABLE_LIMITS.documentsPerOwner) throw new CartableStorageError('invalid', 'Les PDF de cette sauvegarde ne peuvent pas être lus.');
  const identifiers = new Set<string>();
  const metadataKeys = ['id', 'ownerId', 'missionId', 'title', 'filename', 'subjectBridgeColor', 'createdAt', 'byteLength'];
  return documents.map(document => {
    if (!document || !document.metadata || document.metadata.ownerId !== ownerId || !validId(document.metadata.id) || identifiers.has(document.metadata.id) || !isIsoDateTime(document.metadata.createdAt)) throw new CartableStorageError('invalid', 'Un PDF de cette sauvegarde est abîmé ou ne correspond pas à ce profil.');
    if (Object.keys(document.metadata).length !== metadataKeys.length + Number(validAnswerVersion(document.metadata.answerVersion)) || metadataKeys.some(key => !Object.hasOwn(document.metadata, key))) throw new CartableStorageError('invalid', 'Un PDF de cette sauvegarde est abîmé ou ne correspond pas à ce profil.');
    const source = checkedInput({ ...document.metadata, bytes: document.bytes });
    if (!Number.isSafeInteger(document.metadata.byteLength) || document.metadata.byteLength !== source.bytes.byteLength || source.title !== document.metadata.title || source.filename !== document.metadata.filename) throw new CartableStorageError('invalid', 'Un PDF de cette sauvegarde est abîmé ou ne correspond pas à ce profil.');
    identifiers.add(document.metadata.id);
    return { metadata: { id: document.metadata.id, ownerId, missionId: source.missionId, ...(source.answerVersion && {answerVersion:source.answerVersion}), title: source.title, filename: source.filename, subjectBridgeColor: source.subjectBridgeColor, createdAt: document.metadata.createdAt, byteLength: source.bytes.byteLength }, bytes: source.bytes };
  });
}

/** Métadonnées et octets distincts pour lister sans charger tous les PDF ; écriture/suppression atomique. */
export class CartableRepository {
  private connection: Promise<IDBDatabase> | null = null;
  private suppressedOwners = new Set<string>();
  private ownerEpochs = new Map<string, number>();
  private restoreLocks = new Map<string, RestoreLock>();
  constructor(private readonly options: CartableRepositoryOptions = {}) {}
  private async open(): Promise<IDBDatabase> {
    if (this.connection) return this.connection;
    this.connection = new Promise<IDBDatabase>((resolve, reject) => {
      const factory = this.options.indexedDB ?? globalThis.indexedDB;
      if (!factory) { reject(new CartableStorageError('unavailable', 'Ce navigateur ne peut pas garder de PDF. Il faut utiliser un autre navigateur ou quitter la navigation privée.')); return; }
      const operation = factory.open(this.options.databaseName ?? CARTABLE_DATABASE_NAME, 2);
      operation.onupgradeneeded = () => {
        const database = operation.result;
        if (!database.objectStoreNames.contains(DOCUMENTS)) database.createObjectStore(DOCUMENTS, { keyPath: 'id' }).createIndex('ownerId', 'ownerId', { unique: false });
        if (!database.objectStoreNames.contains(CONTENTS)) database.createObjectStore(CONTENTS, { keyPath: 'id' });
        if (!database.objectStoreNames.contains(OWNERS)) database.createObjectStore(OWNERS, { keyPath: 'ownerId' });
        if (!database.objectStoreNames.contains(SAFETY_COPIES)) database.createObjectStore(SAFETY_COPIES, { keyPath: 'ownerId' });
      };
      operation.onerror = () => reject(storageError(operation.error));
      operation.onblocked = () => reject(new CartableStorageError('storage', 'Précepteur est ouvert dans un autre onglet. Il faut fermer cet autre onglet, puis réessayer.'));
      operation.onsuccess = () => { const database = operation.result; database.onversionchange = () => { database.close(); this.connection = null; }; resolve(database); };
    }).catch(error => { this.connection = null; throw error; });
    return this.connection;
  }
  async close(): Promise<void> { const connection = this.connection; this.connection = null; if (connection) (await connection).close(); }
  private async transaction<T>(mode: IDBTransactionMode, work: (documents: IDBObjectStore, contents: IDBObjectStore, owners: IDBObjectStore, safetyCopies: IDBObjectStore) => Promise<T>): Promise<T> {
    const database = await this.open();
    const transaction = database.transaction([DOCUMENTS, CONTENTS, OWNERS, SAFETY_COPIES], mode);
    const done = new Promise<void>((resolve, reject) => { transaction.oncomplete = () => resolve(); transaction.onabort = () => reject(transaction.error ?? new DOMException('Transaction annulée', 'AbortError')); transaction.onerror = () => {}; });
    void done.catch(() => undefined);
    try {
      const result = await work(transaction.objectStore(DOCUMENTS), transaction.objectStore(CONTENTS), transaction.objectStore(OWNERS), transaction.objectStore(SAFETY_COPIES));
      await done;
      return result;
    } catch (error) {
      try { transaction.abort(); } catch { /* Déjà terminée. */ }
      await done.catch(() => undefined);
      throw storageError(error);
    }
  }
  private locallyBlocked(ownerId: string): boolean { return this.suppressedOwners.has(ownerId) || this.options.ownerAvailable?.(ownerId) === false; }
  private assertLocalOwner(ownerId: string, epoch?: number): void {
    if (!validId(ownerId)) throw new CartableStorageError('invalid', 'Précepteur ne sait pas dans quel cartable ranger ce PDF. Il faut recharger la page, puis réessayer.');
    if (this.locallyBlocked(ownerId) || (epoch !== undefined && (this.ownerEpochs.get(ownerId) ?? 0) !== epoch)) throw new CartableStorageError('deleted', 'Ce profil a changé ou a été supprimé. Le PDF n’a pas été rangé.');
  }
  async savePdf(raw: SavePdfInput): Promise<StoredPdfMetadata> {
    const input = checkedInput(raw);
    const epoch = this.ownerEpochs.get(input.ownerId) ?? 0;
    this.assertLocalOwner(input.ownerId, epoch);
    const hash = fingerprint(input.bytes);
    const result = await this.transaction('readwrite', async (documents, contents, owners) => {
      this.assertLocalOwner(input.ownerId, epoch);
      const owner = await request(owners.get(input.ownerId)) as OwnerRecord | undefined;
      if (owner?.deleted) throw new CartableStorageError('deleted', 'Ce profil a été supprimé.');
      const existing = await request(documents.index('ownerId').getAll(input.ownerId)) as MetadataRecord[];
      for (const record of existing) if (record.missionId === input.missionId && record.answerVersion === input.answerVersion && record.fingerprint === hash) {
        const content = await request(contents.get(record.id)) as { id: string; bytes: ArrayBuffer } | undefined;
        if (content && sameBytes(content.bytes, input.bytes)) { this.assertLocalOwner(input.ownerId, epoch); return publicMetadata(record); }
      }
      if (existing.length >= CARTABLE_LIMITS.documentsPerOwner) throw new CartableStorageError('quota', 'Ton cartable est plein : il contient déjà 100 PDF. Télécharge ce PDF pour le garder sur ton ordinateur.');
      let id = '';
      for (let attempt = 0; attempt < 20; attempt += 1) { const candidate = (this.options.randomId ?? newCartableIdentifier)(); if (validId(candidate) && !(await request(documents.get(candidate)))) { id = candidate; break; } }
      if (!id) throw new CartableStorageError('storage', 'Ce PDF n’a pas été rangé. Les autres PDF du cartable sont gardés. Il faut réessayer.');
      const metadata: MetadataRecord = { id, ownerId: input.ownerId, missionId: input.missionId, ...(input.answerVersion && {answerVersion:input.answerVersion}), title: input.title, filename: input.filename, subjectBridgeColor: input.subjectBridgeColor, createdAt: (this.options.now ?? (() => new Date().toISOString()))(), byteLength: input.bytes.byteLength, fingerprint: hash };
      this.assertLocalOwner(input.ownerId, epoch);
      await request(contents.add({ id, bytes: input.bytes.buffer }));
      this.assertLocalOwner(input.ownerId, epoch);
      await request(documents.add(metadata));
      return publicMetadata(metadata);
    });
    this.options.onChange?.();
    return result;
  }
  async list(ownerId: string): Promise<StoredPdfMetadata[]> {
    if (!validId(ownerId) || this.locallyBlocked(ownerId)) return [];
    return this.transaction('readonly', async (documents, _contents, owners) => {
      if ((await request(owners.get(ownerId)) as OwnerRecord | undefined)?.deleted) return [];
      const records = await request(documents.index('ownerId').getAll(ownerId)) as MetadataRecord[];
      return this.locallyBlocked(ownerId) ? [] : records.map(publicMetadata).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    });
  }
  async get(ownerId: string, id: string): Promise<{ metadata: StoredPdfMetadata; bytes: Uint8Array } | null> {
    if (!validId(ownerId) || !validId(id) || this.locallyBlocked(ownerId)) return null;
    return this.transaction('readonly', async (documents, contents, owners) => {
      if ((await request(owners.get(ownerId)) as OwnerRecord | undefined)?.deleted) return null;
      const metadata = await request(documents.get(id)) as MetadataRecord | undefined;
      if (!metadata || metadata.ownerId !== ownerId) return null;
      const content = await request(contents.get(id)) as { id: string; bytes: ArrayBuffer } | undefined;
      if (!content || content.bytes.byteLength !== metadata.byteLength || this.locallyBlocked(ownerId)) return null;
      return { metadata: publicMetadata(metadata), bytes: new Uint8Array(content.bytes) };
    });
  }
  /** Un seul instantané IDB : un fichier absent/abîmé fait échouer l'export entier. */
  private async readDocuments(ownerId: string, documents: IDBObjectStore, contents: IDBObjectStore): Promise<StoredPdf[]> {
    const records = await request(documents.index('ownerId').getAll(ownerId)) as MetadataRecord[];
    const result: StoredPdf[] = [];
    for (const record of records) {
      const content = await request(contents.get(record.id)) as { id: string; bytes: ArrayBuffer } | undefined;
      if (!content || !content.bytes || content.bytes.byteLength !== record.byteLength) throw new CartableStorageError('storage', 'Un PDF du cartable est abîmé. La sauvegarde n’a pas été faite, car il y manquerait ce PDF.');
      const bytes = new Uint8Array(content.bytes);
      if (fingerprint(bytes) !== record.fingerprint) throw new CartableStorageError('storage', 'Un PDF du cartable est abîmé. La sauvegarde n’a pas été faite.');
      result.push({ metadata: publicMetadata(record), bytes });
    }
    return checkedDocuments(ownerId, result).sort((a, b) => b.metadata.createdAt.localeCompare(a.metadata.createdAt));
  }
  async exportOwner(ownerId: string): Promise<StoredPdf[]> {
    this.assertLocalOwner(ownerId);
    const epoch = this.ownerEpochs.get(ownerId) ?? 0;
    return this.transaction('readonly', async (documents, contents, owners) => {
      this.assertLocalOwner(ownerId, epoch);
      if ((await request(owners.get(ownerId)) as OwnerRecord | undefined)?.deleted) throw new CartableStorageError('deleted', 'Ce profil a été supprimé.');
      const snapshot = await this.readDocuments(ownerId, documents, contents);
      this.assertLocalOwner(ownerId, epoch);
      return snapshot;
    });
  }
  /** Appelé après avoir achevé la file des suppressions/réactivations, avant le remplacement complet. */
  prepareRestore(ownerId: string): void {
    if (!validId(ownerId)) throw new CartableStorageError('invalid', 'Profil explicite attendu.');
    if (profileCleanupBlocksRestore(ownerId)) throw new CartableStorageError('storage', 'Des PDF supprimés ne sont pas encore effacés de cet appareil. Attendez un instant, puis réessayez.');
    if (this.restoreLocks.has(ownerId)) throw new CartableStorageError('storage', 'Une restauration est déjà en cours pour ce profil.');
    const wasSuppressed = this.suppressedOwners.has(ownerId);
    this.suppressOwner(ownerId);
    this.restoreLocks.set(ownerId, { token: newCartableIdentifier(), epoch: this.ownerEpochs.get(ownerId)!, wasSuppressed });
  }
  private assertRestoreLock(ownerId: string, lock: RestoreLock): void {
    if (this.restoreLocks.get(ownerId)?.token !== lock.token || this.ownerEpochs.get(ownerId) !== lock.epoch) throw new CartableStorageError('deleted', 'Le profil a changé pendant la restauration. Aucun PDF n’a été remplacé.');
  }
  private finishRestore(ownerId: string, lock: RestoreLock, succeeded: boolean): void {
    if (this.restoreLocks.get(ownerId)?.token !== lock.token) return;
    this.restoreLocks.delete(ownerId);
    // Une vraie suppression concurrente conserve sa garde, même si le remplacement a été annulé.
    if (this.ownerEpochs.get(ownerId) !== lock.epoch) return;
    this.ownerEpochs.set(ownerId, lock.epoch + 1);
    if (succeeded || !lock.wasSuppressed) this.suppressedOwners.delete(ownerId);
  }
  /** Le profil local est compensé si la transaction des PDF ne confirme pas son commit. */
  async restoreOwner(ownerId: string, rawDocuments: StoredPdf[], callbacks: RestoreOwnerCallbacks): Promise<void> {
    let lock = this.restoreLocks.get(ownerId);
    let profileApplied = false;
    let callbackFailed = false;
    let callbackError: unknown;
    let succeeded = false;
    try {
      const imported = checkedDocuments(ownerId, rawDocuments);
      if (imported.reduce((total, document) => total + document.metadata.byteLength, 0) > CARTABLE_LIMITS.bytesPerArchive) throw new CartableStorageError('invalid', 'Les PDF de cette sauvegarde pèsent plus de 25 Mo, la limite. Aucun PDF n’a été remplacé.');
      if (!callbacks || typeof callbacks.applyProfile !== 'function' || typeof callbacks.rollbackProfile !== 'function') throw new CartableStorageError('invalid', 'Les opérations de restauration du profil sont absentes.');
      if (!lock) { this.prepareRestore(ownerId); lock = this.restoreLocks.get(ownerId)!; }
      const currentLock = lock;
      await this.transaction('readwrite', async (documents, contents, owners, safetyCopies) => {
        if (profileCleanupBlocksRestore(ownerId)) throw new CartableStorageError('storage', 'Des PDF supprimés ne sont pas encore effacés de cet appareil. Attendez un instant, puis réessayez.');
        this.assertRestoreLock(ownerId, currentLock);
        const previousOwner = await request(owners.get(ownerId)) as OwnerRecord | undefined;
        const previousDocuments = await this.readDocuments(ownerId, documents, contents);
        const previousSafety = await request(safetyCopies.get(ownerId)) as StoredSafetyCopy | undefined;
        const previousSafetyProfile = parseProfileBackup(previousSafety?.backup, 'file');
        // Les anciennes restaurations n'indiquent pas quels PDF elles ont posés : on sauvegarde l'état actuel.
        const restoredIds = Array.isArray(previousOwner?.restoredDocumentIds) ? new Set(previousOwner.restoredDocumentIds) : null;
        const cartableUnchanged = restoredIds?.size === previousDocuments.length &&
          previousDocuments.every(document => restoredIds.has(document.metadata.id));
        const sameSafety: CartableRestoreSafety['canKeep'] = (copy) => previousSafety?.savedAt === copy.savedAt &&
          previousSafetyProfile?.profile.id === ownerId && previousSafetyProfile.profile.createdAt === copy.backup.profile.createdAt &&
          sameBackupContent(previousSafetyProfile, copy.backup) &&
          Array.isArray(previousSafety.documents);
        const cartableSafety: CartableRestoreSafety = {
          canKeep: (copy) => cartableUnchanged && sameSafety(copy),
          restoringCopy: (copy) => {
            if (!previousSafety || !sameSafety(copy) || previousSafety.documents.length !== imported.length) return false;
            const importedById = new Map(imported.map(document => [document.metadata.id, document]));
            return previousSafety.documents.every(document => {
              const incoming = importedById.get(document.metadata.id);
              return incoming && JSON.stringify(incoming.metadata) === JSON.stringify(document.metadata) &&
                sameBytes(document.bytes, incoming.bytes);
            });
          },
        };
        if (previousDocuments.reduce((total, document) => total + document.metadata.byteLength, 0) > CARTABLE_LIMITS.bytesPerArchive) throw new CartableStorageError('quota', 'Les PDF actuels de ce profil pèsent plus de 25 Mo. Précepteur ne peut pas en garder une copie de sécurité, donc il n’a rien remplacé.');
        for (const document of imported) {
          const collision = await request(documents.get(document.metadata.id)) as MetadataRecord | undefined;
          if (collision && collision.ownerId !== ownerId) throw new CartableStorageError('invalid', 'Un PDF de cette sauvegarde est déjà dans le cartable d’un autre enfant. Aucun PDF n’a été remplacé.');
        }
        this.assertRestoreLock(ownerId, currentLock);
        await this.purgeOwner(ownerId, documents, contents);
        for (const document of imported) {
          await request(contents.add({ id: document.metadata.id, bytes: document.bytes.buffer }));
          await request(documents.add({ ...document.metadata, fingerprint: fingerprint(document.bytes) } satisfies MetadataRecord));
        }
        await request(owners.put({
          ownerId, deleted: false, generation: (previousOwner?.generation ?? 0) + 1,
          restorationToken: newCartableIdentifier(), completeRestore: true,
          restoredDocumentIds: imported.map(document => document.metadata.id),
        } satisfies OwnerRecord));
        this.assertRestoreLock(ownerId, currentLock);
        let applied: ReturnType<RestoreOwnerCallbacks['applyProfile']>;
        profileApplied = true;
        try { applied = callbacks.applyProfile(cartableSafety); } catch (error) { callbackFailed = true; callbackError = error; throw error; }
        if (!applied || typeof applied !== 'object' || !Object.hasOwn(applied, 'safety') || 'then' in applied) throw new CartableStorageError('invalid', 'La restauration du profil doit être synchrone et fournir sa copie de sécurité.');
        this.assertRestoreLock(ownerId, currentLock);
        if (applied.safety !== null) {
          const safety = applied.safety;
          const backup = parseProfileBackup(safety?.backup, 'file');
          if (!backup || backup.profile.id !== ownerId || !isIsoDateTime(safety?.savedAt)) throw new CartableStorageError('invalid', 'La copie de sécurité du profil n’est pas valide.');
          if (applied.keepSafetyDocuments) {
            if (!cartableSafety.canKeep(safety)) throw new CartableStorageError('invalid', 'La copie de sécurité a changé pendant la restauration.');
          } else {
            await request(safetyCopies.put({ ownerId, savedAt: safety.savedAt, backup, documents: previousDocuments.map(document => ({ metadata: document.metadata, bytes: new Uint8Array(document.bytes).buffer })) } satisfies StoredSafetyCopy));
          }
        } else {
          if (previousDocuments.length > 0) throw new CartableStorageError('invalid', 'Une copie de sécurité du profil est nécessaire avant de remplacer ses PDF.');
          await request(safetyCopies.delete(ownerId));
        }
        this.assertRestoreLock(ownerId, currentLock);
      });
      succeeded = true;
    } catch (error) {
      if (profileApplied) {
        try { callbacks.rollbackProfile(); } catch { throw new CartableStorageError('storage', 'Les PDF n’ont pas changé, mais le profil n’a pas pu être remis comme avant. Gardez votre sauvegarde et recommencez avant que votre enfant travaille.'); }
      }
      if (callbackFailed) throw callbackError;
      throw error;
    } finally {
      if (lock) this.finishRestore(ownerId, lock, succeeded);
    }
    this.options.onChange?.();
  }
  async readSafetySnapshot(ownerId: string): Promise<CartableSafetySnapshot | null> {
    if (!validId(ownerId) || this.locallyBlocked(ownerId)) return null;
    return this.transaction('readonly', async (_documents, _contents, owners, safetyCopies) => {
      if ((await request(owners.get(ownerId)) as OwnerRecord | undefined)?.deleted) return null;
      const stored = await request(safetyCopies.get(ownerId)) as StoredSafetyCopy | undefined;
      if (!stored) return null;
      const backup = parseProfileBackup(stored.backup, 'file');
      if (!backup || backup.profile.id !== ownerId || !isIsoDateTime(stored.savedAt) || !Array.isArray(stored.documents)) throw new CartableStorageError('storage', 'La copie de sécurité est abîmée. Elle ne peut pas être remise en place.');
      const documents = checkedDocuments(ownerId, stored.documents.map(document => ({ metadata: document.metadata, bytes: new Uint8Array(document.bytes) })));
      return this.locallyBlocked(ownerId) ? null : { savedAt: stored.savedAt, backup, documents };
    });
  }
  suppressOwner(ownerId: string): void { this.suppressedOwners.add(ownerId); this.ownerEpochs.set(ownerId, (this.ownerEpochs.get(ownerId) ?? 0) + 1); }
  private async purgeOwner(ownerId: string, documents: IDBObjectStore, contents: IDBObjectStore): Promise<void> {
    const ids = await request(documents.index('ownerId').getAllKeys(ownerId));
    for (const id of ids) { await request(contents.delete(id)); await request(documents.delete(id)); }
  }
  /** false : aucune purge confirmée, donc aucun acquittement de la demande n'est permis. */
  async deleteOwner(ownerId: string, cleanupToken?: string): Promise<boolean> {
    if (!validId(ownerId)) throw new CartableStorageError('invalid', 'Profil explicite attendu.');
    if (cleanupToken && !isCurrentProfileCleanup(ownerId, cleanupToken)) return false;
    this.suppressOwner(ownerId);
    const deleted = await this.transaction('readwrite', async (documents, contents, owners, safetyCopies) => {
      if (cleanupToken && !isCurrentProfileCleanup(ownerId, cleanupToken)) return false;
      const previous = await request(owners.get(ownerId)) as OwnerRecord | undefined;
      await request(owners.put({ ownerId, deleted: true, generation: (previous?.generation ?? 0) + 1 } satisfies OwnerRecord));
      await this.purgeOwner(ownerId, documents, contents);
      await request(safetyCopies.delete(ownerId));
      return true;
    });
    if (deleted) this.options.onChange?.();
    return deleted;
  }
  async reactivateOwner(ownerId: string, token: string, clearExisting = false): Promise<void> {
    if (!validId(ownerId) || !validId(token)) throw new CartableStorageError('invalid', 'Profil et restauration explicites attendus.');
    await this.transaction('readwrite', async (documents, contents, owners) => {
      if (profileCleanupBlocksRestore(ownerId)) throw new CartableStorageError('storage', 'Des PDF supprimés ne sont pas encore effacés de cet appareil. Attendez un instant, puis réessayez.');
      if (this.restoreLocks.has(ownerId)) throw new CartableStorageError('storage', 'Le cartable est en cours de restauration.');
      const previous = await request(owners.get(ownerId)) as OwnerRecord | undefined;
      // Un ancien ordre différé ne purge pas les PDF d'une restauration complète confirmée.
      if (previous?.completeRestore && !previous.deleted) return;
      if (previous?.restorationToken === token && !previous.deleted) return;
      if (clearExisting || previous?.deleted || this.suppressedOwners.has(ownerId)) await this.purgeOwner(ownerId, documents, contents);
      await request(owners.put({ ownerId, deleted: false, generation: (previous?.generation ?? 0) + 1, restorationToken: token } satisfies OwnerRecord));
    });
    this.ownerEpochs.set(ownerId, (this.ownerEpochs.get(ownerId) ?? 0) + 1);
    this.suppressedOwners.delete(ownerId);
    this.options.onChange?.();
  }
  async deleteAll(ownerIds: readonly string[] = []): Promise<void> {
    if (ownerIds.length > 1000 || ownerIds.some(id => !validId(id))) throw new CartableStorageError('invalid', 'Liste de profils invalide.');
    const alreadySuppressed = new Set(this.suppressedOwners);
    for (const id of ownerIds) this.suppressOwner(id);
    try {
      const removedOwners = await this.transaction('readwrite', async (documents, contents, owners, safetyCopies) => {
        const records = await request(documents.getAll()) as MetadataRecord[];
        const knownOwners = await request(owners.getAllKeys());
        const safetyOwners = await request(safetyCopies.getAllKeys());
        const ids = [...new Set([...ownerIds, ...records.map(record => record.ownerId), ...knownOwners, ...safetyOwners].filter((id): id is string => typeof id === 'string'))];
        for (const ownerId of ids) {
          const previous = await request(owners.get(ownerId)) as OwnerRecord | undefined;
          await request(owners.put({ ownerId, deleted: true, generation: (previous?.generation ?? 0) + 1 } satisfies OwnerRecord));
        }
        await request(contents.clear()); await request(documents.clear());
        await request(safetyCopies.clear());
        return ids;
      });
      for (const id of removedOwners) this.suppressOwner(id);
      this.options.onChange?.();
    } catch (error) {
      for (const id of ownerIds) if (!alreadySuppressed.has(id)) this.suppressedOwners.delete(id);
      throw error;
    }
  }
}
