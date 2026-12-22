'use client';

import { useState } from 'react';
import type { SubjectBridgeColor } from '@/ai/schemas/monoconsigne.schema';
import type { LessonSubject } from '@/shared/agent/college-subjects';
import { selectLessonCover, subjectFromColor } from '@/shared/lesson-covers';
import { cn } from '@/ui/cn';
import { useAssignedCover } from './lessonParts';

export function IllustrationCours({ subject, lessonSubject, coverTheme, chapitre, escale, className, lessonId }: {
  subject: SubjectBridgeColor; lessonSubject?: LessonSubject; coverTheme?: string;
  chapitre: string; escale?: string; className?: string;
  /** Pour reprendre la couverture attribuée à cette leçon parmi les parties de son chapitre. */
  lessonId?: string;
}) {
  const [failed, setFailed] = useState('');
  const assigned = useAssignedCover(lessonId);
  const discipline = lessonSubject ?? subjectFromColor(subject);
  if (!discipline) return null;
  const cover = selectLessonCover(discipline, chapitre, escale, assigned ?? coverTheme);
  const fallback = selectLessonCover(discipline, '');
  const visible = cover.id === failed ? fallback : cover;
  const image = (name: string, light: string) => <img alt="" loading="lazy" decoding="async" width={1080} height={400}
    className={cn('absolute inset-0 size-full object-cover', light)}
    src={`/illustrations/gouache-v1/${name}.webp`}
    onError={visible.id === fallback.id ? undefined : () => setFailed(visible.id)} />;
  return <div aria-hidden="true" data-couverture={visible.id} className={cn('relative aspect-[27/10] w-full overflow-hidden bg-surface', className)}>
    {image(visible.id, visible.night ? 'il-j' : 'lecon-planche-unique')}
    {visible.night && image(visible.night, 'il-n')}
  </div>;
}
