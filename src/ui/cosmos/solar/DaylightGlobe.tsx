'use client';

import { landmarks } from '../observationLandmarks';
import { useSceneObservation } from '../useSceneObservation';
import { useId, useState } from 'react';
import type { ObserverSite } from '@/engines/cosmos/types';
import type { subsolarPoint } from '@/engines/cosmos/physics/daylight';
import { EARTH_DISC_RADIUS, projectEarthSite, projectOnGlobe } from '@/engines/cosmos/renderer/earthDisc';
import { EarthDisc } from '../EarthDisc';
import { buildIlluminatedDiscPath } from '../LunarDiagram2D';

const colors = ['#ffca7c', '#8ce6fa'];
const locationOf = (city: ObserverSite) => ({ latitude: city.latitudeDeg, longitude: city.longitudeDeg });

export function DaylightGlobe({ sun, cities, focusCity, moving, onAccelerationChange, onFlip }: {
  moving?: boolean; sun: ReturnType<typeof subsolarPoint>; cities: readonly ObserverSite[]; focusCity: ObserverSite; onAccelerationChange?: (active: boolean) => void; onFlip: () => void;
}) {
  const id = useId();
  const near = { latitude: 16, longitude: sun.longitude + 70 };
  const [camera, setCamera] = useState(() => ({
    city: focusCity.id, reverse: projectEarthSite(locationOf(focusCity), near).z < 0,
  }));
  // Keep the renderer alive when a family changes city, and bring their marker into view.
  const reverse = camera.city === focusCity.id ? camera.reverse : projectEarthSite(locationOf(focusCity), near).z < 0;
  if (camera.city !== focusCity.id) setCamera({ city: focusCity.id, reverse });
  const view = reverse ? { latitude: -near.latitude, longitude: near.longitude + 180 } : near;
  const sameSite = cities.length === 2 && cities[0].id === cities[1].id;
  const markers = (sameSite ? cities.slice(0, 1) : cities).map(city => ({ city, ...projectEarthSite(locationOf(city), view) }));
  const light = projectOnGlobe(sun, view);
  const observer = useSceneObservation(Number(reverse), landmarks.globe);
  return <figure {...observer.controls} className="daylight-globe">
    <div role="img" aria-label={`Terre en rotation, éclairée par la ${reverse ? 'droite' : 'gauche'}.`}>
      <EarthDisc moving={moving} onAccelerationChange={onAccelerationChange} resolution={640} view={view} sun={sun} />
      <svg viewBox="-1 -1 2 2" aria-hidden="true">
        <defs><radialGradient id={id + '-day'} cx=".42" cy=".36" r=".73">
          <stop stopColor="#a3d4dc" /><stop offset=".8" stopColor="#40869e" /><stop offset="1" stopColor="#2f5972" />
        </radialGradient></defs>
        <g className="daylight-first-disc">
          <circle r={EARTH_DISC_RADIUS} fill="#172a44" stroke="#68859a" strokeWidth=".006" />
          <path d={buildIlluminatedDiscPath((1 + light.z) / 2, EARTH_DISC_RADIUS)}
            transform={`rotate(${Math.atan2(-light.y, light.x) * 180 / Math.PI})`} fill={`url(#${id}-day)`} />
        </g>
        {markers.map(({ x, y, z }, i) => z >= 0 && <g key={i} transform={`translate(${x * EARTH_DISC_RADIUS} ${-y * EARTH_DISC_RADIUS})`}>
          {i === 0 ? <>
            <circle r=".046" fill="#172332" stroke={colors[i]} strokeWidth=".009"/>
            <circle r=".013" fill={colors[i]} />
          </> : <path d="M0 -.059L.055 0 0 .059 -.055 0Z" fill={colors[i]} stroke="#112236" strokeWidth=".009" />}
        </g>)}
      </svg>
    </div>
    <figcaption>
      La lumière arrive de {reverse ? 'droite' : 'gauche'}. Retrouve le signe de chaque ville à côté de son horloge.
      {markers.map(({ city, z }, i) => <span key={city.id} className="block">
        <strong style={{ color: colors[i] }}>{i === 0 ? 'Rond' : 'Losange'} · {city.nameFr}</strong>
        {' · '}{z >= 0 ? 'sur cette face' : 'sur l’autre face'}
      </span>)}
      {sameSite && <span>Les deux horloges suivent cette ville.</span>}
    </figcaption>
    {observer.cap}
    <button type="button" className="tap rounded-lg px-2 text-sm underline" onClick={() => { onFlip(); setCamera({ city: focusCity.id, reverse: !reverse }); }}>Voir l’autre face</button>
  </figure>;
}
