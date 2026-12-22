import { RADIUS_KM } from '../physics/earthAtmosphere';
import { solarAltitude, subsolarPoint } from '../physics/daylight';
import { projectEarthSite, type GlobePoint } from './earthDisc';
import type { EarthMap } from './earthSurface';

const rad = Math.PI / 180;

/** Great-circle displacement. The bearings remain continuous at the date line. */
export function earthDestination(site: GlobePoint, bearing: number, angle: number): GlobePoint {
  const lat = site.latitude * rad,
    lon = site.longitude * rad,
    az = bearing * rad;
  const east = Math.sin(az) * Math.sin(angle);
  const north = Math.cos(az) * Math.sin(angle);
  const up = Math.cos(angle),
    equat = Math.cos(lat) * up - Math.sin(lat) * north;
  return {
    latitude: Math.atan2(Math.sin(lat) * up + Math.cos(lat) * north, Math.hypot(equat, east)) / rad,
    longitude: (((lon + Math.atan2(east, equat)) / rad + 540) % 360) - 180,
  };
}

export function cloudCoverAt(map: EarthMap, point: GlobePoint) {
  const x = Math.floor((point.longitude / 360 + 0.5) * map.width) % map.width;
  const y = Math.min(map.height - 1, Math.max(0, Math.floor((0.5 - point.latitude / 180) * map.height)));
  return map.data[4 * (y * map.width + x) + 1] / 255;
}

/** Frame a broken bank with some clear ground in the same shot. Search in physical
 * kilometres so the framing remains useful in the Arctic as well as the tropics. */
export function nearbyCloudBank(site: GlobePoint, map: EarthMap) {
  let best = { ...site, distanceKm: 0 },
    bestScore = -Infinity;
  for (let distanceKm = 0; distanceKm <= 540; distanceKm += 35) {
    const count = Math.max(1, Math.ceil((2 * Math.PI * distanceKm) / 40));
    for (let i = 0; i < count; i++) {
      const point = earthDestination(site, (360 * i) / count, distanceKm / RADIUS_KM);
      const center = cloudCoverAt(map, point);
      let low = 0,
        high = 0,
        maximum = center;
      for (const radius of [36, 82, 120]) {
        for (let k = 0; k < 8; k++) {
          const c = cloudCoverAt(map, earthDestination(point, 45 * k, radius / RADIUS_KM));
          low += Math.max(0, 1 - c / 0.25);
          high += Math.max(0, Math.min(1, (c - 0.35) / 0.35));
          maximum = Math.max(maximum, c);
        }
      }
      const score =
        2.5 * Math.min(0.37, high / 24) +
        2 * Math.min(0.46, low / 24) +
        0.6 * maximum -
        0.34 * Math.abs(center - 0.43) -
        distanceKm / 1800;
      if (score > bestScore) {
        bestScore = score;
        best = { ...point, distanceKm };
      }
    }
  }
  return best;
}

export function cloudBankView(bank: GlobePoint, sunBearing: number) {
  const view = earthDestination(bank, sunBearing + 110, 48 * rad);
  const pin = projectEarthSite(bank, view);
  return {
    view,
    roll: Math.atan2(pin.x, pin.y) / rad,
    framing: { span: 0.041, centerY: Math.hypot(pin.x, pin.y), aspect: 2.05 },
  };
}

/** Height above the local sphere at which a ray toward the solar centre clears
 * the geometric horizon; the renderer separately integrates the finite solar disc. */
export function sunlitHeightKm(altitude: number) {
  return RADIUS_KM * (1 / Math.cos(Math.max(0, -altitude) * rad) - 1);
}
export function cloudFilmTime(stops: number[], frame: number) {
  const sample = (Math.max(0, Math.min(120, frame)) * (stops.length - 1)) / 120;
  const part = Math.min(stops.length - 2, Math.floor(sample));
  return stops[part] + (sample - part) * (stops[part + 1] - stops[part]);
}
/** Include a visitor's current instant when they arrive from another city or the atlas. */
export function eveningWindow(stops: number[], instant: number | null) {
  if (instant !== null && instant < stops[0]) return [instant, ...stops];
  if (instant !== null && instant > stops[stops.length - 1]) return [...stops, instant];
  return stops;
}
export function frameForInstant(stops: number[], utc: number) {
  const i = stops.findIndex((t) => t >= utc);
  if (i === 0) return 0;
  if (i < 0) return 120;
  return ((i - 1 + (utc - stops[i - 1]) / (stops[i] - stops[i - 1])) * 120) / (stops.length - 1);
}
export function lastSunFrame(stops: number[], bank: GlobePoint) {
  const altitude = (utc: number) => solarAltitude(bank.latitude, bank.longitude, subsolarPoint(utc));
  // A bank west or east of the city can already be brightening at the end of its film.
  // Find the descending crossing, even if the light returns later in the same window.
  const target = -1.6;
  const begin = stops[0], end = stops[stops.length - 1];
  let lo = begin, hi = end;
  if (altitude(lo) < target || altitude(hi) > target) {
    const cadence = 30 * 60_000;
    let previous = begin, previousHeight = altitude(begin);
    for (let t = Math.min(begin + cadence, end); t <= end; t = Math.min(t + cadence, end)) {
      const height = altitude(t);
      if (previousHeight >= target && height <= target) { lo = previous; hi = t; break; }
      if (t === end) return null;
      previous = t;
      previousHeight = height;
    }
  }
  while (hi - lo > 100) {
    const mid = (lo + hi) / 2;
    if (altitude(mid) > target) lo = mid;
    else hi = mid;
  }
  return frameForInstant(stops, (hi + lo) / 2);
}
