'use client';

import { newProjectIdentifier } from '@/stores/projects/types';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, Code2, Play, Plus, X } from 'lucide-react';
import { getStorageHealth } from '@/stores/storageHealth';
import { browserLocalStorage, browserSessionStorage, FAMILY_STORAGE_KEY } from '@/stores/storageKeys';
import { adoptFamilyFromOtherTab, useFamilyStore } from '@/stores/useFamilyStore';
import { Button, ButtonLink, Card } from '@/ui/kit';
import { useConsigneAtelier } from './consignes';
import { espaceAtelierActif } from './identite';
import { enfantAssocie, usePropositions } from './propositions';
import type { PropositionRecue } from './restitution';
import {
  effacerSecours, garderSecours, garderSecoursOnglet, lireSecours, lireSecoursOnglet, oublierSecoursVolatile,
  repriseRemplaceeParSecours, secoursSessionAbsent,
} from './secours';
import { SuppressionProjet } from './SuppressionProjet';
import { PremierEssai } from './PremierEssai';
import { FichiersProjet } from './FichiersProjet';
import { Preview } from './Preview';
import { EcranPrecedent, type EcranObserve } from './EcranPrecedent';
import { ComparaisonProposition } from './ComparaisonProposition';
import { montrerLigne, texteDuChamp } from './ligne';
import { useDisponibiliteCodex } from './disponibilite';
import {
  enregistrerChangements, estCleAtelier, lireAtelier, lireRepriseAtelier, ProfilAtelierAbsent,
  profilAtelierPresent, VerificationCodeIndisponible,
} from './journal';
import {
  cleAtelier, EXEMPLE, MAX_CODE, MAX_CONSIGNE, MAX_TITRE, memeProjet, modifierProjet, nouveauProjet, titreCopie,
  type ProjetCodex,
} from './stockage';

const CHAMP = 'min-h-11 w-full min-w-0 rounded-card border-2 border-line bg-surface px-3 py-2 text-ink focus:border-accent';

function estAtelierActif(espace: string): boolean {
  return espaceAtelierActif(useFamilyStore.getState()) === espace;
}

function relireFamille() {
  // Un réglage familial que le navigateur vient de refuser n’existe encore qu’en mémoire.
  if (getStorageHealth().keys.includes(FAMILY_STORAGE_KEY)) return;
  try {
    const stockage = browserLocalStorage();
    if (stockage) adoptFamilyFromOtherTab(stockage.getItem(FAMILY_STORAGE_KEY));
  } catch { /* Une lecture refusée ne prouve pas que le profil a disparu. */ }
}

function profilAbsent(profil: string): boolean {
  try {
    return !profilAtelierPresent(profil);
  } catch {
    // Un accès au registre refusé ne signifie pas que le profil a été supprimé.
    return false;
  }
}

function secoursSansModification(base: ProjetCodex[], projets: ProjetCodex[]) {
  if (base.length !== projets.length) return false;
  const parId = new Map(base.map(p => [p.id, p]));
  return projets.every(p => {
    const original = parId.get(p.id);
    return original !== undefined && memeProjet(original, p);
  });
}

function messageReprise(refus: number, copies: number) {
  if (refus) return 'Tes modifications sont enregistrées. Un projet modifié dans une autre fenêtre a été gardé.';
  if (copies) return 'Tes projets sont enregistrés. Les versions différentes sont gardées dans des projets séparés.';
  return 'Tes projets sont enregistrés sur cet appareil.';
}

type VersionCodex = 'envoi' | 'proposition';

interface Execution {
  source: string;
  numero: number;
  origine: 'projet' | VersionCodex;
  precedent?: { origine: VersionCodex; ecran: EcranObserve };
  proposition: PropositionRecue | null;
}

export function AtelierCodex() {
  const profil = useFamilyStore(espaceAtelierActif);
  const enfant = useFamilyStore(enfantAssocie);

  return (
    <div className="min-w-0 space-y-3">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="font-display text-2xl font-bold text-ink">Atelier Codex</h1>
          <p className="text-sm text-ink-soft">Écris ton code et teste-le ici.</p>
        </div>
        <ButtonLink href="/hors-piste/studio#studio-projet-coder" variant="ghost" size="sm" icon={<ChevronLeft />}>Retour au Studio</ButtonLink>
      </header>
      {profil ? <Editeur key={profil} profil={profil} enfant={enfant} /> : null}
    </div>
  );
}

function Editeur({ profil, enfant }: { profil: string; enfant: string | null }) {
  const [projets, setProjets] = useState<ProjetCodex[]>([]);
  const projetsOnglet = useRef(projets);
  const branches = useRef(new Map<string, string>());
  const derniereFrappe = useRef<{ origine: string; projet: ProjetCodex } | null>(null);
  const [selection, choisir] = useState<string | null>(null);
  const selectionOnglet = useRef<string | null>(null);
  const [charge, setCharge] = useState(false);
  const [problemeStockage, setProblemeStockage] = useState(false);
  const { disponible, peutEnvoyer, retirerAcces, verifier } = useDisponibiliteCodex(enfant);
  const { instruction, consigneEnMemoire, setInstruction, garderConsignes, copierConsignes } = useConsigneAtelier(profil, selection);
  const [message, setMessage] = useState('');
  const dernierDisque = useRef<ProjetCodex[]>([]);
  const initialise = useRef(false);
  const sessionARevoir = useRef(false);
  const identifiantSecours = useRef<string | null>(null);
  const selectionRef = useRef<HTMLSelectElement>(null);
  const nouveauRef = useRef<HTMLButtonElement>(null);
  const focusApresSuppression = useRef(false);
  const [essai, setExecution] = useState<Execution | null>(null);
  const numeroExecution = useRef(0);
  const memoire = useRef(false);
  const [seulementEnMemoire, setSeulementEnMemoire] = useState(false);
  const focusApresOuverture = useRef<{ id: string; source: string; ligne?: number } | null>(null);
  const editeurRef = useRef<HTMLTextAreaElement>(null);
  const resultatRef = useRef<HTMLHeadingElement>(null);
  const boutonAvantApercu = useRef<HTMLButtonElement>(null);
  const consigneRef = useRef<HTMLTextAreaElement>(null);
  const envoiRef = useRef<HTMLTextAreaElement>(null);
  const propositionRef = useRef<HTMLTextAreaElement>(null);

  function projetExiste(id: string) {
    if (!projetsOnglet.current.some(p => p.id === id)) return false;
    if (memoire.current && !dernierDisque.current.some(p => p.id === id)) return true;
    try { return lireAtelier(profil).some(p => p.id === id); }
    catch { return true; } // Le projet déjà ouvert reste utilisable quand le stockage est indisponible.
  }
  const { enAttente, retours, garderRetours, envoyer, annulerDemande, oublier } =
    usePropositions(profil, enfant, peutEnvoyer, retirerAcces, projetExiste);
  const projet = projets.find((p) => p.id === selection);
  const retour = projet ? retours.get(projet.id) : undefined;
  const attend = !!projet && enAttente === projet.id;
  const propositionActive = attend ? null : retour?.proposition ?? null;
  const execution = essai?.origine === 'projet' || (propositionActive && essai?.proposition === propositionActive) ? essai : null;
  const statutCodex = attend ? 'Codex prépare une proposition…' : retour?.message;
  const sourceChangee = propositionActive !== null && propositionActive.base !== projet?.source;
  const peutAnnuler = typeof projet?.sourceAvantCodex === 'string';

  const ouvrir = useCallback((id: string | null) => {
    selectionOnglet.current = id;
    boutonAvantApercu.current = null;
    choisir(id);
    try {
      const session = browserSessionStorage();
      if (!id) session?.removeItem(cleAtelier(profil));
      else if (!profilAbsent(profil)) session?.setItem(cleAtelier(profil), id);
    } catch { /* La sélection reste disponible dans l’onglet. */ }
    setExecution(null);
    setMessage('');
  }, [profil]);

  const afficherProjets = useCallback((lus: ProjetCodex[], choix = selectionOnglet.current,
    remappages?: ReadonlyMap<string, string>, projetsSurDisque?: readonly ProjetCodex[]) => {
    const copies = new Map(remappages);
    const presents = new Set(lus.map(p => p.id));
    for (const [origine, copie] of branches.current) {
      if (presents.has(copie) && !copies.has(origine)) copies.set(origine, copie);
    }
    for (const origine of copies.keys()) branches.current.delete(origine);
    if (choix) {
      let copie = choix;
      // Une frappe peut rencontrer un second conflit avant que la première copie soit affichée.
      for (let etape = 0; etape < copies.size; etape++) {
        const suivante = copies.get(copie);
        if (!suivante) break;
        copie = suivante;
      }
      if (copie !== choix) {
        // Le brouillon de la sélection affichée doit suivre la dernière branche.
        copies.delete(choix);
        copies.set(choix, copie);
      }
      const precedent = derniereFrappe.current?.origine === choix
        ? derniereFrappe.current.projet : projetsOnglet.current.find(p => p.id === choix);
      if (copie !== choix && precedent && precedent.id !== copie) {
        derniereFrappe.current = { origine: choix, projet: { ...precedent, id: copie } };
      }
    }
    copierConsignes(copies);
    projetsOnglet.current = lus;
    setProjets(lus);
    // Au démarrage, le secours peut montrer les seuls projets créés pendant la panne.
    // La disparition d’un projet de cette vue ne suffit pas à effacer ses textes de session.
    const listeComplete = !sessionARevoir.current && (!memoire.current || projetsSurDisque !== undefined);
    if (projetsSurDisque) for (const projet of projetsSurDisque) presents.add(projet.id);
    const ids = [...presents];
    garderConsignes(ids, listeComplete);
    garderRetours(ids, listeComplete);
    if (choix) choix = copies.get(choix) ?? choix;
    const prochain = (lus.find(p => p.id === choix) ?? lus[0])?.id ?? null;
    if (prochain !== selectionOnglet.current) ouvrir(prochain);
    return copies;
  }, [copierConsignes, garderConsignes, garderRetours, ouvrir]);

  useLayoutEffect(() => { derniereFrappe.current = null; }, [projets, selection]);

  const quitterModeSecours = useCallback(() => {
    oublierSecoursVolatile(profil);
    memoire.current = false;
    setProblemeStockage(false);
    setSeulementEnMemoire(false);
    identifiantSecours.current = null;
  }, [profil]);

  const neutraliserSecours = useCallback(() =>
    secoursSessionAbsent(profil) || effacerSecours(profil) || garderSecours(profil, [], []), [profil]);

  const neutraliserReprise = useCallback((reprise: string | null) => {
    const session = lireSecours(profil);
    const precedente = repriseRemplaceeParSecours(profil, reprise);
    if (session?.reprise && (session.reprise === reprise || session.reprise === precedente)) neutraliserSecours();
  }, [neutraliserSecours, profil]);

  const retrouverReprise = useCallback((reprise: string, choix: string | null) => {
    const recu = lireRepriseAtelier(profil, reprise);
    if (!recu) return false;
    dernierDisque.current = recu.projets;
    neutraliserReprise(reprise);
    quitterModeSecours();
    const copies = afficherProjets(recu.projets, choix, recu.copiesLocales);
    setMessage(messageReprise(recu.refuses.size, copies.size));
    return true;
  }, [afficherProjets, neutraliserReprise, profil, quitterModeSecours]);

  const chargerDisque = useCallback((choix: string | null, terminerSecours = false) => {
    const lus = lireAtelier(profil);
    dernierDisque.current = lus;
    if (terminerSecours) {
      neutraliserReprise(identifiantSecours.current);
      quitterModeSecours();
      setMessage('');
    }
    const copies = afficherProjets(lus, choix);
    if (choix && copies.has(choix)) setMessage('Ce projet a changé dans une autre fenêtre. Ce que tu as écrit est gardé dans une copie.');
  }, [afficherProjets, neutraliserReprise, profil, quitterModeSecours]);

  const restaurerSecours = useCallback((choix: string | null) => {
    const lectureRefusee = () => { sessionARevoir.current = true; };
    sessionARevoir.current = false;
    const secours = lireSecoursOnglet(profil, lectureRefusee);
    if (!secours) return false;
    if (secours.sessionARevoir) sessionARevoir.current = true;
    if (secours.base.length === 0 && secours.projets.length === 0 && !secours.volatile) {
      effacerSecours(profil);
      return false;
    }
    try {
      if (!secours.remplace && secoursSansModification(secours.base, secours.projets)) {
        chargerDisque(choix, true);
        if (!secours.volatile) neutraliserSecours();
        return true;
      }
      if (secours.reprise && retrouverReprise(secours.reprise, choix)) return true;
    } catch { /* Le secours reste la dernière copie lisible de l’onglet. */ }
    dernierDisque.current = secours.base;
    identifiantSecours.current = secours.reprise ?? newProjectIdentifier();
    if (!secours.reprise) garderSecours(profil, secours.base, secours.projets, identifiantSecours.current);
    memoire.current = true;
    setProblemeStockage(true);
    setSeulementEnMemoire(secours.volatile === true);
    afficherProjets(secours.projets, choix);
    setMessage('Tu retrouves les projets gardés dans cet onglet. Réessaie de les enregistrer sur cet appareil.');
    return true;
  }, [afficherProjets, chargerDisque, neutraliserSecours, profil, retrouverReprise]);

  useEffect(() => {
    relireFamille();
    if (!estAtelierActif(profil)) return;
    const relire = (choix = selectionOnglet.current) => {
      if (profilAbsent(profil)) {
        afficherProjets([], null, undefined, []);
        setCharge(false);
        return;
      }
      setCharge(true);
      if (sessionARevoir.current && !identifiantSecours.current && restaurerSecours(choix)) return;
      if (memoire.current) {
        try {
          const reprise = identifiantSecours.current;
          if (!repriseRemplaceeParSecours(profil, reprise) && secoursSansModification(dernierDisque.current, projetsOnglet.current)) {
            chargerDisque(choix, true);
          } else if (reprise) retrouverReprise(reprise, choix);
        } catch { /* Conserver les modifications locales tant que le journal ne confirme pas leur reprise. */ }
        return;
      }
      try {
        chargerDisque(choix);
      } catch {
        memoire.current = true;
        setProblemeStockage(true);
      }
    };
    // Une réassociation recrée l’observateur sans remplacer une frappe de cet onglet.
    const montage = !initialise.current;
    initialise.current = true;
    let dernier = selectionOnglet.current;
    if (montage) {
      try { dernier = browserSessionStorage()?.getItem(cleAtelier(profil)) ?? null; }
      catch { /* L’onglet peut être ouvert sans stockage de session. */ }
    }
    if (montage && !profilAbsent(profil) && restaurerSecours(dernier)) setCharge(true);
    else relire(dernier);
    const actualiser = (event: StorageEvent) => {
      if (estCleAtelier(profil, event.key) &&
        (!event.storageArea || event.storageArea === browserLocalStorage())) relire();
    };
    // Une page suspendue peut revenir sans avoir reçu les écritures des autres fenêtres.
    const revenir = () => {
      if (document.visibilityState !== 'visible') return;
      relireFamille();
      if (estAtelierActif(profil)) relire();
    };
    window.addEventListener('storage', actualiser);
    window.addEventListener('focus', revenir);
    window.addEventListener('pageshow', revenir);
    document.addEventListener('visibilitychange', revenir);
    return () => {
      window.removeEventListener('storage', actualiser);
      window.removeEventListener('focus', revenir);
      window.removeEventListener('pageshow', revenir);
      document.removeEventListener('visibilitychange', revenir);
    };
  }, [afficherProjets, chargerDisque, profil, restaurerSecours, retrouverReprise]);

  useEffect(() => {
    if (!execution) return;
    resultatRef.current?.focus({ preventScroll: true });
    // Sur téléphone, le titre peut déjà être visible alors que tout le résultat est sous la barre.
    const titre = resultatRef.current;
    if (titre) titre.scrollIntoView?.({ block: titre.getBoundingClientRect().top > window.innerHeight * .42 ? 'start' : 'nearest' });
  }, [execution]);

  useLayoutEffect(() => {
    const ouverture = focusApresOuverture.current;
    focusApresOuverture.current = null;
    if (ouverture && ouverture.id === selection && estAtelierActif(profil)) {
      if (ouverture.ligne === undefined) {
        editeurRef.current?.focus({ preventScroll: true });
        editeurRef.current?.scrollIntoView?.({ block: 'center' });
      } else montrerLigne(editeurRef.current, ouverture.source, ouverture.ligne);
    }
    if (focusApresSuppression.current) {
      focusApresSuppression.current = false;
      (selectionRef.current ?? nouveauRef.current)?.focus();
    }
  }, [profil, selection]);

  function afficherSecours(suivants: ProjetCodex[], choix?: string, copies?: ReadonlyMap<string, string>) {
    if (profilAbsent(profil)) return false;
    memoire.current = true;
    setProblemeStockage(true);
    const precedent = identifiantSecours.current;
    const reprise = !precedent || suivants !== projetsOnglet.current ? newProjectIdentifier() : precedent;
    identifiantSecours.current = reprise;
    if (sessionARevoir.current && secoursSessionAbsent(profil)) sessionARevoir.current = false;
    setSeulementEnMemoire(!garderSecoursOnglet(profil, dernierDisque.current, suivants, reprise, precedent, sessionARevoir.current));
    afficherProjets(suivants, choix, copies);
    return true;
  }

  function confirmerEnregistrement(resultat: ReturnType<typeof enregistrerChangements>, choix?: string) {
    dernierDisque.current = resultat.projets;
    if (memoire.current) {
      neutraliserReprise(identifiantSecours.current);
      quitterModeSecours();
    }
    return afficherProjets(resultat.projets, choix, resultat.copiesLocales);
  }

  function reprendreEnregistrement() {
    if (!estAtelierActif(profil)) return;
    try {
      const resultat = enregistrerChangements(
        profil, dernierDisque.current, projetsOnglet.current, branches.current, undefined, identifiantSecours.current ?? undefined,
        repriseRemplaceeParSecours(profil, identifiantSecours.current),
      );
      const copies = confirmerEnregistrement(resultat);
      if (sessionARevoir.current && restaurerSecours(selectionOnglet.current)) return;
      setMessage(messageReprise(resultat.refuses.size, copies.size));
    } catch (erreur) {
      if (erreur instanceof ProfilAtelierAbsent) return;
      setMessage('L’enregistrement ne marche toujours pas. Garde une copie .txt de chaque projet modifié.');
    }
  }

  function retirerDuSecours(restants: ProjetCodex[], durables: ProjetCodex[]): boolean {
    const base = dernierDisque.current;
    const identiqueAuDisqueInitial = secoursSansModification(base, restants);
    if (identiqueAuDisqueInitial) {
      // Le nouveau projet n’a jamais occupé la clé de session si un autre secours y attend sa lecture.
      if (!sessionARevoir.current && !neutraliserSecours()) return false;
      dernierDisque.current = durables;
      quitterModeSecours();
    } else {
      const reprise = newProjectIdentifier();
      if (sessionARevoir.current || !garderSecours(profil, base, restants, reprise)) return false;
      identifiantSecours.current = reprise;
      setSeulementEnMemoire(false);
    }
    focusApresSuppression.current = true;
    afficherProjets(identiqueAuDisqueInitial ? durables : restants, selectionOnglet.current, undefined, durables);
    return true;
  }

  function supprimer(confirme: ProjetCodex) {
    if (!estAtelierActif(profil) || confirme.id !== selectionOnglet.current || profilAbsent(profil)) return;
    const changement = 'Ce projet a changé dans une autre fenêtre. Vérifie la version affichée avant de le supprimer.';
    try {
      if (memoire.current && identifiantSecours.current) {
        retrouverReprise(identifiantSecours.current, confirme.id);
      }
      const actuels = projetsOnglet.current;
      const courant = actuels.find(p => p.id === confirme.id);
      const correspond = (p: ProjetCodex | undefined) => !!p && memeProjet(p, confirme);
      if (selectionOnglet.current !== confirme.id || !correspond(courant)) {
        setMessage(changement);
        return;
      }
      if (memoire.current && !dernierDisque.current.some(p => p.id === confirme.id)) {
        const durables = lireAtelier(profil);
        if (!durables.some(p => p.id === confirme.id)) {
          const retire = retirerDuSecours(actuels.filter(p => p.id !== confirme.id), durables);
          setMessage(retire ? 'Le projet a été retiré de cet onglet.' : 'La suppression a échoué. Ton projet est encore dans l’atelier.');
          return;
        }
      }
      if (memoire.current) {
        // Terminer le lot exact du secours avant d’inscrire la suppression séparément.
        const reprise = enregistrerChangements(
          profil, dernierDisque.current, actuels, branches.current, undefined, identifiantSecours.current ?? undefined,
          repriseRemplaceeParSecours(profil, identifiantSecours.current),
        );
        confirmerEnregistrement(reprise);
        if (selectionOnglet.current !== confirme.id || !correspond(reprise.projets.find(p => p.id === confirme.id))) {
          setMessage(changement);
          return;
        }
      }
      const resultat = enregistrerChangements(profil, [confirme], []);
      if (resultat.refuses.has(confirme.id) || resultat.projets.some(p => p.id === confirme.id)) {
        confirmerEnregistrement(resultat);
        setMessage(changement);
        return;
      }
      focusApresSuppression.current = true;
      confirmerEnregistrement(resultat);
      setMessage('Le projet a été supprimé de cet appareil.');
    } catch (erreur) {
      if (erreur instanceof ProfilAtelierAbsent || !afficherSecours(projetsOnglet.current)) return;
      setMessage('La suppression a échoué. Ton projet est encore dans l’atelier.');
    }
  }

  function creer(source = '', titre?: string, focus?: 'editeur' | number) {
    if (!estAtelierActif(profil)) return false;
    const nouveau = nouveauProjet(source, titre);
    // La sélection visuelle attend que React ait affiché le nouveau projet dans le champ.
    if (focus !== undefined) {
      focusApresOuverture.current = { id: nouveau.id, source, ligne: typeof focus === 'number' ? focus : undefined };
    }
    if (!memoire.current) {
      try {
        confirmerEnregistrement(enregistrerChangements(profil, [], [nouveau]), nouveau.id);
        return true;
      } catch (erreur) {
        if (erreur instanceof ProfilAtelierAbsent) {
          focusApresOuverture.current = null;
          return false;
        }
        // L’édition reste disponible dans le secours de cet onglet.
      }
    }
    const ouvert = afficherSecours([nouveau, ...projetsOnglet.current], nouveau.id);
    if (!ouvert) focusApresOuverture.current = null;
    return ouvert;
  }

  function ouvrirFichier(source: string, titre: string) {
    if (selectionOnglet.current !== selection) return;
    if (creer(source, titre, 'editeur')) setMessage('Ton fichier est ouvert dans un nouveau projet. Tu peux lire son code ou le lancer.');
  }

  function copierVersion(origine: 'proposition' | 'envoi', ligne?: number) {
    if (!projet || selectionOnglet.current !== projet.id || !propositionActive) return;
    const source = origine === 'proposition' ? propositionActive.source : propositionActive.base;
    if (ligne !== undefined && (execution?.origine !== origine || execution.source !== source)) return;
    const suffixe = origine === 'proposition' ? ' (proposition)' : ' (code envoyé)';
    if (creer(source, titreCopie(projet.titre.trim() || 'Sans titre', suffixe), ligne ?? 'editeur')) {
      setMessage('Ta copie est ouverte. Tu peux la modifier et la lancer. Ton projet de départ est dans « Mes projets ».');
    }
  }

  function ecrire(patch: Partial<Pick<ProjetCodex, 'titre' | 'source' | 'sourceAvantCodex'>>, condition?: 'code') {
    if (!projet || !estAtelierActif(profil)) return;
    const idAffiche = projet.id;
    const alias = derniereFrappe.current;
    let attendu = !condition && alias?.origine === idAffiche && alias.projet.id === selectionOnglet.current ? alias.projet : projet;
    if (attendu.id !== selectionOnglet.current) return;
    if (!condition && !memoire.current) {
      const copie = branches.current.get(attendu.id);
      if (copie) {
        try {
          if (lireAtelier(profil).some(p => p.id === copie)) attendu = { ...attendu, id: copie };
        } catch {
          // L’écriture traitera le refus du stockage.
        }
      }
    }
    const modifie = { ...attendu, ...patch };
    if (!condition && !branches.current.has(attendu.id)) branches.current.set(attendu.id, newProjectIdentifier());
    if (!memoire.current) {
      try {
        const resultat = enregistrerChangements(profil, [attendu], [modifie], condition ? undefined : branches.current, condition);
        if (resultat.refuses.has(attendu.id)) {
          confirmerEnregistrement(resultat);
          return { refuse: true, copie: false };
        }
        const idEffectif = resultat.copiesLocales.get(attendu.id) ?? attendu.id;
        const confirme = resultat.projets.find(p => p.id === idEffectif);
        derniereFrappe.current = { origine: idAffiche, projet: confirme ?? { ...modifie, id: idEffectif } };
        const choix = selectionOnglet.current;
        const copies = confirmerEnregistrement(resultat, choix);
        const copie = idEffectif !== idAffiche || Boolean(choix && copies.has(choix));
        if (copie) setMessage('Ce projet a changé dans une autre fenêtre. Ce que tu as écrit est gardé dans une copie.');
        return { refuse: false, copie };
      } catch (erreur) {
        if (erreur instanceof VerificationCodeIndisponible) {
          setMessage('Impossible de vérifier l’enregistrement pour le moment. Tu peux réessayer dans un instant.');
          return;
        }
        if (erreur instanceof ProfilAtelierAbsent) return;
        // La liste de l’onglet conserve le brouillon, même si le journal est indisponible.
      }
    }
    const actuels = projetsOnglet.current;
    const courant = actuels.find(p => p.id === attendu.id);
    if (condition && (!courant || courant.source !== attendu.source || courant.sourceAvantCodex !== attendu.sourceAvantCodex)) {
      return { refuse: true, copie: false };
    }
    const resultat = modifierProjet(actuels, attendu, patch);
    let suivants = resultat.projets;
    let modifieLocal = resultat.projet;
    const copies = new Map<string, string>();
    if (resultat.copie) {
      const id = branches.current.get(attendu.id)!;
      modifieLocal = { ...modifieLocal, id };
      suivants = suivants.map(p => p.id === resultat.projet.id ? modifieLocal : p);
      copies.set(attendu.id, id);
    }
    derniereFrappe.current = { origine: idAffiche, projet: modifieLocal };
    if (!afficherSecours(suivants, selectionOnglet.current ?? attendu.id, copies)) {
      derniereFrappe.current = null;
      return;
    }
    if (resultat.copie) setMessage('Ce projet a changé dans une autre fenêtre. Ce que tu as écrit est gardé dans une copie.');
    return { refuse: false, copie: resultat.copie };
  }

  function lancer(source: string, origine: Execution['origine'], precedent?: Execution['precedent']) {
    numeroExecution.current += 1;
    setExecution({ source, numero: numeroExecution.current, origine, precedent, proposition: origine === 'projet' ? null : propositionActive });
  }

  function ouvrirApercu(bouton: HTMLButtonElement, source: string, origine: Execution['origine']) {
    boutonAvantApercu.current = bouton;
    lancer(source, origine);
  }

  function fermerApercu() {
    setExecution(null);
    const bouton = boutonAvantApercu.current;
    boutonAvantApercu.current = null;
    const resume = bouton?.closest('details:not([open])')?.querySelector('summary');
    if (bouton?.isConnected && !bouton.disabled) (resume ?? bouton).focus();
    else editeurRef.current?.focus();
  }

  function retrouverConsigne() {
    (consigneRef.current ?? editeurRef.current)?.focus();
  }

  function appliquer() {
    if (!projet || !propositionActive || sourceChangee ||
      !estAtelierActif(profil)) return;
    const resultat = ecrire({ source: propositionActive.source, sourceAvantCodex: projet.source }, 'code');
    if (!resultat) return;
    if (resultat.refuse) {
      setMessage('Le programme a changé. Ta version est conservée. Essaie la proposition à part ou demande une nouvelle proposition.');
      return;
    }
    if (resultat.copie) return;
    const efface = oublier(projet.id);
    setExecution(null);
    setMessage(efface ? 'La proposition est maintenant dans ton éditeur. Tu peux revenir à ton code.'
      : 'La proposition est dans ton éditeur. Elle peut revenir plus bas si tu recharges la page.');
    editeurRef.current?.focus();
  }

  function annulerApplication() {
    if (typeof projet?.sourceAvantCodex !== 'string') return;
    const resultat = ecrire({ source: projet.sourceAvantCodex, sourceAvantCodex: undefined }, 'code');
    if (!resultat || resultat.copie) return;
    if (resultat.refuse) {
      setMessage('Le programme a changé. Vérifie le code affiché avant de revenir à une autre version.');
      return;
    }
    setExecution(null);
    setMessage('Tu retrouves le code que tu avais avant la proposition.');
    editeurRef.current?.focus();
  }

  const idProjet = projet?.id ?? '';
  const titreId = useId();
  const codeId = useId();
  const sourcesAffichees = {
    projet: { valeur: projet?.source, champ: editeurRef },
    envoi: { valeur: propositionActive?.base, champ: envoiRef },
    proposition: { valeur: propositionActive?.source, champ: propositionRef },
  };
  const cible = execution && sourcesAffichees[execution.origine];
  const apercuActuel = !!execution && cible?.valeur === execution.source;
  const origineCopie = apercuActuel && execution.origine !== 'projet' ? execution.origine : null;
  const autreVersion: VersionCodex | null = origineCopie && propositionActive?.base.trim()
    && texteDuChamp(propositionActive.base) !== texteDuChamp(propositionActive.source)
    ? (origineCopie === 'envoi' ? 'proposition' : 'envoi') : null;
  function comparerEcrans(ecran: EcranObserve) {
    if (!execution || !origineCopie || !autreVersion || !propositionActive ||
      numeroExecution.current !== execution.numero || selectionOnglet.current !== idProjet ||
      !estAtelierActif(profil)) return;
    const source = autreVersion === 'envoi' ? propositionActive.base : propositionActive.source;
    lancer(source, autreVersion, { origine: origineCopie, ecran });
  }

  return (
    <div className="min-w-0 space-y-3">
      {problemeStockage && (
        <div className="space-y-2 rounded-card border border-wax p-3 text-ink">
          <p role="alert">{seulementEnMemoire
            ? 'Ton travail n’est pas encore enregistré sur cet appareil. Avant de fermer ou de recharger cette page, appuie sur « Réessayer l’enregistrement ». Tu peux aussi garder une copie .txt de chaque projet modifié.'
            : 'Cet appareil n’arrive pas à enregistrer ton travail. Avant de quitter l’atelier, appuie sur « Réessayer l’enregistrement ». Tu peux aussi garder une copie .txt de chaque projet modifié.'}</p>
          <Button variant="secondary" onClick={reprendreEnregistrement}>Réessayer l’enregistrement</Button>
        </div>
      )}
      {charge && !projet && <PremierEssai ouvrir={() => creer(EXEMPLE, 'Mon premier bouton', 'editeur')} />}
      {charge && (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-card border border-line bg-surface px-3 py-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {projets.length > 0 && (
              <label className="inline-flex min-w-0 items-center gap-2 text-sm font-medium text-ink">
                <span className="shrink-0">Mes projets</span>
                <select
                  ref={selectionRef}
                  className="tap min-h-11 max-w-[14rem] min-w-0 rounded-btn border-2 border-line bg-bg px-2.5 py-1.5 text-sm font-medium text-ink focus:border-accent"
                  value={idProjet}
                  onChange={(event) => { derniereFrappe.current = null; ouvrir(event.target.value); }}
                >
                  {projets.map((p) => <option key={p.id} value={p.id}>{p.titre.trim() || 'Sans titre'}</option>)}
                </select>
              </label>
            )}
            <Button ref={nouveauRef} size="sm" variant="secondary" icon={<Plus />} onClick={() => creer()}>Nouveau projet</Button>
            {projet && <Button size="sm" variant="secondary" icon={<Code2 />} onClick={() => creer(EXEMPLE, 'Mon premier bouton', 'editeur')}>Ouvrir un exemple</Button>}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 border-t border-line/60 pt-1.5 xl:border-t-0 xl:pt-0">
            <FichiersProjet key={JSON.stringify([profil, idProjet])} projet={projet} ouvrirCommeNouveau={ouvrirFichier} />
            {projet && <SuppressionProjet key={projet.id} projet={projet} supprimerProjet={supprimer} />}
          </div>
        </div>
      )}

      <div role="status" className={message || statutCodex ? 'reading text-ink-soft' : 'sr-only'}>
        {statutCodex && <p>{statutCodex}</p>}
        {message && <p>{message}</p>}
      </div>

      {projet && (
        <>
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
            <Card tone="plain" className="min-w-0 space-y-3 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor={codeId} className="font-semibold text-ink">
                  Ton code JavaScript
                </label>
                <div className="flex min-w-0 items-center gap-1.5 text-sm text-ink-soft">
                  <span aria-hidden="true" className="shrink-0">Nom :</span>
                  <label htmlFor={titreId} className="sr-only">Titre de ton projet</label>
                  <input
                    id={titreId}
                    className="min-h-11 w-40 min-w-0 rounded-btn border border-line bg-bg px-2.5 py-1 text-sm font-medium text-ink focus:border-accent sm:w-48"
                    value={projet.titre}
                    maxLength={MAX_TITRE}
                    placeholder="Sans titre"
                    onChange={(event) => ecrire({ titre: event.target.value })}
                  />
                </div>
              </div>
              <textarea id={codeId} ref={editeurRef} className={`${CHAMP} code-source block min-h-40 resize-y font-mono text-[1rem] sm:min-h-44`}
                value={texteDuChamp(projet.source)} onChange={(event) => ecrire({ source: event.target.value, sourceAvantCodex: undefined })}
                maxLength={MAX_CODE} autoCapitalize="off" autoComplete="off" spellCheck={false} />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="primary" icon={<Play />} disabled={!projet.source.trim()} onClick={event => ouvrirApercu(event.currentTarget, projet.source, 'projet')}>Lancer mon code</Button>
                  {peutAnnuler && <Button variant="secondary" onClick={annulerApplication}>Revenir à mon code</Button>}
                </div>
                <p className="text-xs text-ink-soft">{projet.source.length} / {MAX_CODE} caractères</p>
              </div>
              <details className="space-y-2 rounded-card bg-bg px-3 py-1.5">
                <summary className="tap flex min-h-11 cursor-pointer items-center text-sm font-semibold text-ink">Que peut faire mon programme ? (4 commandes utiles)</summary>
                <p className="text-sm text-ink">Ton programme est écrit en JavaScript, un langage que l’ordinateur comprend.</p>
                <ul className="list-disc space-y-1.5 pb-1.5 pl-5 text-sm text-ink [overflow-wrap:anywhere]">
                  <li><code>app.text(&quot;Bonjour !&quot;)</code> : écrit une phrase dans l’aperçu.</li>
                  <li><code>app.button(&quot;Essayer&quot;, () =&gt; &#123; … &#125;)</code> : crée un bouton. Entre les accolades, écris ce qu’il fait.</li>
                  <li><code>app.input(&quot;Ton mot&quot;, mot =&gt; &#123; … &#125;)</code> : pose une question avec une case où répondre.</li>
                  <li><code>app.clear()</code> : efface tout l’aperçu pour repartir de zéro.</li>
                </ul>
              </details>
            </Card>
            <Card tone="plain" className="min-w-0 space-y-3 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 ref={resultatRef} tabIndex={-1} className="scroll-mt-4 text-xl text-ink">{execution?.origine === 'proposition' ? 'Aperçu de la proposition' : execution?.origine === 'envoi' ? 'Aperçu du code envoyé' : 'Aperçu de ton programme'}</h2>
                {execution && <Button variant="secondary" size="sm" icon={<X />} onClick={fermerApercu}>Fermer l’aperçu</Button>}
              </div>
              {execution ? <>
                {execution.origine === 'projet' && !apercuActuel && (
                  <p className="text-sm text-ink-soft">Tu as modifié ton code depuis cet essai. Clique sur « Lancer mon code » pour essayer ta nouvelle version.</p>
                )}
                <Preview
                  key={execution.numero}
                  source={execution.source}
                  comparaison={autreVersion ? { cible: autreVersion, lancer: comparerEcrans } : undefined}
                  onShowLine={apercuActuel && cible ? ligne => {
                    if (selectionOnglet.current === idProjet && estAtelierActif(profil)) {
                      montrerLigne(cible.champ.current, execution.source, ligne);
                    }
                  } : undefined}
                  onCopyAtLine={origineCopie ? ligne => copierVersion(origineCopie, ligne) : undefined}
                />
                {execution.precedent && <EcranPrecedent key={`precedent-${execution.numero}`} {...execution.precedent} />}
              </> : <p className="code-placeholder reading text-ink-soft"><Play aria-hidden="true" size={28} />Lance un programme pour voir ce qu’il fait.</p>}
            </Card>
          </div>

          <Card tone="plain" className="min-w-0 space-y-3">
            <h2 className="text-xl text-ink">Demander une idée à Codex</h2>
            {disponible ? (
              <>
                <p className="reading text-ink-soft">Codex est une intelligence artificielle qui écrit du code. Il peut se tromper.</p>
                <p className="reading text-ink-soft">Ta demande et ce code sont envoyés au serveur familial, l’ordinateur où Codex travaille. Tes autres projets restent ici. N’écris jamais ton vrai nom ni d’informations personnelles.</p>
              </>
            ) : (
              <p className="reading text-ink-soft">Codex n’est pas disponible pour le moment. C’est un parent qui l’autorise, dans l’Espace Parents. Tu peux quand même écrire, essayer et garder tes projets sur cet appareil.</p>
            )}
            {(disponible || instruction || consigneEnMemoire) && (
              <>
                <label className="block space-y-1 font-medium text-ink">
                  <span>Ce que tu veux changer</span>
                  <textarea ref={consigneRef} className={CHAMP} rows={3} maxLength={MAX_CONSIGNE} value={instruction}
                    onChange={(event) => {
                      if (estAtelierActif(profil) && !profilAbsent(profil)) {
                        setInstruction(event.target.value);
                      }
                    }} placeholder="Je veux un bouton qui change le message." />
                </label>
                <p className="text-sm text-ink-soft">{instruction.length} / {MAX_CONSIGNE} caractères</p>
                {consigneEnMemoire && (
                  <p className="reading text-ink" role="status">{instruction
                    ? 'Ta demande n’est pas encore enregistrée. Copie-la avant de fermer ou de recharger cette page.'
                    : 'Ta demande est effacée ici. Si tu recharges la page maintenant, l’ancien texte peut revenir.'}</p>
                )}
              </>
            )}
            {(enfant || attend) && (
              <div className="flex flex-wrap gap-2">
                {disponible ? (
                  <Button variant="primary" disabled={!!enAttente || !instruction.trim()} onClick={() => {
                    setMessage('');
                    setExecution(actuelle => actuelle?.origine === 'projet' ? actuelle : null);
                    void envoyer(projet, instruction);
                  }}>Envoyer à Codex</Button>
                ) : enfant && (
                  <Button variant="secondary" onClick={() => void verifier()}>Vérifier l’accès à Codex</Button>
                )}
                {attend && <Button variant="secondary" onClick={() => { setMessage(''); annulerDemande(projet.id); retrouverConsigne(); }}>Annuler la demande</Button>}
              </div>
            )}

            {enAttente && !attend && <p className="reading text-ink-soft">Codex prépare une proposition pour un autre projet. Tu peux continuer à écrire ici.</p>}

            {propositionActive && (
              <section aria-label="Proposition de Codex" className="space-y-4 border-t border-line pt-4">
                <dl className="rounded-card bg-bg px-3 py-2">
                  <dt className="text-sm font-medium text-ink-soft">Demande envoyée</dt>
                  <dd className="reading whitespace-pre-wrap break-words text-ink">{propositionActive.instruction}</dd>
                </dl>
                {retour?.repriseIndisponible && <p role="alert" className="reading text-ink-soft">Cette proposition disparaîtra si tu fermes la page. Pour la garder, choisis « Garder dans un nouveau projet ».</p>}

                <div className="space-y-3 rounded-card border border-line bg-raised p-3.5">
                  <p className="text-sm font-semibold text-ink">1. Essaie d’abord l’idée de Codex</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button variant="primary" onClick={event => ouvrirApercu(event.currentTarget, propositionActive.source, 'proposition')}>Essayer la proposition</Button>
                  </div>
                  <ComparaisonProposition key={idProjet} base={propositionActive.base} source={propositionActive.source}>
                    {propositionActive.base.length > 0 ? <div className="space-y-2 pb-2">
                      {propositionActive.base.trim() && <Button size="sm" variant="secondary" onClick={event => ouvrirApercu(event.currentTarget, propositionActive.base, 'envoi')}>Essayer le code envoyé</Button>}
                      <details className="rounded-card border border-line bg-surface px-3 py-1">
                        <summary className="tap inline-flex min-h-11 cursor-pointer items-center text-sm font-medium text-ink">Lire le code envoyé à Codex</summary>
                        <label className="block space-y-1 pb-2 font-medium text-ink">
                          <span className="sr-only">Code envoyé à Codex</span>
                          <textarea ref={envoiRef} readOnly rows={5} className={`${CHAMP} block resize-y font-mono text-[1rem]`} value={texteDuChamp(propositionActive.base)} />
                        </label>
                      </details>
                    </div> : <p className="pb-2 text-sm text-ink-soft">Ton programme était vide au moment de l’envoi.</p>}
                  </ComparaisonProposition>
                  <details className="rounded-card border border-line bg-bg/60 px-3 py-1">
                    <summary className="tap inline-flex min-h-11 cursor-pointer items-center font-medium text-ink">Lire tout le code proposé</summary>
                    <label className="block space-y-1 pb-2 font-medium text-ink">
                      <span className="sr-only">Code proposé</span>
                      <textarea ref={propositionRef} readOnly rows={6} className={`${CHAMP} block resize-y font-mono text-[1rem]`} value={texteDuChamp(propositionActive.source)} />
                    </label>
                  </details>
                </div>

                <div className="space-y-2 rounded-card border border-line bg-surface p-3.5">
                  <p className="text-sm font-semibold text-ink">2. Choisis ce que tu fais de cette idée</p>
                  {sourceChangee && <p className="reading text-sm text-ink-soft">Tu as modifié ton code depuis l’envoi : garde l’idée de Codex dans un nouveau projet pour ne rien écraser.</p>}
                  <div className="flex flex-wrap items-center gap-2">
                    {!sourceChangee ? (
                      <Button variant="primary" onClick={appliquer}>Appliquer à mon projet</Button>
                    ) : (
                      <Button variant="primary" onClick={() => copierVersion('proposition')}>Garder dans un nouveau projet</Button>
                    )}
                    {!sourceChangee && (
                      <Button size="sm" variant="ghost" onClick={() => copierVersion('proposition')}>Garder dans un nouveau projet</Button>
                    )}
                    <Button size="sm" variant="ghost" onClick={() => {
                      const efface = oublier(projet.id);
                      retrouverConsigne();
                      if (execution && execution.origine !== 'projet') setExecution(null);
                      setMessage(efface ? 'Ta proposition est écartée. Ton code est encore dans l’éditeur.'
                        : 'La proposition est fermée. Elle peut revenir si tu recharges la page.');
                    }}>Écarter la proposition</Button>
                  </div>
                </div>
              </section>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
