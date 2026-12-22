import { AU_METERS, DE440_MU_SUN_M3_PER_S2 as mu, SUN_NOMINAL_RADIUS_M } from '../physics/constants';
import { norm3, scale3 } from '../physics/ephemeris';
import { keplerArc } from '../physics/kepler';
import { createOrbitalCase } from './orbits';

export const launchRatios = { slow: 0.75, circular: 1, escape: 1.5 } as const;
export type Launch = keyof typeof launchRatios;
export const flightYear = 2 * Math.PI * Math.sqrt(AU_METERS ** 3 / mu);

export function createOrbitFlight(launch: Launch) {
  const model = createOrbitalCase(1, 0);
  const position = model.getBodyPosition('planet')!;
  const velocity = scale3(model.getBodyVelocity('planet')!, launchRatios[launch]);
  const arc = keplerArc({ position, velocity }, mu);
  // Equal time marks expose Kepler's second law. A bounded path is drawn once.
  const end = Math.min(arc.initial.orbitalPeriodSec ?? flightYear, flightYear);
  const path = Array.from({ length: 241 }, (_, i) => arc.at((end * i) / 240).position);
  return { ...arc, path, end, speed: norm3(velocity), closestTime: launch === 'slow' ? end / 2 : null };
}

export function sunlightAtDistance(distanceM: number) {
  return {
    angularDiameter: 2 * Math.asin(SUN_NOMINAL_RADIUS_M / distanceM),
    relativeFlux: (AU_METERS / distanceM) ** 2,
  };
}
