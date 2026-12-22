import { readSyncConfig, SYNC_CODE_MIN_LENGTH } from '@/server/sync/config';
import { getDeviceRegistry, isDeviceToken } from '@/server/sync/devices';
import { authenticateDevice, jsonNoStore } from '@/server/sync/http';
import { deviceCookie, isLegacyDeviceToken, readCookie, SYNC_COOKIE } from '@/server/sync/pairing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * La synchronisation est-elle activée sur ce serveur, cet appareil est-il associé, et que peut-il ?
 * - `childKeys` : les enfants qu'il reçoit (devoirs, leçons, coffre) ;
 * - `parentRights` : droits parent de ce navigateur maintenant (envoyer, gérer les appareils, tout le coffre),
 *   `parentRightsVia` dit d'où ils viennent : `confirmation` (confirmation parent ouverte, voir
 *   `parentRightsExpiresInMs`) ou `account` (appareil associé par le compte d'un parent invité). Un appareil n'a
 *   plus de rôle : parents et enfants se servent des mêmes ;
 * - `formerParent` : appareil associé autrefois comme « appareil d'un parent ». Il reçoit encore tous les enfants
 *   (`childKeys`) tant que ses destinataires ne sont pas confirmés, mais ne parle au nom d'aucun enfant (relectures) ;
 * - `role` : compatibilité avec les écrans d'avant les appareils partagés (`parent` si `parentRights`) ;
 * - `awaitingFirstKey` : ancien cookie (Tome 9), qui sera échangé contre un jeton lié à la clé
 *   de la première demande de devoirs ;
 * - `legacyRefused` : ancien cookie déjà échangé par un autre appareil, il faut réassocier celui-ci ;
 * - `codeTooShort` : un code famille est réglé sur le serveur, mais il est trop court.
 *
 * Un appareil associé reçoit à nouveau son cookie : il reste valable un an après la dernière
 * visite, pas un an après l'association.
 */
export async function GET(request: Request) {
  const config = readSyncConfig();
  const base = {
    enabled: config.enabled,
    paired: false,
    parentRights: false,
    parentRightsVia: null as 'confirmation' | 'account' | null,
    parentRightsExpiresInMs: null as number | null,
    formerParent: false,
    role: null as 'parent' | 'child' | null,
    childKeys: [] as string[],
    deviceId: null as string | null,
    awaitingFirstKey: false,
    legacy: false,
    legacyRefused: false,
    codeTooShort: config.codeTooShort,
    codeMinLength: SYNC_CODE_MIN_LENGTH,
  };
  if (!config.enabled || !config.code) return jsonNoStore(base);
  const enabled = { ...config, code: config.code };
  const principal = await authenticateDevice(request, enabled, getDeviceRegistry(config.dataDir, config.code));
  if (!principal) {
    return jsonNoStore({ ...base, legacyRefused: isLegacyDeviceToken(readCookie(request, SYNC_COOKIE), enabled) });
  }
  const token = readCookie(request, SYNC_COOKIE);
  const refresh = principal.device && isDeviceToken(token) ? { 'Set-Cookie': deviceCookie(request, token) } : undefined;
  const parent = principal.parent;
  return jsonNoStore(
    {
      ...base,
      paired: true,
      parentRights: parent !== null,
      parentRightsVia: parent?.via ?? null,
      parentRightsExpiresInMs: parent?.via === 'confirmation' ? Math.max(0, parent.expiresAtMs - Date.now()) : null,
      formerParent: principal.device ? principal.device.role === 'parent' && !principal.device.familyAccountId : false,
      role: parent ? 'parent' : 'child',
      childKeys: principal.childKeys,
      deviceId: principal.device?.id ?? null,
      awaitingFirstKey: principal.legacyPending,
      legacy: principal.legacyPending || principal.device?.legacy === true,
    },
    { headers: refresh }
  );
}
