import { duplicateCopyNumbers } from '@/ui/copie/copyArchive';

/**
 * Libellé de chaque choix de la page « Copies corrigées » (une copie par bouton). Il est court (« Mathématiques · 18 oct. ») tant
 * qu'il suffit à reconnaître la copie ; plusieurs copies de la même matière et du même jour (une copie saisie à la main porte le
 * jour de sa saisie : trois contrôles rattrapés un même soir) y ajoutent l'intitulé du contrôle, puis un numéro si les intitulés
 * eux-mêmes se ressemblent. Deux choix ne portent jamais le même nom : ni l'œil ni un lecteur d'écran ne distinguerait deux boutons identiques.
 */

const TITLE_MAX = 28;

function shortTitle(title: string): string {
  const clean = title.trim().replace(/\s+/gu, ' ');
  return clean.length > TITLE_MAX ? `${clean.slice(0, TITLE_MAX - 1).trimEnd()}…` : clean;
}

export function copyChoiceLabels<T extends { id: string; examTitleFr: string }>(copies: readonly T[], baseOf: (copy: T) => string): Map<string, string> {
  const bases = new Map<string, number>();
  for (const copy of copies) bases.set(baseOf(copy), (bases.get(baseOf(copy)) ?? 0) + 1);

  const withTitle = new Map<string, string>();
  for (const copy of copies) {
    const base = baseOf(copy);
    const title = shortTitle(copy.examTitleFr ?? '');
    withTitle.set(copy.id, (bases.get(base) ?? 0) > 1 && title ? `${base} · ${title}` : base);
  }

  const ordinals = duplicateCopyNumbers(copies, copy => withTitle.get(copy.id)!);
  for (const [id, rank] of ordinals) withTitle.set(id, `${withTitle.get(id)} (${rank})`);
  return withTitle;
}
