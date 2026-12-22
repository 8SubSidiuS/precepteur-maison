'use client';

import { ObservationPhoto } from '../ObservationPhoto';
import { useEffect, useMemo, useRef, useState } from 'react';
import { COMET_INITIAL } from '@/engines/cosmos/labs/comet';
import { useToolDraft, useToolDraftStore } from '@/ui/outils/useToolDraft';
import { SkyPlayback } from '../SkyPlayback';
import { landmarks } from '../observationLandmarks';
import { useObservationFilm } from '../useObservationFilm';
import { useSceneObservation } from '../useSceneObservation';
import { ZoomIn } from 'lucide-react';
import { CometChallenge } from './CometChallenge';
import { CometLens, CometNucleus } from './CometLens';
import { CometOrbit } from './CometPassage';
import { cometFrame, encounter, passageGrainUm } from './cometFrame';
import { CometsLab } from './CometsLab';
import { solarDraftKey, type SolarLabProps } from './solarControls';

const tripDate = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const labKey = solarDraftKey('cometes', false, false);
interface Visit { after: boolean; tried: boolean; more: boolean; day?: number; resumeLab?: boolean }
const firstVisit: Visit = { after: false, tried: false, more: false };
function isVisit(raw: unknown): raw is Visit {
  if (!raw || typeof raw !== 'object') return false;
  const v = raw as Partial<Visit>;
  return typeof v.after === 'boolean' && typeof v.tried === 'boolean' && typeof v.more === 'boolean'
    && (v.day === undefined || Number.isInteger(v.day) && v.day >= -40 && v.day <= 40)
    && (v.resumeLab === undefined || typeof v.resumeLab === 'boolean');
}

function Passage({ visit, save }: { visit: Visit; save: (next: (v: Visit) => Visit) => void }) {
  // The older two-picture experiment took place at perihelion, including its wind-off view.
  const savedDay = visit.day ?? (visit.tried || visit.after ? 0 : -40);
  const timeline = useObservationFilm(savedDay, encounter, day => save(v => ({ ...v, day, tried: true, resumeLab: false })), true, 16);
  const day = timeline.value, wind = !visit.after;
  const frame = useMemo(() => cometFrame(day), [day]);
  const [detail, setDetail] = useState<'tails' | 'rock' | 'jets'>('tails');
  const nucleus = detail !== 'tails';
  const observer = useSceneObservation([day, wind, detail].join(), nucleus ? landmarks.cometJets : landmarks.comet);
  const resume = visit.resumeLab && day === savedDay && !timeline.film.playing;
  const drawings = useRef<HTMLDivElement>(null);
  function focusDrawing() {
    const box = drawings.current?.getBoundingClientRect();
    const header = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    if (box && box.height && (box.top < header - 1 || box.bottom > window.innerHeight)) {
      drawings.current?.scrollIntoView({block:'start', behavior:'instant'});
    }
  }
  function change(nextDay: number, after: boolean, scroll = true) {
    timeline.interrupt();
    save(v => ({ ...v, tried: true, day: nextDay, after, resumeLab: false }));
    if (scroll) focusDrawing();
  }
  const date = tripDate.format(Date.UTC(1986, 1, 9 + day));
  const time = day === 0 ? 'Au plus près' : Math.abs(day) + (Math.abs(day) === 1 ? ' jour ' : ' jours ') + (day < 0 ? 'avant' : 'après');
  const explain = detail === 'rock' ? 'Le cœur de la comète s’appelle le noyau. Sous sa surface sombre, il contient de la glace et de la poussière.'
    : detail === 'jets' ? 'Quand le Soleil la chauffe, une partie de la glace se transforme directement en gaz. Le gaz emporte des grains de poussière. Repère les deux jets clairs.'
    : !wind ? 'Sans vent solaire, la longue queue bleue disparaît : c’est ce vent qui entraînait son gaz chargé d’électricité, les ions. Le Soleil brille encore. Les grains dorés et le nuage autour du noyau restent visibles.'
    : day < 0 ? 'Halley s’approche du Soleil. Repère ses deux queues : la bleue est faite de gaz, la dorée de poussières.'
    : day === 0 ? 'Halley est au plus près du Soleil. La queue bleue, faite de gaz, part à l’opposé du Soleil. Les grains dorés suivent un chemin courbe.'
    : 'Halley s’éloigne. Sa queue bleue pointe toujours à l’opposé du Soleil. Elle peut même passer en partie devant Halley !';
  return <section className="sky-manipulation halley-story" aria-label="Première expérience" {...observer.controls}>
    <div className="observation-intro">
      <ObservationPhoto subject="cometes"/>
      <h2>Pourquoi les comètes ont-elles des queues ?</h2>
      <p>Le Soleil envoie sans cesse des particules dans l’espace : c’est le vent solaire. Appuie sur « Sans vent ». Quelle queue de la comète de Halley disparaît ?</p>
      <CometChallenge onOpen={timeline.film.pause}/>
    </div>
    <div ref={drawings} className="halley-workbench">
      <div className="halley-view">
        <h3>{time}{day !== 0 && ' le passage'}<small>{day === 0 ? '9 février 1986' : date}</small></h3>
        <CometOrbit frame={frame} wind={wind}/>
        <div className="halley-journey">
          <input type="range" min={encounter[0]} max={encounter[2]} step="1" value={day}
            aria-label="Parcourir le passage de Halley" aria-valuetext={time + ' · ' + date}
            onChange={event => change(event.currentTarget.valueAsNumber, !wind, false)}/>
          <div className="halley-buttons" role="group" aria-label="Étapes du passage de Halley">
            {['À l’approche', 'Au plus près du Soleil', 'Sur le chemin du retour'].map((label,i) =>
              <button type="button" key={label} aria-label={label} aria-pressed={day === encounter[i]}
                onClick={() => change(encounter[i], !wind)}>{['Approche','Au plus près','Retour'][i]}</button>)}
          </div>
        </div>
      </div>
      <div className="halley-view">
        <div className="halley-zoom" role="group" aria-label="À la loupe">
          <ZoomIn size={23} aria-hidden="true"/>
          <button type="button" aria-pressed={!nucleus} onClick={() => setDetail('tails')}>Les queues</button>
          <button type="button" aria-pressed={nucleus} onClick={() => {
            timeline.film.pause();
            if (!nucleus) setDetail('rock');
          }}>Le noyau</button>
        </div>
        <figure>
          {nucleus ? <CometNucleus jets={detail === 'jets'}/> : <CometLens frame={frame} wind={wind}/>}
          <figcaption>{nucleus ? 'Un noyau de comète vu de près' : 'Dans la loupe, le Soleil reste en haut à gauche.'}</figcaption>
        </figure>
        {nucleus ? <div className="halley-buttons" role="group" aria-label="Explorer le noyau">
          <button type="button" aria-pressed={detail === 'rock'} onClick={() => setDetail('rock')}>La surface</button>
          <button type="button" aria-pressed={detail === 'jets'} onClick={() => setDetail('jets')}>Les jets</button>
        </div> : <div className="halley-buttons" role="group" aria-label="Comparer les deux vues">
          <button type="button" aria-label="Remettre le vent solaire" aria-pressed={wind} disabled={wind} onClick={() => change(day, false)}>Avec vent</button>
          <button type="button" aria-label="Couper le vent solaire" aria-pressed={!wind} disabled={!wind} onClick={() => change(day, true)}>Sans vent</button>
        </div>}
      </div>
    </div>
    <p role="status" aria-live={timeline.film.playing ? 'off' : 'polite'}>{explain}</p>
    <SkyPlayback film={{ ...timeline.film, toggle: () => {
      if (!timeline.film.playing) { setDetail('tails'); focusDrawing(); }
      timeline.film.toggle();
    } }} reading={day < 0 ? 'À l’approche' : day === 0 ? 'Au plus près' : 'Au retour'}/>
    {observer.cap}
    <details><summary>Pourquoi le gaz et les grains se séparent-ils ?</summary>
      <p>Le gaz et les poussières qui s’échappent du noyau forment un nuage, la chevelure. Les rayons ultraviolets du Soleil transforment une partie du gaz en particules chargées d’électricité, les ions. Un flot de particules venu du Soleil, le vent solaire, les entraîne avec son champ magnétique.</p>
      <p>Les grains, eux, avancent déjà avec Halley au moment où ils s’échappent. Le Soleil les attire et sa lumière les pousse un peu. Des grains de tailles différentes suivent alors des chemins différents. Loin du Soleil, certaines comètes ont des queues trop faibles pour qu’on les voie.</p>
    </details>
    <details><summary>Comment lire ce dessin ?</summary>
      <p>Sur la carte, les pointillés gris suivent une partie du vrai voyage de Halley en 1986. La flèche blanche indique son mouvement. La loupe tourne avec la comète pour garder la direction du Soleil en haut à gauche. Le gros plan du noyau est une illustration qui montre comment les jets se forment. Le noyau, le Soleil et les queues sont agrandis. Le bleu aide à repérer les ions et le doré les poussières. Dans le ciel, le vent solaire change et la queue de gaz peut onduler. Chaque essai rejoue le passage entier avec le vent choisi.</p>
    </details>
    <button type="button" onClick={() => {
      timeline.interrupt();
      if (!resume) {
        const store = useToolDraftStore.getState();
        store.setDraft(labKey, { ...COMET_INITIAL, days: day, windKmS: wind ? 400 : 0, grainUm: passageGrainUm });
        store.clearDraft(labKey+'/poussieres');
      }
      save(v => ({ ...v, more: true, tried: true, day, resumeLab: true }));
    }}>{resume ? 'Reprendre mon essai' : 'Essayer les autres réglages'}</button>
  </section>;
}

function FreeComets() {
  const [visit, save] = useToolDraft('cosmos/decouverte/cometes', firstVisit, isVisit);
  const entry = useRef<HTMLDivElement>(null);
  const previous = useRef(visit.more);
  useEffect(() => {
    if (previous.current !== visit.more) entry.current?.focus();
    previous.current = visit.more;
  }, [visit.more]);
  return <div ref={entry} tabIndex={-1} className="space-y-3">{visit.more ? <>
    <button type="button" className="tap font-semibold text-accent underline" onClick={() => save(v => ({ ...v, more: false, resumeLab: true }))}>Revenir à la première expérience</button>
    <CometsLab/></> : <Passage visit={visit} save={save}/>}</div>;
}

export function CometsExperience(props: SolarLabProps) {
  return props.guided ? <CometsLab {...props}/> : <FreeComets/>;
}
