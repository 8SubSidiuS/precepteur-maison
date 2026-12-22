import background from './dr21-south-gas.json';
import rows from './dr21-south-fibres.json';
import { DEG_TO_RAD } from '../physics/constants';
import { add3, cross3, dot3, norm3, scale3, sub3 } from '../physics/ephemeris';
import type { Vec3 } from '../types';
import { pointOnFibre, type FibrePath } from './dustFibres';
import { drawGasKnots, type GasKnot, type GasView } from './gasKnots';
import { cygnusNursery } from './measuredNurseries';
import { auPerLightYear, equatorialToFlight, galacticBodies } from './planetFlight';

// Figure 4 (right) and Table 3, https://doi.org/10.3847/1538-3881/ae33bd.
// DR21 South Filament, H13CO+ spines 1–22. Samples: east and north in arcseconds
// from J2000 20h39m00s, +42°10′00″, then relative grey level near the spine.
const ra = (20 + 39 / 60) * 15 * DEG_TO_RAD;
const dec = (42 + 10 / 60) * DEG_TO_RAD;
const away = equatorialToFlight([Math.cos(ra) * Math.cos(dec), Math.sin(ra) * Math.cos(dec), Math.sin(dec)]);
const east = equatorialToFlight([-Math.sin(ra), Math.cos(ra), 0]);
const north = cross3(away, east);
const distanceAu = cygnusNursery.distanceLy * auPerLightYear;
const arcsec = DEG_TO_RAD / 3600;
const auPerArcsec = distanceAu * Math.tan(arcsec);
const origin = scale3(away, distanceAu);
const originOffset = sub3(origin, galacticBodies['milky-way'].position);
const pcPerArcsecInPaper = 1400 * Math.tan(arcsec);
export const southBeamArcsec = Math.sqrt(4.4 * 3.8);
// In the comparison view celestial north is up and east is left, as in Fig. 4.
const faceYaw = Math.atan2(-away[1], -away[0]);
const level: Vec3 = [-Math.sin(faceYaw), Math.cos(faceYaw), 0];
const vertical = cross3(scale3(away, -1), level);
export const southRadioView = {
  yaw: faceYaw,
  roll: Math.atan2(-dot3(north, level), dot3(north, vertical)),
  pitch: Math.asin(-away[2]),
  near: 2.6 * southBeamArcsec * auPerArcsec,
  far: 1300 * auPerArcsec,
};

export const southFibres = rows.map(({ id, widthPc, lengthPc, samples }) => {
  // The reported widths are near the line beam. Represent the apparent
  // emitting spine with a round cross-section at least one effective beam wide.
  const widthArcsec = Math.max(southBeamArcsec, widthPc / pcPerArcsecInPaper);
  const sigma = widthArcsec * auPerArcsec / Math.sqrt(8 * Math.LN2);
  const skyLengths = [0];
  for (let i = 1; i < samples.length; i++) {
    const dx = samples[i][0] - samples[i - 1][0], dy = samples[i][1] - samples[i - 1][1];
    skyLengths.push(skyLengths[i - 1] + Math.hypot(dx, dy));
  }
  const projectedLength = skyLengths[skyLengths.length - 1];
  const points = samples.map(([x, y], i) => {
    // A fixed, gentle depth excursion of order one beam. Doppler velocity
    // does not give a distance. Perspective from the Sun preserves the trace.
    const phase = id + 3.7 * skyLengths[i] / projectedLength;
    const z = southBeamArcsec * (0.75 * Math.sin(1.7 * id) + 0.6 * Math.sin(phase)) * auPerArcsec;
    const angularScale = auPerArcsec * (1 + z / distanceAu);
    return add3(scale3(away, z), add3(scale3(east, x * angularScale), scale3(north, y * angularScale)));
  });
  const distances = [0];
  for (let i = 1; i < points.length; i++) distances.push(distances[i - 1] + norm3(sub3(points[i], points[i - 1])));
  const length = distances[distances.length - 1];
  const path: FibrePath = { points, fractions: distances.map(d => d / length), length, entry: 0.47 };
  const knots: GasKnot[] = [];
  const selected: GasKnot[] = [];
  // Equal arc-length sampling preserves column brightness through bends. The
  // midpoint quadrature interval is finer than sigma, including at the tips.
  const count = Math.ceil(length / (0.65 * sigma));
  const weight = length / (count * sigma * Math.sqrt(2 * Math.PI));
  let segment = 0;
  for (let i = 0; i < count; i++) {
    const fraction = (i + 0.5) / count;
    while (segment < points.length - 2 && path.fractions[segment + 1] < fraction) segment++;
    const t = (fraction - path.fractions[segment]) / (path.fractions[segment + 1] - path.fractions[segment]);
    const signal = (1 - t) * samples[segment][2] + t * samples[segment + 1][2];
    const power = weight * signal / 70;
    const knot: GasKnot = {
      center: pointOnFibre(path, fraction), axis: [0, 0, 0], length: 0,
      width: sigma, light: scale3([0.32, 0.63, 0.86], power),
    };
    knots.push(knot);
    selected.push({ ...knot, light: scale3([1.35, 0.75, 0.30], power) });
  }
  return { id, widthPc, lengthPc, path, widthArcsec, knots, selected, distance: 1.65 * length + 2 * sigma };
});

// The fainter emission around the spines is a sparse fit to the grey map
// after subtracting the spines. Every term is a 3D Gaussian
// broader than the effective beam. Each record contains east, north, transverse
// sigma, excess axis (east, north), and peak grey level. Angles are in arcseconds.
// The unknown depth follows nearby spine samples.
const samples = southFibres.flatMap((fibre, i) => fibre.path.points.map((point, j) => ({
  x: rows[i].samples[j][0], y: rows[i].samples[j][1], z: dot3(point, away),
})));
function interpolatedDepth(x: number, y: number) {
  let sum = 0, weightedDepth = 0;
  for (const sample of samples) {
    const d2 = (sample.x - x) ** 2 + (sample.y - y) ** 2;
    const proximity = 1 / (d2 + southBeamArcsec ** 2) ** 2;
    weightedDepth += proximity * sample.z;
    sum += proximity;
  }
  return weightedDepth / sum;
}
const surroundings: GasKnot[] = background.map(([x, y, sigma, axisEast, axisNorth, signal]) => {
  const z = interpolatedDepth(x, y);
  const unit = auPerArcsec * (1 + z / distanceAu);
  const depthSpan = (interpolatedDepth(x + axisEast, y + axisNorth) - interpolatedDepth(x - axisEast, y - axisNorth)) / 2;
  const axis = add3(scale3(away, depthSpan), add3(scale3(east, axisEast * unit), scale3(north, axisNorth * unit)));
  return {
    center: add3(scale3(away, z), add3(scale3(east, x * unit), scale3(north, y * unit))),
    axis, width: sigma * auPerArcsec, length: norm3(axis),
    light: scale3([0.47, 0.57, 0.66], signal / 70),
  };
});

// The comparison is in the published sky plane. The closest point on a
// neighbour is only proposed to the rider, never used to steer automatically.
export function southNeighbourAt(fibre: (typeof southFibres)[number], fraction: number) {
  const p = pointOnFibre(fibre.path, fraction);
  const unit = auPerArcsec * (1 + dot3(p, away) / distanceAu);
  const x = dot3(p, east) / unit, y = dot3(p, north) / unit;
  let best = southBeamArcsec ** 2;
  let neighbour: { id: number; fraction: number } | null = null;
  for (const [k, row] of rows.entries()) {
    if (row.id === fibre.id) continue;
    const { fractions } = southFibres[k].path;
    for (let j = 1; j < row.samples.length; j++) {
      const [x0, y0] = row.samples[j - 1];
      const dx = row.samples[j][0] - x0, dy = row.samples[j][1] - y0;
      const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy)));
      const d2 = (x - x0 - t * dx) ** 2 + (y - y0 - t * dy) ** 2;
      if (d2 < best) {
        best = d2;
        neighbour = { id: row.id, fraction: fractions[j - 1] + t * (fractions[j] - fractions[j - 1]) };
      }
    }
  }
  return neighbour;
}

export function southFibreOffset(point: Vec3) {
  return add3(originOffset, point);
}
export function drawSouthFibres(light: Float32Array, view: GasView, selectedId: number, isolated = false) {
  const fromEye = sub3(origin, view.eye);
  if (!isolated) drawGasKnots(light, view, fromEye, surroundings, 1);
  for (const fibre of southFibres) {
    if (isolated && fibre.id !== selectedId) continue;
    drawGasKnots(light, view, fromEye, fibre.id === selectedId ? fibre.selected : fibre.knots, 1);
  }
}
