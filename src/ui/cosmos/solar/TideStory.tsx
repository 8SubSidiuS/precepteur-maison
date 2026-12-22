'use client';

import { ObservationPhoto } from '../ObservationPhoto';
import { PaintedBody, sceneArt } from '../SkyPainting';
import { ObservationMark } from '../ObservationMark';
import { landmarks } from '../observationLandmarks';
import { useSceneObservation } from '../useSceneObservation';
import { useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import { EarthDiscMarker } from '../EarthDisc';
import { filmEnd, SkyPlayback, useSkyPlayback } from '../SkyPlayback';
import { beachAt, beachSlope, initialBucketM, type BeachFrame, type TidalDay } from '@/engines/cosmos/physics/tidalBeach';
import { beachLight, projectBeach, TidalBeach } from './TidalBeach';
import { BucketChallenge } from './BucketChallenge';
import { useAgeUi } from '@/ui/age';
import { formatSolarNumber } from './solarControls';

const duration = (sec: number) => {
  const minutes = Math.round(sec / 60);
  return Math.floor(minutes / 60) + ' h ' + String(minutes % 60).padStart(2, '0');
};
const tideSteps = [0, 15, 30, 45, 60, 75, 90, 105, filmEnd] as const;

/** A section through a plane beach rising one metre every fifty metres.
 * Heights and waterline use the same physical intersection. */
function BeachSection({ frame, bucketM, label, night }: {
  frame: BeachFrame; bucketM: number; label: string; night: number;
}) {
  const id = useId();
  const { shoreX, furthestX, bucketX } = projectBeach(frame, bucketM);
  const metresAcross = frame.spanM * 316 / 218;
  const bed = (x: number) => 112 - (x - 74) * 0.23;
  const y = bed(shoreX);
  return (
    <svg viewBox="0 0 316 166" role="img" aria-label={label + ', coupe de la plage. Seau à ' + bucketM + ' m du bord de départ.'}>
      <defs>
        <linearGradient id={id + 'sky'} x2="0" y2="1">
          <stop stopColor="#9ebfc4" />
          <stop offset=".8" stopColor="#e2e2ce" />
          <stop offset="1" stopColor="#f2e6cb" />
        </linearGradient>
        <linearGradient id={id + 'water'} gradientUnits="userSpaceOnUse" x1={shoreX} x2="0" y1="0" y2="0">
          {[0, 0.2, 0.45, 0.7, 1].map((fraction, index) => {
            // An illustrative extinction coefficient gives a transparent shoreline and deeper offshore water.
            const depth = ((fraction * shoreX * metresAcross) / 316) * beachSlope;
            return (
              <stop
                key={fraction}
                offset={fraction}
                stopColor={['#a9e0cd', '#80c9b9', '#4aada7', '#197c88', '#155c75'][index]}
                stopOpacity={0.18 + 0.8 * (1 - Math.exp(-1.5 * depth))}
              />
            );
          })}
        </linearGradient>
        <linearGradient id={id + 'sand'} x2=".25" y2="1">
          <stop stopColor="#e5c993" />
          <stop offset=".45" stopColor="#bd9d70" />
          <stop offset="1" stopColor="#8b745d" />
        </linearGradient>
        <clipPath id={id + 'beach'}><path d={`M0 ${bed(0)}L316 ${bed(316)}V166H0Z`} /></clipPath>
        <clipPath id={id + 'clip'}>
          <rect width="316" height="166" rx="8" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}clip)`}>
        <rect width="316" height="166" fill={`url(#${id}sky)`} />
        <image href="/illustrations/observatoire-v1/ciel-fond-maree.webp" width="316" height="235" preserveAspectRatio="xMidYMin slice" />
        <rect width="316" height="166" fill="#0a1432" opacity={0.74 * night} />
        <path d={`M0 ${bed(0)}L316 ${bed(316)}V166H0Z`} fill={`url(#${id}sand)`} />
        <g clipPath={`url(#${id}beach)`}>
          <image href="/illustrations/observatoire-v1/ciel-sable.webp" width="316" height="112"
            transform={`matrix(1 -.23 0 1 0 ${bed(0)})`} preserveAspectRatio="none" opacity=".93" />
        </g>
        {[8, 18, 34].map((d) => (
          <path
            key={d}
            d={`M0 ${bed(0) + d} Q126 ${bed(126) + d + 5} 316 ${bed(316) + d}`}
            stroke="#946f51"
            opacity=".12"
            fill="none"
          />
        ))}
        {furthestX > shoreX && <path
          d={`M${shoreX} ${y}L${furthestX} ${bed(furthestX)}v4Q${(shoreX + furthestX) / 2} ${(y + bed(furthestX)) / 2 + 9} ${shoreX} ${y + 8}Z`}
          fill="#795e45" opacity=".62" />}
        <g transform={`translate(${bucketX} ${bed(bucketX)})`}>
          <ellipse cy=".2" rx="14" ry="3" transform="rotate(-14)" fill="#493120" opacity=".53" />
          <image href={sceneArt('seau')} x="-15" y="-28" width="30" height="30" />
        </g>
        <path d={`M0 ${y}H${shoreX}L0 ${bed(0)}Z`} fill={`url(#${id}water)`} />
        <path d={`M0 ${y}H${shoreX}`} stroke="#072b49" strokeWidth="3" opacity=".65" />
        <path d={`M0 ${y}H${shoreX}`} stroke="#ecffff" strokeWidth="1.5" />
        <path d={`M${shoreX - 5} ${y + 1}l6-1 3 .3`} fill="none" stroke="#fff5dd" strokeWidth="2.1" />
        <rect width="316" height="166" fill="#152448" opacity={0.35 * night} />
        <g transform={`translate(${bucketX} ${bed(bucketX)})`}>
          <rect x="-32" y="-50" width="64" height="19" rx="6" fill="#071423" opacity=".93" />
          <text y="-36" textAnchor="middle" fontSize="12" fontWeight="650" fill="white">{bucketM} m</text>
          <circle r="2.7" fill="#ffda91" stroke="#071423" strokeWidth="1.4" />
        </g>
        <ObservationMark x={shoreX} y={y} radius={7} />
        <rect x="7" y="8" width="170" height="20" rx="5" fill="#fff5e1" opacity=".9" />
        <text x="14" y="22" fill="#163340" fontSize="12" fontWeight="650">
          {label}
        </text>
      </g>
    </svg>
  );
}

export function TideStory({ day, moonDistanceKm, unbound, onReset, children }: {
  day: TidalDay | null; moonDistanceKm: number; unbound: boolean; onReset: () => void; children: ReactNode;
}) {
  const film = useSkyPlayback(undefined, tideSteps[1], true, tideSteps, 10);
  const uid = useId();
  const young = useAgeUi().band === 'explorateur';
  const [side, setSide] = useState(false);
  const [bucketFromStartM, setBucket] = useState(initialBucketM);
  const { pause } = film;
  useEffect(pause, [day, pause]);
  // Keep the usual and double-distance experiments on the same one-metre ruler.
  const graphRangeM = Math.max(1, Math.ceil(day ? day.high - day.low : 0));
  const chart = useMemo(() => {
    if (!day) return '';
    return Array.from({ length: 181 }, (_, i) => {
      const t = day.stops[4] * i / 180;
      return (6 + 288 * i / 180) + ',' + (39 - 33 * (day.height(t) - day.low) / graphRangeM);
    }).join(' ');
  }, [day, graphRangeM]);
  const observer = useSceneObservation([film.frame, day?.low, day?.high, side, bucketFromStartM].join(), landmarks.beach);
  if (!day) return <section className="sky-story">
    <h2>Pourquoi la mer monte-t-elle ?</h2>
    <p>{unbound ? 'Avec cette gravité, la Terre tourne trop vite pour retenir l’eau à son équateur.' : 'Avec ces réglages, on ne peut plus calculer la marée sur cette plage.'}</p>
    <button type="button" className="sky-scene-action" onClick={onReset}>Retrouver la plage de départ</button>
  </section>;
  const beach = beachAt(day, film.frame / 30);
  const { t, height, travelM, recordM: furthestM } = beach;
  const angle = day.beachAngle(t),
    moon = day.moonAngle(t),
    sun = day.sunAngle(t);
  const { night, sky } = beachLight(angle - sun);
  const stop = film.frame % 30 === 0 ? film.frame / 30 : -1;
  const riseCm = Math.round(travelM * beachSlope * 100);
  const rising = day.velocity(t) > 0;
  const tide = stop < 0 ? (rising ? 'La mer monte' : 'La mer descend')
    : stop % 2 === 0 ? 'Marée basse' : 'Marée haute';
  const facing = Math.cos(angle - moon);
  const atHigh = facing > 0.7 ? 'Ta plage passe du côté de la Lune.'
    : facing < -0.7 ? 'Ta plage passe du côté opposé à la Lune.' : 'La Lune est sur le côté. Le Soleil agit aussi sur l’océan.';
  const explanation = stop === 0 ? 'Suis le point orange. La Terre tourne et entraîne ta plage vers une bosse d’eau.'
    : stop === 1 ? atHigh + ' Le point orange traverse une bosse. L’eau est haute sur ta plage.'
    : stop === 3 ? atHigh + ' La mer est haute une deuxième fois, ' + duration(day.stops[3] - day.stops[1]) + ' après la première.'
    : stop === 2 ? 'La plage est passée entre les deux bosses. La mer est basse. La Terre continue de tourner vers la seconde bosse.'
    : stop === 4 ? 'La plage est passée deux fois sous une bosse. Regarde le sable foncé. Il garde la trace de la plus grande avancée de l’eau.'
    : rising ? 'La plage tourne vers une zone où l’eau est plus haute. Le bord de la mer avance sur le sable.'
    : 'La plage quitte une zone où l’eau est plus haute. Le niveau baisse et le sable mouillé réapparaît.';
  let bucket = 'Le seau est hors de l’eau.';
  if (travelM >= bucketFromStartM) bucket = 'L’eau a atteint le seau.';
  else if (furthestM >= bucketFromStartM) bucket = 'L’eau a atteint le seau puis s’est retirée.';
  else if (film.frame === filmEnd) bucket = 'Ton seau est resté au sec toute la journée.';
  const degrees = 180 / Math.PI;
  const reliefScale = Math.min(15, 18 / (day.globalHigh - day.globalLow));
  const outline = Array.from({ length: 120 }, (_, i) => {
    const a = (i * Math.PI) / 60,
      r = 28 + reliefScale * (day.heightAt(a, t) - day.globalLow);
    return 62 + r * Math.cos(a) + ',' + (60 - r * Math.sin(a));
  }).join(' ');
  // Schematic distances: keep the Moon outside the exaggerated ocean at every setting.
  const orbitRadius = 47 + 28 * (moonDistanceKm / 800_000);
  const moonX = 62 + orbitRadius * Math.cos(moon), moonY = 60 - orbitRadius * Math.sin(moon);
  const sunX = 62 + 92 * Math.cos(sun), sunY = 60 - 92 * Math.sin(sun);
  return (
    <section {...observer.controls} className="sky-story tide-story" aria-labelledby={uid}>
      <header>
        <div className="observation-intro">
          <ObservationPhoto subject="marees" />
          <h2 id={uid}>Pourquoi la mer monte-t-elle&nbsp;?</h2>
          <p>Tu as posé ton seau à {bucketFromStartM} m du bord de l’eau. À marée haute, la mer va-t-elle le toucher ?</p>
        </div>
      </header>
      <div className="tide-views">
        <figure className="tide-beach">
          <div className="beach-actions">
            <div role="group" aria-label="Point de vue sur la plage">
              <button type="button" aria-pressed={!side} onClick={() => { pause(); setSide(false); }}>De dessus</button>
              <button type="button" aria-pressed={side} onClick={() => { pause(); setSide(true); }}>De côté</button>
            </div>
            <BucketChallenge bucketM={bucketFromStartM} onOpen={pause} onPlace={distance => {
              setBucket(distance);
              film.cancel();
            }} />
          </div>
          {side
            ? <BeachSection frame={beach} bucketM={bucketFromStartM} label={tide + ' · ' + sky} night={night} />
            : <TidalBeach frame={beach} bucketM={bucketFromStartM} label={tide + ' · ' + sky} night={night} />}
          <figcaption className="sky-story-readout">
            <span>Temps écoulé · {duration(t)}</span>
            <span>Niveau de l’eau · {riseCm > 0 ? '+' : ''}{formatSolarNumber(riseCm, 0)} cm</span>
          </figcaption>
        </figure>
        <div className="tide-play">
          <div className="tide-shortcuts" role="group" aria-label="Comparer la plage à marée haute et à marée basse">
            <button type="button" aria-pressed={stop === 1} onClick={() => film.seek(30)} aria-label="Première marée haute">1ʳᵉ marée haute</button>
            <button type="button" aria-pressed={stop === 2} onClick={() => film.seek(60)}>Marée basse</button>
            <button type="button" aria-pressed={stop === 3} onClick={() => film.seek(90)} aria-label="Deuxième marée haute">2ᵉ marée haute</button>
          </div>
          <SkyPlayback film={film} reading={tide} />
          <label className="tide-time">
            Parcourir la marée{' '}
            <input
              type="range"
              min="0"
              max={filmEnd}
              value={film.frame}
              aria-valuetext={tide + ', ' + duration(t)}
              onChange={(e) => film.seek(e.target.valueAsNumber)}
            />
          </label>
        </div>
        <p className="tide-shore-distance" aria-live={film.playing ? 'off' : 'polite'}>
          <strong>{bucket}</strong>{' '}
          {film.frame === filmEnd
            ? `Au plus loin, l’eau a avancé de ${formatSolarNumber(furthestM, 1)} m vers ton seau, posé à ${bucketFromStartM} m.`
            : Math.abs(travelM - bucketFromStartM) < 0.5 ? 'Le bord de l’eau arrive à moins de 50 cm du pied du seau.'
            : Math.abs(travelM) < 0.5
              ? (film.frame === 0 ? 'L’eau est à sa position de départ. Choisis la première marée haute.' : 'Le bord de l’eau est tout près de sa position de départ.')
              : `Le bord de l’eau a ${travelM > 0 ? 'avancé' : 'reculé'} de ${formatSolarNumber(Math.abs(travelM), 0)} m depuis le départ.`}
        </p>
        <figure className="tide-globe">
          <svg viewBox="-44 -55 217 215" role="img" aria-label={`Vue du pôle Nord. Le point orange est ta plage. La Lune est à ${formatSolarNumber(moonDistanceKm, 0)} km. Le repère doré montre la direction du Soleil.`}>
            <circle cx="62" cy="60" r={orbitRadius} fill="none" stroke="#66798c" strokeDasharray="1 5" />
            <g transform={`translate(62 60) rotate(${-sun * degrees})`}>
              <path d="M48 0H88" stroke="#ffca70" strokeDasharray="3 2" />
            </g>
            <PaintedBody body="sun" x={sunX} y={sunY} r={8} />
            <polygon points={outline} stroke="#8bdfdf" fill="#277190" strokeWidth="1.5" />
            <circle cx="62" cy="60" r="27" fill="#1f4860" stroke="#86acc1" />
            <EarthDiscMarker
              x={62}
              y={60}
              radius={27}
              resolution={film.playing ? 88 : 144}
              moving={film.playing}
              view={{ latitude: 90, longitude: -90 - angle * degrees }}
              sun={{ latitude: 0, longitude: (sun - angle) * degrees }}
            />
            <text x="62" y="64" paintOrder="stroke" stroke="#102036" strokeWidth="3" textAnchor="middle" fill="#eff7fb" fontSize="12" fontWeight="700">
              Terre
            </text>
            <PaintedBody body="moon" x={moonX} y={moonY} r={8} />
            <text x={Math.max(-8, Math.min(140, moonX))} y={moonY + 19} paintOrder="stroke" stroke="#0c1726" strokeWidth="3" textAnchor="middle" fill="#e1dfd4" fontSize="12" fontWeight="600">
              Lune
            </text>
            <circle
              cx={62 + 28 * Math.cos(angle)}
              cy={60 - 28 * Math.sin(angle)}
              r="4"
              fill="#ffa660"
              stroke="#492b1d"
            />
            <text x={Math.max(-22, Math.min(150, sunX))} y={sunY - 10} paintOrder="stroke" stroke="#0c1726" strokeWidth="3" textAnchor="middle" fontSize="12" fontWeight="600" fill="#ffd384">Soleil</text>
          </svg>
          <figcaption>Le point orange montre où se trouve ta plage. Les deux bosses bleues montrent où l’eau est plus haute.</figcaption>
        </figure>
        <p className="tide-why">{explanation}</p>
      </div>
      <p>{young
        ? 'La Lune attire l’eau de la mer. L’eau forme deux bosses. Quand ta plage passe dans une bosse, la mer monte.'
        : 'La Lune attire la Terre et son eau. Elle tire un peu plus fort sur le côté proche et un peu moins fort sur le côté éloigné. Cette différence étire l’océan et forme deux bosses. Le Soleil agit aussi, mais moins que la Lune.'} Pour simplifier, le globe est dessiné avec de l’eau partout.</p>
      {observer.cap}
      {children}
      <div className="tide-trace">
        <p><strong>Le niveau de l’eau sur ta plage</strong><br/>Chaque sommet marque une marée haute. Le zéro est le niveau le plus bas de cet essai. Compare la hauteur des deux sommets.</p>
        <div className="tide-height-key"><span>Haut de la règle</span><span>{formatSolarNumber(graphRangeM * 100, 0)} cm</span></div>
        <div className="tide-plot">
          <svg
            viewBox="0 0 300 46"
            preserveAspectRatio="none"
            role="img"
            aria-label="Hauteur de l’eau sur la plage au fil du temps. Les sommets de la courbe sont les marées hautes."
          >
            <path d="M6 6H294" stroke="#607387" strokeDasharray="3 5" vectorEffect="non-scaling-stroke" />
            <polygon points={`6,39 ${chart} 294,39`} fill="#397c8b" fillOpacity=".33" />
            <path d="M6 39H294" stroke="#849aaa" />
            <line x1={6 + 288*t/day.stops[4]} x2={6 + 288*t/day.stops[4]} y1="6" y2="39" stroke="#ffc995" strokeDasharray="2 3" vectorEffect="non-scaling-stroke" />
            <polyline
              points={chart}
              fill="none"
              stroke="#85d8d4"
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          <span
            aria-hidden="true"
            style={{
              left: (6 + (288 * t) / day.stops[4]) / 3 + '%',
              top: ((39 - (33 * height) / graphRangeM) / 46) * 100 + '%',
            }}
          />
        </div>
        <div className="tide-height-key"><span>Niveau le plus bas</span><span>0 cm</span></div>
        <div className="tide-hours" aria-hidden="true">
          <span>0 h</span>
          <span>{duration(day.stops[4])}</span>
        </div>

      </div>
      <details>
        <summary>Est-ce pareil sur ma plage ?</summary>
        <p>Notre plage est à l’équateur, sur une Terre imaginée toute couverte d’eau. Dans cet essai, il s’écoule {duration(day.stops[3] - day.stops[1])} entre les deux marées hautes. La marée fait varier le niveau de la mer pendant des heures. Sur une vraie côte, elle arrive sous forme de très longues vagues. La forme des baies et la profondeur de la mer changent la hauteur et l’heure des marées. Certaines côtes ont une seule marée haute par jour.</p>
      </details>
      <small className="text-slate-300">
        Sur cette plage, le sable monte de 1 m tous les 50 m. Quand le niveau monte de 10 cm, la mer avance donc de 5 m sur le sable. Le seau est agrandi. Le point à sa base indique sa position. La pente et les bosses sont exagérées. Les astres sont rapprochés.
      </small>
    </section>
  );
}
