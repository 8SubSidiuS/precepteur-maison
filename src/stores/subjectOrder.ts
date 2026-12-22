/**
 * L’ordre commun : Maths, Français, Histoire-Géo, SVT, Anglais, Physique-chimie, puis « Autre ». Sans React ni store.
 * La feuille « Ajouter un devoir » de l'enfant (touches 1 à 7), la saisie d'un devoir par le parent, le choix d'une matière
 * dans les leçons, le jeu des ponts, le journal et ses tableaux le lisent : quatre copies de la même liste, tenues à la main,
 * finissaient par s'écarter (une touche « 3 » qui ne désignait plus la même matière d'un écran à l'autre).
 */

import type { CoreSubjectBridgeColor, SubjectBridgeColor } from '@/ai/schemas/monoconsigne.schema';

/** Les six dossiers du jeu des ponts. */
export const CORE_SUBJECT_ORDER: readonly CoreSubjectBridgeColor[] = [
  'ROUGE_MATHS',
  'BLEU_FRANCAIS',
  'JAUNE_HISTOIRE_GEO',
  'VERT_SVT',
  'VIOLET_ANGLAIS',
  'ORANGE_PHYSIQUE_CHIMIE',
];

/** Toutes les matières d'un devoir, d'un contrôle, d'une copie, du cartable et du journal : les six, puis « Autre » en dernier (touche 7). */
export const SUBJECT_ORDER: readonly SubjectBridgeColor[] = [...CORE_SUBJECT_ORDER, 'GRIS_AUTRE'];
