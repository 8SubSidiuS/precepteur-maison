/**
 * Le papier et le carnet : la feuille chaude des bulles et des cartes postales, le papier à carreaux, le crayon de l'enfant, et le registre C
 * « Carnet » de la bible (R16) : le trait d'encre doublé, le lavis décalé, le cercle que la main ne ferme pas. Promus dans le kit depuis
 * `objets/atelier-local.tsx` et `hors-piste/atelier-local.tsx` (rangement d'intégration, 2026-10-21).
 */

import { cn } from '@/ui/cn';
import { f, hasard, lisse, pointsEllipse, tremble, type Hasard, type Pt } from './geometrie';
import { lighten, mix, R, tint } from './palette';

/**
 * Le papier du carnet et des bulles : le rôle `papier-chaud` (la feuille et un souffle de la lumière de la lampe ; crème la nuit aussi, jamais le
 * gris bleuté de la feuille de Soir). Les deux noms restent pour les dessins qui les emploient.
 */
export const PAPIER = R.papierChaud;
export const PAPIER_OMBRE = R.papierChaudOmbre;

/** Un trait lissé à travers quelques points (un « chiffre » griffonné, une ligne d'écriture) : comme l'étalon d'outil. */
export function griffe(x: number, y: number, w: number, h: number, r: Hasard, points = 5): string {
  const pts: Pt[] = Array.from({ length: points }, (_, i) => [x + r.range(0.05, 0.95) * w + (1 - i / (points - 1)) * 1.6, y + (i / (points - 1)) * h + r.range(-0.06, 0.06) * h]);
  return lisse(pts);
}

/** Un quadrillage : UN seul tracé de lignes (pas de motif : budget de rendu), à découper au besoin par la page. */
export function quadrillage(x: number, y: number, w: number, h: number, pas: number): string {
  let d = '';
  for (let k = 0; k <= w; k += pas) d += `M${f(x + k)} ${f(y)}V${f(y + h)}`;
  for (let k = 0; k <= h; k += pas) d += `M${f(x)} ${f(y + k)}H${f(x + w)}`;
  return d;
}

/** Des lignes d'écriture ondulées (un texte « lu de loin ») : un seul tracé, de longueurs variées. */
export function petitesLignes(x: number, y: number, longueurs: readonly number[], pas: number, creux = 2.4): string {
  return longueurs
    .map((l, i) => {
      const n = Math.max(2, Math.round(l / 10));
      let d = `M${f(x)} ${f(y + i * pas)}`;
      for (let k = 0; k < n; k += 1) d += `q${f(l / n / 4)} ${f(k % 2 === 0 ? -creux : creux)} ${f(l / n / 2)} 0t${f(l / n / 2)} 0`;
      return d;
    })
    .join('');
}

/* -------------------------------------------------------------------------- */
/* Registre C « Carnet » (bible R16) : le tampon, la célébration                */
/* -------------------------------------------------------------------------- */

/** Le lavis est posé décalé du trait (« hors-trait ») : (−1,1 ; 0,9). */
export const LAVIS = 'translate(-1.1 0.9)';
/** L'écho du trait d'encre, plus fin, décalé de (0,7 ; 0,6). */
export const ECHO = 'translate(0.7 0.6)';

/** Un cercle de plume : des points à peine déplacés, lissés ; jamais un rond parfait. */
export function cerclePlume(cx: number, cy: number, rayon: number, r: Hasard, amp = 0.5, n = 28): string {
  return lisse(tremble(pointsEllipse(cx, cy, rayon, rayon, n), amp, r, { sub: 1 }), true);
}

/** Une bague d'encre : deux cercles de plume, à remplir en `evenodd` (le lavis) ou à tracer (le trait). */
export function bague(cx: number, cy: number, dehors: number, dedans: number, r: Hasard, amp = 0.5): string {
  return cerclePlume(cx, cy, dehors, r, amp) + cerclePlume(cx, cy, dedans, r, amp);
}

/** Un ruban adhésif (registre C) : un rectangle tourné, translucide en apparence (mélange opaque du papier), bords crantés. */
export function Ruban({ x, y, w = 22, h = 8, rot = -8, couleur }: { x: number; y: number; w?: number; h?: number; rot?: number; couleur?: string }) {
  const c = couleur ?? mix(R.surligneur, 62, R.papier);
  const d = `M0 0L${f(w)} 0L${f(w - 1.2)} ${f(h * 0.25)}L${f(w)} ${f(h * 0.5)}L${f(w - 1.2)} ${f(h * 0.75)}L${f(w)} ${f(h)}L0 ${f(h)}L1.2 ${f(h * 0.75)}L0 ${f(h * 0.5)}L1.2 ${f(h * 0.25)}Z`;
  return (
    <g transform={`translate(${f(x)} ${f(y)}) rotate(${rot})`}>
      <path d={d} fill={c} stroke={mix(R.encre, 22, c)} strokeWidth={0.5} strokeLinejoin="round" />
      <path d={`M2 ${f(h * 0.3)}H${f(w - 3)}`} stroke={lighten(c, 40)} strokeWidth={0.9} strokeLinecap="round" />
    </g>
  );
}

/**
 * Un cachet de la poste (registre C, D2) : deux cercles de plume que la main ne ferme pas tout à fait, trois ondes qui s'en échappent,
 * posé à moitié sur le timbre. Aucun mot, aucun chiffre ; de l'encre allongée (un lavis).
 */
export function CachetPoste({ className }: { className?: string }) {
  const r = hasard(5);
  const bague = (rayon: number, amp: number) => lisse(tremble(pointsEllipse(19, 20, rayon, rayon, 22), amp, r, { sub: 1 }), true);
  const encre = tint(R.encre, 64);
  return (
    <svg viewBox="0 0 76 40" aria-hidden="true" focusable="false" className={cn('il block h-auto', className)}>
      <g fill="none" stroke={encre} strokeLinecap="round" strokeLinejoin="round">
        <path d={bague(17.4, 0.5)} strokeWidth={1.5} />
        <path d={bague(12.8, 0.6)} strokeWidth={0.9} />
        <path d="M11 20h16M13 15.6h12M13 24.4h12" strokeWidth={1.2} strokeDasharray="2.6 2.2" />
        <path d="M40 11q5-4 10 0t10 0t10 0M40 19q5-4 10 0t10 0t10 0M40 27q5-4 10 0t10 0t10 0" strokeWidth={1.4} />
      </g>
    </svg>
  );
}
