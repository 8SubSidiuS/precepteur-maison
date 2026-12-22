import { flightAsset } from './flightAsset';
import type { Vec3 } from '../types';
import type { ProbeLens } from './voyagerView';

export const probeVertexStride = 13;
type ProbeKind = 'voyager' | 'webb' | 'perseverance';
export interface ProbeMesh {
  vertices: Float32Array;
  indices: Uint16Array | Uint32Array;
  kind: ProbeKind | 'ice';
  porous?: boolean;
}
export function decodeSpacecraft(bytes: ArrayBuffer, kind: ProbeKind): ProbeMesh {
  const header = new DataView(bytes);
  const webb = kind === 'webb', wide = kind !== 'voyager';
  if (bytes.byteLength < 12 || header.getUint32(0) !== (webb ? 0x4a575331 : kind === 'perseverance' ? 0x50525331 : 0x56475231))
    throw Error('Signature de maillage spatial invalide');
  const count = header.getUint32(4, true),
    length = header.getUint32(8, true);
  if (
    !count ||
    count > (wide ? 500000 : 65535) ||
    !length ||
    length % 3 ||
    bytes.byteLength !== 12 + count * 16 + length * (wide ? 4 : 2)
  )
    throw Error('Maillage spatial incomplet');
  const vertices = new Float32Array(count * probeVertexStride);
  for (let i = 0; i < count; i++) {
    const k = 12 + 16 * i,
      v = i * probeVertexStride;
    for (let c = 0; c < 3; c++) {
      vertices[v + c] = header.getInt16(k + 2 * c, true) * 0.001;
      vertices[v + 3 + c] = header.getInt8(k + 6 + c) / 127;
      vertices[v + 6 + c] = (header.getUint8(k + 9 + c) / 255) ** 2.2;
    }
    vertices[v + 9] = header.getUint8(k + 12) / 255;
    vertices[v + 10] = header.getUint8(k + 13) / 255;
    vertices[v + 11] = kind === 'perseverance' ? header.getUint8(k+14) : webb ? header.getUint8(k + 14) / 255 : 1;
    vertices[v + 12] = webb ? header.getUint8(k + 15) / 255 : 1;
  }
  const indices = new (wide ? Uint32Array : Uint16Array)(bytes, 12 + count * 16, length);
  if (indices.some((i) => i >= count)) throw Error('Indice hors du maillage spatial');
  return { vertices, indices, kind };
}
export const decodeVoyager = (bytes: ArrayBuffer) => decodeSpacecraft(bytes, 'voyager');
const loading = new Map<ProbeKind, Promise<ProbeMesh>>();
export function loadProbeMesh(kind: ProbeKind) {
  const pending = loading.get(kind);
  if (pending) return pending;
  const result = flightAsset('/cosmos/models/' + kind + '-v1.bin')
    .then((bytes) => decodeSpacecraft(bytes, kind))
    .catch((error) => {
      loading.delete(kind);
      throw error;
    });
  loading.set(kind, result);
  return result;
}

export const shadowSize = 768,
  shadowSpan = 17.4;
const shadowX = 8.7,
  shadowZ = 4.6;
export interface ProbeShadow {
  depths: Float32Array;
  projected: Float32Array;
}
const displayResponse = Uint8Array.from(
  { length: 4097 },
  (_, i) => 255 * (1 - Math.exp((-1.65 * i) / 512)) ** (1 / 2.2),
);
function shadowVisibility(depths: Float32Array, x: number, y: number, height: number) {
  const left = Math.floor(x - 0.5),
    top = Math.floor(y - 0.5),
    fx = x - 0.5 - left,
    fy = y - 0.5 - top;
  if (left < 0 || top < 0 || left + 1 >= shadowSize || top + 1 >= shadowSize) return 1;
  const i = top * shadowSize + left,
    limit = height + 0.019;
  return (
    (1 - fy) * ((1 - fx) * Number(depths[i] <= limit) + fx * Number(depths[i + 1] <= limit)) +
    fy *
      ((1 - fx) * Number(depths[i + shadowSize] <= limit) + fx * Number(depths[i + shadowSize + 1] <= limit))
  );
}
// Shared triangle coverage for orthographic shadow maps and software perspective
// surfaces. z is height towards the light or inverse camera depth, respectively.
function raster(
  indices: ProbeMesh['indices'],
  projected: Float32Array,
  w: number,
  h: number,
  depth: Float32Array,
  pixels?: Uint8ClampedArray,
  shadow?: ProbeShadow,
) {
  const stride = pixels ? 12 : 3;
  for (let t = 0; t < indices.length; t += 3) {
    const i = indices[t] * stride,
      j = indices[t + 1] * stride,
      k = indices[t + 2] * stride;
    const ax = projected[i],
      ay = projected[i + 1],
      az = projected[i + 2];
    const bx = projected[j],
      by = projected[j + 1],
      bz = projected[j + 2];
    const cx = projected[k],
      cy = projected[k + 1],
      cz = projected[k + 2];
    if (pixels && Math.min(az, bz, cz) <= 0) continue;
    const ux = bx - ax,
      uy = by - ay,
      vx = cx - ax,
      vy = cy - ay,
      det = ux * vy - uy * vx;
    if (Math.abs(det) < 1e-7) continue;
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)),
      x1 = Math.min(w - 1, Math.floor(Math.max(ax, bx, cx) - 0.5));
    const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)),
      y1 = Math.min(h - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
    const inv = 1 / det;
    for (let y = y0; y <= y1; y++) {
      const dy = y + 0.5 - ay;
      let a = ((x0 + 0.5 - ax) * vy - dy * vx) * inv,
        b = (ux * dy - uy * (x0 + 0.5 - ax)) * inv;
      for (let x = x0; x <= x1; x++, a += vy * inv, b -= uy * inv) {
        if (a < 0 || b < 0 || a + b > 1) continue;
        const c = 1 - a - b,
          z = c * az + a * bz + b * cz,
          idx = y * w + x;
        if (z <= depth[idx]) continue;
        depth[idx] = z;
        if (pixels) {
          const iz = 1 / z;
          const sx = (c * projected[i + 9] + a * projected[j + 9] + b * projected[k + 9]) * iz;
          const sy = (c * projected[i + 10] + a * projected[j + 10] + b * projected[k + 10]) * iz;
          const height = (c * projected[i + 11] + a * projected[j + 11] + b * projected[k + 11]) * iz;
          const visibility = shadowVisibility(shadow!.depths, sx, sy, height);
          for (let ch = 0; ch < 3; ch++) {
            const direct = c * projected[i + 3 + ch] + a * projected[j + 3 + ch] + b * projected[k + 3 + ch];
            const ambient = c * projected[i + 6 + ch] + a * projected[j + 6 + ch] + b * projected[k + 6 + ch];
            pixels[4 * idx + ch] =
              displayResponse[Math.min(4096, Math.round((ambient + visibility * direct) * iz * 512))];
          }
          pixels[4 * idx + 3] = 255;
        }
      }
    }
  }
}
export function rasterShadow(indices: ProbeMesh['indices'], projected: Float32Array, size: number) {
  const depths = new Float32Array(size * size).fill(-Infinity);
  raster(indices, projected, size, size, depths);
  return depths;
}
let lastShadow: { mesh: ProbeMesh; key: string; value: ProbeShadow } | undefined;
export function voyagerShadows(mesh: ProbeMesh, sun: Vec3) {
  const key = sun.map((v) => Math.round(v * 3000)).join('/');
  if (lastShadow?.key === key && lastShadow.mesh === mesh) return lastShadow.value;
  const size = shadowSize,
    v = mesh.vertices,
    count = v.length / probeVertexStride,
    p = new Float32Array(count * 3),
    zbuf = new Float32Array(size * size).fill(-Infinity);
  // Shear into the plane y=0 along the solar direction. The antenna tracks
  // Earth, so the Sun stays within a fraction of a degree of local +Y.
  for (let i = 0; i < count; i++) {
    const k = probeVertexStride * i,
      x = v[k] - (v[k + 1] * sun[0]) / sun[1],
      z = v[k + 2] - (v[k + 1] * sun[2]) / sun[1];
    if (mesh.kind === 'webb') p.set([((x + 12) * size) / 23, ((z + 8) * size) / 16, v[k + 1]], 3 * i);
    else p.set([((x + shadowX) * size) / shadowSpan, ((z + shadowZ) * size) / shadowSpan, v[k + 1]], 3 * i);
  }
  raster(mesh.indices, p, size, size, zbuf);
  const value = { depths: zbuf, projected: p };
  lastShadow = { mesh, key, value };
  return value;
}
// With auto-exposure set for an object in local sunlight, the same material
// has the same display response at either spacecraft. Real irradiance is reported separately.
function shadeVoyager(mesh: ProbeMesh, lens: ProbeLens) {
  const v = mesh.vertices,
    colors = new Float32Array((v.length / probeVertexStride) * 3),
    [sx, sy, sz] = lens.sun;
  for (let i = 0; i < v.length / probeVertexStride; i++) {
    const k = i * probeVertexStride,
      ex = lens.eye[0] - v[k],
      ey = lens.eye[1] - v[k + 1],
      ez = lens.eye[2] - v[k + 2],
      len = Math.hypot(ex, ey, ez);
    const nx = v[k + 3],
      ny = v[k + 4],
      nz = v[k + 5],
      flip = nx * ex + ny * ey + nz * ez < 0 ? -1 : 1;
    const nl = Math.max(0, flip * (nx * sx + ny * sy + nz * sz)),
      nv = Math.max(0.001, Math.abs((nx * ex + ny * ey + nz * ez) / len));
    const hx = sx + ex / len,
      hy = sy + ey / len,
      hz = sz + ez / len,
      hl = Math.hypot(hx, hy, hz) || 1;
    const nh = Math.max(0, (flip * (nx * hx + ny * hy + nz * hz)) / hl),
      lh = Math.max(0, (sx * hx + sy * hy + sz * hz) / hl);
    const metal = v[k + 9],
      rough = v[k + 10],
      a2 = rough ** 4;
    const distribution = a2 / (Math.PI * (nh * nh * (a2 - 1) + 1) ** 2);
    const visibility =
      0.5 /
      Math.max(0.0001, nl * Math.sqrt(a2 + (1 - a2) * nv * nv) + nv * Math.sqrt(a2 + (1 - a2) * nl * nl));
    const fresnel = (1 - lh) ** 5;
    for (let c = 0; c < 3; c++) {
      const base = v[k + 6 + c] * warmCoating(metal, mesh.kind === 'webb' && flip * ny > 0, c),
        f0 = 0.04 * (1 - metal) + base * metal,
        F = f0 + (1 - f0) * fresnel;
      const reflected = base * (1 - metal) * (1 - F) + Math.PI * distribution * visibility * F;
      colors[i * 3 + c] = mesh.kind === 'ice'
        ? base * nl * (.62 + .76 / (nl + nv))
        : nl * reflected;
    }
  }
  return colors;
}
// Project the reflected ray onto two finite virtual panels, one in front of
// the optics and one above the cold face. Gradual edges represent a diffuser.
function inspectionFill(
  rx: number,
  ry: number,
  rz: number,
  x: number,
  y: number,
  z: number,
  metal: number,
  rough: number,
  nx: number,
  ny: number,
  nz: number,
  keyVisibility: number,
  topVisibility: number,
) {
  const t = (12 - x) / Math.max(0.001, rx);
  const u = (z + t * rz + 3.8) / 3.5,
    v = (y + t * ry + 0.8) / 1.85;
  const panel = rx > 0 && t > 0 ? 1 / (1 + (u * u + v * v) ** 2) : 0;
  const t2 = (-12 - y) / Math.min(-0.001, ry),
    u2 = (x + t2 * rx - 2) / 6,
    v2 = (z + t2 * rz - 1.5) / 9;
  const top = ry < 0 && t2 > 0 ? 1 / (1 + (u2 * u2 + v2 * v2) ** 2) : 0;
  const diffuse =
    0.1 +
    0.48 * keyVisibility * Math.max(0, 0.89 * nx - 0.33 * ny - 0.31 * nz) +
    0.33 * topVisibility * Math.max(0, 0.16 * nx - 0.96 * ny + 0.23 * nz);
  return (
    diffuse * (1 - metal) +
    metal *
      (0.056 +
        (0.8 + 0.2 * rough) * (2.1 * panel * keyVisibility + 1.6 * top * topVisibility) +
        0.1 * Math.abs(rz))
  );
}
function warmCoating(metal: number, facingWarmSide: boolean, channel: number) {
  return metal > 0.88 && metal < 0.9 && facingWarmSide
    ? channel === 0
      ? 0.68
      : channel === 1
        ? 0.32
        : 0.46
    : 1;
}
export function paintVoyager(mesh: ProbeMesh, lens: ProbeLens, shadow: ProbeShadow, w: number, h: number) {
  const n = mesh.vertices.length / probeVertexStride,
    p = new Float32Array(n * 12);
  const colors = shadeVoyager(mesh, lens);
  const v = mesh.vertices,
    [rx, ry, rz] = lens.right,
    [ux, uy, uz] = lens.up,
    [fx, fy, fz] = lens.front;
  for (let i = 0; i < n; i++) {
    const j = probeVertexStride * i,
      x = v[j] - lens.eye[0],
      y = v[j + 1] - lens.eye[1],
      z = v[j + 2] - lens.eye[2],
      depth = -(fx * x + fy * y + fz * z);
    const inv = depth > 0.025 ? 1 / depth : 0;
    p[12 * i] = (0.5 + 0.5 * (lens.cx + lens.fx * (rx * x + ry * y + rz * z) * inv)) * w;
    p[12 * i + 1] = (0.5 - 0.5 * (lens.cy + lens.fy * (ux * x + uy * y + uz * z) * inv)) * h;
    p[12 * i + 2] = inv;
    let fill = mesh.kind === 'ice' ? 0.002 : 0.025;
    let warm = false;
    if (mesh.kind === 'webb') {
      fill = 0.001;
      {
        const nx = v[j + 3],
          ny = v[j + 4],
          nz = v[j + 5],
          len = Math.hypot(x, y, z) || 1;
        const d = (nx * x + ny * y + nz * z) / len;
        const rx = x / len - 2 * d * nx,
          ry = y / len - 2 * d * ny,
          rz = z / len - 2 * d * nz;
        const sign = d > 0 ? -1 : 1;
        warm = sign * ny > 0;
        if (lens.inspectionLight)
          fill += inspectionFill(
            rx,
            ry,
            rz,
            v[j],
            v[j + 1],
            v[j + 2],
            v[j + 9],
            v[j + 10],
            nx * sign,
            ny * sign,
            nz * sign,
            v[j + 11],
            v[j + 12],
          );
      }
    }
    for (let c = 0; c < 3; c++) {
      p[12 * i + 3 + c] = colors[i * 3 + c] * inv;
      p[12 * i + 6 + c] = v[j + 6 + c] * warmCoating(v[j + 9], warm, c) * fill * inv;
      p[12 * i + 9 + c] = shadow.projected[3 * i + c] * inv;
    }
  }
  const pixels = new Uint8ClampedArray(w * h * 4);
  raster(mesh.indices, p, w, h, new Float32Array(w * h), pixels, shadow);
  return pixels;
}
