/**
 * WGSL Shader Module: Pedagogical 3D Shadow Cone Overlay (`shadow_cone.wgsl.ts`)
 *
 * Renders translucent umbra & penumbra shadow frustums in the 3D orbital view
 * (Moon -> Earth during solar eclipses, Earth -> Moon during lunar eclipses)
 * with Fresnel silhouette highlighting so the cone boundaries stay legible without
 * obstructing the Earth or Moon inside.
 *
 * Zero `textureSample` calls -> unconditional WGSL Tint uniformity.
 *
 * Uniform layout (`ShadowConeUniforms`, 96 bytes = 24 floats, 16-byte aligned):
 *   offset  0..63: modelViewProj         (mat4x4<f32>) — Reverse-Z RTE clip matrix
 *   offset 64..79: camPosLocalAndPreExp  (vec4<f32>)   — xyz = camera pos in cone local units, w = preExposure
 *   offset 80..95: tintAndOpacity        (vec4<f32>)   — rgb = tint multiplier, w = global opacity multiplier
 */

export const SHADOW_CONE_UNIFORM_FLOATS = 24;
export const SHADOW_CONE_UNIFORM_BYTES = SHADOW_CONE_UNIFORM_FLOATS * 4;

export const SHADOW_CONE_WGSL = /* wgsl */ `
struct ShadowConeUniforms {
  modelViewProj: mat4x4<f32>,
  camPosLocalAndPreExp: vec4<f32>,
  tintAndOpacity: vec4<f32>,
};

@group(0) @binding(0) var<uniform> uCone: ShadowConeUniforms;

struct VsIn {
  @location(0) position: vec3<f32>,
  @location(1) normal: vec3<f32>,
  @location(2) color: vec4<f32>,
};

struct VsOut {
  @builtin(position) clipPos: vec4<f32>,
  @location(0) localPos: vec3<f32>,
  @location(1) localNormal: vec3<f32>,
  @location(2) color: vec4<f32>,
};

@vertex
fn vs_main(in: VsIn) -> VsOut {
  var out: VsOut;
  out.clipPos = uCone.modelViewProj * vec4<f32>(in.position, 1.0);
  out.localPos = in.position;
  out.localNormal = normalize(in.normal);
  out.color = in.color;
  return out;
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4<f32> {
  let n = normalize(in.localNormal);
  let viewDir = normalize(uCone.camPosLocalAndPreExp.xyz - in.localPos);
  let preExp = uCone.camPosLocalAndPreExp.w;

  // Soft Fresnel rim emphasis makes the 3D cone envelope clear from any orbital angle
  let ndotv = abs(dot(n, viewDir));
  let rim = pow(clamp(1.0 - ndotv, 1e-5, 1.0), 1.35);
  let alpha = clamp(in.color.a * uCone.tintAndOpacity.w * (0.45 + 0.95 * rim), 0.0, 0.85);
  let rgb = in.color.rgb * uCone.tintAndOpacity.rgb * (0.75 + 0.65 * rim);

  let hdrOut = clamp(rgb * preExp, vec3<f32>(0.0), vec3<f32>(60000.0));
  return vec4<f32>(hdrOut, alpha);
}
`;
