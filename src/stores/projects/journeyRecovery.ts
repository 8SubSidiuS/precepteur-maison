import { newProjectIdentifier, type ProjectDraft, type ProjectRecord } from './types';
import { validateDraft, validateProject } from './validation';
import { browserSessionStorage, childStorageKey } from '../storageKeys';

type Recovery = { token: string; confirmed: ProjectRecord; draft: ProjectDraft };
// Last resort for navigation within this tab when session storage and making a project copy both fail.
const pending = new Map<string, { value: Recovery; previousStoredToken: string | null }>();
export function clearPendingJourneyDrafts(ownerId: string) {
  for (const [key, entry] of pending) if (entry.value.confirmed.ownerId === ownerId) pending.delete(key);
}
const keyFor = (project: Pick<ProjectRecord, 'id' | 'ownerId'>) => childStorageKey(`precepteur-carnet-reprise-${project.id}`, project.ownerId);

// Le secours appartient à cet onglet. L’original et les autres onglets gardent leur propre révision.
export function readJourneyRecovery(project: ProjectRecord): Recovery | null {
  if (project.kind !== 'journey') return null;
  try {
    const key = keyFor(project);
    const value = pending.get(key)?.value ?? JSON.parse(browserSessionStorage()?.getItem(key) ?? 'null');
    if (!value || typeof value.token !== 'string') return null;
    const confirmed = validateProject(value.confirmed);
    const draft = validateDraft(value.draft);
    if (confirmed.kind !== 'journey' || !draft.journey || confirmed.id !== project.id
      || confirmed.ownerId !== project.ownerId || confirmed.createdAt !== project.createdAt) return null;
    if (JSON.stringify(draft) === JSON.stringify(project.draft)) {
      clearJourneyRecovery(project, value.token);
      return null;
    }
    return { token: value.token, confirmed, draft };
  } catch { return null; }
}

export function keepJourneyRecovery(confirmed: ProjectRecord, draft: ProjectDraft, previousToken: string | null) {
  const key = keyFor(confirmed);
  const value = { token: newProjectIdentifier(), confirmed, draft };
  try {
    const storage = browserSessionStorage();
    if (storage) {
      storage.setItem(key, JSON.stringify(value));
      pending.delete(key);
      return { token: value.token, persisted: true };
    }
  } catch { /* A navigation can still recover the latest edit in this tab. */ }
  pending.set(key, { value, previousStoredToken: pending.get(key)?.previousStoredToken ?? previousToken });
  return { token: value.token, persisted: false };
}

export function clearJourneyRecovery(project: Pick<ProjectRecord, 'id' | 'ownerId'>, token?: string | null) {
  if (token === null) return;
  const key = keyFor(project);
  const entry = pending.get(key);
  if (entry && (token === undefined || token === entry.value.token)) {
    pending.delete(key);
    if (token !== undefined) token = entry.previousStoredToken;
  }
  try {
    const storage = browserSessionStorage();
    if (token === undefined || JSON.parse(storage?.getItem(key) ?? 'null')?.token === token) storage?.removeItem(key);
  } catch { /* L’original confirmé reste dans IndexedDB. */ }
}
