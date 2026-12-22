import { sampleRegolith, surfaceBands } from './regolith';

// Simulated optical roughness below the resolving power of Galileo.
// Light plains have a veil of fine deposits. Dark units and scarps
// reveal more angular rock. This never changes the collision surface.
const scales = [
  { metres: 329, slope: 0.14, albedo: 0.16 },
  { metres: 143, slope: 0.17, albedo: 0.17 },
  { metres: 49, slope: 0.19, albedo: 0.16 },
  { metres: 17, slope: 0.2, albedo: 0.16 },
  { metres: 5.2, slope: 0.14, albedo: 0.11 },
  { metres: 1.8, slope: 0.1, albedo: 0.08 },
];
const bands = surfaceBands(1821490, 0, scales);
export function sampleIoRock(
  x: number,
  y: number,
  z: number,
  seed: number,
  footprint: number,
  grain: Float32Array,
  pixel: Float32Array,
) {
  sampleRegolith(x, y, z, seed, footprint, grain, bands);
  const a = grain[0] - 1;
  const exposure = Math.min(
    1,
    Math.max(0, 1.04 - (1.42 * pixel[1]) / 255 + 1.6 * Math.hypot(pixel[3], pixel[4])),
  );
  // Soften the cusp of the ridged signal to keep normals continuous.
  const k = Math.sqrt(a * a + 0.00012);
  const gain = 0.75 + exposure * 0.68;
  grain[0] = 1 + gain * (0.85 * a - 0.55 * (k - 0.01095445));
  const derivative = gain * (0.85 - (0.55 * a) / k);
  for (let i = 1; i < 4; i++) grain[i] *= derivative;
}

export const ioRockGLSL = `
vec4 ioRock(vec3 surface, float pitch, float radiusMetres, float luminance, vec2 slope){
  vec4 grainValue=${scales.map((b) => 'rockBand(surface,pitch,radiusMetres/' + b.metres.toFixed(1) + ',' + b.slope + ',' + b.albedo + ')').join('+')};
  float exposure=clamp(1.04-1.42*luminance+1.6*length(slope),0.,1.);
  float a=grainValue.x;
  float k=sqrt(a*a+.00012);
  float gain=.75+exposure*.68;
  return gain*vec4(.85*a-.55*(k-.01095445),(.85-.55*a/k)*grainValue.yzw);
}
`;
