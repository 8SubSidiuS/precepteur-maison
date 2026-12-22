import { useId } from 'react';
import { KPC_METERS, MYR_SECONDS } from '@/engines/cosmos/galaxies/rotation';
import { seededAtlasRandom } from '@/engines/cosmos/galaxies/atlas-populations';
import { KM_TO_M } from '@/engines/cosmos/physics/constants';
import { SpaceWash, sceneArt } from '../SkyPainting';
import { ObservationMark } from '../ObservationMark';
import { formatSolarNumber } from '../solar/solarControls';

interface OrbitProps {
  radius: number; model: number | null; reference: number | null; years: number;
}

function position(speed: number | null, radius: number, years: number) {
  if (speed === null) return null;
  const angle = speed * KM_TO_M * years * MYR_SECONDS / (radius * KPC_METERS);
  return { x: 163 + 101 * Math.cos(angle), y: 84 - 58 * Math.sin(angle), turns: angle / (2 * Math.PI) };
}

function trail(turns: number) {
  const end = 2 * Math.PI * Math.min(1, turns);
  const samples = Math.max(1, Math.ceil(end * 15));
  return Array.from({length: samples+1}, (_,i) => {
    const a = end*i/samples;
    return [163 + 101*Math.cos(a), 84 - 58*Math.sin(a)].join(',');
  }).join(' ');
}

// A schematic stellar disk in kpc. The camera follows the selected ring.
// Its drawing is independent of the mass assigned to the invisible halo.
const diskLights = Array.from({ length: 3 }, (_, layer) => {
  const random = seededAtlasRandom(3198 + layer);
  return Array.from({ length: 260 }, (_, i) => {
    const r = .55 + 23 * random() ** 1.35;
    const middle = 1.7 * Math.log(r) + i % 3 * 2 * Math.PI / 3;
    const angle = layer === 0 ? random() * Math.PI * 2 : middle + (random() + random() - 1) * .72;
    return `M${(r * Math.cos(angle)).toFixed(2)} ${(r * Math.sin(angle)).toFixed(2)}h.02`;
  }).join(' ');
});

export function GasOrbitGraphic({radius, model, reference, years, descriptionId, measured = true}: OrbitProps & {descriptionId?: string; measured?: boolean}) {
  const id = useId();
  const a = position(model,radius,years), b = position(reference,radius,years);
  const together = a && b && Math.hypot(a.x - b.x, a.y - b.y) < 12;
  return <svg className="sky-experiment-frame" viewBox="0 0 326 168" role="img" aria-label="Repères de gaz sur le même anneau" aria-describedby={descriptionId}>
    <SpaceWash width={326} height={168}/>
    <defs><radialGradient id={id+'-disk'}><stop stopColor="#ffe1b0" stopOpacity=".8"/>
      <stop offset=".12" stopColor="#f0c798" stopOpacity=".38"/><stop offset=".46" stopColor="#c2bad5" stopOpacity=".21"/>
      <stop offset="1" stopColor="#789bb0" stopOpacity="0"/></radialGradient></defs>
    <g transform={`translate(163 84) scale(${101/radius} ${58/radius})`}>
      <circle r="34" fill={`url(#${id}-disk)`} opacity=".55"/>
      <image href={sceneArt('spirale')} x="-24" y="-24" width="48" height="48"
        opacity=".78" style={{mixBlendMode:'screen'}} />
      {diskLights.map((dots,i) => <path key={i} d={dots} fill="none" stroke={['#ecd8bf','#c1d5ee','#f0cfb4'][i]}
        strokeWidth={i === 2 ? 1.15 : .75} strokeOpacity={i === 0 ? .12 : .24} strokeLinecap="round" vectorEffect="non-scaling-stroke"/>)}
    </g>
    <circle cx="163" cy="84" r="2.3" fill="#fff2d2"/>
    <ellipse cx="163" cy="84" rx="101" ry="58" fill="none" stroke="#a2acbb" strokeDasharray="2 4"/>
    {b && years>0 && <polyline points={trail(b.turns)} fill="none" stroke="#ffd58c" strokeWidth="5"/>}
    {a && years>0 && <polyline points={trail(a.turns)} fill="none" stroke="#8fe9ec" strokeWidth="2.5" strokeDasharray="3 2"/>}
    <path d="M274 69q-6-17-23-25m3-2-6 1 3 6" fill="none" stroke="#edf3f4" strokeWidth="1.6"/>
    <path d="M264 76v16" stroke="#faf4dd" strokeWidth="2"/>
    <text x="280" y="110" textAnchor="middle" fill="#fff4da" fontSize="14" paintOrder="stroke" stroke="#061328" strokeWidth="3">Départ</text>
    {b && <circle cx={b.x} cy={b.y} r="10.5" fill="#071423"/>}
    {b && <circle cx={b.x} cy={b.y} r="8.5" fill="none" stroke="#ffd58c" strokeWidth="3"/>}
    {a && <circle cx={a.x} cy={a.y} r="5" fill="#94f6f1" stroke="#071423" strokeWidth="1.6"/>}
    {a && !together && <ObservationMark x={a.x} y={a.y} radius={9}/>}
    {b && <ObservationMark x={b.x} y={b.y} radius={13}/>}
    <text x="10" y="18" fill="#ffd58c" fontSize="13" fontWeight="600" paintOrder="stroke" stroke="#081224" strokeWidth="3">{measured ? '○ Mesure' : '○ Sans halo'}</text>
    <text x="10" y="35" fill="#94f6f1" fontSize="13" fontWeight="600" paintOrder="stroke" stroke="#081224" strokeWidth="3">● Calcul</text>
  </svg>;
}

export const GAS_TRAVEL_MAX_MYR = 400;
export function GasOrbit(props: OrbitProps & {measured: boolean; onYears: (value: number) => void}) {
  const {radius, model, reference, measured, years, onYears} = props;
  const descriptionId = useId();
  const a = position(model,radius,years), b = position(reference,radius,years);
  const elapsed = years === 0 ? 'Au départ' : years === 1 ? '1 million d’années' : years + ' millions d’années';
  const turnLabel = (turns: number) => formatSolarNumber(turns, 2) + (turns >= 2 ? ' tours' : ' tour');
  function describePositions() {
    if (!a) return 'Avec ce réglage, le gaz ne peut pas tourner en cercle à cette distance. Le point turquoise disparaît.';
    if (years === 0) return 'Les deux repères sont sur le trait de départ. Avance le temps pour comparer le chemin parcouru.';
    if (!b) return 'Suis le point turquoise en avançant le temps.';
    if (model === reference) return 'Le point reste au milieu du cercle doré. Les deux vitesses sont les mêmes à cette distance.';
    const farther = a.turns > b.turns ? 'Le point turquoise' : 'Le cercle doré';
    return Math.hypot(a.x - b.x, a.y - b.y) < 6
      ? `Les repères paraissent presque superposés. ${farther} a pourtant parcouru plus de chemin. Suis leurs tours depuis le départ.`
      : `${farther} a parcouru plus de chemin dans le même temps. Change le halo et regarde ce qui arrive au point turquoise.`;
  }
  return <div className="sky-manipulation">
    <h3>Course sur le même anneau</h3>
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
      <GasOrbitGraphic {...props} descriptionId={descriptionId}/>
      <div className="grid gap-2.5 text-sm">
        <p>Les deux repères partent du trait blanc. Le <strong>cercle doré</strong> suit {measured ? 'la vitesse mesurée par les astronomes' : 'la vitesse calculée sans halo'}. Le <strong>point turquoise</strong> suit ton calcul.</p>
        <label className="grid gap-1">Avancer le gaz · {elapsed}
          <input className="min-h-11 w-full cursor-pointer" type="range" aria-label="Temps de parcours du gaz" aria-valuetext={elapsed} min="0" max={GAS_TRAVEL_MAX_MYR} value={years} onChange={e=>onYears(e.currentTarget.valueAsNumber)} />
        </label>
        <output className="font-medium">Point turquoise · {a ? turnLabel(a.turns) : 'Pas de tour possible'}{b && <> · Cercle doré · {turnLabel(b.turns)}</>}</output>
        <p id={descriptionId}>{describePositions()}</p>
      </div>
    </div>
  </div>;
}
