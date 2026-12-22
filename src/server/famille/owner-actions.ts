import { approveRecovered, prepareHomework, readCatalogue } from './homework';
import { childrenWithAccounts, linkChild, unlinkChild } from './child-accounts';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { getAdultRegistry, cleanAdultName } from './adults';
import { readPorteIdentity } from './porte-assertion';
import { cleanInvitationEmail, familyAccount, familyAccountById, invitationEmailHash, maskedInvitationEmail, sharingTransaction,
  INVITATION_LIFETIME_MS, MAX_DAILY_INVITATIONS, MAX_PENDING_INVITATIONS } from './sharing';
import { invitationDeliveryConfigured, invitationMailConfigured, prepareInvitationAccount, sendInvitationEmail } from './invitation-delivery';
import { readSyncConfig } from '@/server/sync/config';
import { getFamilyRegistry } from '@/server/sync/family';
import { getDeviceRegistry } from '@/server/sync/devices';
import { publishDeviceChanged } from '@/server/sync/bus';
import { agentOrigin, familyChildren } from '@/server/agent/service';
import { AgentError } from '@/server/agent/storage';
import { jsonNoStore } from '@/server/sync/http';
import { revokeParentAccountAuthority } from '@/server/agent/auth';

const cleanName = (value: unknown) => { const n = cleanAdultName(value); return n && !/\p{Cf}/u.test(n) ? n : null; };
export const publicInvitation = ({ accountId: _a, emailHash: _h, requestId: _r, ...invite }: import('./sharing').FamilyInvitation) => invite;

/** Called only after the existing passkey/context admin admission, under the family lifecycle lock. */
export async function familyOwnerAction(request: Request, body: Record<string, unknown>) {
  const config = readSyncConfig(), identity = readPorteIdentity(request);
  if (!config.enabled || !config.code || !identity) throw new AgentError('Reconnectez-vous au site pour gérer les invitations.', 401);
  const registry = getAdultRegistry(config.dataDir, config.code);
  const account = await familyAccount(request);
  if (request.method === 'POST' && body.action === 'claim') {
    const name = cleanName(body.name);
    if (!name) throw new AgentError('Indiquez votre prénom, sur une seule ligne (40 caractères au plus).');
    const result = await registry.claimResponsible(identity.accountId, name);
    if (!result.ok && result.reason === 'not-designated') throw new AgentError('Ce compte n’a pas été choisi pour être responsable de la famille. Connectez-vous avec le compte prévu.', 403);
    if (!result.ok) throw new AgentError('Cette famille a déjà un responsable.', 409);
    // A single unnamed recipient keeps its existing default key and every lesson/progress binding.
    const children = await familyChildren();
    const childName = cleanName(body.defaultChildName);
    if (childName && children.length === 1 && children[0].key === 'default' && 'placeholder' in children[0])
      await getFamilyRegistry(config.dataDir).add(childName, { adoptDefault: true });
    return jsonNoStore({ ok: true });
  }
  if (account?.kind !== 'responsible' && account?.kind !== 'parent') {
    if (request.method === 'GET' && account?.kind === 'unclaimed') return jsonNoStore({ needsClaim: true, children: await familyChildren() });
    throw new AgentError('Seul le responsable de la famille peut gérer les invitations.', 403);
  }
  const query = new URL(request.url).searchParams;
  if ((request.method === 'GET' && query.has('cartable')) || (request.method === 'POST' && (body.action === 'approve' || body.action === 'prepare'))) {
    const child = String(body.child ?? query.get('child') ?? '');
    if (!(await familyChildren()).some(c => c.key === child) || account.kind === 'parent' && !account.childKeys.includes(child)) throw new AgentError('Ce profil d’enfant n’est plus dans la famille.', 404);
    if (request.method === 'GET') return jsonNoStore(await readCatalogue(child, account.kind, true, query.get('id')));
    if (body.action === 'prepare') { await prepareHomework(child, body); return jsonNoStore({ ok: true }); }
    await approveRecovered(child, z.string().max(150).parse(body.id), account.name);
    return jsonNoStore({ ok: true });
  }
  if (request.method === 'GET') return jsonNoStore(await sharingTransaction(data => ({
    needsClaim: false, name: account.name, canInvite: account.kind === 'responsible', children: [] as Awaited<ReturnType<typeof familyChildren>>,
    invitations: account.kind === 'responsible' ? data.invitations.map(publicInvitation) : [], grants: data.grants.map(({ accountId: _a, ...g }) => g),
    gateReady: invitationDeliveryConfigured(), mailReady: invitationMailConfigured(),
  }), false).then(async data => ({ ...data, children: await familyChildren(), linkedChildren: await childrenWithAccounts() })));

  if (request.method !== 'POST') throw new AgentError('Méthode refusée.', 405);
  if (body.action === 'addChild') {
    const name = cleanName(body.name);
    if (!name) throw new AgentError('Indiquez le prénom de l’enfant.');
    const children = await familyChildren();
    const result = await getFamilyRegistry(config.dataDir).add(name, { adoptDefault: children.length === 1 && 'placeholder' in children[0] });
    if ('full' in result) throw new AgentError('La famille a atteint le nombre maximal d’enfants. Aucun enfant n’a été ajouté.', 409);
    return jsonNoStore({ ok: true });
  }
  if (body.action === 'linkChild' || body.action === 'unlinkChild') {
    const child = z.string().parse(body.child);
    if (!(await familyChildren()).some(c => c.key === child && !('placeholder' in c))) throw new AgentError('Choisissez un enfant de la famille.');
    if (body.action === 'linkChild') await linkChild(child, z.string().trim().length(12).parse(body.code));
    else await unlinkChild(child);
    return jsonNoStore({ ok: true });
  }
  if (body.action === 'revoke') {
    const id = z.string().uuid().parse(body.id);
    const responsibleId = (await registry.read()).responsibleAccountId;
    const changed = await sharingTransaction(data => {
      const grant = data.grants.find(g => g.id === id), invite = data.invitations.find(i => i.id === id);
      if (!grant && !invite) throw new AgentError('Cette invitation ou cet accès n’existe plus. Rechargez la page.', 404);
      if (grant?.accountId === responsibleId) throw new AgentError('Le compte responsable ne peut pas être supprimé.', 403);
      if (!grant && account.kind !== 'responsible') throw new AgentError('Seul le responsable peut gérer les invitations.', 403);
      if (grant) grant.revokedAt ??= Date.now();
      if (invite && invite.status !== 'accepted') { invite.status = 'revoked'; delete invite.emailHash; delete invite.emailMasked; }
      return grant?.accountId;
    });
    if (changed) await revokeParentAccountAuthority(changed, id);
    if (changed) for (const device of await getDeviceRegistry(config.dataDir, config.code).list()) {
      if (device.familyAccountId === changed) {
        await getDeviceRegistry(config.dataDir, config.code).revoke(device.id);
        publishDeviceChanged(device.id);
      }
    }
    if (changed && (await familyAccountById(changed))?.kind !== 'parent') {
      // Un retrait répété ne doit pas détacher un téléphone associé à une nouvelle invitation.
      const { removeDevice } = await import('../reminders/store');
      await removeDevice(changed, 'parent');
    }
    return jsonNoStore({ ok: true });
  }
  if (account.kind !== 'responsible') throw new AgentError('Seul le responsable peut inviter une autre personne.', 403);
  const input = z.object({ action: z.literal('invite'), requestId: z.string().uuid(), email: z.string().max(254),
    name: z.string().max(40), childKeys: z.array(z.string()).min(1).max(13), delivery: z.enum(['email', 'link']) }).strict().parse(body);
  const email = cleanInvitationEmail(input.email), name = cleanName(input.name);
  if (!email || !name) throw new AgentError('Vérifiez le prénom et l’adresse mail de l’adulte.');
  if (!invitationDeliveryConfigured()) throw new AgentError('Les invitations ne sont pas encore activées. Demandez à la personne qui a installé Précepteur.', 503);
  if (input.delivery === 'email' && !invitationMailConfigured()) throw new AgentError('L’envoi de mails n’est pas encore activé. Vous pouvez créer un lien et le donner vous-même.', 503);
  const children = await familyChildren(), childKeys = children.map(child => child.key);
  if (input.childKeys.some(key => !children.some(c => c.key === key))) throw new AgentError('Un enfant n’est plus dans la famille. Rechargez la page.', 409);
  const prepared = await sharingTransaction(data => {
    const previous = data.invitations.find(i => i.requestId === input.requestId);
    if (previous) return { duplicate: true as const, invite: structuredClone(previous) };
    const now = Date.now();
    const emailHash = invitationEmailHash(email);
    const pending = data.invitations.filter(i => ['preparing', 'sent', 'uncertain'].includes(i.status) && i.expiresAt > now);
    if (pending.filter(i => i.emailHash !== emailHash).length >= MAX_PENDING_INVITATIONS ||
      data.invitations.filter(i => i.createdAt > now - 86400000).length >= MAX_DAILY_INVITATIONS)
      throw new AgentError('La limite d’invitations est atteinte. Annulez une invitation en attente ou réessayez demain.', 429);
    // A deliberate new send replaces the earlier unaccepted invitation, like the gate's activation link.
    for (const old of pending.filter(i => i.emailHash === emailHash)) {
      old.status = 'revoked'; delete old.emailHash; delete old.emailMasked;
    }
    const invite = { id: randomUUID(), requestId: input.requestId, childKeys, name, inviterName: account.name,
      emailHash, emailMasked: maskedInvitationEmail(email), createdAt: now,
      expiresAt: now + INVITATION_LIFETIME_MS, status: 'preparing' as const };
    data.invitations.push(invite); return { duplicate: false as const, invite: structuredClone(invite) };
  });
  if (prepared.duplicate) return jsonNoStore({ invitation: publicInvitation(prepared.invite), duplicate: true });
  const invite = prepared.invite;
  let link: string;
  try {
    const gate = await prepareInvitationAccount({ id: invite.id, email, name });
    const url = new URL(gate.path, agentOrigin());
    if (url.origin !== agentOrigin() || !['/auth/invitation', '/auth/connexion'].includes(url.pathname)) throw new Error('Invalid activation path');
    await sharingTransaction(data => { data.invitations.find(i => i.id === invite.id)!.accountId = gate.accountId; });
    link = url.href;
  } catch {
    await sharingTransaction(data => { data.invitations.find(i => i.id === invite.id)!.status = 'failed'; });
    throw new AgentError('Le compte de l’invité n’a pas pu être préparé. Aucun mail n’a été envoyé. Réessayez.', 503);
  }
  const status = input.delivery === 'link' ? 'sent' : await sendInvitationEmail({ id: invite.id, email, name: invite.name,
    inviterName: invite.inviterName, expiresAt: invite.expiresAt, url: link });
  const current = await sharingTransaction(data => {
    const current = data.invitations.find(i => i.id === invite.id)!; current.status = status;
    if (status === 'failed') { delete current.emailHash; delete current.emailMasked; }
    return structuredClone(current);
  });
  return jsonNoStore({ invitation: publicInvitation(current), ...(input.delivery === 'link' ? { link } : {}) });
}
