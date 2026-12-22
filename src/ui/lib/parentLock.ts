'use client';

/**
 * Le verrou de l'Espace Parents, partagé par la porte des parents (`ParentGate`) et par l'espace de l'enfant.
 *
 * Deux façons de se refermer :
 * - 20 minutes sans geste du parent, tant qu'il reste dans l'Espace Parents (le délai est dans `ParentGate`) ;
 * - dès que l'espace de l'enfant s'affiche (`useLockParentSpace`) : c'est le moment où l'appareil change de mains. Le cadenas de
 *   l'espace enfant demande alors toujours le code. Toutes les entrées passent par là : la coque de l'enfant, le Mode Bulle,
 *   « Qui travaille ce soir ? », la rencontre de l'enfant, le retour arrière du navigateur et une adresse tapée à la main.
 *
 * Deux marqueurs numériques, parce que `sessionStorage` est propre à chaque onglet :
 * - `precepteur-parent-unlocked-at` (sessionStorage) : le marqueur du dernier geste du parent dans CET onglet ;
 * - `precepteur-parent-locked-at` (localStorage) : l'instant où l'espace de l'enfant s'est affiché, dans N'IMPORTE QUEL onglet de
 *   l'appareil. Un onglet de l'Espace Parents resté ouvert (ou endormi) se referme alors aussi : il se referme à la réception de
 *   l'événement `storage`, ou à son réveil. Un code saisi APRÈS cet instant rouvre l'espace.
 * Le compagnon de session versionné distingue les admissions locales ; les durées vivent dans une ancre wall/monotone privée.
 * L'aperçu « comme l'enfant » rendu dans l'Espace Parents, le profil de démonstration et l'étape du parent de la rencontre n'appellent
 * jamais `lockParentSpace` : seul l'affichage de l'espace de l'enfant le fait.
 */

import { useEffect } from 'react';

export const PARENT_UNLOCK_KEY = 'precepteur-parent-unlocked-at';
export const PARENT_LOCK_KEY = 'precepteur-parent-locked-at';
export const PARENT_LOCK_AFTER_MS = 20 * 60 * 1000;

function session(): Storage | null {
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    return null;
  }
}

function local(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

// Le compagnon distingue deux admissions même si le nombre historique est identique.
// Il n'est ni un code secret, ni une autorité serveur, ni une horloge de confiance.
const SESSION_KEY = 'precepteur-parent-activity-session-v1';
type Stored = { available: true; value: string | null } | { available: false };
type Snapshot = { unlock: Stored; companion: Stored; lock: Stored };
interface Activity {
  id: string;
  stamp: number;
  lock: number;
  wall: number;
  mono: number;
  wallDeadline: number;
  monoDeadline: number;
  storage: Snapshot;
  pinAdmission: boolean;
  closed: boolean;
  handle: ParentActivitySession;
}
/** Capture locale d'une admission ; un autre PIN ne peut jamais la réarmer. */
export interface ParentActivitySession {
  isCurrent(): boolean;
  touch(): boolean;
  /** Le repli non persisté appartient à la vue ouverte par le PIN. */
  release(): void;
}
let activity: Activity | null = null;

function stored(storage: Storage | null, key: string): Stored {
  if (!storage) return { available: false };
  try { return { available: true, value: storage.getItem(key) }; }
  catch { return { available: false }; }
}
function snapshot(): Snapshot {
  const ss = session(), ls = local();
  return { unlock: stored(ss, PARENT_UNLOCK_KEY), companion: stored(ss, SESSION_KEY), lock: stored(ls, PARENT_LOCK_KEY) };
}
function time(value: Stored): number {
  const n = value.available ? Number(value.value) : 0;
  return Number.isFinite(n) && n > 0 ? n : 0;
}
function clocks() {
  const wall = Date.now(), mono = performance.now();
  return Number.isFinite(wall) && wall > 0 && Number.isFinite(mono) && mono >= 0 ? { wall, mono } : null;
}
function same(a: Stored, b: Stored): boolean {
  return a.available && b.available && a.value === b.value;
}
function sameStorage(a: Snapshot, b: Snapshot): boolean {
  return same(a.unlock, b.unlock) && same(a.companion, b.companion) && same(a.lock, b.lock);
}
function retire(value: Activity): false { value.closed = true; return false; }
function current(value: Activity): boolean {
  if (activity !== value || value.closed) return false;
  const now = clocks(), state = snapshot();
  if (!now || now.wall < value.wall || now.mono < value.mono
    || now.wall >= value.wallDeadline || now.mono >= value.monoDeadline) return retire(value);
  for (const key of ['unlock', 'companion', 'lock'] as const) {
    const before = value.storage[key], after = state[key];
    // Seul un PIN réellement admis peut continuer en mémoire si le stockage devient indisponible.
    // Une récupération du stockage doit retrouver exactement ce qui avait été observé.
    if (!after.available) { if (!value.pinAdmission) return retire(value); }
    else if (!before.available || after.value !== before.value) return retire(value);
  }
  value.wall = now.wall; value.mono = now.mono;
  return true;
}
function persist(stamp: number, id: string): Snapshot {
  try { session()?.setItem(PARENT_UNLOCK_KEY, String(stamp)); } catch { /* admission en mémoire */ }
  try { session()?.setItem(SESSION_KEY, JSON.stringify({ version: 1, id, stamp })); } catch { /* idem */ }
  return snapshot();
}
function start(stamp: number, lock: number, pinAdmission: boolean): Activity | null {
  const now = clocks();
  if (activity) retire(activity);
  if (!now) return null;
  const age = pinAdmission ? 0 : now.wall - stamp;
  if (age < 0 || age >= PARENT_LOCK_AFTER_MS) return null;
  const id = crypto.randomUUID(), storage = persist(stamp, id);
  const value: Activity = {
    id, stamp, lock, wall: now.wall, mono: now.mono,
    wallDeadline: now.wall + PARENT_LOCK_AFTER_MS - age,
    monoDeadline: now.mono + PARENT_LOCK_AFTER_MS - age,
    storage, pinAdmission, closed: storage.lock.available && time(storage.lock) !== lock,
    handle: Object.freeze({
      isCurrent: () => current(value), touch: () => touch(value),
      release: () => {
        const state = snapshot();
        if (!sameStorage(value.storage, state) || !state.unlock.available || !state.companion.available
          || state.unlock.value !== String(value.stamp) || state.companion.value !== JSON.stringify({ version: 1, id: value.id, stamp: value.stamp })) retire(value);
      },
    }),
  };
  activity = value;
  return value;
}
function touch(value: Activity): boolean {
  if (!current(value)) return false;
  // Réutiliser le dernier échantillon validé, sans lecture temporelle après la garde.
  value.stamp = Math.max(value.wall, value.lock + 1);
  value.wallDeadline = value.wall + PARENT_LOCK_AFTER_MS;
  value.monoDeadline = value.mono + PARENT_LOCK_AFTER_MS;
  value.storage = persist(value.stamp, value.id);
  if (value.storage.lock.available && time(value.storage.lock) !== value.lock) return retire(value);
  return true;
}
function validCompanion(value: string | null, stamp: number): boolean {
  if (value === null) return true; // ancien format numérique seul
  if (value.length > 256) return false;
  try {
    const parsed: unknown = JSON.parse(value);
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return false;
    return Object.keys(parsed).sort().join(',') === 'id,stamp,version'
      && 'version' in parsed && parsed.version === 1 && 'id' in parsed
      && typeof parsed.id === 'string' && /^[a-f0-9-]{36}$/i.test(parsed.id)
      && 'stamp' in parsed && parsed.stamp === stamp;
  } catch { return false; }
}
function readActivity(): Activity | null {
  if (activity) {
    if (current(activity)) return activity;
    // Un stockage identique ne réadmet jamais une session expirée ou une horloge reculée.
    if (sameStorage(activity.storage, snapshot())) return null;
    activity = null;
  }
  const state = snapshot(), now = clocks();
  if (!now || !state.unlock.available || !state.companion.available || !state.lock.available) return null;
  const at = time(state.unlock), lockedAt = time(state.lock), age = now.wall - at;
  // Ancien stockage numérique : seulement son âge mural restant. Un futur inexpliqué exige le PIN.
  // Après un vrai nouveau document, ceci n'atteste pas le temps réel sous une horloge manipulée.
  if (at <= 0 || age < 0 || age >= PARENT_LOCK_AFTER_MS || lockedAt > at
    || !validCompanion(state.companion.value, at)) return null;
  return start(at, lockedAt, false);
}

/** Marqueur d'ordre partagé ; il ne sert jamais à calculer une durée d'inactivité. */
export function parentLockedAt(): number { return time(stored(local(), PARENT_LOCK_KEY)); }

/** Admission locale actuelle, sans prolongation ni nouveau PIN implicite. */
export function readParentActivitySession(): ParentActivitySession | null { return readActivity()?.handle ?? null; }

/** Compatibilité numérique : marqueur de la session encore admise, sinon null. */
export function readParentUnlockedAt(): number | null { return readActivity()?.stamp ?? null; }

/** Vrai PIN/création du code : nouvelle identité, même si le marqueur numérique est identique. */
export function markParentActive(): number {
  const lockedAt = parentLockedAt(), stamp = Math.max(Date.now(), lockedAt + 1);
  start(stamp, lockedAt, true);
  return stamp;
}

/** Capture aussi l'absence réelle pour Bienvenue ; une erreur de lecture n'est pas cette absence. */
export function captureParentActivity(): () => boolean {
  const value = readActivity();
  if (value) return value.handle.isCurrent;
  const state = snapshot();
  const absent = state.unlock.available && state.unlock.value === null
    && state.companion.available && state.companion.value === null;
  return () => absent;
}

/** Referme cette admission seulement, y compris les anciennes captures et le repli mémoire. */
export function forgetParentUnlock(expected?: ParentActivitySession): void {
  if (expected && activity?.handle !== expected) return;
  if (activity) retire(activity);
  try { session()?.removeItem(PARENT_UNLOCK_KEY); } catch { /* le verrou mémoire suffit */ }
  try { session()?.removeItem(SESSION_KEY); } catch { /* idem */ }
}

/** Referme l'Espace Parents partout sur cet appareil. */
export function lockParentSpace(): void {
  forgetParentUnlock();
  try { local()?.setItem(PARENT_LOCK_KEY, String(Math.max(Date.now(), parentLockedAt() + 1))); }
  catch { /* stockage refusé : les autres onglets gardent leurs 20 minutes */ }
}

/**
 * À appeler par ce qui montre l'espace de l'enfant : il referme l'Espace Parents tant qu'il est affiché. Une page rendue depuis le
 * cache du navigateur (retour arrière : `pageshow` avec `persisted`) n'est pas remontée : elle referme aussi.
 */
export function useLockParentSpace(): void {
  useEffect(() => {
    lockParentSpace();
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) lockParentSpace();
    };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, []);
}
