/**
 * [TOME 3 & TOME 7 PILIER 1 §1.1 & §2.3]
 * Analyseur Prosodique & Psycholinguistique Local (Zéro stockage d'audio brut) :
 * - Ratio Pauses Pleines ("euh...", "attends...") vs Pauses Silencieuses Sèches :
 *   une pause pleine = recherche active en mémoire de travail (INTERDICTION d'interrompre l'enfant !)
 * - Dynamique Prosodique F0 (Pitch) & Débit syllabique (WPM) :
 *   hausse de F0 (+10%) = déclic dopaminergique vs voix monocorde atonique (<= -12%) = épuisement exécutif
 * - Marqueurs d'incertitude épistémique ("peut-être", "au hasard") vs Connecteurs causaux ("donc", "parce que", "puisque")
 *   -> détecte la "Maîtrise Fragile" sur une réponse pourtant juste et programme automatiquement un Écho J+3.
 */

export type ProsodicCognitiveState =
  | 'DOPAMINERGIC_BREAKTHROUGH'
  | 'ACTIVE_MEMORY_SEARCH_DO_NOT_INTERRUPT'
  | 'FRAGILE_MASTERY_ECHO_J3'
  | 'ATONIC_EXECUTIVE_EXHAUSTION'
  | 'CONFIDENT_CAUSAL_REASONING';

export interface ProsodicAndLinguisticVector {
  speechRateWpm: number;
  filledPauseRatio: number; // [0.0 - 1.0] ratio pauses pleines ("euh...") / total pauses
  pitchF0DeltaPct: number; // Variation vs baseline personnelle (ex: +14% ou -18%)
  epistemicHedgeCount: number;
  causalConnectorCount: number;
  detectedHedges: string[];
  detectedCausalConnectors: string[];
  cognitiveState: ProsodicCognitiveState;
  doNotInterruptActiveSearch: boolean;
  shouldScheduleFragileEchoJ3: boolean;
  clinicalInterpretation: string;
}

const EPISTEMIC_HEDGES_LIST: Array<{ label: string; regex: RegExp }> = [
  { label: 'peut-être', regex: /(?:^|[^\p{L}\p{N}])peut[-\s]?[êe]tre(?=$|[^\p{L}\p{N}])/giu },
  { label: 'au hasard', regex: /(?:^|[^\p{L}\p{N}])au\s+hasard(?=$|[^\p{L}\p{N}])/giu },
  { label: 'je crois', regex: /(?:^|[^\p{L}\p{N}])je\s+crois(?=$|[^\p{L}\p{N}])/giu },
  { label: 'on dirait', regex: /(?:^|[^\p{L}\p{N}])on\s+dirait(?=$|[^\p{L}\p{N}])/giu },
  { label: 'ça doit être', regex: /(?:^|[^\p{L}\p{N}])[cç]a\s+doit\s+[êe]tre(?=$|[^\p{L}\p{N}])/giu },
  { label: 'pas sûr(e)', regex: /(?:^|[^\p{L}\p{N}])pas\s+s[ûu]re?(?=$|[^\p{L}\p{N}])/giu },
  { label: 'je ne sais pas', regex: /(?:^|[^\p{L}\p{N}])(?:je\s+(?:ne\s+)?|j['’]\s*)sais\s+pas(?:\s+trop)?(?=$|[^\p{L}\p{N}])/giu },
];

const CAUSAL_CONNECTORS_LIST: Array<{ label: string; regex: RegExp }> = [
  { label: 'parce que', regex: /(?:^|[^\p{L}\p{N}])parce\s+qu(?:e(?=$|[^\p{L}\p{N}])|['’])/giu },
  { label: 'puisque', regex: /(?:^|[^\p{L}\p{N}])puisqu(?:e(?=$|[^\p{L}\p{N}])|['’])/giu },
  { label: 'donc', regex: /(?:^|[^\p{L}\p{N}])donc(?=$|[^\p{L}\p{N}])/giu },
  { label: 'car', regex: /(?:^|[^\p{L}\p{N}])car(?=$|[^\p{L}\p{N}])/giu },
  { label: 'comme', regex: /(?:^|[^\p{L}\p{N}])comme(?=$|[^\p{L}\p{N}])/giu },
  { label: 'grâce à', regex: /(?:^|[^\p{L}\p{N}])gr[âa]ce\s+[àa](?=$|[^\p{L}\p{N}])/giu },
];

const FILLED_PAUSES_REGEX = /(?:^|[^\p{L}\p{N}])(?:euh+|heu+|hum+|hmm+|ben|bah|attends|voyons)(?=$|[^\p{L}\p{N}])/giu;

/**
 * Extrait localement le vecteur prosodique et psycholinguistique d'un tour vocal ou dicté.
 */
export function analyzeVocalProsodyAndLinguistics(params: {
  transcript: string;
  durationSeconds?: number;
  silentPauseDurationMs?: number;
  pitchF0Hz?: number;
  baselinePitchF0Hz?: number; // Baseline 11 ans ~ 235 Hz
  isAnswerAcademicallyCorrect?: boolean;
}): ProsodicAndLinguisticVector {
  const cleanText = params.transcript.trim();
  const words = cleanText.match(/[\p{L}\p{N}]+(?:['’.,-][\p{L}\p{N}]+)*/gu) ?? [];

  // Comptage des pauses pleines ("euh...", "heu...", "attends...", "voyons...")
  const filledMatches = cleanText.match(FILLED_PAUSES_REGEX) ?? [];
  const lexicalWordCount = Math.max(0, words.length - filledMatches.length);

  const rawDur =
    params.durationSeconds !== undefined &&
    Number.isFinite(params.durationSeconds) &&
    params.durationSeconds > 0
      ? params.durationSeconds
      : Math.max(2, Math.max(1, lexicalWordCount) * 0.48);
  const durationSec = Math.max(1.5, rawDur);
  const speechRateWpm =
    lexicalWordCount === 0 ? 0 : Math.round((lexicalWordCount / durationSec) * 60);

  const filledPauseMsEstimate = filledMatches.length * 650;
  const rawSilentPause =
    params.silentPauseDurationMs !== undefined &&
    Number.isFinite(params.silentPauseDurationMs)
      ? params.silentPauseDurationMs
      : words.length === 0
        ? 3200
        : 300;
  const silentPauseMs = Math.max(0, rawSilentPause);
  const totalPauseMs = filledPauseMsEstimate + silentPauseMs;
  const filledPauseRatio =
    totalPauseMs > 0 ? Number((filledPauseMsEstimate / totalPauseMs).toFixed(2)) : 0;

  // Variation F0 par rapport à la baseline personnelle de l'enfant
  const rawBaselineF0 =
    params.baselinePitchF0Hz !== undefined &&
    Number.isFinite(params.baselinePitchF0Hz) &&
    params.baselinePitchF0Hz > 0
      ? params.baselinePitchF0Hz
      : 235;
  const baselineF0 = Math.max(120, rawBaselineF0);
  const currentF0 =
    params.pitchF0Hz !== undefined &&
    Number.isFinite(params.pitchF0Hz) &&
    params.pitchF0Hz > 0
      ? params.pitchF0Hz
      : baselineF0;
  const pitchF0DeltaPct = Math.round(((currentF0 - baselineF0) / baselineF0) * 100);

  // Comptage des marqueurs d'incertitude épistémique et des connecteurs causaux
  const detectedHedges: string[] = [];
  let epistemicHedgeCount = 0;
  for (const h of EPISTEMIC_HEDGES_LIST) {
    const matches = cleanText.match(h.regex);
    if (matches && matches.length > 0) {
      epistemicHedgeCount += matches.length;
      detectedHedges.push(h.label);
    }
  }

  const detectedCausalConnectors: string[] = [];
  let causalConnectorCount = 0;
  for (const c of CAUSAL_CONNECTORS_LIST) {
    const matches = cleanText.match(c.regex);
    if (matches && matches.length > 0) {
      causalConnectorCount += matches.length;
      detectedCausalConnectors.push(c.label);
    }
  }

  const isAnswerCorrect = params.isAnswerAcademicallyCorrect ?? true;
  const isActiveMemorySearch = filledMatches.length >= 1 && filledPauseRatio >= 0.55;

  // 1. Voix monocorde atonique (pitch <= -12%) OU pause silencieuse sèche prolongée (>= 3000ms sans recherche active) -> Épuisement / Blocage exécutif (Tome 7 §1.1)
  if (pitchF0DeltaPct <= -12 || (silentPauseMs >= 3000 && filledPauseRatio < 0.35)) {
    return {
      speechRateWpm,
      filledPauseRatio,
      pitchF0DeltaPct,
      epistemicHedgeCount,
      causalConnectorCount,
      detectedHedges,
      detectedCausalConnectors,
      cognitiveState: 'ATONIC_EXECUTIVE_EXHAUSTION',
      doNotInterruptActiveSearch: false,
      shouldScheduleFragileEchoJ3: !isAnswerCorrect,
      clinicalInterpretation:
        silentPauseMs >= 3000 && filledPauseRatio < 0.35
          ? `Pause silencieuse sèche prolongée (${silentPauseMs} ms sans pause pleine) : blocage ou décrochage exécutif détecté. Bascule recommandée en Mode Bivouac.`
          : `Voix monocorde atonique (F0 ${pitchF0DeltaPct}% vs baseline) : épuisement du réservoir exécutif détecté. Bascule recommandée en Mode Bivouac.`,
    };
  }

  // 2. Pauses pleines ("euh...", "attends...") majoritaires sans incertitude -> Recherche active en mémoire (NE PAS INTERROMPRE)
  if (isActiveMemorySearch && epistemicHedgeCount === 0) {
    return {
      speechRateWpm,
      filledPauseRatio,
      pitchF0DeltaPct,
      epistemicHedgeCount,
      causalConnectorCount,
      detectedHedges,
      detectedCausalConnectors,
      cognitiveState: 'ACTIVE_MEMORY_SEARCH_DO_NOT_INTERRUPT',
      doNotInterruptActiveSearch: true,
      shouldScheduleFragileEchoJ3: !isAnswerCorrect,
      clinicalInterpretation: `Pauses pleines actives (${filledMatches.length}x « euh/attends », ratio ${Math.round(filledPauseRatio * 100)}%) : l’enfant cherche activement dans sa mémoire de travail. Interdiction absolue de l’interrompre.`,
    };
  }

  // 3. Réponse exacte mais accompagnée de marqueurs d'incertitude épistémique -> Maîtrise Fragile (Écho J+3)
  if (isAnswerCorrect && epistemicHedgeCount >= 1) {
    return {
      speechRateWpm,
      filledPauseRatio,
      pitchF0DeltaPct,
      epistemicHedgeCount,
      causalConnectorCount,
      detectedHedges,
      detectedCausalConnectors,
      cognitiveState: 'FRAGILE_MASTERY_ECHO_J3',
      doNotInterruptActiveSearch: isActiveMemorySearch,
      shouldScheduleFragileEchoJ3: true,
      clinicalInterpretation: `Réponse juste mais prononcée avec ${epistemicHedgeCount} marqueur(s) d'incertitude (${detectedHedges.join(', ')}) : classée en Maîtrise Fragile → Écho de 20s programmé automatiquement à J+3.`,
    };
  }

  // 4. Hausse de F0 (>= +10%) + connecteur causal ou débit fluide sur réponse juste -> Déclic dopaminergique ("Eurêka !")
  if (
    isAnswerCorrect &&
    pitchF0DeltaPct >= 10 &&
    (causalConnectorCount >= 1 || speechRateWpm >= 115)
  ) {
    return {
      speechRateWpm,
      filledPauseRatio,
      pitchF0DeltaPct,
      epistemicHedgeCount,
      causalConnectorCount,
      detectedHedges,
      detectedCausalConnectors,
      cognitiveState: 'DOPAMINERGIC_BREAKTHROUGH',
      doNotInterruptActiveSearch: isActiveMemorySearch,
      shouldScheduleFragileEchoJ3: false,
      clinicalInterpretation: `Déclic dopaminergique détecté (F0 +${pitchF0DeltaPct}%, ${speechRateWpm} mots/min, connecteurs : ${detectedCausalConnectors.join(', ') || 'direct'}) ! Moment idéal pour ancrer un souvenir épisodique de victoire.`,
    };
  }

  return {
    speechRateWpm,
    filledPauseRatio,
    pitchF0DeltaPct,
    epistemicHedgeCount,
    causalConnectorCount,
    detectedHedges,
    detectedCausalConnectors,
    cognitiveState: isAnswerCorrect ? 'CONFIDENT_CAUSAL_REASONING' : 'FRAGILE_MASTERY_ECHO_J3',
    doNotInterruptActiveSearch: isActiveMemorySearch,
    shouldScheduleFragileEchoJ3: !isAnswerCorrect,
    clinicalInterpretation: isAnswerCorrect
      ? `Raisonnement assuré (${speechRateWpm} mots/min, ${causalConnectorCount} connecteur(s) causal/causaux).`
      : 'Hésitation sur une réponse à consolider → Écho J+3 programmé.',
  };
}
