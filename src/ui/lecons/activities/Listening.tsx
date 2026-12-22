'use client';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { Pause, Play, Square } from 'lucide-react';
import type { ActivityOf } from '@/engines/lesson-visual/activities/schema';
import { dialogueRoles, listeningLabel, speechRequestFor, sequencePauseMs } from '@/engines/lesson-visual/activities/listening';
import { Button } from '@/ui/kit';
import { VoiceParagraph } from '@/ui/reading/ReadingPassage';
import { useReadingSettings } from '@/ui/reading/useReadingSettings';
import { recordedWordRanges } from '@/ui/lib/voicePlayer';
import { stopSpeaking } from '@/ui/lib/speech';
import { stopPronunciation } from '../PronunciationButton';

type Phase = 'idle' | 'loading' | 'ready' | 'playing' | 'paused' | 'ended' | 'offline' | 'waiting';

type Props = {
  activity: ActivityOf<'listening'>;
  dictation?: boolean;
  onAttempt?: () => void;
};

export function Listening(props: Props) {
  // Cached clips, pending requests and the current speaker belong to this particular recording.
  return <ListeningPlayer key={JSON.stringify(props.activity.lines)} {...props} />;
}

// Le lecteur du dialogue peut être mis en pause ou déplacé. Son repère reste
// local à la réplique et ne révèle jamais le modèle d'une dictée fermée.
function TranscriptLine({ text, player }: { text: string; player: RefObject<HTMLAudioElement | null> }) {
  const [word, setWord] = useState<{ index: number; length: number }>();
  useEffect(() => {
    const audio = player.current;
    if (!audio) return;
    const [words] = recordedWordRanges(text, [{ text }]);
    const update = () => {
      const fraction = audio.duration > 0 ? audio.currentTime / audio.duration : 0;
      setWord(words.findLast(item => item.fraction <= fraction));
    };
    update();
    audio.addEventListener('timeupdate', update);
    return () => audio.removeEventListener('timeupdate', update);
  }, [player, text]);
  if (!word) return text;
  const end = word.index + word.length;
  return <>{text.slice(0, word.index)}<span data-reading-spoken="true"
    className="rounded-sm bg-wax-soft underline decoration-wax underline-offset-4">{text.slice(word.index, end)}</span>{text.slice(end)}</>;
}

function ListeningPlayer({ activity, dictation = false, onAttempt }: Props) {
  const [settings] = useReadingSettings();
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [message, report] = useState('');
  const [line, setLine] = useState<number | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [wholeDialogue, setWholeDialogue] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const player = useRef<HTMLAudioElement>(null);
  const sourceLine = useRef<number | null>(null);
  const request = useRef<AbortController | null>(null);
  const urls = useRef(new Map<number, string>());
  const timer = useRef<number | undefined>(undefined);
  const multiple = activity.lines.length > 1;
  const dialogue = dialogueRoles(activity.lines).length > 1;
  const sequence = dialogue || (multiple && !dictation);
  const [repeat, setRepeat] = useState(false);

  function cancelWait() {
    window.clearTimeout(timer.current);
    timer.current = undefined;
  }

  useEffect(() => {
    const audio = player.current;
    const interrupt = () => {
      if (!request.current || request.current.signal.aborted) return;
      request.current.abort();
      cancelWait();
      if (audio && !audio.paused) audio.pause();
      setPhase('idle');
      setWholeDialogue(false);
      setLine(null);
      report('');
    };
    const hide = () => { if (document.hidden) interrupt(); };
    const leave = (event: Event) => {
      const target = event.target;
      if (target instanceof Element && !container.current?.contains(target) && !target.closest('[data-reading-navigation]') &&
          target.closest('a, button, audio, input, textarea, select, summary, [role=button], [contenteditable=true]')) interrupt();
    };
    document.addEventListener('visibilitychange', hide);
    document.addEventListener('click', leave, true);
    document.addEventListener('focusin', leave);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      document.removeEventListener('click', leave, true);
      document.removeEventListener('focusin', leave);
      request.current?.abort();
      if (audio && !audio.paused) audio.pause();
      cancelWait();
      for (const url of urls.current.values()) URL.revokeObjectURL(url);
      urls.current.clear();
    };
  }, []);

  function control(index: number, whole: boolean) {
    const audio = player.current;
    if (!audio) return;
    const same = line === index && wholeDialogue === whole;
    if (same) {
      if (phase === 'playing') { audio.pause(); return; }
      if (phase === 'loading' || phase === 'waiting') {
        cancelWait();
        request.current?.abort();
        setPhase('idle');
        setLine(null);
        setWholeDialogue(false);
        report('');
        return;
      }
    }
    stopSpeaking();
    stopPronunciation();
    void playLine(index, whole, same && phase === 'paused');
  }

  async function playLine(index: number, whole: boolean, resume = false) {
    const audio = player.current;
    if (!audio) return;
    request.current?.abort();
    sourceLine.current = null;
    cancelWait();
    if (!audio.paused) audio.pause();
    const task = new AbortController();
    request.current = task;
    setWholeDialogue(whole);
    setLine(index);
    setPhase('loading');
    report('');
    try {
      let url = urls.current.get(index);
      if (!url) {
        const reply = await fetch('/api/lecons/lecture', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(speechRequestFor(activity.lines, index)),
          signal: task.signal,
        });
        if (!reply.ok) throw new Error('lecture');
        const blob = await reply.blob();
        if (task.signal.aborted) return;
        url = URL.createObjectURL(blob);
        urls.current.set(index, url);
      }
      if (task.signal.aborted) return;
      sourceLine.current = index;
      if (audio.src !== url) audio.src = url;
      else if (!resume) audio.currentTime = 0;
      setPhase('ready');
      try {
        await audio.play();
      } catch {
        if (!task.signal.aborted && sourceLine.current === index && !audio.error) report('Touche le triangle du lecteur pour lancer le son.');
      }
    } catch {
      if (task.signal.aborted) return;
      setWholeDialogue(false);
      setPhase('offline');
      report((whole ? 'Le dialogue s’arrête à ' + name(index) + '. ' : '') +
        'Le son n’a pas démarré. Réessaie dans un instant ou lis le texte, plus bas.');
    }
  }

  function name(index: number) {
    return listeningLabel(activity.lines, index);
  }

  const showAudio = phase === 'ready' || phase === 'playing' || phase === 'paused' || phase === 'ended';
  const verbs = { idle: 'Écouter', loading: 'Annuler le chargement de', ready: 'Écouter', playing: 'Mettre en pause',
    paused: 'Reprendre', ended: 'Réécouter', offline: 'Réessayer', waiting: 'Arrêter' };
  return (
    <div ref={container} className="min-w-0 space-y-3">
      <div className="space-y-2 rounded-card border border-line bg-raised p-3 sm:p-4">
        {sequence && <div className="flex flex-wrap items-center gap-x-4 gap-y-1"><Button size="sm" sound={null} variant="primary"
          icon={wholeDialogue && phase === 'playing' ? <Pause /> : phase === 'waiting' ? <Square /> : <Play />}
          onClick={() => control(wholeDialogue && line !== null ? line : 0, true)}>
          {wholeDialogue ? verbs[phase] : 'Écouter'} {!dialogue ? 'toutes les phrases' : wholeDialogue && phase === 'loading' ? 'tout le dialogue' : 'le dialogue'}
        </Button>
        <label className="tap inline-flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" className="size-5 accent-accent" checked={repeat} onChange={e => setRepeat(e.target.checked)} />
          Me laisser au moins 3 secondes pour répéter
        </label></div>}
        <div className="flex flex-wrap gap-2">
          {activity.lines.map((_, i) => {
            const active = line === i && !wholeDialogue ? phase : 'idle';
            const Icon = active === 'playing' ? Pause : active === 'loading' || active === 'waiting' ? Square : Play;
            return <Button key={i} size="sm" sound={null} variant={dialogue ? (line === i ? 'soft' : 'secondary') : multiple && line !== i ? 'secondary' : 'primary'}
              aria-current={sequence && line === i ? 'step' : undefined}
              icon={<Icon aria-hidden="true" />} onClick={() => control(i, false)}>{verbs[active]} {name(i)}</Button>;
          })}
        </div>
        <audio ref={player} className="w-full" hidden={!showAudio} controls
          aria-label={line === null ? 'Lecture de la phrase' : 'Lecture de ' + name(line)}
          onPlay={e => {
            if (sourceLine.current === null || e.currentTarget.paused || request.current?.signal.aborted) return;
            setPhase('playing');
            report('');
            onAttempt?.();
          }}
          onPause={e => {
            if (e.currentTarget.paused && !e.currentTarget.ended) setPhase(p => p === 'playing' ? 'paused' : p);
          }}
          onEnded={e => {
            if (!e.currentTarget.ended || line === null || sourceLine.current !== line || request.current?.signal.aborted) return;
            const delay = wholeDialogue ? sequencePauseMs(activity.lines, line, repeat) : null;
            if (delay === null) {
              setWholeDialogue(false);
              setPhase('ended');
              return;
            }
            if (!delay) { void playLine(line + 1, true); return; }
            sourceLine.current = null;
            setPhase('waiting');
            report(delay >= 2500 ? 'À toi de répéter…' : 'Petite pause…');
            timer.current = window.setTimeout(() => {
              if (!document.hidden && !request.current?.signal.aborted) void playLine(line + 1, true);
            }, delay);
          }}
          onError={e => {
            const index = sourceLine.current;
            if (index === null || !e.currentTarget.error || request.current?.signal.aborted) return;
            const url = urls.current.get(index);
            if (url) URL.revokeObjectURL(url);
            urls.current.delete(index);
            sourceLine.current = null;
            setWholeDialogue(false);
            setPhase('offline');
            report('Cette phrase ne peut pas être jouée. Réessaie ou lis le texte, plus bas.');
          }}
        />
        <p role="status" className={phase === 'waiting' || (wholeDialogue && phase === 'loading')
          ? 'flex min-h-[74px] items-center justify-center rounded-btn bg-accent-soft px-3 text-center font-medium text-ink'
          : 'text-sm text-ink empty:hidden'}>
          {message || (wholeDialogue && line !== null ? (dialogue ? 'Réplique ' : 'Phrase ') + (line + 1) + ' sur ' + activity.lines.length + (activity.lines[line].speaker ? ' · ' + activity.lines[line].speaker : '')
            : phase === 'loading' ? 'Préparation de la phrase…' : '')}
        </p>
      </div>
      <details onToggle={e => {
        setTranscriptOpen(e.currentTarget.open);
        if (e.currentTarget.open) onAttempt?.();
      }}>
        <summary className="tap flex min-h-11 cursor-pointer items-center font-medium text-ink-soft">
          {dictation ? 'Besoin d’aide ? Voir le modèle écrit' : 'Lire le texte écrit'}
        </summary>
        <div className="mt-1 space-y-2 rounded-btn border border-line bg-raised p-3">
          {activity.lines.map((l, i) => <VoiceParagraph key={i}>
            {(multiple || l.speaker) && <strong className={l.speaker ? 'block text-sm tabular-nums text-ink-soft' : 'me-1 tabular-nums'}>
              {multiple && (i + 1) + '.'} {l.speaker}
            </strong>}
            <span lang={l.language}>{settings.suiviVoix && transcriptOpen && phase === 'playing' && line === i
              ? <TranscriptLine text={l.text} player={player} /> : l.text}</span>
          </VoiceParagraph>)}
        </div>
      </details>
    </div>
  );
}
