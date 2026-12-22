import Link from 'next/link';
import { BookOpen, Clock3, NotebookPen, Sprout, Undo2, Zap } from 'lucide-react';
import { SubjectDot } from '@/ui/kit/Subject';
import type { Task } from './plan';

function workMinutes(tasks: Task[]) {
  if (!tasks.length || tasks.some(t => !t.minutes)) return null;
  return tasks.reduce((sum, t) => sum + (t.minutes ?? 0), 0);
}

export function WorkTime({ tasks, quiet }: { tasks: Task[]; quiet: boolean }) {
  const total = workMinutes(tasks);
  if (!total || quiet) return null;
  return <span className="inline-flex items-center gap-1.5 rounded-chip bg-cap-soft px-3 py-1.5 text-sm font-medium text-ink">
    <Clock3 className="size-4" aria-hidden /> Environ {total} min en tout
  </span>;
}

export function EveningTrail({ tasks, quiet, review, stale, revision, choices = [] }: {
  choices?: Array<{href:string;subject:string;title:string;minutes:number;days?:number}>;
  revision?: {href:string;subject:string;minutes?:number};
  tasks: Task[]; quiet: boolean; review?: string; stale: boolean;
}) {
  const chooseOne = choices.length > 1;
  const chooser = chooseOne && <details className="text-sm">
    <summary className="tap cursor-pointer py-3 font-semibold text-kelp">{choices.every(c=>c.days===1) ? 'Contrôles demain' : 'Ce soir'} · Choisir une révision si tu veux</summary>
    <ul className="divide-y divide-line">{choices.map(c=><li key={c.href}>
      <Link href={c.href} prefetch={false} className="tap flex items-center justify-between gap-3 py-2 underline">
        <span className="min-w-0 [overflow-wrap:anywhere]">{c.subject} · {c.title}</span>
        {!quiet && <span className="shrink-0">{c.minutes} min</span>}
      </Link>
    </li>)}</ul>
  </details>;
  if (!tasks.length) return chooser ? <div className="mx-5 sm:mx-6">{chooser}</div> : null;
  const resume = !quiet && tasks[0].hint?.urgent ? tasks.slice(1).find(t => t.started) : undefined;
  const later = tasks.slice(1).filter(t => t !== resume);
  const laterOn = quiet ? later.filter(t=>!t.hint?.urgent && !t.examId && !t.started) : [];
  const renderTasks = (rows:Task[]) => rows.map(({ title, kind, minutes, hint, href, subjectBridgeColor }, i) => {
      const Icon = kind === 'leçon' ? BookOpen : NotebookPen;
      return <li key={i}>
        <Link data-page-stop={title} prefetch={false} href={href} className="tap flex items-center gap-2.5 py-1 text-ink">
          {subjectBridgeColor ? <SubjectDot subject={subjectBridgeColor} size={34} /> : <Icon aria-hidden className="size-4 shrink-0 text-ink-soft" />}
          <span className="min-w-0 flex-1 text-[.94rem] leading-snug [overflow-wrap:anywhere]">
            <span className="text-ink-soft">{kind === 'leçon' ? 'Leçon' : 'Devoir'} · </span>{title}
            {hint && <span className="block text-sm text-ink-soft">{hint.label}</span>}
          </span>
          {!quiet && !stale && !!minutes && <span className="shrink-0 text-sm text-ink-soft">≈ {minutes} min</span>}
        </Link>
      </li>;
    });
  const total = !quiet && !stale && tasks.length > 1 ? workMinutes(tasks) : null;
  const folded = quiet || later.length > 2;
  const optional = <>
    {!chooseOne && revision && <Link href={revision.href} prefetch={false} className="tap flex items-center gap-2 py-2.5 text-sm font-medium text-kelp underline underline-offset-4">
      <Zap aria-hidden className="size-4 shrink-0" />
      <span className="min-w-0 [overflow-wrap:anywhere]">Réviser si tu veux · {revision.subject} · {revision.minutes ?? 5} min</span>
    </Link>}
    {chooser}
  </>;
  const trail = <ol className="space-y-2 py-2" aria-label="Après cette étape">
    {renderTasks(later.filter(t=>!laterOn.includes(t)))}
    {laterOn.length > 0 && <li><details>
      <summary className="tap cursor-pointer py-2 font-semibold">Pour plus tard ({laterOn.length})</summary>
      <p className="text-sm">Choisis avec un adulte quand tu les feras. Les dates à respecter ne changent pas.</p>
      <ul>{renderTasks(laterOn)}</ul>
    </details></li>}
    {!!total && <li className="flex items-center gap-1.5 border-t border-line/60 pt-2 text-sm font-medium text-ink">
      <Clock3 className="size-4 shrink-0" aria-hidden /> Environ {total} min de travail en tout
    </li>}
    {!folded && (chooser || revision) && <li>{optional}</li>}
    {review && !revision && <li className="flex items-center gap-2.5 text-sm text-ink-soft">
      <Zap aria-hidden className="size-4 shrink-0" />Si tu veux, révise · {review}
    </li>}
    {!stale && <li className="flex items-center gap-2.5 text-sm font-medium text-ink">
      <Sprout className="size-4 shrink-0 text-kelp" aria-hidden />Puis, si tu veux, 5 min avec Piko
    </li>}
  </ol>;
  return <div className="evening-trail mx-5 border-t border-line/60 sm:mx-6">
    {!quiet && tasks.length > 1 && <h3 className="trail-heading">Ensuite</h3>}
    {resume && <Link data-page-stop={resume.title} href={resume.href} prefetch={false} className="tap flex items-center gap-2 py-2.5 text-ink hover:underline">
      <Undo2 aria-hidden className="size-5 shrink-0 text-kelp" />
      <span className="min-w-0 text-sm [overflow-wrap:anywhere]"><strong className="font-semibold">Reprendre mon travail</strong> · {resume.title}
        {resume.hint && <span className="text-ink-soft"> · {resume.hint.label}</span>}</span>
    </Link>}
    {folded && optional}
    {folded
      ? <details><summary className="tap cursor-pointer py-2 text-sm text-ink-soft">Voir la suite de ma soirée</summary>{trail}</details>
      : trail}
  </div>;
}
