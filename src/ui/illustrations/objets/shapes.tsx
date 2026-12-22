/**
 * Petits objets partagés des illustrations (étincelle, étoile, roue dentée, loupe, crayon, chiffres tracés, vague).
 * Chaque objet se dessine autour de (0, 0) et se place avec `x`, `y`, `s` (échelle) et `rot` (degrés).
 *
 * Redessinés en RÔLES du kit (bible v1) : trois valeurs (lumière en haut à gauche, base, ombre), un contour fin de la teinte
 * d'ombre (R7), des mélanges opaques plutôt que de l'alpha. Les noms, les props et les valeurs par défaut de forme sont ceux
 * d'avant. `Bulb`, que personne ne posait, a été retirée ; la palette des objets (alias fins du kit) a été retirée au rangement d'intégration
 * (2026-10-21) : ces formes parlent directement au kit.
 */

import { useId, type ReactNode } from 'react';
import { darken, etincelle, f, lighten, mix, R, tonsDe, tracesChiffres } from '@/ui/illustrations/atelier';

export interface Placement {
  x?: number;
  y?: number;
  /** Échelle. */
  s?: number;
  /** Rotation en degrés (sens horaire). */
  rot?: number;
}

export const place = ({ x = 0, y = 0, s = 1, rot = 0 }: Placement): string =>
  `translate(${f(x)} ${f(y)})${rot ? ` rotate(${rot})` : ''}${s !== 1 ? ` scale(${s})` : ''}`;

/** Identifiant sûr pour un `clipPath` ou un motif (pas de deux-points : valable dans `url(#…)`). */
export function useSafeId(prefix = 'il'): string {
  return `${prefix}-${useId().replace(/[^a-zA-Z0-9_]/g, '')}`;
}

/** Étincelle à quatre branches, sans contour : un seul tracé. */
export function Sparkle({ x = 0, y = 0, s = 1, fill = R.lumiere, opacity }: Placement & { fill?: string; opacity?: number }) {
  return <path transform={place({ x, y, s })} d={etincelle(0, 0, 8)} fill={fill} opacity={opacity} />;
}

/** Étoile à cinq branches arrondies : la facette de lumière à gauche, le contour de la teinte d'ombre. */
export function Star({ x = 0, y = 0, s = 1, rot = 0, fill = R.lumiere }: Placement & { fill?: string }) {
  return (
    <g transform={place({ x, y, s, rot })}>
      <path
        d="M0 -9 L2.6 -3 L9 -2.6 L4 1.6 L5.6 8 L0 4.6 L-5.6 8 L-4 1.6 L-9 -2.6 L-2.6 -3 Z"
        fill={fill}
        stroke={darken(fill, 28)}
        strokeWidth={1.2}
        strokeLinejoin="round"
      />
      <path d="M0 -8 L-2.4 -2.8 L-8 -2.4 L-3.4 1.2Z" fill={lighten(fill, 36)} />
    </g>
  );
}

/** Tracé d'une roue dentée (dents en trapèze). */
export function gearPath(cx: number, cy: number, rOut: number, rIn: number, teeth: number): string {
  const step = (Math.PI * 2) / teeth;
  const pt = (r: number, a: number) => `${f(cx + r * Math.cos(a))} ${f(cy + r * Math.sin(a))}`;
  let d = '';
  for (let k = 0; k < teeth; k += 1) {
    const a = k * step - Math.PI / 2;
    d += `${k === 0 ? 'M' : 'L'} ${pt(rIn, a - 0.32 * step)} L ${pt(rOut, a - 0.18 * step)} L ${pt(rOut, a + 0.18 * step)} L ${pt(rIn, a + 0.32 * step)} `;
  }
  return `${d}Z`;
}

/** Roue dentée : corps contourné, anneau clair, moyeu creux. */
export function Gear({ x = 0, y = 0, r = 12, teeth = 8, color = R.metal }: { x?: number; y?: number; r?: number; teeth?: number; color?: string }) {
  const t = tonsDe(color);
  return (
    <g>
      <path d={gearPath(x, y, r, r * 0.74, teeth)} fill={t.base} stroke={t.ombre} strokeWidth={1.2} strokeLinejoin="round" />
      <circle cx={x} cy={y} r={r * 0.6} fill={t.clair} />
      <circle cx={x} cy={y} r={r * 0.3} fill={t.creux} />
    </g>
  );
}

/** Loupe : monture, verre, reflet, manche vers le bas à droite. */
export function Magnifier({ x = 0, y = 0, s = 1, rot = 0, ring = R.metal, glass, children }: Placement & { ring?: string; glass?: string; children?: ReactNode }) {
  const t = tonsDe(ring);
  return (
    <g transform={place({ x, y, s, rot: rot - 45 })}>
      <rect x={-3.4} y={14} width={6.8} height={22} rx={3.4} fill={t.ombre} />
      <rect x={-3.4} y={14} width={2.6} height={22} rx={1.3} fill={t.base} />
      <circle r={16} fill={t.ombre} />
      <circle cx={-0.8} cy={-0.8} r={15.2} fill={t.base} />
      <circle r={11.4} fill={glass ?? mix(R.feuille, 62, R.ecume)} />
      {children ? <g transform={`rotate(${45 - rot})`}>{children}</g> : null}
      <path d="M-8 -2 A8.6 8.6 0 0 1 -1.6 -8.2" fill="none" stroke={R.feuille} strokeWidth={2.2} strokeLinecap="round" />
    </g>
  );
}

/** Crayon couché, pointe vers la droite : le bois, la mine, la virole de métal, la gomme ; le corps prend la couleur voulue (l'accent par défaut). */
export function Pencil({ x = 0, y = 0, s = 1, rot = 0, body = R.acc }: Placement & { body?: string }) {
  const t = tonsDe(body);
  return (
    <g transform={place({ x, y, s, rot })}>
      <rect x={-37} y={-4} width={8} height={8} rx={2.6} fill={R.gomme} />
      <rect x={-30} y={-4} width={5} height={8} fill={R.metalClair} />
      <path d="M-28 -4V4M-26 -4V4" stroke={R.metal} strokeWidth={0.9} />
      <rect x={-25} y={-4} width={40} height={8} fill={t.base} />
      <rect x={-25} y={-4} width={40} height={2.6} fill={t.clair} />
      <rect x={-25} y={1.6} width={40} height={2.4} fill={t.ombre} />
      <path d="M15 -4 L27 0 L15 4 Z" fill={R.bois} />
      <path d="M15 -4 L27 0 L15 0 Z" fill={lighten(R.bois, 40)} />
      <path d="M23 -1.5 L27 0 L23 1.5 Z" fill={R.stylo} />
    </g>
  );
}

/** Vague : une bande ondulée de période `period`, qui remplit le bas jusqu'à `bottom`. */
export function wavePath(width: number, y: number, amplitude: number, period: number, bottom: number, x0 = 0): string {
  const half = period / 2;
  let d = `M${f(x0)} ${f(y)}`;
  const count = Math.ceil(width / half);
  for (let i = 0; i < count; i += 1) d += i === 0 ? ` q${f(half / 2)} ${f(-amplitude)} ${f(half)} 0` : ` t${f(half)} 0`;
  return `${d} V${f(bottom)} H${f(x0)} Z`;
}

/* -------------------------------------------------------------------------- */
/* Chiffres tracés (pour les objets qui en portent : règle, tableau, mètre)    */
/* -------------------------------------------------------------------------- */

/** Une suite de chiffres tracés (UN seul `<path>`), alignée à gauche à partir de (x, y) (haut du chiffre). */
export function Digits({
  text,
  x = 0,
  y = 0,
  s = 1,
  color = R.encre,
  width = 1.5,
}: {
  text: string;
  x?: number;
  y?: number;
  s?: number;
  color?: string;
  width?: number;
}): ReactNode {
  return (
    <path
      data-chiffres="trace"
      d={tracesChiffres(text)}
      transform={place({ x, y, s })}
      fill="none"
      stroke={color}
      strokeWidth={width}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
}
