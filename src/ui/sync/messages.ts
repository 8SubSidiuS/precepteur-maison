/**
 * Phrases communes aux écrans qui associent un appareil (Réglages › Appareils, retrouver un profil dans /bienvenue) et aux
 * actions qui demandent le code famille. Chaque refus du serveur a son texte : « le serveur ne répond pas » n'est dit que quand
 * il ne répond vraiment pas (réseau coupé, délai dépassé).
 */

import { SITE_SIGN_IN_TEXT } from '@/ui/lib/siteGate';
import type { CodeGuardedFailure, PairOutcome, PairResult, RevokeSyncDeviceResult } from './client';

/** « Réessayez dans 3 minutes. » quand le serveur dit combien attendre, « dans quelques minutes » sinon. */
export function waitText(retryAfterS: number | null | undefined): string {
  if (typeof retryAfterS !== 'number' || !Number.isFinite(retryAfterS) || retryAfterS <= 0) return 'Réessayez dans quelques minutes.';
  if (retryAfterS < 60) {
    const seconds = Math.ceil(retryAfterS);
    return `Réessayez dans ${seconds} ${seconds > 1 ? 'secondes' : 'seconde'}.`;
  }
  const minutes = Math.ceil(retryAfterS / 60);
  return `Réessayez dans ${minutes} ${minutes > 1 ? 'minutes' : 'minute'}.`;
}

export const PAIR_ERRORS: Record<Exclude<PairResult, 'ok'>, string> = {
  'wrong-code': 'Ce code ne correspond pas au code famille. Vérifiez-le, puis réessayez.',
  'signed-out': 'Le site demande de vous reconnecter : le code n’a pas été vérifié. Rechargez la page, connectez-vous, puis réessayez.',
  'too-many': `Trop d’essais. ${waitText(null)}`,
  disabled: 'Le partage entre appareils n’est pas activé. Demandez à la personne qui a installé Précepteur.',
  full: 'La famille compte déjà 20 appareils, c’est le maximum. Dans les Réglages, section « Appareils de la famille », révoquez un appareil qui ne sert plus. Votre accès parent sera demandé.',
  'too-long': 'Ce code est beaucoup trop long : vérifiez que seul le code famille est saisi ou collé.',
  refused: 'Le serveur a refusé la demande. Rechargez la page, puis réessayez.',
  server: 'Le serveur a rencontré une erreur. Réessayez dans un instant.',
  offline: 'Le serveur ne répond pas. Vérifiez votre connexion à Internet, puis réessayez.',
};

/** Le texte d'un essai d'association qui n'a pas réussi (le délai annoncé par le serveur y figure quand il est connu). */
export function pairErrorText({ result, retryAfterS }: PairOutcome): string {
  if (result === 'ok') return '';
  return result === 'too-many' ? `Trop d’essais. ${waitText(retryAfterS)}` : PAIR_ERRORS[result];
}

/** Cet appareil était associé et ne l'est plus : on dit pourquoi cela arrive, et quoi faire. */
export const LOST_ASSOCIATION_TEXT =
  'Cet appareil n’est plus relié à la famille. Un parent l’a peut-être révoqué, le code famille a peut-être changé, ou le navigateur a effacé ce lien. Ici, les devoirs n’arrivent plus et le coffre familial est arrêté. Ce qui est déjà sur l’appareil est gardé. Saisissez le code famille pour le relier à nouveau. S’il a changé, faites-le sur tous les appareils.';

/** Refus d'une action qui demande le code famille, ou d'un ajout à la liste famille. */
export const CODE_ERRORS: Record<CodeGuardedFailure | 'unknown-recipient' | 'changed', string> = {
  'code-required': 'Saisissez le code famille pour confirmer.',
  'wrong-code': 'Ce code ne correspond pas au code famille : rien n’a changé. Vérifiez-le, puis réessayez.',
  'too-many': `Trop d’essais. ${waitText(null)}`,
  'too-long': 'Ce code est beaucoup trop long : vérifiez que seul le code famille est saisi ou collé. Rien n’a changé.',
  repair: 'Cet appareil a été relié avant une mise à jour de sécurité. Appuyez sur « Ne plus relier cet appareil », puis reliez-le à nouveau avec le code famille.',
  'signed-out': SITE_SIGN_IN_TEXT,
  unpaired:
    'Cet appareil n’est plus relié à la famille : rien n’a changé. Un parent l’a peut-être révoqué, ou le code famille a changé. Appuyez sur « Ne plus relier cet appareil », puis saisissez à nouveau le code famille.',
  refused: 'Le serveur a refusé la demande : rien n’a changé. Rechargez la page, puis réessayez.',
  server: 'Le serveur a rencontré une erreur : rien n’a changé. Réessayez dans un instant.',
  disabled: 'Le partage entre appareils n’est plus activé : rien n’a changé. Demandez à la personne qui a installé Précepteur.',
  offline: 'Le serveur ne répond pas : rien n’a changé pour cet appareil.',
  'unknown-recipient': 'Un des prénoms n’est plus dans la liste de la famille. Choisissez à nouveau, puis enregistrez.',
  changed: 'La famille a changé pendant cette demande : vérifiez les destinataires, puis réessayez.',
};

export const ADD_ERRORS: Record<'full' | 'changed' | 'invalid' | CodeGuardedFailure, string> = {
  ...CODE_ERRORS,
  full: 'La liste de la famille compte déjà 12 prénoms, c’est le maximum. Choisissez un prénom qui y figure déjà. Pour repartir de zéro, il y a « Effacer les devoirs et les prénoms du serveur ». Attention : cela efface aussi le travail partagé de tous les enfants.',
  changed: 'La famille a changé pendant cet ajout : vérifiez les destinataires, puis réessayez.',
  invalid: 'Un prénom n’a pas été accepté : il doit avoir entre 1 et 40 caractères.',
};

/** Le texte d'un refus qui demande le code famille ; le délai annoncé par le serveur y figure quand il est connu. */
export function guardedErrorText(
  table: Record<string, string>,
  failure: { reason: string; retryAfterS?: number }
): string {
  return failure.reason === 'too-many' ? `Trop d’essais. ${waitText(failure.retryAfterS)}` : (table[failure.reason] ?? CODE_ERRORS.offline);
}

/** Le serveur a accepté le code, mais la relecture de l'état n'a pas montré l'appareil associé : le succès n'est pas annoncé. */
export function associationUnconfirmedText(reachable: boolean): string {
  return reachable
    ? 'Le code est bon, mais cet appareil n’est pas encore relié : le navigateur refuse sans doute les cookies (de petits fichiers qui gardent une connexion). Autorisez-les pour ce site, puis réessayez.'
    : 'Le serveur a accepté le code, mais le lien n’a pas pu être vérifié : il ne répond plus. Vérifiez votre connexion à Internet, puis réessayez.';
}

/** Pourquoi une révocation n'a pas eu lieu. */
export function revokeErrorText(result: Extract<RevokeSyncDeviceResult, { ok: false }>): string {
  switch (result.reason) {
    case 'signed-out':
      return 'Le site demande de vous reconnecter : rien n’a été révoqué. Rechargez la page, connectez-vous, puis réessayez.';
    case 'unpaired':
      return 'Cet appareil n’est plus relié à la famille : rien n’a été révoqué. Un parent l’a peut-être déjà révoqué, ou le code famille a changé. Reliez-le à nouveau avec le code famille.';
    case 'parent-only':
      return 'Rien n’a changé. Pour révoquer un appareil, confirmez d’abord votre accès parent sur ce navigateur.';
    case 'rate-limited':
      return `Trop de demandes en peu de temps : rien n’a changé. ${waitText(result.retryAfterS)}`;
    case 'disabled':
      return 'Le partage entre appareils n’est plus activé : rien n’a changé. Demandez à la personne qui a installé Précepteur.';
    case 'server':
      return 'Le serveur a rencontré une erreur : rien n’a changé. Réessayez dans un instant.';
    case 'offline':
      return 'Le serveur ne répond pas : rien n’a changé.';
    default:
      return 'Le serveur a refusé la demande : rien n’a changé. Rechargez la page, puis réessayez.';
  }
}
