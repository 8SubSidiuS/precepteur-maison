'use client';

import { landmarks } from '../observationLandmarks';
import { horizonLight } from '@/ui/mascotte/light';
import { useSceneObservation } from '../useSceneObservation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Globe2, Pause, Play, RotateCcw } from 'lucide-react';
import { ballDrop, TRACE_PERIOD_S, type DropFlight } from '@/engines/cosmos/physics/ballDrop';
import { createBallCourt, type CourtLight } from '@/engines/cosmos/renderer/ballCourt';
import { FilmLandmarks, PreviousStep, ReadingPace } from '../SkyPlayback';
import { useDropClock } from './useDropClock';
import { GravityChallenge } from './GravityChallenge';
import { useCourtPainting } from './useCourtPainting';
import { moonOrbitQuestion } from '../modelTopics';

const number = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2, minimumFractionDigits: 2 });
const heights = [0.5, 1, 1.5, 2];
export function DropCourt({ flight, light, seconds, showForces = false, ignoreAir = false }: {
  flight: DropFlight; light: CourtLight; seconds: number; showForces?: boolean; ignoreAir?: boolean;
}) {
  const { painting, figure, arm } = useCourtPainting(flight.world === 'moon', flight.heightM);
  const surface = useRef<HTMLCanvasElement>(null);
  const draw = useRef<((t: number) => void) | undefined>(undefined);
  const courtSeconds = Math.min(seconds, flight.impactS);
  const instant = useRef(courtSeconds);
  instant.current = courtSeconds;
  useEffect(() => {
    const canvas = surface.current;
    if (!canvas || typeof CanvasRenderingContext2D === 'undefined') return;
    function resize() {
      if (!canvas || !canvas.clientWidth || !canvas.clientHeight) return;
      draw.current = createBallCourt(
        canvas,
        canvas.clientWidth,
        canvas.clientHeight,
        Math.min(window.devicePixelRatio || 1, 2),
        flight,
        light, painting, figure, arm, showForces,
      );
      draw.current?.(instant.current);
    }
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    return () => {
      ro.disconnect();
      draw.current = undefined;
    };
  }, [flight, light, painting, figure, arm, showForces]);
  useEffect(() => {
    draw.current?.(courtSeconds);
  }, [courtSeconds]);
  const moon = flight.world === 'moon',
    contact = seconds >= flight.impactS;
  const { clearanceM, speedMps } = flight.at(seconds);
  const clearance = clearanceM > 0 && clearanceM < 0.01 ? 'moins de 1 cm' : number.format(clearanceM) + ' m';
  return (
    <figure className="drop-court">
      <figcaption>
        <strong>{moon ? 'Lune' : 'Terre'}</strong>
        <span>{moon ? 'Sans air' : light.site.nameFr}{!moon && ignoreAir ? ' · Effet de l’air coupé' : ''}</span>
      </figcaption>
      <canvas
        ref={surface}
        role="img"
        aria-label={(moon ? 'Sur la Lune, ' : 'Sur Terre, ') + (contact
          ? 'le ballon a atteint le sol. Premier contact à ' + number.format(flight.impactS) + ' s.'
          : seconds === 0 ? 'le ballon est dans la main, à ' + clearance + ' du sol.'
          : 'le ballon tombe. Il reste ' + clearance + ' sous le ballon.')}
      />
      <div className="drop-measures">
        <span>
          Au-dessus du sol
          <b data-cap-detail="">{clearance}</b>
        </span>
        <span>
          {contact ? 'Premier contact' : 'Vitesse de chute'}
          <b>{contact ? number.format(flight.impactS) + ' s' : number.format(speedMps) + ' m/s'}</b>
        </span>
      </div>
    </figure>
  );
}

interface Props {
  active: boolean;
  light: CourtLight;
  nextHref: string;
  onOrbit: () => void;
  onReturn: () => void;
}
export function BallDropLab({ active, light, nextHref, onOrbit, onReturn }: Props) {
  const [height, setHeight] = useState(1.5);
  const [compare, setCompare] = useState(false);
  const [ignoreAir, setIgnoreAir] = useState(false);
  const releaseButton = useRef<HTMLButtonElement>(null);
  const courts = useRef<HTMLDivElement>(null);
  const earthWithAir = useMemo(() => ballDrop('earth', light.site, height), [light.site, height]);
  const earthInVacuum = useMemo(() => ballDrop('earth', light.site, height, 'vacuum'), [light.site, height]);
  const earth = ignoreAir ? earthInVacuum : earthWithAir;
  const moon = useMemo(() => ballDrop('moon', light.site, height), [light.site, height]);
  const { seconds, playing, setPlaying, reading, calm, slowdown, finished, held, end, stops, sliderEnd, seek, toggle, resetDrop }
    = useDropClock(earth, moon, compare, active);
  function release() {
    const terrain = courts.current?.getBoundingClientRect();
    if (!playing && (held || finished) && terrain && (terrain.top < 0 || terrain.bottom > window.innerHeight))
      releaseButton.current?.scrollIntoView?.({ block: 'start', behavior: 'instant' });
    toggle();
  }
  let observation: string;
  if (held) {
    observation = compare
      ? 'Les ballons sont identiques et partent de la même hauteur. Si tu les lâches ensemble, lequel touchera le sol en premier ?'
      : 'Regarde les deux flèches près du ballon. Ta main le soutient vers le haut ↑. La Terre l’attire déjà vers le bas ↓. Quelle flèche restera quand tu ouvriras la main ?';
  } else if (finished && compare) {
    observation = 'Le ballon a aussi fini par toucher le sol sur la Lune. La Lune l’attire moins fort que la Terre. En partant de la même hauteur, il met donc plus de temps à tomber.';
  } else if (finished) {
    observation = 'Le ballon touche le sol. La Terre l’a attiré pendant toute sa chute. Depuis la main, les points sont de plus en plus espacés. Entre deux points, le même temps s’est écoulé. Le ballon allait donc de plus en plus vite.';
  } else if (compare && seconds === earth.impactS) {
    observation = 'Le ballon touche le sol sur Terre. Au même instant, celui de la Lune est encore à ' + number.format(moon.at(seconds).clearanceM) + ' m du sol. Continue pour le voir arriver.';
  } else if (compare && seconds > earth.impactS) {
    observation = 'L’image sur Terre est figée au premier contact. Suis le trait sur la règle de la Lune pendant que son ballon continue de descendre.';
  } else {
    observation = compare
      ? 'Les deux mains se sont ouvertes ensemble. Regarde les traits sur les deux règles. Quel ballon est déjà descendu le plus bas ?'
      : 'La main s’est retirée. La flèche vers le bas reste là. La Terre continue d’attirer le ballon vers son centre. Cette attraction s’appelle la gravité.';
  }
  const observer = useSceneObservation([seconds, height, compare, ignoreAir].join(), compare ? landmarks.ballPair : landmarks.ball, horizonLight(light.altitude));
  if (!active) return null;
  const Icon = playing ? Pause : finished ? RotateCcw : Play;
  return (
    <div {...observer.controls} className="drop-lab">
      <div className="drop-start">
        <button type="button" ref={releaseButton} className="drop-release" data-cap-play={playing ? undefined : ''} onClick={release}>
          <Icon size={17} aria-hidden="true" />
          {playing ? 'Pause' : finished ? 'Relâcher le ballon' : held ? 'Lâcher le ballon' : calm ? 'Avancer d’un pas' : 'Reprendre'}
        </button>
        <GravityChallenge site={light.site} height={height} ignoreAir={ignoreAir} onOpen={() => setPlaying(false)} />
        <span className="drop-clock">Temps depuis le lâcher <output aria-live="off">{number.format(seconds)} s</output></span>
        <label className="drop-timeline">
          <span>{calm ? 'Parcourir la chute pas à pas' : 'Parcourir la chute, montrée ' + slowdown + ' fois plus lentement'}</span>
          <input
            type="range"
            min="0"
            max={sliderEnd}
            step={0.001}
            value={finished ? sliderEnd : Number(seconds.toFixed(3))}
            aria-label="Instant de la chute"
            aria-valuetext={number.format(seconds) + ' secondes'}
            onChange={(e) => {
              setPlaying(false);
              seek(Math.min(end, e.target.valueAsNumber));
            }}
          />
        </label>
      </div>
      <div ref={courts} className={'drop-courts' + (compare ? ' drop-pair' : '')}>
        <DropCourt flight={earth} seconds={seconds} light={light} showForces={!compare} ignoreAir={ignoreAir} />
        {compare && <DropCourt flight={moon} seconds={seconds} light={light} />}
      </div>
      <p className="drop-observation" aria-live="polite">{observation}</p>
      <div className="drop-options">
        <label>
          Hauteur du lâcher{' '}
          <select value={height} onChange={e => {
            resetDrop();
            setHeight(Number(e.target.value));
          }}>
            {heights.map(h => <option key={h} value={h}>{h === 0.5 ? '50 cm' : h === 1.5 ? '1 m 50 cm' : h + ' m'}</option>)}
          </select>
        </label>
        <label>
          <input type="checkbox" checked={compare} onChange={e => {
            resetDrop();
            setCompare(e.target.checked);
          }} />
          Comparer avec la Lune
        </label>
        <button type="button" className="sky-scene-action" onClick={() => {
          setPlaying(false);
          setCompare(true);
          seek(earth.impactS);
          releaseButton.current?.focus({ preventScroll: true });
          releaseButton.current?.scrollIntoView?.({ block: 'start', behavior: 'instant' });
        }}>{compare ? 'Revoir le premier contact' : 'Voir les deux ballons au premier contact'}</button>
      </div>
      <div className="drop-transport">
        <ReadingPace {...reading} />
        {(calm || (!playing && !held)) && <PreviousStep current={seconds} stops={stops} onSeek={seek} />}
        <button
          type="button"
          className="drop-reset"
          disabled={held && !playing}
          onClick={resetDrop}
        >
          <RotateCcw size={17} aria-hidden="true" /> Remettre le ballon en main
        </button>
        <FilmLandmarks current={seconds} stops={stops} />
      </div>
      <p>Le trait jaune relie le bas du ballon à la règle. Les petits points marquent la hauteur de ce même bord, comme si on prenait {1 / TRACE_PERIOD_S} photos par seconde. « 5 m/s » veut dire 5 mètres en une seconde : c’est un enfant qui court vite.</p>
      {observer.cap}
      <details className="drop-air">
        <summary>Est-ce l’air qui fait tomber mon ballon ?</summary>
        <p>Garde le même ballon et la même hauteur. Essaie une chute sur Terre avec l’air, puis sans son effet. Le ballon tombe-t-il encore ?</p>
        <label>
          <input type="checkbox" checked={ignoreAir} onChange={e => {
            resetDrop();
            setIgnoreAir(e.target.checked);
          }} />
          Ignorer l’effet de l’air sur le ballon terrestre
        </label>
        <p>Même sans air, la Terre attire le ballon. De {height.toLocaleString('fr-FR')} m, il arrive seulement {Math.round((earthWithAir.impactS - earthInVacuum.impactS) * 1000)} millièmes de seconde plus tard avec l’air. C’est trop peu pour le voir à l’œil nu.</p>
      </details>
      <div className="drop-next">
        <button type="button" onClick={onReturn}>
          <Globe2 size={17} /> Revenir à ma vue de la Terre
        </button>
        <a
          href={nextHref}
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            e.preventDefault();
            onOrbit();
          }}
        >
          {moonOrbitQuestion} <ArrowUpRight size={16} />
        </a>
      </div>
      <details>
        <summary>Pourquoi le même ballon tombe-t-il plus lentement sur la Lune ?</summary>
        <p>
          La Lune attire le ballon environ six fois moins fort que la Terre. Pour comparer seulement la gravité, coche « Ignorer l’effet de l’air sur le ballon terrestre ». Les deux ballons partent alors sans vitesse, sur deux terrains sans air.
        </p>
        <p>
          Une flèche montre vers où la Terre attire le ballon. L’autre montre vers où ta main le soutient. Le calcul utilise un ballon de basket de 620 g. Sans air, le ballon va de plus en plus vite. Chaque seconde, il gagne {number.format(earth.gravity)} mètres par seconde sur le terrain choisi, et {number.format(moon.gravity)} mètre par seconde sur la Lune. Sur Terre, l’air immobile soutient très légèrement le ballon et le freine pendant sa chute. Sur la Lune, l’air est si rare qu’on calcule la chute comme s’il n’y en avait pas.
        </p>
        <p>
          Chaque vue s’arrête au premier contact, avant un éventuel rebond. Le ciel terrestre suit la ville et l’heure choisies. Un projecteur éclaire le terrain quand il fait sombre. Sur le décor lunaire, le Soleil est placé à 30° au-dessus de l’horizon.
        </p>
      </details>
    </div>
  );
}
