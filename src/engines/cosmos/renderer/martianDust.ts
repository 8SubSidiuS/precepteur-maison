// Optical substructure of a dusty surface, not a second elevation model.
// Build one repeating field of colour and derivatives from circular bowls,
// worn rims and scattered fragments. No pixels or fixed light directions
// from a photograph. Both renderers use the same coefficients.
export const moonDustSize = 512;
const mask = moonDustSize - 1;
const index = (x: number, y: number) => (y & mask) * moonDustSize + (x & mask);
let material: Uint8Array<ArrayBuffer> | undefined;
export function moonDust() {
  if (material) return material;
  let state = 0x5cbe135;
  function roll() {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  }
  const height = new Float32Array(moonDustSize * moonDustSize),
    tone = new Float32Array(height.length);
  for (let i = 0; i < height.length; i++) {
    height[i] = 0.075 * (roll() - 0.5);
    tone[i] = 0.11 * (roll() - 0.5);
  }
  for (let i = 0; i < 4200; i++) {
    const bowl = i < 510;
    const x = roll() * moonDustSize,
      y = roll() * moonDustSize;
    const radius = bowl ? 1.45 + 5.3 * roll() ** 3 : 0.68 + 2.35 * roll() ** 4;
    const extent = Math.ceil(1.7 * radius),
      depth = 0.36 + 0.64 * roll();
    const phase = roll() * Math.PI * 2,
      stretch = 0.76 + 0.24 * roll();
    for (let b = Math.floor(y) - extent; b <= y + extent; b++) {
      for (let a = Math.floor(x) - extent; a <= x + extent; a++) {
        const dx = (a - x) / radius,
          dy = (b - y) / radius;
        const d2 = dx * dx + dy * dy;
        if (d2 > 2.65) continue;
        const theta = Math.atan2(dy, dx);
        const length =
          Math.sqrt(d2) *
          (1 +
            (0.5 - 0.5 * Math.cos(2 * theta + phase)) * (1 - stretch) +
            0.04 * Math.sin(5 * theta + phase) +
            0.025 * Math.cos(9 * theta - phase));
        const cell = index(a, b);
        if (bowl) {
          const cavity = Math.max(0, 1 - length * length);
          const rim = Math.exp(-((length - 1) ** 2) * 36);
          const ejecta = Math.max(0, 1 - 2.6 * Math.abs(length - 1.1));
          height[cell] += depth * radius * (0.066 * rim - 0.31 * cavity ** 1.25);
          tone[cell] += depth * (0.09 * rim - 0.14 * cavity + 0.075 * ejecta * (roll() - 0.25));
        } else if (length < 1) {
          height[cell] += radius * (0.2 + 0.65 * depth) * (1 - length);
          tone[cell] += 0.14 * depth;
        }
      }
    }
  }
  const bytes = new Uint8ClampedArray(4 * height.length);
  for (let y = 0; y < moonDustSize; y++)
    for (let x = 0; x < moonDustSize; x++) {
      const i = index(x, y);
      bytes[4 * i] = 128 + 255 * tone[i];
      bytes[4 * i + 1] = 128 + 127 * (height[index(x + 1, y)] - height[index(x - 1, y)]);
      bytes[4 * i + 2] = 128 + 127 * (height[index(x, y + 1)] - height[index(x, y - 1)]);
      bytes[4 * i + 3] = 255;
    }
  material = new Uint8Array(bytes.buffer);
  return material;
}
// Metres per cell. Each octave fades as the footprint gets wider.
// Cycling tangent axes makes the same sample valid on both sides of
// each coordinate plane. Dot products remove the normal component later.
const lengths = [1.54, 0.337, 0.078];
export const moonDustLimit = 3 * lengths[0];
const amplitudes = [1, 0.72, 0.51];
function layer(
  texture: Uint8Array,
  x: number,
  y: number,
  gain: number,
  a: number,
  b: number,
  out: Float32Array,
) {
  const i = Math.floor(x),
    j = Math.floor(y);
  const u = x - i,
    v = y - j;
  const k0 = index(i, j) * 4,
    k1 = index(i + 1, j) * 4,
    k2 = index(i, j + 1) * 4,
    k3 = index(i + 1, j + 1) * 4;
  for (let c = 0; c < 3; c++) {
    const p =
      (1 - v) * ((1 - u) * texture[k0 + c] + u * texture[k1 + c]) +
      v * ((1 - u) * texture[k2 + c] + u * texture[k3 + c]);
    out[c === 0 ? 0 : c === 1 ? a : b] += (p - 128) * (gain / (c === 0 ? 255 : 254));
  }
}
export function sampleMoonDust(
  x: number,
  y: number,
  z: number,
  metres: number,
  seed: number,
  gain: number,
  out: Float32Array,
  minimumWeight = 0.003,
) {
  if (metres >= moonDustLimit) return;
  const field = moonDust();
  const a = (x * x * x) ** 2,
    b = (y * y * y) ** 2,
    c = (z * z * z) ** 2;
  const scale = gain / (a + b + c);
  for (let i = 0; i < lengths.length; i++) {
    const weight = Math.min(1, 1.5 - (0.5 * metres) / lengths[i]);
    if (weight <= 0) break;
    const k = scale * weight * amplitudes[i];
    const px = x / lengths[i] + seed - 0.5,
      py = y / lengths[i] + seed * 2.3 - 0.5,
      pz = z / lengths[i] - 0.7 * seed - 0.5;
    if (k * a >= minimumWeight) layer(field, py, pz, k * a, 2, 3, out);
    if (k * b >= minimumWeight) layer(field, pz, px, k * b, 3, 1, out);
    if (k * c >= minimumWeight) layer(field, px, py, k * c, 1, 2, out);
  }
}
export const moonDustGLSL = `
vec3 dustPlane(vec2 uv,float w){
  if(w<.003)return vec3(0.);
  return w*(textureLod(featureData,uv/${moonDustSize}.0,0.).rgb*255.-128.)/vec3(255.,254.,254.);
}
vec4 dustBand(vec3 p,float pixel,float lengthM,float gain,vec3 weights) {
  float w=gain*clamp(1.5-.5*pixel/lengthM,0.,1.);
  if(w<=0.)return vec4(0.);
  vec3 pos=p/lengthM+rockSeed*vec3(1.,2.3,-.7);
  vec3 x=dustPlane(pos.yz,weights.x*w);
  vec3 y=dustPlane(pos.zx,weights.y*w);
  vec3 z=dustPlane(pos.xy,weights.z*w);
  return vec4(x.r+y.r+z.r,y.b+z.g,z.b+x.g,x.b+y.g);
}
vec4 moonDust(vec3 p,float pixel){
  if(pixel>=${moonDustLimit})return vec4(0.);
  vec3 d=normalize(p);vec3 q=d*d;
  vec3 w=q*q*q;w/=dot(w,vec3(1.));
  float strength=grainRadiusMetres>8500.?1.:.63;
  return ${lengths.map((l, i) => 'dustBand(p,pixel,' + l + ',strength*' + amplitudes[i].toFixed(2) + ',w)').join('+')};
}`;
