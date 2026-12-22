'use client';

import { ObservationMark } from '../ObservationMark';
import { landmarks } from '../observationLandmarks';
import { useSceneObservation } from '../useSceneObservation';
import { GalaxyCentre, displayTime, distanceInLightYears } from './GalaxyCentre';
import { useCallback, useEffect, useId, useMemo } from 'react';
import { M31_GUIDED_DRAFTS } from './topics';
import { SkyPlayback } from '../SkyPlayback';
import { useObservationFilm } from '../useObservationFilm';
import {
  M31_BODY_LABELS,
  M31_FUSION,
  M31_MODEL,
  M31_PASSAGE,
  M31_WITHOUT_M33,
  m31PositionsAt,
  m31SeparationKpc,
  m31StepAt,
  type M31Case,
  type M31CaseId,
  type M31Position,
} from '@/engines/cosmos/galaxies/m31';
import { useToolDraft, useToolDraftStore } from '@/ui/outils/useToolDraft';

const CASE_LABELS = {
  fusion: 'Passage puis fusion',
  passage: 'Passage puis séparation',
  'without-m33': 'Même départ, sans la galaxie M33',
} satisfies Record<M31CaseId, string>;
const COLORS = ['#f7ce78', '#a7baff', '#81e8c1', '#f8a6c1'];
const MAP_LABELS = ['VL', 'M31', 'GNM', 'M33'];
const ABSORBED_NAMES = {
  MW: 'la Voie lactée',
  M31: 'Andromède',
  LMC: 'le Grand Nuage de Magellan',
  M33: 'la galaxie du Triangle (M33)',
} satisfies typeof M31_BODY_LABELS;
const LIST = new Intl.ListFormat('fr-FR');
const BUTTON = 'min-h-11 rounded-btn border border-line px-3 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2';
const LINK = 'font-semibold underline underline-offset-2';
const NUM = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
const WIDTH = 440;
const HEIGHT = 260;
const FOOTER_HEIGHT = 32;

type Projection = 'xy' | 'xz';
interface M31Draft {
  time: number;
  variant: M31CaseId;
  compare: boolean;
  projection: Projection;
  pointCount: number;
}

const FREE: M31Draft = { time: 0, variant: 'fusion', compare: true, projection: 'xy', pointCount: 24 };
const EXERCISE: M31Draft = { ...FREE, variant: 'without-m33' };

function isDraft(value: unknown): value is M31Draft {
  if (typeof value !== 'object' || value === null) return false;
  const draft = value as Partial<M31Draft>;
  return typeof draft.time === 'number' && Number.isFinite(draft.time)
    && draft.time >= 0 && draft.time <= M31_MODEL.endGyr
    && (draft.variant === 'fusion' || draft.variant === 'passage' || draft.variant === 'without-m33')
    && typeof draft.compare === 'boolean'
    && (draft.projection === 'xy' || draft.projection === 'xz')
    && (draft.pointCount === 0 || draft.pointCount === 24 || draft.pointCount === 48);
}

const separationLabel = (distance: number) => `${distanceInLightYears(distance)} années-lumière (${NUM.format(distance)} kpc)`;
const freeKey = 'cosmos/galaxies/v1/m31/free';

export function useSavedAndromedaLab() {
  return useToolDraftStore(state => isDraft(state.drafts[freeKey]));
}

export function carryAndromedaToLab(time: number) {
  const store = useToolDraftStore.getState();
  const previous = store.drafts[freeKey];
  store.setDraft(freeKey, { ...(isDraft(previous) ? previous : FREE), time, variant: 'fusion', compare: true });
}

function orbitMap(projection: Projection) {
  const y = projection === 'xy' ? 1 : 2;
  const points = M31_MODEL.cases.flatMap(({ frames }) =>
    frames.flatMap(([, positions]) => positions.filter((point): point is M31Position => point !== null)));
  const xs = points.map((point) => point[0]);
  const ys = points.map((point) => point[y]);
  const left = Math.min(...xs), right = Math.max(...xs);
  const bottom = Math.min(...ys), top = Math.max(...ys);
  // Leave space above and below the centres for the 18-unit labels and their outlines.
  const scale = Math.min((WIDTH - 40) / (right - left), (HEIGHT - 80) / (top - bottom));
  return {
    scale,
    project: (point: M31Position) => [
      WIDTH / 2 + (point[0] - (left + right) / 2) * scale,
      HEIGHT / 2 - (point[y] - (bottom + top) / 2) * scale,
    ],
  };
}

const MAPS = { xy: orbitMap('xy'), xz: orbitMap('xz') };

export function OrbitMap({ orbit, time, projection, pointCount, mainPairOnly = false, zoomOnPair = false }: {
  orbit: M31Case; time: number; projection: Projection; pointCount: number; mainPairOnly?: boolean; zoomOnPair?: boolean;
}) {
  const base = MAPS[projection];
  const positions = m31PositionsAt(orbit, time);
  let project = base.project;
  let scale = base.scale;
  if (zoomOnPair) {
    const remaining = positions[0] ?? positions[1];
    if (remaining) {
      const a = base.project(positions[0] ?? remaining), b = base.project(positions[1] ?? remaining);
      // Apply the same camera transform to both centres and their paths. Leave room for both labels.
      const zoom = Math.min(4, (WIDTH - 124) / Math.max(1, Math.abs(b[0] - a[0])),
        (HEIGHT - 84) / Math.max(1, Math.abs(b[1] - a[1])));
      scale *= zoom;
      project = point => {
        const [x, y] = base.project(point);
        return [WIDTH / 2 + (x - (a[0] + b[0]) / 2) * zoom, HEIGHT / 2 + (y - (a[1] + b[1]) / 2) * zoom];
      };
    }
  }
  const rulerKpc = 200 * scale > WIDTH / 3 ? 50 : 200;
  const currentStep = m31StepAt(time);
  const history = orbit.frames.filter(([step]) => step <= currentStep);
  if (history[history.length - 1][0] < currentStep) history.push([currentStep, positions]);
  const pathFor = (body: number) => history.map(([step, frame], index) => {
    const point = frame[body];
    if (!point) return '';
    const command = index === 0 || history[index - 1][0] === step ? 'M' : 'L';
    return `${command}${project(point).join(',')}`;
  }).join(' ');
  const firstCentre = positions[0] && project(positions[0]);
  const secondCentre = positions[1] && project(positions[1]);
  const upperMainBody = firstCentre && secondCentre && secondCentre[1] < firstCentre[1] ? 1 : 0;
  const grid = Array.from({ length: 8 }, (_, index) => 25 + index * 56);

  return (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT + FOOTER_HEIGHT}`} aria-hidden="true" className="block w-full rounded-btn bg-[#0a1226]">
      <rect width={WIDTH} height={HEIGHT + FOOTER_HEIGHT} fill="#0a162a" />
      {grid.map((x) => <line key={x} x1={x} x2={x} y1="12" y2={HEIGHT - 12} stroke="#647899" opacity=".16" />)}
      {grid.slice(0, 4).map((y) => (
        <line key={y} x1="12" x2={WIDTH - 12} y1={y} y2={y} stroke="#647899" opacity=".16" />
      ))}
      {orbit.initialState.slice(0, mainPairOnly ? 2 : undefined).map(({ id }, body) => (
        <path key={id} d={pathFor(body)} fill="none" stroke={COLORS[body]} opacity=".7" strokeWidth="1.4" />
      ))}
      {firstCentre && secondCentre && <line x1={firstCentre[0]} x2={secondCentre[0]} y1={firstCentre[1]} y2={secondCentre[1]}
        stroke="#f1e8cb" strokeWidth="2" strokeDasharray="4 5" />}
      {positions.slice(0, mainPairOnly ? 2 : undefined).map((point, body) => {
        if (!point) return null;
        const [x, y] = project(point);
        const common = orbit.fusion?.kept === body && orbit.fusion.step <= currentStep;
        const label = common ? 'Centre commun' : body < 2 ? M31_BODY_LABELS[orbit.initialState[body].id] : MAP_LABELS[body];
        const margin = common ? 76 : 58;
        const labelX = Math.max(margin, Math.min(WIDTH - margin, x));
        const above = firstCentre && secondCentre && body < 2 ? body === upperMainBody : body % 2 === 0;
        const labelY = above ? Math.max(22, y - 16) : Math.min(HEIGHT - 8, y + 30);
        return (
          <g key={body}>
            {Array.from({ length: pointCount }, (_, index) => {
              const radius = 5 + 12 * ((index * 0.618033988749895) % 1);
              const angle = index * 2.399963229728653 + radius * 0.18;
              return (
                <circle key={index} cx={x + radius * Math.cos(angle)} cy={y + radius * Math.sin(angle) * 0.55}
                  r=".75" fill={common ? '#f5e1f8' : COLORS[body]} opacity=".60" />
              );
            })}
            {body < 2 ? <GalaxyCentre x={x} y={y} scale={1.25} kind={common ? 'common' : body === 0 ? 'MW' : 'M31'} />
              : <circle cx={x} cy={y} r="3" fill={COLORS[body]} stroke="#0a1226" strokeWidth="1" />}
            {body < 2 && <ObservationMark x={x} y={y} radius={8} />}
            <text x={labelX} y={labelY} textAnchor="middle" fill="#f3f5fd" stroke="#0a1226"
              strokeWidth="3" paintOrder="stroke" fontSize={body < 2 ? 18 : 13}>{label}</text>
          </g>
        );
      })}
      <g transform={`translate(0 ${HEIGHT})`}>
        <g stroke="#d5dcea" strokeWidth="1.3">
          <line x1="18" x2={18 + rulerKpc * scale} y1="23" y2="23" />
          <path d={`M18,20 v6 M${18 + rulerKpc * scale},20 v6`} />
        </g>
        <text x="18" y="16" fill="#d5dcea" fontSize="14">{rulerKpc} kpc = {distanceInLightYears(rulerKpc)} années-lumière</text>
        <text x={WIDTH - 14} y="22" textAnchor="end" fill="#d5dcea" fontSize="13">
          {projection === 'xy' ? 'Vue de dessus' : 'Vue de côté'}
        </text>
      </g>
    </svg>
  );
}

function OrbitCard({ orbit, time, projection, pointCount, roleLabel }: {
  orbit: M31Case; time: number; projection: Projection; pointCount: number; roleLabel?: string;
}) {
  const positions = m31PositionsAt(orbit, time);
  const distance = m31SeparationKpc(positions);
  const first = orbit.fine.firstPericentre;
  const step = m31StepAt(time);
  const nextDistance = m31SeparationKpc(m31PositionsAt(orbit, Math.min(M31_MODEL.endGyr, time + M31_MODEL.timeStepGyr)));
  const comparisonLabel = orbit.id === 'fusion' ? 'Essai 1' : orbit.id === 'passage' ? 'Essai 2' : 'Essai 2 sans M33';
  return (
    <article className="min-w-0 rounded-card border border-line bg-surface p-3 space-y-2">
      <header>
        <p className="text-xs text-ink-soft">{roleLabel ? `${roleLabel} · ` : ''}{comparisonLabel}</p>
        <h3 className="font-semibold text-ink">{CASE_LABELS[orbit.id]}</h3>
      </header>
      <OrbitMap orbit={orbit} time={time} projection={projection} pointCount={pointCount} />
      <p className="text-sm text-ink-soft">{distance !== null ? 'Le pointillé relie les centres de la Voie lactée et d’Andromède dans cette vue. Les traits de couleur gardent la trace de leurs chemins.' : 'Les deux centres se sont rejoints. Les traces de couleur montrent par où ils sont arrivés.'}</p>
      <p className="text-sm font-semibold text-ink">
        {distance === null ? <><span>Voie lactée et Andromède ont fusionné.</span> C’est l’une des fins possibles.</> : `Distance entre les centres de la Voie lactée et d’Andromède à cet instant · ${separationLabel(distance)}`}
      </p>
      {distance !== null && nextDistance !== null && nextDistance !== distance && <p className="text-sm text-ink-soft">
        {nextDistance < distance ? 'Les deux centres se rapprochent.' : 'Les deux centres s’éloignent.'}
      </p>}
      <ul aria-label="Centres présents à cet instant" className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-soft">
        {orbit.initialState.map(({ id }, index) => {
          if (!positions[index]) return null;
          const absorbed = orbit.events
            .filter((event) => event.kept === index && event.step <= step)
            .map((event) => ABSORBED_NAMES[orbit.initialState[event.removed].id]);
          const common = orbit.fusion?.kept === index && distance === null;
          return (
            <li key={id} className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="inline-block size-2 shrink-0 rounded-full" style={{ backgroundColor: common ? '#f5e1f8' : COLORS[index] }} />
              <span>
                {common ? 'Centre commun de la Voie lactée et d’Andromède' : M31_BODY_LABELS[id] + (id === 'M33' ? '' : ` (${MAP_LABELS[index]})`)}
                {!common && absorbed.length > 0 && ` · a absorbé ${LIST.format(absorbed)}`}
              </span>
            </li>
          );
        })}
      </ul>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
        <div>
          <dt className="text-ink-soft">Premier passage</dt>
          <dd>{displayTime(first.step * M31_MODEL.timeStepGyr)} · {separationLabel(first.distanceKpc)}</dd>
        </div>
        <div>
          <dt className="text-ink-soft">{orbit.fusion ? 'Fusion' : 'Distance après 10 milliards d’années'}</dt>
          <dd>{orbit.fusion ? displayTime(orbit.fusion.step * M31_MODEL.timeStepGyr) : orbit.fine.distanceAtEndKpc !== null ? separationLabel(orbit.fine.distanceAtEndKpc) : 'Un centre commun'}</dd>
        </div>
      </dl>
      <details className="text-sm text-ink-soft">
        <summary className="cursor-pointer font-semibold text-ink">Masses et vitesses au départ</summary>
        <p className="mt-2">
          Au départ de cet essai, Andromède se rapproche à {NUM.format(-orbit.radialKms)} kilomètres par seconde vers notre galaxie. En même temps, elle glisse de côté à {NUM.format(orbit.transverseKms)} kilomètres par seconde. Ce mouvement de côté peut lui faire manquer notre galaxie.
        </p>
        <table className="mt-2 w-full text-left">
          <caption className="sr-only">Masse de chaque galaxie au début de l’essai</caption>
          <thead><tr><th scope="col">Galaxie</th><th scope="col">Masse en milliers de milliards de Soleils</th></tr></thead>
          <tbody>{orbit.initialState.map(({ id, mass1e10Solar }) => (
            <tr key={id}><th scope="row" className="font-normal">{M31_BODY_LABELS[id]}</th><td>{NUM.format(mass1e10Solar / 100)}</td></tr>
          ))}</tbody>
        </table>
      </details>
    </article>
  );
}

export interface M31LabProps {
  guided?: boolean;
  exercise?: boolean;
  onManipulate?: () => void;
}

export function M31Lab({ guided = false, exercise = false, onManipulate }: M31LabProps) {
  const timeId = useId();
  const projectionId = useId();
  const countId = useId();
  const [draft, setDraft] = useToolDraft(
    exercise ? M31_GUIDED_DRAFTS.comparison : guided ? M31_GUIDED_DRAFTS.practice : freeKey,
    exercise ? EXERCISE : FREE,
    isDraft
  );
  const orbit = M31_MODEL.cases.find(({ id }) => id === draft.variant) ?? M31_FUSION;
  const firstPass = orbit.fine.firstPericentre.step * M31_MODEL.timeStepGyr;
  const fusion = orbit.fusion ? orbit.fusion.step * M31_MODEL.timeStepGyr : null;
  const dates = useMemo(() => [...new Set([0, firstPass, ...(fusion === null ? [] : [fusion]), M31_MODEL.endGyr])].sort((a, b) => a - b), [firstPass, fusion]);
  const saveTime = useCallback((time: number) => {
    setDraft(previous => ({ ...previous, time }));
    onManipulate?.();
  }, [setDraft, onManipulate]);
  const timeline = useObservationFilm(draft.time, dates, saveTime, false, 12);
  const { film, value: time } = timeline;
  // Revisiting a running lab also restores the moment the child last saw.
  useEffect(() => {
    if (film.playing && time !== draft.time) saveTime(time);
  }, [film.playing, time, draft.time, saveTime]);
  const patch = (values: Partial<M31Draft>) => {
    timeline.interrupt();
    const next = { time, ...values };
    if (Object.entries(next).every(([key, value]) => draft[key as keyof M31Draft] === value)) return;
    setDraft(previous => ({ ...previous, ...next }));
    if (values.time !== undefined || values.variant !== undefined || values.compare !== undefined) onManipulate?.();
  };
  const witness = orbit.id === 'passage' ? (exercise ? M31_WITHOUT_M33 : M31_FUSION) : M31_PASSAGE;
  const paired = orbit.drawIndex === witness.drawIndex;
  const roleLabel = (candidate: M31Case) => candidate.id === 'passage' ? 'Avec M33 au départ' : 'Sans M33 au départ';
  const availableCases = exercise ? [M31_WITHOUT_M33, M31_PASSAGE]
    : guided ? [M31_FUSION, M31_PASSAGE] : M31_MODEL.cases;
  const observer = useSceneObservation([time, draft.variant, draft.compare, draft.projection, draft.pointCount].join(), landmarks.galaxies);
  const cardProps = { time, projection: draft.projection, pointCount: draft.pointCount };

  return (
    <section aria-label="Voie lactée et Andromède" {...observer.controls} className="space-y-3 text-ink">
      <p className="text-sm text-ink-soft">
        Le point doré indique la Voie lactée et le losange bleu, Andromède. Deux centres peuvent se superposer sur la carte tout en restant séparés dans l’espace. Compare les distances écrites sous les cartes.
      </p>
      <fieldset className="flex flex-wrap items-center gap-2">
        <legend className="sr-only">Choisir une rencontre possible</legend>
        {availableCases.map(({ id }) => (
          <button key={id} type="button" className={`${BUTTON} aria-pressed:bg-ink aria-pressed:text-surface`}
            aria-pressed={orbit.id === id} onClick={() => patch({ variant: id })}>
            {CASE_LABELS[id]}
          </button>
        ))}
      </fieldset>
      <label className="inline-flex items-center gap-2 text-sm">
        <input type="checkbox" checked={draft.compare} onChange={(event) => patch({ compare: event.target.checked })} />
        {paired ? 'Comparer les essais avec et sans M33' : 'Voir les deux essais au même instant'}
      </label>
      <div className="space-y-2 rounded-card border border-line bg-surface p-3">
        <div className="flex justify-between gap-3 text-sm">
          <label htmlFor={timeId} className="font-semibold">Moment du voyage</label>
          <output htmlFor={timeId} aria-live={film.playing ? 'off' : 'polite'}>{displayTime(time)}</output>
        </div>
        <SkyPlayback film={film} />
        <input id={timeId} type="range" min={0} max={10} step={0.001} value={time}
          aria-valuetext={displayTime(time)} className="block min-h-11 w-full cursor-pointer"
          onChange={(event) => patch({ time: event.target.valueAsNumber })}
          onKeyDown={(event) => {
            if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
            event.preventDefault();
            const forward = event.key === 'ArrowRight' || event.key === 'ArrowUp';
            const increment = event.shiftKey ? 0.001 : 0.05;
            const next = Math.min(10, Math.max(0, Math.round((time + (forward ? increment : -increment)) * 1000) / 1000));
            patch({ time: next });
          }} />
        <div className="flex flex-wrap gap-2">
          <button type="button" className={BUTTON} onClick={() => patch({ time: 0 })}>Départ</button>
          <button type="button" className={BUTTON}
            onClick={() => patch({ time: orbit.fine.firstPericentre.step * M31_MODEL.timeStepGyr })}>Premier passage</button>
          {orbit.fusion && (
            <button type="button" className={BUTTON}
              onClick={() => patch({ time: orbit.fusion!.step * M31_MODEL.timeStepGyr })}>Moment de la fusion</button>
          )}
          <button type="button" className={BUTTON} onClick={() => patch({ time: 10 })}>Fin à 10 milliards d’années</button>
        </div>
        <p className="text-sm text-ink-soft" aria-live={film.playing ? 'off' : 'polite'}>
          {m31StepAt(time) === orbit.fine.firstPericentre.step
            ? 'Premier passage. Les deux centres vont ensuite s’éloigner.'
            : orbit.fusion && m31StepAt(time) >= orbit.fusion.step
              ? 'Le calcul réunit les deux centres en un seul. C’est la fusion.'
              : 'Suis les deux centres. Le pointillé les relie sur la carte.'}
        </p>
      </div>
      {observer.cap}
      <div className={`grid gap-3 ${draft.compare ? 'md:grid-cols-2' : ''}`}>
        <OrbitCard orbit={orbit} roleLabel={paired ? roleLabel(orbit) : undefined} {...cardProps} />
        {draft.compare && <OrbitCard orbit={witness} roleLabel={paired ? roleLabel(witness) : 'Autre essai'} {...cardProps} />}
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
        <label htmlFor={projectionId}>Angle de vue</label>
        <select id={projectionId} className="min-h-11 rounded border border-line bg-surface px-2.5"
          value={draft.projection} onChange={(event) => patch({ projection: event.target.value === 'xz' ? 'xz' : 'xy' })}>
          <option value="xy">De dessus</option><option value="xz">De côté</option>
        </select>
        <label htmlFor={countId}>Petits points autour de chaque centre</label>
        <select id={countId} className="min-h-11 rounded border border-line bg-surface px-2.5"
          value={draft.pointCount} onChange={(event) => patch({ pointCount: Number(event.target.value) })}>
          <option value={0}>0</option><option value={24}>24</option><option value={48}>48</option>
        </select>
      </div>
      <p className="text-sm text-ink-soft">Change l’angle de vue : deux galaxies peuvent sembler toutes proches sur la carte alors qu’elles sont encore loin dans l’espace. Vérifie la vraie distance écrite sous la carte ! Sur le dessin, GNM désigne le Grand Nuage de Magellan. Un kpc (kiloparsec) vaut environ 3 260 années-lumière.</p>
      {(orbit.id === 'without-m33' || (exercise && draft.compare)) && (
        <p className="text-sm text-ink-soft">
          M33 est une autre galaxie qui attire ses voisines. Dans l’essai sans M33, on la retire. Chacune des trois autres galaxies garde sa propre position et sa propre vitesse de départ. Compare leur premier passage. Un seul essai raconte un futur possible.
        </p>
      )}
      <details className="rounded-card border border-line bg-surface p-3 text-sm text-ink-soft">
        <summary className="cursor-pointer font-semibold text-ink">Hypothèses, sources et limites</summary>
        <p className="mt-2">On essaie plusieurs départs possibles, car les astronomes mesurent encore le mouvement de ces galaxies. Pendant un passage rapproché, une partie de l’énergie de leur mouvement est transmise aux étoiles et à la matière autour des galaxies. Les galaxies peuvent alors revenir l’une vers l’autre. Le dessin suit leurs centres. La taille des symboles sert à les repérer.</p>
        <details><summary>Les nombres et les études utilisées</summary><p className="mt-2">
          M33 et le Grand Nuage de Magellan exercent une attraction gravitationnelle. L’atelier rejoue trois trajectoires calculées avec le modèle de Sawala et ses collègues. Le modèle inclut la friction
          dynamique des halos, qui modifie le mouvement lors des rapprochements. Quand deux centres passent sous 20 kpc,
          le calcul les remplace par un centre commun. Le seuil de 20 kpc est une convention de calcul. Dans le ciel, une fusion prend du temps.
        </p>
        <p className="mt-2">
          Sawala et ses collègues (2025) trouvent environ 50 % de fusions en dix milliards d’années dans leur modèle à quatre galaxies.
          Sur la même durée, Wu et ses collègues (2026) en trouvent 90 % avec d’autres mesures du déplacement apparent des galaxies dans le ciel.
          Ces proportions dépendent des mesures et du modèle. Les deux essais du film ont été choisis pour montrer deux issues différentes. Les compter ne donne pas la probabilité d’une fusion.
        </p></details>
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
          <a className={LINK} href="https://doi.org/10.1038/s41550-025-02563-1">Sawala et al.</a>
          <a className={LINK} href="https://github.com/TillSawala/MW-M31/tree/e04820ec366c57a9f03ac3af14bcf62b5467eb2e">
            Notebook source (GPL-3.0)
          </a>
          <a className={LINK} href="https://doi.org/10.3847/2041-8213/ae5799">Wu et al.</a>
        </p>
      </details>
    </section>
  );
}
