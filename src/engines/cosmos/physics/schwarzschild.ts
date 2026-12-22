import { AU_METERS, DE440_MU_SUN_M3_PER_S2, SPEED_OF_LIGHT_M_PER_S } from './constants';

// GRAVITY 2021 mass estimate. Distances and trajectory equations below use
// the Schwarzschild radius (2GM/c²), and coordinate time uses 2GM/c³.
export const sgrMassSolar = 4.3e6;
export const horizonAu =
  (2 * sgrMassSolar * DE440_MU_SUN_M3_PER_S2) / SPEED_OF_LIGHT_M_PER_S ** 2 / AU_METERS;
export const horizonSeconds = (horizonAu * AU_METERS) / SPEED_OF_LIGHT_M_PER_S;
export const criticalImpact = 1.5 * Math.sqrt(3);
export const photonAngles = 640,
  photonSteps = 384,
  maxAzimuth = 4 * Math.PI;
const stride = photonSteps + 2;
const step = maxAzimuth / photonSteps;
export function shadowAngle(radius: number) {
  const angle = Math.asin(Math.min(1, (criticalImpact * Math.sqrt(1 - 1 / radius)) / radius));
  return radius >= 1.5 ? angle : Math.PI - angle;
}
// Put more launch directions on each side of the critical photon orbit.
export function angleAt(t: number, critical: number) {
  const scale = critical * 1e-5,
    width = t < 0.5 ? critical : Math.PI - critical;
  const offset = scale * Math.expm1(Math.abs(2 * t - 1) * Math.log1p(width / scale));
  return critical + (t < 0.5 ? -offset : offset);
}
export function angleIndex(angle: number, critical: number) {
  const scale = critical * 1e-5,
    width = angle < critical ? critical : Math.PI - critical;
  const offset = Math.log1p(Math.abs(angle - critical) / scale) / Math.log1p(width / scale);
  return 0.5 * (1 + (angle < critical ? -offset : offset));
}
export interface PhotonTable {
  radius: number;
  critical: number;
  paths: Float32Array<ArrayBuffer>;
  excess: Float32Array<ArrayBuffer>;
}
let last: PhotonTable | undefined;
// In Rs units the Schwarzschild tortoise coordinate gives the exact time for a radial photon.
export function tortoise(radius: number) {
  return radius + Math.log(radius - 1);
}
// Interpolate the travel time after subtracting a smooth radial baseline.
// A sharp |Δr*| cusp would bias returning rays when source and observer share a radius.
export function radialTimeBaseline(deltaStar: number) {
  return Math.sqrt(1 + deltaStar * deltaStar) - 1;
}
export function photonTable(radius: number): PhotonTable {
  // Keep the critical curve accurate to a fraction of a display pixel while
  // reusing the same radial solutions when only camera orientation changes.
  const r = Math.max(1.0001, Math.round(radius * 10000) / 10000);
  if (last?.radius === r) return last;
  const critical = shadowAngle(r),
    paths = new Float32Array(photonAngles * stride),
    excess = new Float32Array(paths.length),
    startStar = tortoise(r);
  for (let row = 0; row < photonAngles; row++) {
    const base = row * stride;
    // An exactly radial ray never changes its polar angle. Store both
    // endpoints so an observer looking directly outward sees no artificial ring.
    if (row === 0 || row === photonAngles - 1) {
      paths.fill(row === 0 ? 1 : -1, base, base + stride);
      paths[base] = row === 0 ? -1 : 0;
      paths[base + 1] = 1 / r;
      excess.fill(1, base + 2, base + stride);
      continue;
    }
    const alpha = angleAt((row + (row < photonAngles / 2 ? 0 : 1)) / photonAngles, critical);
    const impact = (r * Math.sin(alpha)) / Math.sqrt(1 - 1 / r);
    const inverseImpact = 1 / impact;
    let angularTime = 0;
    let turnStar: number | undefined;
    let u = 1 / r,
      v = Math.cos(alpha) / impact;
    paths[base] = -1;
    paths[base + 1] = u;
    let k = 0;
    for (; k < photonSteps * 3; k++) {
      // Null geodesic in its plane, u=Rs/r, u''=3u²/2-u. The event radius
      // is interpolated within the step at infinity or the event horizon.
      const a = u * (1.5 * u - 1);
      const u2 = u + 0.5 * step * v,
        v2 = v + 0.5 * step * a,
        a2 = u2 * (1.5 * u2 - 1);
      const u3 = u + 0.5 * step * v2,
        v3 = v + 0.5 * step * a2,
        a3 = u3 * (1.5 * u3 - 1);
      const u4 = u + step * v3,
        v4 = v + step * a3,
        a4 = u4 * (1.5 * u4 - 1);
      const next = u + (step * (v + 2 * v2 + 2 * v3 + v4)) / 6;
      const nextV = v + (step * (a + 2 * a2 + 2 * a3 + a4)) / 6;
      if (k < photonSteps) {
        // dt/dφ - |dr*/dφ| = 1/(1/b + |du/dφ|). This equivalent of the
        // Schwarzschild null travel-time equation stays finite at the horizon and infinity.
        angularTime +=
          (step / 6) *
          (1 / (inverseImpact + Math.abs(v)) +
            2 / (inverseImpact + Math.abs(v2)) +
            2 / (inverseImpact + Math.abs(v3)) +
            1 / (inverseImpact + Math.abs(v4)));
        if (v * nextV < 0) {
          const fraction = v / (v - nextV);
          turnStar = tortoise(1 / (u + 0.5 * step * fraction * v));
        }
        const hit = base + 2 + k;
        if (next > 0 && next < 1) {
          // A turning ray covers the distance from the nearer endpoint to the turn twice.
          const endStar = tortoise(1 / next);
          const detour =
            turnStar === undefined
              ? 0
              : Math.max(0, Math.min(startStar, endStar) - turnStar, turnStar - Math.max(startStar, endStar));
          const radialDistance = Math.abs(startStar - endStar);
          // |x| - (sqrt(1+x²)-1), evaluated without subtracting two large times.
          const correction = 1 - 1 / (radialDistance + Math.sqrt(1 + radialDistance * radialDistance));
          excess[hit] = angularTime + 2 * detour + correction;
        } else {
          excess.fill(excess[hit - 1], hit, base + stride);
        }
      }
      v = nextV;
      if (next <= 0 || next >= 1) {
        if (next <= 0) paths[base] = step * (k + u / (u - next));
        if (k < photonSteps) {
          // Extrapolate one endpoint through the boundary. A ray that has
          // already escaped can no longer meet an emitting radius.
          paths[base + 2 + k] = next;
          paths.fill(next <= 0 ? -1 : 1, base + 3 + k, base + stride);
        }
        break;
      }
      if (k < photonSteps) paths[base + 2 + k] = next;
      u = next;
    }
  }
  return (last = { radius: r, critical, paths, excess });
}
export function pathRows(table: PhotonTable, angle: number) {
  const t = angleIndex(angle, table.critical) * photonAngles - (angle < table.critical ? 0 : 1);
  const lo = angle < table.critical ? 0 : photonAngles / 2,
    hi = lo + photonAngles / 2 - 1;
  return Math.max(lo, Math.min(hi, t));
}
export function photonValue(table: PhotonTable, row: number, phase?: number, field = table.paths) {
  const i = Math.floor(row),
    j = Math.min(photonAngles - 1, i + 1),
    fy = row - i;
  const x = phase === undefined ? 0 : 1 + Math.min(photonSteps, Math.max(0, phase / step));
  const ix = Math.floor(x),
    next = Math.min(stride - 1, ix + 1),
    fx = x - ix;
  const p = field;
  const a = p[i * stride + ix] + fx * (p[i * stride + next] - p[i * stride + ix]);
  const b = p[j * stride + ix] + fx * (p[j * stride + next] - p[j * stride + ix]);
  return a + fy * (b - a);
}

export const flareRadius = 4; // 8 GM/c²
export const flareOmega = Math.sqrt(0.5 / flareRadius ** 3);
export const flarePeakSeconds = 25 * 60;
export const flareAzimuth = 0.85; // Orbital longitude at peak emission, chosen for the exploration.
export const flareDurationSeconds = 90; // Gaussian sigma in Schwarzschild coordinate time.
export const nuclearClockLimit = 180 * 60;

export function flareArrivals(radius: number, elevation: number, bearing: number, bending: boolean) {
  const cosSeparation =
    Math.cos((elevation * Math.PI) / 180) * Math.cos((bearing * Math.PI) / 180 - flareAzimuth);
  const phase = Math.acos(Math.max(-1, Math.min(1, cosSeparation)));
  if (!bending) {
    const distance = Math.sqrt(
      Math.max(0, radius ** 2 + flareRadius ** 2 - 2 * radius * flareRadius * cosSeparation),
    );
    // A rectilinear segment can be occulted by the opaque horizon.
    const t =
      distance > 0
        ? Math.max(0, Math.min(1, (radius ** 2 - radius * flareRadius * cosSeparation) / distance ** 2))
        : 0;
    const nearest2 =
      radius ** 2 + 2 * t * (radius * flareRadius * cosSeparation - radius ** 2) + (t * distance) ** 2;
    const visible = nearest2 >= 1;
    const alpha = distance
      ? Math.acos(Math.max(-1, Math.min(1, (radius - flareRadius * cosSeparation) / distance)))
      : 0;
    return {
      direct: visible ? flarePeakSeconds + distance * horizonSeconds : null,
      directAngle: alpha,
      echo: null,
      echoAngle: null,
    };
  }
  const table = photonTable(radius);
  const radial = Math.abs(tortoise(radius) - tortoise(flareRadius));
  function arrival(phi: number) {
    if (phi < 1e-6)
      return { time: flarePeakSeconds + radial * horizonSeconds, angle: radius < flareRadius ? Math.PI : 0 };
    // Shoot from the observer to the same emission event on either side of the hole.
    // At a fixed swept angle, smaller launch angles probe smaller radii.
    let lo = 0,
      hi = Math.PI;
    for (let i = 0; i < 36; i++) {
      const mid = (lo + hi) / 2;
      if (photonValue(table, pathRows(table, mid), phi) > 1 / flareRadius) lo = mid;
      else hi = mid;
    }
    const angle = (lo + hi) / 2;
    const row = pathRows(table, angle);
    return {
      time:
        flarePeakSeconds +
        (radialTimeBaseline(radial) + photonValue(table, row, phi, table.excess)) * horizonSeconds,
      angle,
    };
  }
  const direct = arrival(phase),
    echo = arrival(2 * Math.PI - phase);
  return { direct: direct.time, directAngle: direct.angle, echo: echo.time, echoAngle: echo.angle };
}
