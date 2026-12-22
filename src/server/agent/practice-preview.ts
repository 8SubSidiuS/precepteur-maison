import type { SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import type { ImportedLesson } from '@/shared/agent/schema';
import { sequenceSpeech, type Revisits } from '@/shared/agent/discovery';
import { deliveredMaterial } from '@/shared/agent/homework-material';
import { lessonInstruction, missingLessonContext } from '../famille/lesson-correction';
import { paperTask } from '@/shared/paper';
import { stepContext } from '@/shared/practice-context';
import { geometryLength } from '@/shared/agent/geometry-data';
import { isFreeAnswer, verifiedHere } from '@/shared/homeworkAnswer';
import { documentCheck } from '@/shared/agent/document-check';
import { calculationTask, checkCalculation } from '@/engines/numbers/calculation-check';
import { answerLanguage, lessonLanguage, checkAnswerLanguage, languageAdvice } from '@/shared/agent/answer-language';
import { challengeForNeeds, obstacleTopic, withEngineVariant } from '@/shared/agent/engine-variant';
import { subjectSeries } from '@/shared/agent/subject-practice';
import { cardsFor, lessonRevisionQuestions, simulateLesson } from '@/engines/daily-life/lessonQuestions';
import { questionIdentity } from '@/engines/daily-life/questionIdentity';
import { localIsoDay } from '@/engines/daily-life/day-clock';
import { visibleDrafts } from './lesson-library';
import type { Draft } from './storage';
import { additionalGuidance } from '@/shared/agent/calculation-variants';
import { numericPassages, previewSpeech } from './content-voice';

type Sample = { mission?: SlicedHomeworkMission; lesson?: ImportedLesson };

function recallKeys(cards?: Revisits) {
  return (cards ?? []).flatMap(c => [questionIdentity(c.question,[c.answer]),
    ...(c.retry ? [questionIdentity(c.retry.question,[c.retry.answer])] : [])]);
}

function lessonRows(lesson: ImportedLesson) {
  const available = lessonRevisionQuestions(lesson);
  const scenario = simulateLesson(lesson);
  return lesson.stopovers.map((s, index) => {
    const cards = cardsFor(lesson,s);
    const q = available.find(item => item.stopoverNumber === s.stopoverNumber);
    const language=lessonLanguage(s,lesson.subjectBridgeColor);
    const target = {lessonId:lesson.lessonId, revision:lesson.contentRevision ?? 0, question:{recall:index}};
    const prompt = lessonInstruction(target,lesson);
    const dependent = prompt && missingLessonContext(target,prompt,lesson);
    const answers = s.expectedFogAnswers ?? [s.expectedFogAnswer];
    return {
      step:s.stopoverNumber, support:s.visual?.kind ?? s.support?.content.type ?? 'none',
      response: answers.length > 1 ? 'multiple' : 'single',
      check: 'local_choices', missing: [],
      review_input: { instruction: prompt,
        ...(dependent && { repair:'Codex lira aussi le résumé et le texte des documents, pas les images. Vérifier que l’information utile y est écrite.' }) },
      after_help:scenario.after_help.find(row=>row.stop===s.stopoverNumber)?.selected,
      after_reveal:scenario.after_reveal.find(row=>row.stop===s.stopoverNumber)?.selected,
      next_activity:scenario.without_follow_up.includes(s.stopoverNumber) ? 'none' :
        scenario.autonomous.includes(s.stopoverNumber) ? 'flash_if_selected' : 'guided',
      question_audio:previewSpeech([{text:s.fogQuestionPrompt,language:s.questionLanguage}]).languages,
      language_conflict:checkAnswerLanguage(s.fogQuestionPrompt,lesson.subjectBridgeColor==='VIOLET_ANGLAIS',s.answerLanguage,answers),
      dictation_language:language ?? 'fr',
      choice_audio:q?.answers.map(a=>previewSpeech([{text:a.label,language}]).languages),
      oral_check:{first_answer:'known_choice_or_explicit_review',sort:'independent',after_miss:'retry_then_after_exam'},
      recall: cards ? 'series' : !q ? 'none' : q.guidedOnly ? 'guided' : 'autonomous',
      keys:[questionIdentity(s.fogQuestionPrompt, answers,s.support?.content ?? s.visual), ...recallKeys(cards)],
      speech:[{text:s.fogQuestionPrompt,language:s.questionLanguage},s.keyPoint || s.visibleSummary,
        ...[...answers,...(lesson.fogDistractors?.[s.stopoverNumber] ?? [])].map(text=>({text,language})),...sequenceSpeech({revisits:cards})],
    };
  });
}

function calculationTrials(prompt:string) {
  const task = calculationTask(prompt);
  if (!task) return;
  const {text,written,equation} = task.expected;
  const wrong = text==='0' ? '1' : '0';
  return [text,equation,wrong,written+' = '+wrong].map(answer=>({
    answer, outcome:checkCalculation(prompt,answer)?.status ?? 'review_if_authorized'
  }));
}

function missionRows(original: SlicedHomeworkMission) {
  if (original.homeworkMode !== 'exercise' || original.observatory) return [];
  const m = withEngineVariant(original);
  return m.steps.map((step,i) => {
    const main = m.flashValidation15s.transferStep === i+1 && (m !== original || m.answerMode === 'verified_key');
    const topic = obstacleTopic(m,step);
    const candidate = withEngineVariant(m,i+1);
    const adaptive = !main && candidate!==m && (isFreeAnswer(m,step) || m.answerMode==='verified_key');
    const cards = main ? step.revisits : adaptive ? candidate.steps[i].revisits : topic ? subjectSeries(topic,step.planAHighEnergy.instructionLine,m.practiceRotation)[1] : undefined;
    const prompt = step.planAHighEnergy.instructionLine;
    const material = deliveredMaterial(m,step);
    const free = isFreeAnswer(m,step);
    const photo = paperTask(m,step);
    const context = free && stepContext(m,step);
    const task = context && context.mode === 'missing' && !step.visual && documentCheck(prompt,step.support);
    const trials = m.subjectBridgeColor==='ROUGE_MATHS' && step.stepKind==='answer' && !step.answerUnit &&
      (!step.answerPolicy || step.answerPolicy==='meaning') ? calculationTrials(prompt) : undefined;
    const length = free && !step.visual && !step.support && m.subjectBridgeColor==='ROUGE_MATHS' && geometryLength(m.rawStatementText??'',prompt);
    const check = task ? 'document_local' : step.parentAnswerRule || verifiedHere(m,step) ? 'reviewed' : length ? 'geometry_local' :
      trials ? 'calculation_local' :
      !context ? 'activity' :
      context.mode === 'rectangle' ? 'rectangle_local' : 'review_if_authorized';
    const flash = main ? m.flashValidation15s : adaptive ? candidate.flashValidation15s : undefined;
    return {
      step:i+1, support:material?.figure ? 'route' : step.visual?.kind ?? step.support?.content.type ?? (material?.paper ? 'paper' : 'none'),
      missing:material?.missing ?? [], check,
      ...((context || photo) && { review_input: {
        instruction: context && check === 'review_if_authorized' ? context.instruction : null,
        photo_instruction: photo ?? null,
        ...(context && context.mode === 'missing' && check === 'review_if_authorized' && { repair: 'Codex lira l’énoncé et le texte des documents, pas les images. Vérifier que la phrase, les mesures ou le fait utile y sont écrits, sans donnée personnelle.' }),
      } }),
      language_conflict:checkAnswerLanguage(prompt,m.subjectBridgeColor==='VIOLET_ANGLAIS',step.answerLanguage),
      dictation_language:answerLanguage(prompt,m.subjectBridgeColor==='VIOLET_ANGLAIS',step.answerLanguage) ?? 'fr',
      response:task ? task.topic ?? 'value' : step.stepKind,
      ...(task && { accepted:task.path ? ['length','sum_with_result','equivalent_length'] :
        task.topic === 'family' ? ['english_sentence'] : task.topic === 'table' ? ['value','value_in_context'] : ['short_answer'] }),
      recall: main ? (cards ? 'series' : 'single') : adaptive || topic ? 'conditional' : 'none',
      ...(check==='calculation_local' && {calculation_trials:trials}),
      ...(step.stepKind==='answer' && {
        help:{first_hint:step.hintLadder?.[0],retry:true,submitted:false},
        after_error:{flash_step:flash?.transferStep ?? null,question:flash?.prompt ?? null,
          next_question:cards?.[0].question ?? flash?.prompt ?? null,conditional:!main},
        ...(check==='review_if_authorized' && {if_unavailable:'answer_kept_retry_or_adult_no_verdict'}),
      }),
      keys:[questionIdentity(prompt,[],step.support?.content ?? step.visual), ...recallKeys(cards),
        ...(flash ? [questionIdentity(flash.prompt,flash.options.filter(o=>o.isCorrect).map(o=>o.label))] : [])],
      speech:[prompt, ...sequenceSpeech({revisits:cards}), ...additionalGuidance(candidate.steps[i].notion,cards), ...(flash ? [flash.prompt, ...flash.options.map(o=>o.label), flash.focusEclair30sExplanation] : [])],
    };
  });
}

// Au plus cinq étapes. Même arbitrage que lors de l'ouverture du défi.
// Ces hypothèses n'utilisent ni copie ni statut de correction d'un enfant.
export function errorScenarios(mission:SlicedHomeworkMission) {
  if (mission.homeworkMode!=='exercise' || mission.observatory) return [];
  const eligible=mission.steps.filter(s=>s.stepKind==='answer' && (isFreeAnswer(mission,s) || (mission.answerMode==='verified_key' && !s.parentAnswerRule))).map(s=>s.stepNumber);
  return eligible.flatMap((step,i)=>[[step],...eligible.slice(i+1).map(next=>[step,next])]).map(errors=>{
    const chosen=challengeForNeeds(mission,errors.map(step=>({step,weight:3})));
    const flash=chosen.flashValidation15s;
    const target=flash.transferStep;
    const cards=target && chosen.steps[target-1]?.revisits;
    const focused=target!==undefined && errors.includes(target);
    return {errors, priority:errors[0], mode:focused?'targeted':'retry_step',
      first_hint:mission.steps[errors[0]-1]?.hintLadder?.[0],
      ...(focused && cards && { next_hint:cards[0]?.hint }),
      ...(!focused && { reason: 'Aucun autre exemple vérifié disponible pour cette étape.' }),
      next_action:focused ? 'Vérifier ensemble la question, le conseil et le rappel.' :
        'Vérifier les supports puis préparer un exemple sur cette notion avec compose_discovery.',
      flash_step:target ?? null, question:flash.prompt,next_question:cards ? cards[0].question : null,
      notion:target ? chosen.steps[target-1]?.notion : undefined,
      deferred:errors.slice(1),
      follow_ups:errors.slice(1).map(n=>{
        const variant=withEngineVariant(mission,n);
        const step=variant.steps[n-1];
        const same=!!target && step.notion && step.notion===chosen.steps[target-1].notion;
        return {step:n,mode:same?'same_topic':variant!==mission && step.revisits?'series_if_unresolved':'review_step',
          next_question:!same && variant!==mission ? step.revisits?.[0].question ?? null : null};
      })};
  });
}

function rows(item: Sample) {
  return item.lesson ? lessonRows(item.lesson) : item.mission ? missionRows(item.mission) : [];
}

// Même profil seulement. Borner la comparaison et ne renvoyer ni texte, ni
// identifiant, ni preuve de travail ou de correction d'une autre fiche.
export async function practicePreview(sample: Sample, draft: Draft, drafts: Draft[], previewDraft: (d: Draft) => Sample) {
  const today = localIsoDay(new Date());
  const candidates = drafts.filter(d => d.child === draft.child && d.id !== draft.id && d.id !== draft.revisionOf?.draft_id &&
    d.status === 'published' && d.delivery?.status === 'published' && d.delivery.child === draft.child &&
    d.delivery.release_on <= today).sort((a,b)=>b.updated-a.updated);
  const limit = 30;
  const publications = await visibleDrafts(drafts,candidates.slice(0,limit),false);
  const previous = new Set(publications.flatMap(({draft:d}) => rows(d.delivery!).flatMap(r => r.keys)));
  const pending = drafts.filter(d => d.child === draft.child && d.id !== draft.id && d.status === 'draft' &&
    !('observatory' in d.payload)).sort((a,b) => b.updated - a.updated);
  const batch = await visibleDrafts(drafts, pending.slice(0,limit), false);
  const inPreparation = new Set(batch.flatMap(({draft:d}) => rows(previewDraft(d)).flatMap(r => r.keys)));
  const scenarios=sample.mission ? errorScenarios(sample.mission) : [];
  const seen = new Set<string>();
  const numeric = numericPassages(sample.mission);
  const steps = rows(sample).map(({keys,speech,...fields}) => {
    const duplicate = keys.some(k => seen.has(k)) || new Set(keys).size < keys.length;
    const reused = keys.some(k => previous.has(k));
    keys.forEach(k => seen.add(k));
    const preview=scenarios.find(r=>r.errors.length===1 && r.priority===fields.step);
    if (preview && 'after_error' in fields && fields.after_error) {
      fields.after_error={...fields.after_error,flash_step:preview.flash_step,question:preview.question,next_question:preview.next_question};
    }
    return { ...fields, audio:previewSpeech(speech,numeric), duplicate_in_draft:duplicate, repeated_in_catalog:reused,
      repeated_in_other_drafts:keys.some(k => inPreparation.has(k)) };
  });
  const overlaps = steps.filter(s => s.duplicate_in_draft || s.repeated_in_catalog || s.repeated_in_other_drafts).map(s => s.step);
  const fallback=scenarios.filter(r=>r.mode==='retry_step' && r.errors.length===1).map(r=>r.priority);
  const languageChecks=steps.filter(s=>s.language_conflict || 'choice_audio' in s && s.choice_audio?.some(l=>l.length && !l.includes(s.dictation_language))).map(s=>s.step);
  const repairs=fallback.map(step=>{
    const support=steps.find(s=>s.step===step);
    const missing=support && 'missing' in support && support.missing.length>0;
    return {step,action:missing?'attach_support':'prepare_reviewed_example',
      ...(missing ? {missing:support.missing} : {tool:'compose_discovery',fields:['notion','transfer','revisits'],requires_parent_review:true}),
      parent:missing ? 'Un document est nécessaire pour refaire cet exercice.' : 'Seule la consigne sera reprise. Un nouvel exemple reste à préparer.'};
  });
  return { simulated:true,error_scenarios:scenarios,repairs,language_checks:languageChecks, audio_check:'check_delivery', compared:publications.length, compared_drafts:batch.length,
    truncated:candidates.length > limit || pending.length > limit, steps,
    summary:[languageAdvice(languageChecks),
      fallback.length ? 'Reprise de la consigne aux étapes '+fallback.join(', ')+'. Préparer un autre exemple pour une nouvelle tentative.' : '',
      overlaps.length ? 'Exemples déjà présents aux étapes ' + overlaps.join(', ') + '. Vous pouvez les varier.' : '',
      steps.some(s=>s.audio.to_check_after_publication) ? 'Voix à vérifier après l’envoi.' : ''].filter(Boolean).join(' ') };
}
