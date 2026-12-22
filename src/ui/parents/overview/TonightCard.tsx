'use client';

import { CheckCircle2, Circle, CircleDot } from 'lucide-react';
import { useWorkedEvenings } from '../journal/useJournalReport';
import { ButtonLink, Chip, Meter, SubjectDot } from '@/ui/kit';
import { DrawingReminders, PastAssignments } from '@/ui/piko/PastAssignments';
import { awaitingReview } from '@/stores/missionContinuity';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { FamilyReviews } from './FamilyReviews';
import { WeekAhead } from './WeekAhead';
import { Skills } from '../controles/Skills';
import { useEveningPlan, type Task } from '@/ui/piko/plan';
import { frenchDayMonth } from '@/engines/daily-life/day-clock';
import { WorkTime } from '@/ui/piko/EveningTrail';
import { missionShortTitle, type useMissionsWithProgress } from '@/ui/missions';
import { Disclosure, Section, Stat, EmptyState } from '../blocks';
import { bucketWorkedDays, plural } from '../format';
import { de } from '@/ui/text';
import { useChildLabel } from '@/ui/childLabel';

/** Ce soir : les devoirs de la soute, leur avancement, le temps de soirée libéré. */
export function TonightCard() {
  const childName = useChildLabel();
  // Une soirée mise de côté ne compte dans aucun total.
  const workedDays = useWorkedEvenings();
  const plan = useEveningPlan();
  const review = usePrecepteurStore(s => s.ferryHoldMissions.some(m => awaitingReview(s.answerReviews,m.missionId).length > 0));
  const { loaded, stale, pending: todoMissions, missions, tasks, task, lessonTasks, missing, upcoming } = plan;
  const doneMissions = missions.filter(m => m.progress.finished && !plan.drawings.some(d=>d.id===m.mission.missionId));
  const finished = doneMissions.length;
  const remaining = todoMissions.length + missing.length + plan.drawings.length;
  const total = remaining + finished;
  // Le plan de l’enfant intercale déjà cours, missions locales et devoirs du cartable.
  const local = new Map(todoMissions.map(item => [item.mission.missionId, item]));
  const lead = !loaded ? 'Chargement de la soirée…'
    : stale ? 'Les devoirs partagés en famille n’ont pas pu être lus. Voici ceux de cet appareil.'
    : task?.hint?.urgent ? task.hint.label + ' · ' + task.title
    : !task && plan.drawings.length ? 'Réponses terminées. Il reste des dessins à joindre.'
    : remaining && !lessonTasks.length && !missing.length
      ? `${remaining} ${plural(remaining, 'devoir reste', 'devoirs restent')} à faire, déjà ${plural(remaining, 'découpé', 'découpés')} en petites étapes.`
    : task ? (task.started ? 'En cours' : 'À commencer') + ' · ' + task.title
    : review ? 'La soirée est libre. Une relecture en famille reste à faire.'
    : plan.older.length ? 'Des devoirs plus anciens restent à vérifier ensemble.'
    : plan.adjusted.some(item => item.decision && item.decision > plan.today && item.decision !== 'handed-in') ? 'Rien de plus pour ce soir. Les prochains devoirs sont planifiés.'
    : finished ? `Tout est terminé, la soirée ${de(childName)} est libre.`
    : `Aucun devoir n’est prêt pour ${childName}.`;
  // Jusqu'à 50 devoirs terminés restent dans la soute : sans repli, la vue d'ensemble « calme » faisait 90 lignes avant « Contrôles à venir ».
  const collapseDone = doneMissions.length > 5;
  const thisWeek = bucketWorkedDays(workedDays, new Date(), 1)[0]?.count ?? 0;
  // Rien à compter (aucun devoir, aucun soir travaillé, aucun temps gagné) : trois tuiles « 0 », « — », « 0 » ne disaient rien de
  // plus que la phrase du haut, et repoussaient la suite d'un écran au téléphone. La phrase et « Préparer un devoir » suffisent.
  const nothingToCount = total === 0 && !lessonTasks.length && thisWeek === 0;

  return (
    <Section
      className="family-tonight"
      title="Ce soir"
      lead={lead}
      action={
        <ButtonLink href="/parents/devoirs" variant="secondary" size="sm">
          Préparer un devoir
        </ButtonLink>
      }
    >
      <DrawingReminders plan={plan} parent />
      <FamilyReviews />
      {loaded && !stale && <WorkTime tasks={tasks} quiet={false} />}
      {/* Téléphone : deux tuiles côte à côte, la troisième (la plus bavarde) sur toute la largeur. */}
      {nothingToCount ? null : <div className="tonight-counts grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        {/* « Prêts » comptait aussi les devoirs terminés (90 prêts pour 40 à faire). */}
        <Stat label="Devoirs à faire" value={remaining} />
        <Stat label={lessonTasks.length ? 'Leçons à faire' : 'Terminés'} value={lessonTasks.length || (total === 0 ? '—' : `${finished}/${total}`)} />
        <Stat
          className="col-span-2 sm:col-span-1"
          label="Soirs travaillés"
          value={thisWeek}
          hint="7 derniers jours"
        />
      </div>}

      {upcoming.length > 0 && <p className="text-sm text-ink-soft">
        À venir le {frenchDayMonth(upcoming[0].mission.releaseOnIso)} · {missionShortTitle(upcoming[0].mission)}
      </p>}
      {loaded && !stale && !total && !lessonTasks.length && !upcoming.length && !plan.older.length && !plan.adjusted.length && (
        <EmptyState>Touchez « Préparer un devoir » et collez l’énoncé : Précepteur le découpe en petites étapes.</EmptyState>
      )}
      {(tasks.length > 0 || doneMissions.length > 0) && (
        <>
          {tasks.length > 0 && (
            <ol className="tonight-order" aria-label="Dans l’ordre proposé à l’enfant">
              {tasks.map((item, index) => {
                const mission = item.missionId ? local.get(item.missionId) : undefined;
                if (mission) return renderRow(mission, item);
                return (
                  <li key={item.href + index} className="flex flex-wrap items-center gap-2 px-4 py-3">
                    {item.subjectBridgeColor && <SubjectDot subject={item.subjectBridgeColor} size={38} />}
                    <div className="min-w-0 flex-1 basis-44 break-words">
                      <p className="text-[0.92rem] font-semibold">{item.kind === 'leçon' ? 'Leçon' : 'Devoir'} · {item.title}</p>
                      <TaskTiming task={item} />
                    </div>
                    <Chip tone="plain" wrap>{item.started ? 'En cours' : 'À commencer'}</Chip>
                  </li>
                );
              })}
            </ol>
          )}
          {doneMissions.length > 0 ? (
            collapseDone ? (
              <Disclosure summary={`Devoirs terminés (${doneMissions.length})`}>
                <ul className={LIST_CLASS}>{doneMissions.map(item => renderRow(item))}</ul>
              </Disclosure>
            ) : (
              <ul className={LIST_CLASS}>{doneMissions.map(item => renderRow(item))}</ul>
            )
          ) : null}
        </>
      )}
      {loaded && !stale && !task && finished > 0 && <p className="text-sm text-ink-soft">
        Le temps libre peut commencer. Réviser ou jouer avec Piko n’est pas obligatoire.
      </p>}
      <PastAssignments plan={plan} parent />
      <Skills compact/>
      <WeekAhead plan={plan}/>
    </Section>
  );
}

const LIST_CLASS = 'divide-y divide-line/60 rounded-card border border-line/70 bg-raised';

function TaskTiming({ task }: { task: Task }) {
  const details = [task.hint?.label, task.minutes ? `≈ ${task.minutes} min` : undefined].filter(Boolean);
  return details.length ? <p className="text-sm text-ink-soft">{details.join(' · ')}</p> : null;
}

/** Une ligne de la soute : titre, référence, avancement, état. */
function renderRow({ mission, progress }: ReturnType<typeof useMissionsWithProgress>[number], task?: Task) {
            const state = progress.finished ? 'Terminé' : progress.started ? 'En cours' : 'À commencer';
            const Icon = progress.finished ? CheckCircle2 : progress.started ? CircleDot : Circle;
            return (
              <li key={mission.missionId} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3.5 py-3">
                <SubjectDot subject={mission.subjectBridgeColor} size={38} />
                <div className="min-w-0 flex-1 basis-44 space-y-1.5">
                  <div className="space-y-0.5">
                    <p className="line-clamp-2 break-words text-[0.92rem] font-semibold text-ink">{missionShortTitle(mission)}</p>
                    {/* La référence (« Exercices 12, 14 et 15 page 87 ») est ce qui permet de retrouver le devoir dans le cahier : elle passe à la ligne. */}
                    <p className="line-clamp-2 break-words text-[0.8rem] text-ink-soft">{mission.exerciseReference}</p>
                  </div>
                  {task && <TaskTiming task={task} />}
                  <Meter
                    value={progress.done}
                    max={progress.total}
                    tone={progress.finished ? 'kelp' : 'accent'}
                    label={`${missionShortTitle(mission)} : ${progress.done} ${plural(progress.done, 'étape', 'étapes')} sur ${progress.total}`}
                  />
                </div>
                <Chip tone={progress.finished ? 'kelp' : progress.started ? 'accent' : 'plain'} icon={<Icon aria-hidden="true" />} wrap>
                  {state}
                </Chip>
              </li>
            );
}
