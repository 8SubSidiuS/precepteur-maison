import { z } from 'zod';
import { feedbackLabels, feedbackTarget, type DraftFeedback } from '@/shared/agent/draft-feedback';
import { findStudySupport } from '@/shared/agent/study-support';
import { childKey, text } from '@/shared/agent/schema';
import { AgentError, hash, transaction, type Draft } from './storage';

const reference = z.object({ child: childKey, draft_id: text(80), version: z.number().int().positive() });
const command = z.discriminatedUnion('action', [
  reference.extend({ action: z.literal('request'), reason: z.enum(feedbackLabelsKeys()),
    section: z.number().int().min(1).max(5).optional() }).strict(),
  reference.extend({ action: z.literal('cancel') }).strict(),
]);

function feedbackLabelsKeys() {
  return Object.keys(feedbackLabels) as [DraftFeedback['reason'], ...DraftFeedback['reason'][]];
}

// A date change or a new UUID is not a response. Only count changes to the
// requested material. Reverting to the original reopens the request.
function fingerprint(p: Draft['payload'], f: DraftFeedback) {
  const fields: Record<string, string> = {};
  const record = (key: string, ...values: unknown[]) => { fields[key] = hash(JSON.stringify(values)); };
  if ('observatory' in p) {
    record('Paramètres de l’expérience', p.observatory);
    return fields;
  }
  if (!f.section) {
    if (f.reason === 'answer') {
      if ('steps' in p) record('Énoncé', p.statement_for_child);
      else record('Questions de révision', p.true_or_trap, p.role_reversal, p.syllable_puzzles);
    } else if (f.reason !== 'support') {
      if ('steps' in p) record('Énoncé', p.statement_for_child);
      else record('Objectif', p.objective);
    }
  }
  const rows = 'steps' in p ? p.steps : p.stopovers;
  rows.forEach((s, i) => {
    if (f.section && f.section !== i + 1) return;
    const prefix = feedbackTarget('steps' in p ? 'mission' : 'lesson', i + 1) + ' · ';
    if (f.reason === 'support') {
      const doc = s.support ?? ('steps' in p && 'support_ref' in s ? findStudySupport(p.steps, s.support_ref) : undefined);
      record(prefix + 'document', doc, 'support_ref' in s && s.support_ref, 'required_supports' in s && s.required_supports);
      record(prefix + 'activité visuelle', s.visual, 'visual_output' in s && s.visual_output);
    } else if ('instruction' in s) {
      record(prefix + 'consigne', s.instruction, s.instruction_short, s.kind);
      record(prefix + 'vérification', s.self_check);
      if (f.reason === 'answer') {
        record(prefix + 'corrigé et critères', s.parent_key, s.answer_forms, s.answer_policy, s.answer_synonyms, s.review_criteria, s.multiple_results);
      } else {
        record(prefix + 'indices et aides', s.starter, s.starter_bivouac, s.hints);
      }
    } else {
      record(prefix + 'question et indice', s.fog_question, s.fog_hint);
      if (f.reason === 'answer') {
        record(prefix + 'corrigé', s.fog_answer, s.fog_distractors, s.fog_keywords, s.fog_feedback);
      } else {
        record(prefix + 'explication', s.title, s.key_point, s.summary);
        record(prefix + 'exemple et astuce', s.example, s.memory_hook);
      }
    }
  });
  return fields;
}

export function refreshFeedback(d: Draft) {
  const f = d.feedback, baseline = d.feedbackBaseline;
  if (!f || !baseline) return;
  const rows = 'steps' in d.payload ? d.payload.steps : d.payload.stopovers;
  if (f.section && !rows[f.section - 1])
    throw new AgentError('Le passage visé par la demande doit rester dans le brouillon.');
  const current = fingerprint(d.payload, f);
  const keys = new Set([...Object.keys(baseline), ...Object.keys(current)]);
  const changes = [...keys].filter(key => current[key] !== baseline[key]);
  d.feedback = { ...f, state: changes.length ? 'review' : 'requested', changed_fields: changes.length ? changes : undefined };
}

export function clearFeedback(d: Draft) {
  delete d.feedback;
  delete d.feedbackBaseline;
}

// The original fingerprint is internal and never sent to the browser or MCP.
export function parentDraft(d: Draft) {
  const { feedbackBaseline: _internal, ...view } = d;
  return view;
}

export function feedbackInfo(d: Draft) {
  const f = d.status === 'draft' && d.feedback;
  if (!f) return;
  return {
    ...f, target: feedbackTarget(d.kind, f.section), label: feedbackLabels[f.reason],
    requires_parent_review: true,
    read: { tool: 'list_drafts', arguments: { child: d.child, draft_id: d.id } },
    next_action: f.state === 'requested'
      ? 'Relire la fiche. Pour répondre à la demande du parent, modifier ce brouillon sur place et donner le lien de relecture. Ne pas publier, jeter ou dupliquer.'
      : 'Le passage a changé. La qualité reste à vérifier par le parent. Donner le lien de relecture, sans publier ni recommencer.',
  };
}

/** Parent session only. Versioning fences older requests already open in another tab. */
export async function setDraftFeedback(input: unknown, children: readonly string[]) {
  const p = command.parse(input);
  return transaction(data => {
    const d = data.drafts.find(d => d.id === p.draft_id && d.child === p.child && children.includes(d.child));
    if (!d) throw new AgentError('Ce brouillon est introuvable. Actualisez la page.', 404);
    if (d.status !== 'draft' || d.version !== p.version)
      throw new AgentError('Le brouillon a changé. Actualisez la fiche avant de décider.', 409);
    if (p.action === 'cancel') {
      if (!d.feedback) throw new AgentError('Aucune demande en attente. Actualisez la fiche.', 409);
      clearFeedback(d);
    } else {
      const payload = d.payload;
      const isSimulation = 'observatory' in payload;
      if (isSimulation !== (p.reason === 'simulation') || (isSimulation && p.section !== undefined))
        throw new AgentError('Choisissez une modification adaptée à cette fiche.');
      if (p.section && p.section > ('steps' in payload ? payload.steps : payload.stopovers).length)
        throw new AgentError('Ce passage n’existe pas dans cette version.');
      const feedback: DraftFeedback = {
        reason: p.reason, ...(p.section && { section: p.section }),
        requested_at: new Date().toISOString(), based_on_version: d.version, state: 'requested',
      };
      d.feedback = feedback;
      d.feedbackBaseline = fingerprint(payload, feedback);
    }
    d.version++;
    d.updated = Date.now();
    return { ok: true, draft_id: d.id, version: d.version, state: d.feedback?.state ?? 'cancelled' };
  });
}
