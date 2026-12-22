import {
  CLOUD_GLOBAL_STEPS,
  CLOUD_CLOSE_STEPS,
  CLOUD_BASE_KM,
  CLOUD_CEILING_KM,
  CLOUD_REPEATS,
  CLOUD_SLOPE_SCALE,
} from '../../physics/earthClouds';
import { OPTICS_ROWS, RADIUS_KM } from '../../physics/earthOptics';

// Matches the software volume integrator in cloudVolume.ts. The optical atlas
// supplies RGB sunlight and skylight; the cloud tile contains geometry only.
export const EARTH_CLOUD_WGSL = /* wgsl */ `
struct CloudColumn {
  top: f32, extinction: f32, slopes: vec2<f32>,
};
fn cloudColumnAt(n: vec3<f32>, footprint: f32, slopes: bool) -> CloudColumn {
  let uv = atlasUv(n);
  let dims = vec2<f32>(textureDimensions(materialMap));
  let circumference = ${2 * Math.PI * RADIUS_KM};
  let lod = max(0.0,log2(max(.0001,footprint*dims.x/circumference)));
  let cover = textureSampleLevel(materialMap,surfaceSampler,uv,lod).g;
  if(cover < .008) { return CloudColumn(0.0,0.0,vec2<f32>(0.0)); }
  let cosLat = max(.04,length(n.xy));
  let weight = clamp(cosLat*5.0,0.0,1.0)/(1.0+pow(footprint/8.0,2.0));
  let tile = textureSampleLevel(cloudTile,surfaceSampler,fract(uv*vec2<f32>(${CLOUD_REPEATS}.0,${CLOUD_REPEATS / 2}.0)),0.0).rgb;
  let relief = .85*min(1.0,4.0*cover);
  let shape = clamp(cover+relief*weight*(tile.r-.48),0.0,1.0);
  var gradient=vec2<f32>(0.0);
  if(slopes && shape<1.0){
    let delta = exp2(lod)/dims;
    let e = textureSampleLevel(materialMap,surfaceSampler,uv+vec2<f32>(delta.x,0.0),lod).g;
    let s = textureSampleLevel(materialMap,surfaceSampler,uv+vec2<f32>(0.0,delta.y),lod).g;
    let broadSlope = (vec2<f32>(e,s)-cover)/(delta*vec2<f32>(circumference,.5*circumference));
    gradient = 26.0*shape*(broadSlope*select(1.0,1.0+3.4*weight*(tile.r-.48),cover<.25)+relief*weight*(2.0*tile.gb-1.0)*${CLOUD_SLOPE_SCALE})/vec2<f32>(cosLat,1.0);
  }
  return CloudColumn(${CLOUD_BASE_KM}.0+13.0*shape*shape,shape*(.12+.9*shape),gradient);
}
fn cloudChord(b:f32,a:f32,h0:f32,h1:f32)->f32{
  let shell=(h1-h0)*(2.0+(h1+h0)/${RADIUS_KM})/${RADIUS_KM};
  return ${RADIUS_KM}*shell/max(1e-12,sqrt(max(0.0,b*b+a*shell))+b);
}
fn cloudRefinement()->f32 {
  return clamp((uEarth.atmosphereParams.z-${CLOUD_GLOBAL_STEPS}.0)/${CLOUD_CLOSE_STEPS - CLOUD_GLOBAL_STEPS}.0,0.0,1.0);
}
fn cloudTrace(p:vec3<f32>, fromH:f32, dir:vec3<f32>, sun:vec3<f32>, footprint:f32,
  shadow:bool, farSide:bool, sampleFraction:f32) -> vec4<f32> {
  var cloud=vec4<f32>(0.0,0.0,0.0,1.0);
  if(uEarth.atmosphereParams.w>1.5){return cloud;}
  if(fromH>=${CLOUD_CEILING_KM}.0){return cloud;}
  let axes=uEarth.axisRatiosAndPreExp.xyz;
  let axisSq=axes*axes;
  let ds=dir/axes;
  let b=max(0.0,dot(p/axes,ds));
  let a=dot(ds,ds);
  let count=i32(max(${CLOUD_GLOBAL_STEPS}.0,round(uEarth.atmosphereParams.z)));
  let refinement=cloudRefinement();
  let bin=${CLOUD_CEILING_KM - CLOUD_BASE_KM}.0/f32(count);
  var lo=max(${CLOUD_BASE_KM}.0,fromH);
  var t0=cloudChord(b,a,fromH,lo);
  for(var j=i32(floor((lo-${CLOUD_BASE_KM}.0)/bin));j<count;j++){
    let hi=${CLOUD_BASE_KM}.0+f32(j+1)*bin;
    let t1=cloudChord(b,a,fromH,hi);
    let n=normalize((p+dir*(mix(t0,t1,sampleFraction)/${RADIUS_KM}))/axisSq);
    let col=cloudColumnAt(n,footprint,!shadow);
    let mid=mix(lo,hi,sampleFraction);
    let filled=mix(max(0.0,min(col.top,hi)-lo),(hi-lo)*smoothstep(-.55,.55,col.top-mid),refinement);
    if(filled>0.0 && col.extinction>0.0){
      let trans=exp(-col.extinction*filled/(hi-lo)*(t1-t0));
      if(!shadow){
        let height=mix(lo+.6*filled,mid,refinement);
        let mu=dot(n,sun);
        let cosLat=max(.0001,length(n.xy));
        let east=dot(vec2<f32>(-n.y,n.x),sun.xy)/cosLat;
        let north=(sun.z-n.z*mu)/cosLat;
        let slope=(mu-col.slopes.x*east+col.slopes.y*north)*inverseSqrt(1.0+dot(col.slopes,col.slopes));
        let overhead=max(0.0,col.top-height)*col.extinction;
        var depth=overhead/max(.26,slope);
        if(count>4 && depth<25.0 && mu>-.08){
          let start=p+dir*(cloudChord(b,a,fromH,height)/${RADIUS_KM});
          var previous=0.0;
          let ends=array<f32,6>(2.0,5.0,12.0,25.0,48.0,80.0);
          for(var k=0;k<6;k++){
            let dist=ends[k]; let q=start+sun*(.5*(dist+previous)/${RADIUS_KM});
            let qh=(length(q/axes)-1.0)*${RADIUS_KM};
            if(qh>${CLOUD_CEILING_KM}.0){break;}
            let neighbour=cloudColumnAt(normalize(q/axisSq),footprint,false);
            let inside=clamp((neighbour.top-qh)/1.2,0.0,1.0)*clamp((qh-${CLOUD_BASE_KM}.0)/.8,0.0,1.0);
            depth+=refinement*neighbour.extinction*inside*(dist-previous);
            previous=dist;
            if(depth>30.0){break;}
          }
        }
        let hrow=height*(${OPTICS_ROWS - 1}.0/${CLOUD_CEILING_KM}.0);
        let beam=transfer(mu,hrow,1.0);
        let sky=transfer(mu,hrow,4.0);
        let eye=transfer(dot(n,dir)*select(1.0,-1.0,farSide),hrow,1.0);
        let sunlit=.62*exp(-.6*depth)+.38*exp(-.12*depth);
        let source=.96*eye*((.23+.77*max(0.0,slope))*sunlit*beam+.85*(.55+.45*exp(-overhead))*sky);
        cloud=vec4<f32>(select(mix(source,cloud.rgb,trans),cloud.rgb+cloud.a*(1.0-trans)*source,farSide),cloud.a);
      }
      cloud.a*=trans;
      if((shadow||farSide) && cloud.a<.002){break;}
    }
    lo=hi;t0=t1;
  }
  return cloud;
}
`;
