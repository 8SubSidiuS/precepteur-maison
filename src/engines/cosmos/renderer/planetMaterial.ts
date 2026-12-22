import horizonsPreview from './new-horizons-preview.json';
import { isPlutoBody,type PlutoBody } from '../physics/plutoSystem';
import {uranusCloudSurface} from './uranusWeather';
import { neptuneCloudDeck, type NeptuneBand } from './neptuneWeather';
import uranianColour from './uranian-colour.json';
import {isUranianMoon,uranianAlbedo,type UranianMoonId} from './uranianSites';
import { moonPreview } from './moonSurface';
import { tritonIce } from './tritonIce';
import { mercuryReflectance } from './mercuryPhotometry';
import type { SolarSlopes } from './solarTerrain';
import { isMartianMoon, type MartianMoonId } from './martianSites';
import {martianColour,martianMeanColour} from './martianPhotometry';
import {jovianDecks,jovianFlow,jovianPolar,sampleJovianClouds} from './jovianWeather';
import { iapetusIceFraction } from './iapetusMaterial';
import type {ShapedMoonId} from './saturnSites';
import { type ProximaPlanet } from '../physics/proxima';
import { noise, terrain } from './terrainNoise';
import { marsElevation } from './marsHeight';
import type { PlanetId } from '../labs/planets';

import type { MoonId } from '../physics/galilean';

import { isExoplanet, letterOf, type Exoplanet } from '../physics/trappist';

export type ModelPlanet = PlutoBody | Exclude<PlanetId, 'earth'> | 'enceladus' | 'titan' | UranianMoonId | 'moon' | 'triton' | MartianMoonId | ShapedMoonId | MoonId | Exoplanet | ProximaPlanet;
export const materialWidth = 960, materialHeight = 480;
const width = materialWidth,
  height = materialHeight,
  tau = 2 * Math.PI;
export type PlanetSurface = { width?:number; height?:number; rgb: Uint8ClampedArray; slopes?: Float32Array };
const cache = new Map<ModelPlanet, PlanetSurface>();
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const palettes = {
  'proxima-b': [[44,44,43],[196,178,154]],
  'proxima-d': [[39,34,30],[205,168,132]],
  'trappist-1-b': [[47,43,42],[182,162,145]],
  'trappist-1-c': [[58,49,47],[211,178,151]],
  'trappist-1-d': [[49,48,48],[191,178,165]],
  'trappist-1-e': [[43,45,47],[209,194,177]],
  'trappist-1-f': [[56,50,52],[216,206,195]],
  'trappist-1-g': [[53,52,51],[192,183,175]],
  'trappist-1-h': [[54,52,51],[219,211,200]],
  tethys: [[165,173,175],[238,238,231]],
  rhea: [[112,116,119],[235,234,229]],
  iapetus: [[50,44,39],[205,205,202]],
  dione: [[116,121,123],[222,220,210]],
  mimas: [[134,138,139],[227,225,217]],
  moon: [[47,46,48],[144,141,143]],
  triton: [[170,170,164],[226,223,216]],
  titan: [[45,34,20],[45,34,20]],
  enceladus: [[181,192,202],[248,249,248]],
  io: [[117, 68, 42], [241, 210, 102]],
  europa: [[115, 71, 55], [227, 219, 192]],
  ganymede: [[77, 68, 60], [190, 177, 152]],
  callisto: [[57, 52, 50], [151, 144, 132]],
  mercury: [
    [63, 58, 56],
    [197, 184, 169],
  ],
  venus: [
    [182, 175, 151],
    [252, 248, 226],
  ],
  mars: [
    [102, 57, 42],
    [232, 148, 95],
  ],
  jupiter: [
    [145, 86, 66],
    [247, 223, 184],
  ],
  saturn: [
    [164, 134, 99],
    [241, 217, 167],
  ],
  uranus: [
    [106, 182, 188],
    [187, 231, 222],
  ],
  neptune: [
    [108, 163, 180],
    [171, 217, 224],
  ],
} as const;

function craterField(rgb: Uint8ClampedArray, seed = 5731, icy = false) {
  const slopes = new Float32Array(width * height * 2);
  let s = seed;
  const rand = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let k = 0; k < 6400; k++) {
    const cx = rand() * width,
      lat = Math.asin(rand() * 2 - 1);
    const cy = (0.5 - lat / Math.PI) * height,
      cos = Math.max(0.14, Math.cos(lat));
    const r = icy ? 0.65 + 12 * rand() ** 13 : 0.8 + 18 * rand() ** 8;
    // Old basins have shallower rims and smoother floors than fresh impacts.
    const depth = (0.26 + 0.74 * rand()) / (1 + r / 34);
    for (let y = Math.max(0, Math.floor(cy - r * 1.2)); y < Math.min(height, cy + r * 1.2); y++) {
      for (let x = Math.floor(cx - (r * 1.2) / cos); x < cx + (r * 1.2) / cos; x++) {
        const dx = ((x - cx) * cos) / r,
          dy = (y - cy) / r,
          d = Math.hypot(dx, dy);
        if (d > 1.18) continue;
        const rim = Math.exp(-((d - 0.91) ** 2) / 0.022);
        const floor = Math.max(0, 1 - d * d);
        const reflectance = 1 + depth * ((icy ? 0.40 : 0.07) * rim + (icy ? 0.30 : -0.05) * floor);
        const index = y * width + (((x % width) + width) % width);
        for (let ch = 0; ch < 3; ch++) rgb[index * 3 + ch] *= reflectance;
        // Slope of a bowl with a raised rim, in local east and north directions.
        // The light direction is applied when drawing each view.
        if (d > 0.00001) {
          const gradient = depth * (0.34 * d * floor - (0.06 * (d - 0.91) * rim) / 0.022);
          slopes[index * 2] += (gradient * dx) / d;
          slopes[index * 2 + 1] -= (gradient * dy) / d;
        }
      }
    }
  }
  return slopes;
}
// Deflect bands around elliptical vortices. Coordinates wrap at the longitude seam.
/** Periodic albedo on a sphere. All cloud patterns and relief markings are constructed locally. */
// The facet table gives a scalar reflectance. Preserve its amplitude in linear
// light. Missing samples use the measured median and colour remains approximate.
const measuredSurfaces = new WeakMap<NonNullable<SolarSlopes['albedo']>,PlanetSurface>();
let mercuryTerrainMaterial:PlanetSurface | undefined;
const neptuneDecks=new Map<string,PlanetSurface>();
export function neptuneCloudSurface(size:number,moving=false,band:NeptuneBand='visible') {
  const width=moving || size<=320 ? 512 : size<=800 ? 1024 : 2048;
  const height=width/2,key=width+'-'+band;
  let surface=neptuneDecks.get(key);
  if(!surface){
    surface={width,height,rgb:neptuneCloudDeck(width,height,band)};
    neptuneDecks.set(key,surface);
  }
  return surface;
}
export function materialFor(id: ModelPlanet, albedo?: SolarSlopes['albedo'], measuredMercury=false): PlanetSurface {
  if(isPlutoBody(id)){
    const existing=cache.get(id);
    if(existing)return existing;
    const coarse={width:128,height:64,rgb:Uint8ClampedArray.from(atob(horizonsPreview[id]),c=>c.charCodeAt(0))};
    cache.set(id,coarse);return coarse;
  }
  if(measuredMercury)return mercuryTerrainMaterial??={rgb:mercuryReflectance(width,height)};
  if(albedo){
    const found=measuredSurfaces.get(albedo);
    if(found)return found;
    const width=albedo.width??materialWidth, height=albedo.height??materialHeight;
    const rgb=new Uint8ClampedArray(width*height*3);
    const colour=isUranianMoon(id)?uranianColour[id]:undefined;
    if(!colour){
      // The SPC products are scalar reflectance. Convert each possible code
      // once, preserving the unresolved spectral colour and the missing mask.
      const [red,,blue]=isMartianMoon(id) ? martianColour[id].map(ratio=>ratio**(1/2.2)) : [1.09,1,.91];
      const lookup=new Uint8ClampedArray(65536*3);
      for(let code=0;code<65536;code++){
        const value=255*(code ? code*(albedo.unit??1e-5) : albedo.median)**(1/2.2);
        lookup[3*code]=red*value;lookup[3*code+1]=value;lookup[3*code+2]=blue*value;
      }
      for(let i=0;i<albedo.values.length;i++){
        const j=3*albedo.values[i];
        rgb[3*i]=lookup[j];rgb[3*i+1]=lookup[j+1];rgb[3*i+2]=lookup[j+2];
      }
    }else{
      // Uranian rotation is retrograde. The leading hemisphere is centred
      // at 90 E. Interpolate the disk-averaged spectra in linear light.
      const brightness = new Float32Array(65536);
      const tint = new Float32Array(4097 * 3);
      for (let code=0; code<brightness.length; code++)
        brightness[code] = 255 * (code ? code*(albedo.unit??1e-5) : albedo.median)**(1/2.2);
      for (let i=0; i<=4096; i++) {
        for (let ch=0; ch<3; ch++)
          tint[3*i+ch] = (colour[1][ch] + (i/4096)*(colour[0][ch]-colour[1][ch]))**(1/2.2);
      }
      const longitude = Float64Array.from({length:width}, (_,col)=>Math.sin(tau*((col+.5)/width-.5)));
      for(let row=0;row<height;row++){
        const parallel=Math.cos(Math.PI*(.5-(row+.5)/height));
        for(let col=0;col<width;col++){
          const i=row*width+col;
          const k=3*Math.round(2048*(1+parallel*longitude[col]));
          const value=brightness[albedo.values[i]];
          for(let ch=0;ch<3;ch++)rgb[3*i+ch]=value*tint[k+ch];
        }
      }
    }
    const measured={width,height,rgb};
    measuredSurfaces.set(albedo,measured);
    return measured;
  }
  const existing = cache.get(id);
  if (existing) return existing;
  if(isMartianMoon(id)){
    const preview={width:1,height:1,rgb:Uint8ClampedArray.from(martianMeanColour(id))};
    cache.set(id,preview);return preview;
  }
  if(id==='neptune')return neptuneCloudSurface(512);
  if(isUranianMoon(id)){
    const reference=uranianAlbedo[id];
    const preview={rgb:new Uint8ClampedArray(width*height*3).fill(255*reference**(1/2.2))};
    cache.set(id,preview);return preview;
  }
  if(id==='moon'){
    const {color}=moonPreview();
    const rgb=new Uint8ClampedArray(color.width*color.height*3);
    for(let i=0;i<rgb.length/3;i++)rgb.set(color.data.subarray(4*i,4*i+3),3*i);
    const surface={width:color.width,height:color.height,rgb};
    cache.set(id,surface);return surface;
  }
  if(id==='triton'){
    const ice={rgb:tritonIce(width,height)};
    cache.set(id,ice);return ice;
  }
  if(id==='uranus')return uranusCloudSurface(512);
  const pixels = new Uint8ClampedArray(width * height * 3),
    [dark, light] = palettes[id];
  if(id==='jupiter') {
    const decks=jovianDecks(), phase=jovianFlow(0), colour=new Float32Array(3);
    for(let row=0;row<height;row++)for(let col=0;col<width;col++) {
      const beta=Math.PI*(.5-(row+.5)/height);
      sampleJovianClouds(decks,phase,tau*((col+.5)/width-.5),Math.atan2(Math.sin(beta),jovianPolar*Math.cos(beta)),colour);
      pixels.set(colour,3*(row*width+col));
    }
    const surface={rgb:pixels};cache.set(id,surface);return surface;
  }
  const exoSeed = isExoplanet(id) ? letterOf(id).charCodeAt(0) - 96 : id==='proxima-b'?19:id==='proxima-d'?31:0;
  const relief = id==='proxima-b' || id==='proxima-d' ? new Float32Array(width*height) : undefined;
  const slopes = id === 'mars' ? new Float32Array(width * height * 2) : undefined;
  for (let row = 0; row < height; row++) {
    const lat = Math.PI * (0.5 - (row + 0.5) / height),
      z = Math.sin(lat),
      radial = Math.cos(lat);
    for (let col = 0; col < width; col++) {
      const lon = tau * ((col + 0.5) / width - 0.5),
        x = radial * Math.cos(lon),
        y = radial * Math.sin(lon);
      const land = terrain(4 * x + 7 + exoSeed * 7, 4 * y + 3, 4 * z),
        fine = terrain(19 * x, 19 * y, 19 * z);
      const meander = lat + 0.034 * Math.sin(4 * lon + 3 * lat) * radial + 0.064 * (land - 0.5);
      let level = land,
        frost = 0,
        storm = 0;
      switch (id) {
        case 'proxima-b':
        case 'proxima-d': {
          // Illustrative volcanic provinces and exposed ridges. Both hemispheres
          // share one material; illumination alone determines the terminator.
          const warped = terrain(8 * x + 4 * land, 8 * y + exoSeed, 8 * z - 5 * land);
          const ridge = Math.exp(-25 * Math.abs(warped - 0.5));
          const plate = 0.5 + 0.5 * Math.tanh(12 * (land - 0.46));
          const flows = 0.5 + 0.5 * Math.sin(10 * land + 9 * warped + 12 * y);
          level = clamp(0.07 + 0.47 * plate + 0.29 * ridge * plate + 0.16 * flows + 0.52 * (fine - 0.45));
          // Height as a fraction of the planet radius, independent of its albedo.
          relief![row * width + col] = 0.0018 * plate + 0.0011 * ridge * plate + 0.00035 * (fine + warped);
          storm = id === 'proxima-d' ? clamp((land - 0.44) * 3) * 0.35 : 0;
          break;
        }
        case 'trappist-1-b':
        case 'trappist-1-c':
        case 'trappist-1-d':
        case 'trappist-1-e':
        case 'trappist-1-f':
        case 'trappist-1-g':
        case 'trappist-1-h': {
          // Illustrative rocky plains, folded highlands and impact relief.
          const fold = terrain(10 * x + 3 * land, 10 * y + exoSeed, 10 * z - 2 * land);
          const ridge = Math.exp(-18 * Math.abs(fold - 0.5)) * clamp((land - 0.42) * 7);
          const basin = 0.5 + 0.5 * Math.tanh(8 * (land - 0.47));
          level = clamp(0.1 + 0.5 * basin + 0.23 * ridge + 0.57 * (fold - 0.47) + 0.46 * (fine - 0.46));
          break;
        }
        case 'io': {
          const plains = terrain(7 * x + 3 * land, 7 * y, 7 * z);
          level = clamp(0.42 + 1.18 * (plains - 0.4) + 0.4 * fine);
          const caldera = Math.max(0, (fine - 0.68) * 12);
          level *= 1 - Math.min(0.94, caldera);
          storm = clamp(1.8 * (land - 0.52)) * Math.max(0, 1 - caldera);
          frost = clamp((0.42 - plains) * 2.7);
          break;
        }
        case 'iapetus': {
          const coverage = iapetusIceFraction((col + .5) / width, (row + .5) / height);
          const ice = clamp(coverage + 1.6*coverage*(1-coverage)*(fine-.5));
          // Mix the two reflectances in linear light. The renderers decode
          // the common colour buffer with gamma 2.2 before lighting it.
          const reflectance = (.04 + .51 * ice) * (1 + .90 * (land - .5) + .55 * (fine - .5));
          level = clamp((reflectance ** (1/2.2) - .025 ** (1/2.2)) / (.62 ** (1/2.2) - .025 ** (1/2.2)));
          break;
        }
        case 'rhea': {
          // Bright ejecta around Inktomi. Ray contrasts and widths are illustrative.
          const east = (lon + 112.23*Math.PI/180), centreLat = -11.89*Math.PI/180;
          const localX = radial*Math.sin(east), localY = z*Math.cos(centreLat)-radial*Math.cos(east)*Math.sin(centreLat);
          const away = radial*Math.cos(east)*Math.cos(centreLat)+z*Math.sin(centreLat);
          const r = Math.atan2(Math.hypot(localX,localY),away), theta = Math.atan2(localY,localX);
          const rays = Math.max(0,Math.cos(17*theta+4*Math.sin(3*theta)+2.7*land+r*4))**10;
          const frost = Math.exp(-r*r/.0023)+rays*Math.exp(-r/.17)*(.7+.4*fine);
          level=clamp(.59+.10*Math.sin(-lon)*radial+.52*(land-.5)+.38*(fine-.5)+.53*frost);
          break;
        }
        case 'tethys':
        case 'dione':
        case 'mimas':
        case 'enceladus':
          level = clamp(.66 + .53*(land-.5) + .45*(fine-.5));
          break;
        case 'europa': {
          // Two families of warped, non-parallel fractures in a spherical ice shell.
          const a = Math.abs(Math.sin(14 * x + 11 * z + 3.1 * land + 1.7 * Math.sin(3 * y)));
          const b = Math.abs(Math.sin(17 * y - 8 * z + 2.3 * land + 1.1 * Math.cos(4 * x)));
          const fracture = Math.max(Math.exp(-21 * a) * 0.82, Math.exp(-27 * b) * 0.64);
          level = clamp(0.84 + 0.36 * (land - 0.5) + 0.19 * (fine - 0.5) - fracture);
          break;
        }
        case 'ganymede': {
          const grooved = clamp((land - 0.46) * 10);
          const ridges = Math.sin(95 * x + 40 * z + 12 * land + 3 * fine);
          level = clamp(0.22 + 0.5 * grooved + 0.15 * grooved * ridges + 0.47 * (fine - 0.5));
          break;
        }
        case 'callisto':
          level = clamp(0.29 + 0.78 * (land - 0.45) + 0.47 * (fine - 0.45));
          break;
        case 'mercury':
          level = clamp(0.17 + land * 0.65 + fine * 0.25);
          break;
        case 'mars': {
          const u = (col + 0.5) / width,
            v = (row + 0.5) / height;
          const elevation = marsElevation(u, v);
          const east = marsElevation(u + 1 / width, v) - marsElevation(u - 1 / width, v);
          const north = marsElevation(u, v - 1 / height) - marsElevation(u, v + 1 / height);
          // Convert metres to tangent slopes on Mars. Boost the relief for an orbital view.
          const boost = 5.5 / 3396200,
            index = (row * width + col) * 2;
          slopes![index] = (boost * east * width) / (4 * Math.PI * Math.max(0.035, radial));
          slopes![index + 1] = (boost * north * height) / (2 * Math.PI);
          const dust = terrain(8 * x + land, 8 * y + 2 * land, 8 * z);
          level = clamp(
            0.47 +
              0.28 * Math.tanh((elevation + 900) / 3800) +
              0.78 * (land - 0.49) +
              0.64 * (dust - 0.5) +
              0.28 * (fine - 0.5),
          );
          frost = clamp((Math.abs(z) - 0.969 + (dust - 0.5) * 0.035) * 90);
          break;
        }
        case 'venus': {
          const vortex = Math.sin(2 * lon + 3 * lat) + 0.5 * Math.sin(6 * lon - 2 * lat);
          const jet = lat + 0.125 * radial * vortex + 0.11 * (land - 0.5);
          level =
            0.67 +
            0.16 * Math.sin(18 * jet + 4 * land) +
            0.11 * Math.cos(38 * jet + 8 * fine) +
            0.36 * (fine - 0.5);
          break;
        }
        case 'saturn':
          level = clamp(
            0.6 +
              0.13 * Math.sin(17 * meander) +
              0.07 * Math.sin(47 * meander + land) +
              0.17 * (fine - 0.5) +
              0.052 * Math.sin(110 * meander + 8 * land),
          );
          break;
      }
      const idx = (row * width + col) * 3;
      for (let ch = 0; ch < 3; ch++) {
        let v = dark[ch] + (light[ch] - dark[ch]) * level;
        if (frost) v += (231 - v) * frost;
        if (storm) v += ([207, 119, 81][ch] - v) * storm;
        pixels[idx + ch] = v;
      }
    }
  }
  const surface: PlanetSurface = { rgb: pixels };
  if (slopes) surface.slopes = slopes;
  if (id === 'callisto' || id === 'ganymede') surface.slopes = craterField(pixels, id === 'callisto' ? 9817 : 7155, true);
  if (exoSeed) surface.slopes = craterField(pixels, 8123 * exoSeed);
  if (relief && surface.slopes) {
    for (let y = 0; y < height; y++) {
      const cosLat = Math.max(0.035, Math.sin((Math.PI * (y + 0.5)) / height));
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        const east = relief[y * width + ((x + 1) % width)] - relief[y * width + ((x + width - 1) % width)];
        const north =
          relief[Math.max(0, y - 1) * width + x] - relief[Math.min(height - 1, y + 1) * width + x];
        surface.slopes[2 * i] += (east * width) / (2 * tau * cosLat);
        surface.slopes[2 * i + 1] += (north * height) / tau;
      }
    }
  }
  if (id === 'mercury') surface.slopes = craterField(pixels);
  cache.set(id, surface);
  return surface;
}
/** Filter spherical albedo and tangent slopes across the longitude seam. */
export function sampleMaterial(surface: PlanetSurface, x: number, y: number, z: number, pixel: Float32Array) {
  sampleMaterialUV(surface, Math.atan2(y,x)/tau+.5, .5-Math.asin(Math.max(-1,Math.min(1,z)))/Math.PI,pixel);
}
export function sampleMaterialUV(surface:PlanetSurface, longitude:number, latitude:number, pixel:Float32Array) {
  const width=surface.width??materialWidth,height=surface.height??materialHeight;
  const u=(longitude-Math.floor(longitude))*width-.5;
  const v = Math.max(
    0,
    Math.min(height - 1, latitude * height - 0.5),
  );
  const col = Math.floor(u),
    row = Math.floor(v),
    east = (col + 1 + width) % width,
    west = (col + width) % width;
  const top = row * width,
    bottom = Math.min(height - 1, row + 1) * width,
    fx = u - col,
    fy = v - row;
  for (let i = 0; i < (surface.slopes ? 5 : 3); i++) {
    const field = i < 3 ? surface.rgb : surface.slopes!,
      stride = i < 3 ? 3 : 2,
      ch = i % 3;
    pixel[i] =
      (1 - fy) * ((1 - fx) * field[(top + west) * stride + ch] + fx * field[(top + east) * stride + ch]) +
      fy * ((1 - fx) * field[(bottom + west) * stride + ch] + fx * field[(bottom + east) * stride + ch]);
  }
}
