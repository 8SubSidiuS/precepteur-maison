'use client';

import { lessonLanguage } from '@/shared/agent/answer-language';
import { MemoryPanel } from '@/ui/memory/MemoryPanel';
import { lessonItem } from '@/ui/memory/items';

/**
 * Boucle 1 — « Le brouillard qui tombe ». Les mots importants deviennent [ ? ].
 * Réponse unique au clic/à la voix, ou sélection multiple puis validation. Touches 1-5. Une erreur = « Presque » + indice.
 */

import { fogIssue } from '@/shared/agent/question-integrity';
import { FOG_BLANK } from '@/shared/agent/fog';
import { StudyDocument } from '@/ui/lecons/StudyDocument';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Lightbulb } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { evaluateSpatialLessonLoopAttempt } from '@/engines/scaffolding-6e/spatial-lesson-map';
import { useAgeUi, useByAge } from '@/ui/age';
import { isSheetOpen } from '@/ui/bienvenue/keys';
import { cn } from '@/ui/cn';
import { useMotionTokens, useUiSound } from '@/ui/hooks';
import { Button, Card, Eyebrow, ReadAloudButton } from '@/ui/kit';
import { spokenJoin } from '@/ui/lib/spokenText';
import { useUnivers } from '@/ui/univers';
import { fogChoices, fogFeedback, fogHint, type PlayableLesson } from './data';
import { choiceIndexFromKey, Feedback } from './parts';
import { usePracticeResult, usePracticeStart } from './practiceFocus';
import { fogQuestion, stopKeywordSegments, stopoverTitle } from './text';
import { ImageEtude } from '@/ui/illustrations/etudes/Planche';
import { peintureEscale } from './EtudeEscale';
import { VoiceButton } from './VoiceButton';
import { ReadingPassage } from '@/ui/reading/ReadingPassage';
import { ReadingText } from '@/ui/reading/ReadingText';

import { firstFogQuestion, type FogPractice } from './practiceBookmark';

export type FogStats = FogPractice['fog'];

interface Message {
  tone: 'ok' | 'hint';
  title: string;
  body?: string;
  /** Seuls les extraits scolaires publiés sont lus, jamais une transcription du micro. */
  voice?: readonly string[];
  forSelection?: boolean;
}

function FogChip() {
  return (
    <span className="mx-0.5 inline-block rounded-md bg-bg-deep px-2 py-0.5 align-baseline font-semibold tracking-[0.18em] text-ink-faint">
      <span aria-hidden="true">{FOG_BLANK}</span>
      <span className="sr-only">mot caché</span>
    </span>
  );
}

function FogStep({
  lesson,
  stopIndex,
  standing,
  isLast,
  progress,
  onChange,
  onSolved,
}: {
  lesson: PlayableLesson;
  stopIndex: number;
  standing: boolean;
  isLast: boolean;
  progress: FogPractice['question'];
  onChange: (progress: FogPractice['question']) => void;
  onSolved: (shown: boolean) => void;
}) {
  const stop = lesson.stopovers[stopIndex];
  const peinture = peintureEscale(lesson, stopIndex);
  const { maxChoices } = useAgeUi();
  const byAge = useByAge();
  const univers = useUnivers();
  const play = useUiSound();
  const motionTokens = useMotionTokens();
  const imported = lesson.lessonId.startsWith('lecon-agent-');
  const { failures } = progress;
  const [heard, setHeard] = useState<{ text: string; progress: FogPractice['question'] }>();
  // De la 2e escale à la dernière, le focus arrive sur la question (le bouton « Escale suivante » vient de disparaître).
  const passageRef = useRef<HTMLDivElement>(null);
  const questionRef = usePracticeStart<HTMLHeadingElement>(stopIndex);

  const choices = useMemo(
    () => fogChoices(lesson, stop, Math.min(4, Math.max(3, maxChoices))),
    [lesson, stop, maxChoices]
  );
  const segments = useMemo(() => stopKeywordSegments(lesson, stop), [stop, lesson]);
  const question = imported ? stop.fogQuestionPrompt : fogQuestion(stop.fogQuestionPrompt);
  const answers = stop.expectedFogAnswers ?? [stop.expectedFogAnswer];
  const multiple = answers.length > 1;
  // Le nombre de propositions visibles peut changer avec les réglages d’âge.
  const selected = progress.selected.filter(choice => choices.includes(choice));
  const picked = progress.picked.filter(choice => choices.includes(choice) && !answers.includes(choice));
  const feedback = progress.feedback === 'retry' && selected.length !== progress.selected.length ? 'none' : progress.feedback;
  const shown = feedback === 'revealed';
  const solved = shown || feedback === 'solved';
  const answerText = multiple ? `Les bonnes réponses : ${answers.join(' ; ')}.` : `C’était « ${stop.expectedFogAnswer} ».`;
  let message: Message | null = null;
  if (shown) {
    message = { tone: 'hint', title: 'Voici la réponse', body: imported
      ? `${answerText} Relis le passage. Qu’est-ce qui t’aide à comprendre cette réponse ?` : answerText,
      voice: imported ? answers : undefined };
  } else if (solved) {
    const title = byAge({ explorateur: 'Bravo, tu as trouvé !', aventurier: 'Bonne réponse !', pilote: 'Correct.' });
    message = { tone: 'ok', title, body: answerText, voice: imported ? [title, ...answers] : undefined };
  } else if (feedback === 'hint') {
    const hint = fogHint(lesson, stop);
    message = { tone: 'hint', title: univers.helpLabel, body: hint, voice: imported ? [hint] : undefined };
  } else if (feedback === 'retry') {
    let retry = 'Essaie encore.'
    if (multiple) {
      const extra = selected.some(choice => !answers.includes(choice));
      const missing = answers.some(choice => !selected.includes(choice));
      if (extra && missing) retry = 'Vérifie les cases cochées et celles qui restent à cocher.';
      else if (extra) retry = 'Tu as coché trop de réponses. Regarde lesquelles garder.';
      else retry = 'Tes choix sont justes. Cherche ce qu’il reste à cocher.';
    }
    const prefix = heard?.progress === progress ? `J’ai entendu « ${heard.text} ». ` : '';
    const choice = multiple ? selected.find(c => !answers.includes(c)) : picked.at(-1);
    const specific = heard?.progress === progress ? undefined : fogFeedback(lesson, stop, choice);
    const hint = specific ?? fogHint(lesson, stop);
    message = { tone: 'hint', title: retry, body: prefix + hint, forSelection: multiple,
      voice: imported || prefix ? [hint] : undefined };
  }
  const toggle = (value: string) => {
    if (solved) return;
    onChange({ ...progress, selected: selected.includes(value) ? selected.filter(v => v !== value) : [...selected, value],
      feedback: feedback === 'retry' ? 'none' : feedback });
  };

  const { resultRef, nextRef } = usePracticeResult(solved);

  const attempt = (value: string, spoken: boolean, selection?: string[]) => {
    if (solved) return;
    const result = evaluateSpatialLessonLoopAttempt({
      lesson,
      loopStage: 'LOOP_1_FOG_DROP',
      stopoverNumber: stop.stopoverNumber,
      userInput: value,
      ...(multiple ? { selectedAnswers: selection ?? [] } : {}),
    });
    if (result.isSuccess) {
      play('step');
      onChange({ ...progress, feedback: 'solved' });
      return;
    }
    const next = { ...progress, feedback: 'retry' as const, failures: failures + 1,
      picked: !spoken && !multiple ? [...picked, value] : picked };
    if (spoken) setHeard({ text: value, progress: next });
    onChange(next);
  };

  const attemptRef = useRef<(value: string) => void>(() => undefined);
  useEffect(() => {
    attemptRef.current = value => multiple ? toggle(value) : attempt(value, false);
  });

  useEffect(() => {
    if (solved) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.repeat && multiple) return;
      // Une feuille est ouverte par-dessus la leçon (respiration, ambiance) : les chiffres sont à elle.
      if (isSheetOpen()) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest?.('input, textarea, [data-study-document], [data-fog-reading]')) return;
      const index = choiceIndexFromKey(event.key);
      if (index === null) return;
      const choice = choices[index];
      if (!choice || picked.includes(choice)) return;
      event.preventDefault();
      attemptRef.current(choice);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [solved, choices, picked, multiple]);

  const revealed = solved;
  const visibleText = segments.map((segment) => !segment.keyword || revealed ? segment.text : FOG_BLANK).join('');

  return (
    <div className="grid items-start gap-4 lg:grid-cols-2 lg:gap-6">
      <div ref={passageRef} tabIndex={-1} className="order-2 min-w-0 scroll-mt-24 lg:order-1">
        <Card tone="raised" className="space-y-3">
          <Eyebrow className={imported ? 'normal-case' : undefined}>
            Escale {stopIndex + 1} sur {lesson.stopovers.length} · {imported ? stop.title : stopoverTitle(stop.title)}
          </Eyebrow>
          {peinture && <div className="planche-brume" data-revele={revealed} aria-hidden="true"><ImageEtude nom={peinture} /></div>}
          <p className={cn('reading leading-relaxed text-ink', standing ? 'text-[1.5rem]' : 'text-[1.15rem]', imported && 'whitespace-pre-wrap break-words')}>
            <ReadingPassage compact text={visibleText} label="Leçon à compléter"><ReadingText text={stop.visibleSummary}>{(render) => {
              let at = 0;
              return segments.map((segment, index) => {
              const start = at;
              at += segment.text.length;
              if (!segment.keyword) return <span key={index}>{render(start, at)}</span>;
              return revealed ? (
                <motion.mark
                  key={index}
                  initial={{ opacity: 0, y: motionTokens.calm ? 0 : 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: motionTokens.base, delay: motionTokens.calm ? 0 : index * 0.04 }}
                  className="rounded-md bg-kelp-soft px-1.5 py-0.5 font-semibold text-ink"
                >
                  {render(start, at)}
                </motion.mark>
              ) : (
                <FogChip key={index} />
              );
            });
            }}</ReadingText></ReadingPassage>
          </p>
          <Button size="sm" variant="ghost" className="lg:hidden" onClick={() => questionRef.current?.focus()}>Retour à la question</Button>
        </Card>
      </div>

      <div className="order-1 min-w-0 space-y-3 lg:order-2">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h3
            ref={questionRef}
            tabIndex={-1}
            aria-label={question}
            className={cn('scroll-mt-3 reading font-display text-ink outline-none', standing ? 'text-[1.7rem]' : 'text-[1.3rem]', imported && 'whitespace-pre-wrap break-words')}
          >
            <ReadingPassage text={question} label="Question de la leçon" />
          </h3>
          <ReadAloudButton text={question} language={stop.questionLanguage} autoRead={!message} />
          <Button size="sm" variant="soft" className="lg:hidden" onClick={() => {
            passageRef.current?.focus({preventScroll:true});
            passageRef.current?.scrollIntoView?.({block:'start'});
          }}>Voir le passage</Button>
        </div>
        {stop.support && <StudyDocument key={stopIndex} workKey={lesson.lessonId + "/" + stop.stopoverNumber} support={stop.support} />}

        {!solved && (
          <>
            <p className="text-[0.95rem] text-ink-soft">
              {multiple ? 'Coche toutes les bonnes réponses, puis valide.' : 'Choisis une réponse.'}
            </p>
            <div className="grid gap-3 sm:grid-cols-2" role="group" aria-label="Propositions">
              {choices.map((choice, index) => multiple ? (
                <label key={choice} className={cn('flex min-h-14 cursor-pointer items-center gap-3 rounded-btn border-2 border-line bg-raised p-4 text-ink', selected.includes(choice) && 'border-accent')}>
                  <input type="checkbox" aria-label={choice} checked={selected.includes(choice)}
                    onChange={() => toggle(choice)} className="size-5 shrink-0 accent-accent" />
                  <span className="min-w-0 break-words"><ReadingText text={choice} /></span>
                  <kbd aria-hidden="true" className="ml-auto hidden shrink-0 text-sm text-ink-soft sm:inline">{index + 1}</kbd>
                </label>
              ) : (
                <Button key={choice} variant="secondary" size="lg" hint={String(index + 1)} aria-label={choice}
                  disabled={picked.includes(choice)} onClick={() => attempt(choice, false)} className="justify-start text-left">
                  <ReadingText text={choice} />
                </Button>
              ))}
            </div>
            {multiple && (
              <Button variant="primary" size="lg" disabled={!selected.length || Boolean(message?.forSelection)}
                onClick={() => attempt('', false, selected)}>Valider mes réponses</Button>
            )}
            <div className="flex flex-wrap items-start gap-x-6 gap-y-2">
              {!multiple && <VoiceButton language={lessonLanguage(stop,lesson.subjectBridgeColor)} onHeard={(text) => attempt(text, true)} size="md" />}
              <Button
                variant="ghost"
                size="sm"
                icon={<Lightbulb />}
                title={univers.helpMeaning}
                disabled={Boolean(message?.forSelection) || feedback === 'hint'}
                onClick={() => onChange({ ...progress, feedback: 'hint', hintUsed: true })}
              >
                {univers.helpLabel}
              </Button>
              {failures >= 2 && (
                <Button variant="ghost" size="sm" onClick={() => onChange({ ...progress, feedback: 'revealed' })}>
                  Montre-moi la réponse
                </Button>
              )}
            </div>
          </>
        )}

        <div ref={resultRef} tabIndex={-1} className="min-h-[3.5rem] scroll-my-3">
          <AnimatePresence key={solved ? 'answer' : 'hint'} mode="wait" initial={false}>
            {message ? (
              <motion.div
                key={`${message.title}-${message.body}`}
                initial={motionTokens.calm ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: motionTokens.fast }}
              >
                <Feedback tone={message.tone} title={message.title}>
                  <span className={imported ? 'whitespace-pre-wrap' : undefined}>{message.body ? <ReadingPassage text={message.body} label="Explication" /> : null}</span>
                  <ReadAloudButton text={message.voice ?? spokenJoin(message.title, message.body)} autoRead={standing} about="l’explication" />
                </Feedback>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>

        {solved && <MemoryPanel item={lessonItem(lesson, stop)} />}

        {imported && (shown || (!solved && (message?.tone === 'hint' || failures > 0))) && (
          <details data-fog-reading="" className="rounded-card border border-line bg-raised px-4">
            <summary className="tap cursor-pointer py-3 font-medium">Relire le passage de la leçon</summary>
            <div className="space-y-3 pb-4">
              <p className="reading whitespace-pre-wrap break-words"><ReadingPassage text={stop.visibleSummary} label="Passage de la leçon" /></p>
              <ReadAloudButton text={stop.visibleSummary} about="le passage de la leçon" />
            </div>
          </details>
        )}

        {solved ? (
          <div className="flex justify-end">
            <Button ref={nextRef} variant="primary" size="xl" iconRight={<ArrowRight />} hint="Entrée" onClick={() => onSolved(shown)}>
              {isLast ? 'Défi suivant' : 'Escale suivante'}
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function FogLoop({
  lesson,
  standing,
  bookmark,
  onSave,
  onDone,
}: {
  lesson: PlayableLesson;
  standing: boolean;
  bookmark?: Pick<FogPractice, 'fog' | 'question'>;
  onSave?: (next: Pick<FogPractice, 'fog' | 'question'>) => void;
  onDone: (stats: FogStats) => void;
}) {
  const motionTokens = useMotionTokens();
  const [local, setLocal] = useState<Pick<FogPractice, 'fog' | 'question'>>({ fog: { found: 0, shown: 0 }, question: firstFogQuestion });
  const { fog, question } = bookmark ?? local;
  const save = onSave ?? setLocal;
  const index = fog.found + fog.shown + (fog.skipped ?? 0);
  const total = lesson.stopovers.length;
  if (fogIssue(lesson,lesson.stopovers[index])) return <Card>
    <p>Cette question doit être vérifiée. Tu peux passer sans perdre de point.</p>
    <Button onClick={()=>{
      const next={...fog,skipped:(fog.skipped ?? 0)+1};
      if (index>=total-1) onDone(next);
      else save({fog:next,question:firstFogQuestion});
    }}>Continuer</Button>
  </Card>;

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={index}
        initial={{ opacity: 0, x: motionTokens.calm ? 0 : 16 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0 }}
        transition={{ duration: motionTokens.base }}
      >
        <FogStep
          lesson={lesson}
          stopIndex={index}
          standing={standing}
          isLast={index === total - 1}
          progress={question}
          onChange={next => save({ fog, question: next })}
          onSolved={(shown) => {
            const next: FogStats = { ...fog, found: fog.found + (shown ? 0 : 1), shown: fog.shown + (shown ? 1 : 0) };
            const reason = shown ? 'shown' : question.failures ? 'retry' : question.hintUsed ? 'hint' : 'independent';
            next.review = [...fog.review ?? [], { stop: lesson.stopovers[index].stopoverNumber, reason,
              ...(!shown && {method:'choice' as const}) }];
            if (index >= total - 1) onDone(next);
            else save({ fog: next, question: firstFogQuestion });
          }}
        />
      </motion.div>
    </AnimatePresence>
  );
}
