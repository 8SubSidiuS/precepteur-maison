import { neptuneLimits, type NeptuneVisit } from '@/engines/cosmos/renderer/neptuneFlight';

export function NeptuneRingSurvey({visit, place, advance}: {
  visit: NeptuneVisit; place: (next: NeptuneVisit) => void; advance?: () => void;
}) {
  const overview = visit.view === 'anneaux';
  const [lo, hi] = neptuneLimits(visit.view);
  const survey = visit.survey ?? 2022;
  return <>
    <p>{overview ? 'Les anneaux portent des noms de savants. Galle est large et le plus proche de Neptune. Plus loin, Le Verrier est fin. Il touche Lassell, une nappe de poussière qui s’éclaircit vers Arago. Adams est le plus éloigné.'
      : 'Tu survoles l’anneau Adams, à 62 933 km du centre de Neptune. Par endroits, la poussière y forme des arcs plus brillants. Compare 1989 et 2022 pour voir ce qui a changé.'}</p>
    <div className="exo-rail" aria-label="Année des observations">{([1989,2022] as const).map(year =>
      <button type="button" key={year} aria-pressed={year===survey} onClick={()=>place({...visit,survey:year})}>
        {year===1989?'Voyager 2 · 1989':'Webb · 2022'}</button>)}</div>
    <button type="button" aria-pressed={!visit.natural} onClick={()=>place({...visit,natural:visit.natural?undefined:true})}>Éclaircir les anneaux</button>
    <label>Hauteur au-dessus des anneaux <input type="range" min={lo} max={hi} step={500} value={visit.altitude}
      onChange={e=>place({...visit,altitude:Number(e.currentTarget.value)})}/><output>{visit.altitude.toLocaleString('fr-FR')} km</output></label>
    <label>{overview?'Tourner autour de Neptune':'Position à partir de l’arc Fraternité'} <input type="range" min={-180} max={180} step={1} value={visit.track}
      onChange={e=>place({...visit,track:Number(e.currentTarget.value)})}/><output>{visit.track}°</output></label>
    {!overview && <div className="exo-rail">{(survey===1989 ? [['Fraternité',0],['Égalité',11],['Liberté',25],['Courage',32]] as const :
      [['Sincérité',-8],['Fraternité',0],['Égalité',11]] as const).map(([name,track])=>
      <button type="button" key={name} aria-pressed={visit.track===track} onClick={()=>place({...visit,track})}>{name}</button>)}</div>}
    <button type="button" disabled={!advance} onClick={advance}>Avancer d’une heure</button>
    <details><summary>Comment lire ces anneaux ?</summary>
      <p>En 1989, Voyager 2 a mesuré sous deux angles la lumière renvoyée par la poussière. La simulation utilise ces mesures, la largeur des anneaux et l’ombre de Neptune. Les anneaux sont très sombres. « Éclaircir les anneaux » les montre 256 fois plus brillants. Le reste de l’image ne change pas.</p>
      <p>En 2022, le télescope Webb a repéré l’arc Sincérité en infrarouge, environ 8° derrière Fraternité. Pour les deux années, l’ordinateur fait avancer les arcs sur la même orbite jusqu’à la date du vol. Les contours des arcs, leur éclat, leurs bords flous et la largeur d’Arago sont approximatifs.</p>
      <p><a href="https://pds-rings.seti.org/neptune/neptune_rings_table.html">Dimensions des anneaux</a> · <a href="https://pds-rings.seti.org/voyager/reference/science_v2n/iss/iss.html">Photométrie de Voyager 2</a> · <a href="https://doi.org/10.1051/0004-6361/202141598">Mouvement de Fraternité</a> · <a href="https://lte.observatoiredeparis.psl.eu/Decouverte-d-un-nouvel-arc-dans-l-un-des-anneaux-de-Neptune">Observation de Sincérité</a></p>
    </details>
  </>;
}
