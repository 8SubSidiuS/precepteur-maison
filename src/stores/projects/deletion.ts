import { confirmProfileCleanup, isCurrentProfileCleanup, pendingProfileCleanupOwners, profileCleanupBlocksRestore, profileCleanupIntent, profileCleanupPartConfirmed, profileCleanupPassId, registerProfileCleanupStore, resumeProfileCleanupStores, subscribeProfileCleanup } from '../profileCleanup';
import { browserLocalStorage } from '../storageKeys';
import { projectRepository } from './repository';
import { newProjectIdentifier, ProjectStorageError } from './types';

/** Hors des clés d'un enfant : le mémo survit à la suppression de son profil local. */
export const PROJECT_DELETIONS_KEY = 'precepteur-project-deletions-v1';
export const PROJECT_REACTIVATIONS_KEY = 'precepteur-project-reactivations-v1';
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
    const value: unknown = JSON.parse(browserLocalStorage()?.getItem(PROJECT_DELETIONS_KEY) ?? '[]');
    if (Array.isArray(value)) for (const id of value) if (typeof id === 'string' && id.length <= 160 && current(id)) pending.add(id);
  } catch { /* L'intention en mémoire reste visible ; aucune confirmation d'effacement. */ }
  return pending;
}
function readPending(): Set<string> {
  return new Set([...readLegacyPending(), ...pendingProfileCleanupOwners('projects')]);
}
function persistPending(pending: Set<string>): void {
  memoryPending.clear();
  for (const id of pending) memoryPending.add(id);
  try {
    const storage = browserLocalStorage();
    if (pending.size) storage?.setItem(PROJECT_DELETIONS_KEY, JSON.stringify([...pending]));
    else storage?.removeItem(PROJECT_DELETIONS_KEY);
  } catch { /* Le statut reste en attente et peut être retenté. */ }
  pendingCount = readPending().size;
  for (const listener of listeners) listener();
}
function readReactivations(): Map<string, Reactivation> {
  const result = new Map<string, Reactivation>();
  try {
    const value: unknown = JSON.parse(browserLocalStorage()?.getItem(PROJECT_REACTIVATIONS_KEY) ?? '[]');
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
    if (entries.size) storage?.setItem(PROJECT_REACTIVATIONS_KEY, JSON.stringify([...entries.values()]));
    else storage?.removeItem(PROJECT_REACTIVATIONS_KEY);
  } catch { /* Une reprise utilise le jeton IDB, sans effacer de nouveau les projets ultérieurs. */ }
  reactivationCount = readReactivations().size;
  for (const listener of listeners) listener();
}
export function subscribeProjectDeletions(listener: () => void): () => void { listeners.add(listener); return () => listeners.delete(listener); }
export function getPendingProjectDeletionCount(): number { return pendingCount; }
export function getPendingProjectReactivationCount(): number { return reactivationCount; }
export function readProjectDeletionStatus(ownerId: string): 'pending' | 'none' { return readPending().has(ownerId) ? 'pending' : 'none'; }

/** Appelé avant le retrait du registre de profils : bloque immédiatement les écritures tardives. */
export function scheduleProfileProjectDeletion(ownerId: string): void {
  const intent = profileCleanupIntent(ownerId);
  if (intent) coordinatedRequests.set(ownerId, intent.token);
  const pending = readLegacyPending();
  pending.add(ownerId);
  persistPending(pending);
  projectRepository.suppressOwner(ownerId);
  needsAnotherPass = true;
  void resumeProjectDeletions();
}

/** Seulement après une restauration explicite réussie du profil ; aucun ancien projet n'est récupéré. */
export function scheduleProjectOwnerReactivation(ownerId: string): void {
  const entries = readReactivations();
  entries.set(ownerId, { ownerId, token: newProjectIdentifier(), clearExisting: readPending().has(ownerId) });
  persistReactivations(entries);
  needsAnotherPass = true;
  void resumeProjectDeletions();
}

/** Reprise vérifiable au lancement. Une indisponibilité IDB garde une intention durable et visible. */
function resumeOwnProjectDeletions(): Promise<void> {
  if (resume) return resume;
  if (attemptedPass !== profileCleanupPassId()) { attemptedPass = profileCleanupPassId(); attempted.clear(); }
  const pass = async () => {
    const pending = readPending();
    pendingCount = pending.size;
    reactivationCount = readReactivations().size;
    for (const owner of pending) projectRepository.suppressOwner(owner);
    let owner: string | undefined;
    while ((owner = [...readPending()].find((id) => !attempted.has(`${id}:${profileCleanupIntent(id, 'projects')?.token ?? 'legacy'}`))) !== undefined) {
      const intent = profileCleanupIntent(owner, 'projects');
      if (intent) coordinatedRequests.set(owner, intent.token);
      attempted.add(`${owner}:${intent?.token ?? 'legacy'}`);
      try {
        if (!intent || !profileCleanupPartConfirmed(intent, 'projects')) {
          if (!await projectRepository.deleteOwner(owner, intent?.token)) continue;
        }
        const latest = readLegacyPending();
        if (latest.delete(owner)) {
          persistPending(latest);
          if (readLegacyPending().has(owner)) throw new ProjectStorageError('storage', 'La suppression précédente reste en attente.');
        }
        confirmProfileCleanup(owner, 'projects', intent?.token);
        refreshCounts();
      } catch {
        // Pas de « supprimé » affiché tant que l'IDB n'a pas confirmé la transaction.
      }
    }
    for (const entry of readReactivations().values()) {
      try {
        if (profileCleanupBlocksRestore(entry.ownerId)) throw new ProjectStorageError('storage', 'La suppression précédente reste en attente.');
        // Retirer d'abord l'ancien ordre de suppression : il ne doit pas rejouer après réactivation.
        const remaining = readLegacyPending();
        remaining.delete(entry.ownerId);
        persistPending(remaining);
        if (readPending().has(entry.ownerId)) throw new ProjectStorageError('storage', 'La suppression précédente reste en attente.');
        await projectRepository.reactivateOwner(entry.ownerId, entry.token, entry.clearExisting);
        const latest = readReactivations();
        if (latest.get(entry.ownerId)?.token === entry.token) latest.delete(entry.ownerId);
        persistReactivations(latest);
      } catch {
        // Le profil est restauré ; la réouverture des nouveaux projets attend une confirmation séparée.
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
  if (readReactivations().size) { needsAnotherPass = true; if (!resume) void resumeProjectDeletions(); }
});

registerProfileCleanupStore('projects', resumeOwnProjectDeletions);
export function resumeProjectDeletions(): Promise<void> { return resumeProfileCleanupStores(); }
