/**
 * La porte du site. Devant l'application, le serveur web peut demander de se connecter au site : aujourd'hui l'authentification
 * Basic de Caddy, demain des comptes avec session. Son refus est un 401 dont l'en-tête `WWW-Authenticate` annonce le schéma
 * `Basic` ou `Session`. L'application, elle, n'annonce que `Bearer` (connecteur MCP) ; ses autres 401 n'ont pas cet en-tête.
 *
 * Ce refus ne dit RIEN de l'application : ni appareil dissocié, ni mauvais code famille, ni confirmation parent expirée. Il
 * demande seulement de se reconnecter au site. Recharger la page suffit : le serveur y montre alors sa demande de connexion,
 * et ce qui est enregistré sur l'appareil y reste.
 *
 * Ce module ne dépend pas de React : les clients réseau et les tables de phrases l'importent tels quels. L'écran qui affiche le
 * bandeau s'abonne avec `subscribeSiteSignIn` (voir `pwa/SiteSignInBanner.tsx`).
 */

/** Ce qu'on lit d'une réponse : son statut et ses en-têtes (ceux d'un `Response`, ou d'un double dans un test). */
export interface GateResponse {
  status: number;
  headers?: { get?: (name: string) => string | null };
}

const GATE_CHALLENGE = /^\s*(?:session|basic)(?:\s|$)/i;

/** Le refus vient-il de la porte du site (connexion au site demandée), et non de l'application ? */
export function isSiteSignInRequired(res: GateResponse): boolean {
  if (res.status !== 401) return false;
  return GATE_CHALLENGE.test(res.headers?.get?.('www-authenticate') ?? '');
}

/** Recharge la page : le serveur web y montre alors sa demande de connexion (formulaire, ou invite du navigateur). */
export function reloadForSiteSignIn(): void {
  window.location.reload();
}

/**
 * Ce qu'on dit quand la porte du site a refusé une demande : rien n'a changé, et quoi faire. Sans « tu » ni « vous » : la phrase
 * s'affiche dans les réglages du parent ET dans les pages de la famille que l'enfant ouvre (devoirs, rappels).
 */
export const SITE_SIGN_IN_TEXT =
  'Le site demande une nouvelle connexion. Rien n’a changé. Il faut recharger la page, se connecter, puis réessayer.';

/* ---------- L'Espace Parents est prévenu (bandeau « Le site demande de vous reconnecter ») ---------- */

let required = false;
const listeners = new Set<() => void>();

function settle(next: boolean): void {
  if (required === next) return;
  required = next;
  for (const listener of [...listeners]) listener();
}

/**
 * Lit une réponse refusée : `true` si c'est la porte du site qui refuse, et le bandeau en est alors prévenu. L'appelant garde
 * sa propre lecture des autres refus.
 */
export function noteSiteSignIn(res: GateResponse): boolean {
  const gated = isSiteSignInRequired(res);
  if (gated) settle(true);
  return gated;
}

/** Le site a de nouveau accepté une demande : la connexion est là. */
export function clearSiteSignIn(): void {
  settle(false);
}

/** La porte du site a-t-elle refusé une demande depuis la dernière réponse acceptée ? */
export function siteSignInRequired(): boolean {
  return required;
}

/** S'abonner aux changements (pour `useSyncExternalStore`) ; rend de quoi se désabonner. */
export function subscribeSiteSignIn(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
