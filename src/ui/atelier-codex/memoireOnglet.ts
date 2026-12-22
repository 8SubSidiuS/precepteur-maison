import { useFamilyStore } from '@/stores/useFamilyStore';
import { espaceAtelier } from './identite';

/** Brouillons de ce document à conserver entre deux écrans quand le stockage refuse une écriture. */
export function memoireOngletParProfil<T>() {
  const valeurs = new Map<string, T>();
  let arreterSurveillance: (() => void) | undefined;

  function oublier(profil: string) {
    valeurs.delete(profil);
    if (valeurs.size === 0) {
      arreterSurveillance?.();
      arreterSurveillance = undefined;
    }
  }

  function garder(profil: string, valeur: T) {
    valeurs.set(profil, valeur);
    if (arreterSurveillance || typeof window === 'undefined') return;
    const onglet = window;
    const avantFermeture = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    const desabonner = useFamilyStore.subscribe(({ profiles }) => {
      for (const profil of valeurs.keys()) {
        if (!profiles.some(p => espaceAtelier(p) === profil)) oublier(profil);
      }
    });
    onglet.addEventListener('beforeunload', avantFermeture);
    arreterSurveillance = () => {
      onglet.removeEventListener('beforeunload', avantFermeture);
      desabonner();
    };
  }

  return { lire: (profil: string) => valeurs.get(profil), garder, oublier };
}
