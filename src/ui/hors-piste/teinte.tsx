/**
 * La teinte d'un dossier ou d'un atelier du Hors-piste : la couleur de la matière que le cadre pose en `--il-mat` (recette 7 de la bible),
 * et le `<Decor>` de vignette 120 × 90 qui la porte. Les primitives que les dessins du Détective et du Studio partagent (volumes, boîtes,
 * engrenage, loupe, bulle, crayon, ruban, cachet…) sont dans le kit `@/ui/illustrations/atelier` depuis le rangement d'intégration (2026-10-21).
 *
 * La matière a DEUX valeurs (QA-07, 2026-10-21) : celle du FOND et celle de l'OBJET.
 * - Le fond (papier peint, collines, sol, pierre) lit `--il-mat` posé sur le `<svg>` : le jour c'est la matière telle quelle, la nuit elle est
 *   tirée aux trois quarts vers la mer profonde (`--il-mer-3`), pour que les douze vignettes partagent la même nuit en mer. Sans cela, la
 *   matière jaune du Soir (`--c-wax`, vive) faisait un fond kaki boueux, hors du bleu nuit des neuf autres (D7 : le Soir est une nuit en mer,
 *   pas une teinte de matière assombrie).
 * - L'objet (le chapeau violet, le bouclier vert, la voiture bleue…) garde la vraie couleur de la matière : `<ObjetTeinte>` la remet en
 *   `--il-mat` pour ses enfants. La matière ne teinte la nuit que la lumière et l'objet.
 * Un seul dessin pour le jour et la nuit : le facteur est `--il-nuit` (0 le jour, 1 la nuit), jamais un `data-theme`.
 */

import type { CSSProperties, ReactNode } from 'react';
import { Decor, HAUTEUR_VIGNETTE, LARGEUR_VIGNETTE, type DecorKind, type Detail } from '@/ui/illustrations/atelier';

/* -------------------------------------------------------------------------- */
/* Teinte du dossier : la couleur de la matière (`--il-mat`, recette 7)         */
/* -------------------------------------------------------------------------- */

export type Teinte = 'cap' | 'kelp' | 'wax' | 'lilac' | 'sea' | 'buoy';

/** La couleur de la matière de chaque teinte : le cadre la pose en `--il-mat`, le dessin ne parle que de `R.mat`. */
export const MATIERE_DE: Record<Teinte, string> = {
  cap: 'var(--c-cap)',
  kelp: 'var(--c-kelp)',
  wax: 'var(--c-wax)',
  lilac: 'var(--c-lilac)',
  sea: 'var(--c-cap)',
  buoy: 'var(--c-buoy)',
};

/** Part de la matière qui reste au FOND la nuit (le reste vient de la mer profonde) : 28 %. */
const PART_NUIT_DU_FOND = 28;

/**
 * Sur le `<svg>` : la vraie matière (`--hp-matiere`, lue par `ObjetTeinte`) et la matière du FOND (`--il-mat`), tirée vers la mer la nuit.
 * `calc()` dans un pourcentage de `color-mix` est valide dans WebKit 26 et Chromium 153 (mesuré).
 */
export const styleMatiere = (teinte: Teinte): CSSProperties =>
  ({
    '--hp-matiere': MATIERE_DE[teinte],
    '--il-mat': `color-mix(in oklab, var(--hp-matiere) calc(100% - ${100 - PART_NUIT_DU_FOND}% * var(--il-nuit)), var(--il-mer-3))`,
  }) as CSSProperties;

/** Remet la vraie matière en `--il-mat` pour l'objet posé dans le cadre : le fond est nocturne, l'objet garde sa couleur. */
export function ObjetTeinte({ children }: { children: ReactNode }) {
  return <g style={{ '--il-mat': 'var(--hp-matiere)' } as CSSProperties}>{children}</g>;
}

/** Un `Decor` de vignette 120 × 90, teinté par la matière du dossier. */
export function DecorVignette({
  kind = 'outil',
  teinte,
  detail,
  className,
  data,
  children,
}: {
  kind?: DecorKind;
  teinte: Teinte;
  detail?: Detail;
  className?: string;
  data?: Record<`data-${string}`, string | undefined>;
  children: ReactNode;
}) {
  return (
    <Decor kind={kind} viewBox={`0 0 ${LARGEUR_VIGNETTE} ${HAUTEUR_VIGNETTE}`} detail={detail} className={className} style={styleMatiere(teinte)} data={data}>
      {children}
    </Decor>
  );
}
