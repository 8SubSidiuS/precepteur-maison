import { nacSites, nacNormal, lunarRadius } from './lunarNac';
import { renderSolarSlopes } from './solarTerrain';
import { LunarMeshLight } from './lunarMeshLight';
import { TerrainFrustum } from './terrainFrustum';
import type { DiscRequest } from './flightDisc';
import type { Vec3 } from '../types';
import { cross3, dot3, normalize3 } from '../physics/ephemeris';
import { terrainScatter, TerrainScattering, penumbraWeight } from './terrainScattering';
import { MarsAerialPerspective } from './marsAerialPerspective';
import { polarSources } from './enceladusPlumes';
import ioSites from './ioSites.json';
import ioBlocks from './ioBlocks.json';
import { impactSites, isImpactMoon } from './impactSites';
import { isUranianMoon } from './uranianSites';
import { ProjectedGrains, shadeMeshMaterial } from './meshMaterial';
import { isMartianMoon } from './martianSites';
import { intersectShape, radiusAlong, type RadialShape } from './radialShape';

// The lattice lives in the body's frame, not in the last camera's image.
// Heights, light and space behind a ridge therefore survive an orbit. One
// patch per software canvas, with scratch arrays reused by every new pose.
const minimumAltitude = 0.00005;
const near = 1e-6;
const axes = (a: Vec3, b: Vec3) => Math.acos(Math.min(1, Math.max(-1, dot3(a, b))));

function illumination(r: DiscRequest) {
  return JSON.stringify([
    r.id,
    r.sunlight,
    r.flattening,
    r.sunAngularRadius,
    r.shine,
    r.incidentGain,
    r.iceBand,
    r.wundaModel,
    r.measuredMoonOnly,
  ]);
}

// A line of sight cannot pass through the inscribed sphere. Add the angular
// distances from the eye and the highest possible peak to its tangent point.
function reach(radius: number, shape: RadialShape) {
  return Math.acos(Math.min(1, shape.min / radius)) + Math.acos(shape.min / shape.max);
}
function suitable(r: DiscRequest) {
  // Other atmospheres, radar, plumes, eclipses and unsupported directional
  // reflectance require the full ray path.
  return (
    r.lens &&
    !r.lens.nearPlane &&
    !r.blockers?.length &&
    !r.unresolvedSurface &&
    !r.radarLayer &&
    !r.surfaceLamp &&
    r.tvashtarSeconds === undefined &&
    !r.shepherds &&
    (terrainScatter(r.id) > 0 ||
      (r.id === 'mars' && !r.shine) ||
      isMartianMoon(r.id) ||
      isImpactMoon(r.id) ||
      r.id === 'europa' ||
      isUranianMoon(r.id) ||
      r.id === 'mimas' ||
      r.id === 'tethys' ||
      r.id === 'enceladus' ||
      r.id === 'io' ||
      r.id === 'charon')
  );
}

// A wider high-resolution core covers the whole 28 km Olympus traverse.
// Use a fixed centre on the western rim, in east-positive body coordinates.
const rad = Math.PI / 180;
const ioLandmarks: Vec3[] = [...ioSites, ...ioBlocks].map(({ east, north }) => [
  Math.cos(east * rad) * Math.cos(north * rad),
  Math.sin(east * rad) * Math.cos(north * rad),
  Math.sin(north * rad),
]);
const lon = 226.29 * rad,
  lat = 18.26 * rad;
const rim: Vec3 = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
type Core = {
  x: number;
  y: number;
  kind: 'rim' | 'moon' | 'landmark' | 'crater' | 'vent' | 'uranian' | 'nac';
};
function lattice(side: number, span: number, scale: number, core?: number, power = 18) {
  const step = Math.asinh(span / scale);
  const position = new Float64Array(side),
    spacing = new Float64Array(side);
  for (let i = 0; i < side; i++) {
    const u = (2 * i) / (side - 1) - 1;
    // Near-linear sampling along a moving track, then a smooth decrease
    // of density out to the furthest reachable tangent. Keep the angular
    // derivative of the mapping for the material footprint.
    if (core) {
      const blend = (span - core) * u ** power;
      position[i] = u * (core + blend);
      spacing[i] = (2 * (core + (power + 1) * blend)) / (side - 1);
    } else {
      position[i] = scale * Math.sinh(step * u);
      spacing[i] = (2 * step * Math.sqrt(scale * scale + position[i] ** 2)) / (side - 1);
    }
  }
  return { position, spacing };
}

// Grow sample spacing continuously beyond the ends of the flight path.
// x(s)=pitch*s through 60 cells. The exponential continuation has the
// same derivative at the join and spans the entire visible horizon.
function trackLattice(side: number, span: number, halfTrack: number) {
  const last = (side - 1) / 2,
    edge = 60;
  const pitch = halfTrack / edge;
  let lo = 0,
    hi = 1;
  for (let i = 0; i < 32; i++) {
    const k = (lo + hi) * 0.5;
    if (halfTrack + (pitch * Math.expm1(k * (last - edge))) / k < span) lo = k;
    else hi = k;
  }
  const position = new Float64Array(side),
    spacing = new Float64Array(side);
  for (let i = 0; i <= last; i++) {
    const x = i <= edge ? i * pitch : halfTrack + (pitch * Math.expm1(hi * (i - edge))) / hi;
    position[last + i] = x;
    position[last - i] = -x;
    spacing[last + i] = spacing[last - i] = pitch * Math.exp(hi * Math.max(0, i - edge));
  }
  return { position, spacing };
}

export class TerrainMesh {
  readonly positions: Float32Array;
  readonly footprints: Float32Array;
  readonly side: number;
  private readonly projected: Float32Array;
  private readonly codes: Uint16Array;
  private frustum?: TerrainFrustum;
  private readonly lunar?: LunarMeshLight;
  private depth = new Float32Array(0);
  private readonly light: string;
  readonly scattering?: TerrainScattering;
  private readonly dust?: ProjectedGrains;
  private readonly air?: MarsAerialPerspective;
  readonly colours: Uint8ClampedArray;
  private constructor(
    private readonly shape: RadialShape,
    private readonly centre: Vec3,
    private readonly span: number,
    private readonly scale: number,
    private readonly clearance: number,
    request: DiscRequest,
    private readonly core?: Core,
  ) {
    // Keep 136 intervals across the impact site even at half geometric
    // resolution. The colour grid still has 272 intervals.
    this.side =
      core?.kind === 'crater' && isImpactMoon(request.id)
        ? 273
        : core?.kind === 'uranian'
          ? 209
          : core || clearance < 0.003
            ? 225
            : 145;
    if (core?.kind === 'nac')
      this.lunar = LunarMeshLight.create(renderSolarSlopes('moon'), shape, centre, request);
    if (core?.kind === 'rim') this.dust = new ProjectedGrains('mars', centre, request.sunlight);
    else if (!request.measuredMoonOnly && (request.id === 'europa' || isImpactMoon(request.id)))
      this.dust = new ProjectedGrains(request.id, centre, request.sunlight);
    if (request.id === 'mars') this.air = new MarsAerialPerspective();
    const count = this.side * this.side;
    this.positions = new Float32Array(3 * count);
    this.footprints = new Float32Array(count);
    // A clipped triangle generates at most two new edge intersections.
    this.projected = new Float32Array(3 * (count + 2));
    this.codes = new Uint16Array(count + 2);
    this.colours = new Uint8ClampedArray(4 * (count + 2));
    this.light = illumination(request);
    const mix = terrainScatter(request.id);
    if (isMartianMoon(request.id) || isImpactMoon(request.id) || request.id === 'europa')
      this.scattering = new TerrainScattering(0, count, {
        id: request.id,
        sun: request.sunlight,
        solarRadius: request.sunAngularRadius,
      });
    else if (mix) this.scattering = new TerrainScattering(mix, count);
  }

  static create(request: DiscRequest, shape?: RadialShape) {
    if (!shape || !request.lens || !suitable(request)) return;
    const eye = request.lens.eye,
      radius = Math.hypot(...eye);
    if (radius > (isMartianMoon(request.id) ? 1.85 : 1.36)) return;
    const altitude = radius - radiusAlong(shape, ...eye, radius);
    if (altitude < minimumAltitude) return;
    if (shape.nac && request.id === 'moon' && altitude < 0.003) {
      const site = shape.nac.site,
        { from, to } = nacSites[site];
      const centre = nacNormal(site, (from + to) / 2);
      const drift = axes(centre, normalize3(eye)),
        span = 0.37;
      // East-west core covers the complete route, cross-track density
      // drops steeply away from the pilot. Keep the distant skyline.
      if (drift < 0.0033 && drift + reach(radius, shape) < span)
        return new TerrainMesh(shape, centre, span, 0.00022, altitude, request, {
          kind: 'nac',
          x: ((to - from) * 0.5 + 240) / lunarRadius,
          y: 0,
        });
    }
    if (request.surveyCentre && isUranianMoon(request.id)) {
      // The centre of the cut stays fixed while climbing and turning. Use
      // sinh spacing to keep fine samples near the site and reach beyond
      // the most distant tangent at either end of the traverse.
      const drift = axes(request.surveyCentre, normalize3(eye));
      const span = request.id === 'miranda' ? 1.94 : 1.28;
      if (drift < 0.53 && drift + reach(radius, shape) < span)
        return new TerrainMesh(shape, request.surveyCentre, span, 0.024, altitude, request, {
          kind: 'uranian',
          x: 0,
          y: 0,
        });
    }
    if (request.id === 'enceladus' && altitude < 0.16 && eye[2] < -0.75) {
      // Retain a fine central lattice at the vent and expand smoothly to
      // the horizon, even during the 1–40 km altitude sweep.
      for (const { radial } of polarSources) {
        const r = radiusAlong(shape, ...radial);
        const sight: Vec3 = [eye[0] - r * radial[0], eye[1] - r * radial[1], eye[2] - r * radial[2]];
        if (dot3(request.front, sight) < 0.99999999 * Math.hypot(...sight)) continue;
        return new TerrainMesh(shape, radial, 1.24, 0.006, altitude, request, {
          x: 0,
          y: 0,
          kind: 'vent',
        });
      }
    }
    if (request.id === 'io' && altitude < 0.023) {
      // The target may be hidden by a closer ridge, especially on Boösaule.
      // Test its direction against the camera axis, not the first ray hit.
      const vertical = normalize3(eye);
      for (const centre of ioLandmarks) {
        const distance = axes(vertical, centre);
        if (distance > 0.063) continue;
        const r = radiusAlong(shape, ...centre);
        const sight: Vec3 = [eye[0] - r * centre[0], eye[1] - r * centre[1], eye[2] - r * centre[2]];
        if (dot3(request.front, sight) < 0.999999 * Math.hypot(...sight)) continue;
        const core = Math.max(0.003, distance * 1.26);
        return new TerrainMesh(shape, centre, 0.57, core, altitude, request, {
          x: core,
          y: core,
          kind: 'crater',
        });
      }
    }
    if (isImpactMoon(request.id) && altitude < 0.016) {
      // Anchor the orbit on the mapped crater even if the ray to its
      // centre would hit the near rim. Latitude is planetocentric.
      const vertical = normalize3(eye);
      const metres = request.id === 'ganymede' ? 2631200 : 2410300;
      for (const site of impactSites(request.id)) {
        const lat = site.north * rad,
          lon = site.east * rad;
        const centre: Vec3 = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
        const distance = axes(vertical, centre),
          diameter = (site.diameter * 1000) / metres;
        if (distance > diameter * 0.69) continue;
        // The camera is .165 diameters behind the target on a normal orbit.
        const core = Math.max(0.0045, diameter * 0.215, distance * 1.28);
        return new TerrainMesh(shape, centre, 0.45, core, altitude, request, {
          x: core,
          y: core,
          kind: 'crater',
        });
      }
    }
    if (request.id === 'europa' && altitude < 0.016) {
      // Anchor the fine grid to the landmark, so moving along the arc or
      // climbing above it reuses the same heights and direct visibility.
      const t = intersectShape(shape, ...eye, ...request.front, 0);
      const vertical = normalize3(eye);
      const centre =
        t < 0 && t > -0.028
          ? normalize3([
              eye[0] + request.front[0] * t,
              eye[1] + request.front[1] * t,
              eye[2] + request.front[2] * t,
            ])
          : vertical;
      const core = Math.max(0.0045, Math.min(0.035, axes(vertical, centre) * 3.2));
      return new TerrainMesh(shape, centre, 0.45, core, altitude, request, {
        x: core,
        y: core,
        kind: 'landmark',
      });
    }
    if (isMartianMoon(request.id)) {
      if (shape.width <= 128) return;
      // The global bounding radii of Phobos and Deimos differ by nearly
      // a factor of two. A small spherical cap misses real ridges here.
      const core = request.id === 'phobos' ? 0.39 : 0.18;
      return new TerrainMesh(shape, normalize3(eye), 2.85, core, altitude, request, {
        x: core,
        y: core,
        kind: 'moon',
      });
    }
    if (request.id === 'mars' && altitude < 0.003 && axes(rim, normalize3(eye)) < 0.0046)
      return new TerrainMesh(shape, rim, 0.4, 0.003, altitude, request, {
        x: 0.0025,
        y: 0.0073,
        kind: 'rim',
      });
    // Very low passes need detail directly under the observer. Centre a
    // denser lattice on the sub-camera point, even when looking at the sky.
    if (altitude < 0.003) {
      const span = reach(radius, shape) + 0.03;
      return new TerrainMesh(shape, normalize3(eye), span, altitude * 2, altitude, request);
    }
    const f = request.front;
    const t = intersectShape(shape, ...eye, ...f, 0);
    if (!Number.isFinite(t) || t >= 0) {
      // A low camera can point above the horizon (Earthrise from the Moon).
      return altitude < 0.015
        ? new TerrainMesh(
            shape,
            normalize3(eye),
            reach(radius, shape) + 0.05,
            altitude * 2,
            altitude,
            request,
          )
        : undefined;
    }
    const centre = normalize3([eye[0] + t * f[0], eye[1] + t * f[1], eye[2] + t * f[2]]);
    const span = Math.max(0.35, axes(centre, normalize3(eye)) + reach(radius, shape) + 0.15);
    if (span > 1.65) return;
    // Keep fine sampling around the target even when the horizon is distant.
    return new TerrainMesh(
      shape,
      centre,
      span,
      Math.max(0.012, Math.min(span / 3, -t * 0.47)),
      altitude,
      request,
    );
  }
  covers(request: DiscRequest, shape?: RadialShape) {
    if (!request.lens || shape !== this.shape || !suitable(request) || illumination(request) !== this.light)
      return false;
    const eye = request.lens.eye,
      radius = Math.hypot(...eye);
    const alt = radius - radiusAlong(shape, ...eye, radius);
    if (alt < minimumAltitude) return false;
    const drift = axes(this.centre, normalize3(eye));
    if (this.core?.kind === 'nac')
      return alt < 0.003 && drift < 0.0033 && drift + reach(radius, shape) < this.span;
    if (this.core?.kind === 'uranian')
      return (
        !!request.surveyCentre &&
        dot3(request.surveyCentre, this.centre) > 1 - 1e-10 &&
        radius <= 1.36 &&
        drift < 0.53 &&
        drift + reach(radius, this.shape) < this.span
      );
    if (this.core?.kind === 'vent') {
      // A neighbouring vent can be only a few hundred metres away. Require
      // the camera to still be aiming at this patch before reusing it.
      const r = radiusAlong(shape, ...this.centre);
      const v: Vec3 = [
        eye[0] - r * this.centre[0],
        eye[1] - r * this.centre[1],
        eye[2] - r * this.centre[2],
      ];
      return (
        alt < 0.16 &&
        drift + reach(radius, shape) < this.span &&
        dot3(request.front, v) > 0.99999999 * Math.hypot(...v)
      );
    }
    if (this.core?.kind === 'landmark' || this.core?.kind === 'crater')
      return (
        alt < (request.id === 'io' ? 0.023 : 0.016) &&
        drift < this.core.x * 0.84 &&
        drift + reach(radius, shape) < this.span
      );
    if (this.core?.kind === 'rim')
      return alt < 0.003 && drift < 0.0046 && drift + reach(radius, shape) < this.span;
    if (this.core?.kind === 'moon')
      return radius <= 1.85 && drift < 0.56 && drift + reach(radius, shape) < this.span;
    if (alt < this.clearance * 0.33 || alt > this.clearance * 3) return false;
    if (this.clearance < 0.003 && drift > alt * 3) return false;
    return drift + reach(radius, shape) < this.span;
  }
  *build(sliceMs: number) {
    const n = this.centre,
      side = this.side;
    const east = normalize3(cross3(Math.abs(n[2]) > 0.99 ? [1, 0, 0] : [0, 0, 1], n));
    const north = cross3(n, east);
    // Keep near-linear spacing out to the .165-diameter camera track.
    const power = this.core?.kind === 'crater' ? 36 : this.core?.kind === 'rim' ? 28 : 18;
    const across =
      this.core?.kind === 'nac'
        ? trackLattice(side, this.span, this.core.x)
        : lattice(side, this.span, this.scale, this.core?.x, power);
    const along = this.core ? lattice(side, this.span, this.scale, this.core.y, power) : across;
    let deadline = performance.now() + sliceMs;
    for (let j = 0, k = 0; j < side; j++) {
      if (j && performance.now() >= deadline) {
        yield;
        deadline = performance.now() + sliceMs;
      }
      const y = -along.position[j];
      for (let i = 0; i < side; i++) {
        const x = across.position[i],
          length = Math.sqrt(x * x + y * y),
          // Avoid folding through the antipode at the outer corners.
          theta = Math.min(3, length),
          c = Math.cos(theta),
          s = length ? Math.sin(theta) / length : 1;
        const px = n[0] * c + (east[0] * x + north[0] * y) * s;
        const py = n[1] * c + (east[1] * x + north[1] * y) * s;
        const pz = n[2] * c + (east[2] * x + north[2] * y) * s;
        const radius = radiusAlong(this.shape, px, py, pz, 1);
        this.footprints[j * side + i] = Math.max(across.spacing[i], along.spacing[j]);
        this.positions[k++] = px * radius;
        this.positions[k++] = py * radius;
        this.positions[k++] = pz * radius;
      }
    }
    this.frustum = new TerrainFrustum(side, this.positions);
    if (this.lunar) yield* this.lunar.build(this.shape, sliceMs);
  }

  draw(request: DiscRequest, width: number, height: number) {
    const lens = request.lens!,
      side = this.side;
    const [ex, ey, ez] = lens.eye,
      [rx, ry, rz] = request.right,
      [ux, uy, uz] = request.up,
      [fx, fy, fz] = request.front;
    const kx = width / (2 * lens.halfWidth),
      ky = height / (2 * lens.halfHeight);
    const cx = width / 2 - (lens.shiftX ?? 0) * kx,
      cy = height / 2 + (lens.shiftY ?? 0) * ky;
    const p = this.positions,
      v = this.projected,
      codes = this.codes;
    if (this.depth.length < width * height) this.depth = new Float32Array(width * height);
    else this.depth.fill(0, 0, width * height);
    const pixels = new Uint8ClampedArray(width * height * 4);
    this.air?.update(request, width, height, this.colours);
    this.lunar?.update(request);
    // Keep every vertex at the limb, where sample spacing widens rapidly.
    // In the dense interior a low pixel budget can use alternate vertices.
    // Common rows and columns ensure the coarse grid has no T-junctions.
    const compact = request.moving && width * height <= 110000;
    const crater = compact && isImpactMoon(request.id);
    // In a 2x2 cell the lighting pass may visit midpoints that have
    // deliberately not been projected. Clear their light flags as well.
    if (crater) codes.fill(0);
    const inset =
      compact &&
      (crater || this.core?.kind === 'moon' || this.core?.kind === 'landmark' || this.core?.kind === 'vent')
        ? 16
        : side;
    // On Europa keep the fracture under the camera target at full
    // precision. Even block boundaries match the 8-cell frustum tiles.
    const centre = (side - 1) / 2;
    // The projected area already includes the measured frame budget.
    // Back off the fine core along with resolution on slow CPUs. Keep
    // transitions on pairs of cells so adjacent strips always agree.
    const focus =
      compact && request.id === 'europa'
        ? 4 * Math.max(0, Math.min(5, Math.floor((width * height - 42000) / 6000)))
        : 0;
    const skip = (index: number) =>
      index >= inset && index < side - 1 - inset && (index < centre - focus || index >= centre + focus)
        ? 2
        : 1;
    const visible = this.frustum?.update(request);
    for (let row = 0; row < side; row += skip(row)) {
      // The vertices of this row can be referenced from either strip.
      const prev = Math.max(0, row - 1);
      const left = visible ? Math.min(visible.first[prev], visible.first[row]) : 0;
      const rightEdge = visible ? Math.max(visible.end[prev], visible.end[row]) : side - 1;
      for (let col = left; col <= rightEdge; col += skip(col)) {
        const i = row * side + col,
          k = 3 * i;
        const x = p[k] - ex,
          y = p[k + 1] - ey,
          z = p[k + 2] - ez;
        const d = -(x * fx + y * fy + z * fz);
        if (d < near) {
          codes[i] = 16;
          // Homogeneous coordinates are finite even directly below the eye.
          // Do not divide vertices behind the camera by their signed depth.
          v[k] = cx * d + kx * (x * rx + y * ry + z * rz);
          v[k + 1] = cy * d - ky * (x * ux + y * uy + z * uz);
          v[k + 2] = d;
          continue;
        }
        const sx = cx + (kx * (x * rx + y * ry + z * rz)) / d;
        const sy = cy - (ky * (x * ux + y * uy + z * uz)) / d;
        v[k] = sx;
        v[k + 1] = sy;
        v[k + 2] = 1 / d;
        // Upper bits identify the gap between consecutive detector
        // rows. Use the same rounded coordinate as the rasterizer.
        // On a pixel centre or outside the encodable range use 0
        // (unknown), so ties and clipped facets take the full path.
        const rowY = v[k + 1] + 0.5;
        const gap = rowY > 0 && rowY < 1024 && rowY !== Math.floor(rowY) ? rowY << 6 : 0;
        codes[i] = gap | (sx < 0 ? 1 : sx > width ? 2 : 0) | (sy < 0 ? 4 : sy > height ? 8 : 0);
      }
    }
    for (let row = 0; row < side - 1; row += skip(row)) {
      const stride = skip(row) * side;
      const rightEdge = visible?.end[row] ?? side - 1;
      for (let col = visible?.first[row] ?? 0; col < rightEdge; ) {
        const step = skip(col);
        const a = row * side + col,
          b = a + step,
          c = a + stride,
          d = c + step;
        col += step;
        if (codes[a] & codes[b] & codes[c] & codes[d] & 31) continue;
        const dense = crater && step === 2 && stride === side * 2;
        // Both triangles share BC. A triangle wholly between the
        // same two sample rows cannot cover a single pixel centre.
        const band = codes[b] >>> 6,
          skipBand = band !== 0 && band === codes[c] >>> 6;
        if (!skipBand || band !== codes[a] >>> 6) {
          if (!((codes[a] | codes[b] | codes[c]) & 16))
            this.triangle(a, b, c, width, height, pixels, lens.eye, dense);
          else this.clip(a, b, c, width, height, pixels, lens.eye);
        }
        if (!skipBand || band !== codes[d] >>> 6) {
          if (!((codes[d] | codes[c] | codes[b]) & 16))
            this.triangle(d, c, b, width, height, pixels, lens.eye, dense);
          else this.clip(d, c, b, width, height, pixels, lens.eye);
        }
      }
    }
    if (this.dust && (this.dust.id === 'mars' || !compact))
      shadeMeshMaterial(this.dust, request, width, height, this.depth, pixels);
    else if (isMartianMoon(request.id))
      shadeMeshMaterial(request.id, request, width, height, this.depth, pixels);
    this.lunar?.draw(request, width, height, this.depth, pixels);
    this.air?.background(pixels, width, height, request);
    return pixels;
  }
  // Keep the part in front of the camera when a steep facet crosses
  // the near plane. Rotating the indices preserves the winding order.
  private clip(
    a: number,
    b: number,
    c: number,
    w: number,
    h: number,
    pixels: Uint8ClampedArray,
    eye: Vec3,
  ) {
    const mask = this.codes;
    if (mask[a] & mask[b] & mask[c] & 16) return;
    const i = mask.length - 2,
      j = i + 1;
    if ((mask[a] ^ mask[b]) & 16) {
      if ((mask[a] ^ mask[c]) & 16) [a, b, c] = [b, c, a];
      else [a, b, c] = [c, a, b];
    }
    // a and b are on the same side of the near plane.
    if (mask[c] & 16) {
      this.edge(i, a, c, eye);
      this.edge(j, b, c, eye);
      this.triangle(a, b, j, w, h, pixels, eye);
      this.triangle(a, j, i, w, h, pixels, eye);
    } else {
      this.edge(i, c, a, eye);
      this.edge(j, c, b, eye);
      this.triangle(c, i, j, w, h, pixels, eye);
    }
  }
  private edge(out: number, front: number, back: number, eye: Vec3) {
    const v = this.projected,
      a = 3 * front,
      b = 3 * back,
      k = 3 * out;
    const depth = 1 / v[a + 2],
      t = (depth - near) / (depth - v[b + 2]);
    for (let i = 0; i < 2; i++) v[k + i] = ((1 - t) * v[a + i] * depth + t * v[b + i]) / near;
    v[k + 2] = 1 / near;
    if (this.scattering || this.air) this.lightVertex(front, eye);
    if (this.scattering) this.lightVertex(back, eye);
    const rgb = this.colours;
    for (let i = 0; i < 3; i++) rgb[4 * out + i] = (1 - t) * rgb[4 * front + i] + t * rgb[4 * back + i];
    const shadow = this.scattering?.shadow;
    if (shadow) {
      shadow.offset[out] = (1 - t) * shadow.offset[front] + t * shadow.offset[back];
      for (let i = 0; i < 3; i++)
        shadow.dark[4 * out + i] = (1 - t) * shadow.dark[4 * front + i] + t * shadow.dark[4 * back + i];
    }
    this.codes[out] = 32;
  }

  // The low five bits are clipping flags. Projection clears bit 5 every
  // frame. Only shade vertices referenced by a surviving triangle, once.
  private lightVertex(i: number, eye: Vec3) {
    if (this.codes[i] & 32) return;
    this.codes[i] |= 32;
    const k = 3 * i,
      p = this.positions;
    if (this.air) {
      this.air.vertex(i, this.projected[k], this.projected[k + 1], this.projected[k + 2], this.colours);
      return;
    }
    this.scattering!.illuminate(i, p[k] - eye[0], p[k + 1] - eye[1], p[k + 2] - eye[2], this.colours);
  }
  // Decouple the geometry and illumination grids on small displays.
  // Map perspective-correct weights into one of the four original
  // triangles. The three midpoints are real shaded terrain samples.
  private craterLight(
    a: number,
    b: number,
    c: number,
    wa: number,
    wb: number,
    wc: number,
    eye: Vec3,
    pixels: Uint8ClampedArray,
    out: number,
  ) {
    const ab = (a + b) >> 1,
      bc = (b + c) >> 1,
      ac = (a + c) >> 1;
    if (wa >= 1) {
      b = ab;
      c = ac;
      wa -= 1;
    } else if (wb >= 1) {
      a = ab;
      c = bc;
      wb -= 1;
    } else if (wc >= 1) {
      a = ac;
      b = bc;
      wc -= 1;
    } else {
      a = bc;
      b = ac;
      c = ab;
      wa = 1 - wa;
      wb = 1 - wb;
      wc = 1 - wc;
    }
    this.lightVertex(a, eye);
    this.lightVertex(b, eye);
    this.lightVertex(c, eye);
    const colour = this.colours;
    for (let i = 0; i < 3; i++)
      pixels[out + i] = wa * colour[4 * a + i] + wb * colour[4 * b + i] + wc * colour[4 * c + i];
  }
  private triangle(
    a: number,
    b: number,
    c: number,
    w: number,
    h: number,
    pixels: Uint8ClampedArray,
    eye: Vec3,
    dense = false,
  ) {
    const v = this.projected,
      depth = this.depth,
      colour = this.colours;
    const i = 3 * a,
      j = 3 * b,
      k = 3 * c;
    const x = v[i],
      y = v[i + 1],
      u = v[j],
      t = v[j + 1],
      s = v[k],
      q = v[k + 1];
    const bx = u - x,
      by = t - y,
      cx = s - x,
      cy = q - y,
      det = bx * cy - cx * by;
    if (det <= 1e-10) return;
    const x0 = Math.max(0, Math.ceil(Math.min(x, u, s) - 0.5)),
      x1 = Math.min(w - 1, Math.floor(Math.max(x, u, s) - 0.5));
    const y0 = Math.max(0, Math.ceil(Math.min(y, t, q) - 0.5)),
      y1 = Math.min(h - 1, Math.floor(Math.max(y, t, q) - 0.5));
    if (x1 < x0 || y1 < y0) return;
    // Nearby lunar fragments are shaded from the final depth buffer. A
    // triangle crossing the boundary still needs its colour at the far end.
    if (this.lunar && Math.min(v[i + 2], v[j + 2], v[k + 2]) > this.lunar.cut) {
      const ia = v[i + 2] / det,
        ib = v[j + 2] / det,
        ic = v[k + 2] / det;
      for (let row = y0; row <= y1; row++) {
        const dy = row + 0.5 - y;
        let beta = (x0 + 0.5 - x) * cy - dy * cx,
          gamma = dy * bx - (x0 + 0.5 - x) * by;
        for (let col = x0, index = row * w + x0; col <= x1; col++, index++, beta += cy, gamma -= by) {
          const alpha = det - beta - gamma;
          if (beta < -1e-8 || gamma < -1e-8 || alpha < -1e-8) continue;
          const inv = alpha * ia + beta * ib + gamma * ic;
          if (inv > depth[index]) depth[index] = inv;
        }
      }
      return;
    }
    const ia = v[i + 2] / det,
      ib = v[j + 2] / det,
      ic = v[k + 2] / det;
    const A = 4 * a,
      B = 4 * b,
      C = 4 * c;
    const shadow = this.scattering?.shadow;
    let base = colour,
      mixed = false;
    if (shadow) {
      const o = shadow.offset;
      if (Math.max(o[a], o[b], o[c]) <= -1) base = shadow.dark;
      else mixed = Math.min(o[a], o[b], o[c]) < 1;
    }
    // A fully eclipsed triangle only needs the stored planetshine.
    if (!dense && base === colour && (this.scattering || this.air)) {
      this.lightVertex(a, eye);
      this.lightVertex(b, eye);
      this.lightVertex(c, eye);
    }
    for (let row = y0; row <= y1; row++) {
      const dy = row + 0.5 - y;
      let beta = (x0 + 0.5 - x) * cy - dy * cx,
        gamma = dy * bx - (x0 + 0.5 - x) * by;
      for (let col = x0; col <= x1; col++, beta += cy, gamma -= by) {
        const alpha = det - beta - gamma;
        if (beta < -1e-8 || gamma < -1e-8 || alpha < -1e-8) continue;
        const pa = alpha * ia,
          pb = beta * ib,
          pc = gamma * ic,
          inv = pa + pb + pc;
        const index = row * w + col;
        if (inv <= depth[index]) continue;
        depth[index] = inv;
        const out = 4 * index,
          distance = 1 / inv;
        if (dense)
          this.craterLight(
            a,
            b,
            c,
            2 * pa * distance,
            2 * pb * distance,
            2 * pc * distance,
            eye,
            pixels,
            out,
          );
        else if (mixed && shadow) {
          const o = shadow.offset,
            dark = shadow.dark;
          const weight = penumbraWeight((pa * o[a] + pb * o[b] + pc * o[c]) * distance);
          for (let ch = 0; ch < 3; ch++) {
            const light = pa * colour[A + ch] + pb * colour[B + ch] + pc * colour[C + ch];
            const fill = pa * dark[A + ch] + pb * dark[B + ch] + pc * dark[C + ch];
            pixels[out + ch] = (fill + weight * (light - fill)) * distance;
          }
        } else
          for (let ch = 0; ch < 3; ch++)
            pixels[out + ch] = (pa * base[A + ch] + pb * base[B + ch] + pc * base[C + ch]) * distance;
        pixels[out + 3] = 255;
      }
    }
  }
}
