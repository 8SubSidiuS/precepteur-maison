import survey from './cassini-uvis-rings.json';

export const saturnRingSource = survey.source;
export const ringRadiusKm = 60268;
export const ringInnerEdge = survey.firstEdgeKm,
  ringStep = survey.stepKm;
const count = survey.count;
let depths: Float32Array | undefined;
function radialDepths() {
  if (depths) return depths;
  const raw = atob(survey.tau);
  depths = new Float32Array(count);
  for (let i = 0; i < count; i++)
    depths[i] = (raw.charCodeAt(2 * i) + 256 * raw.charCodeAt(2 * i + 1)) / survey.scale;
  return depths;
}
export function saturnNormalDepth(km: number) {
  const i = Math.floor((km - ringInnerEdge) / ringStep);
  return i >= 0 && i < count ? radialDepths()[i] : 0;
}

// Each level preserves averaged *light*, including gaps narrower than a
// pixel. Averaging optical depth here would make distant gaps disappear.
export const angularSteps = 48,
  atlasWidth = 1024;
const levels: { start: number; count: number }[] = [];
let total = 0;
for (let n = count; ; n = Math.ceil(n / 2)) {
  levels.push({ start: total, count: n });
  total += n;
  if (n === 1) break;
}
export const atlasHeight = Math.ceil(total / atlasWidth),
  ringLevels = levels;
const stride = atlasWidth * atlasHeight * 2;
const rows: Float32Array[] = [];
function opticalRow(j: number) {
  if (rows[j]) return rows[j];
  const row = new Float32Array(stride),
    tau = radialDepths();
  const mu = Math.max(0.0001, (j / angularSteps) ** 2);
  for (let i = 0; i < count; i++) {
    const slant = tau[i] / mu,
      transmission = Math.exp(-slant);
    row[2 * i] = -Math.expm1(-slant);
    row[2 * i + 1] = slant * transmission;
  }
  for (let l = 1; l < levels.length; l++) {
    const cur = levels[l],
      prev = levels[l - 1];
    for (let i = 0; i < cur.count; i++) {
      const at = 2 * (cur.start + i),
        a = 2 * (prev.start + 2 * i);
      const b = 2 * i + 1 < prev.count ? a + 2 : a;
      row[at] = 0.5 * (row[a] + row[b]);
      row[at + 1] = 0.5 * (row[a + 1] + row[b + 1]);
    }
  }
  return (rows[j] = row);
}
export function ringAtlasRow(i: number) {
  return opticalRow(i);
}
function atLevel(row: Float32Array, level: number, coord: number, ch: number) {
  const { start, count: n } = levels[level],
    x = coord / 2 ** level - 0.5,
    i = Math.floor(x),
    f = x - i;
  const a = i >= 0 && i < n ? row[2 * (start + i) + ch] : 0,
    b = i + 1 >= 0 && i + 1 < n ? row[2 * (start + i + 1) + ch] : 0;
  return a + (b - a) * f;
}
export function ringMoment(km: number, width: number, elevation: number, ch = 0) {
  const coord = (km - ringInnerEdge) / ringStep;
  if (coord < 0 || coord >= count) return 0;
  const lod = Math.min(levels.length - 1, Math.log2(Math.max(1, width / ringStep))),
    lo = Math.floor(lod),
    hi = Math.min(lo + 1, levels.length - 1);
  const angle = Math.sqrt(Math.min(1, Math.abs(elevation))) * angularSteps,
    j = Math.floor(angle);
  const read = (k: number) => {
    const row = opticalRow(k),
      a = atLevel(row, lo, coord, ch);
    return a + (atLevel(row, hi, coord, ch) - a) * (lod - lo);
  };
  const a = read(j);
  return a + (read(Math.min(angularSteps, j + 1)) - a) * (angle - j);
}
// Isotropic single scattering through a uniform plane-parallel layer.
// Reflection and transmission share the same normal opacity. The derivative
// stored alongside opacity is the finite limit for equal incidence and view.
export function saturnRingLight(km: number, width: number, viewZ: number, sunZ: number) {
  const mu = Math.max(0.0001, Math.abs(viewZ)),
    mu0 = Math.max(0.0001, Math.abs(sunZ));
  const opacity = ringMoment(km, width, mu);
  if (!opacity || !sunZ) return { opacity, light: 0 };
  let light: number;
  if (viewZ * sunZ >= 0) light = (mu0 / (mu + mu0)) * ringMoment(km, width, (mu * mu0) / (mu + mu0));
  else if (Math.abs(mu0 - mu) < 0.08 * Math.max(mu0, mu))
    light = (mu0 / (0.5 * (mu + mu0))) * ringMoment(km, width, 0.5 * (mu + mu0), 1);
  else light = (mu0 / (mu0 - mu)) * (opacity - ringMoment(km, width, mu0));
  return { opacity, light: Math.min(opacity, Math.max(0, light)) };
}
export function saturnSurfaceLight(
  x: number,
  y: number,
  z: number,
  sx: number,
  sy: number,
  sz: number,
  solarRadius: number,
  footprintKm = 0,
) {
  if (!sz) return 1;
  const t = -z / sz;
  if (t <= 0) return 1;
  const radius = Math.hypot(x + t * sx, y + t * sy) * ringRadiusKm;
  const penumbra = (2 * t * solarRadius * ringRadiusKm) / Math.max(0.001, Math.abs(sz));
  return 1 - ringMoment(radius, Math.max(footprintKm, penumbra), sz);
}

// A Lambertian globe spans a finite disk on the local ring horizon. Its
// projected solid angle above either face is theta - sin(theta)*cos(theta).
export function saturnShine(radius: number, phaseCos: number) {
  const sine = 1 / Math.max(1, radius),
    theta = Math.asin(sine),
    cos = Math.max(-1, Math.min(1, phaseCos));
  const phase = (Math.sqrt(1 - cos * cos) + (Math.PI - Math.acos(cos)) * cos) / Math.PI;
  return (0.47 * phase * (theta - sine * Math.sqrt(1 - sine * sine))) / Math.PI;
}
