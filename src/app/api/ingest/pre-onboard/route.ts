import { NextResponse } from 'next/server';
import {
  SubjectBridgeColorSchema,
  type SlicedHomeworkMission,
  type SubjectBridgeColor,
} from '@/ai/schemas/monoconsigne.schema';
import { errorMessage } from '@/shared/errorMessage';
import { getPreset6eHomeworkMissions } from '@/engines/scaffolding-6e/monoconsigne-slicer';
import { daysBetweenIsoDays, isIsoDay, localIsoDay } from '@/engines/daily-life/day-clock';
import { processParentPreOnboardingD13 } from '@/engines/daily-life/pre-onboarding-d13';
import {
  buildMinimalCopyNotebookGuide,
  buildPap16cmStripExport,
} from '@/engines/hardware-ergonomics/college-output-engine';
import { readJsonLimited, TEXT_BODY_BYTES, tooLargeResponse } from '@/server/body';
import { rateLimitRefusal } from '@/server/rate-limit';
import { publishHomework } from '@/server/sync/bus';
import { readSyncConfig, type SyncConfig } from '@/server/sync/config';
import { getDeviceRegistry } from '@/server/sync/devices';
import { getFamilyRegistry, resolveRecipientKey } from '@/server/sync/family';
import { getHomeworkInbox } from '@/server/sync/homework-inbox';
import { authenticateDevice, crossOriginRefusal } from '@/server/sync/http';
import { agentFamilyGeneration, withAgentLifecycle } from '@/server/agent/lifecycle';

export const runtime = 'nodejs';

/**
 * Un énoncé de devoir tient en quelques paragraphes : au-delà, c'est une erreur de collage. Le formulaire des parents lit ce
 * nombre dans ce fichier (son test le vérifie) et `STATEMENT_MAX_CHARS` (`server/body.ts`) vaut la même chose.
 */
const MAX_STATEMENT_LENGTH = 6000;

/** Les devoirs d'exemple de 6e : toujours les mêmes, rien de ce qui a été déposé n'y entre. */
let presetMissions: SlicedHomeworkMission[] | undefined;

function getServerFerryHoldMissions(): SlicedHomeworkMission[] {
  presetMissions ??= getPreset6eHomeworkMissions();
  return presetMissions;
}

/**
 * [JALON 2 — TOME 5 (D13) & TOME 7] API de Pré-Embarquement Parent à distance & Capture 1 geste Windows
 * - GET : Retourne les devoirs d'exemple de 6e, les mêmes pour tout le monde. La route n'exige aucune association : elle
 *         ne rend jamais ce qu'un parent a déposé (avant, sans synchronisation, le serveur gardait les 50 derniers
 *         énoncés déposés et les rendait à n'importe quel visiteur ; aucun écran ne les relisait).
 * - POST : Reçoit un énoncé Pronote, une photo OCR ou un collage presse-papier (`Win+Shift+S` / `Ctrl+V`),
 *          calcule l'Indice de Charge Extrinsèque du Support Enseignant (TCLI),
 *          pré-forge le Plan A (Énergie Haute) + Plan B (Mode Bivouac) + Défi Flash 15s + Sortie Collège,
 *          et le rend dans la réponse : c'est l'appareil du parent qui le range dans sa soute.
 *
 * Synchronisation parent → enfant (option `PRECEPTEUR_SYNC_CODE`) : si l'appareil qui envoie est
 * associé à la famille et qu'une confirmation parent est ouverte sur ce navigateur (clé d'accès ou code
 * de connexion parent), le devoir découpé est rangé dans la boîte d'arrivée du serveur et poussé en
 * direct (SSE `/api/sync-events`) vers l'appareil de l'enfant. La réponse dit honnêtement ce qui s'est
 * passé (`sync.queued`, ou `NOT_PAIRED` / `NOT_PARENT` : sans confirmation parent, un appareil ne
 * dépose rien chez un enfant). Sans l'option, le serveur ne garde rien du devoir.
 * Destinataire (`child`) : `default` s'il est absent, sinon un enfant de la liste famille
 * (`/api/sync/family`) ; une clé inconnue n'est jamais redirigée vers un autre enfant
 * (`sync.reason = 'UNKNOWN_RECIPIENT'`).
 * Route sans authentification : débit limité par adresse (`ROUTE_RATE_LIMITS.ingest`).
 */
type SyncOutcome =
  | { queued: true; seq: number; childKey: string }
  | {
      queued: false;
      reason: 'DISABLED' | 'NOT_PAIRED' | 'NOT_PARENT' | 'UNKNOWN_RECIPIENT' | 'FAMILY_CHANGED' | 'UNAVAILABLE';
    };

/**
 * Range le devoir dans la boîte d'arrivée si la demande a les droits parent. Une
 * panne du stockage (disque, fichier illisible) ne renvoie jamais son message à l'appelant :
 * `UNAVAILABLE`, et le détail reste dans le journal du serveur (sans le devoir).
 */
async function queueForChild(
  request: Request,
  config: SyncConfig & { code: string },
  rawChild: unknown,
  mission: SlicedHomeworkMission,
  generation: number,
): Promise<SyncOutcome> {
  try {
    return await withAgentLifecycle<SyncOutcome>(async () => {
      if (generation !== agentFamilyGeneration()) return { queued: false, reason: 'FAMILY_CHANGED' };
      const sender = await authenticateDevice(request, config, getDeviceRegistry(config.dataDir, config.code));
      if (!sender) return { queued: false, reason: 'NOT_PAIRED' };
      // Envoyer à un enfant est un droit parent : confirmation parent sur ce navigateur, jamais l'appareil seul.
      if (!sender.parent) return { queued: false, reason: 'NOT_PARENT' };
      const childKey = await resolveRecipientKey(rawChild, getFamilyRegistry(config.dataDir));
      if (childKey === null) return { queued: false, reason: 'UNKNOWN_RECIPIENT' };
      if (sender.accountChildKeys && !sender.accountChildKeys.includes(childKey)) return { queued: false, reason: 'UNKNOWN_RECIPIENT' };
      const entry = await getHomeworkInbox(config.dataDir).append(childKey, mission);
      publishHomework(entry);
      return { queued: true, seq: entry.seq, childKey };
    });
  } catch (error) {
    console.error('[synchro] devoir non rangé :', (error as NodeJS.ErrnoException)?.code ?? 'erreur inconnue');
    return { queued: false, reason: 'UNAVAILABLE' };
  }
}

export async function GET(request: Request) {
  const limited = rateLimitRefusal('ingest', request);
  if (limited) return limited;
  const missions = getServerFerryHoldMissions();
  return NextResponse.json({
    status: 'OK',
    ferryHoldCount: missions.length,
    missions,
  });
}

export async function POST(request: Request) {
  const generation = agentFamilyGeneration();
  const limited = rateLimitRefusal('ingest', request) ?? crossOriginRefusal(request);
  if (limited) return limited;
  try {
    const read = await readJsonLimited(request, TEXT_BODY_BYTES);
    if (!read.ok && read.reason === 'too-large') return tooLargeResponse();
    const body: Record<string, any> | null = read.ok ? (read.body as Record<string, any> | null) : null;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json(
        {
          status: 'ERROR',
          message: 'Corps JSON invalide : objet attendu.',
        },
        { status: 400 },
      );
    }
    const rawInputText =
      typeof body?.rawStatementText === 'string'
        ? body.rawStatementText
        : typeof body?.statementText === 'string'
          ? body.statementText
          : '';
    const rawStatementText = rawInputText.trim();

    if (rawStatementText.length > MAX_STATEMENT_LENGTH) {
      return NextResponse.json(
        {
          status: 'ERROR',
          message: `L’énoncé est trop long (${MAX_STATEMENT_LENGTH} caractères au plus).`,
        },
        { status: 400 },
      );
    }

    if (rawStatementText.length < 5) {
      return NextResponse.json(
        {
          status: 'ERROR',
          message: 'L’énoncé du devoir doit contenir au moins 5 caractères.',
        },
        { status: 400 },
      );
    }

    const normalizedSubjectInput =
      body?.subjectBridgeColor === 'VERT_SVT_SCIENCES' ? 'VERT_SVT' : body?.subjectBridgeColor;
    const parsedSubject = SubjectBridgeColorSchema.safeParse(normalizedSubjectInput);
    const subjectBridgeColor: SubjectBridgeColor | undefined = parsedSubject.success ? parsedSubject.data : undefined;

    const allowedSources = ['PARENT_PRE_ONBOARDING_D13', 'WINDOWS_CLIPBOARD_CAPTURE', 'PRONOTE_PASTE'] as const;
    const safeSourceOrigin = allowedSources.includes(body.sourceOrigin)
      ? body.sourceOrigin
      : 'PARENT_PRE_ONBOARDING_D13';

    const safeExerciseReference =
      typeof body.exerciseReference === 'string' && body.exerciseReference.trim()
        ? body.exerciseReference.trim()
        : undefined;
    const safeTitle = typeof body.title === 'string' && body.title.trim() ? body.title.trim() : undefined;
    const safeLearnerName =
      typeof body.learnerName === 'string' && body.learnerName.trim() ? body.learnerName.trim() : '';

    // Le jour du parent, pour lire « pour demain » ou « pour jeudi » : celui de son appareil s'il l'envoie et qu'il est à un jour au plus
    // de celui du serveur (un fuseau horaire ne décale pas davantage), sinon celui du serveur.
    const serverDay = localIsoDay(new Date());
    const todayIsoDay =
      isIsoDay(body.todayIso) && Math.abs(daysBetweenIsoDays(serverDay, body.todayIso)) <= 1 ? body.todayIso : serverDay;

    const preOnboarded = processParentPreOnboardingD13({
      rawStatementText,
      subjectBridgeColor,
      exerciseReference: safeExerciseReference,
      title: safeTitle,
      sourceOrigin: safeSourceOrigin,
      todayIsoDay,
    });
    const { mission, tcliAnalysis, zeroWaitReadyForTonight } = preOnboarded;

    const syncConfig = readSyncConfig();
    let sync: SyncOutcome;
    if (!syncConfig.enabled || !syncConfig.code) {
      sync = { queued: false, reason: 'DISABLED' };
    } else {
      sync = await queueForChild(request, { ...syncConfig, code: syncConfig.code }, body.child, mission, generation);
    }

    // Le devoir vient d'être déposé : personne ne l'a travaillé. Sans durée dans la demande, 0 (« inconnue », comme l'écran de fin de
    // mission) et jamais « 12 minutes » d'office sur la feuille du professeur ; sans prénom, celui de personne (jamais « l’enfant »).
    const safeEffectiveDurationMinutes =
      typeof body.effectiveDurationMinutes === 'number' && Number.isFinite(body.effectiveDurationMinutes)
        ? Math.max(0, Math.min(60, Math.round(body.effectiveDurationMinutes)))
        : 0;

    const notebookGuide = buildMinimalCopyNotebookGuide(mission);
    const papStripExport = buildPap16cmStripExport({
      mission,
      learnerName: safeLearnerName,
      effectiveDurationMinutes: safeEffectiveDurationMinutes,
      // Le jour local du serveur, comme l'écran de fin de mission : sans date, le moteur prend le jour UTC et date la
      // bandelette de la veille entre minuit et 2 h du matin.
      dateIso: localIsoDay(new Date()),
    });

    return NextResponse.json({
      status: 'OK',
      ferryHoldCount: getServerFerryHoldMissions().length,
      sync,
      zeroWaitReadyForTonight,
      tcliAnalysis,
      mission,
      notebookGuide,
      papStripExport,
    });
  } catch (err) {
    return NextResponse.json(
      {
        status: 'ERROR',
        message: errorMessage(err, 'Le devoir n’a pas pu être découpé en étapes. Vérifiez que l’énoncé est complet, puis réessayez.'),
      },
      { status: 400 },
    );
  }
}
