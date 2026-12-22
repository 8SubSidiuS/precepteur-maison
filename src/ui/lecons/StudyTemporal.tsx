'use client';
import { useState, useEffect, useRef } from 'react';
import {
  scoreDrawing,
  scoreNotes,
  scoreWav,
  type Score,
  type FrameSequence,
} from '@/engines/lesson-visual/activities/temporal-support';
import { InlineSvgFigure } from './InlineSvgFigure';
import { StudyImage } from './StudyImage';
import { chartNumber } from '@/engines/lesson-visual/activities/chart-reading';
import { Button } from '@/ui/kit';

export function StudyScore({ score }: { score: Score }) {
  const [solo, setSolo] = useState(''),
    [src, setSrc] = useState(''),
    [beat, setBeat] = useState<number>(),
    [speed, setSpeed] = useState(1);
  const [loop, setLoop] = useState(false),
    [begin, setBegin] = useState(1),
    [finish, setFinish] = useState(2);
  const beats = Math.ceil(Math.max(...scoreNotes(score).map((notes) => notes.at(-1)!.end)));
  const player = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(
      new Blob([scoreWav(score, solo === '' ? undefined : Number(solo))], { type: 'audio/wav' })
    );
    setSrc(url);
    setBeat(undefined);
    return () => URL.revokeObjectURL(url);
  }, [score, solo]);
  return (
    <div className="space-y-3">
      <p>
        Une portée, ce sont les cinq lignes où les notes sont écrites. Lis-la de gauche à droite. Les notes
        placées l’une sous l’autre se jouent en même temps. La pulsation, c’est le battement régulier de la
        musique.
      </p>
      <label>
        Voix à écouter{' '}
        <select value={solo} onChange={(e) => setSolo(e.target.value)}>
          <option value="">Ensemble</option>
          {score.voices.map((v, i) => (
            <option value={i} key={v.name}>
              {v.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        Vitesse{' '}
        <select
          value={speed}
          onChange={(e) => {
            setSpeed(Number(e.target.value));
            if (player.current) player.current.playbackRate = Number(e.target.value);
          }}
        >
          <option value={1}>Normale</option>
          <option value={0.75}>Trois quarts</option>
          <option value={0.5}>Moitié</option>
        </select>
      </label>
      <audio
        controls
        ref={player}
        src={src || undefined}
        aria-label="Écouter la partition"
        onLoadedMetadata={(e) => {
          e.currentTarget.playbackRate = speed;
        }}
        onTimeUpdate={(e) => {
          const p = e.currentTarget,
            current = (p.currentTime * score.bpm) / 60;
          if (loop && current >= finish && finish >= begin) {
            p.currentTime = ((begin - 1) * 60) / score.bpm;
          }
          setBeat((p.currentTime * score.bpm) / 60);
        }}
        onEnded={(e) => {
          if (loop) {
            e.currentTarget.currentTime = ((begin - 1) * 60) / score.bpm;
            void e.currentTarget.play().catch(() => {});
          } else setBeat(undefined);
        }}
      />
      <fieldset className="flex flex-wrap gap-2">
        <legend>Réécouter un passage</legend>
        <label>
          Première pulsation{' '}
          <input
            type="number"
            min={1}
            max={beats}
            value={begin}
            onChange={(e) => {
              const n = Math.min(beats, Math.max(1, Number(e.target.value)));
              setBegin(n);
              setFinish(Math.max(finish, n));
            }}
          />
        </label>
        <label>
          Dernière pulsation{' '}
          <input
            type="number"
            min={begin}
            max={beats}
            value={Math.min(beats, finish)}
            onChange={(e) => setFinish(Math.max(begin, Math.min(beats, Number(e.target.value))))}
          />
        </label>
        <label>
          <input
            type="checkbox"
            checked={loop}
            onChange={(e) => {
              setLoop(e.target.checked);
              if (e.target.checked && player.current)
                player.current.currentTime = ((begin - 1) * 60) / score.bpm;
            }}
          />{' '}
          Répéter ce passage
        </label>
      </fieldset>
      <InlineSvgFigure
        svg={scoreDrawing(score, beat)}
        description={
          'Partition en clé de sol. ' + score.bpm + ' pulsations par minute. Le repère suit la lecture.'
        }
      />
      <details>
        <summary className="tap">Lire les hauteurs, durées et paroles</summary>
        {scoreNotes(score).map((voice, i) => (
          <p key={i}>
            <strong>{score.voices[i].name}</strong> ·{' '}
            {voice
              .map(
                (n) =>
                  n.pitch +
                  ' pendant ' +
                  n.beats.replace('.', ',') +
                  (Number(n.beats) >= 2 ? ' pulsations' : ' pulsation') +
                  (n.syllable ? ' « ' + n.syllable + ' »' : '')
              )
              .join(' ; ')}
          </p>
        ))}
      </details>
    </div>
  );
}
export function StudySequence({
  sequence,
  heading,
  instruction,
  workKey,
  parentPreview,
  onInsertQuote,
}: {
  sequence: FrameSequence;
  heading: string;
  instruction: string;
  workKey?: string;
  parentPreview?: boolean;
  onInsertQuote?: (s: string) => void;
}) {
  const [index, setIndex] = useState(0),
    [play, setPlay] = useState(false),
    [speed, setSpeed] = useState(1);
  const frame = sequence.frames[index],
    next = sequence.frames[index + 1];
  useEffect(() => {
    if (!play || !next) return;
    const t = setTimeout(
      () => {
        setIndex(index + 1);
        if (index + 2 === sequence.frames.length) setPlay(false);
      },
      ((next.time - frame.time) * 1000) / speed
    );
    return () => clearTimeout(t);
  }, [index, frame, next, play, speed, sequence]);
  const select = (i: number) => {
    setPlay(false);
    setIndex(i);
  };
  return (
    <div className="space-y-2">
      <p>Observe une image à la fois. Le temps indiqué est compté depuis la première image.</p>
      <div className="flex flex-wrap gap-2">
        <Button
          onClick={() => {
            if (index === sequence.frames.length - 1) setIndex(0);
            setPlay(!play);
          }}
        >
          {play ? 'Pause' : 'Faire défiler les images'}
        </Button>
        <Button disabled={index === 0} onClick={() => select(index - 1)}>
          Image précédente
        </Button>
        <Button disabled={!next} onClick={() => select(index + 1)}>
          Image suivante
        </Button>
        <label>
          Vitesse{' '}
          <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
            <option value={1}>Normale</option>
            <option value={0.5}>Ralentir de moitié</option>
          </select>
        </label>
      </div>
      <p>
        Image {index + 1} sur {sequence.frames.length} · {chartNumber(frame.time)} s · {frame.caption}
      </p>
      <StudyImage
        key={frame.asset + index}
        content={{ type: 'image', asset: frame.asset, description: frame.description }}
        heading={heading + ' · ' + chartNumber(frame.time) + ' s'}
        instruction={instruction}
        workKey={workKey}
        parentPreview={parentPreview}
        onInsertQuote={onInsertQuote}
      />
    </div>
  );
}
