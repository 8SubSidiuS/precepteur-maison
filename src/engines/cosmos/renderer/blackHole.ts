import type { Vec3 } from '../types';
import { dot3, cross3, norm3, scale3 } from '../physics/ephemeris';
import {
  flareAzimuth,
  flareDurationSeconds,
  flareOmega,
  flarePeakSeconds,
  flareRadius,
  horizonSeconds,
  pathRows,
  photonTable,
  photonValue,
  radialTimeBaseline,
  tortoise,
} from '../physics/schwarzschild';
import type { GalaxyView } from './galaxySky';
import {
  flowWidth,
  flowHeight,
  skyWidth,
  skyHeight,
  nuclearFlowLevels,
  nuclearSkyLevels,
} from './nuclearSky';
import { nuclearEye, toNucleus } from './sgrFlight';

export interface NuclearView {
  plasma: boolean;
  seconds: number;
  bending: boolean;
  flare?: boolean;
}
export function lensFrame(view: GalaxyView) {
  const eye = nuclearEye(view.eye),
    r = norm3(eye);
  return {
    r,
    observer: scale3(eye, 1 / r),
    right: toNucleus(view.right),
    up: toNucleus(view.up),
    back: toNucleus(view.front),
  };
}
const tau = 2 * Math.PI,
  logSpan = Math.log(6);
function sample(
  tex: Uint8Array,
  w: number,
  h: number,
  u: number,
  v: number,
  out: Float64Array,
  channels: number,
) {
  const x = (u - Math.floor(u)) * w - 0.5,
    y = Math.max(0, Math.min(h - 1, v * h - 0.5));
  const i = Math.floor(x),
    j = Math.floor(y),
    a = x - i,
    b = y - j;
  const nextRow = j < h - 1 ? 4 * w : 0;
  const k = 4 * (j * w + ((i + w) % w)),
    l = 4 * (j * w + ((i + 1) % w));
  for (let c = 0; c < channels; c++)
    out[c] =
      ((1 - b) * (tex[k + c] * (1 - a) + tex[l + c] * a) +
        b * (tex[k + nextRow + c] * (1 - a) + tex[l + nextRow + c] * a)) /
      255;
}
// A moving camera never needs a screen-space cache. Allocate one only when
// the same projection renders again (for example while the plasma clock runs).
let previousProjection = '';
let cachedStarlight: Float32Array | undefined;
export function paintBlackHole(view: GalaxyView, model: NuclearView) {
  const frame = lensFrame(view),
    { r, observer: o, right, up, back } = frame;
  const table = photonTable(r),
    skyLevels = nuclearSkyLevels(),
    levels = nuclearFlowLevels();
  const rgb = new Float64Array(3),
    value = new Float64Array(3),
    blend = new Float64Array(3),
    accumulated = new Float64Array(3),
    out = new Uint8ClampedArray(view.width * view.height * 4);
  const projection = [
    view.width,
    view.height,
    view.cx,
    view.cy,
    view.focal,
    r,
    ...o,
    ...right,
    ...up,
    ...back,
    model.bending,
  ].join('/');
  if (projection !== previousProjection) {
    previousProjection = projection;
    cachedStarlight = undefined;
  } else if (!cachedStarlight) {
    cachedStarlight = new Float32Array(3 * view.width * view.height).fill(-1);
  }
  const starlight = cachedStarlight,
    beam = new Float64Array(3);
  const observerTime = model.seconds / horizonSeconds;
  const observerStar = tortoise(r);
  function trace(ax: number, ay: number, pixel = -1) {
    const inv = 1 / Math.hypot(1, ax, ay);
    const ray: Vec3 = [
      (ax * right[0] + ay * up[0] - back[0]) * inv,
      (ax * right[1] + ay * up[1] - back[1]) * inv,
      (ax * right[2] + ay * up[2] - back[2]) * inv,
    ];
    const mu = Math.max(-1, Math.min(1, dot3(ray, o))),
      alpha = Math.acos(-mu),
      radial = Math.sqrt(Math.max(0, 1 - mu * mu));
    const b: Vec3 =
      radial > 1e-8
        ? [(ray[0] - mu * o[0]) / radial, (ray[1] - mu * o[1]) / radial, (ray[2] - mu * o[2]) / radial]
        : right;
    const impact = (r * radial) / Math.sqrt(1 - 1 / r),
      row = pathRows(table, alpha),
      nextRow = pathRows(table, Math.min(Math.PI, alpha + inv / view.focal));
    const capturedFlat = mu < 0 && r * radial < 1;
    const escape = model.bending ? photonValue(table, row) : capturedFlat ? -1 : Math.PI - alpha;
    const flatLimit = capturedFlat ? Math.asin(r * radial) - alpha : Math.PI - alpha;
    let trans = 1;
    rgb.fill(0);
    if (model.plasma) {
      let phi = Math.atan2(-o[2], b[2]);
      if (phi <= 0) phi += Math.PI;
      const lambda = -impact * cross3(o, b)[2];
      for (let bend = 0; bend < 4; bend++, phi += Math.PI) {
        if ((escape >= 0 && phi > escape) || (!model.bending && phi > flatLimit)) break;
        const u = model.bending
          ? photonValue(table, row, phi)
          : Math.sin(alpha + phi) / Math.max(1e-8, r * radial);
        if (u <= 1 / 18 || u >= 1 / 3) continue;
        const radius = 1 / u,
          c = Math.cos(phi),
          s = Math.sin(phi);
        const az = Math.atan2(o[1] * c + b[1] * s, o[0] * c + b[0] * s);
        const chord = Math.sqrt(Math.max(0, r * r + radius * radius - 2 * r * radius * c));
        const flightTime = model.bending
          ? radialTimeBaseline(observerStar - tortoise(radius)) + photonValue(table, row, phi, table.excess)
          : chord;
        const emissionTime = observerTime - flightTime;
        const omega = Math.sqrt(0.5 * u * u * u);
        const cosine = Math.abs(-o[2] * s + b[2] * c) * impact * u * Math.sqrt(1 - u);
        // Filter the projected circumference and radial texture coordinates.
        // The change of inverse radius between neighbouring geodesics also
        // resolves strong minification in the higher-order disk images.
        const apparent = (chord * u * inv) / view.focal;
        const radialSpread = Math.max(
          apparent / Math.max(0.07, cosine),
          model.bending ? Math.abs(photonValue(table, nextRow, phi) - u) / u : 0,
        );
        const texels = Math.max(
          (radialSpread * flowHeight) / logSpan,
          (flowWidth / tau) * (apparent + 1.5 * Math.abs(emissionTime) * omega * radialSpread),
        );
        const lod = Math.max(0, Math.min(levels.length - 1, Math.log2(Math.max(1, texels))));
        const level = Math.floor(lod),
          uTex = (az - emissionTime * omega) / tau,
          vTex = Math.log(radius / 3) / logSpan;
        sample(levels[level], flowWidth >> level, flowHeight >> level, uTex, vTex, value, 2);
        if (lod > level) {
          sample(
            levels[level + 1],
            flowWidth >> (level + 1),
            flowHeight >> (level + 1),
            uTex,
            vTex,
            blend,
            2,
          );
          for (let ch = 0; ch < 2; ch++) value[ch] += (lod - level) * (blend[ch] - value[ch]);
        }
        const g = Math.sqrt((1 - 1.5 * u) / (1 - 1 / r)) / (1 - omega * lambda);
        const edge = Math.min(1, (radius - 3) * 1.6) * Math.min(1, (18 - radius) / 5);
        const emiss = edge * (3.7 * u) ** 2.45 * (0.12 + 5.3 * value[0] ** 2.7);
        const absorb = 1 - Math.exp((-0.8 * edge * (0.6 + 0.9 * value[0])) / Math.max(0.19, cosine));
        const boost = trans * g ** 3;
        const intensity = boost * absorb * emiss * (model.flare ? 0.24 : 3.6);
        const heat = Math.min(1, Math.sqrt(3 * u) * (0.48 + 0.62 * value[1]) * Math.sqrt(g));
        rgb[0] += intensity * 1.38;
        rgb[1] += intensity * (0.18 + 0.59 * heat);
        rgb[2] += intensity * (0.028 + 0.51 * heat ** 3);
        if (model.flare) {
          // Smooth pulse from a compact orbiting zone. Emission is optically thin in
          // this variable-light view, so the receding image can cross the foreground disk.
          const elapsed = emissionTime - flarePeakSeconds / horizonSeconds;
          const arc = az - flareAzimuth - elapsed * flareOmega;
          const strength = Math.exp(
            -0.5 * ((radius - flareRadius) / 0.48) ** 2 -
              (1 - Math.cos(arc)) / 0.09 -
              0.5 * ((elapsed * horizonSeconds) / flareDurationSeconds) ** 2,
          );
          const filaments = 0.18 + 3.8 * value[0] ** 3 + 1.6 * value[1] ** 3;
          const light = 9 * boost * strength * filaments;
          rgb[0] += light;
          rgb[1] += light * 0.82;
          rgb[2] += light * 0.65;
        }
        trans *= 1 - absorb * (model.flare ? 0.18 : 1);
      }
    }
    if (escape >= 0 && trans > 0.001) {
      if (starlight && pixel >= 0 && starlight[pixel] >= 0) {
        for (let ch = 0; ch < 3; ch++) rgb[ch] += trans * starlight[pixel + ch];
        return alpha;
      }
      beam.fill(0);
      const c = Math.cos(escape),
        s = Math.sin(escape);
      const dx = o[0] * c + b[0] * s,
        dy = o[1] * c + b[1] * s,
        dz = o[2] * c + b[2] * s;
      const uSky = 0.5 + Math.atan2(dy, dx) / tau,
        vSky = 0.5 + Math.asin(Math.max(-1, Math.min(1, dz))) / Math.PI;
      const dAlpha = inv / view.focal;
      const radialStep =
        model.bending && alpha + dAlpha < Math.PI ? photonValue(table, nextRow) - escape : -dAlpha;
      const lateralStep = radial > 1e-6 ? (s * dAlpha) / radial : dAlpha;
      // The two orthogonal sky derivatives of a Schwarzschild ray are the changes
      // in its bending plane and around that plane. Convert them to map texels.
      const cosLat = Math.max(1e-6, Math.hypot(dx, dy));
      const normal = cross3(o, b);
      const longitude = skyWidth / (tau * cosLat * cosLat),
        latitude = skyHeight / (Math.PI * cosLat);
      const axU = radialStep * normal[2] * longitude;
      const axV = radialStep * (-o[2] * s + b[2] * c) * latitude;
      const ayU = lateralStep * (dx * normal[1] - dy * normal[0]) * longitude;
      const ayV = lateralStep * normal[2] * latitude;
      const radialLength = Math.hypot(axU, axV),
        lateralLength = Math.hypot(ayU, ayV);
      const major = Math.max(radialLength, lateralLength, 1);
      const minor = Math.max(1, Math.abs(axU * ayV - ayU * axV) / major, major / 8);
      const lod = Math.min(skyLevels.length - 1, Math.log2(minor)),
        level = Math.floor(lod);
      const count = Math.min(8, Math.ceil(major / minor));
      const du = (radialLength >= lateralLength ? axU : ayU) / (skyWidth * count);
      const dv = (radialLength >= lateralLength ? axV : ayV) / (skyHeight * count);
      for (let tap = 0; tap < count; tap++) {
        const offset = tap + 0.5 - count / 2,
          u = uSky + du * offset,
          v = vSky + dv * offset;
        sample(
          skyLevels[level],
          Math.max(1, skyWidth >> level),
          Math.max(1, skyHeight >> level),
          u,
          v,
          value,
          3,
        );
        if (lod > level)
          sample(
            skyLevels[level + 1],
            Math.max(1, skyWidth >> (level + 1)),
            Math.max(1, skyHeight >> (level + 1)),
            u,
            v,
            blend,
            3,
          );
        for (let ch = 0; ch < 3; ch++) {
          const irradiance = value[ch] ** 2;
          beam[ch] +=
            (1 / count) *
            (lod > level ? irradiance + (lod - level) * (blend[ch] ** 2 - irradiance) : irradiance);
        }
      }
      for (let ch = 0; ch < 3; ch++) {
        const radiance = Math.fround(beam[ch]);
        if (starlight && pixel >= 0) starlight[pixel + ch] = radiance;
        rgb[ch] += trans * radiance;
      }
    }
    return alpha;
  }
  const critical = model.bending ? table.critical : Math.asin(1 / r);
  for (let y = 0; y < view.height; y++)
    for (let x = 0; x < view.width; x++) {
      const ax = (x + 0.5 - view.cx) / view.focal,
        ay = (view.cy - y - 0.5) / view.focal;
      const alpha = trace(ax, ay, 3 * (y * view.width + x));
      if (model.plasma && Math.abs(alpha - critical) < 1.6 / view.focal) {
        accumulated.fill(0);
        for (const dx of [-0.25, 0.25])
          for (const dy of [-0.25, 0.25]) {
            trace(ax + dx / view.focal, ay + dy / view.focal);
            for (let k = 0; k < 3; k++) accumulated[k] += rgb[k] * 0.25;
          }
        rgb.set(accumulated);
      }
      const k = 4 * (y * view.width + x);
      for (let ch = 0; ch < 3; ch++) out[k + ch] = 255 * Math.sqrt(1 - Math.exp(-rgb[ch]));
      out[k + 3] = 255;
    }
  return out;
}
