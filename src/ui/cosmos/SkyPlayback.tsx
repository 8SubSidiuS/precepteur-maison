'use client';

import { Pause, Play, RotateCcw, SkipBack, SkipForward } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useCalmMotion } from '@/ui/hooks';
import { useToolDraft } from '@/ui/outils/useToolDraft';

type Pace = 'normal' | 'slow' | 'steps';

const validPace = (v: unknown): v is Pace => v === 'normal' || v === 'slow' || v === 'steps';

export function useReadingPace() {
  const reduced = useCalmMotion();
  const [pace, setPace] = useToolDraft<Pace>('cosmos/lecture/rythme', 'normal', validPace);
  return { pace, setPace, reduced, calm: reduced || pace === 'steps' };
}
export function ReadingPace({ pace, setPace, reduced }: ReturnType<typeof useReadingPace>) {
  if (reduced) return null;
  return <label className="cosmos-reading-pace">Lecture
    <select aria-label="Rythme de lecture" value={pace} onChange={event => setPace(event.target.value as Pace)}>
      <option value="normal">En continu</option><option value="slow">Au ralenti</option>
      <option value="steps">Pas à pas</option>
    </select>
  </label>;
}

/** Presentation time only. The physics and the instants at each stop are independent of pace. */
export const filmEnd = 120;
export const quarterStops = [0, 30, 60, 90, filmEnd] as const;
/** Stop the film at the detail the child was looking at, including nested experiments. */
export function usePauseForObservation(playing: boolean, setPlaying: (active: boolean) => void) {
  useEffect(() => {
    if (!playing) return;
    function pauseIfCovered() {
      if (document.hidden || document.activeElement?.closest('dialog.observation-photo[open]')) setPlaying(false);
    }
    pauseIfCovered();
    document.addEventListener('visibilitychange', pauseIfCovered);
    document.addEventListener('focusin', pauseIfCovered);
    return () => {
      document.removeEventListener('visibilitychange', pauseIfCovered);
      document.removeEventListener('focusin', pauseIfCovered);
    };
  }, [playing, setPlaying]);
}

export function useSkyPlayback(onFrame?: (frame: number) => void, firstManualFrame = 30, smoothMotion = false,
  stops: readonly number[] = quarterStops, holdFrames = 0, initialFrame = 0,
  skipRange?: (frame: number) => { from: number; to: number } | undefined, normalFrameMs = 220) {
  const [frame, setFrame] = useState(initialFrame);
  const [started, setStarted] = useState(initialFrame > 0);
  const [playing, setPlaying] = useState(false);
  usePauseForObservation(playing, setPlaying);
  const cursor = useRef(initialFrame);
  const callback = useRef(onFrame);
  const skip = useRef(skipRange);
  const reading = useReadingPace();
  const { calm, pace } = reading;
  const frameMs = pace === 'slow' ? 2 * normalFrameMs : normalFrameMs;
  useEffect(() => { callback.current = onFrame; }, [onFrame]);
  useEffect(() => { skip.current = skipRange; }, [skipRange]);

  const position = useCallback((value: number) => {
    cursor.current = value;
    setFrame(value);
    setStarted(true);
  }, []);
  const align = useCallback((value: number) => {
    setPlaying(false);
    cursor.current = value;
    setFrame(value);
  }, []);
  const cue = useCallback((value: number) => { setPlaying(false); position(value); }, [position]);

  function seek(value: number) {
    position(value);
    callback.current?.(value);
  }

  useEffect(() => {
    if (!playing) return;
    if (calm || document.hidden) { setPlaying(false); return; }
    let start = performance.now(), initialFrame = cursor.current;
    const holdMs = holdFrames * frameMs;
    if (initialFrame > 0 && initialFrame < filmEnd && stops.includes(initialFrame)) start += holdMs;
    const timer = window.setInterval(() => {
      const now = performance.now();
      if (now < start) return;
      const range = skip.current?.(cursor.current);
      if (range && cursor.current >= range.from && cursor.current < range.to) {
        // The chosen viewpoint is fixed throughout this guided camera move.
        seek(range.to);
        initialFrame = range.to;
        start = now;
        return;
      }
      const next = Math.min(filmEnd, smoothMotion ? initialFrame + (now - start) / frameMs : Math.floor(cursor.current) + 1);
      const landmark = holdMs > 0 ? stops.find(stop => stop > cursor.current && stop <= next && stop < filmEnd) : undefined;
      if (landmark !== undefined) {
        seek(landmark);
        initialFrame = landmark;
        start = now + holdMs;
        return;
      }
      seek(next);
      if (next === filmEnd) setPlaying(false);
    }, smoothMotion ? 40 : frameMs);
    return () => window.clearInterval(timer);
  }, [playing, calm, smoothMotion, frameMs, holdFrames, stops]);

  const pause = useCallback(() => setPlaying(false), []);
  const canStepBack = calm || (!playing && frame > 0);
  const nextStop = stops.find(stop => stop > frame + 1e-7) ?? filmEnd;
  return { frame, playing, started, cue, align, nextStop, stops, canStepBack, ...reading, pause,
    cancel: () => { setPlaying(false); setStarted(false); cursor.current = 0; setFrame(0); },
    seek: (value: number) => { setPlaying(false); seek(value); },
    toggle: () => {
      if (playing) { setPlaying(false); return; }
      if (frame === filmEnd) seek(0);
      else if (!started && frame === 0) seek(calm ? firstManualFrame : 0);
      else if (calm) seek(nextStop);
      else setStarted(true);
      setPlaying(!calm);
    } };
}

function validFrame(raw: unknown): raw is number {
  return typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 && raw <= filmEnd;
}

/** A paused workshop film is part of the observation the child compares in step three. */
export function useWorkshopPlayback(draftKey: string, guided: boolean, onFrame: (frame: number) => void,
  firstManualFrame: number, smooth: boolean, stops?: readonly number[], holdFrames = 0) {
  const [saved, save] = useToolDraft(draftKey + '/film', 0, validFrame);
  const film = useSkyPlayback(onFrame, firstManualFrame, smooth, stops, holdFrames, guided ? saved : 0);
  useEffect(() => {
    if (guided && !film.playing && film.frame !== saved) save(film.frame);
  }, [guided, film.frame, film.playing, saved, save]);
  return film;
}

export function PreviousStep({ current, stops, onSeek }: {
  current: number; stops: readonly number[]; onSeek: (frame: number) => void;
}) {
  const previous = stops.reduce((last, stop) => stop < current - 1e-7 ? stop : last, 0);
  return <button type="button" disabled={current <= 0} onClick={() => onSeek(previous)}>
    <SkipBack size={15} aria-hidden="true" />Étape précédente
  </button>;
}

/** Les marques sont placées aux instants que rejoignent les boutons de lecture. */
export function FilmLandmarks({ current, stops, label }: {
  current: number; stops: readonly number[]; label?: string;
}) {
  if (stops.length < 2) return null;
  const last = stops.length - 1;
  const index = stops.reduce((previous, stop, i) => stop <= current + 1e-7 ? i : previous, 0);
  const description = label ?? (current === stops[0] ? 'Début' : index === last ? 'Fin' : 'Repère');
  const percent = (value: number) => 100 * (value - stops[0]) / (stops[last] - stops[0]);
  return <div className="film-reperes">
    <span>{description} · {index + 1} sur {stops.length}</span>
    <div className="film-piste" aria-hidden="true">
      <i style={{ width: Math.min(100, Math.max(0, percent(current))) + '%' }} />
      {stops.map((stop, i) => <b key={i} style={{ left: percent(stop) + '%' }} data-atteint={i <= index} />)}
    </div>
  </div>;
}

export function SkyPlayback({ film, disabled = false, showPace = true, reading }: { film: ReturnType<typeof useSkyPlayback>; disabled?: boolean; showPace?: boolean; reading?: string }) {
  const replay = film.frame === filmEnd;
  const Icon = film.playing ? Pause : replay ? RotateCcw : Play;
  return <div className="sky-playback">
    <button type="button" data-cap-play={film.playing ? undefined : ''} disabled={disabled} onClick={film.toggle}>
      <Icon size={17} aria-hidden="true" />{film.playing ? 'Pause' : replay ? 'Revoir l’animation' : !film.started
        ? (film.calm ? 'Découvrir par étapes' : 'Lancer l’animation') : film.calm ? 'Étape suivante' : 'Reprendre'}
    </button>
    {showPace && <ReadingPace {...film} />}
    {film.canStepBack && !disabled && <PreviousStep current={film.frame} stops={film.stops} onSeek={film.seek} />}
    {!film.calm && !replay && <button type="button" disabled={disabled}
      onClick={() => film.seek(film.nextStop)}><SkipForward size={15} />Étape suivante</button>}
    {film.started && !replay && film.frame > 0 && <button type="button" onClick={() => film.seek(0)} aria-label="Revenir au début"><RotateCcw size={16} /></button>}
    {!disabled && <FilmLandmarks current={film.frame} stops={film.stops} label={reading} />}
  </div>;
}
