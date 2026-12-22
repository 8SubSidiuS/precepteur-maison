import { NextResponse } from 'next/server';
import { GENOME_BODY_BYTES, readJsonLimited, tooLargeResponse } from '@/server/body';
import { rateLimitRefusal } from '@/server/rate-limit';
import {
  runNightlyConsolidationDaemon,
  type PromptTurnReplaySample,
} from '@/engines/data-intelligence/nightly-dream-daemon';
import {
  createNightlyConsolidatedGenomeVersion,
  getInitialValidatedGenome,
  validateGenomeJson,
} from '@/ai/genome-loader';

export async function GET(request: Request) {
  const limited = rateLimitRefusal('nightlyDream', request);
  if (limited) return limited;
  const baseGenome = getInitialValidatedGenome();
  const report = runNightlyConsolidationDaemon({
    isSessionQuarantinedOutlier: false,
    isAutonomyFrozenByParent: false,
    currentGenomeVersion: baseGenome.version,
    targetGenomeVersion: baseGenome.version + 1,
    currentGenome: baseGenome,
  });
  const baseMutation = createNightlyConsolidatedGenomeVersion(baseGenome, {
    isQuarantinedOutlier: false,
    isAutonomyFrozenByParent: false,
    nextVersionNumber: baseGenome.version + 1,
  });
  const genomeMutation = report.mutatedGenome
    ? {
        ...baseMutation,
        timestamp: report.mutatedGenome.updated_at,
        genomeSnapshot: report.mutatedGenome,
      }
    : baseMutation;

  return NextResponse.json({
    ok: true,
    status: 'OK',
    daemon: 'NightlyConsolidationDaemon (02h00 serveur)',
    report,
    genomeMutation,
    rfcProposalsCount: 0,
  });
}

export async function POST(req: Request) {
  const limited = rateLimitRefusal('nightlyDream', req);
  if (limited) return limited;
  try {
    const read = await readJsonLimited(req, GENOME_BODY_BYTES);
    if (!read.ok && read.reason === 'too-large') return tooLargeResponse();
    const rawBody = read.ok ? read.body : null;
    if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
      return NextResponse.json(
        {
          ok: false,
          status: 'ERROR',
          error: 'Corps JSON invalide : objet attendu.',
          message: 'Corps JSON invalide : objet attendu.',
        },
        { status: 400 }
      );
    }

    const body = rawBody as {
      isSessionQuarantinedOutlier?: boolean;
      isAutonomyFrozenByParent?: boolean;
      currentGenomeVersion?: number;
      targetGenomeVersion?: number;
      currentGenome?: unknown;
      turnsToReplay?: PromptTurnReplaySample[];
      triggerSource?: 'CRON_02H00' | 'CRON_02H00_DAEMON' | 'MANUAL_PARENT_SIMULATION';
    };

    const isQuarantined = Boolean(body.isSessionQuarantinedOutlier);
    const isFrozen = Boolean(body.isAutonomyFrozenByParent);

    const hasExplicitCurrentGenome =
      body.currentGenome !== undefined && body.currentGenome !== null;
    const providedGenomeValidation = hasExplicitCurrentGenome
      ? typeof body.currentGenome === 'object' && !Array.isArray(body.currentGenome)
        ? validateGenomeJson(body.currentGenome)
        : { ok: false, errors: ['currentGenome doit être un objet JSON valide.'] }
      : null;

    if (providedGenomeValidation && !providedGenomeValidation.ok) {
      return NextResponse.json(
        {
          ok: false,
          status: 'ERROR',
          error: `Génome invalide : ${providedGenomeValidation.errors?.join('; ')}`,
          message: `Génome invalide : ${providedGenomeValidation.errors?.join('; ')}`,
        },
        { status: 400 }
      );
    }

    const fallbackVersion =
      providedGenomeValidation?.ok && providedGenomeValidation.genome
        ? Math.max(1, Math.min(50, Math.round(providedGenomeValidation.genome.version)))
        : 1;

    const currentVersion =
      typeof body.currentGenomeVersion === 'number' &&
      Number.isFinite(body.currentGenomeVersion)
        ? Math.max(1, Math.min(50, Math.round(body.currentGenomeVersion)))
        : fallbackVersion;

    const targetVersion =
      typeof body.targetGenomeVersion === 'number' &&
      Number.isFinite(body.targetGenomeVersion) &&
      Math.round(body.targetGenomeVersion) > currentVersion
        ? Math.min(100, Math.round(body.targetGenomeVersion))
        : currentVersion + 1;

    const safeTriggerSource: 'CRON_02H00' | 'MANUAL_PARENT_SIMULATION' =
      body.triggerSource === 'CRON_02H00' ||
      body.triggerSource === 'CRON_02H00_DAEMON'
        ? 'CRON_02H00'
        : 'MANUAL_PARENT_SIMULATION';

    const safeTurnsToReplay: PromptTurnReplaySample[] | undefined = Array.isArray(
      body.turnsToReplay
    )
      ? body.turnsToReplay
          .filter(
            (t: unknown): t is Record<string, unknown> =>
              Boolean(t) &&
              typeof t === 'object' &&
              !Array.isArray(t) &&
              (typeof (t as Record<string, unknown>).promptTurnId === 'string' ||
                typeof (t as Record<string, unknown>).promptExcerptFr === 'string')
          )
          .map((t, idx) => {
            const excerpt =
              typeof t.promptExcerptFr === 'string' ? t.promptExcerptFr.trim() : '';
            const inferredWords =
              typeof t.wordCount === 'number' && Number.isFinite(t.wordCount)
                ? Math.max(0, Math.round(t.wordCount))
                : excerpt.length > 0
                  ? excerpt.split(/\s+/).length
                  : 0;
            const turnId =
              typeof t.promptTurnId === 'string' && t.promptTurnId.trim()
                ? t.promptTurnId.trim()
                : `turn-${idx + 1}`;
            return {
              promptTurnId: turnId,
              subject:
                typeof t.subject === 'string' && t.subject.trim()
                  ? t.subject.trim()
                  : 'Mathématiques',
              promptExcerptFr: excerpt,
              wordCount: inferredWords,
              metaphorUsed:
                typeof t.metaphorUsed === 'string' && t.metaphorUsed.trim()
                  ? t.metaphorUsed.trim()
                  : null,
              didUnlockChildWithin30s:
                typeof t.didUnlockChildWithin30s === 'boolean'
                  ? t.didUnlockChildWithin30s
                  : true,
              nextTurnContextualTtfkZScore:
                typeof t.nextTurnContextualTtfkZScore === 'number' &&
                Number.isFinite(t.nextTurnContextualTtfkZScore)
                  ? t.nextTurnContextualTtfkZScore
                  : 0,
              didTriggerF2ReformulateClick: Boolean(t.didTriggerF2ReformulateClick),
              ttfkAfterTurnMs:
                typeof t.ttfkAfterTurnMs === 'number' && Number.isFinite(t.ttfkAfterTurnMs)
                  ? Math.max(0, t.ttfkAfterTurnMs)
                  : undefined,
            };
          })
      : undefined;

    let baseGenome = getInitialValidatedGenome();
    if (providedGenomeValidation?.ok && providedGenomeValidation.genome) {
      baseGenome = {
        ...providedGenomeValidation.genome,
        version: currentVersion,
      };
    } else {
      for (let v = 2; v <= currentVersion; v++) {
        baseGenome = createNightlyConsolidatedGenomeVersion(baseGenome, {
          isQuarantinedOutlier: false,
          isAutonomyFrozenByParent: false,
          nextVersionNumber: v,
        }).genomeSnapshot;
      }
    }

    const report = runNightlyConsolidationDaemon({
      isSessionQuarantinedOutlier: isQuarantined,
      isAutonomyFrozenByParent: isFrozen,
      currentGenomeVersion: currentVersion,
      targetGenomeVersion: targetVersion,
      currentGenome: baseGenome,
      turnsToReplay:
        safeTurnsToReplay && safeTurnsToReplay.length > 0
          ? safeTurnsToReplay
          : undefined,
    });

    const baseMutation = createNightlyConsolidatedGenomeVersion(baseGenome, {
      isQuarantinedOutlier: isQuarantined,
      isAutonomyFrozenByParent: isFrozen,
      nextVersionNumber: targetVersion,
    });
    const genomeMutation = report.mutatedGenome
      ? {
          ...baseMutation,
          timestamp: report.mutatedGenome.updated_at,
          genomeSnapshot: report.mutatedGenome,
        }
      : baseMutation;

    return NextResponse.json({
      ok: true,
      status: 'OK',
      triggerSource: safeTriggerSource,
      report,
      genomeMutation,
      rfcProposalsCount: 0,
    });
  } catch (error) {
    const msg =
      error instanceof Error
        ? error.message
        : 'Invalid NightlyConsolidationDaemon payload';
    return NextResponse.json(
      {
        ok: false,
        status: 'ERROR',
        error: msg,
        message: msg,
      },
      { status: 400 }
    );
  }
}
