import {AU_METERS} from '../physics/constants';
import {add3,cross3,dot3,normalize3,norm3,scale3,sub3} from '../physics/ephemeris';
import type {Vec3} from '../types';
import {iceToWorld} from './enceladus';
import {isIceBand,type IceBand,type InnerIceId} from './innerIceHeat';
import {type FlightWorld,type ObserverPose} from './planetFlight';
import {radiusAlong} from './radialShape';
import {saturnCraterView,sunlitSiteDay,type CraterView} from './saturnCraterFlight';
import {shapedMoonState} from './saturnMoons';
import {saturnSites} from './saturnSites';
import {getSolarSlopes} from './solarTerrain';

export interface InnerIceVisit {view:CraterView|'bande'|'ithaca'|'pic';band:IceBand;angle:number;altitude?:number}
export const innerIceGlobe:InnerIceVisit={view:'globe',band:'visible',angle:0};
export const innerKeys=['vue-glace','bande-glace','cap-glace','alt-glace'] as const;
export function validInnerVisit(id:InnerIceId,value:unknown):value is InnerIceVisit{
  const v=value as InnerIceVisit|null;
  return !!v && isIceBand(v.band) && (['globe','crater','rim','bande'].includes(v.view) || (id==='tethys' && v.view==='ithaca') || (id==='mimas' && v.view==='pic')) &&
    Number.isFinite(v.angle) && Math.abs(v.angle)<=180 && (v.altitude===undefined || (Number.isFinite(v.altitude) && v.altitude>=.5 && v.altitude<=60));
}
export function readInnerVisit(id:InnerIceId,p:URLSearchParams){
  const v={view:p.get(innerKeys[0])??'globe',band:p.get(innerKeys[1])??'visible',angle:Number(p.get(innerKeys[2])??0),...(p.has(innerKeys[3])?{altitude:Number(p.get(innerKeys[3]))}:{})};
  return validInnerVisit(id,v)?v:innerIceGlobe;
}
export const iceReference=(id:InnerIceId)=>id==='mimas'?{lon:-135,lat:5}:{lon:-145,lat:2.5};
function direction(lon:number,lat:number):Vec3{
  const l=lon*Math.PI/180,p=lat*Math.PI/180;
  return [Math.cos(p)*Math.cos(l),Math.cos(p)*Math.sin(l),Math.sin(p)];
}
export function innerIceSun(id:InnerIceId,world:FlightWorld,day:number){
  const m=shapedMoonState(id,day),centre=add3(world.saturn.position,m.offset),sun=normalize3(scale3(centre,-1));
  return {lon:Math.atan2(dot3(sun,m.east),dot3(sun,m.zero)),z:dot3(sun,m.north),radius:Math.asin(world.sun.radius/norm3(centre))};
}
// Q512 relief. Aim at the local summit relative to the Herschel floor and at
// a steep Ithaca wall. Bearings turn about the target on a great circle.
const landmarks={mimas:{lon:-113.85,lat:.18},tethys:{lon:-11.43,lat:-14.36}};
export const landmarkBearing=130;
function tangent(aim:Vec3,lon:number,bearing:number){
  const east=direction(lon+90,0),north=cross3(aim,east),a=bearing*Math.PI/180;
  return add3(scale3(north,Math.cos(a)),scale3(east,Math.sin(a)));
}
export function landmarkDay(id:InnerIceId,world:FlightWorld,day:number){
  const p=landmarks[id],aim=direction(p.lon,p.lat);
  return sunlitSiteDay(id,world,day,aim,tangent(aim,p.lon,landmarkBearing));
}
export function innerIceView(id:InnerIceId,world:FlightWorld,day:number,visit:InnerIceVisit):ObserverPose{
  if(visit.view!=='bande' && visit.view!=='ithaca' && visit.view!=='pic')return saturnCraterView(id,world,day,visit.view,visit.angle);
  const moon=shapedMoonState(id,day),ref=saturnSites[id].equatorKm;
  const centre=add3(world.saturn.position,moon.offset),shape=getSolarSlopes(id)?.shape;
  const local=visit.view!=='bande',{lon,lat}=local?landmarks[id]:iceReference(id);
  const aim=direction(lon,lat);
  const altitude=local?(visit.altitude??6):ref*.95;
  const arc=Math.min(id==='mimas'?28:55,12+1.65*altitude)/ref;
  const horizontal=tangent(aim,lon,visit.angle);
  const over=local?add3(scale3(aim,Math.cos(arc)),scale3(horizontal,Math.sin(arc))):aim;
  const localRadius=(p:Vec3)=>ref*(shape?radiusAlong(shape,...p):1);
  const eyeLocal=scale3(over,localRadius(over)+altitude);
  const eye=iceToWorld(moon,eyeLocal),delta=iceToWorld(moon,sub3(eyeLocal,scale3(aim,localRadius(aim))));
  const front=normalize3(delta),upAxis=local?normalize3(eye):moon.north;
  const right=normalize3(cross3(upAxis,front));
  return {eye:add3(centre,scale3(eye,1000/AU_METERS)),front,right,up:cross3(front,right),
    distance:norm3(delta)*1000/AU_METERS,focalScale:1};
}
