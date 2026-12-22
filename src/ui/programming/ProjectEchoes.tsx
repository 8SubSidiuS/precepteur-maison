'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getProgrammingActivity } from '@/engines/programming';
import { getProject, saveDraft, startEchoVariant, type CreateProjectInput, type ProjectRecord } from '@/stores/projects';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { Button, Card, Chip, ReadAloudButton } from '@/ui/kit';
import { useProjects } from './useProjects';
import { projectEchoReading, RAPPEL_REPORT } from './echo-text';
import { errorMessage } from '@/shared/errorMessage';

const THREE_DAYS = 3 * 24 * 60 * 60 * 1000;
const PROJECTS_PATH = '/hors-piste/studio/programmer';

export function isProjectEchoDue(project: ProjectRecord, now: number): boolean {
  const echo = project.draft.echo;
  const activity = getProgrammingActivity(project.activityId);
  return Boolean(project.draft.program && activity && getProgrammingActivity(activity.delayedVariantId)
    && echo && !echo.completedAt && Number.isFinite(Date.parse(echo.dueAt)) && Date.parse(echo.dueAt) <= now);
}

export function echoVariantInput(source: ProjectRecord): CreateProjectInput | null {
  const activity = getProgrammingActivity(source.activityId);
  const variant = activity && getProgrammingActivity(activity.delayedVariantId);
  if (!variant || !source.draft.program) return null;
  return {
    title: variant.title,
    activityId: variant.id,
    contentVersion: String(variant.contentVersion),
    draft: {
      program: structuredClone(source.draft.program),
      scene: structuredClone(variant.scene),
      phase: 'mission', entrySource: 'echo',
      brief: { destination: '', constraint: '', success: '' },
      prediction: '', explanation: '',
      aids: ['Programme repris d’un projet précédent'],
      nextAction: 'Regarder la nouvelle scène et adapter mon ancien programme',
      selectedBlockId: null, echo: null,
    },
  };
}

/** Un rappel reste une invitation. Son démarrage ne crée aucune observation de compréhension. */
export function ProjectEchoes() {
  const router = useRouter();
  const { owner, projects, loading, error, reload } = useProjects();
  const [now, setNow] = useState(() => Date.now());
  const [operation, setOperation] = useState<{ owner: string; busy: boolean; message: string; failed: boolean } | null>(null);
  const flight = useRef<{ owner: string; token: symbol } | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    const refreshClock = () => setNow(Date.now());
    const timer = window.setInterval(refreshClock, 60_000);
    window.addEventListener('focus', refreshClock);
    return () => { alive.current = false; window.clearInterval(timer); window.removeEventListener('focus', refreshClock); };
  }, []);
  const due = projects.filter((project) => isProjectEchoDue(project, now)).sort((a, b) => a.draft.echo!.dueAt.localeCompare(b.draft.echo!.dueAt))[0];
  const reading = due?.draft.echo ? projectEchoReading(due.activityId, due.draft.echo.prompt) : null;
  const currentOperation = operation?.owner === owner ? operation : null;
  const busy = Boolean(currentOperation?.busy);

  const perform = async (kind: 'start' | 'postpone') => {
    if (!owner || !due || flight.current?.owner === owner || useFamilyStore.getState().activeProfileId !== owner) return;
    const token = Symbol('echo');
    flight.current = { owner, token };
    const active = () => alive.current && useFamilyStore.getState().activeProfileId === owner && flight.current?.token === token;
    setOperation({ owner, busy: true, message: '', failed: false });
    try {
      const fresh = await getProject(owner, due.id);
      if (!active()) return;
      if (!fresh || !isProjectEchoDue(fresh, Date.now()) || fresh.draft.echo?.dueAt !== due.draft.echo?.dueAt) {
        reload();
        setOperation({ owner, busy: false, message: 'Ce rappel a changé. Voici la liste à jour.', failed: false });
        return;
      }
      const echo = fresh.draft.echo!;
      if (kind === 'postpone') {
        await saveDraft(owner, fresh.id, { ...fresh.draft, echo: { ...echo, dueAt: new Date(Date.now() + THREE_DAYS).toISOString() } }, fresh.revision);
        if (active()) {
          setOperation({ owner, busy: false, message: 'D’accord, ce rappel reviendra dans trois jours. Ton projet est gardé.', failed: false });
          reload();
        }
      } else {
        const input = echoVariantInput(fresh);
        if (!input) throw new Error('La nouvelle scène ne peut pas s’ouvrir. Ton programme est gardé.');
        const variant = await startEchoVariant(owner, fresh.id, echo.dueAt, input);
        if (active()) router.push(`${PROJECTS_PATH}/${variant.id}`);
      }
    } catch (cause) {
      if (active()) setOperation({ owner, busy: false, message: errorMessage(cause, 'Ce rappel n’a pas pu être enregistré. Ton projet est gardé. Réessaie.'), failed: true });
    } finally {
      if (flight.current?.token === token) {
        flight.current = null;
        if (alive.current && useFamilyStore.getState().activeProfileId === owner) setOperation((previous) => previous?.owner === owner ? { ...previous, busy: false } : previous);
      }
    }
  };

  if (!owner) return null;
  if (error) return <p role="status" className="text-sm text-ink-soft">Les rappels de tes projets n’ont pas pu s’ouvrir. <Button size="sm" variant="ghost" onClick={reload}>Réessayer les rappels</Button></p>;
  if (!due && !currentOperation?.message) return null;
  return (
    <section aria-label="Retrouver un projet" className="max-w-3xl space-y-3">
      {due && reading ? <Card tone="lilac" className="space-y-3">
        <Chip tone="plain">Un projet à retrouver</Chip>
        <h2 className="font-display text-xl">Une autre scène pour {due.title}</h2>
        <p>{reading.prompt}</p>
        <p className="text-sm text-ink-soft">Tu vas retrouver ton programme dans un nouveau projet, avec une autre scène. Essaie-le, puis change ce qu’il faut.</p>
        {!reading.prompt.includes(RAPPEL_REPORT) && <p className="text-sm text-ink-soft">{RAPPEL_REPORT}</p>}
        <ReadAloudButton text={reading.speech} privateText={!reading.recorded} about="le rappel du projet" />
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy || loading} onClick={() => void perform('start')}>Essayer la nouvelle scène</Button>
          <Button variant="ghost" disabled={busy || loading} onClick={() => void perform('postpone')}>Dans trois jours</Button>
        </div>
      </Card> : null}
      <p role={currentOperation?.failed ? 'alert' : 'status'} className="text-sm text-ink-soft">{busy ? 'Enregistrement en cours…' : currentOperation?.message}</p>
    </section>
  );
}
