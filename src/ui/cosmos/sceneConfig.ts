/**
 * Configuration canonique des scènes astronomiques et résolution stricte des paramètres URL
 * (`?atelier=...`, `?scene=...`) de l'Observatoire cosmique.
 */

import { LUNAR_ECLIPSE_2025_BEFORE_PENUMBRA, SOLAR_ECLIPSE_2026_BEFORE_LEON } from '@/engines/cosmos/labs/scenarios';
import type { CosmosDatasetId, CosmosSceneId } from '@/engines/cosmos/types';

export interface CosmosSceneConfig {
  readonly id: CosmosSceneId;
  readonly datasetId: CosmosDatasetId;
  readonly datasetUrl: string;
  readonly labelFr: string;
  readonly defaultSiteId: string;
  readonly defaultUtcIso: string;
}

export const COSMOS_SCENES: Readonly<Record<CosmosSceneId, CosmosSceneConfig>> = Object.freeze({
  'lunation-2026-05': Object.freeze({
    id: 'lunation-2026-05',
    datasetId: 'lunation-2026-05-de441',
    datasetUrl: '/cosmos/ephemeris/lunation-2026-05-de441.v1.json',
    labelFr: 'Phases de la Lune (mai–juin 2026)',
    defaultSiteId: 'paris',
    defaultUtcIso: '2026-05-23T19:00:00Z',
  }),
  'eclipse-solaire-2026-08-12': Object.freeze({
    id: 'eclipse-solaire-2026-08-12',
    datasetId: 'eclipse-solar-2026-08-12-de441',
    datasetUrl: '/cosmos/ephemeris/eclipse-solar-2026-08-12-de441.v1.json',
    labelFr: 'Éclipse de Soleil (12 août 2026)',
    defaultSiteId: 'leon',
    defaultUtcIso: SOLAR_ECLIPSE_2026_BEFORE_LEON,
  }),
  'eclipse-lunaire-2025-03-14': Object.freeze({
    id: 'eclipse-lunaire-2025-03-14',
    datasetId: 'eclipse-lunar-2025-03-14-de441',
    datasetUrl: '/cosmos/ephemeris/eclipse-lunar-2025-03-14-de441.v1.json',
    labelFr: 'Éclipse de Lune (14 mars 2025)',
    defaultSiteId: 'montreal',
    defaultUtcIso: LUNAR_ECLIPSE_2025_BEFORE_PENUMBRA,
  }),
});

export function getSceneConfig(sceneId: CosmosSceneId): CosmosSceneConfig {
  return COSMOS_SCENES[sceneId];
}

export function datasetIdToSceneId(datasetId: string | undefined): CosmosSceneId {
  if (datasetId === 'eclipse-solar-2026-08-12-de441') return 'eclipse-solaire-2026-08-12';
  if (datasetId === 'eclipse-lunar-2025-03-14-de441') return 'eclipse-lunaire-2025-03-14';
  return 'lunation-2026-05';
}

export function resolveSceneIdParam(raw: string | null | undefined): CosmosSceneId | undefined {
  if (
    raw === 'lunation-2026-05' ||
    raw === 'eclipse-solaire-2026-08-12' ||
    raw === 'eclipse-lunaire-2025-03-14'
  ) {
    return raw;
  }
  return undefined;
}

export function resolveAtelierParam(raw: string | null | undefined): string | undefined {
  if (raw === 'phases-lune' || raw === 'lab-1-phases-lune') return 'lab-1-phases-lune';
  if (raw === 'eclipses' || raw === 'lab-2-eclipses') return 'lab-2-eclipses';
  return undefined;
}

export function atelierSlugForLabId(labId: string): 'phases-lune' | 'eclipses' {
  return labId === 'lab-2-eclipses' ? 'eclipses' : 'phases-lune';
}
