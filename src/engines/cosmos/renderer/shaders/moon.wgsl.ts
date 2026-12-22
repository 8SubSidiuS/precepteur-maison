/**
 * WGSL Shader Module: Photorealistic Lunar Regolith, Analytical Earth Shadow & Reference Reflectance (`moon.wgsl.ts`)
 *
 * Exported as TypeScript strings so Next.js, Vitest, Web Workers, and standalone builds
 * compile the exact same shader source.
 *
 * Reflectance models supported (selectable via `uMoon.sunDirAndMode.w`):
 *  - Mode 0 (default): Lunar Regolith Hybrid — Lommel-Seeliger + Oren-Nayar rough diffuse
 *    + Hapke-inspired opposition surge backscatter + Glenar et al. Earthshine + per-fragment
 *    analytical Earth shadow (penumbral darkening + umbral attenuation + documented illustrative
 *    coppery-red atmospheric refraction twilight glow inside Earth's umbra, stronger near the
 *    umbral rim and deeper copper toward the umbral center).
 *  - Mode 1 (verification reference): Ideal Lambertian sphere (`(albedo / PI) * max(0, N·L)`),
 *    with zero ambient/earthshine and optional uniform albedo (`surfaceParams.w > 0.5`),
 *    used to verify the analytical linear pre-postprocess phase-flux standard: at 90° phase
 *    angle on a uniform sphere at constant distances, integrated linear disk flux equals
 *    1/π ≈ 0.3183099 of full-phase flux.
 *
 * True 3D geometric horizon clipping (Earth-surface topocentric view):
 *  - Strictly AFTER all `textureSample` calls (W3C WGSL Tint uniformity rule):
 *    when `uMoon.horizonZenithAndEnable.w > 0.5`, each fragment computes `normalize(in.worldPosRte)`
 *    and discards if `dot(ray, localZenithIcrf) < 0.0`.
 *
 * Uniform layout (`MoonUniforms`, 256 bytes = 64 floats, 16-byte aligned — fits exact 256 B slot):
 *   offset   0.. 63: modelViewProj           (mat4x4<f32>) — Reverse-Z RTE clip matrix
 *   offset  64..127: modelRte                (mat4x4<f32>) — Moon body -> ICRF RTE position matrix
 *   offset 128..143: horizonZenithAndEnable  (vec4<f32>)   — xyz = local zenith in ICRF, w = enableHorizonClip (0/1)
 *   offset 144..159: sunDirAndMode           (vec4<f32>)   — xyz = unit Sun dir in Moon body space, w = mode (0=regolith, 1=lambertian)
 *   offset 160..175: camPosObjAndPreExposure (vec4<f32>)   — xyz = camera pos in Moon body space (unit sphere = 1), w = preExposure
 *   offset 176..191: surfaceParams           (vec4<f32>)   — x = roughness [0..1], y = microNormalStrength, z = albedoScale, w = uniformAlbedoFlag
 *   offset 192..207: lightingParams          (vec4<f32>)   — xyz = Earth direction in Moon body axes, w = scalarEclipseTransmission [0..1]
 *   offset 208..223: irradiances             (vec4<f32>)   — x = solarIrradiance, y = earthshineIrradiance, z = earthDistInMoonRadii, w = sunDistInMoonRadii
 *   offset 224..239: eclipseParams           (vec4<f32>)   — x = earthEffRadiusInMoonRadii, y = sunRadiusInMoonRadii, z = enableLunarEclipseShadow (0/1), w = copperGlowStrength
 *   offset 240..255: eclipseCopperColor      (vec4<f32>)   — rgb = illustrative coppery-red twilight tint, w = earthshineBoost (default 1.0)
 */

import { evaluateLunarRegolithBrdf, LUNAR_RADIUS_KM, LUNAR_TERRAIN_RAYS } from '../../physics/lunarLight';
import type { Vec3 } from '../../types';
import { evaluateAnalyticalDiscEclipse } from './earth.wgsl';

export const MOON_UNIFORM_FLOATS = 64;
export const MOON_UNIFORM_BYTES = MOON_UNIFORM_FLOATS * 4;

export const MOON_REFLECTANCE_MODE_REGOLITH = 0;
export const MOON_REFLECTANCE_MODE_LAMBERTIAN = 1;

export const MOON_WGSL = /* wgsl */ `
struct MoonUniforms {
  modelViewProj: mat4x4<f32>,
  modelRte: mat4x4<f32>,
  horizonZenithAndEnable: vec4<f32>,
  sunDirAndMode: vec4<f32>,
  camPosObjAndPreExposure: vec4<f32>,
  surfaceParams: vec4<f32>,
  lightingParams: vec4<f32>,
  irradiances: vec4<f32>,
  eclipseParams: vec4<f32>,
  eclipseCopperColor: vec4<f32>,
};

@group(0) @binding(0) var<uniform> uMoon: MoonUniforms;
@group(0) @binding(1) var uSampler: sampler;
@group(0) @binding(2) var uAlbedoTex: texture_2d<f32>;
@group(0) @binding(3) var uNormalHeightTex: texture_2d<f32>;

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
  @location(2) uv: vec2<f32>,
  @location(3) objTangent: vec4<f32>,
  @location(4) worldPosRte: vec3<f32>,
};

const PI: f32 = 3.141592653589793;

@vertex
fn vs_main(in: VsIn) -> VsOut {
  var out: VsOut;
  // A proxy just outside the maximum LOLA elevation. The fragment returns true depth.
  out.objPos = in.position * 1.009;
  out.clipPos = uMoon.modelViewProj * vec4<f32>(out.objPos, 1.0);
  out.objNormal = normalize(in.normal);
  out.uv = in.uv;
  out.objTangent = in.tangent;
  out.worldPosRte = (uMoon.modelRte * vec4<f32>(in.position, 1.0)).xyz;
  return out;
}

// Terrain samples store a measured altitude in their blue channel, scaled over 24 km.
fn terrainUv(n: vec3<f32>) -> vec2<f32> {
  return vec2<f32>(0.5 + atan2(n.y,n.x)/(2.0*PI), 0.5 - asin(clamp(n.z,-1.0,1.0))/PI);
}
fn terrainRadius(p: vec3<f32>) -> f32 {
  let h = textureSampleLevel(uNormalHeightTex,uSampler,terrainUv(normalize(p)),0.0).b*24.0 - 12.0;
  return 1.0+h/${LUNAR_RADIUS_KM};
}
// In Moon radii. A rejected ray returns a sentinel below the entire sphere.
fn surfaceDepth(p:vec3<f32>, eye:vec3<f32>, impact2:f32, reference:bool, observerDepth:f32) -> f32 {
  if (reference) {
    if (impact2>1.0) {return -2.0;}
    return sqrt(1.0-impact2);
  }
  let upper=1.0+12.0/${LUNAR_RADIUS_KM};
  let lower=1.0-12.0/${LUNAR_RADIUS_KM};
  if (impact2>=upper*upper) {return -2.0;}
  if (impact2<0.82) {
    var z=sqrt(1.0-impact2);
    for(var i=0u;i<3u;i++){let r=terrainRadius(p+eye*z); z=sqrt(r*r-impact2);}
    return z;
  }
  var front=min(observerDepth,sqrt(upper*upper-impact2));
  let end=select(-sqrt(upper*upper-impact2),sqrt(max(0.0,lower*lower-impact2)),impact2<lower*lower);
  let count=max(1u,u32(ceil(max(0.0,front-end)*${LUNAR_RADIUS_KM}/4.0)));
  let dz=(front-end)/f32(count);
  for(var i=0u;i<count;i++){
    let back=select(front-dz,end,i+1u==count);
    let r=terrainRadius(p+eye*back);
    if (impact2+back*back<=r*r) {
      var lo=back; var hi=front;
      for(var j=0u;j<5u;j++) {
        let m=(lo+hi)*0.5; let mr=terrainRadius(p+eye*m);
        if (impact2+m*m<=mr*mr) {lo=m;} else {hi=m;}
      }
      return (lo+hi)*0.5;
    }
    front=back;
  }
  return -2.0;
}
fn visibleSun(n: vec3<f32>, sun: vec3<f32>, height: f32, solarRadius: f32) -> f32 {
  let mu = dot(n,sun);
  if (mu < -0.18) { return 0.0; }
  if (mu > 0.99999) { return 1.0; }
  let horizontal = sqrt(max(0.0000001,1.0-mu*mu));
  let along = (sun-n*mu)/horizontal;
  let radius = ${LUNAR_RADIUS_KM}+height;
  var slope = -0.18;
  let rays = array<vec3<f32>, ${LUNAR_TERRAIN_RAYS.length}>(${LUNAR_TERRAIN_RAYS.map(r => `vec3<f32>(${r.sin},${r.cos},${r.drop})`).join(',')});
  for (var i=0u; i<${LUNAR_TERRAIN_RAYS.length}u; i++) {
    let ray = rays[i];
    let maxSlope = (12.0-height-(${LUNAR_RADIUS_KM}+12.0)*ray.z)/((${LUNAR_RADIUS_KM}+12.0)*ray.x);
    if (maxSlope <= slope || mu - horizontal*maxSlope > 1.1*solarRadius*sqrt(1.0+maxSlope*maxSlope)) { break; }
    let there = textureSampleLevel(uNormalHeightTex,uSampler,terrainUv(n*ray.y+along*ray.x),0.0).b*24.0-12.0;
    let distantRadius = ${LUNAR_RADIUS_KM}+there;
    slope = max(slope,(distantRadius-radius-distantRadius*ray.z)/(distantRadius*ray.x));
    if (mu-horizontal*slope < -solarRadius*sqrt(1.0+slope*slope)) { return 0.0; }
  }
  let x = clamp((mu-horizontal*slope)/(sqrt(1.0+slope*slope)*max(0.00001,solarRadius)), -1.0, 1.0);
  return (acos(-x)+x*sqrt(max(0.0,1.0-x*x)))/PI;
}
/**
 * Oren-Nayar rough diffuse reflectance factor (returns scalar multiplier on albedo / PI).
 */
fn orenNayarFactor(ndotl: f32, ndotv: f32, ldotv: f32, roughness: f32) -> f32 {
  let sigma2 = roughness * roughness;
  let a = 1.0 - 0.5 * (sigma2 / (sigma2 + 0.33));
  let b = 0.45 * (sigma2 / (sigma2 + 0.09));
  let tangentialDot = max(0.0, ldotv - ndotl * ndotv);
  return ndotl * a + b * (ndotl / max(ndotl, ndotv)) * tangentialDot;
}

/**
 * Documented lunar regolith reflectance:
 * Blends Lommel-Seeliger (characteristic flat limb brightness of particulate regolith)
 * with Oren-Nayar rough micro-facet shading and a gentle opposition backscatter surge.
 */
fn lunarRegolithBrdf(ndotl: f32, ndotv: f32, ldotv: f32, roughness: f32) -> f32 {
  if (ndotl <= 0.0 || ndotv <= 0.0) {
    return 0.0;
  }
  let ls = (2.0 * ndotl) / (ndotl + ndotv);
  let on = orenNayarFactor(ndotl, ndotv, ldotv, roughness);
  let phaseCos = clamp(ldotv, -1.0, 1.0);
  let phaseAngle = acos(phaseCos);
  let oppSurge = 1.0 + 0.35 / (1.0 + phaseAngle / 0.06);
  return (0.65 * ls + 0.35 * on) * oppSurge;
}

/**
 * Analytical Earth shadow evaluation at a lunar surface point (in Moon-body units where 1 = R_moon).
 * Returns vec3(surfaceObscuration, umbraMask, umbralNormalizedRadius):
 *  - x: geometric solar-disc obscuration from the local view of the Sun and the effective Danjon Earth
 *  - y: smooth umbral immersion mask in [0, 1] (1 inside umbra, 0 outside)
 *  - z: normalized radial distance from umbral axis (0 at umbral center, 1 at umbral rim)
 */
fn evaluateEarthShadowOnMoon(
  pMoon: vec3<f32>,
  sunDirObj: vec3<f32>,
  sunDistM: f32,
  sunRadiusM: f32,
  earthDirObj: vec3<f32>,
  earthDistM: f32,
  earthEffRadiusM: f32
) -> vec3<f32> {
  let sunPos = sunDirObj * sunDistM;
  let earthPos = earthDirObj * earthDistM;
  let toSun = sunPos - pMoon;
  let toEarth = earthPos - pMoon;
  let dSun = length(toSun);
  let dEarth = length(toEarth);

  if (dEarth >= dSun || dSun <= sunRadiusM || dEarth <= earthEffRadiusM) {
    return vec3<f32>(0.0, 0.0, 2.0);
  }

  let sHat = toSun / dSun;
  let oHat = toEarth / dEarth;
  let cosSep = clamp(dot(sHat, oHat), -1.0, 1.0);
  if (cosSep <= 0.0) {
    return vec3<f32>(0.0, 0.0, 2.0);
  }

  let a = asin(clamp(sunRadiusM / dSun, 0.0, 1.0));
  let b = asin(clamp(earthEffRadiusM / dEarth, 0.0, 1.0));
  let sep = atan2(length(cross(sHat, oHat)), cosSep);

  if (sep >= a + b) {
    return vec3<f32>(0.0, 0.0, 2.0);
  }

  let umbraAngularR = max(b - a, 1e-6);
  let uRatio = sep / umbraAngularR;
  let umbraMask = select(0.0, 1.0 - smoothstep(0.92, 1.06, uRatio), b > a);

  if (sep <= abs(a - b)) {
    let minR = min(a, b);
    let f = clamp((minR * minR) / max(a * a, 1e-12), 0.0, 1.0);
    return vec3<f32>(f, umbraMask, uRatio);
  }

  let x = (sep * sep + a * a - b * b) / (2.0 * sep);
  let y = sep - x;
  let termA = a * a * acos(clamp(x / a, -1.0, 1.0));
  let termB = b * b * acos(clamp(y / b, -1.0, 1.0));
  let termC = sep * sqrt(max(0.0, a * a - x * x));
  let areaCap = max(0.0, termA + termB - termC);
  let f = clamp(areaCap / max(PI * a * a, 1e-12), 0.0, 1.0);
  return vec3<f32>(f, umbraMask, uRatio);
}

struct MoonFragment {
  @location(0) color: vec4<f32>,
  @builtin(frag_depth) depth: f32,
};

@fragment
fn fs_main(in: VsOut) -> MoonFragment {
  // Derivatives precede divergent terrain intersections, and wrap the atlas seam.
  let dx=dpdx(in.uv); let dy=dpdy(in.uv);
  let gx=vec2<f32>(dx.x-round(dx.x),dx.y); let gy=vec2<f32>(dy.x-round(dy.x),dy.y);
  let observer=uMoon.camPosObjAndPreExposure.xyz;
  let viewDir=normalize(observer-in.objPos);
  let tangent=in.objPos-viewDir*dot(in.objPos,viewDir);
  let mode=uMoon.sunDirAndMode.w;
  let z=surfaceDepth(tangent,viewDir,dot(tangent,tangent),mode>0.5,dot(observer,viewDir));
  if (z < -1.5) {discard;}
  let hit=tangent+viewDir*z;
  let nGeom=normalize(hit);
  let uv=terrainUv(nGeom);
  let texAlbedo=textureSampleGrad(uAlbedoTex,uSampler,uv,gx,gy).rgb;
  let texNormSample=textureSampleLevel(uNormalHeightTex,uSampler,uv,0.0);
  if (uMoon.horizonZenithAndEnable.w > 0.5) {
    let world=uMoon.modelRte*vec4<f32>(hit,1.0);
    if (dot(world.xyz,uMoon.horizonZenithAndEnable.xyz)<0.0) {discard;}
  }
  let sunDir=normalize(uMoon.sunDirAndMode.xyz);
  let preExposure = uMoon.camPosObjAndPreExposure.w;
  let roughness = clamp(uMoon.surfaceParams.x, 0.0, 1.0);
  let microStrength = uMoon.surfaceParams.y;
  let albedoScale = uMoon.surfaceParams.z;
  let uniformAlbedoFlag = uMoon.surfaceParams.w;
  let scalarEclipseTransmission = clamp(uMoon.lightingParams.w, 0.0, 1.0);

  // Geometric terminator check strictly against the macro surface normal
  // before micro-normal perturbation (prevents false illumination past the terminator).
  let geomNdotL = dot(nGeom, sunDir);
  let geomNdotV = max(dot(nGeom, viewDir), 0.0);

  // Construct orthonormal TBN basis in Moon body space
  let eastLength=max(1e-8,length(nGeom.xy));
  let tVec=vec3<f32>(-nGeom.y/eastLength,nGeom.x/eastLength,0.0);
  let bVec=cross(tVec,nGeom);

  let xy = 2.0*texNormSample.rg-1.0;
  let mapN = normalize(vec3<f32>(xy,sqrt(max(0.0,1.0-dot(xy,xy)))));
  let mappedWorldN = normalize(tVec*mapN.x + bVec*mapN.y + nGeom*mapN.z);
  let perturbedN = normalize(mix(nGeom,mappedWorldN,clamp(microStrength,0.0,1.0)));

  // Use exact geometric normal in Lambertian reference mode; perturbed normal in regolith mode
  let isLambertian = mode > 0.5;
  let nShade = select(perturbedN, nGeom, isLambertian);
  let baseAlbedo = select(
    texAlbedo * albedoScale,
    vec3<f32>(albedoScale),
    uniformAlbedoFlag > 0.5
  );

  let ndotl = max(dot(nShade, sunDir), 0.0);
  let ndotv = max(dot(nShade, viewDir), 0.0);
  let ldotv = dot(sunDir, viewDir);

  var radiance: vec3<f32>;
  if (isLambertian) {
    // Exact linear Lambertian diffuse standard (before post-processing): (albedo / PI) * max(0, N·L)
    let lambert = max(geomNdotL, 0.0) / PI;
    radiance = baseAlbedo * lambert * scalarEclipseTransmission;
  } else {
    let sunReferenceRgb = vec3<f32>(3.4, 3.35, 3.25);
    let solarResponse = lunarRegolithBrdf(ndotl, max(ndotv, geomNdotV), ldotv, roughness);

    let earthDir = normalize(uMoon.lightingParams.xyz);
    let earthDistM = uMoon.irradiances.z;
    let sunDistM = uMoon.irradiances.w;
    let earthEffRadiusM = uMoon.eclipseParams.x;
    let sunRadiusM = uMoon.eclipseParams.y;
    let enableEclipseShadow = uMoon.eclipseParams.z > 0.5 && earthDistM > earthEffRadiusM && sunDistM > sunRadiusM;

    // Distinct surface obscuration f and luminous transmission (1 - f)
    var surfaceObscuration = 0.0;
    var umbraMask = 0.0;
    var uRatio = 2.0;
    if (enableEclipseShadow && geomNdotL > 0.0) {
      let shadow = evaluateEarthShadowOnMoon(
        hit,
        sunDir,
        sunDistM,
        sunRadiusM,
        earthDir,
        earthDistM,
        earthEffRadiusM
      );
      surfaceObscuration = shadow.x;
      umbraMask = shadow.y;
      uRatio = shadow.z;
    }

    let luminousTransmission = clamp(1.0 - surfaceObscuration, 0.0, 1.0) * scalarEclipseTransmission;
    let sunlight = visibleSun(nGeom,sunDir,24.0*texNormSample.b-12.0,uMoon.eclipseParams.y/max(uMoon.irradiances.w,1.0));
    let directScalar = solarResponse * uMoon.irradiances.x * luminousTransmission * sunlight;

    // Documented illustrative coppery-red refracted twilight glow inside Earth's umbra:
    // brighter warm amber-copper near the umbral rim (uRatio -> 1), deeper copper-red toward the umbral center (uRatio -> 0).
    let clampedURatio = clamp(uRatio, 0.0, 1.0);
    let radialRimFactor = select(0.0, pow(clampedURatio, 1.65), clampedURatio > 1e-5);
    let deepCopper = uMoon.eclipseCopperColor.rgb * vec3<f32>(0.72, 0.45, 0.32);
    let rimCopper = uMoon.eclipseCopperColor.rgb * vec3<f32>(1.28, 1.45, 1.10);
    let twilightTint = mix(deepCopper, rimCopper, radialRimFactor);
    let radialLuma = mix(0.68, 1.45, radialRimFactor);
    let copperStrength = max(uMoon.eclipseParams.w, 0.0);
    let refractedRgb = select(
      vec3<f32>(0.0),
      twilightTint * radialLuma * copperStrength * umbraMask * solarResponse * uMoon.irradiances.x,
      geomNdotL > 0.0 && enableEclipseShadow
    );

    // Reflected Earthshine (Glenar et al., Icarus 2019) on the Earth-facing hemisphere
    let earthResponse = lunarRegolithBrdf(
      max(dot(nShade, earthDir), 0.0),
      max(ndotv, geomNdotV),
      dot(earthDir, viewDir),
      roughness
    );
    let earthshineBoost = max(uMoon.eclipseCopperColor.w, 0.0);
    let reflected = select(0.0, earthResponse * uMoon.irradiances.y * earthshineBoost, dot(nGeom, earthDir) > 0.0);

    let directRgb = sunReferenceRgb * (directScalar + reflected);
    radiance = (baseAlbedo / PI) * (directRgb + refractedRgb * 3.4);
  }

  // Write linear pre-exposed HDR value clamped safely for rgba16float
  let hdrOut = clamp(radiance * preExposure, vec3<f32>(0.0), vec3<f32>(60000.0));
  let clip=uMoon.modelViewProj*vec4<f32>(hit,1.0);
  return MoonFragment(vec4<f32>(hdrOut,1.0),clamp(clip.z/clip.w,0.0,1.0));
}
`;

export interface LunarFragmentEclipseEvaluation {
  readonly surfaceObscuration: number;
  readonly luminousTransmission: number;
  readonly isUmbra: boolean;
  readonly umbraMask: number;
  readonly umbralNormalizedRadius: number;
  readonly copperTwilightRgb: readonly [number, number, number];
}

/**
 * Pure TypeScript mirror of `evaluateEarthShadowOnMoon` and the illustrative coppery-red
 * umbral refraction tint in `moon.wgsl.ts` for unit verification (e.g. 14 March 2025 totality).
 */
export function evaluateLunarFragmentEclipse(
  objPos: Vec3,
  sunDirObj: Vec3,
  sunDistInMoonRadii: number,
  sunRadiusInMoonRadii: number,
  earthDirObj: Vec3,
  earthDistInMoonRadii: number,
  earthEffRadiusInMoonRadii: number,
  copperBaseRgb: readonly [number, number, number] = [0.78, 0.24, 0.08],
  copperStrength = 0.18,
): LunarFragmentEclipseEvaluation {
  const sunPos: Vec3 = [
    sunDirObj[0] * sunDistInMoonRadii,
    sunDirObj[1] * sunDistInMoonRadii,
    sunDirObj[2] * sunDistInMoonRadii,
  ];
  const earthPos: Vec3 = [
    earthDirObj[0] * earthDistInMoonRadii,
    earthDirObj[1] * earthDistInMoonRadii,
    earthDirObj[2] * earthDistInMoonRadii,
  ];

  const disc = evaluateAnalyticalDiscEclipse(
    objPos,
    sunPos,
    sunRadiusInMoonRadii,
    earthPos,
    earthEffRadiusInMoonRadii,
  );

  const a = disc.angularSourceRad;
  const b = disc.angularOccultorRad;
  const sep = disc.separationRad;
  const umbraAngularR = Math.max(b - a, 1e-6);
  const uRatio = b > a && disc.obscuration > 0 ? sep / umbraAngularR : 2.0;

  const smoothstep = (e0: number, e1: number, x: number): number => {
    const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };
  const umbraMask = b > a && disc.obscuration > 0 ? smoothstep(1.06, 0.92, uRatio) : 0;
  const radialRimFactor = Math.pow(Math.max(0, Math.min(1, uRatio)), 1.65);
  const radialLuma = 0.68 + (1.45 - 0.68) * radialRimFactor;

  const deepR = copperBaseRgb[0] * 0.72;
  const deepG = copperBaseRgb[1] * 0.45;
  const deepB = copperBaseRgb[2] * 0.32;
  const rimR = copperBaseRgb[0] * 1.28;
  const rimG = copperBaseRgb[1] * 1.45;
  const rimB = copperBaseRgb[2] * 1.10;

  const tintR = deepR + (rimR - deepR) * radialRimFactor;
  const tintG = deepG + (rimG - deepG) * radialRimFactor;
  const tintB = deepB + (rimB - deepB) * radialRimFactor;

  const scale = radialLuma * copperStrength * umbraMask;
  return {
    surfaceObscuration: disc.obscuration,
    luminousTransmission: disc.transmission,
    isUmbra: disc.isUmbra,
    umbraMask,
    umbralNormalizedRadius: uRatio,
    copperTwilightRgb: [tintR * scale, tintG * scale, tintB * scale],
  };
}

/**
 * Pure TypeScript mirror of the shader's 3D geometric horizon discard predicate.
 */
export function shouldDiscardMoonFragmentBelowHorizon(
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

/**
 * Pure TypeScript mirror of the shader's linear pre-postprocess Lambertian & Lunar
 * Regolith reflectance functions so Node Vitest tests can verify analytical photometric
 * standards (including the 90° phase linear Lambertian flux = 1/π ≈ 0.3183099).
 */
export function evaluateLambertianRadiance(
  ndotl: number,
  albedo = 1.0,
): number {
  if (ndotl <= 0) return 0;
  return (albedo / Math.PI) * ndotl;
}

export { evaluateLunarRegolithBrdf } from '../../physics/lunarLight';

/**
 * Numerically integrates the **linear pre-postprocess** disk-averaged flux of a uniform
 * unit sphere observed at constant distances (orthographic parallel rays, preExposure = 1,
 * no tone mapping, no bloom, no sRGB OETF) at a given phase angle `phaseAngleRad` ∈ [0, π].
 */
export function integrateSpherePhaseFlux(
  phaseAngleRad: number,
  mode: 'lambertian' | 'regolith' = 'lambertian',
  gridSamples = 256,
): {
  integratedFlux: number;
  geometricIlluminatedFraction: number;
} {
  const sx = Math.sin(phaseAngleRad);
  const sz = Math.cos(phaseAngleRad);

  const step = 2 / gridSamples;
  const dA = step * step;
  let fluxSum = 0;
  let litArea = 0;
  let totalArea = 0;

  for (let iy = 0; iy < gridSamples; iy++) {
    const y = -1 + (iy + 0.5) * step;
    for (let ix = 0; ix < gridSamples; ix++) {
      const x = -1 + (ix + 0.5) * step;
      const r2 = x * x + y * y;
      if (r2 >= 1) continue;

      const z = Math.sqrt(1 - r2);
      totalArea += dA;

      const ndotl = x * sx + z * sz;
      const ndotv = z;
      if (ndotl > 0) {
        litArea += dA;
        const radiance =
          mode === 'lambertian'
            ? evaluateLambertianRadiance(ndotl, 1.0)
            : evaluateLunarRegolithBrdf(ndotl, ndotv, sz, 0.85) / Math.PI;
        fluxSum += radiance * dA;
      }
    }
  }

  return {
    integratedFlux: fluxSum,
    geometricIlluminatedFraction: totalArea > 0 ? litArea / totalArea : 0,
  };
}
