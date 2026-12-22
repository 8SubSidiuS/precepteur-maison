'use client';

import Link from 'next/link';
import type { HomeworkItem } from '@/shared/family-homework';
import { ArrowRight, BookOpen } from 'lucide-react';
import { SubjectDot } from '@/ui/kit/Subject';
import { useToolDraftStore } from '@/ui/outils/useToolDraft';
import { daysBetweenIsoDays } from '@/engines/daily-life/day-clock';
import { useEveningPlan } from './plan';
import { gameKey, isIsland } from './game';
import { PikoDoor } from './PikoDoor';

export function PikoInvitation({ board, gameOnly }: { board?: HomeworkItem[]; gameOnly?: boolean }) {
  const plan = useEveningPlan(board);
  return gameOnly && plan.task ? null : <Invitation plan={plan} board={board} />;
}

export function Invitation({ plan: { task, loaded, day, stale }, board }: {
  plan: ReturnType<typeof useEveningPlan>; board?: HomeworkItem[];
}) {
  const saved = useToolDraftStore(s => s.drafts[gameKey]);
  if (!loaded || (stale && !task) || (board && task) || task?.href.startsWith('/missions/')) return null;
  if (!task) {
    const island = isIsland(saved) ? saved : undefined;
    const levels = island?.levels;
    if (island?.school?.draft && !island.draft && !levels?.draft) return <PikoDoor entry="school" />;
    const ball = island?.school?.saved?.day;
    if (ball && !island?.draft && !levels?.draft && daysBetweenIsoDays(ball, day) === 1 &&
        (island?.lastBuild ?? '') <= ball && (levels?.saved[0]?.day ?? '') <= ball) return <PikoDoor entry="duo" />;
    if (levels && !island?.draft && (levels.draft || (levels.saved[0]?.day ?? '') > (island?.lastBuild ?? ''))) {
      return <PikoDoor entry="levels" />;
    }
    if (!island?.draft && island?.lastBuild !== day && island?.album[0]?.audition) return <PikoDoor entry="audition" />;
    const entry = island?.draft ? 'resume' : island?.lastBuild === day ? 'play' : island?.built ? 'extend' : 'create';
    return <PikoDoor entry={entry} />;
  }
  return <Link href={task.href} prefetch={false}
    className="task-invitation press flex items-center gap-3 rounded-card border border-kelp/30 bg-kelp-soft p-4 text-ink hover:border-kelp">
    {task.subjectBridgeColor ? <SubjectDot subject={task.subjectBridgeColor} size={48} /> :
      <BookOpen className="size-8 shrink-0" aria-hidden />}
    <div className="min-w-0 flex-1">
      <h2 className="text-lg">{task.kind === 'leçon' ? 'Ta prochaine leçon' : 'Ton prochain devoir'}</h2>
      <p className="text-[.94rem] text-ink-soft">{task.hint && task.hint.label + ' · '}{task.title}</p>
    </div>
    <ArrowRight aria-hidden className="size-6 shrink-0" />
  </Link>;
}
