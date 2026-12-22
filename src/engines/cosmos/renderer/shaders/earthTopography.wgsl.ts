import { WGS84_A_METERS, WGS84_ECCENTRICITY_SQ } from '../../physics/constants';
import { earthRegionWgsl } from './earthRegion.wgsl';
export const earthTopographyWgsl = (region: boolean) => `
@group(0) @binding(8) var terrestrialHeight:texture_2d<u32>;
// x height (metres), y water coverage, zw local rise per east/north grid cell.
fn worldCell(uv:vec2<f32>,level:i32)->vec4<f32>{
  let d=vec2<i32>(textureDimensions(terrestrialHeight,level));
  let p=vec2(fract(uv.x)*f32(d.x)-.5,clamp(uv.y*f32(d.y)-.5,0.,f32(d.y-1)));
  let i=vec2<i32>(floor(p));let f=fract(p);let mask=d.x-1;
  let x=i.x & mask;let nx=(i.x+1) & mask;let y=i.y;let ny=min(y+1,d.y-1);
  let samples=vec4<u32>(textureLoad(terrestrialHeight,vec2(x,y),level).x,textureLoad(terrestrialHeight,vec2(nx,y),level).x,
                      textureLoad(terrestrialHeight,vec2(x,ny),level).x,textureLoad(terrestrialHeight,vec2(nx,ny),level).x);
  let h=vec4<f32>(samples & vec4<u32>(4095u))*2.5-512.5;
  let water=vec4<f32>(samples>>vec4<u32>(12u))/15.;
  let a=mix(h.x,h.y,f.x);let b=mix(h.z,h.w,f.x);
  return vec4(mix(a,b,f.y),mix(mix(water.x,water.y,f.x),mix(water.z,water.w,f.x),f.y),
    mix(h.y-h.x,h.w-h.z,f.y),a-b);
}
${
  region
    ? earthRegionWgsl
    : `fn heightCell(uv:vec2<f32>,level:i32)->vec4<f32>{return worldCell(uv,level);}
fn regionMix(uv:vec2<f32>)->f32{return 0.;}`
}
fn terrestrialLight(uv:vec2<f32>,n:vec3<f32>,light:vec3<f32>,mu:f32,level:i32,cell:vec4<f32>)->f32{
  let cosLat=length(n.xy);
  if(mu<=0. || cosLat<1.e-5){return 1.;}
  let latTerm=1.-${WGS84_ECCENTRICITY_SQ}*n.z*n.z;let prime=${WGS84_A_METERS}. /sqrt(latTerm);
  let metre=vec2(2.*PI*prime*cosLat,PI*prime*(1.-${WGS84_ECCENTRICITY_SQ})/latTerm);
  let dims=vec2<f32>(textureDimensions(terrestrialHeight,level));
  let east=vec3(-n.y,n.x,0.)/cosLat;let sun=vec2(dot(light,east),dot(light,cross(n,east)));
  let slopes=cell.zw*dims/metre;
  let lit=mix(max(0.,mu-dot(slopes,sun))/(length(vec3(slopes,1.))*max(.008,mu)),1.,cell.y);
  if(lit<=0. || mu>.27 || level>3 || cosLat<.02){return lit;}
  let local=regionMix(uv);let stride=max(3200.,2.*PI*prime/dims.x*.8);let step=mix(stride,max(450.,stride*.12),local);var visibility=1.;
  for(var i=1;i<=14;i++){
    let travel=f32(i)*step*(1.+local*.085*f32(i));
    let h=heightCell(uv+travel*sun*vec2(1.,-1.)/metre,level).x;
    let clearance=cell.x+mu*travel+travel*travel/(2.*prime)-h;
    visibility=min(visibility,clamp(.5+clearance/(.0093*travel),0.,1.));
    if(visibility==0.){break;}
  }
  return lit*visibility;
}
fn earthShell(h:f32)->f32{let r=h/${WGS84_A_METERS}.;return r*(2.+r);}
fn sampledHeight(t:f32,tangent:vec3<f32>,toward:vec3<f32>,axes:vec3<f32>)->f32{
  return heightCell(atlasUv(normalize((tangent+t*toward)/axes)),0).x;
}
fn earthClearance(t:f32,chord:f32,tangent:vec3<f32>,toward:vec3<f32>,axes:vec3<f32>)->f32{
  let radial=t*t-chord;
  return radial/(sqrt(max(0.,1.+radial))+1.)*${WGS84_A_METERS}.-sampledHeight(t,tangent,toward,axes);
}
fn worldRay(chord:f32,tangent:vec3<f32>,toward:vec3<f32>,axes:vec3<f32>,eyeDepth:f32)->vec2<f32>{
  if(chord+earthShell(9100.)<0.){return vec2(0.);}
  if(chord>.0625){
    var t=sqrt(chord);
    for(var i=0;i<4;i++){
      let next=sqrt(chord+earthShell(sampledHeight(t,tangent,toward,axes)));
      if(abs(next-t)<.00000018){t=next;break;}t=next;
    }
    return vec2(t,select(0.,1.,t<=eyeDepth));
  }
  let outer=sqrt(max(0.,chord+earthShell(9100.)));let bottom=chord+earthShell(-520.);
  let low=select(-outer,sqrt(max(0.,bottom)),bottom>0.);
  var t=min(eyeDepth,outer);if(t<low){return vec2(0.);}
  var prev=t;let cell=2.*PI/f32(textureDimensions(terrestrialHeight,0).x);
  for(var i=0;i<220;i++){
    let clear=earthClearance(t,chord,tangent,toward,axes);
    if(clear<=.8){
      var a=t;var b=prev;
      for(var j=0;j<6;j++){let m=(a+b)*.5;if(earthClearance(m,chord,tangent,toward,axes)>0.){b=m;}else{a=m;}}
      return vec2((a+b)*.5,1.);
    }
    if(t<=low){break;}
    prev=t;t=max(low,t-max(cell*.36,min(cell*5.,clear/${WGS84_A_METERS}.)));
  }
  return vec2(0.);
}
`;
