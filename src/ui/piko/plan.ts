import type { Panel } from '@/shared/reminders';
import type { AgentReceipt } from '@/stores/agentContent';
import type { SubjectBridgeColor } from '@/ai/schemas/monoconsigne.schema';
import { missingWork } from '@/ui/mission/submission';
import { useToolDraftStore } from '@/ui/outils/useToolDraft';
import { useEffect, useState } from 'react';
import { selectActiveProfile, useFamilyStore } from '@/stores/useFamilyStore';
import { isSyncChildKey } from '@/stores/syncRecipients';
import { titleWithPart, type HomeworkItem } from '@/shared/family-homework';
import { useStampBook } from '@/ui/carnet/useStampBook';
import { familyFetch } from '@/ui/famille/shared-client';
import { addDaysToIsoDay, frenchDayMonth, eveningDayKey, isIsoDay, localIsoDay } from '@/engines/daily-life/day-clock';
import { awaitingReview, effectiveHomeworkDecision } from '@/stores/missionContinuity';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useNow } from '@/ui/hooks';
import { findStopoverOfTheDay, revisionPlan } from '@/engines/daily-life/horizon-radar';
import { isReadableExam } from '@/ui/parents/lisible';
import { sortExamsByDate } from '@/ui/lecons/radar';
import { getLesson, lessonIdForExam, listLessons } from '@/ui/lecons/data';
import { progressChanged, useCompletedOnServer } from '@/ui/lecons/FamilyLessonProgress';
import { lessonHref } from '@/ui/lecons/radar';
import { shelfState, useLessonProgress, type ShelvedLesson } from '@/ui/lecons/useLessonProgress';
import { assignmentOrder, dueHint, missionShortTitle, useMissionsWithProgress } from '@/ui/missions';

type SubjectInfo = { subjectBridgeColor?: SubjectBridgeColor; subjectLabel?: string };
export interface Task extends SubjectInfo {
  missionId?: string; workId?:string;
  reference?: string;
  title: string; examId?: string; href: string; kind: 'devoir' | 'leçon'; minutes?: number; started?: boolean; due?: string; hint?: ReturnType<typeof dueHint> }
type Lesson = SubjectInfo & { lessonId: string; chapterTitle: string; stopovers?: readonly unknown[]; part?: { number: number; total: number } };

export function lessonPlan(local: Lesson[], courses: Pick<HomeworkItem, 'id' | 'title' | 'completed'>[],
  started: string[], shelf: Record<string, ShelvedLesson>, completed: Set<string>, boardHref?: string, resume: Record<string, string> = {}) {
  const available = new Map(local.map(l => [l.lessonId, titleWithPart(l.chapterTitle, l.part)]));
  for (const c of courses) available.set(c.id, c.title);
  const done = new Set([...completed, ...courses.filter(c => c.completed).map(c => c.id)]);
  // La bibliothèque en libre accès ne constitue pas du travail attribué.
  for (const id of started) {
    const lesson = !available.has(id) && getLesson(id);
    if (lesson) available.set(id, lesson.chapterTitle);
  }
  const tasks: Task[] = [];
  for (const id of new Set([...started, ...available.keys()])) {
    if (!available.has(id) || shelfState(shelf, id) || done.has(id)) continue;
    const lesson = local.find(l => l.lessonId === id) ?? getLesson(id);
    const count = lesson?.stopovers?.length;
    // Un repère de durée, jamais une échéance. Le cartable distant ne donne pas le détail des étapes.
    const minutes = !count ? undefined : resume[id] === 'anglais' ? 2 : 2 + count * (resume[id] === 'ancrage' ? 1 : 2);
    tasks.push({workId:id, title: available.get(id)!, kind: 'leçon', started: started.includes(id), minutes,
      subjectBridgeColor: lesson?.subjectBridgeColor, subjectLabel: lesson?.subjectLabel,
      href: boardHref && !lesson ? boardHref : lessonHref(id) });
  }
  return { tasks, task: tasks[0] ?? null, completed: [...done].filter(id => !shelfState(shelf, id)) };
}

// Le cartable comprend aussi les devoirs publiés qui n’ont pas encore été ouverts sur cet appareil.
function useBoard(child: string | null) {
  const [snapshot, set] = useState<{ child: string; items: HomeworkItem[]; stale: boolean }>();
  useEffect(() => {
    if (!child) return;
    let pending: AbortController | undefined;
    let last = -Infinity;
    let delay = 60_000;
    const owner = child;
    const fallback = () => set(old => ({ child: owner, stale: true, items: old?.child === owner ? old.items : [] }));
    function load() {
      if (!child || document.hidden || pending || Date.now() - last < 5_000) return;
      if (!navigator.onLine) { fallback(); return; }
      last = Date.now();
      const request = new AbortController();
      pending = request;
      const path = 'cartable?' + new URLSearchParams({ child });
      // Une panne ne bloque pas la partie et ne fait pas disparaître les devoirs déjà connus.
      const timeout = window.setTimeout(() => { request.abort(); fallback(); }, 3500);
      void familyFetch<{ items: HomeworkItem[] }>(path, undefined, request.signal).then(result => {
        if (!request.signal.aborted) {
          delay = 60_000;
          set({ child, stale: false, items: result.items.filter(item => item.child === child && item.status === 'published') });
        }
      }).catch(() => {
        delay = Math.min(300_000, delay * 2);
        if (!request.signal.aborted) fallback();
      }).finally(() => { clearTimeout(timeout); pending = undefined; });
      request.signal.addEventListener('abort', () => clearTimeout(timeout), { once: true });
    }
    load();
    const timer = window.setInterval(() => { if (Date.now() - last >= delay) load(); }, 60_000);
    window.addEventListener('online', load);
    window.addEventListener(progressChanged, load);
    document.addEventListener('visibilitychange', load);
    return () => {
      pending?.abort();
      clearInterval(timer);
      window.removeEventListener('online', load);
      window.removeEventListener(progressChanged, load);
      document.removeEventListener('visibilitychange', load);
    };
  }, [child]);
  return !child ? { items: [], stale: false } : snapshot?.child === child ? snapshot : null;
}

// L’import ne réinstalle pas un devoir retiré de la soute après sa livraison.
// Le cartable reste consultable pour le rouvrir, sans le compter comme terminé.
// Un autre envoi, une version différente ou un reçu absent restent à faire.
export function outsideMissions(item: HomeworkItem, known: Set<string>, receipts: Record<string, AgentReceipt>) {
  const prefix = 'mission_agent_';
  if (item.kind !== 'mission' || item.status !== 'published' || known.has(item.id) ||
      !item.id.startsWith(prefix) || !item.deliveryVersion || !Number.isSafeInteger(item.deliveryVersion) ||
      item.deliveryVersion < 1) return false;
  return receipts[`${item.id.slice(prefix.length)}@${item.deliveryVersion}@published`] === 'delivered';
}

export function pendingInBoard(items: HomeworkItem[], known: Set<string>, stamps: Record<string, unknown>, today: string,
  receipts: Record<string, AgentReceipt> = {}) {
  return items.filter(item => item.kind === 'mission' && item.status === 'published' && !item.completed &&
    (!item.release || item.release <= today) && !known.has(item.id) && !Object.hasOwn(stamps, 'mission:' + item.id) &&
    !outsideMissions(item, known, receipts));
}

export function remainingInBoard(...args: Parameters<typeof pendingInBoard>) {
  return pendingInBoard(...args)[0];
}

export interface PastHomework { created?: string; minutes?:number; previousChoice?: string; started?: boolean; id: string; title: string; due?: string; decision?: string; href: string }

export function useEveningPlan(board?: HomeworkItem[], justFinished?: string, notice?:Panel) {
  const now = useNow();
  const today = now ? localIsoDay(now) : '';
  const held = useMissionsWithProgress();
  const reviews = usePrecepteurStore(s=>s.answerReviews);
  const drafts = useToolDraftStore(s=>s.drafts);
  const reviewCount = held.reduce((total,{mission})=>total+awaitingReview(reviews,mission.missionId).length,0);
  const receipts = usePrecepteurStore(s => s.agentReceipts);
  const decisions = usePrecepteurStore(s => s.homeworkDecisions);
  const exams = usePrecepteurStore(s => s.horizonExams);
  const local = usePrecepteurStore(s => s.importedLessons);
  const profile = useFamilyStore(selectActiveProfile);
  const child = profile && !profile.demo && isSyncChildKey(profile.syncChildKey) ? profile.syncChildKey : null;
  const reminder = notice?.child===child?notice:undefined;
  const elsewhere = new Set(reminder?.reliable?reminder.elsewhere.map(t=>t.id):[]);
  const preferred=reminder?.reliable&&reminder.pc&&reminder.pc===reminder.next?.token?reminder.next.id:null;
  const stamps = useStampBook(s => s.stamps);
  const remote = useCompletedOnServer();
  const { done, resume, shelf, maps } = useLessonProgress();
  const snapshot = useBoard(board ? null : child);
  const items = (board ?? snapshot?.items ?? []).filter(i => (!child || i.child === child) && i.status === 'published' && (!i.release || i.release <= today));
  const completed = new Set(items.filter(i => i.kind === 'mission' && i.completed).map(i => i.id));
  const older: PastHomework[] = [];
  const adjusted: PastHomework[] = [];
  const flexible: PastHomework[] = [];
  function decisionFor(id: string, due?: string) {
    return effectiveHomeworkDecision(decisions[id], due, today);
  }
  function planned(id: string, due?: string) {
    const choice = decisionFor(id, due);
    return isIsoDay(choice) ? choice : due;
  }
  function timing(id: string, original?: string) {
    const due = planned(id,original);
    const hint = isIsoDay(decisionFor(id, original)) ? {urgent: true, label:'Prévu ensemble le ' + frenchDayMonth(due)} : dueHint(due,today);
    return {due,hint};
  }
  function schedule(item: PastHomework) {
    const decision = decisionFor(item.id, item.due);
    const due = planned(item.id, item.due);
    if (decision === 'handed-in' || (isIsoDay(decision) && decision > today)) {
      adjusted.push({ ...item, decision });
      return null;
    }
    if (isIsoDay(due) && due < today) {
      older.push(item);
      return null;
    }
    if (isIsoDay(decision)) adjusted.push({ ...item, decision });
    else if (today && item.due && item.due > addDaysToIsoDay(today,1) && item.id !== justFinished)
      flexible.push({ ...item, previousChoice: decisions[item.id] });
    return item;
  }
  const upcoming = !today ? [] : held.filter(({ mission, progress }) => !progress.finished && !completed.has(mission.missionId) && mission.releaseOnIso && mission.releaseOnIso > today)
    .sort((a, b) => a.mission.releaseOnIso!.localeCompare(b.mission.releaseOnIso!));
  const available = held.flatMap(item => {
    const {mission,progress} = item;
    if (mission.releaseOnIso && mission.releaseOnIso > today) return [];
    if (!progress.finished && elsewhere.has(mission.missionId)) return [];
    if (progress.finished || completed.has(mission.missionId))
      return [{mission,progress: {...progress,finished:true}}];
    const slot = schedule({id:mission.missionId, created:mission.createdAtUtc, started:progress.started,
      minutes: 2 * (progress.total-progress.done) + (progress.flashPassed ? 0 : 1), title:missionShortTitle(mission), due:mission.dueOnIso,
      href:'/missions/'+encodeURIComponent(mission.missionId)});
    if (!slot) return [];
    return [item];
  });
  const known = new Set(held.map(m => m.mission.missionId));
  if (justFinished) known.add(justFinished);
  for(const id of elsewhere)known.add(id);
  const missing = pendingInBoard(items, known, stamps, today, receipts).flatMap(item => {
    const slot = schedule({id:item.id,title:item.title,created:item.created,due:item.dueOnIso,href:'/devoirs-famille?enfant='+encodeURIComponent(item.child)});
    return slot ? [item] : [];
  });
  const missions = [...available].sort((a,b) => assignmentOrder({due:planned(a.mission.missionId,a.mission.dueOnIso),started:a.progress.started},
    {due:planned(b.mission.missionId,b.mission.dueOnIso),started:b.progress.started},today));
  const lessons = lessonPlan(local, items.filter(i => i.kind === 'lesson'), [...Object.keys(resume), ...Object.keys(maps)], shelf,
    new Set([...remote, ...Object.keys(done)]), child ? '/devoirs-famille?enfant=' + encodeURIComponent(child) : undefined, resume);
  lessons.tasks = lessons.tasks.filter(t=>!t.workId||!elsewhere.has(t.workId));
  const work: { local?: typeof missions[number]; task: Task }[] = [];
  for (const item of missions) {
    const { mission, progress } = item;
    if (progress.finished || mission.missionId === justFinished) continue;
    work.push({ local: item, task: { kind: 'devoir', title: missionShortTitle(mission), started: progress.started,
      missionId: mission.missionId, reference: mission.exerciseReference,
      subjectBridgeColor: mission.subjectBridgeColor, subjectLabel: mission.subjectLabel,
      ...timing(mission.missionId,mission.dueOnIso),
      minutes: 2 * (progress.total - progress.done) + (progress.flashPassed ? 0 : 1),
      href: '/missions/' + encodeURIComponent(mission.missionId) } });
  }
  for (const item of missing) work.push({ task: { workId:item.id,kind: 'devoir', title: item.title,
    ...timing(item.id,item.dueOnIso),
    href: '/devoirs-famille?enfant=' + encodeURIComponent(item.child) } });
  work.sort((a, b) => assignmentOrder(a.task, b.task, today));
  const pending = work.flatMap(w => w.local ? [w.local] : []);
  // Un contrôle ne crée jamais de travail obligatoire. Il départage les leçons déjà actives.
  const active = listLessons(local).filter(l => lessons.tasks.some(t => t.href === lessonHref(l.lessonId)));
  const priority = new Map<string, number>();
  for (const exam of sortExamsByDate(exams.filter(isReadableExam)).map(revisionPlan)) {
    if (exam.daysUntilExam < 1 || !findStopoverOfTheDay(exam)) continue;
    const id = lessonIdForExam(exam,active);
    const task = id && lessons.tasks.find(t => t.href === lessonHref(id));
    if (!task || !id) continue;
    task.examId = exam.examId;
    task.href = lessonHref(id, exam.examId);
    task.hint = {urgent:false, label:exam.daysUntilExam === 1 ? 'Contrôle demain' : 'Contrôle le ' + frenchDayMonth(exam.examDateIso)};
    priority.set(exam.examId,priority.size);
  }
  const rank = (t: Task) => (t.workId??t.missionId)===preferred ? -1 : t.hint?.urgent ? 0 : t.examId ? 1 : 2;
  const tasks = [...work.map(w => w.task), ...lessons.tasks].sort((a,b) =>
    rank(a) - rank(b) || (a.examId && b.examId ? priority.get(a.examId)! - priority.get(b.examId)! :
      assignmentOrder(a,b,today)));
  const next = work.find(w=>w.task===tasks[0])?.local;
  const drawings = missions.flatMap(({mission,progress}) => {
    const label = progress.finished && missingWork(mission,drafts);
    if (!label) return [];
    const item = {id:mission.missionId,title:missionShortTitle(mission),label, created:mission.createdAtUtc, due:mission.dueOnIso,
      href:'/missions/'+encodeURIComponent(mission.missionId)};
    if (decisions[item.id] === 'handed-in') {
      adjusted.push({...item, decision:'handed-in'});
      return [];
    }
    const late = !!item.due && item.due < today;
    return [{...item, late, urgent: !late && !!dueHint(item.due,today)?.urgent}];
  }).sort((a,b)=>Number(b.urgent)-Number(a.urgent) || Number(a.late)-Number(b.late) ||
    (a.due ?? '9999').localeCompare(b.due ?? '9999'));
  const canPlan = !!tasks.length && !snapshot?.stale && !!now && !!snapshot && !missing.length &&
    tasks.every(t => t.kind === 'devoir' && flexible.some(i => !i.started && !i.previousChoice && i.href === t.href));
  return { canPlan, drawings, reviewCount, loaded: !!now && snapshot !== null, stale: !!snapshot?.stale, now, missions, next, upcoming, today, older, adjusted, flexible,
    pending, missing, lessonTasks: lessons.tasks, tasks, task: tasks[0] ?? null, day: now ? eveningDayKey(now) : '', local, completed: lessons.completed };
}
