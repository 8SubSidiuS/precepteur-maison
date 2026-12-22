import { reliefAxes, reliefOrigin, reliefCells, reliefPitch, reliefHalf } from '../earthRelief';
const vector = (v: readonly number[]) => 'vec3<f32>(' + v.map((n) => n.toFixed(10)).join(',') + ')';
const side = reliefCells + 1,
  blocks = reliefCells / 8;
export const earthReliefWgsl = `
@group(0) @binding(6) var<storage,read> reliefHeights:array<f32>;
const siteOrigin=${vector(reliefOrigin)};
fn regionVector(v:vec3<f32>)->vec3<f32>{
  return vec3(dot(v,${vector(reliefAxes[0])}),dot(v,${vector(reliefAxes[1])}),dot(v,${vector(reliefAxes[2])}));
}
fn mineralSample(index:i32) -> f32 {
  return reliefHeights[${side ** 2 + blocks ** 2}+(index & 32767)];
}
fn mineralNoise(p:vec2<f32>) -> f32 {
  let cell=vec2<i32>(floor(p));let t=fract(p);let f=t*t*(3.-2.*t);
  let i=cell.x+157*cell.y;
  return mix(mix(mineralSample(i),mineralSample(i+1),f.x),
             mix(mineralSample(i+157),mineralSample(i+158),f.x),f.y);
}
fn slopeAt(k:i32)->vec2<f32>{
  return vec2(reliefHeights[k+1]-reliefHeights[k-1],reliefHeights[k+${side}]-reliefHeights[k-${side}])/${2 * reliefPitch};
}
fn regionSlopes(pos:vec2<f32>)->vec2<f32>{
  let grid=clamp((pos+${reliefHalf})/${reliefPitch},vec2(1.),vec2(${reliefCells - 2}.));
  let cell=vec2<i32>(floor(grid));let f=fract(grid);let k=cell.y*${side}+cell.x;
  return mix(mix(slopeAt(k),slopeAt(k+1),f.x),mix(slopeAt(k+${side}),slopeAt(k+${side + 1}),f.x),f.y);
}
fn exitCell(cell:vec2<i32>,size:i32,eye:vec2<f32>,dir:vec2<f32>)->f32{
  let index=(cell/size)*size+select(vec2<i32>(0),vec2<i32>(size),dir>vec2(0.));
  let t=select(vec2(1.e9),(vec2<f32>(index)*${reliefPitch}-${reliefHalf}-eye)/dir,abs(dir)>vec2(1.e-8));
  return min(t.x,t.y);
}
// Return distance in km and the slopes of the intersected triangle.
fn regionRay(eye:vec3<f32>,dir:vec3<f32>,limit:f32)->vec3<f32>{
  var lo=0.; var hi=limit;
  let minimum=vec3(-${reliefHalf},-${reliefHalf},-4.);let maximum=vec3(${reliefHalf},${reliefHalf},9.);
  for(var i=0;i<3;i++){
    if(abs(dir[i])<1.e-8){
      if(eye[i]<minimum[i] || eye[i]>maximum[i]){return vec3(-1.);}
    }else{
      let a=(minimum[i]-eye[i])/dir[i];let b=(maximum[i]-eye[i])/dir[i];
      lo=max(lo,min(a,b));hi=min(hi,max(a,b));
    }
  }
  var t=lo;
  for(var step=0;step<${2 * reliefCells + 16};step++){
    if(t>=hi){break;}
    let cell=clamp(vec2<i32>(floor((eye.xy+dir.xy*(t+.0002)+${reliefHalf})/${reliefPitch})),vec2<i32>(0),vec2<i32>(${reliefCells - 1}));
    let stop=min(hi,exitCell(cell,8,eye.xy,dir.xy));
    if(eye.z+min(t*dir.z,stop*dir.z)>reliefHeights[${side ** 2}+(cell.y/8)*${blocks}+cell.x/8]+.0001){
      t=max(t+.0002,stop);continue;
    }
    let end=min(hi,exitCell(cell,1,eye.xy,dir.xy));
    let k=cell.y*${side}+cell.x;
    let h0=reliefHeights[k];let hx=reliefHeights[k+1];let hy=reliefHeights[k+${side}];let h1=reliefHeights[k+${side + 1}];
    let rel=eye.xy+${reliefHalf}-vec2<f32>(cell)*${reliefPitch};
    var found=vec3(1.e8,0.,0.);
    for(var j=0;j<2;j++){
      let slope=select(vec2(hx-h0,hy-h0),vec2(h1-hy,h1-hx),j==1)/${reliefPitch};
      let denom=dir.z-dot(slope,dir.xy);
      if(abs(denom)<1.e-8){continue;}
      let hit=(select(h0,hx+hy-h1,j==1)+dot(slope,rel)-eye.z)/denom;
      let q=(rel+hit*dir.xy)/${reliefPitch};let d=q.x+q.y;
      if(hit>=max(0.,t-.0001) && hit<=end+.0001 && hit<found.x && select(d<=1.0001,d>=.9999,j==1)){
        found=vec3(hit,slope);
      }
    }
    if(found.x<1.e8){return found;}
    t=max(t+.0002,end);
  }
  return vec3(-1.);
}`;
