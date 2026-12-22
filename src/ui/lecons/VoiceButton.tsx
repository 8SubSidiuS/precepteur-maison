'use client';

/**
 * La dictée du navigateur prépare une réponse à relire. Le silence ou « J’ai fini »
 * ferme le micro sans soumettre la réponse. Seul un champ modifiable non évalué
 * peut recevoir directement le texte.
 */

import { Mic, Square } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/ui/kit';
import { SpokenAnswerReview } from '@/ui/kit/SpokenAnswerReview';
import { DICTATION_ERROR_TEXT, useDictation, type DictationError } from '@/ui/lib/speech';
import { cn } from '@/ui/cn';

// Laisser une pause pour chercher ses mots. Le navigateur peut aussi terminer l'écoute lui-même.
const ANSWER_SILENCE_MS = 3000;
const FIELD_SILENCE_MS = 1600;
const FINAL_RESULT_GRACE_MS = 350;

/**
 * Ce que l'enfant peut faire à la place quand la dictée échoue : répondre en cliquant (brouillard, vrai ou piège) ou écrire
 * (la correction, le sujet d'un contrôle).
 */
export type VoiceFallback = 'click' | 'write';

/** La phrase pour l'enfant quand le micro est refusé ou la dictée impossible : jamais « rien entendu », qui accuserait sa voix. */
export function voiceErrorLine(error: DictationError, fallback: VoiceFallback): string {
  if (fallback === 'write') return DICTATION_ERROR_TEXT[error];
  return error === 'denied'
    ? 'Le micro n’est pas autorisé. Un adulte peut l’autoriser dans les réglages du navigateur. En attendant, choisis ta réponse à l’écran.'
    : 'La dictée ne marche pas pour l’instant. Choisis ta réponse à l’écran.';
}

export function VoiceButton({
  onHeard,
  language,
  label = 'Dis-le à voix haute',
  disabled,
  className,
  size = 'lg',
  fallback = 'click',
  mode = 'answer',
}: {
  language?: 'fr'|'en';
  onHeard: (transcript: string) => void;
  label?: string;
  disabled?: boolean;
  className?: string;
  size?: 'md' | 'lg';
  /** Ce que l'écran propose à la place quand la dictée échoue (voir `VoiceFallback`). */
  fallback?: VoiceFallback;
  mode?: 'answer' | 'field';
}) {
  const { supported, listening, transcript, start, stop, acceptTranscript, error } = useDictation(language);
  const latestTranscript = useRef('');
  const wasListening = useRef(false);
  const onHeardRef = useRef(onHeard);
  const [draft, setDraft] = useState('');
  // Une erreur après quelques mots ne doit pas faire croire à un échec de la dictée.
  const [outcome, setOutcome] = useState<'idle' | 'silent' | 'heard'>('idle');

  useEffect(() => {
    latestTranscript.current = transcript;
    onHeardRef.current = onHeard;
  });

  // Attendre la dernière syllabe puis figer le texte que l’enfant pourra valider.
  useEffect(() => {
    if (wasListening.current && !listening) {
      const id = window.setTimeout(() => {
        const heard = latestTranscript.current.trim();
        acceptTranscript();
        setOutcome(heard ? 'heard' : 'silent');
        if (!heard) return;
        if (mode === 'field') onHeardRef.current(heard);
        else setDraft(heard);
      }, FINAL_RESULT_GRACE_MS);
      wasListening.current = listening;
      return () => window.clearTimeout(id);
    }
    wasListening.current = listening;
    return undefined;
  }, [listening, acceptTranscript, mode]);

  // Silence prolongé après avoir parlé : on referme l'écoute.
  useEffect(() => {
    if (!listening || !transcript) return undefined;
    const id = window.setTimeout(stop, mode === 'answer' ? ANSWER_SILENCE_MS : FIELD_SILENCE_MS);
    return () => window.clearTimeout(id);
  }, [listening, transcript, stop, mode]);

  if (!supported) return null;

  const record = () => {
    setOutcome('idle');
    start();
  };

  const problem = error && !listening && outcome !== 'heard' && transcript.trim() === '' ? error : null;

  return (
    <div className={cn('flex flex-col items-start gap-2', className)}>
      <Button
        variant={listening ? 'soft' : 'secondary'}
        size={size}
        icon={listening ? <Square /> : <Mic />}
        disabled={disabled}
        onClick={listening ? stop : record}
      >
        {listening ? 'J’ai fini' : label}
      </Button>
      <p aria-live="polite" className="min-h-[1.5rem] text-[0.92rem] text-ink-soft empty:sr-only">
        {listening ? (
          <>
            <span className="mr-2 inline-block size-2.5 animate-pulse rounded-full bg-accent align-middle" aria-hidden="true" />
            J’écoute…
            {transcript ? <q className="ml-1 text-ink"> {transcript} </q> : null}
          </>
        ) : problem ? (
          voiceErrorLine(problem, fallback)
        ) : outcome === 'silent' ? (
          fallback === 'write' ? 'Je n’ai rien entendu. Réessaie, ou écris ta réponse.' : 'Je n’ai rien entendu. Réessaie, ou choisis ta réponse à l’écran.'
        ) : null}
      </p>
      {draft && !disabled ? (
        <SpokenAnswerReview text={draft} editable={fallback === 'write'} onClose={() => setDraft('')} onRetry={record} onConfirm={onHeard} />
      ) : null}
    </div>
  );
}
