'use client';
import { useEffect, useId, useRef, useState, type SyntheticEvent } from 'react';
import type { ActivityOf } from '@/engines/lesson-visual/activities/schema';
import { excerptWav, recordings, recordingPath, trackKey } from '@/engines/lesson-visual/activities/recordings';
import { Button } from '@/ui/kit';

type Track = ActivityOf<'recorded_listening'>['tracks'][number];

export function pauseOtherTracks(event: SyntheticEvent<HTMLElement>) {
  if (!(event.target instanceof HTMLAudioElement)) return;
  for (const other of event.currentTarget.querySelectorAll('audio')) {
    if (other !== event.target && !other.paused) other.pause();
  }
}

function TrackPlayer({ track, onAttempt }: { track: Track; onAttempt?: () => void }) {
  const audio = useRef<HTMLAudioElement | null>(null),
    [ready, setReady] = useState(false),
    [message, report] = useState('');
  const captionId = useId();
  const info = recordings[track.clip];
  const [url, setUrl] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const source = recordingPath(track.clip);
  const start = track.excerpt?.start_seconds, end = track.excerpt?.end_seconds;

  useEffect(() => {
    const player = audio.current;
    const controller = new AbortController();
    let objectUrl: string | undefined;
    if (start !== undefined && end !== undefined) {
      async function prepare(from: number, to: number) {
        try {
          const response = await fetch(source, { signal: controller.signal });
          if (!response.ok) throw new Error('Enregistrement indisponible');
          const wav = new Uint8Array(await response.arrayBuffer());
          if (controller.signal.aborted) return;
          const passage = excerptWav(wav, { start_seconds: from, end_seconds: to });
          objectUrl = URL.createObjectURL(new Blob([passage], { type: 'audio/wav' }));
          setUrl(objectUrl);
        } catch {
          if (!controller.signal.aborted) report('Le son ne s’est pas chargé. Touche « Réessayer l’écoute ».');
        }
      }
      void prepare(start, end);
    }
    return () => {
      controller.abort();
      if (player && !player.paused) player.pause();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [source, start, end, attempt]);

  async function replay(seconds: number) {
    if (!audio.current) return;
    try {
      audio.current.currentTime = seconds;
      await audio.current.play();
      report('');
    } catch {
      report('Touche le triangle du lecteur pour lancer ce passage.');
    }
  }

  return (
    <section aria-labelledby={captionId} className="space-y-2 rounded-btn border border-line bg-raised p-3">
      <p id={captionId} className="font-semibold text-ink">{track.caption}</p>
      <audio
        ref={audio}
        className="w-full"
        aria-label={track.caption}
        controls
        preload="metadata"
        src={track.excerpt ? url : source}
        onLoadedMetadata={() => { setReady(true); report(''); }}
        onPlay={onAttempt}
        onError={() => { setReady(false); report('Le son ne s’est pas chargé. Touche « Réessayer l’écoute ».'); }}
      />
      {track.markers && (
        <div className="flex flex-wrap gap-2">
          {track.markers.map((m) => (
            <Button
              key={m.seconds}
              size="sm"
              variant="secondary"
              disabled={!ready}
              onClick={() => void replay(m.seconds)}
            >
              Réécouter : {m.label} ({m.seconds.toLocaleString('fr-FR')} s)<span className="sr-only"> · {track.caption}</span>
            </Button>
          ))}
        </div>
      )}
      <p role="status" className="text-[0.9rem] text-ink">
        {message}
      </p>
      {message && !ready && <Button size="sm" variant="secondary" onClick={() => {
        report('');
        if (track.excerpt) { setUrl(undefined); setAttempt(value => value + 1); }
        else audio.current?.load();
      }}>Réessayer l’écoute</Button>}
      {track.sound_description && <details>
        <summary className="tap flex min-h-11 cursor-pointer items-center text-sm font-medium">Lire une description du son</summary>
        <p className="reading">{track.sound_description}</p>
      </details>}
      <details>
        <summary className="tap flex min-h-11 cursor-pointer items-center text-[0.88rem] font-medium text-ink-soft">
          D’où vient cet enregistrement ?
        </summary>
        <p className="text-[0.88rem] text-ink-soft">
          {info.title} · {info.credit}
        </p>
        {track.excerpt && <p className="text-[0.88rem] text-ink-soft">
          Passage de {track.excerpt.start_seconds.toLocaleString('fr-FR')} à {track.excerpt.end_seconds.toLocaleString('fr-FR')} secondes dans cet enregistrement.
        </p>}
      </details>
    </section>
  );
}

export function RecordedListening({
  activity,
  onAttempt,
}: {
  activity: ActivityOf<'recorded_listening'>;
  onAttempt?: () => void;
}) {
  return (
    <div className="space-y-3" onPlayCapture={pauseOtherTracks}>
      {activity.listening_focus && <p className="reading">{activity.listening_focus}</p>}
      {activity.tracks.map((t) => (
        <TrackPlayer key={(t.excerpt ? 'excerpt:' : 'full:') + trackKey(t)} track={t} onAttempt={onAttempt} />
      ))}
    </div>
  );
}
