'use client';

import { addedDateText } from '@/ui/AddedDate';
import { ActivityPicker } from '@/ui/shell/ActivityPicker';
import { subjectNameOf } from '@/ui/kit/Subject';
import { lessonGradeLabel, type PlayableLesson } from './data';
import { lessonHeading } from './text';
import { lessonHref } from './radar';
import { partLabel } from './lessonParts';

export function LessonPicker({ lessons, statusFor, examFor, createdAt }: {
  createdAt?: ReadonlyMap<string, string>;
  examFor?: (id: string) => string | undefined;
  lessons: PlayableLesson[];
  statusFor: (id: string) => string | undefined;
}) {
  return <ActivityPicker kind="leçon" entries={lessons.map(lesson => ({
    href: lessonHref(lesson.lessonId, examFor?.(lesson.lessonId)),
    subject: lesson.subjectBridgeColor,
    title: lesson.chapterTitle,
    shortTitle: lessonHeading(lesson).main,
    keywords: lesson.subjectLabel,
    added: addedDateText('lesson', createdAt?.get(lesson.lessonId)),
    detail: [subjectNameOf(lesson.subjectBridgeColor, lesson.subjectLabel, true),
      lesson.part && partLabel(lesson.part), lessonGradeLabel(lesson), statusFor(lesson.lessonId)].filter(Boolean).join(' · '),
  }))} />;
}
