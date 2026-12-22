/**
 * Mesures : distances au millimètre, angles au degré, et leur écriture en français
 * (« 5,2 cm », « 53° ») ou leur lecture quand l'enfant les tape (« 5,2 », « 5.2 cm », « 50° »).
 */

import { EPS, angleOf, dist, sub, toDeg, type Pt } from './vec';

/** Arrondit une longueur en cm au millimètre (0,1 cm), sans erreur d'écriture décimale. */
export function roundMm(cm: number): number {
  if (!Number.isFinite(cm)) return 0;
  return Math.round(cm * 10 + 1e-9 * Math.sign(cm)) / 10;
}

/** La distance entre deux points, arrondie au millimètre. */
export function distanceMm(a: Pt, b: Pt): number {
  return roundMm(dist(a, b));
}

/** « 5,2 » : virgule décimale, pas de zéro inutile (« 5 », jamais « 5,0 »). */
export function formatCm(cm: number): string {
  const v = roundMm(cm);
  const text = Number.isInteger(v) ? String(v) : v.toFixed(1);
  return (text === '-0' ? '0' : text).replace('.', ',');
}

/** « 5,2 cm ». */
export function formatLength(cm: number): string {
  return `${formatCm(cm)} cm`;
}

/**
 * Lit une longueur tapée par l'enfant : « 5,2 », « 5.2 », « 5 cm », « 5,2cm ».
 * Renvoie `null` si ce n'est pas un nombre positif (zéro, négatif, texte, plusieurs virgules…).
 */
export function parseCm(text: string): number | null {
  const cleaned = text.trim().toLowerCase().replace(/\s*cm$/u, '').replace(/\s+/gu, '');
  if (!/^\d+([.,]\d+)?$/u.test(cleaned)) return null;
  const value = Number(cleaned.replace(',', '.'));
  if (!Number.isFinite(value) || value <= 0) return null;
  return value;
}

/** Lit un angle tapé : « 50 », « 50° », « 50 degrés ». Entier ou décimal, arrondi au degré. `null` si invalide. */
export function parseDegrees(text: string): number | null {
  const cleaned = text
    .trim()
    .toLowerCase()
    .replace(/\s*(°|deg|degr[ée]s?)$/u, '')
    .replace(/\s+/gu, '');
  if (!/^\d+([.,]\d+)?$/u.test(cleaned)) return null;
  const value = Number(cleaned.replace(',', '.'));
  if (!Number.isFinite(value)) return null;
  return Math.round(value);
}

export const roundDeg = (deg: number): number => {
  const r = Math.round(deg + 1e-9);
  return r === 0 ? 0 : r;
};

/** « 53° ». */
export const formatDeg = (deg: number): string => `${roundDeg(deg)}°`;

/**
 * L'angle non orienté ∠(A, V, B), de sommet V : de 0° à 180°, non arrondi.
 * `null` si A ou B est confondu avec V (l'angle n'existe pas).
 */
export function angleBetween(a: Pt, v: Pt, b: Pt): number | null {
  const va = sub(a, v);
  const vb = sub(b, v);
  if (Math.hypot(va.x, va.y) < EPS || Math.hypot(vb.x, vb.y) < EPS) return null;
  const cross = va.x * vb.y - va.y * vb.x;
  const dotp = va.x * vb.x + va.y * vb.y;
  return toDeg(Math.abs(Math.atan2(cross, dotp)));
}

/**
 * L'angle orienté de la demi-droite [VA) vers la demi-droite [VB), en degrés dans ]-180 ; 180] :
 * positif si on tourne dans le sens contraire des aiguilles d'une montre, négatif sinon.
 */
export function orientedAngle(a: Pt, v: Pt, b: Pt): number | null {
  const va = sub(a, v);
  const vb = sub(b, v);
  if (Math.hypot(va.x, va.y) < EPS || Math.hypot(vb.x, vb.y) < EPS) return null;
  const turn = toDeg(angleOf(vb) - angleOf(va));
  let r = ((turn % 360) + 360) % 360;
  if (r > 180) r -= 360;
  // Les demi-droites opposées : +180 (jamais -180).
  if (Math.abs(r + 180) < 1e-9) r = 180;
  return r;
}
