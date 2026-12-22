import { publishDeviceChanged } from '@/server/sync/bus';
import { childAuthorityKeys } from '@/server/sync/devices';
import { devicePublicView, jsonNoStore, requirePairedDevice } from '@/server/sync/http';
import { clearedPairingCookie } from '@/server/sync/pairing';
import { withAgentLifecycle } from '@/server/agent/lifecycle';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Appareils associés à la famille (droits parent : confirmation parent sur ce navigateur) : enfants reçus, dernière visite. */
export async function GET(request: Request) {
  const access = await requirePairedDevice(request, { parent: true });
  if ('refusal' in access) return access.refusal;
  const self = access.principal.device?.id ?? null;
  const devices = await access.devices.list();
  const allowed = (device: (typeof devices)[number]) => !access.principal.accountChildKeys ||
    (device.familyAccountId === access.principal.familyAccountId ||
      (childAuthorityKeys(device).length > 0 && device.childKeys.every(k => access.principal.accountChildKeys!.includes(k))));
  return jsonNoStore({
    status: 'OK',
    devices: devices.filter(allowed).map((device) => ({ ...devicePublicView(device), current: device.id === self })),
  });
}

/**
 * Révoquer un appareil (`?id=app-…`, droits parent) : son jeton ne vaut plus rien, ses flux ouverts
 * sont coupés. Il devra être réassocié avec le code famille.
 */
export async function DELETE(request: Request) {
  return withAgentLifecycle(async () => {
    const access = await requirePairedDevice(request, { parent: true });
    if ('refusal' in access) return access.refusal;
    const id = new URL(request.url).searchParams.get('id') ?? '';
    if (access.principal.accountChildKeys) {
      const target = await access.devices.get(id);
      if (!target || !(target.familyAccountId === access.principal.familyAccountId ||
        (childAuthorityKeys(target).length > 0 && target.childKeys.every(k => access.principal.accountChildKeys!.includes(k)))))
        return jsonNoStore({ status: 'NOT_FOUND', message: 'Cet appareil n’est plus relié.' }, { status: 404 });
    }
    const revoked = /^app-[0-9a-f]{10}$/.test(id) && (await access.devices.revoke(id));
    if (!revoked) {
      return jsonNoStore({ status: 'NOT_FOUND', message: 'Cet appareil n’est plus relié.' }, { status: 404 });
    }
    publishDeviceChanged(id);
    const self = access.principal.device?.id === id;
    return jsonNoStore(
      { status: 'OK', revoked: id },
      self ? { headers: { 'Set-Cookie': clearedPairingCookie(request) } } : {},
    );
  });
}
