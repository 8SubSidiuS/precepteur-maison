import { add3, cross3, dot3, norm3, normalize3, scale3, sub3 } from '../physics/ephemeris';
import { galilean, ioAxesKm } from '../physics/galilean';
import type { Vec3 } from '../types';
import type { DiscRequest } from './flightDisc';
import { jupiterShine } from './marsShine';
import observations from './tvashtar-2007.json';

const rad = Math.PI / 180;
export const ioRadiusKm = galilean.io.radiusKm;
function direction(east: number, north: number): Vec3 {
  const lon = east * rad,
    lat = north * rad;
  return [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
}
export const vent = direction(-122.5, 62.5);
export const east = direction(-32.5, 0);
export const north = cross3(vent, east);
export const ventKm = 1 / Math.hypot(...vent.map((v, i) => v / ioAxesKm[i]));
// Approximate shock canopy. Its roughly 570 km half-width meets the curved surface.
// A small lateral displacement accommodates the asymmetry of the observed rim.
export const canopy = { x: -12, y: 51, height: 335, radius: 572 };
export const curvature =
  (canopy.height + ventKm - Math.sqrt(ventKm ** 2 - canopy.radius ** 2)) / canopy.radius ** 2;
export const localVector = (v: Vec3): Vec3 => [dot3(v, east), dot3(v, north), dot3(v, vent)];
export const bodyVector = (v: Vec3): Vec3 =>
  add3(add3(scale3(east, v[0]), scale3(north, v[1])), scale3(vent, v[2]));
const lerp = (a: number, b: number, w: number) => a + w * (b - a);

// Depth is inferred by intersecting each measured sightline with the near
// side of the canopy. The two published plane-of-sky coordinates are retained.
const featureTracks = observations.map((frame) => {
  const front = direction(-frame.west, frame.lat);
  const right = normalize3(cross3([0, 0, 1], front)),
    up = cross3(front, right);
  const q = localVector(front);
  return frame.projectedKm.map(([u, v]): Vec3 => {
    const p = localVector(add3(scale3(right, u), scale3(up, v)));
    const x = p[0] - canopy.x,
      y = p[1] - canopy.y;
    const a = curvature * (q[0] ** 2 + q[1] ** 2);
    const b = q[2] + 2 * curvature * (x * q[0] + y * q[1]);
    const c = p[2] - canopy.height + curvature * (x * x + y * y);
    return add3(p, scale3(q, (-b + Math.sqrt(Math.max(0, b * b - 4 * a * c))) / (2 * a)));
  });
});
export function tvashtarState(seconds: number) {
  const index = Math.min(4, Math.max(0, seconds / 120)),
    i = Math.min(3, Math.floor(index)),
    w = index - i;
  const a = observations[i],
    b = observations[i + 1];
  const at = (k: keyof Omit<typeof a, 'projectedKm'>) => lerp(a[k], b[k], w);
  const knots = featureTracks[i].map((p, k) => add3(scale3(p, 1 - w), scale3(featureTracks[i + 1][k], w)));
  const sunlight = direction(-at('sunWest'), at('sunLat'));
  return {
    knots,
    sunlight,
    rangeKm: at('rangeKm'),
    observer: direction(-at('west'), at('lat')),
    shine: jupiterShine(
      scale3(direction(-at('jupiterWest'), at('jupiterLat')), at('jupiterKm')),
      71492,
      sunlight,
    ),
  };
}
export const features = ['Filament de gauche', 'Filament central', 'Filament de droite'] as const;
export function projectedMotion(feature: number, seconds: number) {
  let km = 0,
    speed = 0;
  for (let i = 0; i < observations.length - 1; i++) {
    const [x, y] = observations[i].projectedKm[feature];
    const [nx, ny] = observations[i + 1].projectedKm[feature];
    speed = Math.hypot(nx - x, ny - y) / 120;
    const elapsed = Math.min(120, Math.max(0, seconds - i * 120));
    km += elapsed * speed;
    if (elapsed < 120) break;
  }
  return { km, metresPerSecond: speed * 1000 };
}
export type TvashtarVisit = {
  view: 'limbe' | 'globe' | 'survol';
  seconds: number;
  bearing: number;
  elevation: number;
  zoom: number;
  dust: boolean;
  feature: number;
  gain: number;
};
export function readTvashtar(q: URLSearchParams): TvashtarVisit {
  const view = q.get('vue-tvashtar');
  function read(key: string, lo: number, hi: number, fallback: number) {
    const raw = q.get(key),
      n = Number(raw);
    return raw?.trim() && Number.isInteger(n) && n >= lo && n <= hi ? n : fallback;
  }
  return {
    view: view === 'globe' || view === 'survol' ? view : 'limbe',
    seconds: read('temps-tvashtar', 0, 480, 0),
    bearing: read('cap-tvashtar', 0, 359, 105),
    elevation: read('angle-tvashtar', 0, 85, 24),
    feature: view === 'globe' ? -1 : read('filament-tvashtar', 1, 3, 0) - 1,
    gain: read('exposition-tvashtar', 1, 4, 2),
    zoom: read('zoom-tvashtar', 1, 4, 1),
    dust: q.get('poussiere-tvashtar') !== '0',
  };
}
export function tvashtarFrame(visit: TvashtarVisit, aspect: number, size: number): DiscRequest {
  const state = tvashtarState(visit.seconds);
  const globe = visit.view === 'globe',
    orbital = visit.view === 'survol';
  const tracking = !globe && visit.feature >= 0 && visit.feature < features.length;
  const aim: Vec3 = tracking
    ? scale3(add3(scale3(vent, ventKm), bodyVector(state.knots[visit.feature])), 1 / ioRadiusKm)
    : globe
      ? [0, 0, 0]
      : scale3(vent, (ventKm + (orbital ? 140 : 215)) / ioRadiusKm);
  const az = visit.bearing * rad,
    elevation = visit.elevation * rad;
  const tangent = add3(scale3(north, Math.cos(az)), scale3(east, Math.sin(az)));
  const eye = orbital
    ? add3(aim, scale3(add3(scale3(tangent, Math.cos(elevation)), scale3(vent, Math.sin(elevation))), 1.4))
    : scale3(state.observer, state.rangeKm / ioRadiusKm);
  const line = sub3(eye, aim),
    distance = norm3(line),
    front = normalize3(line);
  const right = normalize3(cross3(orbital ? vent : [0, 0, 1], front));
  const halfHeight =
    ((tracking ? 245 : globe ? 2250 : orbital ? 590 : 490) * Math.max(1, 1 / aspect)) /
    (ioRadiusKm * distance * visit.zoom);
  const nearPlane = orbital ? undefined : { center: add3(aim, scale3(front, 2)), distance: distance - 2 };
  return {
    id: 'io',
    size,
    incidentGain: visit.gain,
    front,
    right,
    up: cross3(front, right),
    flattening: 1,
    sunlight: state.sunlight,
    shine: state.shine,
    sunAngularRadius: 0.00089,
    tvashtarSeconds: visit.dust ? visit.seconds : undefined,
    lens: { eye, nearPlane, halfWidth: halfHeight * aspect, halfHeight },
  };
}
