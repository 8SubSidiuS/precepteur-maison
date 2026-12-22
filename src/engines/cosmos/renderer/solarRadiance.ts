import type { GalaxyView } from './galaxySky';
import field from './solar-radiance.json';

// Diffuse emission integrated in 3D by prepare-solar-radiance.cjs. Within
// 1000 AU the local displacement is < 0.005 pc. This approximation is only
// for the distant, diffuse component during software motion. The flyby
// surfaces, stars and nearby solar-system objects keep their own parallax.
const n = field.cells,
  stride = n + 1;
let values: Float32Array | undefined;
export function nearSolarSky(view: GalaxyView) {
  return (
    !view.medium &&
    !view.dustMode &&
    !view.crabBand &&
    !view.southFibre &&
    !view.nucleus &&
    view.reflection === undefined &&
    !view.halley &&
    Math.hypot(...view.eye) < 1000
  );
}

let maximum = 0;
function coefficients() {
  if (!values) {
    values = Float32Array.from(atob(field.coefficients), (code) => (code.charCodeAt(0) / 255) ** 2);
    for (const value of values) maximum = Math.max(maximum, value);
  }
  return values;
}
export function maximumSolarRadiance() {
  coefficients();
  // Bilinear interpolation cannot exceed the brightest stored channel.
  return maximum;
}
// In short exposures the whole diffuse sky fits in the first two
// display codes. Classify spans in the cube before interpolating light.
// Include the extra row and column of bilinear taps in each bound.
const block = 4;
const across = Math.ceil(n / block);
let limits: Float32Array | undefined;
function cellLimits(coeff: Float32Array) {
  if (limits) return limits;
  limits = new Float32Array(2 * 6 * across * across);
  for (let f = 0, at = 0; f < 6; f++) {
    for (let j = 0; j < n; j += block) {
      for (let i = 0; i < n; i += block) {
        let low = Infinity,
          high = 0;
        for (let y = j; y <= Math.min(n, j + block); y++) {
          const start = 3 * ((f * stride + y) * stride + i);
          for (let k = start; k < start + 3 * (Math.min(block, n - i) + 1); k++) {
            low = Math.min(low, coeff[k]);
            high = Math.max(high, coeff[k]);
          }
        }
        limits[at++] = low;
        limits[at++] = high;
      }
    }
  }
  return limits;
}

export function darkSolarSky(view: GalaxyView, exposure: number) {
  const pixels = new Uint8ClampedArray(4 * view.width * view.height);
  sampleField(view, undefined, pixels, exposure);
  return pixels;
}

export function solarRadiance(view: GalaxyView) {
  const light = new Float32Array(view.width * view.height * 3);
  sampleField(view, light);
  return light;
}

function sampleField(view: GalaxyView, light?: Float32Array, pixels?: Uint8ClampedArray, exposure = 1) {
  const coeff = coefficients();
  const { width, height, cx, cy, focal, right, up, front } = view;
  const bounds = pixels ? cellLimits(coeff) : undefined;
  const midpoint = -Math.log1p(-((0.5 / 255) ** 2)) / exposure;
  const red = (midpoint - 0.00075) / 0.65,
    green = (midpoint - 0.00105) / 0.65,
    blue = (midpoint - 0.0021) / 0.65;
  const dx = right[0] / focal,
    dy = right[1] / focal,
    dz = right[2] / focal;
  for (let row = 0, k = 0, out = 0; row < height; row++) {
    const u = (0.5 - cx) / focal,
      v = (cy - row - 0.5) / focal;
    let x = -front[0] + u * right[0] + v * up[0],
      y = -front[1] + u * right[1] + v * up[1],
      z = -front[2] + u * right[2] + v * up[2];
    for (let col = 0; col < width; col++, x += dx, y += dy, z += dz) {
      const X = Math.abs(x),
        Y = Math.abs(y),
        Z = Math.abs(z);
      // The order of tangent axes is cyclic on both signs of each face.
      const axis = X >= Y && X >= Z ? 0 : Y >= Z ? 1 : 2;
      const major = axis === 0 ? x : axis === 1 ? y : z;
      const scale = (0.5 * n) / Math.abs(major);
      const a = 0.5 * n + scale * (axis === 0 ? y : axis === 1 ? z : x);
      const b = 0.5 * n + scale * (axis === 0 ? z : axis === 1 ? x : y);
      const i = Math.max(0, Math.min(n - 1, Math.floor(a))),
        j = Math.max(0, Math.min(n - 1, Math.floor(b)));
      const s = a - i,
        t = b - j;
      const face = axis * 2 + Number(major < 0);
      if (pixels && bounds) {
        const left = (i >> 2) * block,
          top = (j >> 2) * block;
        const at = 2 * ((face * across + (j >> 2)) * across + (i >> 2));
        // At fixed exposure each channel increases monotonically with
        // radiance. A constant output needs no per-pixel tone mapping.
        const level = bounds[at + 1] < blue - 1e-10 ? 0 : bounds[at] > red + 1e-10 ? 1 : -1;
        if (level >= 0) {
          let last = col;
          const jump = Math.min(15, width - 1 - col);
          if (jump > 0) {
            // On a common cube face, each coordinate along a detector
            // row is a ratio of two linear functions, hence monotone.
            const px = x + jump * dx,
              py = y + jump * dy,
              pz = z + jump * dz;
            const m = axis === 0 ? px : axis === 1 ? py : pz;
            const scaleEnd = (0.5 * n) / Math.abs(m);
            const sx = 0.5 * n + scaleEnd * (axis === 0 ? py : axis === 1 ? pz : px);
            const sy = 0.5 * n + scaleEnd * (axis === 0 ? pz : axis === 1 ? px : py);
            if (
              m * major > 0 &&
              sx > left + 1e-9 &&
              sx < left + block - 1e-9 &&
              sy > top + 1e-9 &&
              sy < top + block - 1e-9
            )
              last += jump;
          }
          // Keep the ray recurrence identical at cube seams.
          for (;;) {
            pixels[out++] = level;
            pixels[out++] = level;
            pixels[out++] = level;
            pixels[out++] = 255;
            if (col === last) break;
            col++;
            x += dx;
            y += dy;
            z += dz;
          }
          continue;
        }
      }
      const A = 3 * ((face * stride + j) * stride + i),
        B = A + 3 * stride;
      for (let c = 0; c < 3; c++) {
        const value =
          (1 - t) * (coeff[A + c] + s * (coeff[A + c + 3] - coeff[A + c])) +
          t * (coeff[B + c] + s * (coeff[B + c + 3] - coeff[B + c]));
        if (light) light[k++] = value;
        else if (pixels) {
          // Match the Float32 store followed by the display transfer.
          // Very close to a tie use the forward formula, as log and exp
          // need not round in opposite directions.
          const f = Math.fround(value),
            cut = c === 0 ? red : c === 1 ? green : blue;
          pixels[out++] =
            Math.abs(f - cut) > 1e-10
              ? Number(f > cut)
              : Math.round(
                  255 *
                    Math.sqrt(
                      1 -
                        Math.exp(-exposure * ((c === 0 ? 0.00075 : c === 1 ? 0.00105 : 0.0021) + f * 0.65)),
                    ),
                );
        }
      }
      if (pixels) pixels[out++] = 255;
    }
  }
}
