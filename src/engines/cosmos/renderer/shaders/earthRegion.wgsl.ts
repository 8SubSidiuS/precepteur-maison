export const earthRegionWgsl = `
@group(0) @binding(9) var earthSurveyField:texture_2d<u32>;
fn regionMix(uv:vec2<f32>)->f32{
  if(uEarth.regionalBox.z<=0.){return 0.;}
  let p=(uv-uEarth.regionalBox.xy)/uEarth.regionalBox.zw;
  return smoothstep(0.,1./24.,min(min(p.x,p.y),min(1.-p.x,1.-p.y)));
}
struct EarthRegionSample {a:vec4<u32>,b:vec4<u32>,c:vec4<u32>,d:vec4<u32>,f:vec2<f32>,}
fn regionSamples(uv:vec2<f32>,level:i32)->EarthRegionSample{
  let n=i32(textureDimensions(earthSurveyField,level).x);
  let p=clamp((uv-uEarth.regionalBox.xy)/uEarth.regionalBox.zw*f32(n)-.5,vec2(0.),vec2(f32(n-1)-.001));
  let i=vec2<i32>(floor(p));
  return EarthRegionSample(textureLoad(earthSurveyField,i,level),textureLoad(earthSurveyField,i+vec2(1,0),level),
    textureLoad(earthSurveyField,i+vec2(0,1),level),textureLoad(earthSurveyField,i+vec2(1),level),fract(p));
}
fn heightCell(uv:vec2<f32>,level:i32)->vec4<f32>{
  let base=worldCell(uv,level);let w=regionMix(uv);if(w==0.){return base;}
  let globalWidth=f32(textureDimensions(terrestrialHeight,level).x);
  let regionalWidth=f32(textureDimensions(earthSurveyField,0).x);
  let lod=clamp(select(i32(floor(log2(regionalWidth/(uEarth.regionalBox.z*globalWidth)))),0,level==0),0,i32(textureNumLevels(earthSurveyField))-1);
  let q=regionSamples(uv,lod);let packed=vec4(q.a.w,q.b.w,q.c.w,q.d.w);
  let h=vec4<f32>(packed & vec4<u32>(4095u))*2.5-512.5;
  let liquid=vec4<f32>(packed>>vec4<u32>(12u))/15.;
  let a=mix(h.x,h.y,q.f.x);let b=mix(h.z,h.w,q.f.x);
  let dims=f32(textureDimensions(earthSurveyField,lod).x);
  let slope=vec2(mix(h.y-h.x,h.w-h.z,q.f.y),a-b)*dims/(uEarth.regionalBox.zw*vec2(globalWidth,.5*globalWidth));
  return mix(base,vec4(mix(a,b,q.f.y),mix(mix(liquid.x,liquid.y,q.f.x),mix(liquid.z,liquid.w,q.f.x),q.f.y),slope),w);
}
fn surveyedAlbedo(uv:vec2<f32>,metres:f32,ground:vec3<f32>)->vec3<f32>{
  let w=regionMix(uv);if(w==0.){return ground;}
  let width=f32(textureDimensions(earthSurveyField,0).x);
  let lod=clamp(i32(floor(log2(max(1.,metres*width/(uEarth.regionalBox.z*40075016.7))))),0,i32(textureNumLevels(earthSurveyField))-1);
  let q=regionSamples(uv,lod);
  let srgb=mix(mix(vec3<f32>(q.a.xyz),vec3<f32>(q.b.xyz),q.f.x),mix(vec3<f32>(q.c.xyz),vec3<f32>(q.d.xyz),q.f.x),q.f.y)/255.;
  let color=select(srgb/12.92,pow((srgb+.055)/1.055,vec3(2.4)),srgb>vec3(.04045));
  return mix(ground,color,w);
}
`;
