import { confirmProfileCleanup, isCurrentProfileCleanup, pendingProfileCleanupOwners, profileCleanupBlocksRestore, profileCleanupIntent, profileCleanupPartConfirmed, profileCleanupPassId, registerProfileCleanupStore, resumeProfileCleanupStores, subscribeProfileCleanup } from '../profileCleanup';
import { browserLocalStorage } from '../storageKeys';
import { cartableRepository } from './instance';
import { newCartableIdentifier, CartableStorageError } from './types';

/** Hors des clés d'un enfant : le mémo survit à la suppression de son profil local. */
export const CARTABLE_DELETIONS_KEY = 'precepteur-cartable-deletions-v1';
export const CARTABLE_REACTIVATIONS_KEY = 'precepteur-cartable-reactivations-v1';
const memoryPending = new Set<string>();
const coordinatedRequests = new Map<string, string>();
type Reactivation = { ownerId: string; token: string; clearExisting: boolean };
const memoryReactivations = new Map<string, Reactivation>();
const listeners = new Set<() => void>();
let pendingCount = 0;
let reactivationCount = 0;
let resume: Promise<void> | null = null;
let needsAnotherPass = false;
let attemptedPass = -1;
const attempted = new Set<string>();
function readLegacyPending(): Set<string> {
  const current = (owner: string) => {
    const intent = profileCleanupIntent(owner);
    if (intent) coordinatedRequests.set(owner, intent.token);
    return !coordinatedRequests.has(owner) || isCurrentProfileCleanup(owner, coordinatedRequests.get(owner)!);
  };
  const pending = new Set([...memoryPending].filter(current));
  try {
    const value: unknown = JSON.parse(browserLocalStorage()?.getItem(CARTABLE_DELETIONS_KEY) ?? '[]');
    if (Array.isArray(value)) for (const id of value) if (typeof id === 'string' && id.length <= 160 && current(id)) pending.add(id);
  } catch { /* L'intention en mémoire reste visible ; aucune confirmation d'effacement. */ }
  return pending;
}
function readPending(): Set<string> {
  return new Set([...readLegacyPending(), ...pendingProfileCleanupOwners('cartable')]);
}
function persistPending(pending: Set<string>): void {
  memoryPending.clear();
  for (const id of pending) memoryPending.add(id);
  try {
    const storage = browserLocalStorage();
    if (pending.size) storage?.setItem(CARTABLE_DELETIONS_KEY, JSON.stringify([...pending]));
    else storage?.removeItem(CARTABLE_DELETIONS_KEY);
  } catch { /* Le statut reste en attente et peut être retenté. */ }
  pendingCount = readPending().size;
  for (const listener of listeners) listener();
}
function readReactivations(): Map<string, Reactivation> {
  const result = new Map<string, Reactivation>();
  try {
    const value: unknown = JSON.parse(browserLocalStorage()?.getItem(CARTABLE_REACTIVATIONS_KEY) ?? '[]');
    if (Array.isArray(value)) for (const entry of value) {
      if (entry && typeof entry.ownerId === 'string' && entry.ownerId.length <= 160 && typeof entry.token === 'string' && entry.token.length <= 160 && typeof entry.clearExisting === 'boolean') result.set(entry.ownerId, entry);
    }
  } catch { /* L'intention en mémoire reste disponible. */ }
  for (const [owner, entry] of memoryReactivations) result.set(owner, entry);
  return result;
}
function persistReactivations(entries: Map<string, Reactivation>): void {
  memoryReactivations.clear();
  for (const [owner, entry] of entries) memoryReactivations.set(owner, entry);
  try {
    const storage = browserLocalStorage();
    if (entries.size) storage?.setItem(CARTABLE_REACTIVATIONS_KEY, JSON.stringify([...entries.values()]));
    else storage?.removeItem(CARTABLE_REACTIVATIONS_KEY);
  } catch { /* Une reprise utilise le jeton IDB, sans effacer de nouveau les PDF ultérieurs. */ }
  reactivationCount = readReactivations().size;
  for (const listener of listeners) listener();
}
export function subscribeCartableDeletions(listener: () => void): () => void { listeners.add(listener); return () => listeners.delete(listener); }
export function getPendingCartableDeletionCount(): number { return pendingCount; }
export function getPendingCartableReactivationCount(): number { return reactivationCount; }
export function readCartableDeletionStatus(ownerId: string): 'pending' | 'none' { return readPending().has(ownerId) ? 'pending' : 'none'; }

/** Une restauration complète ne court jamais en parallèle d'un ancien ordre de nettoyage. */
export async function prepareCartableRestore(ownerId: string): Promise<void> {
  await resumeCartableDeletions();
  if (profileCleanupBlocksRestore(ownerId) || readPending().has(ownerId) || readReactivations().has(ownerId)) throw new CartableStorageError('storage', 'Des PDF supprimés ne sont pas encore effacés de cet appareil. Attendez un instant, puis réessayez de restaurer le profil.');
  cartableRepository.prepareRestore(ownerId);
}

/** Appelé avant le retrait du registre de profils : bloque immédiatement les écritures tardives. */
export function scheduleProfileCartableDeletion(ownerId: string): void {
  const intent = profileCleanupIntent(ownerId);
  if (intent) coordinatedRequests.set(ownerId, intent.token);
  const pending = readLegacyPending();
  pending.add(ownerId);
  persistPending(pending);
  cartableRepository.suppressOwner(ownerId);
  needsAnotherPass = true;
  void resumeCartableDeletions();
}

/** Seulement après une restauration explicite réussie du profil ; aucun ancien PDF n'est récupéré. */
export function scheduleCartableOwnerReactivation(ownerId: string): void {
  const entries = readReactivations();
  entries.set(ownerId, { ownerId, token: newCartableIdentifier(), clearExisting: readPending().has(ownerId) });
  persistReactivations(entries);
  needsAnotherPass = true;
  void resumeCartableDeletions();
}

/** Reprise vérifiable au lancement. Une indisponibilité IDB garde une intention durable et visible. */
function resumeOwnCartableDeletions(): Promise<void> {
  if (resume) return resume;
  if (attemptedPass !== profileCleanupPassId()) { attemptedPass = profileCleanupPassId(); attempted.clear(); }
  const pass = async () => {
    const pending = readPending();
    pendingCount = pending.size;
    reactivationCount = readReactivations().size;
    for (const owner of pending) cartableRepository.suppressOwner(owner);
    let owner: string | undefined;
    while ((owner = [...readPending()].find((id) => !attempted.has(`${id}:${profileCleanupIntent(id, 'cartable')?.token ?? 'legacy'}`))) !== undefined) {
      const intent = profileCleanupIntent(owner, 'cartable');
      if (intent) coordinatedRequests.set(owner, intent.token);
      attempted.add(`${owner}:${intent?.token ?? 'legacy'}`);
      try {
        if (!intent || !profileCleanupPartConfirmed(intent, 'cartable')) {
          if (!await cartableRepository.deleteOwner(owner, intent?.token)) continue;
        }
        const latest = readLegacyPending();
        if (latest.delete(owner)) {
          persistPending(latest);
          if (readLegacyPending().has(owner)) throw new CartableStorageError('storage', 'La suppression précédente reste en attente.');
        }
        confirmProfileCleanup(owner, 'cartable', intent?.token);
        refreshCounts();
      } catch {
        // Pas de « supprimé » affiché tant que l'IDB n'a pas confirmé la transaction.
      }
    }
    for (const entry of readReactivations().values()) {
      try {
        if (profileCleanupBlocksRestore(entry.ownerId)) throw new CartableStorageError('storage', 'La suppression précédente reste en attente.');
        // Retirer d'abord l'ancien ordre de suppression : il ne doit pas rejouer après réactivation.
        const remaining = readLegacyPending();
        remaining.delete(entry.ownerId);
        persistPending(remaining);
        if (readPending().has(entry.ownerId)) throw new CartableStorageError('storage', 'La suppression précédente reste en attente.');
        await cartableRepository.reactivateOwner(entry.ownerId, entry.token, entry.clearExisting);
        const latest = readReactivations();
        if (latest.get(entry.ownerId)?.token === entry.token) latest.delete(entry.ownerId);
        persistReactivations(latest);
      } catch {
        // Le profil est restauré ; la réouverture des nouveaux PDF attend une confirmation séparée.
      }
    }
  };
  const work = async () => {
    do { needsAnotherPass = false; await pass(); } while (needsAnotherPass);
  };
  resume = work().finally(() => { resume = null; });
  return resume;
}

function refreshCounts(): void {
  pendingCount = readPending().size;
  reactivationCount = readReactivations().size;
  for (const listener of listeners) listener();
}
subscribeProfileCleanup(() => {
  refreshCounts();
  // L'autre dépôt peut avoir achevé la dernière partie d'une suppression.
  if (readReactivations().size) { needsAnotherPass = true; if (!resume) void resumeCartableDeletions(); }
});

registerProfileCleanupStore('cartable', resumeOwnCartableDeletions);
export function resumeCartableDeletions(): Promise<void> { return resumeProfileCleanupStores(); }
