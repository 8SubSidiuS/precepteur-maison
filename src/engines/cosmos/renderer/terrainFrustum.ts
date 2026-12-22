import type { DiscRequest } from './flightDisc';
import type { Vec3 } from '../types';

// Cell tiles include all vertices of their boundary. A box can only be
// rejected when its most favourable corner is outside a clip plane.
// All tiles are 8 cells wide (except possibly the last one). This also
// aligns their borders with the every-other-vertex motion grid.
const size = 8;
export class TerrainFrustum {
  private readonly bounds: Float32Array;
  private readonly planes = new Float64Array(15);
  private readonly count: number;
  readonly first: Uint16Array;
  readonly end: Uint16Array;

  constructor(
    private readonly side: number,
    positions: Float32Array,
  ) {
    this.count = Math.ceil((side - 1) / size);
    this.bounds = new Float32Array(this.count * this.count * 6);
    this.first = new Uint16Array(side);
    this.end = new Uint16Array(side);
    let at = 0;
    for (let row = 0; row < side - 1; row += size) {
      for (let col = 0; col < side - 1; col += size) {
        let x0 = Infinity,
          y0 = Infinity,
          z0 = Infinity,
          x1 = -Infinity,
          y1 = -Infinity,
          z1 = -Infinity;
        for (let y = row; y <= Math.min(row + size, side - 1); y++) {
          const last = 3 * (y * side + Math.min(col + size, side - 1));
          for (let k = 3 * (y * side + col); k <= last; k += 3) {
            const px = positions[k],
              py = positions[k + 1],
              pz = positions[k + 2];
            x0 = Math.min(px, x0);
            x1 = Math.max(px, x1);
            y0 = Math.min(py, y0);
            y1 = Math.max(py, y1);
            z0 = Math.min(pz, z0);
            z1 = Math.max(pz, z1);
          }
        }
        this.bounds[at++] = x0;
        this.bounds[at++] = x1;
        this.bounds[at++] = y0;
        this.bounds[at++] = y1;
        this.bounds[at++] = z0;
        this.bounds[at++] = z1;
      }
    }
  }

  private plane(offset: number, axis: Vec3, sign: number, front: Vec3, scale: number) {
    for (let i = 0; i < 3; i++) this.planes[offset + i] = sign * axis[i] - scale * front[i];
  }

  // Project only one contiguous span per row. Keeping row-major traversal
  // preserves the original depth tie-breaking order, even at clip edges.
  update(request: DiscRequest) {
    const lens = request.lens!;
    const { front, right, up } = request;
    const dx = lens.shiftX ?? 0,
      dy = lens.shiftY ?? 0;
    this.plane(0, front, -1, front, 0);
    this.plane(3, right, 1, front, lens.halfWidth - dx);
    this.plane(6, right, -1, front, lens.halfWidth + dx);
    this.plane(9, up, -1, front, lens.halfHeight + dy);
    this.plane(12, up, 1, front, lens.halfHeight - dy);
    const [ex, ey, ez] = lens.eye;
    const { planes, bounds, side, count } = this;
    for (let y = 0; y < count; y++) {
      let left = side,
        rightEdge = -1;
      boxes: for (let x = 0; x < count; x++) {
        const j = (y * count + x) * 6;
        for (let p = 0; p < 15; p += 3) {
          const a = planes[p],
            b = planes[p + 1],
            c = planes[p + 2];
          const h =
            a * (bounds[j + (a > 0 ? 1 : 0)] - ex) +
            b * (bounds[j + (b > 0 ? 3 : 2)] - ey) +
            c * (bounds[j + (c > 0 ? 5 : 4)] - ez);
          if (h < -1e-10) continue boxes;
        }
        if (left === side) left = x * size;
        rightEdge = Math.min(side - 1, (x + 1) * size);
      }
      this.first.fill(left, y * size, Math.min(side - 1, (y + 1) * size));
      this.end.fill(Math.max(0, rightEdge), y * size, Math.min(side - 1, (y + 1) * size));
    }
    this.first[side - 1] = side;
    this.end[side - 1] = 0;
    return this;
  }
}
