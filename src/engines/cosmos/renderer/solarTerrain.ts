import { galileoAtlas,galileoGain } from './europaIce';
import { isPlutoBody,type PlutoBody } from '../physics/plutoSystem';
import { parseNewHorizons } from './newHorizons';
import { parseVenusTerrain, type VenusRadar } from './venusSurvey';
import { parseTitanTerrain, type TitanAtlas } from './titanSurvey';
import { wundaSurface, type WundaModel } from './wundaSurface';
import ioSites from './ioSites.json';
import innerIceSites from './inner-ice-sites.json';
import type {InnerIceId} from './innerIceHeat';
import dioneTracks from './dione-tracks.json';
import { impactSites, isImpactMoon, type ImpactMoon } from './impactSites';
import {isUranianMoon,type UranianMoonId} from './uranianSites';
import { isMartianMoon, martianSites, type MartianMoonId } from './martianSites';
import {isShapedMoon, type ShapedMoonId} from './saturnSites';
import phobosPreview from './phobos-preview.json';
import deimosPreview from './deimos-preview.json';
import { verifiedTerrainAsset } from './terrainAsset';
import manifest from '../../../../public/cosmos/manifest.json';

import { patchValue, patchWeight, regionAt, type RadialShape, type TerrainPatch } from './radialShape';

export type TerrainBody = PlutoBody | 'enceladus' | 'io' | ImpactMoon | UranianMoonId | 'europa' | 'moon' | 'triton' | 'mercury' | 'mars' | MartianMoonId | ShapedMoonId;
export const isTerrainBody = (id: unknown): id is TerrainBody => isPlutoBody(id) || id==='enceladus' || id==='io' || isImpactMoon(id) || isUranianMoon(id) || id === 'europa' || id === 'moon' || id === 'triton' || id === 'mercury' || id === 'mars' || isShapedMoon(id) || isMartianMoon(id);
export type SurveyPlanet = PlutoBody | 'venus' | 'titan' | 'io' | ImpactMoon | UranianMoonId | 'europa' | 'moon' | 'triton' | MartianMoonId | 'mars' | 'mercury' | 'enceladus' | ShapedMoonId;
export const isSurveyPlanet = (id: string): id is SurveyPlanet => isPlutoBody(id) || id==='venus' || id==='titan' || id==='io' || isImpactMoon(id) || isUranianMoon(id) || id === 'europa' || id === 'moon' || id === 'triton' || id === 'mars' || id === 'mercury' || id === 'enceladus' || isShapedMoon(id) || isMartianMoon(id);
export interface SolarSlopes {
  id: SurveyPlanet;
  titan?: TitanAtlas;
  venus?: VenusRadar;
  shape?:RadialShape;
  mdisSpectrum?: Uint8Array<ArrayBuffer>; // 1024 × 512, interleaved 430/480/560/630/750 nm
  tesAlbedo?: Uint8Array<ArrayBuffer>; // 2880 × 1440 TES native codes, 0.06 + code × 0.26/255
  waterBand?: Uint8Array<ArrayBuffer>; // Rhea VIMS, 720 × 360, zero marks missing coverage
  coverage?: {width:number;height:number;bytes:Uint8Array<ArrayBuffer>};
  colour?: {width:number;height:number;rgb:Uint8ClampedArray<ArrayBuffer>};
  detail?: {width:number;height:number;bounds: [number,number,number,number];bytes:Uint8Array<ArrayBuffer>};
  albedo?: {width?:number;height?:number;values:Uint16Array<ArrayBuffer>;median:number;unit?:number};
  width: number;
  height: number;
  bytes: Uint8Array<ArrayBuffer>;
}
const requests = new Map<SurveyPlanet, Promise<SolarSlopes>>();
const installed = new Map<string, SolarSlopes>();
export const getSolarSlopes = (id: string) => installed.get(id);
const previews = new Map<MartianMoonId,SolarSlopes>();
export function renderSolarSlopes(id:string, model?: WundaModel) {
  const hd=getSolarSlopes(id);
  if(hd && model && id === 'umbriel')return wundaSurface(hd,model);
  if(hd || !isMartianMoon(id))return hd;
  let coarse=previews.get(id);
  if(!coarse){
    const source=id==='phobos' ? phobosPreview : deimosPreview;
    const buffer=Uint8Array.from(atob(source.data),c=>c.charCodeAt(0));
    const width=128,height=64,offset=width*height*2;
    coarse={id,width,height,bytes:buffer.subarray(0,offset),shape:{width,height,
      min:source.min,max:source.max,bytes:buffer.subarray(offset)}};
    previews.set(id,coarse);
  }
  return coarse;
}
const listeners = new Set<(survey: SolarSlopes) => void>();
export function observeSolarSlopes(id: SurveyPlanet, receive: (survey: SolarSlopes) => void) {
  const listener = (survey: SolarSlopes) => { if (survey.id===id) receive(survey); };
  listeners.add(listener);
  return () => {listeners.delete(listener);};
}
export function installSolarSlopes(survey: SolarSlopes) {
  if(installed.get(survey.id)===survey)return;
  installed.set(survey.id,survey);
  for(const notify of listeners)notify(survey);
}

function restoreRows(buffer:ArrayBuffer, start:number, width:number, height:number, channels:number) {
  const stride = width * channels;
  const bytes = new Uint8Array(buffer,start,stride*height);
  for (let row=0; row<bytes.length; row+=stride) {
    for (let i=row+channels; i<row+stride; i++) bytes[i]+=bytes[i-channels];
  }
  return start+bytes.length;
}

// Returned fields share the supplied buffer. Expand predictive rows in place to
// keep peak memory bounded on phones, then mark it decoded for subsequent reads.
function parseEuropaTerrain(buffer:ArrayBuffer):SolarSlopes {
  const h=new DataView(buffer),width=512,height=256,grid=width*height*2;
  const sizes=[[642,133],[156,144],[218,90],[506,351],[196,132]];
  const colourBytes=4096*2048*3;
  const end=16+2*grid+sizes.reduce((sum,[w,h])=>sum+20+w*h*4,0);
  const format=h.getUint32(0);
  const extended=format===0x45555233 || format===0x45555234;
  const detailWidth=extended?galileoAtlas.width:980, detailHeight=extended?galileoAtlas.height:660;
  if(h.byteLength!==end+colourBytes+detailWidth*detailHeight || (!extended && format!==0x45555231 && format!==0x45555232) ||
     h.getUint16(4,true)!==width || h.getUint16(6,true)!==height) throw Error('Relevés Galileo incomplets');
  const min=h.getFloat32(8,true),max=h.getFloat32(12,true);
  if(!(min>.99 && min<1 && max>1 && max<1.01))throw Error('Rayons d’Europe invalides');
  let pos=16+2*grid;
  const regions=sizes.map(([w,hh])=>{
    const bounds:[number,number,number,number]=[h.getFloat32(pos+4,true),h.getFloat32(pos+8,true),h.getFloat32(pos+12,true),h.getFloat32(pos+16,true)];
    if(h.getUint16(pos,true)!==w || h.getUint16(pos+2,true)!==hh || !bounds.every(v=>Number.isFinite(v)&&v>=0&&v<=1) ||
       bounds[2]<=0 || bounds[3]<=0 || bounds[0]+bounds[2]>1 || bounds[1]+bounds[3]>1)throw Error('Emprise Galileo invalide');
    const bytes=new Uint8Array(buffer,pos+20,w*hh*4);pos+=20+bytes.length;
    return {width:w,height:hh,bounds,bytes};
  });
  if(format===0x45555231 || format===0x45555233){restoreRows(buffer,end,4096,2048,3);h.setUint32(0,format+1);}
  return {id:'europa',width,height,bytes:new Uint8Array(buffer,16,grid),
    shape:{width,height,min,max,regions,bytes:new Uint8Array(buffer,16+grid,grid)},
    detail:{width:detailWidth,height:detailHeight,bounds:extended?[0,0,0,0]:regions[4].bounds,bytes:new Uint8Array(buffer,end+colourBytes)},
    colour:{width:4096,height:2048,rgb:new Uint8ClampedArray(buffer,end,colourBytes)}};
}

// Registered local fields share the same height/slope/optical layout. Io
// also carries a global triaxial height field and a stereo coverage mask.
function parseJovianTerrain(id:ImpactMoon|'io',buffer:ArrayBuffer):SolarSlopes {
  const header=new DataView(buffer), io=id==='io';
  const magic=io ? 0x494f5631 : id==='ganymede'?0x47414e31:0x43414c31;
  const format=header.byteLength>=20?header.getUint32(0):0;
  const fullResolution=format===magic+2 || format===magic+3;
  // IOV1 stores the seven original sites. IOV3 adds the Galileo regions.
  const count=io ? (fullResolution ? ioSites.length : 7) : impactSites(id).length;
  const limit=fullResolution ? 2048 : 640;
  if((!fullResolution && format!==magic && format!==magic+1) ||
    (io ? header.getUint16(4,true)!==4096 || header.getUint16(6,true)!==2048 :
    header.getUint16(4,true)!==count || header.getUint16(6,true)!==4096 || header.getUint16(8,true)!==2048))
    throw Error('Relevé des cratères incomplet');
  const min=header.getFloat32(io?8:12,true),max=header.getFloat32(io?12:16,true);
  if(!(min>.99 && min<1 && max>1 && max<(io?1.02:1.01)))throw Error('Rayons du relevé invalides');
  const width=io?4096:1,height=io?2048:1,grid=width*height*2;
  let offset=io?16+2*grid+1024*512:20;
  const regions=Array.from({length:count},()=>{
    if(offset+20>buffer.byteLength)throw Error('Emprise du cratère incomplète');
    const width=header.getUint16(offset,true),height=header.getUint16(offset+2,true);
    const bounds:[number,number,number,number]=[0,1,2,3].map(i=>header.getFloat32(offset+4+i*4,true)) as [number,number,number,number];
    const [x,y,w,h]=bounds, pixels=width*height;
    if(width<2 || height<2 || width>limit || height>limit || !(x>=0 && y>=0 && w>0 && h>0 && x+w<=1 && y+h<=1) ||
       offset+20+6*pixels>buffer.byteLength)throw Error('Grille du cratère invalide');
    offset+=20;
    const bytes=new Uint8Array(buffer,offset,pixels*4), optics=new Uint8Array(buffer,offset+pixels*4,pixels*2);
    offset+=6*pixels;
    return {width,height,bounds,bytes,optics};
  });
  if(offset+4096*2048*3!==buffer.byteLength)throw Error('Matériau de la lune incomplet');
  if(format===magic || format===magic+2){
    if(fullResolution)for(const region of regions){
      restoreRows(buffer,region.bytes.byteOffset,region.width,region.height,4);
      restoreRows(buffer,region.optics.byteOffset,region.width,region.height,2);
    }
    if(io){restoreRows(buffer,16,width,height,2);restoreRows(buffer,16+grid,width,height,2);}
    restoreRows(buffer,offset,4096,2048,3);header.setUint32(0,format+1);
  }
  return {id,width,height,bytes:io?new Uint8Array(buffer,16,grid):new Uint8Array([128,128]),
    ...(io && {coverage:{width:1024,height:512,bytes:new Uint8Array(buffer,16+2*grid,1024*512)}}),
    shape:{width,height,min,max,regions,bytes:io?new Uint8Array(buffer,16+grid,grid):new Uint8Array([128,0])},
    colour:{width:4096,height:2048,rgb:new Uint8ClampedArray(buffer,offset)}};
}

// Global physical radii and slopes, followed by the single-channel clear-filter material.
function parseEnceladusTerrain(buffer: ArrayBuffer): SolarSlopes {
  const h = new DataView(buffer);
  const width = 4096, height = 2048, pixels = width * height;
  const capOffset=16+5*pixels, capHeight=560, detailHeight=1120;
  const detailOffset=capOffset+width*capHeight*4;
  const code=h.getUint32(0), spc=code===0x454e4333 || code===0x454e4334;
  const stripOffset=detailOffset+width*detailHeight, stripWidth=2240, stripHeight=2520;
  if (buffer.byteLength !== stripOffset+(spc ? stripWidth*stripHeight*4 : 0) || h.getUint16(4,true) !== width || h.getUint16(6,true) !== height)
    throw Error('Topographie d’Encelade incomplète');
  const min = h.getFloat32(8,true), max = h.getFloat32(12,true);
  if (!(min > .96 && min < .98 && max > 1 && max < 1.03)) throw Error('Rayons d’Encelade invalides');
  if (code === 0x454e4331 || code === 0x454e4333) {
    let pos = restoreRows(buffer,16,width,height,2);
    pos = restoreRows(buffer,pos,width,height,2);
    pos=restoreRows(buffer,pos,width,height,1);
    pos=restoreRows(buffer,pos,width,capHeight,4);
    pos=restoreRows(buffer,pos,width,detailHeight,1);
    if(spc)restoreRows(buffer,pos,stripWidth,stripHeight,4);
    h.setUint32(0,code+1);
  }
  const bytes = new Uint8Array(buffer,16,2*pixels);
  const heights = new Uint8Array(buffer,16+2*pixels,2*pixels);
  const optical = new Uint8Array(buffer,16+4*pixels,pixels);
  const rgb = new Uint8ClampedArray(3*pixels);
  for (let i=0; i<pixels; i++) {
    rgb[3*i] = optical[i]-3;
    rgb[3*i+1] = optical[i];
    rgb[3*i+2] = optical[i]+3;
  }
  function polarMean(row:number) {
    let sum=0;
    for(let x=0; x<width; x++) {
      const k=2*(row*width+x);
      sum+=heights[k]*256+heights[k+1];
    }
    return sum/width;
  }
  const bounds:[number,number,number,number]=[0,155/180,1,25/180];
  const cap={bounds,width,height:capHeight,bytes:new Uint8Array(buffer,capOffset,width*capHeight*4)};
  const strip:TerrainPatch | undefined = spc ? {
    width:stripWidth,height:stripHeight,bounds:[109/360,162/180,64/360,14/180],
    bytes:new Uint8Array(buffer,stripOffset,stripWidth*stripHeight*4),
  } : undefined;
  return {id:'enceladus',width,height,bytes,shape:{width,height,min,max,bytes:heights,
    poles:[polarMean(0),polarMean(height-1)],patch:strip ?? cap, surroundings:strip ? cap : undefined},
    detail:{bounds,width,height:detailHeight,bytes:new Uint8Array(buffer,detailOffset)},colour:{width,height,rgb}};
}

// Physical Q512 surface plus georeferenced 154 m clear-filter strips along the faults.
function parseCassiniIceTerrain(id:InnerIceId|'dione',buffer: ArrayBuffer): SolarSlopes {
  const h=new DataView(buffer), width=3072, height=1536, grid=2*width*height;
  const header=16, colourSize=4096*2048*3;
  if(buffer.byteLength<header+2*grid+colourSize || h.getUint16(4,true)!==width || h.getUint16(6,true)!==height)
    throw Error('Topographie du satellite incomplète');
  const min=h.getFloat32(8,true), max=h.getFloat32(12,true);
  if(!(min>(id==='mimas'?.90:.96) && min<1 && max>1 && max<(id==='mimas'?1.06:1.04)))throw Error('Rayons du satellite invalides');
  const predictive=h.getUint8(3)===49;
  const sites=id==='dione'?dioneTracks:innerIceSites[id].sites;
  const ppd=id==='dione'?64:innerIceSites[id].ppd;
  let pos=header+2*grid;
  const regions=sites.map(site=>{
    if(pos+20>buffer.byteLength-colourSize)throw Error('Relevé de la faille incomplet');
    const w=h.getUint16(pos,true), hh=h.getUint16(pos+2,true);
    const [west,north,east,south]=site.bounds;
    const actual:[number,number,number,number]=[0,1,2,3].map(i=>h.getFloat32(pos+4+i*4,true)) as [number,number,number,number];
    const expected=[(west+180)/360,(90-north)/180,(east-west)/360,(north-south)/180];
    if(w!==ppd*(east-west) || hh!==ppd*(north-south) || !expected.every((v,i)=>Math.abs(v-actual[i])<1e-7) ||
      pos+20+5*w*hh>buffer.byteLength-colourSize)throw Error('Emprise du relevé invalide');
    pos+=20;
    const bytes=new Uint8Array(buffer,pos,4*w*hh);
    const optics=new Uint8Array(2*w*hh);
    const opticalStart=pos+bytes.length;
    if(predictive){restoreRows(buffer,pos,w,hh,4);restoreRows(buffer,opticalStart,w,hh,1);}
    const values=new Uint8Array(buffer,opticalStart,w*hh);
    for(let i=0;i<values.length;i++){optics[2*i]=values[i];optics[2*i+1]=255;}
    pos=opticalStart+values.length;
    return {width:w,height:hh,bounds:actual,bytes,optics};
  });
  if(pos+colourSize!==buffer.byteLength)throw Error('Matériau du satellite incomplet');
  if(predictive){
    restoreRows(buffer,header,width,height,2);
    restoreRows(buffer,header+grid,width,height,2);
    restoreRows(buffer,pos,4096,2048,3);
    h.setUint8(3,50);
  }
  const radii=new Uint8Array(buffer,header+grid,grid);
  const poles:[number,number]=[0,0];
  for(let i=0;i<width;i++){
    const a=2*i,b=grid-2*width+a;
    poles[0]+=(256*radii[a]+radii[a+1])/width;
    poles[1]+=(256*radii[b]+radii[b+1])/width;
  }
  return {id,width,height,bytes:new Uint8Array(buffer,header,grid),
    shape:{width,height,min,max,poles,bytes:radii,regions},colour:{width:4096,height:2048,rgb:new Uint8ClampedArray(buffer,pos)}};
}

// Two close-range grids overlay the broad Schenk SG-PC terrain. All three
// use the same physical radius encoding so collision, slopes and shadows agree.
function parseTritonTerrain(buffer: ArrayBuffer): SolarSlopes {
  const header = new DataView(buffer),
    width = 1024,
    height = 512;
  const grid = width * height * 2,
    colourSize = 4096 * 2048 * 3;
  const fields = [
    [900, 600, -28, 40, 90, 60],
    [1380, 1140, -18.5, 32, 23, 19],
    [1500, 1320, 22.5, 29, 25, 22],
  ];
  const length = 16 + 2 * grid + colourSize + fields.reduce((n, [w, h]) => n + 20 + 4 * w * h, 0);
  if (
    buffer.byteLength !== length ||
    header.getUint16(4, true) !== width ||
    header.getUint16(6, true) !== height
  )
    throw Error('Relevé de Triton incomplet');
  const min = header.getFloat32(8, true),
    max = header.getFloat32(12, true);
  if (
    Math.abs(min - (1 - 900 / 1352600)) > 1e-7 ||
    Math.abs(max - (1 + 900 / 1352600)) > 1e-7 ||
    !Number.isFinite(min + max)
  )
    throw Error('Rayons du relief de Triton invalides');
  let pos = 16 + 2 * grid;
  const patches = fields.map(([w, h, west, north, span, latitude]) => {
    const bounds: [number, number, number, number] = [
      (west + 180) / 360,
      (90 - north) / 180,
      span / 360,
      latitude / 180,
    ];
    if (
      header.getUint16(pos, true) !== w ||
      header.getUint16(pos + 2, true) !== h ||
      !bounds.every((v, i) => Math.abs(header.getFloat32(pos + 4 + 4 * i, true) - v) < 1e-7)
    )
      throw Error('Emprise du relief de Triton invalide');
    const bytes = new Uint8Array(buffer, pos + 20, w * h * 4);
    pos += 20 + bytes.length;
    return { width: w, height: h, bounds, bytes };
  });
  if (header.getUint8(3) === 49) {
    restoreRows(buffer, 16, width, height, 2);
    restoreRows(buffer, 16 + grid, width, height, 2);
    for (const p of patches) restoreRows(buffer, p.bytes.byteOffset, p.width, p.height, 4);
    restoreRows(buffer, pos, 4096, 2048, 3);
    header.setUint8(3, 50);
  }
  const [surroundings, ...regions] = patches;
  return {
    id: 'triton',
    width,
    height,
    bytes: new Uint8Array(buffer, 16, grid),
    shape: { width, height, min, max, bytes: new Uint8Array(buffer, 16 + grid, grid), surroundings, regions },
    colour: { width: 4096, height: 2048, rgb: new Uint8ClampedArray(buffer, pos, colourSize) },
  };
}

export function parseSolarSlopes(id: SurveyPlanet, buffer: ArrayBuffer): SolarSlopes {
  if(isPlutoBody(id))return parseNewHorizons(id,buffer);
  if(id==='titan')return parseTitanTerrain(buffer);
  if(id==='venus')return parseVenusTerrain(buffer);
  if(id==='io' || isImpactMoon(id))return parseJovianTerrain(id,buffer);
  if(id==='europa')return parseEuropaTerrain(buffer);
  const h = new DataView(buffer);
  if (buffer.byteLength < 8) throw Error('Champ de pentes incomplet');
  if(id==='triton' && [0x54525431,0x54525432].includes(h.getUint32(0)))return parseTritonTerrain(buffer);
  const tag=h.getUint32(0)>>>8;
  if((h.getUint8(3)===49 || h.getUint8(3)===50) && ((id==='dione' && tag===0x44494f) || (id==='mimas' && tag===0x4d494d) || (id==='tethys' && tag===0x544554)))return parseCassiniIceTerrain(id,buffer);
  if (id==='enceladus' && [0x454e4331,0x454e4332,0x454e4333,0x454e4334].includes(h.getUint32(0))) return parseEnceladusTerrain(buffer);
  const arielHd = id === 'ariel' && h.getUint32(0) === 0x41524c31;
  const messina = id === 'titania' && h.getUint32(0) === 0x54495431;
  const opticalHdWidth = arielHd ? 3600 : messina ? 1720 : 0;
  const inverness = id === 'miranda' && h.getUint32(0) === 0x4d495231;
  const rheaHd = id === 'rhea' && (h.getUint32(0) >>> 8) === 0x524845 && [49,50].includes(h.getUint8(3));
  const iapetusHd = id === 'iapetus' && tag === 0x494150 && [49,50,51,52].includes(h.getUint8(3));
  const crossingRelief=iapetusHd && h.getUint8(3)>=51;
  const marsHd = id === 'mars' && tag === 0x4d4152 && [49,50].includes(h.getUint8(3));
  const marsRelief = marsHd || (id === 'mars' && h.getUint32(0) === 0x53485032);
  const mercuryHd=id==='mercury' && tag===0x4d4552 && [49,50].includes(h.getUint8(3));
  const mercuryRelief=mercuryHd || (id==='mercury' && h.getUint32(0)===0x53485032);
  const irregular = isMartianMoon(id);
  const martianHd = irregular && tag === (id === 'phobos' ? 0x504842 : 0x444549) && [49,50].includes(h.getUint8(3));
  const uranian = isUranianMoon(id);
  const lunar = id === 'moon';
  const lunarHd = lunar && [0x53485037, 0x53485038].includes(h.getUint32(0));
  const lunarColourWidth = lunarHd ? 4096 : 2048;
  const predictive = lunar && [0x53485036, 0x53485037].includes(h.getUint32(0));
  const hasSurroundings = mercuryHd || crossingRelief || lunarHd || predictive || (lunar && h.getUint32(0) === 0x53485035);
  const broadWidth=mercuryHd || crossingRelief ? 2048 : 1536, broadHeight=crossingRelief?640:1536;
  const measuredShape = lunar || uranian || id==='triton' || mercuryRelief || irregular || isShapedMoon(id) || marsRelief;
  const header = measuredShape ? 20 : 8;
  const regional = lunar || id==='triton' || mercuryRelief || marsRelief || id === 'rhea' || id === 'iapetus';
  const patchWidth = lunar ? 1536 : id==='triton' ? 900 : marsRelief || id === 'iapetus' ? 2048 : 1024;
  const patchHeight = lunar ? 1536 : id==='triton' ? 600 : mercuryRelief ? 768 : marsRelief ? 2048 : id === 'iapetus' ? 768 : 1024;
  const magic = opticalHdWidth || inverness || martianHd || lunarHd || mercuryHd || marsHd || rheaHd || iapetusHd ? h.getUint32(0) : predictive ? 0x53485036 : hasSurroundings ? 0x53485035 : lunar ? 0x53485034 : uranian || irregular ? 0x53485033 : regional ? 0x53485032 : measuredShape ? 0x53485031 : 0x534c5031;
  if (h.byteLength < header || h.getUint32(0) !== magic) throw Error('Champ de pentes inconnu');
  const width = h.getUint16(4, true), height = h.getUint16(6, true);
  const radiusWidth = lunarHd ? 4096 : lunar ? 2880 : id==='miranda' ? 3072 : uranian ? 1536 : id==='triton' ? 1024 : mercuryRelief ? 3840 : irregular ? martianSites[id].grid : marsRelief ? 2880 : regional ? 2048 : 1024;
  const globalEnd = header + width*height*2 + (measuredShape ? radiusWidth*radiusWidth : 0);
  const slopeWidth = lunarHd || uranian || id==='triton' || irregular || mercuryRelief ? radiusWidth : 2880;
  const stickneyBytes = martianHd && id==='phobos' ? 20+6*2048*1536 : 0;
  const albedoSize=opticalHdWidth ? 12+opticalHdWidth*opticalHdWidth : martianHd ? 12+radiusWidth*radiusWidth+stickneyBytes : mercuryHd ? 4096*2048*3+1024*512*5+broadWidth*broadHeight : marsHd ? 4096*2048*3+2880*1440 : iapetusHd ? 4096*2048*3+3776*648 : rheaHd ? 4096*2048*3+720*360+928*928 : lunar ? lunarColourWidth*lunarColourWidth/2*3 : uranian || irregular ? 12+960*480*2 : 0;
  const craterPixels = 2048 * 1536;
  const craterSize = 20 + 6 * craterPixels;
  const lunarRegionsSize = lunarHd ? 2 * craterSize : 0;
  if (width !== slopeWidth || height !== slopeWidth/2 || buffer.byteLength !== globalEnd + albedoSize + (inverness ? 20+640*320*5 : messina ? 20+720*480*4 : 0) + lunarRegionsSize + (hasSurroundings ? 20+broadWidth*broadHeight*4 : 0) + (regional ? 20+patchWidth*patchHeight*4 : 0))
    throw Error('Topographie incomplète');
  if (predictive) {
    let next=restoreRows(buffer,header,width,height,2);
    next=restoreRows(buffer,next,width,height,2);
    next=restoreRows(buffer,next+20,patchWidth,patchHeight,4);
    next=restoreRows(buffer,next+20,1536,1536,4);
    if (lunarHd) {
      for (let site=0; site<2; site++) {
        next=restoreRows(buffer,next+20,2048,1536,4);
        next=restoreRows(buffer,next,2048,1536,2);
      }
    }
    restoreRows(buffer,next,lunarColourWidth,lunarColourWidth/2,3);
    h.setUint32(0,lunarHd ? 0x53485038 : 0x53485035);
  }
  if(martianHd && h.getUint8(3)===49){
    restoreRows(buffer,header,width,height,2);
    restoreRows(buffer,header+width*height*2,width,height,2);
    let end=restoreRows(buffer,globalEnd+12,width,height,2);
    if(stickneyBytes){
      end=restoreRows(buffer,end+20,2048,1536,4);
      restoreRows(buffer,end,2048,1536,2);
    }
    h.setUint8(3,50);
  }
  const bytes=new Uint8Array(buffer,header,width*height*2);
  if (!measuredShape) return { id,width,height,bytes };
  const sw=h.getUint16(8,true), sh=h.getUint16(10,true), min=h.getFloat32(12,true),max=h.getFloat32(16,true);
  if(sw!==radiusWidth || sh!==radiusWidth/2 || !(min>(irregular ? .6 : .78) && min<1 && max>1 && max<(irregular ? martianSites[id].outer : 1.08)))throw Error('Forme du terrain invalide');
  const shape: RadialShape = {width:sw,height:sh,min,max,bytes:new Uint8Array(buffer,header+bytes.byteLength,sw*sh*2)};
  // Close the unsampled half-cell at either pole with a single radius.
  // All original grid centres keep their measured heights.
  const meanRow = (row: number) => {
    let sum = 0;
    for (let col=0; col<sw; col++) {
      const i = 2*(row*sw+col);
      sum += shape.bytes[i]*256 + shape.bytes[i+1];
    }
    return sum/sw;
  };
  shape.poles = [meanRow(0),meanRow(sh-1)];
  function readPatch(start: number, expectedWidth: number, expectedHeight: number) {
    const pw = h.getUint16(start,true), ph = h.getUint16(start+2,true);
    const bounds: [number,number,number,number] = [
      h.getFloat32(start+4,true), h.getFloat32(start+8,true), h.getFloat32(start+12,true), h.getFloat32(start+16,true)
    ];
    if(pw!==expectedWidth || ph!==expectedHeight || !bounds.every(n=>Number.isFinite(n)&&n>=0&&n<=1) || bounds[2]<=0 || bounds[3]<=0 || bounds[0]+bounds[2]>1 || bounds[1]+bounds[3]>1)throw Error('Relief régional invalide');
    return {width:pw,height:ph,bounds,bytes:new Uint8Array(buffer,start+20,pw*ph*4)};
  }
  if(regional) shape.patch=readPatch(globalEnd,patchWidth,patchHeight);
  if(hasSurroundings) shape.surroundings=readPatch(globalEnd+20+patchWidth*patchHeight*4,broadWidth,broadHeight);
  if (mercuryHd) {
    const colourStart = buffer.byteLength-albedoSize, spectrumStart=colourStart+4096*2048*3;
    const detailStart=spectrumStart+1024*512*5, region=shape.surroundings!;
    const expected=[188/360,28/180,18/360,8/180];
    if (!expected.every((n,i)=>Math.abs(n-region.bounds[i])<1e-7)) throw Error('Emprise de Hokusai invalide');
    if (h.getUint8(3)===49) {
      restoreRows(buffer,region.bytes.byteOffset,broadWidth,broadHeight,4);
      restoreRows(buffer,colourStart,4096,2048,3);
      restoreRows(buffer,spectrumStart,1024,512,5);
      restoreRows(buffer,detailStart,broadWidth,broadHeight,1);
      h.setUint8(3,50);
    }
    return {id,width,height,bytes,shape,
      colour:{width:4096,height:2048,rgb:new Uint8ClampedArray(buffer,colourStart,spectrumStart-colourStart)},
      mdisSpectrum:new Uint8Array(buffer,spectrumStart,detailStart-spectrumStart),
      detail:{width:broadWidth,height:broadHeight,bounds:region.bounds,bytes:new Uint8Array(buffer,detailStart)}};
  }
  if (marsHd) {
    const start = buffer.byteLength - albedoSize;
    const end = start + 4096*2048*3;
    if (h.getUint8(3) === 49) {
      restoreRows(buffer, start, 4096, 2048, 3);
      restoreRows(buffer, end, width, height, 1);
      h.setUint8(3, 50);
    }
    return {id, width, height, bytes, shape, tesAlbedo: new Uint8Array(buffer, end),
      colour: {width:4096, height:2048, rgb:new Uint8ClampedArray(buffer, start, end-start)}};
  }
  if(rheaHd || iapetusHd){
    const start=buffer.byteLength-albedoSize;
    const band=start+4096*2048*3;
    const code=h.getUint8(3);
    if(code===49 || code===51){restoreRows(buffer,start,4096,2048,3);h.setUint8(3,code+1);}
    const colour={width:4096,height:2048,rgb:new Uint8ClampedArray(buffer,start,band-start)};
    if(iapetusHd)return {id,width,height,bytes,shape,colour,
      detail:{width:3776,height:648,bounds:[.5+112/360,80/180,116/360,20/180],bytes:new Uint8Array(buffer,band)}};
    return {id,width,height,bytes,shape,colour,
      waterBand:new Uint8Array(buffer,band,720*360),
      detail:{width:928,height:928,bounds:[54/360,88/180,28/360,28/180],bytes:new Uint8Array(buffer,band+720*360)}};
  }
  if(lunar){
    if (lunarHd) {
      const start = buffer.byteLength - albedoSize - lunarRegionsSize;
      shape.regions = [[160/360,127/180,18/360,12/180],[152/360,74/180,16/360,12/180]].map((bounds,index)=>{
        const offset = start + index*craterSize;
        const region = readPatch(offset,2048,1536);
        if (!bounds.every((value,i)=>Math.abs(value-region.bounds[i])<1e-7)) throw Error('Emprise du cratère lunaire invalide');
        return {...region,optics:new Uint8Array(buffer,offset+20+4*craterPixels,2*craterPixels)};
      });
    }
    const rgb = new Uint8ClampedArray(buffer, buffer.byteLength-albedoSize, albedoSize);
    return {id,width,height,bytes,shape,colour:{width:lunarColourWidth,height:lunarColourWidth/2,rgb}};
  }
  if(uranian || irregular){
    const start=globalEnd;
    const median=h.getFloat32(start+8,true);
    const wide = id === 'umbriel' && h.getUint32(start) === 0x414c4232;
    const opticalWidth=opticalHdWidth || (martianHd ? width : 960), opticalHeight=opticalWidth/2;
    if(h.getUint32(start)!==(opticalHdWidth ? 0x414c4233 : wide ? 0x414c4232 : 0x414c4231) || h.getUint16(start+4,true)!==opticalWidth ||
       h.getUint16(start+6,true)!==opticalHeight || !(median>0 && median<1))throw Error('Photométrie du satellite invalide');
    const values=new Uint16Array(buffer,start+12,opticalWidth*opticalHeight);
    if (messina) {
      const patch = readPatch(start + 12 + values.byteLength, 720, 480);
      const expected = [137/360, 102/180, 42/360, 31/180];
      if (!patch.bounds.every((n,i) => Math.abs(n-expected[i]) < 1e-7))
        throw Error('Emprise du relief de Messina invalide');
      shape.patch = patch;
    }
    if (inverness) {
      const patch = readPatch(start + 12 + values.byteLength, 640, 320);
      const expected = [145/360, 138/180, 29/360, 10/180];
      if (!patch.bounds.every((n, i) => Math.abs(n - expected[i]) < 1e-7))
        throw Error('Emprise du relief d’Inverness invalide');
      shape.patch = patch;
      const detail = {width:patch.width, height:patch.height, bounds:patch.bounds,
        bytes:new Uint8Array(buffer, patch.bytes.byteOffset + patch.bytes.byteLength, patch.width*patch.height)};
      return {id, width, height, bytes, shape, detail, albedo:{width:opticalWidth,height:opticalHeight,values,median,unit:1e-5}};
    }
    if(stickneyBytes){
      const pos=start+12+values.byteLength;
      const region=readPatch(pos,2048,1536);
      const expected=[92/360,56/180,82/360,66/180];
      if(!expected.every((v,i)=>Math.abs(region.bounds[i]-v)<1e-7))throw Error('Emprise de Stickney invalide');
      shape.regions=[{...region,optics:new Uint8Array(buffer,pos+20+region.bytes.byteLength,2048*1536*2)}];
    }
    return {id,width,height,bytes,shape,albedo:{width:opticalWidth,height:opticalHeight,values,median,unit:opticalHdWidth ? 1e-4 : wide ? 2e-5 : 1e-5}};
  }
  return {id,width,height,bytes,shape};
}
export function surveyEntry(id:SurveyPlanet) {
  const stem='/cosmos/models/'+id;
  for(const suffix of ['-terrain-v3.bin','-terrain-v2.bin','-optics-v2.bin','-slopes-v1.bin','-terrain-v1.bin']){
    const entry=manifest.entries.find(record=>record.path===stem+suffix);
    if(entry)return entry;
  }
  throw Error('Relevé de surface absent du manifeste');
}
export function loadSolarSlopes(id: SurveyPlanet) {
  let promise = requests.get(id);
  if (!promise) {
    promise = Promise.resolve().then(() => verifiedTerrainAsset(surveyEntry(id).path))
      .then(async (packed) => {
        const raw = await new Response(
          new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip')),
        ).arrayBuffer();
        const field=parseSolarSlopes(id,raw);
        installSolarSlopes(field);
        return field;
      })
      .catch((error) => {
        requests.delete(id);
        throw error;
      });
    requests.set(id, promise);
  }
  return promise;
}
// Apply registered optical detail only when the projected footprint resolves it.
export function applySurveyDetail(field:SolarSlopes,u:number,v:number,pixel:Float32Array,metres:number) {
  const detail=field.detail;
  if (field.id==='europa' && detail?.width===galileoAtlas.width) {
    const gain=galileoGain(detail.bytes,u,v,metres);
    const dark=Math.min(1,Math.max(0,(.84-pixel[1]*gain/255)/.32));
    pixel[0]*=gain*(.967+.105*dark);
    pixel[1]*=gain;
    pixel[2]*=gain*(1.066-.146*dark);
    return;
  }
  const regional = field.id === 'rhea' || field.id === 'iapetus' || field.id === 'miranda';
  const limit = field.id==='mercury' ? 4000 : regional ? 1400 : 240, full = field.id==='mercury' ? 800 : regional ? 400 : 40;
  if(!detail || metres>=limit) return;
  const [left,top,w,h]=detail.bounds;
  const offset = u-left;
  const s=(offset-Math.floor(offset))/w,t=(v-top)/h;
  if(s<=0 || t<=0 || s>=1 || t>=1)return;
  const x=Math.max(0,Math.min(detail.width-1,s*detail.width-.5));
  const y=Math.max(0,Math.min(detail.height-1,t*detail.height-.5));
  const col=Math.floor(x),row=Math.floor(y),next=Math.min(detail.width-1,col+1);
  const upper=row*detail.width,lower=Math.min(detail.height-1,row+1)*detail.width;
  const a=x-col,b=y-row,bytes=detail.bytes;
  const value=(1-b)*((1-a)*bytes[upper+col]+a*bytes[upper+next])+b*((1-a)*bytes[lower+col]+a*bytes[lower+next]);
  const blend=Math.min(1,40*Math.min(s,1-s,t,1-t))*Math.max(0,Math.min(1,(limit-metres)/(limit-full)));
  const gain=1+blend*(value/128-1);
  for(let channel=0;channel<3;channel++)pixel[channel]*=gain;
}
// Bilinear tangent slopes, shared orientation and encoding with the GPU sampler.
// One display-slope unit per 100 codes. Each survey declares its vertical gain in the manifest.
export function sampledSlopes(field: SolarSlopes, x: number, y: number, z: number, pixel: Float32Array) {
  const { width, height, bytes } = field;
  const u = (0.5 + Math.atan2(y, x) / (2 * Math.PI)) * width - 0.5;
  const normV=0.5-Math.asin(Math.max(-1,Math.min(1,z)))/Math.PI;
  const v=Math.max(0,Math.min(height-1,normV*height-.5));
  const west = Math.floor(u),
    north = Math.floor(v),
    a = u - west,
    b = v - north;
  const i = (west + width) % width,
    j = (i + 1) % width;
  const r0 = north * width,
    r1 = Math.min(height - 1, north + 1) * width;
  const normU=(u+.5)/width;
  const patch = field.shape && (regionAt(field.shape,normU,normV) ?? field.shape.patch);
  const weight=patch ? patchWeight(patch,normU,normV) : 0;
  if(patch?.optics && weight>0){
    const gain=1+weight*(patchValue(patch,normU,normV,4)/128-1);
    for(let channel=0;channel<3;channel++)pixel[channel]*=gain;
  }
  const surroundings=field.shape?.surroundings;
  const intermediate=field.shape?.nac && field.shape.patch!==patch && weight<1 ? field.shape.patch : undefined;
  const broad=surroundings && !intermediate && weight<1 ? patchWeight(surroundings,normU,normV) : 0;
  for (let c = 0; c < 2; c++) {
    pixel[3 + c] =
      ((1 - b) * ((1 - a) * bytes[2 * (r0 + i) + c] + a * bytes[2 * (r0 + j) + c]) +
        b * ((1 - a) * bytes[2 * (r1 + i) + c] + a * bytes[2 * (r1 + j) + c]) -
        128) /
      100;
    if(surroundings && broad>0)pixel[3+c]+=broad*((patchValue(surroundings,normU,normV,2+c)-128)/100-pixel[3+c]);
    if(intermediate)pixel[3+c]=(patchValue(intermediate,normU,normV,2+c)-128)/100;
    if(patch && weight>0)pixel[3+c]+=weight*((patchValue(patch,normU,normV,2+c)-128)/100-pixel[3+c]);
  }
}
