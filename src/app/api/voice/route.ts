import { NextResponse } from 'next/server';
import { readJsonLimited, STATEMENT_MAX_CHARS, statementTooLongResponse, TEXT_BODY_BYTES, tooLargeResponse } from '@/server/body';
import { rateLimitRefusal } from '@/server/rate-limit';
import {
  organizeSpokenOrTelegraphDraft,
  tokenizeTextForKaraokeTts,
  extractStatementSemanticVocabulary,
} from '@/engines/hardware-ergonomics/writing-copilot';

/**
 * [JALON 3 — TOME 6 §3] Endpoint Backend `/api/voice` (Co-Pilote d'Écriture : STT « Parle, je range » & TTS Karaoké avec timestamps)
 * - POST : Reçoit une transcription vocale ou télégraphique brute de l’enfant + le contexte de l'étape,
 *          organise l'idée en charpente de phrase 6e à trous (« Parle, je range »),
 *          extrait les marqueurs d'incertitude épistémique (« peut-être », « euh » -> Maîtrise Fragile),
 *          et génère les timestamps mot à mot pour le lecteur TTS Karaoké doux.
 */
export async function GET(request: Request) {
  const limited = rateLimitRefusal('voice', request);
  if (limited) return limited;
  return NextResponse.json({
    status: 'READY',
    endpoint: '/api/voice',
    capabilities: [
      'STT_PARLE_JE_RANGE_ORGANIZER',
      'TTS_KARAOKE_WORD_TIMESTAMPS',
      'SEMANTIC_VOCABULARY_EXTRACTION',
    ],
  });
}

export async function POST(request: Request) {
  const limited = rateLimitRefusal('voice', request);
  if (limited) return limited;
  try {
    const read = await readJsonLimited(request, TEXT_BODY_BYTES);
    if (!read.ok && read.reason === 'too-large') return tooLargeResponse();
    const rawBody = read.ok ? read.body : null;
    if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
      return NextResponse.json(
        {
          status: 'ERROR',
          error: 'Corps JSON invalide : objet attendu.',
          message: 'Corps JSON invalide : objet attendu.',
        },
        { status: 400 }
      );
    }
    const body = rawBody as {
      rawDraft?: string;
      transcript?: string;
      text?: string;
      preFilledStarter50Pct?: string;
      actionVerb?: string;
      statementText?: string;
      speechRate?: number;
      subjectBridgeColor?:
        | 'ROUGE_MATHS'
        | 'BLEU_FRANCAIS'
        | 'JAUNE_HISTOIRE_GEO'
        | 'VERT_SVT'
        | 'VERT_SCIENCES'
        | 'VERT_SVT_SCIENCES'
        | 'VIOLET_ANGLAIS'
        | 'GRIS_AUTRE';
    };

    const rawCandidate =
      typeof body.rawDraft === 'string'
        ? body.rawDraft
        : typeof body.transcript === 'string'
          ? body.transcript
          : typeof body.text === 'string'
            ? body.text
            : '';
    const rawDraft = rawCandidate.trim();
    if (rawDraft.length > STATEMENT_MAX_CHARS) return statementTooLongResponse();
    if (!rawDraft) {
      return NextResponse.json(
        {
          status: 'ERROR',
          error: 'Aucune dictée vocale ou saisie télégraphique fournie.',
          message: 'Aucune dictée vocale ou saisie télégraphique fournie.',
        },
        { status: 400 }
      );
    }

    const safePreFilledStarter =
      typeof body.preFilledStarter50Pct === 'string'
        ? body.preFilledStarter50Pct
        : undefined;
    const safeActionVerb =
      typeof body.actionVerb === 'string' ? body.actionVerb : undefined;
    const safeStatementText =
      typeof body.statementText === 'string' ? body.statementText : undefined;
    if (safeStatementText !== undefined && safeStatementText.length > STATEMENT_MAX_CHARS) return statementTooLongResponse();

    const normalizedSubject =
      body.subjectBridgeColor === 'VERT_SCIENCES'
        ? 'VERT_SVT_SCIENCES'
        : body.subjectBridgeColor;
    const allowedSubjects = [
      'ROUGE_MATHS',
      'BLEU_FRANCAIS',
      'JAUNE_HISTOIRE_GEO',
      'VERT_SVT',
      'VERT_SVT_SCIENCES',
      'VIOLET_ANGLAIS',
      'GRIS_AUTRE',
    ] as const;
    const safeSubjectBridgeColor =
      typeof normalizedSubject === 'string' &&
      (allowedSubjects as readonly string[]).includes(normalizedSubject)
        ? (normalizedSubject as (typeof allowedSubjects)[number])
        : undefined;

    const organized = organizeSpokenOrTelegraphDraft({
      rawDraft,
      preFilledStarter50Pct: safePreFilledStarter,
      actionVerb: safeActionVerb,
      subjectBridgeColor: safeSubjectBridgeColor,
    });

    const safeSpeechRate =
      typeof body.speechRate === 'number' && Number.isFinite(body.speechRate)
        ? Math.min(1.5, Math.max(0.5, body.speechRate))
        : 0.85;

    const karaokeTokens = tokenizeTextForKaraokeTts(
      organized.assembledSentence,
      safeSpeechRate
    );

    const semanticVocabulary = safeStatementText
      ? extractStatementSemanticVocabulary(safeStatementText)
      : [];

    return NextResponse.json({
      status: 'ORGANIZED_OK',
      organizedDraft: organized,
      karaokeTokens,
      semanticVocabulary,
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      {
        status: 'ERROR',
        error: 'Erreur lors du traitement Co-Pilote Voix / Télégraphe.',
        message: detail,
        detail,
      },
      { status: 400 }
    );
  }
}
