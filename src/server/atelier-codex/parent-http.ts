import { z } from 'zod';
import { familyChildren } from '@/server/agent/service';
import { AgentError } from '@/server/agent/storage';
import { familyAccount } from '@/server/famille/sharing';
import { readSyncConfig, isChildKey } from '@/server/sync/config';
import { crossOriginRefusal, jsonNoStore } from '@/server/sync/http';
import { ATELIER_DAILY_LIMIT, ATELIER_GRANT_DAYS, SCENE_DAILY_LIMIT, atelierGrants, sceneAccess, setAtelierGrant, setSceneAccess } from './consent';
import { atelierCodexConfigured, pikoConfigured } from './provider';

const choice = z.object({
  child: z.string().refine(isChildKey),
  piko: z.literal(true).optional(),
  levels: z.literal(true).optional(),
  scenes: z.literal(true).optional(),
  action: z.enum(['allow', 'revoke']),
}).strict().refine(value => [value.levels, value.piko, value.scenes].filter(Boolean).length <= 1);

/** Private parent route, called after the existing passkey/context and lifecycle checks. */
export async function atelierParentAction(request: Request, body: Record<string, unknown>) {
  const config = readSyncConfig();
  if (!config.enabled || !config.code || (await familyAccount(request))?.kind !== 'responsible' || crossOriginRefusal(request)) {
    throw new AgentError('Seul le responsable de la famille peut gérer l’Atelier Codex.', 403);
  }
  const family = { ...config, code: config.code };
  const children = await familyChildren();
  const configured = atelierCodexConfigured();
  const game = pikoConfigured();
  if (request.method === 'POST') {
    const parsed = choice.safeParse(body);
    if (!parsed.success) throw new AgentError('Ce choix n’a pas pu être enregistré. Rechargez la page, puis réessayez.');
    const { child, action, piko, levels, scenes } = parsed.data;
    if (!children.some(member => member.key === child)) throw new AgentError('Ce profil ne fait plus partie de la famille.', 409);
    if (action === 'allow' && !(piko || levels || scenes ? game : configured)) throw new AgentError('L’Atelier Codex est indisponible sur ce serveur.', 503);
    if (scenes) await setSceneAccess(family, child, action === 'allow');
    else await setAtelierGrant(family, child, action === 'allow', levels ? 'levels' : piko ? 'piko' : 'grants');
  } else if (request.method !== 'GET') {
    throw new AgentError('Méthode refusée.', 405);
  }
  const grants = await atelierGrants(family);
  const piko = await atelierGrants(family, 'piko');
  const levels = await atelierGrants(family, 'levels');
  const writes = await sceneAccess(family);
  const serverNow = Date.now();
  return jsonNoStore({
    ...((game || piko.length || levels.length) && { pikoConfigured: game, sceneLimit: SCENE_DAILY_LIMIT }),
    configured, grantDays: ATELIER_GRANT_DAYS, dailyLimit: ATELIER_DAILY_LIMIT, serverNow,
    children: children.map(({ key, name }) => ({
      ...((game || piko.length || levels.length) && { pikoExpires: piko.find(g => g.child === key && g.expiresAt > serverNow)?.expiresAt ?? null }),
      ...(game && { scenesEnabled: Boolean(writes(key)) }),
      ...((game || levels.length) && { levelsExpires: levels.find(g => g.child === key && g.expiresAt > serverNow)?.expiresAt ?? null }),
      key, name, expiresAt: grants.find(grant => grant.child === key && grant.expiresAt > serverNow)?.expiresAt ?? null,
    })),
  }, { headers: { 'Cache-Control': 'private, no-store' } });
}
