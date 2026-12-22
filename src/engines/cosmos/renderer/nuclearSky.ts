import { cross3, dot3, normalize3, scale3 } from '../physics/ephemeris';
import type { Vec3 } from '../types';
import { diffuseSky } from './galaxySky';
import { fromNucleus, sgrWaypoint } from './sgrFlight';
import { downsampleRgba8Box2x2 } from './texture-manager';
import { noise } from './terrainNoise';

export const skyWidth = 2048,
  skyHeight = 1024,
  flowWidth = 1024,
  flowHeight = 512;
const tau = 2 * Math.PI;
const clamp = (v: number) => Math.max(0, Math.min(1, v));
let assets: { sky: Uint8Array<ArrayBuffer>; flow: Uint8Array<ArrayBuffer> } | undefined;
function nuclearBackground() {
  // Reuse the same galactic populations, obscuration and viewpoint as free
  // flight. The optical field is generated in all six directions just once.
  const size = 56;
  const directions: Vec3[] = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ];
  const faces = directions.map((d) => {
    const back = scale3(d, -1),
      right = normalize3(cross3(Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0], back)),
      up = cross3(back, right);
    const pixels = diffuseSky({
      eye: sgrWaypoint.position,
      right: fromNucleus(right),
      up: fromNucleus(up),
      front: fromNucleus(back),
      width: size,
      height: size,
      cx: size / 2,
      cy: size / 2,
      focal: size / 2,
    });
    return { right, up, pixels };
  });
  const sky = new Uint8Array(skyWidth * skyHeight * 4);
  const cos = new Float64Array(skyWidth),
    sin = new Float64Array(skyWidth);
  for (let x = 0; x < skyWidth; x++) {
    const lon = ((x + 0.5) / skyWidth - 0.5) * tau;
    cos[x] = Math.cos(lon);
    sin[x] = Math.sin(lon);
  }
  for (let y = 0; y < skyHeight; y++) {
    const lat = Math.PI * ((y + 0.5) / skyHeight - 0.5),
      cz = Math.cos(lat),
      z = Math.sin(lat);
    for (let x = 0; x < skyWidth; x++) {
      const d: Vec3 = [cz * cos[x], cz * sin[x], z];
      const axis =
        Math.abs(d[0]) > Math.abs(d[1])
          ? Math.abs(d[0]) > Math.abs(z)
            ? 0
            : 2
          : Math.abs(d[1]) > Math.abs(z)
            ? 1
            : 2;
      const face = faces[axis * 2 + (d[axis] < 0 ? 1 : 0)],
        major = Math.abs(d[axis]);
      const u = clamp(0.5 + (0.5 * dot3(d, face.right)) / major) * (size - 1),
        v = clamp(0.5 - (0.5 * dot3(d, face.up)) / major) * (size - 1);
      const i = Math.min(size - 2, Math.floor(u)),
        j = Math.min(size - 2, Math.floor(v)),
        a = u - i,
        b = v - j,
        k = 3 * (size * j + i),
        o = 4 * (skyWidth * y + x),
        p = face.pixels;
      for (let c = 0; c < 3; c++) {
        const top = p[k + c] * (1 - a) + p[k + 3 + c] * a,
          bottom = p[k + size * 3 + c] * (1 - a) + p[k + size * 3 + 3 + c] * a;
        sky[o + c] = Math.round(
          3 + 67 * Math.sqrt(1 - Math.exp(-0.65 * Math.max(0, top + (bottom - top) * b))),
        );
      }
      sky[o + 3] = 255;
    }
  }
  // Unresolved stars in the nuclear cluster. This synthetic population is
  // isotropic in solid angle and stays fixed when tracking the curved rays.
  let seed = 913765;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let n = 0; n < 16200; n++) {
    const lon = random(),
      lat = Math.asin(random() * 2 - 1),
      amplitude = 16 + 200 * random() ** 5,
      heat = random();
    const x = skyWidth * lon - 0.5,
      y = skyHeight * (0.5 + lat / Math.PI) - 0.5;
    const cs = Math.max(0.025, Math.cos(lat)),
      sigma = 0.45 + 0.35 * (amplitude / 216),
      extent = Math.ceil((sigma * 3) / cs);
    for (let j = Math.max(0, Math.floor(y) - 3); j <= Math.min(skyHeight - 1, Math.ceil(y) + 3); j++)
      for (let i = Math.floor(x) - extent; i <= Math.ceil(x) + extent; i++) {
        const gain = amplitude * Math.exp(-((i - x) ** 2 * cs ** 2 + (j - y) ** 2) / (2 * sigma * sigma));
        const k = 4 * (j * skyWidth + (((i % skyWidth) + skyWidth) % skyWidth));
        sky[k] = Math.min(255, sky[k] + gain * (0.75 + 0.25 * heat));
        sky[k + 1] = Math.min(255, sky[k + 1] + gain * (0.88 - 0.11 * heat));
        sky[k + 2] = Math.min(255, sky[k + 2] + gain * (1 - 0.42 * heat));
      }
  }
  return sky;
}
export function nuclearMedia() {
  if (assets) return assets;
  const flow = new Uint8Array(flowWidth * flowHeight * 4);
  for (let j = 0; j < flowHeight; j++) {
    const v = (j + 0.5) / flowHeight;
    for (let i = 0; i < flowWidth; i++) {
      const az = (tau * (i + 0.5)) / flowWidth;
      const warp = noise(2.4 * Math.cos(az), 2.4 * Math.sin(az), v * 6);
      const a = az + 2.2 * v + 0.3 * warp,
        c = Math.cos(a),
        s = Math.sin(a);
      const diffuse = noise(4 * c, 4 * s, 21 * v + warp * 2);
      const strand = noise(11 * c, 11 * s, 65 * v + warp * 4);
      const fine = noise(31 * c, 31 * s, 177 * v + warp * 9);
      // Fold an additional field into narrow emitting strands. The texture
      // closes in azimuth; differential rotation then advects it at each radius.
      const thread = noise(26 * c + 3 * strand, 26 * s + diffuse, 138 * v + 6 * strand + 4 * warp);
      const ridge = (1 - Math.abs(2 * thread - 1)) ** 4;
      const k = 4 * (j * flowWidth + i);
      flow[k] = Math.round(255 * clamp(0.39 * diffuse + 0.22 * strand + 0.16 * fine + 0.23 * ridge));
      flow[k + 1] = Math.round(255 * clamp(0.6 * strand + 0.4 * ridge));
      flow[k + 3] = 255;
    }
  }
  return (assets = { flow, sky: nuclearBackground() });
}

let flowLevels: Uint8Array[] | undefined;
export function nuclearFlowLevels() {
  if (flowLevels) return flowLevels;
  const levels: Uint8Array[] = [nuclearMedia().flow];
  for (let w = flowWidth, h = flowHeight; h > 2; w /= 2, h /= 2) {
    levels.push(downsampleRgba8Box2x2(levels[levels.length - 1], w, h, w / 2, h / 2));
  }
  return (flowLevels = levels);
}

let skyLevels: Uint8Array<ArrayBuffer>[] | undefined;
export function nuclearSkyLevels() {
  if (skyLevels) return skyLevels;
  const levels = [nuclearMedia().sky];
  let w = skyWidth,
    h = skyHeight;
  while (w > 1) {
    const src = levels[levels.length - 1],
      width = w / 2,
      height = Math.max(1, h / 2);
    const dest = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) {
      const y0 = Math.min(h - 1, y * 2),
        y1 = Math.min(h - 1, y0 + 1);
      // Latitude rows cover different solid angles. The map encodes sqrt(radiance).
      const a = Math.sin((Math.PI * (y0 + 0.5)) / h),
        b = Math.sin((Math.PI * (y1 + 0.5)) / h);
      const top = (0.5 * a) / (a + b),
        bottom = 0.5 - top;
      for (let x = 0; x < width; x++) {
        const first = 4 * (w * y0 + 2 * x),
          second = 4 * (w * y1 + 2 * x),
          dst = 4 * (width * y + x);
        for (let ch = 0; ch < 3; ch++)
          dest[dst + ch] = Math.round(
            Math.sqrt(
              top * (src[first + ch] ** 2 + src[first + 4 + ch] ** 2) +
                bottom * (src[second + ch] ** 2 + src[second + 4 + ch] ** 2),
            ),
          );
        dest[dst + 3] = 255;
      }
    }
    levels.push(dest);
    w = width;
    h = height;
  }
  return (skyLevels = levels);
}
