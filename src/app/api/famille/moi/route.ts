import { getAdultRegistry } from '@/server/famille/adults';
import { readPorteIdentity } from '@/server/famille/porte-assertion';
import { readSyncConfig } from '@/server/sync/config';
import { jsonNoStore } from '@/server/sync/http';
import { familyAccount } from '@/server/famille/sharing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Qui est connecté au site, vu par la famille (Tome 15, lot 1) :
 * - `identity` : la porte du site a attesté un compte pour cette demande (jamais vrai sans son réglage) ;
 * - `responsibleExists` : la famille a un responsable ;
 * - `adult` : quand ce compte est un adulte connu de la famille, son nom et s'il en est le responsable ; sinon `null`.
 *
 * L'identifiant du compte ne sort pas, ni rien des autres adultes.
 *
 * Synchronisation éteinte : il n'y a pas de famille, donc rien à dire. La réponse est un 200 « rien », comme celle de
 * `/api/sync/status`, et non un 404 : la page des Réglages fait cette lecture à chaque ouverture, et un refus s'inscrirait
 * comme une erreur dans la console du navigateur d'une installation qui n'a rien réglé.
 */
export async function GET(request: Request) {
  const config = readSyncConfig();
  if (!config.enabled || !config.code) return jsonNoStore({ status: 'OK', identity: false, responsibleExists: false, adult: null });
  const identity = readPorteIdentity(request);
  const { responsibleAccountId, adults } = await getAdultRegistry(config.dataDir, config.code).read();
  const known = identity ? adults.find((adult) => adult.accountId === identity.accountId) : undefined;
  const shared = identity && responsibleAccountId !== identity.accountId ? await familyAccount(request) : null;
  if (shared?.kind === 'parent') return jsonNoStore({ status: 'OK', identity: true, responsibleExists: true,
    adult: { name: shared.name, responsible: false }, sharing: true });
  return jsonNoStore({
    status: 'OK',
    ...(shared?.kind === 'unclaimed' ? { canClaim: true } : {}),
    identity: identity !== null,
    responsibleExists: responsibleAccountId !== null,
    adult: known ? { name: known.name, responsible: known.accountId === responsibleAccountId } : null,
  });
}
