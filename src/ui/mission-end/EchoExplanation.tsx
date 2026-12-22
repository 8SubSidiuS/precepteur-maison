'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { Lightbulb } from 'lucide-react';
import type { Echo20sFlashChallenge } from '@/engines/daily-life/echo-scheduler';
import { shownCard, previousExample } from '@/engines/daily-life/recall-series';
import { Button, Card, ReadAloudButton } from '@/ui/kit';
import { StudyDocument } from '@/ui/lecons/StudyDocument';
import { RecallHint, RecallQuestion, revealHint } from '@/ui/memory/RecallHint';
import { ApplyIdea } from '@/ui/memory/ApplyIdea';
import { RetryGuidance } from './RetryGuidance';
import { CompareAttempts } from '@/ui/memory/CompareAttempts';
import { DemonstrationPanel } from '@/ui/memory/Demonstration';
import { MemoryPanel } from '@/ui/memory/MemoryPanel';
import type { MemoryItem } from '@/ui/memory/items';

// La relecture ne déclenche ni réponse, ni indice compté, ni nouvelle échéance.
export function EchoExplanation({
  echo,
  question,
  answer,
  review,
  memory,
  quiet,
  today,
  onDone,
}: {
  echo: Echo20sFlashChallenge;
  question: string;
  answer: string;
  review: Echo20sFlashChallenge['lessonReview'];
  memory?: MemoryItem;
  quiet: boolean;
  today: string;
  onDone?: () => void;
}) {
  const archived = echo.promotedOnIso !== today;
  const [uncovered, uncover] = useState(false);
  const [hint, help] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const correction = useRef<HTMLParagraphElement>(null);
  const card = !quiet ? shownCard(echo) : undefined;
  const visible = !archived || uncovered;
  const pair = card && visible ? previousExample(echo) : undefined;
  const panel = useRef<HTMLElement>(null);
  const clue = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    (uncovered ? correction : title).current?.focus();
  }, [uncovered]);
  useLayoutEffect(() => {
    if (hint && !visible && panel.current && clue.current) revealHint(panel.current, clue.current);
  }, [hint, visible]);
  return (
    <section ref={panel} className="space-y-4 [overflow-wrap:anywhere]" aria-label="Explication de la question">
      <h3
        ref={title}
        tabIndex={-1}
        className="reading whitespace-pre-wrap text-[1.2rem] font-semibold outline-none"
      >
        <RecallQuestion question={question} clue={hint && !visible ? card : undefined} />
      </h3>
      {review?.support && <StudyDocument support={review.support} />}
      {!visible ? (
        <>
          {!hint && <p className="text-ink-soft">Essaie de répondre dans ta tête, si tu veux.</p>}
          <ReadAloudButton language={echo.questionLanguage} text={question} about="la question" />
          {hint && card?.hint && (
            <div ref={clue} role="status" className="space-y-2 rounded-btn bg-hint-soft p-3">
              <RecallHint card={card} />
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => uncover(true)}>
              Voir l’explication
            </Button>
            {card?.hint && (
              <Button
                variant="secondary"
                icon={<Lightbulb />}
                aria-expanded={hint}
                onClick={() => help(!hint)}
              >
                {hint ? 'Cacher l’indice' : 'Un indice'}
              </Button>
            )}
          </div>
        </>
      ) : (
        <>
          <Card tone="tinted" className="space-y-3 max-sm:px-3">
            <p ref={correction} tabIndex={-1} className="reading scroll-mt-12 text-lg font-bold outline-none">
              {answer}
            </p>
            {review && <p className="reading whitespace-pre-wrap">{review.summary}</p>}
            <ReadAloudButton
              partLanguages={[echo.questionLanguage,echo.answerLanguage]}
              text={[question, answer, ...(review ? [review.summary] : [])]}
              about="la question et sa solution"
            />
            {card && <DemonstrationPanel model={card.demonstration} />}
            {card && !echo.solutionOnIso && <RetryGuidance echo={echo} />}
            {pair && card && <CompareAttempts current={card} archived={archived} {...pair} />}
            {card && <ApplyIdea item={card} />}
            <MemoryPanel item={memory} />
          </Card>
          {echo.solutionOnIso === today && (
            <p role="status" className="text-sm text-ink-soft">
              Tu as regardé la solution sans répondre. Tu pourras réessayer dès demain.
            </p>
          )}
          {onDone && (
            <Button onClick={onDone} variant="primary">
              Fermer l’explication
            </Button>
          )}
        </>
      )}
    </section>
  );
}
