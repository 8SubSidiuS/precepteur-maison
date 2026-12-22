'use client';

import { ObservationPhoto } from './ObservationPhoto';
import { useId, useMemo, useState } from 'react';
import type { ObserverSite, SolarEclipseContactTable, WorldSnapshot } from '@/engines/cosmos/types';
import { OBSERVER_SITE_LEON, OBSERVER_SITE_PARIS } from '@/engines/cosmos/physics/constants';
import { CityPicker } from './CityPicker';
import { formatDiscPercentFr } from './formatTime';
import { landmarks } from './observationLandmarks';
import { useSceneObservation } from './useSceneObservation';
import { SkyPlayback } from './SkyPlayback';
import { passageStops, solarPassage } from './solarPassage';
import { useEclipsePlayback } from './useEclipsePlayback';
import { SolarLightPaths, SolarPassageSky } from './SolarPassageViews';
import { SolarSafety } from './SolarSafety';

export function SolarEclipseQuestion({ snapshot, contacts, onSite, onDate, suspended }: {
  snapshot: WorldSnapshot; contacts: SolarEclipseContactTable | null; onSite: (site: ObserverSite) => void;
  onDate: (iso: string, save: boolean) => void; suspended: boolean;
}) {
  const id = useId(), [outline, setOutline] = useState(false);
  const { meta, solarEclipse: sun } = snapshot;
  const site = meta.site;
  const now = Date.parse(meta.instantUtcIso);
  const passage = useMemo(() => solarPassage(contacts, snapshot.validWindow), [contacts, snapshot.validWindow]);
  const { clock, skyFigure, film, pause, ticks, seek, revealSky } = useEclipsePlayback(passage, passageStops, now,
    contacts?.c1 ? Date.parse(contacts.c1.utcIso) : passage?.start ?? now, site, suspended, onDate);
  function compareFrom(place: ObserverSite) {
    onSite(place);
    revealSky();
  }
  const observer = useSceneObservation([now, site.id, outline].join(), landmarks.solarEclipse, sun?.kind === 'total' ? 'espace' : 'soleil');
  if (!sun) return null;
  const below = sun.horizonVisibility === 'below';
  const crossing = sun.horizonVisibility === 'crossing';
  const other = site.id === 'leon' ? OBSERVER_SITE_PARIS : OBSERVER_SITE_LEON;
  const afterMax = !!passage && now > passage.maximum;
  const totalSeconds = Math.round(contacts?.totalityDurationSec ?? 0);
  const atMax = !!passage && Math.abs(now - passage.maximum) < 1000;
  const percent = formatDiscPercentFr(sun.obscuration);
  const stage = below ? 'Le Soleil est sous ton horizon.' : crossing ? 'L’horizon coupe le Soleil.'
    : sun.kind === 'total' ? 'Tout le disque brillant a disparu !'
    : sun.kind === 'annular' ? 'Un anneau de Soleil entoure la Lune.'
    : sun.kind === 'partial' ? atMax ? 'Quelle partie du Soleil brille encore ?' : afterMax ? 'La lumière revient.' : 'Une morsure apparaît.'
    : passage ? afterMax ? 'Le Soleil est de nouveau entier.' : 'Repère le bord du Soleil.' : 'Le Soleil est dégagé.';
  const clue = below ? 'La Terre te cache le Soleil. Le dessin des rayons montre quand même où se trouve la Lune.'
    : crossing ? 'La Terre cache le bas du Soleil. Le trait horizontal marque la limite dans ce ciel agrandi.'
    : sun.kind === 'total' ? 'La Lune passe juste devant lui. La lueur qui dépasse est la couronne, la couche extérieure de l’atmosphère du Soleil.'
    : sun.kind === 'annular' ? 'La Lune passe devant le Soleil et paraît un peu trop petite pour le couvrir en entier.'
    : sun.kind === 'partial' ? (atMax ? 'Même au moment où la Lune cache le plus de Soleil ici, une partie brille encore.' : afterMax ? 'Suis le bord arrondi de la Lune qui s’éloigne. La partie brillante du Soleil grandit.' : 'Suis le bord sombre et arrondi. C’est le bord de la Lune qui avance devant le Soleil.')
    : passage && afterMax ? 'La Lune a dépassé le Soleil dans ton ciel.' : 'La Lune se trouve à côté du Soleil dans ton ciel.';
  return <section className="sky-manipulation" aria-labelledby={id} {...observer.controls}>
    <div className="observation-intro">
      <ObservationPhoto subject="eclipse-solaire-2026-08-12" />
      <h1 className="font-serif text-2xl font-semibold leading-tight md:text-3xl" id={id}>Qui cache le Soleil pendant une éclipse ?</h1>
      <p>{passage ? 'Le 12 août 2026, il y a une éclipse de Soleil. Avance le temps. Que se passe-t-il au bord du Soleil ?'
        : contacts ? 'Le 12 août 2026, la Lune passe devant le Soleil pour une partie de la Terre. Depuis cette ville, leurs disques ne se recouvrent pas pendant la période étudiée.'
        : 'Les heures de l’éclipse n’ont pas pu être calculées pour cette ville. Choisis une autre ville.'}</p>
    </div>
    <SolarSafety scene="eclipse" />
    <div className="grid items-start gap-x-5 gap-y-3 md:grid-cols-2">
      <div className="grid gap-2">
        <figure ref={skyFigure} tabIndex={-1} aria-labelledby={id+'-sky'} className="grid gap-2">
          <h2 id={id+'-sky'}>Dans le ciel de {site.nameFr}</h2>
          <SolarPassageSky sun={sun} altitude={snapshot.sunTopocentric?.altitudeDeg ?? 90} outline={outline} city={site.nameFr}/>
          <span className="text-sm text-slate-200"><time dateTime={meta.instantUtcIso}>{clock.format(now)}</time> · heure locale<br/>
            <output aria-live="off">{below || crossing ? 'Part du disque entier cachée par la Lune' : 'Soleil caché'} · {percent}</output></span>
          {passage && <SkyPlayback film={film}/>}
          <figcaption><strong>{stage}</strong> {clue}</figcaption>
        </figure>
        {passage && ticks && <>
          <label>Avancer ou reculer dans le passage
            <input type="range" aria-label="Parcourir le passage de l’éclipse" min={0} max={ticks.lastTick} step={1}
              value={ticks.currentTick} aria-valuetext={clock.format(now)}
              onChange={e => seek(ticks.instantAt(e.currentTarget.valueAsNumber))}/>
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => { seek(passage.start); revealSky(); }}>{contacts?.c1 && passage.start < Date.parse(contacts.c1.utcIso) ? 'Avant le passage' : 'Début de la période'}</button>
            <button type="button" onClick={() => { seek(passage.maximum); revealSky(); }}>Voir le maximum</button>
            <button type="button" onClick={() => { seek(passage.end); revealSky(); }}>{contacts?.c4 && passage.end > Date.parse(contacts.c4.utcIso) ? 'Après le passage' : 'Fin de la période'}</button>
            <button type="button" disabled={below} aria-pressed={outline} onClick={() => { setOutline(!outline); revealSky(); }}>Tracer le contour de la Lune</button>
          </div>
          {outline && !below && <small>Le pointillé t’aide à suivre la Lune, même là où son bord se perd dans le ciel.</small>}
          {sun.kind === 'total' && !below && totalSeconds > 0 &&
            <small>Durée réelle à {site.nameFr} · {Math.floor(totalSeconds / 60) > 0 && Math.floor(totalSeconds / 60) + ' min '}{totalSeconds % 60} s. L’animation ralentit ici.</small>}
        </>}
      </div>
      <div className="grid gap-3">
        <figure className="grid gap-2">
          <h2>D’où vient la lumière ?</h2>
          <SolarLightPaths sun={sun}/>
          <figcaption>Les traits dorés partent du Soleil vers le point blanc, ta ville sur Terre. {below ? 'Ici, le schéma montre seulement l’alignement. En réalité, le sol te cache le Soleil.' : sun.kind === 'total' ? 'Tous ces rayons rencontrent la Lune. Aucun n’arrive directement du disque brillant jusqu’à ta ville.'
            : sun.kind === 'none' ? 'Les rayons passent à côté de la Lune.' : 'La Lune arrête certains rayons. D’autres passent à côté de son bord.'}
            <small className="block mt-1">Cette vue de côté tourne avec la Lune pour suivre les rayons. Les tailles et les distances sont ajustées.</small>
          </figcaption>
        </figure>
        <div className="border-t border-slate-600 pt-3">
          <h2>Et depuis une autre ville ?</h2>
          <p className="my-2">Change de ville au même instant. La Lune cache-t-elle autant de Soleil ?</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => compareFrom(other)}>Comparer depuis {other.nameFr}</button>
            <CityPicker label="Choisir ma ville" site={site} onOpen={pause} onSelect={compareFrom}/>
          </div>
          <details><summary className="cursor-pointer py-2">Pourquoi ne voit-on pas la même chose dans toutes les villes ?</summary>
            <p>Cache une lampe avec ton pouce. Un ami à côté de toi peut encore la voir ! La Lune est beaucoup plus petite que le Soleil et beaucoup plus proche de nous. Son ombre se déplace sur la Terre. Le disque disparaît dans une bande étroite. De chaque côté, une partie brille encore.</p>
          </details>
          {passage && <small>« Voir le maximum » te conduit au moment où la Lune cache le plus de Soleil dans la ville choisie.</small>}
        </div>
      </div>
    </div>
    {passage && !below && observer.cap}
    <details><summary className="cursor-pointer py-2">Pourquoi ne voit-on pas ça chaque mois ?</summary>
      <p>À la nouvelle lune, la Lune passe du côté du Soleil. Son chemin autour de la Terre est un peu penché. Vue d’ici, elle passe le plus souvent au-dessus ou au-dessous du Soleil. Quand elle passe juste devant, son ombre traverse une partie de la Terre.</p>
    </details>
    <details><summary className="cursor-pointer py-2">Que mesure le pourcentage ?</summary>
      <p>Imagine que tu partages le disque du Soleil en cent petits morceaux de même taille. À 50 %, la Lune en cache la moitié. Le calcul porte sur tout le disque, même au coucher. Le dessin suppose un sol tout plat, sans montagnes. Il ne tient pas compte de l’air, qui dévie un peu la lumière.</p>
    </details>
    <details><summary className="cursor-pointer py-2">Observer dehors en protégeant ses yeux</summary>
      <p>Avec un adulte, tourne le dos au Soleil. Fais passer sa lumière par un petit trou dans un carton et regarde la tache de lumière sur une feuille devant toi. Pour regarder le Soleil directement, il faut des lunettes spéciales pour éclipses. Les lunettes de soleil ne protègent pas tes yeux. Ne regarde jamais le Soleil dans des jumelles ou une lunette astronomique, même avec ces lunettes spéciales.</p>
    </details>
  </section>;
}
