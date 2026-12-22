import { computeDiscOverlapObscuration } from '../physics/eclipses';
import { dot3, norm3, normalize3, scale3, sub3 } from '../physics/ephemeris';
import type { Vec3 } from '../types';
import type { FlightCamera } from './planetFlight';
import { plutoAlbedos } from '../physics/plutoSystem';
import { plutoHazeProfile } from './plutoHaze';

// Representative disk-integrated visible reflectances for exposure metering.
// Planetary V values: Harman et al. (2020), table 1. The Earth and Moon use the
// observatory catalogue. Pluto and Charon use Buratti et al. (2017) at 0.61 µm.
// Satellite means approximate the wide range between terrains and passbands.
const albedos = {
  mercury: 0.142,
  venus: 0.689,
  earth: 0.367,
  moon: 0.12,
  mars: 0.17,
  phobos: 0.068,
  deimos: 0.068,
  jupiter: 0.538,
  io: 0.63,
  europa: 0.68,
  ganymede: 0.43,
  callisto: 0.22,
  saturn: 0.499,
  mimas: 0.96,
  enceladus: 1.38,
  tethys: 1.23,
  dione: 1.0,
  rhea: 0.95,
  titan: 0.22,
  iapetus: 0.22,
  uranus: 0.488,
  miranda: 0.32,
  ariel: 0.39,
  umbriel: 0.21,
  titania: 0.27,
  oberon: 0.23,
  neptune: 0.442,
  triton: 0.76,
  ...plutoAlbedos,
};
export type MeterBody = { id: keyof typeof albedos | 'sun'; position: Vec3; radius: number };
type MeterCamera = Pick<FlightCamera, 'eye' | 'right' | 'up' | 'front' | 'focal' | 'cx' | 'cy'>;
type Disc = { center: Vec3; radius: number };
type Field = { left: number; right: number; bottom: number; top: number };

function tangentBounds(center: number, depth: number, radius: number) {
  if (depth <= radius) return [-Infinity, Infinity];
  const d = (depth - radius) * (depth + radius);
  const extent = radius * Math.sqrt(d + center * center);
  return [(center * depth - extent) / d, (center * depth + extent) / d];
}
function cropDisc({ center: [x, y, z] }: Disc, radius: number, field: Field) {
  if (z + radius <= 0) return null;
  const [x0, x1] = tangentBounds(x, z, radius),
    [y0, y1] = tangentBounds(y, z, radius);
  const left = Math.max(x0, field.left),
    right = Math.min(x1, field.right);
  const bottom = Math.max(y0, field.bottom),
    top = Math.min(y1, field.top);
  return left < right && bottom < top ? { left, right, bottom, top } : null;
}
// Squared perpendicular distance to a unit ray, stable even for distant discs.
function impact2(center: Vec3, q: Vec3) {
  const x = center[1] * q[2] - center[2] * q[1],
    y = center[2] * q[0] - center[0] * q[2],
    z = center[0] * q[1] - center[1] * q[0];
  return x * x + y * y + z * z;
}
function depth(disc: Disc, q: Vec3) {
  const along = dot3(disc.center, q);
  if (along <= 0) return Infinity;
  const chord2 = disc.radius ** 2 - impact2(disc.center, q);
  return chord2 < 0 ? Infinity : along - Math.sqrt(chord2);
}
function overlaps(a: Field, b: Field) {
  return a.left < b.right && b.left < a.right && a.bottom < b.top && b.bottom < a.top;
}

// Integrate radiance over the actual rectangular camera sensor. Each disc has
// its own sampling footprint, so even a subpixel Sun retains its solid angle.
export function orbitalSkyGain(camera: MeterCamera, width: number, height: number, bodies: MeterBody[]) {
  const source = bodies.find((b) => b.id === 'sun');
  if (!source || !width || !height || camera.focal <= 0) return 1;
  const axes = (v: Vec3): Vec3 => [dot3(v, camera.right), dot3(v, camera.up), -dot3(v, camera.front)];
  const field = {
    left: -camera.cx / camera.focal,
    right: (width - camera.cx) / camera.focal,
    bottom: (camera.cy - height) / camera.focal,
    top: camera.cy / camera.focal,
  };
  const projected = bodies.map((body) => {
    const center = axes(sub3(body.position, camera.eye)),
      range = norm3(center);
    // At a landing site below the mean datum the local surface is still below the eye.
    const radius = Math.min(body.radius, range * (1 - 1e-8));
    const disc = { center, radius };
    const towardSun = axes(sub3(source.position, body.position)),
      solarDistance = norm3(towardSun);
    const sun = solarDistance ? scale3(towardSun, 1 / solarDistance) : ([0, 0, 0] as Vec3);
    const haze =
      body.id === 'pluto' && range > radius && range < 1000 * radius
        ? plutoHazeProfile(-dot3(center, sun) / range)
        : null;
    const bounds = radius > 0 ? cropDisc(disc, radius * (haze ? 1 + 5 / haze.invScale : 1), field) : null;
    return { ...disc, id: body.id, position: body.position, range, bounds, sun, solarDistance, haze };
  });
  let radiance = 0;
  const filmArea = (width * height) / camera.focal ** 2;
  const samples = 12;
  for (const d of projected) {
    const box = d.bounds;
    if (!box) continue;
    const area = ((box.right - box.left) * (box.top - box.bottom)) / filmArea;
    const luminosity = d.id === 'sun' ? 1 / source.radius ** 2 : (1.5 * albedos[d.id]) / d.solarDistance ** 2;
    // Fainter than one part in a thousand of the display meter reference.
    if (area * luminosity < 3e-10) continue;
    const foreground = projected.filter(
      (other) =>
        other !== d &&
        other.bounds &&
        overlaps(box, other.bounds) &&
        other.range - other.radius < d.range + d.radius,
    );
    const sunAngle = d.solarDistance ? source.radius / d.solarDistance : 0;
    const shadows =
      d.id === 'sun'
        ? []
        : projected.flatMap((other) => {
            if (other === d || other.id === 'sun') return [];
            const delta = axes(sub3(other.position, d.position));
            const along = dot3(delta, d.sun);
            return along > -d.radius &&
              along < d.solarDistance &&
              impact2(delta, d.sun) < (other.radius + d.radius + sunAngle * Math.max(0, along)) ** 2
              ? [{ delta, radius: other.radius }]
              : [];
          });
    let sum = 0;
    for (let y = 0; y < samples; y++)
      for (let x = 0; x < samples; x++) {
        const q = normalize3([
          box.left + ((x + 0.5) * (box.right - box.left)) / samples,
          box.bottom + ((y + 0.5) * (box.top - box.bottom)) / samples,
          1,
        ]);
        const hit = depth(d, q);
        if (foreground.some((other) => depth(other, q) < (Number.isFinite(hit) ? hit : dot3(d.center, q))))
          continue;
        if (!Number.isFinite(hit)) {
          if (!d.haze || dot3(d.center, q) <= 0) continue;
          const impact = Math.sqrt(impact2(d.center, q)) / d.radius;
          const peak = d.haze.source * Math.sqrt((2 * Math.PI) / d.haze.invScale);
          sum +=
            (peak * Math.sqrt(impact) * Math.exp(-(impact - 1) * d.haze.invScale)) / d.solarDistance ** 2;
          continue;
        }
        if (d.id === 'sun') {
          sum += luminosity;
          continue;
        }
        const surface = sub3(scale3(q, hit), d.center);
        let light = Math.max(0, dot3(surface, d.sun) / d.radius);
        if (light > 0)
          for (const caster of shadows) {
            const delta = sub3(caster.delta, surface),
              along = dot3(delta, d.sun);
            if (along > 0)
              light *=
                1 -
                computeDiscOverlapObscuration(
                  along * sunAngle,
                  caster.radius,
                  Math.sqrt(impact2(delta, d.sun)),
                );
          }
        sum += luminosity * light;
      }
    radiance += (sum * area) / (samples * samples);
  }
  // Display response in units of a normally illuminated Lambert surface at 1 AU.
  // Round to 1/32 EV so imperceptible changes do not invalidate a sky worker frame.
  const stops = Math.min(24, Math.log2(1 + Math.max(0, radiance) / 3e-7));
  return 2 ** (-Math.round(stops * 32) / 32);
}
