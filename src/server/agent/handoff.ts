import { dueStatus, practicePlan } from '@/shared/agent/practice-plan';
import { z } from 'zod';
import { localIsoDay } from '@/engines/daily-life/day-clock';
import { childKey, day, text } from '@/shared/agent/schema';
import { draftSubjectLabel } from '@/shared/agent/college-subjects';
import { draftTitle } from './publication-title';
import { dueDay, missionIndex } from './mission-index';
import { feedbackInfo } from './draft-feedback';
import { pendingOverview } from './pending-documents';
import { activityNote, availability, deliveryActivity, publicationDates, publicationInfo, receiptStatus } from './publication-info';
import { lessonLibrary, readIndex, visibleDrafts } from './lesson-library';
import { AgentError, draftExpiresAt, SOURCE_TTL, type AgentData, type Draft } from './storage';

export { draftTitle } from './publication-title';
export { availability, lastActivity } from './publication-info';

const child = childKey.describe('Clé vérifiée avec list_children.');
export const overviewQuery = z.object({ child }).strict();
export const requestQuery = z.object({ child, request_id: z.string().uuid() }).strict();
export const publicationQuery = z.object({
  child, draft_id: text(80), expected_version: z.number().int().positive(),
  school_ai_policy: z.literal('forbidden').optional().describe('Interdiction de l’enseignant. Seule l’organisation d’un devoir ordinaire reste possible.'),
}).strict();
export const scheduleQuery = z.object({
  child, request_id: z.string().uuid(), draft_id: text(80), expected_version: z.number().int().positive(),
  release_on: day.nullable().optional().describe('Jour de disponibilité. null retire la programmation du brouillon. Omettre pour conserver.'),
  due_on: day.nullable().optional().describe('Échéance du devoir. null la retire. Omettre pour conserver.'),
  dry_run: z.boolean().optional().describe('Vérifier les nouvelles dates sans les enregistrer.'),
}).strict().refine(q => q.release_on !== undefined || q.due_on !== undefined, 'Donner au moins une des deux dates.')
  // Keep the tool root an object without a top-level union for Claude.
  .meta({ if: { not: { required: ['release_on'] } }, then: { required: ['due_on'] } });
export const missionsQuery = z.object({
  child,
  availability: z.enum(['all', 'available', 'scheduled', 'unavailable']).default('all'),
  receipt: z.enum(['confirmed', 'unconfirmed']).optional().describe('Uniquement parmi les devoirs disponibles. Un accusé ne prouve ni ouverture ni réalisation.'),
  due_status: z.enum(['unknown','none','dated']).optional().describe('Échéance inconnue, absence confirmée ou jour précisé.'),
  due_on: day.nullable().optional().describe('Jour exact de l’échéance (AAAA-MM-JJ) ou null pour toutes les fiches sans jour précisé. Omettre pour toutes les dates. Disponible ou programmé uniquement.'),
  limit: z.number().int().min(1).max(20).default(10),
  cursor: text(80).optional(),
}).strict();

type Member = { key: string; name: string; createdAtUtc: string; placeholder?: boolean };
export function publicationRights(data: AgentData, member: Member) {
  return {
    direct_lesson_publication: !member.placeholder && data.directLessonChildren?.[member.key] === member.createdAtUtc,
    direct_mission_publication: !member.placeholder && data.directMissionChildren?.[member.key] === member.createdAtUtc,
  };
}

const iso = (ms: number) => new Date(ms).toISOString();
export const dateFr = (day: string) => day.split('-').reverse().join('/');
const previewLimit = 3;

export const checkDelivery = (d: Draft) => ({
  tool: 'check_delivery', arguments: { child: d.child, draft_id: d.id, expected_version: d.version },
});

/** Only publication metadata. No homework backup, answers, reviewer name, device or access key. */
export function handoff(d: Draft, today = localIsoDay(new Date())) {
  const label = (d.kind === 'mission' ? 'Devoir' : 'Leçon') + ' « ' + draftTitle(d) + ' »';
  const receipts = Object.values(d.receipts);
  const retained_until = iso(draftExpiresAt(d));
  const common = { ...deliveryActivity(d, today), retained_until,
    ...((d.status === 'published' || d.status === 'retracted') && { delivery_check: checkDelivery(d) }) };
  if (d.appliedTo) return { ...common, parent_summary: label + ' : ce brouillon a déjà servi à mettre à jour la fiche envoyée.' };
  if (d.status === 'discarded') return { ...common, parent_summary: label + ' : brouillon jeté.' };
  if (d.status === 'retracted') {
    const kept = receipts.some(r => r.status === 'kept_started');
    const removed = receipts.some(r => r.status === 'retracted');
    return { ...common, parent_summary: label + ' : retrait demandé. ' + (kept
      ? 'La fiche reste sur un appareil, car l’enfant l’avait commencée.' : removed
        ? 'Retrait confirmé sur au moins un appareil. Les autres peuvent encore avoir la fiche.'
        : 'Chaque appareil enlèvera la fiche à sa prochaine connexion.') };
  }
  const due = dueDay(d);
  const deadline = due ? ' À rendre le ' + dateFr(due) + '.' : '';
  const plan = 'observatory' in d.payload ? undefined : practicePlan(d.payload, d.delivery?.mission, false, d.delivery?.lesson);
  if (d.status === 'draft') {
    const request = feedbackInfo(d);
    const attention = plan?.parent_action || plan?.summary;
    const summary = request ? ' ' + request.target + ' · ' + request.label + '. ' +
      (request.state === 'requested' ? 'Modification demandée par le parent.' : 'Modification à relire par le parent.') : '';
    return { ...common, ...(request && { change_request: request }), ...(plan && { practice_plan: plan }),
      parent_summary: label + ' : brouillon non envoyé.' + deadline + summary + (attention ? ' ' + attention : ''),
      check: { tool: 'check_publication', arguments: { child: d.child, draft_id: d.id, expected_version: d.version } } };
  }
  const info = publicationInfo(d, today);
  const { availability: state, receipt_confirmed: received } = info;
  const message = state === 'scheduled' ? 'visible par l’enfant à partir du ' + dateFr(d.delivery!.release_on) + '.'
    : state === 'unavailable' ? 'l’enfant ne peut pas voir cette fiche pour le moment. Vérifiez-la dans Précepteur.'
    : 'disponible dans Précepteur. ' + (received ? 'Réception confirmée sur au moins un appareil.' : 'Aucun appareil n’a encore confirmé la réception. L’enfant a peut-être déjà la fiche, s’il se connecte avec son compte.');
  return { ...common, ...info, ...(plan && { practice_plan: plan }),
    ...(d.lastRevision && { last_revision: d.lastRevision }),
    ...(d.review && { publication: d.review.direct ? 'direct' : 'reviewed' }),
    ...(d.delivery?.mission && { homework_mode: d.delivery.mission.homeworkMode, answer_mode: d.delivery.mission.answerMode }),
    parent_summary: label + ' : ' + message + deadline +
      (d.lastRevision ? ' La version ' + d.version + ' remplace la précédente. Si l’enfant avait déjà commencé, son appareil peut garder l’ancien texte.' : '') +
      (d.delivery?.mission?.homeworkMode === 'organize_only' ? ' L’enfant a seulement la consigne et des étapes pour s’organiser, sans aide ni correction.' :
        d.delivery?.mission?.answerMode === 'verified_key' ? ' Un parent a vérifié les réponses attendues.' :
        d.delivery?.mission?.steps.some(s=>s.verifiedHere) ? ' Un parent a vérifié certaines réponses. Voir le mode de correction de chaque étape.' :
        d.delivery?.mission ? ' Les réponses attendues n’ont pas été vérifiées par un parent.' : '') + (plan?.summary ? ' ' + plan.summary : '') };
}

export function revisionTarget(drafts: Draft[], d: Draft) {
  const ref = d.revisionOf;
  if (!ref || d.status !== 'draft') return;
  return drafts.find(t => t.id === ref.draft_id && t.child === d.child && t.version === ref.version &&
    t.status === 'published' && t.kind === 'lesson' && t.delivery?.lesson);
}

function card(d: Draft, origin: string) {
  const due = dueDay(d);
  return {
    draft_id: d.id, version: d.version, title: draftTitle(d), kind: d.kind, subject: d.payload.subject,
    subject_label: draftSubjectLabel(d.payload), review_url: origin + '/parents/a-valider/' + encodeURIComponent(d.id),
    created_at: iso(d.created), release_on: d.delivery?.release_on ?? d.payload.release_on,
    ...(due && { due_on: due }),
    ...('objective' in d.payload && d.payload.objective && { objective: d.payload.objective }),
    ...('steps' in d.payload ? { steps: d.delivery?.mission?.steps.length ?? d.payload.steps.length } : { stopovers: d.payload.stopovers.length }),
  };
}

export function listMissions(data: AgentData, query: z.infer<typeof missionsQuery>, origin: string) {
  const today = localIsoDay(new Date());
  const index = missionIndex(data.drafts, query.child, today);
  const matches = index.rows.filter(d => {
    const state = availability(d, today);
    if (query.availability !== 'all' && state !== query.availability) return false;
    if (query.receipt && (state !== 'available' || receiptStatus(d) !== query.receipt)) return false;
    if (query.due_status && (state === 'unavailable' || dueStatus(dueDay(d)) !== query.due_status)) return false;
    return query.due_on === undefined || (state !== 'unavailable' && (dueDay(d) ?? null) === query.due_on);
  });
  const start = query.cursor ? matches.findIndex(d => d.id === query.cursor) + 1 : 0;
  if (query.cursor && !start) throw new AgentError('Liste modifiée. Recommencez sans cursor avec les mêmes filtres.');
  const page = matches.slice(start, start + query.limit);
  return {
    child: query.child, today, ...index.totals, dates: publicationDates, activity_note: activityNote,
    availability: query.availability, ...(query.due_status && {due_status:query.due_status}), ...(query.receipt && { receipt: query.receipt }), ...(query.due_on !== undefined && { due_on: query.due_on }),
    matched_count: matches.length, remaining_count: matches.length - start - page.length,
    parent_summary: (query.receipt || query.due_status || query.due_on !== undefined || query.availability !== 'all'
      ? (matches.length ? matches.length + (matches.length === 1 ? ' devoir correspond' : ' devoirs correspondent') : 'Aucun devoir ne correspond') +
        ' à cette recherche. Pour l’ensemble des devoirs : ' : '') + index.summary,
    missions: page.map(d => ({ ...card(d, origin), ...handoff(d, today), ...index.details(d) })),
    ...(start + page.length < matches.length && { next_cursor: page[page.length - 1].id }),
  };
}

export async function childOverview(data: AgentData, member: Member, origin: string, documentScope?: string) {
  const child = member.key;
  const profile = data.profiles.find(p => p.child === child);
  const now = new Date();
  const today = localIsoDay(now);
  // One snapshot of the shelf, including deletions, for both counts and queued revisions.
  const index = await readIndex(child);
  const lessons = await lessonLibrary(data.drafts, { child, shelf: 'active', limit: previewLimit }, index, today);
  const documents = pendingOverview(data, child, documentScope);
  const candidates = data.drafts.filter(d => d.child === child && !d.appliedTo && (d.status === 'published' || d.status === 'draft'));
  const visible = await visibleDrafts(data.drafts, candidates, true, new Map([[child, index]]), today);
  // Current versions only, never a delivery log or a claim about student activity.
  const missions = missionIndex(data.drafts, child, today);
  const publications = visible.filter(({ draft, shelfStatus }) => draft.status === 'published' &&
    (draft.kind === 'mission' || shelfStatus === 'active' || shelfStatus === 'scheduled'))
    .reverse().sort((a, b) => (b.draft.review?.at ?? b.draft.created) - (a.draft.review?.at ?? a.draft.created));
  const latest = publications.slice(0, previewLimit);
  const recent = latest
    .map(({ draft, shelfStatus }) => ({
      ...card(draft, origin), ...handoff(draft, today), ...missions.details(draft), status: draft.status,
      ...(shelfStatus && { shelf_status: shelfStatus }),
    }));
  const sources = new Map(data.transcriptions.filter(t => t.child === child).map(t => [t.id, t.created + SOURCE_TTL]));
  const queue = visible.filter(v => v.draft.status === 'draft').map(({ draft }) => {
    const source = 'transcription_id' in draft.payload && draft.payload.transcription_id;
    const expires = source ? sources.get(source) : undefined;
    return { draft, missing: !!source && !expires, until: Math.min(draftExpiresAt(draft), expires ?? Infinity) };
  }).sort((a, b) => (dueDay(a.draft) || '9999').localeCompare(dueDay(b.draft) || '9999') || a.until - b.until);
  const requested = queue.filter(({ draft }) => draft.feedback?.state === 'requested').length;
  const review = queue.filter(({ draft }) => draft.feedback?.state === 'review').length;
  const available = missions.rows.filter(d => availability(d, today) === 'available');
  const upcoming = missions.rows.filter(d => availability(d, today) !== 'unavailable' && (dueDay(d) ?? '') >= today)
    .sort((a, b) => dueDay(a)!.localeCompare(dueDay(b)!));
  const featured = new Set([...upcoming.slice(0, previewLimit), ...latest.map(row => row.draft)]);
  const other = available.filter(d => !featured.has(d));
  const planned = [...visible.filter(v => v.shelfStatus === 'scheduled' && availability(v.draft, today) === 'scheduled').map(v => v.draft),
    ...missions.rows.filter(d => availability(d, today) === 'scheduled')]
    .sort((a, b) => a.delivery!.release_on.localeCompare(b.delivery!.release_on));
  const preview = (rows: Draft[]) => rows.slice(0, previewLimit)
    .map(d => ({ ...card(d, origin), ...handoff(d, today), ...missions.details(d) }));
  const counts = lessons.counts;
  const summary = [
    member.name + (profile?.grade ? ' · ' + profile.grade : '') + ' · ' + dateFr(today) + '.',
    (index.shared ? 'Leçons' : 'Leçons (compte provisoire)') +
      ' · actives ' + counts.active + ', dont ' + lessons.active_breakdown.catalogue + ' du catalogue libre, terminées ' + counts.completed + ', archivées ' + counts.archived + '.',
    documents.total && ('Documents en préparation (' + documents.total + '), dont ' + documents.awaiting_confirmation + ' à confirmer.'),
    queue.length ? 'Brouillons à examiner (' + queue.length + '), en premier « ' + draftTitle(queue[0].draft) + ' ».' : 'Aucun brouillon en attente.',
    requested && ('Demandes de modification en attente (' + requested + ').'),
    review && ('Modifications à relire par le parent (' + review + ').'),
    planned.length && 'Prochaine fiche visible par l’enfant le ' + dateFr(planned[0].delivery!.release_on) + ' : « ' + draftTitle(planned[0]) + ' ».',
    upcoming.length && 'Prochain devoir à rendre le ' + dateFr(dueDay(upcoming[0])!) + ' : « ' + draftTitle(upcoming[0]) + ' ».',
    missions.summary,
  ].filter(Boolean).join(' ');
  return {
    child, display_name: member.name, profile_shared: !!profile, ...(profile && { grade: profile.grade }),
    as_of: now.toISOString(), today, parent_summary: summary,
    ...publicationRights(data, member),
    preview_limit: previewLimit, recent_publications_count: publications.length,
    preview_note: 'Trois exemples au maximum par liste. Les derniers envois incluent les devoirs publiés et les leçons à faire ou programmées. Les leçons terminées ou archivées restent dans list_lessons. Une publication peut aussi apparaître dans les échéances et la programmation. Compter une seule fois chaque draft_id.',
    activity_note: activityNote, dates: publicationDates,
    documents, recent_publications: recent,
    lessons, missions: {
      ...missions.totals, next_deadlines: preview(upcoming), deadline_count: upcoming.length,
      other_recent_available: preview(other), other_recent_available_count: other.length,
      list: { tool: 'list_missions', arguments: { child } },
      ...(missions.totals.receipt_counts.unconfirmed > 0 && {
        unconfirmed: { tool: 'list_missions', arguments: { child, receipt: 'unconfirmed' } },
      }),
      ...(missions.totals.deadline_counts.unspecified > 0 && {
        unknown_dates: { tool: 'list_missions', arguments: { child, due_status: 'unknown' } },
        no_deadline: { tool: 'list_missions', arguments: { child, due_status: 'none' } },
        undated: { tool: 'list_missions', arguments: { child, due_on: null } },
      }),
      ...(missions.totals.deadline_counts.tomorrow > 0 && {
        due_tomorrow: { tool: 'list_missions', arguments: { child, due_on: missions.totals.tomorrow } },
      }),
    },
    scheduled: { total: planned.length, items: preview(planned) },
    drafts: { total: queue.length, change_requests: {
      requested, review,
      ...(requested > 0 && { to_edit: { tool: 'list_drafts', arguments: { child, change_request: 'requested' } } }),
      ...(review > 0 && { to_review: { tool: 'list_drafts', arguments: { child, change_request: 'review' } } }),
    }, items: queue.slice(0, previewLimit).map(({ draft, until, missing }) => ({
      ...card(draft, origin), ...handoff(draft, today),
      ...(draft.revisionOf && !draft.payload.release_on && { release_on: revisionTarget(data.drafts, draft)?.delivery?.release_on }),
      ...(missing ? { issue: 'Transcription expirée. Reprendre le document avant publication.' } : { review_before: iso(until) }),
    })) },
    review_url: origin + '/parents/a-valider',
    parent_actions: {
      exams: { url: origin + '/parents/controles#annoncer', tool: 'plan_exam_revision',
        notice: 'Proposer les révisions pour une date connue. Le calendrier est privé. Le parent vérifie si le contrôle est déjà inscrit avant de confirmer dans le profil concerné.' },
      reminders: { url: origin + '/parents/rappels', notice: 'Seul le parent choisit les rappels. Aucun rappel garanti par un envoi.' },
    },
    publication_settings_url: origin + '/parents/reglages/agent',
    next_action: requested ? 'Consulter drafts.change_requests.to_edit et expliquer la demande du parent. Ne rien modifier pendant le bilan.'
      : review ? 'Utiliser drafts.change_requests.to_review et proposer le lien de la fiche au parent. L’agent ne peut pas valider ces modifications.'
      : documents.awaiting_confirmation
      ? 'Identifier le document avec resume_transcription et demander au parent les lectures incertaines. Ne jamais les confirmer à sa place.'
      : queue.length ? 'Vérifier le brouillon concerné avec check_publication avant toute décision. Pour tous les brouillons, list_drafts avec child et status draft.'
      : documents.total ? 'Choisir le document avec le parent et reprendre sa lecture avec resume_transcription avant de créer un brouillon.'
      : 'Pour les autres éléments, utiliser list_lessons et list_missions. Confirmer le besoin avant de créer un contenu.',
  };
}
