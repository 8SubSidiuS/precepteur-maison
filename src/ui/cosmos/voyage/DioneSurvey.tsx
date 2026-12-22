import { useEffect, useMemo, useState } from 'react';
import {dioneSection,dioneTracks,firstDioneVisit,type DioneVisit} from '@/engines/cosmos/renderer/dioneFlight';
import {getSolarSlopes,observeSolarSlopes} from '@/engines/cosmos/renderer/solarTerrain';

export function DioneSurvey({visit,place,scrubEvents}:{
  visit:DioneVisit|null;
  place:(visit:DioneVisit, daylight?:boolean)=>void;
  scrubEvents:React.InputHTMLAttributes<HTMLInputElement>;
}){
  const [survey,setSurvey]=useState(()=>getSolarSlopes('dione'));
  useEffect(()=>{
    setSurvey(getSolarSlopes('dione'));
    return observeSolarSlopes('dione',setSurvey);
  },[]);
  const profile=useMemo(()=>visit && survey?.shape ? dioneSection(visit,survey.shape) : [],[survey,visit]);
  if(!visit)return <div className="exo-rail"><button type="button" onClick={()=>place(firstDioneVisit(),true)}>Survoler les falaises</button></div>;
  const track=dioneTracks.find(t=>t.id===visit.track)!;
  const heights=profile.map(p=>p.height), low=Math.min(...heights),high=Math.max(...heights);
  const x=(km:number)=>8+(18+km)*224/36;
  const y=(m:number)=>56-48*(m-low)/Math.max(1,high-low);
  const profilePath=profile.map((p,i)=>(i?'L':'M')+x(p.distance).toFixed(1)+' '+y(p.height).toFixed(1)).join(' ');
  const selected=profile[Math.round((visit.offset+18)*2)];
  return <>
    <label>Faille à explorer <select value={visit.track} onChange={e=>place(firstDioneVisit(e.currentTarget.value),true)}>
      {dioneTracks.map(t=><option value={t.id} key={t.id}>{t.name}</option>)}
    </select></label>
    <div className="exo-rail">
      <button type="button" aria-pressed={visit.view==='orbite'} onClick={()=>place({...visit,view:'orbite',altitude:120})}>Voir la faille de haut</button>
      <button type="button" aria-pressed={visit.view==='travers'} onClick={()=>place({...visit,view:'travers',altitude:Math.min(visit.altitude,35)})}>Face à la falaise</button>
      <button type="button" aria-pressed={visit.view==='axe'} onClick={()=>place({...visit,view:'axe',altitude:Math.min(visit.altitude,35)})}>Longer la faille</button>
    </div>
    <label className="exo-rail">Parcours le long de la faille
      <input type="range" min="0" max={Math.floor(track.length)} step="1" value={visit.distance} {...scrubEvents}
        onChange={e=>place({...visit,distance:Number(e.currentTarget.value)})}/>
      <output>{visit.distance.toLocaleString('fr-FR')} / {Math.floor(track.length)} km</output>
    </label>
    <label className="exo-rail">Altitude au-dessus du relief
      <input type="range" min=".5" max={visit.view==='orbite'?220:35} step=".5" value={visit.altitude} {...scrubEvents}
        onChange={e=>place({...visit,altitude:Number(e.currentTarget.value)})}/>
      <output>{visit.altitude.toLocaleString('fr-FR')} km</output>
    </label>
    {selected && <div className="impact-profile">
      <svg viewBox="0 0 240 64" role="img" aria-label={'Coupe du relief à travers '+track.name+', écart de hauteur '+(high-low)+' mètres'}>
        <path d={profilePath} fill="none" stroke="currentColor" strokeWidth="1.7"/>
        <line x1={x(visit.offset)} x2={x(visit.offset)} y1="4" y2="59" stroke="currentColor" strokeDasharray="2 3"/>
        <circle cx={x(visit.offset)} cy={y(selected.height)} r="3" fill="currentColor"/>
      </svg>
      <label className="exo-rail">Point visé sur la coupe
        <input type="range" min="-18" max="18" step=".5" value={visit.offset} {...scrubEvents}
          onChange={e=>place({...visit,offset:Number(e.currentTarget.value)})}/>
        <output>{visit.offset.toLocaleString('fr-FR')} km</output>
      </label>
      <p>Sur ces 36 km, le relief varie de {(high-low).toLocaleString('fr-FR')} m entre le point le plus bas et le plus haut.</p>
    </div>}
  </>;
}
