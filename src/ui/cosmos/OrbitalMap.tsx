'use client';

import { useState } from 'react';
import { projectPlanetariumPosition } from '@/engines/cosmos/labs/planetarium';
import { norm3, sub3 } from '@/engines/cosmos/physics/ephemeris';
import type { Vec3, WorldSnapshot } from '@/engines/cosmos/types';
import { EarthDiscMarker } from './EarthDisc';
import { earthView } from '@/engines/cosmos/renderer/earthView';
import { SkyMapGestures } from './SkyMapGestures';

const initial = { yaw: -15, tilt: 42, zoom: 1 };
export function OrbitalMap({ snapshot, orbit }: { snapshot: WorldSnapshot; orbit: readonly Vec3[] }) {
  const [camera, setCamera] = useState(initial);
  const az = camera.yaw * Math.PI / 180, tilt = camera.tilt * Math.PI / 180;
  const earth = earthView(snapshot,
    [Math.cos(az), -Math.sin(az), 0],
    [Math.sin(az) * Math.cos(tilt), Math.cos(az) * Math.cos(tilt), -Math.sin(tilt)],
    [Math.sin(az) * Math.sin(tilt), Math.cos(az) * Math.sin(tilt), Math.cos(tilt)]);
  const relative = sub3(snapshot.bodies.moon.positionM, snapshot.bodies.earth.positionM);
  const radius = Math.max(1, ...orbit.map(norm3), norm3(relative));
  function project(point: Vec3) {
    const [x,y,z] = projectPlanetariumPosition(point, camera.yaw,camera.tilt);
    const scale = 86 * camera.zoom / radius;
    return [166 + x*scale, 104 - y*scale, z];
  }
  const [mx,my,depth] = project(relative);
  const moon = <g><circle cx={mx} cy={my} r="6" fill="#dfdfd7" stroke="#f6f1d9" strokeWidth="1.2" /></g>;
  return <section className="overflow-hidden rounded-card border border-slate-700 bg-[#091424] text-white" aria-label="Carte Terre–Lune en relief">
    <div className="flex flex-wrap items-baseline justify-between gap-2 px-3 py-2">
      <div>
        <strong>Autour de la Terre</strong>
        <p className="text-sm text-slate-300">L’orbite, c’est le chemin de la Lune autour de la Terre. Fais glisser la carte pour la voir sous tous les angles.</p>
      </div>
      <span className="rounded-chip bg-white/10 px-2 py-0.5 text-xs text-sky-200">Vu en 3D depuis l’espace</span>
    </div>
    <SkyMapGestures onRotate={(dx,dy) => setCamera(c => ({...c,yaw:(c.yaw+dx*.45)%360,tilt:Math.max(-85,Math.min(85,c.tilt+dy*.4))}))}
      onZoom={step => setCamera(c => ({...c,zoom:Math.min(1.6,Math.max(.55,c.zoom*Math.exp(-step)))}))} onRecenter={() => setCamera(initial)}>
      <svg viewBox="0 0 332 208" role="img" aria-label="La Terre au centre, la Lune sur sa trajectoire calculée" className="mx-auto block max-h-[290px] w-full">
        <polyline points={orbit.map(p => project(p).slice(0,2).join(',')).join(' ')} fill="none" stroke="#789fbd" strokeWidth="1.6"/>
        {depth < 0 && moon}<EarthDiscMarker x={166} y={104} radius={13} resolution={96} {...earth} />{depth >= 0 && moon}
        <g fill="#f2f7fa" fontSize="12.5" fontWeight="600" paintOrder="stroke" stroke="#091424" strokeWidth="3.5">
          <text x="166" y="133" textAnchor="middle">Terre</text><text x={mx} y={Math.max(15,my-11)} textAnchor="middle">Lune</text>
        </g>
      </svg>
    </SkyMapGestures>
    <p className="px-3 py-2 text-xs text-slate-300">Distance Terre–Lune · {Math.round(norm3(relative)/1000).toLocaleString('fr-FR')} km. Les astres sont agrandis pour les repérer.</p>
  </section>;
}
