/**
 * Choix des destinataires de la synchronisation (logique pure, testée sans navigateur) :
 * - côté parent, à qui envoyer un devoir (`recipientChoices`, `preferredRecipient`) ;
 * - côté appareil, de qui chaque profil reçoit les devoirs (`currentRecipientValue`,
 *   `suggestedRecipientValue`, `recipientOptions`), au moment de l'associer (Réglages, « Appareils »).
 */

import { DEFAULT_SYNC_CHILD_KEY, isSyncChildKey, sameChildName, type SyncFamilyMemberLike } from '@/stores/syncRecipients';

/* ---------- Côté parent : à qui envoyer ---------- */

export interface RecipientChoice {
  key: string;
  label: string;
  /** Prénom du destinataire, `null` pour les appareils restés sans prénom (`default`). */
  name: string | null;
}

/**
 * Destinataires proposés au parent. Liste famille vide : aucun choix, tout part vers `default`
 * (famille à un seul enfant). Sinon les prénoms, plus `default` tant qu'aucun enfant ne l'a repris :
 * des appareils associés avant la liste peuvent encore l'écouter.
 */
export function recipientChoices(members: readonly SyncFamilyMemberLike[]): RecipientChoice[] {
  if (members.length === 0) return [];
  const choices: RecipientChoice[] = members.map((m) => ({ key: m.key, label: m.name, name: m.name }));
  if (!members.some((m) => m.key === DEFAULT_SYNC_CHILD_KEY)) {
    choices.push({ key: DEFAULT_SYNC_CHILD_KEY, label: 'Appareils reliés sans prénom d’enfant', name: null });
  }
  return choices;
}

/** Choix proposé d'office : l'enfant suivi sur cet appareil s'il reçoit d'un prénom, sinon le premier prénom. */
export function preferredRecipient(choices: readonly RecipientChoice[], receivingKey: string | null): RecipientChoice | null {
  return choices.find((c) => c.key === receivingKey) ?? choices.find((c) => c.name !== null) ?? choices[0] ?? null;
}

/* ---------- Côté appareil : de qui chaque profil reçoit ---------- */

/** Valeurs du sélecteur qui ne sont pas des clés (le « : » n'existe dans aucune clé). */
export const RECIPIENT_TO_CHOOSE = 'choix:a-choisir';
export const RECIPIENT_NEW = 'choix:nouveau';
export const RECIPIENT_NONE = 'choix:aucun';

/** Ce que reçoit le profil aujourd'hui : une clé, « aucun » (choisi) ou « à choisir ». */
export function currentRecipientValue(chosen: string | null | undefined, receivingKey: string | null): string {
  if (receivingKey !== null) return receivingKey;
  return chosen === null ? RECIPIENT_NONE : RECIPIENT_TO_CHOOSE;
}

/**
 * Proposition pour un profil : garder un prénom de la liste famille ; sinon celui du profil s'il y
 * figure, ou le nommer. Rien n'est enregistré sans le bouton des réglages.
 */
export function suggestedRecipientValue(params: {
  childName: string;
  current: string;
  members: readonly SyncFamilyMemberLike[];
}): string {
  const { childName, current, members } = params;
  if (current === RECIPIENT_NONE || members.some((m) => m.key === current)) return current;
  const sameName = members.find((m) => sameChildName(m.name, childName));
  if (sameName) return sameName.key;
  return childName.trim() ? RECIPIENT_NEW : current;
}

export interface RecipientOption {
  value: string;
  label: string;
  disabled?: boolean;
}

/** Options du sélecteur d'un profil, valeur actuelle comprise même si elle n'est plus proposée. */
export function recipientOptions(params: {
  childName: string;
  current: string;
  members: readonly SyncFamilyMemberLike[];
}): RecipientOption[] {
  const { childName, current, members } = params;
  const options: RecipientOption[] = [];
  if (current === RECIPIENT_TO_CHOOSE) options.push({ value: current, label: 'À choisir', disabled: true });
  options.push(...members.map((m) => ({ value: m.key, label: m.name })));
  if (isSyncChildKey(current) && !members.some((m) => m.key === current)) {
    options.push({
      value: current,
      label: current === DEFAULT_SYNC_CHILD_KEY ? 'Sans prénom (réglage d’origine)' : 'Prénom effacé du serveur',
    });
  }
  const name = childName.trim();
  if (name && !members.some((m) => sameChildName(m.name, name))) {
    options.push({ value: RECIPIENT_NEW, label: `Nouveau prénom : ${name}` });
  }
  options.push({ value: RECIPIENT_NONE, label: 'Personne (ne reçoit pas les devoirs)' });
  return options;
}
