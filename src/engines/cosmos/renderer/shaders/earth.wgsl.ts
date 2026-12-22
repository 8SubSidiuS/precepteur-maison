import { earthTopographyWgsl } from './earthTopography.wgsl';
import { AIRGLOW_TOP_KM } from '../../physics/earthAirglow';
import { EARTH_CLOUD_WGSL } from './clouds.wgsl';
import { CLOUD_CEILING_KM } from '../../physics/earthClouds';
/**
 * WGSL Shader Module: Satellite Earth & Analytical Solar Eclipse Shadow (`earth.wgsl.ts`)
 *
 * Renders Earth in the orbital 3D view on the exact WGS84 oblate ellipsoid (`axisRatios = [1, 1, 1 - f]`)
 * with:
 *  - Georeferenced NASA Blue Marble surface and clouds, Black Marble night lights
 *  - Ocean Fresnel specular glint & diffuse marine shading
 *  - Smooth day/night terminator with warm sunset scattering & subtle night-side city lights
 *  - Rayleigh, aerosol and ozone transport through the curved atmospheric limb
 *  - **EXACT analytical per-fragment solar eclipse shadow (umbra + penumbra)** computed strictly
 *    from the physical Sun & Moon positions and physical radii in ITRS units of physical Earth
 *    equatorial radius (`1.0 = WGS84_A`), completely independent of any orbital `bodyMagnification`!
 *    On 12 August 2026 18:29 UTC, the dark umbral core lands directly on León/Spain while the
 *    penumbral ring (~92.1% at Paris) sweeps visibly across Europe.
 *
 * Uniform layout (`EarthUniforms`, 224 bytes = 56 floats, 16-byte aligned):
 *   offset   0.. 63: modelViewProj         (mat4x4<f32>) — Reverse-Z RTE clip matrix
 *   offset  64..127: modelView             (mat4x4<f32>) — Model-view matrix (columns carry WGS84 ellipsoid axes)
 *   offset 128..143: axisRatiosAndPreExp   (vec4<f32>)   — xyz = [1, 1, 1 - f], w = preExposure
 *   offset 144..159: camPosObjAndTime      (vec4<f32>)   — xyz = camera pos in Earth ITRS equatorial-radius units, w = wrappedTimeSec
 *   offset 160..175: sunPosItrsAndRadius   (vec4<f32>)   — xyz = physical Sun pos relative to Earth in ITRS (R_eq units), w = R_sun / R_eq
 *   offset 176..191: moonPosItrsAndRadius  (vec4<f32>)   — xyz = physical Moon pos relative to Earth in ITRS (R_eq units), w = R_moon / R_eq
 *   offset 192..207: eclipseFlags          (vec4<f32>)   — x = enableSolarEclipseShadow (0/1), y = solarIrradiance, z = portrait projection (+1 orthographic, -1 perspective, 0 orbital scene), w = nightLightsStrength
 *   offset 208..223: atmosphereParams      (vec4<f32>)   — x = photographic response for the magnified limb portrait
 */

import { AIR_PLANE, AIRGLOW_ROW, RADIUS_KM, ATMOSPHERE_KM, OPTICS_WIDTH, OPTICS_HEIGHT, OPTICS_ROWS, OUTER_ROWS, PHASE_SLICES } from '../../physics/earthOptics';
import {
  EARTH_MEAN_RADIUS_M,
  SPEED_OF_LIGHT_M_PER_S,
  WGS84_A_METERS,
} from '../../physics/constants';
import {
  applyStellarAberration,
  geodeticToItrsM,
  normalize3,
  norm3,
  scale3,
  sub3,
} from '../../physics/ephemeris';
import type { CosmosMode, ObserverSite, Quat, Vec3, WorldSnapshot } from '../../types';
import { conjugateQuat, rotateVec3ByQuat } from '../camera';

export const EARTH_UNIFORM_FLOATS = 56;
export const EARTH_UNIFORM_BYTES = EARTH_UNIFORM_FLOATS * 4;

import {earthReliefWgsl} from './earthRelief.wgsl';
export function earthShader(relief:boolean,flightAir=false) { return /* wgsl */ `
struct EarthUniforms {
  modelViewProj: mat4x4<f32>,
  modelView: mat4x4<f32>,
  axisRatiosAndPreExp: vec4<f32>,
  camPosObjAndTime: vec4<f32>,
  sunPosItrsAndRadius: vec4<f32>,
  moonPosItrsAndRadius: vec4<f32>,
  eclipseFlags: vec4<f32>,
  atmosphereParams: vec4<f32>,
  ${flightAir?'regionalBox:vec4<f32>,':''}
};

@group(0) @binding(0) var<uniform> uEarth: EarthUniforms;
@group(0) @binding(1) var surfaceSampler: sampler;
@group(0) @binding(2) var dayMap: texture_2d<f32>;
@group(0) @binding(3) var materialMap: texture_2d<f32>;
@group(0) @binding(4) var opticalMap: texture_2d<f32>;
@group(0) @binding(5) var cloudTile: texture_2d<f32>;
${flightAir?'@group(0) @binding(7) var airFromObserver: texture_2d<f32>;':''}

struct VsIn {
  @location(0) position: vec3<f32>,
  @location(1) normal: vec3<f32>,
  @location(2) uv: vec2<f32>,
  @location(3) tangent: vec4<f32>,
};

struct VsOut {
  @builtin(position) clipPos: vec4<f32>,
  @location(0) objPos: vec3<f32>,
  @location(1) objNormal: vec3<f32>,
};

const PI: f32 = 3.141592653589793;
${earthTopographyWgsl(flightAir)}

@vertex
fn vs_main(in: VsIn) -> VsOut {
  var out: VsOut;
  // Circumscribe the analytical ellipsoid at the lowest orbital mesh subdivision.
  out.objPos = 1.003 * in.position;
  out.clipPos = uEarth.modelViewProj * vec4<f32>(out.objPos, 1.0);
  out.objNormal = normalize(in.normal);
  return out;
}

// The transfer texture is integrated by the physics engine in linear radiance.
fn transfer(mu: f32, row: f32, plane: f32) -> vec3<f32> {
  let pixel = vec2<f32>((sign(mu) * sqrt(min(abs(mu), 1.0)) + 1.0) * 0.5 * ${OPTICS_WIDTH - 1}.0, row + plane * ${OPTICS_ROWS}.0);
  let encoded = textureSampleLevel(opticalMap, surfaceSampler, (pixel + 0.5) / vec2<f32>(${OPTICS_WIDTH}.0,${OPTICS_HEIGHT}.0), 0.0).rgb;
  return encoded * encoded;
}

fn airRadiance(mu: f32, row: f32, phaseCos: f32, clear: vec2<f32>) -> vec3<f32> {
  let phase = clamp(0.5 + 0.5 * phaseCos, 0.0, 1.0) * ${PHASE_SLICES - 1}.0;
  let slice = min(floor(phase), ${PHASE_SLICES - 2}.0);
  let p = ${AIR_PLANE}.0 + 2.0*slice;
  let air = mix(transfer(mu,row,p), transfer(mu,row,p+2.0), phase-slice);
  let aerosol = mix(transfer(mu,row,p+1.0), transfer(mu,row,p+3.0), phase-slice);
  // Incoming photons travel away from the Sun. Forward scattering peaks on a crescent.
  return air*clear.x + aerosol*clear.y*.09/pow(1.64+1.6*phaseCos,1.5);
}

fn atlasUv(n: vec3<f32>) -> vec2<f32> {
  return vec2<f32>(0.5 + atan2(n.y,n.x)/(2.0*PI), 0.5 - asin(clamp(n.z,-1.0,1.0))/PI);
}

${relief?earthReliefWgsl:''}
${EARTH_CLOUD_WGSL}
fn clearWater(mu: f32, eye: f32, phase: f32) -> f32 {
  if (mu <= 0.002 || eye <= 0.0 || phase < -0.999999) { return 0.0; }
  let vh = sqrt((1.0+phase)*0.5);
  let nh = clamp((mu+eye)/(2.0*vh),0.0,1.0);
  let a2 = 0.0256;
  let f0 = 0.0203732;
  let f = f0 + (1.0-f0)*pow(1.0-vh,5.0);
  let d = a2 / pow(1.0 + nh*nh*(a2-1.0),2.0);
  let gv = 2.0*eye / (eye + sqrt(a2+(1.0-a2)*eye*eye));
  let gl = 2.0*mu / (mu + sqrt(a2+(1.0-a2)*mu*mu));
  return d*f*gv*gl / (4.0*eye*mu);
}

fn nightEmission(x:f32,exterior:bool,mu:f32)->vec3<f32> {
  let intensity=max(0.0,uEarth.atmosphereParams.x-2.0)*clamp((-mu-.06)/.20,0.0,1.0);
  if(intensity<=0.0){return vec3<f32>(0.0);}
  let uv=(vec2<f32>(clamp(x,0.0,1.0)*${OPTICS_WIDTH-1}.0,${AIRGLOW_ROW}.0+select(0.0,1.0,exterior))+.5)/vec2<f32>(${OPTICS_WIDTH}.0,${OPTICS_HEIGHT}.0);
  let encoded=textureSampleLevel(opticalMap,surfaceSampler,uv,0.0).rgb;
  return intensity*encoded*encoded;
}

@vertex
fn vs_atmosphere(in: VsIn) -> VsOut {
  var out: VsOut;
  out.objPos = in.position * select(${1 + ATMOSPHERE_KM / RADIUS_KM},${1+AIRGLOW_TOP_KM/RADIUS_KM},uEarth.atmosphereParams.x>=2.0);
  out.objNormal = in.normal;
  out.clipPos = uEarth.modelViewProj * vec4<f32>(out.objPos, 1.0);
  return out;
}

@fragment
fn fs_atmosphere(in: VsOut) -> @location(0) vec4<f32> {
  let axes = uEarth.axisRatiosAndPreExp.xyz;
  let eye = uEarth.camPosObjAndTime.xyz / axes;
  let parallel = uEarth.eclipseFlags.z > 0.5;
  let ray = select(normalize(in.objPos-eye), -normalize(eye), parallel);
${flightAir?`
  let eyeHeight=(length(eye)-1.)*${WGS84_A_METERS/1000};
  if(uEarth.atmosphereParams.x>=2. && eyeHeight>0. && eyeHeight<80.){
    let normal=normalize(eye/axes);
    let outward=normalize(ray*axes);
    let sun=normalize(uEarth.sunPosItrsAndRadius.xyz-uEarth.camPosObjAndTime.xyz);
    let up=dot(outward,normal);let mu=dot(sun,normal);
    let az=(dot(outward,sun)-up*mu)/sqrt(max(1.e-8,(1.-up*up)*(1.-mu*mu)));
    let dip=-sqrt(eyeHeight*(2.*${RADIUS_KM}.+eyeHeight))/(${RADIUS_KM}.+eyeHeight);
    let coord=clamp(vec2(.5+.5*az,sqrt(max(0.,(up-dip)/(1.-dip)))),vec2(0.),vec2(1.));
    let dims=vec2<f32>(textureDimensions(airFromObserver));
    let encoded=textureSampleLevel(airFromObserver,surfaceSampler,(.5+coord*(dims-1.))/dims,0.).rgb;
    let rgb=1.-exp(-4.*encoded*encoded*uEarth.eclipseFlags.y*uEarth.axisRatiosAndPreExp.w);
    let m=max(rgb.r,max(rgb.g,rgb.b));
    let alpha=select(12.92*m,1.055*pow(m,1./2.4)-.055,m>.0031308);
    return vec4(rgb,clamp(alpha,0.,1.));
  }`:''}
  if(!parallel && dot(eye,ray)>=0.){discard;}
  let tangent = in.objPos - ray*dot(in.objPos,ray);
  let altitude = (length(tangent)-1.0)*${RADIUS_KM};
  // Overlap the opaque pass by one coarse mesh chord at the silhouette. It
  // overwrites this inner fringe, including fragments on shared triangle edges.
  if (altitude < -12.0 || altitude > select(${ATMOSPHERE_KM}.0,${AIRGLOW_TOP_KM}.0,uEarth.atmosphereParams.x>=2.0)) { discard; }
  let sun = normalize(uEarth.sunPosItrsAndRadius.xyz - tangent*axes);
  let normal = normalize(tangent/axes);
  let row = ${OPTICS_ROWS-OUTER_ROWS}.0 + ${OUTER_ROWS-1}.0*sqrt(max(0.0,altitude)/${ATMOSPHERE_KM}.0);
  let viewDir=-normalize(ray*axes);
  var radiance=vec3<f32>(0.0);
  if(altitude<${ATMOSPHERE_KM}.0){radiance=airRadiance(dot(normal,sun),row,dot(viewDir,sun),vec2<f32>(1.0));}
  let foot=select(${RADIUS_KM}*max(length(dpdx(in.objPos)),length(dpdy(in.objPos))),uEarth.atmosphereParams.y,parallel);
  var opacity=0.0;
  if(altitude>=0.0 && altitude<${CLOUD_CEILING_KM}.0){
    let front=cloudTrace(tangent*axes,altitude,viewDir,sun,foot,false,false,.5);
    let far=cloudTrace(tangent*axes,altitude,-viewDir,sun,foot,false,true,.5);
    radiance+=front.rgb+front.a*far.rgb;
    opacity=1.0-front.a*far.a;
  }
  let glow=nightEmission(altitude/${AIRGLOW_TOP_KM}.0,true,dot(normal,sun));
  let hdr = (radiance * uEarth.eclipseFlags.y + glow) * uEarth.axisRatiosAndPreExp.w;
  let rgb = select(hdr, 1.0-exp(-hdr), uEarth.eclipseFlags.z!=0.0 && uEarth.atmosphereParams.x>0.5);
  let m = max(max(rgb.r,rgb.g),rgb.b);
  let alpha = select(12.92*m, 1.055*pow(m,1.0/2.4)-.055, m>.0031308);
  return vec4<f32>(rgb,select(opacity,max(opacity,clamp(alpha,0.0,1.0)),uEarth.eclipseFlags.z != 0.0));
}

/**
 * Exact Layer 1 analytical disc-overlap obscuration f = A_cap / (PI * a^2) in [0, 1].
 * Returns vec2(obscuration, isUmbraFlag).
 */
fn evaluateSolarEclipseAtPoint(
  receiverPos: vec3<f32>,
  sunPos: vec3<f32>,
  sunRadius: f32,
  moonPos: vec3<f32>,
  moonRadius: f32
) -> vec2<f32> {
  let toSun = sunPos - receiverPos;
  let toMoon = moonPos - receiverPos;
  let dSun = length(toSun);
  let dMoon = length(toMoon);

  // Occultor must be strictly in front of source and receiver outside both spheres
  if (dMoon >= dSun || dSun <= sunRadius || dMoon <= moonRadius) {
    return vec2<f32>(0.0, 0.0);
  }

  let sHat = toSun / dSun;
  let oHat = toMoon / dMoon;
  let cosSep = clamp(dot(sHat, oHat), -1.0, 1.0);
  if (cosSep <= 0.0) {
    return vec2<f32>(0.0, 0.0);
  }

  let a = asin(clamp(sunRadius / dSun, 0.0, 1.0));
  let b = asin(clamp(moonRadius / dMoon, 0.0, 1.0));
  let sep = atan2(length(cross(sHat, oHat)), cosSep);

  if (sep >= a + b) {
    return vec2<f32>(0.0, 0.0);
  }
  if (sep <= abs(a - b)) {
    let minR = min(a, b);
    let f = clamp((minR * minR) / max(a * a, 1e-12), 0.0, 1.0);
    let isUmbra = select(0.0, 1.0, b >= a);
    return vec2<f32>(f, isUmbra);
  }

  let x = (sep * sep + a * a - b * b) / (2.0 * sep);
  let y = sep - x;
  let termA = a * a * acos(clamp(x / a, -1.0, 1.0));
  let termB = b * b * acos(clamp(y / b, -1.0, 1.0));
  let termC = sep * sqrt(max(0.0, a * a - x * x));
  let areaCap = max(0.0, termA + termB - termC);
  let f = clamp(areaCap / max(PI * a * a, 1e-12), 0.0, 1.0);
  return vec2<f32>(f, 0.0);
}

struct EarthFragment {
  @location(0) color: vec4<f32>,
  @builtin(frag_depth) depth: f32,
};

fn shadeSurface(in: VsOut) -> EarthFragment {
  // Exact WGS84 ellipsoid surface point & outward normal in Earth ITRS body-fixed units
  let axes = uEarth.axisRatiosAndPreExp.xyz;
  // Solve the sight ray on the true surface. The atmosphere uses the same tangent,
  // so tessellation cannot leave holes between the ground and the thin blue limb.
  let eye = uEarth.camPosObjAndTime.xyz / axes;
  let ray = select(normalize(in.objPos-eye), -normalize(eye), uEarth.eclipseFlags.z > 0.5);
  let tangent = in.objPos - ray*dot(in.objPos,ray);
  let chordSq = 1.0 - dot(tangent,tangent);
  let globeHit = chordSq >= 0. && (uEarth.eclipseFlags.z > .5 || dot(eye,ray) < 0.);
  var groundFound=globeHit;
  var hit = tangent - ray*sqrt(max(0.0,chordSq));
  var groundHeight=0.;
  ${relief?`
  let regionEye=regionVector(uEarth.camPosObjAndTime.xyz*${WGS84_A_METERS/1000}-siteOrigin);
  let regionDir=regionVector(normalize(ray*axes));
  let maxDist=select(5000.,length((eye-hit)*axes)*${WGS84_A_METERS/1000}+.002,globeHit);
  var terrain=regionRay(regionEye,regionDir,maxDist);
  let mountain=terrain.x>=0.;
  let regionPoint=regionEye+terrain.x*regionDir;
  if(mountain){
    terrain=vec3(terrain.x,regionSlopes(regionPoint.xy));
    hit=eye+normalize(ray*axes)/axes*(terrain.x/${WGS84_A_METERS/1000});
    groundHeight=max(0.,(length(hit)-1.)*${RADIUS_KM});
  }
  `:''}
  if(textureDimensions(terrestrialHeight,0).x>1u ${relief?'&& !mountain':''}){
    let eyeT=select(dot(eye-tangent,-ray),1.e9,uEarth.eclipseFlags.z>.5);
    let solve=worldRay(chordSq,tangent,-ray,axes,eyeT);
    groundFound=solve.y>.5;
    if(groundFound){hit=tangent-ray*solve.x;groundHeight=max(0.,(length(hit)-1.)*${RADIUS_KM});}
  }
  if(!groundFound ${relief?'&& !mountain':''}){discard;}
  let pPhys = axes*hit;
  let n = normalize(hit/axes);
  let viewDir = -normalize(ray*axes);
  let preExp = uEarth.axisRatiosAndPreExp.w;

  let toSun = uEarth.sunPosItrsAndRadius.xyz - pPhys;
  let sunDir = normalize(toSun);
  let ndotlRaw = dot(n, sunDir);
  let ndotv = clamp(dot(n, viewDir), 0.0, 1.0);

  // Analytical solar eclipse shadow (umbra + penumbra) using strictly physical Sun & Moon radii
  var eclipseObscuration = 0.0;
  if (uEarth.eclipseFlags.x > 0.5 && ndotlRaw > -0.05) {
    let ecl = evaluateSolarEclipseAtPoint(
      pPhys,
      uEarth.sunPosItrsAndRadius.xyz,
      uEarth.sunPosItrsAndRadius.w,
      uEarth.moonPosItrsAndRadius.xyz,
      uEarth.moonPosItrsAndRadius.w
    );
    eclipseObscuration = ecl.x;
  }
  let transmission = clamp(1.0 - eclipseObscuration, 0.0, 1.0);
  let solarIrradiance = max(uEarth.eclipseFlags.y, 0.0);
  let nightLightsStrength = clamp(uEarth.eclipseFlags.w, 0.0, 1.0);
  let uv = atlasUv(n);
  let dx = dpdx(uv);
  let dy = dpdy(uv);
  let gx = vec2<f32>(dx.x-round(dx.x),dx.y);
  let gy = vec2<f32>(dy.x-round(dy.x),dy.y);
  var ground = textureSampleGrad(dayMap,surfaceSampler,uv,gx,gy).rgb;
  let material = textureSampleGrad(materialMap,surfaceSampler,uv,gx,gy).rgb;

  let foot=select(${RADIUS_KM}*max(length(dpdx(pPhys)),length(dpdy(pPhys))),uEarth.atmosphereParams.y,uEarth.eclipseFlags.z>.5);
  let noise=fract(52.9829189*fract(dot(floor(in.clipPos.xy),vec2<f32>(.06711056,.00583715))));
  let fraction=mix(.5,.12+.76*noise,cloudRefinement());
  let cloud=cloudTrace(pPhys,groundHeight,viewDir,sunDir,foot,false,false,fraction);
  var sunlight=1.0;
  var clear=vec2<f32>(1.0);
  if(ndotlRaw>0.0 && cloud.a>.002 && uEarth.atmosphereParams.w<.5){
    sunlight=cloudTrace(pPhys,groundHeight,sunDir,sunDir,foot,true,false,.5).a;
    if(uEarth.atmosphereParams.z>4.5 ${relief?'&& !mountain':''}){
      let d=viewDir/axes;
      let b=dot(pPhys/axes,d); let a=dot(d,d);
      let p0=pPhys+viewDir*(cloudChord(b,a,0.0,.8)/${RADIUS_KM});
      let p3=pPhys+viewDir*(cloudChord(b,a,0.0,3.0)/${RADIUS_KM});
      let p7=pPhys+viewDir*(cloudChord(b,a,0.0,7.0)/${RADIUS_KM});
      let low=1.0-cloudTrace(p0,.8,sunDir,sunDir,foot,true,false,.5).a;
      let middle=1.0-cloudTrace(p3,3.0,sunDir,sunDir,foot,true,false,.5).a;
      let high=1.0-cloudTrace(p7,7.0,sunDir,sunDir,foot,true,false,.5).a;
      let visible=cloudRefinement()*cloud.a*clamp(ndotlRaw/.055,0.0,1.0);
      clear-=visible*(vec2<f32>(.08,.16)*(1.0-sunlight)+vec2<f32>(.12,.47)*low
                     +vec2<f32>(.18,.19)*middle+vec2<f32>(.17,.04)*high);
    }
  }
  let row=ndotv*${OPTICS_ROWS-OUTER_ROWS-1}.0;
  let phase=dot(sunDir,viewDir);
  let groundLight=transfer(ndotlRaw,row,0.0);
  let skylight=transfer(ndotlRaw,row,2.0);
  let air=airRadiance(ndotlRaw,row,phase,clear);
  var wet=material.b;
  var slopeLight=1.;
  let terrainWidth=textureDimensions(terrestrialHeight,0).x;
  let metres=max(length(dpdx(pPhys)),length(dpdy(pPhys)))*${WGS84_A_METERS}.;
  if(terrainWidth>1u ${relief?'&& !mountain':''}){
    let lod=clamp(i32(floor(log2(max(1.,metres*f32(terrainWidth)/(2.*PI*${WGS84_A_METERS}.))))),0,i32(textureNumLevels(terrestrialHeight))-1);
    ${flightAir?'ground=surveyedAlbedo(uv,metres,ground);':''}
    let cell=heightCell(uv,lod);
    slopeLight=terrestrialLight(uv,n,sunDir,ndotlRaw,lod,cell);
    let dark=min(ground.r,min(ground.g,ground.b));
    let srgb=select(12.92*dark,1.055*pow(dark,1./2.4)-.055,dark>.0031308);
    wet=cell.y*(1.-clamp((255.*srgb-105.)/75.,0.,1.));
  }
  let water=wet*clearWater(ndotlRaw,ndotv,phase);
  var skyFraction=1.;
  ${relief?`
  if(mountain){
    let sun=regionVector(sunDir);
    let incidence=dot(normalize(vec3(-terrain.yz,1.)),sun);
    if(ndotlRaw>0.){
      slopeLight=max(0.,incidence)/max(.012,ndotlRaw);
      if(slopeLight>0. && sun.z<.91 && regionRay(regionPoint+vec3(0.,0.,.012),sun,270.).x>=0.){slopeLight=0.;}
    }
    let blend=.88*clamp((115.2-max(abs(regionPoint.x),abs(regionPoint.y)))/6.,0.,1.);
    let grain=.52*mineralNoise(regionPoint.xy*vec2(2.1,1.7))+.48*mineralNoise(vec2(14.*regionPoint.x+1.7*regionPoint.y,8.*regionPoint.y))-.5;
    let snowline=5.05+.24*terrain.z-.55*grain;
    let snow=clamp((groundHeight-snowline)/.75,0.,1.)*clamp((.94-length(terrain.yz)+.42*grain)/.41,0.,1.);
    skyFraction=.55+.45/length(vec3(1.,terrain.yz));
    let forest=clamp((4.1-groundHeight)/1.3,0.,1.);
    let land=mix(vec3(.19,.16,.135)*(.85+.7*grain),vec3(.055,.093,.043),forest);
    ground=mix(ground,mix(land,vec3(.78,.84,.89),snow),blend);
  }`:''}
  let reflected=(ground*skylight+(ground*slopeLight+water)*groundLight*sunlight)*cloud.a;
  let emission = select(material.r/12.92, pow((material.r+.055)/1.055,2.4), material.r>.04045);
  let night = emission*smoothstep(0.0,.12,-ndotlRaw)*cloud.a;
  let city = vec3<f32>(.9,.57,.28)*night*nightLightsStrength*transfer(ndotlRaw,row,3.0);
  var surfaceRadiance=reflected*vec3<f32>(1.02,1.10,1.24)+cloud.rgb+air;
  ${relief?`
  if(mountain){
    let dh=max(.001,(length(eye)-1.)*${WGS84_A_METERS/1000}-groundHeight);
    let path=terrain.x*exp(-groundHeight/vec2(8.,1.2))*(1.-exp(-dh/vec2(8.,1.2)))*vec2(8.,1.2)/dh;
    let trans=exp(-path.x*vec3(.005802,.013558,.0331)-path.y*.00444);
    let hr=clamp(groundHeight/${CLOUD_CEILING_KM}.,0.,1.)*${OPTICS_ROWS-1}.;
    let beam=transfer(ndotlRaw,hr,1.);let diffuse=transfer(ndotlRaw,hr,4.);
    let inscatter=(1.-trans)*(beam*(3./16.)*(1.+phase*phase)+diffuse);
    let surface=trans*ground*vec3(1.02,1.1,1.24)*(diffuse*skyFraction+beam*max(0.,ndotlRaw)*slopeLight*sunlight);
    let edge=clamp((115.2-max(abs(regionPoint.x),abs(regionPoint.y)))/6.,0.,1.);
    surfaceRadiance=mix(surfaceRadiance,cloud.rgb+cloud.a*(surface+inscatter),edge);
  }`:''}
  let radiance = surfaceRadiance*transmission*solarIrradiance + city + nightEmission(ndotv,false,ndotlRaw);
  let hdrOut = clamp(radiance * preExp, vec3<f32>(0.0), vec3<f32>(60000.0));
  let clip = uEarth.modelViewProj*vec4<f32>(hit,1.0);
  let exposed = select(hdrOut,1.0-exp(-hdrOut),uEarth.atmosphereParams.x>0.5 && uEarth.eclipseFlags.z!=0.0);
  return EarthFragment(vec4<f32>(exposed,1.0), clamp(clip.z/clip.w,0.0,1.0));
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4<f32> {
  return shadeSurface(in).color;
}

@fragment
fn fs_orbital(in: VsOut) -> EarthFragment {
  return shadeSurface(in);
}
`;}
export const EARTH_WGSL=earthShader(false);

export interface AnalyticalDiscEclipseResult {
  readonly obscuration: number;
  readonly transmission: number;
  readonly isUmbra: boolean;
  readonly isAnnular: boolean;
  readonly angularSourceRad: number;
  readonly angularOccultorRad: number;
  readonly separationRad: number;
}

/**
 * Pure TypeScript mirror of the exact analytical disc-overlap eclipse function in `earth.wgsl.ts`
 * and `moon.wgsl.ts` (Layer 1 formula from `implementation_plan.md` lines 167–173).
 */
export function evaluateAnalyticalDiscEclipse(
  receiverPos: Vec3,
  sourcePos: Vec3,
  sourceRadius: number,
  occultorPos: Vec3,
  occultorRadius: number,
): AnalyticalDiscEclipseResult {
  const toSrcX = sourcePos[0] - receiverPos[0];
  const toSrcY = sourcePos[1] - receiverPos[1];
  const toSrcZ = sourcePos[2] - receiverPos[2];
  const dSrc = Math.hypot(toSrcX, toSrcY, toSrcZ);

  const toOccX = occultorPos[0] - receiverPos[0];
  const toOccY = occultorPos[1] - receiverPos[1];
  const toOccZ = occultorPos[2] - receiverPos[2];
  const dOcc = Math.hypot(toOccX, toOccY, toOccZ);

  if (dOcc >= dSrc || dSrc <= sourceRadius || dOcc <= occultorRadius) {
    return {
      obscuration: 0,
      transmission: 1,
      isUmbra: false,
      isAnnular: false,
      angularSourceRad: dSrc > sourceRadius ? Math.asin(Math.min(1, sourceRadius / dSrc)) : 0,
      angularOccultorRad: dOcc > occultorRadius ? Math.asin(Math.min(1, occultorRadius / dOcc)) : 0,
      separationRad: Math.PI,
    };
  }

  const sx = toSrcX / dSrc;
  const sy = toSrcY / dSrc;
  const sz = toSrcZ / dSrc;
  const ox = toOccX / dOcc;
  const oy = toOccY / dOcc;
  const oz = toOccZ / dOcc;

  const cosSep = Math.max(-1, Math.min(1, sx * ox + sy * oy + sz * oz));
  const cx = sy * oz - sz * oy;
  const cy = sz * ox - sx * oz;
  const cz = sx * oy - sy * ox;
  const sinSep = Math.hypot(cx, cy, cz);
  const sep = Math.atan2(sinSep, cosSep);

  const a = Math.asin(Math.max(0, Math.min(1, sourceRadius / dSrc)));
  const b = Math.asin(Math.max(0, Math.min(1, occultorRadius / dOcc)));

  if (cosSep <= 0 || sep >= a + b) {
    return {
      obscuration: 0,
      transmission: 1,
      isUmbra: false,
      isAnnular: false,
      angularSourceRad: a,
      angularOccultorRad: b,
      separationRad: sep,
    };
  }

  if (sep <= Math.abs(a - b)) {
    const minR = Math.min(a, b);
    const obscuration = Math.max(0, Math.min(1, (minR * minR) / Math.max(a * a, 1e-18)));
    return {
      obscuration,
      transmission: Math.max(0, 1 - obscuration),
      isUmbra: b >= a,
      isAnnular: b < a,
      angularSourceRad: a,
      angularOccultorRad: b,
      separationRad: sep,
    };
  }

  const x = (sep * sep + a * a - b * b) / (2 * sep);
  const y = sep - x;
  const termA = a * a * Math.acos(Math.max(-1, Math.min(1, x / a)));
  const termB = b * b * Math.acos(Math.max(-1, Math.min(1, y / b)));
  const termC = sep * Math.sqrt(Math.max(0, a * a - x * x));
  const areaCap = Math.max(0, termA + termB - termC);
  const obscuration = Math.max(0, Math.min(1, areaCap / Math.max(Math.PI * a * a, 1e-18)));
  return {
    obscuration,
    transmission: Math.max(0, 1 - obscuration),
    isUmbra: false,
    isAnnular: false,
    angularSourceRad: a,
    angularOccultorRad: b,
    separationRad: sep,
  };
}

/**
 * Computes the geocentric position vector of a target body (`sun` or `moon`) relative to Earth
 * in ICRF meters:
 * - When `applyLightTimeAndAberration === true` (`mode === 'observer'`), applies retarded
 *   light-travel time (`t_emit = t_rx - |r|/c`) and relativistic stellar aberration (`v_earth / c`)
 *   so the 3D Earth solar-eclipse umbral spot aligns to sub-second accuracy with topocentric C2/C3 contacts.
 * - When `applyLightTimeAndAberration === false` (`mode === 'experiment'`), returns the exact
 *   instantaneous geocentric vector per the sandbox instantaneous-geometry contract.
 */
export function computeApparentGeocentricOffsetM(
  targetPosIcrfM: Vec3,
  targetVelMPerS: Vec3,
  earthPosIcrfM: Vec3,
  earthVelMPerS: Vec3,
  applyLightTimeAndAberration: boolean,
): Vec3 {
  const geomDelta = sub3(targetPosIcrfM, earthPosIcrfM);
  if (!applyLightTimeAndAberration) {
    return geomDelta;
  }
  const tau0 = norm3(geomDelta) / SPEED_OF_LIGHT_M_PER_S;
  const emitted0 = sub3(targetPosIcrfM, scale3(targetVelMPerS, tau0));
  const tau = norm3(sub3(emitted0, earthPosIcrfM)) / SPEED_OF_LIGHT_M_PER_S;
  const astrometricVec = sub3(sub3(targetPosIcrfM, scale3(targetVelMPerS, tau)), earthPosIcrfM);
  const distM = norm3(astrometricVec);
  if (distM <= 0) {
    return geomDelta;
  }
  const apparentDir = applyStellarAberration(normalize3(astrometricVec), earthVelMPerS);
  return scale3(apparentDir, distM);
}

export interface EarthSurfaceEclipseOptions {
  readonly mode?: CosmosMode;
  readonly earthVelMPerS?: Vec3;
  readonly sunVelMPerS?: Vec3;
  readonly moonVelMPerS?: Vec3;
  readonly equatorialRadiusM?: number;
}

/**
 * Pure TypeScript mirror of `earth.wgsl.ts` at a specific WGS84 Earth site (e.g. León or Paris),
 * using the exact ITRS equatorial-radius coordinates uploaded to `EarthUniforms`.
 */
export function evaluateEarthSurfaceEclipseAtSite(
  site: ObserverSite,
  earthPosIcrfM: Vec3,
  earthOrientationItrsToGcrs: Quat,
  sunPosIcrfM: Vec3,
  sunRadiusM: number,
  moonPosIcrfM: Vec3,
  moonRadiusM: number,
  equatorialRadiusOrOptions: number | EarthSurfaceEclipseOptions = WGS84_A_METERS,
): AnalyticalDiscEclipseResult {
  const opts: EarthSurfaceEclipseOptions =
    typeof equatorialRadiusOrOptions === 'number'
      ? { equatorialRadiusM: equatorialRadiusOrOptions }
      : equatorialRadiusOrOptions;
  const equatorialRadiusM = opts.equatorialRadiusM ?? WGS84_A_METERS;
  const useApparent =
    (opts.mode ?? 'observer') === 'observer' &&
    Boolean(opts.earthVelMPerS && opts.sunVelMPerS && opts.moonVelMPerS);

  const sunDeltaIcrf = useApparent
    ? computeApparentGeocentricOffsetM(
        sunPosIcrfM,
        opts.sunVelMPerS!,
        earthPosIcrfM,
        opts.earthVelMPerS!,
        true,
      )
    : sub3(sunPosIcrfM, earthPosIcrfM);

  const moonDeltaIcrf = useApparent
    ? computeApparentGeocentricOffsetM(
        moonPosIcrfM,
        opts.moonVelMPerS!,
        earthPosIcrfM,
        opts.earthVelMPerS!,
        true,
      )
    : sub3(moonPosIcrfM, earthPosIcrfM);

  const siteItrsM = geodeticToItrsM(site);
  const invEarthQ = conjugateQuat(earthOrientationItrsToGcrs);
  const sunItrsM = rotateVec3ByQuat(sunDeltaIcrf, invEarthQ);
  const moonItrsM = rotateVec3ByQuat(moonDeltaIcrf, invEarthQ);

  const invReq = 1 / equatorialRadiusM;
  return evaluateAnalyticalDiscEclipse(
    [siteItrsM[0] * invReq, siteItrsM[1] * invReq, siteItrsM[2] * invReq],
    [sunItrsM[0] * invReq, sunItrsM[1] * invReq, sunItrsM[2] * invReq],
    sunRadiusM * invReq,
    [moonItrsM[0] * invReq, moonItrsM[1] * invReq, moonItrsM[2] * invReq],
    moonRadiusM * invReq,
  );
}

/**
 * Evaluates the exact `earth.wgsl.ts` solar eclipse shadow at `site` directly from a `WorldSnapshot`
 * (automatically applying light-time + aberration in `'observer'` mode and instantaneous geometry in `'experiment'` mode).
 */
export function evaluateEarthSurfaceEclipseFromSnapshot(
  snapshot: WorldSnapshot,
  site: ObserverSite = snapshot.meta.site,
): AnalyticalDiscEclipseResult {
  const earth = snapshot.bodies['earth'];
  const sun = snapshot.bodies['sun'];
  const moon = snapshot.bodies['moon'];
  const physicalEqRadiusM = WGS84_A_METERS * (earth.radiusM / EARTH_MEAN_RADIUS_M);
  return evaluateEarthSurfaceEclipseAtSite(
    site,
    earth.positionM,
    snapshot.earthOrientationItrsToGcrs,
    sun.positionM,
    sun.radiusM,
    moon.positionM,
    moon.radiusM,
    {
      mode: snapshot.meta.mode,
      earthVelMPerS: earth.velocityMPerS,
      sunVelMPerS: sun.velocityMPerS,
      moonVelMPerS: moon.velocityMPerS,
      equatorialRadiusM: physicalEqRadiusM,
    },
  );
}
