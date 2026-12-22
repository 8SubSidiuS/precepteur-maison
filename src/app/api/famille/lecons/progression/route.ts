import { z } from 'zod';
import { SPATIAL_LESSON_MAPS_6E_CATALOG } from '@/engines/scaffolding-6e/spatial-lesson-map';
import { agentError } from '@/server/agent/http';
import { agentFamilyGeneration, withAgentLifecycle } from '@/server/agent/lifecycle';
import { familyChildren } from '@/server/agent/service';
import { AgentError } from '@/server/agent/storage';
import { readJsonLimited } from '@/server/body';
import { homeworkCatalogue } from '@/server/famille/homework';
import { lessonAccess } from '@/server/famille/lesson-access';
import { completedLessons } from '@/server/famille/lesson-completions';
import { memberNameKey } from '@/server/sync/family';
import { crossOriginRefusal, jsonNoStore } from '@/server/sync/http';

export const dynamic = 'force-dynamic';
const batch = z.object({ lessons: z.array(z.string().min(1).max(80)).min(1).max(100) }).strict();
async function handle(request: Request) {
  const generation = agentFamilyGeneration();
  try {
    let ids: string[] = [];
    if (request.method === 'POST') {
      const refusal = crossOriginRefusal(request);
      if (refusal) return refusal;
      if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') throw new AgentError('JSON requis.', 415);
      const input = await readJsonLimited(request, 16 * 1024);
      if (!input.ok) throw new AgentError('Demande illisible.', 400);
      ids = batch.parse(input.body).lessons;
    }
    return await withAgentLifecycle(async () => {
      if (generation !== agentFamilyGeneration()) throw new AgentError('La famille a changé.', 409);
      const { scope, pupil } = await lessonAccess(request);
      if (scope instanceof Response) return scope;
      const params = new URL(request.url).searchParams;
      const key = params.get('child'), name = params.get('name');
      if (!key && !name) throw new AgentError('Profil requis.', 400);
      const matches = (await familyChildren()).filter(c => (!key || c.key === key) &&
        (!name || memberNameKey(c.name) === memberNameKey(name)) && (!scope || scope.includes(c.key)));
      if (matches.length !== 1 || (params.get('compte') === '1' && !pupil)) throw new AgentError('Profil indisponible.', 403);
      const child = matches[0].key;
      let accepted = ids;
      if (ids.some(id => !Object.hasOwn(SPATIAL_LESSON_MAPS_6E_CATALOG, id))) {
        const catalogue = await homeworkCatalogue(child, 'child', false);
        accepted = ids.filter(id => Object.hasOwn(SPATIAL_LESSON_MAPS_6E_CATALOG, id) || catalogue.get(id)?.content?.kind === 'lesson');
      }
      return jsonNoStore({ child, completed: completedLessons(child, accepted) });
    });
  } catch (error) { return agentError(error); }
}
export { handle as GET, handle as POST };
