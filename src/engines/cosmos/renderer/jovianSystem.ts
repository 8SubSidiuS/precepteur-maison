import { AstroTime, JupiterMoons, type StateVector } from 'astronomy-engine';
import { AU_METERS } from '../physics/constants';
import { add3, cross3, dot3, norm3, normalize3, scale3 } from '../physics/ephemeris';
import { getPlanetariumState, planetariumDays, planetariumEpochAtUtcDay } from '../labs/planetarium';
import { equatorialToFlight, type FlightCamera } from './planetFlight';
import type { Vec3 } from '../types';

import { galilean, moonIds, siteAxes, type MoonId } from '../physics/galilean';

import grid from './jovian-horizons.json';

const corrections = new Map<MoonId, DataView>();
function correctedOffset(id: MoonId, instant: AstroTime, state: StateVector): Vec3 {
  let table = corrections.get(id);
  if (!table) {
    const bytes = Uint8Array.from(atob(grid.corrections[id]), (ch) => ch.charCodeAt(0));
    table = new DataView(bytes.buffer);
    corrections.set(id, table);
  }
  const phase = (instant.tt - grid.firstTtDay) / grid.stepDays,
    index = Math.floor(phase),
    f = phase - index;
  if (index < 1 || index + 2 >= grid.count)
    throw new RangeError('Époque hors de la grille des lunes de Jupiter');
  const xyz: [number, number, number] = [state.x, state.y, state.z];
  for (let axis = 0; axis < 3; axis++) {
    const at = (i: number) => table.getInt16((i * 3 + axis) * 2, true);
    const a = at(index - 1),
      b = at(index),
      c = at(index + 1),
      d = at(index + 2);
    // Cardinal cubic on smooth L1 position residuals, in units of 100 metres.
    const value = b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
    xyz[axis] += (value * grid.kmPerUnit * 1000) / AU_METERS;
  }
  return equatorialToFlight(xyz);
}

// IAU body-fixed axes from NAIF generic planetary constants kernel pck00011,
// BODY5_NUT_PREC_ANGLES and BODY501 through BODY504. Rates are per Julian century
// for pole and nutation terms and per TDB day for the prime meridian.
const argumentsJ = [
  [73.32, 91472.9],
  [24.62, 45137.2],
  [283.9, 4850.7],
  [355.8, 1191.3],
  [119.9, 262.1],
  [229.8, 64.3],
  [352.25, 2382.6],
  [113.35, 6070.0],
];
const rotations = {
  io: [
    268.05,
    64.5,
    200.39,
    203.4889538,
    [
      [2, 0.094, 0.04, -0.085],
      [3, 0.024, 0.011, -0.022],
    ],
  ],
  europa: [
    268.08,
    64.51,
    36.022,
    101.3747235,
    [
      [3, 1.086, 0.468, -0.98],
      [4, 0.06, 0.026, -0.054],
      [5, 0.015, 0.007, -0.014],
      [6, 0.009, 0.002, -0.008],
    ],
  ],
  ganymede: [
    268.2,
    64.57,
    44.064,
    50.3176081,
    [
      [3, -0.037, -0.016, 0.033],
      [4, 0.431, 0.186, -0.389],
      [5, 0.091, 0.039, -0.082],
    ],
  ],
  callisto: [
    268.72,
    64.83,
    259.51,
    21.5710715,
    [
      [4, -0.068, -0.029, 0.061],
      [5, 0.59, 0.254, -0.533],
      [7, 0.01, -0.004, -0.009],
    ],
  ],
} as const;
function moonAxes(id: MoonId, days: number) {
  const [ra, dec, phase, rate, terms] = rotations[id],
    centuries = days / 36525,
    rad = Math.PI / 180;
  let a = ra - 0.009 * centuries,
    d = dec + 0.003 * centuries,
    w = (phase + days * rate) % 360;
  for (const [i, ak, dk, wk] of terms) {
    const [angle, speed] = argumentsJ[i],
      phase = (angle + speed * centuries) * rad;
    a += ak * Math.sin(phase);
    d += dk * Math.cos(phase);
    w += wk * Math.sin(phase);
  }
  a *= rad;
  d *= rad;
  w *= rad;
  const north = equatorialToFlight([Math.cos(a) * Math.cos(d), Math.sin(a) * Math.cos(d), Math.sin(d)]);
  const node = equatorialToFlight([-Math.sin(a), Math.cos(a), 0]);
  const zero = add3(scale3(node, Math.cos(w)), scale3(cross3(north, node), Math.sin(w)));
  return { north, zero, east: cross3(north, zero) };
}

export function moonStates(day: number) {
  const epoch = AstroTime.FromTerrestrialTime(planetariumEpochAtUtcDay(day) / 86400);
  const states = JupiterMoons(epoch);
  return moonIds.map((id) => {
    const s = states[id];
    const offset = correctedOffset(id, epoch, s);
    return { id, offset, ...moonAxes(id, epoch.tt), radius: (galilean[id].radiusKm * 1000) / AU_METERS };
  });
}
export type JovianMoon = ReturnType<typeof moonStates>[number];

export function moonFrame(moon: Pick<JovianMoon, 'north' | 'east' | 'zero'>, toEye: Vec3, camera: FlightCamera) {
  const local = (v: Vec3): Vec3 => [dot3(v, moon.zero), dot3(v, moon.east), dot3(v, moon.north)];
  const front = normalize3(toEye),
    skyRight = normalize3(cross3(camera.up, front)),
    skyUp = cross3(front, skyRight);
  return {
    local,
    right: local(skyRight),
    up: local(skyUp),
    front: local(front),
    north: moon.north,
    skyRight,
    skyUp,
  };
}

// Sample the orbital arc over one revolution around the moving centre of Jupiter.
export function moonTracks(day: number) {
  const start = Math.floor(day);
  return moonIds.map((id) => {
    const epoch = planetariumEpochAtUtcDay(start) / 86400;
    return Array.from({ length: 97 }, (_, i) => {
      const time = AstroTime.FromTerrestrialTime(epoch + (i / 96 - 0.5) * galilean[id].period);
      return correctedOffset(id, time, JupiterMoons(time)[id]);
    });
  });
}

export function jovianView(
  id: MoonId | 'system' | 'shadow',
  moons: JovianMoon[],
  position: Vec3,
  radius: number,
  site = false,
) {
  const sun = normalize3(scale3(position, -1));
  const moon = moons.find((m) => m.id === id);
  if (moon && site) {
    const [x, y, z] = siteAxes(moon.id).center;
    const front = add3(scale3(moon.zero, x), add3(scale3(moon.east, y), scale3(moon.north, z)));
    return {
      center: add3(position, moon.offset),
      distance: moon.radius * (1 + Math.max(0.12, 4 * siteAxes(moon.id).angularRadius)),
      yaw: Math.atan2(front[1], front[0]),
      pitch: Math.asin(front[2]),
    };
  }
  const yaw = Math.atan2(sun[1], sun[0]) + (id === 'shadow' ? 0.095 : 0.67);
  return {
    center: moon ? add3(position, moon.offset) : position,
    distance: moon ? moon.radius * 4.45 : radius * (id === 'system' ? 63 : 35),
    ...(id === 'shadow' ? { focalScale: 8.4 } : {}),
    yaw,
    pitch: Math.asin(sun[2]) + (id === 'system' ? 0.48 : id === 'shadow' ? 0.025 : 0.11),
  };
}

// Select the next central part of an Io shadow passage. At the end of the
// ephemeris window search backwards so the control remains usable on the last day.
export function findIoShadow(day: number, jupiterRadiusAu: number) {
  const start = Math.round(day * 1440);
  const scan = (direction: number) => {
    let best: number | null = null,
      minimum = 0.6 * jupiterRadiusAu;
    for (let elapsed = 10; elapsed <= 3 * 1440; elapsed += 10) {
      const minute = start + direction * elapsed;
      if (minute < 0 || minute > planetariumDays * 1440) break;
      const t = minute / 1440;
      const time = AstroTime.FromTerrestrialTime(planetariumEpochAtUtcDay(t) / 86400);
      const offset = correctedOffset('io', time, JupiterMoons(time).io);
      const sun = normalize3(scale3(getPlanetariumState('jupiter', t, 'UTC').positionUa, -1));
      const separation = norm3(cross3(offset, sun));
      if (dot3(offset, sun) > 0 && separation < minimum) {
        best = t;
        minimum = separation;
      } else if (best !== null) break;
    }
    return best;
  };
  return scan(1) ?? scan(-1);
}

// Keep a sunlit epoch; otherwise seek nearby daylight for a surface visit.
// Also reject Jupiter's shadow. Its equatorial radius is a conservative bound.
export function siteDaylight(day: number, id: MoonId, radius: number) {
  for (const direction of [1, -1]) {
    for (let i = 0; i <= 64; i++) {
      const t = Math.round((day + (direction * i * galilean[id].period) / 64) * 1440) / 1440;
      if (t < 0 || t > planetariumDays) break;
      const moon = moonStates(t).find((m) => m.id === id)!;
      const sun = normalize3(scale3(getPlanetariumState('jupiter', t, 'UTC').positionUa, -1));
      const [x, y, z] = siteAxes(id).center;
      const incidence = x * dot3(moon.zero, sun) + y * dot3(moon.east, sun) + z * dot3(moon.north, sun);
      if (
        incidence > 0.38 &&
        (dot3(moon.offset, sun) > 0 || norm3(cross3(moon.offset, sun)) > radius + moon.radius)
      )
        return t;
    }
  }
  return day;
}
