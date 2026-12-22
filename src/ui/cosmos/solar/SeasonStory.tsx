'use client';

import { ObservationPhoto } from '../ObservationPhoto';
import { LocalDatePending } from '../LocalDatePending';
import { useEffect, useRef } from 'react';
import { EARTH_OBLIQUITY_DEG, EARTH_SEASON_EVENTS_2026, interpolateSolar2026, solarDeclinationDeg } from '@/engines/cosmos/physics/seasons';
import { useToolDraft } from '@/ui/outils/useToolDraft';
import { SkyPlayback } from '../SkyPlayback';
import { useObservationFilm } from '../useObservationFilm';
import { landmarks } from '../observationLandmarks';
import { useSceneObservation } from '../useSceneObservation';
import { ShadowChallenge } from './ShadowChallenge';
import { SeasonViews } from './SeasonViews';
import { SeasonsLab, carrySeasonToLab, inSeasonYear, seasonDates, useSeasonLocalDay } from './SeasonsLab';
import { type SolarLabProps } from './solarControls';

const legacyStops = [0, 60, 120] as const;
const [march, june, september, december] = EARTH_SEASON_EVENTS_2026;
const months = [june, september, december];
const seasonShortcuts = [
  [march.utcMs, 'Voir l’équinoxe de mars', 'Mars'], [june.utcMs, 'Revenir en juin', 'Juin'],
  [september.utcMs, 'Voir l’équinoxe de septembre', 'Septembre'], [december.utcMs, 'Passer en décembre', 'Décembre'],
] as const;
const dateFr = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

function legacyTourDate(frame: number) {
  const leg = frame <= legacyStops[1] ? 0 : 1;
  const start = months[leg].utcMs;
  const fraction = (frame - legacyStops[leg]) / (legacyStops[leg + 1] - legacyStops[leg]);
  return start + fraction * (months[leg + 1].utcMs - start);
}

interface Visit {
  after: boolean; tried: boolean; more: boolean; frame?: number; upright?: boolean; beam?: boolean;
  utcMs?: number | null;
  lastLabTour?: { frame?: number; utcMs?: number | null; upright: boolean };
}
const firstVisit: Visit = { after: false, tried: false, more: false };
const validFrame = (frame: unknown): frame is number => typeof frame === 'number' && Number.isFinite(frame) && frame >= 0 && frame <= 120;
const validDate = (date: unknown) => date === undefined || date === null || inSeasonYear(date);
function isVisit(value: unknown): value is Visit {
  if (!value || typeof value !== 'object') return false;
  const visit = value as Partial<Visit>;
  return typeof visit.after === 'boolean' && typeof visit.tried === 'boolean' && typeof visit.more === 'boolean'
    && (visit.frame === undefined || validFrame(visit.frame))
    && validDate(visit.utcMs)
    && (visit.beam === undefined || typeof visit.beam === 'boolean')
    && (visit.upright === undefined || typeof visit.upright === 'boolean')
    && (visit.lastLabTour === undefined || !!visit.lastLabTour
      && (visit.lastLabTour.utcMs !== undefined || validFrame(visit.lastLabTour.frame))
      && (visit.lastLabTour.frame === undefined || validFrame(visit.lastLabTour.frame))
      && validDate(visit.lastLabTour.utcMs)
      && typeof visit.lastLabTour.upright === 'boolean');
}

function visitDate(visit: Visit) {
  if (visit.utcMs !== undefined) return visit.utcMs;
  if (visit.frame !== undefined) return legacyTourDate(visit.frame);
  if (visit.after) return december.utcMs;
  return visit.tried ? june.utcMs : null;
}

function SeasonFilm({ visit, save, today }: {
  visit: Visit; save: (update: (current: Visit) => Visit) => void; today: ReturnType<typeof useSeasonLocalDay>;
}) {
  const chosen = visitDate(visit);
  const settledDate = chosen ?? today.day?.utcMs ?? june.utcMs;
  const timeline = useObservationFilm(settledDate, seasonDates, utcMs => save(current => ({ ...current, utcMs, tried: true })));
  const { film, value: utcMs } = timeline;
  const { playing } = film;
  const upright = visit.upright ?? false;
  const lastTour = visit.lastLabTour;
  const lastDate = lastTour?.utcMs !== undefined
    ? lastTour.utcMs
    : lastTour?.frame !== undefined ? legacyTourDate(lastTour.frame) : null;
  const shownDate = utcMs === settledDate ? chosen : utcMs;
  const resumeLab = lastTour && lastDate === shownDate && lastTour.upright === upright;
  const beam = visit.beam ?? false;
  const observer = useSceneObservation([utcMs, upright, beam].join(), beam ? landmarks.seasonRays : landmarks.seasonShadows);
  const drawings = useRef<HTMLDivElement>(null);
  function showDrawings() {
    const stage = drawings.current;
    const pair = stage?.querySelector('.first-look-pair');
    const stops = stage?.querySelector('.season-stops');
    if (!stage || !pair || !stops) return;
    const header = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    const top = pair.getBoundingClientRect().top;
    const bottom = stops.getBoundingClientRect().bottom;
    if (!bottom || (top >= header - 1 && bottom <= window.innerHeight)) return;
    // Keep the date too when the screen can fit it above the gardens.
    const allFit = bottom - stage.getBoundingClientRect().top <= window.innerHeight - header - 8;
    (allFit ? stage : pair).scrollIntoView({ block: 'start', behavior: 'instant' });
  }
  function jump(next: number | null) {
    timeline.interrupt();
    save(current => ({ ...current, utcMs: next, tried: true }));
    showDrawings();
  }
  const sun = interpolateSolar2026(utcMs);
  const declination = solarDeclinationDeg(sun.apparentLongitudeDeg, EARTH_OBLIQUITY_DEG, sun.apparentLatitudeDeg);
  const longer = declination > 0 ? 'nord' : 'sud';
  const daylight = upright
    ? 'Avec la Terre redressée, les deux jardins ont douze heures de jour. Le Soleil monte à la même hauteur à midi, même en changeant de mois.'
    : Math.abs(declination) < 0.01
      ? 'Les deux jardins ont environ douze heures de jour. À midi, le Soleil monte à la même hauteur dans les deux.'
      : 'Au ' + longer + ', le jour dure plus longtemps et le Soleil monte plus haut à midi. ' + (beam
        ? 'La même lumière éclaire une plus petite surface. Chaque mètre carré reçoit plus d’énergie.'
        : 'Dans ce jardin, le bâton fait une ombre plus courte.');
  if (chosen === null && !today.day) return <LocalDatePending />;
  const localDay = shownDate === null ? today.day : null;
  return <section aria-label="Première expérience" className="sky-manipulation season-story" {...observer.controls}>
    <div className="observation-intro">
      <ObservationPhoto subject="saisons" />
      <h2 className="font-serif text-2xl font-semibold">Pourquoi est-ce l’été ici et l’hiver ailleurs ?</h2>
      <p>Un jardin est au nord de l’équateur, l’autre au sud, à la même distance. Appuie sur « Juin » : lequel a le jour le plus long ? Devine ce qui changera en décembre, puis vérifie.</p>
    </div>
    <div ref={drawings} className="season-stage">
      <div className="season-tools">
        <h3><time dateTime={localDay?.date ?? new Date(utcMs).toISOString().slice(0,10)}>{localDay?.label ?? dateFr.format(utcMs)}</time></h3>
        <div role="group" aria-label="Observer à midi">
          {['Ombres', 'Rayons'].map((name, i) => <button type="button" key={name}
            aria-pressed={beam === !!i} onClick={() => save(current => ({ ...current, beam: !!i }))}>{name}</button>)}
        </div>
        <ShadowChallenge onOpen={film.pause}/>
      </div>
      {localDay?.note && <p className="text-sm">{localDay.note}</p>}
      <SeasonViews utcMs={utcMs} upright={upright} moving={playing} beam={beam}/>
      <p className="season-key">{beam
        ? 'Deux faisceaux de lumière de même largeur arrivent au sol. Le trait blanc montre la largeur de sol éclairée. Compare les deux jardins.'
        : 'À midi, le rayon jaune passe par le haut du bâton de 1 m et le bout de son ombre.'} La bande dorée indique la durée du jour.</p>
      <div className="season-stops" role="group" aria-label="Choisir un moment du voyage">
        <button type="button" aria-pressed={shownDate === null} onClick={() => jump(null)}>Aujourd’hui</button>
        {seasonShortcuts.map(([date, label, month]) =>
          <button key={label} type="button" aria-label={label} title={label} aria-pressed={utcMs === date} onClick={() => jump(date)}>
            {month}
          </button>)}
      </div>
    </div>
    <p role="status" aria-live={playing ? 'off' : 'polite'}>
      {!upright && utcMs === june.utcMs && 'C’est le début de l’été au nord. '}
      {!upright && utcMs === december.utcMs && 'C’est le début de l’été au sud. '}{daylight}
    </p>
    <div className="season-moves">
      <SkyPlayback film={{ ...film, toggle: () => { if (!film.playing) showDrawings(); film.toggle(); } }}/>
      <button type="button" aria-pressed={upright} onClick={() => {
        timeline.interrupt();
        save(current => ({ ...current, utcMs: shownDate, upright: !upright }));
        showDrawings();
      }}>{upright ? 'Remettre la Terre penchée' : 'Redresser la Terre'}</button>
    </div>
    {observer.cap}
    <details><summary className="cursor-pointer py-2">Pourquoi fait-il plus chaud en été ?</summary>
      <p>La Terre fait un tour sur elle-même en environ un jour et un tour du Soleil en un an. Son axe penché garde presque la même direction dans l’espace. Dans le jardin où commence l’été, le Soleil monte plus haut à midi. Ses rayons arrivent plus directement et les journées sont plus longues. Le sol reçoit ainsi plus d’énergie au fil des jours.</p>
      <p>Les nuages, le vent et l’océan influencent aussi la température. Près de l’équateur, la durée du jour change très peu au cours de l’année.</p></details>
    <details><summary className="cursor-pointer py-2">La Terre est-elle plus près du Soleil en été ?</summary>
      <p>La Terre entière passe au plus près du Soleil début janvier. C’est alors l’hiver au nord et l’été au sud. Dans « Essayer les autres réglages », tu peux garder la même distance toute l’année : les saisons continuent.</p>
      <p>Sur le dessin, l’orbite presque ronde est vue de biais. La Terre et le Soleil sont agrandis. Les positions sont calculées pour l’année 2026. Les deux jardins sont imaginaires : l’un est à 45° au nord de l’équateur, l’autre à 45° au sud. On les montre chaque jour au moment où le Soleil est le plus haut. On les regarde de côté, avec le Soleil à gauche. Le sol est plat et le décor ne change pas, pour bien comparer les ombres.</p></details>
    <button type="button" onClick={() => {
      timeline.interrupt();
      if (!resumeLab) carrySeasonToLab(shownDate, upright);
      save(current => ({ ...current, more: true, utcMs: shownDate, tried: true }));
    }}>{resumeLab ? 'Reprendre mon essai' : 'Essayer les autres réglages'}</button>
  </section>;
}

function FreeSeasons() {
  const [visit, save] = useToolDraft('cosmos/decouverte/saisons', firstVisit, isVisit);
  const today = useSeasonLocalDay();
  const entry = useRef<HTMLDivElement>(null);
  const previousMode = useRef(visit.more);
  useEffect(() => {
    if (previousMode.current !== visit.more) entry.current?.focus();
    previousMode.current = visit.more;
  }, [visit.more]);
  return <div ref={entry} tabIndex={-1} className="scroll-mt-16">{visit.more ? <div className="grid gap-3"><button type="button" className="tap justify-self-start font-semibold text-accent underline"
    onClick={() => save(current => ({
      ...current, more: false,
      lastLabTour: { utcMs: visitDate(current), upright: current.upright ?? false },
    }))}>Revenir à la première expérience</button><SeasonsLab today={today}/></div>
    : <SeasonFilm visit={visit} save={save} today={today}/>}</div>;
}

export function SeasonsExperience(props: SolarLabProps) {
  return props.guided || props.exercise ? <SeasonsLab {...props}/> : <FreeSeasons/>;
}
