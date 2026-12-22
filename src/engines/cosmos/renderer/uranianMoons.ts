import { planetariumEpochAtUtcDay } from '../labs/planetarium';
import { AU_METERS } from '../physics/constants';
import { add3, cross3, normalize3, scale3 } from '../physics/ephemeris';
import { equatorialToEcliptic } from '../physics/frames';
import { orbitReader } from './moonOrbit';
import type { FlightWorld, ObserverPose } from './planetFlight';
import ariel from './ariel-horizons.json';
import miranda from './miranda-horizons.json';
import oberon from './oberon-horizons.json';
import titania from './titania-horizons.json';
import umbriel from './umbriel-horizons.json';
import rotation from './uranian-rotation.json';
import { uranianIds, uranianRadius, type UranianMoonId } from './uranianSites';

const rad = Math.PI / 180;
const orbit = {
  miranda: orbitReader(miranda),
  ariel: orbitReader(ariel),
  umbriel: orbitReader(umbriel),
  titania: orbitReader(titania),
  oberon: orbitReader(oberon),
};

export function uranianAxes(id: UranianMoonId, tdbDays: number) {
  const elements = rotation[id];
  let ra = elements.ra,
    dec = elements.dec,
    phase = elements.spin[0] + elements.spin[1] * tdbDays;
  for (const [origin, rate, a, b, c] of elements.terms) {
    const argument = (origin + (rate * tdbDays) / 36525) * rad;
    ra += a * Math.sin(argument);
    dec += b * Math.cos(argument);
    phase += c * Math.sin(argument);
  }
  ra *= rad;
  dec *= rad;
  phase = (phase % 360) * rad;
  const north = equatorialToEcliptic([
    Math.cos(ra) * Math.cos(dec),
    Math.sin(ra) * Math.cos(dec),
    Math.sin(dec),
  ]);
  const node = equatorialToEcliptic([-Math.sin(ra), Math.cos(ra), 0]);
  const zero = add3(scale3(node, Math.cos(phase)), scale3(cross3(north, node), Math.sin(phase)));
  return { north, zero, east: cross3(north, zero) };
}
export function uranianMoon(id: UranianMoonId, day: number) {
  const tdb = planetariumEpochAtUtcDay(day) / 86400;
  return {
    id,
    ...uranianAxes(id, tdb),
    offset: orbit[id](tdb),
    radius: uranianRadius(id) / AU_METERS,
    flattening: 1,
  };
}
export const uranianMoons = (day: number) => uranianIds.map((id) => uranianMoon(id, day));
export function uranianGlobe(id: UranianMoonId, world: FlightWorld, day: number): ObserverPose {
  const moon = uranianMoon(id, day),
    centre = add3(world.uranus.position, moon.offset);
  const sun = normalize3(scale3(centre, -1)),
    side = normalize3(cross3(moon.north, sun));
  const front = normalize3(add3(sun, scale3(side, 0.68))),
    right = normalize3(cross3(moon.north, front));
  const distance = 2.85 * moon.radius;
  return {
    eye: add3(centre, scale3(front, distance)),
    right,
    front,
    up: cross3(front, right),
    distance,
    focalScale: 1,
  };
}
