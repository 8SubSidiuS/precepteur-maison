import type { Vec3 } from '../types';
import { AU_METERS, DE440_MU_SUN_M3_PER_S2, G0_M3_PER_KG_S2, SUN_NOMINAL_RADIUS_M } from '../physics/constants';
import { keplerArc } from '../physics/kepler';
import { add3, cross3, norm3, scale3, sub3 } from '../physics/ephemeris';
import { computeTwoBodyDiagnostics, NBodyIntegrator } from '../physics/integrator';

const SOLAR_MU = DE440_MU_SUN_M3_PER_S2;
const STEPS_PER_ORBIT = 2048;

export function createOrbitalCase(axisUa = 1, eccentricity = 0.5) {
  const axisM = axisUa * AU_METERS;
  const perihelionM = axisM * (1 - eccentricity);
  const initialSpeed = Math.sqrt(SOLAR_MU * (1 + eccentricity) / perihelionM);
  return new NBodyIntegrator([
    { id: 'sun', nameFr: 'Soleil', kind: 'individual', positionM: [0, 0, 0],
      velocityMPerS: [0, 0, 0], mu0M3PerS2: SOLAR_MU, radiusM: SUN_NOMINAL_RADIUS_M },
    { id: 'planet', nameFr: 'Planète témoin', kind: 'tracer', positionM: [perihelionM, 0, 0],
      velocityMPerS: [0, initialSpeed, 0], mu0M3PerS2: 0, radiusM: 0 },
  ]);
}

export function measureEllipse(axisUa: number, eccentricity = 0.5) {
  const sim = createOrbitalCase(axisUa, eccentricity);
  const analyticPeriodSec = 2 * Math.PI * Math.sqrt((axisUa * AU_METERS) ** 3 / SOLAR_MU);
  const stepSec = analyticPeriodSec / STEPS_PER_ORBIT;
  const positions: Vec3[] = [sim.getBodyPosition('planet')!];
  const perihelionSpeed = norm3(sim.getBodyVelocity('planet')!);
  let aphelionSpeed = 0;
  let measuredPeriodSec: number | undefined;
  for (let index = 1; index <= STEPS_PER_ORBIT + 16; index++) {
    sim.step(stepSec, 'symplectic4');
    const point = sim.getBodyPosition('planet')!;
    const previous = positions.at(-1)!;
    positions.push(point);
    if (index === STEPS_PER_ORBIT / 2) aphelionSpeed = norm3(sim.getBodyVelocity('planet')!);
    if (index > STEPS_PER_ORBIT / 2 && previous[1] < 0 && point[1] >= 0) {
      measuredPeriodSec = (index - 1 - previous[1] / (point[1] - previous[1])) * stepSec;
      break;
    }
  }
  if (measuredPeriodSec === undefined) throw new Error('Le retour au périhélie n’a pas été atteint.');
  const sectorSteps = STEPS_PER_ORBIT / 16;
  const farStart = STEPS_PER_ORBIT / 2 - sectorSteps / 2;
  const nearSector = positions.slice(0, sectorSteps + 1);
  const farSector = positions.slice(farStart, farStart + sectorSteps + 1);
  const area = (sector: Vec3[]) => sector.slice(1).reduce(
    (sum, current, index) => sum + norm3(cross3(sector[index], current)) / 2, 0,
  );
  return {
    positions, nearSector, farSector, measuredPeriodSec, perihelionSpeed, aphelionSpeed,
    nearAreaUa2: area(nearSector) / AU_METERS ** 2,
    farAreaUa2: area(farSector) / AU_METERS ** 2,
    sectorDurationSec: sectorSteps * stepSec,
  };
}

export interface OrbitalChanges {
  readonly gravity: boolean;
  readonly massScale: number;
  readonly boostMPerS: number;
  readonly addedDistanceUa?: number;
}

export const initialOrbitalChanges: OrbitalChanges = { gravity: true, massScale: 1, boostMPerS: 0 };

export function projectOrbit(changes: OrbitalChanges) {
  const sim = createOrbitalCase();
  const originalVelocity = sim.getBodyVelocity('planet')!;
  sim.setGravityScale(changes.gravity ? 1 : 0);
  sim.setBodyMassScale('sun', changes.massScale);
  const postCommandVelocity = add3(originalVelocity, [0, changes.boostMPerS, 0]);
  sim.vel.set(postCommandVelocity, sim.getBodyIndex('planet') * 3);
  if (changes.addedDistanceUa !== undefined) {
    sim.addBody({
      id: 'visitor', nameFr: 'Nouvel astre', kind: 'tracer', mu0M3PerS2: 0, radiusM: 0,
      positionM: [-changes.addedDistanceUa * AU_METERS, 0, 0],
      velocityMPerS: [0, -Math.sqrt(SOLAR_MU / AU_METERS), 0],
    });
  }
  const initialAccelerationMPerS2 = norm3(sim.getBodyAcceleration('planet')!);
  const mu = changes.gravity ? changes.massScale * SOLAR_MU : 0;
  // The additional body is passive. The exact two-body trajectory therefore
  // supplies an independent position reference for this Verlet experiment.
  const referenceArc = keplerArc({position: sim.getBodyPosition('planet')!, velocity: postCommandVelocity}, mu);
  const initial = referenceArc.initial;
  let maxSampledPositionErrorM = 0;
  const initialEnergy = initial.specificEnergyJPerKg;
  let maxRelativeEnergyDrift = 0;
  const path: Vec3[] = [];
  const visitorPath: Vec3[] = [];
  const stepsPerDay = 48;
  const stepSec = 86400 / stepsPerDay;
  const finalStep = 120 * stepsPerDay;
  for (let step = 0; step <= finalStep; step++) {
    const position = sim.getBodyPosition('planet')!;
    const velocity = sim.getBodyVelocity('planet')!;
    const energy = computeTwoBodyDiagnostics(position, velocity, mu).specificEnergyJPerKg;
    maxRelativeEnergyDrift = Math.max(maxRelativeEnergyDrift,
      Math.abs(energy - initialEnergy) / Math.max(Math.abs(initialEnergy), mu / initial.distanceM, 1));
    if (step % (stepsPerDay / 2) === 0) {
      path.push(position);
      const exact = referenceArc.at(step * stepSec);
      maxSampledPositionErrorM = Math.max(maxSampledPositionErrorM, norm3(sub3(position, exact.position)));
      const visitor = sim.getBodyPosition('visitor');
      if (visitor) visitorPath.push(visitor);
    }
    if (step < finalStep) sim.step(stepSec, 'symplectic4');
  }
  const energyTolerance = 1e-12 * mu / initial.distanceM;
  const motion = mu === 0 ? 'Rectiligne uniforme'
    : Math.abs(initialEnergy) <= energyTolerance ? 'Parabolique'
    : initialEnergy < 0 ? 'Orbite liée' : 'Trajectoire ouverte';
  return { path, visitorPath, initial, initialAccelerationMPerS2, originalVelocity, postCommandVelocity,
    maxRelativeEnergyDrift, maxSampledPositionErrorM, motion };
}

export function createImpactCase(target: 'sun' | 'earth') {
  return new NBodyIntegrator([
    { id: target, nameFr: target === 'sun' ? 'Source lumineuse' : 'Site terrestre', kind: 'individual',
      positionM: [0, 0, 0], velocityMPerS: [6, 0, 0], mu0M3PerS2: 2 * G0_M3_PER_KG_S2, radiusM: 1 },
    { id: 'impactor', nameFr: 'Impacteur', kind: 'individual', positionM: [10, 0, 0],
      velocityMPerS: [-4, 0, 0], mu0M3PerS2: G0_M3_PER_KG_S2, radiusM: 1 },
  ], 0);
}

export function measureMassivePair() {
  const distance = 1e7;
  const muA = 2e20 * G0_M3_PER_KG_S2;
  const muB = 1e20 * G0_M3_PER_KG_S2;
  const relativeSpeed = Math.sqrt((muA + muB) / distance);
  const stepSec = 2 * Math.PI * distance / relativeSpeed / STEPS_PER_ORBIT;
  const sim = new NBodyIntegrator([
    { id: 'a', nameFr: 'A', kind: 'individual', positionM: [-distance / 3, 0, 0],
      velocityMPerS: [0, -relativeSpeed / 3, 0], mu0M3PerS2: muA, radiusM: 1000 },
    { id: 'b', nameFr: 'B', kind: 'individual', positionM: [2 * distance / 3, 0, 0],
      velocityMPerS: [0, 2 * relativeSpeed / 3, 0], mu0M3PerS2: muB, radiusM: 1000 },
  ]);
  const initialA = sim.getBodyAcceleration('a')![0];
  const initialB = sim.getBodyAcceleration('b')![0];
  const a: Vec3[] = [];
  const b: Vec3[] = [];
  const before = sim.computeSystemDiagnostics();
  let maxBarycenterDriftM = 0;
  for (let index = 0; index <= STEPS_PER_ORBIT; index++) {
    if (index % 8 === 0) {
      a.push(scale3(sim.getBodyPosition('a')!, 1 / distance));
      b.push(scale3(sim.getBodyPosition('b')!, 1 / distance));
    }
    const { barycenterPosM } = sim.computeSystemDiagnostics();
    maxBarycenterDriftM = Math.max(maxBarycenterDriftM, norm3(barycenterPosM));
    if (index < STEPS_PER_ORBIT) sim.step(stepSec, 'symplectic4');
  }
  const after = sim.computeSystemDiagnostics();
  return { a, b, before, after, initialA, initialB, maxBarycenterDriftM, relativeSpeed };
}
