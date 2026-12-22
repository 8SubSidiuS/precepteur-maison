import { mergeRegion } from './earthRegion';
import { sampleTopography, terrainRay, terrainLod, terrainLighting, type EarthTopography } from './earthTopography';
import { noise as materialNoise } from './terrainNoise';
import {airObserver,flightAirSample,viewAir} from './earthFlightAir';
import {reliefCamera,reliefIntersection,reliefSlopes,type EarthRelief} from './earthRelief';
import { AIRGLOW_TOP_KM } from '../physics/earthAirglow';
import type { EarthFlightLens } from './earthFlightLens';
import { cloudTransport, transfer } from './cloudVolume';
import {
  CLOUD_CEILING_KM,
  cloudSamples,
  CLOUD_CLOSE_STEPS,
  CLOUD_GLOBAL_STEPS,
  cloudChordKm,
} from '../physics/earthClouds';
import { aerosolPhase } from '../physics/earthAtmosphere';
import { WGS84_A_METERS, WGS84_ECCENTRICITY_SQ } from '../physics/constants';
import {
  AIR_PLANE, AIRGLOW_ROW,
  solarTexturePosition,
  ATMOSPHERE_KM,
  RADIUS_KM,
  OPTICS_ROWS,
  OPTICS_WIDTH,
  OUTER_ROWS,
  PHASE_SLICES,
  earthOpticsTable,
  waterReflectance,
} from '../physics/earthOptics';
import type { EarthMap } from './earthSurface';

const radians = Math.PI / 180;
export const EARTH_DISC_RADIUS = 0.975;
export const LIMB_EXPOSURE = 6;
export interface GlobePoint {
  latitude: number;
  longitude: number;
  distanceAu?: number;
}

export interface EarthView extends GlobePoint {
  /** Camera distance from the centre in WGS84 equatorial radii. Omitted for diagrams. */
  distanceRadii?: number;
}

export function projectOnGlobe(place: GlobePoint, view: GlobePoint) {
  const lat = place.latitude * radians;
  const tilt = view.latitude * radians;
  const lon = (place.longitude - view.longitude) * radians;
  const front = Math.cos(lat) * Math.cos(lon);
  return {
    x: Math.cos(lat) * Math.sin(lon),
    y: Math.sin(lat) * Math.cos(tilt) - front * Math.sin(tilt),
    z: Math.sin(lat) * Math.sin(tilt) + front * Math.cos(tilt),
  };
}

/** Project surface coordinates on the oblate Earth, retaining the local
 * normal for horizon visibility. The global scale is the equatorial radius. */
export function projectEarthSite(site: GlobePoint, view: GlobePoint) {
  const normal = projectOnGlobe(site, view);
  const sinLat = Math.sin(site.latitude * radians);
  const n = 1 / Math.sqrt(1 - WGS84_ECCENTRICITY_SQ * sinLat * sinLat);
  return {
    x: n * normal.x,
    y: n * (normal.y - WGS84_ECCENTRICITY_SQ * sinLat * Math.cos(view.latitude * radians)),
    z: normal.z,
  };
}

// A rectangular orthographic window in units of the equatorial radius.
export interface EarthWindow {
  flight?: EarthFlightLens;
  nightExposure?: number;
  span: number;
  centerX?: number;
  centerY: number;
  exposure?: number;
  aspect: number;
  hideGroundShadows?: boolean;
  clearSky?: boolean;
}
const stride = 11;
const clamp = (x: number) => Math.max(0, Math.min(1, x));

export function earthDiscGeometry(size: number, latitude: number, roll: number, window?: EarthWindow, distanceRadii = Infinity, relief?: {map:EarthRelief;longitude:number;hits:Float32Array}, terrainWorld?: {map:EarthTopography;longitude:number}) {
  const height = Math.round(size / (window?.aspect ?? 1));
  const radius = size / (window?.span ?? 2 / EARTH_DISC_RADIUS);
  const tilt = latitude * radians;
  const ca = Math.cos(roll * radians),
    sa = Math.sin(roll * radians);
  const ct = Math.cos(tilt),
    st = Math.sin(tilt);
  const k = WGS84_ECCENTRICITY_SQ / (1 - WGS84_ECCENTRICITY_SQ);
  const inv = 1 / distanceRadii;
  // Pixel coordinates are normalized by the apparent equatorial limb.
  const planeScale = 1 / Math.sqrt(1 - inv * inv);
  const lens = window?.flight;
  const equatorKm=WGS84_A_METERS/1000;
  const terrain = relief && lens && reliefCamera(relief.longitude,latitude,distanceRadii*equatorKm);
  const terrainSample=new Float64Array(4);
  const inside=!!lens && (distanceRadii*Math.sqrt(1+k*st*st)-1)*equatorKm < ATMOSPHERE_KM;
  const geometry = new Float32Array(size * height * stride);
  for (let row = 0; row < height; row++)
    for (let col = 0; col < size; col++) {
      const sx = (col + 0.5 - size / 2) / radius + (window?.centerX ?? 0),
        sy = (height / 2 - row - 0.5) / radius + (window?.centerY ?? 0);
      let x, y;
      if (lens) {
        const u = ((col + .5) / size - lens.cx) / lens.focal;
        const v = (lens.cy * height - row - .5) / (size * lens.focal);
        const back = lens.right[2] * u + lens.up[2] * v - lens.back[2];
        if(inside){
          const east=lens.right[0]*u+lens.up[0]*v-lens.back[0],north=lens.right[1]*u+lens.up[1]*v-lens.back[1];
          const n=Math.hypot(east,north,back),g=stride*(row*size+col);
          geometry[g]=(ct*back-st*north)/n;geometry[g+1]=east/n;geometry[g+2]=(st*back+ct*north)/n;
          geometry[g+9]=4;
        }
        if (back >= -1e-6) continue;
        const t = -distanceRadii / back;
        x = (lens.right[0] * u + lens.up[0] * v - lens.back[0]) * t;
        y = (lens.right[1] * u + lens.up[1] * v - lens.back[1]) * t;
      } else {
        x = planeScale * (ca * sx + sa * sy);
        y = planeScale * (-sa * sx + ca * sy);
      }
      // At depth z the screen ray is (x + qx*z, y + qy*z, z).
      // Intersect it with WGS84, or find its closest approach for the atmosphere.
      const qx = -x * inv, qy = -y * inv, qPole = st + qy * ct;
      const aa = 1 + qx * qx + qy * qy + k * qPole * qPole;
      const bb = x * qx + y * qy + k * y * ct * qPole;
      const disc = bb * bb - aa * (x * x + y * y + k * y * y * ct * ct - 1);
      const tangentRadius = Math.sqrt(Math.max(0, 1 - disc / aa));
      let altitude = (tangentRadius - 1) * RADIUS_KM;
      if (altitude >= (lens ? AIRGLOW_TOP_KM : ATMOSPHERE_KM)) continue;
      let z = (-bb + Math.sqrt(Math.max(0, disc))) / aa;
      let mountain = false;
      if(terrain && relief) {
        const len=Math.hypot(qx,qy,1);
        const dir=terrain.rotate(-(ct-qy*st)/len,-qx/len,-qPole/len);
        const hit=reliefIntersection(relief.map,terrain.eye,dir,disc>0?(distanceRadii-z)*len*equatorKm+.002:5000);
        if(hit){
          z=distanceRadii-hit.distance/(equatorKm*len);
          const k=5*(row*size+col);
          for(let j=0;j<3;j++)relief.hits[k+j]=terrain.eye[j]+hit.distance*dir[j];
          const slopes=reliefSlopes(relief.map,relief.hits[k],relief.hits[k+1]);
          relief.hits[k+3]=slopes[0];relief.hits[k+4]=slopes[1];
          mountain=true;
        }
      }
      let land=false;
      if(terrainWorld && !mountain && altitude<9.1){
        const qnorm=Math.sqrt(aa), tangent=-bb/aa;
        const depth=terrainRay(terrainWorld.map,disc/aa,(distanceRadii-tangent)*qnorm,t=>{
          const depth=tangent+t/qnorm, localUp=y+depth*qy, ax=depth*ct-localUp*st, ay=x+depth*qx, az=(localUp*ct+depth*st)*(1+k);
          const u=.5+terrainWorld.longitude/360+Math.atan2(ay,ax)/(2*Math.PI),v=.5-Math.atan2(az,Math.hypot(ax,ay))/Math.PI;
          sampleTopography(terrainWorld.map,u,v,0,terrainSample);
          return terrainSample[0];
        });
        if(Number.isFinite(depth)){z=tangent+depth/qnorm;land=true;}
      }
      if(lens && !mountain && !land && ((inside && disc<0) || z>=distanceRadii))continue;
      const hitEast = x + z * qx, hitUp = y + z * qy;
      const front = z * ct - hitUp * st,
        pole = hitUp * ct + z * st;
      if(mountain||land)altitude=Math.max(0,(Math.sqrt(front*front+hitEast*hitEast+(1+k)*pole*pole)-1)*RADIUS_KM);
      const normalPole = pole * (1 + k),
        length = Math.hypot(hitEast, front, normalPole);
      const nx = front / length,
        ny = hitEast / length,
        nz = normalPole / length;
      const muView = Math.max(0, (nx * (ct - qy * st) + ny * qx + nz * qPole) / Math.sqrt(1 + qx * qx + qy * qy));
      const opticalRow =
        !mountain && !land && altitude > 0
          ? OPTICS_ROWS - OUTER_ROWS + (OUTER_ROWS - 1) * Math.sqrt(Math.min(1,altitude / ATMOSPHERE_KM))
          : muView * (OPTICS_ROWS - OUTER_ROWS - 1);
      geometry.set(
        [
          front,
          hitEast,
          pole,
          nx,
          ny,
          nz,
          Math.atan2(hitEast, front) / (2 * Math.PI),
          0.5 - Math.asin(Math.max(-1, Math.min(1, nz))) / Math.PI,
          opticalRow,
          mountain ? 3 : land ? 1 : altitude > 0 ? 2 : 1,
          Math.max(0, altitude),
        ],
        stride * (row * size + col),
      );
    }
  return geometry;
}

/** Bilinear interpolation wraps longitude across the date line and clamps latitude at the poles. */
function sample(map: EarthMap, u: number, v: number, target: Float32Array) {
  const px = (u - Math.floor(u)) * map.width - 0.5;
  const py = Math.max(0, Math.min(map.height - 1, v * map.height - 0.5));
  const ix = Math.floor(px),
    iy = Math.floor(py);
  const left = (ix + map.width) % map.width,
    right = (left + 1) % map.width;
  const top = iy * map.width,
    bottom = Math.min(iy + 1, map.height - 1) * map.width;
  const fx = px - ix,
    fy = py - iy;
  for (let c = 0; c < 3; c++) {
    const a = map.data[4 * (top + left) + c] * (1 - fx) + map.data[4 * (top + right) + c] * fx;
    const b = map.data[4 * (bottom + left) + c] * (1 - fx) + map.data[4 * (bottom + right) + c] * fx;
    target[c] = a + (b - a) * fy;
  }
}

const decode = Float32Array.from({ length: 256 }, (_, i) => {
  const srgb = i / 255;
  return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
});
const encode = Uint8ClampedArray.from({ length: 4097 }, (_, i) => {
  const linear = i / 4096;
  return 255 * (linear <= 0.0031308 ? linear * 12.92 : 1.055 * linear ** (1 / 2.4) - 0.055);
});

function emissionChannel(table:Uint8Array,offset:number,fraction:number,strength:number) {
  const encoded=table[offset]+fraction*(table[offset+4]-table[offset]);
  return strength*(encoded/255)**2;
}

export function paintEarthDisc(
  frame: ImageData,
  geometry: Float32Array,
  view: EarthView,
  sun: GlobePoint,
  groundMap: EarthMap,
  material: EarthMap,
  framing?: EarthWindow,
  table = earthOpticsTable(),
  relief?:{map:EarthRelief;hits:Float32Array},
  topography?:EarthTopography,
) {
  const light = projectOnGlobe(sun, view);
  const center = 0.5 + view.longitude / 360;
  const ground = new Float32Array(3),
    materialPixel = new Float32Array(3);
  const terrainCell=new Float64Array(4),terrainProbe=new Float64Array(4);
  const plane = OPTICS_ROWS * OPTICS_WIDTH * 4;
  const inv = 1 / (view.distanceRadii ?? Infinity);
  const centralPhaseM = aerosolPhase(-light.z);
  const solarFlux = 1 / (sun.distanceAu ?? 1) ** 2,
    ct = Math.cos(view.latitude * radians),
    st = Math.sin(view.latitude * radians);
  const sx = light.z * ct - light.y * st,
    sy = light.x,
    sz = light.y * ct + light.z * st;
  const atmosphere=framing?.flight && airObserver(view.latitude,view.distanceRadii??Infinity,sun.latitude,sun.longitude-view.longitude);
  const air=atmosphere && atmosphere.height>0 && atmosphere.height<ATMOSPHERE_KM ? viewAir(atmosphere.height,atmosphere.muSun) : undefined;
  const clearRay=new Float64Array(3);
  const terrainSun=relief && reliefCamera(view.longitude,view.latitude,(view.distanceRadii??1)*WGS84_A_METERS/1000).rotate(sx,sy,sz);
  const widthKm = (framing?.span ?? 2 / EARTH_DISC_RADIUS) * RADIUS_KM;
  const samples = cloudSamples(framing?.span);
  const refinement = (samples - CLOUD_GLOBAL_STEPS) / (CLOUD_CLOSE_STEPS - CLOUD_GLOBAL_STEPS);
  const trace = cloudTransport(
    material,
    table,
    center,
    widthKm / frame.width,
    Math.round(samples),
    refinement,
  );
  const cloud = new Float64Array(4),
    far = new Float64Array(4),
    shadow = new Float64Array(4);
  const localClouds = refinement > 0.001;
  const polarScale = 1 / (1 - WGS84_ECCENTRICITY_SQ);
  // Optical-depth quadrature in the lower atmosphere. Molecular air has an
  // 8 km scale height, aerosols 1.2 km; the upper atmosphere stays illuminated.
  function airSun(px: number, py: number, pz: number, vx: number, vy: number, vz: number, h: number) {
    const b = px * vx + py * vy + polarScale * pz * vz;
    const d = cloudChordKm(b, vx * vx + vy * vy + polarScale * vz * vz, 0, h) / RADIUS_KM;
    trace(px + vx * d, py + vy * d, pz + vz * d, h, sx, sy, sz, sx, sy, sz, true, false, shadow);
    return shadow[3];
  }
  const bg = frame.data;
  for (let i = 0, g = 0; i < bg.length; i += 4, g += stride) {
    const kind = geometry[g + 9];
    if (!kind) {
      bg[i + 3] = 0;
      continue;
    }
    const px = geometry[g],
      py = geometry[g + 1],
      pz = geometry[g + 2];
    if(kind===4 && air && atmosphere){
      const up=px*Math.cos(atmosphere.normal)+pz*Math.sin(atmosphere.normal);
      flightAirSample(air,atmosphere.height,atmosphere.muSun,up,px*sx+py*sy+pz*sz,clearRay);
      for(let c=0;c<3;c++)bg[i+c]=encode[Math.round(4096*-Math.expm1(-clearRay[c]*solarFlux*(framing?.exposure??1)))];
      const alpha=Math.max(bg[i],bg[i+1],bg[i+2]);bg[i+3]=alpha;
      if(alpha)for(let c=0;c<3;c++)bg[i+c]=255*bg[i+c]/alpha;
      continue;
    }
    const muSun = geometry[g + 3] * sx + geometry[g + 4] * sy + geometry[g + 5] * sz;
    const dx = ct - inv * px, dy = -inv * py, dz = st - inv * pz;
    const normalizer = inv ? 1 / Math.hypot(dx, dy, dz) : 1;
    const vx = dx * normalizer, vy = dy * normalizer, vz = dz * normalizer;
    const muView = geometry[g + 3] * vx + geometry[g + 4] * vy + geometry[g + 5] * vz;
    const cosPhase = inv ? sx * vx + sy * vy + sz * vz : light.z;
    const phase = clamp((cosPhase + 1) / 2) * (PHASE_SLICES - 1);
    const slice = Math.min(PHASE_SLICES - 2, Math.floor(phase));
    const airPlane = plane * (AIR_PLANE + 2 * slice);
    const phaseM = inv ? aerosolPhase(-cosPhase) : centralPhaseM;
    const tx = solarTexturePosition(muSun) * (OPTICS_WIDTH - 1),
      ty = geometry[g + 8];
    const col = Math.min(OPTICS_WIDTH - 2, Math.floor(tx)),
      row = Math.min(OPTICS_ROWS - 2, Math.floor(ty));
    const fx = tx - col,
      fy = ty - row,
      offset = 4 * (row * OPTICS_WIDTH + col);
    const surface = kind !== 2,
      from = geometry[g + 10];
    // Interleave samples across neighbouring sight rays. A regular height grid
    // projects false contour lines onto oblique slopes as the Sun goes down.
    const glow=(framing?.nightExposure??0)*clamp((-muSun-.06)/.20);
    const glowX=clamp(surface?muView:from/AIRGLOW_TOP_KM)*(OPTICS_WIDTH-1);
    const gx=Math.min(OPTICS_WIDTH-2,Math.floor(glowX)),gf=glowX-gx,gi=4*((AIRGLOW_ROW+(surface?0:1))*OPTICS_WIDTH+gx);
    if(from>=ATMOSPHERE_KM){
      if(!glow){bg[i+3]=0;continue;}
      for(let c=0;c<3;c++)bg[i+c]=encode[Math.round(4096*-Math.expm1(-emissionChannel(table,gi+c,gf,glow)*(framing?.exposure??1)))];
      const alpha=Math.max(bg[i],bg[i+1],bg[i+2]);bg[i+3]=alpha;
      if(alpha)for(let c=0;c<3;c++)bg[i+c]=255*bg[i+c]/alpha;
      continue;
    }
    const pixel = i / 4,
      noise =
        52.9829189 *
        ((0.06711056 * (pixel % frame.width) + 0.00583715 * Math.floor(pixel / frame.width)) % 1);
    const sampleFraction = 0.5 + refinement * 0.76 * ((noise % 1) - 0.5);
    if(framing?.clearSky){cloud.fill(0);cloud[3]=1;}
    else trace(px, py, pz, from, vx, vy, vz, sx, sy, sz, false, false, cloud, sampleFraction);
    if (!framing?.clearSky && !surface && from < CLOUD_CEILING_KM) {
      trace(px, py, pz, from, -vx, -vy, -vz, sx, sy, sz, false, true, far);
      for (let c = 0; c < 3; c++) cloud[c] += cloud[3] * far[c];
      cloud[3] *= far[3];
    }
    let slopeLight=1, terrainBlend=0, snow=0, forest=0, rockGain=1, skyFraction=1, airKm=0, dustKm=0;
    if(kind===3 && atmosphere){
      const length=Math.hypot(ct*(view.distanceRadii??1)-px,-py,st*(view.distanceRadii??1)-pz)*WGS84_A_METERS/1000;
      const dh=Math.max(.001,atmosphere.height-from);
      airKm=length*Math.exp(-from/8)*(-Math.expm1(-dh/8))*8/dh;
      dustKm=length*Math.exp(-from/1.2)*(-Math.expm1(-dh/1.2))*1.2/dh;
    }
    if(kind===3 && relief && terrainSun){
      const j=pixel*5, data=relief.hits, slopeX=data[j+3],slopeY=data[j+4], slope=Math.hypot(slopeX,slopeY);
      const incidence=(terrainSun[2]-slopeX*terrainSun[0]-slopeY*terrainSun[1])/Math.hypot(1,slope);
      if(muSun>0){
        slopeLight=Math.max(0,incidence)/Math.max(.012,muSun);
        if(slopeLight>0 && terrainSun[2]<.91 && reliefIntersection(relief.map,[data[j],data[j+1],data[j+2]+.012],terrainSun,270)) slopeLight=0;
      }
      terrainBlend=.88*clamp((115.2-Math.max(Math.abs(data[j]),Math.abs(data[j+1])))/6);
      // Snow persists on shaded slopes. Both scales of the material field
      // stay attached to the terrain as the observer moves.
      const grain=.52*materialNoise(2.1*data[j],1.7*data[j+1],0)+.48*materialNoise(14*data[j]+1.7*data[j+1],8*data[j+1],0)-.5;
      const snowline=5.05+.24*slopeY-.55*grain;
      snow=clamp((from-snowline)/.75)*clamp((.94-slope+.42*grain)/.41);
      rockGain=.85+.7*grain;
      skyFraction=.55+.45/Math.hypot(1,slope);
      forest=clamp((4.1-from)/1.3);
    }
    let glint = 0,
      night = 0,
      sunlight = 1;
    let clearAir = 1,
      clearHaze = 1;
    if (surface) {
      sample(groundMap, center + geometry[g + 6], geometry[g + 7], ground);
      sample(material, center + geometry[g + 6], geometry[g + 7], materialPixel);
      if(topography && kind!==3){
        const nx=geometry[g+3],ny=geometry[g+4],nz=geometry[g+5],cosLat=Math.hypot(nx,ny);
        const eastSun=cosLat>1e-6?(sy*nx-sx*ny)/cosLat:0;
        const northSun=cosLat>1e-6?sz*cosLat-nz*(sx*nx+sy*ny)/cosLat:0;
        const adjacent=g+(pixel%frame.width===frame.width-1?-stride:stride);
        const footprint=geometry[adjacent+9]===1?Math.hypot(px-geometry[adjacent],py-geometry[adjacent+1],pz-geometry[adjacent+2])*WGS84_A_METERS:widthKm*1000/frame.width;
        const level=terrainLod(topography,footprint);
        const region=topography.region;
        if(region)mergeRegion(region,((center+geometry[g+6])%1+1)%1,geometry[g+7],topography.width,level,undefined,ground,
          Math.max(0,Math.floor(Math.log2(Math.max(1,footprint*region.size/(region.du*2*Math.PI*WGS84_A_METERS))))));
        slopeLight=terrainLighting(topography,center+geometry[g+6],geometry[g+7],level,nz,cosLat,eastSun,northSun,muSun,terrainCell,terrainProbe);
        // Bright snow and sea ice suppress the liquid-water specular response.
        materialPixel[2]=255*terrainCell[1]*(1-clamp((Math.min(ground[0],ground[1],ground[2])-105)/75));
      }
      if (muSun > 0 && cloud[3] > 0.002 && !framing?.hideGroundShadows && !framing?.clearSky) {
        trace(px, py, pz, from, sx, sy, sz, sx, sy, sz, true, false, shadow);
        sunlight = shadow[3];
        if (localClouds && kind!==3) {
          const low = 1 - airSun(px, py, pz, vx, vy, vz, 0.8),
            middle = 1 - airSun(px, py, pz, vx, vy, vz, 3),
            high = 1 - airSun(px, py, pz, vx, vy, vz, 7);
          const visible = refinement * cloud[3] * clamp(muSun / 0.055);
          clearAir -= visible * (0.08 * (1 - sunlight) + 0.12 * low + 0.18 * middle + 0.17 * high);
          clearHaze -= visible * (0.16 * (1 - sunlight) + 0.47 * low + 0.19 * middle + 0.04 * high);
        }
      }
      const dusk = clamp(-muSun / 0.12);
      night = decode[Math.round(materialPixel[0])] * dusk * dusk * (3 - 2 * dusk) * cloud[3];
      if (materialPixel[2] > 5 && muSun > 0.002)
        glint = ((materialPixel[2] / 255) * waterReflectance(muSun, muView, cosPhase)) / muSun;
    }
    for (let c = 0; c < 3; c++) {
      const start = offset + airPlane;
      const air0 =
        clearAir * transfer(table, start, fx, fy, c) +
        clearHaze * transfer(table, start + plane, fx, fy, c) * phaseM;
      const air1 =
        clearAir * transfer(table, start + 2 * plane, fx, fy, c) +
        clearHaze * transfer(table, start + 3 * plane, fx, fy, c) * phaseM;
      let radiance = air0 + (phase - slice) * (air1 - air0) + cloud[c];
      if (surface) {
        const direct = transfer(table, offset, fx, fy, c),
          sky = transfer(table, offset + 2 * plane, fx, fy, c);
        let albedo = decode[Math.round(ground[c])];
        if(terrainBlend){
          const rock=c===0?.19:c===1?.16:.135, green=c===0?.055:c===1?.093:.043, ice=c===0?.78:c===1?.84:.89;
          const land=rock*rockGain+forest*(green-rock*rockGain);
          albedo+=terrainBlend*(land+snow*(ice-land)-albedo);
        }
        const tint=c===0?1.02:c===1?1.1:1.24;
        if(kind===3 && atmosphere && terrainBlend>0){
          const rho=c===0?.005802:c===1?.013558:.0331, tau=airKm*rho+dustKm*.00444, trans=Math.exp(-tau);
          const heightRow=clamp(from/CLOUD_CEILING_KM)*(OPTICS_ROWS-1), iy=Math.min(OPTICS_ROWS-2,Math.floor(heightRow));
          const heightOffset=4*(iy*OPTICS_WIDTH+col);
          const sunBeam=transfer(table,heightOffset+plane,fx,heightRow-iy,c);
          const diffuse=transfer(table,heightOffset+4*plane,fx,heightRow-iy,c);
          const source=sunBeam*(3/16)*(1+cosPhase*cosPhase)+diffuse;
          const terrainRadiance=cloud[c]+cloud[3]*(trans*albedo*tint*(diffuse*skyFraction+sunBeam*Math.max(0,muSun)*slopeLight*sunlight)+(1-trans)*source);
          const globeRadiance=radiance+(albedo*sky+(albedo*slopeLight+glint)*direct*sunlight)*cloud[3]*tint;
          radiance=globeRadiance+Math.min(1,terrainBlend/.88)*(terrainRadiance-globeRadiance);
        }else{
          radiance+=(albedo*sky+(albedo*slopeLight+glint)*direct*sunlight)*cloud[3]*tint;
        }
      }
      radiance = radiance*solarFlux+(glow?emissionChannel(table,gi+c,gf,glow):0);
      if (night)
        radiance +=
          night * (c === 0 ? 0.9 : c === 1 ? 0.57 : 0.28) * transfer(table, offset + 3 * plane, fx, fy, c);
      const exposed = framing
        ? -Math.expm1(-radiance * (framing.exposure ?? LIMB_EXPOSURE))
        : clamp(radiance * 1.2);
      bg[i + c] = encode[Math.round(exposed * 4096)];
    }
    bg[i + 3] = surface ? 255 : Math.max(255 * (1 - cloud[3]), bg[i], bg[i + 1], bg[i + 2]);
    if (!surface && bg[i + 3])
      for (let c = 0; c < 3; c++) bg[i + c] = Math.round((bg[i + c] * 255) / bg[i + 3]);
  }
}
