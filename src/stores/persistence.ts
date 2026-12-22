/**
 * Stockage persistant : on demande au navigateur de ne pas effacer les données de Précepteur quand il
 * manque de place (ou, pour Safari, après des jours sans visite). C'est une demande, pas une garantie :
 * la sauvegarde (fichier ou coffre de la famille) reste la vraie protection.
 *
 * À n'appeler qu'à des moments « parent » (fin de l'étape parent de la rencontre, bouton des Réglages) :
 * Firefox peut afficher une invite. Jamais dans l'espace de l'enfant.
 */

/**
 * - `persistent` : le navigateur a accepté de garder les données ;
 * - `best-effort` : il peut les effacer si l'espace manque ;
 * - `unknown` : le navigateur ne le dit pas (API absente, mode privé).
 */
export type PersistenceState = 'persistent' | 'best-effort' | 'unknown';

function storageManager(): StorageManager | null {
  try {
    return typeof navigator !== 'undefined' && navigator.storage ? navigator.storage : null;
  } catch {
    return null;
  }
}

/** Le stockage de cet appareil est-il protégé ? Ne demande rien au navigateur. */
export async function readPersistence(): Promise<PersistenceState> {
  const manager = storageManager();
  if (!manager || typeof manager.persisted !== 'function') return 'unknown';
  try {
    return (await manager.persisted()) ? 'persistent' : 'best-effort';
  } catch {
    return 'unknown';
  }
}

/**
 * Demande la protection du stockage (rien si elle est déjà accordée) et dit où l'on en est. Tolère
 * l'absence de l'API : sans elle, l'état reste `unknown`.
 */
export async function requestPersistentStorage(): Promise<PersistenceState> {
  const manager = storageManager();
  if (!manager || typeof manager.persist !== 'function') return readPersistence();
  try {
    if (typeof manager.persisted === 'function' && (await manager.persisted())) return 'persistent';
    return (await manager.persist()) ? 'persistent' : 'best-effort';
  } catch {
    return readPersistence();
  }
}
