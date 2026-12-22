import type { Label } from '@/engines/data-lab';

export const EXPERIMENT_QUESTION = 'Choisis une longueur pour deux colis. L’un pèse un gramme, l’autre dix grammes. À ton avis, ton modèle les enverra-t-il au même quai ?';

export function experimentReading(light: Label, heavy: Label, expected: Label): string {
  return [
    `Pour un gramme, ton modèle choisit le quai ${light}.`,
    `Pour dix grammes, ton modèle choisit le quai ${heavy}.`,
    `La règle du port envoie les deux colis au quai ${expected} car leur longueur est la même.`,
  ].join(' ');
}

export const RETRAIN_QUESTION = 'Change les exemples, garde les mêmes colis à l’essai. Choisis un lot de deux exemples pour entraîner une copie de ton modèle. Les deux lots ont la même taille.';
export const RETRAIN_LOTS = 'Dans le premier lot, le colis court est léger et le colis long est lourd. Dans l’autre lot, le colis court est lourd et le colis long est léger.';

export function retrainReading(light: Label, heavy: Label): string {
  return `Dans la copie, le colis d’un gramme va au quai ${light}. Celui de dix grammes va au quai ${heavy}.`;
}

export function retrainScoreReading(correct: number): string {
  const count = correct === 2 ? 'deux colis' : correct === 1 ? 'un colis' : 'zéro colis';
  return `La copie suit la règle du port pour ${count} sur deux dans cet essai.`;
}
