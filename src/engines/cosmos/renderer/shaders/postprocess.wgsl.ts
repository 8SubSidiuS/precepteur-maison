/**
 * WGSL Shader Module: HDR Post-Processing (Bloom + Independent Exposure + AgX + Dithering)
 * (`postprocess.wgsl.ts`)
 *
 * - Consumes linear pre-exposed `rgba16float` HDR render target
 * - Subtle photographic bloom pass (threshold + 9-tap tent filter)
 * - Per-camera independent exposure multiplier (manual EV or auto-adapted exposure)
 * - AgX tone mapping (clean highlight roll-off without yellow clipping on Sun/bulge)
 * - Triangular-PDF spatial blue-noise-style dithering to suppress 8-bit space banding
 * - Explicit sRGB encode flag depending on swapchain format (`bgra8unorm` vs `bgra8unorm-srgb`)
 *
 * PostUniforms (32 bytes, 16-byte aligned):
 *   offset  0..15: exposureAndBloom (vec4<f32>) — x = exposureMultiplier, y = bloomStrength, z = applySrgbEncode (0/1), w = ditherStrength
 *   offset 16..31: resolutionAndAux (vec4<f32>) — x = width, y = height, z = bloomThreshold, w = frameIndex
 */

export const POSTPROCESS_UNIFORM_FLOATS = 8;
export const POSTPROCESS_UNIFORM_BYTES = POSTPROCESS_UNIFORM_FLOATS * 4;

export const BLOOM_DOWNSAMPLE_WGSL = /* wgsl */ `
struct PostUniforms {
  exposureAndBloom: vec4<f32>,
  resolutionAndAux: vec4<f32>,
};

@group(0) @binding(0) var<uniform> uPost: PostUniforms;
@group(0) @binding(1) var uSampler: sampler;
@group(0) @binding(2) var uHdrTex: texture_2d<f32>;

struct VsOut {
  @builtin(position) clipPos: vec4<f32>,
  @location(0) uv: vec2<f32>,
};

@vertex
fn vs_main(@builtin(vertex_index) idx: u32) -> VsOut {
  var positions = array<vec2<f32>, 3>(
    vec2<f32>(-1.0, -1.0),
    vec2<f32>( 3.0, -1.0),
    vec2<f32>(-1.0,  3.0)
  );
  var uvs = array<vec2<f32>, 3>(
    vec2<f32>(0.0, 1.0),
    vec2<f32>(2.0, 1.0),
    vec2<f32>(0.0, -1.0)
  );
  var out: VsOut;
  out.clipPos = vec4<f32>(positions[idx], 0.0, 1.0);
  out.uv = uvs[idx];
  return out;
}

fn softThreshold(color: vec3<f32>, threshold: f32) -> vec3<f32> {
  let luma = dot(color, vec3<f32>(0.2126, 0.7152, 0.0722));
  let knee = threshold * 0.5;
  let soft = clamp(luma - threshold + knee, 0.0, 2.0 * knee);
  let contrib = max(luma - threshold, (soft * soft) / max(4.0 * knee, 1e-4));
  let scale = contrib / max(luma, 1e-4);
  return max(color * scale, vec3<f32>(0.0));
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4<f32> {
  let texel = vec2<f32>(1.0 / max(uPost.resolutionAndAux.x, 1.0), 1.0 / max(uPost.resolutionAndAux.y, 1.0));
  let threshold = uPost.resolutionAndAux.z;

  // 9-tap tent blur + soft highlight threshold
  var acc = vec3<f32>(0.0);
  acc = acc + softThreshold(textureSample(uHdrTex, uSampler, in.uv + texel * vec2<f32>(-1.0, -1.0)).rgb, threshold) * 1.0;
  acc = acc + softThreshold(textureSample(uHdrTex, uSampler, in.uv + texel * vec2<f32>( 0.0, -1.0)).rgb, threshold) * 2.0;
  acc = acc + softThreshold(textureSample(uHdrTex, uSampler, in.uv + texel * vec2<f32>( 1.0, -1.0)).rgb, threshold) * 1.0;
  acc = acc + softThreshold(textureSample(uHdrTex, uSampler, in.uv + texel * vec2<f32>(-1.0,  0.0)).rgb, threshold) * 2.0;
  acc = acc + softThreshold(textureSample(uHdrTex, uSampler, in.uv).rgb, threshold) * 4.0;
  acc = acc + softThreshold(textureSample(uHdrTex, uSampler, in.uv + texel * vec2<f32>( 1.0,  0.0)).rgb, threshold) * 2.0;
  acc = acc + softThreshold(textureSample(uHdrTex, uSampler, in.uv + texel * vec2<f32>(-1.0,  1.0)).rgb, threshold) * 1.0;
  acc = acc + softThreshold(textureSample(uHdrTex, uSampler, in.uv + texel * vec2<f32>( 0.0,  1.0)).rgb, threshold) * 2.0;
  acc = acc + softThreshold(textureSample(uHdrTex, uSampler, in.uv + texel * vec2<f32>( 1.0,  1.0)).rgb, threshold) * 1.0;

  let bloom = clamp(acc / 16.0, vec3<f32>(0.0), vec3<f32>(60000.0));
  return vec4<f32>(bloom, 1.0);
}
`;

export const POSTPROCESS_COMPOSITE_WGSL = /* wgsl */ `
struct PostUniforms {
  exposureAndBloom: vec4<f32>,
  resolutionAndAux: vec4<f32>,
};

@group(0) @binding(0) var<uniform> uPost: PostUniforms;
@group(0) @binding(1) var uSampler: sampler;
@group(0) @binding(2) var uHdrTex: texture_2d<f32>;
@group(0) @binding(3) var uBloomTex: texture_2d<f32>;

struct VsOut {
  @builtin(position) clipPos: vec4<f32>,
  @location(0) uv: vec2<f32>,
};

@vertex
fn vs_main(@builtin(vertex_index) idx: u32) -> VsOut {
  var positions = array<vec2<f32>, 3>(
    vec2<f32>(-1.0, -1.0),
    vec2<f32>( 3.0, -1.0),
    vec2<f32>(-1.0,  3.0)
  );
  var uvs = array<vec2<f32>, 3>(
    vec2<f32>(0.0, 1.0),
    vec2<f32>(2.0, 1.0),
    vec2<f32>(0.0, -1.0)
  );
  var out: VsOut;
  out.clipPos = vec4<f32>(positions[idx], 0.0, 1.0);
  out.uv = uvs[idx];
  return out;
}

/**
 * AgX default contrast approximation (6th-order polynomial fit to Troy Sobotka's AgX curve).
 */
fn agxDefaultContrastApprox(x: vec3<f32>) -> vec3<f32> {
  let x2 = x * x;
  let x4 = x2 * x2;
  return   15.5     * x4 * x2
         - 40.14    * x4 * x
         + 31.96    * x4
         -  6.868   * x2 * x
         +  0.4298  * x2
         +  0.1191  * x
         -  0.00232;
}

/**
 * AgX tone mapping: inset matrix -> log2 encoding -> sigmoid contrast -> outset matrix.
 */
fn agxToneMap(val: vec3<f32>) -> vec3<f32> {
  let agxMat = mat3x3<f32>(
    vec3<f32>(0.842479062253094,  0.0423282422610123, 0.0423756549057051),
    vec3<f32>(0.0784335999999992, 0.878468636469772,  0.0784336),
    vec3<f32>(0.0792237451477643, 0.0791661274605434, 0.879142973793104)
  );
  let agxMatInv = mat3x3<f32>(
    vec3<f32>( 1.19687900512017,  -0.0528968517574562, -0.0529716355144438),
    vec3<f32>(-0.0980208811401368, 1.15190312990417,   -0.0980434501171241),
    vec3<f32>(-0.0990297440797205,-0.0989611768448433,  1.15107367264116)
  );

  let minEv: f32 = -12.47393;
  let maxEv: f32 = 4.026069;

  var c = agxMat * max(val, vec3<f32>(1e-10));
  c = clamp(log2(c), vec3<f32>(minEv), vec3<f32>(maxEv));
  c = (c - vec3<f32>(minEv)) / (maxEv - minEv);
  c = agxDefaultContrastApprox(c);
  c = agxMatInv * c;
  // AgX polynomial outputs display-referred (~2.2 gamma) values; convert back to linear
  c = clamp(c, vec3<f32>(0.0), vec3<f32>(1.0));
  return pow(c, vec3<f32>(2.2));
}

fn linearToSrgb(c: vec3<f32>) -> vec3<f32> {
  let lo = c * 12.92;
  let hi = 1.055 * pow(max(c, vec3<f32>(0.0)), vec3<f32>(1.0 / 2.4)) - vec3<f32>(0.055);
  return select(hi, lo, c <= vec3<f32>(0.0031308));
}

/**
 * Interleaved gradient noise + triangular PDF dithering against 8-bit dark-space banding.
 */
fn interleavedGradientNoise(pixel: vec2<f32>) -> f32 {
  let magic = vec3<f32>(0.06711056, 0.00583715, 52.9829189);
  return fract(magic.z * fract(dot(pixel, magic.xy)));
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4<f32> {
  let exposure = uPost.exposureAndBloom.x;
  let bloomStrength = uPost.exposureAndBloom.y;
  let applySrgb = uPost.exposureAndBloom.z > 0.5;
  let ditherStrength = uPost.exposureAndBloom.w;

  let hdr = textureSample(uHdrTex, uSampler, in.uv).rgb;
  let bloom = textureSample(uBloomTex, uSampler, in.uv).rgb;

  // Apply independent camera exposure after photometric lighting & bloom accumulation
  let exposed = max((hdr + bloom * bloomStrength) * exposure, vec3<f32>(0.0));

  // AgX tone mapping (returns linear display-referred [0..1])
  var mapped = agxToneMap(exposed);

  if (applySrgb) {
    mapped = linearToSrgb(mapped);
  }

  // Triangular-PDF spatial dithering (±0.5 LSB at 8-bit)
  let n1 = interleavedGradientNoise(in.clipPos.xy);
  let n2 = interleavedGradientNoise(in.clipPos.xy + vec2<f32>(17.0, 31.0));
  let triDither = (n1 - n2) * (ditherStrength / 255.0);
  let finalColor = clamp(mapped + vec3<f32>(triDither), vec3<f32>(0.0), vec3<f32>(1.0));

  return vec4<f32>(finalColor, 1.0);
}
`;
