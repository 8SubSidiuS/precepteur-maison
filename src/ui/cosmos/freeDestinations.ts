import type { CosmosSceneId } from '@/engines/cosmos/types';
import { GALAXY_TOPICS } from './galaxies/topics';
import { earthQuestions } from './modelTopics';
import { SOLAR_TOPICS } from './solar/topics';

export const lunarScenes = {
  'lunation-2026-05': 'Phases de la Lune en mai et juin 2026',
  'eclipse-solaire-2026-08-12': 'Éclipse de Soleil du 12 août 2026',
  'eclipse-lunaire-2025-03-14': 'Éclipse de Lune du 14 mars 2025',
} satisfies Record<CosmosSceneId, string>;

export const freeDestinations = {
  'ciel-local': 'Mon ciel maintenant', ...earthQuestions, ...lunarScenes, ...SOLAR_TOPICS, ...GALAXY_TOPICS,
  'vol-planetaire': 'Voyage dans le cosmos', 'systeme-solaire': 'Galerie et carte des planètes', galaxies: 'Atlas des galaxies',
};

export function isFreeDestination(place: unknown): place is keyof typeof freeDestinations {
  return typeof place === 'string' && Object.hasOwn(freeDestinations, place);
}
