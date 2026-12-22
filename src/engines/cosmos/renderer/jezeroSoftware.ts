import { probeVertexStride } from './voyagerMesh';
import { rockShadowSize, rockShadowSpan } from './jezeroSurface';
import type { JezeroFrame } from './jezeroGpu';
import { shadowSize, shadowSpan } from './jezero';

// Same geometry and light-space depth as WebGL. A z-buffer and near-plane
// clipping keep the horizon, wheels and foreground pebbles correctly ordered.
const response = Uint8Array.from(
  { length: 4097 },
  (_, i) => 255 * (1 - Math.exp((-1.75 * i) / 1024)) ** (1 / 2.2),
);
// A repeatable patch of granular regolith, generated numerically once. The
// software rasterizer evaluates its metre-scale coordinates in perspective.
const soilSize = 256;
const soil = new Uint8Array(soilSize * soilSize);
for (let y = 0; y < soilSize; y++)
  for (let x = 0; x < soilSize; x++) {
    const cx = x >> 3,
      cy = y >> 3;
    let h = Math.imul(cx + 12, 1597334677) ^ Math.imul(cy + 67, 3812015801);
    h = Math.imul(h ^ (h >>> 16), 2246822519) >>> 0;
    const px = (x & 7) - (2 + ((h >>> 8) & 3)),
      py = (y & 7) - (2 + ((h >>> 11) & 3)),
      rad = 0.5 + (h & 7) * 0.22;
    const distance = Math.hypot(px * 0.85, py * 1.23),
      grain =
        Math.sin(x * 91.1 + y * 47.2) * 0.035 + Math.sin(x * 0.12 + y * 0.18 + Math.sin(y * 0.13)) * 0.026;
    const pebble =
      distance < rad
        ? 0.68 + 0.23 * Math.max(0, (px + py) / Math.max(1, rad))
        : distance < rad + 0.75
          ? 0.85
          : 1;
    soil[y * soilSize + x] = Math.round(190 * (pebble + grain));
  }
export function jezeroSoftware(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  return {
    draw(frame: JezeroFrame) {
      const w = canvas.width,
        h = canvas.height,
        f = Math.min(0.94 * h, 0.98 * w),
        c = frame.camera,
        sh = frame.shadow;
      const data = ctx.createImageData(w, h),
        pix = data.data,
        depth = new Float32Array(w * h),
        sun = frame.sun;
      for (let y = 0; y < h; y++) {
        const elevation = Math.max(0, c.forward[2] + (c.up[2] * (h * 0.5 - y)) / f),
          a = 1 - Math.exp(-elevation * 3);
        const r = 201 - 84 * a,
          g = 149 - 63 * a,
          b = 108 - 42 * a;
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          pix[i] = r;
          pix[i + 1] = g;
          pix[i + 2] = b;
          pix[i + 3] = 255;
        }
      }
      const near = 0.035;
      for (const m of [frame.ground, frame.route, frame.map ? null : frame.rover]) {
        if (!m) continue;
        const v = m.vertices,
          k = probeVertexStride,
          count = v.length / k,
          scr = new Float32Array((count + 4) * 8);
        const rover = m === frame.rover,
          [r, fw, u] = frame.axes;
        for (let i = 0; i < count; i++) {
          const j = i * k,
            s = i * 8,
            x = v[j],
            y = v[j + 1],
            z = v[j + 2],
            a = v[j + 3],
            b = v[j + 4],
            d = v[j + 5];
          const X = rover ? x * r[0] + y * fw[0] + z * u[0] : x,
            Y = rover ? x * r[1] + y * fw[1] + z * u[1] : y,
            Z = rover ? x * r[2] + y * fw[2] + z * u[2] : z;
          const nx = rover ? a * r[0] + b * fw[0] + d * u[0] : a,
            ny = rover ? a * r[1] + b * fw[1] + d * u[1] : b,
            nz = rover ? a * r[2] + b * fw[2] + d * u[2] : d;
          const xx = X - c.eye[0],
            yy = Y - c.eye[1],
            zz = Z - c.eye[2];
          scr[s] = xx * c.right[0] + yy * c.right[1] + zz * c.right[2];
          scr[s + 1] = xx * c.up[0] + yy * c.up[1] + zz * c.up[2];
          scr[s + 2] = xx * c.forward[0] + yy * c.forward[1] + zz * c.forward[2];
          scr[s + 6] = X + frame.east;
          scr[s + 7] = Y + frame.north;
          if (m === frame.route) {
            scr[s + 3] = 245;
            scr[s + 4] = 162;
            scr[s + 5] = 54;
            continue;
          }
          const rx = X - sh.center[0],
            ry = Y - sh.center[1],
            rz = Z - sh.center[2];
          const lx = Math.floor(
            (0.5 + (rx * sh.right[0] + ry * sh.right[1] + rz * sh.right[2]) / shadowSpan) * shadowSize,
          );
          const ly = Math.floor(
            (0.5 + (rx * sh.up[0] + ry * sh.up[1] + rz * sh.up[2]) / shadowSpan) * shadowSize,
          );
          let sunlight =
            lx < 0 ||
            ly < 0 ||
            lx >= shadowSize ||
            ly >= shadowSize ||
            sh.depths[ly * shadowSize + lx] <= rx * sun[0] + ry * sun[1] + rz * sun[2] + 0.018
              ? 1
              : 0;
          const rocks = frame.terrainLight;
          if (rocks && sunlight) {
            const vx = X - rocks.centre[0],
              vy = Y - rocks.centre[1],
              vz = Z - rocks.centre[2];
            const tx = Math.floor(
                (0.5 + (vx * rocks.right[0] + vy * rocks.right[1] + vz * rocks.right[2]) / rockShadowSpan) *
                  rockShadowSize,
              ),
              ty = Math.floor(
                (0.5 + (vx * rocks.up[0] + vy * rocks.up[1] + vz * rocks.up[2]) / rockShadowSpan) *
                  rockShadowSize,
              );
            if (
              tx >= 0 &&
              tx < rockShadowSize &&
              ty >= 0 &&
              ty < rockShadowSize &&
              rocks.depths[ty * rockShadowSize + tx] > vx * sun[0] + vy * sun[1] + vz * sun[2] + 0.06
            )
              sunlight = 0;
          }
          const metal = Math.max(0, v[j + 9]),
            nl = Math.max(0, nx * sun[0] + ny * sun[1] + nz * sun[2]),
            occ = rover ? 0.35 + 0.65 * Math.min(1, Math.max(0, Z / 0.7)) : 1 - 0.34 * Math.exp(-X * X - Y * Y);
          const fill = (0.24 + 0.17 * Math.max(nz, 0)) * occ;
          const fog = 0.9 * (1 - Math.exp(-Math.max(0, scr[s + 2]) * 0.000043));
          const variation =
            v[j + 9] === -1
              ? 0.9 + 0.08 * Math.sin((X + frame.east) * 0.16 + Math.cos((Y + frame.north) * 0.32))
              : 1;
          for (let ch = 0; ch < 3; ch++) {
            const energy =
              v[j + 6 + ch] *
              variation *
              (fill * [1, 0.84, 0.72][ch] + nl * sunlight * 1.23 * (1 - 0.65 * metal));
            scr[s + 3 + ch] =
              response[Math.min(4096, Math.round(1024 * energy))] * (1 - fog) + [201, 149, 108][ch] * fog;
          }
        }
        function triangle(A: number, B: number, C: number, soilFace: boolean) {
          const ia = 8 * A,
            ib = 8 * B,
            ic = 8 * C,
            az = 1 / scr[ia + 2],
            bz = 1 / scr[ib + 2],
            cz = 1 / scr[ic + 2];
          const ax = w * 0.5 + f * scr[ia] * az,
            ay = h * 0.5 - f * scr[ia + 1] * az,
            bx = w * 0.5 + f * scr[ib] * bz,
            by = h * 0.5 - f * scr[ib + 1] * bz,
            cx = w * 0.5 + f * scr[ic] * cz,
            cy = h * 0.5 - f * scr[ic + 1] * cz;
          const minX = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)),
            maxX = Math.min(w - 1, Math.floor(Math.max(ax, bx, cx) - 0.5));
          const minY = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)),
            maxY = Math.min(h - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
          if (minX > maxX || minY > maxY) return;
          const ux = bx - ax,
            uy = by - ay,
            vx = cx - ax,
            vy = cy - ay,
            det = ux * vy - uy * vx;
          if (Math.abs(det) < 1e-8) return;
          for (let y = minY; y <= maxY; y++) {
            const dy = y + 0.5 - ay;
            let a = ((minX + 0.5 - ax) * vy - dy * vx) / det,
              b = (ux * dy - uy * (minX + 0.5 - ax)) / det;
            for (let x = minX; x <= maxX; x++, a += vy / det, b -= uy / det) {
              const l = 1 - a - b;
              if (a < 0 || b < 0 || l < 0) continue;
              const d = l * az + a * bz + b * cz,
                i = y * w + x;
              if (d <= depth[i] && !(frame.map && m === frame.route)) continue;
              depth[i] = d;
              let grain = 1;
              if (soilFace && d > 0.018) {
                const u = (l * az * scr[ia + 6] + a * bz * scr[ib + 6] + b * cz * scr[ic + 6]) / d;
                const v = (l * az * scr[ia + 7] + a * bz * scr[ib + 7] + b * cz * scr[ic + 7]) / d;
                const sample = soil[((Math.floor(v * 57) & 255) << 8) + (Math.floor(u * 57) & 255)] / 190;
                grain = 1 + (sample - 1) * Math.min(1, (d - 0.018) * 12);
              }
              for (let ch = 3; ch < 6; ch++)
                pix[4 * i + ch - 3] =
                  (grain * (l * az * scr[ia + ch] + a * bz * scr[ib + ch] + b * cz * scr[ic + ch])) / d;
            }
          }
        }
        const indices = m.indices;
        for (let j = 0; j < indices.length; j += 3) {
          const a = indices[j],
            b = indices[j + 1],
            d = indices[j + 2],
            z0 = scr[a * 8 + 2],
            z1 = scr[b * 8 + 2],
            z2 = scr[d * 8 + 2],
            soilFace = m === frame.ground && v[a * k + 9] === -1;
          if (Math.min(z0, z1, z2) >= near) {
            triangle(a, b, d, soilFace);
            continue;
          }
          if (Math.max(z0, z1, z2) < near) continue;
          const poly: number[] = [],
            corners = [a, b, d];
          let temp = count;
          for (let k = 0; k < 3; k++) {
            const i = corners[k],
              n = corners[(k + 1) % 3],
              zi = scr[i * 8 + 2],
              zn = scr[n * 8 + 2];
            if (zi >= near) poly.push(i);
            if (zi >= near !== zn >= near) {
              const t = (near - zi) / (zn - zi);
              for (let q = 0; q < 8; q++)
                scr[temp * 8 + q] = scr[i * 8 + q] + t * (scr[n * 8 + q] - scr[i * 8 + q]);
              poly.push(temp++);
            }
          }
          for (let k = 1; k + 1 < poly.length; k++) triangle(poly[0], poly[k], poly[k + 1], soilFace);
        }
      }
      ctx.putImageData(data, 0, 0);
    },
    dispose() {},
  };
}
