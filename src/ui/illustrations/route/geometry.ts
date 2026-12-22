/**
 * La géométrie commune des routes : le cadre, les abscisses des étapes, la courbe de la route.
 * Rien n'est dessiné ici ; les lisseurs et les échantillonneurs viennent du kit (`pointsCourbe`).
 */

import { pointsCourbe } from '@/ui/illustrations/atelier';
import type { Ligne, Pt } from './types';

/** Hauteur de la scène complète, en unités du dessin (bible R12 : route de 1 000 × 250, 620 × 250 sur écran étroit). */
export const SCENE_H = 250;

/**
 * Bande utile du mode compact (64 px de haut) : on ne garde du décor que la tranche où se tient la route
 * (`viewBox="0 64 W 132"`), à l'échelle de 0,485 px par unité. Le dessin est plus large que la scène pleine, à la même échelle.
 */
export const COMPACT_BAND = { top: 64, height: 132 } as const;

/**
 * Hauteur d'affichage du mode compact, en PIXELS et non en `rem` : la scène est dessinée pour 64 px et `RouteMap` lui donne une
 * largeur de dessin au même rapport. En `rem`, la hauteur suivait la taille du texte (105 px à 125 % au palier 6-8 ans) alors
 * que la largeur restait calculée pour 64 px : le dessin était agrandi et ses bords rognés.
 */
export const COMPACT_PX = 64;

/** Où la route part (abscisse) et à quelle distance du bord droit elle s'arrête : l'arrivée garde de la place pour son décor. */
export const X_DEPART = 30;
export const MARGE_ARRIVEE = 112;

export const xArrivee = (w: number): number => w - MARGE_ARRIVEE;

/** Abscisse de l'étape `i` sur `count` (et de l'arrivée pour `i = count`) : régulière entre le départ et l'arrivée. */
export function routeX(i: number, count: number, w: number): number {
  return X_DEPART + ((i + 1) / (count + 1)) * (xArrivee(w) - X_DEPART);
}

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** Fraction du parcours (0 au départ, 1 à l'arrivée) à l'abscisse `x`. */
export const fractionDe = (x: number, w: number): number => clamp((x - X_DEPART) / (xArrivee(w) - X_DEPART), 0, 1);

/**
 * Une fonction lisse passant par une table de `[t, valeur]` (Hermite à différences finies : pas de palier aux nœuds, pas de
 * dépassement entre deux nœuds voisins de même sens). Sert à dire « la route s'enfonce ici, remonte là » en quelques nombres.
 */
export function courbeParNoeuds(noeuds: ReadonlyArray<readonly [number, number]>): (t: number) => number {
  const n = noeuds.length;
  const pente = noeuds.map((_, i) => {
    const a = noeuds[Math.max(0, i - 1)];
    const b = noeuds[Math.min(n - 1, i + 1)];
    return b[0] === a[0] ? 0 : (b[1] - a[1]) / (b[0] - a[0]);
  });
  return (t) => {
    if (t <= noeuds[0][0]) return noeuds[0][1];
    if (t >= noeuds[n - 1][0]) return noeuds[n - 1][1];
    let i = 0;
    while (i < n - 2 && t > noeuds[i + 1][0]) i += 1;
    const [t0, v0] = noeuds[i];
    const [t1, v1] = noeuds[i + 1];
    const h = t1 - t0;
    const u = (t - t0) / h;
    const u2 = u * u;
    const u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * v0 + (u3 - 2 * u2 + u) * h * pente[i] + (-2 * u3 + 3 * u2) * v1 + (u3 - u2) * h * pente[i + 1];
  };
}

/** Les points de la route : un par étape, plus l'arrivée (utilisés par `RouteMap` pour poser les étiquettes). */
export function pointsDeRoute(ligne: Ligne, count: number, w: number, compact: boolean): Pt[] {
  const yDe = compact ? ligne.yCompact : ligne.yPlein;
  return Array.from({ length: count + 1 }, (_, i): Pt => {
    const x = routeX(i, count, w);
    return [x, yDe(ligne.profondeur(fractionDe(x, w)))];
  });
}

/** La route entière, échantillonnée finement : du bord gauche (le chemin vient de plus loin) jusqu'au pied de l'arrivée. */
export function courbeDeLigne(ligne: Ligne, w: number, compact: boolean): Pt[] {
  const yDe = compact ? ligne.yCompact : ligne.yPlein;
  const x0 = X_DEPART - 18;
  const x1 = xArrivee(w);
  const n = Math.max(14, Math.round((x1 - x0) / 38));
  const jalons: Pt[] = Array.from({ length: n + 1 }, (_, k): Pt => {
    const x = x0 + ((x1 - x0) * k) / n;
    return [x, yDe(ligne.profondeur(fractionDe(x, w)))];
  });
  return pointsCourbe(jalons, 6);
}

/** L'indice du premier point de la courbe qui atteint l'abscisse `x` (le dernier si aucun ne l'atteint). */
export function indiceEn(courbe: readonly Pt[], x: number): number {
  const i = courbe.findIndex(([cx]) => cx >= x);
  return i < 0 ? courbe.length - 1 : Math.max(1, i);
}

/** Angle (en degrés) de la route autour de l'abscisse `x` : la direction entre le point qui précède et celui qui suit. */
export function angleEn(courbe: readonly Pt[], x: number): number {
  const i = indiceEn(courbe, x);
  const a = courbe[Math.max(0, i - 3)];
  const b = courbe[Math.min(courbe.length - 1, i + 3)];
  return (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
}

/** La hauteur de la route à l'abscisse `x`. */
export function yEn(courbe: readonly Pt[], x: number): number {
  const i = indiceEn(courbe, x);
  const [ax, ay] = courbe[i - 1];
  const [bx, by] = courbe[i];
  return lerp(ay, by, bx === ax ? 0 : clamp((x - ax) / (bx - ax), 0, 1));
}
