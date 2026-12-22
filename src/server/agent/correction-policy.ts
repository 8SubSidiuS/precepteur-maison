import { paperTask } from '@/shared/paper';
import { canReview, draftAiBan, lessonAiBan } from '@/shared/homeworkAnswer';
import { z } from 'zod';
import { AgentError, transaction, type AgentData, type Draft } from './storage';
import type { FamilyMember } from '@/server/sync/family';
import { childKey } from '@/shared/agent/schema';

type Member = FamilyMember & { placeholder?: boolean };

// L'accord porte sur un profil précis, y compris si la clé « default » est réutilisée.
// Le MCP n'a pas accès à cette opération d'administration.
export async function setCorrectionDefault(kind: Draft['kind'] | 'paper', body: unknown, family: Member[]) {
  const p = z.object({ child: childKey, createdAtUtc: z.string().min(1).max(64), enabled: z.boolean() }).strict().parse(body);
  const member = family.find(c => c.key === p.child && !c.placeholder && c.createdAtUtc === p.createdAtUtc);
  if (!member) throw new AgentError('Le profil a changé. Actualisez la page.', 409);
  return transaction(data => {
    const field = kind === 'paper' ? 'paperCorrectionChildren' : kind === 'lesson' ? 'lessonCorrectionChildren' : 'missionCorrectionChildren';
    if (p.enabled) (data[field] ??= {})[p.child] = member.createdAtUtc;
    else if (data[field]) delete data[field][p.child];
    return { enabled: p.enabled };
  });
}

// Calculé à nouveau à la publication, dans la transaction de l'envoi.
// Un retrait individuel suit la fiche lors de ses révisions. Une autorisation
// ponctuelle, elle, ne vaut que pour la version que le parent a validée.
export function draftCorrectionDefault(data: AgentData, draft: Draft, family: Member[]) {
  if (draft.schoolRule || draft.status !== 'draft' || 'observatory' in draft.payload || draftAiBan(draft.payload)) return;
  const child = family.find(c => c.key === draft.child && !c.placeholder);
  if (draft.kind === 'mission') {
    const p = draft.payload;
    if (!child?.createdAtUtc || data.missionCorrectionChildren?.[child.key] !== child.createdAtUtc ||
        !('steps' in p) || 'observatory' in p || p.homework_mode === 'organize_only' ||
        !p.steps.some(s => s.kind === 'answer' || s.kind === 'check' || (s.kind === 'plan_question' && s.review_criteria?.length))) return;
    return 'allowed';
  }
  const revision = draft.revisionOf;
  if (revision) {
    const source = data.drafts.find(d => d.id === revision.draft_id && d.child === draft.child);
    if (source?.review?.correctionPolicy === 'unknown' || source?.review?.school_ai_policy === 'forbidden')
      return 'unknown';
  }
  if (child?.createdAtUtc && data.lessonCorrectionChildren?.[child.key] === child.createdAtUtc) return 'allowed';
}

export function acceptsCorrection(d: Draft) {
  const mission = d.delivery?.mission;
  return (!d.schoolRule || d.schoolRule === 'clarify') &&
    ('observatory' in d.payload || !draftAiBan(d.payload)) && d.status === 'published' && d.review &&
    d.review.school_ai_policy !== 'forbidden' && d.delivery?.status === 'published' &&
    d.delivery.version === d.version && d.delivery.child === d.child &&
    d.delivery.kind === d.kind && (d.kind === 'lesson' ? !!d.delivery.lesson && !lessonAiBan(d.delivery.lesson) :
      mission && mission.steps.some(step => canReview(mission, step) || paperTask(mission, step)));
}

const policy = z.enum(['allowed', 'unknown']);
const target = z.object({
  draft_id: z.string().min(1).max(80), version: z.number().int().positive(), previous: policy,
}).strict();
const change = z.union([
  target.extend({ policy }),
  z.object({ lessons: z.array(target).min(1).max(100), policy }).strict(),
  z.object({ missions: z.array(target).min(1).max(100), policy }).strict(),
]);

// Le choix ultérieur du parent ne réécrit ni la publication ni son règlement initial.
// Une sélection est atomique. On vérifie toutes les versions avant la première écriture.
export async function setCorrectionPolicy(body: unknown, children: string[]) {
  const p = change.parse(body);
  return transaction(data => {
    const targets = 'lessons' in p ? p.lessons : 'missions' in p ? p.missions : [p];
    const drafts = targets.map(item => {
      const d = data.drafts.find(row => row.id === item.draft_id && children.includes(row.child));
      if (!d?.review || !acceptsCorrection(d) || d.version !== item.version ||
          ('lessons' in p && d.kind !== 'lesson') || ('missions' in p && d.kind !== 'mission') ||
          (d.review.correctionPolicy ?? d.review.school_ai_policy) !== item.previous)
        throw new AgentError('Le contenu ou son autorisation a changé. Actualisez la page.', 409);
      return d;
    });
    if (new Set(drafts.map(d => d.id)).size !== drafts.length || drafts.some(d => d.child !== drafts[0].child))
      throw new AgentError('Choisissez les leçons ou les devoirs d’un seul enfant, et chacun une seule fois.', 400);
    for (const draft of drafts) {
      draft.review!.correctionPolicy = p.policy;
      draft.updated = Math.max(Date.now(), draft.updated + 1);
    }
    return { ok: true };
  });
}
