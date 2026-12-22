/**
 * Données propres à l’interface du Détective : liste des dossiers et petites scènes de jeu.
 * Les contenus d’enquête (bluffs, ordres de grandeur, robots, phares…) restent dans les moteurs
 * `src/engines/critical-ai/*`.
 */

import type { AgeBand } from '@/stores/useProfileStore';
import type { DossierId } from './progression';

/* -------------------------------------------------------------------------- */
/* Dossiers du détective                                                      */
/* -------------------------------------------------------------------------- */

export interface DossierMeta {
  id: DossierId;
  titre: string;
  accroche: { explorateur: string; aventurier: string; pilote: string };
  /** Nombre de manches à jouer pour que le tampon « Résolu » soit posé. */
  manches: number;
  /** Teinte douce de la carte (jetons de couleur uniquement). */
  teinte: 'cap' | 'kelp' | 'wax' | 'lilac' | 'sea' | 'buoy';
  /** Proposé dans le catalogue du style Ludique. */
  explorateur: boolean;
}

export const DOSSIERS: DossierMeta[] = [
  {
    id: 'bluff',
    titre: 'Chasse au bluff',
    accroche: {
      explorateur: 'Dans le texte, une chose est fausse : c’est un bluff. Trouve-la !',
      aventurier: 'Trouve la fausse information cachée dans le texte.',
      pilote: 'Repère le bluff glissé dans un texte crédible.',
    },
    manches: 3,
    teinte: 'lilac',
    explorateur: true,
  },
  {
    id: 'nez',
    titre: 'À vue de nez',
    accroche: {
      explorateur: 'Devine une mesure, puis vérifie avec une chose que tu connais.',
      aventurier: 'Estime, compare à un repère, puis vérifie.',
      pilote: 'Estime un ordre de grandeur, puis compare-le à un repère.',
    },
    manches: 3,
    teinte: 'cap',
    explorateur: true,
  },
  {
    id: 'robot',
    titre: 'Le robot qui dit toujours oui',
    accroche: {
      explorateur: 'Ce robot est toujours d’accord avec toi. Comment savoir si c’est vrai ?',
      aventurier: 'Ce robot est toujours d’accord avec toi. Choisis un test et décide ce que les indices montrent.',
      pilote: 'Mets l’avis d’un robot flatteur à l’épreuve et tire ta propre conclusion.',
    },
    manches: 2,
    teinte: 'wax',
    explorateur: true,
  },
  {
    id: 'phares',
    titre: 'Les 3 phares',
    accroche: {
      explorateur: 'Une vidéo, une voix… Qui a envoyé le premier message ?',
      aventurier: 'Une vidéo ou un message vocal circule. Retrouve son origine avant de le partager.',
      pilote: 'Remonte à l’origine d’une vidéo ou d’un enregistrement avant de tirer une conclusion.',
    },
    manches: 2,
    teinte: 'sea',
    explorateur: true,
  },
  {
    id: 'magicien',
    titre: 'La fabrique du magicien',
    accroche: {
      explorateur: 'Change l’apparence d’un message et cherche d’où il vient.',
      aventurier: 'Compare deux présentations du même message, puis cherche une source pour le vérifier.',
      pilote: 'Change la présentation d’un message et vérifie son affirmation à l’aide d’une source.',
    },
    manches: 2,
    teinte: 'lilac',
    explorateur: false,
  },
  {
    id: 'flatterie',
    titre: 'Zéro flatterie',
    accroche: {
      explorateur: 'Un document peut te faire changer d’avis.',
      aventurier: 'Le robot te contredit. Retourne au document et décide avec une preuve.',
      pilote: 'Mets ton avis à l’épreuve d’un contre-argument, puis justifie ton verdict avec le document.',
    },
    manches: 2,
    teinte: 'kelp',
    explorateur: false,
  },
  {
    id: 'capot',
    titre: 'Sous le capot de l’IA',
    accroche: {
      explorateur: 'Ouvre le capot et regarde.',
      aventurier: 'Ce que l’IA peut proposer et comment vérifier.',
      pilote: 'Comprendre les possibilités de l’IA, ses limites et les vérifications nécessaires.',
    },
    manches: 3,
    teinte: 'cap',
    explorateur: false,
  },
  {
    id: 'machine',
    titre: 'L’outil ou moi ?',
    accroche: {
      explorateur: 'Choisis une aide et une vérification.',
      aventurier: 'Range chaque carte : ce qu’un outil peut faire, et ce que tu vérifies toi-même.',
      pilote: 'Choisis quoi apprendre, quoi confier à un outil et quelles preuves demander.',
    },
    manches: 3,
    teinte: 'wax',
    explorateur: false,
  },
];

export function dossierParId(id: string): DossierMeta | undefined {
  return DOSSIERS.find((d) => d.id === id);
}

/** Dossiers proposés à un palier d’âge (sélection pour le style Ludique, catalogue complet ensuite). */
export function dossiersPourAge(band: AgeBand): DossierMeta[] {
  return band === 'explorateur' ? DOSSIERS.filter((d) => d.explorateur) : DOSSIERS;
}

/** Dossier suivant non résolu (pour le bouton « Dossier suivant »). */
export function dossierSuivant(
  courant: DossierId,
  band: AgeBand,
  resolus: Partial<Record<DossierId, string>>
): DossierMeta | undefined {
  const liste = dossiersPourAge(band);
  const index = liste.findIndex((d) => d.id === courant);
  const apres = [...liste.slice(index + 1), ...liste.slice(0, Math.max(0, index))];
  return apres.find((d) => !resolus[d.id]);
}

/* -------------------------------------------------------------------------- */
/* Dossier « Machine ou humain ? » : cartes courtes à trier                   */
/* -------------------------------------------------------------------------- */

export interface MancheTri {
  id: 'PROBLEM_FRAMING' | 'REAL_WORLD_MAGNITUDE_SENSE' | 'CROSS_DOMAIN_CONNECTION';
  contexte: string;
  machine: string;
  humain: string;
}

export const MANCHES_TRI: MancheTri[] = [
  {
    id: 'PROBLEM_FRAMING',
    contexte: 'Tu apprends à comprendre un problème. Que peux-tu confier à un outil ? Que dois-tu vérifier toi-même ?',
    machine: 'Mettre en page le texte que tu as choisi',
    humain: 'Relire la question et repérer ce qui manque',
  },
  {
    id: 'REAL_WORLD_MAGNITUDE_SENSE',
    contexte: 'Tu apprends à estimer une distance. Tu as une calculatrice. Que peut-elle faire ? Que dois-tu vérifier toi-même ?',
    machine: 'Effectuer l’opération demandée à la calculatrice',
    humain: 'Vérifier l’unité et comparer avec une mesure que tu connais',
  },
  {
    id: 'CROSS_DOMAIN_CONNECTION',
    contexte: 'Tu prépares une présentation. Tu cherches une comparaison. Que peux-tu demander à un outil ? Que dois-tu vérifier toi-même ?',
    machine: 'Proposer des idées de comparaison',
    humain: 'Vérifier dans ton cours si la comparaison convient',
  },
];

/* -------------------------------------------------------------------------- */
/* Faux fabriqués : décor de chaque recette                                   */
/* -------------------------------------------------------------------------- */

export interface DecorFaux {
  scene: 'vague' | 'tablette';
  bandeau: string;
}

export const DECOR_FAUX: Record<string, DecorFaux> = {
  'deepfake-vague-ferry-40m': { scene: 'vague', bandeau: 'URGENT' },
  'deepfake-parchemin-ulysse': { scene: 'tablette', bandeau: 'EXCLUSIF' },
};

export function decorFaux(id: string): DecorFaux {
  return DECOR_FAUX[id] ?? { scene: 'vague', bandeau: 'URGENT' };
}
