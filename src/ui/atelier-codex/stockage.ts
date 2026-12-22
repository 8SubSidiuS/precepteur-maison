import { newProjectIdentifier } from '@/stores/projects/types';
import { childStorageKey } from '@/stores/storageKeys';

export const MAX_CODE = 10000;
export const MAX_CONSIGNE = 1200;
export const MAX_TITRE = 80;

export interface ProjetCodex {
  id: string;
  titre: string;
  source: string;
  sourceAvantCodex?: string;
}

export function estProjet(valeur: unknown): valeur is ProjetCodex {
  if (!valeur || typeof valeur !== 'object') return false;
  const p = valeur as Partial<ProjetCodex>;
  return typeof p.id === 'string' && typeof p.titre === 'string' && p.titre.length <= MAX_TITRE &&
    typeof p.source === 'string' && p.source.length <= MAX_CODE &&
    (p.sourceAvantCodex === undefined || typeof p.sourceAvantCodex === 'string' && p.sourceAvantCodex.length <= MAX_CODE);
}

export const EXEMPLE = `app.text("Bonjour !");
app.button("Change le message", () => {
  app.clear();
  app.text("À toi d’inventer la suite !");
});`;

export function cleAtelier(profil: string): string {
  return childStorageKey('precepteur-atelier-codex', profil);
}

export function decoderProjets(brut: string | null): ProjetCodex[] {
  if (!brut) return [];
  const projets: unknown = JSON.parse(brut);
  if (!Array.isArray(projets)) throw new Error('Projets illisibles');
  return projets.filter((p): p is ProjetCodex =>
    p !== null && typeof p === 'object' &&
    typeof p.id === 'string' && typeof p.titre === 'string' && typeof p.source === 'string' &&
    p.titre.length <= MAX_TITRE && p.source.length <= MAX_CODE).map((p) => ({
      id: p.id,
      titre: p.titre,
      source: p.source,
      sourceAvantCodex: typeof p.sourceAvantCodex === 'string' && p.sourceAvantCodex.length <= MAX_CODE
        ? p.sourceAvantCodex
        : undefined,
    }));
}

export function nouveauProjet(source = '', titre = 'Sans titre'): ProjetCodex {
  return { id: newProjectIdentifier(), titre, source };
}

export function titreCopie(titre: string, suffixe = ' (copie)'): string {
  return titre.slice(0, MAX_TITRE - suffixe.length).replace(/[\uD800-\uDBFF]$/, '') + suffixe;
}

export function modifierProjet(
  projets: ProjetCodex[], attendu: ProjetCodex, patch: Partial<Pick<ProjetCodex, 'titre' | 'source' | 'sourceAvantCodex'>>,
): { projets: ProjetCodex[]; projet: ProjetCodex; copie: boolean } {
  const courant = projets.find((p) => p.id === attendu.id);
  // Si une autre fenêtre a changé le même champ, garde ses modifications et la saisie de cette fenêtre.
  const copie = !courant || (patch.source !== undefined && (courant.source !== attendu.source || courant.sourceAvantCodex !== attendu.sourceAvantCodex)) ||
    (patch.titre !== undefined && courant.titre !== attendu.titre);
  const projet = { ...(courant ?? attendu), ...patch };
  if (copie) {
    const distinct = { ...projet, id: newProjectIdentifier(), titre: titreCopie(projet.titre) };
    return { projets: [distinct, ...projets], projet: distinct, copie };
  }
  return { projets: projets.map((p) => p.id === projet.id ? projet : p), projet, copie };
}

export function memeCode(a: ProjetCodex, b: ProjetCodex): boolean {
  return a.source === b.source && a.sourceAvantCodex === b.sourceAvantCodex;
}

export function memeProjet(a: ProjetCodex, b: ProjetCodex): boolean {
  return a.titre === b.titre && memeCode(a, b);
}
