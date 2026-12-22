import {iceHeatColour,icePropertyAt,rotatingFrequency,solarFluxAtIce,surfaceTemperature,type InnerIceId,type IceBand} from '@/engines/cosmos/renderer/innerIceHeat';
import {iceReference,innerIceSun,type InnerIceVisit} from '@/engines/cosmos/renderer/innerIceFlight';
import type {FlightWorld} from '@/engines/cosmos/renderer/planetFlight';

const deg=Math.PI/180, bands: [IceBand,string][]=[['visible','Lumière visible'],['cassini','Couleurs renforcées'],['temperature','Température du sol']];
export function InnerIceSurvey({id,visit,world,day,change,landmark,scrubEvents}:{id:InnerIceId;visit:InnerIceVisit;world:FlightWorld;day:number;
  change:(v:InnerIceVisit,keepCamera?:boolean)=>void;landmark:()=>void;scrubEvents:React.InputHTMLAttributes<HTMLInputElement>}){
  const showingHeat=visit.band==='temperature';
  const {lon,lat}=iceReference(id),sun=innerIceSun(id,world,day);
  const props=new Float32Array(2);icePropertyAt(id,lon*deg,lat*deg,props);
  const flux=solarFluxAtIce(sun.radius),freq=rotatingFrequency(id);
  const kelvin=(angle:number)=>surfaceTemperature(props[0],props[1],Math.sin(lat*deg),sun.z,angle,flux,freq);
  const angle=lon*deg-sun.lon,hour=((angle/(2*Math.PI)+1.5)%1)*24;
  const profile=showingHeat?Array.from({length:97},(_,i)=>kelvin((i/48-1)*Math.PI)):[];
  const y=(k:number)=>54-48*(k-40)/75;
  const curve=profile.map((k,i)=>(i?'L':'M')+(6+i*2.35).toFixed(1)+' '+y(k).toFixed(1)).join(' ');
  return <>
    <div className="exo-rail">{bands.map(([band,label])=><button type="button" key={band} aria-pressed={band===visit.band}
      onClick={()=>change({...visit,band},true)}>{label}</button>)}</div>
    <div className="exo-rail">
      <button type="button" onClick={()=>change({...visit,view:'bande',angle:0})}>Suivre la bande équatoriale</button>
      <button type="button" onClick={landmark}>{id==='mimas'?'Approcher le pic d’Herschel':'Survoler le canyon Ithaca'}</button>
    </div>
    {(visit.view==='pic' || visit.view==='ithaca') && <>
      <label className="exo-rail">Altitude de survol
        <input type="range" min=".5" max="60" step=".5" value={visit.altitude??6} {...scrubEvents}
          onChange={e=>change({...visit,altitude:Number(e.currentTarget.value)})}/>
        <output>{(visit.altitude??6).toLocaleString('fr-FR')} km</output>
      </label>
      <label className="exo-rail">Point de vue autour du relief
        <input type="range" min="-180" max="180" step="1" value={visit.angle} {...scrubEvents}
          onChange={e=>change({...visit,angle:Number(e.currentTarget.value)})}/>
        <output>{visit.angle}°</output>
      </label>
    </>}
    {showingHeat?<div className="impact-profile">
      <p>À {Math.abs(lon)}° ouest, sur la bande équatoriale, il est {Math.floor(hour)} h à l’heure du Soleil. Le calcul donne <strong>{Math.round(kelvin(angle)-273.15)} °C</strong>.</p>
      <svg role="img" aria-label="Température calculée pendant un tour de la lune sur elle-même, de minuit à minuit" viewBox="0 0 240 65">
        <path d={curve} fill="none" stroke="currentColor" strokeWidth="1.8"/>
        <circle cx={6+hour/24*96*2.35} cy={y(kelvin(angle))} r="3" fill="currentColor"/>
      </svg>
      <div style={{display:'flex',justifyContent:'space-between'}}><small>Minuit</small><small>Midi</small><small>Minuit</small></div>
      <div aria-label="Échelle des températures en degrés Celsius" style={{display:'flex',marginTop:10}}>
        {[45,58,71,84,97,110].map(k=>{const rgb=new Float32Array(3);iceHeatColour(k,rgb);
          return <small key={k} style={{flex:1,textAlign:'center',borderTop:'5px solid rgb('+Array.from(rgb).join(',')+')'}}>{k-273} °C</small>;})}
      </div>
      <p>La glace de cette bande refroidit plus lentement pendant la nuit. Les températures sont calculées d’après la course du Soleil dans le ciel. En gris, ce sont des pentes plongées dans la longue nuit polaire. Ce calcul ne peut pas donner leur température. Il ne tient pas compte des éclipses.</p>
    </div>:visit.band==='cassini'?<p>La sonde Cassini voit aussi l’infrarouge et l’ultraviolet, que nos yeux ne voient pas. Ici, l’infrarouge est affiché en rouge, et l’ultraviolet en bleu. Le vert reste vert. Les différences entre les glaces ressortent mieux.</p>:null}
    <details><summary>Comment Cassini a-t-elle étudié la glace ?</summary>
      <p>Le relief vient de la forme en 3D calculée par Robert Gaskell. Les photos de Cassini montrent les glaces claires et sombres, avec des couleurs approximatives. L’instrument CIRS, sensible à la chaleur, a mesuré comment certains terrains refroidissent. Entre les zones observées, le calcul utilise des valeurs moyennes.</p>
      <p><a href={'https://sbn.psi.edu/pds/resource/'+id+'shape.html'}>Forme 3D de Gaskell</a> · <a href={id==='mimas'?'https://science.nasa.gov/resource/color-map-of-mimas-2014/':'https://science.nasa.gov/resource/color-maps-of-tethys-2014/'}>Cartographie de Cassini</a> · <a href={id==='mimas'?'https://arxiv.org/abs/2003.08451':'https://ntrs.nasa.gov/citations/20190001735'}>Mesures thermiques de Howett et al.</a></p>
    </details>
  </>;
}
