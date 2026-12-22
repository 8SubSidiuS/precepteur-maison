'use client';

/**
 * Mes idées en vrac (la « cale à idées ») : l'enfant dit son idée à la voix (bouton talkie-walkie,
 * à maintenir) ou tape quelques mots en vrac, sans orthographe. Le moteur la range en une phrase
 * avec SES mots, qu'elle peut ensuite poser dans sa réponse.
 */

import { Mic } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { SubjectBridgeColor } from '@/ai/schemas/monoconsigne.schema';
import { normalizeSpokenAgentNumber } from '@/shared/agent/notation';
import {
  analyzeEpistemicUncertainty,
  organizeSpokenOrTelegraphDraft,
  type ParleJeRangeResult,
} from '@/engines/hardware-ergonomics/writing-copilot';
import { cn } from '@/ui/cn';
import { Button, Card } from '@/ui/kit';
import { DICTATION_ERROR_TEXT, useDictation } from '@/ui/lib/speech';
import { guillemets } from '@/ui/text';

/**
 * Un exemple de « mots en vrac », lisible par un lecteur lent, sans aucun nombre ni notion de devoir : l'aide ne donne pas la
 * réponse, pas même par un exemple (l'ancien, « 146 moin 3,5 egal 142,5 », était celle de l'étape 2 du terrain).
 */
const IDEA_PLACEHOLDER = 'Par exemple : j’ai pensé à ça…';

/** Au-delà de ce temps d'appui, c'est un talkie-walkie : on coupe au relâchement. */
const HOLD_MS = 450;
/** Les derniers mots arrivent parfois juste après l'arrêt du micro : on range un instant plus tard. */
const SETTLE_MS = 650;

export function IdeaShelf({
  starter,
  language,
  subject,
  hitboxPx,
  disabled,
  onPose,
  onListeningChange,
  preserveAnswerText = false,
}: {
  starter: string;
  language?: 'en'|'fr';
  subject: SubjectBridgeColor;
  hitboxPx: number;
  disabled: boolean;
  onPose: (sentence: string, rawIdea: string) => void;
  onListeningChange: (listening: boolean) => void;
  /** Une réponse importée est celle de l'enfant, sans capitalisation ni réécriture des signes. */
  preserveAnswerText?: boolean;
}) {
  const dictation = useDictation(language);
  const [raw, setRaw] = useState('');
  const [result, setResult] = useState<Pick<ParleJeRangeResult, 'assembledSentence' | 'rawCapturedIdea' | 'epistemicReport'> | null>(null);
  const pressedAt = useRef(0);
  const ignoreRelease = useRef(false);
  // Simple touche : l'écoute continue après le relâchement. « relâche pour finir » serait faux, il faut appuyer encore une fois.
  const [tapped, setTapped] = useState(false);
  const wasListening = useRef(false);
  // Ce que le champ contenait quand l'écoute a commencé (des mots tapés, une dictée d'avant) : la dictée s'y ajoute,
  // elle ne les remplace pas.
  const base = useRef('');

  const organize = useCallback(
    (text: string, spoken = false) => {
      const draft = text.trim();
      if (!draft) return;
      const spokenNumber = preserveAnswerText && spoken ? normalizeSpokenAgentNumber(draft) : null;
      setResult(preserveAnswerText
        ? { assembledSentence: spokenNumber ?? draft, rawCapturedIdea: draft, epistemicReport: analyzeEpistemicUncertainty(draft) }
        : organizeSpokenOrTelegraphDraft({ rawDraft: draft, preFilledStarter50Pct: starter, subjectBridgeColor: subject }));
    },
    [starter, subject, preserveAnswerText]
  );

  // La dictée s'écrit en direct dans le champ, à la suite de ce qui y était ; au relâchement, on range le tout.
  useEffect(() => {
    const heard = dictation.transcript.trim();
    if (heard) setRaw(base.current ? `${base.current} ${heard}` : heard);
  }, [dictation.transcript]);

  // Toujours la dernière phrase entendue, le champ et la dernière façon de le ranger (le minuteur ci-dessous les lit plus tard).
  const heardNow = useRef({ organize, transcript: dictation.transcript, field: raw });
  useEffect(() => {
    heardNow.current = { organize, transcript: dictation.transcript, field: raw };
  });

  useEffect(() => {
    onListeningChange(dictation.listening);
    const justStopped = wasListening.current && !dictation.listening;
    wasListening.current = dictation.listening;
    if (!justStopped) return undefined;
    const id = window.setTimeout(() => {
      // Rien entendu : on ne range pas ce qui était seulement tapé. Sinon, tout le champ (mots d'avant + dictée), comme une dictée.
      const { transcript, field, organize: arrange } = heardNow.current;
      if (transcript.trim()) arrange(field, true);
    }, SETTLE_MS);
    return () => window.clearTimeout(id);
  }, [dictation.listening]);

  // Si la feuille se ferme pendant l'écoute, l'écran de l'étape n'attend plus de dictée.
  useEffect(() => () => onListeningChange(false), [onListeningChange]);

  const press = () => {
    if (disabled) return;
    if (dictation.listening) {
      dictation.stop();
      ignoreRelease.current = true;
      return;
    }
    ignoreRelease.current = false;
    setTapped(false);
    pressedAt.current = Date.now();
    base.current = raw.trim();
    dictation.start();
  };

  const release = () => {
    if (ignoreRelease.current) {
      ignoreRelease.current = false;
      return;
    }
    // Appui long = talkie-walkie ; simple touche = on reste à l'écoute jusqu'au prochain appui.
    if (Date.now() - pressedAt.current < HOLD_MS) setTapped(true);
    else if (dictation.listening) dictation.stop();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    if (!event.repeat) press();
  };
  const onKeyUp = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    release();
  };

  const uncertainty = result?.epistemicReport.epistemicUncertaintyDetected
    ? result.epistemicReport.uncertaintyMarkers[0] ?? 'hésitation'
    : null;

  return (
    <Card tone="sea" className="flex flex-col gap-3 p-4">
      <div>
        <h3 className="font-display text-[1.1rem] text-ink">Mes idées en vrac</h3>
        <p className="text-[0.9rem] text-ink-soft">
          Dis ton idée ou tape quelques mots. Ne t’occupe pas encore de l’orthographe.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {dictation.supported ? (
          <button
            type="button"
            disabled={disabled}
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId);
              press();
            }}
            onPointerUp={release}
            onPointerCancel={release}
            onKeyDown={onKeyDown}
            onKeyUp={onKeyUp}
            style={{ minHeight: hitboxPx }}
            className={cn(
              'btn-thick inline-flex cursor-pointer select-none items-center gap-2.5 rounded-btn border-2 px-5 font-semibold [--btn-depth:var(--c-line)] disabled:cursor-not-allowed disabled:opacity-50',
              dictation.listening ? 'border-accent bg-accent text-on-accent' : 'border-line bg-raised text-ink'
            )}
          >
            <Mic className={cn('size-5', dictation.listening && 'motion-safe:animate-pulse')} aria-hidden="true" />
            {dictation.listening ? (tapped ? 'Je t’écoute… appuie pour finir' : 'Je t’écoute… relâche pour finir') : 'Maintiens pour parler'}
          </button>
        ) : (
          <p className="text-[0.88rem] text-ink-soft">La dictée n’est pas disponible ici : tape tes mots en vrac.</p>
        )}
      </div>
      {/* Micro refusé ou dictée impossible : on le dit (le champ juste dessous est le repli), sans rien afficher d'autre. */}
      {/* Les zones vives (ce message, puis la phrase rangée plus bas) sont toujours là, avant leur texte : créées avec lui, il ne serait
          pas annoncé. Vides, elles ne prennent aucune place. */}
      <div role="status" aria-live="polite" className="empty:sr-only">
        {dictation.error && !dictation.listening && !dictation.transcript.trim() ? (
          <p className="text-[0.9rem] text-hint">{DICTATION_ERROR_TEXT[dictation.error]}</p>
        ) : null}
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <label className="sr-only" htmlFor="idees-en-vrac">
          Tes idées en vrac
        </label>
        <input
          id="idees-en-vrac"
          type="text"
          value={raw}
          disabled={disabled}
          onChange={(event) => setRaw(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              event.stopPropagation();
              organize(raw);
            }
          }}
          spellCheck={false}
          autoComplete="off"
          autoCorrect={preserveAnswerText ? 'off' : undefined}
          autoCapitalize={preserveAnswerText ? 'off' : undefined}
          placeholder={IDEA_PLACEHOLDER}
          className="min-h-12 flex-1 rounded-btn border-2 border-line bg-raised px-4 text-[1.02rem] text-ink outline-none focus:border-accent"
        />
        <Button variant="soft" onClick={() => organize(raw)} disabled={disabled || !raw.trim()}>
          Range mon idée
        </Button>
      </div>

      <div role="status" aria-live="polite" className="empty:sr-only">
        {result ? (
          <div className="space-y-2.5 rounded-card border border-kelp/25 bg-kelp-soft p-3.5">
            <p className="text-[0.85rem] text-ink-soft">{preserveAnswerText ? 'Voici ta réponse, avec tes mots et tes signes :' : 'Ton idée est rangée. Voilà ta phrase, avec tes mots :'}</p>
            <p className="text-[1.05rem] font-semibold leading-snug text-ink">{result.assembledSentence}</p>
            {uncertainty ? (
              <p className="text-[0.85rem] text-ink-soft">
                Tu as un doute ({guillemets(uncertainty)}) ? C’est normal. Relis la consigne pour vérifier ton idée.
              </p>
            ) : null}
            <Button variant="secondary" size="sm" onClick={() => onPose(result.assembledSentence, result.rawCapturedIdea)}>
              Poser dans ma réponse
            </Button>
          </div>
        ) : null}
      </div>
    </Card>
  );
}
