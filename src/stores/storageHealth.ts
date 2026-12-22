/**
 * Écritures que le navigateur a refusées (stockage plein ou bloqué : `QuotaExceededError`, `SecurityError`).
 *
 * Les stores d'un enfant et le registre de la famille ne lèvent jamais d'erreur quand une écriture échoue : l'état reste
 * en mémoire pour cette visite (voir `childStorage.ts` et `tolerantStateStorage`). Sans ce signal, rien ne disait que
 * la progression n'était plus sur l'appareil, et elle disparaissait au rechargement. Ce module garde la liste des clés
 * dont la dernière écriture a été refusée : une clé en sort dès qu'elle s'écrit de nouveau, est retirée, ou que son
 * profil est supprimé ou restauré. L'interface lit `useStorageHealth()` (`useStorageHealth.ts`) et décide où l'afficher.
 *
 * Deux choses survivent à ce qui n'est que « le signal de cette visite » :
 *  - la VALEUR refusée (`unwrittenValue`) : changer d'enfant remet les stores à neuf, et ce qui n'était qu'en mémoire disparaissait avec
 *    eux. Elle est gardée, relue à la place du disque tant qu'elle n'est pas écrite, et réécrite par « Réessayer l'enregistrement » ;
 *  - le REFUS lui-même (`earlier`), écrit en tout petit sous `precepteur-stockage-refuse` : si la page est fermée avant que l'écriture
 *    réussisse, le parent l'apprend à la visite suivante (Espace Parents) au lieu de ne rien savoir. Il reste jusqu'à ce que le parent
 *    l'ait lu (`dismissEarlierStorageRefusal`), ou que l'écriture ait réussi pendant la même visite.
 *
 * Module PUR côté logique (aucune dépendance à React ni aux autres stores) : `storageKeys.ts`, importable côté serveur, s'en sert.
 * Le seul accès au navigateur est ce petit repère, tolérant à toute erreur.
 */

export interface EarlierStorageRefusal {
  /** Moment (ISO) du premier refus resté sans suite. */
  sinceUtc: string;
  /** Clés qui n'ont pas pu être écrites, triées. */
  keys: readonly string[];
}

export interface StorageHealth {
  /** Au moins une écriture est en attente : ce qui est en mémoire n'est pas (tout à fait) sur l'appareil. */
  refused: boolean;
  /** Clés du stockage dont la dernière écriture a été refusée, triées. */
  keys: readonly string[];
  /** Moment (ISO) où la première de ces écritures a été refusée ; `null` quand tout s'écrit. */
  sinceUtc: string | null;
  /**
   * Un refus d'une visite PRÉCÉDENTE que personne n'a encore lu : la page a été fermée avant que l'écriture réussisse, donc ce qui a été
   * fait depuis `sinceUtc` a pu être perdu. `null` si rien de tel. Ne dit rien du présent (c'est `refused`).
   */
  earlier: EarlierStorageRefusal | null;
}

/** Où est gardé, en tout petit, le refus qui n'a pas eu de suite (hors des clés d'un enfant : la sauvegarde ne l'emporte jamais). */
export const STORAGE_REFUSAL_FLAG_KEY = 'precepteur-stockage-refuse';

const refusedKeys = new Set<string>();
/** La valeur que le navigateur a refusée, par clé : la mémoire de ce qui n'est pas sur le disque. */
const unwritten = new Map<string, string>();
const listeners = new Set<() => void>();
let earlier: EarlierStorageRefusal | null = null;
let firstRefusedAt: string | null = null;
let snapshot: StorageHealth = { refused: false, keys: [], sinceUtc: null, earlier: null };

/* ---------- Le repère qui survit à la visite ---------- */

function flagStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? (window.localStorage ?? null) : null;
  } catch {
    return null;
  }
}

function isRefusal(value: unknown): value is EarlierStorageRefusal {
  if (typeof value !== 'object' || value === null) return false;
  const { sinceUtc, keys } = value as Record<string, unknown>;
  return (
    typeof sinceUtc === 'string' &&
    !Number.isNaN(new Date(sinceUtc).getTime()) &&
    Array.isArray(keys) &&
    keys.length > 0 &&
    keys.length <= 50 &&
    keys.every((key) => typeof key === 'string' && key.startsWith('precepteur-') && key.length <= 200)
  );
}

function readFlag(): EarlierStorageRefusal | null {
  try {
    const raw = flagStorage()?.getItem(STORAGE_REFUSAL_FLAG_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isRefusal(parsed) ? { sinceUtc: parsed.sinceUtc, keys: [...parsed.keys].sort() } : null;
  } catch {
    return null;
  }
}

/** Ce qui reste sans suite : le refus d'avant et ceux de cette visite. */
function pendingRefusal(): EarlierStorageRefusal | null {
  const keys = [...new Set([...(earlier?.keys ?? []), ...refusedKeys])].sort();
  if (keys.length === 0) return null;
  return { sinceUtc: earlier?.sinceUtc ?? firstRefusedAt ?? new Date().toISOString(), keys };
}

/** Écrit (ou retire) le repère. Si le stockage est plein, ce tout petit écrit peut être refusé aussi : rien de plus à faire. */
function syncFlag(): void {
  const storage = flagStorage();
  if (!storage) return;
  try {
    const pending = pendingRefusal();
    if (pending) storage.setItem(STORAGE_REFUSAL_FLAG_KEY, JSON.stringify(pending));
    else storage.removeItem(STORAGE_REFUSAL_FLAG_KEY);
  } catch {
    // Stockage plein ou bloqué : le signal de cette visite reste, celui des suivantes n'a pas pu être écrit.
  }
}

/* ---------- Le signal ---------- */

function publish(now: Date = new Date()): void {
  const keys = [...refusedKeys].sort();
  if (keys.length === 0) firstRefusedAt = null;
  else firstRefusedAt ??= now.toISOString();
  const unchanged =
    keys.length === snapshot.keys.length && keys.every((key, index) => key === snapshot.keys[index]) && earlier === snapshot.earlier;
  if (unchanged) return;
  snapshot = { refused: keys.length > 0, keys, sinceUtc: keys.length === 0 ? null : (snapshot.sinceUtc ?? firstRefusedAt), earlier };
  for (const listener of [...listeners]) listener();
}

/** Où en est le stockage ; la même valeur tant que rien ne change (utilisable avec `useSyncExternalStore`). */
export function getStorageHealth(): StorageHealth {
  return snapshot;
}

export function subscribeStorageHealth(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Le navigateur a refusé d'écrire `key` : ce qui devait y être n'est qu'en mémoire. `value` : ce texte refusé, gardé pour qu'un
 * changement d'enfant ne le perde pas (`unwrittenValue`).
 */
export function reportStorageWriteRefused(key: string, now?: Date, value?: string): void {
  refusedKeys.add(key);
  if (value !== undefined) unwritten.set(key, value);
  publish(now);
  syncFlag();
}

/** La valeur de `key` que le navigateur a refusée et qui n'est donc pas sur le disque ; `null` si tout est écrit. */
export function unwrittenValue(key: string): string | null {
  return unwritten.get(key) ?? null;
}

/** `key` s'est écrite (ou a été retirée) : elle n'attend plus rien. */
export function reportStorageWriteDone(key: string): void {
  unwritten.delete(key);
  if (refusedKeys.delete(key)) {
    publish();
    syncFlag();
  }
}

/** Oublie les clés qui répondent au `test` (profil supprimé, profil restauré : le disque est redevenu la référence). */
export function forgetRefusedStorageKeys(test: (key: string) => boolean): void {
  let changed = false;
  for (const key of [...unwritten.keys()]) if (test(key)) unwritten.delete(key);
  for (const key of [...refusedKeys]) {
    if (test(key)) {
      refusedKeys.delete(key);
      changed = true;
    }
  }
  if (earlier) {
    const keys = earlier.keys.filter((key) => !test(key));
    if (keys.length !== earlier.keys.length) {
      earlier = keys.length > 0 ? { sinceUtc: earlier.sinceUtc, keys } : null;
      changed = true;
    }
  }
  if (changed) {
    publish();
    syncFlag();
  }
}

/**
 * Relit le repère laissé par une visite précédente. Appelé une fois au chargement de la page ; un test qui simule une nouvelle visite
 * le rappelle.
 */
export function loadEarlierStorageRefusal(): void {
  earlier = readFlag();
  publish();
  // La visite qui commence peut déjà avoir un refus à elle : le repère les garde ensemble.
  if (refusedKeys.size > 0) syncFlag();
}

/** Le parent a lu l'avis d'un refus resté sans suite : il ne revient plus. */
export function dismissEarlierStorageRefusal(): void {
  if (!earlier) return;
  earlier = null;
  publish();
  syncFlag();
}

/** Remet le signal à zéro (tests, effacement complet de l'appareil). */
export function resetStorageHealth(): void {
  refusedKeys.clear();
  unwritten.clear();
  earlier = null;
  firstRefusedAt = null;
  publish();
  try {
    flagStorage()?.removeItem(STORAGE_REFUSAL_FLAG_KEY);
  } catch {
    // Rien à retirer.
  }
}

loadEarlierStorageRefusal();
