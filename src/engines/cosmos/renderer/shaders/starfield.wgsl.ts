/**
 * WGSL Shader Module: Deep-Space Celestial Starfield Background (`starfield.wgsl.ts`)
 *
 * Renders an ICRF-locked deep-space skybox using an oversized fullscreen triangle.
 * - Controlled opacity (`params.z`) participates in stratum handoff so zero duplicate
 *   stars appear when transitioning to Galaxy / Local Group strata.
 * - Subtle Milky Way galactic band + multi-magnitude stars with B-V-inspired color
 *   temperatures (O/B blue-white through K/M warm amber).
 * - Writes linear pre-exposed HDR radiance to `rgba16float`.
 *
 * Uniform layout (`StarfieldUniforms`, 96 bytes, 16-byte aligned):
 *   offset  0..15: camRight   (vec4<f32>) — xyz = camera right in ICRF, w = tanHalfFovX
 *   offset 16..31: camUp      (vec4<f32>) — xyz = camera up in ICRF,    w = tanHalfFovY
 *   offset 32..47: camForward (vec4<f32>) — xyz = camera forward in ICRF, w = preExposure
 *   offset 48..63: params     (vec4<f32>) — x = starfieldOpacity [0..1], y = milkyWayOpacity [0..1], z = horizonMaskEnabled (0/1), w = starDensityScale
 *   offset 64..79: zenithDir  (vec4<f32>) — xyz = local zenith direction in ICRF (for Earth view horizon masking), w = timeSec
 *   offset 80..95: skyTint    (vec4<f32>) — xyz = deep space ambient floor, w = reserved
 */

export const STARFIELD_UNIFORM_FLOATS = 24;
export const STARFIELD_UNIFORM_BYTES = STARFIELD_UNIFORM_FLOATS * 4;

export const STARFIELD_WGSL = /* wgsl */ `
struct StarfieldUniforms {
  camRight: vec4<f32>,
  camUp: vec4<f32>,
  camForward: vec4<f32>,
  params: vec4<f32>,
  zenithDir: vec4<f32>,
  skyTint: vec4<f32>,
};

@group(0) @binding(0) var<uniform> uStar: StarfieldUniforms;

struct VsOut {
  @builtin(position) clipPos: vec4<f32>,
  @location(0) ndc: vec2<f32>,
};

@vertex
fn vs_main(@builtin(vertex_index) idx: u32) -> VsOut {
  var positions = array<vec2<f32>, 3>(
    vec2<f32>(-1.0, -1.0),
    vec2<f32>( 3.0, -1.0),
    vec2<f32>(-1.0,  3.0)
  );
  var out: VsOut;
  let p = positions[idx];
  // Drawn as skybox at Reverse-Z far plane (z = 0.0) with depthWrite = false
  out.clipPos = vec4<f32>(p, 0.0, 1.0);
  out.ndc = p;
  return out;
}

fn hash33(p3: vec3<f32>) -> vec3<f32> {
  var p = fract(p3 * vec3<f32>(0.1031, 0.1030, 0.0973));
  p = p + dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}

fn starColorFromBv(t: f32) -> vec3<f32> {
  // Approximate B-V spectral sequence: O/B blue -> A/F white -> G yellow -> K/M orange-red
  let blue = vec3<f32>(0.68, 0.80, 1.0);
  let white = vec3<f32>(1.0, 0.99, 0.97);
  let warm = vec3<f32>(1.0, 0.82, 0.58);
  let red = vec3<f32>(1.0, 0.62, 0.40);
  if (t < 0.35) {
    return mix(blue, white, t / 0.35);
  }
  if (t < 0.75) {
    return mix(white, warm, (t - 0.35) / 0.40);
  }
  return mix(warm, red, (t - 0.75) / 0.25);
}

fn evaluateStarLayer(dir: vec3<f32>, cellScale: f32, brightness: f32, sharpness: f32) -> vec3<f32> {
  let scaled = dir * cellScale;
  let cell = floor(scaled);
  let f = fract(scaled) - vec3<f32>(0.5);
  let rnd = hash33(cell);

  // Sparse star occupancy
  if (rnd.x < 0.82) {
    return vec3<f32>(0.0);
  }

  let jitter = (rnd - vec3<f32>(0.5)) * 0.65;
  let dist = length(f - jitter);
  let core = exp(-dist * dist * sharpness);
  // Power-law flux distribution (5 magnitudes = factor 100 in flux)
  let magFactor = pow(fract(rnd.y * 17.31), 3.6);
  let col = starColorFromBv(rnd.z);
  return col * core * (0.08 + 2.4 * magFactor) * brightness;
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4<f32> {
  let ray = normalize(
    uStar.camForward.xyz +
    uStar.camRight.xyz * (in.ndc.x * uStar.camRight.w) +
    uStar.camUp.xyz * (in.ndc.y * uStar.camUp.w)
  );

  let preExposure = uStar.camForward.w;
  let starOpacity = clamp(uStar.params.x, 0.0, 1.0);
  let mwOpacity = clamp(uStar.params.y, 0.0, 1.0);
  let horizonMaskEnabled = uStar.params.z > 0.5;

  // Approximate ICRF galactic north pole (RA 192.86°, Dec +27.13°)
  let galacticPole = normalize(vec3<f32>(-0.8676, -0.1981, 0.4560));
  let galLat = abs(dot(ray, galacticPole));
  let band = exp(-galLat * galLat * 26.0);
  let mwGlow = vec3<f32>(0.012, 0.015, 0.024) * band * mwOpacity;

  var stars = vec3<f32>(0.0);
  if (starOpacity > 0.001) {
    stars = stars + evaluateStarLayer(ray, 110.0, 1.15, 190.0);
    stars = stars + evaluateStarLayer(ray, 230.0, 0.55, 240.0);
    stars = stars * starOpacity;
  }

  var radiance = uStar.skyTint.xyz + mwGlow + stars;

  // In Earth-surface topocentric view, smoothly darken below geometric horizon
  if (horizonMaskEnabled) {
    let elev = dot(ray, normalize(uStar.zenithDir.xyz));
    let aboveMask = smoothstep(-0.004, 0.004, elev);
    let groundColor = vec3<f32>(0.006, 0.009, 0.015);
    let horizonGlow = vec3<f32>(0.018, 0.028, 0.048) * exp(-abs(elev) * 42.0);
    radiance = mix(groundColor, radiance + horizonGlow, aboveMask);
  }

  let hdrOut = clamp(radiance * preExposure, vec3<f32>(0.0), vec3<f32>(60000.0));
  return vec4<f32>(hdrOut, 1.0);
}
`;
