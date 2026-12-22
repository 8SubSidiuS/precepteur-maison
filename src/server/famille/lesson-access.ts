import { linkedChild } from '@/server/famille/child-accounts';
import { familyAccount, type FamilyAccount } from '@/server/famille/sharing';
import { jsonNoStore, requirePairedDevice } from '@/server/sync/http';
import { readCookie, SYNC_COOKIE } from '@/server/sync/pairing';

async function familyScope(request: Request, account: FamilyAccount | null) {
  const parentKeys = account?.kind === 'parent' ? account.childKeys : null;
  if (readCookie(request, SYNC_COOKIE) !== null) {
    const access = await requirePairedDevice(request);
    if ('refusal' in access) return access.refusal;
    const { device, parent, childKeys } = access.principal;
    if (!device) return jsonNoStore({ lessons: [], status: 'NOT_PAIRED' }, { status: 403 });
    // Appareil partagé : les enfants qu'il reçoit ; tous, seulement avec la confirmation parent sur ce navigateur
    // (un appareil associé par le compte d'un parent invité reste borné à ce qu'il reçoit, comme avant). Un ancien
    // appareil « parent » reçoit encore tous les enfants (`childKeys` du serveur) : il les garde ici aussi.
    if (device.familyAccountId || !parent) {
      const received = device.role === 'parent' && !device.familyAccountId ? childKeys : device.childKeys;
      return received.filter(key => !parentKeys || parentKeys.includes(key));
    }
  } else if (account?.kind !== 'responsible' && account?.kind !== 'parent') {
    return jsonNoStore({ lessons: [], status: account ? 'FAMILY_ACCESS_REQUIRED' : 'SITE_IDENTITY_REQUIRED' }, { status: 403 });
  }
  return parentKeys;
}

export async function lessonAccess(request: Request) {
  const account = await familyAccount(request);
  const pupil = account?.kind === 'uninvited' ? await linkedChild(account.accountId) : undefined;
  const scope = pupil ? [pupil] : await familyScope(request, account);
  return { account, scope, pupil };
}
