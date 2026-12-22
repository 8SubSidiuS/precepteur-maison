'use client';

import { ObservationPhoto } from './ObservationPhoto';
import { MoonLight, PaintedBody, SpaceWash } from './SkyPainting';
import { lunarScenes } from './freeDestinations';
import { skyQuestions } from './questionCatalogue';
import { ObservationMark } from './ObservationMark';
import { landmarks } from './observationLandmarks';
import { useSceneObservation } from './useSceneObservation';
import { EarthDiscMarker } from './EarthDisc';
import { lunarDiagramEarthView } from '@/engines/cosmos/renderer/earthView';
import { craterSunlight } from '@/engines/cosmos/physics/lunarLandmark';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { LunarCalendarPhaseKey, WorldSnapshot } from '@/engines/cosmos/types';
import type { PrincipalPhaseShortcut } from './GuidedLabPanel';
import { buildIlluminatedDiscPath, litDirectionToSvgRotationDeg, lunarGeocentricDistanceRatio, MoonPhaseGlyph } from './LunarDiagram2D';
import { lunarStops, lunationFilm } from './lunationFilm';
import { SkyPlayback, useSkyPlayback } from './SkyPlayback';
import { LunarSurface2D } from './LunarSurface2D';
import { getTimeSliderTicks } from './timeSlider';
import { firstOrdinalFr, formatAccessibleDateTimeFr, formatDiscPercentFr } from './formatTime';
import { useByAge } from '@/ui/age';

const glyphFractions: Record<string, number> = { 'new-moon': 0, 'first-quarter': 0.5, 'full-moon': 1, 'last-quarter': 0.5 };

const phaseClues: Record<LunarCalendarPhaseKey, string> = {
  'new-moon': 'Sur le schéma, la Lune passe du côté du Soleil. Sa moitié éclairée nous tourne le dos. D’ici, on voit surtout la moitié où il fait nuit.',
  'waxing-crescent': 'Regarde le mince bord clair. La Lune avance autour de la Terre. Chaque soir, on voit un peu plus de son côté éclairé. Le croissant s’épaissit.',
  'first-quarter': 'Au premier quartier, la Lune a fait un quart du chemin entre deux nouvelles lunes. La moitié de son disque brille alors.',
  'waxing-gibbous': 'Plus de la moitié du disque brille, bombée comme un ballon presque plein (phase « gibbeuse »). Le petit bord sombre rétrécit jusqu’à la pleine lune.',
  'full-moon': 'Sur le schéma, le Soleil et la Lune sont de part et d’autre de la Terre. Le côté éclairé nous fait face : tout le disque brille.',
  'waning-gibbous': 'Après la pleine lune, la nuit regagne un bord de la Lune. Plus de la moitié brille encore : c’est la phase gibbeuse décroissante.',
  'last-quarter': 'Au dernier quartier, la Lune a fait les trois quarts du chemin entre deux nouvelles lunes. La moitié du disque brille à nouveau. Cette fois, la partie claire rétrécit.',
  'waning-crescent': 'Il reste un mince croissant de lumière. Le Soleil éclaire toujours un côté de la boule, mais presque tout ce côté est tourné à l’opposé de nous.',
};

function OrbitFromSide({ latitude, angle, distanceRatio }: { latitude: number; angle: number; distanceRatio: number }) {
  const beta = latitude * Math.PI / 180;
  const x = 134 - 82 * distanceRatio * Math.cos(beta) * Math.cos(angle);
  const y = 47 - 4 * 82 * distanceRatio * Math.sin(beta);
  const side = Math.abs(latitude) < 0.05 ? 'tout près du plan' : latitude > 0 ? 'au-dessus du plan' : 'au-dessous du plan';
  return <details className="mt-3 border-t border-slate-600 pt-2">
    <summary className="tap min-h-11 flex cursor-pointer items-center py-2 font-semibold">Pourquoi n’y a-t-il pas une éclipse à chaque tour ?</summary>
    <div className="grid items-center gap-3 sm:grid-cols-[minmax(11rem,16rem)_1fr]">
      <svg viewBox="0 0 242 96" role="img" aria-label={`Orbite vue de côté. La Lune passe ${side} de l’orbite terrestre.`}>
        <SpaceWash width={242} height={96} />
        <line x1="8" x2="234" y1="47" y2="47" stroke="#eaca8e" strokeDasharray="4 3" />
        <PaintedBody body="sun" x={6} y={47} r={13} />
        <PaintedBody body="earth" x={134} y={47} r={7} />
        <line x1={x} x2={x} y1="47" y2={y} stroke="#afc5dd" data-testid="moon-side-projection" />
        <PaintedBody body="moon" x={x} y={y} r={4.5} />
        <g fill="#f2f0e9" fontSize="12" fontWeight="600" paintOrder="stroke" stroke="#091322" strokeWidth="3">
          <text x="2" y="76">Soleil</text>
          <text x="134" y="72" textAnchor="middle">Terre</text>
          <text x={x > 186 ? x - 8 : x + 8} textAnchor={x > 186 ? 'end' : 'start'} y={y < 47 ? Math.max(14, y - 5) : Math.min(90, y + 12)}>Lune</text>
        </g>
      </svg>
      <div><p>Imagine que tu regardes le trajet de la Lune de côté. Il est un peu penché. À la pleine lune, elle passe souvent au-dessus ou au-dessous de l’ombre de la Terre. Quand elle traverse cette ombre, tu vois une éclipse de Lune.</p>
        <p className="mt-1 text-sm text-slate-300">À la nouvelle lune aussi, elle passe souvent trop haut ou trop bas pour cacher le Soleil. Le trait doré marque le plan du trajet de la Terre autour du Soleil. La pente réelle est d’environ 5°. Les hauteurs sont agrandies quatre fois.</p></div>
    </div>
  </details>;
}

export function LunationDiscovery({ snapshot, phases, morningDate, cycleEnd, onDate, onFilmDate, archived = false, live = false }: {
  snapshot: WorldSnapshot; archived?: boolean; /** L’instant suit l’horloge : l’enfant n’a encore rien lancé. */ live?: boolean; morningDate: () => string | null; phases: readonly PrincipalPhaseShortcut[]; cycleEnd?: string; onDate: (date: string) => void; onFilmDate: (date: string, final: boolean) => void;
}) {
  const { lunar, meta, validWindow } = snapshot;
  const uid = useId();
  const byAge = useByAge();
  const localTime = useMemo(() => new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: meta.site.timeZone,
  }), [meta.site.timeZone]);
  const [reference, setReference] = useState<{ date: number; siteId: string; label: string; lunar: typeof snapshot.lunar } | null>(null);
  const [departure, setDeparture] = useState<number | null>(null);
  const [crater, setCrater] = useState(false);
  const [longExposure, setLongExposure] = useState(false);
  const { elevation, morning } = craterSunlight(lunar);
  const fraction = lunar.illuminatedFraction;
  const [morningMissing, setMorningMissing] = useState(false);
  const horizon = lunar.topocentric.discHorizonStatus;
  const localSky = horizon === 'below' ? 'La Lune est sous ton horizon, la ligne où le ciel semble toucher le sol. À cet instant, la Terre te la cache.'
    : horizon === 'crossing' ? 'Ton horizon coupe le disque de la Lune. L’horizon, c’est la ligne où le ciel semble toucher le sol.'
    : 'La Lune est au-dessus de ton horizon, la ligne où le ciel semble toucher le sol.';
  const litPercent = formatDiscPercentFr(fraction);
  const instant = Date.parse(meta.instantUtcIso);
  const cycle = useMemo(() => lunationFilm(phases, cycleEnd), [phases, cycleEnd]);
  const ticks = getTimeSliderTicks(cycle?.start ?? Date.parse(validWindow.startUtcIso),
    cycle?.end ?? Date.parse(validWindow.endUtcIso), 6 * 3600_000, instant);
  const lastFilmInstant = useRef<number | null>(null);
  const previousInstant = useRef<number | null>(null);
  const film = useSkyPlayback(frame => {
    if (!cycle) return;
    const time = cycle.instantAt(frame);
    lastFilmInstant.current = time;
    onFilmDate(new Date(time).toISOString(), lunarStops.some(stop => stop === frame));
  }, cycle && instant < cycle.start ? 0 : lunarStops[1], false, lunarStops, 15);
  const { align, cue } = film;
  useEffect(() => {
    if (previousInstant.current === instant || !cycle) return;
    const firstSnapshot = previousInstant.current === null;
    previousInstant.current = instant;
    // A date chosen on another instrument also becomes this film's playhead.
    if (lastFilmInstant.current === null || Math.abs(lastFilmInstant.current - instant) > 2) {
      const frame = cycle.frameAt(instant);
      if (firstSnapshot || live) align(frame);
      else cue(frame);
    }
  }, [cycle, instant, live, align, cue]);
  const observer = useSceneObservation([instant, meta.site.id, crater, longExposure, reference?.date, reference?.siteId].join(), crater ? landmarks.crater : reference ? landmarks.moonPair : landmarks.moon);
  function selectDate(date: string) {
    lastFilmInstant.current = null;
    if (cycle) cue(cycle.frameAt(Date.parse(date)));
    onDate(date);
  }
  let comparison = reference && reference.date === instant && reference.siteId !== meta.site.id
    ? 'Les deux vues montrent le même instant. La phase est la même dans les deux villes. Chacune a son propre horizon.'
    : 'Avance les jours pour comparer les deux disques.';
  if (reference && reference.date !== instant) {
    const saved = reference.lunar.illuminatedFraction;
    if (Math.abs(saved - 0.5) < 0.06 && Math.abs(fraction - 0.5) < 0.06 && lunar.isWaxing !== reference.lunar.isWaxing) {
      comparison = 'Dans les deux vues, environ la moitié du disque est claire. Le bord lumineux se trouve de l’autre côté.';
    } else if (Math.abs(fraction - saved) < 0.005) {
      comparison = 'La part éclairée est presque la même aux deux dates.';
    } else {
      comparison = fraction > saved ? 'La partie claire est plus grande sur la Lune que tu observes maintenant.'
        : 'La partie claire est plus petite sur la Lune que tu observes maintenant.';
    }
  }
  const angle = lunar.apparentEclipticElongationDeg * Math.PI / 180;
  // Viewed from ecliptic north, with the Sun to the left.
  const distanceRatio = lunarGeocentricDistanceRatio(lunar);
  const projectedRadius = 44 * distanceRatio * Math.cos((lunar.lunarEclipticLatitudeDeg ?? 0) * Math.PI / 180);
  const moonX = 84 - projectedRadius * Math.cos(angle);
  const moonY = 57 + projectedRadius * Math.sin(angle);
  // Les légendes de la Terre et du Soleil restent dans la moitié opposée à la Lune.
  // Le disque en mouvement garde sa position et ses distances projetées.
  const lowerHalf = moonY >= 57;
  const cycleComplete = !!cycle && Math.abs(instant - cycle.end) <= 2;
  const eclipse = snapshot.lunarEclipse?.phase;
  const explanation = eclipse && eclipse !== 'none'
    ? 'Aujourd’hui, il y a une éclipse de Lune. La Terre arrête une partie de la lumière du Soleil. Son ombre passe sur la Lune.'
    : cycleComplete ? 'Te voilà à la nouvelle lune suivante ! Tu retrouves le disque presque tout sombre. Ce cycle recommence environ tous les 29 jours et demi.'
    : phaseClues[lunar.calendarPhaseKey];
  const fullMoon = phases.find(phase => phase.phaseKey === 'full-moon');
  const atFullMoon = !!fullMoon && Math.abs(instant - Date.parse(fullMoon.utcIso)) <= 2;
  function showMorning() {
    film.pause();
    const date = morningDate();
    setMorningMissing(!date);
    if (!date) return;
    if (!crater) setDeparture(instant);
    setLongExposure(false);
    setCrater(true);
    selectDate(date);
  }

  return <section {...observer.controls} className="moon-discovery" aria-labelledby={uid} onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) film.pause(); }}>
    <div className="moon-intro">
      <div className="observation-intro">
        <ObservationPhoto subject="ciel-local" />
        <h1>La Lune et les éclipses</h1>
        <h2 id={uid}>{archived ? lunarScenes['lunation-2026-05'] : skyQuestions['ciel-local'].label}</h2>
        <p>{crater ? 'Regarde les ombres sur les bords du cratère.'
          : archived ? 'Observe la partie claire de la Lune. Comment change-t-elle au fil des jours ?'
          : byAge({
            explorateur: 'Fais glisser le bouton des jours. Les jours passent. Regarde la partie claire de la Lune : elle grandit, puis elle rétrécit. Ensuite, choisis une autre question plus bas.',
            aventurier: 'Ici, tu explores le ciel, de la Lune aux galaxies. Commence par la Lune : fais défiler les jours et regarde sa partie claire changer. Puis choisis une autre question plus bas.',
          })}</p>
        {!archived && !crater && <p data-testid="moon-stays-round">Personne ! La Lune reste ronde. Le Soleil en éclaire toujours une moitié. D’ici, nous voyons cette moitié en entier, en partie ou presque pas.{!(eclipse && eclipse !== 'none') && ' Ce n’est pas l’ombre de la Terre qui la cache.'}</p>}
      </div>
    </div>
    <figure className="moon-eyepiece">
      <svg viewBox="-104 -104 208 208" role="img" aria-label={crater ? 'Gros plan sur le cratère Ptolémée, le nord du ciel en haut' : `Disque lunaire éclairé à ${litPercent}, le nord du ciel en haut`}>
        {crater ? <rect x="-100" y="-100" width="200" height="200" fill="#060a10"/> : <>
          <circle r="100" fill="#101623" stroke="#526074" strokeWidth=".45" />
          <path d={buildIlluminatedDiscPath(fraction, 100)} transform={`rotate(${litDirectionToSvgRotationDeg(lunar.litDirectionCelestial)})`} fill="#dedbd2" />
          <MoonLight d={buildIlluminatedDiscPath(fraction, 100)} rotation={litDirectionToSvgRotationDeg(lunar.litDirectionCelestial)} r={100} />
        </>}
        <LunarSurface2D lunar={lunar} direction={lunar.litDirectionCelestial} radius={100} resolution={film.playing ? 272 : 440} moving={film.playing}
          close={crater} longExposure={crater && elevation<0 && longExposure} />
        {!crater && <g transform={`rotate(${litDirectionToSvgRotationDeg(lunar.litDirectionCelestial)})`}>
          <ObservationMark x={(1 - 2 * fraction) * 100} y={0} radius={7} />
        </g>}
        {crater && <g aria-hidden="true" stroke="#faf0d3" strokeWidth=".8" fill="none" opacity=".85">
          <path d="M-27 -14v-7h7m40 0h7v7m0 28v7h-7m-40 0h-7v-7"/>
        </g>}
      </svg>
      <figcaption>{crater ? 'Le cratère Ptolémée' : 'Depuis la Terre'}</figcaption>
    </figure>
      <figure className="moon-orbit-key">
        <svg viewBox="0 -18 158 151" role="img" aria-label={`Orbite vue du dessus. Depuis la nouvelle lune, la Lune a tourné de ${Math.round(lunar.apparentEclipticElongationDeg)} degrés sur 360.`}>
          <g transform="translate(0 -18)"><SpaceWash width={158} height={151} /></g>
          <PaintedBody body="sun" x={0} y={49} r={16} />
          <path d="M7 34h22m-5-4 5 4-5 4M8 49h25m-5-4 5 4-5 4M7 63h22m-5-4 5 4-5 4" fill="none" stroke="#faca75" strokeWidth="1.5" />
          <circle cx="84" cy="57" r="44" fill="none" stroke="#66758c" strokeDasharray="2 3" />
          <line x1="84" y1="57" x2={moonX} y2={moonY} stroke="#7cd7f3" strokeWidth="2" data-testid="moon-plan-projection" />
          <EarthDiscMarker x={84} y={57} radius={10} resolution={64} {...lunarDiagramEarthView(snapshot)} />
          <text x="84" y={lowerHalf ? 41 : 82} textAnchor="middle">Terre</text>
          <circle cx={moonX} cy={moonY} r="6" fill="#48556a" stroke="#e6e9ed" strokeWidth=".7" />
          <g transform={`translate(${moonX} ${moonY})`}><MoonLight d={buildIlluminatedDiscPath(.5, 6)} rotation={180} r={6} /></g>
          <text x={moonX} y={moonY + (lowerHalf ? 21 : -11)} textAnchor="middle">Lune</text>
          <text x="2" y={lowerHalf ? 23 : 88}>Soleil</text>
        </svg>
        <figcaption>Depuis l’espace</figcaption>
      </figure>
    <div className="moon-transport"><SkyPlayback film={film} disabled={!cycle} reading={lunar.calendarPhaseNameFr} /></div>
    <div className="moon-observation" aria-live={film.playing ? 'off' : 'polite'}>
      <h3>{lunar.calendarPhaseNameFr}</h3>
      <p>{crater ? (!Number.isFinite(elevation) ? 'On ne sait pas comment le cratère est éclairé à cet instant. Choisis un autre jour.'
        : elevation < 0 ? 'Il fait nuit sur Ptolémée. Coche « Pose longue » : comme un appareil photo qui reste ouvert plus longtemps, elle montre les faibles lumières. Cherche celle que la Terre renvoie vers la Lune.'
        : elevation < 18 ? (morning ? 'Le Soleil se lève sur Ptolémée. Repère la longue ombre du bord du cratère. Que devient-elle à la pleine lune ?'
          : 'Le Soleil se couche sur Ptolémée. Suis les ombres qui s’allongent avant la nuit.')
        : 'Le Soleil éclaire le cratère de plus haut. Compare les ombres de ses bords avec celles du matin.') : explanation}</p>
      <p className="moon-date">{firstOrdinalFr(localTime.format(instant))} · {meta.site.nameFr} · {litPercent} du disque éclairé</p>
    </div>
    <div className="moon-timeline">
      <label className="moon-days"><span>Faire défiler les jours</span><input className="min-h-11" type="range" min={0} max={ticks.lastTick} value={ticks.currentTick}
        aria-valuetext={formatAccessibleDateTimeFr(meta.instantUtcIso, meta.site.timeZone)} onChange={e => selectDate(new Date(ticks.instantAt(e.currentTarget.valueAsNumber)).toISOString())} /></label>
      <div className="moon-phase-stops" role="group" aria-label="Comparer les quatre phases">
        {phases.map(phase => <button type="button" className="tap min-h-11" key={phase.id}
          aria-pressed={Math.abs(instant - Date.parse(phase.utcIso)) <= 2 || (cycleComplete && phase.phaseKey === 'new-moon')} onClick={() => { setCrater(false); setLongExposure(false); selectDate(phase.utcIso); }}>
          <MoonPhaseGlyph fraction={glyphFractions[phase.phaseKey]} isWaxing={phase.phaseKey !== 'last-quarter'} size={24} />
          {phase.label}
        </button>)}
      </div>
    </div>
    <div className="moon-extras">
      <p>{localSky}</p>
      <details className="moon-legend">
        <summary>Comment lire les deux dessins ?</summary>
        <p><strong>Depuis la Terre.</strong> La Lune reste ronde. Ce qui change, c’est la part de sa face éclairée que tu vois. Le nord du ciel est en haut du dessin. De ta fenêtre, la Lune peut sembler penchée.</p>
        <p><strong>Depuis l’espace.</strong> Les flèches jaunes montrent la lumière du Soleil. Le trait bleu relie la Terre à la Lune. Le cercle en pointillés indique la distance moyenne entre elles.</p>
        <p>Les tailles des astres et la distance au Soleil ne sont pas à l’échelle.</p>
      </details>
      <div className="moon-tools">
        <button type="button" className="lunar-loupe" aria-pressed={crater} onClick={() => {
          if (crater) { film.pause(); setCrater(false); setLongExposure(false); }
          else showMorning();
        }}>{crater ? 'Voir la Lune entière' : 'Voir le lever du Soleil sur le cratère Ptolémée'}</button>
        {crater && fullMoon && <button type="button" className="lunar-loupe" onClick={() => {
          if (atFullMoon) showMorning();
          else { setLongExposure(false); selectDate(fullMoon.utcIso); }
        }}>{atFullMoon ? 'Revoir les ombres du matin' : 'Comparer à la pleine lune'}</button>}
        {crater && departure !== null && <button type="button" className="lunar-loupe" onClick={() => {
          setCrater(false); setLongExposure(false); selectDate(new Date(departure).toISOString());
        }}>Retrouver ma vue de départ</button>}
        {!crater && <button type="button" className="lunar-loupe" onClick={() => {film.pause(); setReference({ date: instant, siteId: meta.site.id, label: firstOrdinalFr(localTime.format(instant)) + ' · ' + meta.site.nameFr, lunar });}}>Garder cette vue pour comparer</button>}
        {reference && !crater && <div className="moon-reference">
          <div className="moon-reference-discs">
            {[{ label: 'Vue gardée', moon: reference.lunar }, { label: 'Vue actuelle', moon: lunar }].map(({ label, moon }) =>
              <figure key={label}>
                <svg viewBox="-50 -50 100 100" aria-label={label + ' · ' + formatDiscPercentFr(moon.illuminatedFraction)} role="img">
                  <circle r="47" fill="#162032" />
                  <MoonLight d={buildIlluminatedDiscPath(moon.illuminatedFraction, 47)} rotation={litDirectionToSvgRotationDeg(moon.litDirectionCelestial)} r={47} />
                  <LunarSurface2D lunar={moon} direction={moon.litDirectionCelestial} radius={47} resolution={100} />
                </svg>
                <figcaption>{label}</figcaption>
              </figure>)}
          </div>
          <p><strong>Vue gardée · {reference.label} · {formatDiscPercentFr(reference.lunar.illuminatedFraction)}</strong><br/>
            {comparison}</p>
          <button type="button" className="lunar-loupe" onClick={() => setReference(null)}>Effacer la vue gardée</button>
        </div>}
        {crater && elevation<0 && <label className="lunar-exposure"><input type="checkbox" checked={longExposure} onChange={e=>setLongExposure(e.target.checked)}/> Pose longue</label>}
      </div>
      {morningMissing && <p role="status">On ne peut pas montrer le lever du Soleil sur ce cratère pendant ce tour de la Lune.</p>}
      {crater && Number.isFinite(elevation) && <p>Ptolémée mesure 154 km d’un bord à l’autre. Le Soleil est à {Math.round(Math.abs(elevation))}° {elevation >= 0 ? 'au-dessus de' : 'sous'} l’horizon du cratère.</p>}
      {observer.cap}
      {lunar.lunarEclipticLatitudeDeg !== undefined && <OrbitFromSide latitude={lunar.lunarEclipticLatitudeDeg} angle={angle} distanceRatio={distanceRatio} />}
    </div>
  </section>;
}
