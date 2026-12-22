import { cross3, dot3, normalize3 } from '../physics/ephemeris';
import type { Vec3 } from '../types';
import type { Ground, RoverRoute, RoverStop } from './jezero';
import { probeVertexStride, rasterShadow } from './voyagerMesh';

export type SurfaceMesh = { vertices: Float32Array; indices: Uint32Array; rockIndexStart?: number };
function hash(x: number, y: number, seed = 0) {
  let n =
    Math.imul(x + 13579, 1597334677) ^ Math.imul(y - 7561, 3812015801) ^ Math.imul(seed + 17, 2246822519);
  n = Math.imul(n ^ (n >>> 16), 2246822519);
  return ((n ^ (n >>> 13)) >>> 0) / 4294967296;
}
export function jezeroSurface(
  stop: RoverStop,
  ground: Ground,
  cx: number,
  cy: number,
  map = false,
): SurfaceMesh {
  const vertices: number[] = [],
    indices: number[] = [];
  function vertex(x: number, y: number, z: number, n: Vec3, color: Vec3, material: number) {
    const i = vertices.length / probeVertexStride;
    vertices.push(x, y, z, ...n, ...color, material, 0.86, 1, 1);
    return i;
  }
  const half = map ? 64 : 16,
    side = 2 * half + 1;
  // Concentric grids share their edges. At each transition even vertices already
  // coincide; snap odd boundary heights to the coarse edge to avoid cracks.
  for (let level = 0; level < (map ? 4 : 15); level++) {
    const step = (map ? 128 : 0.25) * 2 ** level,
      base = vertices.length / probeVertexStride;
    for (let j = -half; j <= half; j++)
      for (let i = -half; i <= half; i++) {
        const x = cx + i * step,
          y = cy + j * step;
        let z = ground(x, y);
        if (Math.abs(i) === half && Math.abs(j % 2) === 1)
          z = (ground(x, y - step) + ground(x, y + step)) / 2;
        else if (Math.abs(j) === half && Math.abs(i % 2) === 1)
          z = (ground(x - step, y) + ground(x + step, y)) / 2;
        const d = Math.max(0.5, step * 0.55),
          sx = (ground(x + d, y) - ground(x - d, y)) / (2 * d),
          sy = (ground(x, y + d) - ground(x, y - d)) / (2 * d);
        const n = normalize3([Number.isFinite(sx) ? -sx : 0, Number.isFinite(sy) ? -sy : 0, 1]);
        vertex(x, y, z, n, [0.39, 0.211, 0.118], -1);
      }
    for (let j = 0; j < side - 1; j++)
      for (let i = 0; i < side - 1; i++) {
        if (level && i >= half / 2 && i < 1.5 * half && j >= half / 2 && j < 1.5 * half) continue;
        const a = base + j * side + i,
          b = a + 1,
          c = a + side,
          d = c + 1;
        if ([a, b, c, d].every((k) => Number.isFinite(vertices[k * probeVertexStride + 2])))
          indices.push(a, b, c, b, d, c);
      }
  }
  // Stable, unmeasured regolith. Shapes are functions of map coordinates,
  // so revisiting the same ground reproduces the same rocks.
  const rockIndexStart = indices.length;
  const cell = 0.77,
    gx = Math.floor((stop.east + cx) / cell),
    gy = Math.floor((stop.north + cy) / cell);
  if (!map)
    for (let j = gy - 28; j <= gy + 28; j++)
      for (let i = gx - 28; i <= gx + 28; i++) {
        const v = hash(i, j);
        if (v > 0.42) continue;
        const x = (i + hash(i, j, 1)) * cell - stop.east,
          y = (j + hash(i, j, 2)) * cell - stop.north,
          z = ground(x, y);
        if (!Number.isFinite(z) || Math.hypot(x, y) < 2.1) continue;
        const r = 0.026 + 0.24 * hash(i, j, 3) ** 3,
          ratio = 0.45 + 0.55 * hash(i, j, 4),
          angle = hash(i, j, 5) * 6.28,
          h = r * (0.48 + 0.53 * hash(i, j, 6));
        const shade = 0.38 + 0.58 * hash(i, j, 7),
          rgb: Vec3 = [0.24 * shade, 0.154 * shade, 0.108 * shade];
        const rings: number[][] = [];
        for (let k = 0; k < 2; k++) {
          const ring: number[] = [];
          for (let t = 0; t < 6; t++) {
            const a = (t * Math.PI) / 3,
              rr = r * (k ? 0.76 : 1) * (0.8 + 0.36 * hash(i, j, 8 + t)),
              dx = rr * Math.cos(a),
              dy = rr * Math.sin(a) * ratio;
            const px = x + Math.cos(angle) * dx - Math.sin(angle) * dy,
              py = y + Math.sin(angle) * dx + Math.cos(angle) * dy;
            ring.push(
              vertex(
                px,
                py,
                z + (k ? h * (0.54 + 0.35 * hash(i, j, t + 18)) : -h * 0.32),
                normalize3([px - x, py - y, k ? h * 0.52 : 0]),
                rgb,
                -0.5,
              ),
            );
          }
          rings.push(ring);
        }
        const top = vertex(x + r * 0.14, y, z + h, [0, 0, 1], rgb, -0.5);
        for (let t = 0; t < 6; t++) {
          const u = (t + 1) % 6,
            a = rings[0][t],
            b = rings[0][u],
            c = rings[1][t],
            d = rings[1][u];
          indices.push(a, b, c, b, d, c, c, d, top);
        }
      }
  return { vertices: Float32Array.from(vertices), indices: Uint32Array.from(indices), rockIndexStart };
}
export function driveRibbon(
  route: RoverRoute,
  stop: RoverStop,
  ground: Ground,
  map: boolean,
  mapWidth = 8,
): SurfaceMesh {
  const verts: number[] = [],
    inds: number[] = [],
    width = map ? mapWidth : 0.09;
  for (const drive of route.drives) {
    const xy = drive.xy;
    let prior = -1;
    for (let i = 0; i < xy.length; i += 2) {
      const x = xy[i] - stop.east,
        y = xy[i + 1] - stop.north;
      if (!map && Math.hypot(x, y) > 650) {
        prior = -1;
        continue;
      }
      const a = Math.max(0, i - 2),
        b = Math.min(xy.length - 2, i + 2),
        dx = xy[b] - xy[a],
        dy = xy[b + 1] - xy[a + 1],
        length = Math.hypot(dx, dy);
      if (length < 1e-4) continue;
      const ix = verts.length / probeVertexStride;
      for (const sign of [-1, 1]) {
        const xx = x + (sign * width * dy) / length,
          yy = y - (sign * width * dx) / length;
        const z = ground(xx, yy);
        verts.push(xx, yy, z + (map ? 2.5 : 0.035), 0, 0, 1, 0.97, 0.64, 0.19, -2, 1, 1, 1);
      }
      if (prior >= 0) inds.push(prior, prior + 1, ix, ix, prior + 1, ix + 1);
      prior = ix;
    }
  }
  return { vertices: new Float32Array(verts), indices: new Uint32Array(inds) };
}

export const rockShadowSize = 640,
  rockShadowSpan = 58;
export function surfaceShadow(mesh: SurfaceMesh, sun: Vec3, centre: Vec3) {
  const right = normalize3(cross3(sun, Math.abs(sun[2]) > 0.96 ? [0, 1, 0] : [0, 0, 1])),
    up = cross3(sun, right);
  const count = mesh.vertices.length / probeVertexStride,
    p = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const j = i * probeVertexStride,
      v: Vec3 = [
        mesh.vertices[j] - centre[0],
        mesh.vertices[j + 1] - centre[1],
        mesh.vertices[j + 2] - centre[2],
      ];
    p[i * 3] = (0.5 + dot3(v, right) / rockShadowSpan) * rockShadowSize;
    p[i * 3 + 1] = (0.5 + dot3(v, up) / rockShadowSpan) * rockShadowSize;
    p[i * 3 + 2] = dot3(v, sun);
  }
  return {
    depths: rasterShadow(
      mesh.indices.subarray(mesh.rockIndexStart ?? mesh.indices.length),
      p,
      rockShadowSize,
    ),
    right,
    up,
    centre,
  };
}
