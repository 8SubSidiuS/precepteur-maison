'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Footprints, Hand, Music2, Theater } from 'lucide-react';
import type { Rehearsal, StageBeat } from '@/stores/projects';
import { Button } from '@/ui/kit';
import { moments, recordedCue, stageBeats, takeLabel } from '@/engines/journey/rehearsal';

export const FIRST_REHEARSAL: Rehearsal = { role: 'observe', beat: 'before', hint: false };

const icons = { before: Theater, entrance: Footprints, after: Hand };

export function StageRehearsal({ take: personalTake, onChange, readOnly = false, imported = false }: { take: Rehearsal; imported?: boolean; readOnly?: boolean; onChange: (take: Rehearsal) => void }) {
  const audio = useRef<HTMLAudioElement>(null);
  const scene = useRef<HTMLHeadingElement>(null);
  const playback = useRef(0);
  const returnFocus = useRef(false);
  const [sound, setSound] = useState(false);
  const [audioError, setAudioError] = useState(false);
  const [example, setExample] = useState<Rehearsal | null>(null);
  const [previous, setPrevious] = useState(false);
  const previousTake = personalTake.previousTake;
  const take: Rehearsal = previous && previousTake ? { ...previousTake, role: 'direct', hint: false } : example ?? personalTake;
  const observing = take.role === 'observe';
  const [replayBeat, setReplayBeat] = useState<StageBeat | null>(null);
  const beatOnScreen = replayBeat ?? take.beat;
  const cue = recordedCue(take);
  const cueVisible = cue && stageBeats.indexOf(cue) <= stageBeats.indexOf(beatOnScreen);
  useLayoutEffect(() => {
    if (returnFocus.current) scene.current?.focus({ preventScroll: true });
    returnFocus.current = false;
  }, [take, replayBeat]);
  useEffect(() => {
    const player = audio.current;
    return () => { playback.current += 1; player?.pause(); };
  }, []);

  function pauseCue() {
    playback.current += 1;
    audio.current?.pause();
    setAudioError(false);
  }
  function playCue() {
    if (!sound || !audio.current) return;
    const request = ++playback.current;
    setAudioError(false);
    audio.current.currentTime = 0;
    void audio.current.play().catch(() => {
      if (playback.current === request) setAudioError(true);
    });
  }
  function direct(change: Partial<Rehearsal>) {
    onChange({ ...take, ...change, ...((take.provenance === 'external-history' || (imported && !take.provenance)) && { provenance: 'adapted' as const }) });
  }
  function advance(beat: StageBeat) {
    pauseCue();
    if (observing && beat === 'entrance') playCue();
    returnFocus.current = beat === 'after';
    if (example) setExample({ ...example, beat });
    else if (observing) onChange({ ...take, beat });
    else direct({ beat });
  }
  function restart(role: Rehearsal['role']) {
    pauseCue();
    returnFocus.current = true;
    if (example) {
      setExample(role === 'observe' ? FIRST_REHEARSAL : null);
      return;
    }
    if (role === 'observe' && personalTake.role === 'direct') {
      setExample(FIRST_REHEARSAL);
      return;
    }
    const last = take.role === 'direct' ? { beat: take.beat, ...(take.cue && { cue: take.cue }), ...(take.provenance && { provenance: take.provenance }) } : undefined;
    onChange({ role, beat: 'before', hint: take.hint, ...(role === 'direct' && { provenance: 'local' as const }),
      ...(last && { previousTake: last, ...(last.cue || last.beat === 'after' ? { previousCue: last.cue ?? 'silent' } : {}) }) });
  }

  function replay(beat: StageBeat | null, usePrevious = previous) {
    pauseCue();
    setPrevious(!!beat && usePrevious);
    setReplayBeat(beat);
    if (beat && beat === (usePrevious ? previousTake?.cue : cue)) playCue();
    returnFocus.current = true;
  }

  return <section aria-label="Répétition du spectacle" className="max-w-2xl space-y-4 rounded-card border-2 border-cap bg-surface p-5">
    <h2 id="journey-rehearsal" tabIndex={-1} className="font-display text-2xl">La régie du spectacle</h2>
    <p>À la régie, on choisit quand lancer le son. Ici, une comédienne entre puis salue. Tu fais avancer la scène à ton rythme.</p>
    {example && <p>Tu regardes l’exemple du Studio. Ton essai à toi est gardé. Clique sur « Retrouver mon essai » pour y revenir.</p>}
    <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={sound} onChange={event => {
      setSound(event.target.checked);
      if (!event.target.checked) pauseCue();
    }} /> Entendre la flûte</label>
    <audio ref={audio} preload="none" src="/audio/instruments/flute.wav" />
    {audioError && <p role="status">Le son ne marche pas ici. Le texte te dit quand la flûte joue.</p>}
    <ol aria-label="Les trois moments de la scène" className="grid grid-cols-3 gap-2">
      {stageBeats.map(beat => {
        const { label } = moments[beat];
        const Icon = icons[beat];
        return <li key={beat} aria-current={beat === beatOnScreen ? 'step' : undefined} className="flex min-w-0 flex-col items-center gap-1 rounded-xl border-2 border-line p-2 text-center text-sm aria-[current=step]:border-accent aria-[current=step]:bg-accent-soft">
          <Icon aria-hidden="true" /><span>{label}</span>
          {cueVisible && cue === beat && <span className="inline-flex items-center gap-1"><Music2 size={16} aria-hidden="true" />Flûte</span>}
        </li>;
      })}
    </ol>
    <div className="space-y-2 rounded-card bg-raised p-4" aria-live="polite" aria-atomic="true">
      <h3 ref={scene} tabIndex={-1} className="font-semibold">{replayBeat ? (previous ? 'Tu revois l’essai précédent' : 'Tu revois ton essai') : observing || imported || take.provenance === 'adapted' ? takeLabel(take, imported) : 'Ton essai en régie'}</h3>
      <p>{moments[beatOnScreen].scene}</p>
      {cue && cue === beatOnScreen ? <p>{moments[cue].result}</p> : <p>La flûte est silencieuse.</p>}
      {!readOnly && !replayBeat && !observing && take.hint && <p>
        {moments[take.beat].hint}
        {take.beat === 'entrance' && !take.cue && ' Tu peux lancer le son maintenant ou attendre son salut.'}
      </p>}
    </div>
    {replayBeat ? <div className="space-y-2">
      <p>{replayBeat === take.beat ? observing ? 'L’exemple s’arrête ici.' : 'Ton essai s’arrête ici.' : 'Fais avancer la scène pour retrouver ta flûte ou ton silence.'}</p>
      {replayBeat !== take.beat && <Button sound={null} onClick={() => replay(replayBeat === 'before' ? 'entrance' : 'after')}>{replayBeat === 'before' ? 'Revoir l’entrée' : 'Revoir le salut'}</Button>}
      <Button sound={null} onClick={() => replay(null)}>{example ? 'Retour à l’exemple' : 'Retour à mon essai'}</Button>
    </div> : <div className="space-y-2">
      {(take.cue || take.beat !== 'before') && <Button sound={null} onClick={() => replay('before')}>{observing ? 'Revoir l’exemple depuis le rideau' : 'Revoir mon essai'}</Button>}
      <fieldset disabled={readOnly} className="flex flex-wrap gap-2"><legend className="sr-only">Modifier la scène</legend>
      {!observing && !take.cue && <Button variant="primary" sound={null} onClick={() => { returnFocus.current = true; playCue(); direct({ cue: take.beat }); }}>Lancer la flûte</Button>}
      {take.beat !== 'after' && <Button sound={null} onClick={() => advance(take.beat === 'before' ? 'entrance' : 'after')}>
        {take.beat === 'before' ? 'Faire entrer la comédienne' : 'La faire saluer'}
      </Button>}
      {observing ? <Button onClick={() => restart('direct')}>{example ? 'Retrouver mon essai' : 'Commencer mon essai'}</Button> : <>
        {(take.cue || take.beat !== 'before') && <Button onClick={() => restart('direct')}>Recommencer mon essai</Button>}
        <Button variant="ghost" aria-pressed={take.hint} onClick={() => onChange({ ...take, hint: !take.hint })}>{take.hint ? 'Masquer le signe' : 'Demander un signe à la comédienne'}</Button>
        <Button variant="ghost" onClick={() => restart('observe')}>Regarder l’exemple</Button>
      </>}
      {observing && take.beat === 'after' && <Button onClick={() => restart('observe')}>Revoir l’exemple</Button>}
      </fieldset>
    </div>}
    {!example && !previous && previousTake ? <div className="space-y-2">
      <p>Ton essai précédent{previousTake.provenance === 'external-history' && ' (vient d’un fichier)'} : {previousTake.cue ? moments[previousTake.cue].result : previousTake.beat === 'after' ? 'La scène est arrivée au salut en silence.' : `Arrêt au moment « ${moments[previousTake.beat].label} », en silence.`}</p>
      {!replayBeat && <Button sound={null} onClick={() => replay('before', true)}>Revoir l’essai précédent</Button>}
      <p className="text-sm">Quel essai annonce l’arrivée de la comédienne comme tu le voulais ?</p>
    </div> : take.previousCue && <p className="text-sm">Dernier signal gardé : {take.previousCue === 'silent' ? 'Silence jusqu’au salut.' : moments[take.previousCue].result}</p>}
  </section>;
}
