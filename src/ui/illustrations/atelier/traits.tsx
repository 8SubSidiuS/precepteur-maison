/**
 * Les traits de l'enfant : le liseré (l'accent toujours cerné d'un trait clair, pour qu'il se lise sur la mer), la route faite,
 * les points à venir, l'anneau de l'étape en cours, et le cadre peint (la peinture s'arrête avant le bord du papier).
 */

import type { ReactNode } from 'react';
import { useIdLocal } from './Decor';
import { f, hasard, pointsCourbe, polyligne, rugueux, type Pt } from './geometrie';
import { R } from './palette';

const ROND = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

/**
 * Le liseré : un tracé de l'accent (`couleur`) cerné d'un contour clair. Règle de la bible (§ 2.6) : l'accent n'est JAMAIS posé
 * nu sur la mer ; sur un fond de la même famille (lagon sur la mer de la Traversée) il disparaîtrait. Un seul `<g>`, trois traits.
 */
export function Lisere({ d, large = 7.2, contour = 2.2, couleur = R.acc, clair = R.accClair }: { d: string; large?: number; contour?: number; couleur?: string; clair?: string }) {
  return (
    <g>
      <path d={d} {...ROND} stroke={R.lisere} strokeWidth={large + contour * 2} />
      <path d={d} {...ROND} stroke={couleur} strokeWidth={large} />
      <path d={d} {...ROND} stroke={clair} strokeWidth={Math.max(1.2, large * 0.25)} transform="translate(0 -1.4)" />
    </g>
  );
}

/** La route FAITE : le liseré de l'accent suivant une suite de points (déjà lissés par `pointsCourbe`). */
export function RouteFaite({ pts, large = 7.2 }: { pts: readonly Pt[]; large?: number }) {
  return <Lisere d={polyligne(pts)} large={large} />;
}

/**
 * La route À FAIRE : des points d'écume, plus fins au loin, plus gros près de nous. Trois tracés (loin, milieu, près).
 * `hz` et `bas` bornent la profondeur.
 */
export function RouteAVenir({ pts, hz, bas }: { pts: readonly Pt[]; hz: number; bas: number }) {
  const bacs: string[][] = [[], [], []];
  let acc = 0;
  let prev = pts[0];
  for (const q of pts) {
    acc += Math.hypot(q[0] - prev[0], q[1] - prev[1]);
    prev = q;
    const prof = (q[1] - hz) / (bas - hz);
    if (acc >= 7 + prof * 8) {
      acc = 0;
      bacs[prof < 0.4 ? 0 : prof < 0.72 ? 1 : 2].push(`M${f(q[0])} ${f(q[1])}h.01`);
    }
  }
  const largeurs = [2.6, 3.6, 5];
  return (
    <g>
      {bacs.map((b, i) => (b.length ? <path key={i} d={b.join('')} {...ROND} stroke={R.ecume} strokeWidth={largeurs[i]} /> : null))}
    </g>
  );
}

/** L'anneau de l'étape en cours : deux ellipses sur l'eau, cernées de clair, à l'accent. Autour de (0, 0). */
export function Anneau({ rx = 60, ry = 10 }: { rx?: number; ry?: number }) {
  return (
    <g>
      <ellipse cx={0} cy={0} rx={rx} ry={ry} fill="none" stroke={R.lisere} strokeWidth={3.6} />
      <ellipse cx={0} cy={0} rx={rx} ry={ry} fill="none" stroke={R.acc} strokeWidth={1.8} />
      <ellipse cx={0} cy={0} rx={rx + 5} ry={ry + 1.8} opacity={0.38} fill="none" stroke={R.lisere} strokeWidth={0.9} />
    </g>
  );
}

/** Une courbe de route lissée, échantillonnée : les points de `pointsCourbe`, prêts pour `RouteFaite` et `RouteAVenir`. */
export const courbeDeRoute = (jalons: readonly Pt[], pas = 14): Pt[] => pointsCourbe(jalons, pas);

/**
 * Le cadre peint : le papier de la page, et la peinture dans un rectangle aux bords irréguliers (tracés dans les points).
 * La peinture s'arrête avant le bord, comme une carte. À poser en premier ; les éléments qui bougent (le pion) se posent
 * APRÈS, hors du groupe découpé (règle A-2 du budget).
 */
export function CadrePeint({ w, h, marge = 6, amp = 2.1, graine = 21, children }: { w: number; h: number; marge?: number; amp?: number; graine?: number; children: ReactNode }) {
  const { id, url } = useIdLocal('cadre');
  const r = hasard(graine);
  const m = marge;
  const d = rugueux([[m, m], [w / 2, m], [w - m, m], [w - m, h / 2], [w - m, h - m], [w / 2, h - m], [m, h - m], [m, h / 2]], amp, r, { sub: 6 });
  return (
    <>
      <rect x={0} y={0} width={w} height={h} fill={R.papier} />
      <clipPath id={id}>
        <path d={d} />
      </clipPath>
      <g clipPath={url}>{children}</g>
    </>
  );
}
