import { browserSessionStorage, childStorageKey } from '@/stores/storageKeys';
import { isSyncChildKey } from '@/stores/syncRecipients';
import { MAX_CODE, MAX_CONSIGNE } from './stockage';

export type PropositionRecue = { base: string; source: string; instruction: string };

const PREFIXE = 'precepteur-atelier-codex-proposition:';
// Une clé encore présente en session peut être masquée dans ce document sans conserver son texte.
const retraitsEnAttente = new Set<string>();
// JSON peut écrire jusqu’à six unités par unité de texte, notamment pour les caractères de contrôle.
const MAX_JSON = 6 * (2 * MAX_CODE + MAX_CONSIGNE) + 128;

function prefixeProfil(profil: string): string {
  return `${PREFIXE}${JSON.stringify(profil)}:`;
}

function cleProposition(profil: string, enfant: string, id: string): string {
  return childStorageKey(`${prefixeProfil(profil)}${enfant}:${id}`, profil);
}

function estProposition(valeur: unknown): valeur is PropositionRecue {
  if (typeof valeur !== 'object' || valeur === null) return false;
  const { base, source, instruction } = valeur as Partial<PropositionRecue>;
  return typeof base === 'string' && base.length <= MAX_CODE &&
    typeof source === 'string' && source.length <= MAX_CODE && source.trim().length > 0 &&
    typeof instruction === 'string' && instruction.length <= MAX_CONSIGNE && instruction.trim().length > 0;
}

function* clesProfil(stockage: Storage, profil: string, signalerRefus?: () => void) {
  const prefixe = prefixeProfil(profil);
  const suffixe = `@${profil}`;
  try {
    // Parcourir à rebours permet aux appelants d’effacer une clé pendant le parcours.
    for (let index = stockage.length - 1; index >= 0; index--) {
      const cle = stockage.key(index);
      if (cle?.startsWith(prefixe) && cle.endsWith(suffixe)) yield cle;
    }
  } catch {
    signalerRefus?.();
  }
}

function ecrire(stockage: Storage, cle: string, valeur: string): boolean {
  try {
    stockage.setItem(cle, valeur);
  } catch {
    return false;
  }
  try {
    return stockage.getItem(cle) === valeur;
  } catch {
    // Un refus de lecture transitoire ne remet pas en cause l’écriture terminée.
    return true;
  }
}

function retirerDuStockage(stockage: Storage, cle: string): boolean {
  try {
    stockage.removeItem(cle);
  } catch {
    // Certains refus sont propres à la suppression. Une valeur vide neutralise la réponse.
    return ecrire(stockage, cle, '');
  }
  try {
    if (stockage.getItem(cle) === null) return true;
  } catch {
    return true;
  }
  return ecrire(stockage, cle, '');
}

function retirer(stockage: Storage | null, cle: string): boolean {
  if (stockage && retirerDuStockage(stockage, cle)) {
    retraitsEnAttente.delete(cle);
    return true;
  }
  retraitsEnAttente.add(cle);
  return false;
}

function lireProposition(stockage: Storage, cle: string): PropositionRecue | null | undefined {
  let brut: string | null;
  try {
    brut = stockage.getItem(cle);
  } catch {
    return undefined;
  }
  try {
    if (brut && brut.length <= MAX_JSON) {
      const valeur: unknown = JSON.parse(brut);
      if (estProposition(valeur)) {
        const { base, source, instruction } = valeur;
        return { base, source, instruction };
      }
    }
  } catch {
    // Une valeur illisible ne doit pas empêcher de retrouver les autres projets.
  }
  return null;
}

function idDansCle(cle: string, profil: string, prefixe: string): string {
  return cle.slice(prefixe.length, -(profil.length + 1));
}

export function lirePropositions(profil: string, enfant: string | null, signalerRefus?: () => void): Map<string, PropositionRecue> {
  const propositions = new Map<string, PropositionRecue>();
  const stockage = browserSessionStorage();
  if (!stockage) {
    signalerRefus?.();
    return propositions;
  }
  const famille = prefixeProfil(profil);
  const prefixe = isSyncChildKey(enfant) ? `${famille}${enfant}:` : null;
  const cles = new Set(clesProfil(stockage, profil, signalerRefus));
  for (const cle of retraitsEnAttente) {
    if (cle.startsWith(famille) && cle.endsWith(`@${profil}`)) cles.add(cle);
  }
  for (const cle of cles) {
    if (!retraitsEnAttente.has(cle) && prefixe && cle.startsWith(prefixe)) {
      const proposition = lireProposition(stockage, cle);
      if (proposition) propositions.set(idDansCle(cle, profil, prefixe), proposition);
      if (proposition === undefined) signalerRefus?.();
      if (proposition !== null) continue;
    }
    if (!retirer(stockage, cle)) signalerRefus?.();
  }
  return propositions;
}

export function garderProposition(
  profil: string, enfant: string | null, id: string, proposition: PropositionRecue | null,
  options?: { marquerRetraitRefuse?: boolean },
): boolean {
  if (!isSyncChildKey(enfant)) return false;
  const stockage = browserSessionStorage();
  const cle = cleProposition(profil, enfant, id);
  if (proposition === null) {
    return options?.marquerRetraitRefuse === false
      ? !!stockage && retirerDuStockage(stockage, cle)
      : retirer(stockage, cle);
  }
  if (!stockage || !estProposition(proposition)) return false;
  const { base, source, instruction } = proposition;
  if (!ecrire(stockage, cle, JSON.stringify({ base, source, instruction }))) return false;
  retraitsEnAttente.delete(cle);
  return true;
}

export function retirerPropositionEcrite(profil: string, enfant: string, id: string, proposition: PropositionRecue): void {
  if (!isSyncChildKey(enfant)) return;
  const stockage = browserSessionStorage();
  const cle = cleProposition(profil, enfant, id);
  const courante = stockage ? lireProposition(stockage, cle) : undefined;
  // L’appelant vient d’écrire cette réponse, sans interruption asynchrone. Si le contrôle
  // est refusé, tenter quand même le retrait évite de la restituer après un changement de destinataire.
  if (courante === undefined || (courante && courante.base === proposition.base &&
    courante.source === proposition.source && courante.instruction === proposition.instruction)) retirer(stockage, cle);
}

export function retirerPropositionsAbsentes(profil: string, enfant: string | null, ids: ReadonlySet<string>): void {
  if (!isSyncChildKey(enfant)) return;
  const stockage = browserSessionStorage();
  if (!stockage) return;
  const prefixe = `${prefixeProfil(profil)}${enfant}:`;
  for (const cle of clesProfil(stockage, profil)) {
    if (!cle.startsWith(prefixe)) continue;
    const id = idDansCle(cle, profil, prefixe);
    if (!ids.has(id)) retirer(stockage, cle);
  }
}
