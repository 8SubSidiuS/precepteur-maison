// A repeatable material for condensate below the resolving power of Voyager.
// Generate one seamless tile for both backends. Domain warping stretches moist
// structures along the wind. Successive levels average away unresolved eddies.
export const tileSize=512;
let levels: Uint8Array<ArrayBuffer>[] | undefined;
const clip=(x:number)=>Math.max(0,Math.min(1,x));
const smooth=(x:number)=>x*x*(3-2*x);
function lattice(x:number,y:number,period:number){
  const mask=period-1;
  let h=Math.imul(x&mask,374761393)+Math.imul(y&mask,668265263);
  h=Math.imul(h^(h>>>13),1274126177);
  return ((h^(h>>>16))>>>0)/4294967296;
}
function field(x:number,y:number,period:number){
  const tx=x*period,ty=y*period,i=Math.floor(tx),j=Math.floor(ty),a=smooth(tx-i),b=smooth(ty-j);
  const lo=lattice(i,j,period)*(1-a)+lattice(i+1,j,period)*a;
  const hi=lattice(i,j+1,period)*(1-a)+lattice(i+1,j+1,period)*a;
  return lo+(hi-lo)*b;
}
export function condensateLevels(){
  if(levels)return levels;
  const heights=new Float32Array(tileSize*tileSize), rgba=new Uint8Array(tileSize*tileSize*4);
  for(let y=0;y<tileSize;y++)for(let x=0;x<tileSize;x++){
    const u=(x+.5)/tileSize,v=(y+.5)/tileSize;
    const s=u+.092*(field(u,v,4)-.5)+.028*(field(u+.3,v,16)-.5);
    const t=v+.106*(field(u,v+.32,4)-.5)+.033*(field(s,v+.7,16)-.5);
    const roll=field(s,t,8),shear=t+.037*(roll-.5);
    const curls=field(s+.32,shear,32),wisps=1-Math.abs(2*field(s+.013*curls,shear+.007*roll,64)-1);
    const fleck=field(s+.007*wisps,t+.012*curls,128);
    heights[y*tileSize+x]=clip(.5+1.35*(.48*(roll-.5)+.31*(curls-.5)+.14*(wisps-.5)+.07*(fleck-.5)));
  }
  const at=(x:number,y:number)=>heights[(x&(tileSize-1))+tileSize*(y&(tileSize-1))];
  for(let y=0;y<tileSize;y++)for(let x=0;x<tileSize;x++){
    const i=4*(y*tileSize+x);
    rgba[i]=Math.round(255*at(x,y));
    // Derivatives in cycles of tile coordinates, encoded with headroom for strong edges.
    rgba[i+1]=Math.round(255*clip(.5+(at(x+1,y)-at(x-1,y))*tileSize/160));
    rgba[i+2]=Math.round(255*clip(.5+(at(x,y+1)-at(x,y-1))*tileSize/160));
    rgba[i+3]=255;
  }
  levels=[rgba];
  for(let side=tileSize;side>1;side/=2){
    const prev=levels[levels.length-1],half=side/2,next=new Uint8Array(4*half*half);
    for(let y=0;y<half;y++)for(let x=0;x<half;x++)for(let c=0;c<4;c++){
      const i=4*(2*y*side+2*x)+c;
      next[4*(y*half+x)+c]=Math.round((prev[i]+prev[i+4]+prev[i+4*side]+prev[i+4*side+4])/4);
    }
    levels.push(next);
  }
  return levels;
}
export function condensateSample(u:number,v:number,level:number,channel:number){
  const mip=Math.max(0,Math.min(9,Math.floor(level+.5))), side=tileSize>>mip,mask=side-1;
  const bytes=condensateLevels()[mip],x=u*side-.5,y=v*side-.5,i=Math.floor(x),j=Math.floor(y);
  const a=x-i,b=y-j;
  const lo=4*((j&mask)*side),hi=4*(((j+1)&mask)*side),l=4*(i&mask)+channel,r=4*((i+1)&mask)+channel;
  return ((1-b)*(bytes[lo+l]+a*(bytes[lo+r]-bytes[lo+l]))+b*(bytes[hi+l]+a*(bytes[hi+r]-bytes[hi+l])))/255;
}
