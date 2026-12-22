'use client';

/**
 * Mémo local du coffre de la famille, un par profil, sous `precepteur-coffre@<profil>` (clé que la
 * sauvegarde ignore : voir `VAULT_STATE_KEY`). Il retient :
 * - l'empreinte du contenu et la date du dernier envoi réussi : rien n'est renvoyé tant que rien n'a changé ;
 * - `serverSavedAt` : la version du coffre sur laquelle cet appareil se base (celle qu'il a envoyée en dernier
 *   ou restaurée). Le serveur la compare à la version courante pour ne pas écraser, sans le dire, ce qu'un
 *   autre appareil a sauvegardé depuis ;
 * - `childKey` : la clé d'enfant avec laquelle la dernière copie est partie. Le coffre est cloisonné par enfant : une copie
 *   rangée sans clé (avant le cloisonnement) n'est lisible que par un parent, et `undefined` (mémo d'avant) fait renvoyer une fois
 *   la copie avec sa clé, même si rien n'a changé ;
 * - `conflict` : le serveur a refusé un envoi parce qu'un autre appareil a sauvegardé une version plus
 *   récente. L'envoi automatique reste en pause pour ce profil jusqu'à ce qu'un parent tranche, dans
 *   Réglages › Sauvegarde ;
 * - `blocked` : le serveur a refusé la copie pour une raison qu'un nouvel essai ne change pas (coffre plein, demande refusée,
 *   appareil pas rattaché à cet enfant). L'envoi automatique s'arrête pour CE contenu : il ne reprend que si le contenu change, ou
 *   si un parent agit (« Sauvegarder maintenant »). Réglages › Sauvegarde le dit.
 */

import { restorableBackupFingerprint, type RestorableBackup } from '@/stores/profileArchiveFormat';
import { browserLocalStorage, childStorageKey, VAULT_STATE_KEY } from '@/stores/storageKeys';

/** Pourquoi l'envoi automatique est arrêté pour ce contenu. */
export type VaultBlockReason = 'full' | 'too-big' | 'refused' | 'not-this-child';

export interface VaultBlock {
  reason: VaultBlockReason;
  /** Contenu pour lequel le serveur a refusé : un autre contenu relance un essai. */
  fingerprint: string;
  at: string;
}

export interface VaultRecord {
  fingerprint: string;
  sentAt: string;
  serverSavedAt: string | null;
  /** Clé d'enfant de la dernière copie envoyée (`null` : envoyée sans clé) ; `undefined` : mémo d'avant le cloisonnement. */
  childKey: string | null | undefined;
  conflict: boolean;
  blocked: VaultBlock | null;
}

const vaultKey = (profileId: string) => childStorageKey(VAULT_STATE_KEY, profileId);
const BLOCK_REASONS: readonly string[] = ['full', 'too-big', 'refused', 'not-this-child'];

function parseBlock(raw: unknown): VaultBlock | null {
  if (!raw || typeof raw !== 'object') return null;
  const block = raw as Partial<VaultBlock>;
  if (typeof block.reason !== 'string' || !BLOCK_REASONS.includes(block.reason)) return null;
  if (typeof block.fingerprint !== 'string' || typeof block.at !== 'string') return null;
  return { reason: block.reason as VaultBlockReason, fingerprint: block.fingerprint, at: block.at };
}

/** Le mémo de ce profil, ou `null`. */
export function readVaultRecord(profileId: string): VaultRecord | null {
  try {
    const raw = browserLocalStorage()?.getItem(vaultKey(profileId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<VaultRecord>;
    if (typeof parsed.fingerprint !== 'string' || typeof parsed.sentAt !== 'string') return null;
    return {
      fingerprint: parsed.fingerprint,
      sentAt: parsed.sentAt,
      serverSavedAt: typeof parsed.serverSavedAt === 'string' ? parsed.serverSavedAt : null,
      childKey: typeof parsed.childKey === 'string' ? parsed.childKey : parsed.childKey === null ? null : undefined,
      conflict: parsed.conflict === true,
      blocked: parseBlock(parsed.blocked),
    };
  } catch {
    return null;
  }
}

/** Met à jour le mémo (les champs absents gardent leur valeur). */
export function patchVaultRecord(profileId: string, patch: Partial<VaultRecord>): void {
  const current: VaultRecord = readVaultRecord(profileId) ?? {
    fingerprint: '',
    sentAt: new Date(0).toISOString(),
    serverSavedAt: null,
    childKey: undefined,
    conflict: false,
    blocked: null,
  };
  try {
    browserLocalStorage()?.setItem(vaultKey(profileId), JSON.stringify({ ...current, ...patch }));
  } catch {
    // Stockage plein : on renverra une fois de plus, sans conséquence.
  }
}

/** Oublie le mémo d'un profil (sa copie a été supprimée du coffre) : le prochain envoi repart de zéro. */
export function forgetVaultRecord(profileId: string): void {
  try {
    browserLocalStorage()?.removeItem(vaultKey(profileId));
  } catch {
    // rien à oublier
  }
}

/** Un autre appareil a sauvegardé plus récent : l'envoi automatique s'arrête pour ce profil. */
export function markVaultConflict(profileId: string): void {
  patchVaultRecord(profileId, { conflict: true });
}

/** Le parent a tranché (ou la sauvegarde du coffre n'existe plus) : l'envoi automatique peut reprendre. */
export function clearVaultConflict(profileId: string): void {
  if (readVaultRecord(profileId)?.conflict) patchVaultRecord(profileId, { conflict: false });
}

/** Le serveur refuse cette copie et un nouvel essai n'y changerait rien : l'envoi automatique s'arrête pour ce contenu. */
export function markVaultBlocked(profileId: string, reason: VaultBlockReason, fingerprint: string): void {
  patchVaultRecord(profileId, { blocked: { reason, fingerprint, at: new Date().toISOString() } });
}

/** Un parent a agi (« Sauvegarder maintenant ») : l'arrêt est levé, le prochain essai dira si le serveur accepte désormais. */
export function clearVaultBlock(profileId: string): void {
  if (readVaultRecord(profileId)?.blocked) patchVaultRecord(profileId, { blocked: null });
}

/**
 * Ce profil vient d'être restauré depuis le coffre : cet appareil se base désormais sur cette version.
 * Version courante : le contenu est celui du coffre, rien à renvoyer. Version précédente : l'empreinte est
 * laissée vide, l'état restauré sera envoyé comme la nouvelle version courante (la plus récente passe en
 * « précédente »). `savedAtUtc` est la date de la version COURANTE du coffre au moment de la restauration.
 * La clé d'enfant n'est pas connue (la copie peut être d'avant le cloisonnement) : la copie repartira une fois avec la sienne.
 */
export function noteRestoredFromVault(
  profileId: string,
  backup: RestorableBackup,
  vault: { savedAtUtc: string; current: boolean }
): void {
  patchVaultRecord(profileId, {
    fingerprint: vault.current ? restorableBackupFingerprint(backup) : '',
    sentAt: new Date().toISOString(),
    serverSavedAt: vault.savedAtUtc,
    childKey: undefined,
    conflict: false,
    blocked: null,
  });
}
