'use client';

import { SpaceWash, PaintedBody } from '../SkyPainting';
import { ComparedLengths } from '../ComparedLengths';

import { landmarks } from '../observationLandmarks';
import { useSceneObservation } from '../useSceneObservation';
import { OrbitReleaseView } from './OrbitReleaseView';
import { GravityStory } from './GravityStory';
import { useId, useMemo, useState } from 'react';
import type { Vec3 } from '@/engines/cosmos/types';
import { AU_METERS } from '@/engines/cosmos/physics/constants';
import { norm3, scale3, sub3 } from '@/engines/cosmos/physics/ephemeris';
import { forecastPixelsPerAu, forecastPoint } from '@/engines/cosmos/renderer/orbitMap';
import {
  createImpactCase, initialOrbitalChanges, measureEllipse, measureMassivePair, projectOrbit,
  type OrbitalChanges,
} from '@/engines/cosmos/labs/orbits';
import { Button } from '@/ui/kit';
import { useToolDraft } from '@/ui/outils/useToolDraft';
import { formatSolarNumber as number, inSolarRange, solarDraftKey, SolarSlider } from './solarControls';

const DAY_SECONDS = 86400;
const BOOST_M_PER_S = 12000;
const squareUa = (value: number) => number(value, 6) + ' UA²';
const speed = (value: number | null) => value === null ? 'Indisponible' : number(value / 1000, 3) + ' km/s';
const buttonRow = 'flex flex-wrap items-center gap-2';
const toggleStyle = 'aria-pressed:outline aria-pressed:outline-2 aria-pressed:outline-offset-2 aria-pressed:outline-cyan-400';
const ghostStyle = 'text-slate-200 hover:bg-slate-800 hover:text-white';

export interface OrbitsLabProps {
  readonly onManipulate?: () => void;
  readonly exercise?: boolean;
  readonly guided?: boolean;
}

interface OrbitDraft {
  readonly version: 1;
  readonly changes: OrbitalChanges;
  readonly day: number;
  readonly showComparison: boolean;
  readonly sectorProgress?: number;
  readonly impactTarget: 'sun' | 'earth';
  readonly afterImpact: boolean;
}

const initialDraft: OrbitDraft = {
  version: 1, changes: initialOrbitalChanges, day: 0, showComparison: false, impactTarget: 'sun', afterImpact: false,
};

function isOrbitDraft(value: unknown): value is OrbitDraft {
  if (!value || typeof value !== 'object') return false;
  const draft = value as Partial<OrbitDraft>;
  const changes = draft.changes;
  return draft.version === 1 && typeof draft.day === 'number' && Number.isInteger(draft.day)
    && draft.day >= 0 && draft.day <= 120 && typeof draft.showComparison === 'boolean'
    && (draft.sectorProgress === undefined || inSolarRange(draft.sectorProgress, 0, 1))
    && (draft.impactTarget === 'sun' || draft.impactTarget === 'earth') && typeof draft.afterImpact === 'boolean'
    && !!changes && typeof changes.gravity === 'boolean' && [1, 2].includes(changes.massScale)
    && [0, BOOST_M_PER_S].includes(changes.boostMPerS)
    && (changes.addedDistanceUa === undefined || inSolarRange(changes.addedDistanceUa, 0.5, 2));
}

function toPlotPath(points: readonly Vec3[], map: (point: Vec3) => string) {
  return points.map(map).join(' ');
}

function OrbitPlot({ name, simple = false, witness, variant = [], visitor = [], nearSector, farSector, sectorStep, day, scalePath }: {
  readonly name: string;
  readonly simple?: boolean;
  readonly scalePath?: readonly Vec3[];
  readonly witness: readonly Vec3[];
  readonly variant?: readonly Vec3[];
  readonly visitor?: readonly Vec3[];
  readonly nearSector?: readonly Vec3[];
  readonly farSector?: readonly Vec3[];
  readonly sectorStep?: number;
  readonly day?: number;
}) {
  const titleId = useId();
  const extent = scalePath ?? witness;
  const scale = Math.min(72 / Math.max(1, ...extent.map(point => Math.abs(point[1]))),
    148 / Math.max(1, ...extent.map(point => Math.abs(point[0]))));
  const x = (p: Vec3) => day === undefined ? 160 + p[0] * scale : forecastPoint(p).x;
  const y = (p: Vec3) => day === undefined ? 90 - p[1] * scale : forecastPoint(p).y;
  const sunX = x([0, 0, 0]), sunY = y([0, 0, 0]);
  const plot = (point: Vec3) => `${x(point).toFixed(2)},${y(point).toFixed(2)}`;
  const witnessPoint = day === undefined ? undefined : witness[day * 2];
  const endpoint = day === undefined ? undefined : variant[day * 2];
  const visitorEndpoint = day === undefined ? undefined : visitor[day * 2];

  return (
    <svg className="w-full rounded-xl bg-slate-950" viewBox="0 0 320 180" role="img" aria-labelledby={titleId}>
      <title id={titleId}>{name}</title>
      <SpaceWash width={320} height={180} />
      {!simple && <>
        <line x1="10" x2="310" y1={sunY} y2={sunY} stroke="#334155" />
        <line x1={sunX} x2={sunX} y1="12" y2="168" stroke="#334155" />
      </>}
      <polyline points={toPlotPath(witness, plot)} stroke="#cbd5e1" strokeWidth="1.5" fill="none" strokeDasharray={day === undefined ? undefined : '4 4'} />
      {[nearSector, farSector].map((arc, i) => {
        if (!arc || sectorStep === undefined) return null;
        const color = i === 0 ? '#fb923c' : '#a5b4fc';
        const point = arc[sectorStep];
        return <g key={i}>
          {!simple && <><polygon points={`160,90 ${toPlotPath(arc, plot)}`} fill={color} opacity=".13" />
          <polygon points={`160,90 ${toPlotPath(arc.slice(0, sectorStep + 1), plot)}`} fill={color} opacity=".65" />
          <line x1="160" y1="90" x2={x(point)} y2={y(point)} stroke={color} /></>}
          <polyline points={toPlotPath(arc.slice(0, sectorStep + 1), plot)} fill="none" stroke={color} strokeWidth={simple ? 6 : 4} strokeLinecap="round"/>
          <circle cx={x(arc[0])} cy={y(arc[0])} r="5" fill={simple ? '#0b1726' : 'none'} stroke={color} strokeWidth={simple ? 2 : 1}/>
          <text x={x(arc[0]) + (i ? -11 : 11)} y={y(arc[0])+4} fill={color} textAnchor={i ? 'end' : 'start'} fontSize={simple ? 14 : 12} fontWeight="600" paintOrder="stroke" stroke="#020617" strokeWidth="3">{i ? 'Loin' : 'Près'}</text>
        </g>;
      })}

      {day !== undefined && <polyline points={toPlotPath(variant.slice(0, day * 2 + 1), plot)} stroke="#22d3ee" strokeWidth="2" fill="none" />}
      {visitor.length > 0 && day !== undefined && <polyline points={toPlotPath(visitor.slice(0, day * 2 + 1), plot)} stroke="#f0abfc" strokeWidth="2" fill="none" />}
      <PaintedBody body="sun" x={sunX} y={sunY} r={simple ? 7 : 5} />
      {day !== undefined && <g fontSize="11.5" fontWeight="600" paintOrder="stroke" stroke="#020617" strokeWidth="3">
        <text x="10" y="18" fill="#cbd5e1">┄ Réglage de départ</text>
        <text x="150" y="18" fill="#67e8f9">━ Ton réglage</text>
      </g>}
      {day !== undefined && <g transform="translate(262 166)">
        <path d={`M0 -4v4h${forecastPixelsPerAu}v-4`} fill="none" stroke="#cbd5e1" />
        <text x={forecastPixelsPerAu / 2} y="-7" textAnchor="middle" fill="#e2e8f0" fontSize="13" fontWeight="600">1 UA</text>
      </g>}
      {sectorStep !== undefined && <text x="160" y="107" fill="#fde68a" textAnchor="middle" fontSize="11.5" fontWeight="700" paintOrder="stroke" stroke="#020617" strokeWidth="3">Soleil</text>}
      {sectorStep !== undefined && [nearSector, farSector].map((arc, i) => arc &&
        <circle key={i} cx={x(arc[sectorStep])} cy={y(arc[sectorStep])} r="3" fill={i === 0 ? '#fb923c' : '#a5b4fc'} stroke="#0f172a" />)}
      {witnessPoint && <circle cx={x(witnessPoint)} cy={y(witnessPoint)} r="6.5" fill="none" stroke="#f8fafc" strokeWidth="1.7">
        <title>Planète de départ, au jour {day}</title>
      </circle>}
      {endpoint && <circle cx={x(endpoint)} cy={y(endpoint)} r="4" fill="#22d3ee" />}
      {visitorEndpoint && <circle cx={x(visitorEndpoint)} cy={y(visitorEndpoint)} r="4" fill="#f0abfc" />}
    </svg>
  );
}

function toUa(points: readonly Vec3[]) {
  return points.map((position) => scale3(position, 1 / AU_METERS));
}

function EqualTimePassages({ ellipse, axisUa, scalePath, progress, onProgress }: {
  ellipse: ReturnType<typeof measureEllipse>; axisUa: number; scalePath: readonly Vec3[]; progress: number; onProgress: (fraction: number) => void;
}) {
  const paths = useMemo(() => ({
    witness: toUa(ellipse.positions), nearSector: toUa(ellipse.nearSector), farSector: toUa(ellipse.farSector),
  }), [ellipse]);
  const last = ellipse.nearSector.length - 1;
  const step = Math.round(progress * last);
  const elapsedDays = ellipse.sectorDurationSec / DAY_SECONDS * step / last;
  const elapsed = number(elapsedDays, 1) + (elapsedDays < 2 ? ' jour' : ' jours');
  const distance = (arc: readonly Vec3[], until = step) => {
    let meters = 0;
    for (let i = 1; i <= until; i++) meters += norm3(sub3(arc[i], arc[i - 1]));
    return meters / 1e9;
  };
  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
      <div className="grid gap-2.5">
        <OrbitPlot name={`Orbite ovale autour du Soleil. La moitié de sa plus grande largeur mesure ${number(axisUa)} UA. Passages près et loin du Soleil après ${elapsed}.`}
          {...paths} scalePath={scalePath} sectorStep={step} />
        <ComparedLengths caption="Distance parcourue en millions de km" maximum={distance(ellipse.nearSector, last)}
          readings={[
            { label: 'Près du Soleil', value: distance(ellipse.nearSector), display: number(distance(ellipse.nearSector), 1) },
            { label: 'Loin du Soleil', value: distance(ellipse.farSector), display: number(distance(ellipse.farSector), 1) },
          ]} />
      </div>
      <div className="grid gap-2.5">
        <p className="text-sm">On suit la même planète pendant la même durée. En orange, elle est près du Soleil. En violet, elle en est loin. Appuie sur « Voir les deux passages complets ». Quel trait s’allonge le plus ?</p>
        <label className="grid gap-1 text-sm">Temps écoulé dans les deux passages · {elapsed}
          <input className="min-h-11 w-full cursor-pointer accent-cyan-400" type="range" min={0} max={last} value={step}
            aria-label="Temps écoulé dans les deux passages" aria-valuetext={elapsed}
            onChange={event => onProgress(event.currentTarget.valueAsNumber / last)} />
        </label>
        <button type="button" className="tap orbit-action min-h-11 justify-self-start" onClick={() => onProgress(step === last ? 0 : 1)}>
          {step === last ? 'Revenir aux deux départs' : 'Voir les deux passages complets'}
        </button>
        <p className="text-sm">{step === 0 ? 'Les points sont dans leurs cercles. Le point orange part près du Soleil, le violet part loin de lui.'
          : 'Près du Soleil, la planète parcourt plus de chemin dans le même temps. Elle y va donc plus vite. Imagine un fil entre le Soleil et la planète. Il balaie autant de surface dans les deux passages.'}</p>
      </div>
    </div>
  );
}

function ImpactReplay({ target, afterImpact, onChange, onToggle }: {
  readonly target: OrbitDraft['impactTarget'];
  readonly afterImpact: boolean;
  readonly onChange: (target: OrbitDraft['impactTarget']) => void;
  readonly onToggle: (afterImpact: boolean) => void;
}) {
  const titleId = useId();
  const [expanded, setExpanded] = useState(afterImpact);
  const experiment = useMemo(() => {
    return createImpactCase(target).takeSnapshot();
  }, [target]);
  const snapshot = useMemo(() => {
    const sim = createImpactCase(target);
    sim.restoreSnapshot(experiment);
    if (afterImpact) sim.step(2);
    return { current: sim.takeSnapshot(), diagnostics: sim.computeSystemDiagnostics() };
  }, [target, experiment, afterImpact]);
  const event = snapshot.current.collisions[0];
  const stopped = snapshot.current.terminatedRoles.length > 0;
  const role = target === 'sun'
    ? (stopped ? 'Après le choc, ce Soleil n’existe plus : son éclairage s’arrête.' : 'Ce Soleil éclaire encore la scène.')
    : (stopped ? 'Après le choc, on ne peut plus observer le ciel depuis cette Terre.' : 'On peut encore observer le ciel depuis cette Terre.');
  const plotX = (meters: number) => 35 + meters * 23;
  return (
    <details open={expanded} onToggle={(e) => setExpanded(e.currentTarget.open)} className="rounded-xl border border-slate-600 p-3">
      <summary className="cursor-pointer font-semibold">Que se passe-t-il pendant un choc ?</summary>
      <p className="my-2 text-sm">Une boule en heurte une autre. Elles se collent et avancent ensemble, plus lentement. Appuie sur « Jouer l’impact » et compare leur vitesse avant et après.</p>
      <label className="block text-sm">
        Rôle de la boule touchée
        <select value={target} onChange={(e) => onChange(e.target.value === 'sun' ? 'sun' : 'earth')} className="ml-2 min-h-11 rounded border border-slate-500 bg-slate-900 px-2.5 py-1.5 text-white">
          <option value="sun">Le Soleil</option>
          <option value="earth">La Terre</option>
        </select>
      </label>
      <p className="mt-1 text-sm text-slate-300">Ce rôle ne change pas le choc. Il change ce qui s’arrête ensuite : la lumière du Soleil, ou la vue du ciel depuis la Terre.</p>
      <svg className="my-2 w-full rounded-xl bg-slate-950" viewBox="0 0 300 94" role="img" aria-labelledby={titleId}>
        <title id={titleId}>{afterImpact ? 'Après le choc, les deux boules n’en forment plus qu’une' : 'Avant le choc, deux boules avancent l’une vers l’autre'}</title>
        <line x1="8" x2="292" y1="45" y2="45" stroke="#64748b" />
        {snapshot.current.bodies.map((body, index) => body.alive && (
          <circle key={body.id} cx={plotX(snapshot.current.pos[3 * index])} cy="45"
            r={body.radiusM * 23} fill={body.id === 'impactor' ? '#67e8f9' : '#fbbf24'} />
        ))}
        <text x="35" y="84" fill="#cbd5e1" textAnchor="middle" fontSize="12" fontWeight="600">0 m</text>
        <text x="265" y="84" fill="#cbd5e1" textAnchor="middle" fontSize="12" fontWeight="600">10 m</text>
      </svg>
      <div className={buttonRow}>
        <Button size="sm" variant="secondary" disabled={!afterImpact} onClick={() => onToggle(false)}>Revenir avant l’impact</Button>
        <Button size="sm" disabled={afterImpact} onClick={() => onToggle(true)}>Jouer l’impact</Button>
      </div>
      <div className="mt-2 grid gap-1 text-sm" aria-live="polite">
        <p>{event
          ? `Après le choc, les deux boules forment un seul objet. Il avance à ${number(Math.abs(event.velocityMPerS[0]), 1)} m/s.`
          : `Avant le choc, la boule jaune va à ${number(Math.abs(experiment.vel[0]), 1)} m/s et la bleue à ${number(Math.abs(experiment.vel[3]), 1)} m/s, l’une vers l’autre.`}</p>
        <p>{role}</p>
        <details><summary>Les mesures du choc</summary><p>Masse totale {number(snapshot.diagnostics.totalMassKg)} kg · Élan total (masse × vitesse) {number(snapshot.diagnostics.totalMomentumKgMPerS[0])} kg·m/s</p>
        {event && <p>Contact à {number(event.timeSinceBranchStartSec, 3)} s · Vitesse après le choc {number(event.velocityMPerS[0], 3)} m/s · Énergie de mouvement perdue {number(event.kineticEnergyLostJ, 3)} joules</p>}
        {event && <p>Au bout de 2 s, la nouvelle boule est à {number(snapshot.current.pos[6], 3)} m du repère 0 m.</p>}
        {!event && <p>Au départ, les centres des deux boules sont à {number(experiment.pos[3] - experiment.pos[0])} m l’un de l’autre.</p>}</details>
      </div>
    </details>
  );
}

function MassivePair() {
  const pair = useMemo(measureMassivePair, []);
  const titleId = useId();
  const plot = ([x, y]: Vec3) => `${160 + x * 119},${90 - y * 119}`;
  const momentumDifference = norm3(sub3(pair.after.totalMomentumKgMPerS, pair.before.totalMomentumKgMPerS));
  const relativeMomentumDrift = momentumDifference / (pair.before.totalMassKg * pair.relativeSpeed);
  return (
    <div className="my-2">
      <svg className="w-full rounded-xl bg-slate-950" viewBox="0 0 320 180" role="img" aria-labelledby={titleId}>
        <title id={titleId}>Deux astres tournent autour du même point d’équilibre, le barycentre</title>
        <polyline points={toPlotPath(pair.a, plot)} stroke="#fbbf24" fill="none" strokeWidth="2" />
        <polyline points={toPlotPath(pair.b, plot)} stroke="#67e8f9" fill="none" strokeWidth="2" />
        <circle cx="160" cy="90" r="3.5" fill="#f8fafc" />
        <circle cx={160 - 119 / 3} cy="90" r="5" fill="#fbbf24" />
        <circle cx={160 + 238 / 3} cy="90" r="5" fill="#67e8f9" />
        <text x="160" y="111" fill="#f8fafc" textAnchor="middle" fontSize="12" fontWeight="600" paintOrder="stroke" stroke="#020617" strokeWidth="3">Point d’équilibre (barycentre)</text>
      </svg>
      <p className="mt-2 text-sm">Les deux astres s’attirent. Le point blanc marque leur centre d’équilibre, appelé barycentre. L’astre doré contient deux fois plus de matière que le bleu. Regarde lequel trace le plus petit cercle autour du point blanc.</p>
      <details className="text-sm">
        <summary>Voir les mesures des deux astres</summary>
        <p>Les astres partent à 10 000 km l’un de l’autre. Au départ, l’attraction change leur vitesse à chaque seconde. L’astre doré gagne {number(Math.abs(pair.initialA), 9)} mètre par seconde vers la droite. Le bleu gagne {number(Math.abs(pair.initialB), 9)} mètre par seconde vers la gauche.</p>
        <p className="text-sm">Sur un tour, le barycentre se déplace de moins de {number(Math.max(1, Math.ceil(pair.maxBarycenterDriftM * 1000)))} mm. L’élan total des deux astres reste le même pendant tout le tour{relativeMomentumDrift > 0 && `, à ${number(relativeMomentumDrift * 100, 6)} % près`}.</p>
      </details>
    </div>
  );
}

export function OrbitDiscovery({ after, earlierPassages }: { after: boolean; earlierPassages?: boolean }) {
  return earlierPassages ? <OrbitPassages after={after} /> : <OrbitReleaseView after={after} />;
}

function OrbitPassages({ after }: { after: boolean }) {
  const orbit = useMemo(() => measureEllipse(1, 0.5), []);
  const step = after ? orbit.nearSector.length - 1 : 0;
  return <OrbitPlot simple name={after ? 'Le trait orange près du Soleil est plus long que le violet.' : 'Deux cercles marquent les positions de départ sur le même chemin.'}
    witness={toUa(orbit.positions)} nearSector={toUa(orbit.nearSector)} farSector={toUa(orbit.farSector)} sectorStep={step} />;
}

export function OrbitsLab({ exercise = false, guided = false, onManipulate }: OrbitsLabProps) {
  const [draft, setDraft] = useToolDraft(
    solarDraftKey('orbites', guided, exercise),
    initialDraft, isOrbitDraft,
  );
  const [typedDistance, setDistanceUa] = useState<string | null>(null);
  const distanceUa = typedDistance ?? String(draft.changes.addedDistanceUa ?? 1);
  const [insertionError, setInsertionError] = useState('');
  const [showPair, setShowPair] = useState(false);
  const axisUa = exercise ? 1.5 : 1;
  const comparisonUa = exercise ? 3 : 2;
  const eccentricity = exercise ? 0.25 : 0.5;
  const reference = useMemo(() => measureEllipse(axisUa, eccentricity), [axisUa, eccentricity]);
  const comparison = useMemo(() => measureEllipse(comparisonUa, eccentricity), [comparisonUa, eccentricity]);
  const scalePath = useMemo(() => toUa(comparison.positions), [comparison]);
  const { showComparison } = draft;
  const ellipse = showComparison ? comparison : reference;
  const free = !guided && !exercise;
  const witness = useMemo(() => free ? projectOrbit(initialOrbitalChanges) : null, [free]);
  const projection = useMemo(() => witness && (draft.changes === initialOrbitalChanges ? witness : projectOrbit(draft.changes)), [witness, draft.changes]);

  const observer = useSceneObservation([draft.sectorProgress, showComparison].join(), landmarks.sectors);
  function update(next: Partial<OrbitDraft>) {
    if (Object.entries(next).every(([key, value]) => draft[key as keyof OrbitDraft] === value)) return;
    setDraft({ ...draft, ...next });
    if (!guided || (next.sectorProgress ?? 0) > 0) onManipulate?.();
  }

  function changeOrbit(patch: Partial<OrbitalChanges>) {
    setInsertionError('');
    if (Object.entries(patch).every(([key, value]) => draft.changes[key as keyof OrbitalChanges] === value)) return;
    update({ changes: { ...draft.changes, ...patch } });
  }

  function insertBody() {
    const distance = distanceUa.trim() ? Number(distanceUa) : NaN;
    if (distance === 0) {
      try {
        projectOrbit({ ...draft.changes, addedDistanceUa: 0 });
      } catch {
        setInsertionError('Impossible de l’ajouter là : le nouvel astre serait à l’intérieur du Soleil. Choisis une distance entre 0,5 et 2 UA.');
      }
      return;
    }
    if (!Number.isFinite(distance) || distance < 0.5 || distance > 2) {
      setInsertionError('Écris une distance entre 0,5 et 2 UA. Tu peux aussi écrire 0 pour voir ce qui arrive au milieu du Soleil.');
      return;
    }
    changeOrbit({ addedDistanceUa: distance });
  }

  return (
    <section aria-label="Gravité et orbites" className="orbits-lab grid min-w-0 gap-4 rounded-2xl bg-slate-900 p-3 text-slate-100 sm:p-4">
      {!guided && !exercise && <GravityStory />}
      <div {...observer.controls} className="grid gap-2">
        <h3 className="font-semibold">{exercise ? 'Compare deux nouvelles orbites' : 'Où la planète va-t-elle le plus vite ?'}</h3>
        <EqualTimePassages ellipse={ellipse} scalePath={scalePath} axisUa={showComparison ? comparisonUa : axisUa}
          progress={draft.sectorProgress ?? 0} onProgress={sectorProgress => update({ sectorProgress })} />
        {observer.cap}
        <details className="text-sm">
          <summary className="cursor-pointer">Comment mesurer les deux surfaces ?</summary>
          <p className="mt-2">Le trait entre le Soleil et la planète balaie une surface. Pour les deux passages complets de {number(ellipse.sectorDurationSec / DAY_SECONDS, 3)} jours, le calcul découpe chaque surface en petits triangles qui partent du Soleil. Il additionne ensuite leurs aires. Un carré de 1 UA de côté a une aire de 1 UA².</p>
          <p><span className="text-orange-300">Près du Soleil</span> {squareUa(ellipse.nearAreaUa2)} · <span className="text-indigo-300">Loin du Soleil</span> {squareUa(ellipse.farAreaUa2)}. La toute petite différence vient de ce découpage.</p>
          <p>Pendant la même durée, les deux surfaces sont donc égales : près du Soleil, la planète va plus vite. C’est la loi des aires, trouvée par Kepler.</p>
          <p>Vitesse au plus près {speed(ellipse.perihelionSpeed)} · Au plus loin {speed(ellipse.aphelionSpeed)}</p>
        </details>
        <p className="text-sm">Choisis la grande orbite avec le bouton « {number(comparisonUa)} UA ». Combien de jours dure un tour ? Une UA, c’est environ 150 millions de kilomètres. Chaque bouton donne la moitié de la plus grande largeur de l’ovale.</p>
        <div className={buttonRow} role="group" aria-label="Taille de l’orbite">
          <Button size="sm" variant="secondary" className={toggleStyle} aria-pressed={!showComparison} onClick={() => update({ showComparison: false })}>{number(axisUa)} UA</Button>
          <Button size="sm" variant="secondary" className={toggleStyle} aria-pressed={showComparison} onClick={() => update({ showComparison: true })}>{number(comparisonUa)} UA</Button>
        </div>
        <p className="text-sm" aria-live="polite">
          À {number(axisUa)} UA, un tour dure {number(reference.measuredPeriodSec / DAY_SECONDS, 3)} jours.
          {showComparison && ` À ${number(comparisonUa)} UA, ${number(comparison.measuredPeriodSec / DAY_SECONDS, 3)} jours.
            Le tour sur la grande orbite dure ${number(comparison.measuredPeriodSec / reference.measuredPeriodSec, 2)} fois plus longtemps.`}
        </p>
      </div>
      {witness && projection && (
        <>
          <div className="grid gap-3 rounded-xl border border-slate-700/80 bg-slate-950/50 p-3.5">
            <h3 className="font-semibold">Modifie l’orbite et compare au départ</h3>
            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
              <div className="grid gap-2">
                <OrbitPlot name="Trajectoires sur 120 jours. En pointillés blancs, la planète de départ. En turquoise, la planète avec ton réglage." witness={toUa(witness.path)}
                  variant={toUa(projection.path)} visitor={toUa(projection.visitorPath)} day={draft.day} />
                <p className="text-sm">Le cercle blanc est la planète de départ. Le point turquoise est la planète avec ton réglage.{draft.changes.addedDistanceUa !== undefined && ` Nouvel astre en rose, placé au départ à ${number(draft.changes.addedDistanceUa, 4)} UA du Soleil.`}</p>
                <p className="text-sm font-medium text-cyan-200" aria-live="polite">
                  {{ 'Rectiligne uniforme': 'La planète continue tout droit à la même vitesse.', 'Orbite liée': 'La planète reste autour du Soleil.',
                    'Parabolique': 'La planète a juste assez de vitesse pour s’échapper.', 'Trajectoire ouverte': 'La planète s’éloignera sans revenir faire un tour.' }[projection.motion]}{' '}
                </p>
              </div>
              <div className="grid gap-3">
                <p className="text-sm">Appuie sur « Couper la gravité », puis fais avancer les jours.</p>
                <SolarSlider hint="Au jour 0, les deux planètes sont au même endroit. Avance de plusieurs jours pour comparer leurs positions." label="Jour de la prévision" value={draft.day} min={0} max={120} unit=""
                  onChange={(day) => update({ day })} />
                <div className={buttonRow}>
                  <Button size="sm" variant="secondary" className={toggleStyle} aria-pressed={draft.changes.massScale === 2}
                    onClick={() => changeOrbit({ massScale: draft.changes.massScale === 1 ? 2 : 1 })}>Doubler la masse du Soleil</Button>
                  <Button size="sm" variant="secondary" className={toggleStyle} aria-pressed={!draft.changes.gravity}
                    onClick={() => changeOrbit({ gravity: !draft.changes.gravity })}>Couper la gravité</Button>
                  <Button size="sm" variant="secondary" className={toggleStyle} aria-pressed={draft.changes.boostMPerS > 0}
                    onClick={() => changeOrbit({ boostMPerS: draft.changes.boostMPerS ? 0 : BOOST_M_PER_S })}>Pousser la planète (+12 km/s)</Button>
                  <Button size="sm" variant="ghost" className={ghostStyle} onClick={() => { setInsertionError(''); setDistanceUa('1'); update({changes: initialOrbitalChanges, day: 0}); }}>Rétablir les réglages</Button>
                </div>
                <p className="text-sm">{!draft.changes.gravity ? 'Dans ton essai, la gravité est coupée. Le Soleil ne tire plus la planète. Son chemin devient droit.' : draft.changes.massScale === 2 ? 'Ton Soleil contient deux fois plus de matière. Il tire plus fort sur la planète et courbe davantage son chemin.' : 'Le Soleil attire la planète pendant qu’elle avance. Appuie sur « Doubler la masse du Soleil » et regarde comment le chemin change.'} {draft.changes.boostMPerS > 0 && 'La poussée ajoute 12 kilomètres par seconde au départ. Suis le point turquoise sur son nouveau chemin.'}</p>
                {!guided && (
                  <div className="grid gap-2 rounded-xl border border-slate-600 p-3">
                    <p className="text-sm">Place un nouvel astre entre 0,5 et 2 UA du Soleil (1 UA = distance Terre–Soleil). Appuie sur « Ajouter un astre », puis suis son chemin rose.</p>
                    <div className={buttonRow}>
                      <label className="text-sm">
                        Distance au Soleil (UA)
                        <input type="number" min="0" max="2" step="any" value={distanceUa}
                          onChange={(e) => setDistanceUa(e.target.value)}
                          className="ml-2 min-h-11 w-20 rounded border border-slate-500 bg-slate-900 px-2.5 py-1.5 text-white" />
                      </label>
                      <Button size="sm" variant="secondary" onClick={insertBody}>Ajouter un astre</Button>
                      {draft.changes.addedDistanceUa !== undefined && (
                        <Button size="sm" variant="ghost" className={ghostStyle} onClick={() => changeOrbit({ addedDistanceUa: undefined })}>Retirer le nouvel astre</Button>
                      )}
                    </div>
                    {insertionError && <p role="alert" className="text-sm text-orange-200">{insertionError}</p>}
                  </div>
                )}
              </div>
            </div>
            <details className="text-sm text-slate-300">
              <summary className="tap inline-flex min-h-11 cursor-pointer items-center">Les mesures de ton essai</summary>
              <p>La vitesse dit quelle distance la planète parcourt en une seconde. L’accélération dit de combien sa vitesse change à chaque seconde, quand le Soleil la tire.</p>
              <p>Vitesse juste avant le réglage {speed(norm3(projection.originalVelocity))} → juste après {speed(projection.initial.speedMPerS)}
              {' · '}Accélération au départ {number(projection.initialAccelerationMPerS2, 6)} mètre par seconde, à chaque seconde
              {projection.initialAccelerationMPerS2 !== witness.initialAccelerationMPerS2
                && ` (pour la planète de départ : ${number(witness.initialAccelerationMPerS2, 6)})`}
              </p>
              <p>{projection.initial.circularSpeedMPerS === null ? 'La gravité est coupée. À n’importe quelle vitesse, la planète part tout droit.'
                : <>À sa distance de départ, la planète peut tourner en cercle si elle va à {speed(projection.initial.circularSpeedMPerS)}. À partir de {speed(projection.initial.escapeSpeedMPerS)}, elle s’échappe.</>}</p>
              <p>L’énergie de la planète doit rester la même tout au long du trajet. Sur 120 jours, notre calcul s’en écarte de {number(projection.maxRelativeEnergyDrift * 100, 6)} % au plus.</p>
              <p>Le calcul avance de 30 minutes en 30 minutes. Deux fois par jour, on compare la position trouvée à celle que donne une formule exacte.
                Sur 120 jours, la plus grande différence est de {number(projection.maxSampledPositionErrorM * 100, 1)} cm.</p>
            </details>
          </div>
          <ImpactReplay target={draft.impactTarget} afterImpact={draft.afterImpact}
            onChange={(target) => update({ impactTarget: target, afterImpact: false })}
            onToggle={(afterImpact) => update({ afterImpact })} />
          <details className="rounded-xl border border-slate-600 p-3" onToggle={(event) => setShowPair(event.currentTarget.open)}>
            <summary className="tap inline-flex min-h-11 cursor-pointer items-center font-semibold">Et si deux astres s’attirent tous les deux ?</summary>
            {showPair && <MassivePair />}
          </details>
        </>
      )}
    </section>
  );
}
