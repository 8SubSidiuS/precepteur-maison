'use client';

import { answerLanguage } from '@/shared/agent/answer-language';
import { isScaleReading } from '@/engines/lesson-visual/activities/scale-reading';
import { FamilyHelp } from '@/ui/rappels/Help';

/**
 * Une étape, une seule à la fois : consigne et réponse (amorce immédiate ou à la demande, étiquettes, voix),
 * l'aide qui ne donne jamais la réponse, et la validation douce (« Pas encore » + un indice, jamais de rouge).
 *
 * Devoir saisi (`mission_custom_*`) sans corrigé parent validé : le Précepteur n'a pas la solution.
 * Il ne dit ni « c'est juste » ni « pas encore » :
 * la réponse est gardée telle que l'enfant l'a écrite (« C'est noté »), les étiquettes sont des données de l'énoncé
 * à insérer, et une vérification rapide est proposée à l'étape suivante.
 */

import { PhoneBadge } from '@/ui/paper/HomeworkPhone';
import { PaperExercise } from '@/ui/PaperExercise';
import { requestsHint } from '@/shared/agent/document-check';
import { canReview, isFreeAnswer } from '@/shared/homeworkAnswer';
import { CoachPanel } from '@/ui/codex/CodexAdvice';
import { useCodexHelp } from '@/ui/codex/useCodexHelp';
import type { Suggestion } from '@/shared/correction';
import { selectActiveProfile, useFamilyStore } from '@/stores/useFamilyStore';
import { isSyncChildKey } from '@/stores/syncRecipients';
import { stepContext } from '@/shared/practice-context';
import { paperLine, paperTask } from '@/shared/paper';
import { safeShort } from '@/shared/agent/geometry-data';
import { verifiedHere } from '@/shared/homeworkAnswer';
import { inconsistentKey, reviewedStep } from './review';
import { contentFingerprint } from '@/stores/backupFormat';
import { visualExercise } from './visualResults';
import { PaperPractice, VisualStepEnd } from './VisualReview';
import { StepHelp, unitHint } from './StepHelp';
import { compassWorkKey } from '@/ui/lecons/compassWork';
import { LessonVisualExercise } from '@/ui/lecons/LessonVisualExercise';
import { deliveredMaterial } from '@/shared/agent/homework-material';
import { StepMaterial } from './StepMaterial';
import { StepTools } from './StepTools';
import { StudyDocument } from '@/ui/lecons/StudyDocument';
import ObservatoryExercise from '@/ui/cosmos/LazyObservatoryExercise';
import { normalizeObservatoryReading } from '@/engines/cosmos/exerciseRecipe';
import { FileText } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { MonoconsigneStep, SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { isAgentWrittenAnswer } from '@/shared/agent/notation';
import { buildIntentionalBinaryChoiceSentence } from '@/engines/critical-ai/critical-sensors-5d';
import { findAnalogicalEpisodicBridge } from '@/engines/data-intelligence/knowledge-graph';
import { ambiguousQuantity, sameMeasure, statedNumber, wrongOperation } from '@/engines/numbers/verified-quantity';
import { evaluateParentAnswer, hasReviewedParentAnswerKey } from '@/engines/parent-preparation/answer-key';
import { cleanOwnAnswer, evaluateMonoconsigneStepAttempt, matchesVerifiedMissionAnswer } from '@/engines/scaffolding-6e/monoconsigne-slicer';
import {
  evaluatePrerequisiteErrorForDetour,
  type PrerequisiteAttemptDiagnosis,
} from '@/engines/scaffolding-6e/invisible-detour-90s';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useParentLabel, useProfileStore } from '@/stores/useProfileStore';
import { parentNoteHint } from '@/ui/moi/exploits';
import { useAgeUi } from '@/ui/age';
import { useMissionHelp } from './useMissionHelp';
import { useStudyPin } from '@/ui/shell/useStudyPin';
import { cn } from '@/ui/cn';
import { useMotionTokens, useUiSound } from '@/ui/hooks';
import { useStepJournal } from '@/ui/journal/recording';
import { Button, Card, type CompanionMood, type StartReading } from '@/ui/kit';
import { emitMascot } from '@/ui/mascotte/contract';
import { useUnivers } from '@/ui/univers';
import { OpenResponseField, type OpenResponseEditor } from './OpenResponseField';
import { TOOL_DRAFT_MAX_CHARS } from '@/ui/outils/useToolDraft';
import { DraftStatus } from './DraftStatus';
import { AnswerField } from './AnswerField';
import { AnswerTools } from './AnswerTools';
import { Bricks } from './Bricks';
import { EtudeMission, hasEtudeMission } from './EtudeMission';
import { Consigne } from './Consigne';
import { StepSchema } from './Schema';
import { ReadingSettingsButton } from '@/ui/reading/ReadingSettingsButton';
import type { Bluff } from './bluff';
import { DetourCard } from './DetourCard';
import type { StepDirectives } from './directives';
import { Findings } from './Findings';
import { oppositeExample, buildHintLadder, detourTopic, specificBridgeConceptKey } from './hints';
import { cueRelance, emitAfterRender } from './mascotCues';
import { answerIsOwn } from './own';
import { notedAnswer } from './selfcheck';
import { StepActions } from './StepActions';
import { StepFeedback } from './StepFeedback';
import { StatementViewer } from './StatementViewer';
import {
  displayedMissionInstruction,
  answerVariants,
  buildNotebookLine,
  buildOwnNotebookLine,
  dataBricksOf,
  hasChoiceHole,
  ownPosedSentence,
  personalize,
  stableShuffle,
  tokenLabel,
} from './text';
import type { ValidatedStep } from './types';
import { useAnswerInput } from './useAnswerInput';
import { compterMots, compterMotsModifies } from './observations';
import { clearDraft, readDraft, stepDraftKey, writeDraft } from './stepDraft';
import { useBluff } from './useBluff';
import { useStepShortcuts } from './useStepShortcuts';
import { SelectedMissionText } from './SelectedMissionText';
import { useSelectedMissionText } from './useSelectedMissionText';
import { useSelectedMissionCorrection } from './useSelectedMissionCorrection';
import { SelectedMissionCorrection } from './SelectedMissionCorrection';
import type { RegisterMissionSelectionIntentFence } from './selectionIntent';

/** Un « oui » ou un « non » trop rapide (< 2 s) n'est pas une réponse : pause douce de 1,5 s. */
const REFLEX_MS = 2000;
const PAUSE_MS = 1500;
/** La même réponse redonnée dans ce délai (double appui, double clic) n'est qu'une tentative : un seul « Pas encore ». */
const DOUBLE_PRESS_MS = 800;
/**
 * Inactivité (champ vide) avant de PROPOSER de l'aide. Long, pour respecter la lecture de la consigne, et compté
 * seulement après un premier geste de l'enfant. Rien ne s'ouvre et rien ne bouge : un petit lien apparaît.
 */
export const IDLE_OFFER_MS = 20_000;
const REFLECTION_HINT = 'Qu’est-ce que tu cherches ? Redis la question avec tes mots.';
const HOLE = /\[\s*_+\s*\]|\[[^\]/]+\/[^\]?]+\?\]/u;

// Sur téléphone, une seule étiquette isolée au-dessus de l’indice peut passer
// pour une réponse suggérée. Si l’ensemble ne tient pas, cadrer le début de
// l’indice. Le lien juste après permet de retrouver la saisie.
function hintAlignment(hint: Element, field?: HTMLElement | null): ScrollLogicalPosition {
  const area = hint.closest('main');
  const height = Math.min(area?.clientHeight || window.innerHeight, window.visualViewport?.height ?? window.innerHeight);
  const box = hint.getBoundingClientRect();
  if (box.height + 40 > height) return 'start';
  const answer = hint.closest('.mission-answer');
  const back = answer?.querySelector<HTMLElement>('.hint-return');
  // En mode étiquettes, les commandes de lecture qui se montent sous le
  // texte peuvent encore agrandir la carte. Ancrer l’indice dès le début.
  if (back?.offsetHeight && answer?.querySelector('[data-answer-space]')) return 'start';
  if (field && back?.offsetHeight && box.bottom - field.getBoundingClientRect().top + 40 > height) return 'start';
  return 'nearest';
}

interface StepViewProps {
  mission: SlicedHomeworkMission;
  step: MonoconsigneStep;
  completed: Record<number, string>;
  directives: StepDirectives;
  /** Atterrissage rapide : assistance maximale (étiquettes en duel, indice visible, pas de clavier). */
  landing: boolean;
  /** Bluff prévu pour cette étape (déjà filtré par la sécurité émotionnelle), sinon `null`. */
  bluff: Bluff | null;
  autoRead?: StartReading;
  resumeNote: string | null;
  /** Signaux de difficulté de l'exercice (erreur, aide demandée par l'enfant, disjoncteur déclenché). */
  onSignal: (kind: 'error' | 'help' | 'breaker') => void;
  onValidated: (result: ValidatedStep) => void | boolean;
  /** L'enfant est en pleine saisie : on ne l'interrompt pas (pause mouvement, atterrissage). */
  onBusyChange: (busy: boolean) => void;
  registerSelectionIntentFence?: RegisterMissionSelectionIntentFence;
}

export function StepView({
  mission,
  step,
  completed,
  directives,
  landing,
  bluff,
  autoRead = !directives.zen && !directives.sanctuary,
  resumeNote,
  onSignal,
  onValidated,
  onBusyChange,
  registerSelectionIntentFence,
}: StepViewProps) {
  // Chaque étape a sa propre clé. Conserver ses cibles tant que l’enfant la manipule,
  // même si la détection automatique du pointeur change pendant un tracé.
  const [hitboxPx] = useState(directives.hitboxPx);
  const [initialShortcuts] = useState(directives.showShortcuts);
  // Les chiffres occupent de la place dans les étiquettes. Les commandes de l’enfant
  // (voix, duel) peuvent toujours les faire apparaître en cours d’étape.
  const showShortcuts = initialShortcuts || directives.voiceFirst || directives.voiceBricksOnly || directives.duel;

  // Seul le premier affichage de cette étape peut parler. Un raccourci qui
  // reformule la consigne ou change de mode ne redemande pas la lecture.
  const [startReading, setStartReading] = useState(autoRead);
  useEffect(() => { setStartReading(false); }, []);

  const univers = useUnivers();
  const age = useAgeUi();
  const play = useUiSound();
  // Journal des séances (Espace Parents) : observe l'étape sans rien changer à l'écran de l'enfant.
  const journal = useStepJournal(mission.subjectBridgeColor);
  const childName = useProfileStore((s) => s.childName);
  const parentLabel = useParentLabel();
  const autoDigits = usePrecepteurStore((s) => s.autoDigitsWithoutShift);
  const incrementAutoConvertedDigits = usePrecepteurStore((s) => s.incrementAutoConvertedDigits);
  const knowledgeGraphNodes = usePrecepteurStore((s) => s.knowledgeGraphNodes);
  const needsChoiceHole = usePrecepteurStore(
    (s) => s.criticalSensorsReport.sensors.CER.triggeredCounterMeasure === 'INTENTIONAL_BINARY_CHOICE_HOLE'
  );
  const recordSensors = usePrecepteurStore((s) => s.recordCriticalSensorObservation);
  const selectedSource = useRef<ReturnType<typeof useSelectedMissionText>['owner'] | null>(null);

  const planB = directives.planB || landing;
  const short = safeShort(step.planAHighEnergy.instructionLine,step.planBBivouac.instructionLine);
  const plan = planB && short===step.planBBivouac.instructionLine ? step.planBBivouac : step.planAHighEnergy;
  // Devoir saisi : pas de solution connue, donc pas de verdict (voir l'en-tête du fichier).
  // Un devoir préparé avec un parent n'a pas de solution générée : seul son corrigé relu (`parentRule`) peut donner un verdict.
  const own = answerIsOwn(mission, step);
  const parentRule = hasReviewedParentAnswerKey(mission) && step.parentAnswerRule?.kind !== 'self-check'
    ? step.parentAnswerRule
    : undefined;
  const agentAids = mission.aidsSource === 'agent';
  const profile = useFamilyStore(selectActiveProfile);
  const reviewable = profile && !profile.demo && isSyncChildKey(profile.syncChildKey) && canReview(mission, step);
  const free = isFreeAnswer(mission, step);
  const coach = useCodexHelp(reviewable && step.stepKind !== 'check' ? { missionId: mission.missionId, step: step.stepNumber } : undefined);
  // Si une forme relue contient « étapes », é est une lettre attendue, même après un nombre.
  const literalAccentWord = agentAids && [plan.expectedUserCompletion, ...plan.acceptableSynonyms]
    .some(form => /(?:^|\s)[éèàç]/iu.test(form.normalize('NFC')));
  const numeric = agentAids
    ? !own && !literalAccentWord && !isAgentWrittenAnswer(plan.expectedUserCompletion) && /\p{N}/u.test(plan.expectedUserCompletion)
    : mission.subjectBridgeColor === 'ROUGE_MATHS' || (!own && /\d/u.test(plan.expectedUserCompletion));
  const keyboardHidden = directives.voiceBricksOnly || landing;
  // Les étiquettes d’une réponse libre ne sont que des morceaux de phrase.
  // Même avec l’aide de fin de séance, on doit pouvoir terminer son texte sans micro.
  const canRevealKeyboard = keyboardHidden ? agentAids || (own && landing) : directives.voiceFirst;

  const openedAt = useRef(0);
  const instructionAt = useRef(0);
  const proposal = useRef<{ text: string; rawIdea: string; injectedAt: number } | null>(null);
  const visualAction = useRef<HTMLButtonElement>(null);
  const attemptRef = useRef<(raw?: string) => void>(() => undefined);
  const lastWrong = useRef<{ answer: string; at: number } | null>(null);
  // Une réponse répétée ne consomme pas un nouvel indice, même après un double clic lent.
  const parentAttempts = useRef(new Set<string>());
  const [keyboardRevealed, setKeyboardRevealed] = useState(false);
  const [shelfOpen, setShelfOpen] = useState(keyboardHidden);
  const [listening, setListening] = useState(false);
  const [dispute,setDispute] = useState(false);
  const reviewAction=useRef<HTMLButtonElement>(null);
  const [statementOpen, setStatementOpen] = useState(false);
  const closeStatement = useCallback(() => { selectedSource.current?.invalidate(); setStatementOpen(false); }, []);
  const hintKey = stepDraftKey(mission.missionId, step.stepNumber) + '/indices';
  const [shown, setShown] = useState(() => agentAids ? Math.min(Math.max(0, Math.floor(Number(readDraft(hintKey)) || 0)), step.hintLadder?.length ?? 0) : 0);
  // Les aides d'accès (voix, lecture, cibles) restent indépendantes du cran pédagogique.
  // Une amorce demandée reste disponible pour cette étape, même si un parent ajuste ensuite le cran.
  const [starterRequested, setStarterRequested] = useState(false);
  const [reflectionRequested, setReflectionRequested] = useState(false);
  const cran = directives.pedagogicalCran ?? null;
  const starterVisible = starterRequested || landing || directives.duel || cran === null || cran === 'E4';
  const hasReviewedStarter = mission.sourceOrigin === 'PARENT_CLAUDE_REVIEWED';
  // Un devoir saisi n'a pas d'amorce ; un devoir importé (agent) ou préparé avec un parent garde celle qui a été relue.
  const starterAllowed = !own || hasReviewedStarter || agentAids;
  const visibleStarter = starterAllowed && starterVisible ? plan.preFilledStarter : '';
  const canRequestStarter = starterAllowed && !starterVisible && plan.preFilledStarter.trim().length > 0;
  const aidKey = hintKey + '-' + contentFingerprint([mission.rawStatementText, JSON.stringify(step), String(mission.parentPreparation?.revision ?? '')]);
  const [errors, setErrors] = useState(() => !agentAids ? 0 : readDraft(aidKey) === 'review' ? 2 : readDraft(aidKey)==='retry' ? 1 : 0);
  const [diagnosis, setDiagnosis] = useState<PrerequisiteAttemptDiagnosis | null>(null);
  const [paused, setPaused] = useState(false);
  // Le retour reste affiché tant que la réponse n'a pas changé.
  const [feedback, setFeedback] = useState<{
    kind: 'wrong' | 'empty' | 'hole' | 'parent-retry' | 'parent-unrecognized'; value: string; message?: string;
  } | null>(null);
  const [cordee, setCordee] = useState(false);
  // Aide d'inactivité : une simple proposition (petit lien), jamais une feuille qui s'ouvre ni un bandeau qui pousse la page.
  const [offerHelp, setOfferHelp] = useState(false);
  // Chaque geste de l'enfant (clic, touche) relance le décompte ; tant qu'elle n'a rien touché, il ne démarre pas.
  const [gestures, setGestures] = useState(0);
  const feedbackRef = useRef<HTMLDivElement>(null);
  const requestedHint = useRef(false);
  const motionTokens = useMotionTokens();
  // Le titre de l'étape (la consigne) reçoit le focus à l'arrivée de chaque nouvelle étape et est annoncé : le bouton « Étape suivante »
  // vient de disparaître, le focus ne tombe pas sur la page. Les raccourcis (1 à 5, Entrée) continuent d'agir depuis ce titre.
  const titleRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    openedAt.current = Date.now();
    titleRef.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    const bump = () => setGestures((count) => count + 1);
    window.addEventListener('pointerdown', bump);
    window.addEventListener('keydown', bump);
    return () => {
      window.removeEventListener('pointerdown', bump);
      window.removeEventListener('keydown', bump);
    };
  }, []);

  const checkedStep = useMemo(() => reviewedStep(mission,step), [mission,step]);
  const variants = useMemo(() => answerVariants([step.planAHighEnergy, step.planBBivouac]), [step]);
  const isValid = useCallback(
    (candidate: string) => {
      const reading = mission.observatory && step.stepKind === 'answer' && verifiedHere(mission,step)
        ? normalizeObservatoryReading(mission.observatory.scene, candidate) : candidate;
      if (agentAids && !own) return matchesVerifiedMissionAnswer(checkedStep, mission.subjectBridgeColor, reading, plan);
      return evaluateMonoconsigneStepAttempt({ step, activePlan: plan, candidateRaw: reading, isCustomMission: own, preserveOwnAnswerText: agentAids }).isValid;
    },
    [step, checkedStep, plan, own, agentAids, mission.observatory, mission.answerMode, mission.subjectBridgeColor]
  );

  const bluffTrack = useBluff({
    bluff,
    enabled: !directives.sanctuary,
    missionId: mission.missionId,
    stepNumber: step.stepNumber,
  });

  /* ---------- Indices : le bouton d'aide et les erreurs révèlent les mêmes, un par un ---------- */
  const baseHints = useMemo(() => {
    // Un corrigé local n'autorise aucune réécriture ou invention d'aide après une erreur.
    if (parentRule) return [...(step.parentReviewedHints ?? [])];
    // Seulement les souvenirs de cet enfant : sans victoire enregistrée, pas d'indice « souvenir ».
    // Un devoir saisi ne rappelle un souvenir que si son énoncé nomme un vrai concept (fractions, relatifs…).
    const key = specificBridgeConceptKey(mission);
    const bridge = key ? findAnalogicalEpisodicBridge(key, knowledgeGraphNodes) : null;
    // Un souvenir noté par le parent n'est pas les mots de l'enfant : l'indice dit « noté par », jamais « tu avais dit ».
    const memory = bridge
      ? bridge.matchedEpisodeNode.properties.addedBy === 'parent'
        ? parentNoteHint(bridge.matchedEpisodeNode, parentLabel, childName)
        : personalize(bridge.warmAnalogicalPromptForChildFr, childName)
      : '';
    return buildHintLadder({ mission, step, memory });
  }, [mission, step, own, knowledgeGraphNodes, childName, parentLabel, parentRule]);
  // E1 commence par une question de recul. Une aide déjà lue reste dans la liste si le cran change.
  const hints = useMemo(() => !parentRule && (reflectionRequested || (cran === 'E1' && shown === 0))
    ? [REFLECTION_HINT, ...baseHints]
    : baseHints, [baseHints, reflectionRequested, cran, shown, parentRule]);
  // La mascotte se penche vers la consigne quand un indice s'ouvre (`indice`). Une erreur ouvre aussi un indice, mais
  // c'est alors `essai` qui est émis : un seul signal par événement (`announce = false`).
  const revealHint = useCallback(
    (announce = true) => {
      // E3 associe l'amorce au premier indice. E1/E2 gardent sa demande distincte.
      if (cran === 'E3') setStarterRequested(true);
      if (!parentRule && cran === 'E1' && shown === 0) setReflectionRequested(true);
      if (shown >= hints.length) return;
      setShown((n) => Math.min(n + 1, hints.length));
      if (announce) emitMascot('indice');
    },
    [shown, hints.length, cran, parentRule]
  );
  /* ---------- Étiquettes ---------- */
  const bricks = useMemo(() => {
    const limit = (directives.duel || landing) && !agentAids ? 2 : age.maxChoices;
    // Devoir saisi : des données de l'énoncé, dans l'ordre où l'énoncé les donne, à insérer dans la réponse.
    if (own && !agentAids) return dataBricksOf(plan.magneticBricks, mission.rawStatementText).slice(0, limit);
    const unique = [...new Set(plan.magneticBricks)];
    let list = unique;
    if (unique.length > limit) {
      const correct = unique.find(isValid);
      list = [...(correct ? [correct] : []), ...unique.filter((brick) => brick !== correct)].slice(0, limit);
    }
    return stableShuffle(list, `${mission.missionId}:${step.stepNumber}:${planB ? 'b' : 'a'}`);
  }, [
    plan.magneticBricks,
    directives.duel,
    landing,
    age.maxChoices,
    isValid,
    own,
    agentAids,
    mission.missionId,
    mission.rawStatementText,
    step.stepNumber,
    planB,
  ]);

  const pair = (directives.duel || landing) && !agentAids && !own && bricks.length === 2;
  const needsFirstHint = directives.duel && !bricks.length && !visibleStarter;
  useEffect(() => {
    // Les choix ou l'amorce suffisent pour démarrer. Sans point de départ,
    // conserver l'indice, ainsi que l'aide renforcée en fin de séance.
    const open = landing || ((needsFirstHint || directives.metaphor) && !directives.sanctuary);
    if (open) {
      if (cran === 'E1' && shown === 0) setReflectionRequested(true);
      setShown((n) => Math.max(n, 1));
    }
  }, [landing, needsFirstHint, directives.metaphor, directives.sanctuary, cran, shown]);

  /* ---------- Saisie ---------- */
  const fieldHidden = canRevealKeyboard ? !keyboardRevealed : keyboardHidden;
  const extraKeywords = useMemo(
    () => mission.highlightedDataTokens.map(tokenLabel).filter((token) => /^[\p{L}-]{4,}$/u.test(token)),
    [mission.highlightedDataTokens]
  );
  const statementText = `${mission.rawStatementText} ${plan.instructionLine}`;
  // Une réponse commencée avant « Pause » (ou une fermeture de l'application) est retrouvée là où elle s'est arrêtée.
  const graph=mission.homeworkMode!=='organize_only' ? visualExercise(step):undefined;
  const draftKey = stepDraftKey(mission.missionId, step.stepNumber);
  const firstDraftKey = draftKey + '/premier-jet';
  const openField = useRef<OpenResponseEditor>(null);
  const [firstDraft, setFirstDraft] = useState(() => step.reviewCriteria ? readDraft(firstDraftKey) : '');
  const [restored] = useState(() => readDraft(draftKey));
  const [expanded, setExpanded] = useState(() => restored.includes('\n') || restored.length > 120 ||
    /(?:^|\s)(?:raconte|rédige|raconter|rédiger|décris|décrire|rédaction|paragraphe|lignes)(?:\s|[.,?!]|$)/iu.test(step.planAHighEnergy.instructionLine));
  const canWrite = own && !parentRule && !step.reviewCriteria && step.stepKind !== 'check';
  const writing = expanded && canWrite;
  // Une fois l'étape validée, une dernière mise à jour du champ ne doit pas recréer le brouillon qui vient d'être effacé.
  const validated = useRef(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const input = useAnswerInput({
    initialValue: restored,
    numeric,
    autoDigitsWithoutShift: autoDigits,
    preserveMathSymbols: agentAids,
    statementText,
    extraKeywords,
    maxSuggestions: age.maxChoices,
    idleDelayMs: directives.sanctuary || fieldHidden || cordee || gestures === 0 ? null : IDLE_OFFER_MS,
    idleResetKey: gestures,
    onSubmit: () => attemptRef.current(),
    onDigitConverted: incrementAutoConvertedDigits,
    onCircuitBreak: () => {
      if (directives.sanctuary || landing) return;
      if (!cordee) {
        onSignal('breaker');
        // Le petit lien d'aide apparaît : la mascotte jette un coup d'œil vers l'exercice (au plus une fois par minute).
        if (!shelfOpen) cueRelance();
      }
      // On propose, on n'impose pas : les étiquettes sont mises en avant (sans bouger) et un petit lien offre la voix.
      setCordee(true);
      setOfferHelp(true);
    },
  });
  const { value, setValue } = input;
  const tooLarge = JSON.stringify(value).length > TOOL_DRAFT_MAX_CHARS;
  const displayedInstruction = displayedMissionInstruction(plan.instructionLine, agentAids);
  useLayoutEffect(() => {
    instructionAt.current = performance.now();
  }, [displayedInstruction]);
  const selectedText = useSelectedMissionText({ mission, step, input: input.source, instruction: displayedInstruction, planB, landing,
    blocked: paused || statementOpen || listening || diagnosis !== null, isValidated: () => validated.current });
  const selectedCorrection = useSelectedMissionCorrection({ support: selectedText.owner, input: input.source });
  useLayoutEffect(() => {
    const token = selectedText.owner; selectedSource.current = token;
    const unregister = registerSelectionIntentFence?.(Object.freeze({ kind: 'step', invalidate: token.invalidate, leave: token.leave }));
    return () => {
      unregister?.();
      if (selectedSource.current === token) selectedSource.current = null;
    };
  }, [selectedText.owner, registerSelectionIntentFence]);
  useEffect(() => {
    // Un brouillon retrouvé n'est pas une frappe : le temps avant la 1re action de l'étape ne s'en trouve pas faussé.
    if (value !== restored) journal.value(value);
  }, [journal, value, restored]);
  // Le brouillon suit la frappe : rien ne se perd si l'enfant fait « Pause » ou si l'application se ferme.
  useEffect(() => {
    if (!validated.current && agentAids && shown > 0) writeDraft(hintKey, String(shown));
  }, [agentAids, shown, hintKey]);
  useEffect(() => {
    if (!validated.current && !tooLarge) writeDraft(draftKey, value);
  }, [draftKey, tooLarge, value]);
  // Identité stable : la cale à idées appelle ce rappel à sa fermeture.
  const handleListeningChange = useCallback(
    (on: boolean) => {
      selectedSource.current?.invalidate();
      setListening(on);
      if (on) journal.listening();
    },
    [journal]
  );

  const [paperOpen, setPaperOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const busy = paperOpen || toolsOpen || value.trim().length > 0 || listening;
  useEffect(() => {
    onBusyChange(busy);
  }, [busy, onBusyChange]);
  useEffect(() => () => onBusyChange(false), [onBusyChange]);

  /* ---------- Validation ---------- */
  // Pendant la pause du départ trop rapide, le champ, les étiquettes et les boutons sont inactifs : celui qui avait le focus le perd
  // (le navigateur le rend à la page). La pause finie, le focus revient là où il était, sinon dans le champ, sinon sur le titre.
  const focusBeforePause = useRef<HTMLElement | null>(null);
  const startPause = () => {
    const active = document.activeElement;
    focusBeforePause.current = active instanceof HTMLElement && active !== document.body ? active : null;
    const selection = selectedSource.current; selection?.invalidate();
    setPaused(true);
    window.setTimeout(() => { selection?.invalidate(); setPaused(false); }, PAUSE_MS);
  };
  const wasPaused = useRef(false);
  useEffect(() => {
    if (paused) {
      wasPaused.current = true;
      return;
    }
    if (!wasPaused.current) return;
    wasPaused.current = false;
    const active = document.activeElement;
    const lost = !active || active === document.body || (active instanceof HTMLElement && active.matches(':disabled'));
    if (!lost) return;
    const before = focusBeforePause.current;
    focusBeforePause.current = null;
    const target = before?.isConnected && !before.matches(':disabled') ? before : (input.inputRef.current ?? titleRef.current);
    target?.focus({ preventScroll: true });
  }, [paused, input.inputRef]);

  const finish = (candidate: string, parentCorrection?: ValidatedStep['parentCorrection'], observedAnswer = candidate, paper?: ValidatedStep['paperResult'], codex?: Suggestion) => {
    if (validated.current) return;
    selectedSource.current?.leave();
    const idea = proposal.current;
    const displayed = idea?.text ? idea : null;
    const observation = {
      wordsModifiedByChild: displayed ? compterMotsModifies(displayed.text, observedAnswer) : 0,
      wordsProposedByCopilot: displayed ? compterMots(displayed.text) : 0,
      preAcceptanceInspectionDurationMs: performance.now() - (displayed?.injectedAt ?? instructionAt.current),
      displayedAiWordCount: compterMots(displayed?.text ?? displayedInstruction),
    };
    const rawIdea = idea?.rawIdea.trim();
    const correctionTrace = parentCorrection === 'matched'
      ? 'La réponse correspond au corrigé relu par un parent.'
      : parentCorrection === 'adult-review'
        ? 'Réponse gardée pour une vérification avec un adulte ; aucune validation de justesse.'
        : '';
    // Le cahier garde la réponse validée. La relecture vient après la sauvegarde.
    const answer = own && !agentAids && !writing ? cleanOwnAnswer(candidate) : candidate;
    validated.current = true;
    const pendingBluff = usePrecepteurStore.getState().pendingMissionBluffs[mission.missionId];
    const notebookLine = own || agentAids || parentCorrection === 'adult-review' ? buildOwnNotebookLine(step.stepNumber, answer, agentAids) : buildNotebookLine(step, plan, candidate);
    // Ces essais peuvent partir dans le PDF du professeur : seulement ce que l'enfant a écrit, jamais l'essai d'exemple du devoir.
    const childTrace = [
      dispute && parentCorrection === 'adult-review' && (planB ? 'Doute signalé · consigne courte' : 'Doute signalé · consigne complète'),
      firstDraft && `Premier jet : « ${firstDraft} »`,
      rawIdea && `Première idée : « ${rawIdea} »`,
      `Réponse de l’élève : « ${answer} »`,
      correctionTrace,
    ].filter(Boolean).join('\n');
    const saved = onValidated({
      step,
      line: paper || step.reviewCriteria || writing ? `${step.stepNumber}) ${answer}` : notebookLine,
      draft: childTrace,
      // Une bonne réponse que le corrigé ne reconnaissait pas n'est pas une erreur de l'enfant.
      hadErrors: errors > (codex ? 1 : 0) && !dispute,
      ...(dispute ? {disputedErrors: errors} : codex && errors > 0 && {disputedErrors: 1}),
      ...(codex && {codex}),
      paperResult: paper,
      bluff: bluffTrack.view && bluff && pendingBluff?.stepNumber === step.stepNumber && pendingBluff.bluffId === bluff.id
        ? { bluff, caught: pendingBluff.caught }
        : null,
      parentCorrection,
      noted: (own || parentCorrection === 'adult-review') && parentCorrection !== 'matched'
        ? notedAnswer(step, displayedInstruction, answer, mission.sourceOrigin === 'PARENT_CLAUDE_REVIEWED')
        : null,
    });
    if (saved === false) {
      validated.current = false;
      setSaveFailed(true);
      return;
    }
    clearDraft(draftKey);
    if (agentAids) { clearDraft(hintKey); clearDraft(aidKey); }
    if (step.reviewCriteria) clearDraft(firstDraftKey);
    recordSensors(observation);
    journal.finish({ hints: shown, planB });
    // Étape validée : hochement. L'écran « C'est juste ! » remplace celui-ci, donc on attend son rendu pour que sa
    // mascotte (celle qui réagit) soit déjà là.
    if (!paper && parentCorrection !== 'adult-review') emitAfterRender('reussite');
  };

  const registerError = (candidate: string) => {
    const nextErrors = errors + 1;
    setErrors(nextErrors);
    if (agentAids && verifiedHere(mission,step) && nextErrors===1) writeDraft(aidKey,'retry');
    setFeedback({ kind: 'wrong', value: candidate });
    // Le retour s'affiche sous le champ ; le focus est utile pour corriger tout de suite.
    refocusField();
    revealHint(false);
    emitMascot('essai');
    journal.error();
    onSignal('error');
    const topic = detourTopic(mission, step);
    if (topic && !directives.sanctuary && !landing) {
      const verdict = evaluatePrerequisiteErrorForDetour({ topicId: topic, consecutiveErrorsCount: nextErrors });
      selectedSource.current?.invalidate();
      setDiagnosis(verdict.shouldOpenInvisibleDetour90s ? verdict : null);
    }
  };

  /**
   * Après un retour, le focus est utile : si l'enfant vient de cliquer sur un bouton (« Valider »), il revient dans
   * le champ pour corriger tout de suite. Au clavier pur (touches 1/2/3 puis Entrée), on ne le lui prend pas :
   * les touches 1/2/3 doivent continuer à poser les étiquettes.
   */
  const refocusField = () => {
    if (document.activeElement?.tagName === 'BUTTON') (openField.current ?? input.inputRef.current)?.focus({ preventScroll: true });
  };

  /** Un rappel doux : le retour s'affiche sous le champ. */
  const remind = (kind: 'empty' | 'hole', answered: string) => {
    setFeedback({ kind, value: answered });
    refocusField();
  };

  const askHint = () => {
    requestedHint.current = shown < hints.length;
    revealHint();
    journal.help();
    onSignal('help');
  };
  const attempt = (raw?: string, reviewButton = false) => {
    if (dispute || paperOpen || paused || statementOpen || validated.current || tooLarge) return;
    if (agentAids && step.stepKind==='answer' && !parentRule &&
        requestsHint(step.planAHighEnergy.instructionLine,raw ?? value) && (own || !isValid((raw ?? value).trim()))) {
      if (shown<hints.length) {
        setFeedback(null);
        askHint();
      } else {
        setFeedback({kind:'parent-unrecognized', value:raw ?? value,
          message:'Tu as vu tous les indices. Essaie une première idée ou garde cette étape pour la revoir avec un adulte.'});
      }
      refocusField();
      return;
    }
    if (step.reviewCriteria) {
      if (!reviewButton) return;
      if (!value.trim()) return remind('empty', '');
      if (firstDraft) return finish(value.trim());
      writeDraft(firstDraftKey, value, value.length);
      setFirstDraft(value);
      return;
    }
    if (step.stepKind === 'check') return graph ? visualAction.current?.click() : finish('Action terminée');
    const candidate = (raw ?? value).trim();
    if (!candidate) return remind('empty', '');
    if (hasChoiceHole(candidate)) return remind('hole', candidate);
    setFeedback(null);
    if (parentRule) {
      const verdict = evaluateParentAnswer(parentRule, candidate);
      if (verdict.status === 'correct') return finish(candidate, 'matched');
      if (verdict.status === 'manual') return finish(candidate, 'adult-review');
      setFeedback({
        kind: verdict.status === 'retry' ? 'parent-retry' : 'parent-unrecognized',
        value: candidate,
        message: verdict.feedback,
      });
      refocusField();
      const attemptKey = candidate.normalize('NFKC').replace(/\s+/gu, ' ').toLocaleLowerCase('fr');
      if (!parentAttempts.current.has(attemptKey)) {
        parentAttempts.current.add(attemptKey);
        revealHint(false);
        emitMascot('essai');
        if (verdict.status === 'retry') {
          setErrors((count) => count + 1);
          journal.error();
          onSignal('error');
        }
      }
      return;
    }
    if (own) {
      // Aucun verdict : la réponse est gardée telle quelle dès qu'elle est exploitable.
      const review = evaluateMonoconsigneStepAttempt({ step, activePlan: plan, candidateRaw: candidate, isCustomMission: true, preserveOwnAnswerText: agentAids });
      return review.isValid ? finish(writing ? candidate : review.candidateCompletion, undefined, candidate) : remind('empty', candidate);
    }
    if (inconsistentKey(mission, step)) return finish(candidate, 'adult-review');
    if (isValid(candidate)) return finish(candidate);
    if (agentAids && verifiedHere(mission,step) && mission.subjectBridgeColor === 'ROUGE_MATHS' &&
        wrongOperation(candidate,step.planAHighEnergy.instructionLine) && isValid(statedNumber(candidate,step.answerUnit ?? ''))) {
      setFeedback({kind:'parent-unrecognized', value:candidate,
        message:'Ton nombre est juste. Vérifie le mot choisi pour cette opération, puis corrige ta phrase.'});
      refocusField();
      return;
    }
    if (agentAids && verifiedHere(mission,step) &&
        (ambiguousQuantity(plan.expectedUserCompletion, candidate, step.answerUnit ?? '') ||
         (isAgentWrittenAnswer(plan.expectedUserCompletion) && candidate.trim().split(/\s+/u).length > 2))) {
      setFeedback({ kind: 'parent-unrecognized', value: candidate,
        message: numeric ? 'Je n’arrive pas à vérifier cette phrase. Essaie le résultat seul avec son unité, ou garde ta réponse pour la relire avec un adulte.'
          : 'Je ne reconnais pas cette formulation. Tu peux la préciser ou la garder pour la relire avec un adulte.' });
      refocusField();
      arbitrate(candidate);
      return;
    }
    if (Date.now() - openedAt.current < REFLEX_MS) return startPause();
    // Le même « pas encore » redonné aussitôt (Entrée ou clic en double) : le retour est déjà là, rien de plus à compter.
    const previous = lastWrong.current;
    if (previous && previous.answer === candidate && Date.now() - previous.at < DOUBLE_PRESS_MS) {
      setFeedback({ kind: 'wrong', value: candidate });
      return;
    }
    lastWrong.current = { answer: candidate, at: Date.now() };
    registerError(candidate);
    arbitrate(candidate);
  };
  // Une phrase juste peut différer du corrigé. Codex compare le sens et conseille, l'enfant garde la main.
  const meaning = !free && !parentRule && !numeric && verifiedHere(mission, step) && !inconsistentKey(mission, step) &&
    (!checkedStep.answerPolicy || checkedStep.answerPolicy === 'meaning');
  const arbitrate = (candidate: string) => {
    if (coach.available && meaning && !bricks.includes(candidate) && coach.state.answer !== candidate)
      void coach.ask({ answer: candidate, intent: 'conseil' });
  };
  useEffect(() => {
    attemptRef.current = attempt;
  });

  const pick = (brick: string) => {
    if (paused || statementOpen) return;
    play('pick');
    if (own || agentAids) {
      // Une donnée de l'énoncé s'insère dans la réponse ; elle ne la valide jamais.
      journal.composed('briques', brick);
      if (openField.current) openField.current.insert(brick);
      else setValue(value.trim() ? `${value.trim()} ${brick}` : brick);
      return;
    }
    if (directives.duel || landing) {
      journal.composed('briques', brick);
      setValue(brick);
      attempt(brick);
      return;
    }
    if (value !== brick) journal.composed('briques', brick);
    if (!value && fieldHidden) help.showValidation();
    setValue(value === brick ? '' : brick);
  };

  // La lecture de l'énoncé ne doit ni modifier la réponse avec 1/2/3, ni la valider avec Entrée.
  useStepShortcuts({ bricks, shortcuts: !paperOpen && showShortcuts && !statementOpen, pick, submit: () => attemptRef.current() });

  /* ---------- Phrase rangée par « Mes idées en vrac » ---------- */
  const poseSentence = (sentence: string, rawIdea: string) => {
    const starter = plan.preFilledStarter.trim();
    const literal = agentAids;
    let text = literal ? sentence.trim() : own ? ownPosedSentence(sentence, rawIdea) : sentence.trim();
    if (!literal && starter && text.toLowerCase().startsWith(starter.toLowerCase())) text = text.slice(starter.length).trim();
    if (!literal) text = text.replace(/[.\s]+$/u, '');
    if (needsChoiceHole && !own && !agentAids) {
      const expected = plan.expectedUserCompletion;
      const distractor = plan.magneticBricks.find((brick) => brick !== expected) ?? '0';
      const hole = buildIntentionalBinaryChoiceSentence('', expected, distractor);
      const ordered = stableShuffle(hole.options, `${mission.missionId}:${step.stepNumber}:trou`);
      const lower = text.toLowerCase();
      const at = lower.indexOf(expected.toLowerCase());
      if (at !== -1) {
        text = `${text.slice(0, at)}[${ordered[0]} / ${ordered[1]} ?]${text.slice(at + expected.length)}`;
      }
    }
    proposal.current = { text, rawIdea, injectedAt: performance.now() };
    journal.composed('voix', text);
    if (openField.current) {
      openField.current.insert(text);
      return;
    }
    setValue(text);
    // La phrase est posée : le focus revient dans le champ, Entrée la valide.
    input.inputRef.current?.focus({ preventScroll: true });
  };

  const holeOptions = useMemo<[string, string] | null>(() => {
    if (own || !/\[\s*_+\s*\]/u.test(value)) return null;
    const distractor = plan.magneticBricks.find((brick) => brick !== plan.expectedUserCompletion) ?? '0';
    const ordered = stableShuffle([plan.expectedUserCompletion, distractor], `${mission.missionId}:${step.stepNumber}:trou`);
    return [ordered[0], ordered[1]];
  }, [value, own, plan, mission.missionId, step.stepNumber]);

  // Un clic sur l’aide ne produit pas de correction. Montrer l’indice même sans
  // tentative, sans défiler lors du chargement d’un brouillon ou d’une aide automatique.
  useEffect(() => {
    if (!requestedHint.current) return;
    requestedHint.current = false;
    const hint = feedbackRef.current?.querySelector<HTMLElement>('[data-current-hint]');
    if (!hint) return;
    const block = hintAlignment(hint, agentAids ? undefined : input.inputRef.current);
    hint.scrollIntoView?.({ block, behavior: motionTokens.calm ? 'auto' : 'smooth' });
  }, [shown, motionTokens.calm, agentAids, input.inputRef]);

  const current = feedback && feedback.value === value.trim() ? feedback.kind : null;

  // L'historique des indices peut être plus haut que l'écran. Seul l'indice
  // courant doit entrer dans la zone de lecture, juste sous la réponse.
  useEffect(() => {
    if (!feedback && !paused) return;
    const panel = feedbackRef.current;
    const target = !paused && feedback?.kind === 'wrong'
      ? panel?.querySelector('[data-current-hint]')
      : panel?.firstElementChild;
    const behavior = motionTokens.calm ? 'auto' : 'smooth';
    // Les données à insérer viennent après les aides sur les devoirs importés.
    // Garder le champ près de ces aides. Avec des choix au-dessus de l’indice,
    // privilégier l’indice et le raccourci de retour à la réponse.
    const field = input.inputRef.current;
    if (agentAids && field && target && !paused && feedback?.kind === 'wrong') {
      const css = getComputedStyle(document.documentElement);
      const top = parseFloat(css.scrollPaddingTop) || 0;
      const bottom = parseFloat(css.scrollPaddingBottom) || 0;
      const gap = parseFloat(getComputedStyle(target).scrollMarginBottom) || 0;
      const height = window.visualViewport?.height ?? window.innerHeight;
      if (target.getBoundingClientRect().bottom - field.getBoundingClientRect().top + gap > height - top - bottom) {
        field.scrollIntoView?.({block:'start', behavior});
        return;
      }
    }
    const block = !agentAids && target && !paused && feedback?.kind === 'wrong'
      ? hintAlignment(target, field) : 'nearest';
    (target ?? panel)?.scrollIntoView?.({ block, behavior });
  }, [feedback, paused, motionTokens.calm, agentAids, input.inputRef]);

  const showOffer = offerHelp && !shelfOpen && value.trim().length === 0;
  const wrong = current === 'wrong';
  const parentFeedback = current === 'parent-retry' || current === 'parent-unrecognized';
  const mood: CompanionMood = listening ? 'ecoute' : wrong || shown > 0 ? 'soutien' : paused ? 'curieux' : 'calme';
  const picked = !own && !agentAids && bricks.includes(value) ? value : null;
  const inputBlocked = paused;
  function goToAnswer() {
    const field = openField.current ?? input.inputRef.current;
    if (!field) return;
    field.focus({ preventScroll: true });
    const target = document.activeElement;
    if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return;
    // preventScroll laisse parfois le début de la ligne affiché alors que
    // le curseur est à la fin. Respecter une sélection en cours de correction.
    if (target.selectionStart === target.value.length) {
      target.scrollLeft = target.scrollWidth;
      target.scrollTop = target.scrollHeight;
    }
    target.scrollIntoView?.({ block: 'center', behavior: 'instant' });
  }
  const proactive = !directives.sanctuary && !directives.compressed;
  const helpLabel = directives.literalPhrasing ? 'Afficher un indice' : mission.aidsSource==='agent' && isFreeAnswer(mission,step) ? 'Un indice' : univers.helpLabel;
  const helpMeaning = directives.literalPhrasing ? 'Affiche un indice pour cette étape' : univers.helpMeaning;
  const material = useMemo(() => deliveredMaterial(mission, step), [mission, step]);
  const hasMaterial = !!(material?.figure || material?.paper || material?.issues.length);
  const showSchema = !hasMaterial && !step.support && !step.visual && directives.visualSchema;
  const showEtude = !hasMaterial && !step.support && !step.visual && proactive && !directives.zen && hasEtudeMission(mission, step);
  const showObservatory = Boolean(mission.observatory && step.stepNumber >= 2);
  const pinned = useStudyPin();
  const help = useMissionHelp(pinned);
  const hasVisual = graph?.paperPractice || hasMaterial || step.visual || step.support || showSchema || showEtude || showObservatory;

  const rule = checkedStep.answerPolicy;
  const contextualHint = wrong && agentAids && !own && verifiedHere(mission,step)
    ? rule === 'spelling' ? (/^où$/iu.test(plan.expectedUserCompletion.normalize('NFC')) && /^ou$/iu.test(value.trim())
        ? 'Pense au lieu. Le petit mot qui indique un endroit porte un accent.' : 'Relis le mot. Vérifie les lettres et les accents.')
      : numeric && rule === 'required_unit' && sameMeasure(plan.expectedUserCompletion, value, step.answerUnit ?? '')
        ? 'Tu as trouvé la bonne mesure. Écris-la dans l’unité demandée.'
        : numeric ? unitHint(value, step.answerUnit) : undefined
    : undefined;
  const example = wrong && errors >= 2 ? oppositeExample(mission, step) : undefined;
  const eligible = !own && !parentRule && errors >= 2 && shown >= hints.length;
  useEffect(() => {
    if (agentAids && eligible && !validated.current) writeDraft(aidKey, 'review');
  },[aidKey,agentAids,eligible]);
  const canKeep = (wrong || agentAids) && !parentFeedback && !paused && eligible &&
    !tooLarge && value.trim() && !hasChoiceHole(value) && step.stepKind !== 'check';
  const returnToChoices = bricks.length > 0 && (fieldHidden || (pair && wrong && !!picked));
  const feedbackBlock = (
    <>
      <StepFeedback
        feedbackRef={feedbackRef}
        paused={paused}
        reminder={current === 'empty' || current === 'hole' ? current : null}
        emptyMessage={step.reviewCriteria ? (firstDraft ? 'Reprends ta première réponse ou écris-en une nouvelle.' : 'Écris une première idée. Tu pourras la compléter ensuite.') : undefined}
        canPick={!own && bricks.length > 0}
        hints={hints}
        preserveText={agentAids}
        shownHints={shown}
        wrong={wrong}
        wrongLabel={contextualHint ?? (agentAids && !own && isAgentWrittenAnswer(plan.expectedUserCompletion)
          ? 'Je ne reconnais pas cette formulation. Relis l’indice pour vérifier ta réponse.' : undefined)}
        helpLabel={helpLabel}
        correctionMessage={parentFeedback ? feedback?.message : undefined}
        onKeepForAdult={parentFeedback ? () => finish(value.trim(), 'adult-review') : undefined}
      />
      {example && <p className="text-sm text-ink-soft">{example}</p>}
      {(wrong || shown > 0) && !paused && (!fieldHidden || returnToChoices) && step.stepKind !== 'check' &&
        <button type="button" className="hint-return tap text-sm underline underline-offset-4 lg:hidden" onClick={() => {
          if (returnToChoices) return help.showChoices();
          const field = openField.current ?? input.inputRef.current;
          field?.focus({ preventScroll: true });
          document.activeElement?.scrollIntoView?.({ block: 'center' });
        }}>{returnToChoices ? 'Revenir aux choix' : 'Revenir à ma réponse'}</button>}
      {canKeep && <p className="text-sm">Tu peux réessayer ou garder cet essai pour le vérifier avec un adulte.</p>}
      {(wrong || shown > 0) && !paused && !parentRule && !landing && !directives.sanctuary && step.stepKind !== 'check' &&
        <StepHelp key={step.stepNumber} numeric={numeric} unit={step.answerUnit} document={Boolean(step.support || step.visual)}
          short={agentAids && short !== displayedInstruction ? short : undefined} />}
    </>
  );

  // Avec A/B le choix suffit. En mode sans clavier, Valider a un sens
  // dès que l'enfant a préparé une réponse avec les étiquettes ou le micro.
  const waitForAnswer = step.stepKind !== 'check' && !landing && !writing && !step.reviewCriteria &&
    ((pair && (!value.trim() || (wrong && !!picked))) ||
      (!value.trim() && directives.voiceBricksOnly && fieldHidden && bricks.length > 0));
  const readyForReview = !tooLarge && !!value.trim() && !hasChoiceHole(value);
  useEffect(()=>{
    if (step.stepKind!=='answer' || (!agentAids && !parentRule) || bluffTrack.view ||
        paperOpen || paused || statementOpen || listening || diagnosis) return;
    const signal=(event:Event)=>{
      if (validated.current) return;
      event.preventDefault();
      setDispute(true);
    };
    window.addEventListener('precepteur:review-step',signal);
    return ()=>window.removeEventListener('precepteur:review-step',signal);
  },[step,agentAids,parentRule,bluffTrack.view,paperOpen,paused,statementOpen,listening,diagnosis]);
  useEffect(()=>{
    if (dispute) reviewAction.current?.focus();
  },[dispute]);
  const essay = value.trim();
  const advised = coach.state.answer === essay;
  const recognized = advised && meaning && coach.state.suggestion &&
    ['solide', 'formulation'].includes(coach.state.suggestion.status) ? coach.state.suggestion : undefined;
  const coachBlock = coach.available && !paused && !paperOpen && !listening && essay && !hasChoiceHole(essay) && <>
    {(advised || coach.pending) && <CoachPanel help={coach}>
      {recognized && <Button type="button" size="sm" onClick={() => finish(essay, undefined, essay, undefined, recognized)}>Garder ma réponse et continuer</Button>}
    </CoachPanel>}
    {!coach.pending && (!advised || coach.state.notice === 'busy' || coach.state.notice === 'failed') &&
      <Button type="button" variant="ghost" size="sm" onClick={() => void coach.ask({ answer: essay, intent: 'conseil',
        ...(firstDraft && firstDraft.trim() !== essay && { previous: firstDraft }),
        ...(dispute && { remark: 'Je pense que la consigne ou le corrigé contient une erreur.' }) })}>
        {dispute ? 'Demander d’abord l’avis de Codex' : 'Demander un conseil à Codex'}
      </Button>}
  </>;
  const actionsBlock = dispute ? (
    <div role="group" aria-label="Demander une relecture" className="space-y-2 rounded-btn bg-kelp-soft p-3">
      <p role="status">{readyForReview ? 'Un adulte pourra vérifier ta réponse avec toi. Tu peux continuer.' : 'Écris ou dicte ta réponse pour la garder et la faire vérifier.'}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" ref={reviewAction} disabled={!readyForReview || inputBlocked || listening || paperOpen}
          onClick={()=>finish(value.trim(),'adult-review')}>Garder ma réponse et continuer</Button>
        <Button type="button" variant="secondary" onClick={()=>{setDispute(false);refocusField();}}>Réessayer</Button>
      </div>
    </div>
  ) : (
    <StepActions
      helpLabel={helpLabel}
      helpMeaning={helpMeaning}
      showShortcut={!step.reviewCriteria && !writing}
      validateLabel={saveFailed ? 'Réessayer l’enregistrement' : step.reviewCriteria ? (firstDraft ? 'Garder ma réponse' : 'Relire ma réponse') : directives.literalPhrasing && step.stepKind !== 'check' ? 'Valider ma réponse' : undefined}
      onReview={canKeep ? () => finish(value.trim(), 'adult-review') : undefined}
      helpStarted={shown > 0}
      helpExhausted={shown > 0 && shown >= hints.length}
      disabled={inputBlocked || tooLarge}
      onHelp={askHint}
      onValidate={waitForAnswer || (graph && step.stepKind === 'check') ? undefined : () => attempt(undefined, true)}
    />
  );

  const paperFirst = step.visualOutput === 'paper' || graph?.paperPractice;
  const photo = paperTask(mission, step) && (
    <PaperExercise target={{ missionId: mission.missionId, step: step.stepNumber }}
      onOpen={setPaperOpen} disabled={paused || listening} saveFailed={saveFailed}
      includeGivens={stepContext(mission, step).mode === 'missing'}
      onFinish={(status, improved) => finish(paperLine, undefined,
        paperLine, { status, improved })} />
  );
  const answerBlock = step.stepKind === 'check' ? (
    <div className={cn('space-y-4', !hasVisual && directives.spotlight && 'relative z-10')}>
      {saveFailed && <p role="alert">Je n’ai pas pu enregistrer cette étape. Réessaie avant de quitter.</p>}
      {graph ? <VisualStepEnd actionRef={visualAction} step={step} mission={mission} paused={paused} finish={finish}/> :
      <Button onClick={() => finish('Action terminée')} disabled={paused}>
        {directives.literalPhrasing ? 'Marquer cette étape comme faite' : 'C’est fait'}
      </Button>}
      {!dispute && feedbackBlock}
      {actionsBlock}
    </div>
  ) : (
    <Card tone="raised" className={cn('space-y-4', !hasVisual && directives.spotlight && 'relative z-10')}>
      {canRequestStarter && !firstDraft ? (
        <Button
          variant="ghost"
          size="sm"
          style={{ minHeight: hitboxPx }}
          disabled={inputBlocked}
          onClick={() => {
            setStarterRequested(true);
            journal.help();
            onSignal('help');
          }}
        >
          Afficher le début de réponse
        </Button>
      ) : null}
      {hasReviewedStarter && visibleStarter && !firstDraft ? (
        <div className="space-y-2 rounded-btn bg-bg-deep/70 px-3.5 py-2.5">
          <p className="text-[0.85rem] text-ink-soft">Tu peux utiliser ce début pour écrire ta réponse.</p>
          <p className="text-[1.05rem] font-medium text-ink">{visibleStarter}</p>
          <Button variant="ghost" size="sm" disabled={inputBlocked || value.trim().length > 0} onClick={() => {
            const starter = visibleStarter.replace(/(?:…|\.{3})\s*$/u, '').trimEnd();
            setValue(`${starter} `);
            (openField.current ?? input.inputRef.current)?.focus({ preventScroll: true });
            journal.help();
          }}>Utiliser ce début dans ma réponse</Button>
        </div>
      ) : null}
      {parentRule?.kind === 'number' ? (
        <p className="text-[0.9rem] text-ink-soft">
          {parentRule.unit
            ? 'Pour vérifier le calcul, écris seulement ton résultat avec son unité. Tu peux garder une explication pour un adulte.'
            : 'Pour vérifier le calcul, écris seulement ton résultat. Tu peux garder une explication pour un adulte.'}
        </p>
      ) : null}
      {step.reviewCriteria || writing ? <OpenResponseField label={writing ? 'Ta réponse pour l’étape ' + step.stepNumber : undefined} value={value} onChange={setValue} firstDraft={firstDraft}
        starter={hasReviewedStarter ? undefined : visibleStarter} editorRef={openField}
        criteria={step.reviewCriteria ?? []} disabled={inputBlocked} /> : <AnswerField
        // Un devoir saisi n'a pas d'amorce : le Précepteur n'invente pas le début de la réponse. L'amorce relue par un parent est
        // une suggestion explicite à insérer (ci-dessus) : le cahier garde toujours la saisie complète.
        starter={hasReviewedStarter ? '' : visibleStarter}
        starterLabel={visibleStarter && !own ? (directives.literalPhrasing ? 'Début de réponse' : univers.starterLabel) : 'Ta réponse'}
        emptyLabel={own ? 'Écris ta réponse, ou dis-la à voix haute' : undefined}
        onOffer={showOffer ? () => {
          setShelfOpen(true);
          setOfferHelp(false);
        } : undefined}
        input={input}
        keyboardHidden={fieldHidden}
        canRevealKeyboard={canRevealKeyboard && !keyboardRevealed}
        onRevealKeyboard={() => setKeyboardRevealed(true)}
        hitboxPx={hitboxPx}
        disabled={inputBlocked}
        stepNumber={step.stepNumber}
        holeOptions={holeOptions}
        onChooseHole={(option) => {
          const chosen = value.replace(HOLE, option).replace(/\s{2,}/gu, ' ').trim();
          journal.composed('briques', chosen);
          setValue(chosen);
        }}
      />}

      {canWrite && !writing && !fieldHidden && (
        <button type="button" className="tap text-sm font-medium underline underline-offset-4" onClick={() => {
          setExpanded(true);
          requestAnimationFrame(() => openField.current?.focus());
        }}>Écrire sur plusieurs lignes</button>
      )}
      <DraftStatus failed={saveFailed} draftKey={draftKey} value={value} tooLarge={tooLarge} extended={writing || !!step.reviewCriteria}/>
      {/* Les données à insérer restent facultatives. Pour les choix de réponse,
          les étiquettes et Valider restent ensemble, même après une erreur. */}
      {/* Un avis en cours ou reçu se place sous le bouton, visible sans défiler. Reconnu, il remplace le doute du corrigé. */}
      {agentAids && <>{actionsBlock}{(advised || coach.pending) && coachBlock}
        {!dispute && !recognized && feedbackBlock}{!advised && !coach.pending && coachBlock}</>}
      {bricks.length > 0 ? (
        <div className="space-y-2" data-step-options={!own && !agentAids && !landing ? "choix" : "insertion"}>
          {!fieldHidden && (
            <p className="text-sm text-ink-soft">
              {own || agentAids ? 'Touche une étiquette pour l’ajouter à ta réponse.'
                : pair ? 'Un clic sur A ou B valide ta réponse.'
                : directives.duel || landing ? 'Un clic valide ta réponse.'
                : 'Tu peux aussi choisir une étiquette.'}
            </p>
          )}
          <Bricks
            bricks={bricks}
            picked={picked}
            onPick={pick}
            showShortcuts={showShortcuts}
            hitboxPx={hitboxPx}
            duel={pair}
            disabled={inputBlocked}
            emphasized={cordee}
            label={
              agentAids ? 'Étiquettes pour composer ta réponse' : own
                ? 'Données de l’énoncé à insérer'
                : pair
                  ? 'Choisis A ou B'
                  : 'Étiquettes à poser dans ta réponse'
            }
          />
        </div>
      ) : null}

      {!agentAids && <>{actionsBlock}{!dispute && feedbackBlock}</>}

      <AnswerTools
        shelfOpen={shelfOpen}
        onToggleShelf={() => setShelfOpen((open) => !open)}
        showRadar={!fieldHidden}
        numeric={numeric}
        autoDigitsWithoutShift={autoDigits}
        preserveMathSymbols={agentAids}
        starter={visibleStarter}
        language={answerLanguage(step.planAHighEnergy.instructionLine,mission.subjectBridgeColor==='VIOLET_ANGLAIS',step.answerLanguage)}
        subject={mission.subjectBridgeColor}
        hitboxPx={hitboxPx}
        disabled={inputBlocked}
        onPose={poseSentence}
        onListeningChange={handleListeningChange}
      />
    </Card>
  );

  return (
    <div className={cn('relative space-y-5 lg:space-y-3', !hasVisual && 'written-step mx-auto max-w-3xl')}>
      {directives.spotlight ? (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[5] bg-scrim"
          style={{ opacity: directives.dimOpacity }}
        />
      ) : null}

      <div className="mission-helpers relative z-10 flex flex-wrap items-center justify-end gap-1.5">
        <PhoneBadge />
        <FamilyHelp work={mission.missionId} title={mission.title} step={step.stepNumber} line={plan.instructionLine} />
        {resumeNote && (restored.trim() && (step.reviewCriteria || writing || !fieldHidden) && step.stepKind !== 'check' ? (
          <Button size="sm" variant="secondary" className="col-span-full sm:mr-auto"
            disabled={inputBlocked} onClick={goToAnswer}>Aller à ma réponse</Button>
        ) : <p className="col-span-full text-sm text-ink-soft sm:mr-auto">{resumeNote}</p>)}
        <ReadingSettingsButton />
        {mission.homeworkMode !== 'organize_only' && (
          <StepTools instruction={displayedInstruction} subject={mission.subjectBridgeColor} disabled={paused || listening}
            onOpenChange={next => { selectedSource.current?.invalidate(); setToolsOpen(next); }} />
        )}
        <Button
          variant="ghost"
          size="sm"
          icon={<FileText />}
          className="text-ink-soft"
          onClick={() => {
            selectedSource.current?.invalidate();
            setStatementOpen(true);
          }}
        >
          Voir l’énoncé complet
        </Button>
      </div>

      <Findings mission={mission} completed={completed} beforeStepNumber={step.stepNumber} />

      <div tabIndex={directives.compressed ? -1 : undefined} aria-label={directives.compressed ? 'Consigne courte' : undefined}
        role={directives.compressed ? 'group' : undefined} data-help-visual={directives.visualSchema || undefined} data-help-short={directives.compressed || undefined}
        className={cn('grid min-w-0 items-start gap-4 rounded-card', hasVisual ? 'mission-columns' : 'written-spread', directives.spotlight && 'relative z-10')}>
        <Consigne
          step={step}
          plan={plan}
          directives={directives}
          mood={mood}
          autoRead={startReading}
          bluff={bluffTrack.view}
          onBluffHover={bluffTrack.hover}
          showHelpers={proactive}
          unitTrapSeen={mission.steps.some(other => other.stepNumber === step.stepNumber - 1 && other.unitTrapWarning === step.unitTrapWarning)}
          preserveInstruction={agentAids}
          titleRef={titleRef}
          stepCount={mission.steps.length}
          onInstructionEngage={selectedText.owner.onInstructionEngage}
        />
        {hasVisual ? (
          <div ref={help.material} tabIndex={-1} role="group" aria-label={showSchema ? 'Schéma de la consigne' : step.visual ? 'Activité' : 'Document de la question'}
            className="mission-document min-w-0 space-y-3 rounded-card" data-study-stop={step.visual ? 'L’activité' : 'Le document'}>
            <StepMaterial report={material} />
            {graph?.paperPractice && <PaperPractice mission={mission} step={step}/>}
            {step.visualOutput === 'submit' && <p className="font-semibold">Ce cercle est à rendre. Trace-le ici avec le compas : il sera ajouté à ton PDF.</p>}
            {step.visualOutput === 'paper' && <p className="font-semibold">Fais le dessin sur ta feuille. Garde-la pour vérifier ton travail.</p>}
            {step.visual && <LessonVisualExercise
              stepPrompt={step.stepKind === 'answer' ? step.planAHighEnergy.instructionLine : undefined}
              checkInStep={(!!graph && step.stepKind === 'check' && !paperFirst) ||
                (step.visual.kind === 'learning_activity' && step.visual.activity.type === 'graduated_reading' &&
                  step.stepKind === 'answer' && isScaleReading(step.planAHighEnergy.instructionLine))}
              forSubmission={step.visualOutput === 'submit'} compassKey={compassWorkKey(mission,step)}
              key={draftKey} visual={step.visual} workKey={draftKey} />}
            {step.support && <StudyDocument instruction={displayedInstruction} workKey={draftKey} key={draftKey} support={step.support}
              onInsertQuote={(step.reviewCriteria || writing) && !inputBlocked ? quote => openField.current?.insert(quote) : undefined} />}
            {showSchema ? (
              <StepSchema
                key={step.stepNumber + displayedInstruction}
                instruction={displayedInstruction}
                step={step}
                expected={plan.expectedUserCompletion}
                preserveData={agentAids}
                words={mission.subjectBridgeColor === 'BLEU_FRANCAIS' || mission.subjectBridgeColor === 'VIOLET_ANGLAIS'}
              />
            ) : null}
            {showObservatory && mission.observatory ? (
              <ObservatoryExercise recipe={mission.observatory} draftKey={draftKey} atEnd={step.stepNumber > 2} />
            ) : null}
            {showEtude ? (
              showSchema ? (
                <details className="rounded-card border border-line/70 bg-surface px-3.5 py-2">
                  <summary className="tap flex min-h-11 cursor-pointer items-center text-[0.9rem] font-medium text-ink-soft hover:text-ink">
                    Voir aussi l’illustration du devoir
                  </summary>
                  <div className="pt-3">
                    <EtudeMission key={mission.missionId + step.stepNumber} mission={mission} step={step} />
                  </div>
                </details>
              ) : (
                <EtudeMission key={mission.missionId + step.stepNumber} mission={mission} step={step} />
              )
            ) : null}
            {directives.visualSchema && <Button variant="secondary" className="mission-to-answer" size="sm" onClick={help.showAnswer}>
              {step.stepKind === 'check' ? 'Aller à la vérification' : 'Aller à ma réponse'}
            </Button>}
          </div>
        ) : null}
        <div ref={pinned} tabIndex={-1} role="group" aria-label={step.stepKind === 'check' ? 'Vérification' : 'Ma réponse'}
          className="mission-answer min-w-0 space-y-3 rounded-card" data-study-stop={step.stepKind === 'check' ? 'Je vérifie' : 'Ma réponse'}>
          {paperFirst && photo}
          {reviewable && <p className="text-sm text-ink-soft">
            {free ? 'Si un parent l’a autorisé, Codex lira ta réponse quand tu la valideras, ou si tu lui demandes un conseil.'
              : 'Si un parent l’a autorisé, Codex peut lire ta réponse si le corrigé ne la reconnaît pas, ou si tu lui demandes un conseil.'} Codex est une intelligence artificielle. N’écris pas ton nom, ton adresse ni d’autres informations personnelles.
          </p>}
          {answerBlock}
          {!paperFirst && photo}
        </div>
      </div>

      {/* La zone vive est toujours là, avant l'astuce : créée avec elle, son texte ne serait pas annoncé. */}
      <div aria-live="polite" className="empty:sr-only">
        {diagnosis ? (
          <DetourCard
            diagnosis={diagnosis}
            answerForms={variants}
            onBack={() => {
              selectedSource.current?.invalidate();
              setDiagnosis(null);
              setErrors(0);
            }}
          />
        ) : null}
      </div>

      <details key={step.stepNumber} className={cn('child-options', directives.spotlight && 'relative z-10')}>
        <summary>{step.stepKind === 'check' ? 'Relire la consigne' : 'Relire la consigne ou comparer une correction'}</summary>
        <div className="flex flex-wrap items-start gap-2">
          <SelectedMissionText selected={selectedText} instruction={displayedInstruction} allowAttempt={step.stepKind !== 'check'} />
          {step.stepKind !== 'check' ? (
            <SelectedMissionCorrection selected={selectedCorrection} disabled={paused || statementOpen || listening || diagnosis !== null} />
          ) : null}
        </div>
      </details>

      <StatementViewer
        open={statementOpen}
        onClose={closeStatement}
        mission={mission}
        lineHeight={directives.lineHeight}
        letterSpacingEm={directives.letterSpacingEm}
      />
    </div>
  );
}
