'use client';

/**
 * Client des routes de la famille élargie (`/api/famille/*`, Tome 15, lot 1) : qui est connecté au site, et devenir
 * le responsable de la famille. Ce qui arrive du réseau est relu champ par champ.
 */

import { noteSiteSignIn } from '@/ui/lib/siteGate';
import { classifyRefusal, timeoutSignal } from '@/ui/sync/client';

/** Ce que le serveur de la famille dit du compte connecté au site. */
export interface FamilyMe {
  sharing?: true;
  canClaim?: true;
  /** Le serveur a reconnu un compte connecté pour cette demande. */
  identity: boolean;
  /** La famille a déjà un responsable. */
  responsibleExists: boolean;
  /** Ce compte, s'il est un adulte connu de la famille : son nom, et s'il en est le responsable. */
  adult: { name: string; responsible: boolean } | null;
}

function parseAdult(raw: unknown): FamilyMe['adult'] {
  if (!raw || typeof raw !== 'object') return null;
  const adult = raw as Record<string, unknown>;
  if (typeof adult.name !== 'string' || !adult.name.trim()) return null;
  return { name: adult.name.trim(), responsible: adult.responsible === true };
}

/** Réponse de `/api/famille/moi`, relue champ par champ. */
export function parseFamilyMe(raw: unknown): FamilyMe {
  const json = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const identity = json.identity === true;
  return {
    ...(identity && json.canClaim === true ? { canClaim: true as const } : {}),
    ...(identity && json.sharing === true ? { sharing: true as const } : {}),
    identity,
    responsibleExists: json.responsibleExists === true,
    adult: identity ? parseAdult(json.adult) : null,
  };
}

/**
 * Le compte connecté vu par la famille, ou `null` si le serveur ne le dit pas (muet, refus). Synchronisation éteinte, le
 * serveur répond « aucune identité » : la section reste cachée, sans erreur.
 */
export async function fetchFamilyMe(): Promise<FamilyMe | null> {
  try {
    const res = await fetch('/api/famille/moi', { cache: 'no-store', signal: timeoutSignal(15_000) });
    if (!res.ok) {
      noteSiteSignIn(res);
      return null;
    }
    return parseFamilyMe(await res.json());
  } catch {
    return null;
  }
}

/**
 * Pourquoi la demande « devenir le responsable » n'a pas abouti. Chaque refus du serveur a sa raison ; `offline`
 * seulement s'il ne répond pas.
 */
export type ClaimResponsibleFailure =
  | 'signed-out' // 401 de la porte du site : se reconnecter au site
  | 'no-identity' // 401 IDENTITY_REQUIRED : le serveur n'a reconnu aucun compte pour cette demande
  | 'wrong-code'
  | 'too-many'
  | 'too-long'
  | 'invalid-name'
  | 'taken' // 409 : un autre compte est déjà le responsable
  | 'disabled'
  | 'refused'
  | 'server'
  | 'offline';

export type ClaimResponsibleResult =
  | { ok: true; adult: { name: string; responsible: true } }
  | { ok: false; reason: ClaimResponsibleFailure; retryAfterS?: number };

/** Demande à devenir le responsable de la famille : le nom affiché de ce compte, et le code famille. */
export async function claimFamilyResponsible(name: string, code: string): Promise<ClaimResponsibleResult> {
  try {
    const res = await fetch('/api/famille/responsable', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, name }),
      signal: timeoutSignal(15_000),
    });
    const json = (await res.json().catch(() => null)) as { status?: unknown; adult?: unknown } | null;
    if (res.ok) {
      const adult = parseAdult(json?.adult);
      return adult?.responsible ? { ok: true, adult: { name: adult.name, responsible: true } } : { ok: false, reason: 'server' };
    }
    // Le 401 de la porte du site n'est ni un mauvais code ni un compte inconnu : la demande n'a pas été lue.
    if (noteSiteSignIn(res)) return { ok: false, reason: 'signed-out' };
    if (res.status === 401) return { ok: false, reason: json?.status === 'WRONG_CODE' ? 'wrong-code' : 'no-identity' };
    if (res.status === 409) return { ok: false, reason: 'taken' };
    if (res.status === 400 && json?.status === 'INVALID_NAME') return { ok: false, reason: 'invalid-name' };
    const refusal = classifyRefusal(res, json);
    switch (refusal.kind) {
      case 'rate-limited':
        return refusal.retryAfterS === null ? { ok: false, reason: 'too-many' } : { ok: false, reason: 'too-many', retryAfterS: refusal.retryAfterS };
      case 'too-large':
        return { ok: false, reason: 'too-long' };
      case 'disabled':
      case 'server':
        return { ok: false, reason: refusal.kind };
      default:
        return { ok: false, reason: 'refused' };
    }
  } catch {
    return { ok: false, reason: 'offline' };
  }
}
