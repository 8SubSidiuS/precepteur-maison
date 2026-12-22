import type { EphemerisBodyTable, Vec3 } from '../types';
import {
  AU_METERS, DE440_MU_SUN_M3_PER_S2, SECONDS_PER_DAY, SOLAR_CONSTANT_1AU_WM2,
  SUN_NOMINAL_RADIUS_M,
} from '../physics/constants';
import { add3, cross3, dot3, norm3, normalize3, scale3, sub3 } from '../physics/ephemeris';
import { interpolateHermiteWindow } from '../physics/hermite';
import halley from './fixtures/halley-1986-horizons.v1.json';

export const HALLEY_DATA = halley;
export const HALLEY_PERIHELION_JD_TDB = 2446470.958;
export const HALLEY_RADIUS_M = 5_500;
export const COMET_MODEL_VERSION = 'comet-dust-plasma/1.1';

export type State3 = { posM: Vec3; velMPerS: Vec3 };
export type StateAt = (jdTdb: number) => State3;

/** Uniform geometric Horizons vectors in heliocentric ecliptic J2000, km and km/s. */
export function historicalStateAt(bodyId: string, naifId: number, rows: number[][]): StateAt {
  const originJd = rows[0][0];
  const cadenceSec = (rows[1][0] - originJd) * SECONDS_PER_DAY;
  const table: EphemerisBodyTable = {
    bodyId, naifId, cadenceSec,
    samples: rows.map(([jd, x, y, z, vx, vy, vz]) => ({
      tdbSec: (jd - originJd) * SECONDS_PER_DAY,
      posM: [x * 1000, y * 1000, z * 1000],
      velMPerS: [vx * 1000, vy * 1000, vz * 1000],
    })),
  };
  return jdTdb => {
    const tdbSec = (jdTdb - originJd) * SECONDS_PER_DAY;
    const last = table.samples.length - 1;
    if (!Number.isFinite(tdbSec) || tdbSec < 0 || tdbSec > table.samples[last].tdbSec)
      throw new RangeError('Date hors de la fenêtre de calcul Horizons pour ' + bodyId + '.');
    return interpolateHermiteWindow(table, Math.min(last - 1, Math.floor(tdbSec / cadenceSec)), tdbSec);
  };
}
export const halleyState = historicalStateAt('halley', 1_000_036, halley.rows);

export const COMET_CONTROLS = {
  days: { min: -230, max: 240, step: 1, default: -70, label: 'Jours avant ou après le passage près du Soleil' },
  light: { min: 0, max: 2, step: 0.05, default: 1, label: 'Lumière du Soleil' },
  windKmS: { min: 0, max: 800, step: 50, default: 400, label: 'Vent solaire' },
  gravity: { min: 0, max: 2, step: 0.05, default: 1, label: 'Gravité' },
  solarMass: { min: 0.1, max: 2, step: 0.05, default: 1, label: 'Masse du Soleil' },
  grainUm: { min: 1.15, max: 57.4, step: 0.01, default: 5.74, label: 'Taille du grain (rayon)' },
} as const;

export function halleyDayParam(value: string | null) {
  if (!value || !/^-?\d{1,3}$/.test(value)) return 0;
  const day = Number(value);
  return day >= COMET_CONTROLS.days.min && day <= COMET_CONTROLS.days.max ? day : 0;
}

type Control = keyof typeof COMET_CONTROLS;
export type CometDraft = Record<Control, number>;
type DustForces = Pick<CometDraft, 'gravity' | 'solarMass' | 'light'>;
export const COMET_INITIAL: CometDraft = {
  days: COMET_CONTROLS.days.default,
  light: COMET_CONTROLS.light.default,
  windKmS: COMET_CONTROLS.windKmS.default,
  gravity: COMET_CONTROLS.gravity.default,
  solarMass: COMET_CONTROLS.solarMass.default,
  grainUm: COMET_CONTROLS.grainUm.default,
};
export const COMET_EXERCISE: CometDraft = { ...COMET_INITIAL, days: 90, grainUm: 1.15 };

export function isCometDraft(value: unknown): value is CometDraft {
  if (!value || typeof value !== 'object') return false;
  return (Object.keys(COMET_CONTROLS) as Control[]).every((key) => {
    const n = (value as Partial<CometDraft>)[key];
    const { min, max } = COMET_CONTROLS[key];
    return typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max;
  });
}

// Grain sphérique de densité 1 000 kg/m³ et efficacité de pression Qpr = 1.
export function radiationBeta(grainUm: number): number {
  return 0.574 / grainUm;
}

export function solarHeating(distanceM: number, light: number) {
  const flux = light * SOLAR_CONSTANT_1AU_WM2 * (AU_METERS / distanceM) ** 2;
  const temperature = ((1 - 0.04) * flux / (4 * 0.95 * 5.670374419e-8)) ** 0.25;
  // Indice relatif d'activité d'une glace d'eau fictive. Relation pédagogique monotone
  // de 0 à 450 K, sans ajustement sur des mesures de Halley ni seuil à une distance donnée.
  const activity = temperature === 0 ? 0 : Math.exp(-4000 * (1 / temperature - 1 / 450));
  return { flux, temperature, activity };
}

export function dustAcceleration(relativeToSunM: Vec3, beta: number, settings: DustForces): Vec3 | null {
  const r = norm3(relativeToSunM);
  if (r <= SUN_NOMINAL_RADIUS_M) return null;
  const signedGM = DE440_MU_SUN_M3_PER_S2 * (beta * settings.light - settings.gravity * settings.solarMass);
  return scale3(relativeToSunM, signedGM / r ** 3);
}

function crossingSphere(start: Vec3, end: Vec3, radiusM: number): boolean {
  const chord = sub3(end, start);
  const denom = dot3(chord, chord);
  const t = denom === 0 ? 0 : Math.max(0, Math.min(1, -dot3(start, chord) / denom));
  return norm3(add3(start, scale3(chord, t))) <= radiusM;
}

export function dustStep(state: State3, dtSec: number, sunBefore: Vec3, sunAfter: Vec3, nucleusBefore: Vec3, nucleusAfter: Vec3, beta: number, settings: DustForces): State3 | null {
  const rel = sub3(state.posM, sunBefore);
  const a0 = dustAcceleration(rel, beta, settings);
  if (!a0) return null;
  const posM = add3(state.posM, add3(scale3(state.velMPerS, dtSec), scale3(a0, dtSec ** 2 / 2)));
  const relEnd = sub3(posM, sunAfter);
  if (crossingSphere(rel, relEnd, SUN_NOMINAL_RADIUS_M)
    || crossingSphere(sub3(state.posM, nucleusBefore), sub3(posM, nucleusAfter), HALLEY_RADIUS_M)) return null;
  const a1 = dustAcceleration(relEnd, beta, settings);
  return a1 ? { posM, velMPerS: add3(state.velMPerS, scale3(add3(a0, a1), dtSec / 2)) } : null;
}

const INJECTION_RADIUS_M = 400_000;
const MAX_STEP_SEC = 2 * 3600;
export const DUST_SEED = 5273;

export function injectDust(nucleus: State3, seed: number): State3 {
  const radial = normalize3(nucleus.posM);
  const tangent = normalize3(cross3(cross3(radial, nucleus.velMPerS), radial));
  const sample = (Math.imul(seed >>> 0, 1664525) + 1013904223) >>> 0;
  const angle = ((sample / 2 ** 32) - 0.5) * Math.PI / 3;
  const direction = add3(scale3(radial, -Math.cos(angle)), scale3(tangent, Math.sin(angle)));
  const speedMPerS = 120 + 80 * (((Math.imul(sample, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  return {
    posM: add3(nucleus.posM, scale3(direction, INJECTION_RADIUS_M)),
    velMPerS: add3(nucleus.velMPerS, scale3(direction, speedMPerS)),
  };
}

const SUN: Vec3 = [0, 0, 0];

export function dustAt(emissionJd: number, observationJd: number, beta: number, settings: DustForces, seed = DUST_SEED, stateAt: StateAt = halleyState): State3 | null {
  const durationSec = (observationJd - emissionJd) * SECONDS_PER_DAY;
  if (durationSec < 0) throw new RangeError('Le grain n’a pas encore été émis.');
  const count = Math.ceil(durationSec / MAX_STEP_SEC);
  const dtSec = count ? durationSec / count : 0;
  let nucleus = stateAt(emissionJd);
  let state: State3 | null = injectDust(nucleus, seed);
  for (let i = 0; i < count && state; i++) {
    const nextNucleus = stateAt(emissionJd + (i + 1) * dtSec / SECONDS_PER_DAY);
    state = dustStep(state, dtSec, SUN, SUN, nucleus.posM, nextNucleus.posM, beta, settings);
    nucleus = nextNucleus;
  }
  return state;
}

/** Grains released on successive days, all observed together at the chosen instant. */
export function cometDustSamples(jd: number, sizesUm: readonly number[], forces: DustForces) {
  const states = new Map<number, State3>();
  function stateAt(time: number) {
    let state = states.get(time);
    if (!state) { state = halleyState(time); states.set(time, state); }
    return state;
  }
  const nucleus = stateAt(jd);
  return sizesUm.map(size => {
    const grains: { offsetM: Vec3; age: number; activity: number }[] = [];
    if (forces.light === 0) return grains;
    for (let age = 1; age <= 20; age++) {
      const emission = jd - age;
      const activity = solarHeating(norm3(stateAt(emission).posM), forces.light).activity;
      // A grain keeps its launch conditions as it ages from one frame to the next.
      const releaseDay = Math.round(emission - HALLEY_PERIHELION_JD_TDB);
      const grain = dustAt(emission, jd, radiationBeta(size), forces, DUST_SEED + releaseDay * 307, stateAt);
      if (grain && activity > 0) grains.push({ offsetM: sub3(grain.posM, nucleus.posM), age, activity });
    }
    return grains;
  });
}

export function ionTail(nucleus: State3, windMPerS: number, activity: number): Vec3 {
  // Proxy de la longueur parcourue en six heures par le vent local.
  return scale3(normalize3(nucleus.posM), activity > 0 ? 6 * 3600 * windMPerS : 0);
}
