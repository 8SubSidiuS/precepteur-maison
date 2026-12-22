import { lessonSpeechRequest } from '@/engines/lesson-visual/activities/schema';
import { lessonSpeech } from '@/server/agent/lesson-speech';
import { readJsonLimited, tooLargeResponse } from '@/server/body';
import { takeRateLimit } from '@/server/rate-limit';
import { crossOriginRefusal, jsonNoStore } from '@/server/sync/http';
export async function POST(request: Request) {
  const refusal = crossOriginRefusal(request);
  if (refusal) return refusal;
  const budget = takeRateLimit('lesson-speech', request, { limit: 90, windowMs: 60000 });
  if (!budget.allowed)
    return jsonNoStore(
      { error: 'Réessaie dans un instant.' },
      { status: 429, headers: { 'Retry-After': String(budget.retryAfterS) } }
    );
  const body = await readJsonLimited(request, 4096);
  if (!body.ok)
    return body.reason === 'too-large'
      ? tooLargeResponse()
      : jsonNoStore({ error: 'Phrase invalide.' }, { status: 400 });
  const line = lessonSpeechRequest.safeParse(body.body);
  if (!line.success) return jsonNoStore({ error: 'Phrase invalide.' }, { status: 400 });
  try {
    const audio = await lessonSpeech(line.data, request);
    return new Response(new Uint8Array(audio), {
      headers: { 'Content-Type': 'audio/wav', 'Cache-Control': 'private, no-store' },
    });
  } catch {
    return jsonNoStore(
      {
        error:
          'Le son n’a pas démarré. Réessaie dans un instant.',
      },
      { status: 503 }
    );
  }
}
