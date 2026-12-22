import { createAnnularAxisSite, OBSERVER_SITE_LEON } from '../physics/constants';
import { createCosmosWorld } from '../physics/world';
import type { CosmosCommand, EphemerisDataset, ObserverSite } from '../types';

export const ANNULAR_AXIS_UTC = '2026-08-12T17:46:00Z';
export const ANNULAR_AXIS_DISTANCE_M = 395_000_000;

export function annularDistanceCommand(branchId: string): CosmosCommand {
  return {
    branchId, tick: 0, sequence: 1, commandId: `${branchId}-cmd-1`,
    parameter: 'earthMoonDistanceM', value: ANNULAR_AXIS_DISTANCE_M, unit: 'm',
  };
}

/** Calcule le site avant de quitter l’observation en cours et vérifie le ciel local. */
export function locateAnnularAxis(dataset: EphemerisDataset): ObserverSite {
  const world = createCosmosWorld({ dataset, initialSite: OBSERVER_SITE_LEON, initialUtcIso: ANNULAR_AXIS_UTC });
  try {
    const branchId = 'calcul-axe-annulaire';
    world.openExperimentBranch(branchId);
    const receipt = world.dispatchCommand(annularDistanceCommand(branchId));
    const spot = world.getSnapshot().experimentBranch?.variant.shadowGeometry?.earthIntersectionSpot;
    if (receipt.accepted && spot?.hitsEarth && spot.isAnnularAtAxis) {
      const site = createAnnularAxisSite(spot.latitudeDeg, spot.longitudeDeg);
      const sky = world.setObserverSite(site).experimentBranch?.variant.solarEclipse;
      if (sky?.kind === 'annular' && sky.horizonVisibility === 'above') return site;
    }
    throw new Error('Ces éphémérides ne donnent pas d’anneau visible sur Terre pour cette variante.');
  } finally {
    world.dispose();
  }
}
