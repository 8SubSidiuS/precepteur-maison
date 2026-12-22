import type { DiscRequest } from './flightDisc';
import { dot3 } from '../physics/ephemeris';
import { directBeam, twilightStrength, twilightColour, twilightWeight } from './marsTwilight';
import { atmosphereColumn, marsAir } from './marsAir';

// An optical volume in view space, rebuilt for the current camera. Each
// sample integrates the same oblate atmosphere as the final ray pass.
// Store transmission and scattered light separately, in linear space.
const columns = 10,
  rows = 8,
  slices = 13;
const layer = (columns + 1) * (rows + 1);
const skyX = columns * 3,
  skyY = rows * 3;
const firstDepth = 1 / 8192; // about 415 metres along the camera axis
const linear = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2.2);
const encoded = Uint8ClampedArray.from({ length: 4097 }, (_, i) => 255 * (i / 4096) ** (1 / 2.2));
function srgb(value: number) {
  return encoded[Math.min(4096, Math.round(value * 4096))];
}

function quad(field: Float32Array, index: number, u: number, v: number) {
  const below = index + columns + 1;
  return (
    (1 - v) * (field[index] + u * (field[index + 1] - field[index])) +
    v * (field[below] + u * (field[below + 1] - field[below]))
  );
}

export class MarsAerialPerspective {
  private readonly transmission = new Float32Array(layer * slices);
  private readonly scattering = new Float32Array(layer * slices);
  private readonly sky = new Float32Array(4 * (skyX + 1) * (skyY + 1));
  private readonly column = new Float64Array(2);
  private readonly tint = new Float32Array(layer);
  private dusk = 0;
  private base?: Uint8ClampedArray;
  private sx = 1;
  private sy = 1;

  update(request: DiscRequest, width: number, height: number, ground: Uint8ClampedArray) {
    this.base ??= ground.slice();
    this.sx = columns / width;
    this.sy = rows / height;
    const lens = request.lens!;
    const [x, y, z] = lens.eye,
      [fx, fy, fz] = request.front,
      [rx, ry, rz] = request.right,
      [ux, uy, uz] = request.up;
    const [ax, ay, az] = request.sunlight,
      angle = request.sunAngularRadius ?? 0.003;
    this.dusk = twilightStrength(lens.eye, request.sunlight);
    const field = this.sky,
      col = this.column;
    for (let j = 0; j <= skyY; j++) {
      const v = (lens.shiftY ?? 0) + lens.halfHeight * (1 - (2 * j) / skyY);
      for (let i = 0; i <= skyX; i++) {
        const u = (lens.shiftX ?? 0) + lens.halfWidth * ((2 * i) / skyX - 1);
        const qx = fx - u * rx - v * ux,
          qy = fy - u * ry - v * uy,
          qz = fz - u * rz - v * uz;
        // Sky rays have no terrain endpoint. Give them a finer angular grid
        // so their alpha cannot bleed into a ridge in the foreground.
        atmosphereColumn(x, y, z, qx, qy, qz, request.flattening, 0, -Infinity, ax, ay, az, angle, col);
        const k = 4 * (j * (skyX + 1) + i);
        let opacity = 1 - col[0];
        const weight = this.dusk
          ? twilightWeight(-(qx * ax + qy * ay + qz * az) / Math.sqrt(qx * qx + qy * qy + qz * qz))
          : 0;
        if (this.dusk) {
          const peak = Math.max(
            twilightColour(0, marsAir[3], weight, this.dusk),
            twilightColour(2, marsAir[5], weight, this.dusk),
          );
          opacity = Math.min(1, Math.max(opacity, this.dusk * col[1] * peak));
        }
        const light = opacity > 0 ? col[1] / opacity : 0;
        for (let ch = 0; ch < 3; ch++)
          field[k + ch] = srgb(light * twilightColour(ch, marsAir[3 + ch], weight, this.dusk));
        field[k + 3] = srgb(opacity);
        if (i % 3 !== 0 || j % 3 !== 0) continue;
        let index = (j / 3) * (columns + 1) + i / 3;
        this.tint[index] = weight;
        for (let d = 0, depth = firstDepth; d < slices; d++, depth *= 2, index += layer) {
          atmosphereColumn(x, y, z, qx, qy, qz, request.flattening, 0, -depth, ax, ay, az, angle, col);
          this.transmission[index] = col[0];
          this.scattering[index] = col[1];
        }
      }
    }
  }

  // Sample the optical volume once per visible vertex before perspective
  // interpolation. Always start with unfogged albedo, even after many frames.
  vertex(i: number, x: number, y: number, invDepth: number, rgb: Uint8ClampedArray) {
    const u = Math.min(columns, Math.max(0, x * this.sx)),
      v = Math.min(rows, Math.max(0, y * this.sy));
    const a = Math.min(columns - 1, Math.floor(u)),
      b = Math.min(rows - 1, Math.floor(v));
    const w = Math.min(slices - 1, Math.max(0, -Math.log2(invDepth * firstDepth)));
    const d = Math.min(slices - 2, Math.floor(w)),
      f = w - d;
    const index = a + b * (columns + 1) + d * layer;
    const t = this.transmission,
      s = this.scattering;
    const trans = quad(t, index, u - a, v - b) * (1 - f) + quad(t, index + layer, u - a, v - b) * f;
    const light = quad(s, index, u - a, v - b) * (1 - f) + quad(s, index + layer, u - a, v - b) * f;
    const offset = 4 * i;
    const weight = this.dusk ? quad(this.tint, index - d * layer, u - a, v - b) : 0;
    for (let ch = 0; ch < 3; ch++)
      rgb[offset + ch] = srgb(
        linear[this.base![offset + ch]] * trans +
          twilightColour(ch, marsAir[3 + ch], weight, this.dusk) * light,
      );
  }

  background(pixels: Uint8ClampedArray, width: number, height: number, request: DiscRequest) {
    // A solar disc may be much smaller than a sky cell. Resolve it only on
    // unoccluded sky rays, using a single column towards the Sun for motion.
    const lens = request.lens!,
      sun = request.sunlight;
    const angle = request.sunAngularRadius ?? 0.003;
    const xStep = (2 * lens.halfWidth) / width,
      yStep = (2 * lens.halfHeight) / height;
    const normal = -dot3(request.front, sun),
      right = dot3(request.right, sun),
      up = dot3(request.up, sun);
    const strength = normal > 0 && !request.blockers?.length ? this.dusk : 0;
    if (strength)
      atmosphereColumn(
        ...lens.eye,
        -sun[0],
        -sun[1],
        -sun[2],
        request.flattening,
        0,
        -Infinity,
        ...sun,
        angle,
        this.column,
      );
    const sky = this.sky;
    for (let y = 0; y < height; y++) {
      const v = ((y + 0.5) * skyY) / height,
        j = Math.floor(v),
        t = v - j;
      for (let x = 0, out = y * width * 4; x < width; x++, out += 4) {
        if (pixels[out + 3]) continue;
        const u = ((x + 0.5) * skyX) / width,
          i = Math.floor(u),
          s = u - i;
        const top = 4 * (j * (skyX + 1) + i),
          bot = top + 4 * (skyX + 1);
        for (let c = 0; c < 4; c++)
          pixels[out + c] =
            (1 - t) * (sky[top + c] + s * (sky[top + 4 + c] - sky[top + c])) +
            t * (sky[bot + c] + s * (sky[bot + 4 + c] - sky[bot + c]));
        if (strength) {
          const dx = (lens.shiftX ?? 0) + (x + 0.5 - width / 2) * xStep;
          const dy = (lens.shiftY ?? 0) + (height / 2 - y - 0.5) * yStep;
          const length = Math.sqrt(1 + dx * dx + dy * dy);
          const beam = directBeam(
            strength,
            (normal + dx * right + dy * up) / length,
            angle,
            Math.max(xStep, yStep) / length,
            this.column[0],
          );
          if (beam) {
            const alpha = linear[pixels[out + 3]] * (1 - beam),
              total = alpha + beam;
            for (let c = 0; c < 3; c++)
              pixels[out + c] = srgb((linear[pixels[out + c]] * alpha + beam) / total);
            pixels[out + 3] = srgb(total);
          }
        }
      }
    }
  }
}
