import type { CourtLight } from '@/engines/cosmos/renderer/ballCourt';
import type { CapsuleState } from '@/engines/cosmos/physics/capsuleReturn';
import { ObservationMark } from '../ObservationMark';
import { CapsulePortrait } from './CapsuleReturnView';
import { formatCapsuleAltitude } from './solarControls';
import { stationClock } from './StationView';

export function ReturnComparison({ descent, coast, light, chuteFraming }: {
  descent: CapsuleState; coast: CapsuleState; light: CourtLight; chuteFraming: number;
}) {
  const flights = [descent, coast];
  return <figure className="sky-manipulation return-duo">
    <figcaption>Temps de vol · {stationClock(descent.t)}</figcaption>
    <div role="img" className="return-pair"
      aria-label={`Avec freinage, ${formatCapsuleAltitude(descent.height)}. Sans freinage, ${formatCapsuleAltitude(coast.height)}.`}>
      {flights.map((state, index) => <div key={index}>
        <strong>{index ? 'Sans freinage' : 'Avec freinage'}</strong>
        <CapsulePortrait light={light} state={state} chuteFraming={index ? 0 : chuteFraming} />
        <span>{state.landed ? 'Sur l’eau · 0 m' : formatCapsuleAltitude(state.height)}</span>
      </div>)}
      <svg viewBox="0 0 62 168" width="62" aria-hidden="true">
        <path d="M8 24V144M54 24V144" stroke="#688196" />
        {[400, 200, 0].map(km => {
          const y = 144 - 120 * km / 400;
          return <g key={km}>
            <path d={`M8 ${y}H54`} stroke="#688196" strokeDasharray="2 3" />
            <text x="31" y={y - 10} textAnchor="middle" fill="#d3e2ec" fontSize="11">{km} km</text>
          </g>;
        })}
        {flights.map((state, i) => {
          const x = i ? 54 : 8, y = 144 - 120 * state.height / 400000;
          return <g key={i}>
            <circle cx={x} cy={y} r={4.5} fill={i ? '#99f3e5' : '#ffbd75'} />
            <ObservationMark x={x} y={y} radius={7} />
          </g>;
        })}
      </svg>
    </div>
    <p>{descent.landed
      ? 'La capsule qui a freiné touche l’eau. L’autre tourne encore autour de la Terre.'
      : descent.height > 399500
        ? 'Les deux capsules sont presque à la même hauteur. Avance dans le vol. Quel point va descendre ?'
        : 'Le point orange descend avec la capsule qui a freiné. Le point turquoise reste à 400 km.'}</p>
  </figure>;
}
