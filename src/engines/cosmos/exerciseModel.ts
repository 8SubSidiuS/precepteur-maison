import type { ObservatoryRecipe } from './exerciseRecipe';
import { ballDrop } from './physics/ballDrop';
import { M31_FUSION, M31_PASSAGE, m31PositionsAt, m31SeparationKpc } from './galaxies/m31';
import type { ObserverSite } from './types';

export const referenceCourt: ObserverSite = {
  id: 'equator-exercise', nameFr: 'À l’équateur', latitudeDeg: 0, longitudeDeg: 0, altitudeMeters: 0, timeZone: 'UTC',
};
export function exerciseFlight(recipe: Extract<ObservatoryRecipe, { scene: 'ballon' }>) {
  return ballDrop(recipe.world, referenceCourt, recipe.height_cm / 100, 'vacuum');
}
const seconds = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const displayDropSeconds = (time: number) => seconds.format(time);

export function exerciseOrbit(recipe: Extract<ObservatoryRecipe, { scene: 'andromede' }>) {
  return recipe.trial === 1 ? M31_FUSION : M31_PASSAGE;
}
export function mainCentreSeparation(recipe: Extract<ObservatoryRecipe, { scene: 'andromede' }>, time: number) {
  return m31SeparationKpc(m31PositionsAt(exerciseOrbit(recipe), time));
}
export function exerciseReading(recipe: ObservatoryRecipe) {
  if (recipe.scene === 'ballon') return { value: displayDropSeconds(exerciseFlight(recipe).impactS), unit: 's' };
  const merged = mainCentreSeparation(recipe, recipe.billions_of_years) === null;
  return { value: merged ? '1' : '2', unit: '' };
}
