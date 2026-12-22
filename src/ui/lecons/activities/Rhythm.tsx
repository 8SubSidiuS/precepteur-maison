'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Ear, Hand, RotateCcw } from 'lucide-react';
import type { ActivityOf } from '@/engines/lesson-visual/activities/schema';
import { beatTimes, firstRhythmMiss, rhythmWav } from '@/engines/lesson-visual/activities/music';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/kit';

const timbres = { drum: 'Tambour', bell: 'Cloche', reed: 'Instrument à anches' };
const temps = (n: number) => n.toLocaleString('fr-FR') + ' temps';

function beatAt(starts: number[], seconds: number) {
  const next = starts.findIndex(start => start > seconds);
  return next < 0 ? starts.length - 1 : Math.max(0, next - 1);
}

export function Rhythm({ activity, onAttempt }: { activity: ActivityOf<'rhythm'>; onAttempt?: () => void }) {
  // Changer de séquence remet le lecteur et les frappes à zéro, pas une simple relecture.
  return <RhythmPractice key={JSON.stringify([activity.bpm, activity.beats, activity.timbre, activity.notes])}
    activity={activity} onAttempt={onAttempt} />;
}

function RhythmPractice({ activity, onAttempt }: { activity: ActivityOf<'rhythm'>; onAttempt?: () => void }) {
  const [src, setSrc] = useState('');
  const [taps, setTaps] = useState<number[]>([]);
  const [heard, setHeard] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [playHint, setPlayHint] = useState('');
  const audio = useRef<HTMLAudioElement>(null);
  const pad = useRef<HTMLButtonElement>(null);
  const pressTime = useRef<number | null>(null);
  const [model] = useState(activity);
  const starts = useMemo(() => beatTimes(model), [model]);
  const count = starts.length;
  const complete = taps.length === count;
  const miss = complete ? firstRhythmMiss(activity, taps) : null;

  useEffect(() => {
    const url = URL.createObjectURL(new Blob([rhythmWav(model)], { type: 'audio/wav' }));
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [model]);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let previous = -1;
    function followSound() {
      const player = audio.current;
      if (!player || player.paused || player.ended) return;
      const index = beatAt(starts, player.currentTime);
      if (index !== previous) { setHeard(index); previous = index; }
      frame = requestAnimationFrame(followSound);
    }
    followSound();
    return () => cancelAnimationFrame(frame);
  }, [starts, playing]);

  function stopModel() {
    if (audio.current && !audio.current.paused) audio.current.pause();
    setPlaying(false);
    setHeard(null);
  }

  function tap(time: number) {
    if (complete) return;
    stopModel();
    onAttempt?.();
    setTaps(previous => previous.length < count ? [...previous, time] : previous);
  }

  async function replayFrom(index: number) {
    const player = audio.current;
    if (!player) return;
    try {
      player.currentTime = starts[index];
      await player.play();
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) setPlayHint('Touche le triangle du lecteur pour réécouter ce passage.');
    }
  }

  const intervals = activity.beats.slice(0, -1).map((b, i) => `Du coup ${i + 1} au coup ${i + 2}, ${temps(b)}.`);
  const caption = heard !== null
    ? (playing ? 'Tu entends le coup ' : 'En pause au coup ') + (heard + 1) + ' sur ' + count
    : taps.length ? `Tes frappes · ${taps.length} sur ${count}` : `${count} coups à écouter`;

  return <div className="min-w-0 space-y-4">
    <div className="space-y-3 rounded-card border border-line bg-raised p-3 sm:p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <div>
          <p className="font-semibold text-ink">{timbres[activity.timbre]}</p>
          <p className="text-sm text-ink-soft">{activity.bpm} temps par minute</p>
        </div>
        <p className="text-sm text-ink-soft">{caption}</p>
      </div>
      <div role="img" aria-label={'Rythme de ' + count + ' coups, à ' + activity.bpm + ' temps par minute. ' + intervals.join(' ')}
        className="@container flex flex-wrap gap-y-3 rounded-btn bg-surface px-2 py-3">
        {activity.beats.map((duration, i) => {
          const current = i === heard || (heard === null && i === taps.length - 1);
          const past = heard === null ? i < taps.length : i < heard;
          return <div key={i} aria-hidden="true" data-current={current || undefined}
            style={{ width: `calc(${i === count - 1 ? 0.5 : duration} * min(3.2rem, 24cqi))` }}
            className="relative flex h-8 max-w-full items-center">
            {i < count - 1 && <div className="absolute inset-x-0 top-1/2 border-t-2 border-ink-faint/60">
              {Array.from({ length: Math.ceil(duration) - 1 }, (_, tick) =>
                <i key={tick} style={{ left: `calc(${tick + 1.25} * min(3.2rem, 24cqi))` }}
                  className="absolute -top-1.5 h-2.5 border-s-2 border-ink-faint/70" />)}
            </div>}
            <span className={cn('relative grid size-[min(1.6rem,12cqi)] place-items-center rounded-full border text-sm font-bold tabular-nums',
              current ? 'border-accent bg-accent text-on-accent ring-2 ring-accent ring-offset-2 ring-offset-surface'
                : past ? 'border-accent bg-accent-soft text-ink' : 'border-ink-faint bg-raised text-ink')}>
              {i + 1}
            </span>
          </div>;
        })}
      </div>
      <p className="text-sm text-ink-soft">Plus le trait est long, plus tu attends avant le coup suivant.</p>
      {src && <audio ref={audio} className="w-full" aria-label="Écouter le rythme" controls src={src}
        onPlay={() => {
          setHeard(beatAt(starts, audio.current?.currentTime ?? 0));
          setPlayHint('');
          setTaps(previous => previous.length === count ? previous : []);
          onAttempt?.();
        }}
        onPlaying={() => setPlaying(true)}
        onSeeked={e => setHeard(beatAt(starts, e.currentTarget.currentTime))}
        onPause={() => setPlaying(false)}
        onEnded={() => { setPlaying(false); setHeard(null); }} />}
      {playHint && <p role="status" className="text-sm text-ink">{playHint}</p>}
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <Button ref={pad} variant={complete ? 'secondary' : 'primary'} icon={<Hand />} aria-disabled={complete}
        className={complete ? 'cursor-default opacity-60' : undefined} sound={complete ? null : 'tap'}
        onPointerDown={e => { if (e.isPrimary && e.button === 0) pressTime.current = performance.now(); }}
        onPointerCancel={() => { pressTime.current = null; }}
        onBlur={() => { pressTime.current = null; }}
        onKeyDown={e => {
          if (e.key !== ' ' && e.key !== 'Enter') return;
          if (e.repeat) e.preventDefault();
          else pressTime.current = performance.now();
        }}
        onClick={() => {
          const time = pressTime.current ?? performance.now();
          pressTime.current = null;
          tap(time);
        }}>
        Taper un coup
      </Button>
      {taps.length > 0 && <Button variant={complete ? 'primary' : 'ghost'} size="sm"
        icon={complete ? <RotateCcw aria-hidden="true" /> : undefined}
        onClick={e => {
          stopModel();
          setTaps([]);
          if (e.detail === 0) pad.current?.focus();
        }}>{complete ? 'Recommencer le rythme' : 'Effacer mes frappes'}</Button>}
    </div>
    <p role="status" className={cn('text-sm font-medium text-ink', complete && 'rounded-btn bg-wax-soft px-3 py-2', complete && !miss && 'bg-kelp-soft')}>
      {complete ? miss
        ? `Du coup ${miss.index} au coup ${miss.index + 1}, ${miss.early ? 'attends un peu plus longtemps' : 'tape un peu plus tôt'}.`
        : <><Check aria-hidden="true" className="me-1 inline size-4" /> Tu as retrouvé le rythme !</>
        : taps.length ? `Coup ${taps.length} sur ${count}.`
        : heard !== null ? 'Suis les numéros pendant l’écoute. Tu peux commencer à taper quand tu veux.'
        : 'À toi de jouer. Tape une fois pour chaque coup entendu.'}
    </p>
    {miss && <Button size="sm" variant="secondary" icon={<Ear aria-hidden="true" />} sound={null}
      onClick={() => void replayFrom(miss.index - 1)}>Réécouter dès le coup {miss.index}</Button>}
  </div>;
}
