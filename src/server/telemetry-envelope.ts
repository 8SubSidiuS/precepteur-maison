/**
 * Les métadonnées profondes de l'enveloppe d'événement que `/api/telemetry-sync` renvoie : seulement ce que la demande a apporté.
 *
 * Le constructeur d'enveloppe du moteur (`buildContextualizedEventEnvelope`) comble chaque champ manquant d'une valeur de départ (frappe
 * médiane de 240 ms, voix à 115 mots par minute, cinq capteurs critiques entre 0,75 et 0,84, palier 2…). Pour une enveloppe « prête
 * pour la base », c'est pratique ; pour une réponse qui se lit comme les mesures de l'enfant, c'est faux. La route construit donc
 * l'enveloppe sans mesures, puis y met ce qui a été reçu, tel quel : une mesure absente reste absente, un zéro envoyé reste un zéro.
 */

import type { ContextualizedEventEnvelope } from '@/engines/data-intelligence/context-vector-ct';

type Source = Record<string, unknown> | undefined;

/**
 * Le premier nombre fini et non négatif (au sens des mesures : un temps, un compte, un débit) parmi les sources, dans l'ordre, ou
 * `undefined`. Un nombre négatif n'est pas une mesure : le ramener à 0 en faisait un « 0 ms » (démarrage parfaitement fluide) ou
 * « 0 mot par minute » (lecture lente) que personne n'avait mesuré. La source suivante est essayée.
 */
export function firstMeasure(...candidates: unknown[]): number | undefined {
  for (const candidate of candidates) {
    if (typeof candidate === 'number' && Number.isFinite(candidate) && candidate >= 0) return candidate;
  }
  return undefined;
}

/** Un nombre fini et non négatif (« il y a N minutes », « dans N jours »), sinon `null` : une valeur impossible ne dit rien. */
export function declaredNonNegative(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

/**
 * Un entier de `min` à `max` (le jour de 1 à 7, l'heure de 0 à 23), sinon `undefined`. Hors de ces bornes, la valeur ne dit rien :
 * la ramener à la borne la plus proche faisait d'un `0` (le dimanche de `Date.getDay()`) un lundi et d'un `99` une heure de nuit.
 */
export function declaredInteger(value: unknown, min: number, max: number): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  const rounded = Math.round(value);
  return rounded >= min && rounded <= max ? rounded : undefined;
}

/** Idem, mais signé (un ralentissement négatif est une frappe accélérée). */
export function firstSignedMeasure(...candidates: unknown[]): number | undefined {
  for (const candidate of candidates) {
    if (typeof candidate === 'number' && Number.isFinite(candidate)) return candidate;
  }
  return undefined;
}

function onlyDefined<T extends Record<string, number | undefined>>(entries: T): Partial<Record<keyof T, number>> | undefined {
  const kept = Object.entries(entries).filter((entry): entry is [string, number] => entry[1] !== undefined);
  return kept.length > 0 ? (Object.fromEntries(kept) as Partial<Record<keyof T, number>>) : undefined;
}

const TIER_BY_NAME: Record<string, 1 | 2 | 3 | 4> = {
  TIER_1_GUIDED: 1,
  TIER_2_CO_CONSTRUCTED: 2,
  TIER_3_AUTONOMOUS_CHECKED: 3,
  TIER_4_FREE_FLIGHT: 4,
};

/** Un palier de 1 à 4, ou son nom (`TIER_3_AUTONOMOUS_CHECKED`) ; tout le reste est « pas de palier ». */
export function parseAutonomyTier(value: unknown): 1 | 2 | 3 | 4 | undefined {
  if (value === 1 || value === 2 || value === 3 || value === 4) return value;
  if (typeof value === 'string' && Object.hasOwn(TIER_BY_NAME, value)) return TIER_BY_NAME[value];
  return undefined;
}

export interface ReceivedTelemetry {
  ttfkMs?: number;
  /** L'écart du temps de démarrage au contexte : seulement quand le temps de démarrage a été mesuré. */
  ttfkContextualZScore?: number;
  ikiMedianMs?: number;
  ikiOperatorPauseMs?: number;
  backspaceMotorNeighborCount?: number;
  backspaceSemanticBurstCount?: number;
  pointerWiperSweeps?: number;
  /** Voix : les mesures reçues (hauteur de la voix, débit, pauses…). */
  prosody: Source;
  vocalPitchDeltaPct?: number;
  /** Palier et capteurs reçus. */
  autonomyTier?: 1 | 2 | 3 | 4;
  scaffolding: Source;
}

export function receivedDeepMetadata(received: ReceivedTelemetry): ContextualizedEventEnvelope['deep_metadata'] {
  const kinematics = onlyDefined({
    ttfk_ms: received.ttfkMs,
    ttfk_contextual_zscore: received.ttfkContextualZScore,
    iki_median_ms: received.ikiMedianMs,
    iki_operator_pause_ms: received.ikiOperatorPauseMs,
    backspace_motor_neighbor_count: received.backspaceMotorNeighborCount,
    backspace_semantic_burst_count: received.backspaceSemanticBurstCount,
    pointer_wiper_sweeps: received.pointerWiperSweeps,
  });

  const prosody = onlyDefined({
    speech_rate_wpm: firstSignedMeasure(received.prosody?.speechRateWpm),
    filled_pause_ratio: firstSignedMeasure(received.prosody?.filledPauseRatio),
    pitch_f0_delta_pct: firstSignedMeasure(received.prosody?.pitchF0DeltaPct, received.vocalPitchDeltaPct),
    epistemic_hedge_count: firstSignedMeasure(received.prosody?.epistemicHedgeCount),
    causal_connector_count: firstSignedMeasure(received.prosody?.causalConnectorCount),
  });

  const tier = received.autonomyTier;
  const sensorsSource = (received.scaffolding?.criticalSensorsSnapshot ?? received.scaffolding?.critical_sensors_snapshot) as Source;
  const sensors = onlyDefined({
    cer: firstSignedMeasure(sensorsSource?.cer),
    pait: firstSignedMeasure(sensorsSource?.pait),
    hcr: firstSignedMeasure(sensorsSource?.hcr),
    api: firstSignedMeasure(sensorsSource?.api),
    scr: firstSignedMeasure(sensorsSource?.scr),
  });
  const metaphor = received.scaffolding?.metaphorDomainId ?? received.scaffolding?.metaphor_domain_id;
  const scaffolding =
    tier !== undefined || sensors !== undefined || typeof metaphor === 'string'
      ? {
          ...(tier !== undefined ? { active_tier: tier } : {}),
          ...(typeof metaphor === 'string' ? { metaphor_domain_id: metaphor } : {}),
          ...(sensors ? { critical_sensors_snapshot: sensors } : {}),
        }
      : undefined;

  // Les types de l'enveloppe veulent chaque champ ; la réponse n'écrit que ceux qui ont été reçus (JSON : un champ absent est absent).
  return {
    ...(kinematics ? { kinematics } : {}),
    ...(prosody ? { prosody_and_linguistics: prosody } : {}),
    ...(scaffolding ? { scaffolding_and_critique: scaffolding } : {}),
  } as ContextualizedEventEnvelope['deep_metadata'];
}
