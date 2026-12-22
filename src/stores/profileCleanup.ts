import { browserLocalStorage } from './storageKeys';

/** Une demande immuable, commune aux deux dépôts, par propriétaire et jeton. */
export const PROFILE_CLEANUPS_PREFIX = 'precepteur-profile-cleanup-v1:';
export const PROFILE_DELETION_REFUSED = 'La suppression n’a pas commencé. Le profil, ses projets et ses PDF sont toujours là. Libérez de la place sur cet appareil, puis réessayez.';
type Store = 'projects' | 'cartable';
interface Intent { ownerId: string; token: string; armed: boolean }
let confirmed: Intent[] = [];
const listeners = new Set<() => void>();
const replayers = new Map<Store, () => Promise<void>>();
let revision = 0;
let replay: Promise<void> | null = null;
let passId = 0;

export class ProfileDeletionError extends Error {
  constructor() { super(PROFILE_DELETION_REFUSED); this.name = 'ProfileDeletionError'; }
}
export const profileCleanupKey = (ownerId: string, token: string): string => `${PROFILE_CLEANUPS_PREFIX}${encodeURIComponent(ownerId)}:${encodeURIComponent(token)}`;
const markerValue = (intent: Pick<Intent, 'ownerId' | 'token'>) => JSON.stringify({ ownerId: intent.ownerId, token: intent.token });
const commitKey = (intent: Pick<Intent, 'ownerId' | 'token'>) => `${profileCleanupKey(intent.ownerId, intent.token)}:committed`;
const ackKey = (intent: Pick<Intent, 'ownerId' | 'token'>, store: Store) => `${profileCleanupKey(intent.ownerId, intent.token)}:${store}`;
function changed(): void { revision += 1; for (const listener of listeners) listener(); }
function read(): { intents: Intent[]; reliable: boolean } {
  try {
    const storage = browserLocalStorage();
    // Dépôts purs exécutés côté Node : aucun registre de navigateur n'existe à relire.
    if (!storage && typeof window === 'undefined') return { intents: [], reliable: true };
    if (!storage) throw new Error('Storage unavailable');
    const keys: string[] = [];
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key?.startsWith(PROFILE_CLEANUPS_PREFIX) && !/:(projects|cartable|committed)$/.test(key)) keys.push(key);
    }
    const intents: Intent[] = [];
    for (const key of keys) {
      const raw = storage.getItem(key);
      if (raw === null) continue;
      if (raw.length > 2000) throw new Error('Invalid cleanup record');
      const item: unknown = JSON.parse(raw);
      if (!item || typeof item !== 'object' || !('ownerId' in item) || !('token' in item)
        || typeof item.ownerId !== 'string' || !item.ownerId || item.ownerId.length > 160
        || typeof item.token !== 'string' || !item.token || item.token.length > 160
        || key !== profileCleanupKey(item.ownerId, item.token)) throw new Error('Invalid cleanup record');
      const intent = { ownerId: item.ownerId, token: item.token };
      intents.push({ ...intent, armed: storage.getItem(commitKey(intent)) === intent.token });
    }
    confirmed = intents;
    return { intents, reliable: true };
  } catch { return { intents: confirmed, reliable: false }; }
}
function writeChecked(key: string, value: string | null): void {
  try {
    const storage = browserLocalStorage();
    if (!storage) throw new Error('Storage unavailable');
    if (value === null) storage.removeItem(key); else storage.setItem(key, value);
    if (storage.getItem(key) !== value) throw new Error('Unconfirmed cleanup record');
  } catch { throw new ProfileDeletionError(); }
}
export function profileCleanupPartConfirmed(intent: Readonly<Pick<Intent, 'ownerId' | 'token'>>, store: Store): boolean {
  try { return browserLocalStorage()?.getItem(ackKey(intent, store)) === intent.token; } catch { return false; }
}
function needsConfirmation(intent: Intent, store: Store): boolean {
  return !profileCleanupPartConfirmed(intent, store)
    || (profileCleanupPartConfirmed(intent, 'projects') && profileCleanupPartConfirmed(intent, 'cartable'));
}
export function subscribeProfileCleanup(listener: () => void): () => void { listeners.add(listener); return () => listeners.delete(listener); }
export function registerProfileCleanupStore(store: Store, resume: () => Promise<void>): void { replayers.set(store, resume); revision += 1; }
export function profileCleanupPassId(): number { return passId; }
/** Une reprise attend les deux dépôts, sans réessayer automatiquement un refus dans la même passe. */
export function resumeProfileCleanupStores(): Promise<void> {
  if (replay) return replay;
  passId += 1;
  replay = Promise.resolve().then(async () => {
    let previous: number;
    do { previous = revision; await Promise.all([...replayers.values()].map(resume => resume())); } while (previous !== revision);
  }).finally(() => { replay = null; });
  return replay;
}
export function profileCleanupIntent(ownerId: string, store?: Store): Readonly<Intent> | undefined {
  return read().intents.find(item => item.armed && item.ownerId === ownerId && (!store || needsConfirmation(item, store)));
}
export function pendingProfileCleanupOwners(store: Store): string[] {
  return [...new Set(read().intents.filter(item => item.armed && needsConfirmation(item, store)).map(item => item.ownerId))];
}
export function pendingProfileCleanupCount(): number { return new Set(read().intents.filter(item => item.armed).map(item => item.ownerId)).size; }
export function profileCleanupStatus(ownerId: string): 'pending' | 'confirmed' {
  const state = read();
  return !state.reliable || state.intents.some(item => item.ownerId === ownerId) ? 'pending' : 'confirmed';
}
export function profileRestoreStatus(ownerId: string): 'allowed' | 'deletion-pending' | 'unavailable' {
  const state = read();
  if (!state.reliable) return 'unavailable';
  return state.intents.some(item => item.armed && item.ownerId === ownerId) ? 'deletion-pending' : 'allowed';
}
/** Une lecture impossible ne permet jamais d'autoriser une réactivation. */
export function profileCleanupBlocksRestore(ownerId: string): boolean {
  return profileRestoreStatus(ownerId) !== 'allowed';
}
export function isCurrentProfileCleanup(ownerId: string, token: string): boolean {
  try { const storage = browserLocalStorage(); return storage?.getItem(profileCleanupKey(ownerId, token)) === markerValue({ ownerId, token }) && storage.getItem(commitKey({ ownerId, token })) === token; } catch { return false; }
}
export function beginProfileCleanup(ownerId: string): { status: 'pending'; token: string } {
  const state = read();
  if (!state.reliable || !ownerId || ownerId.length > 160) throw new ProfileDeletionError();
  const existing = state.intents.find(item => item.ownerId === ownerId);
  if (existing?.armed) return { status: 'pending', token: existing.token };
  const token = existing?.token ?? globalThis.crypto?.randomUUID?.() ?? `cleanup-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const intent = { ownerId, token, armed: false };
  // Cette préparation ne peut jamais lancer de purge, même si sa relecture échoue.
  writeChecked(profileCleanupKey(ownerId, token), markerValue(intent));
  confirmed = [...state.intents.filter(item => item.ownerId !== ownerId || item.token !== token), intent];
  const storage = browserLocalStorage();
  try {
    if (!storage) throw new Error('Storage unavailable');
    storage.setItem(commitKey(intent), token);
  } catch { throw new ProfileDeletionError(); }
  let observed: string | null;
  try { observed = storage.getItem(commitKey(intent)); }
  catch {
    // La demande initiale est confirmée et l'activation a pu être écrite :
    // aucun refus ne peut promettre ici que les travaux resteront intacts.
    confirmed = confirmed.map(item => item.ownerId === ownerId && item.token === token ? { ...item, armed: true } : item);
    changed();
    return { status: 'pending', token };
  }
  if (observed !== token) throw new ProfileDeletionError();
  confirmed = confirmed.map(item => item.ownerId === ownerId && item.token === token ? { ...item, armed: true } : item);
  changed();
  return { status: 'pending', token };
}
/** Confirmer ne réécrit jamais une demande : une ancienne réponse ne peut pas la ressusciter. */
export function confirmProfileCleanup(ownerId: string, store: Store, token?: string): void {
  if (!token) return; // Ancien mémo propre à un seul dépôt.
  const intent = { ownerId, token };
  if (!isCurrentProfileCleanup(ownerId, token)) {
    const state = read();
    if (!state.reliable || state.intents.some(item => item.ownerId === ownerId && item.token === token)) throw new ProfileDeletionError();
    return;
  }
  if (!profileCleanupPartConfirmed(intent, store)) { writeChecked(ackKey(intent, store), token); changed(); }
  if (!profileCleanupPartConfirmed(intent, 'projects') || !profileCleanupPartConfirmed(intent, 'cartable')) return;
  // La clé contient le jeton : ce retrait ne peut pas effacer une nouvelle demande du même profil.
  writeChecked(profileCleanupKey(ownerId, token), null);
  confirmed = confirmed.filter(item => item.ownerId !== ownerId || item.token !== token);
  changed();
  // Ces confirmations ne peuvent lancer aucune purge ; une suppression refusée ici est sans effet fonctionnel.
  try {
    const storage = browserLocalStorage();
    storage?.removeItem(commitKey(intent));
    for (const part of ['projects', 'cartable'] as const) storage?.removeItem(ackKey(intent, part));
  } catch { /* Métadonnées inertes. */ }
}
