import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { browserSessionStorage, childStorageKey, isChildStorageKeyOf } from '@/stores/storageKeys';
import { memoireOngletParProfil } from './memoireOnglet';
import { MAX_CONSIGNE } from './stockage';

type Transfert = { origine: string; instruction?: string };
const saisiesRefusees = memoireOngletParProfil<Map<string, string>>();
const registresRefuses = memoireOngletParProfil<{ copies: Map<string, Transfert>; complet: boolean }>();

function oublierSaisie(profil: string, cle: string) {
  const saisies = saisiesRefusees.lire(profil);
  if (saisies?.delete(cle) && !saisies.size) saisiesRefusees.oublier(profil);
}

function prefixeConsigne(profil: string) {
  // Le suffixe @enfant sert à effacer tout le profil. Un ancien écran ne doit nettoyer que sa propre génération.
  return profil.includes('@') ? 'precepteur-atelier-codex-consigne-restauree:' : 'precepteur-atelier-codex-consigne:';
}

function cleConsigne(profil: string, projet: string) {
  return childStorageKey(`${prefixeConsigne(profil)}${projet}`, profil);
}

function cleTransferts(profil: string) {
  return childStorageKey('precepteur-atelier-codex-transferts-consignes', profil);
}

function avecOrigines(destinations: Iterable<string>, copies: ReadonlyMap<string, Transfert>) {
  const cles = new Set(destinations);
  for (const cle of cles) {
    const origine = copies.get(cle)?.origine;
    if (origine) cles.add(origine);
  }
  return cles;
}

function lireTransferts(profil: string): Map<string, Transfert> | null {
  try {
    const stockage = browserSessionStorage();
    if (!stockage) return null;
    const brut = stockage.getItem(cleTransferts(profil));
    const valeur: unknown = brut ? JSON.parse(brut) : [];
    if (!Array.isArray(valeur)) return null;
    const estCle = (cle: unknown): cle is string => typeof cle === 'string' &&
      cle.startsWith(prefixeConsigne(profil)) && isChildStorageKeyOf(cle, profil);
    const copies = new Map<string, Transfert>();
    for (const entree of valeur) {
      if (!Array.isArray(entree)) continue;
      const [destination, origine, instruction] = entree;
      if (!estCle(destination) || !estCle(origine) || destination === origine) continue;
      if (entree.length === 2) copies.set(destination, { origine });
      if (entree.length === 3 && typeof instruction === 'string' && instruction.length <= MAX_CONSIGNE) {
        copies.set(destination, { origine, instruction });
      }
    }
    return copies;
  } catch {
    return null;
  }
}

function lireConsigne(cle: string) {
  try {
    const valeur = browserSessionStorage()?.getItem(cle);
    return typeof valeur === 'string' ? valeur.slice(0, MAX_CONSIGNE) : valeur;
  } catch {
    return undefined;
  }
}

function lireBrouillon(cle: string, brouillons: ReadonlyMap<string, string>, copies: ReadonlyMap<string, Transfert>) {
  // Une copie intermédiaire a pu être retirée avant que le quota permette de l’écrire.
  for (const id of avecOrigines([cle], copies)) {
    const texte = brouillons.get(id) ?? lireConsigne(id);
    if (texte !== null) return texte;
    const instruction = copies.get(id)?.instruction;
    if (instruction !== undefined) return instruction;
  }
  return null;
}

function ecrireConsigne(cle: string, instruction: string): boolean {
  try {
    const stockage = browserSessionStorage();
    if (!stockage) return false;
    // Une consigne effacée volontairement ne doit pas être héritée de nouveau au prochain reçu.
    stockage.setItem(cle, instruction);
    return true;
  } catch {
    return false;
  }
}

function effacerConsigne(cle: string) {
  try {
    const stockage = browserSessionStorage();
    if (!stockage) return false;
    stockage.removeItem(cle);
    return true;
  } catch {
    return false;
  }
}

export function useConsigneAtelier(profil: string, projet: string | null) {
  const cle = projet === null ? null : cleConsigne(profil, projet);
  const [brouillons, setBrouillons] = useState(() => new Map(saisiesRefusees.lire(profil)));
  const courant = useRef(brouillons);
  const [registreInitial] = useState(() => {
    const refuse = registresRefuses.lire(profil);
    if (refuse) return refuse;
    const copies = lireTransferts(profil);
    return { copies: copies ?? new Map<string, Transfert>(), complet: copies !== null };
  });
  const copiesAConfirmer = useRef(registreInitial.copies);
  const registreLisible = useRef(registreInitial.complet);
  const projetsConnus = useRef<readonly string[] | null>(null);
  const originesRetirees = useRef(new Set<string>());

  const enMemoire = useCallback(() => {
    if (!cle || !courant.current.has(cle)) return false;
    const saisies = saisiesRefusees.lire(profil);
    const registre = registresRefuses.lire(profil);
    if (!saisies && !registre) return false;
    for (const id of avecOrigines([cle], copiesAConfirmer.current)) {
      if (saisies?.has(id) || registre?.copies.has(id)) return true;
      if (copiesAConfirmer.current.get(id)?.instruction !== undefined) break;
    }
    return false;
  }, [cle, profil]);

  const actualiser = useCallback((suivants: Map<string, string>) => {
    courant.current = suivants;
    setBrouillons(suivants);
  }, []);

  const garderTransferts = useCallback(() => {
    const copies = copiesAConfirmer.current;
    const complet = registreLisible.current;
    if (complet) {
      const cle = cleTransferts(profil);
      const efface = copies.size === 0 && effacerConsigne(cle);
      const entrees = [...copies].map(([destination, { origine, instruction }]) =>
        instruction === undefined ? [destination, origine] : [destination, origine, instruction]);
      if (efface || ecrireConsigne(cle, JSON.stringify(entrees))) {
        registresRefuses.oublier(profil);
        return;
      }
    }
    registresRefuses.garder(profil, { copies, complet });
  }, [profil]);

  const relireTransferts = useCallback(() => {
    if (registreLisible.current) return true;
    const transferts = lireTransferts(profil);
    if (!transferts) return false;
    const nouveaux = copiesAConfirmer.current.size > 0;
    // Une copie mise en attente pendant le refus ne remplace pas un transfert déjà enregistré.
    for (const [destination, origine] of transferts) copiesAConfirmer.current.set(destination, origine);
    registreLisible.current = true;
    if (nouveaux || registresRefuses.lire(profil)) garderTransferts();
    return true;
  }, [garderTransferts, profil]);

  const terminerCopie = useCallback((destination: string) => {
    if (!registreLisible.current) return;
    const copies = copiesAConfirmer.current;
    let origine = copies.get(destination)?.origine;
    if (!origine) return;
    copies.delete(destination);
    oublierSaisie(profil, destination);
    while (origine && ![...copies.values()].some(copie => copie.origine === origine) && originesRetirees.current.delete(origine)) {
      effacerConsigne(origine);
      oublierSaisie(profil, origine);
      if (courant.current.has(origine)) {
        const suivants = new Map(courant.current);
        suivants.delete(origine);
        actualiser(suivants);
      }
      const precedente: string | undefined = copies.get(origine)?.origine;
      copies.delete(origine);
      origine = precedente;
    }
    garderTransferts();
  }, [actualiser, garderTransferts, profil]);

  const enregistrerSaisie = useCallback((cle: string, instruction: string) => {
    if (!relireTransferts()) return false;
    const copies = copiesAConfirmer.current;
    const issuesDeCeProjet = [...copies.values()].filter(copie => copie.origine === cle);
    if (issuesDeCeProjet.some(copie => copie.instruction === undefined)) {
      const precedentes = saisiesRefusees.lire(profil)?.has(cle) ? new Map<string, string>() : courant.current;
      const precedente = lireBrouillon(cle, precedentes, copies);
      if (precedente === undefined) return false;
      // Tant que les deux branches partagent une clé, en figer le texte avant de modifier l’original.
      for (const copie of issuesDeCeProjet) copie.instruction ??= precedente ?? '';
      garderTransferts();
    }
    if (issuesDeCeProjet.length && registresRefuses.lire(profil)) return false;
    return ecrireConsigne(cle, instruction);
  }, [garderTransferts, profil, relireTransferts]);

  const setInstruction = useCallback((saisie: string) => {
    if (cle === null) return;
    const instruction = saisie.slice(0, MAX_CONSIGNE);
    const enregistree = enregistrerSaisie(cle, instruction);
    actualiser(new Map(courant.current).set(cle, instruction));
    if (enregistree) {
      oublierSaisie(profil, cle);
      terminerCopie(cle);
    } else {
      const saisies = saisiesRefusees.lire(profil) ?? new Map<string, string>();
      saisiesRefusees.garder(profil, saisies.set(cle, instruction));
    }
  }, [actualiser, cle, enregistrerSaisie, profil, terminerCopie]);

  const copierConsignes = useCallback((copies: ReadonlyMap<string, string>) => {
    if (copies.size === 0) return;
    if (!relireTransferts()) {
      for (const [origine, copie] of copies) {
        const cleCopie = cleConsigne(profil, copie);
        if (origine !== copie && !copiesAConfirmer.current.has(cleCopie)) {
          copiesAConfirmer.current.set(cleCopie, { origine: cleConsigne(profil, origine) });
        }
      }
      if (copiesAConfirmer.current.size) garderTransferts();
      return;
    }
    const suivants = new Map(courant.current);
    let nouveauxTransferts = false;
    for (const [origine, copie] of copies) {
      if (origine === copie) continue;
      const cleCopie = cleConsigne(profil, copie);
      if (suivants.has(cleCopie) || copiesAConfirmer.current.has(cleCopie)) continue;
      const destination = lireConsigne(cleCopie);
      if (typeof destination === 'string') continue;
      const cleOrigine = cleConsigne(profil, origine);
      const instruction = lireBrouillon(cleOrigine, suivants, copiesAConfirmer.current);
      if (destination === null && instruction !== undefined) suivants.set(cleCopie, instruction ?? '');
      // Une lecture refusée n’est pas une absence. Préserve l’original jusqu’à confirmation.
      if (destination === undefined || instruction === undefined || !ecrireConsigne(cleCopie, instruction ?? '')) {
        const saisies = saisiesRefusees.lire(profil);
        const enAttente = saisies && [...avecOrigines([cleOrigine], copiesAConfirmer.current)].some(id => saisies.has(id));
        copiesAConfirmer.current.set(cleCopie, {
          origine: cleOrigine, instruction: enAttente && typeof instruction === 'string' ? instruction : undefined,
        });
        nouveauxTransferts = true;
      }
    }
    if (nouveauxTransferts) garderTransferts();
    actualiser(suivants);
  }, [actualiser, garderTransferts, profil, relireTransferts]);

  const garderConsignes = useCallback((projets: readonly string[], listeComplete = true) => {
    if (!listeComplete) {
      projetsConnus.current = null;
      originesRetirees.current.clear();
      return;
    }
    projetsConnus.current = projets;
    const transfertsLus = relireTransferts();
    const aGarder = new Set(projets.map((id) => cleConsigne(profil, id)));
    const aRetirer = (cle: string) => cle.startsWith(prefixeConsigne(profil)) && isChildStorageKeyOf(cle, profil) && !aGarder.has(cle);
    if (transfertsLus) {
      const necessaires = avecOrigines(aGarder, copiesAConfirmer.current);
      for (const { origine } of copiesAConfirmer.current.values()) {
        if (aRetirer(origine)) originesRetirees.current.add(origine);
        else if (aGarder.has(origine)) originesRetirees.current.delete(origine);
      }
      for (const destination of copiesAConfirmer.current.keys()) {
        if (!necessaires.has(destination)) terminerCopie(destination);
      }
    }
    const originesEnAttente = new Set([...copiesAConfirmer.current.values()].map(copie => copie.origine));
    const retraits = [...courant.current.keys()].filter(aRetirer);
    if (retraits.length > 0) {
      const suivants = new Map(courant.current);
      for (const cle of retraits) {
        // Une origine temporairement illisible peut encore avoir une saisie plus récente en mémoire.
        if (transfertsLus && !originesEnAttente.has(cle)) {
          suivants.delete(cle);
          oublierSaisie(profil, cle);
        }
      }
      actualiser(suivants);
    }
    // La liste des origines sur disque est inconnue, donc toute suppression de clé serait risquée.
    if (!transfertsLus) return;
    const stockage = browserSessionStorage();
    if (!stockage) return;
    // Parcourir à rebours évite de sauter des clés quand le navigateur les décale.
    try {
      for (let index = stockage.length - 1; index >= 0; index--) {
        const cle = stockage.key(index);
        if (cle !== null && aRetirer(cle) && !originesEnAttente.has(cle)) effacerConsigne(cle);
      }
    } catch {
      // Une suppression de projet doit rester possible si le stockage de session est bloqué.
    }
  }, [actualiser, profil, relireTransferts, terminerCopie]);

  // À la sélection d’un projet, restaurer sa consigne avant que l’enfant puisse saisir dans un champ vide.
  useLayoutEffect(() => {
    const synchroniser = () => {
      if (registreLisible.current && registresRefuses.lire(profil)) garderTransferts();
      if (!registreLisible.current && relireTransferts() && projetsConnus.current) {
        garderConsignes(projetsConnus.current);
      }
      const saisies = saisiesRefusees.lire(profil);
      if (saisies) {
        for (const [attente, saisie] of saisies) {
          if (enregistrerSaisie(attente, saisie)) {
            oublierSaisie(profil, attente);
            terminerCopie(attente);
          }
        }
      }
      if (cle === null || projet === null || projetsConnus.current?.includes(projet) === false || saisies?.has(cle)) return;
      const transfert = registreLisible.current ? copiesAConfirmer.current.get(cle) : undefined;
      if (courant.current.has(cle) && !transfert) return;
      const instruction = lireConsigne(cle);
      if (instruction === undefined) return;
      if (typeof instruction === 'string') {
        actualiser(new Map(courant.current).set(cle, instruction));
        terminerCopie(cle);
      } else if (transfert) {
        const source = transfert.instruction ?? courant.current.get(cle) ??
          lireBrouillon(transfert.origine, courant.current, copiesAConfirmer.current);
        if (source === undefined) return;
        const heritee = source ?? '';
        const confirmee = ecrireConsigne(cle, heritee);
        if (heritee !== courant.current.get(cle)) {
          actualiser(new Map(courant.current).set(cle, heritee));
        }
        if (confirmee) terminerCopie(cle);
      }
    };
    const relire = () => {
      const avant = enMemoire();
      synchroniser();
      if (avant !== enMemoire()) actualiser(new Map(courant.current));
    };
    relire();
    window.addEventListener('focus', relire);
    return () => window.removeEventListener('focus', relire);
  }, [actualiser, cle, enMemoire, enregistrerSaisie, garderConsignes, garderTransferts, profil, projet, relireTransferts, terminerCopie]);

  const affiche = cle !== null && projet !== null && projetsConnus.current?.includes(projet) !== false;
  const consigneEnMemoire = affiche && enMemoire();
  return { instruction: affiche ? brouillons.get(cle) ?? '' : '', consigneEnMemoire, setInstruction, copierConsignes, garderConsignes };
}
