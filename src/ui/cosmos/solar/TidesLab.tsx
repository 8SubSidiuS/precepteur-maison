'use client';

import { DiagramSun, PaintedBody, SpaceWash } from '../SkyPainting';
import { ComparedLengths } from '../ComparedLengths';

import { landmarks } from '../observationLandmarks';
import { useSceneObservation } from '../useSceneObservation';
import { EarthDiscMarker } from '../EarthDisc';
import { meanMoonDistanceKm } from '@/engines/cosmos/physics/tidalBeach';
import { TideStory } from './TideStory';
import { canRetainEquatorialOcean, tidalDay } from '@/engines/cosmos/physics/tidalDay';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { Vec3 } from '@/engines/cosmos/types';
import {
  AU_METERS, computeEffectiveMuM3PerS2, computeInertialMassKg, DEG_TO_RAD, DE440_MU_EARTH_M3_PER_S2,
  DE440_MU_MOON_M3_PER_S2, DE440_MU_SUN_M3_PER_S2, EARTH_MEAN_RADIUS_M, KM_TO_M, MOON_MEAN_RADIUS_M, SUN_NOMINAL_RADIUS_M,
} from '@/engines/cosmos/physics/constants';
import {
  differentialAcceleration, EARTH_EQUILIBRIUM_TIDE_DOMAIN, equatorialTideRangeM, equilibriumTides, fluidRocheLimit,
  sphericalDensityKgM3, type TidePerturber,
} from '@/engines/cosmos/physics/tides';
import { useToolDraft } from '@/ui/outils/useToolDraft';
import { formatSolarNumber as fmt, inSolarRange, solarDraftKey, SolarPreset, SolarSlider, type SolarLabProps } from './solarControls';

interface TideSettings {
  moonDistanceKm: number;
  angleDeg: number;
  gravityScale: number;
  earthMassScale: number;
  amplification: number;
  satelliteDensityRatio: number;
  rocheDistanceRadii: number;
}

const radius = EARTH_MEAN_RADIUS_M;
const reference: TideSettings = {
  moonDistanceKm: meanMoonDistanceKm, angleDeg: 0, gravityScale: 1, earthMassScale: 1, amplification: 3_000_000,
  satelliteDensityRatio: 1, rocheDistanceRadii: 3,
};
const comparison: TideSettings = { ...reference, moonDistanceKm: 2 * meanMoonDistanceKm };
const minimumMoonDistanceKm = Math.round(3 * radius / KM_TO_M);
const isSettings = (value: unknown): value is TideSettings => {
  if (!value || typeof value !== 'object') return false;
  const draft = value as Partial<TideSettings>;
  return inSolarRange(draft.moonDistanceKm, minimumMoonDistanceKm, 800_000)
    && inSolarRange(draft.angleDeg, 0, 180) && inSolarRange(draft.gravityScale, 0, 2)
    && inSolarRange(draft.earthMassScale, 0.0001, 2) && inSolarRange(draft.amplification, 0, 5_000_000)
    && inSolarRange(draft.satelliteDensityRatio, 0.5, 8) && inSolarRange(draft.rocheDistanceRadii, 1.2, 4);
};

const direction = (degrees: number): Vec3 => [Math.cos(degrees * DEG_TO_RAD), Math.sin(degrees * DEG_TO_RAD), 0];
const scale = ([x, y, z]: Vec3, factor: number): Vec3 => [x * factor, y * factor, z * factor];

function TidesDiagram({ perturbers, heightM, amplification, solarAngle, moonDistanceKm }: {
  perturbers: TidePerturber[]; heightM: ((normal: Vec3) => number) | null; amplification: number; solarAngle: number; moonDistanceKm: number;
}) {
  const marker = useId();
  const centerX = 155;
  const centerY = 126;
  const earthRadius = 56;
  const moonOffset = 88 + 30 * moonDistanceKm / 800_000;
  const toX = (x: number) => centerX + x;
  const toY = (y: number) => centerY - y;
  const sunDirection = direction(solarAngle);
  const sunMarkerRadius = 1 / Math.hypot(sunDirection[0] / 137, sunDirection[1] / 94);
  const sunX = toX(sunMarkerRadius * sunDirection[0]);
  const sunY = toY(sunMarkerRadius * sunDirection[1]);
  const samples = heightM && Array.from({ length: 120 }, (_, index) => {
    const unit = direction(3 * index);
    return { unit, offset: earthRadius * amplification * heightM(unit) / radius };
  });
  const offsets = samples?.map(s => s.offset) ?? [];
  const reliefScale = Math.min(1, 30 / Math.max(1, ...offsets), 43 / Math.max(1, ...offsets.map(x => -x)));
  const outline = samples?.map(({ unit, offset }) => {
    const [x, y] = scale(unit, earthRadius + offset * reliefScale);
    return `${toX(x)},${toY(y)}`;
  }).join(' ');
  const arrows = Array.from({ length: 12 }, (_, i) => {
    const unit = direction(i * 30);
    return { unit, acceleration: differentialAcceleration(scale(unit, radius), perturbers) };
  });
  const maxAcceleration = Math.max(...arrows.map(a => a.acceleration ? Math.hypot(...a.acceleration) : 0));
  const arrowScale = maxAcceleration > 0 ? Math.min(12e6, 34 / maxAcceleration) : 0;
  return (
    <svg viewBox="0 0 310 257" role="img" aria-label={outline
      ? 'La Terre vue du pôle Nord. Le contour turquoise montre le niveau de l’océan autour de l’équateur.'
      : 'La Terre vue du pôle Nord. Avec ces réglages, la hauteur de l’océan est inconnue.'}
      className="h-auto w-full rounded-xl bg-slate-950">
      <defs>
        <marker id={marker} markerWidth="4" markerHeight="4" refX="3.6" refY="2" orient="auto">
          <path d="M0,0 L4,2 L0,4 Z" fill="#f0f9ff" />
        </marker>
      </defs>
      <line x1={toX(-110)} y1={centerY} x2={toX(moonOffset)} y2={centerY} stroke="#64748b" strokeDasharray="4 4" />
      <line x1={centerX} y1={centerY} x2={sunX} y2={sunY}
        stroke="#fbbf24" strokeDasharray="4 4" />
      {outline && <polygon points={outline} fill="#0e7490" stroke="#67e8f9" strokeWidth="2" />}
      <circle cx={centerX} cy={centerY} r={earthRadius} fill="#214962" />
      <EarthDiscMarker x={centerX} y={centerY} radius={earthRadius} resolution={192} view={{ latitude: 90, longitude: -90 }}
        sun={{ latitude: 0, longitude: solarAngle }} />
      <circle cx={centerX} cy={centerY} r={earthRadius} fill="none" stroke="#93c5fd" strokeDasharray="3 3" />
      {outline && <path d={`M${outline}Z`} fill="none" stroke="#67e8f9" strokeWidth="1.6" />}
      {arrows.map(({ unit, acceleration }, index) => {
        if (!acceleration || Math.hypot(...acceleration) === 0) return null;
        const [x, y] = scale(unit, earthRadius);
        return <line key={index} x1={toX(x)} y1={toY(y)} x2={toX(x + acceleration[0] * arrowScale)} y2={toY(y + acceleration[1] * arrowScale)}
          stroke="#f0f9ff" strokeWidth="1.7" markerEnd={`url(#${marker})`} />;
      })}
      <text x={centerX} y={centerY + 4} fill="#f1f5f9" stroke="#0c1a2d" strokeWidth="3" paintOrder="stroke" textAnchor="middle" fontSize="12.5" fontWeight="700">Terre</text>
      <PaintedBody body="moon" x={toX(moonOffset)} y={centerY} r={8.5} />
      <text x={toX(moonOffset)} y={centerY + 24} fill="#e2e8f0" stroke="#020617" strokeWidth="3" paintOrder="stroke" textAnchor="middle" fontSize="12" fontWeight="600">Lune</text>
      <DiagramSun x={sunX} y={sunY} r={10} />
      <text x={Math.max(28, Math.min(282, sunX))} y={sunY < 32 ? sunY + 24 : sunY - 15}
        fill="#fde68a" stroke="#020617" strokeWidth="3" paintOrder="stroke" textAnchor="middle" fontSize="12" fontWeight="600">Soleil</text>
      <text x="10" y="18" fill="#cbd5e1" stroke="#020617" strokeWidth="3" paintOrder="stroke" fontSize="11.5" fontWeight="600">Vu du pôle Nord</text>
      <text x={centerX} y="246" fill="#cbd5e1" stroke="#020617" strokeWidth="3" paintOrder="stroke" textAnchor="middle" fontSize="11.5">Astres rapprochés · bosses grossies × {fmt(amplification * reliefScale, 0)}</text>
    </svg>
  );
}

function RocheDiagram({ distance, limit, broken }: { distance: number; limit: number | null; broken: boolean }) {
  const x = (radii: number) => 62 + 43 * radii;
  const satelliteX = x(distance);
  return (
    <svg viewBox="0 0 296 166" role="img" aria-label={limit === null ? 'La gravité est coupée. Le dessin montre seulement la place de la petite lune.' : broken ? 'La petite lune est en morceaux, entre la planète et le trait jaune' : 'La petite lune est sur le trait jaune ou plus loin de la planète'}
      className="h-auto w-full max-w-lg rounded-xl bg-slate-950">
      <SpaceWash width={296} height={158} />
      {limit !== null && <rect x={x(1)} y="38" width={x(limit) - x(1)} height="67" rx="3" fill="#f99683" opacity=".13" />}
      <line x1={x(0)} y1="82" x2={x(4.6)} y2="82" stroke="#64748b" strokeDasharray="3 4" />
      <circle cx={x(0)} cy="82" r="43" fill="#1e3a8a" stroke="#93c5fd" />
      <PaintedBody body="planet" x={x(0)} y={82} r={43} />
      <text x={x(0)} y="86" stroke="#18283b" strokeWidth="3" paintOrder="stroke" fill="#f5f5ec" textAnchor="middle" fontSize="12" fontWeight="700">Planète</text>
      {limit !== null && (
        <g>
          <line x1={x(limit)} x2={x(limit)} y1="31" y2="116" stroke="#fbbf24" strokeDasharray="4 3" />
          <text x={Math.max(106, Math.min(236, x(limit)))} y="22" textAnchor="middle" fill="#fde68a" stroke="#020617" strokeWidth="3" paintOrder="stroke" fontSize="11.5" fontWeight="600">Limite de Roche</text>
        </g>
      )}
      <text x={Math.max(104, Math.min(252, satelliteX))} y="64" textAnchor="middle" fill="#e2e8f0" stroke="#0b1324" strokeWidth="3" paintOrder="stroke" fontSize="11.5" fontWeight="600">Petite lune</text>
      {broken ? (
        <g fill="#fda4af">
          <style>{`
            @media (prefers-reduced-motion: no-preference) {
              .roche-fragment-left { animation: roche-left .75s ease-out both; }
              .roche-fragment-right { animation: roche-right .75s ease-out both; }
            }
            @keyframes roche-left { from { transform: translateX(7px); } to { transform: translateX(-2px); } }
            @keyframes roche-right { from { transform: translateX(-9px); } to { transform: translateX(3px); } }
          `}</style>
          <circle className="roche-fragment-left" cx={satelliteX - 8} cy="80" r="2.5" />
          <circle className="roche-fragment-left" cx={satelliteX - 3} cy="86" r="1.9" />
          <circle className="roche-fragment-right" cx={satelliteX + 3} cy="78" r="2.3" />
          <circle className="roche-fragment-right" cx={satelliteX + 9} cy="83" r="1.6" />
          <circle className="roche-fragment-right" cx={satelliteX + 14} cy="76" r="1.4" />
        </g>
      ) : <PaintedBody body="satellite" x={satelliteX} y={82} r={5.5} />}
      <line x1={x(0)} x2={x(4)} y1="121" y2="121" stroke="#b6c9dc"/>
      {[0, 1, 2, 3, 4].map(n => <g key={n}>
        <path d={`M${x(n)} 118v7`} stroke="#b6c9dc"/>
        <text x={x(n)} y="139" textAnchor="middle" fill="#e2e8f0" fontSize="11.5" fontWeight="600">{n}</text>
      </g>)}
      <path d={`M${satelliteX} 94V114m-4 -3 4 6 4-6`} fill="none" stroke="#f9fafb" strokeWidth="1.5" />
      <text x="148" y="158" textAnchor="middle" fill="#cbd5e1" fontSize="11.5">Un pas sur la règle = un rayon de la planète</text>
    </svg>
  );
}

const EQUILIBRIUM_REASON = {
  gravity: 'Tu as coupé la gravité. Remonte le curseur « Intensité de la gravité » pour revoir les bosses d’eau.',
  distance: 'La Lune est trop proche pour ce calcul. Choisis « Distance moyenne » pour retrouver le contour de l’eau.',
  deformation: 'Avec ces réglages, les bosses seraient trop grandes pour ce calcul. Appuie sur « Rétablir les réglages » pour les revoir.',
};

function TideMeasures({ perturbers, heightM }: {
  perturbers: TidePerturber[]; heightM: ((normal: Vec3) => number) | null;
}) {
  return (
    <table className="w-full border-collapse text-left text-sm">
      <thead className="text-slate-300">
        <tr className="border-b border-slate-700">
          <th scope="col" className="pb-2 pr-2">Lieu sur l’équateur</th>
          <th scope="col" className="pb-2 pr-2">Écart d’attraction avec le centre de la Terre (en millionièmes)</th>
          <th scope="col" className="pb-2">Hauteur d’eau (m)</th>
        </tr>
      </thead>
      <tbody>
        {[
          { angle: 0, label: 'Face à la Lune' },
          { angle: 180, label: 'Du côté opposé' },
          { angle: 90, label: 'Sur le côté, à 90° de la Lune' },
        ].map(({ angle, label }) => {
          const unit = direction(angle);
          const acceleration = differentialAcceleration(scale(unit, radius), perturbers);
          return (
            <tr key={angle} className="border-b border-slate-800">
              <th scope="row" className="py-2 pr-2 font-medium">{label}</th>
              <td>{acceleration ? fmt(1e6 * Math.hypot(...acceleration), 3) : 'Indisponible'}</td>
              <td>{heightM ? fmt(heightM(unit), 3) : 'Indisponible'}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export function TideDiscovery({ after }: { after: boolean }) {
  function heightCm(distanceKm: number) {
    const field = equilibriumTides(radius, DE440_MU_EARTH_M3_PER_S2, [{
      positionM: [distanceKm * KM_TO_M, 0, 0], muM3S2: DE440_MU_MOON_M3_PER_S2, radiusM: MOON_MEAN_RADIUS_M,
    }]);
    return field.heightM!([1, 0, 0]) * 100;
  }
  const first = heightCm(reference.moonDistanceKm);
  const height = heightCm(reference.moonDistanceKm * (after ? 2 : 1));
  const clip = useId();
  const surface = 124 - 2.1 * height;
  const mark = 124 - 2.1 * first;
  return <svg viewBox="0 0 320 186" role="img" aria-label={`Bosse d’eau de ${fmt(height)} centimètres, marque à ${fmt(first)} centimètres.`}>
    <SpaceWash width={320} height={186}/>
    <defs><clipPath id={clip}><rect x="62" y={surface} width="230" height={124 - surface}/></clipPath></defs>
    <PaintedBody body="earth" x={38} y={22} r={16}/>
    <path d={`M55 22H${after ? 218 : 128}`} stroke="#b7c9d8" strokeDasharray="3 3"/>
    {after && <circle cx="128" cy="22" r="9" stroke="#ffd087" strokeDasharray="2 2" fill="#12263c" />}
    <PaintedBody body="moon" x={after ? 218 : 128} y={22} r={9}/>
    <text x={after ? 232 : 142} y="26" fill="#eff5f5" fontSize="13">Lune</text>
    {[0, ...(after ? [1] : [])].map(i => <path key={i} d={`M${38 + i * 90} 42v5h90v-5`}
      fill="none" stroke="#9adde4" strokeWidth="1.5" />)}
    <g transform="translate(0 39)"><rect x="62" y={surface} width="230" height={124 - surface} fill="#327f98"/>
    <g clipPath={`url(#${clip})`}>
      <image href="/illustrations/observatoire-v1/ciel-fond-maree.webp" x="62" y={surface-106} width="230" height="186"
        preserveAspectRatio="none" opacity=".8" />
    </g>
    <path d={`M62 ${surface}H292`} stroke="#93ebf4" strokeWidth="3"/>
    <path d={`M62 ${mark}H292`} stroke="#ffd087" strokeWidth="2" strokeDasharray="5 4"/>
    <path d="M62 31V124H292" fill="none" stroke="#e4ebe8"/>
    <g fontSize="13" fill="#fff3da"><text x="68" y={mark - 7}>Marque du premier essai</text>
      {after && <g>
        <rect x="177" y={surface - 24} width="110" height="21" rx="5" fill="#103447" />
        <text x="232" y={surface - 9} textAnchor="middle" fill="#b9f4f6" fontWeight="650">Eau à {fmt(height)} cm</text>
      </g>}
      <text x="56" y={mark+4} textAnchor="end">{fmt(first)} cm</text><text x="54" y="127" textAnchor="end">0 cm</text>
      <text x="70" y="142">Niveau moyen de l’océan</text></g></g>
  </svg>;
}

export function TidesLab({ guided = false, exercise = false, onManipulate }: SolarLabProps) {
  const title = useId();
  const [replay, restart] = useState(0);
  const rocheTitle = useId();
  const distanceControls = useId();
  const rocheSection = useRef<HTMLElement>(null);
  useEffect(() => {
    if (guided || window.location.hash !== '#limite-de-roche') return;
    const frame = requestAnimationFrame(() => rocheSection.current?.scrollIntoView({ block: 'start' }));
    return () => cancelAnimationFrame(frame);
  }, [guided]);
  const [settings, setSettings, reset] = useToolDraft(
    solarDraftKey('marees', guided, exercise), exercise ? comparison : reference, isSettings,
  );
  const { moonDistanceKm, angleDeg, gravityScale, earthMassScale, amplification, rocheDistanceRadii, satelliteDensityRatio } = settings;
  const sun: TidePerturber = {
    positionM: scale(direction(angleDeg), AU_METERS), muM3S2: computeEffectiveMuM3PerS2(DE440_MU_SUN_M3_PER_S2, gravityScale, 1),
    radiusM: SUN_NOMINAL_RADIUS_M,
  };
  const moon: TidePerturber = {
    positionM: [moonDistanceKm * KM_TO_M, 0, 0], muM3S2: computeEffectiveMuM3PerS2(DE440_MU_MOON_M3_PER_S2, gravityScale, 1),
    radiusM: MOON_MEAN_RADIUS_M,
  };
  const perturbers = [moon, sun];
  const earthMu = computeEffectiveMuM3PerS2(DE440_MU_EARTH_M3_PER_S2, gravityScale, earthMassScale);
  const tides = equilibriumTides(radius, earthMu, perturbers);
  const unbound = earthMu > 0 && !canRetainEquatorialOcean(radius, earthMu);
  const heightM = unbound ? null : tides.heightM;
  const day = useMemo(() => tidalDay(radius,earthMu,moon,sun), [earthMu,moonDistanceKm,gravityScale,angleDeg]);
  const moonTides = equilibriumTides(radius, earthMu, [moon]);
  const meanMoonTides = equilibriumTides(radius, earthMu, [{ ...moon, positionM: [reference.moonDistanceKm * KM_TO_M, 0, 0] }]);
  const spring = equilibriumTides(radius, earthMu, [moon, { ...sun, positionM: [AU_METERS, 0, 0] }]);
  const neap = equilibriumTides(radius, earthMu, [moon, { ...sun, positionM: [0, AU_METERS, 0] }]);
  const earthMass = computeInertialMassKg(DE440_MU_EARTH_M3_PER_S2, earthMassScale);
  const earthDensity = sphericalDensityKgM3(earthMass, radius);
  // This is a separate satellite, with fixed radius one tenth of the primary.
  const satelliteMass = earthMass * 0.1 ** 3 * satelliteDensityRatio;
  const satelliteDensity = sphericalDensityKgM3(satelliteMass, 0.1 * radius);
  const rocheDistanceM = rocheDistanceRadii * radius;
  const roche = fluidRocheLimit(radius, earthDensity, satelliteDensity, rocheDistanceM, gravityScale);
  const observer = useSceneObservation([moonDistanceKm, angleDeg, gravityScale, earthMassScale, amplification].join(), landmarks.tideModel);
  function resetExperiment() {
    reset();
    restart(count => count + 1);
  }
  function change(patch: Partial<TideSettings>) {
    if (Object.entries(patch).every(([key, value]) => Object.is(settings[key as keyof TideSettings], value))) return;
    const nextDistance = patch.moonDistanceKm ?? moonDistanceKm;
    if (!guided || (nextDistance === 2 * reference.moonDistanceKm && (patch.gravityScale ?? gravityScale) > 0)) onManipulate?.();
    setSettings((current) => ({ ...current, ...patch }));
  }
  const distances = <div id={distanceControls} tabIndex={-1} className="cosmos-anchor flex flex-wrap items-center gap-2" role="group" aria-label="Comparer deux distances de la Lune">
    <span className="text-sm">Lune à {fmt(moonDistanceKm, 0)} km</span>
    <SolarPreset onClick={() => change({ moonDistanceKm: reference.moonDistanceKm })} pressed={moonDistanceKm === reference.moonDistanceKm}>Distance moyenne</SolarPreset>
    <SolarPreset onClick={() => change({ moonDistanceKm: 2 * reference.moonDistanceKm })} pressed={moonDistanceKm === 2 * reference.moonDistanceKm}>Deux fois la distance moyenne</SolarPreset>
  </div>;
  return (
    <section aria-labelledby={title} {...observer.controls} className="tide-lab grid gap-4 rounded-2xl bg-slate-900 p-4 text-slate-100">
      {!guided && !exercise && <TideStory key={replay} day={day} moonDistanceKm={moonDistanceKm}
        unbound={unbound} onReset={resetExperiment}>{distances}</TideStory>}
      <div>
        <h3 id={title} className="text-xl font-semibold">Que devient l’océan quand la Lune s’éloigne ?</h3>
        <p className="text-sm text-slate-300">Imagine la Terre entièrement recouverte d’eau. Le contour turquoise montre sa hauteur tout autour de la Terre à un même instant. Éloigne la Lune et compare les deux bandes sous le dessin.</p>
      </div>
      {!guided && !exercise && <a className="tap inline-flex min-h-11 w-fit items-center text-sm text-cyan-200 underline" href="#limite-de-roche">Voir si une petite lune peut se défaire</a>}
      <div className="grid grid-cols-1 items-start gap-4 rounded-xl border border-slate-700/80 bg-slate-950/50 p-3.5 lg:grid-cols-2">
        <div className="grid gap-3 text-sm">
          <TidesDiagram perturbers={perturbers} heightM={heightM} amplification={amplification} solarAngle={angleDeg} moonDistanceKm={moonDistanceKm} />
          {heightM ? (
            <>
              <p>Autour de l’équateur, l’eau la plus haute dépasse l’eau la plus basse de <strong>{fmt(equatorialTideRangeM(heightM), 3)} m</strong>{equatorialTideRangeM(heightM) < 1 && `, soit environ ${fmt(equatorialTideRangeM(heightM) * 100, 0)} cm`}.</p>
              {moonTides.heightM && meanMoonTides.heightM && <ComparedLengths
                caption="Hauteur de la bosse face à la Lune, en comptant seulement l’effet de la Lune"
                readings={[
                  { label: 'À la distance moyenne', parts: 8, value: meanMoonTides.heightM([1, 0, 0]), display: fmt(meanMoonTides.heightM([1, 0, 0]), 3) + ' m' },
                  { label: 'À la distance choisie', value: moonTides.heightM([1, 0, 0]), display: fmt(moonTides.heightM([1, 0, 0]), 3) + ' m' },
                ]} />}
            </>
          ) : <p role="status">{unbound
            ? 'Avec cette gravité, la Terre tourne trop vite pour garder l’eau à l’équateur. Augmente la gravité ou la masse de la Terre pour retrouver les bosses.'
            : tides.reason && EQUILIBRIUM_REASON[tides.reason]}</p>}
          {heightM && <p>{amplification > 0 ? 'Les bosses sont grossies sur le dessin.' : 'Le contour est rond car tu as ramené le grossissement à zéro. Les hauteurs mesurées restent les mêmes.'}</p>}
          {gravityScale > 0 && <p>Les flèches blanches montrent comment la Lune et le Soleil déforment l’océan. Là où elles pointent vers l’extérieur, l’eau est étirée. Là où elles pointent vers la Terre, l’eau est tirée vers le bas.</p>}
        </div>

        <div className="grid gap-3.5">
          <SolarSlider label="Distance Terre–Lune" value={moonDistanceKm} min={minimumMoonDistanceKm} max={800_000} step={1}
            unit="km" onChange={(value) => change({ moonDistanceKm: value })} />
          {(guided || exercise || !day) && distances}
          <SolarSlider label="Angle entre le Soleil et la Lune vus de la Terre" value={angleDeg} min={0} max={180} unit="°" hint="Bouge le Soleil autour du dessin. À 0° et à 180°, le Soleil, la Terre et la Lune sont alignés : leurs effets s’ajoutent. À 90°, ils se compensent en partie."
            onChange={(value) => change({ angleDeg: value })} />
          <div className="flex flex-wrap gap-2">
            <SolarPreset onClick={() => change({ angleDeg: 0 })} pressed={angleDeg === 0}>Aligner Soleil et Lune</SolarPreset>
            <SolarPreset onClick={() => change({ angleDeg: 90 })} pressed={angleDeg === 90}>Placer le Soleil à 90°</SolarPreset>
            <SolarPreset onClick={() => change({ angleDeg: 180 })} pressed={angleDeg === 180}>Placer le Soleil à l’opposé</SolarPreset>
            <SolarPreset onClick={() => change({ moonDistanceKm: minimumMoonDistanceKm })}>Mettre la Lune tout près</SolarPreset>
          </div>
          <SolarSlider label="Grossir les bosses sur le dessin" value={amplification} min={0} max={5_000_000} step={100_000} unit="×"
            onChange={(value) => change({ amplification: value })} />
          {observer.cap}
        </div>
      </div>
      <details className="text-sm">
        <summary className="tap inline-flex min-h-11 cursor-pointer items-center">Modifier la gravité ou la masse</summary>
        <p className="mt-2">La gravité, c’est l’attraction entre les astres. La masse, c’est la quantité de matière d’un astre. Ici, tu peux les changer séparément.</p>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <SolarSlider label="Intensité de la gravité" value={gravityScale} min={0} max={2} step={0.1} unit="× la gravité habituelle" hint="À zéro, plus rien ne tire sur l’eau. Au-dessus, toutes les attractions augmentent ensemble. Tant que la Terre retient son océan, les bosses gardent donc la même hauteur."
            onChange={(value) => change({ gravityScale: value })} />
          <SolarSlider label="Masse de la Terre" value={earthMassScale} min={0.0001} max={2} step={0.0001} unit="×" digits={4} hint="À taille égale, une Terre plus massive retient mieux son eau. Essaie une masse double et regarde la hauteur des bosses."
            onChange={(value) => change({ earthMassScale: value })} />
        </div>
      </details>
      <details className="grid gap-2 text-sm text-slate-300">
        <summary className="cursor-pointer">Comparer les mesures de l’océan</summary>
        <p>Commence par la dernière colonne. Imagine trois bouées autour de la Terre. Au-dessus de zéro, la bouée est plus haute que le niveau moyen. En dessous de zéro, elle est plus basse.</p>
        <p>Dans la colonne du milieu, plus le nombre est grand, plus l’attraction est différente de celle au centre de la Terre. Cet écart est minuscule : 1 veut dire un millionième de mètre par seconde, à chaque seconde.</p>
        <TideMeasures perturbers={perturbers} heightM={heightM} />
        {heightM && spring.heightM && neap.heightM && <p className="my-2">Avec la Lune et le Soleil alignés, l’écart de hauteur atteint {fmt(equatorialTideRangeM(spring.heightM), 3)} m : ce sont les grandes marées (appelées <strong>vives-eaux</strong>).
          Quand leurs directions forment un angle droit, il descend à {fmt(equatorialTideRangeM(neap.heightM), 3)} m : ce sont les petites marées (appelées <strong>mortes-eaux</strong>).</p>}
        <details className="mt-2"><summary className="cursor-pointer">Quand ce calcul s’arrête-t-il ?</summary>
        <p>Dans cet essai, un objet qui tombe au sol gagne {fmt(tides.gravityMps2, 3)} mètres par seconde à chaque seconde : c’est la gravité de la Terre.
          Le calcul additionne les effets de la Lune et du Soleil sur un océan lisse. Il s’arrête si la Lune est trop proche,
          à moins de {fmt(1 / EARTH_EQUILIBRIUM_TIDE_DOMAIN.maxRadiusRatio, 0)} rayons de la Terre.
          Il s’arrête aussi si les bosses risquent de dépasser {fmt(100 * EARTH_EQUILIBRIUM_TIDE_DOMAIN.maxHeightRatio, 3)} % du rayon de la Terre,
          ou si la Terre tourne trop vite pour garder son eau à l’équateur.
          Sur une plage réelle, la profondeur de l’eau et la forme de la côte comptent aussi.{' '}
          <a className="underline" href="https://oceanservice.noaa.gov/facts/moon-tide.html">Les marées sur une vraie côte (NOAA, en anglais)</a></p></details>
      </details>
      <section ref={rocheSection} id="limite-de-roche" aria-labelledby={rocheTitle} className="cosmos-anchor grid gap-4 border-t border-slate-700 pt-4">
        <div>
          {guided && <p className="mb-2 text-sm">Voici un autre essai avec une petite lune de liquide. <a className="text-cyan-200 underline" href={`#${distanceControls}`}>Revenir à l’océan pour comparer les hauteurs d’eau</a></p>}
          <h4 id={rocheTitle} className="text-lg font-semibold">Une petite lune peut-elle se défaire ?</h4>
          <p className="text-sm text-slate-300">Imagine une petite lune liquide qui tourne autour d’une planète. Ses gouttes s’attirent entre elles et restent ensemble. Mais la planète tire plus fort sur les gouttes les plus proches de sa surface. Que va-t-il arriver si tu approches la petite lune ?</p>
        </div>
        <div className="grid items-start gap-4 md:grid-cols-2">
          <figure className="grid min-w-0 gap-2 self-start md:sticky md:top-20"><RocheDiagram distance={rocheDistanceRadii} limit={roche ? roche.limitM / radius : null} broken={roche?.belowLimit ?? false} />
            <figcaption className="text-sm text-slate-200">La flèche blanche indique où tu places la petite lune. {roche
              ? 'Entre le trait jaune et la planète, la petite lune peut se défaire. Ce trait s’appelle la limite de Roche.'
              : 'La gravité est coupée. Il reste seulement la position de la petite lune.'} {roche && <>Sur la règle, le trait jaune est à <strong>{fmt(roche.limitM / radius, 3)} rayons</strong> du centre de la planète.</>}</figcaption>
          </figure>
          <div className="grid min-w-0 gap-4 text-sm">
            <div className="grid gap-2">
              <h5 className="font-semibold">Que change la distance ?</h5>
              {roche && <div className="flex flex-wrap gap-2" role="group" aria-label="Comparer les deux côtés du trait jaune">
                <SolarPreset onClick={() => change({ rocheDistanceRadii: 1.2 })}>Approcher la petite lune</SolarPreset>
                <SolarPreset onClick={() => change({ rocheDistanceRadii: 4 })}>Éloigner la petite lune</SolarPreset>
              </div>}
              <SolarSlider label="Distance de la petite lune" value={rocheDistanceRadii} min={1.2} max={4} step={0.01} unit="rayons" digits={2} hint="À 1 sur la règle, tu es à la surface de la planète. À 2, tu es un rayon plus loin. Déplace la flèche blanche de part et d’autre du trait jaune."
                onChange={(value) => change({ rocheDistanceRadii: value })} />
              {roche ? (
                <p role="status">{roche.belowLimit
                  ? 'Tu vois des morceaux. La planète étire la petite lune, et ses gouttes ne s’attirent plus assez fort pour rester ensemble. Éloigne-la de la planète pour la garder entière.'
                  : 'Tu vois une petite lune entière. À cette distance, les gouttes s’attirent assez fort pour rester ensemble.'}</p>
              ) : <p role="status">La gravité est coupée. Rétablis-la pour retrouver le trait jaune. <SolarPreset onClick={() => change({ gravityScale: 1 })}>Remettre la gravité habituelle</SolarPreset></p>}
            </div>
            {roche && <div className="grid gap-2 border-t border-slate-700 pt-3">
              <h5 className="font-semibold">Et si la lune restait au même endroit ?</h5>
              <p>Imagine deux petites lunes de même taille. L’une contient quatre fois plus de matière que l’autre. On dit qu’elle est plus dense. Essaie chacune à la graduation 2. La flèche blanche reste en place. Où va le trait jaune ?</p>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Comparer deux lunes à la même distance">
                <SolarPreset pressed={rocheDistanceRadii === 2 && satelliteDensityRatio === 1}
                  onClick={() => change({ rocheDistanceRadii: 2, satelliteDensityRatio: 1 })}>Placer la première lune à 2</SolarPreset>
                <SolarPreset pressed={rocheDistanceRadii === 2 && satelliteDensityRatio === 4}
                  onClick={() => change({ rocheDistanceRadii: 2, satelliteDensityRatio: 4 })}>Placer la lune plus dense à 2</SolarPreset>
              </div>
              <SolarSlider label="Densité de la petite lune" value={satelliteDensityRatio} min={0.5} max={8} step={0.1} unit="× la densité de la planète" hint="Garde la flèche au même endroit et augmente la densité. Les gouttes s’attirent alors plus fort entre elles. La lune peut rester entière plus près de la planète."
                onChange={(value) => change({ satelliteDensityRatio: value })} />
            </div>}
          </div>
        </div>
        <details className="text-sm text-slate-300">
          <summary className="cursor-pointer">Comment est placé le trait jaune ?</summary>
          <p className="mt-2">Le centre de la petite lune est à {fmt(rocheDistanceM / KM_TO_M, 0)} km du centre de la planète. Un mètre cube de la petite lune contient en moyenne {fmt(satelliteDensity, 0)} kg de matière, contre {fmt(earthDensity, 0)} kg pour la planète.</p>
          {roche && <p>La distance choisie vaut {fmt(roche.ratio, 3)} fois la distance limite. En dessous de 1, le dessin montre des morceaux.</p>}
          <p>Dans ce calcul, la petite lune a la même densité partout. Elle tourne en cercle et montre toujours la même face à la planète.
            Une vraie lune de roche est solide : elle peut résister plus près de la planète.{' '}
            <a className="underline" href="https://doi.org/10.1088/0004-637X/787/1/56">Une étude sur la limite de Roche (en anglais)</a></p>
        </details>
      </section>
      <div><SolarPreset onClick={resetExperiment}>Rétablir les réglages</SolarPreset></div>
    </section>
  );
}
