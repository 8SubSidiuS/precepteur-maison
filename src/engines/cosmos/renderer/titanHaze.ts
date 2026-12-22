import archive from './titan-haze.json';

export type TitanBand = 'visible' | '2005' | '2013';
export const titanRadiusKm = 2575.15;
export const titanCeilingKm = 650;
export const titanExtent = 1 + titanCeilingKm/titanRadiusKm;
const clamp = (x: number, lo=0, hi=1) => Math.max(lo,Math.min(hi,x));
const heightStep = 5, angleBins = 181, heightBins = 1+titanCeilingKm/heightStep;

export function titanExtinction(heightKm: number, band: TitanBand) {
  const profile = archive.profiles[band === '2013' ? '2013' : '2005'].logExtinction;
  // Deep near-UV limb retrievals saturate. Join at 400 km and continue the
  // lower aerosol column with DISR's representative 65 km density scale height.
  const h = clamp(heightKm,400,600);
  const index = (h-350)/5, i = Math.floor(index);
  const logBeta = profile[i] + (index-i)*(profile[Math.min(i+1,profile.length-1)]-profile[i]);
  const tail = heightKm < 400 ? Math.exp((400-Math.max(0,heightKm))/65)
    : Math.exp(-Math.max(0,heightKm-600)/18) * clamp((650-heightKm)/20);
  // Published retrievals give m^-1 at 338 nm. Visible extinction is illustrative.
  return 1000 * 10**logBeta * tail * (band === 'visible' ? .44 : 1);
}

// Precompute sunlight transmission through the same stratified atmosphere that
// the camera ray traverses. Rows are altitude, columns solar zenith cosine.
const optics = new Map<TitanBand,ReturnType<typeof buildTable>>();
function buildTable(band: TitanBand) {
  const rgba = new Uint8Array(heightBins*angleBins*4);
  const beta = Float64Array.from({length:heightBins},(_,i)=>titanExtinction(i*heightStep,band));
  const outer = titanRadiusKm + titanCeilingKm;
  for (let y=0;y<heightBins;y++) {
    const r=titanRadiusKm+y*heightStep;
    const packed=Math.round(65535*clamp((Math.log10(Math.max(1e-12,beta[y]))+12)/13));
    for (let x=0;x<angleBins;x++) {
      const mu=2*x/(angleBins-1)-1, along=r*mu, impact2=r*r-along*along;
      let trans=0;
      if (mu>=0 || impact2>titanRadiusKm**2) {
        const step=(Math.sqrt(Math.max(0,outer*outer-impact2))-along)/64;
        let depth=0;
        for(let k=0;k<64 && depth<11;k++) {
          const t=along+(k+.5)*step;
          const j=clamp((Math.sqrt(impact2+t*t)-titanRadiusKm)/heightStep,0,heightBins-1);
          const lo=Math.floor(j);
          depth+=step*(beta[lo]+(j-lo)*(beta[Math.min(lo+1,heightBins-1)]-beta[lo]));
        }
        trans=Math.exp(-depth);
      }
      const i=4*(y*angleBins+x);
      rgba[i]=Math.round(255*trans); rgba[i+1]=packed>>8; rgba[i+2]=packed&255; rgba[i+3]=255;
    }
  }
  return {width:angleBins,height:heightBins,rgba};
}
export function titanTable(band: TitanBand) {
  let table=optics.get(band);
  if(!table){table=buildTable(band);optics.set(band,table);}
  return table;
}

export function titanColumn(table: ReturnType<typeof titanTable>, mono:boolean,
  x:number,y:number,z:number,qx:number,qy:number,qz:number,eye:number,ground:number,
  sx:number,sy:number,sz:number,out:Float64Array,shadow?: (x:number,y:number,z:number)=>number) {
  out.fill(0);
  const a=qx*qx+qy*qy+qz*qz,b=x*qx+y*qy+z*qz,c=x*x+y*y+z*z;
  const det=b*b-a*(c-titanExtent*titanExtent);
  if(det<=0)return;
  const root=Math.sqrt(det),entry=Math.min(eye,(root-b)/a),step=(entry-Math.max(ground,(-root-b)/a))/48;
  if(step<=0)return;
  const len=Math.sqrt(a),mu=-(sx*qx+sy*qy+sz*qz)/len, g=.62;
  const phase=.38*.75*(1+mu*mu)+.62*(1-g*g)/(1+g*g-2*g*mu)**1.5;
  const km=step*len*titanRadiusKm, data=table.rgba;
  let trans=1;
  for(let k=0;k<48 && trans>.001;k++) {
    const t=entry-(k+.5)*step,px=x+t*qx,py=y+t*qy,pz=z+t*qz;
    const r=Math.hypot(px,py,pz), height=(r-1)*titanRadiusKm;
    const solar=(px*sx+py*sy+pz*sz)/r;
    const row=clamp(height/heightStep,0,heightBins-1), col=clamp((solar+1)*.5)*(angleBins-1);
    const i=Math.floor(row), j=Math.floor(col), stride=4*angleBins;
    const i0=i*stride, i1=Math.min(i+1,heightBins-1)*stride, j0=4*j, j1=4*Math.min(j+1,angleBins-1);
    const top=data[i0+j0]+(col-j)*(data[i0+j1]-data[i0+j0]);
    const bottom=data[i1+j0]+(col-j)*(data[i1+j1]-data[i1+j0]);
    const sun=(top+(row-i)*(bottom-top))/255;
    const first=256*data[i0+1]+data[i0+2], second=256*data[i1+1]+data[i1+2];
    const beta=10**(-12+13*(first+(row-i)*(second-first))/65535);
    const opacity=-Math.expm1(-beta*km), w=trans*opacity;
    const fill=.30*clamp((solar+.20)/1.20);
    const incident=(sun*phase+fill)*(shadow?shadow(px,py,pz):1);
    const high=clamp((height-220)/250), smooth=high*high*(3-2*high);
    out[0]+=w*incident*(mono?.78:.92-.32*smooth);
    out[1]+=w*incident*(mono?.78:.49+.22*smooth);
    out[2]+=w*incident*(mono?.78:.17+.70*smooth);
    trans*=1-opacity;
  }
  out[3]=1-trans;
}
