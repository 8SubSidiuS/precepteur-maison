'use client';
import { useState, type Ref } from 'react';
import type { MonoconsigneStep, SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { useToolDraftStore } from '@/ui/outils/useToolDraft';
import { LessonVisualExercise } from '@/ui/lecons/LessonVisualExercise';
import { compassWorkKey } from '@/ui/lecons/compassWork';
import { stepDraftKey } from './stepDraft';
import { completedMedium, visualExercise, visualReport } from './visualResults';
import { activeChildStorageKey } from '@/stores/childStorage';
import { CHILD_STORAGE_KEYS } from '@/stores/storageKeys';
import { useStorageHealth } from '@/stores/useStorageHealth';
import { Button } from '@/ui/kit';

type Props = { mission: SlicedHomeworkMission; step: MonoconsigneStep };
export function PaperPractice({ step, mission }: Props) {
  const [open, show] = useState(false);
  const task = visualExercise(step);
  if (!task?.paperPractice) return null;
  return (
    <details className="child-options" onToggle={(e) => show(e.currentTarget.open)}>
      <summary>S’entraîner sur écran avec un exemple</summary>
      <p>Cette figure sert à t’entraîner. Pour ta feuille, utilise la photo si elle est autorisée ou vérifie avec un adulte.</p>
      {open && <LessonVisualExercise visual={task.visual} workKey={stepDraftKey(mission.missionId, step.stepNumber)} />}
    </details>
  );
}

export function VisualStepEnd({
  mission,
  step,
  paused,
  finish,
  actionRef,
}: Props & { actionRef?: Ref<HTMLButtonElement>; paused: boolean; finish: (message: string) => void }) {
  const drafts = useToolDraftStore((s) => s.drafts);
  const [asked, ask] = useState(false);
  const localKey = activeChildStorageKey(CHILD_STORAGE_KEYS.outils);
  const { keys } = useStorageHealth();
  const failed = !!localKey && keys.includes(localKey);
  const task = visualExercise(step)!;
  const result = visualReport(mission, step, task.visual, drafts);
  const ready = result.status === 'done' || result.status === 'observe';
  if (task.paperPractice || step.visualOutput === 'paper')
    return (
      <>
        {result.status === 'done' && <p>{result.message}</p>}
        <Button ref={actionRef} variant="primary" disabled={paused} onClick={() => finish('Travail fait sur papier')}>
          J’ai terminé sur ma feuille
        </Button>
      </>
    );
  return (
    <div className="space-y-2">
      {failed && (
        <p role="alert">Ton travail n’est pas enregistré. Avant de quitter, demande à un adulte de faire de la place sur l’appareil.</p>
      )}
      {(asked || ready) && <p role="status">
        {result.status !== 'ready' ? result.message : task.title === 'Carte'
          ? 'Choisis une étiquette, puis touche son repère sur la carte.'
          : task.title === 'Classement' ? 'Classe une première carte pour commencer.'
          : 'Commence par tracer ta figure avec les outils.'}
      </p>}
      {ready ? (
        <Button ref={actionRef} variant="primary" disabled={paused} onClick={() => finish('Activité sur écran')}>
          Continuer
        </Button>
      ) : !asked ? (
        <Button ref={actionRef} variant="primary" disabled={paused} onClick={() => ask(true)}>
          {task.title === 'Carte' ? 'Vérifier mes placements' :
            task.title === 'Classement' ? 'Vérifier mon classement' : 'Vérifier mon tracé'}
        </Button>
      ) : (
        <Button disabled={paused} variant="secondary" onClick={() => finish('Étape à reprendre')}>
          Continuer et revoir à la fin
        </Button>
      )}
    </div>
  );
}

function VisualItem({ mission, step, optional }: Props & { optional?: boolean }) {
  const drafts = useToolDraftStore((s) => s.drafts);
  const [open, toggle] = useState(false);
  const task = visualExercise(step)!;
  const result = visualReport(mission, step, task.visual, drafts);
  const paper = optional || task.paperPractice || step.visualOutput === 'paper';
  return (
    <div className="space-y-2 rounded-btn border border-line bg-surface p-3">
      <h4 className="font-semibold">
        {step.stepNumber} · {task.title}
        {result.status === 'done' && ' · Réussi'}
      </h4>
      {paper && result.status !== 'ready' && <p>Ce résultat concerne ton essai sur écran. Vérifie aussi ta feuille.</p>}
      {(!optional || result.status !== 'ready') && <p>{result.message}</p>}
      {!!result.details?.length && (
        <details className="child-options">
          <summary>Voir le détail</summary>
          <ul className="list-disc space-y-1 pl-5">
            {result.details.map((v, i) => (
              <li key={i}>{v}</li>
            ))}
          </ul>
        </details>
      )}
      <details className="child-options" onToggle={(e) => toggle(e.currentTarget.open)}>
        <summary>
          {open
            ? 'Refermer'
            : result.status === 'done'
              ? 'Revoir mon travail'
              : paper
                ? 'Essayer sur écran'
                : 'Reprendre l’activité'}
        </summary>
        {open && (
          <LessonVisualExercise
            workKey={stepDraftKey(mission.missionId, step.stepNumber)}
            compassKey={compassWorkKey(mission, step)}
            visual={task.visual}
          />
        )}
      </details>
    </div>
  );
}

export function VisualReview({ mission, lines }: { mission: SlicedHomeworkMission; lines?: Record<number, string> }) {
  // Conserver le même emplacement pendant un nouvel essai. Déplacer la carte
  // au premier geste démonterait la figure que l'enfant est en train de tracer.
  const [optional] = useState(() => {
    const { drafts } = useToolDraftStore.getState();
    return new Set(mission.steps.filter((step) => {
      if (completedMedium(step, lines?.[step.stepNumber]) !== 'paper') return false;
      const task = visualExercise(step);
      return task && visualReport(mission, step, task.visual, drafts).status === 'ready';
    }).map(step => step.stepNumber));
  });
  const tasks = mission.steps.filter((step) => visualExercise(step));
  const attempts = tasks.filter(step => !optional.has(step.stepNumber));
  if (!tasks.length) return null;
  return (
    <>
      {!!attempts.length && <section aria-label="Mes activités sur écran" className="space-y-3">
        <h3 className="font-display text-xl font-semibold">Mes activités sur écran</h3>
        {attempts.map((step) => (
          <VisualItem key={step.stepNumber} mission={mission} step={step} />
        ))}
      </section>}
      {!!optional.size && <details className="child-options">
        <summary>S’entraîner aussi sur écran</summary>
        {tasks.filter(step => optional.has(step.stepNumber)).map(step => (
          <VisualItem key={step.stepNumber} mission={mission} step={step} optional />
        ))}
      </details>}
    </>
  );
}
