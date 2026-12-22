'use client';

import { trapIssue } from '@/shared/agent/question-integrity';
import { MemoryPanel } from '@/ui/memory/MemoryPanel';
import { builtInTrap } from '@/ui/memory/presets';

/**
 * Boucle 2 — « Vrai ou Piège express ». Cinq affirmations, une à la fois.
 * Touches ← (piège) et → (vrai), boutons, ou la voix. Aucune note : un retour bienveillant + l'explication.
 * Le choix est binaire : on ne dit jamais « Presque » (ce n'est pas « presque vrai »), on dit ce qu'il en était.
 */

import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  evaluateSpatialLessonLoopAttempt,
  type TrueOrTrapFlashStatement,
} from '@/engines/scaffolding-6e/spatial-lesson-map';
import { useByAge } from '@/ui/age';
import { isSheetOpen } from '@/ui/bienvenue/keys';
import { cn } from '@/ui/cn';
import { useMotionTokens, useUiSound } from '@/ui/hooks';
import { Button, Card, Eyebrow, ReadAloudButton } from '@/ui/kit';
import { trapSpeech } from './trap-speech';
import { explanationCore } from '@/ui/lib/spokenText';
import type { PlayableLesson } from './data';
import { Feedback } from './parts';
import { usePracticeResult, usePracticeStart } from './practiceFocus';
import { parseVerdictFromSpeech } from './text';
import { VoiceButton } from './VoiceButton';
import { ReferencedStudyDocument } from './StudyDocument';
import { ReadingPassage } from '@/ui/reading/ReadingPassage';

import { trapStop } from './trapReview';
import { firstTrapQuestion, type TrapPractice } from './practiceBookmark';

export interface TrapStats {
  total: number;
  /** Affirmations jugées justes du premier coup (information, pas une note). */
  firstTry: number;
  missedStops?: number[];
}

type Verdict = TrueOrTrapFlashStatement['verdict'];

function TrapStep({
  lesson,
  statement,
  index,
  total,
  standing,
  choice,
  onChoose,
  onNext,
}: {
  lesson: PlayableLesson;
  statement: TrueOrTrapFlashStatement;
  index: number;
  total: number;
  standing: boolean;
  choice: Verdict | null;
  onChoose: (value: Verdict) => void;
  onNext: (firstTry: boolean) => void;
}) {
  const byAge = useByAge();
  const play = useUiSound();
  const imported = lesson.lessonId.startsWith('lecon-agent-');
  const correctVerdict = (verdict: Verdict) => evaluateSpatialLessonLoopAttempt({
    lesson, loopStage: 'LOOP_2_TRUE_OR_TRAP_RADAR', statementId: statement.id,
    userInput: verdict === 'VRAI' ? 'Vrai' : 'Piège',
  }).isSuccess;
  const answer = choice ? { choice, correct: correctVerdict(choice) } : null;
  const [voiceNote, setVoiceNote] = useState('');
  // De la 2e affirmation à la dernière, le focus arrive sur l'affirmation (le bouton « Suivante » vient de disparaître).
  const statementRef = usePracticeStart<HTMLParagraphElement>(index);

  const { resultRef, nextRef } = usePracticeResult(Boolean(answer));
  const truth: Verdict = statement.verdict;
  const feedbackTitle = answer
    ? answer.correct
      ? byAge({ explorateur: trapSpeech.success, aventurier: trapSpeech.success, pilote: trapSpeech.correct })
      : trapSpeech.missed[truth]
    : '';
  // Le titre dit déjà ce qu'il en était quand la réponse est ratée : le corps n'a plus qu'à expliquer.
  const verdictWords = answer?.correct ? trapSpeech.verdict[truth] + ' ' : '';
  const explanation = imported ? statement.explanation : explanationCore(statement.explanation);
  const feedbackBody = `${answer && !answer.correct ? trapSpeech.look + ' ' : ''}${verdictWords}${explanation}`;

  // Le nom du document reste affiché. Seule la consigne générique a un enregistrement.
  const question = [trapSpeech.question, statement.statement];
  if (statement.supportRef) question.push(trapSpeech.support);

  const choose = (choice: Verdict) => {
    if (answer) return;
    if (correctVerdict(choice)) play('step');
    setVoiceNote('');
    onChoose(choice);
  };

  const chooseRef = useRef(choose);
  useEffect(() => {
    chooseRef.current = choose;
  });

  useEffect(() => {
    if (choice) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      // Une feuille est ouverte par-dessus la leçon (respiration, ambiance) : les flèches sont à elle.
      if (isSheetOpen()) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest?.('input, textarea, [data-study-document]')) return;
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        chooseRef.current('PIEGE');
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        chooseRef.current('VRAI');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [choice]);

  return (
    <div className="space-y-6">
      <Card tone="raised" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Eyebrow>
            Affirmation {index + 1} sur {total}
          </Eyebrow>
          <ReadAloudButton text={question} autoRead={!answer} />
        </div>
        <p
          ref={statementRef}
          tabIndex={-1}
          className={cn('scroll-mt-3 reading font-display leading-snug text-ink outline-none', standing ? 'text-[2rem]' : 'text-[1.5rem]', imported && 'whitespace-pre-wrap break-words')}
        >
          <ReadingPassage text={statement.statement} label="Affirmation" />
        </p>
      </Card>

      {!answer && statement.supportRef && (
        <p className="text-[0.95rem] text-ink-soft">Lis le document pour décider si la phrase est vraie.</p>
      )}
      <ReferencedStudyDocument sources={lesson.stopovers} title={statement.supportRef} />
      {answer ? (
        <p className="text-ink-soft">Tu as choisi « {answer.choice === 'PIEGE' ? 'Piège (faux)' : 'Vrai'} ».</p>
      ) : (
        <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 sm:gap-4" role="group" aria-label="Ta réponse">
          <Button size="xl" variant="secondary" hint="←" onClick={() => choose('PIEGE')}>
            Piège (faux)
          </Button>
          <Button size="xl" variant="secondary" hint="→" onClick={() => choose('VRAI')}>
            Vrai
          </Button>
        </div>
      )}

      {!answer ? (
        <div className="space-y-1">
          <VoiceButton
            size="md"
            label="Dis « vrai » ou « faux »"
            onHeard={(text) => {
              const verdict = parseVerdictFromSpeech(text);
              if (verdict) choose(verdict);
              else setVoiceNote('Je n’ai pas compris. Redis « vrai » ou « faux », ou choisis un bouton.');
            }}
          />
          {voiceNote ? <p className="text-[0.92rem] text-ink-soft">{voiceNote}</p> : null}
        </div>
      ) : (
        <div className="space-y-5">
          <div ref={resultRef} tabIndex={-1} className="scroll-my-3">
            <Feedback tone={answer.correct ? 'ok' : 'hint'} title={feedbackTitle}>
              <span className={imported ? 'whitespace-pre-wrap break-words' : undefined}><ReadingPassage text={feedbackBody} label="Explication" /></span>
              <ReadAloudButton text={`${feedbackTitle} ${feedbackBody}`} autoRead={standing} about="l’explication" />
            </Feedback>
          </div>
          <MemoryPanel item={statement.memoryAid ?? (!imported && !lesson.provenance ? builtInTrap(lesson.lessonId, statement.id) : undefined)} />
          <div className="flex justify-end">
            <Button ref={nextRef} variant="primary" size="xl" iconRight={<ArrowRight />} hint="Entrée" onClick={() => onNext(answer.correct)}>
              {index >= total - 1 ? 'Défi suivant' : 'Phrase suivante'}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export function TrapLoop({
  lesson,
  standing,
  bookmark,
  onSave,
  onDone,
}: {
  lesson: PlayableLesson;
  standing: boolean;
  bookmark?: TrapPractice['question'];
  onSave?: (progress: TrapPractice['question']) => void;
  onDone: (stats: TrapStats) => void;
}) {
  const motionTokens = useMotionTokens();
  const statements = lesson.trueOrTrapStatements;
  const usable=statements.filter(s=>!trapIssue(lesson,s));
  const [local, setLocal] = useState(firstTrapQuestion);
  const progress = bookmark ?? local;
  const { index, firstTry, choice } = progress;
  const save = onSave ?? setLocal;
  if (!usable.includes(statements[index])) return <Card>
    <p>Cette phrase doit être vérifiée. On la laisse de côté.</p>
    <Button onClick={()=>{
      if (index>=statements.length-1) onDone({total:usable.length,firstTry,missedStops:progress.missedStops});
      else save({...progress,index:index+1,choice:null});
    }}>Continuer</Button>
  </Card>;

  return (
    <div className="space-y-5">
      <ol className="flex items-center gap-2" aria-label="Avancée des affirmations">
        {statements.map((statement, i) => (
          <li
            key={statement.id}
            aria-current={i === index ? 'step' : undefined}
            className={cn(
              'h-2.5 flex-1 rounded-full transition-colors',
              i < index ? 'bg-kelp' : i === index ? 'bg-accent' : 'bg-bg-deep'
            )}
          >
            <span className="sr-only">Affirmation {i + 1}</span>
          </li>
        ))}
      </ol>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={index}
          initial={{ opacity: 0, x: motionTokens.calm ? 0 : 16 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: motionTokens.base }}
        >
          <TrapStep
            lesson={lesson}
            statement={statements[index]}
            index={index}
            total={statements.length}
            standing={standing}
            choice={choice}
            onChoose={next => save({ ...progress, choice: next })}
            onNext={(wasRight) => {
              const correct = firstTry + (wasRight ? 1 : 0);
              const stop = wasRight ? undefined : trapStop(lesson, statements[index]);
              const missed = stop ? [...progress.missedStops ?? [], stop] : progress.missedStops;
              const stats = { firstTry: correct, ...(missed && {missedStops:missed}) };
              if (index >= statements.length - 1) onDone({ total: usable.length, ...stats });
              else save({ index: index + 1, ...stats, choice: null });
            }}
          />
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
