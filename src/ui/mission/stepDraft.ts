/**
 * Le brouillon d'une réponse en cours de frappe (étape d'une mission, phrase du moment fierté), gardé pour l'enfant.
 *
 * Avant : tant que la réponse n'était pas validée, elle ne vivait que dans l'écran. « Pause », la fermeture de
 * l'application installée ou un rechargement la faisaient disparaître. Maintenant elle est rangée avec les autres
 * travaux en cours (`useToolDraftStore`, un jeu par enfant, dans le navigateur) :
 * - un brouillon par étape et par devoir (`devoir/<mission>/<étape>`), ou par phrase de fierté (`devoir/<mission>/fierte`) ;
 * - effacé dès que la réponse est validée, que la phrase est gardée dans « Mes exploits », que le devoir est retiré ;
 * - effacé avec le profil (ses clés partent avec lui) et rendu avec sauvegarde, comme tout le travail en cours ;
 * - rien n'est envoyé ailleurs, jamais.
 */

import { useToolDraftStore } from '@/ui/outils/useToolDraft';
import { activeChildStorageKey } from '@/stores/childStorage';
import { isRecord } from '@/stores/persistedShape';
import { unwrittenValue } from '@/stores/storageHealth';
import { browserLocalStorage, CHILD_STORAGE_KEYS } from '@/stores/storageKeys';

const PREFIX = 'devoir/';

export const stepDraftKey = (missionId: string, stepNumber: number): string => `${PREFIX}${missionId}/${stepNumber}`;
export const prideDraftKey = (missionId: string): string => `${PREFIX}${missionId}/fierte`;
/** Le devoir en train d'être ajouté (matière, énoncé, référence) : il n'a pas encore d'identifiant de mission. */
export const addHomeworkDraftKey = (part: 'matiere' | 'enonce' | 'reference'): string => `${PREFIX}ajout/${part}`;

/** Une matière seule ne constitue pas encore un devoir à reprendre. */
export function useHasHomeworkDraft(): boolean {
  return useToolDraftStore(({ drafts }) =>
    (['enonce', 'reference'] as const).some(part => {
      const value = drafts[addHomeworkDraftKey(part)];
      return typeof value === 'string' && value.trim().length > 0;
    })
  );
}

/**
 * Le jour du dernier bluff du Mode Détective montré à l'enfant (rareté du jeu : `sessionsSinceLastBluff`). Gardé avec le
 * travail en cours, par enfant, comme un brouillon ; une chaîne vide quand aucun n'a encore été montré.
 */
const LAST_BLUFF_KEY = `${PREFIX}_detective/jour`;

export const readLastBluffDay = (): string | null => readDraft(LAST_BLUFF_KEY) || null;
export const markBluffShown = (dayIso: string): void => writeDraft(LAST_BLUFF_KEY, dayIso);

/** Le brouillon rangé sous `key`, ou une chaîne vide. */
export function readDraft(key: string): string {
  const value = useToolDraftStore.getState().drafts[key];
  return typeof value === 'string' ? value : '';
}

/** Une réponse d'étape commencée doit survivre à un retrait distant, même après une pause ou un changement de mission. */
export function stepDraftEvidence(drafts: Record<string, unknown>, missionId: string, stepNumber?: number): boolean | undefined {
  const prefix = `${PREFIX}${missionId}/`;
  const step = stepNumber === undefined ? undefined : stepDraftKey(missionId, stepNumber);
  let complete = true;
  for (const [key, value] of Object.entries(drafts)) {
    // Une reprise concerne l’étape ouverte. Les protections contre un retrait
    // ou un remplacement, elles, doivent toujours examiner le devoir entier.
    if (step && key !== step && !key.startsWith(step + '/') && !key.startsWith('support/' + step + '/')) continue;
    if (key.startsWith('support/' + prefix) && key.includes('/croquis/') && isRecord(value)) return true;
    if (!key.startsWith(prefix) || !/^[1-9]\d*(?:\/(?:premier-jet|compas-[a-z0-9-]+(?:\/exploration)?|relecture-[a-z0-9-]+))?$/u.test(key.slice(prefix.length))) continue;
    if (typeof value !== 'string') complete = false;
    else if (value.trim().length > 0) return true;
  }
  return complete ? false : undefined;
}

export function hasMissionStepDraft(missionId: string, stepNumber?: number): boolean {
  return stepDraftEvidence(useToolDraftStore.getState().drafts, missionId, stepNumber) === true;
}

function readStoredStepDraft(raw: string, missionId: string): boolean | undefined {
  try {
    const stored: unknown = JSON.parse(raw);
    if (!isRecord(stored) || stored.version !== 1 || !isRecord(stored.state) || !isRecord(stored.state.drafts)) return;
    return stepDraftEvidence(stored.state.drafts, missionId);
  } catch {
    return undefined;
  }
}

/** Relit aussi les réponses sauvées ailleurs avant la notification de stockage. */
export function readMissionStepDraftEvidence(missionId: string): boolean | undefined {
  if (hasMissionStepDraft(missionId)) return true;
  const key = activeChildStorageKey(CHILD_STORAGE_KEYS.outils);
  if (!key) return undefined;
  const unwritten = unwrittenValue(key);
  const pending = unwritten === null ? false : readStoredStepDraft(unwritten, missionId);
  if (pending === true) return true;
  try {
    const raw = browserLocalStorage()?.getItem(key);
    if (raw === undefined) return undefined;
    const durable = raw === null ? false : readStoredStepDraft(raw, missionId);
    if (durable === true) return true;
    // Un brouillon en attente illisible peut encore contenir une réponse.
    if (pending === undefined) return undefined;
    return durable;
  } catch {
    return undefined;
  }
}

/**
 * Range le texte en cours sous `key` ; un texte vide n'est pas un brouillon (il efface). Ne réécrit pas ce qui est déjà là.
 * Seuls les champs qui annoncent une limite explicite sont raccourcis. Le stockage borne chaque brouillon.
 */
export function writeDraft(key: string, text: string, maxChars: number = text.length): void {
  const store = useToolDraftStore.getState();
  if (text.trim() === '') {
    store.clearDraft(key);
    return;
  }
  const kept = text.slice(0, maxChars);
  if (store.drafts[key] === kept) return;
  store.setDraft(key, kept);
}

export function clearDraft(key: string): void {
  useToolDraftStore.getState().clearDraft(key);
}

/** Retire tous les brouillons d'un devoir et les rend (pour « Annuler » après « Retirer »). */
export function takeMissionDrafts(missionId: string): Record<string, unknown> {
  const store = useToolDraftStore.getState();
  const prefix = `${PREFIX}${missionId}/`;
  const taken: Record<string, unknown> = {};
  const drafts = { ...store.drafts };
  for (const [key, value] of Object.entries(drafts)) {
    if (![prefix, 'support/' + prefix, 'legende/' + prefix].some(p => key.startsWith(p))) continue;
    taken[key] = value;
    delete drafts[key];
  }
  if (Object.keys(taken).length) useToolDraftStore.setState({drafts});
  return taken;
}

/** Remet les brouillons rendus par `takeMissionDrafts`. */
export function restoreMissionDrafts(drafts: Record<string, unknown>): void {
  if (Object.keys(drafts).length) useToolDraftStore.setState(s => ({drafts: {...drafts, ...s.drafts}}));
}
