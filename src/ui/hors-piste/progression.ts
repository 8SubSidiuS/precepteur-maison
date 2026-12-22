'use client';

/**
 * Progression locale du Hors-Piste (persistée dans le navigateur par enfant, comme le profil d’affichage).
 * Le store pédagogique n’a pas de notion de « dossier résolu » ni de brouillon de Studio :
 * on les garde ici, sans rien modifier ailleurs. Rien ne se perd si l’enfant quitte en route.
 */

import { CONTROLLED_GLITCHES_CATALOG } from '@/engines/critical-ai/glitch-injector';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { childJSONStorage, registerChildStore } from '@/stores/childStorage';
import { CHILD_STORAGE_KEYS } from '@/stores/storageKeys';
import type { StudioDirectionActionType, StudioWorkshopId } from '@/engines/daily-life/studio-director';
import { dossierParId, MANCHES_TRI } from './donnees';
import type { EssaiParc, PieceMedia } from './dossiers/enquetes-medias';
import { ENQUETES_ROBOT, reprendreRobot, type BrouillonRobot } from './dossiers/enquetes-robot';
import type { EXTRAITS } from './dossiers/comparaison-assistant';
import { phrasesDeLaFiche } from './dossiers/preuve-bluff';
import { SCENES_FLATTERIE, type Position } from './dossiers/scenes-flatterie';
import { EFFETS_FABRIQUE, SCENES_FABRIQUE } from './dossiers/fabrique-textes';

export type DossierId =
  | 'bluff'
  | 'nez'
  | 'robot'
  | 'phares'
  | 'magicien'
  | 'flatterie'
  | 'capot'
  | 'machine';

/** Brouillon d’un parcours de Studio (repris tel quel au retour de l’enfant). */
export interface BrouillonStudio {
  etape: number;
  mondeA: string | null;
  mondeB: string | null;
  brief: string;
  decisions: string[];
  esquisse: 'A' | 'B' | null;
  actions: StudioDirectionActionType[];
  clichePrecise: string;
  detailPersonnel?: string;
  titreCreation?: string;
  relecture?: 'a-relire' | 'detail-ajoute' | 'version-courte' | 'proposition-fidele' | 'croquis-garde';
  versionRelecture?: 2;
  crashTest: string | null;
  adaptationReel?: string;
  croquis: string[];
}

export interface BrouillonPhares {
  manche: number;
  signal: 0 | 1 | 2;
  pistes: PieceMedia['nature'][];
  pisteOuverte?: PieceMedia['nature'] | null;
  reponse?: 0 | 1 | null;
  trajet?: 0 | 1 | null;
  temoinsParc?: EssaiParc;
  miseAJour?: { fermeture?: 0 | 1; audio?: 0 | 1 };
}

export interface BrouillonBluff {
  manche: number;
  phase: 'lecture' | 'pointage' | 'preuve' | 'gagne' | 'rembobine';
  ecartes: number[];
  preuveEcartee: number | null;
}

const GLITCHES_DOSSIER = Object.values(CONTROLLED_GLITCHES_CATALOG);

export function reprendreBluff(brut: unknown, manche: number): BrouillonBluff | null {
  const glitch = GLITCHES_DOSSIER[manche];
  if (!glitch || !brut || typeof brut !== 'object') return null;
  const brouillon = brut as Partial<BrouillonBluff>;
  if (brouillon.manche !== manche) return null;
  const { phase } = brouillon;
  if (phase !== 'lecture' && phase !== 'pointage' && phase !== 'preuve' && phase !== 'gagne' && phase !== 'rembobine') return null;
  const phrases = phrasesDeLaFiche(glitch.sourceExcerpt);
  if (phase === 'preuve' && !phrases.includes(glitch.sourceEvidence)) return null;
  const tentative = brouillon.preuveEcartee ?? null;
  if (tentative !== null && (typeof tentative !== 'number' || !Number.isInteger(tentative) ||
    tentative < 0 || tentative >= phrases.length || phrases[tentative] === glitch.sourceEvidence)) return null;
  return {
    manche, phase,
    ecartes: Array.isArray(brouillon.ecartes) ? [...new Set(brouillon.ecartes.filter(i => Number.isInteger(i) && i >= 0 && i < 6))] : [],
    preuveEcartee: tentative,
  };
}

export interface BrouillonFlatterie {
  manche: number;
  position: Position;
  documentOuvert: boolean;
  choisi: number | null;
  verdict: Position | null;
}

const estPosition = (valeur: unknown): valeur is Position =>
  valeur === 'oui' || valeur === 'non' || valeur === 'doute';

/** Le passage ne compte qu’après ouverture du document, le verdict qu’après une preuve. */
export function reprendreFlatterie(brut: unknown, manche: number): BrouillonFlatterie | null {
  const scene = SCENES_FLATTERIE[manche];
  if (!scene || !brut || typeof brut !== 'object') return null;
  const brouillon = brut as Partial<BrouillonFlatterie>;
  if (brouillon.manche !== manche || !estPosition(brouillon.position)) return null;
  const documentOuvert = brouillon.documentOuvert === true;
  const index = brouillon.choisi;
  const choisi = documentOuvert && typeof index === 'number' && Number.isInteger(index) &&
    index >= 0 && index < scene.passages.length ? index : null;
  const verdict = choisi !== null && scene.passages[choisi].preuve && estPosition(brouillon.verdict)
    ? brouillon.verdict : null;
  return { manche, position: brouillon.position, documentOuvert, choisi, verdict };
}

export interface BrouillonEstimation {
  manche: number;
  niveau: 'explorateur' | 'avance';
  premiere: 0 | 1 | 2;
  repereOuvert: boolean;
  derniere: 0 | 1 | 2 | null;
}

const estChoixEstimation = (valeur: unknown): valeur is 0 | 1 | 2 =>
  valeur === 0 || valeur === 1 || valeur === 2;

export function reprendreEstimation(brut: unknown, manche: number, niveau: BrouillonEstimation['niveau']): BrouillonEstimation | null {
  if (!brut || typeof brut !== 'object') return null;
  const draft = brut as Partial<BrouillonEstimation>;
  if (draft.niveau !== niveau || draft.manche !== manche || !estChoixEstimation(draft.premiere)) return null;
  const repereOuvert = draft.repereOuvert === true;
  return { manche, niveau, premiere: draft.premiere, repereOuvert,
    derniere: repereOuvert && estChoixEstimation(draft.derniere) ? draft.derniere : null };
}

export type NatureCarteTri = 'machine' | 'humain';

export type EffetsFabrique = Record<keyof typeof EFFETS_FABRIQUE, boolean>;
export const AUCUN_EFFET_FABRIQUE: EffetsFabrique = { image: false, bandeau: false, partages: false };

export interface BrouillonFabrique {
  manche: number;
  effets: EffetsFabrique;
  avecEffets: boolean;
  effetsCompares: EffetsFabrique | null;
  pistesVues: number[];
  piste: number | null;
  reponse: number | null;
  reponseEvenement?: 0 | 1;
  reponseLegende?: 0 | 1;
}

const effetsValides = (effets: EffetsFabrique | null | undefined): effets is EffetsFabrique => Boolean(effets &&
  typeof effets.image === 'boolean' && typeof effets.bandeau === 'boolean' && typeof effets.partages === 'boolean');
const avecUnEffet = (effets: EffetsFabrique) => effets.image || effets.bandeau || effets.partages;
const copierEffets = ({ image, bandeau, partages }: EffetsFabrique): EffetsFabrique => ({ image, bandeau, partages });

export function reprendreFabrique(brut: BrouillonFabrique | null | undefined, manche: number): BrouillonFabrique {
  const vide: BrouillonFabrique = { manche, effets: AUCUN_EFFET_FABRIQUE, avecEffets: false, effetsCompares: null, pistesVues: [], piste: null, reponse: null };
  const scene = SCENES_FABRIQUE[manche];
  if (!scene || brut?.manche !== manche || !effetsValides(brut.effets)) return vide;
  const effets = copierEffets(brut.effets);
  const effetsCompares = effetsValides(brut.effetsCompares) && avecUnEffet(brut.effetsCompares)
    ? copierEffets(brut.effetsCompares) : null;
  const pistesVues = effetsCompares && Array.isArray(brut.pistesVues)
    ? [...new Set(brut.pistesVues.filter(i => Number.isInteger(i) && i >= 0 && i < scene.pistes.length))]
    : [];
  const reponse = brut.reponse !== null && Number.isInteger(brut.reponse) && brut.reponse >= 0 &&
    brut.reponse < scene.choix.length && pistesVues.includes(scene.pisteDirecte) ? brut.reponse : null;
  const reponseEvenement = brut.reponseEvenement;
  return {
    manche, effets, avecEffets: avecUnEffet(effets) && (!effetsCompares || brut.avecEffets === true), effetsCompares, pistesVues,
    piste: brut.piste !== null && pistesVues.includes(brut.piste) ? brut.piste : null,
    reponse,
    ...('verificationEvenement' in scene && reponse === scene.bonneReponse &&
      (reponseEvenement === 0 || reponseEvenement === 1) ? { reponseEvenement } : {}),
    ...('editionLegende' in scene && reponse === scene.bonneReponse &&
      (brut.reponseLegende === 0 || brut.reponseLegende === 1) ? { reponseLegende: brut.reponseLegende } : {}),
  };
}

export function aUnBrouillonFabrique(brut: BrouillonFabrique | null | undefined, manche: number): boolean {
  const brouillon = reprendreFabrique(brut, manche);
  return avecUnEffet(brouillon.effets) || brouillon.effetsCompares !== null;
}

export interface BrouillonMessageAssistant {
  contrainte: boolean;
  prenom: boolean;
  couleur: boolean;
  etape: 'message' | 'proposition' | 'document' | 'verifie';
  variante?: 'regle';
  verdict?: 'identique' | 'droit' | 'tous' | 'absent';
  essaye?: boolean;
  extrait?: keyof typeof EXTRAITS;
}

export interface BrouillonMachine {
  manche: number;
  rangees: NatureCarteTri[];
  erreurTri?: NatureCarteTri;
  message: BrouillonMessageAssistant | null;
}

/** Une sauvegarde ancienne ou partielle ne peut ouvrir le verdict sans le tri et le message correspondant. */
export function reprendreTriMachine(brut: BrouillonMachine | null | undefined, manche: number): BrouillonMachine {
  const vide: BrouillonMachine = { manche, rangees: [], message: null };
  if (brut?.manche !== manche || !Array.isArray(brut.rangees)) return vide;
  const rangees: NatureCarteTri[] = [];
  for (const nature of brut.rangees) {
    if ((nature === 'machine' || nature === 'humain') && !rangees.includes(nature)) rangees.push(nature);
  }
  const erreurTri = (brut.erreurTri === 'machine' || brut.erreurTri === 'humain') && !rangees.includes(brut.erreurTri)
    ? brut.erreurTri : undefined;
  const m = brut.message;
  if (rangees.length !== 2 || MANCHES_TRI[manche]?.id !== 'CROSS_DOMAIN_CONNECTION' || !m ||
      typeof m.contrainte !== 'boolean' || typeof m.prenom !== 'boolean' || typeof m.couleur !== 'boolean') {
    return { manche, rangees, erreurTri, message: null };
  }
  const etape = m.contrainte && !m.prenom && !m.couleur &&
    (m.etape === 'proposition' || m.etape === 'document' || m.etape === 'verifie') ? m.etape : 'message';
  const variante = m.variante === 'regle' ? m.variante : undefined;
  const verdictConnu = variante === 'regle'
    ? m.verdict === 'tous' || m.verdict === 'absent'
    : m.verdict === 'identique' || m.verdict === 'droit';
  const verdict = etape === 'document' && verdictConnu ? m.verdict : undefined;
  const extrait = etape === 'verifie' && (m.extrait === 'club' || m.extrait === 'conseil') ? m.extrait : undefined;
  const essaye = etape === 'message' && m.essaye === true;
  return { manche, rangees, message: { contrainte: m.contrainte, prenom: m.prenom, couleur: m.couleur, etape, variante, verdict, extrait, essaye } };
}

interface HorsPisteState {
  /** Manches validées par dossier (permet de reprendre où on s’est arrêté). */
  manches: Partial<Record<DossierId, number>>;
  /** Date de résolution (ISO) : le tampon « Résolu » reste, même si l’enfant rejoue. */
  resolus: Partial<Record<DossierId, string>>;
  brouillons: Partial<Record<StudioWorkshopId, BrouillonStudio>>;
  brouillonPhares: BrouillonPhares | null;
  brouillonRobot: BrouillonRobot | null;
  brouillonMachine: BrouillonMachine | null;
  brouillonFabrique: BrouillonFabrique | null;
  brouillonFlatterie: BrouillonFlatterie | null;
  brouillonEstimation: BrouillonEstimation | null;
  brouillonBluff: BrouillonBluff | null;
  /** Croquis des cartes postales (traits SVG), par identifiant de carte. */
  croquis: Record<string, string[]>;

  validerManche: (id: DossierId, total: number, indexAttendu?: number, autoriserRelecture?: boolean) => void;
  sauverBrouillonMachine: (brouillon: BrouillonMachine) => void;
  sauverBrouillonFabrique: (brouillon: BrouillonFabrique) => void;
  sauverBrouillonFlatterie: (brouillon: BrouillonFlatterie) => void;
  sauverBrouillonEstimation: (brouillon: BrouillonEstimation) => void;
  sauverBrouillonBluff: (brouillon: BrouillonBluff) => void;
  recommencer: (id: DossierId) => void;
  sauverBrouillonPhares: (brouillon: BrouillonPhares) => void;
  sauverBrouillonRobot: (brouillon: BrouillonRobot) => void;
  sauverBrouillon: (id: StudioWorkshopId, brouillon: BrouillonStudio) => void;
  effacerBrouillon: (id: StudioWorkshopId) => void;
  rangerCroquis: (postcardId: string, traits: string[]) => void;
}

export const useHorsPiste = create<HorsPisteState>()(
  persist(
    (set) => ({
      manches: {},
      resolus: {},
      brouillons: {},
      brouillonPhares: null,
      brouillonRobot: null,
      brouillonMachine: null,
      brouillonFabrique: null,
      brouillonFlatterie: null,
      brouillonEstimation: null,
      brouillonBluff: null,
      croquis: {},

      validerManche: (id, total, indexAttendu, autoriserRelecture = false) =>
        set((state) => {
          const compteur = mancheValide(state.manches[id]);
          if (indexAttendu !== undefined && (
            (compteur === total && !autoriserRelecture) || mancheDepart(state.manches, id, total) !== indexAttendu
          )) return state;
          const faites = Math.min(total, (indexAttendu ?? compteur) + 1);
          const resolus =
            faites >= total && !state.resolus[id]
              ? { ...state.resolus, [id]: new Date().toISOString() }
              : state.resolus;
          return {
            manches: { ...state.manches, [id]: faites },
            resolus,
            brouillonMachine: id === 'machine' ? null : state.brouillonMachine,
            brouillonFabrique: id === 'magicien' ? null : state.brouillonFabrique,
            brouillonFlatterie: id === 'flatterie' ? null : state.brouillonFlatterie,
            brouillonEstimation: id === 'nez' ? null : state.brouillonEstimation,
            brouillonBluff: id === 'bluff' ? null : state.brouillonBluff,
            brouillonPhares: id === 'phares' ? null : state.brouillonPhares,
            brouillonRobot: id === 'robot' ? null : state.brouillonRobot,
          };
        }),

      recommencer: (id) => set((state) => ({
        manches: { ...state.manches, [id]: 0 },
        brouillonMachine: id === 'machine' ? null : state.brouillonMachine,
        brouillonFabrique: id === 'magicien' ? null : state.brouillonFabrique,
        brouillonFlatterie: id === 'flatterie' ? null : state.brouillonFlatterie,
        brouillonEstimation: id === 'nez' ? null : state.brouillonEstimation,
        brouillonBluff: id === 'bluff' ? null : state.brouillonBluff,
        brouillonPhares: id === 'phares' ? null : state.brouillonPhares,
        brouillonRobot: id === 'robot' ? null : state.brouillonRobot,
      })),

      sauverBrouillonMachine: (brouillonMachine) => set((state) =>
        mancheDepart(state.manches, 'machine', MANCHES_TRI.length) === brouillonMachine.manche ? { brouillonMachine } : state),

      sauverBrouillonFabrique: (brouillonFabrique) => set((state) =>
        mancheDepart(state.manches, 'magicien', SCENES_FABRIQUE.length) === brouillonFabrique.manche
          ? { brouillonFabrique: reprendreFabrique(brouillonFabrique, brouillonFabrique.manche) } : state),

      sauverBrouillonFlatterie: (brouillon) => set((state) => {
        const manche = mancheDepart(state.manches, 'flatterie', SCENES_FLATTERIE.length);
        const brouillonFlatterie = reprendreFlatterie(brouillon, manche);
        return brouillonFlatterie ? { brouillonFlatterie } : state;
      }),

      sauverBrouillonBluff: (brouillon) => set((state) => {
        const manche = mancheDepart(state.manches, 'bluff', GLITCHES_DOSSIER.length);
        const brouillonBluff = reprendreBluff(brouillon, manche);
        return brouillonBluff ? { brouillonBluff } : state;
      }),

      sauverBrouillonEstimation: (brouillon) => set((state) => {
        const manche = mancheDepart(state.manches, 'nez', dossierParId('nez')!.manches);
        const brouillonEstimation = reprendreEstimation(brouillon, manche, brouillon.niveau);
        return brouillonEstimation ? { brouillonEstimation } : state;
      }),

      sauverBrouillonPhares: (brouillonPhares) => set((state) =>
        mancheDepart(state.manches, 'phares', dossierParId('phares')?.manches ?? 2) === brouillonPhares.manche ? { brouillonPhares } : state),

      sauverBrouillonRobot: (brouillon) => set(state => {
        const manche = mancheDepart(state.manches, 'robot', ENQUETES_ROBOT.length);
        const brouillonRobot = reprendreRobot(brouillon, manche);
        return brouillonRobot ? { brouillonRobot } : state;
      }),

      sauverBrouillon: (id, brouillon) =>
        set((state) => ({ brouillons: { ...state.brouillons, [id]: brouillon } })),

      effacerBrouillon: (id) =>
        set((state) => {
          const { [id]: _retire, ...reste } = state.brouillons;
          void _retire;
          return { brouillons: reste };
        }),

      rangerCroquis: (postcardId, traits) =>
        set((state) => ({ croquis: { ...state.croquis, [postcardId]: traits.slice(0, 80) } })),
    }),
    {
      name: CHILD_STORAGE_KEYS.horsPiste,
      version: 1,
      storage: childJSONStorage<HorsPisteState>(),
    }
  )
);

registerChildStore(useHorsPiste);

/** Un nombre de manches faites lisible : entier, positif (une sauvegarde abîmée ou d'une autre version peut donner -3, NaN ou 2,5). */
function mancheValide(valeur: unknown): number {
  return typeof valeur === 'number' && Number.isInteger(valeur) && valeur > 0 ? valeur : 0;
}

/** Manches déjà validées pour un dossier (0 si on rejoue après le tampon, ou si le nombre enregistré n'a pas de sens). */
export function mancheDepart(
  manches: Partial<Record<DossierId, number>>,
  id: DossierId,
  total: number
): number {
  const faites = mancheValide(manches[id]);
  return faites >= total ? 0 : faites;
}
