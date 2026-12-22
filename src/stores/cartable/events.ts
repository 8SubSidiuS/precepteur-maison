import { browserLocalStorage } from '../storageKeys';
import { newCartableIdentifier } from './types';

const CHANGE_KEY = 'precepteur-cartable-change-v1';
const listeners = new Set<() => void>();
let revision = 0;
function notify(): void {
  revision += 1;
  for (const listener of listeners) {
    try { listener(); } catch { /* Un écran démonté ne remet pas en cause la transaction confirmée. */ }
  }
}
/** Le signal ne contient ni nom d'enfant ni document. Les octets restent dans IndexedDB. */
export function announceCartableChange(): void {
  notify();
  try { browserLocalStorage()?.setItem(CHANGE_KEY, newCartableIdentifier()); } catch { /* La transaction PDF reste confirmée. */ }
}
export function subscribeCartableChanges(listener: () => void): () => void { listeners.add(listener); return () => listeners.delete(listener); }
export function getCartableRevision(): number { return revision; }
if (typeof window !== 'undefined') window.addEventListener('storage', (event) => {
  if (event.storageArea && event.storageArea !== browserLocalStorage()) return;
  if (event.key === CHANGE_KEY || event.key === null) notify();
});
