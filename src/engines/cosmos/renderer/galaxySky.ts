import {
  galacticGridPass,
  galacticStrata,
  integrateSpiral,
  galaxyGridExtent as extent,
  galaxyGridCells as cells,
} from './galaxyDisk';
import type { Vec3 } from '../types';
import { dot3, scale3, sub3, norm3 } from '../physics/ephemeris';
import { galaxyStops, galacticBodies, auPerLightYear } from './planetFlight';
import type { AtlasGalaxyId } from '../galaxies/atlas';
import { dustEye, type DustMap } from './localDust';
import { cloudColumn } from './galacticDust';
import { addGalacticLights, type DiskView } from './galaxyLights';

import { maximumSolarRadiance, nearSolarSky, solarRadiance, darkSolarSky } from './solarRadiance';
import { drawSouthFibres } from './dr21South';

export { galacticGrid, galaxyGridExtent } from './galaxyDisk';

export interface GalaxyView {
  reflection?: number;
  halley?: import('./halleyOptics').HalleyFrame;
  nucleus?: import('./blackHole').NuclearView;
  dustMode?: import('./localDust').DustMode;
  dustDepth?: number;
  // Worker-local map for extinction and scattering within the Galactic light integral.
  medium?: DustMap;
  skyExposure?: number;
  crabBand?:import('./crabSurvey').CrabBand;
  southFibre?: number;
  isolatedSouth?: boolean;
  eye: Vec3;
  right: Vec3;
  up: Vec3;
  front: Vec3;
  width: number;
  height: number;
  focal: number;
  pixelRatio?: number;
  cx: number;
  cy: number;
}
const exp = Math.exp;
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

const toDisplay = (v: number) => Math.round(255 * Math.sqrt(1 - exp(-Math.max(0, v))));
/** Both renderers composite the same galaxies back-to-front in physical units.
 * Camera vectors below are relative to each disk and measured in its radii. */
export function galacticLayers(view: GalaxyView) {
  const catalogueBlend = clamp01((norm3(view.eye) / auPerLightYear - 150) / 4200);
  return galaxyStops
    .flatMap((id) => {
      const g = galacticBodies[id],
        offset = sub3(view.eye, g.position),
        range = norm3(offset),
        d = range / g.radius;
      const off = scale3(offset, 1 / g.radius),
        depth = dot3(off, view.front),
        radiusPx = view.focal / Math.max(0.1, depth);
      if (depth < -1.4 || (d > 2 && radiusPx < 0.75)) return [];
      let x0 = 0,
        y0 = 0,
        x1 = view.width,
        y1 = view.height;
      if (depth > 1.5) {
        const x = -dot3(off, view.right) / depth,
          y = dot3(off, view.up) / depth;
        const half = (view.focal * 1.32) / (depth - 1.32);
        x0 = Math.max(0, Math.floor(view.cx + view.focal * x - half * (1 + Math.abs(x))));
        x1 = Math.min(x1, Math.ceil(view.cx + view.focal * x + half * (1 + Math.abs(x))));
        y0 = Math.max(0, Math.floor(view.cy + view.focal * y - half * (1 + Math.abs(y))));
        y1 = Math.min(y1, Math.ceil(view.cy + view.focal * y + half * (1 + Math.abs(y))));
        if (x0 >= x1 || y0 >= y1) return [];
      }
      const local = (v: Vec3): Vec3 => [dot3(v, g.basis[0]), dot3(v, g.basis[1]), dot3(v, g.basis[2])];
      const v: DiskView = {
        ...view,
        eye: local(off),
        right: local(view.right),
        up: local(view.up),
        front: local(view.front),
        pixelRatio: view.pixelRatio ?? 1,
      };
      const dwarf = g.galaxy.kind === 'dwarf',
        irregular = g.galaxy.kind === 'irregular';
      const inside =
        clamp01((0.28 - Math.abs(v.eye[2])) / 0.23) * clamp01((1.28 - Math.hypot(v.eye[0], v.eye[1])) / 0.28);
      // Resolved stellar associations gradually supplement the nearby catalogue.
      // Diffuse light always comes from the volume at the observer's actual position.
      const population = id === 'milky-way' ? catalogueBlend : 1;
      // Transfer diffuse luminosity into resolved sources as the observer enters the disk.
      const gain = (0.2 + 0.8 * clamp01(d - 0.6)) * (1 - (dwarf ? 0.35 : 0.83) * inside) + (id==='milky-way' ? .10*(1-catalogueBlend) : 0);
      const stars = radiusPx >= 1 ? population * clamp01((85 - d) / 20) : 0;
      return [
        {
          id,
          g,
          v,
          d,
          range,
          x0,
          y0,
          x1,
          y1,
          radiusPx,
          thickness: dwarf ? 0.19 : irregular ? 0.1 : 0.036,
          gain,
          stars,
          dust: dwarf ? 0 : stars * clamp01((radiusPx - 60) / 145),
        },
      ];
    })
    .sort((a, b) => b.range - a.range);
}
/** Integrate emission and extinction along camera rays. The dense, thin disk is
 * sampled separately from the smooth three-dimensional central bulge. */
function finishSky<T>(pass: Generator<void, T>) {
  let frame = pass.next();
  while (!frame.done) frame = pass.next();
  return frame.value;
}

export function diffuseSky(view: GalaxyView) {
  return finishSky(diffuseSkyPass(view, Infinity));
}

function* diffuseSkyPass(view: GalaxyView, slice: number) {
  let deadline = slice === Infinity ? Infinity : performance.now() + slice;
  const { width: w, height: h, cx, cy, focal } = view;
  const light = new Float32Array(w * h * 3);

  for (const { id, v, x0, x1, y0, y1, d, radiusPx, thickness, gain } of galacticLayers(view)) {
    const [ox, oy, oz] = v.eye,
      { right, up, front } = v;
    const halfDepth = thickness * 2.7,
      grid = yield* galacticGridPass(id, slice),
      layers = galacticStrata(id),
      transfer = new Float64Array(6);
    const medium = id==='milky-way' && view.medium ? {map:view.medium,eye:dustEye(view.eye),gain} : undefined;
    const baseSteps = w > 600 ? 24 : 14,
      resolveCells = d < 1.8 || radiusPx > cells * 0.55,
      dx = right[0] / focal,
      dy = right[1] / focal,
      dz = right[2] / focal;
    for (let row = y0; row < y1; row++) {
      if (slice !== Infinity && performance.now() >= deadline) {
        yield;
        deadline = performance.now() + slice;
      }
      const v = (cy - row - 0.5) / focal,
        u = (x0 + 0.5 - cx) / focal;
      let ax = -front[0] + u * right[0] + v * up[0],
        ay = -front[1] + u * right[1] + v * up[1],
        az = -front[2] + u * right[2] + v * up[2];
      for (let col = x0; col < x1; col++, ax += dx, ay += dy, az += dz) {
        const a = ax * ax + ay * ay + az * az,
          b = ox * ax + oy * ay + oz * az,
          c = ox * ox + oy * oy + oz * oz;
        const h2 = b * b - a * (c - extent * extent);
        if (h2 <= 0) continue;
        const root = Math.sqrt(h2),
          t0 = Math.max(0, (-b - root) / a),
          t1 = (-b + root) / a;
        if (t1 <= t0) continue;
        if (layers) {
          integrateSpiral(id, grid, layers, ox, oy, oz, ax, ay, az, t0, t1, transfer, medium);
          const k = (row * w + col) * 3;
          for (let ch = 0; ch < 3; ch++)
            light[k + ch] = light[k + ch] * transfer[ch + 3] + gain * transfer[ch];
          continue;
        }
        let tmin = t0,
          tmax = t1;
        if (Math.abs(az) > 0.00001) {
          const lo = (-halfDepth - oz) / az,
            hi = (halfDepth - oz) / az;
          tmin = Math.max(t0, Math.min(lo, hi));
          tmax = Math.min(t1, Math.max(lo, hi));
        } else if (Math.abs(oz) > halfDepth) tmax = tmin;
        let r = 0,
          green = 0,
          blue = 0,
          trans = 1;
        // A grazing ray crosses many spiral-arm lanes before it leaves the thin disk.
        // Constant sampling produced parallel copies of bright lanes on the way out.
        const path = tmax - tmin;
        const steps = Math.max(baseSteps, Math.ceil(path * Math.hypot(ax, ay) * 64));
        const dr = path / steps,
          len = Math.sqrt(a),
          step = (dr * len) / thickness;
        if (dr > 0) {
          for (let s = 0; s < steps; s++) {
            const t = tmin + (s + 0.5) * dr,
              x = ox + t * ax,
              y = oy + t * ay,
              z = (oz + t * az) / thickness;
            const gx = (x / extent + 1) * cells * 0.5 - 0.5,
              gy = (y / extent + 1) * cells * 0.5 - 0.5;
            const ix = Math.floor(gx),
              iy = Math.floor(gy);
            if (ix < 0 || iy < 0 || ix + 1 >= cells || iy + 1 >= cells) continue;
            const p = (iy * cells + ix) * 4;
            let red = grid[p],
              gLight = grid[p + 1],
              bLight = grid[p + 2],
              opacity = grid[p + 3];
            if (resolveCells) {
              const fx = gx - ix,
                fy = gy - iy,
                top = (1 - fx) * (1 - fy),
                east = fx * (1 - fy),
                south = (1 - fx) * fy,
                corner = fx * fy,
                q = p + 4 * cells;
              red = red * top + grid[p + 4] * east + grid[q] * south + grid[q + 4] * corner;
              gLight = gLight * top + grid[p + 5] * east + grid[q + 1] * south + grid[q + 5] * corner;
              bLight = bLight * top + grid[p + 6] * east + grid[q + 2] * south + grid[q + 6] * corner;
              opacity = opacity * top + grid[p + 7] * east + grid[q + 3] * south + grid[q + 7] * corner;
            }
            const density = 1 / (1 + z * z * 2.7) ** 2,
              dt = step * density;
            const dust = opacity * dt * 1.55;
            const attenuation = 1 / (1 + dust + 0.48 * dust * dust);
            const emission = (trans * dt * 0.95) / (1 + 0.5 * dust);
            r += emission * red;
            green += emission * gLight;
            blue += emission * bLight;
            trans *= attenuation;
            if (trans < 0.002) break;
          }
        }
        const k = (row * w + col) * 3;
        const through = trans;
        light[k] = light[k] * through + r * gain;
        light[k + 1] = light[k + 1] * through + green * gain;
        light[k + 2] = light[k + 2] * through + blue * gain;
      }
    }
  }
  return light;
}

/** The broad luminosity is band-limited and can be integrated on a coarser lattice.
 * Resolved sources and dust are projected separately at display resolution. */
function resampleSky(input: Float32Array, w: number, h: number, width: number, height: number) {
  if (width === w && height === h) return input;
  const out = new Float32Array(width * height * 3);
  for (let y = 0; y < height; y++) {
    const py = Math.max(0, ((y + 0.5) * h) / height - 0.5),
      ay = Math.floor(py),
      fy = py - ay;
    const top = ay * w,
      bottom = Math.min(h - 1, ay + 1) * w;
    for (let x = 0; x < width; x++) {
      const px = Math.max(0, ((x + 0.5) * w) / width - 0.5),
        ax = Math.floor(px),
        fx = px - ax,
        bx = Math.min(w - 1, ax + 1);
      const a = 3 * (top + ax),
        b = 3 * (top + bx),
        c = 3 * (bottom + ax),
        d = 3 * (bottom + bx),
        k = (y * width + x) * 3;
      for (let ch = 0; ch < 3; ch++)
        out[k + ch] =
          (1 - fy) * ((1 - fx) * input[a + ch] + fx * input[b + ch]) +
          fy * ((1 - fx) * input[c + ch] + fx * input[d + ch]);
    }
  }
  return out;
}
function* resolveDust(
  light: Float32Array,
  v: DiskView,
  id: AtlasGalaxyId,
  weight: number,
  gain: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  slice: number,
) {
  let deadline = slice === Infinity ? Infinity : performance.now() + slice;
  const grid = yield* galacticGridPass(id, slice),
    seed = galaxyStops.indexOf(id) * 0.677,
    kind = galacticBodies[id].galaxy.kind;
  if (kind === 'dwarf') return;
  const strata = galacticStrata(id);
  const cutoff = strata ? 0.12 : 0.018;
  const [ox, oy, oz] = v.eye;
  // Two thin dust strata on either side of the disk. The coarse volume already
  // contains their mean optical depth; these columns redistribute it into filaments.
  for (let row = y0; row < y1; row++) {
    if (slice !== Infinity && performance.now() >= deadline) {
      yield;
      deadline = performance.now() + slice;
    }
    const t = (v.cy - row - 0.5) / v.focal,
      u0 = (x0 + 0.5 - v.cx) / v.focal;
    let ax = -v.front[0] + t * v.up[0] + u0 * v.right[0],
      ay = -v.front[1] + t * v.up[1] + u0 * v.right[1],
      az = -v.front[2] + t * v.up[2] + u0 * v.right[2];
    for (
      let col = x0;
      col < x1;
      col++, ax += v.right[0] / v.focal, ay += v.right[1] / v.focal, az += v.right[2] / v.focal
    ) {
      const elevation = Math.abs(az);
      if (elevation <= cutoff) continue;
      let middle = -oz / az;
      if (strata) {
        for (let n = 0; n < 2; n++) {
          const gx = Math.max(0, Math.min(cells - 1, ((ox + middle * ax) / extent + 1) * cells * 0.5 - 0.5));
          const gy = Math.max(0, Math.min(cells - 1, ((oy + middle * ay) / extent + 1) * cells * 0.5 - 0.5));
          const ix = Math.min(cells - 2, Math.floor(gx)),
            iy = Math.min(cells - 2, Math.floor(gy)),
            fx = gx - ix,
            fy = gy - iy,
            k = 4 * (iy * cells + ix) + 2;
          const height =
            (1 - fy) * ((1 - fx) * strata[k] + fx * strata[k + 4]) +
            fy * ((1 - fx) * strata[k + 4 * cells] + fx * strata[k + 4 * cells + 4]);
          middle = (height - oz) / az;
        }
      }
      const height = 0.0065;
      if (middle + height / elevation < 0) continue;
      const x = ox + middle * ax,
        y = oy + middle * ay,
        r2 = x * x + y * y;
      if (r2 > 1.52) continue;
      const gx = Math.max(0, Math.min(cells - 2, (x / extent + 1) * cells * 0.5 - 0.5)),
        gy = Math.max(0, Math.min(cells - 2, (y / extent + 1) * cells * 0.5 - 0.5));
      const ix = Math.floor(gx),
        iy = Math.floor(gy),
        fx = gx - ix,
        fy = gy - iy,
        k = (iy * cells + ix) * 4 + 3;
      const field = (k: number) =>
        (1 - fy) * ((1 - fx) * grid[k] + fx * grid[k + 4]) +
        fy * ((1 - fx) * grid[k + 4 * cells] + fx * grid[k + 4 * cells + 4]);
      const depth = field(k);
      const amount =
        weight *
        clamp01((1.52 - r2) * 6) *
        clamp01((elevation - cutoff) * (strata ? 4 : 12)) *
        (0.55 / (1 + r2 * 7) + Math.min(2.35, depth * 1.45));
      if (amount < 0.015) continue;
      let column = 0;
      for (let side = -1; side <= 1; side += 2) {
        const path = middle + (side * height) / az;
        if (path <= 0) continue;
        const footprint = path / (v.focal * elevation);
        const density = cloudColumn(ox + path * ax, oy + path * ay, footprint, seed + side * 0.137, !!strata);
        column += (density - 0.34) * (side === 1 ? 0.64 : 0.36) * clamp01((path * elevation) / 0.009);
      }
      // A gap can restore some of the light absorbed by the coarse disk.
      // Bound that correction even when a filament is resolved in close-up.
      const columnTau = amount * column * (2.05 + 0.95 * clamp01(Math.abs(oz) * 5));
      const tau = columnTau / (1 + Math.max(0, -columnTau) / 0.95);
      const i = (row * v.width + col) * 3;
      light[i] *= Math.exp(-0.73 * tau);
      light[i + 1] *= Math.exp(-tau);
      light[i + 2] *= Math.exp(-1.31 * tau);
      if (strata) {
        // Dust in a young stellar ridge also scatters blue light toward the
        // observer. Its far side disappears behind increasingly opaque columns.
        const young = Math.max(0, field(k - 1) - 0.84 * field(k - 3));
        const depthToStars = amount * Math.max(0, column + 0.34);
        const scattered =
          ((0.32 * weight * gain * young) / (0.55 + young)) *
          depthToStars *
          Math.exp(-1.65 * depthToStars) *
          clamp01((middle * elevation) / 0.009);
        light[i] += 0.41 * scattered;
        light[i + 1] += 0.74 * scattered;
        light[i + 2] += 1.25 * scattered;
      }
    }
  }
}
export function paintGalacticSky(view: GalaxyView, moving = false) {
  const { width: w, height: h } = view;
  if (moving && nearSolarSky(view)) {
    const exposure = view.skyExposure ?? 1;
    const brightest = toDisplay(exposure * (0.0021 + 0.65 * maximumSolarRadiance()));
    if (brightest === 0) {
      // Even the upper bound rounds to black. Preserve the opaque sky
      // behind the separate stellar, planetary and instrument layers.
      const pixels = new Uint8ClampedArray(w*h*4);
      for(let i=3;i<pixels.length;i+=4)pixels[i]=255;
      return pixels;
    }
    if (brightest === 1) return darkSolarSky(view, exposure);
    return displaySky(solarRadiance(view), w, h, exposure);
  }
  if (view.southFibre) {
    const light = new Float32Array(w * h * 3);
    drawSouthFibres(light, view, view.southFibre, view.isolatedSouth);
    return displaySky(light, w, h);
  }
  return finishSky(galacticSkyPass(view, Infinity));
}

// Keep the colour accumulator private across yields. A new camera can
// discard a partial integration without ever displaying a strip of sky.
export function* galacticSkyPass(view: GalaxyView, slice: number) {
  const { width: w, height: h } = view;
  const layers = galacticLayers(view);
  const nearby = layers.some(({ d }) => d < 10);
  const local = norm3(view.eye) < 4350*auPerLightYear;
  const limit = local ? (view.medium ? 180 : 240) : 510;
  const coarseScale = nearby ? Math.min(1, limit / w, (limit*.68) / h) : 1;
  const width = Math.max(1, Math.round(w * coarseScale)),
    height = Math.max(1, Math.round(h * coarseScale));
  const broad = yield* diffuseSkyPass({
    ...view,
    width,
    height,
    cx: view.cx * coarseScale,
    cy: view.cy * coarseScale,
    focal: view.focal * coarseScale,
  }, slice);
  if (slice !== Infinity) yield;
  const light = resampleSky(broad, width, height, w, h);
  for (const { id, v, g, gain, dust, stars, x0, y0, x1, y1 } of layers) {
    if (dust > 0.001) yield* resolveDust(light, v, id, dust, gain, x0, y0, x1, y1, slice);
    if (stars > 0.001) {
      if (slice !== Infinity) yield;
      addGalacticLights(light, v, g.galaxy, stars);
    }
  }
  return displaySky(light, w, h, view.skyExposure);
}

function displaySky(light: Float32Array, w: number, h: number, exposure=1) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    data[i * 4] = toDisplay(exposure*(0.00075 + light[i * 3] * 0.65));
    data[i * 4 + 1] = toDisplay(exposure*(0.00105 + light[i * 3 + 1] * 0.65));
    data[i * 4 + 2] = toDisplay(exposure*(0.0021 + light[i * 3 + 2] * 0.65));
    data[i * 4 + 3] = 255;
  }
  return data;
}
