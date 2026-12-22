import { draftCorrectionDefault, setCorrectionPolicy } from '@/server/agent/correction-policy';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { readJsonLimited } from '@/server/body';
import { parentDeliveryReport } from '@/server/agent/delivery-report';
import { parentDraft, setDraftFeedback } from '@/server/agent/draft-feedback';
import { revisionTarget } from '@/server/agent/handoff';
import { comparePair } from '@/server/agent/comparison';
import { familyChildren, agentOrigin, locallyAvailablePronunciation, publishDraft, transitionDraft } from '@/server/agent/service';
import { draftAudioPreview, retainedAudioPreview } from '@/server/agent/draft-audio-preview';
import { text } from '@/shared/agent/schema';
import { AgentError, transaction, type AgentData, type Draft } from '@/server/agent/storage';
import { agentError } from '@/server/agent/http';
import { agentFamilyGeneration, withAgentLifecycle } from '@/server/agent/lifecycle';
import { jsonNoStore } from '@/server/sync/http';
import { takeRateLimit } from '@/server/rate-limit';
import { readSyncConfig } from '@/server/sync/config';
import { deviceLabelFromUserAgent, getDeviceRegistry, isDeviceToken } from '@/server/sync/devices';
import { deviceCookie, readCookie, SYNC_COOKIE } from '@/server/sync/pairing';
import { familyAccount, sharingTransaction } from './sharing';
import { linkedChild } from './child-accounts';
import { publicInvitation } from './owner-actions';

function activeAudio(data: AgentData, draft: Draft) {
  return data.lessonAudio?.find(grant => grant.draftId === draft.id && grant.child === draft.child &&
    grant.version === draft.version && grant.status === 'published');
}

/** Account-authenticated parent surface. It never creates an anonymous administrative session. */
export async function sharedParentRequest(request: Request) {
  const generation = agentFamilyGeneration();
  try {
    const limit = takeRateLimit('family-shared-parent', request, { limit: 90, windowMs: 60000 });
    if (!limit.allowed) throw new AgentError('Trop de demandes. Réessayez dans une minute.', 429);
    if (request.method !== 'GET' && request.headers.get('origin') !== agentOrigin()) throw new AgentError('Cette demande ne semble pas venir de Précepteur. Rechargez la page, puis recommencez.', 403);
    const url = new URL(request.url), action = url.pathname.split('/').at(-1);
    let body: Record<string, unknown> = {};
    if (request.method === 'POST') {
      const parsed = await readJsonLimited(request, 16384);
      if (!parsed.ok || !parsed.body || typeof parsed.body !== 'object' || Array.isArray(parsed.body)) throw new AgentError('Cette demande n’a pas pu être lue. Rechargez la page, puis recommencez.');
      body = parsed.body as Record<string, unknown>;
    }
    return await withAgentLifecycle(async () => {
      if (generation !== agentFamilyGeneration()) throw new AgentError('La liste des enfants vient de changer. Rechargez cette page.', 409);
      const account = await familyAccount(request);
      if (!account) throw new AgentError('Connectez-vous avec votre compte Précepteur. Si un parent vous a invité, c’est le compte créé avec son invitation.', 401);
      if (action === 'invitation' && request.method === 'GET') {
        const id = z.string().uuid().parse(url.searchParams.get('id'));
        const invite = await sharingTransaction(data => {
          const invite = data.invitations.find(i => i.id === id && i.accountId === account.accountId);
          if (invite?.status === 'accepted' && !data.grants.some(g => g.invitationId === id && g.revokedAt === undefined))
            throw new AgentError('Cet accès a été retiré. Demandez une nouvelle invitation.', 410);
          return invite;
        }, false);
        if (!invite) throw new AgentError('Cette invitation est destinée à un autre compte, ou elle n’existe plus. Vérifiez que vous êtes connecté avec le bon compte.', 404);
        const active = invite.status === 'accepted' || ['preparing', 'sent', 'uncertain'].includes(invite.status) && invite.expiresAt > Date.now();
        const children = active ? await familyChildren() : [];
        return jsonNoStore({ invitation: publicInvitation(invite), children });
      }
      if (action === 'accept' && request.method === 'POST') {
        if (account.kind === 'responsible') throw new AgentError('Votre compte est déjà le responsable de cette famille.', 403);
        if (await linkedChild(account.accountId)) throw new AgentError('Ce compte est relié à un profil enfant. Utilisez votre compte adulte.', 403);
        const { id } = z.object({ id: z.string().uuid() }).strict().parse(body);
        const currentChildren = await familyChildren();
        await sharingTransaction(data => {
          const invite = data.invitations.find(i => i.id === id && i.accountId === account.accountId);
          if (!invite) throw new AgentError('Cette invitation n’est pas destinée à votre compte. Vérifiez que vous êtes connecté avec le bon compte.', 404);
          if (invite.status === 'accepted') {
            const grant = data.grants.find(g => g.invitationId === id && g.accountId === account.accountId && g.revokedAt === undefined);
            if (!grant) throw new AgentError('Cet accès a été retiré. Demandez une nouvelle invitation.', 410);
            return;
          }
          if (!['sent', 'uncertain', 'preparing'].includes(invite.status) || invite.expiresAt <= Date.now())
            throw new AgentError('Cette invitation a expiré ou a été annulée. Demandez-en une nouvelle.', 410);
          if (invite.childKeys.some(k => !currentChildren.some(c => c.key === k))) throw new AgentError('La liste des enfants a changé. Demandez une nouvelle invitation.', 409);
          data.grants.push({ id: randomUUID(), invitationId: id, accountId: account.accountId, childKeys: [...invite.childKeys], name: invite.name, createdAt: Date.now() });
          invite.status = 'accepted'; invite.acceptedAt = Date.now(); delete invite.emailHash; delete invite.emailMasked;
        });
        return jsonNoStore({ ok: true });
      }
      if (account.kind !== 'parent') throw new AgentError(account.kind === 'responsible'
        ? 'Vous êtes le responsable de cette famille. Ouvrez votre Espace Parents habituel.'
        : 'Ce compte n’a pas d’accès parent à cette famille. Demandez une invitation au responsable de la famille.', 403);
      const children = (await familyChildren()).filter(c => account.childKeys.includes(c.key));
      if (action === 'permissions' && request.method === 'GET') return jsonNoStore({ ok: true });
      if (action === 'espace' && request.method === 'GET') {
        const draftId = url.searchParams.has('draft_id') ? text(80).parse(url.searchParams.get('draft_id')) : null;
        return jsonNoStore(await transaction(async data => {
          const visible = data.drafts.filter(d => account.childKeys.includes(d.child) && (d.status === 'draft' || d.status === 'published'));
          const selected = draftId ? visible.find(d => d.id === draftId) : undefined;
          const source = selected && revisionTarget(visible, selected);
          const audioWithdrawn = selected?.status === 'published' && Boolean(selected.delivery?.lesson?.pronunciation?.length) && !activeAudio(data, selected);
          const pronunciation = selected && !audioWithdrawn ? await locallyAvailablePronunciation(selected) : [];
          return { name: account.name, children, drafts: visible.map(d => ({
            ...parentDraft(d),
            ...(d === selected && (source ? { comparison: comparePair(visible, source, d) }
              : d.status === 'draft' && d.revisionOf && { revisionStale: true })),
            correctionDefault: draftCorrectionDefault(data, d, children),
            ...(d === selected && "pronunciation_words" in d.payload ? { pronunciation } : {}),
            ...(d === selected && audioWithdrawn ? { audioWithdrawn: true } : {}),
            transcription: data.transcriptions.find(t => t.id === d.payload.transcription_id),
          })) };
        }, { write: false }));
      }
      if (action === 'draft-audio' && request.method === 'GET') {
        const draftId = text(80).parse(url.searchParams.get('draft_id'));
        const version = z.coerce.number().int().positive().parse(url.searchParams.get('version'));
        const clipId = z.string().regex(/^[a-f0-9]{64}$/u).parse(url.searchParams.get('clip'));
        const { draft, grant } = await transaction(data => {
          const draft = data.drafts.find(d => d.id === draftId && account.childKeys.includes(d.child));
          return { draft, grant: draft?.status === 'published' ? activeAudio(data, draft) : undefined };
        }, { write: false });
        if (!draft) throw new AgentError('Les mots à écouter ne sont plus disponibles pour ce cours.', 404);
        if (draft.status === 'published') return retainedAudioPreview(grant, version, clipId);
        return draftAudioPreview(draft, version, clipId);
      }
      if (action === 'pair' && request.method === 'POST') {
        z.object({}).strict().parse(body);
        const config = readSyncConfig();
        const devices = getDeviceRegistry(config.dataDir, config.code!);
        const token = readCookie(request, SYNC_COOKIE);
        if (isDeviceToken(token)) {
          const existing = await devices.findByToken(token);
          if (existing?.familyAccountId === account.accountId && account.childKeys.every(k => existing.childKeys.includes(k)))
            return jsonNoStore({ ok: true }, { headers: { 'Set-Cookie': deviceCookie(request, token) } });
        }
        // Older releases see only a child-scoped device, never an unrestricted parent token.
        const paired = await devices.pair({ role: 'child', label: deviceLabelFromUserAgent(request.headers.get('user-agent')),
          familyAccountId: account.accountId, childKeys: account.childKeys });
        if ('full' in paired) throw new AgentError('La famille a déjà vingt appareils. Demandez au responsable d’en retirer un.', 409);
        return jsonNoStore({ ok: true }, { headers: { 'Set-Cookie': deviceCookie(request, paired.token) } });
      }
      if (action === 'delivery-report' && request.method === 'GET')
        return jsonNoStore(await parentDeliveryReport(url.searchParams, children.map(c => c.key), agentOrigin(), true));
      if (action === 'revision-request' && request.method === 'POST')
        return jsonNoStore(await setDraftFeedback(body, children.map(c => c.key)));
      if (action === 'correction-policy' && request.method === 'POST')
        return jsonNoStore(await setCorrectionPolicy(body, children.map(c => c.key)));
      if (request.method === 'POST' && ['publish', 'retract', 'discard'].includes(action ?? '')) {
        const input = action === 'publish'
          ? z.object({ draft_id: z.string().max(80), version: z.number().int().positive(), reviewed: z.literal(true),
              school_ai_policy: z.enum(['allowed', 'forbidden', 'unknown']), lesson_local_only: z.literal(true).optional(),
              mission_local_only: z.literal(true).optional(),
              verified_steps: z.array(z.number().int().nonnegative()).max(40).optional() }).strict().parse(body)
          : z.object({ draft_id: z.string().max(80), version: z.number().int().positive() }).strict().parse(body);
        if (action === 'publish') {
          const own = await transaction(data => data.drafts.some(d => d.id === input.draft_id && account.childKeys.includes(d.child)), { write: false });
          if (!own) throw new AgentError('Ce contenu n’est plus disponible. Rechargez la page.', 404);
          return jsonNoStore(await publishDraft(input, account.name));
        }
        return jsonNoStore(await transaction(data => {
          const draft = data.drafts.find(d => d.id === input.draft_id && account.childKeys.includes(d.child));
          if (!draft) throw new AgentError('Ce contenu n’est plus disponible. Rechargez la page.', 404);
          transitionDraft(data, draft, input.version, action === 'retract' ? 'retracted' : 'discarded');
          return { ok: true };
        }));
      }
      throw new AgentError('Cette page n’existe pas.', 404);
    });
  } catch (error) { return agentError(error); }
}
