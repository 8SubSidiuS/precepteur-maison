import { EARTH_ROTATION_RATE_RAD_PER_S as spin } from './constants';
import { equilibriumTides, type TidePerturber } from './tides';

/** The fixed terrestrial spin needs inward gravity to keep water at the equator. */
export function canRetainEquatorialOcean(radius: number, earthMu: number) {
  return earthMu / radius ** 2 > spin ** 2 * radius;
}

/** An equatorial coast on a rotating Earth, in the workshop's circular, coplanar
 * Sun–Earth–Moon system. Both angular rates follow the two-body Kepler law.
 * Time is in SI seconds, heights in metres, angles in radians. */
export function tidalDay(radius: number, earthMu: number, moon: TidePerturber, sun: TidePerturber) {
  if (!canRetainEquatorialOcean(radius, earthMu)) return null;
  if (!equilibriumTides(radius, earthMu, [moon, sun]).heightM) return null;
  const sources = [moon, sun].map((body) => {
    const d = Math.hypot(...body.positionM);
    const amplitude = equilibriumTides(radius, earthMu, [body]).heightM!([
      body.positionM[0] / d,
      body.positionM[1] / d,
      0,
    ]);
    const rate = Math.sqrt((earthMu + body.muM3S2) / d ** 3);
    return {
      amplitude,
      rate,
      relative: spin - rate,
      start: Math.atan2(body.positionM[1], body.positionM[0]),
    };
  });
  const sum = (f: (s: (typeof sources)[number]) => number) => sources.reduce((n, s) => n + f(s), 0);
  // Choose an initial low tide including the different rates of lunar and solar forcing.
  let startAngle =
    0.5 *
      Math.atan2(
        sum((s) => s.amplitude * s.relative * Math.sin(2 * s.start)),
        sum((s) => s.amplitude * s.relative * Math.cos(2 * s.start)),
      ) +
    Math.PI / 2;
  if (sum((s) => -s.amplitude * s.relative ** 2 * Math.cos(2 * (startAngle - s.start))) < 0)
    startAngle += Math.PI / 2;
  const beachAngle = (seconds: number) => startAngle + spin * seconds;
  const heightAt = (angle: number, seconds: number) =>
    sum((s) => {
      const c = Math.cos(angle - s.start - s.rate * seconds);
      return (s.amplitude * (3 * c * c - 1)) / 2;
    });
  const height = (seconds: number) => heightAt(beachAngle(seconds), seconds);
  const velocity = (seconds: number) =>
    sum((s) => -1.5 * s.amplitude * s.relative * Math.sin(2 * (startAngle + s.relative * seconds - s.start)));
  // Bracket successive highs and lows, then bisect d(height)/dt. Heights can
  // change over the day because lunar and solar extrema drift past each other.
  const step = Math.PI / (96 * Math.max(...sources.map((s) => Math.abs(s.relative))));
  const stops = [0];
  let left = 0;
  let sign = 1; // The record starts at a minimum, with a rising tide just after it.
  for (let i = 1; i <= 1800 && stops.length < 5; i++) {
    const right = i * step,
      nextSign = Math.sign(velocity(right));
    if (nextSign === 0) continue;
    if (nextSign !== sign) {
      let lo = left,
        hi = right;
      for (let j = 0; j < 28; j++) {
        const mid = (lo + hi) / 2;
        if (Math.sign(velocity(mid)) === sign) lo = mid;
        else hi = mid;
      }
      stops.push((lo + hi) / 2);
    }
    left = right;
    sign = nextSign;
  }
  if (stops.length !== 5) return null;
  const levels = stops.map(height);
  // For each source P₂(cos θ) ranges from −1/2 to 1 for every angle and time.
  const combinedAmplitude = sum(source => source.amplitude);
  return {
    stops,
    low: Math.min(...levels),
    high: Math.max(...levels),
    globalLow: -combinedAmplitude / 2,
    globalHigh: combinedAmplitude,
    height,
    heightAt,
    velocity,
    beachAngle,
    moonAngle: (t: number) => sources[0].start + sources[0].rate * t,
    sunAngle: (t: number) => sources[1].start + sources[1].rate * t,
  };
}
