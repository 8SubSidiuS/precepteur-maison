import { NextResponse } from 'next/server';
import { readJsonLimited, STATEMENT_MAX_CHARS, statementTooLongResponse, TEXT_BODY_BYTES, tooLargeResponse } from '@/server/body';
import { rateLimitRefusal } from '@/server/rate-limit';
import {
  buildContextualizedEventEnvelope,
  buildSituationalContextVector,
  type EnergyCheckinState,
} from '@/engines/data-intelligence/context-vector-ct';
import { disambiguateTelemetryWithContext } from '@/engines/data-intelligence/contextual-zscore';
import { computePolymorphicWorkspaceDirective } from '@/engines/data-intelligence/polymorphic-sdui';
import {
  declaredInteger,
  declaredNonNegative,
  firstMeasure,
  firstSignedMeasure,
  parseAutonomyTier,
  receivedDeepMetadata,
} from '@/server/telemetry-envelope';

/**
 * [JALON 1 — TOME 7] Endpoint API de désambiguïsation d'une Enveloppe d'Événement Contextualisé C(t).
 * Il calcule et renvoie l'enveloppe, il ne garde RIEN : les mesures de l'enfant vivent sur son appareil (aucune page ne
 * l'appelle aujourd'hui). `computedAtUtc` dit quand la réponse a été calculée, pas qu'elle a été enregistrée.
 *
 * Une mesure absente de la demande reste absente de la réponse : ni temps de démarrage, ni fautes de frappe, ni voix, ni capteurs
 * inventés (le verdict juge alors d'après le contexte déclaré, sans chiffre de séance). Le contexte qui n'est pas dit n'est pas
 * supposé non plus : pas de sport sans `postClimbingMinutesAgo`, le jour et l'heure du serveur sans `dayOfWeek` ni `hourOfDay`.
 * Seuls l'énergie (« moyenne ») et le planning d'une journée ordinaire servent d'a priori neutres au calcul du contexte.
 */
export async function GET(request: Request) {
  const limited = rateLimitRefusal('telemetrySync', request);
  if (limited) return limited;
  const ct = buildSituationalContextVector({
    energyCheckin: 'CRUISE_MEDIUM',
    schedule: { classHoursCount: 5, roomChangesCount: 3, hadGradedTestToday: false },
    postClimbingMinutesAgo: 20,
    inputHardware: 'TRACKPAD_INTERNAL',
  });
  return NextResponse.json({
    status: 'OK',
    endpoint: '/api/telemetry-sync',
    defaultContextSample: ct,
  });
}

export async function POST(request: Request) {
  const limited = rateLimitRefusal('telemetrySync', request);
  if (limited) return limited;
  try {
    const read = await readJsonLimited(request, TEXT_BODY_BYTES);
    if (!read.ok && read.reason === 'too-large') return tooLargeResponse();
    const body: Record<string, any> | null = read.ok ? (read.body as Record<string, any> | null) : null;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json(
        { status: 'ERROR', message: 'Corps JSON invalide : objet attendu.' },
        { status: 400 }
      );
    }

    // Sans mention du sport (ou avec autre chose qu'un nombre, ou « il y a -20 minutes »), pas de sport : « il y a 20 minutes »
    // n'était pas une déclaration, et un nombre négatif n'est pas un sport qui vient de finir.
    const postClimbingMinutesAgo = declaredNonNegative(body.postClimbingMinutesAgo);

    const rawSample =
      body.telemetrySample &&
      typeof body.telemetrySample === 'object' &&
      !Array.isArray(body.telemetrySample)
        ? body.telemetrySample
        : {};
    const rawKinematics =
      body.kinematics &&
      typeof body.kinematics === 'object' &&
      !Array.isArray(body.kinematics)
        ? body.kinematics
        : {};
    const rawProsody =
      body.prosodyAndLinguistics &&
      typeof body.prosodyAndLinguistics === 'object' &&
      !Array.isArray(body.prosodyAndLinguistics)
        ? body.prosodyAndLinguistics
        : undefined;
    const rawScaffolding =
      body.scaffoldingAndCritique &&
      typeof body.scaffoldingAndCritique === 'object' &&
      !Array.isArray(body.scaffoldingAndCritique)
        ? body.scaffoldingAndCritique
        : undefined;
    const pickFiniteNonNeg = firstMeasure;

    // Chaque mesure vient de la demande ou reste absente (`undefined`) : le verdict et l'écran jugent alors d'après le contexte déclaré.
    const telemetrySample = {
      ttfkMs: pickFiniteNonNeg(rawSample.ttfkMs, rawKinematics.ttfkMs, body.ttfkMs),
      ikiMedianMs: pickFiniteNonNeg(rawSample.ikiMedianMs, rawKinematics.ikiMedianMs, body.ikiMedianMs),
      ikiOperatorPauseMs: pickFiniteNonNeg(
        rawSample.ikiOperatorPauseMs,
        rawKinematics.ikiOperatorPauseMs,
        body.ikiOperatorPauseMs
      ),
      backspaceMotorNeighborCount: pickFiniteNonNeg(
        rawSample.backspaceMotorNeighborCount,
        rawKinematics.backspaceMotorNeighborCount,
        body.backspaceMotorNeighborCount
      ),
      backspaceSemanticBurstCount: pickFiniteNonNeg(
        rawSample.backspaceSemanticBurstCount,
        rawKinematics.backspaceSemanticBurstCount,
        body.backspaceSemanticBurstCount
      ),
      pointerWiperSweeps: pickFiniteNonNeg(
        rawSample.pointerWiperSweeps,
        rawKinematics.pointerWiperSweeps,
        body.pointerWiperSweeps
      ),
      vocalPitchDeltaPct: firstSignedMeasure(rawSample.vocalPitchDeltaPct, rawProsody?.pitchF0DeltaPct),
    };

    const allowedEnergyStates: EnergyCheckinState[] = [
      'SUMMIT_HIGH',
      'CRUISE_MEDIUM',
      'BIVOUAC_LOW',
      'INFERRED_AUTO',
    ];
    const safeEnergyCheckin: EnergyCheckinState = allowedEnergyStates.includes(
      body.energyCheckin
    )
      ? body.energyCheckin
      : 'CRUISE_MEDIUM';

    const normalizedRawHardware =
      body.inputHardware === 'MOUSE_EXTERNAL' ? 'EXTERNAL_MOUSE' : body.inputHardware;
    const allowedHardware = [
      'EXTERNAL_MOUSE',
      'TRACKPAD_INTERNAL',
      'TOUCH',
      'VOICE_PRIMARY',
    ] as const;
    const safeInputHardware = allowedHardware.includes(normalizedRawHardware)
      ? normalizedRawHardware
      : 'TRACKPAD_INTERNAL';

    const allowedDomains = [
      'CHILD_ACTION',
      'PARENT_INPUT',
      'APP_TELEMETRY',
      'AI_INTERVENTION',
    ] as const;
    const safeEventDomain = allowedDomains.includes(body.eventDomain)
      ? body.eventDomain
      : 'APP_TELEMETRY';

    const rawSchedule =
      body.schedule &&
      typeof body.schedule === 'object' &&
      !Array.isArray(body.schedule)
        ? body.schedule
        : {};
    const safeSchedule = {
      classHoursCount:
        typeof rawSchedule.classHoursCount === 'number' &&
        Number.isFinite(rawSchedule.classHoursCount)
          ? Math.max(0, Math.min(12, rawSchedule.classHoursCount))
          : 5,
      roomChangesCount:
        typeof rawSchedule.roomChangesCount === 'number' &&
        Number.isFinite(rawSchedule.roomChangesCount)
          ? Math.max(0, Math.min(12, rawSchedule.roomChangesCount))
          : 3,
      hadGradedTestToday: Boolean(rawSchedule.hadGradedTestToday),
    };

    const safeRawStatementText =
      typeof body.rawStatementText === 'string' ? body.rawStatementText : undefined;
    // L'analyse de l'énoncé n'est pas linéaire (60 Ko d'espaces : plusieurs secondes de processeur pour une seule demande
    // ouverte à tous) : un énoncé a au plus la taille d'un devoir.
    if (safeRawStatementText !== undefined && safeRawStatementText.length > STATEMENT_MAX_CHARS) return statementTooLongResponse();
    // Sans jour ni heure dans la demande : ceux du serveur (le moteur retombait sur « jeudi, 17 h », vrai un jeudi sur sept).
    const serverNow = new Date();
    // Un jour hors de 1 à 7 (le `0` de `Date.getDay()` pour le dimanche) ou une heure hors de 0 à 23 ne dit rien non plus : ceux du serveur.
    const safeDayOfWeek =
      declaredInteger(body.dayOfWeek, 1, 7) ?? (serverNow.getDay() === 0 ? 7 : serverNow.getDay());
    const safeHourOfDay = declaredInteger(body.hourOfDay, 0, 23) ?? serverNow.getHours();

    const ct = buildSituationalContextVector({
      energyCheckin: safeEnergyCheckin,
      schedule: safeSchedule,
      postClimbingMinutesAgo,
      rawStatementText: safeRawStatementText,
      // Un contrôle « dans -3 jours » est passé : pas de contrôle à venir (et non « aujourd'hui »).
      examProximityDays: declaredNonNegative(body.examProximityDays),
      inputHardware: safeInputHardware,
      dayOfWeek: safeDayOfWeek as 1 | 2 | 3 | 4 | 5 | 6 | 7 | undefined,
      hourOfDay: safeHourOfDay,
    });

    const isQuarantinedOutlier = Boolean(body.isQuarantinedOutlier);

    const allowedRemoteKeys = ['F1', 'F2', 'F3', 'F4', 'F5', 'F6'] as const;
    const safeRemoteKeyOverride = allowedRemoteKeys.includes(body.activeRemoteKeyOverride)
      ? body.activeRemoteKeyOverride
      : null;

    const baseVerdict = disambiguateTelemetryWithContext(telemetrySample, ct, {
      isQuarantinedOutlier,
    });
    const verdict =
      safeRemoteKeyOverride === 'F4'
        ? {
            ...baseVerdict,
            workspaceMutationDirective: 'MUTATE_TO_VOICE_AND_MAGNETIC_BRICKS' as const,
          }
        : baseVerdict;

    const safeAutonomyTier: 1 | 2 | 3 | 4 | undefined =
      body.activeAutonomyTier === 1 ||
      body.activeAutonomyTier === 2 ||
      body.activeAutonomyTier === 3 ||
      body.activeAutonomyTier === 4
        ? body.activeAutonomyTier
        : undefined;

    const pickFiniteSigned = firstSignedMeasure;

    const sduiLayoutDirective = computePolymorphicWorkspaceDirective({
      contextVectorCt: ct,
      clinicalVerdict: verdict,
      backspaceMotorNeighborCount: telemetrySample.backspaceMotorNeighborCount,
      pointerWiperSweeps: telemetrySample.pointerWiperSweeps,
      backspaceRatioPct: pickFiniteNonNeg(
        rawSample.backspaceRatioPct,
        rawKinematics.backspaceRatioPct,
        body.backspaceRatioPct
      ),
      ikiSlowdownPct: pickFiniteSigned(
        rawSample.ikiSlowdownPct,
        rawKinematics.ikiSlowdownPct,
        body.ikiSlowdownPct
      ),
      overshootRatePct: pickFiniteNonNeg(
        rawSample.overshootRatePct,
        rawKinematics.overshootRatePct,
        body.overshootRatePct
      ),
      functionalReadingSpeedWpm: pickFiniteNonNeg(
        rawSample.functionalReadingSpeedWpm,
        rawKinematics.functionalReadingSpeedWpm,
        body.functionalReadingSpeedWpm
      ),
      activeRemoteKeyOverride: safeRemoteKeyOverride,
      stormyEveningSafetyNetActive:
        typeof body.stormyEveningSafetyNetActive === 'boolean'
          ? body.stormyEveningSafetyNetActive
          : undefined,
      activeAutonomyTier: safeAutonomyTier,
    });

    const safeRawPayload =
      body.rawPayload &&
      typeof body.rawPayload === 'object' &&
      !Array.isArray(body.rawPayload)
        ? body.rawPayload
        : { statement: safeRawStatementText ?? '' };

    // L'enveloppe est construite sans mesures, puis reçoit seulement celles de la demande (voir `telemetry-envelope.ts`).
    const baseEnvelope = buildContextualizedEventEnvelope({
      childId:
        typeof body.childId === 'string' && body.childId.trim()
          ? body.childId.trim()
          : 'default_6e_learner',
      sessionId:
        typeof body.sessionId === 'string' && body.sessionId.trim()
          ? body.sessionId.trim()
          : 'sess_evening_01',
      isQuarantinedOutlier,
      ct,
      eventDomain: safeEventDomain,
      rawPayload: safeRawPayload,
    });
    const envelope = {
      ...baseEnvelope,
      deep_metadata: receivedDeepMetadata({
        ttfkMs: telemetrySample.ttfkMs,
        ttfkContextualZScore: verdict.ttfkMeasured ? verdict.ttfkContextualZScore : undefined,
        ikiMedianMs: telemetrySample.ikiMedianMs,
        ikiOperatorPauseMs: telemetrySample.ikiOperatorPauseMs,
        backspaceMotorNeighborCount: telemetrySample.backspaceMotorNeighborCount,
        backspaceSemanticBurstCount: telemetrySample.backspaceSemanticBurstCount,
        pointerWiperSweeps: telemetrySample.pointerWiperSweeps,
        prosody: rawProsody,
        vocalPitchDeltaPct: telemetrySample.vocalPitchDeltaPct,
        autonomyTier:
          parseAutonomyTier(rawScaffolding?.activeTier) ??
          parseAutonomyTier(rawScaffolding?.active_tier) ??
          safeAutonomyTier,
        scaffolding: rawScaffolding,
      }),
    };

    return NextResponse.json({
      status: 'OK',
      situationalContextCt: ct,
      clinicalVerdict: verdict,
      sduiLayoutDirective,
      contextualizedEventEnvelope: envelope,
      computedAtUtc: envelope.timestamp_utc,
    });
  } catch (err) {
    return NextResponse.json(
      { status: 'ERROR', message: err instanceof Error ? err.message : 'Invalid payload' },
      { status: 400 }
    );
  }
}
