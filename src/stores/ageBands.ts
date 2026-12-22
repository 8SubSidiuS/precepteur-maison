/**
 * Les bornes de l'âge et les paliers d'interface : UNE seule définition, sans React ni store.
 * Elle est lue par le profil (`useProfileStore`), par la rencontre (curseur d'âge), par les réglages parents et par le
 * script du <head> (`src/app/bootTheme.ts`, qui doit appliquer le même palier avant le premier rendu). Quatre copies
 * des mêmes nombres (5-16 d'un côté, 5-18 de l'autre ; 10, 8 et 12 écrits en dur dans le script) finissaient par diverger.
 */

import type { AgeBand } from './useProfileStore';

/** Le plus jeune âge accepté (début du palier « Explorateur », qui s'affiche « 5-8 ans »). */
export const AGE_MIN = 5;
/** Le plus âgé (un lycéen de Terminale). */
export const AGE_MAX = 18;

/** Âge de départ d'un nouveau profil, avant l'étape du parent (milieu du palier Aventurier). */
export const DEFAULT_PROFILE_AGE = 10;

/** Dernier âge de chaque palier : jusqu'à 8 ans = Explorateur, jusqu'à 12 ans = Aventurier, au-delà = Pilote. */
export const EXPLORATEUR_MAX_AGE = 8;
export const AVENTURIER_MAX_AGE = 12;

export function ageToBand(age: number): AgeBand {
  if (age <= EXPLORATEUR_MAX_AGE) return 'explorateur';
  if (age <= AVENTURIER_MAX_AGE) return 'aventurier';
  return 'pilote';
}

/** L'âge ramené dans les bornes, arrondi à l'entier. */
export function clampAge(age: number): number {
  return Math.min(AGE_MAX, Math.max(AGE_MIN, Math.round(age)));
}
