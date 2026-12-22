import type { Observation } from '@/engines/daily-life/skills';
import { lessonLanguage } from '@/shared/agent/answer-language';
import { cardsFor, scheduledQuestions, selectedQuestions, lessonEchoQuestions, type LessonEchoQuestion } from '@/engines/daily-life/lessonQuestions';
export { lessonEchoQuestions, lessonRevisionQuestions, MAX_ECHOES_PER_LESSON, type LessonEchoQuestion } from '@/engines/daily-life/lessonQuestions';
import { questionIdentity } from '@/engines/daily-life/questionIdentity';
import { subjectSeries } from '@/shared/agent/subject-practice';
import { obstacleTopic, withEngineVariant } from '@/shared/agent/engine-variant';
import { recallCard, presentSeries } from '@/engines/daily-life/recall-series';
/**
 * Les échos de révision d'un vrai profil : quand l'enfant termine une leçon, jusqu'à 2 de ses questions sont programmées en
 * « question éclair » à J+1 ou J+3 (puis J+10 et J+30 tant qu'il répond juste : voir `planNextEcho`).
 *
 * Les séries autonomes utilisent les cartes relues ou les situations vérifiées du moteur.
 * Sinon la question est celle que la leçon pose déjà au « Brouillard » (`fogQuestionPrompt`), la bonne réponse est
 * la réponse attendue de la leçon (`expectedFogAnswer`), les fausses réponses sont celles que la leçon propose déjà
 * (`fogChoices`). Une question sans fausse réponse (une leçon reçue sans propositions relues), ou qui livre sa réponse (un mot de
 * la bonne réponse écrit dans la question), ou qui demande un document absent, n'est pas reprise : mieux vaut
 * une question de moins qu'une question inventée.
 */

import type { SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { addDaysToIsoDay, eveningDayKey } from '@/engines/daily-life/day-clock';
import { ECHO_STAGE_DAYS, type Echo20sFlashChallenge } from '@/engines/daily-life/echo-scheduler';
import { recallTopic } from '@/engines/daily-life/recallTopics';
import { flashEvidenceScope } from '@/stores/learningEvidence';
import { shelfState, useLessonProgress } from '@/ui/lecons/useLessonProgress';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import type { FogStats } from '@/ui/lecons/FogLoop';
import { stopoverTitle } from '@/ui/lecons/text';
import { getLesson, lessonIdForExam, type PlayableLesson } from '@/ui/lecons/data';
import { NEEDS_THE_LESSON_ON_SCREEN } from '@/shared/agent/recall';
import { foldText, plainFogQuestion } from './text';

export { plainFogQuestion } from './text';

/** Les matières de l'écho, d'après la couleur de la leçon. */
const SUBJECT_OF_LESSON: Record<PlayableLesson['subjectBridgeColor'], Echo20sFlashChallenge['subject']> = {
  GRIS_AUTRE: 'Autre matière',
  ROUGE_MATHS: 'Mathématiques',
  BLEU_FRANCAIS: 'Français',
  JAUNE_HISTOIRE_GEO: 'Histoire-Géographie',
  VERT_SVT: 'SVT',
  VIOLET_ANGLAIS: 'Anglais',
  ORANGE_PHYSIQUE_CHIMIE: 'Physique-chimie',
};

/**
 * D'abord les questions révélées, reprises ou aidées, puis la première et la dernière utilisables.
 * Au plus deux questions, avec un identifiant stable par escale.
 */
type Review = NonNullable<FogStats['review']>;

function stopIdentity(lesson: PlayableLesson, stop: PlayableLesson['stopovers'][number]) {
  const imported = lesson.lessonId.startsWith('lecon-agent-');
  return questionIdentity(imported ? stop.fogQuestionPrompt : plainFogQuestion(stop.fogQuestionPrompt),
    stop.expectedFogAnswers ?? [stop.expectedFogAnswer], imported ? stop.support?.content ?? stop.visual : undefined);
}

export function buildLessonEchoes(lesson: PlayableLesson, doneOnIso: string, review?: Review): Echo20sFlashChallenge[] {
  return selectedQuestions(lesson,review)
    .map(item => echoOfQuestion(lesson,item,doneOnIso,review?.find(r => r.stop === item.stopoverNumber)));
}

/** L'identifiant d'un écho : celui de la leçon et de l'escale, jamais celui du jour. */
export function echoIdOf(lesson: PlayableLesson, stopoverNumber: number): string {
  return `echo-${lesson.lessonId}-e${stopoverNumber}`;
}

/** Les anciens rappels n'emportaient pas leur document. Vérifier l'escale et son corrigé avant de le rattacher. */
export function legacyEchoStop(echo: Echo20sFlashChallenge, lesson?: PlayableLesson) {
  if (!lesson || lesson.lessonId !== echo.sourceLessonId) return;
  const stop = lesson.stopovers.find(s => echoIdOf(lesson, s.stopoverNumber) === echo.echoId);
  if (!stop || stop.expectedFogAnswers?.length ||
      (!stop.support && (stop.visual || NEEDS_THE_LESSON_ON_SCREEN.test(stop.fogQuestionPrompt))) ||
      plainFogQuestion(stop.fogQuestionPrompt) !== echo.question20sFr) return;
  const correct = echo.options.filter(o => o.isCorrect);
  const wrong = lesson.fogDistractors?.[String(stop.stopoverNumber)];
  if (correct.length === 1 && correct[0].labelFr === stop.expectedFogAnswer &&
      echo.options.every(o => o.isCorrect || wrong?.includes(o.labelFr))) return stop;
}

export function echoOfQuestion(lesson: PlayableLesson, item: LessonEchoQuestion, doneOnIso: string,
  review?: Review[number]): Echo20sFlashChallenge {
  const reason = review?.reason;
  const stop = lesson.stopovers.find(s => s.stopoverNumber === item.stopoverNumber)!;
  const notion = stop.notion || stopoverTitle(stop.title) || lesson.chapterTitle;
  const cards = cardsFor(lesson, stop);
  const language = !cards && lessonLanguage(stop,lesson.subjectBridgeColor);
  if (cards) item = {stopoverNumber:item.stopoverNumber,...recallCard(cards,'J_PLUS_3')};
  const delay = cards || review?.trapMisses || (reason && reason !== 'independent') ? 1 : ECHO_STAGE_DAYS.J_PLUS_3;
  return {
    echoId: echoIdOf(lesson, item.stopoverNumber),
    ...(cards && {series:{start:doneOnIso,cards}}),
    // Aucune notion du graphe pour une leçon : l'écho n'écrit rien dans le graphe (voir `submitEcho20sAnswer`).
    conceptCanonicalKey: `lecon:${lesson.lessonId}`,
    subject: SUBJECT_OF_LESSON[lesson.subjectBridgeColor],
    ...(lesson.subjectBridgeColor === 'GRIS_AUTRE' ? { subjectLabel: lesson.subjectLabel } : {}),
    intervalStage: 'J_PLUS_3',
    daysSinceInitialLearning: delay,
    practice: { notion, events: reason ? [{ day: doneOnIso, outcome: reason, ...(review?.method && {method:review.method}), questionKey:stopIdentity(lesson,stop) }] : [] },
    originalLearningMetaphor: 'neutral_school',
    echoTestingDomain: 'neutral_college_exam',
    // La situation de transfert d'une série n'arrive qu'au dernier rappel.
    isFarTransferTest: false,
    question20sFr: item.question,
    ...(!cards && stop.questionLanguage && {questionLanguage:stop.questionLanguage}),
    ...(language && {answerLanguage:language}),
    ...(item.lessonReview && { lessonReview: item.lessonReview }),
    options: item.answers.map((answer, index) => ({ id: `opt-${index + 1}`, labelFr: answer.label, isCorrect: answer.isCorrect, ...(answer.feedback && { feedback: answer.feedback }) })),
    currentEbbinghausHalfLifeDays: ECHO_STAGE_DAYS.J_PLUS_3,
    completedStatus: 'SCHEDULED',
    dueOnIso: addDaysToIsoDay(doneOnIso, delay),
    sourceLessonId: lesson.lessonId,
    ...(lesson.lessonSubject && {lessonSubject:lesson.lessonSubject}),
    ...(lesson.contentRevision !== undefined && {contentRevision:lesson.contentRevision}),
    sourceTitleFr: lesson.chapterTitle,
  };
}

/**
 * La leçon du Précepteur qui couvre ce devoir, s'il y en a une (même règle que le lien contrôle → leçon : la matière et un mot du
 * sujet, jamais une leçon à côté de la plaque). Sans leçon, il n'y a aucune question à reposer.
 */
export function lessonForMission(mission: Pick<SlicedHomeworkMission, 'subjectLabel' | 'title' | 'rawStatementText'>): PlayableLesson | null {
  const lessonId = lessonIdForExam({
    subject: mission.subjectLabel,
    topicTitleFr: `${mission.title} ${mission.rawStatementText.slice(0, 600)}`,
  });
  return lessonId ? getLesson(lessonId) : null;
}

type Homework = Pick<SlicedHomeworkMission, 'subjectLabel' | 'title' | 'rawStatementText'> &
  Partial<Pick<SlicedHomeworkMission, 'subjectBridgeColor' | 'steps' | 'homeworkMode'>>;

/** Une correspondance explicite a priorité. Ne pas deviner une notion à partir d'une réponse ou de la seule matière. */
export function scheduleEchoForObstacle(mission: Homework, now: Date = new Date(), stepIndex = 0): number {
  const store = usePrecepteurStore.getState();
  if (store.isSessionQuarantinedOutlier || store.isAutonomyFrozenByParent || mission.homeworkMode === 'organize_only') return 0;
  const { shelf } = useLessonProgress.getState();
  const day = eveningDayKey(now);
  const known = new Set(store.echo20sCatalog.map(e => e.echoId));
  const key = (s: string) => foldText(s).trim();
  const target = mission.steps?.[stepIndex]?.notion;
  const matches = store.importedLessons.flatMap(lesson => {
    if (shelfState(shelf, lesson.lessonId) || mission.subjectBridgeColor !== lesson.subjectBridgeColor ||
        (lesson.subjectBridgeColor === 'GRIS_AUTRE' && key(lesson.subjectLabel) !== key(mission.subjectLabel))) return [];
    const chapter = !target && key(lesson.chapterTitle) === key(mission.title);
    const stops = lesson.stopovers.filter(s => chapter || key(s.notion ?? s.title) === key(target ?? mission.title));
    if (!stops.length) return [];
    const question = scheduledQuestions(lesson).find(q => stops.some(s => s.stopoverNumber === q.stopoverNumber) &&
      !known.has(echoIdOf(lesson, q.stopoverNumber)));
    return [{ lesson, question }];
  });
  if (matches.length) {
    const { lesson, question } = matches[0];
    return matches.length === 1 && question ? store.addEchoes([echoOfQuestion(lesson, question, day)]) : 0;
  }
  if (target) return 0;
  const lesson = lessonForMission(mission);
  if (!lesson || shelfState(shelf, lesson.lessonId)) return 0;
  const next = lessonEchoQuestions(lesson).find(item => !known.has(echoIdOf(lesson, item.stopoverNumber)));
  return next ? store.addEchoes([echoOfQuestion(lesson, next, day)]) : 0;
}

/** Une seule difficulté complémentaire par devoir. La série principale vient du
 * Défi Flash. On ne déduit aucune faute de la présence du rappel. */
export function schedulePracticeObstacle(mission: SlicedHomeworkMission, index: number, now = new Date()) {
  const store = usePrecepteurStore.getState();
  const step = mission.steps[index];
  if (!step || store.isSessionQuarantinedOutlier || store.isAutonomyFrozenByParent ||
      mission.homeworkMode !== 'exercise' || mission.flashValidation15s.transferStep === index + 1) return 0;
  if (step.notion) return scheduleEchoForObstacle(mission, now, index);
  const topic = obstacleTopic(mission, step);
  const echoId = 'echo-reprise-' + mission.missionId;
  if (!topic || store.echo20sCatalog.some(e => e.echoId === echoId)) return 0;
  const [, cards] = subjectSeries(topic,step.planAHighEnergy.instructionLine,mission.practiceRotation);
  const day = eveningDayKey(now);
  const item = recallCard(cards, 'J_PLUS_3');
  return store.addEchoes([{
    echoId, sourceMissionId: mission.missionId, sourceTitleFr: mission.title,
    conceptCanonicalKey: 'devoir:' + mission.missionId, subject: SUBJECT_OF_LESSON[mission.subjectBridgeColor],
    subjectLabel: mission.subjectLabel, intervalStage: 'J_PLUS_3', daysSinceInitialLearning: 1,
    originalLearningMetaphor: 'neutral_school', echoTestingDomain: 'neutral_college_exam', isFarTransferTest: false,
    currentEbbinghausHalfLifeDays: 3, completedStatus: 'SCHEDULED', dueOnIso: addDaysToIsoDay(day, 1),
    question20sFr: item.question, lessonReview: item.lessonReview,
    options: item.answers.map((o, i) => ({ id: 'opt-' + (i + 1), labelFr: o.label, isCorrect: o.isCorrect, ...('feedback' in o && { feedback: o.feedback }) })),
    series: { start: day, cards }, practice: { notion: topic, events: [] },
  }]);
}

/** Le défi validé fournit un rappel autonome même sans leçon associée. Aucun texte saisi ne quitte le devoir. */
export function scheduleTransfer(mission: SlicedHomeworkMission, retried: boolean, now = new Date(), method?: 'choice'|'number') {
  const store = usePrecepteurStore.getState();
  const flash = mission.flashValidation15s;
  if (!flash.transferStep || flashEvidenceScope(mission.missionId, mission) !== 'disciplinary-check') return 0;
  // Les cartes du moteur sont recalculées localement, jamais lues depuis une clé importée.
  mission = withEngineVariant(mission, flash.transferStep);
  const step = mission.steps[flash.transferStep - 1];
  if (!step?.notion) return 0;
  const day = eveningDayKey(now);
  const protectedSession = store.isSessionQuarantinedOutlier || store.isAutonomyFrozenByParent;
  const delay = step.revisits || (retried && !protectedSession) ? 1 : 3;
  const options = flash.options.map(o => ({ id: o.id, labelFr: o.label, isCorrect: o.isCorrect, feedback: o.feedback }));
  // Changer la position de la bonne réponse entre la sortie du devoir et le premier rappel.
  options.push(options.shift()!);
  return store.addEchoes([presentSeries({
    ...(step.revisits && {series:{start:day,cards:step.revisits}}),
    echoId: 'echo-devoir-' + mission.missionId, sourceMissionId: mission.missionId, sourceTitleFr: mission.title,
    conceptCanonicalKey: 'devoir:' + mission.missionId, subject: SUBJECT_OF_LESSON[mission.subjectBridgeColor],
    subjectLabel: mission.subjectLabel, intervalStage: 'J_PLUS_3', daysSinceInitialLearning: delay,
    originalLearningMetaphor: 'neutral_school', echoTestingDomain: 'neutral_college_exam', isFarTransferTest: false,
    currentEbbinghausHalfLifeDays: 3, completedStatus: 'SCHEDULED', dueOnIso: addDaysToIsoDay(day, delay),
    question20sFr: flash.prompt, options, lessonReview: { summary: flash.focusEclair30sExplanation, memoryAid: step.memoryAid },
    practice: { notion: step.notion, events: protectedSession ? [] : [{ day, outcome: retried ? 'retry' : 'independent',
      ...(method && {method}),
      questionKey:questionIdentity(flash.prompt, flash.options.filter(o => o.isCorrect).map(o => o.label)) }] },
  })]);
}

/** À la fin d'une leçon : programme ses questions de révision. Renvoie le nombre d'échos ajoutés. */
export function scheduleLessonEchoes(lesson: PlayableLesson, now: Date = new Date(), review?: Review): number {
  const state = usePrecepteurStore.getState();
  const protectedSession = state.isAutonomyFrozenByParent || state.isSessionQuarantinedOutlier;
  const day = eveningDayKey(now);
  const echoes = buildLessonEchoes(lesson, day, protectedSession ? undefined : review);
  // Même les escales sans QCM réutilisable peuvent avoir donné lieu à une aide.
  const notes = protectedSession ? [] : (review ?? []).flatMap(({ stop, reason, trapMisses, method }) => {
    const item = lesson.stopovers.find(s => s.stopoverNumber === stop);
    if (!item || (!item.notion && !trapMisses && !lesson.lessonId.startsWith('lecon-agent-'))) return [];
    const notion = recallTopic(echoIdOf(lesson,stop)) || item.notion || stopoverTitle(item.title) || lesson.chapterTitle;
    const original = { day, outcome: reason, notion, ...(method && {method}), questionKey:stopIdentity(lesson,item), ...(lesson.contentRevision !== undefined && {contentRevision:lesson.contentRevision}), ...(lesson.lessonSubject && {lessonSubject:lesson.lessonSubject}), kind: 'lesson' as const, source: echoIdOf(lesson, stop),
      subject: lesson.subjectBridgeColor === 'GRIS_AUTRE' ? lesson.subjectLabel : SUBJECT_OF_LESSON[lesson.subjectBridgeColor] };
    return trapMisses ? [original, { ...original, outcome: 'miss' as const, source: original.source + '-trap', trapMisses }] : [original];
  });
  return echoes.length || notes.length ? state.addEchoes(echoes, notes) : 0;
}

// Une erreur dans la copie et le défi qui suit sont deux observations différentes.
// Les notions secondaires partagent le plafond quotidien habituel. Pas de nouveau
// créneau immédiat et pas de duplication d’une série déjà active.
function exerciseSource(m:SlicedHomeworkMission,step:number) {
  return 'copie-'+m.missionId+'-'+step;
}

export function scheduleFollowUps(m:SlicedHomeworkMission,presented:SlicedHomeworkMission,
  needs:readonly {step:number;weight:number}[],now=new Date()) {
  const store=usePrecepteurStore.getState();
  if (!needs.length || store.isAutonomyFrozenByParent || store.isSessionQuarantinedOutlier ||
      m.aidsSource!=='agent' || m.homeworkMode!=='exercise' || m.observatory) return;
  const day=eveningDayKey(now);
  const primary=presented.flashValidation15s.transferStep;
  const topics=new Set(primary ? [presented.steps[primary-1]?.notion] : []);
  const echoes:Echo20sFlashChallenge[]=[];
  const notes:Observation[]=[];
  const subject=SUBJECT_OF_LESSON[m.subjectBridgeColor];
  for (const {step,weight} of [...needs].sort((a,b)=>b.weight-a.weight || a.step-b.step)) {
    const variant=withEngineVariant(m,step);
    const item=variant.steps[step-1];
    if (!item || store.answerReviews[m.missionId]?.[step]) continue;
    const topic=item.notion;
    const source=exerciseSource(m,step);
    // Sans notion vérifiée, garder seulement le numéro dans la copie.
    if (variant===m && step!==primary && weight>1) schedulePracticeObstacle(m,step-1,now);
    notes.push({day,kind:'exercise',workStep:step,source,notion:topic ?? 'Devoir · étape '+step,
      subject:subject==='Autre matière' ? m.subjectLabel ?? subject : subject,
      outcome:'miss',...(weight===1 && {recovered:true})});
    if (!topic || weight===1 || topics.has(topic) || variant===m || !item.revisits) continue;
    topics.add(topic);
    const delay=1+echoes.length;
    const card=recallCard(item.revisits,'J_PLUS_3');
    echoes.push({
      echoId:'echo-suite-'+source,sourceMissionId:m.missionId,sourceTitleFr:m.title,
      conceptCanonicalKey:'devoir:'+m.missionId,subject,subjectLabel:m.subjectLabel,
      intervalStage:'J_PLUS_3',daysSinceInitialLearning:delay,
      originalLearningMetaphor:'neutral_school',echoTestingDomain:'neutral_college_exam',isFarTransferTest:false,
      currentEbbinghausHalfLifeDays:3,completedStatus:'SCHEDULED',dueOnIso:addDaysToIsoDay(day,delay),
      question20sFr:card.question,lessonReview:card.lessonReview,
      options:card.answers.map((o,i)=>({id:'opt-'+(i+1),labelFr:o.label,isCorrect:o.isCorrect,
        ...('feedback' in o && {feedback:o.feedback})})),
      series:{start:day,cards:item.revisits},practice:{notion:topic,events:[]},
    });
  }
  store.addEchoes(echoes,notes);
}

// Une retouche dans « Ma correction » peut résoudre une difficulté après le défi.
// Ne jamais effacer une révision déjà présentée ou le rappel du défi principal.
export function resolveExerciseSteps(m:SlicedHomeworkMission,steps:number[]) {
  if (!steps.length) return;
  const sources=new Set(steps.map(n=>exerciseSource(m,n)));
  usePrecepteurStore.setState(s=>{
    if (s.isAutonomyFrozenByParent || s.isSessionQuarantinedOutlier) return s;
    let changed=false;
    const practiceLog=s.practiceLog.map(r=>{
      if (r.kind!=='exercise' || r.recovered || !sources.has(r.source)) return r;
      changed=true;
      return {...r,recovered:true as const};
    });
    if (!changed) return s;
    return {practiceLog,echo20sCatalog:s.echo20sCatalog.filter(e=>
      e.sourceMissionId!==m.missionId || !e.echoId.startsWith('echo-suite-') ||
      e.completedStatus!=='SCHEDULED' || e.promotedOnIso || e.practice?.events.length ||
      practiceLog.some(r=>r.kind==='exercise' && r.notion===e.practice?.notion &&
        r.source.startsWith('copie-'+m.missionId+'-') && !r.recovered))};
  });
}
