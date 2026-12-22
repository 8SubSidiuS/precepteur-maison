/**
 * Phrases de la section « Responsable de la famille » (Réglages), dans le ton de `src/ui/sync/messages.ts` : chaque
 * refus du serveur a son texte, et « le serveur ne répond pas » n'est dit que quand il ne répond vraiment pas.
 */

import { SITE_SIGN_IN_TEXT } from '@/ui/lib/siteGate';
import { CODE_ERRORS, waitText } from '@/ui/sync/messages';
import type { ClaimResponsibleFailure } from './client';

export const CLAIM_RESPONSIBLE_ERRORS: Record<ClaimResponsibleFailure, string> = {
  'signed-out': SITE_SIGN_IN_TEXT,
  'no-identity': 'Le serveur n’a pas reconnu votre compte pour cette demande : rien n’a changé. Rechargez la page, puis réessayez.',
  'wrong-code': CODE_ERRORS['wrong-code'],
  'too-many': `Trop d’essais. ${waitText(null)}`,
  'too-long': CODE_ERRORS['too-long'],
  'invalid-name': 'Ce nom n’a pas été accepté par le serveur (1 à 40 caractères, sur une seule ligne) : rien n’a changé.',
  taken: 'Un autre compte est devenu le responsable de cette famille entre-temps : rien n’a changé pour le vôtre.',
  disabled: CODE_ERRORS.disabled,
  refused: CODE_ERRORS.refused,
  server: CODE_ERRORS.server,
  offline: 'Le serveur ne répond pas : rien n’a changé.',
};

/** Le texte d'une demande qui n'a pas abouti ; le délai annoncé par le serveur y figure quand il est connu. */
export function claimResponsibleErrorText(failure: { reason: ClaimResponsibleFailure; retryAfterS?: number }): string {
  return failure.reason === 'too-many' ? `Trop d’essais. ${waitText(failure.retryAfterS)}` : CLAIM_RESPONSIBLE_ERRORS[failure.reason];
}
