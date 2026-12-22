import { readJsonLimited } from '@/server/body';
import { agentFamilyGeneration, withAgentLifecycle } from '@/server/agent/lifecycle';
import { agentOrigin } from '@/server/agent/service';
import { AgentError } from '@/server/agent/storage';
import { jsonNoStore } from '@/server/sync/http';
import { isChildKey } from '@/server/sync/config';
import { takeRateLimit } from '@/server/rate-limit';
import { enabled } from '@/server/reminders/push';
import { handle, identity, testDelivery } from '@/server/reminders/service';
import { dispatch } from '@/server/reminders/delivery';
import { payload } from '@/server/reminders/store';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
async function notifications(request: Request) {
  if (!enabled()) return jsonNoStore({ off: true });
  const generation = agentFamilyGeneration();
  try {
    if (!takeRateLimit('family-notifications', request, { limit: 100, windowMs: 60000 }).allowed)
      throw new AgentError('Trop de demandes à la suite. Attendre une minute, puis réessayer.', 429);
    const post = request.method === 'POST';
    if (post && request.headers.get('origin') !== agentOrigin()) throw new AgentError('Cette demande ne semble pas venir de Précepteur. Recharger la page, puis recommencer.', 403);
    const url = new URL(request.url);
    const body = post ? await readJsonLimited(request, 8192) : undefined;
    if (body && !body.ok && body.reason === 'too-large') throw new AgentError('Cette demande n’a pas pu être lue. Recharger la page, puis recommencer.', 413);
    const input = body?.ok ? payload.safeParse(body.body).data : undefined;
    const child = input?.child ?? url.searchParams.get('child');
    const person = input?.person ?? url.searchParams.get('person');
    if ((post && !input) || !isChildKey(child) || (person !== 'child' && person !== 'parent'))
      throw new AgentError('Cette demande n’a pas pu être lue. Recharger la page, puis recommencer.', 400);
    const { result, test } = await withAgentLifecycle(async () => {
      if (generation !== agentFamilyGeneration()) throw new AgentError('La liste des enfants vient de changer. Il faut recommencer.', 409);
      const who = await identity(request, person, child);
      if (input && who.context !== input.context) throw new AgentError('Le compte connecté a changé. Recharger la page, puis recommencer.', 403);
      return handle(who, input?.command, url.searchParams.get('avis'), url.searchParams.get('mode') === 'aide');
    });
    if (test && (await testDelivery(test, person)) !== 'accepted')
      throw new AgentError('L’envoi n’a pas pu être confirmé. Vérifie la connexion et attends une minute avant de réessayer.', 503);
    if (input?.command.action === 'ask' || input?.command.action === 'share')
      void dispatch(child).catch(() => undefined);
    return jsonNoStore(result);
  } catch (e) {
    if (e instanceof AgentError) return jsonNoStore({ message: e.message }, { status: e.status });
    return jsonNoStore({ message: 'Les rappels sont indisponibles pour le moment.' }, { status: 503 });
  }
}
export { notifications as GET, notifications as POST };
