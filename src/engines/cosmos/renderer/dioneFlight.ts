import type {Vec3} from '../types';
import {AU_METERS} from '../physics/constants';
import {add3,cross3,dot3,norm3,normalize3,scale3,sub3} from '../physics/ephemeris';
import type {FlightWorld,ObserverPose} from './planetFlight';
import {shapedMoonState} from './saturnMoons';
import {iceToWorld} from './enceladus';
import {sunlitSiteDay} from './saturnCraterFlight';
import {getSolarSlopes} from './solarTerrain';
import {radiusAlong,type RadialShape} from './radialShape';
import {saturnSites} from './saturnSites';
import tracks from './dione-tracks.json';

const deg=Math.PI/180, km=saturnSites.dione.equatorKm;
function radial([lon,lat]:number[]):Vec3 {
  return [Math.cos(lat*deg)*Math.cos(lon*deg),Math.cos(lat*deg)*Math.sin(lon*deg),Math.sin(lat*deg)];
}
function turn(radial:Vec3,tangent:Vec3,distance:number):Vec3 {
  return add3(scale3(radial,Math.cos(distance/km)),scale3(tangent,Math.sin(distance/km)));
}
export const dioneTracks=tracks.map(t=>{
  const directions=t.points.map(radial),distances=[0];
  for(let i=1;i<directions.length;i++)
    distances.push(distances[i-1]+km*Math.atan2(norm3(cross3(directions[i-1],directions[i])),dot3(directions[i-1],directions[i])));
  return {...t,directions,distances,length:distances[distances.length-1]};
});
export interface DioneVisit {track:string; distance:number; altitude:number; offset:number; view:'travers'|'axe'|'orbite'}
export const dioneKeys=['faille-dione','km-dione','alt-dione','coupe-dione','vue-dione'] as const;
export function firstDioneVisit(id=dioneTracks[0].id):DioneVisit {
  const track=dioneTracks.find(t=>t.id===id)??dioneTracks[0];
  return {track:track.id,distance:Math.round(track.length/2),altitude:15,offset:0,view:'travers'};
}
export function validDioneVisit(value:unknown):value is DioneVisit {
  const v=value as DioneVisit|null;
  const track=v && dioneTracks.find(t=>t.id===v.track);
  return !!track && (v.view==='axe'||v.view==='travers'||v.view==='orbite') && Number.isFinite(v.distance) && v.distance>=0 &&
    v.distance<=Math.floor(track.length) && Number.isFinite(v.altitude) && v.altitude>=.5 && v.altitude<=(v.view==='orbite'?220:35) &&
    Number.isFinite(v.offset) && Math.abs(v.offset)<=18;
}
export function readDioneVisit(params:URLSearchParams) {
  const id=params.get(dioneKeys[0]);
  if(!dioneTracks.some(t=>t.id===id))return null;
  const initial=firstDioneVisit(id!);
  const v={track:id,distance:Number(params.get(dioneKeys[1])??initial.distance),
    altitude:Number(params.get(dioneKeys[2])??initial.altitude),offset:Number(params.get(dioneKeys[3])??0),
    view:params.get(dioneKeys[4])??initial.view};
  return validDioneVisit(v)?v:null;
}
function locationAt(track:typeof dioneTracks[number],distance:number):Vec3 {
  const at=Math.min(track.length,Math.max(0,distance));
  let j=1;
  while(j<track.distances.length-1 && track.distances[j]<at)j++;
  const start=track.directions[j-1],end=track.directions[j];
  const tangent=normalize3(sub3(end,scale3(start,dot3(start,end))));
  return turn(start,tangent,at-track.distances[j-1]);
}
// A finite baseline across successive segments avoids heading jumps at digitized vertices.
function trackFrame(visit:DioneVisit) {
  const track=dioneTracks.find(t=>t.id===visit.track)!;
  const centre=locationAt(track,visit.distance);
  const delta=sub3(locationAt(track,visit.distance+2),locationAt(track,visit.distance-2));
  const forward=normalize3(sub3(delta,scale3(centre,dot3(delta,centre))));
  return {centre,forward,cross:normalize3(cross3(centre,forward))};
}
function ground(p:Vec3,shape?:RadialShape){
  return shape ? radiusAlong(shape,...p)*km : km/Math.hypot(p[0],p[1],p[2]*km/saturnSites.dione.polarKm);
}
export function dioneSection(visit:DioneVisit,shape:RadialShape) {
  const axes=trackFrame(visit),base=ground(axes.centre,shape);
  return Array.from({length:73},(_,i)=>{
    const distance=-18+i*.5;
    const height=Math.round((ground(turn(axes.centre,axes.cross,distance),shape)-base)*1000);
    return {distance,height};
  });
}
export function dioneDaylight(world:FlightWorld,day:number,visit:DioneVisit){
  return sunlitSiteDay('dione',world,day,trackFrame(visit).centre);
}
export function dioneView(world:FlightWorld,day:number,visit:DioneVisit):ObserverPose {
  const moon=shapedMoonState('dione',day), centre=add3(world.saturn.position,moon.offset);
  const axes=trackFrame(visit),shape=getSolarSlopes('dione')?.shape;
  const aim=turn(axes.centre,axes.cross,visit.offset);
  if(visit.view==='orbite'){
    const front=iceToWorld(moon,aim), right=normalize3(cross3(moon.north,front));
    return {eye:add3(centre,scale3(front,(ground(aim,shape)+visit.altitude)*1000/AU_METERS)),
      front,right,up:cross3(front,right),distance:visit.altitude*1000/AU_METERS,focalScale:1};
  }
  const sun=normalize3(scale3(centre,-1));
  const side=dot3(iceToWorld(moon,axes.cross),sun)>=0?1:-1;
  const behind=visit.view==='travers'?scale3(axes.cross,side):scale3(axes.forward,-1);
  const back=normalize3(sub3(behind,scale3(aim,dot3(behind,aim))));
  const overhead=turn(aim,back,Math.min(42,2.1*visit.altitude+4));
  const eye=scale3(overhead,ground(overhead,shape)+visit.altitude);
  const delta=sub3(eye,scale3(aim,ground(aim,shape)));
  const front=normalize3(iceToWorld(moon,delta)),right=normalize3(cross3(iceToWorld(moon,overhead),front));
  return {eye:add3(centre,scale3(iceToWorld(moon,eye),1000/AU_METERS)),front,right,up:cross3(front,right),
    distance:norm3(delta)*1000/AU_METERS,focalScale:1};
}
