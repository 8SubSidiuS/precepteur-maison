'use client';

/**
 * Copie facultative après la correction.
 * - cahier : il recopie quelques lignes, 3 mots à la fois (barre Espace) ;
 * - numérique (aménagement PAP) : bandelette imprimable de 16 cm, rangée dans le cartable.
 * Le choix est synchronisé avec le store (`openCollegeOutputMode`). Les deux cartes portent le même pictogramme (Lucide) à tout âge :
 * jamais d'emoji du système au milieu d'un parcours peint, et jamais un registre pour les petits et un autre pour les grands.
 */

import { NotebookPen, Printer } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { SubmissionPanel } from './college/SubmissionPanel';
import { usePrecepteurStore, type CollegeOutputMode } from '@/stores/usePrecepteurStore';
import { useByAge } from '@/ui/age';
import { useFocusOnMount } from '@/ui/bienvenue/keys';
import { cn } from '@/ui/cn';
import { Button, Eyebrow, Kbd, SubjectBadge } from '@/ui/kit';
import { AnswerEditor, RereadAnswers } from '../mission/AnswerEditor';
import { DigitalMode } from './college/DigitalMode';
import { NotebookMode } from './college/NotebookMode';
import { awaitingReview } from '@/stores/missionContinuity';
import Link from 'next/link';
import { useChoiceHotkeys } from './shared';

type Choice = 'cahier' | 'numerique';

const MODE_OF: Record<Choice, CollegeOutputMode> = {
  cahier: 'MODE_1_SEYES_MINIMAL_COPY',
  numerique: 'MODE_2_PAP_16CM_STRIP',
};

function ChoiceCard({
  index,
  icon,
  title,
  lead,
  onPick,
}: {
  index: number;
  icon: ReactNode;
  title: string;
  lead: string;
  onPick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onPick}
      className={cn(
        'tap group flex min-h-44 w-full cursor-pointer flex-col items-start gap-4 rounded-card border-2 border-line bg-raised p-6 text-left shadow-soft',
        'transition-all hover:-translate-y-0.5 hover:border-accent hover:shadow-lift'
      )}
    >
      <span className="flex size-16 items-center justify-center rounded-2xl bg-accent-soft text-[2rem] text-accent-deep dark:text-accent [&>svg]:size-8">
        {icon}
      </span>
      <span className="space-y-1">
        <span className="block font-display text-[1.35rem] leading-tight text-ink">{title}</span>
        <span className="block text-[0.95rem] text-ink-soft">{lead}</span>
      </span>
      <Kbd className="mt-auto hidden sm:inline-flex">{index}</Kbd>
    </button>
  );
}

/** Les deux manières de rendre l'exercice. Le focus arrive sur le titre : les touches 1 et 2 marchent aussitôt. */
function ChoiceView({ mission, onPick }: { mission: SlicedHomeworkMission; onPick: (choice: Choice) => void }) {
  const byAge = useByAge();
  const titleRef = useFocusOnMount<HTMLHeadingElement>();
  return (
    <div className="space-y-5">
      <header className="space-y-2">
        <Eyebrow>Facultatif</Eyebrow>
        <h2 ref={titleRef} tabIndex={-1} className="text-[1.7rem] text-ink outline-none sm:text-[1.9rem]">
          {byAge({
            explorateur: 'Tu veux garder une copie ?',
            aventurier: 'Garder une copie',
            pilote: 'Garder une copie',
          })}
        </h2>
        <div className="flex flex-wrap items-center gap-2 text-ink-soft">
          <SubjectBadge subject={mission.subjectBridgeColor} ownLabel={mission.subjectLabel} />
          <span>{mission.exerciseReference}</span>
        </div>
      </header>
      <SubmissionPanel mission={mission} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <ChoiceCard
          index={1}
          icon={<NotebookPen />}
          title="Recopier sur mon cahier"
          lead="Je recopie quelques lignes, 3 mots à la fois."
          onPick={() => onPick('cahier')}
        />
        <ChoiceCard
          index={2}
          icon={<Printer />}
          title="Imprimer ou garder un PDF"
          lead="J’imprime une bandelette à coller dans le cahier, ou je garde le PDF."
          onPick={() => onPick('numerique')}
        />
      </div>
    </div>
  );
}

export function CollegeOutput({
  mission,
  workedMinutes,
  onDone,
  onBack,
}: {
  mission: SlicedHomeworkMission;
  /** Minutes passées sur cette mission pendant cette visite (`null` : inconnues, rien n'est écrit sur la bandelette). */
  workedMinutes?: number | null;
  onDone: () => void;
  onBack?: () => void;
}) {
  const reviews = usePrecepteurStore(s => s.answerReviews);
  const pending = awaitingReview(reviews, mission.missionId);
  const openMode = usePrecepteurStore((s) => s.openCollegeOutputMode);
  const [editor,setEditor] = useState<{step:SlicedHomeworkMission['steps'][number]; line:string}>();
  const [choice, setChoice] = useState<Choice | null>(null);

  const pick = (next: Choice) => {
    openMode(MODE_OF[next]);
    setChoice(next);
  };
  const back = () => {
    openMode('NONE');
    setChoice(null);
  };

  useChoiceHotkeys(2, (index) => pick(index === 0 ? 'cahier' : 'numerique'), choice === null && !editor);

  if (editor) return <AnswerEditor id={mission.missionId} {...editor} onClose={() => setEditor(undefined)} />;

  return (
    <section aria-label="Garder une copie" className="space-y-5">
      {pending.length > 0 && <aside role="status" className="space-y-1 rounded-card border border-kelp/30 bg-kelp-soft p-4 print:hidden">
        <p className="font-semibold">{pending.length === 1 ? 'Une réponse à relire avec un adulte' : 'Des réponses à relire avec un adulte'}</p>
        <p>Relisez ensemble {pending.length === 1 ? 'l’étape' : 'les étapes'} {pending.map(([n]) => n).join(', ')} avant de recopier ou d’imprimer.</p>
        <Link href="/parents#relecture" className="tap inline-flex items-center font-semibold underline underline-offset-4">Ouvrir la relecture avec un adulte</Link>
      </aside>}
      {/* Le mode disparaît et son remplaçant prend le focus dans le même rendu,
          même si une animation de sortie ne reçoit jamais sa fin. */}
      {choice === null ? (
        <>
          {onBack && <Button variant="ghost" onClick={onBack}>Retour à ma correction</Button>}
          <ChoiceView mission={mission} onPick={pick} />
          <RereadAnswers mission={mission} onEdit={(step,line) => setEditor({step,line})} />
        </>
      ) : choice === 'cahier' ? (
        <NotebookMode mission={mission} onDone={onDone} onChangeMode={back} />
      ) : (
        <DigitalMode mission={mission} workedMinutes={workedMinutes} onDone={onDone} onChangeMode={back} />
      )}
    </section>
  );
}
