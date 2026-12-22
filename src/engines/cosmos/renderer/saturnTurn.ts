import type { Vec3 } from '../types';
import { dot3 } from '../physics/ephemeris';
import { discDimensions, paintFlightDisc, type DiscRequest } from './flightDisc';

// Rotating the camera at a fixed eye does not change the radiance along
// an individual ray. Project the new rays into the *original* basis,
// never into a preceding preview. No cumulative resampling or depth
// approximation, including where transparent rings cross the globe.
const tileSide = 8;
const density = 104;
const span = tileSide / density;
const tileLimit = 384;

function signature(r: DiscRequest) {
  return JSON.stringify([r.lens?.eye, r.epochDay, r.sunlight, r.sunAngularRadius,
    r.saturnBand, r.blockers, r.incidentGain, r.flattening]);
}

function sample(data:Uint32Array, width:number,x:number,y:number) {
  const i=Math.floor(x), j=Math.floor(y);
  const a=(x-i)*16|0, b=(y-j)*16|0;
  const k=j*width+i;
  const p=data[k],q=data[k+1],r=data[k+width],s=data[k+width+1];
  const w=(16-a)*(16-b), l=a*(16-b), m=(16-a)*b,n=a*b;
  const mask=0xff00ff;
  const lo=((p&mask)*w+(q&mask)*l+(r&mask)*m+(s&mask)*n+0x800080)>>>8;
  const hi=(((p>>>8)&mask)*w+((q>>>8)&mask)*l+((r>>>8)&mask)*m+((s>>>8)&mask)*n+0x800080);
  return (lo&mask)|(hi&0xff00ff00);
}

export class SaturnTurn {
  private readonly basis:DiscRequest;
  private readonly key:string;
  private readonly pixels:Uint32Array;
  private readonly side:number;
  private readonly height:number;
  private readonly wings=new Map<number,Uint32Array>();

  static supports(r:DiscRequest) {
    return r.id==='saturn' && !!r.lens && !r.lens.nearPlane && Math.hypot(...r.lens.eye)<2.5;
  }
  constructor(r: DiscRequest, pixels: Uint8ClampedArray) {
    this.basis=r;
    this.key=signature(r);
    const {width,height}=discDimensions(r);
    this.side=width;
    this.height=height;
    // Only the main-thread software renderer retains this buffer. Its
    // ImageData is copied by putImageData, never transferred to a worker.
    this.pixels=new Uint32Array(pixels.buffer,pixels.byteOffset,width*height);
  }
  accepts(r:DiscRequest){
    if (!r.moving || !SaturnTurn.supports(r) || this.key!==signature(r))return false;
    const a=this.basis, lens=r.lens!;
    const forward=dot3(r.front,a.front);
    const edge=forward-(lens.halfWidth+Math.abs(lens.shiftX??0))*Math.abs(dot3(a.front,r.right))
      -(lens.halfHeight+Math.abs(lens.shiftY??0))*Math.abs(dot3(a.front,r.up));
    return forward>.85 && edge>.45 && this.wings.size<tileLimit;
  }

  private tile(x:number,y:number){
    const key=x+4096*y;
    const saved=this.wings.get(key);
    if(saved)return saved;
    // Only directions absent from the still need tracing. A one-texel
    // overlap shares the same rays on either side of a tile boundary.
    const half=(tileSide+1)*.5/density;
    const grid=paintFlightDisc({...this.basis,moving:true,size:tileSide+1,lens:{
      eye:this.basis.lens!.eye,halfWidth:half,halfHeight:half,
      shiftX:(x+.5)*span,shiftY:-(y+.5)*span,
    }});
    const pixels=new Uint32Array(grid.buffer);
    this.wings.set(key,pixels);
    return pixels;
  }
  draw(request:DiscRequest) {
    const {width,height}=discDimensions(request), lens=request.lens!;
    const output=new Uint32Array(width*height);
    const base=this.basis.lens!;
    const halfX=this.side/(2*base.halfWidth),halfY=this.height/(2*base.halfHeight);
    const ox=(this.side-1)/2-(base.shiftX??0)*halfX, oy=(this.height-1)/2+(base.shiftY??0)*halfY;
    const pitch=2*lens.halfWidth/width, step=2*lens.halfHeight/height;
    const firstX=(lens.shiftX??0)-lens.halfWidth+pitch*.5, firstY=(lens.shiftY??0)+lens.halfHeight-step*.5;
    const axis=(v:Vec3)=>{
      const x=dot3(v,request.right), y=dot3(v,request.up);
      return [dot3(v,request.front)-firstX*x-firstY*y,-pitch*x,step*y];
    };
    const [sx,dx,dy]=axis(this.basis.right), [tx,ex,ey]=axis(this.basis.up), [z,gx,gy]=axis(this.basis.front);
    let lastX=Infinity,lastY=Infinity, tile:Uint32Array | undefined;
    for(let j=0,k=0;j<height;j++){
      let u=sx+j*dy,v=tx+j*ey,w=z+j*gy;
      for(let i=0;i<width;i++,u+=dx,v+=ex,w+=gx,k++){
        const inverse=1/w, rx=-u*inverse, ry=v*inverse;
        const x=ox+rx*halfX,y=oy+ry*halfY;
        if(x>=0&&y>=0&&x<this.side-1&&y<this.height-1){
          output[k]=sample(this.pixels,this.side,x,y);
        }else{
          const a=Math.floor(rx/span),b=Math.floor(ry/span);
          if(a!==lastX||b!==lastY){
            tile=this.tile(a,b);lastX=a;lastY=b;
          }
          output[k]=sample(tile!,tileSide+1,Math.min(tileSide-1e-8,Math.max(0,rx*density-a*tileSide)),
            Math.min(tileSide-1e-8,Math.max(0,ry*density-b*tileSide)));
        }
      }
    }
    return {width,height,buffer:output.buffer,cloudTurn:true};
  }
}
