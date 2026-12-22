import { withAgentLifecycle, agentFamilyGeneration } from '@/server/agent/lifecycle';
import { familyChildren } from '@/server/agent/service';
import { readJsonLimited } from '@/server/body';
import {
  isSharedStateId,
  isWriterMark,
  readSharedChildState,
  readSharedChildStateHeader,
  sentOutcome,
  writeSharedChildState,
  type SharedChildState,
} from '@/server/famille/child-state';
import { lessonAccess } from '@/server/famille/lesson-access';
import { takeRateLimit } from '@/server/rate-limit';
import { getBackupStore } from '@/server/sync/backups';
import { isChildKey, readSyncConfig } from '@/server/sync/config';
import { crossOriginRefusal, jsonNoStore } from '@/server/sync/http';
import { validateSharedWrite } from '@/stores/sharedDocuments';
import { BACKUP_MAX_BYTES, type ProfileBackup } from '@/stores/backupFormat';
import { profileFromBackup } from '@/stores/profileArchiveFormat';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Le corps est `{ child, ifRevision, ifState, backup, writer }` : quelques octets de plus que l'état lui-même. */
const MAX_REQUEST_BYTES = BACKUP_MAX_BYTES + 4096;

/**
 * État partagé de chaque enfant (le même sur tous les appareils de la famille), avec la même portée que les leçons et les
 * devoirs (`lessonAccess`) : compte responsable ou parent connecté → tous les enfants ; compte d'un enfant relié → le sien ;
 * appareil associé → ceux qu'il reçoit (tous avec la confirmation parent). Aucun code famille n'est demandé.
 *
 * - `GET` : les enfants que cette demande peut reprendre (`children` : clé, prénom, `placeholder` pour le prénom provisoire d'une
 *   famille sans liste, version de leur état ou `null` ; `pupil` : l'enfant du compte connecté quand c'est le compte d'un enfant) ;
 * - `GET ?child=<clé>` : l'état de cet enfant (`state`, `revision`, `backup`), ou, s'il n'en a pas encore, sa dernière copie du
 *   coffre (`revision: 0`, `seeded: 'coffre'`) ; `&state=<id>&since=<version>` : `unchanged: true` quand rien n'a bougé depuis ;
 *   `&sent=<marque>&sentFrom=<version>` : ce qu'est devenu l'envoi qui portait cette marque (`sentRevision` : la version qu'il a
 *   produite, `null` s'il n'est pas arrivé ; `sentUnknown: true` quand on ne le sait plus, voir `sentOutcome`) ;
 * - `PUT { child, ifRevision, ifState?, backup, writer? }` : range le nouvel état s'il part de la version courante du même document
 *   (200, `state` et nouvelle `revision`), sinon 409 `STALE` avec la version courante, que l'appareil fusionne avant de renvoyer.
 *   `writer` : marque de cet envoi, pour que l'appareil sache où il est arrivé si la réponse se perd. Les droits sont vérifiés avant
 *   de lire le corps, puis de nouveau sous le verrou de la famille.
 *
 * Synchronisation éteinte (installation locale) : 200 `SYNC_DISABLED`, sans rien lire, pour ne pas inscrire d'erreur dans
 * la console à chaque ouverture. Ni le contenu d'un état ni le corps d'une demande ne passent par le journal du serveur.
 */

const disabled = () => jsonNoStore({ status: 'SYNC_DISABLED' });

function limited(request: Request): Response | null {
  return takeRateLimit('family-state', request, { limit: 240, windowMs: 60_000 }).allowed
    ? null
    : jsonNoStore({ status: 'RATE_LIMITED', message: 'Réessayez dans une minute.' }, { status: 429, headers: { 'Retry-After': '60' } });
}

/** Une version de l'état, telle que l'appareil la reçoit. */
const versionOf = (state: SharedChildState) => ({ state: state.id, revision: state.revision, backup: state.backup });

const notThisChild = () =>
  jsonNoStore({ status: 'NOT_THIS_CHILD', message: 'Cet enfant n’est pas accessible depuis ce compte ou cet appareil.' }, { status: 403 });

interface Reachable {
  children: { key: string; name: string; placeholder?: true }[];
  pupil: string | null;
}

/** Enfants de la famille que cette demande peut lire et écrire, ou le refus à renvoyer. */
async function reachableChildren(request: Request): Promise<Reachable | Response> {
  const { scope, pupil } = await lessonAccess(request);
  if (scope instanceof Response) return scope;
  const children = (await familyChildren())
    .filter((child) => scope === null || scope.includes(child.key))
    .map((child) => ({ key: child.key, name: child.name, ...('placeholder' in child && child.placeholder ? { placeholder: true as const } : {}) }));
  return { children, pupil: typeof pupil === 'string' && children.some((child) => child.key === pupil) ? pupil : null };
}

/** Dernière copie du coffre rangée pour cet enfant : le point de départ d'un enfant qui n'a pas encore d'état partagé. */
async function latestVaultCopy(child: string): Promise<ProfileBackup | null> {
  const { dataDir, code } = readSyncConfig();
  if (!code) return null;
  const store = getBackupStore(dataDir, code);
  const candidates = (await store.list())
    .filter((entry) => entry.childKey === child && !entry.damaged)
    .sort((a, b) => b.savedAtUtc.localeCompare(a.savedAtUtc));
  for (const entry of candidates) {
    const found = await store.get(entry.profileId);
    if (found && found.entry.childKey === child) return profileFromBackup(found.backup);
  }
  return null;
}

async function guarded(action: string, task: () => Promise<Response>): Promise<Response> {
  try {
    return await task();
  } catch (error) {
    console.error(`[état partagé] ${action} impossible :`, (error as NodeJS.ErrnoException)?.code ?? 'erreur inconnue');
    return jsonNoStore({ status: 'ERROR', message: 'L’état partagé de la famille a rencontré une erreur.' }, { status: 500 });
  }
}

export function GET(request: Request) {
  if (!readSyncConfig().enabled) return disabled();
  return guarded('lecture', () => withAgentLifecycle(async () => {
    const refusal = limited(request);
    if (refusal) return refusal;
    const reachable = await reachableChildren(request);
    if (reachable instanceof Response) return reachable;
    const { children, pupil } = reachable;
    const params = new URL(request.url).searchParams;
    const child = params.get('child');
    if (child === null) {
      const listed = await Promise.all(children.map(async (entry) =>
        ({ ...entry, revision: (await readSharedChildStateHeader(entry.key))?.revision ?? null })));
      return jsonNoStore({ status: 'OK', children: listed, pupil });
    }
    if (!isChildKey(child) || !children.some((entry) => entry.key === child)) return notThisChild();
    const header = await readSharedChildStateHeader(child);
    const sent = params.get('sent');
    const sentFrom = params.get('sentFrom');
    const outcome = isWriterMark(sent) && sentFrom !== null && /^\d{1,15}$/.test(sentFrom)
      ? sentOutcome(header, sent, Number(sentFrom))
      : undefined;
    const sentField = outcome === undefined ? {} : outcome === 'unknown' ? { sentUnknown: true } : { sentRevision: outcome };
    // Rien n'a bougé : la réponse ne relit pas l'état lui-même.
    if (header && params.get('state') === header.id && params.get('since') === String(header.revision)) {
      return jsonNoStore({ status: 'OK', child, state: header.id, revision: header.revision, unchanged: true, ...sentField });
    }
    const state = header ? await readSharedChildState(child) : null;
    if (state) return jsonNoStore({ status: 'OK', child, ...versionOf(state), ...sentField });
    const seed = await latestVaultCopy(child);
    return jsonNoStore({ status: 'OK', child, revision: 0, backup: seed, ...(seed ? { seeded: 'coffre' } : {}), ...sentField });
  }));
}

export function PUT(request: Request) {
  if (!readSyncConfig().enabled) return disabled();
  const generation = agentFamilyGeneration();
  return guarded('écriture', async () => {
    const crossOrigin = crossOriginRefusal(request);
    if (crossOrigin) return crossOrigin;
    if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
      return jsonNoStore({ status: 'JSON_REQUIRED', message: 'JSON requis.' }, { status: 415 });
    }
    const refusal = limited(request);
    if (refusal) return refusal;
    // Les droits d'abord : un corps d'un mégaoctet n'est lu et validé que pour qui peut écrire.
    const allowed = await reachableChildren(request);
    if (allowed instanceof Response) return allowed;
    if (allowed.children.length === 0) return notThisChild();
    const read = await readJsonLimited(request, MAX_REQUEST_BYTES);
    if (!read.ok) {
      return read.reason === 'too-large'
        ? jsonNoStore({ status: 'TOO_LARGE', message: 'Cet état dépasse 1 Mo.' }, { status: 413 })
        : jsonNoStore({ status: 'INVALID_STATE', message: 'Demande illisible.' }, { status: 400 });
    }
    const body = read.body && typeof read.body === 'object' && !Array.isArray(read.body) ? (read.body as Record<string, unknown>) : {};
    const { child, ifRevision, ifState, writer } = body;
    if (isChildKey(child) && !allowed.children.some((entry) => entry.key === child)) return notThisChild();
    const backup = isChildKey(child) ? await validateSharedWrite(body.backup) : null;
    if (!isChildKey(child) || typeof ifRevision !== 'number' || !Number.isSafeInteger(ifRevision) || ifRevision < 0 || !backup ||
        (writer !== undefined && !isWriterMark(writer)) || (ifState !== undefined && ifState !== '' && !isSharedStateId(ifState))) {
      return jsonNoStore({ status: 'INVALID_STATE', message: 'Ce n’est pas un état de Précepteur valide.' }, { status: 400 });
    }
    // Lire et valider hors du verrou ; les droits sont relus sous le même verrou qu'une remise à zéro de la famille.
    return withAgentLifecycle(async () => {
      if (generation !== agentFamilyGeneration()) {
        return jsonNoStore({ status: 'FAMILY_CHANGED', message: 'La famille a changé pendant cet envoi.' }, { status: 409 });
      }
      const reachable = await reachableChildren(request);
      if (reachable instanceof Response) return reachable;
      if (!reachable.children.some((entry) => entry.key === child)) return notThisChild();
      const result = await writeSharedChildState(child, ifRevision, backup, {
        writer: writer as string | undefined,
        ifState: ifState as string | undefined,
      });
      if ('stale' in result) {
        const current = result.stale;
        return jsonNoStore(
          { status: 'STALE', child, ...(current ? versionOf(current) : { revision: 0, backup: null }) },
          { status: 409 },
        );
      }
      return jsonNoStore({ status: 'OK', child, state: result.id, revision: result.revision });
    });
  });
}
