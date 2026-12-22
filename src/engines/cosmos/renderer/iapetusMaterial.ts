import provinces from './iapetus-provinces.json';
import type { Vec3 } from '../types';
import type { SolarSlopes } from './solarTerrain';

// Feature-fixed Voyager photometry (NASA TM 86246, p. 26). Mix reflected
// radiance from the two materials, weighted by their normal reflectances.
const dark = .03, bright = .38, darkSlope = .016, brightSlope = .009;
export function iapetusPhase(reflectance:number, cosine:number) {
  const ice=Math.max(0,Math.min(1,(reflectance-dark)/(bright-dark)));
  const contribution=ice*bright/(dark+(bright-dark)*ice);
  const degrees=Math.acos(Math.max(-1,Math.min(1,cosine)))*180/Math.PI;
  const dust=10**(-.4*degrees*darkSlope), frost=10**(-.4*degrees*brightSlope);
  return dust+contribution*(frost-dust);
}
export const iapetusPhaseGLSL = `
float iapetusPhase(float reflectance,float cosine){
  float ice=clamp((reflectance-${dark})/(${bright}-${dark}),0.,1.);
  float contribution=ice*${bright}/mix(${dark},${bright},ice);
  float phase=degrees(acos(clamp(cosine,-1.,1.)));
  return mix(pow(10.,-.4*phase*${darkSlope}),pow(10.,-.4*phase*${brightSlope}),contribution);
}`;

let terrainClasses: Uint8Array | undefined;

// Fraction of bright terrain, area-averaged from a two-class Cassini map.
// Discarding its original intensity separates surface composition from sunlight.
export function iapetusIceFraction(u: number, v: number) {
  const { width, height } = provinces;
  if (!terrainClasses) {
    terrainClasses = new Uint8Array(width * height);
    let offset = 0;
    for (const char of atob(provinces.runs)) {
      const code = char.charCodeAt(0);
      const end = offset + (code >> 4) + 1;
      terrainClasses.fill(code & 15, offset, end);
      offset = end;
    }
  }
  const x = (u - Math.floor(u)) * width - .5;
  const y = Math.max(0, Math.min(height - 1, v * height - .5));
  const west = Math.floor(x), north = Math.floor(y);
  const a = x - west, b = y - north;
  const i = (west + width) % width, j = (i + 1) % width;
  const top = north * width, bottom = Math.min(height - 1, north + 1) * width;
  return ((1-b)*((1-a)*terrainClasses[top+i]+a*terrainClasses[top+j])
    + b*((1-a)*terrainClasses[bottom+i]+a*terrainClasses[bottom+j])) / 15;
}

// A reflected-light meter for close passes. Meter composition over a small
// area rather than boosting each shaded pixel: cast shadows stay dark.
export function iapetusExposure(eye?: Vec3, surface?:SolarSlopes['colour']) {
  if (!eye) return 1;
  const range = Math.hypot(...eye);
  const near = Math.max(0, Math.min(1, (2.4-range)/1.2));
  if (!near) return 1;
  const u = .5 + Math.atan2(eye[1],eye[0])/(2*Math.PI);
  const v = .5 - Math.asin(eye[2]/range)/Math.PI;
  let reflectance = 0;
  for (const dx of [-.018,0,.018])
    for (const dy of [-.025,0,.025]) {
      if(!surface){reflectance+=.04+.51*iapetusIceFraction(u+dx,v+dy);continue;}
      const x=Math.floor((u+dx-Math.floor(u+dx))*surface.width);
      const y=Math.max(0,Math.min(surface.height-1,Math.floor((v+dy)*surface.height)));
      reflectance+=(surface.rgb[3*(y*surface.width+x)+1]/255)**2.2;
    }
  const gain = Math.min(surface ? 10 : 6, Math.max(1, .30/(reflectance/9)));
  return 1 + near*near*(3-2*near)*(gain-1);
}
