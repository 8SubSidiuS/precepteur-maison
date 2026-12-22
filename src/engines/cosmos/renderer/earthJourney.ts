import { WGS84_ECCENTRICITY_SQ, WGS84_A_METERS } from '../physics/constants';
import { earthDestination } from './cloudObservation';
import { projectEarthSite, LIMB_EXPOSURE, type EarthWindow, type GlobePoint } from './earthDisc';

const rad = Math.PI / 180;
const limit = (n: number) => Math.min(1, Math.max(0, n));
const smooth = (n: number) => {
  const t = limit(n);
  return t * t * (3 - 2 * t);
};
const closeSpan = 0.041;
export const earthRadiusKm = WGS84_A_METERS / 1000;
export const globeSpan = (aspect: number) => 2.23 * aspect;
export function zoomForSpan(span: number, aspect: number) {
  return limit(Math.log(globeSpan(aspect) / span) / Math.log(globeSpan(aspect) / closeSpan));
}
export interface EarthPose {
  zoom: number;
  limb: number;
}
export function limbInclination(pose: EarthPose) {
  return limit(pose.limb) * smooth(pose.zoom / 0.3) * smooth((1 - pose.zoom) / 0.36);
}
export function journeyCamera(
  point: GlobePoint,
  pose: EarthPose,
  bearing: number,
  aspect: number,
  shadows = true,
) {
  const z = limit(pose.zoom),
    limb = limbInclination(pose);
  const span = globeSpan(aspect) * (closeSpan / globeSpan(aspect)) ** z;
  const tilt = 48 * smooth(z / 0.88);
  const view = earthDestination(point, bearing + 110 + 132 * limb, (tilt + (90 - tilt) * limb) * rad);
  const pin = projectEarthSite(point, view);
  // North stays up on the way down. At the limb, level the horizon in the camera.
  const roll = limb * Math.atan2(pin.x, pin.y);
  const ca = Math.cos(roll),
    sa = Math.sin(roll);
  const framing: EarthWindow = {
    span,
    aspect,
    centerX: ca * pin.x - sa * pin.y,
    centerY: sa * pin.x + ca * pin.y,
    exposure: 1.48 + (LIMB_EXPOSURE - 1.48) * smooth(z / 0.8),
    hideGroundShadows: !shadows,
  };
  return { view, roll: roll / rad, framing };
}

export type JourneyCamera = ReturnType<typeof journeyCamera>;
/** Screen positions are fractions of the same orthographic window sent to both renderers. */
export function earthScreenPoint(point: GlobePoint, { view, roll, framing }: JourneyCamera) {
  const pin = projectEarthSite(point, view),
    r = roll * rad,
    ca = Math.cos(r),
    sa = Math.sin(r);
  return {
    x: 0.5 + (ca * pin.x - sa * pin.y - (framing.centerX ?? 0)) / framing.span,
    y: 0.5 - ((sa * pin.x + ca * pin.y - framing.centerY) * framing.aspect) / framing.span,
    visible: pin.z > 1e-5,
  };
}
export function earthPointAt(
  x: number,
  y: number,
  { view, roll, framing }: JourneyCamera,
): GlobePoint | null {
  const u = (x - 0.5) * framing.span + (framing.centerX ?? 0),
    v = ((0.5 - y) * framing.span) / framing.aspect + framing.centerY;
  const r = roll * rad,
    tilt = view.latitude * rad,
    c = Math.cos(tilt),
    s = Math.sin(tilt);
  const east = Math.cos(r) * u + Math.sin(r) * v,
    up = -Math.sin(r) * u + Math.cos(r) * v;
  const k = WGS84_ECCENTRICITY_SQ / (1 - WGS84_ECCENTRICITY_SQ),
    a = 1 + k * s * s,
    b = k * up * c * s;
  const disc = b * b - a * (east * east + up * up + k * up * up * c * c - 1);
  if (disc < 0) return null;
  const front = (Math.sqrt(disc) - b) / a,
    equator = front * c - up * s,
    pole = (up * c + front * s) * (1 + k);
  return {
    latitude: Math.atan2(pole, Math.hypot(equator, east)) / rad,
    longitude: ((view.longitude + Math.atan2(east, equator) / rad + 540) % 360) - 180,
  };
}

export interface JourneyPosition extends EarthPose {
  point: GlobePoint | null;
}
export function betweenEarthPoints(a: GlobePoint, b: GlobePoint, t: number): GlobePoint {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const lat = a.latitude * rad,
    next = b.latitude * rad,
    delta = (b.longitude - a.longitude) * rad;
  const east = Math.cos(next) * Math.sin(delta);
  const north = Math.cos(lat) * Math.sin(next) - Math.sin(lat) * Math.cos(next) * Math.cos(delta);
  const dot = Math.sin(lat) * Math.sin(next) + Math.cos(lat) * Math.cos(next) * Math.cos(delta);
  return earthDestination(a, Math.atan2(east, north) / rad, t * Math.atan2(Math.hypot(east, north), dot));
}
export function bankProgress(position: EarthPose) {
  return smooth(position.zoom / 0.8) * (1 - limbInclination(position));
}
export function journeyFocus(position: JourneyPosition, city: GlobePoint, bank: GlobePoint) {
  return position.point ?? betweenEarthPoints(city, bank, bankProgress(position));
}
