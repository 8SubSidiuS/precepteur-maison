import { COMET_INITIAL, HALLEY_PERIHELION_JD_TDB, cometDustSamples, halleyState, ionTail, solarHeating } from '@/engines/cosmos/labs/comet';
import { AU_METERS, DEG_TO_RAD } from '@/engines/cosmos/physics/constants';
import { cross3, dot3, norm3, normalize3 } from '@/engines/cosmos/physics/ephemeris';
import type { Vec3 } from '@/engines/cosmos/types';

export const halleyAtPerihelion = halleyState(HALLEY_PERIHELION_JD_TDB);
const radial = normalize3(halleyAtPerihelion.posM);
const alongOrbit = normalize3(cross3(cross3(radial, halleyAtPerihelion.velMPerS), radial));
export function projectCometVector(v: Vec3) {
  return [dot3(v, alongOrbit), -dot3(v, radial)] as const;
}

export const sunX = 172, sunY = 145;
function mapPosition(v: Vec3) {
  const [x, y] = projectCometVector(v);
  return [sunX + 91 * x / AU_METERS, sunY + 91 * y / AU_METERS] as const;
}
export const orbitPath = Array.from({length: 141}, (_, i) =>
  mapPosition(halleyState(HALLEY_PERIHELION_JD_TDB + i - 70).posM).join(',')).join(' ');

const grainSizes = [1.15, 1.55, 2.6, 5.74, 57.4];
export const passageGrainUm = grainSizes[0];
export const encounter = [-40, 0, 40] as const;
export type Point = readonly [number, number];
export type CometFrame = ReturnType<typeof cometFrame>;

/** A single snapshot for the orbit and its magnifier. Wind only affects visibility
 * of the ion tail, so comparing the two settings never repositions a grain. */
export function cometFrame(day: number) {
  const jd = HALLEY_PERIHELION_JD_TDB + day;
  const nucleus = halleyState(jd);
  const [x, y] = mapPosition(nucleus.posM);
  const [vx, vy] = projectCometVector(nucleus.velMPerS);
  const { activity } = solarHeating(norm3(nucleus.posM), 1);
  const glow = Math.min(1, (activity / 0.12) ** 0.35);
  const project = (v: Vec3): Point => {
    const [dx, dy] = projectCometVector(v);
    return [dx * 6.4e-9, dy * 6.4e-9];
  };
  const ions = project(ionTail(nucleus, COMET_INITIAL.windKmS * 1000, activity));
  const dust = cometDustSamples(jd, grainSizes, COMET_INITIAL).map(group =>
    group.map(g => ({ point: project(g.offsetM), age: g.age, activity: g.activity })));
  // A rotation and uniform magnification about Halley. On the close-up the Sun
  // is always off the upper left corner, even with no visible tail.
  const angle = 26 * DEG_TO_RAD - Math.atan2(y - sunY, x - sunX);
  const a = 3.5 * Math.cos(angle), b = 3.5 * Math.sin(angle);
  const magnify = ([dx, dy]: Point): Point => [a*dx - b*dy, b*dx + a*dy];
  return { day, x, y, travel: Math.atan2(vy, vx) / DEG_TO_RAD, glow, ions, dust,
    lens: { ions: magnify(ions), dust: dust.map(group => group.map(g => magnify(g.point))) } };
}
