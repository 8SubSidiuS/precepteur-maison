'use client';
import { hour as reminderHour, taskHref } from '@/shared/reminders';
import { useReminderChild, useReminders } from '@/ui/rappels/useReminders';

import { Invitation } from '@/ui/piko/PikoInvitation';
import { examTopicInfo } from '@/engines/daily-life/exam-subject';
import { subjectNameOf } from '@/ui/kit/Subject';
import { useEveningPlan } from '@/ui/piko/plan';
import { DrawingReminders, PastAssignments } from '@/ui/piko/PastAssignments';
import { EveningTrail } from '@/ui/piko/EveningTrail';

/**
 * « Ma Base » — l'écran d'accueil de l'enfant.
 * Une seule grande action (la prochaine mission), la météo d'énergie en 1 clic,
 * la carte du soir (pas d'horloge), et au plus 3 cartes secondaires.
 */

import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useRecallQueue } from '@/ui/lecons/useRecallQueue';
import { guidedDue } from '@/ui/lecons/guidedRecall';
const GuidedPractice = dynamic(()=>import('@/ui/lecons/ExamPractice').then(m=>m.ExamPractice));
import { ArrowRight, BookOpen, CalendarClock, FileCheck2, PartyPopper, Plus, Zap } from 'lucide-react';
import { useState } from 'react';
import { isSyncChildKey } from '@/stores/syncRecipients';
import { selectActiveProfile, useFamilyStore } from '@/stores/useFamilyStore';
import { useHasHomeworkDraft } from '@/ui/mission/stepDraft';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useParentLabel, useProfileStore } from '@/stores/useProfileStore';
import { useAgeUi, useByAge } from '@/ui/age';
import { EnergyCheckin, ENERGY_OPTIONS } from '@/ui/blocks/EnergyCheckin';
import { FreeTime } from '@/ui/blocks/FreeTime';
import { WeekTrail } from '@/ui/blocks/WeekTrail';
import { NewStampCard } from '@/ui/carnet/NewStampCard';
import { TrialReview } from '@/ui/bienvenue/TrialReview';
import { GrowthNotice } from '@/ui/mascotte/GrowthNotice';
import { cn } from '@/ui/cn';
import {
  Button, ButtonLink,
  Card,
  Chip,
  CompanionSays,
  Eyebrow,
  Meter,
  RouteMap,
  SubjectBadge,
  SubjectDot,
  subjectFromLabel,
  type RouteStep,
} from '@/ui/kit';
import { examOwnLabel } from '@/ui/lecons/subjects';
import { missionShortTitle, missionsOnEveningRoute, stepsLine } from '@/ui/missions';
import { plural } from '@/ui/mission-end/text';
import { checkedSteps, findStopoverOfTheDay, revisionPlan } from '@/engines/daily-life/horizon-radar';
import { eveningExams } from '@/engines/daily-life/evening-exams';
import { dayLabel, inDaysPhrase, plannedInDays } from '@/ui/lecons/radar';
import { useUnivers } from '@/ui/univers';
import { heroTitle, multipleMissionsWithTitle } from '@/ui/mission/title';
import { MissionDates } from '@/ui/mission/MissionDates';

function greeting(hour: number) {
  if (hour < 12) return 'Bonjour';
  if (hour < 18) return 'Salut';
  return 'Bonsoir';
}

function todayLabel(date: Date) {
  return date.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
}

const quand = (jours: number) => jours === 1 ? 'hier' : `il y a ${plural(jours, 'jour')}`;

export default function MaBasePage() {
  const childName = useProfileStore((s) => s.childName);
  const parentLabel = useParentLabel();
  const energy = usePrecepteurStore((s) => s.energyCheckin);
  const horizonExams = usePrecepteurStore((s) => s.horizonExams);
  const { panel: reminders } = useReminders(useReminderChild(), 'child', 'home');
  const plan = useEveningPlan(undefined, undefined, reminders);
  const { tasks, task, loaded, stale, now, next, missions } = plan;
  const quiet = energy === 'BIVOUAC_LOW';
  const hasDraft = useHasHomeworkDraft();
  const homeworkAction = hasDraft ? 'Reprendre mon brouillon' : 'Ajouter un devoir';
  const hasSyncedFamily = useFamilyStore((s) => {
    const profile = selectActiveProfile(s);
    return Boolean((profile && !profile.demo && isSyncChildKey(profile.syncChildKey)) || s.serverBackup);
  });
  const univers = useUnivers();
  const byAge = useByAge();
  const { band, maxChoices } = useAgeUi();
  const [energyOpen, setEnergyOpen] = useState(false);

  const remaining = missions.filter((m) => !m.progress.finished);
  // Le choix du téléphone peut précéder l’arrivée du travail dans le cartable de cet appareil.
  const chosen = reminders?.reliable && reminders.pc && reminders.pc === reminders.next?.token ? reminders.next : null;
  const handoff = chosen && chosen.id !== (task?.workId ?? task?.missionId)
    && !plan.completed.includes(chosen.id) && !missions.some(m => m.mission.missionId === chosen.id && m.progress.finished)
    ? chosen : null;
  const verifiedEmpty = loaded && !stale && !task && !hasDraft && !handoff;
  const allDone = verifiedEmpty && missions.length > 0;
  const energyMeta = ENERGY_OPTIONS.find((o) => o.value === energy);

  // La soute garde toutes les missions, anciennes comprises : la carte du soir n'en montre que les dernières bouclées, dans l'ordre de la
  // route (le fait derrière le pion, la mission ouverte sous lui, les autres devant).
  const routeMissions = missionsOnEveningRoute(missions, next);
  const routeSteps: RouteStep[] = routeMissions.map(({ mission, progress }) => ({
    label: heroTitle(mission).split(' ').slice(0, 3).join(' '),
    status: progress.finished ? 'done' : next && mission.missionId === next.mission.missionId ? 'current' : 'todo',
  }));

  const practiceLog = usePrecepteurStore(s=>s.practiceLog);
  const {next:nextExam,finished:reviewedTonight,due}=eveningExams(horizonExams,practiceLog,plan.today,quiet);
  const nextStopover = nextExam && revisionPlan(nextExam).microStopovers.find((s) => !s.completed);
  const stopoverToday = due[0] && findStopoverOfTheDay(due[0]);
  const choices = due.map(exam=>({
    href:'/lecons#revision-' + encodeURIComponent(exam.examId), subject:examTopicInfo(exam).subject,
    title:exam.topicTitleFr, minutes:findStopoverOfTheDay(exam)!.durationMinutes, days:exam.daysUntilExam
  }));
  const revision = choices[0];
  const {guided:suggestion,echo:waitingEcho,spent,eligible} = useRecallQueue(plan);
  const owner = useFamilyStore(s=>s.activeProfileId);
  const [startedRecall,startRecall] = useState<{owner:typeof owner;day:string;item:NonNullable<ReturnType<typeof guidedDue>>}>();
  const current = startedRecall && startedRecall.owner===owner && startedRecall.day===plan.day &&
    eligible.includes(startedRecall.item.lesson.lessonId) &&
    (!startedRecall.item.lesson.lessonId.startsWith('lecon-agent-') ||
      plan.local.some(l=>l.lessonId===startedRecall.item.lesson.lessonId && l.contentRevision===startedRecall.item.lesson.contentRevision))
    ? startedRecall.item : undefined;
  const guided = current ?? suggestion;
  const echoDue = guided ? undefined : waitingEcho;

  const emptyEvening = verifiedEmpty && !missions.length;
  const reviewFirst = emptyEvening && Boolean(stopoverToday || echoDue || guided);
  const freeEvening = emptyEvening && !reviewFirst;

  const secondaryCards = [
    reviewedTonight ? (
      <Card key="revision-finie" data-page-stop="Ma révision du soir" tone="kelp" className="space-y-2">
        <p className="font-semibold">Tu as révisé ce soir. Tu peux t’arrêter ici.</p>
        <ButtonLink href="/lecons#controles-titre" variant="ghost" size="sm">Voir mes contrôles</ButtonLink>
      </Card>
    ) : nextExam && !(task && quiet && choices.length>1) ? (
      <Card key="controle" data-page-stop="Mon prochain contrôle" tone="plain" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SubjectBadge subject={subjectFromLabel(nextExam.subject)} ownLabel={examOwnLabel(nextExam)} short />
          <Chip tone="wax" icon={<CalendarClock />} wrap>
            {inDaysPhrase(nextExam.daysUntilExam)}
            {now && nextExam.daysUntilExam > 1 ? ` · ${dayLabel(nextExam.daysUntilExam, now)}` : ''}
          </Chip>
        </div>
        <p className="font-semibold leading-snug text-ink">{nextExam.topicTitleFr.replace(/\s*\([^)]*\)\s*$/u, '')}</p>
        <Meter value={checkedSteps(nextExam).percent} tone="kelp" label="Étapes de révision faites" />
        <p className="text-[0.85rem] text-ink-soft">
          {checkedSteps(nextExam).label}.
          {stopoverToday
            ? ` Révision facultative · ${stopoverToday.durationMinutes} min.`
            : nextStopover && now
              ? ` Prochaine étape : ${dayLabel(plannedInDays(nextExam, nextStopover), now).toLowerCase()}.`
              : ''}
        </p>
        <ButtonLink href={revision?.href ?? '/lecons#controles-titre'} variant="soft" size="sm" className="mt-auto self-start">
          {stopoverToday ? 'Voir l’étape du jour' : 'Voir mes contrôles'}
        </ButtonLink>
        {choices.length>1 && <p className="text-sm text-kelp">Une seule révision suffit pour ce soir.</p>}
      </Card>
    ) : null,
    guided ? (
      <Card key={guided.selected} data-page-stop="Révision guidée" tone="lilac" className="flex flex-col gap-3">
        <Chip tone="plain" icon={<Zap />} className="self-start" wrap>Révision guidée · {guided.document ? 'Avec un document' : 'Plusieurs choix'}</Chip>
        {!current && spent>0 && <p className="text-sm">Tu peux t’arrêter ici.</p>}
        <p className="font-semibold">{guided.subject} · {guided.topic}</p>
        {current ? <GuidedPractice {...current} guidedRecall onFinish={()=>startRecall(undefined)}/> :
          <Button variant="secondary" size="sm" className="self-start" onClick={()=>startRecall({owner,day:plan.day,item:guided})}>{guided.resume ? 'Reprendre mes choix' : 'Revoir avec ma leçon'}</Button>}
      </Card>
    ) : echoDue ? (
      <Card key="echo" data-page-stop="Question éclair" tone="lilac" className="flex flex-col gap-3">
        <Chip tone="plain" icon={<Zap />} className="self-start bg-raised/70" wrap>
          Question éclair · 20 secondes
        </Chip>
        <p className="font-semibold leading-snug text-ink">
          {echoDue.practice ? echoDue.practice.notion : byAge({
            explorateur: 'Une devinette rapide !',
            aventurier: `Revois ce que tu as appris ${quand(echoDue.daysSinceInitialLearning)}.`,
            pilote: `Retrouve ce que tu as appris ${quand(echoDue.daysSinceInitialLearning)}.`,
          })}
        </p>
        <p className="text-[0.85rem] text-ink-soft">
          {byAge({
            explorateur: 'Un seul clic. Pas besoin d’écrire.',
            aventurier: 'Choisis ta réponse. Tu n’as rien à écrire.',
            pilote: 'Choisis ta réponse.',
          })}
        </p>
        {spent>0 && <p className="text-sm">Tu peux t’arrêter ici.</p>}
        <ButtonLink href={`/missions?echo=${echoDue.echoId}`} variant="secondary" size="sm" className="mt-auto self-start">
          Essayer
        </ButtonLink>
      </Card>
    ) : null,
    // Pas de copie notée à 6-8 ans : la carte n'existe pas pour les Explorateurs.
    band === 'explorateur' ? null : (
      <Card key="copie" data-page-stop="Copie corrigée" tone="plain" className="flex flex-col gap-3">
        <Chip tone="sea" icon={<FileCheck2 />} className="self-start">
          Copie corrigée
        </Chip>
        <p className="font-semibold leading-snug text-ink">
          {byAge({
            aventurier: 'Tu as récupéré une copie notée ?',
            pilote: 'Une copie corrigée à analyser ?',
          })}
        </p>
        <p className="text-[0.85rem] text-ink-soft">
          {byAge({
            aventurier: 'Repère ce que tu as réussi et ce que tu peux refaire.',
            pilote: 'Repère les questions à retravailler.',
          })}
        </p>
        <ButtonLink href="/copie" variant="secondary" size="sm" className="mt-auto self-start">
          {byAge({ aventurier: 'Regarder ma copie', pilote: 'Ouvrir la copie' })}
        </ButtonLink>
      </Card>
    ),
  ]
    .filter(Boolean)
    .slice(0, Math.max(2, maxChoices - 1));

  const reviews = secondaryCards.length > 0 && (
    <section aria-label="Révisions et copies" className={cn('grid grid-cols-1 items-start gap-4', secondaryCards.length >= 3 ? 'md:grid-cols-3' : secondaryCards.length === 2 ? 'md:grid-cols-2' : 'md:max-w-2xl')}>
      {secondaryCards}
    </section>
  );

  const companionLine = quiet && task ? (task.kind === 'devoir' ? 'Une seule étape pour commencer. Ensuite, tu peux faire une pause.' : 'Commence par une partie de la leçon. Tu pourras faire une pause.')
    : task?.hint?.urgent ? 'Une étape, puis une pause si tu veux.'
    : task && (!next || tasks.length > remaining.length)
      ? task.kind === 'leçon' ? 'Ta leçon est prête. Avance à ton rythme.' : 'On commence par ton devoir.'
    : !task && !loaded ? 'Je regarde ce qui est prêt pour toi.'
    : !task && stale ? 'On peut continuer avec ce qui est sur cet appareil.'
    : allDone && plan.drawings.length ? 'Défi réussi. Pense aux dessins à joindre avant de rendre ton travail.'
    : allDone && plan.reviewCount ? 'Ton travail est fini pour ce soir. Tu peux te détendre.'
    : allDone
    ? byAge({
        explorateur: 'Tout est fini ! Tu as été super. Ta soirée est libre.',
        aventurier: 'Tout est bouclé. Ta soirée est à toi.',
        pilote: 'Tout est fait. Soirée libre.',
      })
    : next
      ? remaining.length === 1
        ? byAge({
            explorateur: 'Il reste un devoir. On le fait ensemble ?',
            aventurier: 'Il te reste un devoir. On y va étape par étape.',
            pilote: 'Il te reste un devoir.',
          })
        : byAge({
            explorateur: `Il y a ${remaining.length} devoirs. On commence par le premier ?`,
            ...multipleMissionsWithTitle(remaining.length, missionShortTitle(next.mission)),
          })
      : hasDraft ? 'Tu peux reprendre ton brouillon dans « Devoirs ».'
      : handoff ? 'Ton travail est prêt.'
      : stopoverToday ? 'Ton étape de révision est prête.'
      : guided ? 'Ta révision guidée est prête.' : echoDue ? 'Ta question éclair est prête.'
      : 'Ta révision guidée est prête.';

  const existingReminders = <>
    {plan.canPlan && <Link href="/parents#planning" className="tap flex items-center rounded-btn bg-kelp-soft px-4 py-2 font-semibold underline">
      Un devoir n’est pas pour demain ? Choisis le jour avec un adulte
    </Link>}
    <DrawingReminders plan={plan} />
    {plan.reviewCount > 0 && <Link href="/parents#relecture" className="tap flex items-center gap-2 rounded-btn bg-kelp-soft px-4 py-2 font-semibold underline">
      {plan.reviewCount === 1 ? '1 réponse à relire avec un adulte' : plan.reviewCount + ' réponses à relire avec un adulte'}
    </Link>}
  </>;
  const companion = <CompanionSays mood={allDone ? 'fier' : 'calme'} text={companionLine} scene="ambient">
    {companionLine}
  </CompanionSays>;
  return (
    <div className="evening-home space-y-6">
      {/* Accueil */}
      <section className="space-y-3.5">
        {/* Dès la tablette, la météo d'énergie fermée (une pastille) se range sur la ligne de la date au lieu d'occuper sa propre
            rangée : « Commencer » reste au-dessus du pli sur iPad paysage à tout palier d'âge. Le DOM garde l'ordre de lecture
            (date, salut, énergie) ; sur téléphone, la pastille passe sous le salut. */}
        <div className="welcome-view grid grid-cols-1 gap-y-0.5 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-x-4">
          <Eyebrow className="sm:col-start-1 sm:row-start-1 sm:self-center">{now ? todayLabel(now) : ' '}</Eyebrow>
          {/* Un prénom long sans tiret (24 lettres au plus) se coupe plutôt que de pousser la page de côté. */}
          <h1 className="text-[2rem] leading-tight text-ink [overflow-wrap:anywhere] sm:col-span-2 sm:row-start-2 sm:text-[2.35rem]">
            {/* Le salut dépend de l'heure : tant qu'elle n'est pas connue, pas de salut (« Salut » devenait « Bonsoir » un instant après). */}
            {now ? `${greeting(now.getHours())} ` : null}
            {childName}.
          </h1>
          {/* Météo d'énergie (1 clic) */}
          {energyMeta && !energyOpen ? (
            <section aria-labelledby="energie-titre" className="mt-1.5 flex flex-wrap items-center gap-2 sm:col-start-2 sm:row-start-1 sm:mt-0">
              <h2 id="energie-titre" className="sr-only">Ton énergie maintenant</h2>
              <Chip tone="accent" wrap icon={energyMeta.icon}>
                Mon énergie · {energyMeta.label}
              </Chip>
              {/* Cible entière (44 à 58 px selon l'âge) : la marge négative la laisse déborder sur la marge du haut et l'interligne du salut. */}
              <button
                type="button"
                onClick={() => setEnergyOpen(true)}
                className="press tap rounded-chip px-3 text-[0.85rem] font-medium text-ink-soft hover:bg-ink/5 hover:text-ink sm:-my-2.5"
              >
                Changer
              </button>
            </section>
          ) : null}
        </div>
        {!task && existingReminders}
        {!freeEvening && !task && companion}
      </section>

      {/* Météo d'énergie ouverte (« Changer », ou pas encore d'énergie) : toute la largeur, sous la bulle de Cap */}
      {energyOpen || !energyMeta ? (
        <section aria-labelledby="energie-titre">
          <Card tone="plain" className="space-y-3">
            <h2 id="energie-titre" className="text-[1.15rem] text-ink">
              {byAge({ explorateur: 'Comment tu te sens ?', aventurier: 'Comment tu te sens ?', pilote: 'Énergie' })}
            </h2>
            <EnergyCheckin onKeepOpen={() => setEnergyOpen(true)} />
            {energyOpen ? (
              <button type="button" className="press tap -mx-3 rounded-chip px-3 text-[0.85rem] font-medium text-ink-soft underline-offset-4 hover:underline" onClick={() => setEnergyOpen(false)}>
                J’ai choisi
              </button>
            ) : null}
          </Card>
        </section>
      ) : null}

      {reminders?.later && <ButtonLink size="sm" variant="soft" href="/moi/rappels">
        Rendez-vous devoirs : {reminders.later.day === reminders.day ? 'aujourd’hui' : 'demain'} à {reminderHour(reminders.later.at)}
      </ButtonLink>}
      {handoff && reminders && loaded && <ButtonLink variant="primary" href={taskHref(handoff, reminders.child, false)}>
        {handoff.kind === 'exam' ? 'Reprendre ma révision' : 'Ouvrir le travail choisi'} · {handoff.title}
      </ButtonLink>}
      {reminders?.request && <ButtonLink size="sm" href="/moi/rappels" variant="soft">
        {reminders.request.owner ? reminders.request.owner + ' a répondu' : 'Ma demande d’aide'}
      </ButtonLink>}
      {!task && !handoff && <Invitation plan={plan} />}
      {freeEvening && <FreeTime />}
      {reviewFirst && reviews}
      {/* Carte du soir : LA grande action mise en valeur dès le haut de la carte + fresque panoramique compacte */}
      <section aria-labelledby="carte-titre" className="evening-layout">
        <Card tone="raised" className="evening-priority flex flex-col overflow-hidden p-0" data-plan-columns={(!quiet && !stale && tasks.length > 1) || undefined}>
          <div className="evening-head flex flex-wrap items-end justify-between gap-3 px-5 pt-3.5 pb-2 sm:px-6">
            <div>
              {univers.id !== 'horizon' && <Eyebrow className="leading-none">Ton univers · {univers.name}</Eyebrow>}
              <h2 id="carte-titre" className={cn('mt-0.5 leading-tight text-ink sm:text-[1.5rem]', task?.hint?.urgent ? 'text-[1.15rem]' : 'text-[1.4rem]')}>
                {!task && !loaded ? 'Je cherche tes devoirs…'
                  : !task && stale ? 'Je ne vois pas tes nouveaux devoirs'
                  : task?.hint?.urgent ? task.hint.label
                  : task?.examId ? task.hint?.label
                  : task && quiet ? 'Un petit pas pour commencer'
                  : task && (!next || tasks.length > remaining.length)
                    ? task.started ? 'Là où tu en étais' : task.kind === 'leçon' ? 'Ta prochaine leçon' : 'Ton prochain devoir'
                  : hasDraft && !task ? 'Ton brouillon t’attend'
                  : allDone && plan.drawings.length ? 'Tes réponses sont prêtes'
                  : allDone
                  ? 'Tes devoirs sont terminés'
                  : missions.length === 0
                    ? plan.older.length || plan.adjusted.length ? 'Rien à faire pour ce soir' : 'Aucun devoir pour le moment'
                    : `${remaining.length} devoir${remaining.length > 1 ? 's' : ''} à faire`}
              </h2>
            </div>
            {reminders && <ButtonLink variant="ghost" size="sm" href="/moi/rappels">Mes rappels</ButtonLink>}
          </div>
          {stale && <p role="status" className="px-5 pb-2 text-sm text-ink-soft sm:px-6">Je n’arrive pas à voir ce que ta famille a envoyé. Réessaie plus tard.</p>}
          <div data-page-stop={task ? task.title : undefined} className="evening-action px-5 pb-2.5 sm:px-6">
            {next ? (
              <div className="first-task flex flex-col gap-3 rounded-card border border-accent/25 bg-accent-soft/30 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-center gap-3">
                  <SubjectDot subject={next.mission.subjectBridgeColor} />
                  <div className="min-w-0">
                    <p className="work-kind">Devoir · {subjectNameOf(next.mission.subjectBridgeColor, next.mission.subjectLabel, true)}</p>
                    {/* Deux lignes, pas une seule coupée : avec un grand texte sur un petit écran, le nom du devoir doit rester lisible. */}
                    <p className="next-name break-words font-semibold leading-snug text-ink">{missionShortTitle(next.mission)}</p>
                    {/* Les étapes de CETTE mission, en mots neutres : les repères de la route en dessous sont les missions de la soirée. */}
                    <p className="text-[0.88rem] leading-snug text-ink-soft">
                      {next.mission.exerciseReference && `${next.mission.exerciseReference} ·`} {next.progress.stepsFinished ? 'Défi Flash à faire : une question rapide' : stepsLine(next.progress)}
                    </p>
                    {!quiet && !stale && !!task.minutes && <p className="text-sm text-ink-soft">Environ {task.minutes} min</p>}
                    {(!task.hint?.urgent || plan.adjusted.some(i => i.id === next.mission.missionId)) && <MissionDates mission={next.mission} showPlan={false} />}
                  </div>
                </div>
                <ButtonLink
                  href={`/missions/${next.mission.missionId}`}
                  variant="primary"
                  size="xl"
                  sound="whoosh"
                  iconRight={<ArrowRight />}
                  // Petit écran et grand texte : un bouton plus étroit, pour que « Commencer » ne se coupe pas en deux lignes.
                  className="shrink-0 max-sm:px-5"
                >
                  {next.progress.started ? 'Je reprends' : 'Commencer'}
                </ButtonLink>
              </div>
            ) : task ? (
              <div className="first-task flex flex-col gap-3 rounded-card border border-accent/25 bg-accent-soft/30 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                {task.subjectBridgeColor ? <SubjectDot subject={task.subjectBridgeColor} /> : <BookOpen className="size-6 shrink-0 text-accent-deep dark:text-accent" aria-hidden />}
                <div className="min-w-0 flex-1">
                  <p className="work-kind">{task.kind === 'leçon' ? 'Leçon' : 'Devoir'}{task.subjectBridgeColor && ` · ${subjectNameOf(task.subjectBridgeColor, task.subjectLabel, true)}`}</p>
                  <p className="next-name font-semibold leading-snug text-ink [overflow-wrap:anywhere]">{task.title}</p>
                  {!quiet && !stale && !!task.minutes && <p className="text-sm text-ink-soft">Environ {task.minutes} min</p>}
                </div>
                <ButtonLink href={task.href} variant="primary" size="xl" sound="whoosh" iconRight={<ArrowRight />} className="shrink-0 max-sm:px-5">
                  {task.started ? 'Je reprends' : task.href.startsWith('/devoirs-famille') ? 'Voir mes devoirs' : 'Commencer'}
                </ButtonLink>
              </div>
            ) : allDone ? (
              <div className="flex flex-col gap-3 rounded-card border border-line/60 bg-bg/40 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="flex items-center gap-2 text-ink">
                  <PartyPopper className="size-5 text-kelp" />
                  Tu peux montrer tes réussites à {parentLabel}.
                </p>
                <ButtonLink href="/moi/exploits" variant="secondary" size="lg">
                  Voir mes exploits
                </ButtonLink>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line/60 bg-bg/40 px-4 py-3">
                {hasDraft && <p className="text-ink-soft">Ton devoir est commencé.</p>}
                <ButtonLink href="/missions?ajouter" variant={verifiedEmpty ? 'secondary' : 'primary'} size="lg" icon={hasDraft ? undefined : <Plus />}>
                  {homeworkAction}
                </ButtonLink>
              </div>
            )}
          </div>

          {task && <div className="evening-note space-y-2 px-5 pb-2 sm:px-6">
            {existingReminders}
            {(quiet || task.hint?.urgent || (!task.started && tasks.length === remaining.length)) && companion}
          </div>}
          <EveningTrail choices={choices} revision={revision} tasks={tasks} quiet={quiet} stale={!loaded || stale} review={stopoverToday
            ? `Révision pour le contrôle · ${stopoverToday.durationMinutes} min` : guided ? guided.topic : echoDue ? (echoDue.practice?.notion ?? 'Question éclair') + ' · 20 secondes' : undefined} />

          {/*
            Fresque panoramique (~144 px de haut au lieu de 288 px) : laisse le devoir actif et « Commencer » largement au-dessus du pli.
            Le bas (en rem, il suit la taille du texte) porte l'étiquette de la mission en cours, posée sous le dessin : à 1,6 rem,
            l'étiquette (30 px) touchait le trait de « Ajouter un devoir ».
          */}
          {(routeSteps.length > 1 && (!task || (next && !quiet && tasks.length === remaining.length))) && <div className="px-3 pb-[2.25rem] pt-0.5 sm:px-6">
            <RouteMap steps={routeSteps} reperes="missions" hauteur={144} />
          </div>}

          {task || allDone || hasSyncedFamily ? (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/50 bg-bg/35 px-5 py-1 sm:px-6">
              {task || allDone ? (
                <Link
                  href="/missions?ajouter"
                  className="press tap inline-flex items-center gap-1.5 rounded-chip px-3 text-[0.86rem] font-medium text-ink-soft hover:bg-ink/5 hover:text-ink"
                >
                  <Plus aria-hidden="true" className="size-4" />
                  {homeworkAction}
                </Link>
              ) : null}
              {hasSyncedFamily ? (
                <Link
                  href="/devoirs-famille"
                  className="press tap inline-flex items-center gap-1.5 rounded-chip px-3 text-[0.86rem] font-medium text-ink-soft hover:bg-ink/5 hover:text-ink"
                >
                  Devoirs de ma famille
                </Link>
              ) : null}
            </div>
          ) : null}
        </Card>
      </section>

      {/* Les annonces d'un jour viennent sous la carte du soir, pas au-dessus : à leur hauteur (100 à 200 px), elles poussaient
          « Commencer » sous le pli sur iPad paysage. Elles restent à l'écran jusqu'à ce que l'enfant les ferme. */}
      {/* Carnet de tampons : une petite carte discrète, seulement s'il y a du nouveau (se ferme d'un clic) */}
      {plan.upcoming.length > 0 && <section aria-label="À venir" className="rounded-card border border-line bg-surface px-5 py-3">
        <h2 className="text-base text-ink">À venir · {missionShortTitle(plan.upcoming[0].mission)}</h2>
        <MissionDates mission={plan.upcoming[0].mission} />
      </section>}
      <NewStampCard />

      {/* Cap a changé d'allure avec l'âge : on le dit une fois, l'enfant peut garder l'ancienne */}
      <GrowthNotice />
      <TrialReview now={now} />

      <PastAssignments plan={plan}/>
      {!reviewFirst && (reviews && ((quiet && task) || (!nextExam && !echoDue && !guided && !reviewedTonight))
        ? <details className="child-options"><summary>{quiet && task ? 'Voir les révisions et les autres activités' : 'Revoir une copie corrigée'}</summary>{reviews}</details>
        : reviews)}
      {task ? (
        <details className="child-options">
          <summary>Faire une pause et jouer</summary>
          <FreeTime compact />
        </details>
      ) : !freeEvening && <FreeTime compact={!allDone} />}
      <details className="child-options">
        <summary>Ta semaine</summary>
        <WeekTrail />
      </details>
    </div>
  );
}
