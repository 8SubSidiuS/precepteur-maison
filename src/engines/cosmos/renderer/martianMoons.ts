import { planetariumEpochAtUtcDay } from '../labs/planetarium';
import { AU_METERS } from '../physics/constants';
import { add3, cross3, scale3, sub3 } from '../physics/ephemeris';
import { equatorialToEcliptic } from '../physics/frames';
import type { Vec3 } from '../types';
import kernels from './martian-kernels.json';
import { martianSites, type MartianMoonId } from './martianSites';

const decoded = new Map<string, DataView>();
function barycentric(id: keyof typeof kernels.orbit, tdb: number): Vec3 {
  const grid = kernels.orbit[id];
  let bytes = decoded.get(id);
  if (!bytes) {
    bytes = new DataView(Uint8Array.from(atob(grid.coefficients), (c) => c.charCodeAt(0)).buffer);
    decoded.set(id, bytes);
  }
  const time = (tdb - grid.first) / grid.span,
    record = Math.floor(time),
    x = 2 * (time - record) - 1;
  const point: [number, number, number] = [0, 0, 0];
  for (let axis = 0; axis < 3; axis++) {
    const offset = 4 * grid.order * (record * 3 + axis);
    let next = 0,
      after = 0;
    for (let i = grid.order - 1; i > 0; i--) {
      const current = bytes.getInt32(offset + 4 * i, true) + 2 * x * next - after;
      after = next;
      next = current;
    }
    point[axis] = ((bytes.getInt32(offset, true) + x * next - after) * 0.02) / AU_METERS;
  }
  return point;
}

export function martianMoonAtTdb(id: MartianMoonId, tdb: number) {
  const spin = kernels.spin[id],
    t = tdb / 36525,
    rad = Math.PI / 180;
  const poly = (p: number[], x: number) => p[0] + x * (p[1] + x * p[2]);
  let ra = poly(spin.ra, t),
    dec = poly(spin.dec, t),
    phase = poly(spin.pm, tdb);
  for (const [angle, rate, accel, a, d, w] of spin.terms) {
    const arg = (angle + t * (rate + t * accel)) * rad;
    ra += a * Math.sin(arg);
    dec += d * Math.cos(arg);
    phase += w * Math.sin(arg);
  }
  ra *= rad;
  dec *= rad;
  phase = (phase % 360) * rad;
  const north = equatorialToEcliptic([
    Math.cos(ra) * Math.cos(dec),
    Math.sin(ra) * Math.cos(dec),
    Math.sin(dec),
  ]);
  const node = equatorialToEcliptic([-Math.sin(ra), Math.cos(ra), 0]);
  const zero = add3(scale3(node, Math.cos(phase)), scale3(cross3(north, node), Math.sin(phase)));
  return {
    id,
    north,
    zero,
    east: cross3(north, zero),
    radius: martianSites[id].radiusMetres / AU_METERS,
    flattening: 1,
    offset: equatorialToEcliptic(sub3(barycentric(id, tdb), barycentric('mars', tdb))),
  };
}
export function martianMoon(id: MartianMoonId, day: number) {
  return martianMoonAtTdb(id, planetariumEpochAtUtcDay(day) / 86400);
}
export function martianMoons(day: number) {
  return [martianMoon('phobos', day), martianMoon('deimos', day)];
}
