/** Niveaux de densité d’un énoncé (fonction pure, testée). */

export type DensityLevel = 'vide' | 'lisible' | 'charge' | 'dense';

/** Traduit l’indice de charge du document (0 à 1) en trois niveaux compréhensibles. */
export function densityLevel(score: number, wordCount: number): DensityLevel {
  if (wordCount === 0) return 'vide';
  if (score >= 0.7) return 'dense';
  if (score >= 0.45) return 'charge';
  return 'lisible';
}
