import { modelDestination, modelHref } from '../modelTopics';
import type { ObservatoireEntryOrigin } from '../entryOrigin';

export const SOLAR_TOPICS = {
  marees: 'Marées',
  crepuscule: 'La Terre depuis l’espace',
  'fuseaux-horaires': 'Fuseaux horaires',
  cometes: 'Comètes',
  saisons: 'Saisons',
  orbites: 'Gravité et orbites',
} as const;

export const SOLAR_WORKSHOPS = {...SOLAR_TOPICS,crepuscule:'Le coucher du Soleil'} as const;

export type SolarLab = keyof typeof SOLAR_TOPICS;
export type SolarTopic = 'systeme-solaire' | SolarLab;

export function isSolarLab(value: string | null): value is SolarLab {
  return value !== null && Object.hasOwn(SOLAR_TOPICS, value);
}

export function solarHref(origin: ObservatoireEntryOrigin, topic: SolarTopic, guided = false) {
  return modelHref(origin, topic, guided);
}

export function resolveSolarTopic(mode: string | null, atelier: string | null, scene: string | null): {topic: SolarTopic; guided: boolean} | null {
  const { topic, guided } = modelDestination(mode, atelier, scene);
  return topic === 'systeme-solaire' || isSolarLab(topic) ? { topic, guided } : null;
}
