import { vortexSample, vortexTexel, vortexSpan, vortexSouth, vortexHeight } from './neptuneVortex';
import { condensateSample } from './neptuneCondensate';
import tracks from './neptune-ribbons.json';
import { neptuneWindRate } from './neptuneWeather';

const rad = Math.PI / 180;
export const neptuneRadiusKm = 24764;
export const lowerDeckKm = -38;
export const ribbonHeightKm = 28;
const halfDepthKm = 9;
export const deepRadius = 1 + lowerDeckKm / neptuneRadiusKm;
export const innerRadius = 1 + (ribbonHeightKm - halfDepthKm) / neptuneRadiusKm;
export const outerRadius = 1 + (ribbonHeightKm + halfDepthKm) / neptuneRadiusKm;
export const ribbonWidth = tracks.columns.length;
export const ribbonHeight = 512;
const south = tracks.south * rad,
  latSpan = (tracks.north - tracks.south) * rad;
const lonSpan = (ribbonWidth - 1) * tracks.longitudeStep * rad;
// The 1989 structure is replayed in the modern simulation. Only relative
// longitude inside the footprint is meaningful on these timescales.
const wind = neptuneWindRate(28);
export const ribbonLongitude = (day: number) => (tracks.longitude0 * rad + wind * day) % (2 * Math.PI);
let density: Uint8Array<ArrayBuffer> | undefined;
export function ribbonDensity() {
  if (density) return density;
  density = new Uint8Array(ribbonWidth * ribbonHeight);
  for (let x = 0; x < ribbonWidth; x++) {
    for (const [latitude, width, strength] of tracks.columns[x]) {
      const center = ((latitude / 1000 - tracks.south) * (ribbonHeight - 1)) / (tracks.north - tracks.south);
      const sigma = (width * (ribbonHeight - 1)) / (2354.82 * (tracks.north - tracks.south));
      for (
        let y = Math.max(0, Math.ceil(center - 3 * sigma));
        y <= Math.min(ribbonHeight - 1, center + 3 * sigma);
        y++
      ) {
        const index = y * ribbonWidth + x;
        density[index] = Math.min(
          255,
          density[index] + strength * Math.exp(-0.5 * ((y - center) / sigma) ** 2),
        );
      }
    }
  }
  return density;
}
let features: Uint8Array<ArrayBuffer> | undefined;
export function neptuneFeatures() {
  if (features) return features;
  const northern = ribbonDensity();
  features = new Uint8Array(4 * northern.length);
  for (let y = 0; y < ribbonHeight; y++)
    for (let x = 0; x < ribbonWidth; x++) {
      const i = y * ribbonWidth + x,
        u = x / (ribbonWidth - 1),
        v = y / (ribbonHeight - 1);
      features[4 * i] = northern[i];
      features[4 * i + 1] = Math.round(255 * vortexTexel(u, v, 0));
      features[4 * i + 2] = Math.round(255 * vortexTexel(u, v, 1));
      features[4 * i + 3] = 255;
    }
  return features;
}
// Coordinates follow the advected wind. Both textures wrap continuously at the
// meridian. Individual cloud cells have simulated kilometre-scale structure.
function cellU(lon: number, lat: number) {
  return (
    lon * (84 / (2 * Math.PI)) +
    0.67 * lat +
    1.36 * Math.sin(7 * lon + 19 * lat + 1.4 * Math.sin(3 * lon - 8 * lat)) +
    0.56 * Math.sin(5 * lon - 33 * lat)
  );
}
function cellV(lon: number, lat: number) {
  return (
    40 * lat +
    0.58 * Math.sin(6 * lon + 10 * lat) +
    0.27 * Math.sin(13 * lon - 16 * lat) +
    0.12 * Math.sin(28 * lon + 1.7 * Math.sin(3 * lon + lat))
  );
}
export function condensateShade(
  x: number,
  y: number,
  z: number,
  west: number,
  lod: number,
  sx: number,
  sy: number,
  sz: number,
  out: Float64Array,
) {
  const xy = Math.hypot(x, y),
    lon = Math.atan2(y, x) - west,
    lat = Math.atan2(z, xy);
  const u = cellU(lon, lat),
    v = cellV(lon, lat),
    fineU = 3 * u + v + 0.43,
    fineV = 3 * v - u + 0.71;
  const broad = condensateSample(u, v, lod, 0),
    fine = condensateSample(fineU, fineV, lod + 1.7, 0);
  const east =
    0.49 * (condensateSample(u, v, lod, 1) - 0.5) +
    0.28 * (condensateSample(fineU, fineV, lod + 1.7, 1) - 0.5);
  const north =
    1.51 * (condensateSample(u, v, lod, 2) - 0.5) +
    0.82 * (condensateSample(fineU, fineV, lod + 1.7, 2) - 0.5);
  const eastSun = (x * sy - y * sx) / Math.max(0.0001, xy);
  const northSun = sz * Math.cos(lat) - ((sx * x + sy * y) / Math.max(0.0001, xy)) * Math.sin(lat);
  out[0] = broad * 0.78 + fine * 0.22;
  out[1] = east * eastSun + north * northSun;
  out[2] = Math.sqrt(1 + east * east + north * north);
}
function ribbonExtinction(
  x: number,
  y: number,
  z: number,
  polar: number,
  west: number,
  lod: number,
  vortex?: number,
) {
  const southern = vortex !== undefined && z < -0.13 && z > -0.55;
  if (!southern && (z < 0.38 || z > 0.57)) return 0;
  const lon = Math.atan2(y, x) - west,
    lat = Math.atan2(z, Math.hypot(x, y));
  const u = (lon - 2 * Math.PI * Math.floor(lon / (2 * Math.PI))) / lonSpan;
  if (!southern && u >= 1) return 0;
  const v = (lat - south) / latSpan;
  if (!southern && (v <= 0.007 || v >= 0.993)) return 0;
  const flowLon = southern ? Math.atan2(y, x) - vortex! : lon;
  const cellX = cellU(flowLon, lat),
    cellY = cellV(flowLon, lat);
  const broad = condensateSample(cellX, cellY, lod, 0),
    fine = condensateSample(3 * cellX + cellY + 0.43, 3 * cellY - cellX + 0.71, lod + 1.7, 0);
  let crest;
  if (southern) {
    crest = vortexSample(Math.atan2(y, x), lat + 0.0012 * (broad - 0.5), vortex!, 1);
  } else {
    const tx = u * (ribbonWidth - 1),
      ty = (v + 0.008 * (broad - 0.5) + 0.003 * (fine - 0.5)) * (ribbonHeight - 1);
    const i = Math.floor(tx),
      j = Math.floor(ty),
      k = j * ribbonWidth + i;
    const fx = tx - i,
      fy = ty - j,
      bytes = ribbonDensity();
    const a = bytes[k] + fx * (bytes[k + 1] - bytes[k]),
      b = bytes[k + ribbonWidth] + fx * (bytes[k + ribbonWidth + 1] - bytes[k + ribbonWidth]);
    const taper = Math.min(1, u * 95, (1 - u) * 95);
    crest = ((a + fy * (b - a)) * taper) / 255;
  }
  const height = (Math.hypot(x, y, z / polar) - innerRadius) / (outerRadius - innerRadius);
  const center = 0.16 + 0.49 * broad + 0.16 * fine + 0.13 * crest;
  const profile = Math.max(0, 1 - Math.abs(height - center) / 0.38) / 0.38;
  return 1.65 * crest * profile * (0.24 + 1.52 * broad) * (0.67 + 0.66 * fine);
}

// Intersect the oblate slab on both sides and clip it against the camera and
// lower deck. The optional first moment locates the material that scatters light.
export function ribbonColumn(
  x: number,
  y: number,
  z: number,
  qx: number,
  qy: number,
  qz: number,
  polar: number,
  tMin: number,
  tMax: number,
  west: number,
  lod = 0,
  centre?: Float64Array,
  vortex?: number,
) {
  const stretch = 1 / (polar * polar),
    a = qx * qx + qy * qy + qz * qz * stretch,
    b = x * qx + y * qy + z * qz * stretch;
  const c = x * x + y * y + z * z * stretch,
    det = b * b - a * (c - outerRadius * outerRadius);
  if (det <= 0) return 0;
  const mid = -b / a,
    outer = Math.sqrt(det) / a,
    inner = Math.sqrt(Math.max(0, det - a * (outerRadius * outerRadius - innerRadius * innerRadius))) / a;
  let tau = 0,
    moment = 0;
  for (let side = 0; side < 2; side++) {
    const lo = Math.max(tMin, mid + (side ? inner : -outer)),
      hi = Math.min(tMax, mid + (side ? outer : -inner));
    if (hi <= lo) continue;
    const z0 = z + lo * qz,
      z1 = z + hi * qz;
    const low = Math.min(z0, z1),
      high = Math.max(z0, z1);
    if ((high < 0.38 || low > 0.57) && (vortex === undefined || high < -0.55 || low > -0.13)) continue;
    const step = (hi - lo) / 6;
    for (let i = 0; i < 6; i++) {
      const t = lo + (i + 0.5) * step,
        d = step * ribbonExtinction(x + t * qx, y + t * qy, z + t * qz, polar, west, lod, vortex);
      tau += d;
      moment += d * t;
    }
  }
  if (centre && tau > 0) centre[0] = moment / tau;
  return (tau * Math.sqrt(qx * qx + qy * qy + qz * qz)) / (outerRadius - innerRadius);
}
export const ribbonGLSL = `
uniform float ribbonWest,vortexWest,vortexGain;
uniform bool ribbonMethane,vortexReplay;
vec2 vortexUV(float longitude,float latitude){
  return vec2(mod(longitude-vortexWest,2.*pi)/${vortexSpan},(latitude-(${vortexSouth}))/${vortexHeight});
}
float vortexChannel(float longitude,float latitude,bool high){
  vec2 uv=vortexUV(longitude,latitude);
  if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.))))return 0.;
  vec2 size=vec2(textureSize(featureData,0));
  vec2 bands=textureLod(featureData,(uv*(size-1.)+.5)/size,0.).gb;
  return high?bands.y:bands.x;
}
const float deepRadius=${deepRadius},iceInner=${innerRadius},iceOuter=${outerRadius};
vec2 cellUV(float lon,float lat){
 return vec2(lon*(84./(2.*pi))+.67*lat+1.36*sin(7.*lon+19.*lat+1.4*sin(3.*lon-8.*lat))+.56*sin(5.*lon-33.*lat),
  40.*lat+.58*sin(6.*lon+10.*lat)+.27*sin(13.*lon-16.*lat)+.12*sin(28.*lon+1.7*sin(3.*lon+lat)));
}
vec2 fineUV(vec2 uv){return vec2(3.*uv.x+uv.y+.43,3.*uv.y-uv.x+.71);}
vec3 cellShade(vec3 p,float lod){
  float xy=max(.0001,length(p.xy)),lat=atan(p.z,xy);vec2 uv=cellUV(atan(p.y,p.x)-(vortexReplay && p.z<0.?vortexWest:ribbonWest),lat);
  vec3 a=textureLod(slopes,uv,lod).rgb,b=textureLod(slopes,fineUV(uv),lod+1.7).rgb;
  vec2 gradient=vec2(.49,1.51)*(a.gb-.5)+vec2(.28,.82)*(b.gb-.5);
  vec2 light=vec2(dot(p.xy,vec2(sun.y,-sun.x))/xy,sun.z*cos(lat)-dot(sun.xy,p.xy)/xy*sin(lat));
  return vec3(.78*a.r+.22*b.r,dot(gradient,light),sqrt(1.+dot(gradient,gradient)));
}
float ribbonOptics(vec3 p,float lod){
  bool southern=vortexReplay && p.z<-.13 && p.z>-.55;
  if(!southern && (p.z<.38||p.z>.57))return 0.;
  float lon=atan(p.y,p.x)-ribbonWest,lat=atan(p.z,length(p.xy));
  float u=mod(lon,2.*pi)/${lonSpan},v=(lat-${south})/${latSpan};
  if(!southern && (u>=1.||v<=.007||v>=.993))return 0.;
  vec2 cell=cellUV(southern?atan(p.y,p.x)-vortexWest:lon,lat);
  float broad=textureLod(slopes,cell,lod).r,fine=textureLod(slopes,fineUV(cell),lod+1.7).r;
  vec2 size=vec2(textureSize(featureData,0));v+=.008*(broad-.5)+.003*(fine-.5);
  float crest=southern?vortexChannel(atan(p.y,p.x),lat+.0012*(broad-.5),true):textureLod(featureData,(vec2(u,v)*(size-1.)+.5)/size,0.).r*min(1.,95.*min(u,1.-u));
  float height=(length(vec3(p.xy,p.z/polar))-iceInner)/(iceOuter-iceInner);
  float center=.16+.49*broad+.16*fine+.13*crest;
  float profile=max(0.,1.-abs(height-center)/.38)/.38;
  return 1.65*crest*profile*(.24+1.52*broad)*(.67+.66*fine);
}
float ribbonColumn(vec3 p,vec3 q,float lo,float hi,float lod,out float centre){
  vec3 stretch=vec3(1.,1.,1./polar);vec3 a=p*stretch,b=q*stretch;
  float aa=dot(b,b),ab=dot(a,b),det=ab*ab-aa*(dot(a,a)-iceOuter*iceOuter);
  centre=0.;if(det<=0.)return 0.;
  float mid=-ab/aa, outer=sqrt(det)/aa, inner=sqrt(max(0.,det-aa*(iceOuter*iceOuter-iceInner*iceInner)))/aa;
  float sum=0.,moment=0.;
  for(int side=0;side<2;side++){
    float l=max(lo,mid+(side==0?-outer:inner)),h=min(hi,mid+(side==0?-inner:outer));
    float stepT=(h-l)/6.;if(stepT<=0.)continue;
    for(int i=0;i<6;i++){float t=l+(float(i)+.5)*stepT,d=stepT*ribbonOptics(p+q*t,lod);sum+=d;moment+=d*t;}
  }
  if(sum>0.)centre=moment/sum;
  return sum*length(q)/(iceOuter-iceInner);
}`;
