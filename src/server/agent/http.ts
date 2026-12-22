import { draftCorrectionDefault, setCorrectionPolicy, setCorrectionDefault } from './correction-policy';
import { captureProviderRequest } from '@/server/delegation/provider-request';
import { z } from "zod";
import {
  jsonNoStore,
  requirePairedDevice,
  requireChildAccess,
} from "@/server/sync/http";
import { readJsonLimited, readBodyTextLimited } from "@/server/body";
import { takeRateLimit } from "@/server/rate-limit";
import { localIsoDay } from "@/engines/daily-life/day-clock";
import { profileSchema, childKey, text, discardDraftSchema } from "@/shared/agent/schema";
import { MAX_AGENT_REQUEST_BYTES, MAX_KNOWN_RECEIPTS, MAX_KNOWN_RECEIPT_LENGTH } from "@/shared/agent/delivery-poll";
import { familyAccount } from "@/server/famille/sharing";
import { parentDeliveryReport } from './delivery-report';
import { parentDraft, setDraftFeedback } from './draft-feedback';
import { revisionTarget } from './handoff';
import { comparePair } from './comparison';
import { agentOrigin, publishDraft, familyChildren, locallyAvailablePronunciation, transitionDraft } from "./service";
import { oauthDiagnostics, type OAuthDiagnostics } from './oauth-diagnostics';
import { browserAuthDiagnostics, type BrowserAuthDiagnostics } from './browser-auth-diagnostics';
import { transaction, AgentError } from "./storage";
import { readEnglishAudio } from "./english-audio";
import { draftAudioPreview, lessonAudioResponse, retainedAudioPreview, retainedPronunciationDetail } from "./draft-audio-preview";
import { retractLessonAudioGrant } from "./lesson-audio-grants";
import { agentFamilyGeneration, withAgentLifecycle } from "./lifecycle";
import { AuthSafetyError } from "./auth-safety";
import { AuthSafetyFenceError, authSafetyError, authSafetyJson, authSafetyServerErrorResponse,
  serverAuthSafety, serverAuthSafetyInstance, serverClosedDelegationState } from "./auth-safety-http";
import { FAMILY_CHILD_APPROVAL_PATH } from "@/server/delegation/family-child-approval-http";
import { readSyncConfig } from '@/server/sync/config';
import { PARENT_SESSION_MAX_MS } from '@/shared/agent/auth-session';
import { PROVIDER_REVIEW_PATH, providerReviewRequest } from "@/server/delegation/provider-review-http";
import { PROVIDER_SETUP_VIEW_PATH, PROVIDER_SETUP_ESTABLISH_PATH, providerSetupRequest } from "@/server/delegation/provider-setup-http";
import { atelierParentAction } from '@/server/atelier-codex/parent-http';
import { familyOwnerAction } from '@/server/famille/owner-actions';
import {
  parentSession,
  readParentSessionIdentity,
  authAction,
  authReplyCookies,
  approveOAuth,
  oauthClientInfo,
  tokenGrant,
} from "./auth";

export function agentError(error: unknown): Response {
  const owned = authSafetyServerErrorResponse(error);
  if (owned) return owned;
  if (error instanceof AuthSafetyFenceError)
    return authSafetyJson({ error: 'cleanup_incomplete', message: error.message }, error.responseHeaders, error.status);
  if (error instanceof AuthSafetyError) {
    const response = agentError(authSafetyError(error));
    if (error.retryAfterSeconds !== undefined) response.headers.set('Retry-After', String(error.retryAfterSeconds));
    return response;
  }
  if (error instanceof AgentError)
    return jsonNoStore(
      { error: error.message, message: error.message },
      { status: error.status },
    );
  if (error instanceof z.ZodError)
    return jsonNoStore(
      {
        error: "invalid_request",
        message: error.issues
          .map((i) => `${i.path.join(".")}: ${i.message}`)
          .join("\n"),
      },
      { status: 400 },
    );
  console.error("[agent] demande refusée : erreur interne");
  return jsonNoStore(
    {
      error: "server_error",
      message: "Le serveur a rencontré une erreur. Il faut réessayer plus tard.",
    },
    { status: 503 },
  );
}
export async function agentRequest(request: Request) {
  const pathname = new URL(request.url).pathname;
  const trace = pathname === '/api/agent/oauth/approve'
    ? oauthDiagnostics('authorization', request) : undefined;
  const authTrace = pathname === '/api/agent/auth' || pathname === '/api/agent/family-code'
    ? browserAuthDiagnostics(request, pathname.endsWith('/auth') ? 'auth' : 'family-code') : undefined;
  const response = await agentRequestCore(request, trace, authTrace);
  return authTrace ? authTrace.complete(response) : trace ? trace.complete(response) : response;
}
async function agentRequestCore(request: Request, trace?: OAuthDiagnostics, authTrace?: BrowserAuthDiagnostics) {
  try {
    const familyGeneration = agentFamilyGeneration();
    const pathname = new URL(request.url).pathname;
    if (pathname === PROVIDER_REVIEW_PATH || pathname === PROVIDER_SETUP_VIEW_PATH || pathname === PROVIDER_SETUP_ESTABLISH_PATH) {
      // The original stream and a fixed authorization snapshot enter the same handler.
      // Keep forwarding upstream cancellation through the owner's final response check.
      const captured = captureProviderRequest(request);
      try {
        const handle = pathname === PROVIDER_REVIEW_PATH ? providerReviewRequest : providerSetupRequest;
        return await handle(request.body, captured.request, familyGeneration);
      } finally { captured.release(); }
    }
    // Capture authorization headers before initialization/body IO. HTTP bodies
    // never choose a different cookie, context or epoch after they have waited.
    const authorizationRequest = new Request(request.url, {
      method: request.method, headers: new Headers(request.headers), signal: request.signal,
    });
    const action = pathname.split("/").filter(Boolean).slice(2).join("/");
    if (pathname === FAMILY_CHILD_APPROVAL_PATH) {
      // This closed protocol owns its body/rate/mode admission and lifecycle.
      // Capture the same original stream without reading/cloning it before the
      // owner await; shared child review must not require a general admin login.
      const init: RequestInit & { duplex: 'half' } = {
        method: authorizationRequest.method, headers: authorizationRequest.headers,
        signal: authorizationRequest.signal, body: request.body, duplex: 'half',
      };
      const approvalRequest = new Request(authorizationRequest.url, init);
      try {
        // Observe only. Startup must have made the complete closed owner ready;
        // an HTTP request never initializes, resumes or repairs its child state.
        if (serverClosedDelegationState().status !== 'ready-closed')
          throw new AgentError('Cette confirmation est indisponible pour le moment. Réessayez dans quelques minutes.', 503);
        const owner = await serverAuthSafetyInstance();
        if (familyGeneration !== agentFamilyGeneration())
          throw new AgentError('La famille a changé pendant la demande. Relancez votre action.', 409);
        // The getter checks the captured owner's current configuration. Preserve
        // its exact Response/closing headers and its own final response guards.
        return await owner.closedDelegation().approval(approvalRequest);
      } finally {
        // The private handler never received the stream if owner/admission
        // failed first. Untrusted cancellation must not delay the refusal.
        try { void approvalRequest.body?.cancel().catch(() => undefined); } catch { /* A locked/finished reader is owned by the handler. */ }
      }
    }
    const limited = takeRateLimit(`agent-${action}`, request, {
      limit: action === "auth" ? 40 : 120,
      windowMs: 60000,
    });
    if (!limited.allowed)
      return jsonNoStore(
        { message: "Trop de demandes. Réessayez dans une minute." },
        {
          status: 429,
          headers: { "Retry-After": String(limited.retryAfterS) },
        },
      );
    if (
      request.method !== "GET" &&
      request.headers.get("origin") !== agentOrigin()
    )
      return jsonNoStore({ message: "Cette page n’est pas ouverte à l’adresse habituelle de Précepteur. Ouvrez Précepteur à son adresse normale, puis recommencez." }, { status: 403 });
    if (action === "oauth/token") {
      // OAuth is machine-to-machine; this route is handled separately before the browser-only origin check.
      return jsonNoStore({ error: "invalid_request" }, { status: 400 });
    }
    // Child deliveries/receipts and public OAuth metadata keep their distinct
    // admission contracts. EVERY browser parent/auth entry uses this adapter.
    const childDelivery = action === "deliveries" || action === "receipts" || action === "lesson-audio" || action === "study-image" || action === "study-image-work";
    const browserParentEntry = !childDelivery && action !== "oauth/info";
    authTrace?.phase('owner');
    const safety = browserParentEntry ? await serverAuthSafety() : null;
    authTrace?.phase('body');
    let body: Record<string, unknown> = {};
    if (request.method !== "GET") {
      if(action==="study-image-library" && safety) {await safety.assertAdmin(authorizationRequest);await parentSession(authorizationRequest);}
      const parsed = await readJsonLimited(request, action === "study-image-work" ? 540000 : action==="study-image-library" ? 11300000 : MAX_AGENT_REQUEST_BYTES);
      if (!parsed.ok)
        throw new AgentError(
          "Le contenu envoyé est trop gros ou illisible. Réduisez-le, puis réessayez.",
          parsed.reason === "too-large" ? 413 : 400,
        );
      if (
        !parsed.body ||
        typeof parsed.body !== "object" ||
        Array.isArray(parsed.body)
      )
        throw new AgentError("Objet JSON attendu.");
      body = parsed.body as Record<string, unknown>;
    }
    if (action === 'auth') authTrace?.action(body.action);
    if (trace) trace.parameters(new URLSearchParams(typeof body.query === 'string' ? body.query : ''));
    authTrace?.phase('queued');
    return await withAgentLifecycle(async () => {
      authTrace?.phase('handling');
      if (familyGeneration !== agentFamilyGeneration()) {
        // A queued child request cannot adopt a recipient key reused after a
        // reset, even if this device has since been explicitly rebound.
        if (childDelivery)
          throw new AgentError("Les droits de cet appareil ont changé. Vérifiez ses destinataires.", 403);
        throw new AgentError("La famille a changé pendant la demande. Relancez votre action.", 409);
      }
      if (safety && await serverAuthSafety() !== safety)
        throw new AgentError("Les réglages de connexion du serveur ont changé. Rechargez la page, puis recommencez.", 503);
      if (action === "auth") {
        if (authorizationRequest.method !== "POST" || !safety)
          throw new AgentError("Méthode refusée.", 405);
        const result = await safety.auth(authorizationRequest, body);
        return authSafetyJson(result.body, result.headers);
      }
      if (safety) await safety.assertAdmin(authorizationRequest);
      return dispatchAgentAction(authorizationRequest, action, body);
    });
  } catch (error) {
    trace?.failed(error);
    return agentError(error);
  }
}
async function dispatchAgentAction(
  request: Request,
  action: string,
  body: Record<string, unknown>,
) {
  const params = new URL(request.url).searchParams;
  if (action === "auth" && request.method === "POST") {
    const r = await authAction(request, body);
    const response = jsonNoStore(r.body);
    for (const value of authReplyCookies(r, request)) response.headers.append("Set-Cookie", value);
    return response;
  }
  if (action === "oauth/info" && request.method === "GET")
    return jsonNoStore(await oauthClientInfo(params));
  if (action === "oauth/approve" && request.method === "POST")
    return jsonNoStore(
      await approveOAuth(
        request,
        new URLSearchParams(String(body.query ?? "")),
      ),
    );
  if (action === "study-image-work") return (await import("./image-work")).imageWorkRequest(request,body);
  if (action === "study-image" || action === "study-image-preview") {
    if (request.method !== "GET") throw new AgentError("Méthode refusée.", 405);
    const { studyImageId } = await import("@/shared/agent/study-image");
    const { loadStudyImage } = await import("./study-images");
    const id = studyImageId.parse(params.get("asset"));
    if (action === "study-image-preview") await parentSession(request);
    else {
      const { lessonAccess } = await import("@/server/famille/lesson-access");
      const { scope } = await lessonAccess(request);
      if (scope instanceof Response) return scope;
      const today = localIsoDay(new Date());
      const {imageRecipient}=await import('./image-grants');
      const granted=await transaction(data=>imageRecipient(data,scope,today,id),{write:false});
      if (!granted) throw new AgentError("Image indisponible pour ce profil.", 404);
    }
    const image = await loadStudyImage(id);
    const headers = {"Cache-Control": "private, no-store", Vary: "Cookie", "X-Content-Type-Options": "nosniff"};
    if (params.get("info") === "1") return jsonNoStore({credit: image.credit, width: image.width, height: image.height}, {headers});
    return new Response(Uint8Array.from(Buffer.from(image.webp, "base64")), {headers: {...headers, "Content-Type": "image/webp"}});
  }
  if (action === "lesson-audio") {
    if (request.method !== "GET") throw new AgentError("Méthode refusée.", 405);
    const paired = await requirePairedDevice(request);
    if ("refusal" in paired) return paired.refusal;
    const lessonId = text(80).parse(params.get("lesson"));
    const clipId = z.string().regex(/^[a-f0-9]{64}$/).parse(params.get("clip"));
    const child = await transaction(data => {
      const grant = data.lessonAudio?.find(item => item.lessonId === lessonId);
      if (!grant || grant.status !== "published" || grant.releaseOn > localIsoDay(new Date()) ||
          !grant.pronunciation.some(clip => clip.clipId === clipId)) return null;
      return grant.child;
    }, { write: false });
    if (!child) throw new AgentError("Prononciation indisponible pour cette leçon.", 404);
    const access = await requireChildAccess(paired, request, child, { exchangeLegacy: true });
    if ("refusal" in access) return access.refusal;
    const audio = await readEnglishAudio(clipId);
    if (!audio) throw new AgentError("Enregistrement indisponible.", 404);
    return lessonAudioResponse(audio, access.headers);
  }
  if (action === "deliveries" || action === "receipts") {
    const paired = await requirePairedDevice(request);
    if ("refusal" in paired) return paired.refusal;
    const child = childKey.parse(
      request.method === "GET" ? params.get("child") : body.child,
    );
    const access = await requireChildAccess(paired, request, child, {
      exchangeLegacy: true,
    });
    if ("refusal" in access) return access.refusal;
    const device = access.principal.device?.id;
    if (
      action === "deliveries" &&
      (request.method === "GET" || request.method === "POST")
    ) {
      const known =
        request.method === "POST"
          ? new Set(
              z
                .array(z.string().max(MAX_KNOWN_RECEIPT_LENGTH))
                .max(MAX_KNOWN_RECEIPTS)
                .parse(body.known ?? []),
            )
          : new Set<string>();
      return jsonNoStore(
        await transaction((data) => ({
          entries: data.drafts
            .filter(
              (d) =>
                d.child === child &&
                d.delivery &&
                d.delivery.release_on <= localIsoDay(new Date()),
            )
            .filter((d) => {
              const key = `${d.id}@${d.version}@${d.status}`;
              const receipt = device ? d.receipts[device]?.status : undefined;
              if (d.status === "retracted" && known.has(`${key}@kept_started`))
                return receipt !== "kept_started";
              if (!known.has(key) || !receipt) return true;
              return d.status === "published" ? receipt !== "delivered" : receipt === "delivered";
            })
            .map((d) => ({
              ...(d.status === "retracted"
                ? {
                    id: d.id,
                    version: d.version,
                    child: d.child,
                    kind: d.kind,
                    status: "retracted",
                    release_on: d.delivery!.release_on,
                  }
                : d.delivery),
              receipt_status: device ? d.receipts[device]?.status : undefined,
            })),
        })),
        { headers: access.headers },
      );
    }
    if (action === "receipts" && request.method === "POST") {
      const p = z
        .object({
          child: childKey,
          id: text(80),
          version: z.number().int().positive(),
          status: z.enum(["delivered", "retracted", "kept_started"]),
        })
        .strict()
        .parse(body);
      if (!device)
        throw new AgentError("Reliez à nouveau cet appareil à la famille.", 403);
      return jsonNoStore(
        await transaction((data) => {
          const d = data.drafts.find(
            (d) =>
              d.id === p.id &&
              d.child === child &&
              d.version === p.version,
          );
          if (!d?.delivery) throw new AgentError("Envoi absent ou expiré.", 404);
          if (d.delivery.release_on > localIsoDay(new Date()))
            throw new AgentError("Cet envoi n’est pas encore disponible.", 409);
          if (
            (p.status === "delivered" && d.status !== "published") ||
            (p.status !== "delivered" && d.status !== "retracted")
          )
            throw new AgentError("État de réception incompatible.", 409);
          const previous = d.receipts[device];
          // Local copies can share a device cookie. A later copy may confirm
          // that work survived the withdrawal, while an older copy only saw removal.
          if (previous?.status === p.status || previous?.status === "kept_started")
            return { ok: true };
          d.receipts[device] = { status: p.status, at: Date.now() };
          return { ok: true };
        }),
        { headers: access.headers },
      );
    }
    throw new AgentError("Méthode refusée.", 405);
  }
  await parentSession(request);
  if(action==='study-image-comment')return (await import('./image-work')).imageWorkRequest(request,body,true);
  if (action === 'study-image-library') return (await import('./image-library')).libraryAction(request,body);
  if (action === 'atelier-codex') return atelierParentAction(request, body);
  if (action === 'family') return familyOwnerAction(request, body);
  if (action === 'family-code') {
    if (request.method !== 'POST') throw new AgentError('Méthode refusée.', 405);
    z.object({}).strict().parse(body);
    // Session expiry is authoritative and fixed at login; ordinary reads never
    // renew it. Recovering this persistent secret requires a new confirmation,
    // even while the usual eight-hour administrative session is still valid.
    const identity = await readParentSessionIdentity(request);
    const now = Date.now();
    const confirmedAt = identity ? identity.expiresAtMs - PARENT_SESSION_MAX_MS : NaN;
    if (!Number.isSafeInteger(confirmedAt) || confirmedAt > now || now - confirmedAt > 120_000)
      throw new AgentError('Confirmez à nouveau votre identité pour retrouver le code famille.', 403);
    const config = readSyncConfig();
    if (!config.enabled || !config.code) throw new AgentError('Le partage entre les appareils de la famille n’est pas activé. Demandez à la personne qui a installé Précepteur de l’activer.', 503);
    // Recheck the browser binding after the session read. Neither an OAuth
    // bearer nor a paired-device cookie is an administrative identity.
    await (await serverAuthSafety()).assertAdmin(request);
    return jsonNoStore({ code: config.code });
  }
  if (action === "draft-audio") {
    if (request.method !== "GET") throw new AgentError("Méthode refusée.", 405);
    const draftId = text(80).parse(params.get("draft_id"));
    const version = z.coerce.number().int().positive().parse(params.get("version"));
    const clipId = z.string().regex(/^[a-f0-9]{64}$/).parse(params.get("clip"));
    return transaction(data => {
      const draft = data.drafts.find(item => item.id === draftId);
      if (draft?.status === "draft") return draftAudioPreview(draft, version, clipId);
      return retainedAudioPreview(data.lessonAudio?.find(item => item.draftId === draftId), version, clipId);
    }, { write: false });
  }
  if (action === "parent" && request.method === "GET") {
    const draftId = params.get("draft_id");
    const children = await familyChildren();
    const view = await transaction(async data => {
      const retained_audio = (data.lessonAudio ?? []).filter(grant =>
        grant.status === "published" && (!draftId || grant.draftId === draftId),
      ).map(grant => ({ id: grant.draftId, title: grant.title, child: grant.child, version: grant.version }));
      const view = { profiles: data.profiles, retained_audio, directLessonChildren: data.directLessonChildren ?? {},
        lessonCorrectionChildren: data.lessonCorrectionChildren ?? {},
        paperCorrectionChildren: data.paperCorrectionChildren ?? {},
        missionCorrectionChildren: data.missionCorrectionChildren ?? {},
        directMissionChildren: data.directMissionChildren ?? {} };
      if (!draftId) return {
        ...view,
        drafts: data.drafts.filter(d => !d.appliedTo).map(d => ({
          ...parentDraft(d), payload: "title" in d.payload ? { title: d.payload.title } : { chapter_title: d.payload.chapter_title },
        })),
      };
      const selected = data.drafts.find(d => d.id === draftId);
      if (!selected) {
        const grant = data.lessonAudio?.find(item => item.draftId === draftId && item.status === "published");
        return { ...view, drafts: [], ...(grant && { retained_pronunciation: await retainedPronunciationDetail(grant) }) };
      }
      const source = revisionTarget(data.drafts, selected);
      return {
        ...view,
        drafts: [{
          ...parentDraft(selected),
          ...(source ? { comparison: comparePair(data.drafts, source, selected) }
            : selected.status === 'draft' && selected.revisionOf && { revisionStale: true }),
          correctionDefault: draftCorrectionDefault(data, selected, children),
          ...("pronunciation_words" in selected.payload ? {
            pronunciation: selected.status === "published" && !retained_audio.length ? [] : await locallyAvailablePronunciation(selected),
          } : {}),
          transcription: data.transcriptions.find(t => t.id === selected.payload.transcription_id),
        }],
      };
    });
    return jsonNoStore({
      ...view,
      children, mcp_url: `${agentOrigin()}/mcp`,
      claude_identity_supported: true, a2a_enabled: false,
    });
  }
  if (action === 'paper-correction-default' && request.method === 'PUT')
    return jsonNoStore(await setCorrectionDefault('paper', body, await familyChildren()));
  if ((action === 'lesson-correction-default' || action === 'mission-correction-default') && request.method === 'PUT')
    return jsonNoStore(await setCorrectionDefault(action === 'lesson-correction-default' ? 'lesson' : 'mission', body, await familyChildren()));
  if ((action === "lesson-publication" || action === "mission-publication") && request.method === "PUT") {
    const p = z.object({ child: childKey, enabled: z.boolean() }).strict().parse(body);
    const member = (await familyChildren()).find(c => c.key === p.child);
    if (!member || "placeholder" in member) throw new AgentError("Choisissez un enfant enregistré dans la famille.", 409);
    return jsonNoStore(await transaction(data => {
      const grants = action === "lesson-publication" ? data.directLessonChildren ??= {} : data.directMissionChildren ??= {};
      if (p.enabled) grants[p.child] = member.createdAtUtc;
      else delete grants[p.child];
      return { enabled: p.enabled };
    }));
  }
  if (action === "profile" && request.method === "PUT") {
    const p = profileSchema.parse(body);
    if (!(await familyChildren()).some((c) => c.key === p.child))
      throw new AgentError("Cet enfant ne fait plus partie de la famille. Actualisez la page.");
    return jsonNoStore(
      await transaction((data) => {
        data.profiles = [
          ...data.profiles.filter((x) => x.child !== p.child),
          p,
        ];
        return { ok: true };
      }),
    );
  }
  if (action === 'delivery-report' && request.method === 'GET')
    return jsonNoStore(await parentDeliveryReport(params, (await familyChildren()).map(c => c.key), agentOrigin()));
  if (action === 'revision-request' && request.method === 'POST')
    return jsonNoStore(await setDraftFeedback(body, (await familyChildren()).map(c => c.key)));
  if (action === 'correction-policy' && request.method === 'POST')
    return jsonNoStore(await setCorrectionPolicy(body, (await familyChildren()).map(c => c.key)));
  if (action === "publish" && request.method === "POST") {
    const child = await transaction(
      (d) => d.drafts.find((d) => d.id === body.draft_id)?.child,
    );
    if (!child || !(await familyChildren()).some((c) => c.key === child))
      throw new AgentError("Cet enfant ne fait plus partie de la famille. Actualisez la page.", 409);
    const account = await familyAccount(request);
    return jsonNoStore(await publishDraft(body, account && 'name' in account ? account.name : undefined));
  }
  if (action === "lesson-audio-grants" && request.method === "POST") {
    const { draft_id, version } = z.object({
      draft_id: text(80), version: z.number().int().positive(),
    }).strict().parse(body);
    return jsonNoStore(await transaction(data => {
      if (!retractLessonAudioGrant(data, draft_id, version))
        throw new AgentError("L’écoute de ce cours n’existe plus. Actualisez la page.", 404);
      return { ok: true };
    }));
  }
  if (action === "retract" && request.method === "POST") {
    const p = discardDraftSchema.strip().parse(body);
    return jsonNoStore(
      await transaction((data) => {
        const d = data.drafts.find((d) => d.id === p.draft_id);
        if (!d || !d.delivery) throw new AgentError("Cet envoi n’existe plus. Actualisez la page.", 404);
        transitionDraft(data, d, p.version, "retracted");
        return { ok: true };
      }),
    );
  }
  if (action === "discard" && request.method === "POST") {
    const p = discardDraftSchema.parse(body);
    return jsonNoStore(
      await transaction((data) => {
        const d = data.drafts.find((d) => d.id === p.draft_id);
        if (!d)
          throw new AgentError("Ce brouillon n’existe plus. Actualisez la page.");
        transitionDraft(data, d, p.version, "discarded");
        return { ok: true };
      }),
    );
  }
  if (action === "child" && request.method === "DELETE") {
    const child = childKey.parse(body.child);
    const result=await transaction((data) => {
        if (data.directLessonChildren) delete data.directLessonChildren[child];
        if (data.lessonCorrectionChildren) delete data.lessonCorrectionChildren[child];
        if (data.paperCorrectionChildren) delete data.paperCorrectionChildren[child];
        if (data.missionCorrectionChildren) delete data.missionCorrectionChildren[child];
        if (data.directMissionChildren) delete data.directMissionChildren[child];
        data.profiles = data.profiles.filter((p) => p.child !== child);
        data.transcriptions = data.transcriptions.filter(
          (t) => t.child !== child,
        );
        data.drafts = data.drafts.filter((d) => d.child !== child);
        data.lessonAudio = data.lessonAudio?.filter(grant => grant.child !== child);
        if(data.studyImages)data.studyImages=data.studyImages.filter(g=>g.child!==child);
        data.requests = Object.fromEntries(
          Object.entries(data.requests).filter(([, r]) => r.child !== child),
        );
        return { ok: true };
      });
    await (await import('./image-work')).clearChildImageWork(child);
    return jsonNoStore(result);
  }
  if (action === "export" && request.method === "GET") {
    const child = childKey.parse(params.get("child"));
    return jsonNoStore(
      await transaction((data) => ({
        profiles: data.profiles.filter((p) => p.child === child),
        transcriptions: data.transcriptions.filter((t) => t.child === child),
        drafts: data.drafts.filter((d) => d.child === child).map(parentDraft),
        lessonAudio: (data.lessonAudio ?? []).filter(grant => grant.child === child),
      }), { write: false }),
      {
        headers: {
          "Content-Disposition":
            'attachment; filename="precepteur-assistant.json"',
        },
      },
    );
  }
  throw new AgentError("Route introuvable.", 404);
}
export async function tokenRequest(request: Request) {
  const trace = oauthDiagnostics('token', request);
  return trace.complete(await tokenRequestCore(request, trace));
}
async function tokenRequestCore(request: Request, trace: OAuthDiagnostics) {
  try {
    if (request.method !== "POST")
      return jsonNoStore(
        { error: "invalid_request" },
        { status: 405, headers: { Allow: "POST" } },
      );
    const limited = takeRateLimit("agent-token", request, {
      limit: 30,
      windowMs: 60000,
    });
    if (!limited.allowed)
      return jsonNoStore(
        { error: "temporarily_unavailable" },
        { status: 429, headers: { "Retry-After": "60" } },
      );
    if (
      request.headers
        .get("content-type")
        ?.split(";")[0]
        .trim()
        .toLowerCase() !== "application/x-www-form-urlencoded"
    )
      throw new AgentError("invalid_request");
    const raw = await readBodyTextLimited(request, 16384);
    if (raw === null) throw new AgentError("invalid_request", 413);
    const params = new URLSearchParams(raw);
    trace.parameters(params);
    return jsonNoStore(
      await withAgentLifecycle(() =>
        tokenGrant(request, params),
      ),
      {
        headers: { Pragma: "no-cache" },
      },
    );
  } catch (error) {
    trace.failed(error);
    const response = agentError(error);
    if (error instanceof AgentError && error.status === 401)
      response.headers.set(
        "WWW-Authenticate",
        'Basic realm="precepteur", charset="UTF-8"',
      );
    response.headers.set("Pragma", "no-cache");
    return response;
  }
}
