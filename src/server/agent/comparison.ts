import { dueStatus } from '@/shared/agent/practice-plan';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { childKey, lessonRevisionSchema } from '@/shared/agent/schema';
import { draftSubjectLabel } from '@/shared/agent/college-subjects';
import { draftTitle, revisionTarget } from './handoff';
import { visibleDrafts } from './lesson-library';
import { AgentError, type Draft } from './storage';

export const comparisonQuery = z.object({
  child: childKey,
  before: lessonRevisionSchema.describe('Fiche de référence. Identifiant et version lus avec list_drafts.'),
  after: lessonRevisionSchema.describe('Autre fiche du même type et du même enfant, par exemple la proposition de remplacement.'),
}).strict();

type Change = { area: string; details: string[]; before?: string; after?: string };
type Groups = Record<string, string[]>;
const common = {
  'matière': ['subject', 'subject_name'], 'programme': ['programme'],
  'document source': ['transcription_id', 'source_mode'],
};
const support = {
  'document': ['support', 'support_ref', 'required_supports'],
  'activité visuelle': ['visual', 'visual_output'],
  'découverte et rappels': ['discovery', 'revisits', 'memory_aid', 'notion', 'transfer', 'family_prompt'],
};

// School content can contain rich figures or answer keys. Compare those on the
// server and return their location only. Limit excerpts to child-facing text.
export function compareContent(a: Draft, b: Draft) {
  const x = a.payload, y = b.payload;
  const changes: Change[] = [];
  function group(area: string, left: object, right: object, fields: Groups, excerpt?: string) {
    const l = left as Record<string, unknown>, r = right as Record<string, unknown>;
    const details = Object.keys(fields).filter(label => fields[label].some(k => !isDeepStrictEqual(l[k], r[k])));
    if (!details.length) return;
    const before = excerpt && l[excerpt], after = excerpt && r[excerpt];
    const quote = before !== after && (before == null || typeof before === 'string') && (after == null || typeof after === 'string');
    changes.push({ area, details, ...(quote && { before: before ?? '', after: after ?? '' }) });
  }
  function rows(label: string, left: object[], right: object[], fields: Groups, excerpt: string) {
    for (let i = 0; i < Math.max(left.length, right.length); i++) {
      const area = label + ' ' + (i + 1);
      if (!left[i] || !right[i]) changes.push({ area, details: [left[i] ? 'suppression' : 'ajout'] });
      else group(area, left[i], right[i], fields, excerpt);
    }
  }
  if ('steps' in x && 'steps' in y) {
    group('Devoir', x, y, { ...common, 'titre': ['title'], 'référence': ['exercise_reference'],
      'format': ['homework_mode'], 'énoncé': ['statement_for_child'], 'simulation': ['observatory'],
      'conseils au parent': ['parent_coaching'] });
    rows('Étape', x.steps, y.steps, { ...support,
      'consigne': ['instruction', 'instruction_short', 'kind'],
      'indices et aides': ['starter', 'starter_bivouac', 'hints', 'data_tokens', 'bricks'],
      'corrigé et critères': ['parent_key', 'answer_forms', 'answer_synonyms', 'multiple_results', 'answer_policy', 'review_criteria'],
      'relecture et cahier': ['self_check', 'notebook_line_model'],
    }, 'instruction');
  } else if ('stopovers' in x && 'stopovers' in y) {
    group('Leçon', x, y, { ...common, 'titre ou partie': ['chapter_title', 'part'], 'objectif': ['objective'],
      'format et couverture': ['mode', 'cover_theme'], 'notions du cours': ['coverage'],
      'prononciations': ['pronunciation_words'], 'inversion des rôles': ['role_reversal'],
      'syllabes': ['syllable_puzzles'] }, 'objective');
    rows('Escale', x.stopovers, y.stopovers, { ...support, 'titre': ['title'], 'à retenir': ['key_point'],
      'explication': ['summary', 'example', 'memory_hook'], 'question et indices': ['fog_question', 'fog_hint', 'fog_keywords'],
      'corrigé': ['fog_answer', 'fog_distractors', 'fog_feedback'],
    }, 'key_point');
    rows('Vrai ou piège', x.true_or_trap, y.true_or_trap, {
      'affirmation': ['statement'], 'réponse et explication': ['verdict', 'explanation', 'memory_aid'],
      'escale et document': ['stopover_number', 'support_ref'],
    }, 'statement');
  } else throw new AgentError('Comparez deux leçons ou deux devoirs.');
  return changes;
}

function identity(d: Draft, source?: Draft) {
  return {
    draft_id: d.id, version: d.version, title: draftTitle(d), subject: draftSubjectLabel(d.payload),
    release_on: d.delivery?.release_on ?? d.payload.release_on ?? source?.delivery?.release_on ?? null,
    due_status: 'steps' in d.payload ? dueStatus(d.payload.due_on) : undefined,
    due_on: 'steps' in d.payload ? d.payload.due_on ?? null : null,
    ...('steps' in d.payload && { exercise_reference: d.payload.exercise_reference }),
  };
}

export function comparePair(drafts: Draft[], a: Draft, b: Draft) {
  const before = identity(a, revisionTarget(drafts, a)), after = identity(b, revisionTarget(drafts, b));
  const changes = compareContent(a, b);
  const dates = [];
  if (before.release_on !== after.release_on) dates.push('date d’arrivée chez l’enfant');
  if (before.due_on !== after.due_on || before.due_status !== after.due_status) dates.push('date à rendre');
  const message = changes.length ? 'À comparer en priorité : ' + changes.slice(0, 3).map(c => c.area + ' (' + c.details.join(', ') + ')').join(' · ') + '.'
    : 'Aucune différence trouvée dans les textes, les documents et les exercices comparés.';
  return { before, after, changes, dates,
    parent_summary: message + (dates.length ? ' Dates à comparer : ' + dates.join(', ') + '.' : ''),
  };
}

export async function compareDrafts(drafts: Draft[], q: z.infer<typeof comparisonQuery>, origin: string) {
  if (q.before.draft_id === q.after.draft_id)
    throw new AgentError('Choisissez deux fiches différentes. Précepteur ne garde pas les anciennes versions d’une même fiche.');
  const candidates = drafts.filter(d => d.child === q.child && (d.status === 'draft' || d.status === 'published') &&
    (d.id === q.before.draft_id || d.id === q.after.draft_id));
  const rows = await visibleDrafts(drafts, candidates, false);
  if (rows.length !== 2) throw new AgentError('Comparaison indisponible. Relire les fiches de cet enfant avec list_drafts.', 404);
  function checked(ref: typeof q.before) {
    const d = rows.find(row => row.draft.id === ref.draft_id)?.draft;
    if (!d || d.version !== ref.version || (d.revisionOf && !revisionTarget(drafts, d)))
      throw new AgentError('La fiche ou sa version de référence a changé. Relire list_drafts avant de comparer.', 409);
    return d;
  }
  const a = checked(q.before), b = checked(q.after);
  const pair = comparePair(drafts, a, b);
  const link = (card: typeof pair.before) => ({ ...card, review_url: origin + '/parents/a-valider/' + encodeURIComponent(card.draft_id) });
  return { ...pair, before: link(pair.before), after: link(pair.after), child: q.child, kind: a.kind,
    replaces_before: b.revisionOf?.draft_id === a.id, read_only: true,
    notice: 'Les étapes ou les escales sont comparées une à une, dans l’ordre. Les réglages et le suivi de l’enfant ne sont pas comparés. Relire les deux fiches avant de décider. Rien n’a été envoyé.',
  };
}
