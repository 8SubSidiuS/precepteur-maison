import { bodyAsObject, readJsonLimited, SMALL_BODY_BYTES, tooLargeResponse } from '@/server/body';
import { publishDeviceChanged } from '@/server/sync/bus';
import { readSyncConfig } from '@/server/sync/config';
import { deviceLabelFromUserAgent, getDeviceRegistry, isDeviceToken, MAX_DEVICES } from '@/server/sync/devices';
import { crossOriginRefusal, familyCodeRefusal, jsonNoStore, syncDisabledRefusal } from '@/server/sync/http';
import { checkFamilyCode, clearedPairingCookie, deviceCookie, readCookie, SYNC_COOKIE } from '@/server/sync/pairing';
import { withAgentLifecycle } from '@/server/agent/lifecycle';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Associer cet appareil à la famille avec le code famille : `{ code }`. Le cookie reçu contient un jeton
 * propre à cet appareil ; une nouvelle association remplace la précédente.
 *
 * Appareils partagés : plus de rôle à choisir. L'appareil associé ne reçoit encore aucun enfant (Réglages ›
 * Appareils, ou « Retrouver un profil », avec le code famille ou la confirmation parent). Les droits parent
 * viennent de la confirmation parent ouverte sur le navigateur, jamais de l'association. Un `role` envoyé par un
 * écran d'avant cette version est ignoré ; le registre range `child` (le moins de droits, y compris pour une
 * version précédente du serveur en cas de retour arrière).
 */
export async function POST(request: Request) {
  const initialConfig = readSyncConfig();
  if (!initialConfig.enabled || !initialConfig.code) return syncDisabledRefusal(initialConfig).refusal;
  const crossOrigin = crossOriginRefusal(request);
  if (crossOrigin) return crossOrigin;
  // Route ouverte : le corps est lu avec une limite, un corps illisible est traité comme vide.
  const read = await readJsonLimited(request, SMALL_BODY_BYTES);
  if (!read.ok && read.reason === 'too-large') return tooLargeResponse();
  const body = bodyAsObject(read) as { code?: unknown };
  return withAgentLifecycle(async () => {
    const config = readSyncConfig();
    if (!config.enabled || !config.code) return syncDisabledRefusal(config).refusal;
    const codeRefusal = familyCodeRefusal(checkFamilyCode(request, body.code, config), request);
    if (codeRefusal) return codeRefusal;
    const devices = getDeviceRegistry(config.dataDir, config.code);
    // Réassociation : l'ancien jeton de cet appareil ne doit pas rester valable à côté du nouveau.
    const previousToken = readCookie(request, SYNC_COOKIE);
    const previous = isDeviceToken(previousToken) ? await devices.findByToken(previousToken) : null;
    if (previous && (await devices.revoke(previous.id))) publishDeviceChanged(previous.id);

    const result = await devices.pair({
      role: 'child',
      label: deviceLabelFromUserAgent(request.headers.get('user-agent')),
    });
    if ('full' in result) {
      return jsonNoStore(
        {
          status: 'TOO_MANY_DEVICES',
          message: `La famille compte déjà ${MAX_DEVICES} appareils : révoquez-en un depuis l’Espace Parents d’un appareil relié.`,
        },
        { status: 409 },
      );
    }
    return jsonNoStore(
      { status: 'OK', paired: true, deviceId: result.device.id },
      { headers: { 'Set-Cookie': deviceCookie(request, result.token) } },
    );
  });
}

/** Dissocier cet appareil : son jeton est révoqué sur le serveur, puis le cookie est effacé. */
export async function DELETE(request: Request) {
  const crossOrigin = crossOriginRefusal(request);
  if (crossOrigin) return crossOrigin;
  return withAgentLifecycle(async () => {
    const config = readSyncConfig();
    const token = readCookie(request, SYNC_COOKIE);
    if (config.enabled && config.code && isDeviceToken(token)) {
      const devices = getDeviceRegistry(config.dataDir, config.code);
      const device = await devices.findByToken(token);
      if (device && (await devices.revoke(device.id))) publishDeviceChanged(device.id);
    }
    return jsonNoStore({ status: 'OK', paired: false }, { headers: { 'Set-Cookie': clearedPairingCookie(request) } });
  });
}
