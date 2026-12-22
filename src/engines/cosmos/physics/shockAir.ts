import tables from './data/entry-air-nasa9.json';
import { entryAirDensity, entryHeatCue } from './capsuleReturn';
import { smoothStep } from './stationFlight';

// Four neutral species in chemical equilibrium. NASA Glenn TP-2002-211556,
// via Cantera 3.1 airNASA9.yaml. NASA9 h/RT and s/R at standard pressure.
const R = 8.314462618;
const molarMass = 0.79 * 0.0280134 + 0.21 * 0.0319988;
const standardPressure = 101325; // Pa, reference for this NASA9 dataset.
// https://github.com/Cantera/cantera/blob/v3.1.0/data/airNASA9.yaml
function species(rows: number[][], t: number) {
  const [a, b, c, d, e, f, g, h, s] = rows[t < 1000 ? 0 : t < 6000 ? 1 : 2];
  const log = Math.log(t),
    inv = 1 / t;
  const enthalpy =
    -a * inv * inv + b * log * inv + c + t * (d / 2 + t * (e / 3 + t * (f / 4 + (t * g) / 5))) + h * inv;
  const entropy =
    -0.5 * a * inv * inv - b * inv + c * log + t * (d + t * (e / 2 + t * (f / 3 + (t * g) / 4))) + s;
  return { enthalpy, gibbs: enthalpy - entropy };
}
function gas(t: number, rho: number) {
  const moles = rho / molarMass;
  let particles = 0,
    enthalpy = 0;
  for (const [molecule, atom, fraction] of constituents) {
    const pair = species(molecule, t),
      single = species(atom, t);
    // Kp = p_atom² / (p_pair p°). Express the atomic fraction using
    // conservation of nuclei in one unit volume; this form stays finite at low T.
    const invK = Math.exp(Math.min(700, 2 * single.gibbs - pair.gibbs));
    const dissociated = 2 / (1 + Math.sqrt(1 + ((16 * moles * fraction * R * t) / standardPressure) * invK));
    particles += fraction * (1 + dissociated);
    enthalpy += fraction * ((1 - dissociated) * pair.enthalpy + 2 * dissociated * single.enthalpy);
  }
  return { pressure: moles * particles * R * t, enthalpy: (enthalpy * R * t) / molarMass };
}
const constituents = [
  [tables.N2, tables.N, 0.79],
  [tables.O2, tables.O, 0.21],
] as const;

/** Local experiment supported between 50 and 60 km around the return's peak.
 * Standard-atmosphere stratosphere/mesosphere lapse rate in this interval. */
export function incomingAir(height: number) {
  const geopotential = (6356766 * height) / (6356766 + height);
  const temperature = 270.65 - 0.0028 * Math.max(0, geopotential - 51000);
  const density = entryAirDensity(height);
  const pressure = (density * R * temperature) / molarMass;
  let cpOverR = 0;
  for (const [rows, , fraction] of constituents) {
    const [a, b, c, d, e, f, g] = rows[0];
    cpOverR +=
      fraction *
      (a / temperature ** 2 +
        b / temperature +
        c +
        temperature * (d + temperature * (e + temperature * (f + temperature * g))));
  }
  const gamma = cpOverR / (cpOverR - 1);
  return { temperature, density, pressure, soundSpeed: Math.sqrt((gamma * pressure) / density) };
}
export function shieldAir(height: number, speed: number) {
  const before = incomingAir(height),
    mach = speed / before.soundSpeed;
  const energy = (speed * speed) / 2;
  const common = { before, speed, mach, energy, heat: entryHeatCue(height, speed) };
  // We sample across the wave, separately from the subsequent stagnation at the wall.
  if (mach <= 1)
    return {
      ...common,
      shock: false,
      compression: 1,
      temperature: before.temperature,
      pressure: before.pressure,
      downstreamSpeed: speed,
      density: before.density,
      enthalpyGain: 0,
    };
  // Near Mach 1 the compressive root nearly coincides with the no-shock
  // solution. Over this tiny temperature rise, use the upstream heat capacity.
  if (mach < 1.01) {
    const gamma = before.soundSpeed ** 2 * before.density / before.pressure;
    const excess = (mach - 1) * (mach + 1);
    const compression = (gamma + 1) * (1 + excess) / (gamma + 1 + (gamma - 1) * excess);
    const pressureRatio = 1 + 2 * gamma * excess / (gamma + 1);
    const downstreamSpeed = speed / compression;
    return { ...common, shock: true, compression, downstreamSpeed,
      temperature: before.temperature * pressureRatio / compression,
      pressure: before.pressure * pressureRatio, density: before.density * compression,
      enthalpyGain: (speed - downstreamSpeed) * (speed + downstreamSpeed) / 2 };
  }
  const h1 = gas(before.temperature, before.density).enthalpy;
  function downstream(ratio: number) {
    const density = ratio * before.density,
      pressure = before.pressure + 2 * before.density * energy * (1 - 1 / ratio);
    // Frozen, fully molecular air sets an upper bound on T at this pressure.
    let hi = (pressure * molarMass) / (density * R),
      lo = Math.min(before.temperature, hi);
    for (let i = 0; i < 30 && hi - lo > 1e-5; i++) {
      const middle = (lo + hi) / 2;
      if (gas(middle, density).pressure > pressure) hi = middle;
      else lo = middle;
    }
    const temperature = (hi + lo) / 2,
      enthalpyGain = gas(temperature, density).enthalpy - h1;
    return { temperature, pressure, density, enthalpyGain, downstreamSpeed: speed / ratio };
  }
  // On the Rayleigh line select the compressive branch of the Hugoniot.
  let lo = 1,
    hi = Math.min(24, (before.density * speed ** 2) / before.pressure);
  for (let i = 0; i < 35; i++) {
    const r = (lo + hi) / 2;
    if (downstream(r).enthalpyGain > energy * (1 - 1 / (r * r))) lo = r;
    else hi = r;
  }
  const compression = (lo + hi) / 2;
  return { ...common, shock: true, compression, ...downstream(compression) };
}
export type ShieldAir = ReturnType<typeof shieldAir>;
export const shockCameraMove = { from: 22, to: 57 } as const;
// The gas is frozen while the camera moves. Integrate the speed ramp so that
// scrubbing, pausing and changing the reading pace all sample the same flow.
export function shockFrame(frame: number) {
  const pan = Math.min(shockCameraMove.to - shockCameraMove.from, Math.max(0, frame - shockCameraMove.from));
  const elapsed = frame - pan;
  const ramp = Math.min(1, Math.max(0, (frame - 66) / 27));
  const travel = elapsed / 2 + (27 * (ramp ** 3 - 0.5 * ramp ** 4) + Math.max(0, frame - 93)) / 2;
  const zoom = smoothStep(pan / (shockCameraMove.to - shockCameraMove.from)) * (1 - smoothStep((frame - 106) / 14));
  return { zoom,
    fraction: 0.5 + 0.5 * smoothStep(ramp), elapsed, travel };
}
