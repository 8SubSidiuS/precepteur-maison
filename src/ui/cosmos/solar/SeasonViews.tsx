'use client';

import { useId, type ComponentProps } from 'react';
import { DEG_TO_RAD, RAD_TO_DEG } from '@/engines/cosmos/physics/constants';
import {
  seasonGarden, EARTH_OBLIQUITY_DEG, EARTH_SEASON_EVENTS_2026, interpolateSolar2026,
  SEASONS_YEAR_START_MS, solarDeclinationDeg,
} from '@/engines/cosmos/physics/seasons';
import { projectOnGlobe } from '@/engines/cosmos/renderer/earthDisc';
import { buildIlluminatedDiscPath } from '../LunarDiagram2D';
import { EarthDiscMarker } from '../EarthDisc';
import { NoonGarden } from './NoonGarden';
import { DiagramSun, SpaceWash } from '../SkyPainting';

export function daylightClock(hours: number) {
  const minutes = Math.round(hours * 60);
  return Math.floor(minutes / 60) + ' h ' + String(minutes % 60).padStart(2, '0');
}

// A fixed camera, 23° above the orbital plane, on the negative equinox axis.
// Screen right is opposite the June Sun, so the north pole always leans left.
const elevation = 23 * DEG_TO_RAD;
function orbitPosition(solarLongitude: number, distance: number) {
  const angle = solarLongitude * DEG_TO_RAD;
  return {
    x: 151 + 103 * distance * Math.sin(angle),
    y: 73 + 103 * distance * Math.sin(elevation) * Math.cos(angle),
  };
}

const orbit = Array.from({ length: 366 }, (_, day) => {
  const sun = interpolateSolar2026(SEASONS_YEAR_START_MS + day * 86_400_000);
  const p = orbitPosition(sun.apparentLongitudeDeg, sun.distanceAu);
  return p.x + ',' + p.y;
}).join(' ');

/** Keep the correct illuminated hemisphere visible while the surface canvas is being painted. */
export function SeasonGlobe(props: ComponentProps<typeof EarthDiscMarker>) {
  const { x, y, radius, view, sun, roll = 0 } = props;
  const light = projectOnGlobe(sun, view);
  const direction = Math.atan2(-light.y, light.x) * RAD_TO_DEG - roll;
  return <>
    <g transform={`translate(${x} ${y})`} aria-hidden="true">
      <circle r={radius} fill="#192e46" stroke="#97afba" strokeWidth=".6"/>
      <path d={buildIlluminatedDiscPath((1 + light.z) / 2, radius)} transform={`rotate(${direction})`} fill="#71adba"/>
    </g>
    <EarthDiscMarker {...props}/>
  </>;
}

function SeasonEarth({ utcMs, tilt, moving }: { utcMs: number; tilt: number; moving: boolean }) {
  const id = useId();
  const sun = interpolateSolar2026(utcMs);
  const angle = sun.apparentLongitudeDeg * DEG_TO_RAD;
  const t = tilt * DEG_TO_RAD;
  const beta = tilt === EARTH_OBLIQUITY_DEG ? sun.apparentLatitudeDeg : 0;
  const declination = solarDeclinationDeg(sun.apparentLongitudeDeg, tilt, beta);
  const { x, y } = orbitPosition(sun.apparentLongitudeDeg, sun.distanceAu);
  const axisLeft = Math.sin(t);
  const axisUp = Math.cos(t) * Math.cos(elevation);
  const roll = Math.atan2(axisLeft, axisUp) * RAD_TO_DEG;
  const sunRA = Math.atan2(Math.cos(t) * Math.sin(angle) - Math.sin(t) * Math.tan(beta * DEG_TO_RAD), Math.cos(angle));
  const cameraRA = Math.atan2(-Math.sin(t) * Math.sin(elevation), -Math.cos(elevation));
  // Strobe the daily rotation at one solar noon. Sampling arbitrary UTC hours
  // between seasonal stops makes the continents appear to reverse direction.
  const longitude = 0;
  const view = {
    latitude: Math.asin(Math.cos(t) * Math.sin(elevation)) * RAD_TO_DEG,
    longitude: longitude + (cameraRA - sunRA) * RAD_TO_DEG,
  };
  const dx = x - 151, dy = y - 73, length = Math.hypot(dx, dy);
  const ray = (distance: number) => [151 + distance * dx / length, 73 + distance * dy / length].join(',');
  const leanLabel = tilt === 0
    ? 'Axe droit (0°) : il ne penche d’aucun côté'
    : declination > 3
      ? 'Pôle Nord (N) penché vers le Soleil'
      : declination < -3
        ? 'Pôle Nord (N) penché à l’opposé du Soleil'
        : Math.abs(declination) < .01 ? 'Équinoxe · axe penché de côté' : 'Axe penché presque de côté';
  const nx = x - 24 * axisLeft, ny = y - 24 * axisUp;
  const sx = x + 24 * axisLeft, sy = y + 24 * axisUp;
  const absCos = Math.abs(Math.cos(angle));
  const earthLabelX = Math.max(24, x - 50 * absCos);
  const earthLabelY = sy + 18 - 26 * (absCos ** 1.6);
  return <svg className="season-orbit" viewBox="0 0 302 174" role="img" aria-label={`La Terre autour du Soleil. ${leanLabel}.`}>
    <SpaceWash width={302} height={174}/>
    <polyline points={orbit} fill="none" stroke="#90a5bc" strokeDasharray="3 4"/>
    <defs><marker id={id} markerWidth="5" markerHeight="5" refX="4" refY="2.5" orient="auto">
      <path d="M0 0l5 2.5L0 5z" fill="#ffd17a"/></marker></defs>
    {length > 43 && <polyline points={ray(16) + ' ' + ray(length - 23)} stroke="#ffd17a" strokeWidth="1.5" markerEnd={'url(#'+id+')'}/>}
    <circle cx="151" cy="73" r="14" fill="#ffdc79"/>
    <DiagramSun x={151} y={73} r={14}/>
    <text x="151" y="100" textAnchor="middle" fill="#ffe3ab" fontSize="12" fontWeight="700" paintOrder="stroke" stroke="#081222" strokeWidth="3">Soleil</text>
    <SeasonGlobe x={x} y={y} radius={19} resolution={72} moving={moving} roll={roll} view={view}
      sun={{ latitude: declination, longitude, distanceAu: sun.distanceAu }}/>
    {/* Axe traversant N–S dessiné par-dessus le globe pour rester visible d’un bout à l’autre */}
    <line x1={x + 19 * axisLeft} y1={y + 19 * axisUp} x2={x - 19 * axisLeft} y2={y - 19 * axisUp}
      stroke="#fde68a" strokeWidth="2" strokeDasharray="3 2.5"/>
    <line x1={x - 19 * axisLeft} y1={y - 19 * axisUp} x2={nx} y2={ny}
      stroke="#fde68a" strokeWidth="2.6"/>
    <line x1={x + 19 * axisLeft} y1={y + 19 * axisUp} x2={sx} y2={sy}
      stroke="#fde68a" strokeWidth="2.6"/>
    <circle cx={nx} cy={ny} r="3.4" fill="#fde68a" stroke="#081222" strokeWidth="1.1"/>
    <circle cx={sx} cy={sy} r="2.8" fill="#cbd5e1" stroke="#081222" strokeWidth="1"/>
    <text x={Math.max(8, nx - 7)} y={Math.max(12, ny + 3)} textAnchor="end" fill="#fde68a" fontSize="11.5" fontWeight="700" paintOrder="stroke" stroke="#081222" strokeWidth="3">N</text>
    <text x={Math.min(294, sx + 7)} y={Math.min(144, sy + 2)} textAnchor="start" fill="#cbd5e1" fontSize="11.5" fontWeight="600" paintOrder="stroke" stroke="#081222" strokeWidth="3">S</text>
    <text x={earthLabelX} y={earthLabelY}
      textAnchor="middle" fill="#f1f5fa" fontSize="13" fontWeight="600" paintOrder="stroke" stroke="#081222" strokeWidth="3">Terre</text>
    <text x="151" y="166" textAnchor="middle" fill="#fde68a" fontSize="12" fontWeight="700" paintOrder="stroke" stroke="#081222" strokeWidth="3">{leanLabel}</text>
  </svg>;
}

export function SeasonViews({ utcMs, upright = false, moving = false, gardensOnly = false, beam = false }: {
  utcMs: number; upright?: boolean; moving?: boolean; gardensOnly?: boolean; beam?: boolean;
}) {
  const tilt = upright ? 0 : EARTH_OBLIQUITY_DEG;
  return <div className="season-views">
    {!gardensOnly && <figure><SeasonEarth utcMs={utcMs} tilt={tilt} moving={moving}/>
      <figcaption>L’axe qui traverse la Terre {upright ? 'reste droit pendant le voyage.' : 'reste penché dans la même direction toute l’année.'}</figcaption></figure>}
    <div className="first-look-pair">{([45, -45] as const).map(latitude => {
      const sky = seasonGarden(utcMs, latitude, upright);
      return <figure key={latitude}><figcaption>{latitude > 0 ? 'Jardin du nord' : 'Jardin du sud'}</figcaption>
        <NoonGarden garden={sky} view={beam ? 'beam' : 'shadow'}/>
        <div className="season-day-strip" aria-hidden="true"><span style={{ width: sky.daylightHours / 24 * 100 + '%' }}/></div>
        <p>{daylightClock(sky.daylightHours)} de jour</p></figure>;
    })}</div>
  </div>;
}

export function SeasonDiscovery({ after, comparison }: { after: boolean; comparison?: boolean }) {
  return <SeasonViews gardensOnly={comparison} utcMs={EARTH_SEASON_EVENTS_2026[after ? 3 : 1].utcMs}/>;
}
