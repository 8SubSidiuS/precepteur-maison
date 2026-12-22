'use client';

import { isPaperLine, paperTask } from '@/shared/paper';
import { visualExercise } from './visualResults';
import { submissionParts } from './submission';
import { isHomeworkAnswer, verifiedHere } from '@/shared/homeworkAnswer';
import { missionItem } from '@/ui/memory/items';

/**
 * Le Mode Bulle d'une mission : départ → étapes une par une → Défi Flash → correction → arrivée.
 * La page est enveloppée dans le FocusShell (navigation masquée, chemin de progression, télécommande F1-F6).
 */

import type { WorkReturn } from '@/ui/famille/homework-navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import type { RemoteKeyId } from '@/engines/hardware-ergonomics/remote-f1-f6';
import { evaluateGlitchInjectionSafety } from '@/engines/critical-ai/glitch-injector';
import { requiresMissionFlash } from '@/stores/soute';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { useAgeUi, useByAge } from '@/ui/age';
import { recordMissionEnded, useMissionJournal } from '@/ui/journal/recording';
import { RouteMap, subjectNameOf, type RouteStep } from '@/ui/kit';
import { StudyPositions } from '@/ui/lecons/StudyPosition';
import { HomeworkPhoneProvider, PhoneBadge } from '../paper/HomeworkPhone';
import { PracticeReview } from './PracticeReview';
import { FlashChallenge } from '@/ui/mission-end/FlashChallenge';
import { scheduleFollowUps } from '@/ui/mission-end/lesson-echoes';
import { useObstacleEcho } from '@/ui/mission-end/use-obstacle-echo';
import { FocusShell } from '@/ui/shell/FocusShell';
import { REMOTE_KEYS_ALL } from '@/ui/shell/RemoteDock';
import { Arrival } from './Arrival';
import { bluffStepIndex, detectiveAllowed, pickBluff, sessionsSinceLastBluff } from './bluff';
import { useEveningClock, useFatigueGate, useWorkedMinutes } from './clock';
import { useStepDirectives } from './directives';
import { FastLandingSheet, MovementBreakSheet } from './FatigueSheets';
import { IntroScreen } from './IntroScreen';
import { MirrorBanner } from './MirrorBanner';
import { MissionTimeline, type MissionPhase } from './MissionTimeline';
import { ReadingSettingsButton } from '@/ui/reading/ReadingSettingsButton';
import { rememberFocus, rememberResults, restoreFocus, rememberNeeds, restoredNeeds } from './practiceSession';
import { saveAnswer } from './saveAnswer';
import { notedAnswer } from './selfcheck';
import { challengeForNeeds } from '@/shared/agent/engine-variant';
import { answerText, practiceNeeds, type PracticeResults } from './practice';
import { useStepFeedback } from './useStepFeedback';
import { StepDone } from './StepDone';
import { StepView } from './StepView';
import { hasMissionStepDraft, readLastBluffDay } from './stepDraft';
import { firstIncompleteStepIndex } from './text';
import type { ValidatedStep } from './types';
import type { MissionSelectionIntentFence, RegisterMissionSelectionIntentFence } from './selectionIntent';

const NO_STEPS: Record<number, string> = {};
const INTRO_DISABLED_REMOTE_KEYS: RemoteKeyId[] = ['F2', 'F3', 'F4', 'F6'];
const INTRO_BLUFF_DISABLED_REMOTE_KEYS: RemoteKeyId[] = ['F2', 'F3', 'F4'];
type EndStage = 'output' | 'arrival';

export function MissionFlow({ mission, returnTo }: { mission: SlicedHomeworkMission; returnTo?: WorkReturn }) {
  const id = mission.missionId;
  const organizeOnly = !requiresMissionFlash(mission);
  const hasOutput = !organizeOnly && (mission.steps.some(isHomeworkAnswer) || mission.steps.some(visualExercise) || mission.steps.some(step => paperTask(mission, step)) || submissionParts(mission,{}).some(p=>p.required));
  const byAge = useByAge();
  const { band } = useAgeUi();
  const directives = useStepDirectives();
  const completed = usePrecepteurStore((s) => s.completedStepsMap[id]) ?? NO_STEPS;
  const activeStepIndex = usePrecepteurStore((s) => s.activeStepIndex);

  const doneCount = mission.steps.filter((step) => completed[step.stepNumber]).length;
  const stepsFinished = doneCount >= mission.steps.length;
  const stepIndex = firstIncompleteStepIndex(mission, completed);

  // Au chargement seulement : reprise là où l'enfant s'était arrêtée (le Flash déjà passé mène à la sortie).
  const [flashAtLoad] = useState(() => Boolean(usePrecepteurStore.getState().flashValidationPassedMap[id]));
  // « Je reprends » doit aussi ouvrir la réponse commencée avant la première validation.
  // Figé à l’ouverture pour que la première frappe ne change pas le parcours.
  const [resumedAtLoad] = useState(() => doneCount > 0 || flashAtLoad ||
    (!stepsFinished && hasMissionStepDraft(id, mission.steps[stepIndex].stepNumber)));
  const [introDone, setIntroDone] = useState(resumedAtLoad);
  const [resumeNote, setResumeNote] = useState(resumedAtLoad && !stepsFinished);
  const [listenFirst, setListenFirst] = useState<boolean>();
  const [justDone, setJustDone] = useState<ValidatedStep | null>(() => restoreFocus(mission));
  const [endStage, setEndStage] = useState<EndStage>(hasOutput ? 'output' : 'arrival');
  const [reopened, setReopened] = useState(false);
  const reopenReview = () => {
    setReopened(true);
    setEndStage('output');
  };
  const correction = useStepFeedback(mission, justDone);
  const [initialNeeds] = useState(()=>new Set(restoredNeeds(mission).map(r => r.step)));
  const toRework = useRef(initialNeeds);
  const [improved, setImproved] = useState(false);
  useEffect(() => {
    const status = correction.review?.feedback.status;
    if (!justDone || !status || correction.review?.pending) return;
    const number = justDone.step.stepNumber;
    if (['erreur', 'incomplet', 'formulation'].includes(status)) toRework.current.add(number);
    if (status === 'solide' && toRework.current.has(number)) setImproved(true);
    if (toRework.current.has(number) && ['erreur','incomplet','solide'].includes(status)) {
      rememberNeeds(mission,[...restoredNeeds(mission).filter(row => row.step !== number),
        {step:number,weight:status==='erreur' ? 3 : status==='incomplet' ? 2 : 1}]);
    }
  }, [mission, justDone, correction.review?.pending, correction.review?.feedback.status,toRework]);
  const [busy, setBusy] = useState(false);
  // Fluidité de l'exercice (nourrit le désétayage) : aucune erreur, aucune aide demandée, aucun disjoncteur.
  const [signals, setSignals] = useState({ errors: 0, helps: 0, breakers: 0 });
  const missionErrors = signals.errors;
  const wasExerciseFluid = signals.errors === 0 && signals.helps === 0 && signals.breakers === 0;
  // Le Défi Flash passe à la suite par son propre rappel (jamais en observant le store : son tampon de réussite
  // ne doit pas être démonté). Si le Flash était déjà passé au chargement, on reprend directement à la sortie.
  const [flashDone, setFlashDone] = useState(flashAtLoad);
  const workedMinutesNow = useWorkedMinutes();
  // Minutes passées sur CETTE mission pendant cette visite (pour la bandelette du professeur) ; `null` si inconnues.
  const [workedMinutes, setWorkedMinutes] = useState<number | null>(null);
  const credited = useRef(false);

  useEveningClock();
  // Un vrai obstacle repéré sur la notion programme un écho à J+3 (une question de la leçon qui couvre ce devoir, s'il y en a une).
  useObstacleEcho(mission);
  const phase: MissionPhase = !introDone
    ? 'intro'
    : justDone || !stepsFinished
      ? 'steps'
      : organizeOnly ? endStage : !flashDone
        ? 'flash'
        : endStage;
  const gate = useFatigueGate({ busy: busy || (phase !== 'steps' && phase !== 'intro') });
  const selectionIntent = useRef<{ token: object; fence: MissionSelectionIntentFence } | null>(null);
  const registerSelectionIntentFence = useCallback<RegisterMissionSelectionIntentFence>(fence => {
    const entry = { token: {}, fence }; selectionIntent.current = entry;
    // Registration cleanup is reversible in StrictMode: only the actual source
    // lifecycle retires its owner. An old cleanup must never unregister B.
    return () => { if (selectionIntent.current === entry) selectionIntent.current = null; };
  }, []);
  const acceptLanding = useCallback(() => {
    const entry = selectionIntent.current;
    if (entry?.fence.kind === 'step') entry.fence.invalidate(); else entry?.fence.leave();
    return gate.acceptLanding();
  }, [gate.acceptLanding]);
  const exitSelection = useCallback(() => {
    const entry = selectionIntent.current; entry?.fence.leave();
  }, []);

  // Journal des séances (Espace Parents) : mission démarrée (jamais à la reprise), bouclée, minutes travaillées.
  useMissionJournal({
    subject: mission.subjectBridgeColor,
    started: introDone,
    resumed: resumedAtLoad,
    ended: phase === 'arrival',
  });

  /*
   * Le jeu détective : décidé une fois au départ, avec le bouclier émotionnel (jamais si l'énergie est basse).
   * Jamais pour un Explorateur (6-8 ans), jamais pour la toute première mission d'un profil (aucun soir travaillé,
   * aucun défi flash passé) : il faut d'abord connaître l'app avant de se laisser piéger. Et rare : pas deux séances de suite.
   */
  const [bluff] = useState(() => {
    const state = usePrecepteurStore.getState();
    if (!state.intentionalGlitchActive) return null;
    const isFirstMission =
      useProfileStore.getState().workedDays.length === 0 && !Object.values(state.flashValidationPassedMap).some(Boolean);
    if (!detectiveAllowed({ band, isFirstMission })) return null;
    const candidate = pickBluff(mission);
    if (!candidate) return null;
    // Au retour sur une mission déjà commencée, seul le bluff effectivement présenté peut revenir.
    const pending = state.pendingMissionBluffs[id];
    const plannedStep = mission.steps[bluffStepIndex(mission.steps.length)];
    const dejaMontre = pending?.bluffId === candidate.id && pending.stepNumber === plannedStep?.stepNumber;
    if (!dejaMontre && (resumedAtLoad || hasMissionStepDraft(id))) return null;
    const fatigue = state.eveningFatigueDecision.action;
    const safety = evaluateGlitchInjectionSafety({
      inferredEnergyScore: state.situationalContextCt.inferredEnergyScore,
      isEveningFatigueHigh:
        directives.planB ||
        fatigue === 'TRIGGER_60S_MOVEMENT_BREAK' ||
        fatigue === 'TRIGGER_EVENING_CIRCUIT_BREAKER_FAST_LANDING',
      isSessionQuarantinedOutlier: state.isSessionQuarantinedOutlier,
      isDiscoveringHardConcept: false,
      // Rare : « 1 fois toutes les 2 à 3 séances » (le jour du dernier bluff montré est gardé avec le travail de l'enfant).
      sessionsSinceLastGlitch: dejaMontre
        ? 3
        : sessionsSinceLastBluff(useProfileStore.getState().workedDays, readLastBluffDay()),
    });
    return safety.canInjectControlledGlitch ? candidate : null;
  });

  const handleValidated = useCallback(
    (result: ValidatedStep) => {
      if (!saveAnswer(id, result)) return false;
      rememberFocus(mission, result);
      // Le bilan retrouve l'avis qui a reconnu cette formulation, sans nouvel envoi.
      if (result.codex) rememberResults(mission, { [result.step.stepNumber]: {
        answer: answerText(result.step, result.line), suggestion: { ...result.codex, excerpt: '' } } });
      if (result.disputedErrors !== undefined) {
        const count=result.disputedErrors;
        setSignals(current=>({...current,errors:Math.max(0,current.errors-count)}));
        toRework.current.delete(result.step.stepNumber);
      }
      // Seul le bilan de la feuille choisie par l'enfant suit la progression.
      if (result.paperResult && isPaperLine(result.step.stepNumber, result.line)) {
        const { status, improved } = result.paperResult;
        const step = result.step.stepNumber;
        const weight = status === 'erreur' ? 3 : status === 'incomplet' ? 2 : improved ? 1 : 0;
        if (weight) rememberNeeds(mission,[...restoredNeeds(mission).filter(row=>row.step!==step),{step,weight}]);
        if (improved) setImproved(true);
      }
      if (result.hadErrors && verifiedHere(mission,result.step) && result.step.stepKind==='answer' &&
          !result.parentCorrection && !isPaperLine(result.step.stepNumber, result.line)) {
        const step=result.step.stepNumber;
        toRework.current.add(step);
        rememberNeeds(mission,[...restoredNeeds(mission).filter(row=>row.step!==step),{step,weight:1}]);
      }
      setResumeNote(false);
      // L'enfant vient de lire la correction de sa feuille. Ne pas annoncer une réussite automatique.
      if (!isPaperLine(result.step.stepNumber, result.line)) setJustDone(result);
      return true;
    },
    [id, mission]
  );

  /**
   * La mission est bouclée (étapes + Défi Flash) : le soir compte, UNE fois. Le Défi Flash garde sa réussite avec la
   * progression dès que son tampon apparaît (`onWon`), et c'est là que la soirée est comptée : une page rechargée avant
   * « Je continue » reprend à la sortie (le Flash est déjà passé) sans repasser ici, donc sans perdre le décompte.
   * Le compter à l'arrivée le doublerait à chaque rechargement ou chaque réouverture de la mission.
   */
  const creditMission = useCallback(() => {
    if (credited.current) return;
    credited.current = true;
    const worked = workedMinutesNow();
    useProfileStore.getState().recordWorkedSession({ freedMinutes: 0 });
    // Le journal des parents compte la mission bouclée au même instant, pour la même raison : une seule fois.
    recordMissionEnded(mission.subjectBridgeColor);
    setWorkedMinutes(Math.max(1, worked));
  }, [workedMinutesNow, mission.subjectBridgeColor]);

  const handleFlashPassed = useCallback(() => {
    // Le Défi Flash enregistre lui-même la réussite et la fluidité ; ceci n'est qu'une sécurité si ce n'était pas fait.
    if (!usePrecepteurStore.getState().flashValidationPassedMap[id]) {
      usePrecepteurStore.getState().passFlashValidation15s();
    }
    creditMission();
    setFlashDone(true);
    setEndStage(hasOutput ? 'output' : 'arrival');
  }, [id, creditMission, hasOutput]);

  // Une mission « à organiser » n'a pas de Défi Flash : elle se compte quand ses étapes sont finies, une seule fois, par le
  // même `creditMission`. Une mission déjà finie à l'ouverture (page rechargée) a déjà été comptée : rien à refaire.
  const [finishedAtLoad] = useState(stepsFinished);
  useEffect(() => {
    if (!organizeOnly || !stepsFinished || finishedAtLoad) return;
    creditMission();
  }, [organizeOnly, stepsFinished, finishedAtLoad, creditMission]);

  // En haut de l'écran à chaque nouvelle étape ou nouvel écran.
  const contentKey = `${phase}:${justDone ? 'ok' : 'q'}:${stepIndex}:${phase === 'steps' ? '' : endStage}`;
  useEffect(() => {
    document.getElementById('contenu')?.scrollTo?.({ top: 0 });
    window.scrollTo({ top: 0 });
  }, [contentKey]);

  const routeSteps = useMemo<Array<RouteStep & { action: string }>>(
    () =>
      mission.steps.map((step, index) => {
        const done = Boolean(completed[step.stepNumber]);
        const current = !done && index === activeStepIndex && (phase === 'intro' || phase === 'steps');
        return {
          label: `${step.badgeLabel} ${step.actionVerbDetected}`,
          action: step.actionVerbDetected.trim(),
          status: done ? 'done' : current ? 'current' : 'todo',
        };
      }),
    [mission.steps, completed, activeStepIndex, phase]
  );

  const step = mission.steps[stepIndex];
  const remaining = mission.steps.length - doneCount;
  const bluffForStep =
    bluff &&
    stepIndex === bluffStepIndex(mission.steps.length) &&
    missionErrors < 2 &&
    !directives.planB &&
    !directives.duel &&
    !gate.landing
      ? bluff
      : null;

  const timeline = directives.predictableTimeline ? (
    <MissionTimeline phase={phase}
      stepIndex={justDone ? mission.steps.findIndex((item) => item.stepNumber === justDone.step.stepNumber) : stepIndex}
      steps={routeSteps} hasFlash={!organizeOnly} hasOutput={hasOutput} />
  ) : null;
  const mirror = !gate.landing && (
    <div className="relative z-10">
      <MirrorBanner sanctuary={directives.sanctuary} />
    </div>
  );

  return (
    <FocusShell
      exitHref={returnTo?.href ?? '/'}
      onExitIntent={exitSelection}
      // Une mission bouclée n'est pas « en pause » : on rentre à Ma base.
      exitLabel={returnTo?.label ?? (phase === 'arrival' ? 'Accueil' : 'Pause')}
      title={`${subjectNameOf(mission.subjectBridgeColor, mission.subjectLabel, true)} · ${mission.exerciseReference}`}
      // L'arrivée n'est atteinte qu'à l'écran d'arrivée : avant (dernière étape, Défi Flash, rendu), le pion s'arrête devant.
      route={directives.predictableTimeline && directives.calmPresentation ? undefined : <RouteMap compact steps={routeSteps} atteinte={phase === 'arrival'} />}
      // Pendant la confirmation d’une étape, le Défi Flash (aucune touche active), la recopie et l'arrivée, la télécommande n'a rien à piloter :
      // on la retire pour laisser toute la place à l'activité.
      showRemote={phase === 'intro' || (phase === 'steps' && !justDone)}
      disabledRemoteKeys={
        phase === 'intro'
          ? (bluff ? INTRO_BLUFF_DISABLED_REMOTE_KEYS : INTRO_DISABLED_REMOTE_KEYS)
          : phase === 'flash'
            ? REMOTE_KEYS_ALL
            : undefined
      }
      study={phase === 'steps' && !justDone}
      className={phase === 'steps' && !justDone ? 'lg:max-w-[80rem] lg:pt-2' : justDone ? 'max-sm:pt-1' : undefined}
    >
      {phase !== 'intro' && timeline}
      {/* La consigne et les cibles de l’exercice sont visibles et fixes dès le premier rendu,
          même à la reprise d’une page dont les animations sont suspendues. */}
      <StudyPositions key={id}>
      <HomeworkPhoneProvider missionId={id} finished={phase === 'arrival'}>
      {(phase !== 'steps' || justDone) && <PhoneBadge />}
      {/* Conserver le bilan en mémoire jusqu’au départ de la mission. Les champs et activités
          sont démontés à l’arrivée, le cache des conseils reste propre à ce profil. */}
      <div key={phase === 'output' || phase === 'arrival' ? 'bilan' : contentKey} className={phase === 'intro' ? 'mission-start' : undefined}>
        {(phase === 'steps' && Boolean(justDone)) || phase === 'flash' ? (
          <div className="relative z-10 mb-2 flex justify-end"><ReadingSettingsButton /></div>
        ) : null}
        {phase === 'steps' && !justDone && mirror}

        {phase === 'intro' ? (
          <IntroScreen
            before={<>{timeline}{mirror}</>}
            mission={mission}
            directives={directives}
            announceBluff={Boolean(bluff)}
            onStart={(options) => {
              setListenFirst(options.listenFirst);
              setIntroDone(true);
            }}
          />
        ) : null}

        {phase === 'steps' && justDone ? (
          <StepDone
            validated={justDone}
            correction={correction.review}
            mission={mission}
            onEdited={line => {
              const { step, noted } = justDone;
              const answer = line.replace(/^\d+\)\s*/u, '');
              rememberFocus(mission, { ...justDone, line });
              setJustDone({
                ...justDone, line, previousAnswer: answerText(step, justDone.line),
                noted: noted && notedAnswer(step, noted.instruction ?? step.planAHighEnergy.instructionLine,
                  answer, mission.sourceOrigin === 'PARENT_CLAUDE_REVIEWED'),
              });
            }}
            memory={missionItem(mission, justDone.step)}
            preserveData={mission.aidsSource === 'agent'}
            isLast={stepsFinished}
            organizationOnly={organizeOnly}
            landing={gate.landing}
            sanctuary={directives.sanctuary}
            literalPhrasing={directives.literalPhrasing}
            onNext={() => { rememberFocus(mission); setJustDone(null); }}
          />
        ) : null}

        {phase === 'steps' && !justDone ? (
          <StepView
            key={step.stepNumber}
            mission={mission}
            step={step}
            completed={completed}
            directives={directives}
            landing={gate.landing}
            bluff={bluffForStep}
            autoRead={doneCount === 0 && listenFirst !== undefined
              ? listenFirst && 'requested'
              : resumeNote ? false : undefined}
            resumeNote={
              resumeNote
                ? byAge({
                    explorateur: `On reprend à l’étape ${step.stepNumber} !`,
                    aventurier: `On reprend à l’étape ${step.stepNumber}.`,
                    pilote: `On reprend à l’étape ${step.stepNumber}.`,
                  })
                : null
            }
            onSignal={(kind) =>
              setSignals((current) => ({
                ...current,
                errors: current.errors + (kind === 'error' ? 1 : 0),
                helps: current.helps + (kind === 'help' ? 1 : 0),
                breakers: current.breakers + (kind === 'breaker' ? 1 : 0),
              }))
            }
            onValidated={handleValidated}
            onBusyChange={setBusy}
            registerSelectionIntentFence={registerSelectionIntentFence}
          />
        ) : null}

        {phase === 'flash' ? (
          <FinalChallenge results={correction.results} improvedSteps={toRework.current} mission={mission} hasOutput={hasOutput} onWon={creditMission} onPassed={handleFlashPassed} wasExerciseFluid={wasExerciseFluid}
            registerSelectionIntentFence={registerSelectionIntentFence} />
        ) : null}
        {hasOutput && (phase === 'output' || phase === 'arrival') ? (
          <PracticeReview initial={correction.results} active={phase === 'output'} mission={mission} workedMinutes={workedMinutes} onDone={success => {
            if (success) setImproved(true);
            setEndStage('arrival');
          }} />
        ) : null}
        {phase === 'arrival' ? (
          <Arrival onDraw={reopenReview} onReview={hasOutput && !gate.landing ? reopenReview : undefined}
            reopened={reopened} returnTo={returnTo} mission={mission} improved={improved} landing={gate.landing} />
        ) : null}
      </div>
      </HomeworkPhoneProvider>
      </StudyPositions>

      <MovementBreakSheet open={gate.breakOpen && Boolean(gate.proposal)} proposal={gate.proposal} onClose={gate.closeBreak} />
      <FastLandingSheet open={gate.landingOpen} remainingSteps={remaining} onAccept={acceptLanding} />
    </FocusShell>
  );
}

// Figer la question dès son ouverture, même si une relecture arrive plus tard.
function FinalChallenge({results,improvedSteps,mission,...props}:React.ComponentProps<typeof FlashChallenge> & {
  results:PracticeResults; improvedSteps:ReadonlySet<number>
}) {
  const [{presented,needs}] = useState(() => {
    const s = usePrecepteurStore.getState();
    if (s.isSessionQuarantinedOutlier || s.isAutonomyFrozenByParent) return {presented:mission,needs:[]};
    const current = practiceNeeds(mission,s.completedStepsMap[mission.missionId] ?? {},results,
      s.answerReviews[mission.missionId],improvedSteps);
    const needs = [...current,...restoredNeeds(mission).filter(r=>!current.some(c=>c.step===r.step))];
    return {presented:challengeForNeeds(mission,needs),needs};
  });
  useEffect(()=>rememberNeeds(mission,needs),[mission,needs]);
  return <FlashChallenge mission={presented} {...props} onWon={()=>{
    scheduleFollowUps(mission,presented,needs);
    props.onWon?.();
  }}/>;
}
