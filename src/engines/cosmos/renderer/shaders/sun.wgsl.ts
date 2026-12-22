import { SOLAR_LIMB_RGB, solarContinuum, penumbraRadiance, umbraRadiance } from '../../physics/solarPhotosphere';
import { SUN_NOMINAL_RADIUS_M } from '../../physics/constants';

/**
 * WGSL Shader Module: Photorealistic Sun Photosphere & Volumetric Solar Corona (`sun.wgsl.ts`)
 *
 * Exported as TypeScript strings so Next.js, Vitest, Web Workers, and standalone builds
 * compile the exact same shader source.
 *
 * Two coordinated HDR passes using Reverse-Z depth occlusion:
 *  1. `SUN_PHOTOSPHERE_WGSL` (opaque icosphere, depthWrite = true, depthCompare = 'greater'):
 *     - Seamless 3D animated convective granulation (3D Worley cellular convection + fBM, zero UV seam)
 *     - Subtle mid-latitude sunspots (cool dark umbra + cooler penumbra)
 *     - Measured centre-to-limb intensity at three visible continuum wavelengths
 *     - True 3D geometric horizon clipping in Earth-surface topocentric view (`dot(ray, zenith) < 0 -> discard`)
 *  2. `SUN_CORONA_WGSL` (camera-facing billboard at Sun center depth, depthWrite = false,
 *     depthCompare = 'greater', additive blending):
 *     - Automatically occluded in hardware Reverse-Z by BOTH the Sun's front hemisphere AND the Moon
 *       silhouette (~380,000 km vs ~1 AU -> Moon depth is ~390x greater in Reverse-Z!)
 *     - Pearly-white radial K-corona falloff, equatorial helmet streamers aligned with solar rotation axis,
 *       delicate polar plumes, and inner rosy chromospheric rim revealed dramatically during totality!
 *     - Strict 3D geometric horizon clipping matching the photosphere and Moon shaders.
 *
 * Neither shader samples textures, so WGSL Tint uniformity is unconditionally satisfied.
 */

/**
 * Uniform layout (`SunPhotosphereUniforms`, 240 bytes = 60 floats, 16-byte aligned):
 *   offset   0.. 63: modelViewProj           (mat4x4<f32>) — Reverse-Z RTE clip matrix
 *   offset  64..127: modelRte                (mat4x4<f32>) — Sun object -> ICRF RTE position matrix
 *   offset 128..143: horizonZenithAndEnable  (vec4<f32>)   — xyz = local zenith in ICRF, w = enableHorizonClip (0/1)
 *   offset 144..159: camPosObjAndPreExposure (vec4<f32>)   — xyz = camera pos in Sun body units (1 = R_sun), w = preExposure
 *   offset 160..175: solarParams             (vec4<f32>)   — x = wrappedTimeSec, y = emissionBoost, z = sunspotActivity, w = limbDarkeningStrength
 */
export const SUN_UNIFORM_FLOATS = 60;
export const SUN_UNIFORM_BYTES = SUN_UNIFORM_FLOATS * 4;

/**
 * Uniform layout (`SunCoronaUniforms`, 160 bytes = 40 floats, 16-byte aligned):
 *   offset   0.. 63: viewProj                (mat4x4<f32>) — Reverse-Z RTE view-projection matrix
 *   offset  64.. 79: sunCenterAndHalfSize    (vec4<f32>)   — xyz = Sun RTE center (stratum units), w = halfSizeUnits
 *   offset  80.. 95: camRightAndExtent       (vec4<f32>)   — xyz = camera right (unit ICRF), w = extentInSolarRadii
 *   offset  96..111: camUpAndPreExposure     (vec4<f32>)   — xyz = camera up (unit ICRF), w = preExposure
 *   offset 112..127: horizonZenithAndEnable  (vec4<f32>)   — xyz = local zenith in ICRF, w = enableHorizonClip (0/1)
 *   offset 128..143: coronaParams            (vec4<f32>)   — x = wrappedTimeSec, y = coronaIntensity, z = eclipseObscuration [0..1], w = chromosphereBoost [0..1]
 *   offset 144..159: solarNorthAndAux        (vec4<f32>)   — xyz = solar north pole axis (unit ICRF), w = reserved
 */
export const SUN_CORONA_UNIFORM_FLOATS = 40;
export const SUN_CORONA_UNIFORM_BYTES = SUN_CORONA_UNIFORM_FLOATS * 4;

const limbTerms = Array.from({ length: 6 }, (_, k) => {
  const channels = SOLAR_LIMB_RGB.map(row => row[k] / row.reduce<number>((sum, v) => sum + v, 0));
  return 'vec3<f32>(' + channels.map(v => v.toFixed(8)).join(', ') + ')';
});

export const SUN_PHOTOSPHERE_WGSL = /* wgsl */ `
struct SunPhotosphereUniforms {
  modelViewProj: mat4x4<f32>,
  modelRte: mat4x4<f32>,
  horizonZenithAndEnable: vec4<f32>,
  camPosObjAndPreExposure: vec4<f32>,
  solarParams: vec4<f32>,
  spots: array<vec4<f32>, 4>, // Carrington direction and angular radius
};

@group(0) @binding(0) var<uniform> uSun: SunPhotosphereUniforms;

struct VsIn {
  @location(0) position: vec3<f32>,
  @location(1) normal: vec3<f32>,
  @location(2) uv: vec2<f32>,
  @location(3) tangent: vec4<f32>,
};

struct VsOut {
  @builtin(position) clipPos: vec4<f32>,
  @location(0) objPos: vec3<f32>,
  @location(1) objNormal: vec3<f32>,
  @location(2) worldPosRte: vec3<f32>,
};

@vertex
fn vs_main(in: VsIn) -> VsOut {
  var out: VsOut;
  out.clipPos = uSun.modelViewProj * vec4<f32>(in.position, 1.0);
  out.objPos = in.position;
  out.objNormal = normalize(in.normal);
  out.worldPosRte = (uSun.modelRte * vec4<f32>(in.position, 1.0)).xyz;
  return out;
}

fn hash33(p3: vec3<f32>) -> vec3<f32> {
  var p = fract(p3 * vec3<f32>(0.1031, 0.1030, 0.0973));
  p = p + dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}

/**
 * Seamless 3D Worley cellular distance for photospheric convection granules.
 */
fn worleyGranule3(p: vec3<f32>) -> f32 {
  let cell = floor(p);
  let local = fract(p);
  var minDist2 = 4.0;
  for (var z = -1; z <= 1; z = z + 1) {
    for (var y = -1; y <= 1; y = y + 1) {
      for (var x = -1; x <= 1; x = x + 1) {
        let offset = vec3<f32>(f32(x), f32(y), f32(z));
        let rnd = hash33(cell + offset);
        let diff = offset + rnd - local;
        let d2 = dot(diff, diff);
        minDist2 = min(minDist2, d2);
      }
    }
  }
  return sqrt(minDist2);
}

fn solarLimbRGB(mu: f32) -> vec3<f32> {
  return ${limbTerms.reduceRight((tail, c) => c + ' + mu * (' + tail + ')')};
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4<f32> {
  let p = normalize(in.objPos);
  let footprint = max(length(dpdx(p)), length(dpdy(p)));
  // True 3D geometric horizon clipping in Earth-surface topocentric view
  if (uSun.horizonZenithAndEnable.w > 0.5) {
    let rayFromObserver = normalize(in.worldPosRte);
    let localZenith = normalize(uSun.horizonZenithAndEnable.xyz);
    if (dot(rayFromObserver, localZenith) < 0.0) {
      discard;
    }
  }

  let n = normalize(in.objNormal);
  let viewDir = normalize(uSun.camPosObjAndPreExposure.xyz - in.objPos);
  let preExposure = uSun.camPosObjAndPreExposure.w;
  let timeSec = uSun.solarParams.x;
  let emissionBoost = max(uSun.solarParams.y, 0.0);
  let spotActivity = clamp(uSun.solarParams.z, 0.0, 1.0);
  let limbStrength = clamp(uSun.solarParams.w, 0.0, 1.0);

  let mu = clamp(dot(n, viewDir), 0.0, 1.0);
  let limb = mix(vec3<f32>(1.0), solarLimbRGB(mu), limbStrength);
  // A granule spans about 1,000 km. Integrate unresolved cells to their mean
  // instead of drawing an aliased pattern on a disc only a few pixels across.
  let cellFrequency = ${(SUN_NOMINAL_RADIUS_M / 1e6).toFixed(2)};
  let resolved = 1.0 - smoothstep(0.28, 0.70, footprint * cellFrequency);
  var granMod = 1.0;
  if (resolved > 0.0) {
    let drift = vec3<f32>(sin(timeSec / 300.0), cos(timeSec / 380.0), sin(timeSec / 440.0)) * 0.45;
    let dist = worleyGranule3(p * cellFrequency + drift);
    let cell = 1.0 - smoothstep(0.32, 0.82, dist);
    granMod += resolved * 0.16 * (cell - 0.5);
  }

  var spectrum = vec3<f32>(1.0);
  for (var i = 0u; i < 4u; i++) {
    let spot = uSun.spots[i];
    let size = max(1e-7, 2.0 * sin(spot.w * 0.5));
    let dist = length(p - spot.xyz) / size;
    // Integrate the edge over the projected pixel instead of flickering at the limb.
    let blur = max(0.10, footprint / size * 0.5);
    let penumbra = 1.0 - smoothstep(max(0.0, 1.0-blur), 1.0+blur, dist);
    let umbra = 1.0 - smoothstep(max(0.0, 0.46-blur), 0.46+blur, dist);
    let coverage = min(1.0, size*size/max(footprint*footprint, 1e-12));
    let tint = mix(mix(vec3<f32>(1.0), vec3<f32>(${penumbraRadiance.join(', ')}), penumbra),
                   vec3<f32>(${umbraRadiance.join(', ')}), umbra);
    spectrum = min(spectrum, mix(vec3<f32>(1.0), tint, coverage * spotActivity));
  }
  let radiance = limb * spectrum * granMod * emissionBoost;
  let hdrOut = clamp(radiance * preExposure, vec3<f32>(0.0), vec3<f32>(60000.0));
  return vec4<f32>(hdrOut, 1.0);
}
`;

export const SUN_CORONA_WGSL = /* wgsl */ `
struct SunCoronaUniforms {
  viewProj: mat4x4<f32>,
  sunCenterAndHalfSize: vec4<f32>,
  camRightAndExtent: vec4<f32>,
  camUpAndPreExposure: vec4<f32>,
  horizonZenithAndEnable: vec4<f32>,
  coronaParams: vec4<f32>,
  solarNorthAndAux: vec4<f32>,
};

@group(0) @binding(0) var<uniform> uCorona: SunCoronaUniforms;

struct VsOut {
  @builtin(position) clipPos: vec4<f32>,
  @location(0) localUv: vec2<f32>,
  @location(1) worldPosRte: vec3<f32>,
};

@vertex
fn vs_main(@builtin(vertex_index) idx: u32) -> VsOut {
  var corners = array<vec2<f32>, 6>(
    vec2<f32>(-1.0, -1.0),
    vec2<f32>( 1.0, -1.0),
    vec2<f32>( 1.0,  1.0),
    vec2<f32>(-1.0, -1.0),
    vec2<f32>( 1.0,  1.0),
    vec2<f32>(-1.0,  1.0)
  );
  let c = corners[idx];
  let halfSize = uCorona.sunCenterAndHalfSize.w;
  let worldPosRte =
    uCorona.sunCenterAndHalfSize.xyz +
    (uCorona.camRightAndExtent.xyz * c.x + uCorona.camUpAndPreExposure.xyz * c.y) * halfSize;

  var out: VsOut;
  out.clipPos = uCorona.viewProj * vec4<f32>(worldPosRte, 1.0);
  out.localUv = c;
  out.worldPosRte = worldPosRte;
  return out;
}

fn coronaHash(x: f32) -> f32 {
  return fract(sin(x * 127.1 + 311.7) * 43758.5453123);
}

fn coronaNoise1D(x: f32) -> f32 {
  let i = floor(x);
  let f = fract(x);
  let u = f * f * (3.0 - 2.0 * f);
  return mix(coronaHash(i), coronaHash(i + 1.0), u);
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4<f32> {
  // True 3D geometric horizon clipping in Earth-surface topocentric view
  if (uCorona.horizonZenithAndEnable.w > 0.5) {
    let rayFromObserver = normalize(in.worldPosRte);
    let localZenith = normalize(uCorona.horizonZenithAndEnable.xyz);
    if (dot(rayFromObserver, localZenith) < 0.0) {
      discard;
    }
  }

  let extent = max(uCorona.camRightAndExtent.w, 1.5);
  let r = length(in.localUv) * extent;
  if (r >= extent) {
    return vec4<f32>(0.0, 0.0, 0.0, 0.0);
  }

  let preExposure = uCorona.camUpAndPreExposure.w;
  let timeSec = uCorona.coronaParams.x;
  let intensity = max(uCorona.coronaParams.y, 0.0);
  let obscuration = clamp(uCorona.coronaParams.z, 0.0, 1.0);
  let chromoBoost = clamp(uCorona.coronaParams.w, 0.0, 1.0);

  // Project solar north onto the billboard plane so helmet streamers flare near the solar equator
  // and delicate polar plumes radiate from the solar poles.
  let solarNorth = normalize(uCorona.solarNorthAndAux.xyz);
  let northScreen = vec2<f32>(
    dot(solarNorth, uCorona.camRightAndExtent.xyz),
    dot(solarNorth, uCorona.camUpAndPreExposure.xyz)
  );
  let northLen = length(northScreen);
  let north2 = select(vec2<f32>(0.0, 1.0), northScreen / max(northLen, 1e-5), northLen > 1e-5);
  let eq2 = vec2<f32>(north2.y, -north2.x);

  let dir2 = in.localUv / max(length(in.localUv), 1e-5);
  let cosLat = abs(dot(dir2, eq2));
  let sinLat = abs(dot(dir2, north2));
  let theta = atan2(dot(dir2, north2), dot(dir2, eq2));

  // Periodic angular streamer pattern (seamless across -PI / +PI)
  let tDrift = timeSec * 0.015;
  let streamerBase =
    0.55 +
    0.30 * sin(theta * 2.0 + 0.35) * cos(theta * 2.0 - 0.15) +
    0.22 * cos(theta * 5.0 + 0.8 + tDrift) +
    0.15 * sin(theta * 9.0 - 1.2 - tDrift * 0.7) +
    0.10 * cos(theta * 15.0 + 2.1);
  // Equatorial helmet streamers extend further; polar plumes are finer
  let equatorialShape = pow(max(cosLat, 1e-5), 1.35) * 0.85 + 0.35;
  let polarPlumes = (sinLat * sinLat * sinLat) * (0.5 + 0.5 * cos(theta * 26.0)) * 0.32;
  let angularStructure = max(0.25, streamerBase * equatorialShape + polarPlumes);

  // Physical K-corona radial falloff outside the solar limb (r >= 1.0 R_sun)
  let rClamped = max(r, 1.0);
  let kInner = 1.05 / pow(rClamped, 5.2);
  let kMid = 0.42 / pow(rClamped, 2.65);
  let kOuter = 0.11 / pow(rClamped, 1.45);
  let radialFalloff = kInner + (kMid + kOuter) * angularStructure;

  // Smooth fade to zero at the billboard outer boundary (never a hard square border)
  let outerEdgeFade = smoothstep(extent, extent * 0.62, r);
  // Soft inner transition right at the solar photosphere radius (hardware Reverse-Z handles occlusion)
  let innerMask = smoothstep(0.92, 1.01, r);

  // Pearly warm inner corona -> cool silvery-blue outer corona
  let innerCol = vec3<f32>(1.00, 0.96, 0.89);
  let outerCol = vec3<f32>(0.76, 0.86, 1.00);
  let coronaColor = mix(innerCol, outerCol, clamp((rClamped - 1.0) / 2.2, 0.0, 1.0));

  // Delicate rose-crimson chromosphere / solar prominence ring visible right around the Moon limb during totality
  let chromoDelta = (r - 1.028) / 0.045;
  let chromoBand = exp(-(chromoDelta * chromoDelta)) * (0.65 + 0.35 * sin(theta * 11.0 + 0.7));
  let chromoColor = vec3<f32>(1.00, 0.24, 0.32) * chromoBand * chromoBoost * 1.15;

  // Corona visibility boosts dramatically during totality when the photosphere is occulted
  let totalityBoost = 0.22 + 0.78 * smoothstep(0.85, 0.998, obscuration);
  let radiance = (coronaColor * radialFalloff * totalityBoost + chromoColor) * intensity * outerEdgeFade * innerMask;

  let hdrOut = clamp(radiance * preExposure, vec3<f32>(0.0), vec3<f32>(60000.0));
  return vec4<f32>(hdrOut, 1.0);
}
`;

/** Alias for convenience. */
export const SUN_WGSL = SUN_PHOTOSPHERE_WGSL;

/**
 * Relative luminance for the shader's white-balanced RGB continuum.
 */
export function evaluateSolarLimbDarkening(mu: number, strength = 1): number {
  const intensity = 0.2126 * solarContinuum(mu, 0) + 0.7152 * solarContinuum(mu, 1) + 0.0722 * solarContinuum(mu, 2);
  return 1 + (intensity - 1) * Math.max(0, Math.min(1, strength));
}

/**
 * Pure TypeScript mirror of the solar corona radial profile for unit verification
 * (confirms smooth positive radiance outside r >= 1 R_sun, monotonic falloff, zero at billboard edge,
 * and strong enhancement during totality).
 */
export function evaluateSolarCoronaRadialRadiance(
  rSolarRadii: number,
  eclipseObscuration: number,
  extentInSolarRadii = 5.5,
): number {
  if (rSolarRadii >= extentInSolarRadii || rSolarRadii <= 0.92) return 0;
  const rClamped = Math.max(rSolarRadii, 1.0);
  const kInner = 1.05 / Math.pow(rClamped, 5.2);
  const kMid = 0.42 / Math.pow(rClamped, 2.65);
  const kOuter = 0.11 / Math.pow(rClamped, 1.45);
  const radialFalloff = kInner + (kMid + kOuter) * 0.65;

  const smoothstep = (e0: number, e1: number, x: number): number => {
    const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };
  const outerEdgeFade = smoothstep(extentInSolarRadii, extentInSolarRadii * 0.62, rSolarRadii);
  const innerMask = smoothstep(0.92, 1.01, rSolarRadii);
  const totalityBoost = 0.22 + 0.78 * smoothstep(0.85, 0.998, Math.max(0, Math.min(1, eclipseObscuration)));
  return radialFalloff * totalityBoost * outerEdgeFade * innerMask;
}

/**
 * Pure TypeScript mirror of the Sun & Corona horizon discard rule.
 */
export function shouldDiscardSunFragmentBelowHorizon(
  worldPosRte: readonly [number, number, number],
  localZenithIcrf: readonly [number, number, number],
  enableHorizonClip: boolean,
): boolean {
  if (!enableHorizonClip) return false;
  const rLen = Math.hypot(worldPosRte[0], worldPosRte[1], worldPosRte[2]);
  const zLen = Math.hypot(localZenithIcrf[0], localZenithIcrf[1], localZenithIcrf[2]);
  if (rLen <= 1e-30 || zLen <= 1e-30) return false;
  const dot =
    (worldPosRte[0] * localZenithIcrf[0] +
      worldPosRte[1] * localZenithIcrf[1] +
      worldPosRte[2] * localZenithIcrf[2]) /
    (rLen * zLen);
  return dot < 0;
}
