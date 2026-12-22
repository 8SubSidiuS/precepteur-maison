const BASE_VERROUS = 'precepteur-atelier-codex-verrous';
const MAGASIN_VERROUS = 'verrous';

function avecVerrouIndexedDB<T>(profil: string, action: () => T): Promise<T> {
  return new Promise((resoudre, rejeter) => {
    if (!globalThis.indexedDB) {
      rejeter(new Error('Aucun verrou de stockage disponible pour l’Atelier Codex.'));
      return;
    }

    const ouverture = globalThis.indexedDB.open(BASE_VERROUS, 1);
    let bloquee = false;
    ouverture.onblocked = () => {
      bloquee = true;
      rejeter(new Error('L’ouverture du verrou de l’Atelier Codex est bloquée.'));
    };
    ouverture.onerror = () => rejeter(ouverture.error ?? new Error('Impossible d’ouvrir le verrou de l’Atelier Codex.'));
    ouverture.onupgradeneeded = () => {
      if (bloquee) ouverture.transaction?.abort();
      else ouverture.result.createObjectStore(MAGASIN_VERROUS);
    };
    ouverture.onsuccess = () => {
      const base = ouverture.result;
      if (bloquee) {
        base.close();
        return;
      }
      base.onversionchange = () => base.close();
      try {
        // Les transactions readwrite de ce magasin s’excluent, même sans y enregistrer de données.
        const transaction = base.transaction(MAGASIN_VERROUS, 'readwrite');
        transaction.oncomplete = () => base.close();
        transaction.onabort = () => {
          base.close();
          rejeter(transaction.error ?? new Error('Le verrou de l’Atelier Codex a été interrompu.'));
        };
        const lecture = transaction.objectStore(MAGASIN_VERROUS).get(profil);
        lecture.onsuccess = () => {
          try {
            // IndexedDB garde la transaction active pendant ce gestionnaire synchrone.
            // Une erreur IndexedDB ultérieure ne peut plus annuler les écritures faites par l’action.
            resoudre(action());
          } catch (erreur) {
            rejeter(erreur);
          }
        };
      } catch (erreur) {
        base.close();
        rejeter(erreur);
      }
    };
  });
}

/** Sérialise une action synchrone, qui doit terminer ses écritures avant de rendre la main. */
export async function avecVerrouAtelier<T>(profil: string, action: () => T): Promise<T> {
  const verrous = globalThis.navigator?.locks;
  if (typeof verrous?.request === 'function') {
    return verrous.request(`${BASE_VERROUS}:${profil}`, { mode: 'exclusive' }, () => action());
  }
  return avecVerrouIndexedDB(profil, action);
}
