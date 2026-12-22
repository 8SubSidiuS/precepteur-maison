/**
 * Clés de stockage local (Tome 6, gestion multi-enfants).
 * Le registre de la famille est commun à l'appareil ; tout ce qui concerne un enfant est rangé sous une
 * clé suffixée par l'identifiant de son profil (`precepteur-progression@enfant-…`). Toutes les clés
 * commencent par `precepteur-` : « Effacer les données » les retrouve sans liste à tenir à jour.
 */

import { reportStorageWriteDone, reportStorageWriteRefused } from './storageHealth';

/** Registre des profils de l'appareil, profil actif et code parent. */
export const FAMILY_STORAGE_KEY = 'precepteur-famille';

/** Clés de base des données d'un enfant (stockées sous `<clé>@<identifiant du profil>`). */
export const CHILD_STORAGE_KEYS = {
  profil: 'precepteur-profil',
  progression: 'precepteur-progression',
  lecons: 'precepteur-lecons',
  astuces: 'precepteur-astuces',
  horsPiste: 'precepteur-hors-piste',
  /** Carnet de tampons : tampons rangés (date de première vue, jamais retirés) et tampons nouveaux. */
  carnet: 'precepteur-carnet',
  passionsPoint: 'precepteur-passions-point',
  /** Journal des séances (événements datés, 120 jours) : alimente les courbes de l'Espace Parents. */
  journal: 'precepteur-journal',
  /** Travail en cours dans les outils (opération posée, feuille de géométrie, texte du lecteur…), par outil. */
  outils: 'precepteur-outils',
  /** Compétences du Permis PC déjà ouvertes (« Commencer » ou « Continuer »). */
  dojoEssais: 'precepteur-dojo-essais',
  /** Indice de session (sessionStorage) : « Refaire la rencontre » depuis Mon espace. */
  rencontre: 'precepteur-rencontre-enfant',
} as const;

/** Identifiant fixe du profil de démonstration (graine de l’enfant, activable depuis les réglages parents). */
export const DEMO_PROFILE_ID = 'demo-local';

/**
 * Mémo local du coffre de la famille, sous `precepteur-coffre@<profil>` : empreinte et date du dernier
 * envoi réussi. Volontairement hors de `CHILD_STORAGE_KEYS` : la sauvegarde ne l'emporte jamais.
 */
export const VAULT_STATE_KEY = 'precepteur-coffre';

/**
 * État partagé de la famille, sous `precepteur-partage@<profil>` : la dernière version de l'état de l'enfant reçue du serveur (la
 * base de la fusion à trois voies) et l'envoi en attente (voir `sharedStateBase.ts`). Hors de `CHILD_STORAGE_KEYS` : la sauvegarde ne
 * l'emporte jamais.
 */
export const SHARED_STATE_KEY = 'precepteur-partage';

/**
 * Bail de la synchronisation de l'état partagé, sous `precepteur-partage-bail@<profil>` : sans `navigator.locks` (Safari d'avant 15.4),
 * un seul onglet échange à la fois (voir `sharedState.ts`). Hors de `CHILD_STORAGE_KEYS` : la sauvegarde ne l'emporte jamais.
 */
export const SHARED_LEASE_KEY = 'precepteur-partage-bail';

/**
 * Copie de l'état d'un profil prise avant sa première réunion avec l'état partagé de la famille, sous
 * `precepteur-avant-partage@<profil>`. Un filet pour une reprise à la main, distinct de la copie d'avant restauration : « Revenir en
 * arrière » ne la propose pas. Hors de `CHILD_STORAGE_KEYS` : la sauvegarde ne l'emporte jamais.
 */
export const SHARED_SAFETY_KEY = 'precepteur-avant-partage';

/**
 * Copie de sécurité interne, sous `precepteur-avant-restauration@<profil>` : l'état d'un profil juste avant
 * qu'une restauration le remplace, pour pouvoir revenir en arrière (Réglages › Sauvegarde). Hors de
 * `CHILD_STORAGE_KEYS` : la sauvegarde ne l'emporte jamais.
 */
export const SAFETY_STATE_KEY = 'precepteur-avant-restauration';

/** Incarnation locale de l’Atelier. Hors des clés exportées par les sauvegardes. */
export const ATELIER_GENERATION_KEY = 'precepteur-atelier-generation';

/** Identifiant d'un profil d'enfant réel (`generateProfileId`) ; la démonstration (`demo-local`) n'en est pas un. */
export const CHILD_PROFILE_ID_PATTERN = /^enfant-[a-z0-9]{6,20}$/;

/** Profil choisi pour la session en cours (sessionStorage) : le sélecteur ne revient qu'à la réouverture. */
export const SESSION_CHOICE_KEY = 'precepteur-qui-ce-soir';

export function childStorageKey(baseKey: string, profileId: string): string {
  return `${baseKey}@${profileId}`;
}

/** Vrai pour toutes les clés d'un enfant donné (quelle que soit la clé de base). */
export function isChildStorageKeyOf(key: string, profileId: string): boolean {
  return key.startsWith('precepteur-') && key.endsWith(`@${profileId}`);
}

export function generateProfileId(): string {
  const random =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `enfant-${random}`;
}

/** `localStorage` s'il est disponible (navigateur), sinon `null` (rendu serveur, tests, mode privé strict). */
export function browserLocalStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function browserSessionStorage(): Storage | null {
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * Clé où est mise de côté une valeur illisible avant d'être écrasée : `precepteur-corrompu-<reste de la clé>`
 * (`precepteur-progression@enfant-…` devient `precepteur-corrompu-progression@enfant-…`). Elle suit la règle des
 * clés d'un enfant (préfixe `precepteur-`, suffixe `@<profil>`) : supprimer le profil ou effacer l'appareil
 * l'emporte aussi ; la sauvegarde, elle, ne la prend jamais.
 */
export function rescueStorageKey(key: string): string {
  return `precepteur-corrompu-${key.replace(/^precepteur-/, '')}`;
}

/**
 * Valeur JSON d'une clé, ou `null` si elle manque ou n'est pas du JSON. Zustand avale l'erreur de lecture d'un JSON
 * illisible et ne signale jamais que la relecture est finie : l'application restait sur son écran d'attente. La
 * valeur abîmée est mise de côté (`rescueStorageKey`) avant que la première écriture ne l'écrase.
 */
export function readJsonOrRescue(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  key: string,
  heal?: () => string | null
): string | null {
  let raw: string | null;
  try {
    raw = storage.getItem(key);
  } catch {
    return null;
  }
  if (raw === null) return null;
  try {
    JSON.parse(raw);
    return raw;
  } catch {
    try {
      storage.setItem(rescueStorageKey(key), raw);
    } catch {
      // Stockage plein : la valeur abîmée sera écrasée, il n'y a pas de place pour la garder.
    }
    return heal ? heal() : null;
  }
}

/**
 * Registre de la famille reconstruit quand le sien est illisible : les profils dont les données sont encore sur
 * l'appareil (`precepteur-profil@…` ou `precepteur-progression@…`) y reviennent, sans profil actif (le sélecteur
 * demande qui travaille) ni code parent (à recréer). Sans cela, un registre abîmé laissait la rencontre repartir de
 * zéro avec tous les enfants invisibles alors que leurs données étaient intactes. `null` : aucun profil à retrouver.
 */
export function rebuildFamilyJson(storage: Pick<Storage, 'length' | 'key' | 'getItem'>): string | null {
  const ids = new Set<string>();
  const generations = new Set<string>();
  try {
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key?.startsWith(ATELIER_GENERATION_KEY + '@')) generations.add(key);
      const match = key ? /^precepteur-(?:profil|progression)@(.+)$/.exec(key) : null;
      if (match && (CHILD_PROFILE_ID_PATTERN.test(match[1]) || match[1] === DEMO_PROFILE_ID)) ids.add(match[1]);
    }
  } catch {
    return null;
  }
  if (ids.size === 0) return null;
  const createdAt = new Date().toISOString();
  try {
    const profiles = [...ids].sort().map((id) => {
      const key = childStorageKey(ATELIER_GENERATION_KEY, id);
      const atelierGeneration = generations.has(key) ? storage.getItem(key) : undefined;
      // Une génération présente mais devenue illisible ne rend pas le profil historique.
      if (generations.has(key) && !atelierGeneration) throw new Error('Génération Atelier illisible');
      return { id, createdAt, ...(id === DEMO_PROFILE_ID && { demo: true }), ...(atelierGeneration && { atelierGeneration }) };
    });
    return JSON.stringify({ state: { profiles, activeProfileId: null, parentPin: null, serverBackup: false }, version: 1 });
  } catch {
    return null;
  }
}

/**
 * Le registre de la famille derrière une lecture et une écriture qui ne lèvent jamais d'erreur (stockage plein
 * ou bloqué : `QuotaExceededError`, `SecurityError`). Sans cela, une écriture refusée interrompt l'appel qui l'a
 * provoquée en plein milieu d'un changement d'enfant : le profil actif a changé, mais pas les données en mémoire,
 * et la prochaine écriture rangerait la progression d'un enfant sous la clé d'un autre. Comme pour les données
 * des enfants (`childStorage.ts`), le registre reste alors en mémoire pour cette visite.
 */
export function tolerantStateStorage(
  storage: Storage,
  options: { json?: boolean; heal?: () => string | null } = {}
): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> {
  return {
    getItem: (name) => {
      if (options.json) return readJsonOrRescue(storage, name, options.heal);
      try {
        return storage.getItem(name);
      } catch {
        return null;
      }
    },
    setItem: (name, value) => {
      try {
        storage.setItem(name, value);
        reportStorageWriteDone(name);
      } catch {
        // Stockage plein ou bloqué : l'état reste en mémoire, et le signal de `storageHealth.ts` le dit.
        reportStorageWriteRefused(name);
      }
    },
    removeItem: (name) => {
      try {
        storage.removeItem(name);
      } catch {
        // Rien à retirer.
      }
    },
  };
}
