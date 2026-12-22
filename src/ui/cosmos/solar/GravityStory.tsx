'use client';

import { ObservationPhoto } from '../ObservationPhoto';
import { landmarks } from '../observationLandmarks';
import { useSceneObservation } from '../useSceneObservation';
import { useId, useMemo, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { AU_METERS, DEG_TO_RAD, SECONDS_PER_DAY } from '@/engines/cosmos/physics/constants';
import { norm3 } from '@/engines/cosmos/physics/ephemeris';
import { keplerArc } from '@/engines/cosmos/physics/kepler';
import {
  createOrbitFlight,
  sunlightAtDistance,
  type Launch,
} from '@/engines/cosmos/labs/orbitFlight';
import { EarthDisc } from '../EarthDisc';
import { filmEnd, SkyPlayback, useSkyPlayback } from '../SkyPlayback';
import { formatSolarNumber as fmt } from './solarControls';
import { OrbitMapView } from './OrbitMapView';
import { SolarWindow } from './SolarWindow';

const launches = [
  ['slow', 'Plus lente'],
  ['circular', 'Orbite ronde'],
  ['escape', 'Plus rapide'],
] as const;
const view = { latitude: 17, longitude: 46 };

export function GravityStory() {
  const id = useId();
  const [launch, setLaunch] = useState<Launch>('circular');
  const [cutFrame, setCutFrame] = useState<number | null>(null);
  const [sky, setSky] = useState(false);
  const [accelerated, setAccelerated] = useState(false);
  const film = useSkyPlayback(undefined, 30, accelerated || sky, undefined, 5);
  const flight = useMemo(() => createOrbitFlight(launch), [launch]);
  const cut = cutFrame === null ? null : cutFrame / filmEnd * flight.end;
  const branch = useMemo(() => (cut === null ? null : keplerArc(flight.at(cut), 0)), [flight, cut]);
  const copyEnd = useMemo(() => cut !== null && branch ? branch.at(flight.end - cut).position : undefined, [branch, cut, flight.end]);
  const seconds = (film.frame / filmEnd) * flight.end;
  const state = flight.at(seconds);
  const released = cut !== null && branch && seconds >= cut ? branch : undefined;
  const copy = cut !== null && released ? released.at(seconds - cut) : undefined;
  const distance = norm3(state.position),
    speed = norm3(state.velocity);
  const light = sunlightAtDistance(distance);
  // Same local solar noon for a fair comparison of irradiance. The spin axis
  // is inclined by 23.44 degrees towards +X in this idealised orbit.
  const subsolarLat = Math.asin((-state.position[0] / distance) * Math.sin(23.44 * DEG_TO_RAD)) / DEG_TO_RAD;
  const day = Math.round(seconds / SECONDS_PER_DAY);
  const atClosest = flight.closestTime !== null && Math.abs(seconds - flight.closestTime) < SECONDS_PER_DAY;
  const inward = state.position[0] * state.velocity[0] + state.position[1] * state.velocity[1] < 0;
  let observation = day === 0
    ? 'La flèche turquoise montre par où la planète avance déjà. La flèche en pointillés montre vers où le Soleil la tire.'
    : film.frame === filmEnd ? 'La planète revient au départ après un tour. Sur ce chemin rond, elle garde la même vitesse et change sans cesse de direction.'
    : 'Regarde la flèche turquoise. Sa direction change à mesure que le Soleil attire la planète. Sur ce chemin rond, la vitesse reste la même.';
  if (launch === 'slow')
    observation = atClosest
      ? 'Au plus près du Soleil, la planète va le plus vite. Compare la vitesse indiquée à celle du départ. Dans « Son ciel », le cercle pointillé garde la taille du Soleil au départ.'
      : film.frame === filmEnd ? 'La planète a fini son tour. Elle revient à son point de départ avec sa vitesse de départ.'
      : inward || seconds === 0
        ? 'Elle part moins vite. En se rapprochant du Soleil, elle accélère. Jusqu’où va-t-elle s’approcher avant de repartir ?'
        : 'La planète s’éloigne et ralentit. Son chemin se referme, et elle reviendra près du Soleil.';
  if (launch === 'escape')
    observation =
      'À cette vitesse, la planète peut s’échapper. Le Soleil dévie encore sa route et la ralentit à mesure qu’elle s’éloigne.';
  if (released && cut !== null) {
    observation =
      seconds - cut < SECONDS_PER_DAY
        ? 'La copie part avec la même vitesse et dans la même direction. Son cercle vide entoure la planète. Avance le temps pour les séparer.'
        : 'La copie garde la direction qu’elle avait au moment de la séparation. Suis son cercle vide au bout des pointillés violets. Le disque plein, lui, a tourné vers le Soleil.';
  }
  const beforeCut = cutFrame !== null && film.frame < cutFrame;
  if (beforeCut && cut !== null)
    observation = 'La copie se séparera de la planète au jour ' + Math.round(cut / SECONDS_PER_DAY) + '. Avance jusqu’à ce jour pour la voir partir.';
  const observer = useSceneObservation([film.frame, launch, cutFrame, sky].join(), copy ? landmarks.orbitPair : landmarks.orbit);
  function select(next: Launch) {
    if (launch === next) return;
    film.cancel();
    setCutFrame(null);
    setLaunch(next);
  }
  function compare() {
    if (cut !== null) {
      setCutFrame(null);
      return;
    }
    setCutFrame(film.frame);
    film.seek(film.frame);
  }
  const remainingDays = (flight.end - seconds) / SECONDS_PER_DAY;
  function advanceDays(days: number) {
    film.seek(Math.min(filmEnd, film.frame + days * SECONDS_PER_DAY / flight.end * filmEnd));
  }
  const copyControls = <div className="flex flex-wrap gap-2">
        {beforeCut && <button type="button" onClick={() => film.seek(cutFrame!)}>Retrouver la séparation</button>}
        {cut !== null && !beforeCut && remainingDays > 0 && <>
          {remainingDays > 30 && <button type="button" className="orbit-action" onClick={() => advanceDays(90)}>
            {remainingDays < 90 ? 'Comparer à la fin du trajet' : 'Comparer 90 jours plus tard'}
          </button>}
          <button type="button" className="orbit-action" onClick={() => advanceDays(30)}>
            {remainingDays <= 30 ? 'Comparer à la fin du trajet' : 'Comparer 30 jours plus tard'}
          </button>
        </>}
        <button
          type="button"
          className="orbit-action"
          disabled={cut === null && film.frame === filmEnd}
          onClick={compare}
        >
          {cut === null ? 'Couper l’attraction sur une copie' : beforeCut ? 'Annuler la séparation prévue' : 'Masquer la copie'}
        </button>
      </div>;
  return (
    <section {...observer.controls} className="sky-story orbit-story" aria-labelledby={id}>
      <header>
        <div className="observation-intro">
          <ObservationPhoto subject="orbites" />
          <h2 id={id}>Pourquoi les planètes tournent-elles autour du Soleil&nbsp;?</h2>
          <p>Et si le Soleil cessait d’attirer la planète ? Appuie sur « Couper l’attraction sur une copie ». Une copie de la planète apparaît. Regarde quel chemin elle prend sans le Soleil.</p>
        </div>
      </header>
      <div className="orbit-instruments">
        <figure className="orbit-chart">
          <figcaption>La trajectoire vue du dessus</figcaption>
          <OrbitMapView
            flight={flight}
            seconds={seconds}
            state={state}
            release={released?.at(0)}
            copy={copy}
            copyEnd={copyEnd}
          />
          <div className="orbit-legend">
            <span className="inline-flex items-center gap-1"><ArrowUpRight size={14} aria-hidden="true" />Direction du mouvement</span>
            <span className="inline-flex items-center gap-1"><span className="text-amber-300" aria-hidden="true">⇢</span>Attraction vers le Soleil (pointillés)</span>
          </div>
          {copyControls}
          <p className="orbit-explanation" aria-live={film.playing ? 'off' : 'polite'}>{observation}</p>
        </figure>
        <figure className="orbit-eyepiece">
          <div className="orbit-tabs" role="group" aria-label="Vue rapprochée">
            <button type="button" aria-pressed={!sky} onClick={() => setSky(false)}>
              La planète
            </button>
            <button type="button" aria-pressed={sky} onClick={() => setSky(true)}>
              Son ciel
            </button>
          </div>
          {sky ? (
            <SolarWindow
              angularDiameter={light.angularDiameter}
              position={state.position}
              seconds={seconds}
            />
          ) : (
            <div
              className="orbit-globe"
              role="img"
              aria-label="Sol, nuages et océans éclairés à la distance simulée"
            >
              <EarthDisc
                resolution={384}
                moving={film.playing}
                view={view}
                sun={{ longitude: view.longitude, latitude: subsolarLat, distanceAu: distance / AU_METERS }}
                onAccelerationChange={setAccelerated}
              />
            </div>
          )}
          <figcaption className="max-w-full">
            {sky ? (
              <>
                Soleil vu de la planète · largeur dans le ciel {fmt(light.angularDiameter / DEG_TO_RAD, 2)}°
                <small>Le cercle pointillé marque sa taille au départ.</small>
              </>
            ) : (
              <>
                Toujours la même région, à midi
                <small>{fmt(100 * light.relativeFlux, 0)} % de la lumière du départ</small>
              </>
            )}
          </figcaption>
        </figure>
      </div>
      <div className="orbit-timeline">
        <label>
          <span>Parcourir l’orbite</span>
          <input
            type="range"
            min="0"
            max={filmEnd}
            step={1}
            value={film.frame}
            aria-valuetext={`Jour ${day} sur ${Math.round(flight.end / SECONDS_PER_DAY)}`}
            onChange={(e) => film.seek(e.target.valueAsNumber)}
          />
        </label>
        <p className="sky-story-readout" aria-live={film.playing ? 'off' : 'polite'}>
          Jour {day} · {fmt(speed / 1000, 1)} km/s · {fmt(distance / 1e9, 1)} millions de km du Soleil
        </p>
      </div>
      <SkyPlayback film={film} />
      {copy && <output aria-live={film.playing ? 'off' : 'polite'} className="sky-story-readout">Distance entre la planète et sa copie · {fmt(Math.hypot(...state.position.map((x,i) => x-copy.position[i])) / 1000, 0)} km</output>}
      {observer.cap}
      <h3>Et si elle partait à une autre vitesse ?</h3>
      <p>Chaque essai part à environ 150 millions de km du Soleil, dans la même direction. Change seulement la vitesse de départ. Pour les longs trajets, la carte montre une zone plus grande.</p>
      <div className="orbit-launch" role="group" aria-label="Vitesse de départ">
        {launches.map(([key, label]) => (
          <button type="button" key={key} aria-pressed={launch === key} onClick={() => select(key)}>
            {label}
          </button>
        ))}
      </div>
      <p>{launch === 'slow' ? 'Au départ, elle va un quart moins vite que dans l’essai rond. Son chemin devient ovale.'
        : launch === 'escape' ? 'Au départ, elle va une fois et demie aussi vite que dans l’essai rond. Sa route reste courbée, mais elle s’échappe.'
        : 'À cette distance, il faut environ 30 km par seconde pour un chemin rond. À cette vitesse, on irait de Paris à Marseille en moins de 25 secondes. L’orbite de la vraie Terre est légèrement ovale.'}</p>
      <div className="orbit-actions">
        {flight.closestTime !== null && (
          <button
            type="button"
            className="orbit-action"
            onClick={() => {
              film.seek((flight.closestTime! / flight.end) * filmEnd);
              setSky(true);
            }}
          >
            Voir le passage au plus près
          </button>
        )}
      </div>
      <details>
        <summary>Qui a donné aux planètes leur mouvement de départ&nbsp;?</summary>
        <p>Avant que la Terre existe, du gaz et des poussières tournaient déjà autour du jeune Soleil. En se rassemblant, ils ont formé des planètes qui ont gardé ce mouvement. La Terre tourne aussi sur elle-même comme une toupie. Cela donne le jour et la nuit.</p>
      </details>
      <details>
        <summary>Comment lire cette expérience&nbsp;?</summary>
        <p>
          Entre deux points du trajet, il s’écoule 30 jours. Les distances sont à la même échelle partout sur la carte, mais les astres sont
          agrandis. Les flèches montrent seulement des directions : leur longueur n’indique rien. La planète est imaginaire et porte les paysages de la
          Terre. Au départ, elle est aussi loin du Soleil que la Terre, en moyenne. Dans ce modèle, le Soleil ne bouge pas, et lui seul attire la
          planète. Dans la vue rapprochée, la lumière et le grossissement sont toujours réglés de la même façon : tu peux donc comparer les
          images. Les taches du Soleil sont inventées.
        </p>
      </details>
    </section>
  );
}
