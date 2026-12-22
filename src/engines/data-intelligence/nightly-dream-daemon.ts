/**
 * Jalon 6 — Démon Nocturne « Le Rêve Consolidateur du Précepteur » (02h00 serveur)
 * (`NightlyConsolidationDaemon` — Tome 7 §4.2)
 *
 * Exécute le pipeline nocturne en 4 phases :
 * 1. Phase 1 — Replay Critique & Calcul du PEPS (*Prompt Educational Performance Score*) :
 *    $$\text{PEPS}(\text{Message\_IA}_i) = w_1 \cdot \mathbb{I}(\text{Déblocage réussi}) - w_2 \cdot Z_{\text{contextuel}}(\text{TTFK}_{i+1}) - w_3 \cdot \mathbb{I}(\text{Clic } F2 \text{ Reformule})$$
 * 2. Phase 2 — Réécriture Auto-Évolutive du « Génome Pédagogique » (`learner_genome.json`) :
 *    Versionnée sous Git avec `Why-Trace` double (Vue Parent + Vue Enfant).
 *    Bloquée automatiquement si la séance est marquée `OUTLIER_QUARANTINED` (Journée Hors-Piste)
 *    ou si le Gel d'Autonomie est actif.
 * 3. Phase 3 — Forgeron Prédictif du Lendemain ($J+1$) :
 *    Croise le SEDS de $J+1$, les devoirs en Pré-Embarquement, le Radar d'Horizon et les Échos de 20s dus.
 * 4. Phase 4 — Génération des objets d'audit Glass-Box (`WhyTraceGlassBox`).
 *
 * Ce que ce démon est, aujourd'hui : un contrôle de bon fonctionnement. Le serveur n'a aucune donnée de tours d'un enfant (les
 * échanges vivent sur l'appareil) : la route `/api/nightly-dream` rejoue les échantillons intégrés et jette le résultat, et la
 * simulation du profil de démonstration fait de même. Aucun rêve ne tourne pour un vrai profil : le rapport (`isSimulation`) ne
 * décrit jamais les soirées d'un enfant, et ses valeurs d'exemple (échanges, plan du lendemain, explications) ne sont pas les siennes.
 */

import {
  PromptPepsEvaluationSchema,
  WhyTraceGlassBoxSchema,
  type PromptPepsEvaluation,
  type WhyTraceGlassBox,
} from '@/ai/schemas/why-trace.schema';
import {
  createNightlyConsolidatedGenomeVersion,
  getInitialValidatedGenome,
  type PedagogicalGenome,
} from '@/ai/genome-loader';

export interface PromptTurnReplaySample {
  promptTurnId: string;
  subject: string;
  promptExcerptFr: string;
  metaphorUsed: string | null;
  didUnlockChildWithin30s: boolean;
  nextTurnContextualTtfkZScore: number;
  didTriggerF2ReformulateClick: boolean;
  wordCount?: number;
  ttfkAfterTurnMs?: number;
}

/**
 * Le plan du lendemain. Le serveur n'a aucune donnée d'un enfant (ni ses devoirs, ni son radar, ni ses échos) : ce plan est TOUJOURS
 * un plan d'exemple, écrit une fois pour toutes, jamais le plan d'une vraie soirée.
 */
export interface NextDayPredictiveForgePlan {
  targetDateLabelFr: string;
  predictedSedsTomorrow: number;
  preOnboardedHomeworkCount: number;
  dueEcho20sChallengeTitleFr: string;
  dueHorizonStopoverTitleFr: string;
  selectedEpisodicHookFr: string;
  planAHighEnergySummaryFr: string;
  planBBivouacSummaryFr: string;
}

export interface NightlyDreamRunReport {
  /** Le moment où le rêve a tourné (jamais une date écrite d'avance). */
  runTimestampIso: string;
  /**
   * Vrai quand les échanges relus sont les échantillons intégrés (`PRESET_REPLAY_TURNS_SAMPLES`), comme dans la simulation de la
   * démonstration : les échanges, leurs scores, le plan du lendemain et les explications sont alors des exemples, pas ceux d'un
   * enfant. Un rapport enregistré avant ce champ vient de la même simulation : on le lit comme tel (`isSimulation !== false`).
   */
  isSimulation?: boolean;
  quarantineBlockedMutation: boolean;
  autonomyFreezeBlockedMutation: boolean;
  replayedTurnsCount: number;
  averagePepsScore: number;
  pepsEvaluations: PromptPepsEvaluation[];
  gitCommitHash: string;
  gitCommitMessage: string;
  nextDayForgePlan: NextDayPredictiveForgePlan;
  generatedWhyTraces: WhyTraceGlassBox[];
  mutatedGenome?: PedagogicalGenome;
}

export const PRESET_REPLAY_TURNS_SAMPLES: PromptTurnReplaySample[] = [];

/**
 * Calcule le score PEPS (*Prompt Educational Performance Score*, Tome 7 §4.2 Phase 1) :
 * $$\text{PEPS}(\text{Message\_IA}_i) = w_1 \cdot \mathbb{I}(\text{Déblocage réussi}) - w_2 \cdot Z_{\text{contextuel}}(\text{TTFK}_{i+1}) - w_3 \cdot \mathbb{I}(\text{Clic } F2 \text{ Reformule})$$
 * avec $w_1 = 1.0$, $w_2 = 0.35$, $w_3 = 0.9$.
 */
export function computePromptPepsScore(
  turn: PromptTurnReplaySample
): PromptPepsEvaluation {
  const w1 = 1.0;
  const w2 = 0.35;
  const w3 = 0.9;

  const trimmedExcerpt = (turn.promptExcerptFr ?? '').trim();
  const inferredWordCount =
    typeof turn.wordCount === 'number' && Number.isFinite(turn.wordCount)
      ? Math.max(0, turn.wordCount)
      : trimmedExcerpt.length > 0
      ? trimmedExcerpt.split(/\s+/).length
      : 0;
  const isDegenerateEmptyTurn = inferredWordCount === 0 || trimmedExcerpt.length < 3;

  const safeTtfkMs =
    turn.ttfkAfterTurnMs !== undefined && Number.isFinite(turn.ttfkAfterTurnMs)
      ? Math.max(0, turn.ttfkAfterTurnMs)
      : undefined;

  const effectiveUnlock = isDegenerateEmptyTurn
    ? false
    : safeTtfkMs !== undefined && safeTtfkMs > 30000
    ? false
    : Boolean(turn.didUnlockChildWithin30s);

  const safeZScore = Number.isFinite(turn.nextTurnContextualTtfkZScore)
    ? Math.max(-4, Math.min(5, turn.nextTurnContextualTtfkZScore))
    : 0;

  const unlockTerm = effectiveUnlock ? w1 : 0;
  const zTerm = w2 * safeZScore;
  const f2Penalty = turn.didTriggerF2ReformulateClick ? w3 : 0;

  const rawPeps = isDegenerateEmptyTurn ? -0.5 - f2Penalty : unlockTerm - zTerm - f2Penalty;
  const clampedPeps = Number(Math.max(-2, Math.min(2, rawPeps)).toFixed(2));

  let verdict: PromptPepsEvaluation['verdict'] = 'NEUTRAL_ACCEPTABLE';
  if (clampedPeps >= 0.75) {
    verdict = 'HIGH_LEVERAGE_KEEP';
  } else if (clampedPeps < 0) {
    verdict = 'COUNTER_PRODUCTIVE_DEPRECATE';
  }

  const safeTurnId =
    typeof turn.promptTurnId === 'string' && turn.promptTurnId.trim().length > 0
      ? turn.promptTurnId.trim()
      : 'turn-fallback-id';
  const safeSubject =
    typeof turn.subject === 'string' && turn.subject.trim().length > 0
      ? turn.subject.trim()
      : 'Général';
  const safeMetaphor =
    typeof turn.metaphorUsed === 'string' && turn.metaphorUsed.trim().length > 0
      ? turn.metaphorUsed.trim()
      : null;

  return PromptPepsEvaluationSchema.parse({
    promptTurnId: safeTurnId,
    subject: safeSubject,
    promptExcerptFr:
      trimmedExcerpt.length >= 3 ? trimmedExcerpt : '[Tour IA vide — 0 mot]',
    metaphorUsed: safeMetaphor,
    didUnlockChildWithin30s: effectiveUnlock,
    nextTurnContextualTtfkZScore: safeZScore,
    didTriggerF2ReformulateClick: Boolean(turn.didTriggerF2ReformulateClick),
    pepsScore: clampedPeps,
    verdict,
  });
}

export const computePromptEfficiencyPeps = computePromptPepsScore;

/**
 * Exécute le pipeline complet du Démon Nocturne « Le Rêve Consolidateur » (02h00).
 */
export function runNightlyConsolidationDaemon(input: {
  isSessionQuarantinedOutlier: boolean;
  isAutonomyFrozenByParent: boolean;
  currentGenomeVersion: number;
  targetGenomeVersion?: number;
  turnsToReplay?: PromptTurnReplaySample[];
  currentGenome?: PedagogicalGenome;
}): NightlyDreamRunReport {
  const turns = input.turnsToReplay ?? PRESET_REPLAY_TURNS_SAMPLES;
  const isSimulation = input.turnsToReplay === undefined;
  const runAt = new Date();
  const runTimestampIso = runAt.toISOString();
  const pepsEvaluations = turns.map(computePromptPepsScore);

  const avgPeps =
    pepsEvaluations.length > 0
      ? Number(
          (
            pepsEvaluations.reduce((acc, p) => acc + p.pepsScore, 0) /
            pepsEvaluations.length
          ).toFixed(2)
        )
      : 0;

  const nextDayForgePlan: NextDayPredictiveForgePlan = {
    targetDateLabelFr: 'Demain',
    predictedSedsTomorrow: 0.68,
    preOnboardedHomeworkCount: 0,
    dueEcho20sChallengeTitleFr:
      'Changer 45 décimètres en mètres',
    dueHorizonStopoverTitleFr:
      'La veille du contrôle sur Athènes : un Défi Flash de 5 minutes',
    selectedEpisodicHookFr:
      'Retrouve un exemple que tu connais déjà.',
    planAHighEnergySummaryFr:
      'Le devoir en 3 étapes, avec un petit défi en plus sur la dernière question.',
    planBBivouacSummaryFr:
      'Des réponses à la voix ou avec des étiquettes, et un début de phrase déjà écrit.',
  };

  const safeCurrentVersion = Number.isFinite(input.currentGenomeVersion)
    ? Math.max(1, Math.trunc(input.currentGenomeVersion))
    : 1;

  const baseGenome = input.currentGenome
    ? {
        ...input.currentGenome,
        version: Number.isFinite(input.currentGenome.version)
          ? Math.max(safeCurrentVersion, Math.trunc(input.currentGenome.version))
          : safeCurrentVersion,
      }
    : {
        ...getInitialValidatedGenome(),
        version: safeCurrentVersion,
      };

  if (input.isSessionQuarantinedOutlier || input.isAutonomyFrozenByParent) {
    const shieldTrace = WhyTraceGlassBoxSchema.parse({
      traceId: `why-shield-${Date.now()}`,
      timestampIso: runTimestampIso,
      decisionCategory: 'STATISTICAL_QUARANTINE_SHIELD',
      triggerTitleFr: input.isSessionQuarantinedOutlier
        ? 'Soirée mise de côté'
        : 'Niveau d’aide bloqué par vous',
      situationalContextSummaryFr: input.isSessionQuarantinedOutlier
        ? 'Cette soirée ne compte pas : elle n’a changé aucun réglage.'
        : 'Tant que le niveau d’aide est bloqué, aucun réglage ne change.',
      parentGlassBoxExplanationFr:
        'Conformément au Tome 7 §5.2, le Rêve Consolidateur de 02h00 a ignoré les traces de cette séance pour ne pas fausser les seuils de désétayage ni le Génome Pédagogique de l’enfant.',
      childMetacognitiveMirrorFr:
        '💡 On avait mis cette soirée en mode Hors-Piste : ton Précepteur a protégé tous tes réglages habituels !',
      supportingMetrics: {
        quarantined: input.isSessionQuarantinedOutlier,
        autonomyFrozen: input.isAutonomyFrozenByParent,
        genomeVersionKept: baseGenome.version,
      },
      reversibleOneClick: true,
    });

    return {
      runTimestampIso,
      isSimulation,
      quarantineBlockedMutation: input.isSessionQuarantinedOutlier,
      autonomyFreezeBlockedMutation: input.isAutonomyFrozenByParent,
      replayedTurnsCount: pepsEvaluations.length,
      averagePepsScore: avgPeps,
      pepsEvaluations,
      gitCommitHash: 'no-op-quarantine-shield',
      gitCommitMessage:
        'chore(genome): Aucun changement (soirée mise de côté ou niveau d’aide bloqué par vous)',
      nextDayForgePlan,
      generatedWhyTraces: [shieldTrace],
      mutatedGenome: baseGenome,
    };
  }

  const nextVersion =
    input.targetGenomeVersion !== undefined && Number.isFinite(input.targetGenomeVersion)
      ? Math.max(1, Math.trunc(input.targetGenomeVersion))
      : baseGenome.version + 1;
  const genomeMutationRecord = createNightlyConsolidatedGenomeVersion(baseGenome, {
    isQuarantinedOutlier: false,
    isAutonomyFrozenByParent: false,
    nextVersionNumber: nextVersion,
  });
  const mutatedGenome = genomeMutationRecord.genomeSnapshot;

  const bestPeps =
    pepsEvaluations.length > 0
      ? Math.max(...pepsEvaluations.map((p) => p.pepsScore))
      : 0;
  const worstPeps =
    pepsEvaluations.length > 0
      ? Math.min(...pepsEvaluations.map((p) => p.pepsScore))
      : 0;

  // Le récit de la trace (le changement de temps oral en Français, le jargon abstrait) est celui des échanges d'exemple intégrés :
  // pour d'autres échanges, on ne dit que ce qui a été calculé.
  const peps = (value: number) => (value >= 0 ? `+${value.toFixed(2)}` : value.toFixed(2));
  const nightlyContext = isSimulation
    ? `Dans les échanges d’exemple, changer le temps de la phrase à voix haute a le mieux marché (score ${peps(bestPeps)}). La question avec trop de mots difficiles a le moins marché (score ${peps(worstPeps)}).`
    : `${pepsEvaluations.length} échange${pepsEvaluations.length > 1 ? 's relus' : ' relu'} : meilleur score ${peps(bestPeps)}, plus faible ${peps(worstPeps)}.`;
  // L'exemple d'une décision en cours de séance : « hier à 18h42 » est la date du récit, jamais une date écrite d'avance.
  const exampleDecisionAt = new Date(runAt);
  exampleDecisionAt.setDate(exampleDecisionAt.getDate() - 1);
  exampleDecisionAt.setHours(18, 42, 10, 0);

  const generatedWhyTraces: WhyTraceGlassBox[] = [
    WhyTraceGlassBoxSchema.parse({
      traceId: `why-nightly-v${nextVersion}`,
      timestampIso: runTimestampIso,
      decisionCategory: 'NIGHTLY_GENOME_MUTATION',
      triggerTitleFr: `Rêve nocturne, version ${nextVersion} : consignes de français et thèmes des exemples`,
      situationalContextSummaryFr: nightlyContext,
      parentGlassBoxExplanationFr: genomeMutationRecord.whyTraceParent,
      childMetacognitiveMirrorFr: genomeMutationRecord.whyTraceChild,
      supportingMetrics: {
        pepsTemporalShift: bestPeps,
        pepsAbstractJargon: worstPeps,
        newGenomeVersion: nextVersion,
      },
      reversibleOneClick: true,
    }),
    WhyTraceGlassBoxSchema.parse({
      traceId: 'why-intra-18h42-voice-bricks',
      timestampIso: exampleDecisionAt.toISOString(),
      decisionCategory: 'INTRA_SESSION_MODALITY_SHIFT',
      triggerTitleFr:
        'À 18h42, Précepteur a proposé de répondre à la voix ou avec des étiquettes',
      situationalContextSummaryFr:
        'C’était un jeudi soir, après l’escalade et une journée chargée.',
      parentGlassBoxExplanationFr:
        'Les capteurs ont relevé 9 fautes de frappe sur des touches AZERTY voisines en 40 secondes alors que le raisonnement oral de l’enfant était 100 % juste. Le système a isolé la fatigue musculaire des doigts pour protéger sa motivation.',
      childMetacognitiveMirrorFr:
        '💡 J’ai vu que tes doigts avaient bien grimpé cet après-midi ! On passe en mode vocal pour que ton cerveau puisse aller à toute vitesse sans être ralenti par le clavier.',
      supportingMetrics: {
        sedsIndex: 0.78,
        neighborBackspaces40s: 9,
        oralAccuracyPct: 100,
      },
      reversibleOneClick: true,
    }),
  ];

  return {
    runTimestampIso,
    isSimulation,
    quarantineBlockedMutation: false,
    autonomyFreezeBlockedMutation: false,
    replayedTurnsCount: pepsEvaluations.length,
    averagePepsScore: avgPeps,
    pepsEvaluations,
    // Aucun commit n'existe derrière ce rapport : un faux condensé de commit pourrait être pris pour un vrai.
    gitCommitHash: `simulation-v${nextVersion}`,
    gitCommitMessage: genomeMutationRecord.commitTitle,
    nextDayForgePlan,
    generatedWhyTraces,
    mutatedGenome,
  };
}
