import {AU_METERS} from '../physics/constants';
import {add3,cross3,normalize3,scale3} from '../physics/ephemeris';
import {type FlightWorld,type ObserverPose} from './planetFlight';
import {titanState} from './saturnMoons';
import type {TitanBand} from './titanHaze';

export type TitanVisit = {view:'globe'|'limbe'|'croissant';band:TitanBand; aimKm?:number};
export const initialTitan: TitanVisit={view:'globe',band:'visible'};
export const titanVisitKeys=['vue-titan','brume-titan','alt-titan'] as const;
export function validTitanVisit(value:unknown):value is TitanVisit {
  const v=value as Partial<TitanVisit>|null;
  return !!v && (v.view==='globe'||v.view==='limbe'||v.view==='croissant') &&
    (v.band==='visible'||v.band==='2005'||v.band==='2013') &&
    (v.aimKm===undefined || (Number.isFinite(v.aimKm) && v.aimKm>=400 && v.aimKm<=600));
}
export function readTitanVisit(params:URLSearchParams) {
  const view=params.get('vue-titan'),band=params.get('brume-titan');
  const visit:TitanVisit={view:view==='limbe'||view==='croissant'?view:'globe',band:band==='2005'||band==='2013'?band:'visible'};
  const height=Number(params.get('alt-titan'));
  if (Number.isFinite(height) && height>=400 && height<=600) visit.aimKm=height;
  return visit;
}
export function titanView(world:FlightWorld,day:number,visit:TitanVisit):ObserverPose {
  const moon=titanState(day),centre=add3(world.saturn.position,moon.offset);
  const sun=normalize3(scale3(centre,-1)),side=normalize3(cross3(moon.north,sun));
  const phase=(visit.view==='croissant'?145:visit.view==='limbe'?83:35)*Math.PI/180;
  const front=normalize3(add3(scale3(sun,Math.cos(phase)),scale3(side,Math.sin(phase))));
  const rim=normalize3(cross3(front,moon.north));
  const aim=visit.view==='limbe'?add3(centre,scale3(rim,moon.radius+(visit.aimKm??505)*1000/AU_METERS)):centre;
  const right=normalize3(cross3(visit.view==='limbe'?rim:moon.north,front));
  const distance=moon.radius*(visit.view==='limbe'?.48:3.7);
  return {eye:add3(aim,scale3(front,distance)),front,right,up:cross3(front,right),distance,focalScale:1};
}
