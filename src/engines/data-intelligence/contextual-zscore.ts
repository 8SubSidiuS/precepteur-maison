/**
 * [TOME 7 PILIER 2 & PILIER 5] Normalisateur Bayésien Situationnel & Désambiguïsation Clinique (4 Cas)
 * Calcule Z_contextuel(x_t | C(t)) = (x_t - mu_l’enfant(C(t))) / sigma_l’enfant(C(t))
 * et désambiguïse un signal brut (ex: TTFK élevé + Backspaces) en diagnostic causal réel :
 * - Cas A : Fatigue neuromusculaire des doigts post-escalade (cerveau frais -> Voix + Briques, zéro baisse de maîtrise)
 * - Cas B : Dette Exécutive Scolaire / Mode Bivouac (SEDS élevé après 6h de cours -> Mode Bivouac)
 * - Cas C : Surcharge visuo-spatiale liée à la fiche enseignant (TCLI élevé + essuie-glace souris -> Loupe d'isolation)
 * - Cas D : Vrai obstacle épistémologique sur la notion scolaire (énergie haute + énoncé épuré -> premier indice ouvert d'emblée
 *   + Écho J+3 quand une leçon du Précepteur couvre la notion)
 * Respecte strictement la Quarantaine Statistique ("Journée Hors-Piste" — Tome 7 Section 5.2).
 */

import type { SituationalContextVectorCt } from './context-vector-ct';

export type ContextualClinicalDiagnosisType =
  | 'CAS_A_FATIGUE_MOTRICE_POST_ESCALADE'
  | 'CAS_B_DETTE_EXECUTIVE_SCOLAIRE_BIVOUAC'
  | 'CAS_C_SURCHARGE_VISUO_SPATIALE_FICHE_PROF'
  | 'CAS_D_OBSTACLE_CONCEPTUEL_CIBLE'
  | 'ETAT_FLUIDE_NOMINAL';

/**
 * Ce que le Précepteur a vraiment mesuré pendant une séance. Une mesure absente reste absente (`undefined`) : le moteur n'invente ni un
 * temps de démarrage ni un nombre de fautes, et n'écrit aucun chiffre qu'il n'a pas reçu. Sans mesure, il juge d'après le contexte déclaré
 * (sport, journée chargée, énoncé dense) et le dit sans chiffre de séance.
 */
export interface TelemetryObservationSample {
  ttfkMs?: number;
  /**
   * D'où vient `ttfkMs` pour un vrai profil : la médiane des temps de démarrage de ce nombre d'étapes réussies de la soirée
   * (relevés par le journal, voir `stores/journalTtfk.ts`). Absent d'une mesure ponctuelle (la démonstration, les tests).
   */
  ttfkStepCount?: number;
  /**
   * La référence propre à l'enfant (ms) : sa médiane des 4 dernières semaines, quand le journal en a assez pour la connaître.
   * Absente, la référence est la valeur générale `DEFAULT_TTFK_REFERENCE_MS`.
   */
  ttfkReferenceMs?: number;
  backspaceMotorNeighborCount?: number;
  backspaceSemanticBurstCount?: number;
  pointerWiperSweeps?: number;
  vocalPitchDeltaPct?: number; // ex: +12% (joyeux/alerte) ou -18% (épuisé)
}

/** Une mesure reçue : un nombre fini (jamais négatif), sinon `null` (absente, `NaN`, `Infinity`). */
export function measuredValue(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : null;
}

export interface ContextualSenseMakingVerdict {
  diagnosisType: ContextualClinicalDiagnosisType;
  /** 0 quand le temps de démarrage n'a pas été mesuré (voir `ttfkMeasured`). */
  ttfkContextualZScore: number;
  /** Faux quand aucun temps de démarrage n'a été reçu : le Z-score n'est alors pas une mesure. */
  ttfkMeasured?: boolean;
  shouldPenalizeAcademicMastery: boolean;
  shouldScheduleEchoJ3: boolean;
  isQuarantineProtected: boolean;
  workspaceMutationDirective:
    | 'MUTATE_TO_VOICE_AND_MAGNETIC_BRICKS'
    | 'MUTATE_TO_BIVOUAC_LOW_CONSUMPTION'
    | 'MUTATE_TO_VISUAL_ISOLATION_LOUPE'
    | 'ACTIVATE_CONCEPTUAL_METAPHOR_SCAFFOLD'
    | 'KEEP_CURRENT_WORKSPACE';
  whyTraceParent: string;
  whyTraceChild: string;
}

/** Référence générale du temps de démarrage (5,2 s), tant que le journal ne connaît pas le rythme habituel de l'enfant. */
export const DEFAULT_TTFK_REFERENCE_MS = 5200;

/**
 * Calcule l'espérance mu(C(t)) et l'écart-type sigma(C(t)) du TTFK de l’enfant
 * conditionnellement à son contexte situationnel C(t). `referenceMs` : le rythme habituel de l'enfant quand on le connaît
 * (sa médiane des 4 dernières semaines) ; sinon la référence générale.
 */
export function computeContextualTtfkBaseline(
  ct: SituationalContextVectorCt,
  referenceMs?: number | null
): {
  expectedMeanTtfkMs: number;
  expectedStdTtfkMs: number;
} {
  let mean = measuredValue(referenceMs) || DEFAULT_TTFK_REFERENCE_MS;
  const safeMotorFatigue = Number.isFinite(ct?.postPhysicalActivity?.expectedMotorFatigue)
    ? Math.max(0, ct.postPhysicalActivity.expectedMotorFatigue)
    : 0;
  const safeSeds = Number.isFinite(ct?.schoolExecutiveDebtSeds)
    ? Math.max(0, ct.schoolExecutiveDebtSeds)
    : 0;
  const safeTcli = Number.isFinite(ct?.extrinsicDocumentLoadTcli)
    ? Math.max(0, ct.extrinsicDocumentLoadTcli)
    : 0;

  if (ct?.postPhysicalActivity?.active) {
    mean += safeMotorFatigue * 6500;
  }
  mean += safeSeds * 5500;
  mean += safeTcli * 4000;
  if (ct?.energyCheckin === 'BIVOUAC_LOW') {
    mean += 3500;
  }

  const std = Math.max(2200, mean * 0.28);
  return {
    expectedMeanTtfkMs: Math.round(mean),
    expectedStdTtfkMs: Math.round(std),
  };
}

/**
 * Désambiguïse un signal télémétrique brut grâce au Vecteur de Contexte Situationnel C(t)
 * et génère la décision d'auto-évolution d'interface ainsi que la Why-Trace Glass-Box (Tome 7).
 */
export function disambiguateTelemetryWithContext(
  sample: TelemetryObservationSample,
  ct: SituationalContextVectorCt,
  options?: { isQuarantinedOutlier?: boolean }
): ContextualSenseMakingVerdict {
  const isQuarantined = Boolean(options?.isQuarantinedOutlier);
  const measuredTtfk = measuredValue(sample.ttfkMs);
  const measuredNeighbors = measuredValue(sample.backspaceMotorNeighborCount);
  const measuredBursts = measuredValue(sample.backspaceSemanticBurstCount);
  const measuredWipers = measuredValue(sample.pointerWiperSweeps);
  const measuredPitch =
    typeof sample.vocalPitchDeltaPct === 'number' && Number.isFinite(sample.vocalPitchDeltaPct) ? sample.vocalPitchDeltaPct : null;
  const safeTtfkMs = measuredTtfk ?? 0;
  const safeNeighborCount = measuredNeighbors ?? 0;
  const safeSemanticBurstCount = measuredBursts ?? 0;
  const safeWiperSweeps = measuredWipers ?? 0;

  const ownReferenceMs = measuredValue(sample.ttfkReferenceMs) || null;
  const { expectedMeanTtfkMs, expectedStdTtfkMs } = computeContextualTtfkBaseline(ct, ownReferenceMs);
  // Sans temps de démarrage mesuré, il n'y a pas de Z-score : 0, et `ttfkMeasured` le dit.
  const zScore =
    measuredTtfk === null
      ? 0
      : Number(((measuredTtfk - expectedMeanTtfkMs) / Math.max(1, expectedStdTtfkMs)).toFixed(2));
  const signedZ = `${zScore >= 0 ? '+' : ''}${zScore}`;
  const ttfkFigure =
    measuredTtfk === null ? null : `TTFK de ${(measuredTtfk / 1000).toFixed(1)}s (Z-score contextuel = ${signedZ})`;
  // D'où vient le temps de démarrage d'un vrai profil, dit sans détour : la médiane des étapes de la soirée, et ce à quoi elle est
  // comparée (le rythme habituel de l'enfant, ou la valeur générale tant que le journal n'en sait pas assez).
  const seconds = (ms: number) => (ms / 1000).toFixed(1).replace('.', ',');
  const stepCount = typeof sample.ttfkStepCount === 'number' && sample.ttfkStepCount >= 1 ? Math.floor(sample.ttfkStepCount) : null;
  const ttfkBasis =
    measuredTtfk === null || stepCount === null
      ? ''
      : ` C’est le temps du milieu, sur ${stepCount} étapes de ce soir : une fois sur deux, le départ a été plus rapide. ${
          ownReferenceMs !== null
            ? `D’habitude, sur les 4 dernières semaines, il est de ${seconds(ownReferenceMs)} s`
            : `Il est comparé à ${seconds(DEFAULT_TTFK_REFERENCE_MS)} s, un temps fixé d’avance. Il n’y a pas encore assez d’étapes pour connaître le rythme habituel de l’enfant`
        }.`;

  const totalBackspaces = safeNeighborCount + safeSemanticBurstCount;
  const motorNeighborRatio =
    totalBackspaces > 0 ? safeNeighborCount / totalBackspaces : 0;

  const isVocalExhausted = measuredPitch !== null && measuredPitch <= -12;

  const quarantineSuffix = isQuarantined
    ? ' Cette soirée est mise de côté : elle ne compte pas dans les moyennes et ne change aucun réglage.'
    : '';
  const common = { ttfkContextualZScore: zScore, ttfkMeasured: measuredTtfk !== null, isQuarantineProtected: isQuarantined };

  // Rien n'a été mesuré de ce qui juge la journée (démarrage, effacements, voix) : le contexte déclaré décide, sans chiffre de séance.
  const nothingMeasuredOnTheDay = measuredTtfk === null && measuredBursts === null && measuredPitch === null;

  // CAS B PRIORITAIRE SI BIVOUAC EXPLICITE OU ÉPUISEMENT EXÉCUTIF SÉVÈRE (Prosodie atonique <= -12% ou SEDS >= 0.72)
  if (
    ct.energyCheckin === 'BIVOUAC_LOW' ||
    (ct.schoolExecutiveDebtSeds >= 0.72 &&
      (safeSemanticBurstCount >= 1 || safeTtfkMs > 12000 || isVocalExhausted || nothingMeasuredOnTheDay))
  ) {
    return {
      diagnosisType: 'CAS_B_DETTE_EXECUTIVE_SCOLAIRE_BIVOUAC',
      ...common,
      shouldPenalizeAcademicMastery: false,
      shouldScheduleEchoJ3: false,
      workspaceMutationDirective: 'MUTATE_TO_BIVOUAC_LOW_CONSUMPTION',
      whyTraceParent: `🔍 [Cas B — Dette Exécutive Scolaire / Mode Bivouac] ${
        // La vraie cause, et elle seule : une « fatigue déclarée (journée légère) » se contredisait.
        ct.energyCheckin === 'BIVOUAC_LOW' ? 'Fatigue déclarée' : `SEDS = ${ct.schoolExecutiveDebtSeds}`
      }${isVocalExhausted ? `, prosodie ${measuredPitch}%` : ''} : ce soir, le travail avance par petites étapes, avec plus d’aide.${quarantineSuffix}`,
      // Les mots que l'enfant lit vraiment sont ceux de `ui/mission/mirror.ts` : le parent lit ici la même phrase.
      whyTraceChild: 'On peut avancer tout doucement, une petite étape à la fois. Tu peux demander une pause.',
    };
  }

  // CAS A : Retour d'escalade ou forte proportion de fautes de voisinage clavier avec voix alerte (non épuisée).
  // Sans compte de fautes mesuré, le sport déclaré suffit : rien ne dit que les doigts vont bien.
  const motorContextDeclared = ct.postPhysicalActivity.active || ct.postPhysicalActivity.expectedMotorFatigue >= 0.6;
  if (
    motorContextDeclared &&
    !isVocalExhausted &&
    (measuredNeighbors === null || (safeNeighborCount >= 4 && motorNeighborRatio >= 0.65))
  ) {
    const observed = [ttfkFigure, measuredNeighbors === null ? null : `${safeNeighborCount} fautes de voisinage clavier AZERTY`]
      .filter((part): part is string => part !== null)
      .join(' avec ');
    const what = observed
      ? `${observed}, après le sport.`
      : 'Activité sportive déclarée juste avant la séance : les doigts sont peut-être fatigués. Rien n’a été mesuré pendant la séance.';
    return {
      diagnosisType: 'CAS_A_FATIGUE_MOTRICE_POST_ESCALADE',
      ...common,
      shouldPenalizeAcademicMastery: false,
      shouldScheduleEchoJ3: false,
      workspaceMutationDirective: 'MUTATE_TO_VOICE_AND_MAGNETIC_BRICKS',
      whyTraceParent: `🔍 [Cas A — Fatigue Motrice Isolée] ${what}${ttfkBasis} Cela ne dit rien de la compréhension. Pour répondre, l’enfant peut parler ou toucher des étiquettes au lieu de taper.${quarantineSuffix}`,
      whyTraceChild: 'Je t’ouvre la voix et les étiquettes à cliquer. Tu peux aussi continuer au clavier si tu préfères.',
    };
  }

  // CAS C : Fiche enseignant visuellement dense (TCLI >= 0.70 avec friction/balayage) ou essuie-glace oculaire marqué (>= 4).
  // Sans temps ni balayage mesurés, la densité de la fiche (calculée sur l'énoncé lui-même) suffit.
  if (
    (ct.extrinsicDocumentLoadTcli >= 0.7 &&
      (safeTtfkMs > 8000 || safeWiperSweeps >= 2 || (measuredTtfk === null && measuredWipers === null))) ||
    safeWiperSweeps >= 4
  ) {
    // Ce qui a déclenché la règle : l'énoncé chargé, les allers-retours du pointeur, ou les deux. Un énoncé court ne se dit pas « difficile ».
    // « Énoncé très chargé » seul ne disait pas de quel énoncé on parle : celui du devoir.
    const sweeps = `${safeWiperSweeps} allers-retours`;
    const seen =
      ct.extrinsicDocumentLoadTcli >= 0.7
        ? `L’énoncé du devoir contient beaucoup de texte et de consignes${safeWiperSweeps >= 2 ? `, et la souris y a fait ${sweeps}` : ''}`
        : `La souris a fait ${sweeps} sur l’énoncé du devoir`;
    return {
      diagnosisType: 'CAS_C_SURCHARGE_VISUO_SPATIALE_FICHE_PROF',
      ...common,
      shouldPenalizeAcademicMastery: false,
      shouldScheduleEchoJ3: false,
      workspaceMutationDirective: 'MUTATE_TO_VISUAL_ISOLATION_LOUPE',
      whyTraceParent: `🔍 [Cas C — Surcharge Visuo-Spatiale du Support] ${seen}. À l’écran, seule la question en cours reste bien visible.${quarantineSuffix}`,
      whyTraceChild: 'L’énoncé contient plusieurs questions. Je t’en montre une seule à la fois. Tu peux toujours ouvrir l’énoncé complet.',
    };
  }

  // CAS D : Énergie bonne, support épuré, mais Z-score contextuel élevé (>= +1.8) ou effacements sémantiques (>= 2)
  if (zScore >= 1.8 || safeSemanticBurstCount >= 2) {
    // Le démarrage n'est en cause que s'il dépasse le seuil ; sinon, ce sont les effacements, et un démarrage « conforme » ne s'accuse pas.
    const slowStart = measuredTtfk !== null && zScore >= 1.8;
    const obstacle = slowStart
      ? `${seconds(measuredTtfk)} s pour démarrer (Z-score TTFK = ${signedZ}).${ttfkBasis}`
      : `${safeSemanticBurstCount} effacements de mots entiers pendant la séance.`;
    return {
      diagnosisType: 'CAS_D_OBSTACLE_CONCEPTUEL_CIBLE',
      ...common,
      // Si la séance est en Quarantaine Statistique ("Journée Hors-Piste"), aucune pénalité ni mise à jour des seuils !
      shouldPenalizeAcademicMastery: !isQuarantined,
      shouldScheduleEchoJ3: !isQuarantined,
      workspaceMutationDirective: 'ACTIVATE_CONCEPTUAL_METAPHOR_SCAFFOLD',
      // Ni l'énergie ni la charge de la journée : pour un vrai profil, elles viennent d'un emploi du temps posé d'office (« journée chargée » un
      // dimanche), que personne n'a déclaré.
      // Ce que l'écran de l'enfant fait vraiment : un premier indice est ouvert d'emblée (`mission/directives.ts`). L'écho de 20 secondes
      // n'est programmé que si une leçon du Précepteur couvre la notion (`ui/mission-end/lesson-echoes.ts`) : il n'invente aucune question.
      whyTraceParent: `🔍 [Cas D — Vrai Obstacle Épistémologique] ${obstacle} ${
        isQuarantined
          ? 'Un premier indice est déjà ouvert pour aider l’enfant. Cette soirée est mise de côté : elle ne compte pas dans les moyennes, et aucune question éclair n’est prévue.'
          : 'La difficulté vient peut-être de la notion elle-même. Un premier indice est déjà ouvert. Si une leçon de Précepteur explique cette notion, une question éclair sera posée dans 3 jours.'
      }`,
      whyTraceChild: 'Ce passage demande de réfléchir. Voici un coup de pouce pour commencer.',
    };
  }

  return {
    diagnosisType: 'ETAT_FLUIDE_NOMINAL',
    ...common,
    shouldPenalizeAcademicMastery: false,
    shouldScheduleEchoJ3: false,
    workspaceMutationDirective: 'KEEP_CURRENT_WORKSPACE',
    whyTraceParent:
      measuredTtfk === null
        ? `✅ [Fluidité Nominale] Aucun contexte inhabituel déclaré et aucune mesure de démarrage cette séance. Sanctuarisation du Flow actif.${quarantineSuffix}`
        : `✅ [Fluidité Nominale] Z-score contextuel = ${signedZ} (parfaitement aligné avec le contexte C(t)). Sanctuarisation du Flow actif.${ttfkBasis}${quarantineSuffix}`,
    whyTraceChild: '🧗‍♀️ Belle grimpe fluide ! Continue sur ta lancée.',
  };
}
