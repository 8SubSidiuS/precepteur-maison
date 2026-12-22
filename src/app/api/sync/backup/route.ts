import { rateLimitRefusal } from '@/server/rate-limit';
import { getBackupStore, type BackupEntry, type BackupVersion } from '@/server/sync/backups';
import { isChildKey } from '@/server/sync/config';
import { jsonNoStore, parentOnly, readBodyTextLimited, requirePairedDevice, type DeviceAccess } from '@/server/sync/http';
import { BACKUP_MAX_BYTES, isIsoDateTime, PROFILE_ID_PATTERN, utf8Length } from '@/stores/backupFormat';
import { parseRestorableBackup, PROFILE_ARCHIVE_FORMAT, PROFILE_ARCHIVE_MAX_BYTES } from '@/stores/profileArchiveFormat';
import { agentFamilyGeneration, withAgentLifecycle } from '@/server/agent/lifecycle';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Le corps est `{ "backup": …, "base": …, "overwrite": …, "childKey": … }` : quelques octets de plus que la sauvegarde elle-même. */
const MAX_REQUEST_BYTES = PROFILE_ARCHIVE_MAX_BYTES + 4096;

/**
 * Coffre de la famille : une copie des profils d'enfants sur ce serveur, jamais ailleurs. Réservé aux
 * appareils associés par jeton (l'ancien cookie, pas encore échangé, ne suffit pas : il ne dit pas qui
 * écrit). Ni le contenu d'une sauvegarde ni le corps d'une demande ne passent par le journal du serveur.
 *
 * Cloisonné par enfant, comme les devoirs : avec les droits parent (confirmation parent sur ce navigateur), on voit et
 * range tout ; sinon, un appareil ne liste, ne lit et ne range que les entrées dont la clé d'enfant (`childKey`) est
 * l'un des enfants qu'il reçoit. Une entrée sans clé (rangée avant le cloisonnement) n'est lisible qu'avec les droits
 * parent, jusqu'à ce qu'un appareil de l'enfant la renvoie avec sa clé. Ce qui n'est pas à l'appareil est « introuvable » (404), jamais « interdit » : la réponse ne dit pas
 * si un autre enfant a une copie.
 *
 * Tout ce qui tombe en panne (registre des appareils illisible, disque) répond 500 `ERROR` sans détail :
 * le journal garde le code de l'erreur, jamais son message (il pourrait citer un chemin ou un contenu).
 */

/** Cette entrée est-elle à cet appareil ? Avec les droits parent : toujours. Sinon : seulement les enfants reçus. */
function visibleTo(access: DeviceAccess, entry: Pick<BackupEntry, 'childKey'>): boolean {
  const { principal } = access;
  if (principal.accountChildKeys) return entry.childKey !== undefined && principal.accountChildKeys.includes(entry.childKey);
  if (principal.parent) return true;
  return entry.childKey !== undefined && principal.childKeys.includes(entry.childKey);
}

/** Un appareil associé par jeton, sinon la réponse de refus (ancien cookie pas encore échangé). */
async function requireTokenDevice(request: Request, options: { parent?: true } = {}): Promise<DeviceAccess | { refusal: Response }> {
  const access = await requirePairedDevice(request, options);
  if ('refusal' in access) return access;
  if (!access.principal.device) {
    return {
      refusal: jsonNoStore(
        {
          status: 'REPAIR_NEEDED',
          message: 'Cet appareil a été relié avant la mise à jour de sécurité : reliez-le à nouveau avec le code famille.',
        },
        { status: 403 }
      ),
    };
  }
  return access;
}

/** Exécute une demande ; toute exception devient une réponse 500 sans détail. */
async function guarded(action: string, task: () => Promise<Response>): Promise<Response> {
  try {
    return await task();
  } catch (error) {
    console.error(`[coffre] ${action} impossible :`, (error as NodeJS.ErrnoException)?.code ?? 'erreur inconnue');
    return jsonNoStore({ status: 'ERROR', message: 'Le coffre familial a rencontré une erreur.' }, { status: 500 });
  }
}

/**
 * Sans paramètre : la liste des sauvegardes (profil, prénom, date, appareil, taille, versions précédentes,
 * « abîmée »), sans leur contenu et sans le relire, limitée aux enfants de l'appareil. `?profile=<id>` : la
 * sauvegarde complète ; `&version=1|2` : une version précédente, réservée aux droits parent.
 */
export function GET(request: Request) {
  return guarded('lecture', () => withAgentLifecycle(async () => {
    const access = await requireTokenDevice(request);
    if ('refusal' in access) return access.refusal;
    const limited = rateLimitRefusal('backupRead', request);
    if (limited) return limited;
    const store = getBackupStore(access.config.dataDir, access.config.code);
    const params = new URL(request.url).searchParams;
    if (!params.has('profile')) {
      return jsonNoStore({ status: 'OK', backups: (await store.list()).filter((entry) => visibleTo(access, entry)) });
    }
    const profileId = params.get('profile') ?? '';
    if (!PROFILE_ID_PATTERN.test(profileId)) {
      return jsonNoStore({ status: 'INVALID_PROFILE', message: 'Identifiant de profil invalide.' }, { status: 400 });
    }
    const rawVersion = params.get('version');
    let version: BackupVersion = 0;
    if (rawVersion !== null) {
      if (rawVersion !== '1' && rawVersion !== '2') {
        return jsonNoStore({ status: 'INVALID_VERSION', message: 'Version attendue : 1 ou 2.' }, { status: 400 });
      }
      if (!access.principal.parent) return parentOnly().refusal;
      version = rawVersion === '1' ? 1 : 2;
    }
    const found = await store.get(profileId, version);
    // Un profil d'un autre enfant n'est pas « interdit » : pour cet appareil, il n'y est pas.
    if (!found || !visibleTo(access, found.entry)) {
      return jsonNoStore({ status: 'NOT_FOUND', message: 'Aucune sauvegarde pour ce profil.' }, { status: 404 });
    }
    return jsonNoStore({ status: 'OK', entry: found.entry, backup: found.backup });
  }));
}

/**
 * Range la sauvegarde d'un profil : `{ backup, base, overwrite, childKey }`. Validation stricte (profil v1 : 1 Mo,
 * archive avec PDF : 36 Mo), débit limité. `base` : la `savedAtUtc` de la version sur laquelle l'appareil se base ;
 * si une version plus récente est là, 409 `STALE_BASE` pour une archive v2, sauf `overwrite: true` (choix explicite
 * du parent). Les clients v1 gardent la protection historique contre les écrasements entre appareils.
 * `childKey` : l'enfant dont c'est la copie (la clé que ses devoirs utilisent). Sans droits parent, elle doit être
 * donnée et être l'un des enfants reçus (403 `NOT_THIS_CHILD` sinon, y compris si l'entrée en place est celle d'un
 * autre enfant) ; avec les droits parent, elle peut être omise (l'entrée en place garde la sienne).
 */
export function PUT(request: Request) {
  const generation = agentFamilyGeneration();
  return guarded('écriture', async () => {
    const access = await requireTokenDevice(request);
    if ('refusal' in access) return access.refusal;
    const limited = rateLimitRefusal('backupSave', request);
    if (limited) return limited;

    const text = await readBodyTextLimited(request, MAX_REQUEST_BYTES).catch(() => '');
    if (text === null) {
      return jsonNoStore({ status: 'TOO_LARGE', message: 'Cette sauvegarde dépasse la limite autorisée (1 Mo pour un ancien profil, 36 Mo avec les PDF).' }, { status: 413 });
    }
    let body: unknown = null;
    try {
      body = JSON.parse(text);
    } catch {
      // corps illisible : refusé plus bas
    }
    const fields = body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
    const rawBackup = fields.backup;
    const complete = rawBackup && typeof rawBackup === 'object' && 'format' in rawBackup && rawBackup.format === PROFILE_ARCHIVE_FORMAT;
    // La marge d'enveloppe ne relève pas la limite historique des clients v1.
    if (!complete && utf8Length(text) > BACKUP_MAX_BYTES + 4096) {
      return jsonNoStore({ status: 'TOO_LARGE', message: 'Cette ancienne sauvegarde de profil dépasse 1 Mo.' }, { status: 413 });
    }
    const backup = await parseRestorableBackup(rawBackup);
    if (!backup) {
      return jsonNoStore({ status: 'INVALID_BACKUP', message: 'Ce n’est pas une sauvegarde de Précepteur valide.' }, { status: 400 });
    }
    const childKey = fields.childKey;
    if (childKey !== undefined && childKey !== null && !isChildKey(childKey)) {
      return jsonNoStore({ status: 'INVALID_CHILD_KEY', message: 'Clé d’enfant invalide.' }, { status: 400 });
    }
    // Lire et valider hors du verrou : un envoi lent ne bloque jamais une
    // révocation. Réexaminer ensuite les droits sous le même verrou que celle-ci.
    return withAgentLifecycle(async () => {
      if (generation !== agentFamilyGeneration()) {
        return jsonNoStore(
          { status: 'FAMILY_CHANGED', message: 'La famille a changé pendant cet envoi. Vérifiez le destinataire puis réessayez.' },
          { status: 409 },
        );
      }
      const currentAccess = await requireTokenDevice(request);
      if ('refusal' in currentAccess) return currentAccess.refusal;
      const { device } = currentAccess.principal;
      const result = await getBackupStore(currentAccess.config.dataDir, currentAccess.config.code).put({
        backup,
        deviceId: device?.id ?? null,
        deviceLabel: device?.label ?? 'Appareil',
        base: isIsoDateTime(fields.base) ? fields.base : null,
        overwrite: fields.overwrite === true,
        childKey: childKey ?? null,
        allowedChildKeys: currentAccess.principal.accountChildKeys ?? (currentAccess.principal.parent ? null : currentAccess.principal.childKeys),
      });
      if ('invalid' in result) {
        return jsonNoStore({ status: 'INVALID_BACKUP', message: 'Ce n’est pas une sauvegarde de Précepteur valide.' }, { status: 400 });
      }
      if ('forbidden' in result) {
        return jsonNoStore(
          {
            status: 'NOT_THIS_CHILD',
            message:
              'Cet appareil n’est pas relié à cet enfant : dans Réglages › Appareils, choisissez de qui il reçoit les devoirs (le code famille est demandé), puis renvoyez la sauvegarde.',
          },
          { status: 403 }
        );
      }
      if ('archiveRequired' in result) {
        return jsonNoStore(
          { status: 'ARCHIVE_REQUIRED', message: 'Le coffre contient les PDF de ce profil. Mettez à jour Précepteur et récupérez la sauvegarde complète avant un nouvel envoi.' },
          { status: 409 }
        );
      }
      if ('full' in result) {
        return jsonNoStore(
          { status: 'BACKUPS_FULL', message: 'Le coffre compte déjà 12 profils : supprimez-en un depuis l’Espace Parents, après la confirmation parent.' },
          { status: 409 }
        );
      }
      if ('stale' in result) {
        return jsonNoStore(
          {
            status: 'STALE_BASE',
            message: 'Une sauvegarde plus récente de ce profil est déjà dans le coffre.',
            current: { savedAtUtc: result.stale.savedAtUtc, deviceLabel: result.stale.deviceLabel },
          },
          { status: 409 }
        );
      }
      if ('tooBig' in result) {
        return jsonNoStore({ status: 'TOO_LARGE', message: 'Cette sauvegarde dépasse la limite autorisée (1 Mo pour un ancien profil, 36 Mo avec les PDF).' }, { status: 413 });
      }
      return jsonNoStore({ status: 'OK', entry: result.entry });
    });
  });
}

/** Efface du coffre un profil et ses versions précédentes (`?profile=<id>`, droits parent seulement), même abîmé. */
export function DELETE(request: Request) {
  return guarded('suppression', () => withAgentLifecycle(async () => {
    const access = await requireTokenDevice(request, { parent: true });
    if ('refusal' in access) return access.refusal;
    const profileId = new URL(request.url).searchParams.get('profile') ?? '';
    if (!PROFILE_ID_PATTERN.test(profileId)) {
      return jsonNoStore({ status: 'INVALID_PROFILE', message: 'Identifiant de profil invalide.' }, { status: 400 });
    }
    const removed = await getBackupStore(access.config.dataDir, access.config.code).remove(profileId);
    if (!removed) return jsonNoStore({ status: 'NOT_FOUND', message: 'Aucune sauvegarde pour ce profil.' }, { status: 404 });
    return jsonNoStore({ status: 'OK', removed: profileId });
  }));
}
