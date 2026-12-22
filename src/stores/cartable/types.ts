import type { SubjectBridgeColor } from '@/ai/schemas/monoconsigne.schema';
import type { ProfileBackup } from '../backupFormat';

export interface StoredPdfMetadata {
  id: string;
  ownerId: string;
  missionId: string;
  title: string;
  filename: string;
  subjectBridgeColor: SubjectBridgeColor;
  createdAt: string;
  byteLength: number;
  /** Version des lignes au moment de la création, sans leur contenu. */
  answerVersion?: string;
}
export function validAnswerVersion(value: unknown): value is string {
  return typeof value === 'string' && /^(draft|copy)-[a-z0-9]{1,10}-[a-z0-9]{1,12}$/u.test(value);
}
export interface SavePdfInput extends Omit<StoredPdfMetadata, 'id' | 'createdAt' | 'byteLength'> {
  bytes: Uint8Array;
}
export interface StoredPdf { metadata: StoredPdfMetadata; bytes: Uint8Array }
export interface CartableSafetySnapshot { savedAt: string; backup: ProfileBackup; documents: StoredPdf[] }
type SafetyProfile = Pick<CartableSafetySnapshot, 'savedAt' | 'backup'>;
export interface CartableRestoreSafety {
  canKeep: (copy: SafetyProfile) => boolean;
  restoringCopy: (copy: SafetyProfile) => boolean;
}
/** Les callbacks sont synchrones : ils s'exécutent pendant la transaction IndexedDB. */
export interface RestoreOwnerCallbacks {
  applyProfile: (cartable: CartableRestoreSafety) => { safety: SafetyProfile | null; keepSafetyDocuments?: boolean };
  rollbackProfile: () => void;
}
export type CartableErrorCode = 'unavailable' | 'invalid' | 'quota' | 'deleted' | 'storage';
export class CartableStorageError extends Error {
  constructor(public readonly code: CartableErrorCode, message: string) {
    super(message);
    this.name = 'CartableStorageError';
  }
}
export const CARTABLE_LIMITS = { bytesPerPdf: 5 * 1024 * 1024, documentsPerOwner: 100, bytesPerArchive: 25 * 1024 * 1024 } as const;
export const newCartableIdentifier = (): string => globalThis.crypto?.randomUUID?.() ?? `pdf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 14)}`;
