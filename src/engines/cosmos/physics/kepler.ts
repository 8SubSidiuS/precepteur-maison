import type { Vec3 } from '../types';
import { add3, dot3, scale3 } from './ephemeris';
import { computeTwoBodyDiagnostics } from './integrator';

// Universal Kepler equation in units of the initial radius and circular speed.
// Series avoid cancellation through the parabola. The elliptic and hyperbolic
// half-angle forms preserve accuracy near a complete turn and near z = 0.
function stumpff(z: number): [number, number] {
  if (Math.abs(z) < 0.01) {
    return [
      0.5 + z * (-1 / 24 + z * (1 / 720 + z * (-1 / 40320 + z / 3628800))),
      1 / 6 + z * (-1 / 120 + z * (1 / 5040 + z * (-1 / 362880 + z / 39916800))),
    ];
  }
  const q = Math.sqrt(Math.abs(z));
  return z > 0
    ? [2 * (Math.sin(q / 2) / q) ** 2, (q - Math.sin(q)) / q ** 3]
    : [2 * (Math.sinh(q / 2) / q) ** 2, (Math.sinh(q) - q) / q ** 3];
}

export interface FlightState {
  position: Vec3;
  velocity: Vec3;
}

/** Dense two-body solution outside the central body, in SI units. The caller
 * uses the N-body integrator for contacts or additional attracting masses.
 * Reading an instant or running backwards never advances an integration clock. */
export function keplerArc(origin: FlightState, mu: number) {
  const { position, velocity } = origin;
  if (!Number.isFinite(mu) || mu < 0 || !position.every(Number.isFinite) || !velocity.every(Number.isFinite))
    throw new RangeError('État orbital non fini ou attraction négative.');
  const initial = computeTwoBodyDiagnostics(position, velocity, mu);
  const radius = initial.distanceM;
  if (!(radius > 0)) throw new RangeError('Position au centre du corps.');
  const speedUnit = mu > 0 ? Math.sqrt(mu / radius) : 1;
  const timeUnit = radius / speedUnit;
  const alpha = 2 - (initial.speedMPerS / speedUnit) ** 2;
  const radial = dot3(position, velocity) / (radius * speedUnit);

  function at(seconds: number): FlightState {
    if (!Number.isFinite(seconds)) throw new RangeError('Instant orbital non fini.');
    if (seconds === 0) return origin;
    if (mu === 0) return { position: add3(position, scale3(velocity, seconds)), velocity };
    let dt = seconds / timeUnit;
    if (initial.orbitalPeriodSec) {
      const period = initial.orbitalPeriodSec / timeUnit;
      dt %= period;
      if (Math.abs(dt) > period / 2) dt -= Math.sign(dt) * period;
    }
    if (dt === 0) return origin;
    const sign = Math.sign(dt);
    // F' is the instantaneous radius / initial radius, positive off the singularity.
    const flight = (u: number) => {
      const x = sign * u,
        z = alpha * x * x;
      const [c, s] = stumpff(z);
      const t = x + radial * x * x * c + (1 - alpha) * x ** 3 * s;
      const r = 1 + radial * x * (1 - z * s) + (1 - alpha) * x * x * c;
      return { residual: sign * (t - dt), r, x, c, s };
    };
    let lo = 0,
      hi = Math.min(1, Math.abs(dt));
    while (flight(hi).residual < 0) hi *= 2;
    let u = hi;
    for (let i = 0; i < 80; i++) {
      const { residual, r, x, c, s } = flight(u);
      if (Math.abs(residual) <= 2e-14 * Math.abs(dt) || hi - lo <= 2e-15 * u) {
        const f = 1 - x * x * c;
        const g = (dt - x ** 3 * s) * timeUnit;
        const fdot = (x * (alpha * x * x * s - 1)) / (r * timeUnit);
        const gdot = 1 - (x * x * c) / r;
        return {
          position: add3(scale3(position, f), scale3(velocity, g)),
          velocity: add3(scale3(position, fdot), scale3(velocity, gdot)),
        };
      }
      if (residual < 0) lo = u;
      else hi = u;
      const candidate = u - residual / r;
      u = candidate > lo && candidate < hi ? candidate : (lo + hi) / 2;
    }
    throw new RangeError('La propagation képlérienne n’a pas convergé.');
  }

  return { initial, at };
}
