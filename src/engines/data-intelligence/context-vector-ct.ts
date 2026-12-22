/**
 * [TOME 7 PILIER 2] Moteur d'Acquisition de Contexte « Zéro Friction » — Vecteur C(t) & Enveloppe Canonique
 * Calcule le Vecteur de Contexte Situationnel C(t) qui enveloppe chaque événement :
 * 1. Météo d'énergie 1-clic (🧗‍♀️ En tête de paroi / ⛴️ Traversée calme / ⛺ Mode Bivouac) ou inférée en 15s.
 * 2. Indice de Dette Exécutive Scolaire (SEDS) à partir de l'emploi du temps de 6e de l’enfant.
 * 3. Fatigue neuromusculaire post-escalade (ex. Jeudi 18h45).
 * 4. Indice de Charge Extrinsèque du Support Enseignant (TCLI).
 * 5. Contrat canonique `ContextualizedEventEnvelope` (Tome 7 Section 2.3).
 */

import { recomposePastedHomework } from '../pasted-text';
import { countStatementInstructions } from '../scaffolding-6e/statement-seeds';

export type EnergyCheckinState =
  | 'SUMMIT_HIGH'   // 🧗‍♀️ En tête de paroi (Énergie haute, prête au défi)
  | 'CRUISE_MEDIUM' // ⛴️ Traversée calme (Énergie moyenne, besoin de rythme régulier)
  | 'BIVOUAC_LOW'   // ⛺ Mode Bivouac (Fatigue haute, besoin de douceur et d'étayage fort)
  | 'INFERRED_AUTO';

export type CircadianSlot =
  | 'MORNING_FRESH'
  | 'AFTER_SCHOOL_PEAK'
  | 'LATE_EVENING_TIRED'
  | 'WEEKEND_FLEX';

export type InputHardwareType =
  | 'TRACKPAD_INTERNAL'
  | 'EXTERNAL_MOUSE'
  | 'TOUCH'
  | 'VOICE_PRIMARY';

export interface SituationalContextVectorCt {
  circadianSlot: CircadianSlot;
  dayOfWeek: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  energyCheckin: EnergyCheckinState;
  inferredEnergyScore: number; // [0.0 - 1.0]
  schoolExecutiveDebtSeds: number; // [0.0 - 1.0]
  postPhysicalActivity: {
    active: boolean;
    activityType?: 'CLIMBING' | 'SPORT_EPS' | 'OTHER';
    minutesSinceEnd?: number;
    expectedMotorFatigue: number; // [0.0 - 1.0]
  };
  extrinsicDocumentLoadTcli: number; // [0.0 - 1.0]
  examProximityDays: number | null;
  rolling48hLoadIndex: number; // [0.0 - 1.0]
  inputHardware: InputHardwareType;
}

/**
 * Contrat TypeScript/JSON canonique stocké dans PostgreSQL (Tome 7 Section 2.3).
 * Aucune donnée n'est jamais écrite sans être enveloppée dans ce contrat.
 */
export interface ContextualizedEventEnvelope {
  event_id: string;
  child_id: string;
  session_id: string;
  timestamp_utc: string;
  is_quarantined_outlier: boolean;

  // 1. VECTEUR DE CONTEXTE SITUATIONNEL C(t)
  situational_context: {
    circadian_slot: CircadianSlot;
    day_of_week: 1 | 2 | 3 | 4 | 5 | 6 | 7;
    energy_checkin: EnergyCheckinState;
    inferred_energy_score: number;
    school_executive_debt_seds: number;
    post_physical_activity: {
      active: boolean;
      activity_type?: 'CLIMBING' | 'SPORT_EPS' | 'OTHER';
      minutes_since_end?: number;
      expected_motor_fatigue: number;
    };
    extrinsic_document_load_tcli: number;
    exam_proximity_days: number | null;
    rolling_48h_load_index: number;
    input_hardware: InputHardwareType;
  };

  // 2. DONNÉE PRIMAIRE & MÉTADONNÉES DÉRIVÉES (DEEP METADATA)
  event_domain: 'CHILD_ACTION' | 'PARENT_INPUT' | 'APP_TELEMETRY' | 'AI_INTERVENTION';
  raw_payload: Record<string, unknown>;
  deep_metadata: {
    kinematics?: {
      ttfk_ms: number;
      ttfk_contextual_zscore: number;
      iki_median_ms: number;
      iki_operator_pause_ms: number;
      backspace_motor_neighbor_count: number;
      backspace_semantic_burst_count: number;
      pointer_wiper_sweeps: number;
    };
    prosody_and_linguistics?: {
      speech_rate_wpm: number;
      filled_pause_ratio: number;
      pitch_f0_delta_pct: number;
      epistemic_hedge_count: number;
      causal_connector_count: number;
    };
    scaffolding_and_critique?: {
      active_tier: 1 | 2 | 3 | 4;
      metaphor_domain_id: string | null;
      critical_sensors_snapshot: {
        cer: number;
        pait: number;
        hcr: number;
        api: number;
        scr: number;
      };
    };
  };
}

export interface SchoolDayScheduleInput {
  classHoursCount: number; // ex: 6 heures de cours en 6e
  roomChangesCount: number; // ex: 4 changements de salle
  hadGradedTestToday: boolean; // Contrôle eu lieu aujourd'hui
}

/**
 * Calcule l'Indice de Dette Exécutive Scolaire de la Journée (SEDS — Tome 7 Section 2.2).
 */
export function computeSchoolExecutiveDebtSeds(schedule: SchoolDayScheduleInput): number {
  const safeHours = Number.isFinite(schedule.classHoursCount)
    ? Math.max(0, schedule.classHoursCount)
    : 0;
  const safeRoomChanges = Number.isFinite(schedule.roomChangesCount)
    ? Math.max(0, schedule.roomChangesCount)
    : 0;
  const hoursLoad = Math.min(1, safeHours / 7) * 0.55;
  const transitionsLoad = Math.min(1, safeRoomChanges / 6) * 0.2;
  const examBonus = schedule.hadGradedTestToday ? 0.25 : 0;
  return Number(Math.min(1.0, hoursLoad + transitionsLoad + examBonus).toFixed(2));
}

/** Les grandeurs dont on repère les unités : deux unités différentes d'une même grandeur cachent une conversion. */
export type UnitFamily = 'length' | 'mass' | 'capacity' | 'time';

// Une unité compte derrière un nombre ou « en » (« 3,2 km », « en mètres »). Frontières Unicode et apostrophe strictes pour éviter les faux
// positifs ("en Méditerranée" != m, "en géographie" != g, "en sécurité" != s, "en m'aidant" != m).
const UNIT_START = String.raw`(?:^|[^\p{L}\p{N}_'’])(?:\d+(?:[.,]\d+)?|en)\s*`;
const UNIT_END = String.raw`(?=$|[^\p{L}\p{N}_'’])`;
const unitPattern = (names: string): RegExp => new RegExp(`${UNIT_START}(?:${names})${UNIT_END}`, 'iu');

const UNITS_BY_FAMILY: Record<UnitFamily, Array<[unit: string, pattern: RegExp]>> = {
  length: [
    ['km', unitPattern('km|kilom[èe]tres?')],
    ['hm', unitPattern('hm|hectom[èe]tres?')],
    ['dam', unitPattern('dam|d[ée]cam[èe]tres?')],
    ['m', unitPattern('m|m[èe]tres?')],
    ['dm', unitPattern('dm|d[ée]cim[èe]tres?')],
    ['cm', unitPattern('cm|centim[èe]tres?')],
    ['mm', unitPattern('mm|millim[èe]tres?')],
  ],
  mass: [
    ['t', unitPattern('tonnes?')],
    ['kg', unitPattern('kg|kilogrammes?|kilos?')],
    ['g', unitPattern('g|grammes?')],
    ['mg', unitPattern('mg|milligrammes?')],
  ],
  capacity: [
    ['hL', unitPattern('hl|hectolitres?')],
    ['L', unitPattern('l|litres?')],
    ['dL', unitPattern('dl|d[ée]cilitres?')],
    ['cL', unitPattern('cl|centilitres?')],
    ['mL', unitPattern('ml|millilitres?')],
  ],
  time: [
    ['h', unitPattern('h|heures?')],
    ['min', unitPattern('min|minutes?')],
    ['s', unitPattern('s|secondes?')],
  ],
};
const UNIT_FAMILIES = Object.keys(UNITS_BY_FAMILY) as UnitFamily[];

/** Les unités de mesure qu'un texte emploie (ex: données en m et dm, km et m, kg et g, heures et minutes), rangées par grandeur. */
export function measurementUnitsIn(text: string): Record<UnitFamily, Set<string>> {
  const found = { length: new Set<string>(), mass: new Set<string>(), capacity: new Set<string>(), time: new Set<string>() };
  for (const family of UNIT_FAMILIES) {
    for (const [unit, pattern] of UNITS_BY_FAMILY[family]) if (pattern.test(text)) found[family].add(unit);
  }
  return found;
}

/** Les grandeurs dont le texte emploie au moins deux unités différentes (« 4,5 km » et « 200 m ») : une conversion implicite s'y cache. */
export function mixedUnitFamilies(units: Record<UnitFamily, Set<string>>): UnitFamily[] {
  return UNIT_FAMILIES.filter((family) => units[family].size >= 2);
}

/**
 * Calcule l'Indice de Charge Extrinsèque du Support Enseignant (TCLI — Tome 7 Section 1.2)
 * avec support complet des verbes d'action français accentués (Calcule, justifie, conclus, précisant, écris, évalue...).
 */
export function computeTeacherDocumentLoadTcli(rawStatementAsPasted: string): {
  tcliScore: number;
  wordCount: number;
  detectedActionVerbsCount: number;
  exceedsSyntacticThreshold32: boolean;
  hasImplicitUnitConversions: boolean;
} {
  // Un énoncé collé d'un PDF ou d'un nom de fichier du Mac arrive avec ses accents décomposés ou ses ligatures (« Vériﬁe ») : le compte des
  // consignes et des unités, écrit en lettres entières, ne s'y reconnaît pas. Le découpeur de devoirs remet le texte en état de même.
  const statementAsPasted = recomposePastedHomework(rawStatementAsPasted);
  // Les longues suites d'espaces ou de tabulations d'une mise en page collée ne changent rien au compte (mots, consignes,
  // unités) et ralentissent les expressions régulières (le temps croît comme le carré de la suite) : une seule espace.
  const rawStatement = statementAsPasted.replace(/[^\S\n]{2,}|[\t\r\f\v]/gu, ' ');
  const words = rawStatement
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0);
  const wordCount = words.length;

  // Une consigne = une étape du découpeur de devoirs : le parent lit « Consignes repérées » à côté des étapes que l'enfant trouvera.
  const detectedActionVerbsCount = countStatementInstructions(statementAsPasted);

  const hasImplicitUnitConversions = mixedUnitFamilies(measurementUnitsIn(rawStatement)).length > 0;

  const lengthFactor = Math.min(1, wordCount / 42) * 0.5;
  const multiVerbFactor = Math.min(1, detectedActionVerbsCount / 3.5) * 0.5;
  const unitTrapBonus = hasImplicitUnitConversions ? 0.1 : 0;
  const tcliScore = Number(
    Math.min(1.0, lengthFactor + multiVerbFactor + unitTrapBonus).toFixed(2)
  );

  return {
    tcliScore,
    wordCount,
    detectedActionVerbsCount,
    exceedsSyntacticThreshold32: wordCount > 32,
    hasImplicitUnitConversions,
  };
}

/**
 * Construit un Vecteur de Contexte Situationnel C(t) complet.
 */
export function buildSituationalContextVector(params: {
  energyCheckin: EnergyCheckinState;
  schedule: SchoolDayScheduleInput;
  postClimbingMinutesAgo?: number | null;
  rawStatementText?: string;
  examProximityDays?: number | null;
  inputHardware?: InputHardwareType;
  hourOfDay?: number;
  dayOfWeek?: 1 | 2 | 3 | 4 | 5 | 6 | 7;
}): SituationalContextVectorCt {
  const hour =
    params.hourOfDay !== undefined && Number.isFinite(params.hourOfDay)
      ? params.hourOfDay
      : 17;
  const rawDay =
    params.dayOfWeek !== undefined && Number.isFinite(params.dayOfWeek)
      ? Math.max(1, Math.min(7, Math.round(params.dayOfWeek)))
      : 4;
  const day = rawDay as 1 | 2 | 3 | 4 | 5 | 6 | 7; // Jeudi par défaut

  let circadianSlot: CircadianSlot = 'AFTER_SCHOOL_PEAK';
  if (day >= 6) {
    circadianSlot = 'WEEKEND_FLEX';
  } else if (hour < 12) {
    circadianSlot = 'MORNING_FRESH';
  } else if (hour >= 19) {
    circadianSlot = 'LATE_EVENING_TIRED';
  }

  const seds = computeSchoolExecutiveDebtSeds(params.schedule);
  const tcli = params.rawStatementText
    ? computeTeacherDocumentLoadTcli(params.rawStatementText).tcliScore
    : 0.35;

  const isPostClimbing =
    params.postClimbingMinutesAgo !== undefined &&
    params.postClimbingMinutesAgo !== null &&
    Number.isFinite(params.postClimbingMinutesAgo) &&
    params.postClimbingMinutesAgo >= 0 &&
    params.postClimbingMinutesAgo <= 120;

  const expectedMotorFatigue = isPostClimbing
    ? Number(
        Math.min(
          1,
          Math.max(0.4, 0.85 - (params.postClimbingMinutesAgo ?? 20) / 240)
        ).toFixed(2)
      )
    : Number((seds * 0.35).toFixed(2));

  const energyMap: Record<EnergyCheckinState, number> = {
    SUMMIT_HIGH: 0.9,
    CRUISE_MEDIUM: 0.68,
    BIVOUAC_LOW: 0.35,
    INFERRED_AUTO: Math.max(0.35, Number((1 - seds * 0.55).toFixed(2))),
  };

  const safeExamProximity =
    params.examProximityDays !== undefined &&
    params.examProximityDays !== null &&
    Number.isFinite(params.examProximityDays)
      ? params.examProximityDays
      : null;

  return {
    circadianSlot,
    dayOfWeek: day,
    energyCheckin: params.energyCheckin,
    inferredEnergyScore: energyMap[params.energyCheckin] ?? energyMap.INFERRED_AUTO,
    schoolExecutiveDebtSeds: seds,
    postPhysicalActivity: {
      active: isPostClimbing,
      activityType: isPostClimbing ? 'CLIMBING' : undefined,
      minutesSinceEnd: isPostClimbing ? (params.postClimbingMinutesAgo ?? 20) : undefined,
      expectedMotorFatigue,
    },
    extrinsicDocumentLoadTcli: tcli,
    examProximityDays: safeExamProximity,
    rolling48hLoadIndex: Number((seds * 0.7).toFixed(2)),
    inputHardware: params.inputHardware ?? 'TRACKPAD_INTERNAL',
  };
}

/**
 * Construit l'enveloppe canonique `ContextualizedEventEnvelope` (Tome 7 Section 2.3)
 * prête pour l'insertion dans PostgreSQL (`contextualized_events`).
 */
export function buildContextualizedEventEnvelope(params: {
  eventId?: string;
  childId: string;
  sessionId: string;
  isQuarantinedOutlier?: boolean;
  ct: SituationalContextVectorCt;
  eventDomain: 'CHILD_ACTION' | 'PARENT_INPUT' | 'APP_TELEMETRY' | 'AI_INTERVENTION';
  rawPayload: Record<string, unknown>;
  kinematics?: {
    ttfkMs: number;
    ttfkContextualZScore: number;
    ikiMedianMs?: number;
    ikiOperatorPauseMs?: number;
    backspaceMotorNeighborCount: number;
    backspaceSemanticBurstCount: number;
    pointerWiperSweeps: number;
  };
  prosodyAndLinguistics?: {
    speechRateWpm?: number;
    filledPauseRatio?: number;
    pitchF0DeltaPct?: number;
    epistemicHedgeCount?: number;
    causalConnectorCount?: number;
  };
  scaffoldingAndCritique?: {
    activeTier: 1 | 2 | 3 | 4;
    metaphorDomainId: string | null;
    criticalSensorsSnapshot?: {
      cer: number;
      pait: number;
      hcr: number;
      api: number;
      scr: number;
    };
  };
}): ContextualizedEventEnvelope {
  const { ct } = params;
  const safeNum = (v: unknown, fallback: number): number =>
    typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  const rawTier = params.scaffoldingAndCritique?.activeTier;
  const safeTier: 1 | 2 | 3 | 4 =
    rawTier === 1 || rawTier === 2 || rawTier === 3 || rawTier === 4 ? rawTier : 2;
  const snap = params.scaffoldingAndCritique?.criticalSensorsSnapshot;

  return {
    event_id: params.eventId ?? `evt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    child_id: params.childId,
    session_id: params.sessionId,
    timestamp_utc: new Date().toISOString(),
    is_quarantined_outlier: Boolean(params.isQuarantinedOutlier),
    situational_context: {
      circadian_slot: ct.circadianSlot,
      day_of_week: ct.dayOfWeek,
      energy_checkin: ct.energyCheckin,
      inferred_energy_score: ct.inferredEnergyScore,
      school_executive_debt_seds: ct.schoolExecutiveDebtSeds,
      post_physical_activity: {
        active: ct.postPhysicalActivity.active,
        activity_type: ct.postPhysicalActivity.activityType,
        minutes_since_end: ct.postPhysicalActivity.minutesSinceEnd,
        expected_motor_fatigue: ct.postPhysicalActivity.expectedMotorFatigue,
      },
      extrinsic_document_load_tcli: ct.extrinsicDocumentLoadTcli,
      exam_proximity_days: ct.examProximityDays,
      rolling_48h_load_index: ct.rolling48hLoadIndex,
      input_hardware: ct.inputHardware,
    },
    event_domain: params.eventDomain,
    raw_payload: params.rawPayload,
    deep_metadata: {
      kinematics: params.kinematics
        ? {
            ttfk_ms: safeNum(params.kinematics.ttfkMs, 5200),
            ttfk_contextual_zscore: safeNum(params.kinematics.ttfkContextualZScore, 0),
            iki_median_ms: safeNum(params.kinematics.ikiMedianMs, 240),
            iki_operator_pause_ms: safeNum(params.kinematics.ikiOperatorPauseMs, 620),
            backspace_motor_neighbor_count: safeNum(
              params.kinematics.backspaceMotorNeighborCount,
              0
            ),
            backspace_semantic_burst_count: safeNum(
              params.kinematics.backspaceSemanticBurstCount,
              0
            ),
            pointer_wiper_sweeps: safeNum(params.kinematics.pointerWiperSweeps, 0),
          }
        : undefined,
      prosody_and_linguistics: params.prosodyAndLinguistics
        ? {
            speech_rate_wpm: safeNum(params.prosodyAndLinguistics.speechRateWpm, 115),
            filled_pause_ratio: safeNum(params.prosodyAndLinguistics.filledPauseRatio, 0.12),
            pitch_f0_delta_pct: safeNum(params.prosodyAndLinguistics.pitchF0DeltaPct, 0),
            epistemic_hedge_count: safeNum(params.prosodyAndLinguistics.epistemicHedgeCount, 0),
            causal_connector_count: safeNum(
              params.prosodyAndLinguistics.causalConnectorCount,
              1
            ),
          }
        : undefined,
      scaffolding_and_critique: params.scaffoldingAndCritique
        ? {
            active_tier: safeTier,
            metaphor_domain_id:
              typeof params.scaffoldingAndCritique.metaphorDomainId === 'string'
                ? params.scaffoldingAndCritique.metaphorDomainId
                : null,
            critical_sensors_snapshot: {
              cer: safeNum(snap?.cer, 0.78),
              pait: safeNum(snap?.pait, 0.82),
              hcr: safeNum(snap?.hcr, 0.75),
              api: safeNum(snap?.api, 0.84),
              scr: safeNum(snap?.scr, 0.8),
            },
          }
        : undefined,
    },
  };
}
