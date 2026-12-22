import { z } from 'zod';
import { childKey, day, lessonRevisionSchema } from '@/shared/agent/schema';
import { localIsoDay } from '@/engines/daily-life/day-clock';
import { examDays, HORIZON_MAX_DAYS, remainingRevisionDates, STAGE_LABEL } from '@/engines/daily-life/horizon-radar';
import { draftSubjectLabel } from '@/shared/agent/college-subjects';
import { dateFr, draftTitle } from './handoff';
import { visibleDrafts } from './lesson-library';
import { AgentError, type Draft } from './storage';

export const examPlanQuery = z.object({
  child: childKey,
  exam_on: day.describe('Date réelle du contrôle confirmée par le parent ou lisible sur le document. Ne pas deviner.'),
  lesson: lessonRevisionSchema.optional().describe('Leçon publiée par le connecteur, avec son draft_id et sa version courante.'),
}).strict();

// Reuse the school's actual revision calendar. Never fetch private exam entries,
// grades or completion flags. A proposal is not an announcement or a reminder.
export async function planExam(drafts: Draft[], q: z.infer<typeof examPlanQuery>, origin: string) {
  const today = localIsoDay(new Date());
  if (!examDays(today, q.exam_on))
    throw new AgentError('Indiquez une date confirmée entre demain et les ' + HORIZON_MAX_DAYS + ' prochains jours.');
  const dates = remainingRevisionDates(today, q.exam_on);
  const review = new URL('/parents/controles#annoncer', origin);
  let lesson: (NonNullable<typeof q.lesson> & { title: string; subject: string; release_on: string; review_url: string }) | undefined;
  if (q.lesson) {
    const ref = q.lesson;
    const d = drafts.find(d => d.id === ref.draft_id && d.child === q.child && d.kind === 'lesson' && d.status === 'published');
    const v = d?.delivery;
    if (!d || !v?.lesson || v.status !== 'published' || v.kind !== 'lesson' || v.child !== q.child ||
        v.id !== d.id || v.version !== d.version || !(await visibleDrafts(drafts, [d], false)).length)
      throw new AgentError('Leçon indisponible. Relire le cartable de cet enfant avec list_lessons.', 404);
    if (d.version !== ref.version) throw new AgentError('La leçon a changé. Relire sa version avant de préparer les révisions.', 409);
    lesson = { ...ref, title: draftTitle(d), subject: draftSubjectLabel(d.payload), release_on: v.release_on,
      review_url: origin + '/parents/a-valider/' + encodeURIComponent(d.id) };
    // Opaque reference only. The form resolves title and subject from the local
    // lesson on the selected profile, never from untrusted URL text.
    review.searchParams.set('fiche', d.id);
    review.searchParams.set('version', String(d.version));
    review.searchParams.set('revision', String(v.lesson.contentRevision ?? 0));
    review.searchParams.set('controle', q.exam_on);
  }
  const steps = dates.map(({ stage, day }) => ({
    day, activity: STAGE_LABEL[stage], ...(lesson && { lesson_released: lesson.release_on <= day }),
  }));
  const warning = lesson && lesson.release_on > dates[0].day
    ? 'La leçon sera disponible le ' + dateFr(lesson.release_on) + (lesson.release_on >= q.exam_on
      ? ', trop tard pour réviser avant le contrôle.' : ', après le début des révisions.') + ' Prévoir un autre document pour réviser.'
    : undefined;
  return {
    child: q.child, today, exam_on: q.exam_on, lesson, steps, warning, saved: false, read_only: true,
    existing_exam_status: 'unknown',
    review_url: review.href,
    parent_summary: 'Contrôle proposé le ' + dateFr(q.exam_on) + (lesson ? ' · ' + lesson.subject + ' · « ' + lesson.title + ' »' : '') +
      '. ' + steps.map(s => dateFr(s.day) + ' : ' + s.activity).join(' · ') + '. ' + (warning ? warning + ' ' : '') +
      'Cette simulation n’a rien ajouté. Le contrôle est peut-être déjà inscrit. Seul le parent peut le vérifier, dans « Contrôles à venir » de l’Espace Parents.',
    next_action: 'Donner ce lien au parent. Dans « Contrôles à venir », vérifier le profil et la date. Si le contrôle existe déjà, ne pas l’ajouter une seconde fois.' +
      (lesson ? ' Sinon, si la leçon est disponible sur cet appareil, choisir « Utiliser cette proposition ».' : ' Sinon, remplir le formulaire.') +
      ' Vérifier les champs avant de confirmer. Ne pas créer de devoir à la place du contrôle.',
  };
}
