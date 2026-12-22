import atlas from './europa-detail.json';

import { iceScattering } from './icePhotometry';
export function europaScattering(incidence: number, emission: number, cosPhase: number) {
  return iceScattering('europa', incidence, emission, cosPhase, 0);
}

// Numeric contrast at five different ground scales. The Yelland terrain
// resolves finer texture; suppress sub-pixel variation towards the limb.
export const galileoAtlas = atlas;
// Sub-grid frost in metres. Avoid projecting the same 110 m roughness
// used on Triton onto the smallest ridges in the SSI measurements.
export const europaGrains = [
  { metres: 147, slope: 0.047, albedo: 0.102 },
  { metres: 47, slope: 0.045, albedo: 0.094 },
  { metres: 13, slope: 0.037, albedo: 0.084 },
  { metres: 3.2, slope: 0.033, albedo: 0.067 },
] as const;
const limits = [780, 720, 1280, 790, 240];
export function galileoGain(bytes: Uint8Array, u: number, v: number, pixel: number) {
  if (pixel >= 1280) return 1;
  for (let i = 0; i < atlas.tiles.length; i++) {
    const { bounds, pixels } = atlas.tiles[i];
    const s = (u - bounds[0]) / bounds[2],
      t = (v - bounds[1]) / bounds[3];
    if (s <= 0 || t <= 0 || s >= 1 || t >= 1) continue;
    const px = pixels[0] + s * pixels[2] - 0.5,
      py = pixels[1] + t * pixels[3] - 0.5;
    const x = px | 0,
      y = py | 0,
      du = px - x,
      dv = py - y;
    const a = atlas.width * y + x,
      d = a + atlas.width;
    const raw =
      (1 - dv) * ((1 - du) * bytes[a] + du * bytes[a + 1]) + dv * ((1 - du) * bytes[d] + du * bytes[d + 1]);
    const edge = Math.min(1, 12 * Math.min(s, t, 1 - s, 1 - t));
    return (
      1 +
      (raw / 128 - 1) *
        edge *
        edge *
        (3 - 2 * edge) *
        Math.max(0, Math.min(1, (1 - pixel / limits[i]) * 1.2))
    );
  }
  return 1;
}
const rect = (xs: number[]) => 'vec4(' + xs.map((x) => x.toFixed(12)).join(',') + ')';
export const europaIceGLSL = `
uniform bool galileoDetail,icePreview;
// Illustrative colour, registered to the visible brightness only. The SSI
// observations constrain luminance, not ice chemistry. Preserve green.
vec3 iceTint(vec3 rgb,float gain){
  float dark=clamp((.84-rgb.g*gain)/.32,0.,1.);
  return rgb*gain*vec3(.967+.105*dark,1.,1.066-.146*dark);
}
const vec4 iceBounds[5]=vec4[5](${atlas.tiles.map((t) => rect(t.bounds)).join(',')});
const vec4 iceWindows[5]=vec4[5](${atlas.tiles.map((t) => rect(t.pixels)).join(',')});
const float iceLimit[5]=float[5](${limits.map((v) => v + '.').join(',')});
float galileoGain(vec2 uv,vec2 dx,vec2 dy,float pixel){
  if(pixel>=1280.)return 1.;
  vec2 size=vec2(textureSize(featureData,0));
  for(int i=0;i<5;i++){
    vec2 st;
    st=(uv-iceBounds[i].xy)/iceBounds[i].zw;
    vec2 edge=min(st,1.-st);
    float blend=smoothstep(0.,1./12.,min(edge.x,edge.y));
    if(blend<=0.)continue;
    vec4 box=iceWindows[i];
    vec2 scale=box.zw/(size*iceBounds[i].zw);
    float gain=textureGrad(featureData,(box.xy+st*box.zw)/size,dx*scale,dy*scale).r*255./128.;
    return mix(1.,gain,blend*clamp((1.-pixel/iceLimit[i])*1.2,0.,1.));
  }
  return 1.;
}`;
