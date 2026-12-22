import { AU_METERS, DEG_TO_RAD, PARSEC_METERS, SUN_NOMINAL_RADIUS_M } from './constants';
import { add3, cross3, scale3 } from './ephemeris';
import { equatorialToEcliptic } from './frames';
import { stellarNeighbours } from './stellarNeighbours';
import type { Vec3 } from '../types';

// Relative visual orbits (B about A). Position angles run north through east.
// Akeson et al. (2021), tables 8–9. Bond et al. (2017), tables 4–6.
export const binarySystems = {
  centauri: {
    name: 'Alpha Centauri',
    a: 'alpha-centauri-a',
    b: 'alpha-centauri-b',
    ra: 219.85892215,
    dec: -60.83163195,
    parallax: 0.75081,
    axis: 17.493,
    period: 79.762,
    periastron: 1955.564,
    e: 0.51947,
    inclination: 79.243,
    node: 205.073,
    omega: 231.519,
    massA: 1.0788,
    massB: 0.9092,
    source: 'https://arxiv.org/abs/2104.10086',
  },
  sirius: {
    name: 'Sirius',
    a: 'sirius-a',
    b: 'sirius-b',
    ra: 101.28715539,
    dec: -16.71611582,
    parallax: 0.3789,
    axis: 7.4957,
    period: 50.1284,
    periastron: 1994.5715,
    e: 0.59142,
    inclination: 136.336,
    node: 45.4,
    omega: 149.161,
    massA: 2.063,
    massB: 1.018,
    source: 'https://arxiv.org/abs/1703.10625',
  },
} as const;
export type BinaryId = keyof typeof binarySystems;
export function binaryFor(star: string): BinaryId | null {
  for (const id of ['centauri', 'sirius'] as const) {
    const { a, b } = binarySystems[id];
    if (star === a || star === b) return id;
  }
  return null;
}
function geometry(id: BinaryId) {
  const s = binarySystems[id];
  const [ra, dec, i, node, omega] = [s.ra, s.dec, s.inclination, s.node, s.omega].map((v) => v * DEG_TO_RAD);
  const east = equatorialToEcliptic([-Math.sin(ra), Math.cos(ra), 0]);
  const sight = equatorialToEcliptic([
    Math.cos(dec) * Math.cos(ra),
    Math.cos(dec) * Math.sin(ra),
    Math.sin(dec),
  ]);
  const north = cross3(sight, east);
  const along = add3(scale3(north, Math.cos(node)), scale3(east, Math.sin(node)));
  const across = add3(scale3(north, -Math.sin(node)), scale3(east, Math.cos(node)));
  const tilted = add3(scale3(across, Math.cos(i)), scale3(sight, Math.sin(i)));
  const major = add3(scale3(along, Math.cos(omega)), scale3(tilted, Math.sin(omega)));
  const minor = add3(scale3(along, -Math.sin(omega)), scale3(tilted, Math.cos(omega)));
  const axis = s.axis / s.parallax;
  const aShare = -s.massB / (s.massA + s.massB),
    bShare = 1 + aShare;
  function relative(E: number) {
    return add3(
      scale3(major, axis * (Math.cos(E) - s.e)),
      scale3(minor, axis * Math.sqrt(1 - s.e * s.e) * Math.sin(E)),
    );
  }
  function relativeAt(year: number) {
    const mean = 2 * Math.PI * (((year - s.periastron) / s.period) % 1);
    let E = mean;
    for (let j = 0; j < 8; j++) E -= (E - s.e * Math.sin(E) - mean) / (1 - s.e * Math.cos(E));
    return relative(E);
  }
  // The ICRS reference for Sirius is the primary at J2000. Remove its orbital
  // offset to place the common centre; the paired visit holds this frame fixed.
  const origin = scale3(sight, PARSEC_METERS / AU_METERS / s.parallax);
  const center = id === 'sirius' ? add3(origin, scale3(relativeAt(2000), -aShare)) : origin;
  const tracks = [aShare, bShare].map((share) =>
    Array.from({ length: 161 }, (_, j) => add3(center, scale3(relative((2 * Math.PI * j) / 160), share))),
  );
  return {
    relativeAt,
    center,
    tracks,
    normal: cross3(major, minor),
    east,
    north,
    sight,
    axis,
    aShare,
    bShare,
  };
}
export const binaryFrames = { centauri: geometry('centauri'), sirius: geometry('sirius') };
export function binaryPositions(id: BinaryId, year: number) {
  const f = binaryFrames[id],
    r = f.relativeAt(year);
  return [add3(f.center, scale3(r, f.aShare)), add3(f.center, scale3(r, f.bShare))] as const;
}
function member(star: (typeof binarySystems)[BinaryId]['a' | 'b'], position: Vec3) {
  return { position, radius: (stellarNeighbours[star].radiusSolar * SUN_NOMINAL_RADIUS_M) / AU_METERS };
}
export function stellarPairs(year: number) {
  const [a, b] = binaryPositions('centauri', year),
    [sa, sb] = binaryPositions('sirius', year);
  return {
    'alpha-centauri-a': member('alpha-centauri-a', a),
    'alpha-centauri-b': member('alpha-centauri-b', b),
    'sirius-a': member('sirius-a', sa),
    'sirius-b': member('sirius-b', sb),
  };
}
export const julianYearAt = (ms: number) => 2000 + (ms - Date.UTC(2000, 0, 1, 12)) / (365.25 * 86400000);
