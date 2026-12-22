'use client';

import { Zap } from 'lucide-react';
import type { Echo20sFlashChallenge } from '@/engines/daily-life/echo-scheduler';
import { Button, Card, Chip, SubjectBadge, subjectFromLabel } from '@/ui/kit';
import { plural } from '../text';

/** « Une idée vue hier. », « Une idée vue il y a 3 jours. » */
const seenAgo = (days: number) => `Une idée vue ${days === 1 ? 'hier' : `il y a ${plural(days, 'jour')}`}.`;

/** Au plus une « question éclair » à la fois : un truc vu il y a quelques jours, un clic. */
export function EchoDueCard({ echo, onOpen }: { echo: Echo20sFlashChallenge; onOpen: () => void }) {
  const lessonTitle = echo.sourceLessonId?.startsWith('lecon-agent-') && echo.sourceTitleFr;
  return (
    <Card tone="lilac" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Chip tone="plain" icon={<Zap />} className="bg-raised/70" wrap>
          Question éclair
        </Chip>
        <SubjectBadge subject={subjectFromLabel(echo.subject)} ownLabel={echo.subjectLabel} short />
      </div>
      <p className="font-semibold leading-snug text-ink">
        {lessonTitle || echo.practice?.notion || seenAgo(echo.daysSinceInitialLearning)}
      </p>
      {lessonTitle && echo.practice && lessonTitle !== echo.practice.notion && <p className="text-sm text-ink-soft">{echo.practice.notion}</p>}
      <p className="text-[0.88rem] text-ink-soft">{echo.practice ? seenAgo(echo.daysSinceInitialLearning) : lessonTitle ? 'Réponds à une petite question sur cette leçon.' : 'Réponds de mémoire à une petite question.'}</p>
      <Button variant="secondary" size="sm" className="mt-auto self-start" onClick={onOpen}>
        Essayer
      </Button>
    </Card>
  );
}
