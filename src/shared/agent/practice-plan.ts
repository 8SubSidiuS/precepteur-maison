import { checkAnswerLanguage, languageAdvice } from './answer-language';
import { geometryLength } from './geometry-data';
import { calculationTask } from '@/engines/numbers/calculation-check';
import { mappedLesson } from './mapped-lesson';
import { simulateLesson } from '@/engines/daily-life/lessonQuestions';
import type { LessonDraft, MissionDraft, ImportedLesson } from './schema';
import type { SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { documentCheck } from './document-check';
import { findStudySupport } from './study-support';
import { autonomousSeries, subjectTopic } from './subject-practice';
import { dependentPrompt, needsDocument, standaloneRecall, standaloneClaim, reviewContext } from '../practice-context';
import { isEngineVariant, variantTopic, withEngineVariant } from './engine-variant';

export function dueStatus(value: string | null | undefined) {
  return value ? 'dated' : value === null ? 'none' : 'unknown';
}

/** Prévision avant publication directe. Aucun texte de copie, document,
 * corrigé ou choix privé de l'enfant dans le compte rendu. */
export function practicePlan(d: MissionDraft | LessonDraft, delivered?: SlicedHomeworkMission, organizeOnly = false, lesson?: ImportedLesson) {
  if ('stopovers' in d) {
    const dependent = d.stopovers.flatMap((s, i) => {
      const question = s.memory_aid?.question ?? s.fog_question;
      return (s.support && !standaloneRecall(question)) || needsDocument(question) ||
        dependentPrompt(s.summary,question,d.subject==='maths') ? [i+1] : [];
    });
    const languages = d.stopovers.flatMap((s,i)=>checkAnswerLanguage(s.fog_question,d.subject==='anglais',s.answer_language,
      typeof s.fog_answer==='string' ? [s.fog_answer] : s.fog_answer) ? [i+1] : []);
    const ref = d.role_reversal.support_ref;
    const claim = d.role_reversal.wrong_claim;
    const role = needsDocument(claim) || (!!ref && !(findStudySupport(d.stopovers,ref) && standaloneClaim(claim)));
    const series = d.stopovers.filter(s => s.revisits?.length === 3 || autonomousSeries(s.fog_question)).length;
    const preview = simulateLesson(lesson ?? mappedLesson(d, 'lecon-agent-preview', true));
    const selection = [
      preview.unassisted.length ? 'Sans aide, révision des étapes ' + preview.unassisted.join(' et ') + '.' : 'Aucune question éclair autonome.',
      preview.conditional_series.length ? 'Selon les besoins, trois exemples possibles aux étapes ' + preview.conditional_series.join(', ') + '.' : '',
      preview.unselected_series.length ? 'Séries non retenues dans ces essais aux étapes ' + preview.unselected_series.join(', ') + '.' : '',
    ].filter(Boolean).join(' ');
    return { scenarios:preview, language_checks:languages,
      parent_action:languageAdvice(languages) || (preview.without_follow_up.length ? 'Pas de reprise prévue pour les étapes ' + preview.without_follow_up.join(', ') +
        '. Prévoir une question réutilisable ou un retour avec le cahier.' : undefined),
      document_stops: dependent, role_needs_document: role, revisit_series: series,
      summary: [dependent.length ? 'À revoir avec le support aux étapes ' + dependent.join(', ') + '.' : '',
        role ? 'Garder le document sous les yeux pour le défi du professeur.' : '',
        selection].filter(Boolean).join(' ') };
  }
  const due = dueStatus(d.due_on);
  const date = due === 'unknown' ? 'Date de rendu inconnue. À préciser si le professeur en a donné une.' :
    due === 'none' ? 'Sans date de rendu.' : '';
  if (organizeOnly || d.homework_mode === 'organize_only' || delivered?.homeworkMode === 'organize_only')
    return { due_status: due, variant: 'none', summary: date };
  const languages=d.steps.flatMap((s,i)=>checkAnswerLanguage(s.instruction,d.subject==='anglais',s.answer_language) ? [i+1] : []);
  const candidates = d.steps.map(s => {
    const support = s.support ?? findStudySupport(d.steps, s.support_ref);
    if (d.homework_mode !== 'exercise' || (s.kind !== 'answer' && s.kind !== 'check')) return;
    if (s.kind === 'answer' && d.subject === 'maths' && !s.visual && !support && !s.required_supports?.length)
      return variantTopic(d.statement_for_child,s.instruction);
    if (s.required_supports?.length) return;
    return subjectTopic(d.subject,{instruction:s.instruction,support,visual:s.visual});
  });
  const rows = d.steps.flatMap((s, i) => {
    if (s.kind !== 'answer' && !s.review_criteria?.length) return [];
    const linked = !!(s.support || s.support_ref || s.visual || s.required_supports?.length);
    const context = reviewContext(d.statement_for_child, s.instruction, d.subject === 'maths', linked);
    const engine = delivered && withEngineVariant(delivered,i+1)===delivered ? undefined : candidates[i];
    const reading = context.mode === 'missing' && !s.visual && documentCheck(s.instruction,s.support ?? findStudySupport(d.steps,s.support_ref));
    const verified = (delivered?.answerMode === 'verified_key' || delivered?.steps[i]?.verifiedHere) && s.kind === 'answer';
    const length = !linked && d.subject==='maths' && s.kind==='answer' && geometryLength(d.statement_for_child,s.instruction);
    const calculation = d.subject==='maths' && s.kind==='answer' && !s.answer_forms[0]?.unit &&
      (!s.answer_policy || s.answer_policy==='meaning') && calculationTask(s.instruction);
    return [{ step: i + 1, check: verified ? 'reviewed' : length ? 'geometry_local' : calculation ? 'calculation_local' : reading ? 'document_local' : context.mode,
      ...(reading && { reading: reading.topic ?? 'value' }),
      ...(linked && { support_role: reading || context.mode === 'missing' ? 'required' : 'illustration' }),
      criteria_count: s.review_criteria?.length ?? 0,
      engine: !!engine, notion: !!(s.notion || engine),
      requires_parent_review: !!s.transfer }];
  });
  const actual = delivered && withEngineVariant(delivered);
  const local = actual ? isEngineVariant(actual) : candidates.some(Boolean);
  const trusted = !local && actual?.answerMode === 'verified_key' && !!actual.flashValidation15s.transferStep;
  const variant = local ? 'engine' : trusted ? 'reviewed' : 'method';
  const series = !!(local || (actual && trusted && actual.steps[actual.flashValidation15s.transferStep! - 1]?.revisits));
  const missing = rows.filter(r => r.check === 'missing').map(r => r.step);
  const action = variant === 'method' ? rows.some(s => s.requires_parent_review)
    ? 'Une question de méthode est prévue. Faites vérifier les réponses et le défi par un parent pour utiliser la variante proposée.'
    : 'Une question de méthode est prévue. Pour un autre exercice, préparer une variante calculable ou faire valider un défi sur la notion.' :
    (local ? 'Précepteur propose un autre exercice vérifié.' : 'Une autre question vérifiée est prévue.') +
    (series ? ' Trois rappels différents sont prévus.' : ' Il manque des variantes pour les rappels suivants.');
  const documents = rows.filter(r=>r.check === 'document_local').map(r=>r.step);
  const localSteps = rows.filter(r=>['document_local','rectangle','reviewed','calculation_local','geometry_local'].includes(r.check)).map(r=>r.step);
  const prompts = rows.filter(r=>r.check === 'prompt').map(r=>r.step);
  const rubric = rows.filter(r => r.check === 'prompt' && r.criteria_count > 0).map(r => r.step);
  const uncovered = rows.filter(r=>!r.engine && d.steps[r.step-1].kind==='answer' &&
    !(trusted && actual?.flashValidation15s.transferStep===r.step)).map(r=>r.step);
  const decision = missing.length ? 'Étapes ' + missing.join(', ') + ' · Inclure les données utiles dans la consigne ou prévoir une relecture avec un adulte.' :
    uncovered.length ? 'Pas de défi ciblé pour les étapes ' + uncovered.join(', ') + '. Prévoir un autre exemple si nécessaire.' :
    due === 'unknown' ? 'Préciser la date uniquement si le professeur en a donné une.' :
    variant === 'method' ? 'Préparer un autre exemple pour une notion.' : undefined;
  const afterError = rows.map(r=>({
    step:r.step, mode:r.engine ? 'engine' : trusted && actual?.flashValidation15s.transferStep===r.step ? 'reviewed' : 'retry_step',
    notion:r.engine ? candidates[r.step-1] : undefined,
    next_action:r.engine ? 'Vérifier le défi et les trois rappels dans practice_preview.' :
      missing.includes(r.step) ? 'Joindre le support avant de proposer un autre exemple.' :
      trusted && actual?.flashValidation15s.transferStep===r.step ? 'Vérifier les rappels du défi relu.' :
      'Préparer un exemple de la même notion avec compose_discovery. Faire relire le défi avant envoi.',
  }));
  return { due_status: due, steps: rows, after_error:afterError, without_targeted_flash:uncovered, variant, revisit_series: series ? 1 : 0, context_to_check: missing,
    local_steps: localSteps, document_steps: documents, standalone_steps: prompts,
    steps_with_criteria: rubric, language_checks:languages, parent_action:languageAdvice(languages) || decision,
    summary: [date, uncovered.length ? 'Étapes '+uncovered.join(', ')+' sans nouvel exercice ciblé. Reprendre la consigne ou faire relire un autre exemple.' : '',
      localSteps.length ? 'Vérification locale possible aux étapes ' + localSteps.join(', ') + '.' : '',
      prompts.length ? 'Relecture possible selon les autorisations aux étapes ' + prompts.join(', ') + '.' : '',
      missing.length ? 'Relire avec un adulte le support des étapes ' + missing.join(', ') + '.' : '', action].filter(Boolean).join(' ') };
}
