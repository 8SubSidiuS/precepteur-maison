import { getAdultRegistry } from '@/server/famille/adults';
import { sharingTransaction } from '@/server/famille/sharing';
import { jsonNoStore, requireChildAccess, requirePairedDevice } from '@/server/sync/http';
import { withAgentLifecycle } from '@/server/agent/lifecycle';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Child transparency: names and rights for this recipient only, no account, email or invitation IDs. */
export async function GET(request: Request) {
  return withAgentLifecycle(async () => {
    const key = new URL(request.url).searchParams.get('child') ?? '';
    const paired = await requirePairedDevice(request);
    if ('refusal' in paired) return paired.refusal;
    const access = await requireChildAccess(paired, request, key);
    if ('refusal' in access) return access.refusal;
    const registry = await getAdultRegistry(access.config.dataDir, access.config.code).read();
    const responsible = registry.adults.find(a => a.accountId === registry.responsibleAccountId);
    if (!responsible) return jsonNoStore({ adults: [] }, { headers: access.headers });
    const invited = await sharingTransaction(data => data.grants.filter(g => g.revokedAt === undefined)
      .filter((g, index, all) => all.findIndex(other => other.accountId === g.accountId) === index)
      .map(g => ({ name: g.name, responsible: false })), false);
    return jsonNoStore({ adults: [{ name: responsible.name, responsible: true }, ...invited] }, { headers: access.headers });
  });
}
