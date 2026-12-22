import { visibleSolarDisc } from './solarPhotosphere';
import { DEG_TO_RAD, AU_METERS, EARTH_MEAN_RADIUS_M, SUN_NOMINAL_RADIUS_M } from './constants';

// Lengths in km. Clear-air RGB approximation (680, 550, 440 nm), following
// https://ebruneton.github.io/precomputed_atmospheric_scattering/atmosphere/demo/demo.cc.html
export const RADIUS_KM = EARTH_MEAN_RADIUS_M / 1000;
export const ATMOSPHERE_KM = 80;
const top = RADIUS_KM + ATMOSPHERE_KM;
const rayleigh = [0.005802, 0.013558, 0.0331];
const ozone = [0.00065, 0.001881, 0.000085];
const mieExtinction = 0.00444;
const mieScattering = 0.9 * mieExtinction;
const g = 0.8;
export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

function horizonCosine(h: number) {
  return -Math.sqrt(h * (2 * RADIUS_KM + h)) / (RADIUS_KM + h);
}

/** Geometric clearance of the centre of the Sun above the horizon seen
 * from heightKm, expressed in apparent solar radii. Straight rays. */
export function solarClearanceInRadii(altitudeDeg: number, heightKm: number, solarRadiusDeg: number) {
  const dipDeg = -Math.asin(horizonCosine(heightKm)) / DEG_TO_RAD;
  return (altitudeDeg + dipDeg) / solarRadiusDeg;
}

function chordToSpace(h: number, mu: number) {
  const r = RADIUS_KM + h;
  const shell = (ATMOSPHERE_KM - h) * (top + r);
  const b = r * mu;
  return Math.sqrt(b * b + shell) - b;
}

// Triangular ozone profile, zero outside 10–40 km, peak at 25 km.
function ozoneDensity(h: number) {
  return Math.max(0, 1 - Math.abs(h - 25) / 15);
}

function columns(h: number, mu: number) {
  const r = RADIUS_KM + h;
  const end = chordToSpace(h, mu);
  let air = 0,
    aerosol = 0,
    absorber = 0;
  // Quadratic spacing resolves the dense first kilometre at steep view angles.
  for (let i = 0; i < 64; i++) {
    const step = (end * (2 * i + 1)) / 4096;
    const t = (end * (i * i + i + 0.5)) / 4096;
    const altitude = Math.sqrt(r * r + t * (t + 2 * r * mu)) - RADIUS_KM;
    air += Math.exp(-altitude / 8) * step;
    aerosol += Math.exp(-altitude / 1.2) * step;
    absorber += ozoneDensity(altitude) * step;
  }
  return [air, aerosol, absorber];
}

export function molecularColumn(h: number, mu: number) {
  return mu < horizonCosine(h) ? Infinity : columns(h, mu)[0];
}

const heights = 49,
  angles = 161;
let transmittance: Float32Array | undefined;
function transmissionTable() {
  if (transmittance) return transmittance;
  const data = new Float32Array(heights * angles * 3);
  for (let y = 0; y < heights; y++) {
    const h = ATMOSPHERE_KM * (y / (heights - 1)) ** 2;
    const horizon = horizonCosine(h);
    for (let x = 0; x < angles; x++) {
      const mu = horizon + (1 - horizon) * (x / (angles - 1)) ** 2;
      const [air, dust, absorber] = columns(h, mu);
      for (let c = 0; c < 3; c++)
        data[3 * (y * angles + x) + c] = Math.exp(
          -air * rayleigh[c] - dust * mieExtinction - absorber * ozone[c],
        );
    }
  }
  transmittance = data;
  return data;
}

export function atmosphereLayer(h: number) {
  const y = Math.sqrt(clamp01(h / ATMOSPHERE_KM)) * (heights - 1);
  const row = Math.min(heights - 2, Math.floor(y));
  const horizon = horizonCosine(h);
  const solarHalfWidth = (SUN_NOMINAL_RADIUS_M / AU_METERS) * Math.sqrt(1 - horizon * horizon);
  return { horizon, solarHalfWidth, offset: 3 * row * angles, fy: y - row };
}

type Layer = ReturnType<typeof atmosphereLayer>;
/** RGB fraction of a collimated beam reaching space. Use horizon-relative
 * coordinates so interpolation never mixes a blocked ray into a clear one. */
export function transmit(layer: Layer, mu: number, rgb: Float64Array) {
  if (mu < layer.horizon) {
    rgb.fill(0);
    return;
  }
  const data = transmittance ?? transmissionTable();
  const x = Math.sqrt(clamp01((mu - layer.horizon) / (1 - layer.horizon))) * (angles - 1);
  const col = Math.min(angles - 2, Math.floor(x)),
    fx = x - col;
  const a = layer.offset + 3 * col,
    b = a + 3 * angles;
  for (let c = 0; c < 3; c++) {
    const near = data[a + c] + fx * (data[a + 3 + c] - data[a + c]);
    const far = data[b + c] + fx * (data[b + 3 + c] - data[b + c]);
    rgb[c] = near + layer.fy * (far - near);
  }
}

/** Uniform solar disc at 1 AU. Near Earth's geometric shadow, integrate the
 * exposed circular segment and sample extinction at its light centroid. */
export function solarBeam(layer: Layer, mu: number, rgb: Float64Array) {
  const d = (mu - layer.horizon) / layer.solarHalfWidth;
  if (d <= -1) {
    rgb.fill(0);
    return mu;
  }
  if (d >= 1) {
    transmit(layer, mu, rgb);
    return mu;
  }
  const chord = Math.sqrt(1 - d * d);
  const visible = visibleSolarDisc(d);
  const centroid = mu + (layer.solarHalfWidth * (2 / (3 * Math.PI)) * chord ** 3) / visible;
  transmit(layer, centroid, rgb);
  for (let c = 0; c < 3; c++) rgb[c] *= visible;
  return centroid;
}

export const rayleighPhase = (cosine: number) => (3 / 16) * (1 + cosine * cosine);
// Henyey–Greenstein, scaled by pi like the molecular phase (Lambert reference).
export function aerosolPhase(cosine: number) {
  return (1 - g * g) / (4 * (1 + g * g - 2 * g * cosine) ** 1.5);
}

/** A straight line from a surface/limb reference point to space. Coefficients
 * include extinction between each scattering volume and the receiving eye.
 * The eye can be on the surface (sky) or outside the atmosphere (planet). */
export function scatteringPath(h: number, mu: number, eyeInSpace: boolean, wholeChord = false) {
  const r = RADIUS_KM + h;
  const end = chordToSpace(h, mu),
    start = wholeChord ? -end : 0;
  const path = [];
  const depth = new Float64Array(3);
  const eye = new Float64Array(3);
  const count = 32;
  for (let j = 0; j < count; j++) {
    const a = j / count,
      b = (j + 1) / count;
    const t0 = start + (end - start) * (wholeChord ? a : a * a);
    const t1 = start + (end - start) * (wholeChord ? b : b * b);
    const t = (t0 + t1) / 2,
      step = t1 - t0;
    const radius = Math.sqrt(r * r + t * (t + 2 * r * mu));
    const height = Math.max(0, radius - RADIUS_KM);
    const layer = atmosphereLayer(height);
    const air = step * Math.exp(-height / 8),
      dust = step * Math.exp(-height / 1.2);
    if (eyeInSpace) transmit(layer, (r * mu + t) / radius, eye);
    const molecular = new Float64Array(3),
      aerosol = new Float64Array(3);
    for (let c = 0; c < 3; c++) {
      const tau = air * rayleigh[c] + dust * mieExtinction + step * ozoneDensity(height) * ozone[c];
      const visibility = eyeInSpace ? eye[c] : Math.exp(-depth[c] - tau / 2);
      molecular[c] = visibility * air * rayleigh[c];
      aerosol[c] = visibility * dust * mieScattering;
      depth[c] += tau;
    }
    const hy = Math.sqrt(clamp01(height / ATMOSPHERE_KM)) * (sourceHeights - 1);
    const iy = Math.min(sourceHeights - 2, Math.floor(hy));
    path.push({
      sourceRow: iy * sourceAngles * 3,
      sourceFy: hy - iy,
      radial: r / radius,
      along: t / radius,
      layer,
      molecular,
      aerosol,
    });
  }
  return path;
}

type Path = ReturnType<typeof scatteringPath>;
/** Outputs phase-independent Rayleigh and aerosol integrals in adjacent RGB triplets. */
export function scatter(
  path: Path,
  muSun: number,
  raySunDot: number,
  result: Float64Array,
  beam: Float64Array,
) {
  result.fill(0);
  for (const point of path) {
    const mu = point.radial * muSun + point.along * raySunDot;
    if (mu <= point.layer.horizon - point.layer.solarHalfWidth) continue;
    solarBeam(point.layer, mu, beam);
    for (let c = 0; c < 3; c++) {
      result[c] += beam[c] * point.molecular[c];
      result[c + 3] += beam[c] * point.aerosol[c];
    }
  }
}

export function skyRadiance(
  path: Path,
  muSun: number,
  viewSunDot: number,
  result: Float64Array,
  beam: Float64Array,
) {
  scatter(path, muSun, viewSunDot, result, beam);
  const molecular = rayleighPhase(viewSunDot),
    aerosol = aerosolPhase(viewSunDot);
  for (let c = 0; c < 3; c++) result[c] = result[c] * molecular + result[c + 3] * aerosol;
  secondScatter(path, muSun, viewSunDot, beam);
  for (let c = 0; c < 3; c++) result[c] += beam[c];
}

const sourceHeights = 11,
  sourceAngles = 79;
let diffuseSource: Float32Array | undefined;
/** Approximate the source for a second scattering event by the mean incoming
 * first-order sky radiance. Equal solid-angle quadrature over the upper
 * hemisphere, zero lower boundary radiance. Angular redistribution at the
 * second event is isotropic. The first event retains both phase functions. */
function diffuseSourceTable() {
  if (diffuseSource) return diffuseSource;
  const field = new Float32Array(sourceHeights * sourceAngles * 3);
  const rgb = new Float64Array(6),
    beam = new Float64Array(3);
  const az = Array.from({ length: 8 }, (_, i) => Math.cos((Math.PI * (i + 0.5)) / 8));
  for (let y = 0; y < sourceHeights; y++) {
    const h = ATMOSPHERE_KM * (y / (sourceHeights - 1)) ** 2;
    for (let k = 0; k < 8; k++) {
      const up = (k + 0.5) / 8,
        side = Math.sqrt(1 - up * up),
        path = scatteringPath(h, up, false);
      for (let x = 0; x < sourceAngles; x++) {
        const u = (2 * x) / (sourceAngles - 1) - 1,
          mu = u * Math.abs(u);
        const horizontal = side * Math.sqrt(1 - mu * mu);
        const idx = 3 * (y * sourceAngles + x);
        for (const a of az) {
          const angle = up * mu + horizontal * a;
          scatter(path, mu, angle, rgb, beam);
          const pr = rayleighPhase(angle),
            pm = aerosolPhase(angle);
          for (let c = 0; c < 3; c++)
            field[idx + c] += (0.5 * (rgb[c] * pr + rgb[c + 3] * pm)) / (8 * az.length);
        }
      }
    }
  }
  diffuseSource = field;
  return field;
}

export function secondScatter(path: Path, muSun: number, raySunDot: number, rgb: Float64Array) {
  const field = diffuseSource ?? diffuseSourceTable();
  rgb.fill(0);
  for (const sample of path) {
    const mu = sample.radial * muSun + sample.along * raySunDot;
    const gx = (0.5 + 0.5 * Math.sign(mu) * Math.sqrt(Math.min(1, Math.abs(mu)))) * (sourceAngles - 1);
    const ix = Math.min(sourceAngles - 2, Math.floor(gx)),
      fx = gx - ix;
    const a = sample.sourceRow + ix * 3,
      b = a + sourceAngles * 3;
    for (let c = 0; c < 3; c++) {
      const lower = field[a + c] + fx * (field[a + 3 + c] - field[a + c]);
      const upper = field[b + c] + fx * (field[b + 3 + c] - field[b + c]);
      rgb[c] += (lower + sample.sourceFy * (upper - lower)) * (sample.molecular[c] + sample.aerosol[c]);
    }
  }
}

/** Cosine-weighted hemispherical integral of sky radiance divided by pi.
 * This illuminates a diffuse surface even after direct sunlight disappears. */
export function skylightSampler(h: number) {
  const paths = Array.from({ length: 8 }, (_, i) => {
    const mu = Math.sqrt((i + 0.5) / 8);
    return { mu, horizontal: Math.sqrt(1 - mu * mu), path: scatteringPath(h, mu, false) };
  });
  const azimuths = Array.from({ length: 12 }, (_, i) => Math.cos((Math.PI * (i + 0.5)) / 12));
  const value = new Float64Array(6),
    beam = new Float64Array(3);
  return (muSun: number) => {
    const rgb = new Float64Array(3);
    const horizontal = Math.sqrt(Math.max(0, 1 - muSun * muSun));
    for (const { mu, horizontal: viewHorizontal, path } of paths)
      for (const az of azimuths) {
        skyRadiance(path, muSun, mu * muSun + horizontal * viewHorizontal * az, value, beam);
        for (let c = 0; c < 3; c++) rgb[c] += value[c] / (paths.length * azimuths.length);
      }
    return rgb;
  };
}
