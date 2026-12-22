import { bodyAsObject, readJsonLimited, SMALL_BODY_BYTES, tooLargeResponse } from '@/server/body';
import { publishDeviceChanged } from '@/server/sync/bus';
import { getFamilyRegistry, cleanMemberName, FamilyRegistryUnavailable, MAX_FAMILY_MEMBERS, type FamilyMember } from '@/server/sync/family';
import { getHomeworkInbox } from '@/server/sync/homework-inbox';
import { getBackupStore } from '@/server/sync/backups';
import { familyCodeRefusal, jsonNoStore, requirePairedDevice } from '@/server/sync/http';
import { checkFamilyCode } from '@/server/sync/pairing';
import { agentFamilyGeneration, advanceAgentFamilyGeneration, withAgentLifecycle } from '@/server/agent/lifecycle';
import { clearAtelierGrants } from '@/server/atelier-codex/consent';
import { clearAgentFamilyForReset } from '@/server/agent/reset';
import { familyAccount, revokeFamilySharingForReset } from '@/server/famille/sharing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const publicMember = ({ key, name }: FamilyMember) => ({ key, name });

function directoryError(error: unknown): Response {
  if (!(error instanceof FamilyRegistryUnavailable)) throw error;
  return jsonNoStore({ status: 'FAMILY_UNAVAILABLE', message: error.message }, { status: 503 });
}

/**
 * Destinataires de la famille (prénom → clé), proposés au parent et à l'association d'un appareil.
 * Lisible par tout appareil associé : une clé ne donne accès à rien, c'est le jeton de l'appareil
 * qui dit quelles clés il reçoit.
 */
async function listFamily(request: Request) {
  const access = await requirePairedDevice(request);
  if ('refusal' in access) return access.refusal;
  const members = await getFamilyRegistry(access.config.dataDir).list();
  return jsonNoStore({ status: 'OK', members: members.filter(m => !access.principal.accountChildKeys || access.principal.accountChildKeys.includes(m.key)).map(publicMember) });
}

export function GET(request: Request) {
  return listFamily(request).catch(directoryError);
}

/**
 * Nommer un enfant (`{ name, adoptDefault, code }`) au moment d'associer un appareil. Renvoie celui
 * qui porte déjà ce prénom s'il existe. `adoptDefault` : le profil recevait jusqu'ici les devoirs
 * « default » (appareil à un seul enfant) ; l'enfant reprend cette clé si personne ne l'a encore.
 * Avec la confirmation parent ouverte sur ce navigateur, toujours ; sinon, avec le code famille.
 */
export async function POST(request: Request) {
  const generation = agentFamilyGeneration();
  const read = await readJsonLimited(request, SMALL_BODY_BYTES);
  if (!read.ok && read.reason === 'too-large') return tooLargeResponse();
  const body = bodyAsObject(read) as { name?: unknown; adoptDefault?: unknown; code?: unknown };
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
    const account = await familyAccount(request);
    if (account?.kind === 'uninvited' || access.principal.accountChildKeys) return jsonNoStore({ status: 'PARENT_ONLY', message: 'Un accès parent actif est nécessaire pour ajouter un enfant à la famille.' }, { status: 403 });
    if (!access.principal.parent) {
      if (!access.principal.device || typeof body.code !== 'string' || !body.code.trim()) {
        return jsonNoStore(
          {
            status: 'CODE_REQUIRED',
            message: 'Le code famille est demandé pour ajouter un enfant depuis cet appareil.',
          },
          { status: 403 },
        );
      }
      const codeRefusal = familyCodeRefusal(checkFamilyCode(request, body.code, access.config), request);
      if (codeRefusal) return codeRefusal;
    }
    const name = cleanMemberName(body.name);
    if (!name) {
      return jsonNoStore(
        { status: 'INVALID_NAME', message: 'Un prénom de 1 à 40 caractères est attendu.' },
        { status: 400 },
      );
    }
    const result = await getFamilyRegistry(access.config.dataDir).add(name, {
      adoptDefault: body.adoptDefault === true,
    });
    if ('full' in result) {
      return jsonNoStore(
        { status: 'FAMILY_FULL', message: `La famille compte déjà ${MAX_FAMILY_MEMBERS} destinataires.` },
        { status: 409 },
      );
    }
    return jsonNoStore({ status: 'OK', created: result.created, member: publicMember(result.member) });
  }).catch(directoryError);
}

/**
 * Effacer du serveur la liste des prénoms et tous les devoirs envoyés (droits parent : confirmation
 * parent sur ce navigateur). Plus aucun appareil ne reçoit d'enfant : chacun devra confirmer à nouveau ses
 * destinataires (sinon un appareil resté lié à `default` recevrait les devoirs de l'enfant qui
 * reprendrait cette clé).
 */
export async function DELETE(request: Request) {
  return withAgentLifecycle(async () => {
    const access = await requirePairedDevice(request, { parent: true });
    if ('refusal' in access) return access.refusal;
    const account = await familyAccount(request);
    if (account?.kind === 'uninvited' || access.principal.accountChildKeys) return jsonNoStore({ status: 'PARENT_ONLY', message: 'Un accès parent actif est nécessaire pour remettre la famille à zéro.' }, { status: 403 });
    const family = getFamilyRegistry(access.config.dataDir);
    // Vérifier que la liste pourra être effacée avant de retirer les devoirs et les droits.
    await family.list();
    advanceAgentFamilyGeneration();
    let finish: (() => Promise<void>) | undefined;
    let result: { status: 'OK'; removedMembers: number; removedHomework: number; removedAgentDrafts: number } | undefined;
    try {
      // A reused recipient key must never inherit an earlier adult's invitation or grant.
      await clearAtelierGrants(access.config);
      await revokeFamilySharingForReset();
      // Erase durable agent content and invalidate its old context before a key can be reused.
      const clearing = await clearAgentFamilyForReset();
      try {
        // Revoke durable recipient bindings before releasing their keys, even if later cleanup fails.
        for (const id of await access.devices.clearChildKeys()) publishDeviceChanged(id);
        // Keep every backup, but detach its old recipient before that key can identify a new child.
        await getBackupStore(access.config.dataDir, access.config.code).clearChildKeys();
        const removedHomework = await getHomeworkInbox(access.config.dataDir).purgeAll();
        const removedMembers = await family.clear();
        result = { status: 'OK', removedMembers, removedHomework, removedAgentDrafts: clearing.removedAgentDrafts };
        // This closure exists ONLY after every real cleanup succeeded. Neither a
        // body flag nor a caller-supplied generation can manufacture this point.
        finish = async () => {
          try { await clearing.completeAfterFinalGenerationUnderLifecycle(); }
          catch (error) { clearing.fail(); throw error; }
        };
      } catch (error) { clearing.fail(); throw error; }
    } finally {
      advanceAgentFamilyGeneration();
    }
    if (!finish || !result) throw new Error('Family reset completion is unavailable.');
    await finish();
    return jsonNoStore(result);
  }).catch(directoryError);
}
