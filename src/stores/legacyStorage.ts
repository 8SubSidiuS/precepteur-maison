/**
 * Reprise des données d'avant la gestion multi-enfants : un seul enfant, clés sans suffixe
 * (`precepteur-profil`, `precepteur-progression`…). Au premier lancement de la nouvelle version, elles
 * deviennent le premier profil de la famille, sans rien perdre ; le code parent passe au niveau famille.
 * Fonction pure côté stockage : testable sans navigateur.
 */

import {
  CHILD_STORAGE_KEYS,
  childStorageKey,
  FAMILY_STORAGE_KEY,
  generateProfileId,
} from './storageKeys';

type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Clés locales d'un enfant dans l'ancien format (l'indice de rencontre vit en sessionStorage, il expire seul). */
export const LEGACY_CHILD_KEYS = [
  CHILD_STORAGE_KEYS.profil,
  CHILD_STORAGE_KEYS.progression,
  CHILD_STORAGE_KEYS.lecons,
  CHILD_STORAGE_KEYS.astuces,
  CHILD_STORAGE_KEYS.horsPiste,
  CHILD_STORAGE_KEYS.passionsPoint,
] as const;

/** Retire le code parent de l'ancien profil d'affichage et le renvoie (il appartient désormais à la famille). */
function extractParentPin(raw: string): { pin: string | null; rest: string } {
  try {
    const parsed = JSON.parse(raw) as { state?: Record<string, unknown>; version?: number };
    const state = parsed.state ?? {};
    const pin = typeof state.parentPin === 'string' && /^\d{4}$/.test(state.parentPin) ? state.parentPin : null;
    delete state.parentPin;
    return { pin, rest: JSON.stringify({ ...parsed, state }) };
  } catch {
    return { pin: null, rest: raw };
  }
}

/**
 * Migre les anciennes clés vers un premier profil. Ne fait rien si le registre de la famille existe déjà
 * ou s'il n'y a rien à reprendre. Renvoie l'identifiant du profil créé, sinon `null`.
 */
export function migrateLegacyChildStorage(
  storage: KeyValueStorage,
  options: { makeId?: () => string; now?: Date } = {}
): string | null {
  if (storage.getItem(FAMILY_STORAGE_KEY) !== null) return null;
  const present = LEGACY_CHILD_KEYS.filter((key) => storage.getItem(key) !== null);
  if (present.length === 0) return null;

  const id = (options.makeId ?? generateProfileId)();
  let parentPin: string | null = null;
  // Tout se copie d'abord, les anciennes clés ne partent qu'ensuite : un stockage presque plein qui refuse une écriture au
  // milieu ne doit rien laisser derrière lui. Sinon la reprise suivante, repartant d'un nouvel identifiant, rangeait le
  // reste des données sous un autre profil que celles déjà déplacées (le prénom d'un côté, la progression de l'autre).
  const copies: string[] = [];
  const undo = () => {
    for (const key of copies) {
      try {
        storage.removeItem(key);
      } catch {
        // Le stockage ne répond plus : on a fait ce qu'on pouvait.
      }
    }
  };
  try {
    for (const key of present) {
      let value = storage.getItem(key);
      if (value === null) continue;
      if (key === CHILD_STORAGE_KEYS.profil) {
        const extracted = extractParentPin(value);
        parentPin = extracted.pin;
        value = extracted.rest;
      }
      const target = childStorageKey(key, id);
      copies.push(target);
      storage.setItem(target, value);
    }
    storage.setItem(
      FAMILY_STORAGE_KEY,
      JSON.stringify({
        state: {
          profiles: [{ id, createdAt: (options.now ?? new Date()).toISOString() }],
          activeProfileId: id,
          parentPin,
        },
        version: 1,
      })
    );
  } catch (error) {
    undo();
    throw error;
  }
  for (const key of present) {
    try {
      storage.removeItem(key);
    } catch {
      // Une ancienne clé qui reste est sans effet : le registre de la famille existe désormais.
    }
  }
  return id;
}
