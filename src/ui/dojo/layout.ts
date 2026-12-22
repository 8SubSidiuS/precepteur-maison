/**
 * Placement des cibles dans une aire de jeu, pur et testable.
 * L'aire n'a plus de rapport fixe (16/9) : sa hauteur suit l'espace restant de la fenêtre (dvh). Les
 * cibles sont donc posées en pixels dans la boîte réellement mesurée, et ramenées à l'intérieur quand
 * l'aire est basse : aucune ne sort de l'écran, quelle que soit la hauteur de la fenêtre.
 */

export interface Box {
  w: number;
  h: number;
}

/**
 * Hauteur de l'aire de jeu : l'espace restant de la fenêtre, entre un plancher et un plafond. Les valeurs sont en
 * rem, comme tout le reste de la page : la taille de base suit l'âge (16,5 px Pilote, 18 px Aventurier, 21 px
 * Explorateur) et le réglage de taille du texte, donc l'aire et ce qui l'entoure grandissent ensemble.
 */
export const STAGE_MIN_REM = 12;
export const STAGE_MAX_REM = 30;
/**
 * Ce que la coque, le titre, la consigne, la progression et l'indice occupent autour de l'aire (rem). Réserve
 * volontairement un peu large (le réel est d'environ 22 à 24 rem, bouton « Lis-moi » compris) pour qu'une
 * ligne de consigne en plus ne fasse pas défiler la page.
 */
export const STAGE_CHROME_REM = 26;

/**
 * La même règle que la classe CSS de l'aire (`h-[clamp(12rem,calc(100dvh_-_26rem),30rem)]`, voir STAGE_HEIGHT), pour la
 * vérifier : hauteur de l'aire en pixels pour une fenêtre de `viewportHeight` pixels.
 */
export function stageHeightFor(viewportHeight: number, remPx = 18): number {
  const free = viewportHeight - STAGE_CHROME_REM * remPx;
  return Math.round(Math.min(Math.max(free, STAGE_MIN_REM * remPx), STAGE_MAX_REM * remPx));
}

/** Les positions préférées des bouées, en % de l'aire (centre de la bouée). */
export const BUOY_SPOTS: ReadonlyArray<readonly [number, number]> = [
  [18, 30], [72, 58], [42, 74], [84, 26], [14, 66], [56, 28], [30, 50], [78, 76], [50, 52], [26, 22],
];

/** La bouée rétrécit à chaque coup, du plus grand au plus petit (px de large). */
export function buoySize(hit: number, count: number, large: boolean): number {
  const biggest = large ? 92 : 72;
  const smallest = large ? 52 : 34;
  return Math.round(biggest - (hit * (biggest - smallest)) / Math.max(1, count - 1));
}

/** Encombrement d'une bouée : le dessin (large × 1,2 de haut) plus le halo d'aide qui la déborde. */
export const BUOY_HALO = 10;
export function buoyFootprint(size: number): Box {
  return { w: size + 2 * BUOY_HALO, h: Math.round(size * 1.2) + 2 * BUOY_HALO };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * Centre (px) d'une cible dans l'aire : la position préférée en %, ramenée pour que toute la cible
 * (halo compris) reste dans l'aire, avec une marge. Une aire trop étroite pour la cible la centre.
 */
export function placeInStage(
  spot: readonly [number, number],
  stage: Box,
  footprint: Box,
  margin = 6
): { x: number; y: number } {
  const place = (pct: number, length: number, extent: number) => {
    const min = extent / 2 + margin;
    const max = length - extent / 2 - margin;
    return max < min ? length / 2 : clamp((length * pct) / 100, min, max);
  };
  return { x: place(spot[0], stage.w, footprint.w), y: place(spot[1], stage.h, footprint.h) };
}

/** Vrai si toute la cible (centre ± moitié de l'encombrement) est dans l'aire. */
export function isInsideStage(center: { x: number; y: number }, stage: Box, footprint: Box): boolean {
  return (
    center.x - footprint.w / 2 >= 0 &&
    center.x + footprint.w / 2 <= stage.w &&
    center.y - footprint.h / 2 >= 0 &&
    center.y + footprint.h / 2 <= stage.h
  );
}
