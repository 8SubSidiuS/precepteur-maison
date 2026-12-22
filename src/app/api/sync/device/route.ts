import { bodyAsObject, readJsonLimited, SMALL_BODY_BYTES, tooLargeResponse } from '@/server/body';
import { publishDeviceChanged } from '@/server/sync/bus';
import { cleanChildKeys } from '@/server/sync/devices';
import {
  devicePublicView,
  familyCodeRefusal,
  isKnownChildKey,
  jsonNoStore,
  requirePairedDevice,
} from '@/server/sync/http';
import { checkFamilyCode } from '@/server/sync/pairing';
import { agentFamilyGeneration, withAgentLifecycle } from '@/server/agent/lifecycle';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Les enfants dont cet appareil reçoit les devoirs : `{ childKeys, code }` (Réglages › Appareils).
 * Sans confirmation parent ouverte sur ce navigateur, le code famille est redemandé : un enfant curieux
 * ne peut pas s'abonner aux devoirs d'un frère ou d'une sœur. Avec la confirmation, il n'est pas demandé.
 * Un ancien appareil « parent » qui change ce qu'il reçoit devient un appareil ordinaire.
 */
export async function PUT(request: Request) {
  const generation = agentFamilyGeneration();
  const read = await readJsonLimited(request, SMALL_BODY_BYTES);
  if (!read.ok && read.reason === 'too-large') return tooLargeResponse();
  const body = bodyAsObject(read) as { childKeys?: unknown; code?: unknown };
  return withAgentLifecycle(async () => {
    if (generation !== agentFamilyGeneration()) {
      return jsonNoStore(
        {
          status: 'FAMILY_CHANGED',
          message: 'La famille a changé pendant cette demande. Vérifiez les destinataires puis réessayez.',
        },
        { status: 409 },
      );
    }
    const access = await requirePairedDevice(request);
    if ('refusal' in access) return access.refusal;
    const { device } = access.principal;
    if (!device) {
      return jsonNoStore(
        {
          status: 'REPAIR_NEEDED',
          message:
            'Cet appareil a été relié avant la mise à jour de sécurité : reliez-le à nouveau avec le code famille.',
        },
        { status: 403 },
      );
    }
    if (!access.principal.parent) {
      if (typeof body.code !== 'string' || !body.code.trim()) {
        return jsonNoStore(
          { status: 'CODE_REQUIRED', message: 'Le code famille est demandé pour changer ce que reçoit cet appareil.' },
          { status: 403 },
        );
      }
      const codeRefusal = familyCodeRefusal(checkFamilyCode(request, body.code, access.config), request);
      if (codeRefusal) return codeRefusal;
    }
    const childKeys = cleanChildKeys(body.childKeys);
    if (!childKeys) {
      return jsonNoStore({ status: 'INVALID_KEYS', message: 'Liste de destinataires invalide.' }, { status: 400 });
    }
    if (access.principal.accountChildKeys && childKeys.some(key => !access.principal.accountChildKeys!.includes(key)))
      return jsonNoStore({ status: 'NOT_FOUND', message: 'Destinataire indisponible.' }, { status: 404 });
    for (const key of childKeys) {
      if (!(await isKnownChildKey(key, access.config.dataDir))) {
        return jsonNoStore(
          { status: 'UNKNOWN_RECIPIENT', message: 'Un destinataire n’existe plus dans la liste famille.' },
          { status: 400 },
        );
      }
    }
    const updated = await access.devices.setChildKeys(device.id, childKeys);
    if (!updated)
      return jsonNoStore({ status: 'NOT_PAIRED', message: 'Cet appareil n’est plus relié.' }, { status: 401 });
    publishDeviceChanged(device.id);
    return jsonNoStore({ status: 'OK', device: devicePublicView(updated) });
  });
}
