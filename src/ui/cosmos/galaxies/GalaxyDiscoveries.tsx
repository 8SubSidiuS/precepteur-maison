'use client';

import { useEffect, useRef } from 'react';
import { M31_FUSION, M31_MODEL, M31_PASSAGE } from '@/engines/cosmos/galaxies/m31';
import { filmEnd, SkyPlayback, useSkyPlayback } from '../SkyPlayback';
import { firstDiscoveries } from '../firstDiscoveries';
import { displayTime } from './GalaxyCentre';
import { EncounterViews } from './EncounterViews';
import { firstPass, frameAtTime, fusion, returnTime, secondPass, stops, timeAtFrame } from './encounterTime';

const lesson = firstDiscoveries.m31;
function reading(time: number) {
  if (time === 0) return lesson.readings[0];
  if (time < firstPass) return 'Les deux écarts diminuent. Observe le point doré et le losange bleu dans le premier essai.';
  if (time === firstPass) return 'Dans l’essai 1, les spirales se superposent. Cherche les deux repères. Les centres sont encore séparés !';
  if (time < returnTime) return 'Dans l’essai 1, les galaxies s’éloignent à nouveau. Dans l’essai 2, elles se rapprochent encore.';
  if (time < fusion) return 'Dans l’essai 1, les deux galaxies reviennent l’une vers l’autre. Elles continuent de s’attirer après leur passage.';
  if (time < secondPass) return 'Dans l’essai 1, les deux centres se rejoignent. Le dessin les remplace par un seul centre. C’est la fusion.';
  if (time === secondPass) return 'Dans l’essai 2, les galaxies sont au plus près pour la première fois. Les deux centres vont-ils se rejoindre ?';
  if (time < M31_MODEL.endGyr) return 'Dans l’essai 2, les deux centres s’éloignent. L’écart grandit.';
  return lesson.readings[1];
}

export function AndromedaFilm({ initialFrame, onRest, openLab, resumeLab }: {
  initialFrame: number; onRest: (frame: number) => void; openLab?: (time: number, frame: number) => void; resumeLab?: (frame: number) => void;
}) {
  const film = useSkyPlayback(undefined, stops[1], true, stops, 19, initialFrame, undefined, 104);
  const { frame, playing } = film;
  const time = timeAtFrame(frame);
  const views = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!playing && frame !== initialFrame) onRest(frame);
    else if (playing && initialFrame === filmEnd && frame < filmEnd) onRest(0);
  }, [frame, initialFrame, onRest, playing]);
  function showViews() {
    const box = views.current?.getBoundingClientRect();
    const header = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    if (box && box.height && (box.top < header - 1 || box.bottom > window.innerHeight)) {
      views.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
    }
  }
  function jump(frame: number) {
    film.seek(frame);
    showViews();
  }
  return <div className="sky-manipulation andromeda-film">
    {openLab && <div className="encounter-toolbar">
      <strong>Deux simulations</strong>
    </div>}
    <div ref={views} className="encounter-workbench">
      <EncounterViews time={time}/>
      <input type="range" min={0} max={M31_MODEL.endGyr} step={M31_MODEL.timeStepGyr} value={time}
        aria-label="Explorer les deux futurs" aria-valuetext={displayTime(time)}
        onChange={event => film.seek(frameAtTime(event.currentTarget.valueAsNumber))}
        onKeyDown={event => {
          if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)) return;
          event.preventDefault();
          const forward = event.key === 'ArrowRight' || event.key === 'ArrowUp';
          const delta = event.shiftKey ? 1 : 50;
          const next = (Math.round(time * 1000) + (forward ? delta : -delta)) / 1000;
          film.seek(frameAtTime(Math.max(0, Math.min(M31_MODEL.endGyr, next))));
        }}/>
      <div role="group" aria-label="Comparer les deux vues" className="encounter-stops">
        <button type="button" aria-label={lesson.actions[0]} aria-pressed={frame === 0} disabled={frame === 0} onClick={() => jump(0)}>Départ</button>
        <button type="button" aria-pressed={time === firstPass} onClick={() => jump(stops[1])}>Passage</button>
        <button type="button" aria-pressed={time === fusion} onClick={() => jump(stops[3])}>Fusion</button>
        <button type="button" aria-label={lesson.actions[1]} aria-pressed={frame === filmEnd} disabled={frame === filmEnd} onClick={() => jump(filmEnd)}>Fin</button>
      </div>
    </div>
    <p className="first-look-reading" role="status" aria-live={playing ? 'off' : 'polite'}>{reading(time)}</p>
    <SkyPlayback film={{ ...film, seek: jump, toggle: () => {
      if (!playing) showViews();
      film.toggle();
    } }}/>
    {openLab && <>
      <details><summary>Comment lire les deux voyages ?</summary>
        <p>Les deux essais montrent le même instant à la même échelle. La longueur du trait entre les centres représente la distance qui les sépare dans l’espace. Les galaxies sont agrandies. Pour suivre leurs chemins, ouvre les autres réglages.</p>
        <p>Le film ralentit près des rencontres. Quand les centres sont à moins de 65 000 années-lumière environ, le calcul les réunit en un seul. Dans la réalité, une fusion prend du temps.</p>
      </details>
      <details><summary>Qu’est-ce qu’une année-lumière ?</summary>
        <p>C’est la distance que parcourt la lumière en un an. Aujourd’hui, la lumière met environ deux millions et demi d’années pour aller d’Andromède à notre galaxie.</p>
      </details>
      <details><summary>Pourquoi deux fins sont-elles possibles ?</summary>
        <p>Les astronomes voient Andromède se rapprocher grâce à sa lumière. Pour savoir de combien elle glisse de côté, ils comparent sa position dans le ciel à des années d’intervalle. Ce petit déplacement est difficile à mesurer.</p>
        <p>Dans le premier essai, Andromède part de côté à environ {Math.round(M31_FUSION.transverseKms)} km/s. Dans le second, à environ {Math.round(M31_PASSAGE.transverseKms)} km/s. Les masses et les mouvements de leurs voisines varient aussi. Ces deux exemples ne suffisent pas pour calculer les chances d’une fusion.</p>
      </details>
      <details><summary>Et les étoiles, vont-elles se cogner ?</summary>
        <p>Il y a énormément d’espace entre les étoiles. Quand deux galaxies se traversent, leurs étoiles ont très peu de chances de se toucher. Leur attraction peut changer le chemin des étoiles.</p>
      </details>
      <div className="first-look-actions">
        <button type="button" onClick={() => { film.pause(); openLab(time, frame); }}>Essayer les autres réglages</button>
        {resumeLab && <button type="button" onClick={() => { film.pause(); resumeLab(frame); }}>Reprendre mon essai</button>}
      </div>
    </>}
  </div>;
}

export function AndromedaDiscovery({ after, frame, onFilmFrame, comparison }: { after: boolean; comparison?: boolean; frame?: number; onFilmFrame?: (frame: number) => void }) {
  return onFilmFrame
    ? <AndromedaFilm initialFrame={frame ?? (after ? filmEnd : 0)} onRest={onFilmFrame} />
    : <EncounterViews compact={comparison} time={after ? M31_MODEL.endGyr : 0} />;
}
