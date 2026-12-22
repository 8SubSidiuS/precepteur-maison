'use client';

/**
 * « La soute » — la liste des devoirs déjà découpés en petites étapes.
 * Un seul bouton principal : la prochaine mission. Les autres sont des cartes à ouvrir.
 * « Ajouter un devoir » ouvre une feuille pour l’enfant (`?ajouter` l’ouvre d’emblée) ;
 * `?echo=ID` ouvre une question éclair.
 */

import { FirstStep } from '@/ui/kit/FirstStep';
import { ChevronUp, PartyPopper, Pencil, Plus, SlidersHorizontal } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useHasHomeworkDraft } from '@/ui/mission/stepDraft';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { useExplanations } from '@/ui/mission-end/ExplanationShelf';
import { useRecallQueue } from '@/ui/lecons/useRecallQueue';
import { useAgeUi, useByAge } from '@/ui/age';
import { ButtonLink, Button, Card, CompanionSays, PageHeader, Sheet, Stamp } from '@/ui/kit';
import { revealPracticeResult } from '@/ui/lecons/practiceFocus';
import { ActivityPicker } from '@/ui/shell/ActivityPicker';
import { missionShortTitle } from '@/ui/missions';
import { MissionDates } from '@/ui/mission/MissionDates';
import { PastAssignments } from '@/ui/piko/PastAssignments';
import { useEveningPlan } from '@/ui/piko/plan';
import { Invitation } from '@/ui/piko/PikoInvitation';
import { addedDateText } from '@/ui/AddedDate';
import { recentFirst, LessonListControls, orderLessons, timeOf } from '@/ui/lecons/LessonListControls';
import { subjectNameOf } from '@/ui/kit/Subject';
import { AddHomeworkSheet } from '@/ui/mission-end/soute/AddHomeworkSheet';
import { EchoDueCard } from '@/ui/mission-end/soute/EchoDueCard';
import { canRemoveHomework, RemovedHomeworkNote, useHomeworkRemoval } from '@/ui/mission-end/soute/HomeworkRemoval';
import { MissionTile, NextMissionCard, type MissionItem } from '@/ui/mission-end/soute/MissionCards';
import { RemoteArrivalNote } from '@/ui/mission-end/soute/RemoteArrivalNote';
import { EchoQuestion } from '@/ui/mission-end/EchoQuestion';
import { ProjectEchoes } from '@/ui/programming/ProjectEchoes';

/** « Voir l’autre » ou « Voir les 3 autres » : jamais « les 1 autres ». */
function seeMore(count: number): string {
  return count === 1 ? 'Voir l’autre' : `Voir les ${count} autres`;
}

function MissionList({ items, limit, onRemove, suggestedId }: {
  items: MissionItem[]; limit: number; onRemove?: (id: string) => void; suggestedId?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  const firstNew = useRef<number | null>(null);
  useEffect(() => {
    if (expanded && firstNew.current !== null) {
      list.current?.children[firstNew.current]?.querySelector('a')?.focus();
      firstNew.current = null;
    }
  }, [expanded]);
  const visible = expanded ? items : items.slice(0, limit);
  return <>
    <ul ref={list} className="space-y-3">
      {visible.map(item => <li key={item.mission.missionId}>
        <MissionTile item={item} suggested={item.mission.missionId === suggestedId} onRemove={onRemove && (() => onRemove(item.mission.missionId))} />
      </li>)}
    </ul>
    {visible.length < items.length && <Button variant="ghost" size="sm" onClick={() => {
      firstNew.current = visible.length;
      setExpanded(true);
    }}>{seeMore(items.length - visible.length)}</Button>}
  </>;
}

function SouteContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlEchoId = searchParams.get('echo');
  const urlWantsAdd = searchParams.get('ajouter') !== null;

  const plan = useEveningPlan();
  const { missions } = plan;
  const hasDraft = useHasHomeworkDraft();
  const homeworkAction = hasDraft ? 'Reprendre mon brouillon' : 'Ajouter un devoir';
  const { removed, remove, undo } = useHomeworkRemoval();
  const byAge = useByAge();
  const { maxChoices } = useAgeUi();

  const [addOpen, setAddOpen] = useState(false);
  const [echoOpenId, setEchoOpenId] = useState<string | null>(null);
  const [skippedEchoes, setSkippedEchoes] = useState<string[]>([]);

  // `?echo=ID` (depuis Accueil) ouvre directement la question éclair ;
  // `?ajouter` ouvre directement la feuille « Ajouter un devoir ».
  useEffect(() => {
    if (urlEchoId) setEchoOpenId(urlEchoId);
  }, [urlEchoId]);
  useEffect(() => {
    if (urlWantsAdd) setAddOpen(true);
  }, [urlWantsAdd]);

  const closeEcho = useCallback(() => {
    setEchoOpenId(null);
    if (urlEchoId) router.replace('/missions', { scroll: false });
  }, [router, urlEchoId]);
  const closeAdd = useCallback(() => {
    setAddOpen(false);
    if (urlWantsAdd) router.replace('/missions', { scroll: false });
  }, [router, urlWantsAdd]);

  const remaining = missions.filter((m) => !m.progress.finished);
  const waiting = new Set(plan.drawings.map(d=>d.id));
  const drawings = missions.filter(m=>waiting.has(m.mission.missionId));
  const finished = missions.filter(m=>m.progress.finished && !waiting.has(m.mission.missionId));
  // Le cartable commence par le dernier ajout. L'ordre conseillé retrouve le programme de l'accueil.
  const [options, setOptions] = useState(recentFirst);
  const heading = useRef<HTMLHeadingElement>(null);
  const [organizing, setOrganizing] = useState(false);
  const canRemove = remaining.some(({ progress }) => canRemoveHomework(progress));
  const canOrganize = missions.length > 1 || canRemove;
  const showTools = canOrganize && organizing;
  const organizeLabel = !canRemove ? 'Trier' : missions.length > 1 ? 'Trier et ranger' : 'Ranger';
  // Un retrait referme les commandes, même si une autre carte prend sa place.
  function removeOne(id: string) {
    setOrganizing(false);
    remove(id);
  }
  // Le titre affiché sur la carte : le titre complet commence par la matière (« Français 6e — … »).
  const sorted = (items: MissionItem[]) => orderLessons(items, options.order, (m) => missionShortTitle(m.mission),
    (m) => subjectNameOf(m.mission.subjectBridgeColor, m.mission.subjectLabel), (m) => timeOf(m.mission.createdAtUtc));
  const ordered = sorted(remaining);
  // Ne pas masquer une invitation à ouvrir une leçon ou un devoir encore dans le cartable familial.
  const next = plan.next && options.order !== 'default' ? ordered[0] : plan.next;
  const others = ordered.filter(m => m !== next);
  const finishedSorted = sorted(finished);

  // Au plus une question éclair due, non résolue.
  const {echo:echoDue} = useRecallQueue(plan,skippedEchoes);
  const explained = useExplanations(plan.day);
  const reminder = <>
    {echoDue && <EchoDueCard echo={echoDue} onOpen={() => setEchoOpenId(echoDue.echoId)} />}
    {explained}
  </>;
  const hasSide = Boolean(echoDue) || Boolean(explained);

  const emptyLine = !plan.task && (plan.older.length || plan.adjusted.length) ? 'Pas de devoir prévu ce soir.' : plan.task?.kind === 'devoir' ? 'Ta famille t’a envoyé un devoir. Il est juste au-dessus.' : hasDraft ? 'Tu peux relire ta consigne avant de commencer.' : byAge({
    explorateur: 'Ajoute un devoir. Je t’aiderai à le faire étape par étape.',
    aventurier: 'Ajoute ton devoir pour le faire étape par étape.',
    pilote: 'Ajoute un devoir pour le faire par étapes.',
  });

  return (
    <div className="mission-library space-y-6">
      <PageHeader
        title="Mes devoirs"
        headingRef={heading}
        action={
          missions.length > 0 ? (
            <div className="mission-actions">
              <Button variant="soft" size="sm" icon={hasDraft ? <Pencil /> : <Plus />} aria-label={homeworkAction}
                className={hasDraft ? 'mission-draft' : undefined} onClick={() => setAddOpen(true)}>
                {hasDraft ? homeworkAction : <>Ajouter<span className="max-sm:sr-only"> un devoir</span></>}
              </Button>
              {missions.length > 3 && <ActivityPicker kind="devoir" entries={sorted(missions).map(({ mission, progress }) => ({
                href: `/missions/${encodeURIComponent(mission.missionId)}?depuis=missions`,
                subject: mission.subjectBridgeColor,
                title: missionShortTitle(mission),
                keywords: mission.subjectLabel,
                added: addedDateText('mission', mission.createdAtUtc),
                detail: [subjectNameOf(mission.subjectBridgeColor, mission.subjectLabel, true), mission.exerciseReference,
                  waiting.has(mission.missionId) ? 'Dessin à joindre' : progress.finished ? 'Terminé' : progress.started ? 'En cours' : 'À commencer',
                ].filter(Boolean).join(' · '),
              }))} />}
              {canOrganize && <Button size="sm" variant={showTools ? 'soft' : 'ghost'}
                icon={showTools ? <ChevronUp /> : <SlidersHorizontal />}
                aria-controls="mission-tools" aria-expanded={showTools} onClick={() => setOrganizing(open => !open)}>
                {organizeLabel}
              </Button>}
            </div>
          ) : undefined
        }
      />

      {canOrganize && <div id="mission-tools" hidden={!showTools}
        className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-line bg-surface px-4 py-2">
        {missions.length > 1 && <LessonListControls options={options} onChange={setOptions} doneToggle={false} />}
        {canRemove && <p className="text-sm text-ink-soft">Tu peux retirer un devoir que tu n’as pas commencé.</p>}
      </div>}

      <RemoteArrivalNote />
      {!plan.task && <Invitation plan={plan} />}
      {plan.reviewCount > 0 && <ButtonLink variant="secondary" href="/parents#relecture">Relire avec un adulte ({plan.reviewCount})</ButtonLink>}
      <PastAssignments plan={plan}/>
      {plan.upcoming.length > 0 && <details className="rounded-card border border-line bg-surface px-5">
        <summary className="tap cursor-pointer py-3 font-semibold">À venir ({plan.upcoming.length})</summary>
        <ul className="space-y-2 pb-3">{plan.upcoming.map(({ mission }) =>
          <li key={mission.missionId}><p>{missionShortTitle(mission)}</p><MissionDates mission={mission} showAdded /></li>)}</ul>
      </details>}

      {removed ? <RemovedHomeworkNote key={removed.mission.missionId} removed={removed} onUndo={() => {
        undo();
        heading.current?.focus();
      }} /> : null}

      {missions.length === 0 ? (
        <div className="space-y-4">
          {plan.task && <Invitation plan={plan} />}
          {reminder}
          <FirstStep scene="devoir" support={<CompanionSays mood="curieux" text={emptyLine}>{emptyLine}</CompanionSays>} actions={
            <Button variant="primary" size="xl" icon={hasDraft ? <Pencil /> : <Plus />} onClick={() => setAddOpen(true)} className="max-sm:px-5">
              {homeworkAction}
            </Button>
          }>
            <h2>{hasDraft ? 'Ton brouillon' : 'Un devoir dans ton agenda ?'}</h2>
            <p className="reading text-ink-soft">{hasDraft ? 'Tu peux encore modifier ta consigne.' : 'Garde la consigne de ton professeur sous les yeux.'}</p>
          </FirstStep>
        </div>
      ) : (
        // `grid-cols-1` (minmax(0,1fr)) sur mobile : sans lui, la colonne implicite `auto` s'élargit
        // au contenu (titres tronqués, carte du chemin) et la page déborde.
        <div
          className={
            hasSide ? 'grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]' : 'mission-stack space-y-6'
          }
        >
          <div className="space-y-6">
            {next ? (
              <NextMissionCard item={next} onRemove={showTools ? () => removeOne(next.mission.missionId) : undefined}
                label={next === plan.next ? undefined : options.order === 'created' ? 'Dernier ajout' : 'À faire'} />
            ) : plan.task ? (
              <Invitation plan={plan} />
            ) : !plan.loaded || plan.stale || hasDraft ? (
              <Card tone="plain">{hasDraft ? 'Ton brouillon t’attend.' : plan.stale ? 'Je n’arrive pas à voir si ta famille t’a envoyé un devoir. Réessaie plus tard.' : 'Je cherche tes devoirs…'}</Card>
            ) : plan.drawings.length ? (
              <Card tone="plain">Tes devoirs sont faits. Il te reste des dessins à joindre avant de les rendre.</Card>
            ) : plan.reviewCount ? (
              <Card tone="kelp">Ta soirée est libre. Tu peux reprendre la relecture avec un adulte quand tu veux.</Card>
            ) : (
              <Card tone="kelp" className="flex flex-wrap items-center gap-4">
                <Stamp label="Bravo" sublabel="tous les devoirs" tone="kelp" />
                <p className="flex items-center gap-2 text-[1.05rem] text-ink">
                  <PartyPopper className="size-5 text-kelp" aria-hidden="true" />
                  {byAge({
                    explorateur: 'Tout est fini ! Ta soirée est libre.',
                    aventurier: 'Tout est bouclé. Ta soirée est à toi.',
                    pilote: 'Tout est fait.',
                  })}
                </p>
              </Card>
            )}

            {!!drawings.length && <section aria-label="Dessins à joindre" className="space-y-3">
              <MissionList items={sorted(drawings)} limit={maxChoices}/>
            </section>}

            {others.length > 0 ? (
              <section aria-labelledby="ensuite-titre" className="space-y-3">
                <h2 id="ensuite-titre" className="text-[1.15rem] text-ink">
                  Ensuite
                </h2>
                <MissionList items={others} limit={Math.max(1, maxChoices - 1)} onRemove={showTools ? removeOne : undefined}
                  suggestedId={plan.next?.mission.missionId} />
              </section>
            ) : null}
          </div>

          {hasSide && <div className="space-y-6">{reminder}</div>}
        </div>
      )}

      {finishedSorted.length > 0 && <section aria-labelledby="finished-missions">
        <details className="child-options scroll-my-2" onToggle={event => {
          if (event.currentTarget.open) revealPracticeResult(event.currentTarget);
        }}>
          <summary id="finished-missions">Revoir mes devoirs terminés ({finishedSorted.length})</summary>
          <div className="space-y-3 pt-2">
            <MissionList items={finishedSorted} limit={maxChoices} />
          </div>
        </details>
      </section>}

      <ProjectEchoes />

      <AddHomeworkSheet open={addOpen} onClose={closeAdd} />

      <Sheet open={echoOpenId !== null} onClose={closeEcho} title="Question éclair" size="md">
        {echoOpenId !== null ? <EchoQuestion key={echoOpenId} echoId={echoOpenId} onDone={closeEcho} onSkipUnavailable={() => {
          setSkippedEchoes(ids => [...ids, echoOpenId]);
          closeEcho();
        }} /> : null}
      </Sheet>
    </div>
  );
}

export default function MissionsPage() {
  const profileId = useFamilyStore(s => s.activeProfileId);
  // `useSearchParams` demande une frontière Suspense pour la pré-génération de la page.
  return (
    <Suspense fallback={null}>
      <SouteContent key={profileId} />
    </Suspense>
  );
}
