import { crossOriginRefusal } from '@/server/sync/http';
import { takeRateLimit } from '@/server/rate-limit';
import { readPublishedVoice, voiceOnDemand } from '@/server/agent/content-voice';
import { withAgentLifecycle } from '@/server/agent/lifecycle';
import { lessonAccess } from '@/server/famille/lesson-access';

export const dynamic = 'force-dynamic';

const notFound = () => new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });

/** Voix ElevenLabs d'une phrase d'un contenu publié que cet appareil ou ce compte reçoit (voir `/api/famille/voix`). */
export async function GET(request: Request, { params }: { params: Promise<{ cle: string }> }) {
  const { cle } = await params;
  if (!/^[0-9a-f]{16}$/u.test(cle)) return notFound();
  return withAgentLifecycle(async () => {
    const { scope } = await lessonAccess(request);
    if (scope instanceof Response) return scope;
    let bytes: Buffer | null = null;
    try {
      bytes = await readPublishedVoice(scope, cle);
    } catch {
      bytes = null;
    }
    if (!bytes) return notFound();
    return new Response(new Uint8Array(bytes), {
      headers: {
        'Content-Type': 'audio/mpeg',
        'Content-Length': String(bytes.length),
        'Cache-Control': 'private, max-age=86400',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  });
}

/** Prépare une phrase absente du manifeste. Aucun texte soumis par le client. */
export async function POST(request: Request, { params }: { params: Promise<{ cle: string }> }) {
  const refusal = crossOriginRefusal(request);
  if (refusal) return refusal;
  const { cle } = await params;
  if (!/^[0-9a-f]{16}$/u.test(cle)) return notFound();
  const budget = takeRateLimit('content-voice', request, { limit: 90, windowMs: 60000 });
  if (!budget.allowed) return new Response(null, { status: 429, headers: { 'Retry-After': String(budget.retryAfterS) } });
  try {
    const bytes = await voiceOnDemand(request, cle);
    if (!bytes) return notFound();
    return new Response(new Uint8Array(bytes), {
      headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
    });
  } catch {
    return new Response(null, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
