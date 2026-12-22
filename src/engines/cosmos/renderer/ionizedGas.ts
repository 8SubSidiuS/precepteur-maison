import {
  fibreDetailWeight,
  fibreTexels,
  skinTexels,
  addSkin,
  skinLevels,
  skinSteps,
  fibreClip,
  fibreLevels,
  sampleFibres,
  fibreExtinction,
  dustScatterGain,
  fibreMaxLod,
} from './dustFibres';
import { sampleVolume as sample } from './volumeSample';
import { globuleObserver, globuleVolume, globuleSize, globuleClip, globuleLamp } from './molecularGlobules';
import { resolveCloudWall } from './cloudWall';
import { dr21Profile } from './dr21Ridge';
import { ridgeAxes, ridgeLamp } from './measuredNurseries';
import { noise, terrain } from './terrainNoise';
import { seededAtlasRandom } from '../galaxies/atlas-populations';
import type { Vec3 } from '../types';
import type { DiskView } from './galaxyLights';

const resolution = 64;
// The observed field spans almost 39 arcminutes. At 128 samples a voxel
// subtends 18 arcseconds, below the 25-arcsecond Herschel beam.
export const ridgeResolution = 128;
const clouds = new Map<number, Uint8Array>();
const clamp = (n: number) => Math.max(0, Math.min(1, n));

// Each volume has a hot stellar association on the open side of the cloud.
// Its location drives both the light transport and the projected stars.
const lamps: Vec3[] = Array.from({ length: 5 }, (_, i) => {
  const random = seededAtlasRandom(58391 + i * 9749);
  return [-0.38 + 0.3 * random(), 0.21 + 0.32 * random(), (random() - 0.5) * 0.42];
});
// Five generic materials; tile 5 holds fine noise. The ridge has its own texture.
export const ridgeVariant = 31;
const materialTile = (variant: number) => (variant === ridgeVariant ? 6 : variant % 5);
// At DR21 the surveyed structure sets the wide view. Blend in the
// illustrative cavity and globule only when entering the complex.
export function cloudInteriorWeight(variant: number, distanceInRadii: number) {
  if (variant !== ridgeVariant) return 1;
  const t = clamp(2.4 - distanceInRadii);
  return t * t * (3 - 2 * t);
}
export const cloudWallWeight = (cssRadius: number) => clamp((cssRadius - 6) / 35);
export function cloudLamp(variant: number) {
  return variant === ridgeVariant ? ridgeLamp : lamps[variant % lamps.length];
}

/** Spatial emission and extinction within an irregular star-forming cloud.
 * Warm ionization fronts border cold, dense gas. Coordinates are fixed to the
 * galaxy. Spatial filtering preserves the same folds as the observer turns. */
export function cloudVolume(variant: number) {
  const existing = clouds.get(variant);
  if (existing) return existing;
  const size = variant === 6 ? ridgeResolution : resolution;
  const data = new Uint8Array(size ** 3 * 3),
    random = seededAtlasRandom(23137 + 1732 * variant);
  const a = random() * 19,
    b = random() * 26,
    c = random() * 23;
  const profile = new Float32Array(2);
  const lamp = variant === 6 ? ridgeLamp : cloudLamp(variant);
  // Compact dense heads protect gas farther from the source. Keep the tails
  // attached to the same reservoir when viewing the cloud from its far side.
  const pillars = Array.from({ length: 4 }, (_, i) => {
    const x = 0.15 + 0.29 * random(),
      y = -0.31 + 0.25 * random(),
      z = (i - 1.5) * 0.25 + 0.1 * random();
    const length = Math.hypot(x - lamp[0], y - lamp[1], z - lamp[2]);
    return {
      x,
      y,
      z,
      ax: (x - lamp[0]) / length,
      ay: (y - lamp[1]) / length,
      az: (z - lamp[2]) / length,
      length: 0.3 + 0.34 * random(),
      width: 0.048 + 0.065 * random(),
    };
  });
  const coordinate = (i: number) => variant === 6 ? 2 * i / (size - 1) - 1 : 2 * (i + 0.5) / size - 1;
  for (let z = 0; z < size; z++)
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const u = coordinate(x),
          v = coordinate(y),
          w = coordinate(z);
        const r2 = u * u + v * v + w * w;
        if (r2 >= 1) continue;
        const curl = terrain(1.8 * u + a, 2 * v + b, w * 2 + c) - 0.5;
        const shreds = terrain(4.6 * u + 1.9 * curl + c, 5.3 * v - 1.4 * curl + a, 4.2 * w + b) - 0.5;
        const fine = noise(16 * u + 5 * shreds + b, 18 * v - 6 * curl + c, 21 * w + a) - 0.5;
        if (variant === 6) {
          const [east, north, away] = ridgeAxes;
          const eastPos = u * east[0] + v * east[1] + w * east[2],
            northPos = u * north[0] + v * north[1] + w * north[2],
            awayPos = u * away[0] + v * away[1] + w * away[2];
          dr21Profile(eastPos, northPos, profile);
          const core = profile[0], envelope = profile[1];
          // Herschel measures the column on the sky. This normalized depth
          // profile gives it relief without redrawing its projected branches.
          const depth = -0.08 + 0.085 * Math.sin(4 * northPos) + 0.05 * Math.sin(6 * eastPos);
          const dz = awayPos - depth;
          const sheet = Math.exp(-((dz / 0.16) ** 2));
          const knots = clamp(0.51 + 1.45 * shreds + 0.52 * fine);
          const edge = clamp((1 - r2) * 9);
          const density = 0.78 * (0.86 * core + 0.14 * envelope) * sheet;
          // Diffuse backlight behind the dust and scattered light on its
          // shoulders are illustrative visible light, not far-infrared flux.
          const back = Math.exp(-(((dz - 0.28 - 0.17 * curl) / 0.19) ** 2));
          const glow = clamp((1 - r2) * 1.8) * Math.exp(-3.2 * (
            2.5 * (eastPos + 0.14 * northPos + 0.22 * curl) ** 2 + (northPos + 0.16) ** 2
          ));
          const shoulder = Math.max(0, envelope - core) * sheet;
          const k = 3 * ((z * size + y) * size + x);
          data[k] = 255 * clamp(edge * (back * glow * (0.11 + 0.52 * knots) + 0.54 * shoulder * knots));
          data[k + 1] = 255 * clamp(edge * (density * (0.85 + 0.15 * knots) + 0.025 * back * glow));
          data[k + 2] = 255 * clamp(edge * (0.12 * back * glow + 0.55 * shoulder) * (0.3 + knots));
          continue;
        }
        // The clear pocket is displaced into the molecular material; its warm edge
        // remains open on one side rather than forming a uniform luminous sphere.
        const field = 0.34 * u - 0.52 * v + 0.23 * w + 1.1 * curl + 0.82 * shreds + 0.22 * fine;
        const edge = clamp((1 - r2) * 2.1) ** 2;
        const front = Math.exp(-((field - 0.055) ** 2) / 0.0042);
        const knots = clamp(0.38 + 1.45 * shreds + 0.65 * curl + 0.44 * fine);
        const folds = (0.38 + 1.7 * knots * knots) * (0.45 + 2.1 * (fine + 0.5) ** 2);
        let interior = 0,
          rim = 0;
        for (const pillar of pillars) {
          const x = u - pillar.x,
            y = v - pillar.y,
            z = w - pillar.z;
          const along = x * pillar.ax + y * pillar.ay + z * pillar.az;
          if (along < -2 * pillar.width || along > pillar.length + 2 * pillar.width) continue;
          const h = Math.max(0, Math.min(pillar.length, along));
          const bend = h * h * (0.2 + 0.44 * shreds);
          const sx = x - pillar.ax * h + bend * pillar.ay,
            sy = y - pillar.ay * h - bend * pillar.ax,
            sz = z - pillar.az * h;
          const width =
            pillar.width *
            (0.65 + 0.42 * Math.exp(-18 * h) + (0.65 * h) / pillar.length) *
            (1 + 0.48 * shreds + 0.19 * fine);
          const surface = Math.sqrt(sx * sx + sy * sy + sz * sz) - width;
          interior = Math.max(interior, clamp(0.5 - surface / 0.049));
          rim = Math.max(rim, Math.exp(-((surface - 0.007) ** 2) / 0.00066) / (1 + 2.6 * h));
        }
        const ionized = edge * (0.08 * clamp(0.5 - field) + 1.34 * front * folds);
        const cold = edge * clamp((field - 0.035) * 3.1) * (0.35 + 1.6 * knots);
        const blue = edge * clamp(0.36 - field) * Math.exp(-2.7 * r2) * (0.42 + knots);
        const i = 3 * ((z * size + y) * size + x);
        data[i] = Math.round(clamp(ionized * 0.55 * (1 - interior) + edge * rim * (0.55 + folds * 0.6)) * 255);
        data[i + 1] = Math.round(clamp(cold * 0.82 + edge * interior * 0.94) * 255);
        data[i + 2] = Math.round(clamp(blue * 0.35 + edge * (0.08 + 0.85 * knots * knots + 0.36 * rim)) * 255);
      }
  // Trace from the blue association to the emitting dust as well as from
  // the dust to the observer. Cache the first leg once, in cloud coordinates.
  const material = new Float32Array(3);
  for (let z = 0; z < size; z++)
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const i = 3 * ((z * size + y) * size + x);
        if (!data[i] && !data[i + 2]) continue;
        const px = coordinate(x),
          py = coordinate(y),
          pz = coordinate(z);
        const dx = px - lamp[0],
          dy = py - lamp[1],
          dz = pz - lamp[2],
          d2 = dx * dx + dy * dy + dz * dz;
        let column = 0;
        for (let j = 0; j < 7; j++) {
          const t = (j + 0.5) / 7;
          sample(data, lamp[0] + dx * t, lamp[1] + dy * t, lamp[2] + dz * t, material, size);
          column += material[1];
        }
        const illumination = Math.exp((-4.8 * Math.sqrt(d2) * column) / 7);
        data[i] = Math.round(data[i] * (0.28 + 0.72 * illumination) * (0.4 + (0.6 * d2) / (d2 + 0.045)));
        data[i + 2] = Math.min(255, Math.round((data[i + 2] * illumination * 0.13) / (0.021 + d2)));
      }
  clouds.set(variant, data);
  return data;
}
let fineVolume: Uint8Array | undefined;
/** A periodic, warped density field. Both ends of every texture axis coincide.
 * Its filaments modulate the material along the ray, including behind the front. */
export function cloudFilaments() {
  if (fineVolume) return fineVolume;
  const data = new Uint8Array(resolution ** 3 * 3);
  const angle = Array.from({ length: resolution }, (_, i) => (2 * Math.PI * i) / (resolution - 1));
  const sin = angle.map(Math.sin),
    cos = angle.map(Math.cos);
  for (let z = 0; z < resolution; z++)
    for (let y = 0; y < resolution; y++)
      for (let x = 0; x < resolution; x++) {
        const a = 2.8 * cos[x] + 2.1 * sin[y] + 0.7 * cos[z],
          b = 2.2 * sin[x] + 1.6 * cos[y] + 2.2 * sin[z],
          c = 1.3 * cos[x] + 3.2 * sin[y] + 2.3 * cos[z];
        const bend = noise(a * 0.54 + 7, b * 0.54, c * 0.54) - 0.5;
        const sheet = noise(a + 2.4 * bend, b - 2.7 * bend, c + 1.4 * bend);
        const rough = noise(2.7 * a + sheet, 2 * b - 1.8 * sheet, 2.3 * c);
        const ridge = clamp(1 - Math.abs(sheet + 0.23 * (rough - 0.5) - 0.5) * 5.8) ** 2;
        const dense = clamp((sheet + 0.22 * rough - 0.32) * 2.1);
        const k = 3 * ((z * resolution + y) * resolution + x);
        data[k] = 255 * clamp(0.14 + 0.76 * ridge + 0.15 * rough);
        data[k + 1] = 255 * dense * dense;
        data[k + 2] = 255 * clamp(0.13 + 0.73 * dense * rough + 0.36 * ridge);
      }
  return (fineVolume = data);
}
const fract = (n: number) => n - Math.floor(n);
/** Optical depth from an embedded star to the near boundary. Directions and
 * path lengths are in units of this cloud's radius, as in the emission integral. */
export function embeddedTransmission(eye: Vec3, center: Vec3, radius: number, variant: number, wallWeight = 1) {
  const size = variant === ridgeVariant ? ridgeResolution : resolution;
  const data = cloudVolume(materialTile(variant)),
    material = new Float32Array(3);
  const wall = new Float32Array(4),
    lamp = cloudLamp(variant);
  return (position: Vec3) => {
    const px = (position[0] - center[0]) / radius,
      py = (position[1] - center[1]) / radius,
      pz = (position[2] - center[2]) / radius;
    let dx = (eye[0] - position[0]) / radius,
      dy = (eye[1] - position[1]) / radius,
      dz = (eye[2] - position[2]) / radius;
    const length = Math.hypot(dx, dy, dz);
    if (length < 1e-8) return 1;
    dx /= length;
    dy /= length;
    dz /= length;
    const b = px * dx + py * dy + pz * dz,
      disc = b * b + 1 - px * px - py * py - pz * pz;
    if (disc <= 0) return 1;
    const root = Math.sqrt(disc),
      near = Math.max(0, -b - root),
      far = Math.min(length, -b + root);
    if (far <= near) return 1;
    // An oblique stellar ray can cross a narrow observed crest between
    // adjacent coarse samples. Resolve the actual chord down to one voxel.
    const steps = variant === ridgeVariant
      ? Math.max(1, Math.ceil((far - near) * (size - 1) / 2))
      : wallWeight > 0 ? 32 : 12;
    const ds = (far - near) / steps;
    let column = 0;
    for (let i = 0; i < steps; i++) {
      const t = near + (i + 0.5) * ds;
      const x = px + dx * t,
        y = py + dy * t,
        z = pz + dz * t;
      sample(data, x, y, z, material, size);
      if (wallWeight > 0) resolveCloudWall(material, wall, lamp, variant, x, y, z, wallWeight, ds);
      column += material[1];
    }
    return Math.exp(-(variant === ridgeVariant ? 8.8 : 3.45) * column * ds);
  };
}

export function ionizedCloud(
  light: Float32Array,
  v: DiskView,
  center: Vec3,
  rad: number,
  variant: number,
  gain: number,
  visibility = 1,
) {
  const dx = (v.eye[0] - center[0]) / rad,
    dy = (v.eye[1] - center[1]) / rad,
    dz = (v.eye[2] - center[2]) / rad;
  const depth = dx * v.front[0] + dy * v.front[1] + dz * v.front[2];
  if (depth <= -1) return;
  let left = 0,
    top = 0,
    right = v.width,
    bottom = v.height;
  const pixelRadius = v.focal / Math.max(1, depth);
  if (depth > 1.2) {
    const nx = -(dx * v.right[0] + dy * v.right[1] + dz * v.right[2]) / depth,
      ny = (dx * v.up[0] + dy * v.up[1] + dz * v.up[2]) / depth;
    const bound = (v.focal / (depth - 1)) * (1 + Math.max(Math.abs(nx), Math.abs(ny)));
    left = Math.max(0, Math.floor(v.cx + v.focal * nx - bound));
    right = Math.min(right, Math.ceil(v.cx + v.focal * nx + bound));
    top = Math.max(0, Math.floor(v.cy + v.focal * ny - bound));
    bottom = Math.min(bottom, Math.ceil(v.cy + v.focal * ny + bound));
  }
  if (left >= right || top >= bottom || pixelRadius < 0.6) return;
  const coverage = Math.min(1, pixelRadius * pixelRadius * 0.68);
  if (v.painter) {
    v.painter.cloud(
      left,
      top,
      right,
      bottom,
      dx,
      dy,
      dz,
      variant,
      gain * coverage,
      pixelRadius,
      visibility * coverage,
    );
    return;
  }
  const size = variant === ridgeVariant ? ridgeResolution : resolution;
  const data = cloudVolume(materialTile(variant)),
    material = new Float32Array(3),
    c = dx * dx + dy * dy + dz * dz - 1;
  const contrast = gain * coverage;
  const interior = cloudInteriorWeight(variant, Math.hypot(dx, dy, dz));
  const fineWeight = interior * clamp((pixelRadius - 20) / 60);
  const fine = fineWeight ? cloudFilaments() : null,
    detail = new Float32Array(3);
  const strands = interior * clamp((pixelRadius - 60) / 95);
  const steps = Math.min(80, Math.max(6, Math.ceil(pixelRadius * 0.55)));
  const wallWeight = interior * cloudWallWeight(pixelRadius / v.pixelRatio);
  const wall = new Float32Array(4),
    lamp = cloudLamp(variant);
  const coreWeight = interior * clamp((pixelRadius / v.pixelRatio - 9) / 32);
  const globule = coreWeight > 0 ? globuleObserver(v.eye, center, rad, variant, lamp) : null;
  const sphere = globule?.localEye,
    span = new Float64Array(2),
    coreSample = new Float32Array(3);
  const rCore = globule?.frame.radius ?? 1;
  const vCameraFocal = v.focal;
  const fibreWeight = fibreDetailWeight((pixelRadius * rCore) / v.pixelRatio);
  const smallSpan = new Float64Array(2),
    smallSample = new Float32Array(3),
    nextSample = new Float32Array(3);
  let smallFields: Uint8Array[] | undefined, skin: Uint8Array[] | undefined;
  const skinSample = new Float32Array(4),
    skinEnd = new Float32Array(4),
    skinNext = new Float32Array(4);
  const surfaceWeight = clamp(((pixelRadius * rCore) / v.pixelRatio - 12) / 45);
  const localDirection = (axis: Vec3) => globule?.orientation(axis).map((q) => q / rCore) ?? [0, 0, 0];
  const front = localDirection(v.front),
    rightDir = localDirection(v.right),
    up = localDirection(v.up);
  let coreData: Uint8Array | undefined;
  // Integrate both levels of structure along every sampled ray. Only the final
  // transfer is interpolated; no detail is attached to a screen-facing surface.
  const stride = Math.max(
    1,
    Math.min(Math.floor(pixelRadius / 43), Math.ceil(Math.max(right - left, bottom - top) / 320)),
  );
  const cols = Math.ceil((right - left) / stride) + 1,
    rows = Math.ceil((bottom - top) / stride) + 1;
  const transfer = new Float32Array(cols * rows * 3);
  for (let j = 0; j < rows; j++) {
    const y = (v.cy - top - j * stride - 0.5) / v.focal;
    for (let i = 0; i < cols; i++) {
      const x = (left + i * stride + 0.5 - v.cx) / v.focal,
        ax = -v.front[0] + x * v.right[0] + y * v.up[0],
        ay = -v.front[1] + x * v.right[1] + y * v.up[1],
        az = -v.front[2] + x * v.right[2] + y * v.up[2];
      const a = 1 + x * x + y * y,
        b = dx * ax + dy * ay + dz * az,
        disc = b * b - a * c;
      if (disc <= 0) continue;
      const root = Math.sqrt(disc),
        far = (-b + root) / a;
      if (far <= 0) continue;
      const near = Math.max(0, (-b - root) / a);
      const gx = -front[0] + x * rightDir[0] + y * up[0],
        gy = -front[1] + x * rightDir[1] + y * up[1],
        gz = -front[2] + x * rightDir[2] + y * up[2];
      const hit = sphere && globuleClip(sphere, gx, gy, gz, near, far, span);
      const enter = hit ? span[0] : far,
        leave = hit ? span[1] : far;
      const bundle = hit && fibreWeight > 0 && fibreClip(sphere, gx, gy, gz, enter, leave, smallSpan);
      const rayLength = Math.sqrt(a),
        coarseStep = (far - near) / steps;
      const before = hit ? Math.min(steps, Math.ceil((enter - near) / coarseStep)) : steps;
      const resume = hit ? Math.min(steps, Math.floor((leave - near) / coarseStep)) : steps;
      const after = steps - resume;
      // Anchor fine cells to the closest point on the ray to the cloud's centre.
      // Only the two end cells change length as the silhouette moves across a pixel.
      const fineStep = rCore / (rayLength * (40 + 52 * surfaceWeight));
      const closest = hit ? (-(sphere[0] * gx + sphere[1] * gy + sphere[2] * gz) * rCore * rCore) / a : 0;
      const first = hit ? Math.floor((enter - closest) / fineStep) : 0;
      const inside = hit ? Math.ceil((leave - closest) / fineStep) - first : 0;
      let emitted = 0,
        reflected = 0,
        through = 1;
      function integrate(length: number, extinction: number, line: number, scattered: number) {
        if (length <= 0) return;
        const tau = length * extinction,
          absorption = -Math.expm1(-tau);
        const path = through * (tau > 0.0001 ? absorption / extinction : length * (1 - 0.5 * tau));
        emitted += path * line;
        reflected += path * scattered;
        through *= 1 - absorption;
      }
      for (let s = 0; s < before + inside + after; s++) {
        const inCore = s >= before && s < before + inside;
        let lo: number, hi: number;
        if (inCore) {
          const edge = closest + (first + s - before) * fineStep;
          lo = Math.max(enter, edge);
          hi = Math.min(leave, edge + fineStep);
        } else {
          const edge = near + (s < before ? s : resume + s - before - inside) * coarseStep;
          lo = s < before ? edge : Math.max(leave, edge);
          hi = Math.min(s < before ? enter : far, edge + coarseStep);
        }
        const t = (lo + hi) * 0.5,
          len = Math.max(0, hi - lo) * rayLength;
        const px = dx + t * ax,
          py = dy + t * ay,
          pz = dz + t * az;
        sample(data, px, py, pz, material, size);
        if (fine) {
          sample(
            fine,
            2 * fract(0.89 * px + 0.29 * py + 0.07 * variant) - 1,
            2 * fract(1.63 * py - 0.21 * pz) - 1,
            2 * fract(1.13 * pz + 0.29 * px) - 1,
            detail,
          );
          material[0] *= 1 + fineWeight * (2.15 * detail[0] - 0.78);
          material[1] *= 1 + fineWeight * (2.25 * detail[1] - 0.83);
          material[2] *= 1 + fineWeight * (3.65 * detail[2] - 1.23);
          if (strands > 0) {
            const bend = detail[1];
            sample(
              fine,
              2 * fract(0.88 * px + 1.36 * py + 0.09 * bend) - 1,
              2 * fract(4.43 * py - 2.11 * px + 0.22 * bend) - 1,
              2 * fract(2.32 * pz + 0.54 * py + 0.13 * bend) - 1,
              detail,
            );
            material[0] *= 1 + strands * (2.8 * detail[0] - 0.9);
            material[1] *= 1 + strands * (2.85 * detail[1] - 1);
            material[2] *= 1 + strands * (3.85 * detail[2] - 1.25);
          }
        }
        if (wallWeight > 0) resolveCloudWall(material, wall, lamp, variant, px, py, pz, wallWeight, len);
        let cold = 0;
        if (inCore && sphere) {
          const u = sphere[0] + t * gx,
            v = sphere[1] + t * gy,
            w = sphere[2] + t * gz;
          sample((coreData ??= globuleVolume()), u, v, w, coreSample, globuleSize);
          if (fine && surfaceWeight > 0 && coreSample[0] + coreSample[2] > 0.001) {
            // Resolve corrugations along the surface, in the moving cloud's own frame.
            // The same density still determines extinction to the stars and the gas.
            sample(
              fine,
              2 * fract(2.65 * u + 0.34 * w + 0.12 * variant) - 1,
              2 * fract(3.4 * v - 0.78 * u + 0.15 * w) - 1,
              2 * fract(0.78 * w + 0.44 * u - 0.32 * v) - 1,
              detail,
            );
            const threads = detail[0] * detail[0];
            coreSample[0] *= 1 + surfaceWeight * (4.8 * threads - 0.73);
            coreSample[2] *= 1 + surfaceWeight * (9.8 * threads - 0.89);
          }
          const lx = u - globuleLamp[0], ly = v - globuleLamp[1], lz = w - globuleLamp[2];
          // Incoming photon travels lamp -> grain. The viewing ray travels
          // eye -> grain, hence the minus sign for the outgoing photon.
          const cosine = -(lx * gx + ly * gy + lz * gz) * rCore / (rayLength * Math.sqrt(lx * lx + ly * ly + lz * lz));
          const scatter = dustScatterGain(cosine);
          const gain = coreWeight / rCore;
          cold = 26 * gain * coreSample[1];
          const clear = 1 - coreWeight * clamp(2.4 * coreSample[1]);
          material[0] = material[0] * clear + gain * 0.95 * coreSample[0];
          material[2] = material[2] * clear + gain * 0.86 * scatter * coreSample[2];
          if (bundle && hi > smallSpan[0] && lo < smallSpan[1]) {
            const low = Math.max(lo, smallSpan[0]),
              high = Math.min(hi, smallSpan[1]);
            const lod = Math.max(
              0,
              Math.min(fibreMaxLod, Math.log2(Math.max(1, (t * fibreTexels) / (vCameraFocal * rCore)))),
            );
            const level = Math.floor(lod),
              blend = lod - level,
              fields = (smallFields ??= fibreLevels(globuleLamp));
            const skinLod = Math.min(
              fibreMaxLod + 2,
              Math.log2(Math.max(1, (t * skinTexels) / (vCameraFocal * rCore))),
            );
            const layers = (skin ??= skinLevels(globuleLamp));
            const mid = (low + high) * 0.5;
            const count = skinSteps(
              layers,
              sphere[0] + mid * gx,
              sphere[1] + mid * gy,
              sphere[2] + mid * gz,
              skinLod,
              skinSample,
              skinNext,
            );
            const sub = (high - low) / count;
            const baseExt = (variant === ridgeVariant ? 8.8 : 3.45) * material[1] + cold;
            const k = gain * fibreWeight;
            integrate((low - lo) * rayLength, baseExt, material[0], material[2]);
            for (let n = 0; n < count; n++) {
              const tm = low + (n + 0.5) * sub,
                x = sphere[0] + tm * gx,
                y = sphere[1] + tm * gy,
                z = sphere[2] + tm * gz;
              sampleFibres(fields[level], x, y, z, smallSample, level);
              if (blend > 0) {
                sampleFibres(fields[level + 1], x, y, z, nextSample, level + 1);
                for (let c = 0; c < 3; c++) smallSample[c] += blend * (nextSample[c] - smallSample[c]);
              }
              addSkin(
                layers,
                x,
                y,
                z,
                sub * gx,
                sub * gy,
                sub * gz,
                skinLod,
                smallSample,
                skinSample,
                skinEnd,
                skinNext,
              );
              integrate(
                sub * rayLength,
                baseExt + k * fibreExtinction * smallSample[1],
                material[0] + k * scatter * 8.6 * smallSample[0],
                material[2] + k * scatter * 8.5 * smallSample[2],
              );
            }
            integrate((hi - high) * rayLength, baseExt, material[0], material[2]);
            continue;
          }
        }
        integrate(len, (variant === ridgeVariant ? 8.8 : 3.45) * material[1] + cold, material[0], material[2]);
      }
      const k = 3 * (j * cols + i);
      transfer[k] = emitted;
      transfer[k + 1] = reflected;
      transfer[k + 2] = 1 - through;
    }
  }
  const result = new Float32Array(3);
  const ridge = variant === ridgeVariant;
  for (let j = top; j < bottom; j++) {
    const sy = (j - top) / stride,
      row = Math.floor(sy),
      fy = sy - row;
    for (let i = left; i < right; i++) {
      const sx = (i - left) / stride,
        col = Math.floor(sx),
        fx = sx - col,
        k = 3 * (row * cols + col),
        down = k + 3 * cols;
      for (let ch = 0; ch < 3; ch++)
        result[ch] =
          (1 - fy) * ((1 - fx) * transfer[k + ch] + fx * transfer[k + 3 + ch]) +
          fy * ((1 - fx) * transfer[down + ch] + fx * transfer[down + 3 + ch]);
      const line = result[0],
        reflection = result[1],
        absorbed = result[2] * visibility * coverage;
      const out = 3 * (j * v.width + i);
      light[out] =
        light[out] * (1 - absorbed) + contrast * (line * (ridge ? 3.65 : 2.9) + reflection * 0.29);
      light[out + 1] =
        light[out + 1] * (1 - absorbed) + contrast * (line * (ridge ? 1.18 : 0.4) + reflection * 1.45);
      light[out + 2] =
        light[out + 2] * (1 - absorbed) + contrast * (line * (ridge ? 0.56 : 0.72) + reflection * 3.65);
    }
  }
}
