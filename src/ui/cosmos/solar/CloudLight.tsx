import { SkyWash, PaintedBody, sceneArt } from '../SkyPainting';
import { horizonLight } from '@/ui/mascotte/light';
import { ObservationMark } from '../ObservationMark';
import { landmarks } from '../observationLandmarks';
import { useSceneObservation } from '../useSceneObservation';
import { useEffect, useId, useRef, useState } from 'react';
import { solarClearanceInRadii } from '@/engines/cosmos/physics/earthAtmosphere';
import { getObserverSiteById } from '@/engines/cosmos/physics/constants';
import { solarAltitude, subsolarPoint } from '@/engines/cosmos/physics/daylight';
import { solarRadiusDeg } from '@/engines/cosmos/physics/sunset';
import { useReadingPace } from '../SkyPlayback';
import { formatSolarNumber } from './solarControls';
import { visibleSolarDisc } from '@/engines/cosmos/physics/solarPhotosphere';

const groundY = 116;
const pixelsPerKm = 7;
const skyTopKm = groundY / pixelsPerKm;

// Both views use the same real evening. At this instant the horizon cuts the
// solar disc at a height of 6 km while the whole disc is hidden at sea level.
const site = getObserverSiteById('montreal')!;
const exampleSun = subsolarPoint(Date.UTC(2026, 8, 22, 23, 1));
const exampleAltitude = solarAltitude(site.latitudeDeg, site.longitudeDeg, exampleSun);
const exampleRadius = solarRadiusDeg(exampleSun.distanceAu);

// Both photographs are illustrations without a disc, registered at the same
// horizon (350 of 484 source pixels). Magnify the disc, not its visible fraction.
function SunsetHorizon({ height }: { height: number }) {
  const id = useId();
  const horizon = 87.5;
  const radius = 16;
  const clearance = solarClearanceInRadii(exampleAltitude, height, exampleRadius);
  const fraction = visibleSolarDisc(clearance);
  const cy = horizon - radius * clearance;
  return <svg className="sunset-panorama" viewBox="0 0 350 121" role="img"
    aria-label={fraction === 0 ? 'Horizon orangé, sans disque visible.' : 'Un arc de Soleil apparaît au milieu de l’horizon.'}>
    <defs>
      <linearGradient id={id + 'dusk'} x2="0" y2="1">
        <stop stopColor="#284271" /><stop offset=".72" stopColor="#fa8555" />
        <stop offset=".725" stopColor="#594459" /><stop offset="1" stopColor="#152744" />
      </linearGradient>
      <clipPath id={id + 'above'}><rect width="350" height={horizon} /></clipPath>
      <radialGradient id={id + 'glow'}>
        <stop stopColor="#fffddb" /><stop offset=".3" stopColor="#ffdc72" stopOpacity=".84" />
        <stop offset="1" stopColor="#ff8324" stopOpacity="0" />
      </radialGradient>
    </defs>
    <rect width="350" height="121" fill={`url(#${id}dusk)`} />
    <image href={sceneArt('crepuscule-sol')} width="350" height="121" />
    <image href={sceneArt('crepuscule-nuage')} width="350" height="121" opacity={Math.min(1, height / 5)} />
    {fraction > 0 && <g clipPath={`url(#${id}above)`}>
      <circle cx="175" cy={cy} r="61" fill={`url(#${id}glow)`} />
      <circle className="sunset-disc" cx="175" cy={cy} r={radius} fill="#fffddd" />
    </g>}
    <path d="M121 87.5h25m-4 -3 4 3-4 3 M229 87.5h-25m4 -3-4 3 4 3"
      stroke="#fff9cc" strokeWidth="1.6" strokeLinecap="round" fill="none" />
  </svg>;
}

export function SunsetDiscovery({ after, comparison = false }: { after: boolean; comparison?: boolean }) {
  const { calm, pace } = useReadingPace();
  const destination = after ? 6 : 0;
  const [height, setHeight] = useState(destination);
  const cursor = useRef<number>(destination);
  useEffect(() => {
    if (calm) { cursor.current = destination; setHeight(destination); return; }
    const from = cursor.current;
    if (from === destination) return;
    const duration = Math.abs(destination - from) * (pace === 'slow' ? 600 : 360);
    const start = performance.now();
    let request: number;
    function draw(now: number) {
      const fraction = Math.min(1, (now - start) / duration);
      cursor.current = from + (destination - from) * fraction;
      setHeight(cursor.current);
      if (fraction < 1) request = requestAnimationFrame(draw);
    }
    request = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(request);
  }, [destination, pace, calm]);
  const altitude = calm ? destination : height;
  return <div className="sunset-discovery">
    <SunsetHorizon height={altitude} />
    {!comparison && <CloudLight altitude={exampleAltitude} solarRadius={exampleRadius} place="au-dessus de Montréal" playing={false} heightKm={altitude} />}
  </div>;
}

export function CloudLight({ altitude, solarRadius, place, playing, onChangeHeight, heightKm, initialHeight = 6 }: {
  altitude: number; solarRadius: number; place: string; playing: boolean; onChangeHeight?: (height: number) => void; heightKm?: number; initialHeight?: number;
}) {
  const [chosenHeight, setHeight] = useState(initialHeight);
  const height = heightKm ?? chosenHeight;
  const id = useId();
  const clearance = (km: number) => solarClearanceInRadii(altitude, km, solarRadius);
  const sun = clearance(height);
  const visible = visibleSolarDisc(sun);
  const observer = useSceneObservation(height, landmarks.cloud, horizonLight(sun * solarRadius));
  const betweenViews = heightKm !== undefined && height > 0 && height < 6;
  const caption = betweenViews ? (visible === 0 ? 'À cette hauteur, la Terre cache encore le Soleil.' : 'À cette hauteur, le Soleil commence à dépasser de l’horizon.')
    : visible === 0 ? (height === 0 ? 'Depuis le sol, la Terre cache tout le Soleil.' : 'La Terre cache tout le Soleil au sommet du nuage.')
    : visible === 1 ? 'Au sommet du nuage, le Soleil est visible en entier.'
    : 'Au sommet du nuage, seule une partie du Soleil dépasse de l’horizon.';
  const observerY = groundY - pixelsPerKm * height;
  const cloudHeight = heightKm === undefined ? height : 6;
  const cloudTransform = `translate(109 ${groundY - pixelsPerKm * cloudHeight}) scale(1 ${Math.min(1, cloudHeight / 4)})`;
  const cloudArt = sceneArt('nuage');
  const vapour = <g transform={cloudTransform}>
    <path d="M-45 19Q-39 12-29 13Q-21 6-11 8Q-4 1 0 1Q7 1 11 8Q21 10 24 18Q5 28-14 24Q-33 27-45 19Z" fill="#eddebf" />
    <image href={cloudArt} x="-71" y="-9" width="114" height="56" preserveAspectRatio="none" />
  </g>;
  // Sample the shadow by physical height so the summit can be lit while the base is dark.
  const shadow = Array.from({ length: 49 }, (_, i) => {
    const t = i / 48;
    return <stop key={i} offset={t} stopColor="#0b1c40" stopOpacity={0.8 * (1 - visibleSolarDisc(clearance(skyTopKm * (1 - t))))} />;
  });
  return <section {...observer.controls} className="sky-manipulation" aria-label="L’ombre de la Terre dans l’air">
    {heightKm === undefined && <><h3>Le Soleil atteint-il encore ton nuage ?</h3>
    <p>Place un nuage {place}. Monte-le avec le curseur. Le point sur son sommet est ta place. La petite fenêtre à droite montre le Soleil que tu y verrais.</p></>}
    <svg role="img" aria-label={caption} viewBox={heightKm === undefined ? '0 0 325 139' : '0 46 325 89'} className="sky-experiment-frame cloud-cross-section">
      <defs>
        <linearGradient id={id + 'sky'} x2="0" y2="1"><stop stopColor="#637fa7" /><stop offset="1" stopColor="#ffc58d" /></linearGradient>
        <linearGradient id={id + 'shadow'} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2={groundY}>{shadow}</linearGradient>
        <mask id={id + 'cloud'} maskUnits="userSpaceOnUse" x="0" y="0" width="325" height={groundY} style={{maskType: 'alpha'}}>
          {vapour}
        </mask>
        <clipPath id={id + 'sky-window'}><rect x="204" y="24" width="112" height="43" /></clipPath>
      </defs>
      <rect width="325" height={groundY} fill={`url(#${id}sky)`} />
      <g opacity=".42"><SkyWash width={325} height={groundY} daylight={Math.max(0, Math.min(1, (altitude + 7) / 12))} /></g>
      <rect width="325" height={groundY} fill={`url(#${id}shadow)`} />
      {vapour}
      <rect width="325" height={groundY} mask={`url(#${id}cloud)`} fill={`url(#${id}shadow)`} opacity=".85" />
      <rect y={groundY} width="325" height="19" fill="#243d44" />
      <g fill="#fff4dc" fontSize="15">
        <path d={`M53 ${observerY}H109`} stroke="#fff4dc" strokeDasharray="2 3" />
        <circle cx="109" cy={observerY} r="2.5" fill="#fff4dc" stroke="#283e59" />
        <text x="49" y={observerY-3} textAnchor="end">{formatSolarNumber(height)} km</text>
        <text x="14" y="131">Sol</text>
      </g>
      {heightKm !== undefined ? <g>
        <path d={`M119 ${observerY}H185`} stroke="#ffedb4" strokeDasharray="4 3" strokeWidth="1.5" />
        <circle cx="109" cy={observerY} r="5" stroke="#fffcdd" strokeWidth="2" fill="#e79024" />
        <rect x="185" y={observerY-14} width="130" height="28" rx="14" fill="#16293f" />
        <text x="250" y={observerY+5} textAnchor="middle" fill="#fff6d8" fontSize="14">Tu es ici</text>
      </g> : <>
      <path d={`M113 ${observerY} H141 L181 47 H203`} fill="none" stroke="#243446" strokeWidth="3"/>
      <path d={`M113 ${observerY} H141 L181 47 H203`} fill="none" stroke="#fff2cf" strokeWidth="1.4" strokeDasharray="4 3"/>
      <rect x="203" y="7" width="114" height="96" rx="8" fill="#283e59" stroke="#aec4cb" />
      <text x="260" y="23" textAnchor="middle" fill="#f2f5f1" fontSize="15">{height === 0 ? 'Au sol' : betweenViews ? 'En chemin' : 'Au sommet'}</text>
      <circle cx="260" cy={67 - 13 * Math.max(-1.5, Math.min(1.5, sun))} r="13"
        fill="#ffda8e" stroke="#fff3c8" strokeWidth=".6" clipPath={`url(#${id}sky-window)`} />
      <g clipPath={`url(#${id}sky-window)`}><PaintedBody body="sun" x={260} y={67 - 13 * Math.max(-1.5, Math.min(1.5, sun))} r={13} /></g>
      <path d="M204 67H316" stroke="#c5d2d1" />
      <ObservationMark x={109} y={observerY} radius={6} />
      <text x="260" y="85" textAnchor="middle" fill="#d9e4e9" fontSize="15">Horizon</text>
      </>}
    </svg>
    {heightKm === undefined && <>{observer.cap}
    <label>Hauteur du sommet · {height} km<input type="range" aria-label="Hauteur du nuage à comparer" aria-valuetext={height + ' km'}
      min="1" max="12" value={height} onChange={e => { const next = e.currentTarget.valueAsNumber; onChangeHeight?.(next); setHeight(next); }} /></label>
    <div className="sunset-stops" role="group" aria-label="Comparer deux hauteurs de nuage">
      {[1, 12].map(km => <button key={km} type="button" aria-pressed={height === km} onClick={() => {
        if (height !== km) { onChangeHeight?.(km); setHeight(km); }
      }}>{km === 1 ? 'Nuage bas · 1 km' : 'Nuage haut · 12 km'}</button>)}
    </div>
    <output aria-live={playing ? 'off' : 'polite'}>{caption}</output>
    <p>La Terre est ronde : plus tu montes, plus tu vois loin. Ici, on suit la lumière en ligne droite. Dans le ciel vu du sol, l’air dévie aussi un peu les rayons près de l’horizon.</p></>}
  </section>;
}
