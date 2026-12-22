'use client';

/**
 * Trois défis, avec agrandissement et micro facultatifs.
 */

import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeftRight, CloudFog, Repeat2 } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { useByAge } from '@/ui/age';
import { useEnterKey } from '@/ui/bienvenue/keys';
import { cn } from '@/ui/cn';
import { useMotionTokens } from '@/ui/hooks';
import { Button, Card, CompanionSays, Toggle } from '@/ui/kit';
import type { PlayableLesson } from './data';
import { FogLoop, type FogStats } from './FogLoop';
import { StageHeading, WRAPPING_SPEECH } from './parts';
import { RoleLoop } from './RoleLoop';
import { afterTraps } from './trapReview';
import { TrapLoop, type TrapStats } from './TrapLoop';
import { ReadingPassage } from '@/ui/reading/ReadingPassage';
import { roleRevision } from './resumePoint';
import { emptyRoleAnswer, useLessonProgress } from './useLessonProgress';

import { currentPractice, firstFogQuestion, firstTrapQuestion, type PracticeBookmark } from './practiceBookmark';

export interface AncrageStats {
  fog: FogStats;
  trap: TrapStats;
  corrected: boolean;
  roleProgress?: 'hint' | 'model';
}

type Step = 'intro' | 'fog' | 'trap' | 'roles';

const LOOPS: Array<{ step: Exclude<Step, 'intro'>; title: string; summary: string; icon: ReactNode }> = [
  { step: 'fog', title: 'Retrouve les bonnes réponses', summary: 'Choisis la ou les bonnes réponses à chaque question.', icon: <CloudFog /> },
  { step: 'trap', title: 'Vrai ou piège ?', summary: 'Dis si la phrase est vraie ou fausse.', icon: <ArrowLeftRight /> },
  { step: 'roles', title: 'Corrige mon erreur', summary: 'Je dis une phrase fausse : à toi de la corriger.', icon: <Repeat2 /> },
];

function LoopPips({ current }: { current: Step }) {
  const currentIndex = LOOPS.findIndex((loop) => loop.step === current);
  return (
    <ol className="sr-only" aria-label="Les trois défis">
      {LOOPS.map((loop, index) => (
        <li
          key={loop.step}
          aria-current={index === currentIndex ? 'step' : undefined}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-chip px-3 py-1.5 text-[0.8rem] font-medium [&>svg]:size-4',
            index === currentIndex
              ? 'bg-accent text-on-accent'
              : index < currentIndex
                ? 'bg-kelp-soft text-ink'
                : 'bg-bg-deep/70 text-ink-faint'
          )}
        >
          {loop.icon}
          <span className={cn(index !== currentIndex && 'hidden sm:inline')}>{loop.title}</span>
        </li>
      ))}
    </ol>
  );
}

export function AncrageStage({
  lesson,
  tempsLabel,
  onDone,
  persistPractice = false,
}: {
  lesson: PlayableLesson;
  tempsLabel: string;
  onDone: (stats: AncrageStats) => void;
  persistPractice?: boolean;
}) {
  const byAge = useByAge();
  const motionTokens = useMotionTokens();
  const [localStep, setStep] = useState<Step>('intro');
  const [localStanding, setStanding] = useState(false);
  const [stats, setStats] = useState<{ fog?: FogStats; trap?: TrapStats }>({});
  const id = lesson.lessonId;
  const revision = useMemo(() => persistPractice ? roleRevision(lesson) : undefined, [lesson, persistPractice]);
  const saved = useLessonProgress(s => persistPractice && s.resume[id] === 'ancrage' ? s.roles[id] : undefined);
  const checkpoint = saved && saved.revision === revision ? saved : undefined;
  const savedPractice = useLessonProgress(s => persistPractice && s.resume[id] === 'ancrage' ? s.practice[id] : undefined);
  const practice = currentPractice(lesson, revision, savedPractice);
  const step = checkpoint ? 'roles' : practice?.step ?? localStep;
  const standing = checkpoint?.standing ?? practice?.standing ?? localStanding;

  // À l'accueil de l'ancrage, Entrée lance la première boucle (ensuite, chaque boucle a ses propres touches).
  const savePractice = (next: PracticeBookmark) => useLessonProgress.getState().savePractice(id, savedPractice, saved, next);
  const start = () => {
    if (revision) savePractice({ revision, standing, step: 'fog', fog: { found: 0, shown: 0 }, question: firstFogQuestion });
    else setStep('fog');
  };
  useEnterKey(start, step === 'intro');

  const loopIndex = LOOPS.findIndex((loop) => loop.step === step);
  const heading =
    step === 'intro'
      ? { eyebrow: tempsLabel, title: 'Trois défis pour t’entraîner' }
      : { eyebrow: `Défi ${loopIndex + 1} sur ${LOOPS.length}`, title: LOOPS[loopIndex].title };

  const withDocuments = lesson.stopovers.some(s => s.support);
  const intro = 'Si tu hésites, demande un indice.' +
    (withDocuments ? ' Tu peux consulter le document de la question.' : '') +
    (persistPractice ? ' Après une pause, tu retrouveras ta question.' : '');

  return (
    <div className={step === 'fog' ? 'space-y-3' : 'space-y-6'}>
      <StageHeading key={step} eyebrow={heading.eyebrow} title={heading.title} />
      {step !== 'intro' ? <LoopPips current={step} /> : null}

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={step}
          initial={{ opacity: 0, y: motionTokens.calm ? 0 : 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: motionTokens.base }}
        >
          {step === 'intro' ? (
            <div className="space-y-6">
              <CompanionSays autoRead mood="ecoute" text={intro} className={WRAPPING_SPEECH}>
                <ReadingPassage text={intro} label="Consigne des défis" />
              </CompanionSays>

              <Button variant="primary" size="xl" sound="whoosh" hint="Entrée" onClick={start}>
                {byAge({ explorateur: 'Je commence', aventurier: 'Commencer le premier défi', pilote: 'Commencer les défis' })}
              </Button>
              <Card tone="plain" className="p-3 sm:p-4">
                <Toggle checked={standing} onChange={setStanding} label="Agrandir les questions" />
              </Card>
              <details className="child-options">
                <summary>Voir les trois défis</summary>
                <ul className="grid gap-3 sm:grid-cols-3" aria-label="Ce qui t’attend">
                  {LOOPS.map((loop, index) => (
                    <li key={loop.step} className="flex items-start gap-3 rounded-card border border-line/70 bg-surface px-4 py-3">
                      <span aria-hidden="true" className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-ink [&>svg]:size-5">
                        {loop.icon}
                      </span>
                      <span className="min-w-0 space-y-0.5 text-[0.95rem] font-medium text-ink">
                        <span className="block text-[0.72rem] font-semibold uppercase tracking-[0.12em] text-ink-faint">Défi {index + 1}</span>
                        <span className="block leading-snug">{loop.title}</span>
                        <span className="block text-[0.84rem] font-normal leading-snug text-ink-soft">{loop.summary}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            </div>
          ) : null}

          {step === 'fog' ? (
            <FogLoop
              lesson={lesson}
              standing={standing}
              bookmark={practice?.step === 'fog' ? practice : undefined}
              onSave={practice?.step === 'fog' ? next => savePractice({ ...practice, ...next }) : undefined}
              onDone={(fog) => {
                if (practice?.step === 'fog') {
                  savePractice({ ...practice, step: 'trap', fog, question: firstTrapQuestion });
                  return;
                }
                setStats((prev) => ({ ...prev, fog }));
                setStep('trap');
              }}
            />
          ) : null}

          {step === 'trap' ? (
            <TrapLoop
              lesson={lesson}
              standing={standing}
              bookmark={practice?.step === 'trap' ? practice.question : undefined}
              onSave={practice?.step === 'trap' ? question => savePractice({ ...practice, question }) : undefined}
              onDone={(trap) => {
                if (practice?.step === 'trap') {
                  useLessonProgress.getState().saveRole(id, saved, {
                    revision: practice.revision, standing, fog: afterTraps(practice.fog, trap.missedStops), trap, answer: emptyRoleAnswer,
                  }, practice);
                  return;
                }
                setStats((prev) => ({ ...prev, fog: prev.fog && afterTraps(prev.fog, trap.missedStops), trap }));
                setStep('roles');
              }}
            />
          ) : null}

          {step === 'roles' ? (
            <RoleLoop
              lesson={lesson}
              standing={standing}
              bookmark={checkpoint?.answer}
              onSave={checkpoint ? answer => {
                useLessonProgress.getState().saveRole(id, checkpoint, { ...checkpoint, answer });
              } : undefined}
              onDone={(corrected, afterHint) => {
                if (checkpoint && useLessonProgress.getState().roles[id] !== checkpoint) return;
                onDone({
                  fog: checkpoint?.fog ?? stats.fog ?? { found: 0, shown: 0 },
                  trap: checkpoint?.trap ?? stats.trap ?? { total: lesson.trueOrTrapStatements.length, firstTry: 0 },
                  corrected,
                  ...(afterHint ? {roleProgress:'hint' as const} :
                    checkpoint?.answer.hadFeedback && checkpoint.answer.sawModel && checkpoint.answer.screen === 'solved'
                      ? {roleProgress:'model' as const} : {}),
                });
              }}
            />
          ) : null}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
