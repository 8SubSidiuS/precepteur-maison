'use client';

import { PaintedBody, SpaceWash } from '../SkyPainting';
import { ObservationMark } from '../ObservationMark';
import { landmarks } from '../observationLandmarks';
import { useSceneObservation } from '../useSceneObservation';
import { useId, useMemo } from 'react';
import { sceneArt } from '../HorizonWindow';
import { SkyPlayback } from '../SkyPlayback';
import { useObservationFilm } from '../useObservationFilm';
import { plural } from '@/ui/mission-end/text';
import { useToolDraft } from '@/ui/outils/useToolDraft';
import {
  COMET_CONTROLS, COMET_EXERCISE, COMET_INITIAL, COMET_MODEL_VERSION, DUST_SEED, HALLEY_DATA,
  HALLEY_PERIHELION_JD_TDB, cometDustSamples, halleyState, ionTail, isCometDraft, radiationBeta, solarHeating,
  type CometDraft,
} from '@/engines/cosmos/labs/comet';
import { AU_METERS } from '@/engines/cosmos/physics/constants';
import { norm3, normalize3 } from '@/engines/cosmos/physics/ephemeris';
import { halleyAtPerihelion as perihelion, projectCometVector } from './cometFrame';
import type { Vec3 } from '@/engines/cosmos/types';
import { formatSolarNumber as fmt, solarDraftKey, SolarPreset, type SolarLabProps } from './solarControls';

const signedDay = (day: number) => day === 0 ? 'au plus près du Soleil' : `${plural(Math.abs(day), 'jour')} ${day > 0 ? 'après' : 'avant'}`;
const DATE_MIN = COMET_CONTROLS.days.min;
const DATE_MAX = COMET_CONTROLS.days.max;
const DAYS = Array.from({ length: (DATE_MAX - DATE_MIN) / 5 + 1 }, (_, i) => DATE_MIN + i * 5);
const ORBIT = DAYS.map((day) => halleyState(HALLEY_PERIHELION_JD_TDB + day));
const GRAIN_SIZES = [1.15, 5.74, 57.4];
const TAIL_COLORS = ['#f4a978', '#ffebcf'];
const SHAPE_CLASS = 'w-full rounded-xl bg-[#111b2e] text-[#edf4ff]';
const BUTTON_CLASS = 'min-h-11 rounded-btn border border-line px-3 py-2 text-sm font-medium hover:bg-wash';
const rangeUnit = { days: '', light: ' fois la lumière habituelle', windKmS: ' km/s', gravity: ' fois la gravité habituelle', solarMass: ' fois la masse du Soleil', grainUm: ' µm' };

function orbitPoint(p: Vec3) {
  const [x, y] = projectCometVector(p);
  return [211 + 33 * x / AU_METERS, 49 + 33 * y / AU_METERS];
}
function tailPoint(relative: Vec3) {
  const [x, y] = projectCometVector(relative);
  return [210 + 11 * x / 1e9, 98 + 11 * y / 1e9];
}

function OrbitChart({ position, day, light }: { position: Vec3; day: number; light: number }) {
  const [x, y] = orbitPoint(position);
  const [px, py] = orbitPoint(perihelion.posM);
  return (
    <svg viewBox="0 0 420 172" role="img" aria-label={`Trajectoire de Halley autour du Soleil, ${signedDay(day)}`} className={SHAPE_CLASS}>
      <SpaceWash width={420} height={172} />
      <path d={ORBIT.map(({ posM }, i) => `${i === 0 ? 'M' : 'L'}${orbitPoint(posM).join(' ')}`).join(' ')} stroke="#819cbd" strokeWidth="1.8" fill="none" />

      <g opacity={light === 0 ? .27 : 1}><PaintedBody body="sun" x={211} y={49} r={7.5} /></g>
      <text x="225" y="44" fontSize="12" fontWeight="600" paintOrder="stroke" stroke="#111b2e" strokeWidth="3" fill="currentColor">Soleil</text>
      <circle cx={px} cy={py} r="8" fill="none" stroke="#ffd47d" strokeWidth="2" />
      <text x={px + 9} y={py - 10} fontSize="11.5" fontWeight="600" paintOrder="stroke" stroke="#111b2e" strokeWidth="3" fill="#ffe6a3">Au plus près (périhélie)</text>
      <circle cx={x} cy={y} r="6" fill="#91e1ff" stroke="#132136" strokeWidth="2" />
      <image href={sceneArt('noyau')} x={x-6} y={y-6} width="12" height="12" />
      <text x={x} y={y + 22} textAnchor="middle" fontSize="12" fontWeight="600" paintOrder="stroke" stroke="#111b2e" strokeWidth="3" fill="currentColor">Halley</text>
      <path d="M363 146h33" stroke="currentColor" />
      <text x="379.5" y="162" textAnchor="middle" fontSize="11.5" fontWeight="600" fill="currentColor">1 UA</text>
    </svg>
  );
}

const referenceActivity = solarHeating(norm3(perihelion.posM), 1).activity;

function ActivityChart({ settings, activity }: { settings: CometDraft; activity: number }) {
  const values = ORBIT.map(({ posM }) => solarHeating(norm3(posM), settings.light).activity);
  const ceiling = Math.max(1, Math.ceil(solarHeating(norm3(perihelion.posM), settings.light).activity / referenceActivity));
  const chartX = (day: number) => 52 + 345 * (day - DATE_MIN) / (DATE_MAX - DATE_MIN);
  const chartY = (level: number) => 100 - 76 * level / (ceiling * referenceActivity);
  return (
    <svg viewBox="0 0 420 144" role="img" aria-label="Courbe du gaz libéré par la glace avant et après le passage au plus près du Soleil" className={SHAPE_CLASS}>
      <path d="M52 24v76h345" fill="none" stroke="#889cb2" />
      <path d={values.map((level, i) => `${i === 0 ? 'M' : 'L'}${chartX(DAYS[i])} ${chartY(level)}`).join(' ')} stroke="#ffbd87" strokeWidth="2" fill="none" />
      <path d={`M${chartX(0)} 24v76`} stroke="#657689" strokeDasharray="3 4" />
      <line x1={chartX(settings.days)} x2={chartX(settings.days)} y1={chartY(activity)} y2="100" stroke="#ace7fa" strokeDasharray="3 3"/>
      <circle cx={chartX(settings.days)} cy={chartY(activity)} r="5" fill="#91e1ff" stroke="#182333" />
      <text x="46" y="28" textAnchor="end" fontSize="11.5" fontWeight="600" fill="currentColor">{ceiling} ×</text>
      <text x="46" y="104" textAnchor="end" fontSize="11.5" fill="currentColor">0</text>
      <text x={chartX(0)} y="120" textAnchor="middle" fontSize="11.5" fontWeight="600" fill="#ffe6a3">Au plus près</text>
      <text x="397" y="120" textAnchor="end" fontSize="11.5" fill="currentColor">240 j après</text>
      <text x="52" y="120" fontSize="11.5" fill="currentColor">230 j avant</text>
    </svg>
  );
}

const tailStart = { ageLimit: 20, nearDust: false };
type TailView = typeof tailStart;
function isTailView(value: unknown): value is TailView {
  if (!value || typeof value !== 'object') return false;
  const { ageLimit, nearDust } = value as Partial<TailView>;
  return typeof ageLimit === 'number' && Number.isInteger(ageLimit) && ageLimit >= 0 && ageLimit <= 20 && typeof nearDust === 'boolean';
}

function TailChart({ settings, activity, view, onView }: {
  settings: CometDraft; activity: number; view: TailView; onView: (change: Partial<TailView>) => void;
}) {
  const plotId = useId();
  const { ageLimit, nearDust } = view;
  const jd = HALLEY_PERIHELION_JD_TDB + settings.days;
  const nucleus = halleyState(jd);
  const { grainUm, light, gravity, solarMass } = settings;
  const sizes = useMemo(() => [grainUm, grainUm <= GRAIN_SIZES[1] ? GRAIN_SIZES[2] : GRAIN_SIZES[0]], [grainUm]);
  const traces = useMemo(() => cometDustSamples(jd, sizes, { light, gravity, solarMass }).map((grains, i) => ({
    color: TAIL_COLORS[i],
    markers: grains.map(g => ({ point: tailPoint(g.offsetM), age: g.age, activity: g.activity })),
  })), [jd, sizes, light, gravity, solarMass]);
  const ion = tailPoint(ionTail(nucleus, settings.windKmS * 1000, activity));
  const extent = traces.flatMap(t => t.markers.map(m => m.point));
  if (!nearDust) extent.push(tailPoint(ionTail(nucleus, COMET_CONTROLS.windKmS.max * 1000, 1)));
  const zoom = Math.min(nearDust ? 20 : 3, ...extent.map(([x,y]) =>
    Math.min(181 / Math.max(1, Math.abs(x-210)), 67 / Math.max(1, Math.abs(y-98)))));
  const project = ([x,y]: number[]) => [210 + (x-210)*zoom, 98 + (y-98)*zoom];
  const [ionX, ionY] = project(ion);
  const sunUnit = normalize3(nucleus.posM);
  const [directionX, directionY] = tailPoint([-sunUnit[0] * 4e9, -sunUnit[1] * 4e9, -sunUnit[2] * 4e9]);
  const active = activity > 0;
  return (
    <>
      <div className="flex flex-wrap gap-2"><SolarPreset pressed={!nearDust} onClick={() => onView({ nearDust: false })}>Voir les deux queues</SolarPreset>
        <SolarPreset pressed={nearDust} onClick={() => onView({ nearDust: true })}>Zoomer sur les poussières</SolarPreset></div>
      <svg role="img" aria-label="Vue rapprochée des grains de poussière et de la queue d’ions autour du noyau" viewBox="0 0 420 210" className={SHAPE_CLASS}>
        <defs>
          <radialGradient id={`${plotId}-coma`}>
            <stop offset="0" stopColor="#f6faff" />
            <stop offset="0.28" stopColor="#baddfe" stopOpacity="0.8" />
            <stop offset="1" stopColor="#8ccff7" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`${plotId}-ions`} gradientUnits="userSpaceOnUse" x1={210} y1={98} x2={ionX} y2={ionY}>
            <stop stopColor="#d1f3ff" /><stop offset="1" stopColor="#7ad4ff" stopOpacity="0.5" />
          </linearGradient>
          <clipPath id={plotId}><rect x="8" y="6" width="404" height="168" /></clipPath>
        </defs>
        <g clipPath={`url(#${plotId})`}>
          <SpaceWash width={420} height={174} />
          <line x1="210" y1="98" x2={directionX} y2={directionY} stroke="#ffd680" strokeDasharray="4 4" />
          <circle cx={directionX} cy={directionY} r="2" fill="#ffd680" />
          <text x={directionX + (directionX >= 210 ? 7 : -7)} y={directionY + 4}
            textAnchor={directionX >= 210 ? 'start' : 'end'} fill="#ffd680" fontSize="11.5" fontWeight="600" paintOrder="stroke" stroke="#111b2e" strokeWidth="3">vers le Soleil</text>
          {active && settings.windKmS > 0 && (
            <g><line x1="210" y1="98" x2={ionX} y2={ionY} stroke={`url(#${plotId}-ions)`} strokeWidth="8" opacity=".18" strokeLinecap="round" />
            <line x1="210" y1="98" x2={ionX} y2={ionY} stroke={`url(#${plotId}-ions)`} strokeOpacity={Math.min(1, 0.25 + 2 * activity)} strokeLinecap="round" strokeWidth="3"><title>Queue d’ions</title></line></g>
          )}
          {traces.map(({ color, markers }, index) => (
            <g key={color} fill={color}>
              <polyline points={'210,98 ' + markers.filter(m => m.age <= ageLimit).map(m => project(m.point).join(',')).join(' ')}
                fill="none" stroke={color} strokeWidth="6" strokeLinejoin="round" opacity=".2" />
              {markers.filter(m => m.age <= ageLimit).map(({ point, age, activity: emission }) => (
                <g key={age} transform={`translate(${project(point).join(' ')})`} opacity={Math.min(1, 0.45 + 2 * emission)}>
                  {index === 0 ? <circle r={age % 5 === 0 ? 3.5 : 2}><title>Parti {plural(age, 'jour')} plus tôt</title></circle>
                    : <path d="m0 -3 3 3-3 3-3-3Z"><title>Parti {plural(age, 'jour')} plus tôt</title></path>}
                </g>
              ))}
            </g>
          ))}
          {active && <circle cx="210" cy="98" r="15" fill={`url(#${plotId}-coma)`} opacity={Math.min(0.75, 0.15 + 2 * activity)} />}
          <circle cx="210" cy="98" r="3.5" fill="#71695c" />
          <image href={sceneArt('noyau')} x="199" y="89" width="22" height="18" />
          <ObservationMark x={210} y={98} radius={13} />
        </g>
        <g transform="translate(14 186)" fill="none">
          <path d="M0 0h19" stroke="#9adfff" strokeWidth="3"/>
          <circle cx="90" cy="0" r="3" fill="#f4a978" />
          <path d="m101 -4 4 4-4 4-4-4Z" fill="#ffebcf" />
          <g fill="#f1f3f7" fontSize="13"><text x="24" y="4">Gaz</text><text x="112" y="4">Poussières</text></g>
        </g>
        <path d="M336 184h55" stroke="currentColor" />
        <text x="363.5" y="201" textAnchor="middle" fontSize="11.5" fontWeight="600" fill="currentColor">{fmt(5/zoom, 2)} millions de km</text>
      </svg>
      <label className="grid gap-1 text-sm">Poussières affichées · {ageLimit === 0 ? 'aucune' : ageLimit === 1 ? 'celles du dernier jour' : `celles des ${ageLimit} derniers jours`}
        <input aria-label="Nombre de jours de poussières à afficher" type="range" min="0" max="20" value={ageLimit}
          aria-valuetext={ageLimit + (ageLimit > 1 ? ' jours' : ' jour')} onChange={e => onView({ ageLimit: e.currentTarget.valueAsNumber })} /></label>
      <p className="text-sm">{!active ? 'Sans lumière, la glace ne chauffe pas. Aucun grain ne se détache de la comète.' : ageLimit === 0 ? 'Tu as masqué tous les grains avec le curseur.' : 'Chaque point est un grain différent, à sa place au jour choisi. Un grain éloigné du noyau a pu partir plusieurs jours plus tôt.'}</p>
      <ul className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-ink-soft">
        <li className="text-ink">{active && settings.windKmS > 0 ? 'Ions (trait bleu)' : settings.windKmS === 0 ? 'Vent coupé · la queue d’ions disparaît' : 'La glace reste froide · aucune queue d’ions'}</li>
        {sizes.map((size, i) => <li key={size}>{i === 0 ? '● Grains orange' : '◆ Grains crème'} · {fmt(size, 2)} µm</li>)}
      </ul>
    </>
  );
}

const passageDays = [COMET_CONTROLS.days.min, -90, 0, 90, COMET_CONTROLS.days.max];
export function CometsLab({ onManipulate, exercise, guided }: SolarLabProps) {
  const draftKey = solarDraftKey('cometes', !!guided, !!exercise);
  const [draft, setSettings, reset] = useToolDraft(
    draftKey,
    exercise ? COMET_EXERCISE : COMET_INITIAL,
    isCometDraft,
  );
  const timeline = useObservationFilm(draft.days, passageDays, days => {
    setSettings(current => ({ ...current, days }));
    onManipulate?.();
  }, true);
  const [tail, setTail, resetTail] = useToolDraft(draftKey + '/poussieres', tailStart, isTailView);
  const settings = useMemo(() => ({ ...draft, days: timeline.value }), [draft, timeline.value]);
  function changeTail(change: Partial<TailView>) {
    if (Object.entries(change).every(([key, value]) => tail[key as keyof TailView] === value)) return;
    timeline.interrupt();
    if (draft.days !== timeline.value) setSettings(current => ({ ...current, days: timeline.value }));
    setTail(current => ({ ...current, ...change }));
    onManipulate?.();
  }
  const set = (values: Partial<CometDraft>) => {
    timeline.interrupt();
    values = { days: timeline.value, ...values };
    if (Object.entries(values).every(([key, value]) => draft[key as keyof CometDraft] === value)) return;
    setSettings({ ...settings, ...values });
    onManipulate?.();
  };
  const observer = useSceneObservation(JSON.stringify([settings, tail]), landmarks.comet);
  const jd = HALLEY_PERIHELION_JD_TDB + settings.days;
  const { posM } = halleyState(jd);
  const distance = norm3(posM);
  const { flux, temperature, activity } = solarHeating(distance, settings.light);
  const control = (key: keyof CometDraft) => {
    const { label, min, max, step } = COMET_CONTROLS[key];
    return (
      <label className="flex min-w-0 flex-col gap-1 text-sm font-medium text-ink">
        <span>{label} · <span className="tabular-nums">{key === 'days' ? signedDay(settings[key]) : `${fmt(settings[key], 2)}${rangeUnit[key]}`}</span></span>
        <input className="w-full accent-cyan-500" type="range" min={min} max={max} step={step} value={settings[key]}
          onChange={(event) => set({ [key]: Number(event.currentTarget.value) })}
          aria-label={label} aria-valuetext={key === 'days' ? signedDay(settings[key]) : `${fmt(settings[key], 2)}${rangeUnit[key]}`} />
      </label>
    );
  };
  return (
    <section aria-label="Comètes, lumière et vent solaire" {...observer.controls} className="flex flex-col gap-4">
      <div>
        <h2 className="text-lg font-semibold text-ink">D’où viennent les queues de Halley&nbsp;?</h2>
        <p className="text-sm text-ink-soft">Près du Soleil, la glace de la comète Halley chauffe. Elle libère du gaz et des poussières. Le Soleil envoie aussi sans cesse de minuscules particules : c’est le vent solaire. Appuie sur « Couper le vent » : laquelle des deux queues reste visible ?</p>
      </div>
      <SkyPlayback film={timeline.film} />
      <p className="text-sm">{settings.days === 0
        ? 'Halley passe au plus près du Soleil. Ce passage s’appelle le périhélie.'
        : settings.days < 0 ? 'Halley se rapproche du Soleil.' : 'Halley s’éloigne du Soleil.'}
        {' '}{settings.light === 0 ? 'Regarde le noyau. Dans cet essai, le Soleil est éteint depuis au moins vingt jours. La glace est froide : elle ne libère plus de gaz ni de poussières.'
          : settings.windKmS === 0 ? 'Le nuage reste autour du noyau. Remets du vent. Le trait bleu revient-il ? Les poussières bougent-elles ?'
          : 'Suis le trait bleu qui part du noyau. Va-t-il du côté du Soleil, indiqué par les pointillés dorés ?'}</p>
      {control('days')}
      <div className="flex flex-wrap gap-2">
        <SolarPreset pressed={settings.days === -90} onClick={() => set({ days: -90 })}>90 jours avant</SolarPreset>
        <SolarPreset pressed={settings.days === 0} onClick={() => set({ days: 0 })}>Au plus près du Soleil</SolarPreset>
        <SolarPreset pressed={settings.days === 90} onClick={() => set({ days: 90 })}>90 jours après</SolarPreset>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">{control('light')}{control('windKmS')}</div>
      <div className="flex flex-wrap gap-2">
        <SolarPreset pressed={settings.windKmS === 0} onClick={() => set({ windKmS: 0 })}>Couper le vent</SolarPreset>
        <SolarPreset pressed={settings.light === 0} onClick={() => set({ light: 0 })}>Éteindre le Soleil</SolarPreset>
        <SolarPreset pressed={settings.windKmS === 400 && settings.light === 1} onClick={() => set({ light: 1, windKmS: 400 })}>Lumière et vent habituels</SolarPreset>
      </div>
      <figure className="flex flex-col gap-2">
        <figcaption className="text-sm font-semibold">Les queues vues de près · on suit deux tailles de grains pendant vingt jours</figcaption>
        <TailChart settings={settings} activity={activity} view={tail} onView={changeTail} />
        {observer.cap}
      </figure>
      <details className="rounded-xl border border-line p-3 text-sm">
        <summary className="cursor-pointer font-semibold">Pourquoi y a-t-il deux queues ?</summary>
        <p className="mt-2">Sous les rayons du Soleil, une partie du gaz devient chargée d’électricité : ce sont les ions. Le vent solaire les emporte et forme la queue bleue. À 400 km par seconde, ce vent irait de Paris à Marseille en moins de deux secondes.</p>
        <p className="mt-2">Les grains de poussière avancent déjà avec Halley quand ils se détachent. Le Soleil les attire et sa lumière les pousse un peu. Sans vent solaire, le gaz s’échappe toujours et la lumière éclaire encore les grains.</p>
      </details>
      <details className="rounded-xl border border-line p-3 text-sm">
        <summary className="cursor-pointer font-semibold">Qu’est-ce qui attire les poussières ?</summary>
        <p className="my-2">Appuie sur « Au plus près du Soleil », puis sur « Lumière et vent habituels » et sur « Zoomer sur les poussières ». Suis les points orange autour du noyau. Mets ensuite le curseur « Gravité » à zéro, puis remets-le à 1.</p>
        <p className="my-2">Le Soleil attire les grains et sa lumière les repousse. Tes réglages changent seulement le chemin des grains. Halley garde toujours son vrai trajet.</p>
        <div className="grid gap-3 sm:grid-cols-2">{control('gravity')}{control('solarMass')}</div>
      </details>
      <dl className="grid grid-cols-2 gap-2 rounded-xl border border-line p-3 text-sm">
        {[
          ['Distance Soleil–Halley (1 UA : distance Terre–Soleil)', `${fmt(distance / AU_METERS, 3)} UA`],
          ['Lumière reçue sur un mètre carré face au Soleil', `${fmt(flux, 0)} ${Math.round(flux) > 1 ? 'watts' : 'watt'}`],
        ].map(([label, value]) => <div key={label}><dt className="text-ink-soft">{label}</dt><dd className="font-semibold text-ink">{value}</dd></div>)}
      </dl>
      <details className="rounded-xl border border-line p-3 text-sm">
        <summary className="cursor-pointer font-semibold">Le trajet de Halley et le gaz libéré</summary>
        <div className="mt-3 grid items-start gap-3 sm:grid-cols-2">
          <figure className="flex flex-col gap-1.5">
            <figcaption className="text-sm font-semibold">Le chemin de Halley en 1985 et 1986</figcaption>
            <OrbitChart day={settings.days} position={posM} light={settings.light} />
            <p className="text-sm">Suis le point bleu sur le chemin de Halley. Le cercle doré marque son passage au plus près du Soleil, appelé périhélie. Le petit trait « 1 UA » mesure la distance de la Terre au Soleil : environ 150 millions de kilomètres.</p>
          </figure>
          <figure className="flex flex-col gap-1.5">
            <figcaption className="text-sm font-semibold">Quand la glace libère-t-elle le plus de gaz ?</figcaption>
            <ActivityChart settings={settings} activity={activity} />
            <p className="text-sm">Lis le dessin de gauche à droite. Le trait vertical marque le passage au plus près. Suis le point bleu. Plus il monte, plus la glace libère de gaz. La valeur 1 correspond au gaz libéré au plus près du Soleil, avec la lumière habituelle.</p>
          </figure>
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-2">
          {[
            ['Température calculée de la comète', settings.light === 0 ? 'Le Soleil ne chauffe plus' : `${fmt(temperature - 273.15, 0)} °C`],
            ['Gaz libéré, comparé au passage au plus près', activity > 0 && activity / referenceActivity < .01 ? 'Moins de 0,01 fois' : `${fmt(activity / referenceActivity, 2)} fois`],
          ].map(([label, value]) => <div key={label}><dt className="text-ink-soft">{label}</dt><dd className="font-semibold text-ink">{value}</dd></div>)}
        </dl>
      </details>
      {control('grainUm')}
      <div className="flex flex-wrap gap-2">
        {GRAIN_SIZES.map((size) => (
          <SolarPreset key={size} pressed={settings.grainUm === size} onClick={() => set({ grainUm: size })}>{fmt(size, 2)} µm</SolarPreset>
        ))}
        <span className="self-center text-sm text-ink-soft">Un cheveu mesure environ 70 micromètres (µm) de large. La lumière repousse plus facilement les grains les plus fins. Compare la trace des ronds orange à celle des losanges clairs.</span>
      </div>
      <details className="rounded-xl border border-line px-3 py-2 text-sm">
        <summary className="cursor-pointer font-semibold">D’où viennent ces résultats ?</summary>
        <div className="mt-3 flex flex-col gap-3">
          <p>Pour la taille de grain choisie, la lumière habituelle pousse {fmt(radiationBeta(settings.grainUm), 3)} fois aussi fort que le Soleil n’attire.</p>
          <p>Le trajet de Halley vient d’Horizons, un service de la NASA qui calcule la place des astres (calcul {HALLEY_DATA.version}). À chaque réglage, on recalcule le chemin des grains depuis leur départ. La gravité et la masse du Soleil agissent seulement sur les grains. Sur le dessin rapproché, le noyau est beaucoup plus gros qu’en vrai.</p>
          <p>La température est calculée comme si elle était la même partout sur la comète, avec une surface très sombre. La quantité de gaz libéré est une estimation pour de la glace d’eau. Notre calcul oublie deux choses : le temps que la glace met à chauffer, et l’énergie qu’elle utilise pour devenir du gaz. La vraie comète peut donc libérer beaucoup de gaz après son passage au plus près. Une comète peut aussi en libérer très loin du Soleil. La sonde Rosetta l’a mesuré à plus de 3 UA, autour de la comète 67P.</p>
          <p>Les grains partent du côté éclairé par le Soleil, à 400 km du centre de la comète. Leur vitesse de départ est de 120 à 200 mètres par seconde. Leur direction est tirée au sort une fois pour toutes (tirage n° {DUST_SEED}). On les imagine aussi denses que l’eau, et on calcule leur chemin par étapes de deux heures au plus. Le trait bleu montre la distance que le vent parcourt en six heures : plus le vent est rapide, plus le trait est long. Une vraie queue peut onduler. Sa direction dépend du vent et du champ magnétique autour d’elle.</p>
          <p>{COMET_MODEL_VERSION} · <a className="underline" href={HALLEY_DATA.source}>JPL Horizons</a> · <a className="underline" href="https://pmc.ncbi.nlm.nih.gov/articles/PMC7375265/">Rosetta / ROSINA</a> · <a className="underline" href="https://ntrs.nasa.gov/citations/19730003119">Pression et poussières</a> · <a className="underline" href="https://science.nasa.gov/learn/basics-of-space-flight/chapter1-3/">Vent et comètes NASA</a></p>
        </div>
      </details>
      <button type="button" className={`${BUTTON_CLASS} self-start`} onClick={() => { timeline.interrupt(); reset(); resetTail(); }}>Rétablir les réglages</button>
    </section>
  );
}
