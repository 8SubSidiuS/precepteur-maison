import type { ObserverSite } from '../types';
import { AU_METERS, DEG_TO_RAD, RAD_TO_DEG, SUN_NOMINAL_RADIUS_M } from './constants';
import { solarAltitude, subsolarPoint } from './daylight';
import { SEASONS_YEAR_START_MS, SEASONS_YEAR_END_MS } from './seasons';

const hour = 3_600_000;
export function solarRadiusDeg(distanceAu: number) {
  return Math.asin(SUN_NOMINAL_RADIUS_M / (AU_METERS * distanceAu)) * RAD_TO_DEG;
}

/** Bennett's standard-atmosphere correction in degrees, from apparent elevation.
 * Only used for the visible disc above a level horizon at sea level. */
export function refractionAtApparentElevation(apparent: number) {
  return 1 / (60 * Math.tan((apparent + 7.31 / (apparent + 4.4)) * DEG_TO_RAD));
}

const horizonRefraction = refractionAtApparentElevation(0);

/** Invert the same near-horizon refraction law used for the solar disc.
 * A null result places the point source below the apparent sea-level horizon. */
export function visibleElevation(geometric: number) {
  if (geometric < -horizonRefraction) return null;
  let lo = Math.max(0, geometric), hi = Math.min(90, geometric + horizonRefraction);
  for (let i = 0; i < 12; i++) {
    const apparent = (lo + hi) / 2;
    if (apparent - refractionAtApparentElevation(apparent) < geometric) lo = apparent;
    else hi = apparent;
  }
  return (lo + hi) / 2;
}

export function solarBearing(site: ObserverSite, sun: ReturnType<typeof subsolarPoint>) {
  const lat = site.latitudeDeg * DEG_TO_RAD,
    dec = sun.latitude * DEG_TO_RAD;
  const ha = (site.longitudeDeg - sun.longitude) * DEG_TO_RAD;
  return (
    (360 +
      RAD_TO_DEG *
        Math.atan2(
          -Math.sin(ha) * Math.cos(dec),
          Math.sin(dec) * Math.cos(lat) - Math.cos(dec) * Math.sin(lat) * Math.cos(ha),
        )) %
    360
  );
}

/** Geometric altitude of the Sun's centre when its upper limb touches a level horizon. */
export function sunsetAltitudeDeg(distanceAu: number) {
  return -horizonRefraction - solarRadiusDeg(distanceAu);
}

/** USNO astronomical twilight ends when the geometric centre reaches 18° below the horizon. */
export function skyLightAtAltitude(altitude: number, distanceAu: number) {
  if (altitude >= sunsetAltitudeDeg(distanceAu)) return 'jour';
  return altitude > -18 ? 'crépuscule' : 'nuit';
}

function midpointCrossing(a: number, b: number, past: (t: number) => boolean) {
  while (b - a > 100) {
    const mid = (a + b) / 2;
    if (past(mid)) b = mid;
    else a = mid;
  }
  return b;
}

/** A sunset belongs to the observer's civil date. Keep UTC ephemeris bounds
 * explicit even when local midnight falls in a different year. */
export function sunsetForDate(site: ObserverSite, date: string, firstAltitude = 8, extendBeyondArchive = false) {
  const noon = Date.parse(date + 'T12:00:00Z');
  const localDay = new Intl.DateTimeFormat('sv-SE', {
    timeZone: site.timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const start = midpointCrossing(noon - 40 * hour, noon + 40 * hour, (t) => localDay.format(t) >= date);
  const end = midpointCrossing(start, start + 28 * hour, (t) => localDay.format(t) > date);
  const first = extendBeyondArchive ? start - 16 * hour : Math.max(SEASONS_YEAR_START_MS, start - 16 * hour);
  const last = extendBeyondArchive ? end + 16 * hour : Math.min(SEASONS_YEAR_END_MS, end + 16 * hour);
  const altitude = (t: number) => solarAltitude(site.latitudeDeg, site.longitudeDeg, subsolarPoint(t));
  const contact = (t: number) => sunsetAltitudeDeg(subsolarPoint(t).distanceAu);
  const times = [first];
  for (let t = first + hour / 2; t < last; t += hour / 2) times.push(t);
  times.push(last);
  const heights = times.map(altitude);
  // Add extrema so a very short polar day/night cannot hide between samples.
  const grid = [...times];
  for (let i = 1; i < times.length - 1; i++) {
    const peak = heights[i] >= heights[i - 1] && heights[i] >= heights[i + 1];
    const trough = heights[i] <= heights[i - 1] && heights[i] <= heights[i + 1];
    if (!peak && !trough) continue;
    let lo = times[i - 1],
      hi = times[i + 1];
    while (hi - lo > 100) {
      const a = lo + (hi - lo) / 3,
        b = hi - (hi - lo) / 3;
      if (altitude(a) < altitude(b) === peak) lo = a;
      else hi = b;
    }
    grid.push((lo + hi) / 2);
  }
  grid.sort((a, b) => a - b);
  const points = grid.map((t) => ({ t, h: altitude(t) }));
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i];
    if (b.t < start || a.t >= end || a.h < contact(a.t) || b.h >= contact(b.t)) continue;
    const sunset = midpointCrossing(a.t, b.t, (t) => altitude(t) < contact(t));
    if (sunset < start || sunset >= end) continue;
    const before = points.filter((p) => p.t < sunset && p.t >= sunset - 16 * hour);
    const after = points.filter((p) => p.t > sunset && p.t <= sunset + 16 * hour);
    const pivot = { t: sunset, h: altitude(sunset) };
    const high = before.reduce((best, p) => (p.h > best.h ? p : best), pivot);
    const low = after.reduce((best, p) => (p.h < best.h ? p : best), pivot);
    const earlier = (h: number) =>
      high.h < h ? high.t : midpointCrossing(high.t, sunset, (t) => altitude(t) <= h);
    const later = (h: number) =>
      low.h > h ? low.t : midpointCrossing(sunset, low.t, (t) => altitude(t) <= h);
    const begin = earlier(firstAltitude),
      finish = later(-18);
    const stops = [begin, earlier(2), sunset, later(-5), finish];
    // Near the poles some thresholds are never crossed. Keep the film advancing
    // through the available daylight and twilight instead of repeating a still.
    if (stops[1] === begin) stops[1] = (begin + sunset) / 2;
    if (stops[3] === finish) stops[3] = (sunset + finish) / 2;
    return { kind: 'sunset' as const, stops, bearing: solarBearing(site, subsolarPoint(sunset)) };
  }
  const mid = Math.max(first, Math.min(last, (start + end) / 2));
  const partial = !extendBeyondArchive && (start < SEASONS_YEAR_START_MS || end > SEASONS_YEAR_END_MS + 100);
  const localRange = points.filter((p) => p.t >= start && p.t < end).map((p) => p.h - contact(p.t));
  for (const t of [Math.max(first, start), Math.min(end, last)]) localRange.push(altitude(t) - contact(t));
  const state = Math.min(...localRange) > 0 ? 'above' : Math.max(...localRange) < 0 ? 'below' : 'crossing';
  return {
    state,
    kind: partial ? ('partial' as const) : ('no-sunset' as const),
    altitude: altitude(mid),
    instant: mid,
  };
}

/** Put the city on the upper limb. View the terminator obliquely so illuminated and shadowed
 * sections of the same atmosphere both enter the camera window. */
export function sunsetLimbView(site: ObserverSite, bearing: number) {
  const lat = site.latitudeDeg * DEG_TO_RAD,
    lon = site.longitudeDeg * DEG_TO_RAD,
    az = (bearing + 62) * DEG_TO_RAD;
  const east = -Math.sin(az),
    north = -Math.cos(az);
  const x = -Math.sin(lon) * east - Math.sin(lat) * Math.cos(lon) * north;
  const y = Math.cos(lon) * east - Math.sin(lat) * Math.sin(lon) * north;
  const z = Math.cos(lat) * north;
  const cameraLon = Math.atan2(y, x),
    cameraLat = Math.asin(z);
  const dx = Math.cos(lat) * Math.sin(lon - cameraLon);
  const dy =
    Math.sin(lat) * Math.cos(cameraLat) - Math.cos(lat) * Math.cos(lon - cameraLon) * Math.sin(cameraLat);
  return {
    view: { longitude: cameraLon * RAD_TO_DEG, latitude: cameraLat * RAD_TO_DEG },
    roll: Math.atan2(dx, dy) * RAD_TO_DEG,
    framing: { span: 0.49, aspect: 2.5, centerY: 0.983 },
  };
}
