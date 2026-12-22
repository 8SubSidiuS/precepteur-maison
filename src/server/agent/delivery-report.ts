import { z } from 'zod';
import { localIsoDay } from '@/engines/daily-life/day-clock';
import { childKey, text } from '@/shared/agent/schema';
import { draftSubjectLabel } from '@/shared/agent/college-subjects';
import { deliveryVoiceInventory, familyNames } from './content-voice';
import { readEnglishAudio } from './english-audio';
import { dueStatus } from '@/shared/agent/practice-plan';
import { dueDay } from './mission-index';
import { handoff } from './handoff';
import { activityNote, availability, receiptStatus } from './publication-info';
import { draftTitle } from './publication-title';
import { readIndex, visibleDrafts } from './lesson-library';
import type { LessonAudioGrant } from './lesson-audio-grants';
import { AgentError, transaction, type Draft } from './storage';

export const deliveryQuery = z.object({
  child: childKey,
  draft_id: text(80).describe('Identifiant de la fiche du connecteur, lu dans list_drafts ou dans le bilan.'),
  expected_version: z.number().int().positive().describe('Version que le parent cherche à retrouver.'),
}).strict();

type Group = { kind: 'reading' | 'dialogue' | 'pronunciation'; language: string; total: number; ready: number };
type Voices = {
  status: 'complete' | 'incomplete' | 'partial_check' | 'none' | 'unknown';
  groups: Group[];
  pronunciation_access?: 'revoked' | 'unavailable' | 'granted';
  summary: string;
  next_action?: string;
};

// Read the server's actual published variant, including organization-only
// homework. Never infer availability from an authoring payload or a voice job.
async function voices(d: Draft, grant: LessonAudioGrant | undefined, today: string, englishAllowed: boolean): Promise<Voices> {
  const delivery = d.delivery!;
  try {
    const { groups: narration, truncated } = await deliveryVoiceInventory(delivery, await familyNames());
    const groups: Group[] = [...narration];
    let access: Voices['pronunciation_access'];
    const clips = delivery.lesson?.pronunciation ?? [];
    if (clips.length) {
      access = grant?.status === 'retracted' ? 'revoked'
        : grant?.status === 'published' && grant.version === d.version &&
          grant.lessonId === delivery.lesson?.lessonId && grant.releaseOn <= today &&
          clips.every(clip => grant.pronunciation.some(c => c.clipId === clip.clipId && c.word === clip.word)) ? 'granted' : 'unavailable';
      if (access === 'granted') {
        let ready = 0;
        for (const clip of clips) {
          if (await readEnglishAudio(clip.clipId)) ready++;
        }
        groups.push({ kind: 'pronunciation', language: 'en', ready, total: clips.length });
      }
    }
    const total = groups.reduce((n, row) => n + row.total, 0);
    const ready = groups.reduce((n, row) => n + row.ready, 0);
    const missing = ready < total;
    const restricted = access === 'revoked' || access === 'unavailable';
    const status = truncated ? 'partial_check' : missing || access === 'unavailable' ? 'incomplete' : !total ? 'none' : 'complete';
    const summary = [
      total ? `Voix prêtes : ${ready} sur ${total}.` : 'Aucune voix à vérifier pour cette fiche.',
      truncated && 'Seule une partie des voix a été vérifiée.',
      access === 'revoked' && 'Le parent a retiré l’écoute des prononciations anglaises.',
      access === 'unavailable' && 'Les prononciations anglaises ne sont pas accessibles pour cette fiche.',
      'Vérifiez aussi le son sur l’appareil de l’enfant.',
    ].filter(Boolean).join(' ');
    const repair = groups.some(row => row.kind === 'pronunciation' && row.ready < row.total);
    const next = restricted ? 'L’écoute des mots anglais n’est pas autorisée pour cette fiche. Ces sons ne doivent pas être recréés.'
      : repair && !englishAllowed ? 'Des prononciations anglaises manquent. Leur réparation n’est pas autorisée, car l’anglais n’est pas partagé avec Claude.'
      : repair ? 'Des prononciations anglaises manquent. Les recréer peut être payant : il faut d’abord l’accord du parent.'
      : missing ? 'Des voix manquent. Vérifiez à nouveau plus tard. Ne renvoyez pas la fiche.'
      : undefined;
    return { status, groups, summary, ...(access && { pronunciation_access: access }), ...(next && { next_action: next }) };
  } catch {
    return { status: 'unknown', groups: [], summary: 'Impossible de vérifier les voix pour le moment. Réessayez plus tard.' };
  }
}

function where(d: Draft, shelf?: string) {
  if (d.kind === 'mission') return {
    path: '/missions',
    instruction: 'Dans le profil de l’enfant, ouvrez « Mes devoirs ». Si la fiche n’y est pas, regardez dans « Revoir mes devoirs terminés », plus bas.',
  };
  return {
    path: '/lecons',
    instruction: shelf === 'archived' ? 'Dans le profil de l’enfant, ouvrez « Mes leçons », puis « Leçons archivées ». Un parent peut remettre la leçon dans la liste.'
      : shelf === 'completed' ? 'Dans le profil de l’enfant, ouvrez « Mes leçons », puis cochez « Afficher les leçons terminées ».'
      : 'Dans le profil de l’enfant, ouvrez « Mes leçons », puis cherchez ce titre et cette matière.',
  };
}

function situation(d: Draft, today: string, shelf?: string) {
  if (d.status === 'retracted') {
    const rows = Object.values(d.receipts);
    const kept = rows.some(r => r.status === 'kept_started');
    const removed = rows.some(r => r.status === 'retracted');
    return {
      status: kept ? 'kept_started' : removed ? 'withdrawal_confirmed' : 'withdrawal_pending',
      next_action: kept ? 'L’enfant avait commencé : la fiche peut rester sur son appareil. Regardez où il en est avant tout nouvel envoi.'
        : 'Chaque appareil enlèvera la fiche à sa prochaine connexion. Ne renvoyez pas la fiche.',
    };
  }
  const state = availability(d, today);
  if (state === 'scheduled') return { status: 'scheduled', next_action: 'La fiche arrivera à la date prévue. Il n’y a rien à renvoyer.' };
  if (state === 'unavailable') return { status: 'unavailable', next_action: 'L’enfant ne peut pas voir cette fiche pour le moment. Vérifiez son état dans l’Espace Parents avant de la renvoyer.' };
  const received = receiptStatus(d) === 'confirmed';
  const location = where(d, shelf);
  return {
    status: received ? 'received' : 'unconfirmed',
    in_app: location,
    next_action: location.instruction + (received ? '' : ' Ouvrez Précepteur sur l’appareil de l’enfant avec une connexion à Internet, puis vérifiez à nouveau. Ne renvoyez pas la fiche.'),
  };
}

/** A single version, never a scan of all family audio or private progress. */
export async function deliveryReport(query: z.infer<typeof deliveryQuery>, origin: string, sharedParent = false) {
  const { child, draft_id, expected_version } = query;
  const now = new Date();
  const today = localIsoDay(now);
  const { d, grant, shelf, shared, englishAllowed } = await transaction(async data => {
    const d = data.drafts.find(row => row.id === draft_id && row.child === child);
    const missing = () => new AgentError('Fiche introuvable. Vérifiez l’enfant choisi et la liste des fiches avant d’en préparer une nouvelle.', 404);
    if (!d || (sharedParent && d.status !== 'published')) throw missing();
    const index = d.kind === 'lesson' ? await readIndex(child) : undefined;
    const [item] = await visibleDrafts(data.drafts, [d], true, index && new Map([[child, index]]), today);
    if (!item) throw missing();
    if (d.version !== expected_version) throw new AgentError('La version a changé. Actualisez la fiche avant de vérifier sa réception.', 409);
    if (d.status !== 'published' && d.status !== 'retracted')
      throw new AgentError(d.appliedTo ? 'Mise à jour intégrée. Suivre applied_to dans list_drafts.' : 'Cette fiche n’a pas été envoyée. Vérifier son état avec list_drafts.', 409);
    const grant = data.lessonAudio?.find(g => g.draftId === d.id && g.child === child);
    const profile = data.profiles.find(p => p.child === d.child);
    return { d, grant, shelf: item.shelfStatus, shared: index?.shared, englishAllowed: !profile || profile.subjects.includes('anglais') };
  }, { write: false });
  // Release the storage queue before inspecting local files.
  const available = availability(d, today) === 'available';
  const audio = available ? await voices(d, grant, today, englishAllowed) : undefined;
  const state = situation(d, today, shelf);
  const handover = handoff(d, today);
  const repair = englishAllowed && audio?.pronunciation_access === 'granted' && audio.groups.find(g => g.kind === 'pronunciation' && g.ready < g.total);
  const notice = available ? 'La confirmation peut venir d’un autre appareil. Elle ne dit pas si l’enfant a ouvert la fiche ou fait le travail.' : undefined;
  return {
    read_only: true, as_of: now.toISOString(), today, child, draft_id, version: d.version,
    kind: d.kind, title: draftTitle(d), subject_label: draftSubjectLabel(d.payload),
    review_url: origin + '/parents/a-valider/' + encodeURIComponent(d.id),
    ...state,
    ...(available && shelf && { shelf_status: shelf, shared_state_available: shared }),
    ...(d.delivery && { release_on: d.delivery.release_on }),
    ...(d.delivery?.mission && { due_status: dueStatus(dueDay(d)) }),
    ...(d.delivery?.mission?.dueOnIso && { due_on: d.delivery.mission.dueOnIso }),
    ...('practice_plan' in handover && handover.practice_plan && { practice_plan: handover.practice_plan }),
    ...(audio && { audio }), ...(notice && { notice }),
    ...(repair && { repair_option: {
      tool: 'generate_lesson_pronunciation', requires_parent_request: true, may_consume_credits: true,
      arguments: { draft_id, expected_version, repair_published: true },
    } }),
    updated_at: handover.updated_at, last_activity_at: handover.last_activity_at,
    last_activity_kind: handover.last_activity_kind, activity_note: activityNote,
    ...(handover.latest_receipt_at && { latest_receipt_at: handover.latest_receipt_at }),
    parent_summary: [handover.parent_summary, available && shelf && !shared && 'Classement à confirmer : l’appareil de l’enfant n’a pas encore envoyé sa liste de leçons.', audio?.summary].filter(Boolean).join(' '),
  };
}

export type DeliveryReport = Awaited<ReturnType<typeof deliveryReport>>;

export async function parentDeliveryReport(params: URLSearchParams, allowed: readonly string[], origin: string, sharedParent = false) {
  const query = deliveryQuery.parse({
    child: params.get('child'), draft_id: params.get('draft_id'), expected_version: Number(params.get('version')),
  });
  if (!allowed.includes(query.child)) throw new AgentError('Fiche introuvable.', 404);
  return deliveryReport(query, origin, sharedParent);
}
