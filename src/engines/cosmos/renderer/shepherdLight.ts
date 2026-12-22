import type { Vec3 } from '../types';
import { sampleRegolith } from './regolith';

export type ShepherdId = 'cordelia' | 'ophelia';
export const shepherdIds = ['cordelia', 'ophelia'] as const;
export const shepherdNames = { cordelia: 'Cordélia', ophelia: 'Ophélie' };
// Prolate semiaxes (km), Karkoschka 2001, Table IV.
export const shepherdAxes = { cordelia: [25, 18], ophelia: [27, 19] } as const;
export const shepherdBands = [
  { frequency: 5, slope: 0.27, albedo: 0.17 },
  { frequency: 24, slope: 0.22, albedo: 0.14 },
  { frequency: 112, slope: 0.15, albedo: 0.1 },
  { frequency: 440, slope: 0.1, albedo: 0.06 },
] as const;
export interface Shepherd {
  id: ShepherdId;
  center: Vec3;
  radial: Vec3;
  east: Vec3;
  north: Vec3;
  // Inverse semiaxes in equatorial Uranus radii.
  invLong: number;
  invShort: number;
  fill: Vec3;
}

// Return the first visible intersection, in the parent renderer's ray parameter.
// Express closest approach in the ellipsoid frame to preserve narrow silhouettes.
export function shepherdHit(
  body: Shepherd,
  x: number,
  y: number,
  z: number,
  qx: number,
  qy: number,
  qz: number,
  foreground: number,
  eye: number,
  sun: Vec3,
  pitch: number,
  span: number,
  inv: number,
  scratch: Float32Array,
  rgb: Float32Array,
) {
  const { center, radial, east, north, invLong, invShort } = body;
  x -= center[0];
  y -= center[1];
  z -= center[2];
  const project = (axis: Vec3, a: number, b: number, c: number) => axis[0] * a + axis[1] * b + axis[2] * c;
  const ax = project(radial, x, y, z) * invLong,
    ay = project(east, x, y, z) * invShort,
    az = project(north, x, y, z) * invShort;
  const dx = project(radial, qx, qy, qz) * invLong,
    dy = project(east, qx, qy, qz) * invShort,
    dz = project(north, qx, qy, qz) * invShort;
  const dd = dx * dx + dy * dy + dz * dz;
  const t0 = -(ax * dx + ay * dy + az * dz) / dd;
  const cx = ax + t0 * dx,
    cy = ay + t0 * dy,
    cz = az + t0 * dz;
  const delta = 1 - cx * cx - cy * cy - cz * cz;
  if (delta <= 0) return foreground;
  const dt = Math.sqrt(delta / dd),
    t = t0 + dt;
  if (t <= foreground || t >= eye) return foreground;
  const px = cx + dt * dx,
    py = cy + dt * dy,
    pz = cz + dt * dz;
  const footprint = (pitch * Math.abs(span - inv * t) * invShort) / Math.max(0.04, Math.sqrt(delta));
  const seedShift = body.id === 'cordelia' ? 0 : 3;
  sampleRegolith(px + seedShift, py, pz, 0, footprint, scratch, shepherdBands);
  const a = (px * invLong) / invShort + scratch[1],
    b = py + scratch[2],
    c = pz + scratch[3];
  const length = Math.hypot(a, b, c);
  const mu = Math.max(
    0,
    (a * project(radial, ...sun) + b * project(east, ...sun) + c * project(north, ...sun)) / length,
  );
  const fill = Math.max(0, -a / length);
  // Lambert BRDF scaled to the approximate visible geometric albedo of 0.07.
  for (let i = 0; i < 3; i++) rgb[i] = 255 * (0.105 * scratch[0] * (mu + fill * body.fill[i])) ** (1 / 2.2);
  return t;
}

export const shepherdGLSL = `
uniform int shepherdCount;
uniform vec3 shepherdCenter[2],shepherdFill[2];
uniform vec2 shepherdInvAxes[2];
void shadeShepherds(vec3 plane,vec3 q,float eyeT,inout float depth,inout vec3 radiance,inout float alpha){
  vec3 du=dFdx(plane),dv=dFdy(plane),qu=dFdx(q),qv=dFdy(q);
  for(int i=0;i<shepherdCount;i++){
    vec3 radial=normalize(shepherdCenter[i]),east=normalize(vec3(-radial.y,radial.x,0.));
    mat3 basis=mat3(radial,east,cross(radial,east));
    vec3 scale=shepherdInvAxes[i].xyy;
    vec3 origin=((plane-shepherdCenter[i])*basis)*scale,dir=(q*basis)*scale;
    float dd=dot(dir,dir),t0=-dot(origin,dir)/dd;
    vec3 closest=origin+t0*dir;
    float delta=1.-dot(closest,closest);
    if(delta<=0.)continue;
    float dt=sqrt(delta/dd),t=t0+dt;
    if(t<=depth || t>=eyeT)continue;
    vec3 p=closest+dt*dir, pos=p+vec3(float(i)*3.,0.,0.);
    float footprint=max(length(du+t*qu),length(dv+t*qv))*scale.y/max(.04,sqrt(delta));
    vec4 material=vec4(1.,0.,0.,0.);
    ${shepherdBands
      .map(
        (b) => `{
      float weight=clamp(1.3-${b.frequency}.0*footprint,0.,1.);
      vec4 g=textureLod(grain,pos*(${b.frequency}.0/32.),0.);
      material+=weight*vec4(${b.albedo}*(g.r-.5),${b.slope}*(g.gba*255.-128.)/127.);
    }`,
      )
      .join('\n')}
    vec3 n=normalize(p*scale/scale.y+material.yzw);
    float mu=max(0.,dot(basis*n,sun));
    radiance=.105*material.x*(vec3(mu)+max(0.,-n.x)*shepherdFill[i]);
    alpha=1.;depth=t;
  }
}`;
