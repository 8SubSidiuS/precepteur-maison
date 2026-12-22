/**
 * Le budget de rendu des illustrations, par type de dessin et par écran. Source unique : `specs/13_illustrations/budget-rendu.md`
 * (§ 5.3, mesuré dans WebKit et Chromium). Les tests (`__tests__/helpers.ts` : `inspectDecor`, `inspectScreen`) lisent CE fichier ;
 * ne changer un plafond qu'avec une nouvelle mesure, dans le même commit que le test.
 */

/** Le type d'une illustration : il fixe son budget. */
export type DecorKind = 'objet' | 'outil' | 'vignette' | 'bandeau' | 'scene' | 'mascotte';

export interface DecorBudget {
  /** Éléments au plus (toutes balises ouvrantes, comme `countElements` : dégradés et arrêts compris). */
  max: number;
  /** `<filter>` au plus. Un filtre n'est permis que sur un groupe STATIQUE, avec une région explicite ; l'étalon n'en a aucun. */
  filters: number;
  /** `<pattern>` au plus (tuile de 256 au plus, jamais de `patternTransform`). */
  patterns: number;
  /** Dégradés au plus, PARTAGÉS : une famille de couleur, jamais un dégradé par forme (10 formes au plus par dégradé). */
  gradients: number;
  /** `<mask>` au plus (le fondu des bords se fait en CSS, `mask-image`, sur l'enveloppe HTML). */
  masks: number;
  /** Lavis (grandes formes translucides) au plus : règle de dessin, non testable sur le balisage. */
  lavis: number;
}

export const BUDGET: Record<DecorKind, DecorBudget> = {
  objet: { max: 60, filters: 0, patterns: 0, gradients: 2, masks: 0, lavis: 0 }, // emblème, galet, icône : ≤ 120 px, des dizaines par écran
  outil: { max: 150, filters: 0, patterns: 0, gradients: 4, masks: 0, lavis: 0 }, // outils, tampons : des grilles
  vignette: { max: 300, filters: 0, patterns: 1, gradients: 8, masks: 0, lavis: 6 }, // vignette de leçon et autres cartes en liste
  bandeau: { max: 450, filters: 1, patterns: 2, gradients: 12, masks: 1, lavis: 12 }, // bandeau, carte de route : un par écran
  scene: { max: 600, filters: 1, patterns: 2, gradients: 12, masks: 1, lavis: 12 }, // page perdue, scène plein écran
  mascotte: { max: 120, filters: 0, patterns: 0, gradients: 4, masks: 0, lavis: 0 }, // Cap : jamais de filtre, jamais de masque
};

/** Budget d'un ÉCRAN : tous les décors montés en même temps (voir `inspectScreen`). */
export const SCREEN_BUDGET = { elements: 3000, filters: 1 } as const;

/** Niveaux de détail (bible § 5) : `complet` ≥ 90 px, `reduit` 54-90 px, `silhouette` ≤ 44 px. */
export type Detail = 'complet' | 'reduit' | 'silhouette';

/** Le niveau de détail d'un dessin affiché à `px` pixels de large. */
export const detailPour = (px: number): Detail => (px >= 90 ? 'complet' : px > 44 ? 'reduit' : 'silhouette');
