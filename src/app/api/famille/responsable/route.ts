import { bodyAsObject, readJsonLimited, SMALL_BODY_BYTES, tooLargeResponse } from '@/server/body';
import { cleanAdultName, getAdultRegistry, MAX_ADULT_NAME_LENGTH } from '@/server/famille/adults';
import { readPorteIdentity } from '@/server/famille/porte-assertion';
import { readSyncConfig } from '@/server/sync/config';
import { crossOriginRefusal, familyCodeRefusal, jsonNoStore, syncDisabledRefusal } from '@/server/sync/http';
import { checkFamilyCode } from '@/server/sync/pairing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const invalidName = () =>
  jsonNoStore(
    { status: 'INVALID_NAME', message: `Un nom de 1 à ${MAX_ADULT_NAME_LENGTH} caractères, sur une seule ligne, est attendu.` },
    { status: 400 },
  );

/**
 * Devenir le responsable de la famille (Tome 15, lot 1) : `{ code, name }`, depuis un compte connecté au site.
 * Le compte désigné sur le serveur peut confirmer ce rôle avec le code famille. Ensuite, un autre compte
 * est refusé (409). Le même compte qui recommence retrouve son enregistrement.
 *
 * Le code famille est vérifié comme à l'association d'un appareil : mêmes essais comptés, mêmes refus.
 */
export async function POST(request: Request) {
  const config = readSyncConfig();
  if (!config.enabled || !config.code) return syncDisabledRefusal(config).refusal;
  const crossOrigin = crossOriginRefusal(request);
  if (crossOrigin) return crossOrigin;
  // Pas d'en-tête `WWW-Authenticate` : ce refus est celui de l'application, pas la demande de connexion du site.
  const identity = readPorteIdentity(request);
  if (!identity) {
    return jsonNoStore(
      { status: 'IDENTITY_REQUIRED', message: 'Aucun compte connecté au site n’a été reconnu pour cette demande.' },
      { status: 401 },
    );
  }
  const read = await readJsonLimited(request, SMALL_BODY_BYTES);
  if (!read.ok && read.reason === 'too-large') return tooLargeResponse();
  const body = bodyAsObject(read) as { code?: unknown; name?: unknown };
  const codeRefusal = familyCodeRefusal(checkFamilyCode(request, body.code, config), request);
  if (codeRefusal) return codeRefusal;
  const name = cleanAdultName(body.name);
  if (!name) return invalidName();

  const result = await getAdultRegistry(config.dataDir, config.code).claimResponsible(identity.accountId, name);
  if (!result.ok) {
    if (result.reason === 'not-designated') {
      return jsonNoStore({ status: 'OWNER_ONLY', message: 'Ce compte ne peut pas devenir responsable.' }, { status: 403 });
    }
    if (result.reason === 'invalid-name') return invalidName();
    return jsonNoStore(
      { status: 'RESPONSIBLE_EXISTS', message: 'Cette famille a déjà un responsable.' },
      { status: 409 },
    );
  }
  return jsonNoStore({ status: 'OK', claimed: result.claimed, adult: { name: result.adult.name, responsible: true } });
}
