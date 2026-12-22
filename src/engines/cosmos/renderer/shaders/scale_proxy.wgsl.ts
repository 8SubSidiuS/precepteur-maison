/**
 * WGSL Shader Module: Multi-Scale Provisional Proxies & Orbital/Horizon Lines (`scale_proxy.wgsl.ts`)
 *
 * Used in Milestone 1 to test scale-stratum switching (Moon 10 km <-> Solar System <-> Galaxy <-> M31)
 * and Reverse-Z depth occlusion across Sun, Earth, Milky Way disc proxy, and M31 proxy.
 *
 * ProxyUniforms (208 bytes, 16-byte aligned):
 *   offset   0.. 63: modelViewProj     (mat4x4<f32>)
 *   offset  64..127: modelView         (mat4x4<f32>)
 *   offset 128..143: baseColorAndKind  (vec4<f32>) — rgb = linear base color, w = kind (0=Sun, 1=Earth, 2=Galaxy, 3=Generic)
 *   offset 144..159: sunDirAndPreExp   (vec4<f32>) — xyz = unit Sun dir in object space, w = preExposure
 *   offset 160..175: camPosAndOpacity  (vec4<f32>) — xyz = cam pos in object space, w = opacity/scale
 *   offset 192..207: axisRatios (vec4<f32>) — xyz = axes in units of the equatorial radius
 *   offset 176..191: accentColorAndAux (vec4<f32>) — rgb = secondary accent (e.g. clouds/arms/corona), w = emissionBoost
 */

export const SCALE_PROXY_UNIFORM_FLOATS = 52;
export const SCALE_PROXY_UNIFORM_BYTES = SCALE_PROXY_UNIFORM_FLOATS * 4;

export const PROXY_KIND_SUN = 0;
export const PROXY_KIND_EARTH = 1;
export const PROXY_KIND_GALAXY = 2;
export const PROXY_KIND_GENERIC = 3;

export const SCALE_PROXY_SPHERE_WGSL = /* wgsl */ `
struct ProxyUniforms {
  modelViewProj: mat4x4<f32>,
  modelView: mat4x4<f32>,
  baseColorAndKind: vec4<f32>,
  sunDirAndPreExp: vec4<f32>,
  camPosAndOpacity: vec4<f32>,
  accentColorAndAux: vec4<f32>,
  axisRatios: vec4<f32>, // ellipsoid axes in equatorial radii
};

@group(0) @binding(0) var<uniform> uProxy: ProxyUniforms;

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
};

@vertex
fn vs_main(in: VsIn) -> VsOut {
  var out: VsOut;
  out.clipPos = uProxy.modelViewProj * vec4<f32>(in.position, 1.0);
  out.objPos = in.position;
  out.objNormal = normalize(in.normal);
  out.uv = in.uv;
  return out;
}

fn hash3(p: vec3<f32>) -> f32 {
  return fract(sin(dot(p, vec3<f32>(127.1, 311.7, 74.7))) * 43758.5453);
}

fn spiralPattern(p: vec3<f32>) -> f32 {
  let r = length(p.xz);
  let angle = atan2(p.z, p.x);
  let arms = sin(angle * 2.0 + r * 9.5);
  let armMask = smoothstep(-0.2, 0.85, arms) * exp(-r * 2.1);
  let bulge = exp(-r * r * 14.0);
  return clamp(bulge * 1.4 + armMask * 0.75, 0.0, 2.0);
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4<f32> {
  // Inverse-transpose for an ellipsoid in body-fixed coordinates.
  let axes = uProxy.axisRatios.xyz;
  let n = normalize(in.objNormal / axes);
  let viewDir = normalize(uProxy.camPosAndOpacity.xyz - axes * in.objPos);
  let sunDir = normalize(uProxy.sunDirAndPreExp.xyz);
  let preExp = uProxy.sunDirAndPreExp.w;
  let kind = uProxy.baseColorAndKind.w;
  let baseColor = uProxy.baseColorAndKind.rgb;
  let accent = uProxy.accentColorAndAux.rgb;
  let emissionBoost = uProxy.accentColorAndAux.w;
  let opacity = clamp(uProxy.camPosAndOpacity.w, 0.0, 1.0);

  let ndotv = clamp(dot(n, viewDir), 0.0, 1.0);
  var radiance = vec3<f32>(0.0);

  if (kind < 0.5) {
    // Sun proxy: Eddington limb darkening + convective modulation
    let mu = max(ndotv, 0.05);
    let limb = 0.4 + 0.6 * pow(mu, 0.55);
    let gran = 0.94 + 0.06 * sin(in.objPos.x * 24.0) * cos(in.objPos.y * 24.0) * sin(in.objPos.z * 24.0);
    radiance = mix(accent, baseColor, limb) * emissionBoost * gran;
  } else if (kind < 1.5) {
    // Earth proxy: ocean + procedural continents + Rayleigh limb glow
    let ndotl = max(dot(n, sunDir), 0.0);
    let latBand = smoothstep(0.75, 0.92, abs(n.z)); // ITRS: terrestrial poles at ±Z
    let landSignal = sin(n.x * 4.2 + n.z * 2.7) * cos(n.y * 3.8 - n.x * 1.9);
    let isLand = smoothstep(0.18, 0.32, landSignal);
    let surface = mix(baseColor, accent, isLand * (1.0 - latBand));
    let polarIce = mix(surface, vec3<f32>(0.85, 0.90, 0.95), latBand);
    let fresnel = pow(1.0 - ndotv, 3.2);
    let atmos = vec3<f32>(0.22, 0.48, 0.98) * fresnel * (0.25 + 0.75 * smoothstep(-0.1, 0.35, dot(n, sunDir)));
    radiance = polarIce * (ndotl * 2.4 + 0.015) + atmos;
  } else if (kind < 2.5) {
    // Provisional Galaxy disc proxy (Milky Way / M31)
    let density = spiralPattern(in.objPos);
    let coreGlow = mix(accent, baseColor, smoothstep(0.25, 1.1, density));
    radiance = coreGlow * density * emissionBoost * opacity;
  } else {
    // Generic diffuse proxy
    let ndotl = max(dot(n, sunDir), 0.0);
    radiance = baseColor * (ndotl * 1.8 + 0.04);
  }

  let hdrOut = clamp(radiance * preExp, vec3<f32>(0.0), vec3<f32>(60000.0));
  return vec4<f32>(hdrOut, opacity);
}
`;

export const LINE_OVERLAY_UNIFORM_FLOATS = 20;
export const LINE_OVERLAY_UNIFORM_BYTES = LINE_OVERLAY_UNIFORM_FLOATS * 4;

export const LINE_OVERLAY_WGSL = /* wgsl */ `
struct LineUniforms {
  modelViewProj: mat4x4<f32>,
  tintAndPreExp: vec4<f32>, // rgb = tint multiplier, w = preExposure
};

@group(0) @binding(0) var<uniform> uLine: LineUniforms;

struct VsIn {
  @location(0) position: vec3<f32>,
  @location(1) color: vec4<f32>,
};

struct VsOut {
  @builtin(position) clipPos: vec4<f32>,
  @location(0) color: vec4<f32>,
};

@vertex
fn vs_main(in: VsIn) -> VsOut {
  var out: VsOut;
  out.clipPos = uLine.modelViewProj * vec4<f32>(in.position, 1.0);
  out.color = in.color;
  return out;
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4<f32> {
  let hdr = clamp(
    in.color.rgb * uLine.tintAndPreExp.rgb * uLine.tintAndPreExp.w,
    vec3<f32>(0.0),
    vec3<f32>(60000.0)
  );
  return vec4<f32>(hdr, in.color.a);
}
`;
