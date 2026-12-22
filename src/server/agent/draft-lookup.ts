import { dueStatus } from '@/shared/agent/practice-plan';
import { dueDay } from './mission-index';
import { draftSubjectLabel } from '@/shared/agent/college-subjects';
import { draftTitle, titleKey, words } from './publication-title';
import { visibleDrafts } from './lesson-library';
import { AgentError, type Draft } from './storage';

/** Search only the pedagogical index. Never match an answer, a student record,
 * a private import, the name of a reviewer or a note from a transcription. */
export function draftSearch(query?: string) {
  if (!query) return () => true;
  const terms = words(query);
  if (!terms.length) throw new AgentError('Cherchez un mot, une matière ou un numéro d’exercice.');
  return (d: Draft) => {
    const p = d.payload;
    const fields = [draftTitle(d), p.subject, draftSubjectLabel(p)];
    if ('steps' in p) {
      fields.push(p.exercise_reference);
      for (const step of p.steps) if (step.notion) fields.push(step.notion);
    } else {
      if (p.objective) fields.push(p.objective);
      for (const stop of p.stopovers) fields.push(stop.title, stop.notion ?? '');
    }
    const tokens = new Set(words(fields.join(' ')));
    return terms.every(term => tokens.has(term));
  };
}

/** A matching title is a reason to compare, not proof of identical assignments.
 * The current target of an intentional in-place revision is never a duplicate. */
export async function similarPublications(drafts: Draft[], candidate: Draft, origin: string) {
  const key = titleKey(candidate);
  const similar = drafts.filter(d => d.child === candidate.child && d.kind === candidate.kind &&
    d.status === 'published' && d.id !== candidate.revisionOf?.draft_id && d.id !== candidate.id &&
    !!key && titleKey(d) === key);
  const matches = await visibleDrafts(drafts, similar, true);
  return {
    count: matches.length,
    items: matches.reverse().slice(0, 3).map(({ draft, shelfStatus }) => ({
      title: draftTitle(draft), draft_id: draft.id, version: draft.version,
      ...(shelfStatus && { shelf_status: shelfStatus }),
      release_on: draft.delivery?.release_on, due_on: draft.delivery?.mission?.dueOnIso,
      ...(draft.kind === 'mission' && { due_status: dueStatus(dueDay(draft)) }),
      review_url: origin + '/parents/a-valider/' + encodeURIComponent(draft.id),
      compare: { tool: 'compare_drafts', arguments: {
        child: draft.child, before: { draft_id: draft.id, version: draft.version },
        after: { draft_id: candidate.id, version: candidate.version },
      } },
      read: { tool: 'list_drafts', arguments: { child: draft.child, draft_id: draft.id } },
    })),
  };
}

export function editGuidance(d: Draft, missingSource: boolean) {
  if (d.appliedTo) return {
    action: 'reread', draft_id: d.appliedTo.draft_id,
    message: 'Cette révision est déjà intégrée. Relire la fiche actuelle avec list_drafts avant tout changement.',
  };
  if (d.status === 'draft') return {
    action: 'revise_draft', tool: 'observatory' in d.payload ? 'create_observatory_draft' :
      d.kind === 'lesson' ? 'create_lesson_draft' : 'create_mission_draft',
    replaces_draft_id: d.id, expected_version: d.version,
    ...(missingSource && { source_required: true,
      next_action: 'Transcription expirée. Demander le document scolaire au parent et refaire sa transcription avant de modifier ce même brouillon. Ne pas inventer le contenu manquant.',
    }),
    ...(!missingSource && !('observatory' in d.payload) && { text_edit: {
      tool: 'edit_draft_section', child: d.child, draft_id: d.id, expected_version: d.version,
      ...(d.feedback?.section && { section: d.feedback.section }),
      message: 'Pour un texte uniquement, indiquer le passage à partir de 1 et les champs à remplacer dans ' + d.kind + '. Tester avec dry_run puis enregistrer avec le même nouvel UUID.',
    } }),
    message: 'Utiliser un nouvel UUID. Pour les dates seules, utiliser reschedule_draft afin de conserver les essais du corrigé.',
  };
  if (d.status !== 'published') return { action: 'closed', message: 'Cette version ne peut plus être modifiée ni renvoyée.' };
  if (d.kind === 'lesson') return {
    action: 'revise_lesson', tool: 'create_lesson_draft', revision_of: { draft_id: d.id, version: d.version },
    message: 'Relire la fiche. Pour une correction demandée, créer une révision avec un nouvel UUID et conserver le lien existant.',
  };
  return {
    action: 'parent_decision',
    message: 'Un devoir publié ne se modifie pas en place. Le parent peut demander son retrait depuis la fiche. Un appareil peut conserver le travail commencé. Pour une correction, proposer un nouveau brouillon et attendre la décision du parent avant tout nouvel envoi.',
  };
}
