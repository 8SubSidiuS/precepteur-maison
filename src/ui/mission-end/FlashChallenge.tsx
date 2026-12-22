'use client';

import { contentFingerprint } from '@/stores/backupFormat';
import { scheduleTransfer } from './lesson-echoes';
import { missionItem } from '@/ui/memory/items';
import { flashItem } from '@/ui/memory/presets';
import { hasEtudeMission } from '@/ui/mission/EtudeMission';

/**
 * Défi Flash (15 s) : une vérification ponctuelle avant la sortie cahier.
 * - Trois formats aux visuels distincts : miroir inversé, piège du Précepteur, secret d’ouvreuse.
 * - Aucun chronomètre visible. Une erreur ouvre un Focus éclair, puis un nouvel essai :
 *   jamais de punition, jamais de remise à zéro.
 * - Le moteur (`evaluateFlashValidation15sAttempt`) reste seul juge de la réponse.
 */

import { AnimatePresence, motion } from 'framer-motion';
import { Zap } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import {
  evaluateFlashValidation15sAttempt,
  getFlashValidation15sForMission,
} from '@/engines/scaffolding-6e/flash-validation-15s';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { flashEvidenceScope } from '@/stores/learningEvidence';
import { useAgeUi, useByAge } from '@/ui/age';
import { useMotionTokens } from '@/ui/hooks';
import { recordFlashPassed } from '@/ui/journal/recording';
import { Celebrate, Chip } from '@/ui/kit';
import {
  cleanedPrompt,
  buildTrapSentence,
  FORMAT_META,
  inferExerciseFluidity,
  proofWordCandidates,
  resolveFlashFormat,
  toOptionViews,
} from './flash/derive';
import { MirrorFormat } from './flash/MirrorFormat';
import { FocusEclairCard, PauseNote, ProofStop, WonCard } from './flash/Phases';
import { SecretFormat } from './flash/SecretFormat';
import { TrapFormat } from './flash/TrapFormat';
import type { FlashAnswer } from './flash/types';
import { cleanFocusExplanation, cleanOption } from './text';
import { SelectedFlashText } from './flash/SelectedFlashText';
import type { RegisterMissionSelectionIntentFence } from '@/ui/mission/selectionIntent';

type Phase = 'ask' | 'pause' | 'focus' | 'proof' | 'won';

/** Durée du frein doux anti-clic réflexe (Tome 2 : 1,5 s, sans donner la correction). */
const REFLEX_PAUSE_MS = 1500;

export function FlashChallenge({
  mission,
  hasOutput = true,
  onPassed,
  onWon,
  wasExerciseFluid,
  registerSelectionIntentFence,
}: {
  mission: SlicedHomeworkMission;
  /** Le rendu n’existe que si une réponse ou un dessin est à remettre. */
  hasOutput?: boolean;
  /** L’enfant a choisi de continuer après le défi. */
  onPassed: () => void;
  /**
   * Le tampon vient d'apparaître (une seule fois par défi) : la réussite est déjà gardée avec la progression de l'enfant.
   * Le parent y compte ce qui doit l'être UNE fois (la soirée, le journal) : un rechargement avant « Je continue » ne
   * repasse plus ici, le défi n'étant plus à refaire.
   */
  onWon?: () => void;
  /** Mesure de fluidité de l’exercice si l’écran parent la connaît ; sinon on la déduit du store. */
  wasExerciseFluid?: boolean;
  registerSelectionIntentFence?: RegisterMissionSelectionIntentFence;
}) {
  const byAge = useByAge();
  const { maxChoices } = useAgeUi();
  const motionTokens = useMotionTokens();

  const recordFluidity = usePrecepteurStore((s) => s.recordFlashAndExerciseFluidityForFading);
  const semanticBursts = usePrecepteurStore((s) => s.latestTelemetrySample.backspaceSemanticBurstCount ?? 0);
  const wiperSweeps = usePrecepteurStore((s) => s.latestTelemetrySample.pointerWiperSweeps ?? 0);
  const proofPending = usePrecepteurStore((s) => Boolean(s.lastAntiSpoonfeedingDecision?.requireReflectiveProofClick));

  const challenge = useMemo(
    () => getFlashValidation15sForMission(mission.missionId, mission),
    [mission]
  );
  const agent = mission.aidsSource === 'agent';
  const scope = flashEvidenceScope(mission.missionId, mission);
  const number = scope === 'disciplinary-check' && mission.flashValidation15s.transferStep;
  const step = number ? mission.steps[number - 1] : undefined;
  const format = resolveFlashFormat(mission, challenge);
  const memory = step ? missionItem(mission, step) : mission.steps[0] && hasEtudeMission(mission, mission.steps[0]) ? flashItem(mission.missionId) : undefined;
  const options = useMemo(() => agent ? challenge.options.map(o => ({
    id: o.id, text: o.label, trend: null, isCorrect: o.isCorrect,
  })) : toOptionViews(challenge), [agent, challenge]);
  const prompt = useMemo(() => agent ? challenge.questionPrompt : cleanedPrompt(challenge), [agent, challenge]);
  const proofWords = useMemo(() => proofWordCandidates(mission, maxChoices), [mission, maxChoices]);
  const recap = useMemo(() => {
    const correct = challenge.options.find((o) => o.isCorrect);
    if (!correct) return '';
    if (agent) return challenge.focusEclair30sExplanation;
    const cleaned = cleanOption(correct.label);
    return cleaned.note && /^car\b/iu.test(cleaned.note) ? `${cleaned.text}, ${cleaned.note}` : cleaned.text;
  }, [agent, challenge]);

  // Garder seulement l’affichage des propositions, sans texte ni choix individuel.
  const version = useMemo(() => contentFingerprint([JSON.stringify([
    challenge.questionPrompt, challenge.options.map(o => [o.id, o.label, o.isCorrect]), challenge.focusEclair30sExplanation,
  ])]), [challenge]);
  const [resume] = useState(() => {
    const s = usePrecepteurStore.getState();
    const saved = s.flashRetries[mission.missionId];
    if (!s.flashValidationPassedMap[mission.missionId] && !s.isSessionQuarantinedOutlier && !s.isAutonomyFrozenByParent && saved?.version === version) return saved;
  });
  const remember = useCallback((phase: 'focus' | 'ask') => {
    usePrecepteurStore.setState(s => s.isSessionQuarantinedOutlier || s.isAutonomyFrozenByParent ||
      s.flashValidationPassedMap[mission.missionId] ? s :
      {flashRetries:{...s.flashRetries,[mission.missionId]: {...s.flashRetries[mission.missionId],
        choicesShown:s.flashRetries[mission.missionId]?.version===version ? s.flashRetries[mission.missionId].choicesShown : undefined,version,phase}}});
  },[mission.missionId,version]);
  const revealChoices = () => {
    usePrecepteurStore.setState(s => s.isSessionQuarantinedOutlier || s.isAutonomyFrozenByParent ||
      s.flashValidationPassedMap[mission.missionId] ? s :
      {flashRetries:{...s.flashRetries,[mission.missionId]:{
        ...s.flashRetries[mission.missionId],version,phase:misses.current ? 'ask' : 'ready',choicesShown:true}}});
  };
  const [phase, setPhase] = useState<Phase>(() => resume?.phase === 'focus' ? 'focus' : proofPending ? 'proof' : 'ask');
  const [proofNext, setProofNext] = useState<'ask' | 'won'>('ask');
  const [tried, setTried] = useState<ReadonlySet<string>>(() => new Set());
  const [explanation, setExplanation] = useState(resume && resume.phase!=='ready' ? recap : '');
  const [celebrating, setCelebrating] = useState(false);
  const closeSelection = useRef<(() => void) | null>(null);
  const engageSelection = useCallback((close: () => void) => {
    closeSelection.current = close;
    // Keep the exact engaged owner's close, never a later ambient owner lookup.
    const unregister = registerSelectionIntentFence?.(Object.freeze({ kind: 'flash-ask', leave: close }));
    return () => {
      unregister?.();
      if (closeSelection.current === close) closeSelection.current = null;
    };
  }, [registerSelectionIntentFence]);
  const stopCelebrating = useCallback(() => setCelebrating(false), []);
  const askedAt = useRef(0);
  // Journal des séances : réussi dès le premier essai ou non (le frein anti-clic réflexe ne compte pas comme un essai).
  const method = useRef<'choice'|'number'>(undefined);
  const misses = useRef(resume && resume.phase!=='ready' ? 1 : 0);
  const wonRecorded = useRef(false);
  // Toujours le dernier rappel du parent, sans relancer l'effet de la réussite.
  const onWonRef = useRef(onWon);
  useEffect(() => {
    onWonRef.current = onWon;
  });

  // Début de chaque essai : on mesure la latence de réponse (jamais affichée).
  useEffect(() => {
    if (phase === 'ask') askedAt.current = performance.now();
  }, [phase]);

  // Fin de la pause douce.
  useEffect(() => {
    if (phase !== 'pause') return;
    const id = window.setTimeout(() => setPhase('ask'), REFLEX_PAUSE_MS);
    return () => window.clearTimeout(id);
  }, [phase]);

  const fluid = wasExerciseFluid ?? inferExerciseFluidity({
    backspaceSemanticBurstCount: semanticBursts,
    pointerWiperSweeps: wiperSweeps,
  });

  const submit = useCallback(
    (answer: FlashAnswer, triedKeys?: string[]) => {
      if (phase !== 'ask') return;
      // Fence the outgoing question before evaluation, score writes or an animated exit.
      closeSelection.current?.();
      const latency = Math.max(0, Math.round(performance.now() - askedAt.current));
      const rightId = options.find((o) => o.isCorrect)?.id;
      const wrongId = options.find((o) => !o.isCorrect)?.id ?? '__aucune_reponse__';
      const evaluation = evaluateFlashValidation15sAttempt({
        challenge,
        selectedOptionId:
          answer.kind === 'option'
            ? answer.optionId
            : answer.kind === 'right'
              ? (rightId ?? wrongId)
              : answer.kind === 'wrong'
                ? wrongId
                : undefined,
        spokenTranscript: answer.kind === 'speech' ? answer.transcript : undefined,
        reactionLatencyMs: latency,
      });

      if (evaluation.isPassed) {
        method.current = answer.kind==='speech' ? answer.selectedWords ? 'choice' : undefined :
          answer.kind==='right' && format==='miroir' ? 'number' : 'choice';
        const decision = recordFluidity({ missionId: mission.missionId, wasExerciseFluid: fluid, wasFlash15sPassed: true });
        if (decision.requireReflectiveProofClick) {
          setProofNext('won');
          setPhase('proof');
        } else {
          setCelebrating(true);
          setPhase('won');
        }
        return;
      }

      if (evaluation.isReflexClickBlockedUnder2s) {
        setPhase('pause');
        return;
      }

      // Erreur après réflexion : on garde tout, on explique, on laisse réessayer.
      misses.current += 1;
      remember('focus');
      if (triedKeys?.length) setTried((current) => new Set([...current, ...triedKeys]));
      recordFluidity({ missionId: mission.missionId, wasExerciseFluid: fluid, wasFlash15sPassed: false });
      const feedback = agent && answer.kind === 'option' && mission.flashValidation15s.options.find(o => o.id === answer.optionId)?.feedback;
      setExplanation(feedback || cleanFocusExplanation(evaluation.feedbackMessage));
      setPhase('focus');
    },
    [phase, options, challenge, recordFluidity, fluid, mission, agent, remember, format]
  );

  // Après le Focus éclair : si le désétayage l'a demandé (quadrant 2), un micro-arrêt réflexif
  // précède le nouvel essai ; sinon on réessaie tout de suite.
  const afterFocus = () => {
    remember('ask');
    const needsProof = usePrecepteurStore.getState().lastAntiSpoonfeedingDecision?.requireReflectiveProofClick;
    setProofNext('ask');
    setPhase(needsProof ? 'proof' : 'ask');
  };

  /** Garde la réussite avec la progression. `passFlashValidation15s` marque la mission active : on s'assure que c'est la bonne. */
  const lockPassed = useCallback(() => {
    const state = usePrecepteurStore.getState();
    if (state.activeMissionId !== mission.missionId) state.selectMissionFromHold(mission.missionId);
    usePrecepteurStore.getState().passFlashValidation15s();
  }, [mission.missionId]);

  // Dès que le tampon apparaît, la réussite est gardée (et comptée au journal des parents, une seule fois) : l'enfant qui
  // quitte ou recharge avant « Je continue » ne refait pas le défi, et le journal ne le compte pas deux fois.
  useEffect(() => {
    if (phase !== 'won' || wonRecorded.current) return;
    wonRecorded.current = true;
    if (usePrecepteurStore.getState().flashValidationPassedMap[mission.missionId]) return;
    recordFlashPassed(mission.subjectBridgeColor, misses.current === 0, scope);
    if (step) scheduleTransfer(mission, misses.current > 0,new Date(),method.current);
    lockPassed();
    onWonRef.current?.();
  }, [phase, mission, scope, step, lockPassed]);

  const finish = () => {
    // Sécurité : la réussite est déjà gardée depuis l'apparition du tampon.
    if (!usePrecepteurStore.getState().flashValidationPassedMap[mission.missionId]) lockPassed();
    onPassed();
  };

  const view = {
    challenge,
    mission,
    prompt,
    options,
    tried,
    locked: phase !== 'ask',
    onAnswer: submit,
  };

  const transition = { duration: motionTokens.base };
  const enter = motionTokens.calm ? false : { opacity: 0, y: 8 };

  return (
    <section aria-labelledby="flash-titre" className="flash-stage space-y-4">
      <header className="space-y-1.5">
        {phase === 'ask' && (
          <Chip tone="wax" icon={<Zap />} wrap>
            {agent ? mission.flashValidation15s.formatLabel : FORMAT_META[format].name}
          </Chip>
        )}
        <h2 id="flash-titre" className="text-[1.55rem] text-ink sm:text-[1.75rem]">
          {byAge({
            explorateur: 'Une petite question !',
            aventurier: hasOutput ? 'Un Défi Flash avant la correction' : 'Un Défi Flash pour finir',
            pilote: 'Défi Flash',
          })}
        </h2>
        <p className="text-[0.95rem] text-ink-soft">
          {scope === 'method'
            ? 'Une question rapide pour t’entraîner à relire. Ce défi ne vérifie pas les réponses de ton devoir.'
            : byAge({
                explorateur: 'C’est le Défi Flash : une question rapide pour voir ce que tu as retenu.',
                aventurier: 'Une question rapide pour vérifier ce que tu as retenu.',
                pilote: 'Une question rapide pour vérifier ce que tu as retenu.',
              })}
        </p>
      </header>

      <div aria-live="polite">
        <AnimatePresence mode="wait" initial={false}>
          {phase === 'ask' || phase === 'pause' ? (
            <motion.div key="ask" initial={enter} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={transition} className="space-y-3">
              {phase === 'pause' ? <PauseNote /> : null}
              {format === 'miroir' ? <MirrorFormat {...view} choicesShown={resume?.choicesShown} onShowChoices={revealChoices} /> : format === 'secret' ? <SecretFormat {...view} /> : <TrapFormat {...view} />}
            </motion.div>
          ) : phase === 'focus' ? (
            <motion.div key="focus" initial={enter} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={transition}>
              <FocusEclairCard memory={memory} explanation={explanation} onRetry={afterFocus} />
            </motion.div>
          ) : phase === 'proof' ? (
            <motion.div key="proof" initial={enter} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={transition}>
              <ProofStop
                words={proofWords}
                beforeRetry={proofNext === 'ask'}
                onContinue={() => {
                  if (proofNext === 'won') setCelebrating(true);
                  setPhase(proofNext);
                }}
              />
            </motion.div>
          ) : (
            <motion.div key="won" initial={enter} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={transition}>
              <WonCard hasOutput={hasOutput} memory={memory} recap={recap} onContinue={finish} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {phase === 'ask' ? (
        <SelectedFlashText
          key={`${mission.missionId}:${challenge.id}`}
          display={{
            mission,
            challengeId: challenge.id,
            format,
            // Exact expression rendered by TrapFormat; its answer segments are excluded.
            text: format === 'piege' ? (buildTrapSentence(challenge)?.intro || prompt) : prompt,
          }}
          onEngage={engageSelection}
        />
      ) : null}

      <Celebrate
        show={celebrating}
        onDone={stopCelebrating}
        message={byAge({ explorateur: 'Bravo !', aventurier: 'Défi réussi !', pilote: 'Validé' })}
      />
    </section>
  );
}
