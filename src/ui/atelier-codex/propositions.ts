import { useCallback, useEffect, useRef, useState } from 'react';
import { ATELIER_ERRORS, atelierErrorMessage } from '@/shared/atelier-codex-errors';
import { FAMILY_STORAGE_KEY } from '@/stores/storageKeys';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { ATELIER_API } from './disponibilite';
import { espaceAtelierActif } from './identite';
import { destinataireAtelier, profilAtelierPresent } from './journal';
import { garderProposition, lirePropositions, retirerPropositionEcrite, retirerPropositionsAbsentes, type PropositionRecue } from './restitution';
import { MAX_CODE, MAX_CONSIGNE, type ProjetCodex } from './stockage';

export function enfantAssocie({ activeProfileId, profiles }: ReturnType<typeof useFamilyStore.getState>) {
  return destinataireAtelier(profiles.find(p => p.id === activeProfileId));
}

function verifierAssociation(profil: string, enfant: string | null): 'confirmee' | 'changee' | 'illisible' {
  const famille = useFamilyStore.getState();
  if (espaceAtelierActif(famille) !== profil || enfantAssocie(famille) !== enfant) return 'changee';
  try {
    // Une suppression ou une réassociation peut précéder l’événement storage dans cet onglet.
    return profilAtelierPresent(profil, enfant) ? 'confirmee' : 'changee';
  } catch {
    return 'illisible';
  }
}

interface Retour {
  message: string;
  proposition?: PropositionRecue;
  repriseIndisponible?: boolean;
}
interface Vue {
  profil: string;
  enfant: string | null;
  retours: ReadonlyMap<string, Retour>;
}
const VIDE: ReadonlyMap<string, Retour> = new Map();
const DESTINATAIRE_ILLISIBLE = 'Impossible de vérifier ton profil. Codex n’a rien reçu de nouveau. Ta demande reste écrite ici. Réessaie avec « Envoyer à Codex ».';

function memeProposition(a: PropositionRecue | undefined, b: PropositionRecue) {
  return a?.base === b.base && a.source === b.source && a.instruction === b.instruction;
}

export function usePropositions(
  profil: string, enfant: string | null, peutEnvoyer: () => boolean, retirerAcces: () => void,
  projetExiste: (id: string) => boolean,
) {
  const [vue, setVue] = useState<Vue | null>(null);
  const retours = vue?.profil === profil && vue.enfant === enfant ? vue.retours : VIDE;
  const [enAttente, setEnAttente] = useState<string | null>(null);
  const demande = useRef<{ projet: string; controller: AbortController } | null>(null);
  const projetsConnus = useRef<{ ids: ReadonlySet<string>; complete: boolean } | null>(null);
  const repriseNecessaire = useRef(false);
  const ecartees = useRef(new Set<string>());
  const reponsesAConfirmer = useRef(new Map<string, PropositionRecue>());

  const annuler = useCallback(() => {
    demande.current?.controller.abort();
    demande.current = null;
    setEnAttente(null);
  }, []);

  const reprendreRestitution = useCallback(() => {
    if (!repriseNecessaire.current || verifierAssociation(profil, enfant) !== 'confirmee') return;
    const projets = projetsConnus.current;
    const retraits = new Set(ecartees.current);
    repriseNecessaire.current = false;
    const retrouves = lirePropositions(profil, enfant, () => { repriseNecessaire.current = true; });
    if (projets?.complete) retirerPropositionsAbsentes(profil, enfant, projets.ids);
    const confirmees = new Set<string>();
    for (const [id, proposition] of reponsesAConfirmer.current) {
      const relue = retrouves.get(id);
      if (relue && memeProposition(proposition, relue)) confirmees.add(id);
      if (relue || !repriseNecessaire.current) reponsesAConfirmer.current.delete(id);
    }
    setVue(v => {
      if (!v || v.profil !== profil || v.enfant !== enfant) return v;
      const suivants = new Map(v.retours);
      for (const [id, proposition] of retrouves) {
        if (retraits.has(id) || (projets?.complete && !projets.ids.has(id))) continue;
        const courant = suivants.get(id);
        if (confirmees.has(id)) {
          const message = courant?.message === DESTINATAIRE_ILLISIBLE ? '' : courant?.message ?? '';
          suivants.set(id, { message, proposition });
        }
        else if (!courant?.proposition) suivants.set(id, { ...courant, message: courant?.message ?? '', proposition });
      }
      return { ...v, retours: suivants };
    });
  }, [enfant, profil]);

  useEffect(() => {
    projetsConnus.current = null;
    ecartees.current.clear();
    reponsesAConfirmer.current.clear();
    repriseNecessaire.current = true;
    setVue({ profil, enfant, retours: VIDE });
    setEnAttente(null);
    reprendreRestitution();
    const actualiserRegistre = (event: StorageEvent) => {
      if (event.key === FAMILY_STORAGE_KEY || event.key === null) reprendreRestitution();
    };
    const revenirDansOnglet = () => {
      if (document.visibilityState === 'visible') reprendreRestitution();
    };
    window.addEventListener('focus', reprendreRestitution);
    window.addEventListener('storage', actualiserRegistre);
    document.addEventListener('visibilitychange', revenirDansOnglet);
    return () => {
      window.removeEventListener('focus', reprendreRestitution);
      window.removeEventListener('storage', actualiserRegistre);
      document.removeEventListener('visibilitychange', revenirDansOnglet);
      demande.current?.controller.abort();
      demande.current = null;
    };
  }, [enfant, profil, reprendreRestitution]);

  const garderRetours = useCallback((ids: readonly string[], listeComplete = true) => {
    const precedents = projetsConnus.current;
    if (precedents?.complete === listeComplete && ids.length === precedents.ids.size && ids.every(id => precedents.ids.has(id))) {
      if (listeComplete && repriseNecessaire.current) reprendreRestitution();
      return;
    }
    const presents = new Set(ids);
    projetsConnus.current = { ids: presents, complete: listeComplete };
    if (demande.current && !presents.has(demande.current.projet)) annuler();
    if (!listeComplete) return;
    if (verifierAssociation(profil, enfant) !== 'confirmee') repriseNecessaire.current = true;
    else if (repriseNecessaire.current) reprendreRestitution();
    else retirerPropositionsAbsentes(profil, enfant, presents);
    setVue(v => {
      if (!v || v.profil !== profil || v.enfant !== enfant || [...v.retours.keys()].every(id => presents.has(id))) return v;
      return { ...v, retours: new Map([...v.retours].filter(([id]) => presents.has(id))) };
    });
  }, [annuler, enfant, profil, reprendreRestitution]);

  function noter(id: string, message: string, recu?: { proposition: PropositionRecue; repriseIndisponible: boolean }) {
    setVue(v => {
      if (!v || v.profil !== profil || v.enfant !== enfant) return v;
      return { ...v, retours: new Map(v.retours).set(id, { ...(recu ?? v.retours.get(id)), message }) };
    });
  }

  function oublier(id: string) {
    ecartees.current.add(id);
    reponsesAConfirmer.current.delete(id);
    const efface = garderProposition(profil, enfant, id, null);
    if (!efface) repriseNecessaire.current = true;
    setVue(v => {
      if (!v || v.profil !== profil || v.enfant !== enfant) return v;
      const suivants = new Map(v.retours);
      suivants.delete(id);
      return { ...v, retours: suivants };
    });
    return efface;
  }

  async function envoyer(projet: ProjetCodex, instruction: string) {
    const consigne = instruction.trim();
    const verifierContexte = () => {
      if (!projetExiste(projet.id)) return 'projet-absent';
      const association = verifierAssociation(profil, enfant);
      if (association !== 'confirmee') {
        noter(projet.id, association === 'illisible'
          ? DESTINATAIRE_ILLISIBLE
          : 'Le profil relié à Codex a changé. Ta demande reste écrite ici. Quitte l’atelier, puis ouvre-le de nouveau.');
      }
      return association;
    };
    if (!enfant || !peutEnvoyer() || !consigne || demande.current || consigne.length > MAX_CONSIGNE ||
      projet.source.length > MAX_CODE || verifierContexte() !== 'confirmee') return;

    const controller = new AbortController();
    demande.current = { controller, projet: projet.id };
    setEnAttente(projet.id);
    noter(projet.id, '');
    const verifierDemande = () => demande.current?.controller === controller ? verifierContexte() : 'annulee';
    const base = projet.source;
    try {
      const reponse = await fetch(ATELIER_API, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ child: enfant, instruction: consigne, source: base }), signal: controller.signal,
      });
      const resultat: unknown = await reponse.json().catch(() => null);
      if (verifierDemande() !== 'confirmee') return;
      if (!reponse.ok) {
        if (reponse.status === 403) retirerAcces();
        noter(projet.id, atelierErrorMessage(reponse.status, resultat));
        return;
      }
      if (!resultat || typeof resultat !== 'object' || !('source' in resultat) ||
        typeof resultat.source !== 'string' || resultat.source.length > MAX_CODE || !resultat.source.trim()) {
        throw new Error('Proposition invalide');
      }
      if (resultat.source === base) {
        noter(projet.id, 'Codex a proposé le même code. Tu peux préciser ce que tu veux changer.');
        return;
      }
      const proposition = { base, instruction: consigne, source: resultat.source };
      const garde = garderProposition(profil, enfant, projet.id, proposition);
      const apres = verifierDemande();
      if (apres !== 'confirmee') {
        if (garde && apres === 'illisible') {
          ecartees.current.delete(projet.id);
          reponsesAConfirmer.current.set(projet.id, proposition);
          repriseNecessaire.current = true;
        } else if (garde) retirerPropositionEcrite(profil, enfant, projet.id, proposition);
        return;
      }
      if (!garde) garderProposition(profil, enfant, projet.id, null, { marquerRetraitRefuse: false });
      reponsesAConfirmer.current.delete(projet.id);
      ecartees.current.delete(projet.id);
      noter(projet.id, 'La proposition est prête. Tu peux lire le code, l’essayer, puis décider.', { proposition, repriseIndisponible: !garde });
    } catch {
      if (verifierDemande() === 'confirmee') noter(projet.id, ATELIER_ERRORS.temporary.message);
    } finally {
      if (demande.current?.controller === controller) {
        demande.current = null;
        setEnAttente(null);
      }
    }
  }

  function annulerDemande(id: string) {
    if (demande.current?.projet !== id) return;
    annuler();
    noter(id, 'Demande annulée sur cet appareil.');
  }

  return { enAttente, retours, garderRetours, envoyer, annulerDemande, oublier };
}
