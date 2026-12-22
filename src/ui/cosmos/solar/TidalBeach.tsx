import { useId } from 'react';
import { type BeachFrame } from '@/engines/cosmos/physics/tidalBeach';
import { ObservationMark } from '../ObservationMark';
import { sceneArt } from '../SkyPainting';

export function beachLight(sunHourAngle: number) {
  // Equatorial beach and zero solar declination in this experiment.
  const altitude = Math.asin(Math.cos(sunHourAngle)) * 180 / Math.PI;
  const twilight = Math.max(0, Math.min(1, (8 - altitude) / 20));
  return {
    night: twilight * twilight * (3 - 2 * twilight),
    sky: altitude > 6 ? 'Jour' : altitude < -6 ? 'Nuit'
      : Math.sin(sunHourAngle) < 0 ? 'Aube' : 'Crépuscule',
  };
}

export function projectBeach({ startM, spanM, shoreM, furthestM }: BeachFrame, bucketM: number) {
  const x = (metres: number) => 56 + 218 * metres / spanM;
  return { startX: x(startM), shoreX: x(shoreM), furthestX: x(furthestM), bucketX: x(startM + bucketM) };
}

/** The two halves of one aerial plate meet at the computed waterline.
 * Only the water moves. The shells and ruler stay anchored to the beach. */
export function TidalBeach({ frame, bucketM, label, night = 0, compact = false }: {
  frame: BeachFrame; bucketM: number; label: string; night?: number; compact?: boolean;
}) {
  const id = useId();
  const { startX, shoreX, furthestX, bucketX } = projectBeach(frame, bucketM);
  const marker = frame.travelM >= bucketM;
  const plate = sceneArt('rivage');
  const level = Math.round(frame.travelM * 100) / 100;
  return (
    <svg className="tidal-sand" viewBox={compact ? '0 29 316 116' : '0 0 316 166'} role="img"
      aria-label={`${label}, plage vue du dessus. Seau à ${bucketM} m du bord de départ. ${level === 0
        ? 'L’eau est au départ.' : `L’eau a ${level > 0 ? 'avancé' : 'reculé'} de ${Math.abs(level).toLocaleString('fr-FR')} m.`}`}>
      <defs>
        <clipPath id={id + 'sea'}><rect width={shoreX} height="166" /></clipPath>
        <linearGradient id={id + 'water'}>
          <stop stopColor="#0d6083" />
          <stop offset="1" stopColor="#64d8d2" />
        </linearGradient>
        <linearGradient id={id + 'shade'} x2="0" y2="1">
          <stop stopColor="#0b1d30" stopOpacity="0" />
          <stop offset="1" stopColor="#0b1d30" stopOpacity=".84" />
        </linearGradient>
      </defs>
      <rect width="316" height="166" fill="#edc182" />
      <image href={plate} x="-236" y="-9" width="552" height="184" />
      {furthestX > shoreX && <rect data-wet-sand="" x={shoreX} width={furthestX - shoreX} height="166"
        fill="#794922" opacity=".51" />}
      <g clipPath={`url(#${id}sea)`}>
        <rect width={shoreX} height="166" fill={`url(#${id}water)`} />
        <image href={plate} x={shoreX - 280} y="-9" width="552" height="184" />
      </g>
      <rect width="316" height="166" fill="#071946" opacity={0.57 * night} />
      <path d={`M${shoreX} 0V166`} stroke="#ffffff" opacity=".82" strokeWidth="1.2" />
      <path d={`M${startX} 0V144`} stroke="#122d43" strokeWidth="2" opacity=".62" strokeDasharray="3 4" />
      <path d={`M${startX} 0V144`} stroke="#fff9cd" strokeWidth="1" strokeDasharray="3 4" />
      {!compact && <g>
        <rect x="7" y="7" width="157" height="22" rx="6" fill="#0b1e33" opacity=".91" />
        <text x="15" y="22" fill="#fff9e7" fontSize="12" fontWeight="650">{label}</text>
      </g>}
      <g transform={`translate(${bucketX} 96)`} data-bucket="">
        {marker && <ellipse rx="25" ry="7" fill="none" stroke="#f4ffff" opacity=".86" strokeWidth="1.5" />}
        <ellipse rx="17" ry="4" cx="4" fill="#271c15" opacity=".42" />
        <image href={sceneArt('seau')} width="39" height="39" x="-19.5" y="-39" />
        <circle r="4" stroke="#0c253a" strokeWidth="2" fill={marker ? '#abfaff' : '#ffe090'} />
        <g transform="translate(0 -51)">
          <rect x="-24" y="-10" width="48" height="19" rx="6" fill="#0b1e33" opacity=".94" />
          <text y="4" fontSize="13" fill="#fff4dd" textAnchor="middle" fontWeight="700">{bucketM} m</text>
        </g>
      </g>
      <ObservationMark x={shoreX} y={115} radius={7} />
      <rect y="118" width="316" height="48" fill={`url(#${id}shade)`} />
      <g stroke="#fff3d4" fill="none" strokeWidth="1.7" strokeLinecap="round">
        <path d={`M${startX} 133V140H${bucketX}V133`} />
        <path d={`M${bucketX} 103V129`} strokeDasharray="2 3" />
      </g>
      <circle cx={startX} cy={140} r="3" fill="#ffda91" />
      {!compact && <text x={startX} y="157" fill="#fff9ed" textAnchor="middle" fontSize="12" fontWeight="600">Départ</text>}
    </svg>
  );
}
