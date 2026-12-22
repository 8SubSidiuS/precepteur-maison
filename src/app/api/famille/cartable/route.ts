import { z } from 'zod';
import { agentError } from '@/server/agent/http';
import { agentFamilyGeneration, withAgentLifecycle } from '@/server/agent/lifecycle';
import { agentOrigin } from '@/server/agent/service';
import { AgentError } from '@/server/agent/storage';
import { readJsonLimited } from '@/server/body';
import { familyAccount } from '@/server/famille/sharing';
import { requestChildLink } from '@/server/famille/child-accounts';
import { directory, readCatalogue, recoverHomework, approveRecovered, prepareHomework } from '@/server/famille/homework';
import { takeRateLimit } from '@/server/rate-limit';
import { jsonNoStore } from '@/server/sync/http';

export const dynamic = 'force-dynamic';

async function handle(request: Request) {
  const generation = agentFamilyGeneration();
  try {
    if (!takeRateLimit('family-homework', request, { limit: 200, windowMs: 60000 }).allowed) throw new AgentError('Trop de demandes à la suite. Attendre une minute, puis réessayer.', 429);
    const query = new URL(request.url).searchParams;
    let body: Record<string, unknown> = {};
    if (request.method === 'POST') {
      if (request.headers.get('origin') !== agentOrigin()) throw new AgentError('Cette demande ne semble pas venir de Précepteur. Recharger la page, puis recommencer.', 403);
      const result = await readJsonLimited(request, 256 * 1024);
      if (!result.ok) throw new AgentError('Ce texte est trop long ou illisible. Rien n’a été enregistré.', 400);
      body = z.record(z.string(), z.unknown()).parse(result.body);
    }
    return await withAgentLifecycle(async () => {
      if (generation !== agentFamilyGeneration()) throw new AgentError('La liste des enfants vient de changer. Il faut recommencer.', 409);
      const account = await familyAccount(request);
      const view = await directory(account);
      if (request.method === 'GET' && !query.has('child')) return jsonNoStore(view);
      if (!account) throw new AgentError('Il faut se connecter à Précepteur pour voir ces devoirs.', 401);
      if (request.method === 'POST' && body.action === 'code' && account.kind === 'uninvited') return jsonNoStore(await requestChildLink(account.accountId));
      const child = String(body.child ?? query.get('child') ?? '');
      if (!view.children.some(c => c.key === child)) throw new AgentError('Ce compte n’a pas accès aux devoirs de cet enfant.', 403);
      const manage = query.has('gestion') || body.action === 'approve' || body.action === 'prepare';
      if (manage) {
        if (account.kind !== 'responsible' && account.kind !== 'parent') throw new AgentError('Seul un parent peut faire cette action.', 403);
        if (account.kind === 'responsible') throw new AgentError('Cette action se fait dans votre Espace Parents.', 403);
      }
      if (request.method === 'POST') {
        if (body.action === 'recover') await recoverHomework(child, body.contents);
        else if (body.action === 'prepare') await prepareHomework(child, body);
        else if (body.action === 'approve' && 'name' in account) await approveRecovered(child, z.string().max(150).parse(body.id), account.name);
        else throw new AgentError('Action inconnue.');
        return jsonNoStore({ ok: true });
      }
      return jsonNoStore(await readCatalogue(child, view.role, manage, query.get('id')));
    });
  } catch (error) { return agentError(error); }
}
export { handle as GET, handle as POST };
