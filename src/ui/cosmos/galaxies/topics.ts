import type { ObservatoireEntryOrigin } from '../entryOrigin';
import { modelDestination, modelHref } from '../modelTopics';

export const GALAXY_TOPICS = { 'matiere-noire': 'Matière noire', m31: 'Voie lactée et Andromède' } as const;
export const M31_GUIDED_DRAFTS = {
  practice: 'cosmos/galaxies/v1/m31/guided',
  comparison: 'cosmos/galaxies/v1/m31/exercise',
} as const;
export type GalaxyLab = keyof typeof GALAXY_TOPICS;
export type GalaxyTopic = 'galaxies' | GalaxyLab;

function isGalaxyTopic(topic: string | null): topic is GalaxyTopic {
  return topic === 'galaxies' || (topic !== null && Object.hasOwn(GALAXY_TOPICS, topic));
}

export function galaxyHref(origin: ObservatoireEntryOrigin, topic: GalaxyTopic, guided = false) {
  return modelHref(origin, topic, guided);
}

export function resolveGalaxyTopic(mode: string | null, atelier: string | null, scene: string | null) {
  const { topic, guided } = modelDestination(mode, atelier, scene);
  return isGalaxyTopic(topic) ? { topic, guided } : null;
}
