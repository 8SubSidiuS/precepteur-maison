/**
 * Le devoir que le parent est en train de saisir (énoncé, référence, titre), gardé le temps de la session de l'onglet.
 *
 * Un énoncé de Pronote, collé ou retapé, représente plusieurs minutes de travail : changer de page de l'Espace Parents pour vérifier un
 * contrôle, ou une page rechargée, le faisait disparaître avec le formulaire. Il est gardé dans `sessionStorage` (propre à l'onglet, vidé
 * à sa fermeture, jamais envoyé nulle part), par enfant suivi, et effacé dès que le devoir est ajouté ou que les champs sont vides.
 * Un stockage refusé ou absent ne casse rien : le formulaire marche comme avant, sans mémoire.
 */

export interface HomeworkDraft {
  rawText: string;
  reference: string;
  title: string;
}

/** Au-delà, on ne garde pas le brouillon (un énoncé collé démesuré remplirait le stockage ; le formulaire refuse de toute façon l'envoi). */
const MAX_DRAFT_CHARS = 20_000;

export const homeworkDraftKey = (profileId: string | null): string => `precepteur-parents-devoir@${profileId ?? 'aucun'}`;

function session(): Storage | null {
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    return null;
  }
}

export function readHomeworkDraft(profileId: string | null): HomeworkDraft | null {
  try {
    const raw = session()?.getItem(homeworkDraftKey(profileId));
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<HomeworkDraft> | null;
    if (!value || typeof value !== 'object') return null;
    const draft: HomeworkDraft = {
      rawText: typeof value.rawText === 'string' ? value.rawText : '',
      reference: typeof value.reference === 'string' ? value.reference : '',
      title: typeof value.title === 'string' ? value.title : '',
    };
    return draft.rawText.trim() || draft.reference.trim() || draft.title.trim() ? draft : null;
  } catch {
    return null;
  }
}

/** Range le brouillon ; des champs tous vides n'en sont pas un (la clé est retirée). */
export function writeHomeworkDraft(profileId: string | null, draft: HomeworkDraft): void {
  try {
    const store = session();
    if (!store) return;
    const key = homeworkDraftKey(profileId);
    const empty = !draft.rawText.trim() && !draft.reference.trim() && !draft.title.trim();
    if (empty || draft.rawText.length > MAX_DRAFT_CHARS) {
      store.removeItem(key);
      return;
    }
    store.setItem(key, JSON.stringify(draft));
  } catch {
    // stockage plein ou refusé : le formulaire reste utilisable, sans mémoire
  }
}
