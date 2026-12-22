/**
 * Les objets posés : l'ombre au sol, un volume en trois valeurs, une boîte, un engrenage, une loupe, une bulle, un crayon, une maisonnette.
 * Tout est en rôles, en aplats opaques, avec un contour fin de la teinte d'ombre (R7). Promus dans le kit depuis `hors-piste/atelier-local.tsx`,
 * `objets/atelier-local.tsx` et `perdu/ScenePerdue.tsx` (rangement d'intégration, 2026-10-21).
 */

import type { ReactNode } from 'react';
import { f, hasard, tache } from './geometrie';
import { PAPIER, PAPIER_OMBRE } from './papier';
import { clairDe, contour, darken, mix, ombreDe, R, tonsDe, traitDe } from './palette';

const ROND = { strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

/** L'ombre portée d'un objet posé sur une surface : une ellipse opaque, la même que celle de l'étalon d'outil. */
export function Sol({ cx, cy, rx, ry = 7 }: { cx: number; cy: number; rx: number; ry?: number }) {
  return <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill={R.solOmbre} />;
}

/**
 * Un volume en trois valeurs : la base contournée d'un trait fin, un bloc de lumière à gauche, un bloc d'ombre à droite.
 * `clair` et `ombre` sont des chemins DANS la forme (à la main) : ils ne sont pas contournés.
 */
export function Forme({ d, couleur, clair, ombre, sw = 0.9 }: { d: string; couleur: string; clair?: string; ombre?: string; sw?: number }) {
  return (
    <>
      <path d={d} fill={couleur} stroke={traitDe(couleur)} strokeWidth={sw} {...ROND} />
      {clair ? <path d={clair} fill={clairDe(couleur)} /> : null}
      {ombre ? <path d={ombre} fill={ombreDe(couleur)} /> : null}
    </>
  );
}

/** Un rectangle arrondi en trois valeurs (une boîte, une règle, une marche) : base, bande claire en haut, bande sombre en bas. */
export function Boite({ x, y, w, h, r = 2, couleur, sw = 0.9 }: { x: number; y: number; w: number; h: number; r?: number; couleur: string; sw?: number }) {
  const t = Math.min(h * 0.28, 3.4);
  return (
    <>
      <rect x={x} y={y} width={w} height={h} rx={r} fill={couleur} stroke={traitDe(couleur)} strokeWidth={sw} />
      <rect x={x + 0.9} y={y + 0.9} width={w - 1.8} height={t} rx={Math.max(0, r - 1)} fill={clairDe(couleur)} />
      <rect x={x + 0.9} y={y + h - t - 0.9} width={w - 1.8} height={t} rx={Math.max(0, r - 1)} fill={ombreDe(couleur)} />
    </>
  );
}

/** Une ombre posée au sol, à droite de l'objet (la lumière vient de la gauche) : une seule ellipse opaque. */
export function Ombre({ cx, cy, rx, ry = 3.4, sur }: { cx: number; cy: number; rx: number; ry?: number; sur: string }) {
  return <ellipse cx={cx + rx * 0.08} cy={cy} rx={rx} ry={ry} fill={darken(sur, 24)} />;
}

/** Le contour d'une roue dentée : `dents` dents trapézoïdales entre `ri` (creux) et `re` (sommet). */
export function cheminEngrenage(cx: number, cy: number, re: number, ri: number, dents: number, rot = 0): string {
  const pas = (Math.PI * 2) / dents;
  const pts: string[] = [];
  for (let i = 0; i < dents; i += 1) {
    const a = rot + i * pas;
    const marques = [
      [a - pas * 0.5, ri],
      [a - pas * 0.2, ri],
      [a - pas * 0.13, re],
      [a + pas * 0.13, re],
      [a + pas * 0.2, ri],
    ] as const;
    for (const [ang, ray] of marques) pts.push(`${f(cx + Math.cos(ang) * ray)} ${f(cy + Math.sin(ang) * ray)}`);
  }
  return `M${pts.join('L')}Z`;
}

/**
 * Un engrenage en trois valeurs : dents de la couleur de base (contournées), un arc de lumière en haut à gauche, un disque plus
 * sombre à droite et en bas, le moyeu, le trou. (outils, jeux du Dojo).
 */
export function Engrenage({ cx, cy, r, dents = 8, couleur, rot = 0 }: { cx: number; cy: number; r: number; dents?: number; couleur: string; rot?: number }) {
  const t = tonsDe(couleur);
  const ri = r * 0.8;
  return (
    <g>
      <path d={cheminEngrenage(cx, cy, r, ri, dents, rot)} fill={t.base} stroke={traitDe(couleur)} strokeWidth={0.9} {...ROND} />
      <path d={`M${f(cx - r * 0.78)} ${f(cy + r * 0.12)}A${f(r * 0.8)} ${f(r * 0.8)} 0 0 1 ${f(cx + r * 0.1)} ${f(cy - r * 0.8)}`} fill="none" stroke={t.clair} strokeWidth={Math.max(1, r * 0.13)} strokeLinecap="round" />
      <circle cx={f(cx + r * 0.05)} cy={f(cy + r * 0.06)} r={f(r * 0.5)} fill={t.ombre} />
      <circle cx={f(cx - r * 0.02)} cy={f(cy - r * 0.02)} r={f(r * 0.44)} fill={t.base} />
      <circle cx={cx} cy={cy} r={f(r * 0.17)} fill={t.creux} />
    </g>
  );
}

/**
 * Une loupe : un anneau à la matière, un verre clair, un manche. Les enfants de `<Loupe>` se posent DANS le verre (ce qu'on voit
 * en grand). Dessinée autour de (cx, cy) ; le manche descend vers la droite.
 */
export function Loupe({ cx, cy, r, couleur, children }: { cx: number; cy: number; r: number; couleur: string; children?: ReactNode }) {
  const t = tonsDe(couleur);
  const dx = Math.cos(Math.PI / 4);
  const x1 = cx + dx * (r + 0.5);
  const y1 = cy + dx * (r + 0.5);
  const x2 = cx + dx * (r + r * 0.95);
  const y2 = cy + dx * (r + r * 0.95);
  return (
    <g>
      <path d={`M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}`} stroke={traitDe(R.metal)} strokeWidth={r * 0.46 + 1.6} strokeLinecap="round" fill="none" />
      <path d={`M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}`} stroke={R.metal} strokeWidth={r * 0.46} strokeLinecap="round" fill="none" />
      <path d={`M${f(x1 - 0.7)} ${f(y1 - 0.2)}L${f(x2 - 0.9)} ${f(y2 - 0.4)}`} stroke={R.metalClair} strokeWidth={Math.max(1, r * 0.1)} strokeLinecap="round" fill="none" />
      <circle cx={cx} cy={cy} r={r} fill={t.ombre} stroke={traitDe(couleur)} strokeWidth={0.9} />
      <circle cx={f(cx - r * 0.05)} cy={f(cy - r * 0.05)} r={f(r * 0.92)} fill={t.base} />
      <circle cx={cx} cy={cy} r={f(r * 0.74)} fill={mix(R.feuille, 70, R.ecume)} stroke={traitDe(couleur)} strokeWidth={0.7} />
      {children}
      <path d={`M${f(cx - r * 0.5)} ${f(cy - r * 0.18)}A${f(r * 0.56)} ${f(r * 0.56)} 0 0 1 ${f(cx - r * 0.1)} ${f(cy - r * 0.54)}`} fill="none" stroke={R.feuille} strokeWidth={Math.max(1, r * 0.1)} strokeLinecap="round" />
    </g>
  );
}

/**
 * Une bulle de papier (le tracé de la bulle et de sa queue, `(x, y)` en haut à gauche) : ombre portée à droite, bord contourné.
 * La queue pointe vers le bas à gauche.
 */
export function cheminBulle(x: number, y: number, w: number, h: number, queue = 12): string {
  const r = Math.min(9, h * 0.3);
  return `M${f(x + r)} ${f(y)}H${f(x + w - r)}Q${f(x + w)} ${f(y)} ${f(x + w)} ${f(y + r)}V${f(y + h - r)}Q${f(x + w)} ${f(y + h)} ${f(x + w - r)} ${f(y + h)}H${f(x + r + queue + 8)}L${f(x + r + 2)} ${f(y + h + queue)}L${f(x + r + 4)} ${f(y + h)}H${f(x + r)}Q${f(x)} ${f(y + h)} ${f(x)} ${f(y + h - r)}V${f(y + r)}Q${f(x)} ${f(y)} ${f(x + r)} ${f(y)}Z`;
}

export function Bulle({ x, y, w, h, queue = 12, couleur = PAPIER }: { x: number; y: number; w: number; h: number; queue?: number; couleur?: string }) {
  const d = cheminBulle(x, y, w, h, queue);
  return (
    <g>
      <path d={d} fill={ombreDe(PAPIER_OMBRE)} transform="translate(1.6 1.8)" />
      <path d={d} fill={couleur} stroke={traitDe(PAPIER_OMBRE)} strokeWidth={0.9} {...ROND} />
      <path d={`M${f(x + w - 7)} ${f(y + 1.4)}Q${f(x + w - 1.4)} ${f(y + 1.8)} ${f(x + w - 1)} ${f(y + 8)}V${f(y + h - 8)}Q${f(x + w - 1.4)} ${f(y + h - 1.6)} ${f(x + w - 8)} ${f(y + h - 1.2)}Q${f(x + w - 5)} ${f(y + h - 4)} ${f(x + w - 5)} ${f(y + h / 2)}Q${f(x + w - 5)} ${f(y + 5)} ${f(x + w - 7)} ${f(y + 1.4)}Z`} fill={R.feuilleOmbre} />
    </g>
  );
}

/**
 * Un crayon posé : la pointe en (x, y), le corps vers la droite (tourné de `rot`), à l'ACCENT de l'enfant (le crayon est à lui),
 * un bout de métal et une gomme. Trois valeurs sur le corps.
 */
export function Crayon({ x, y, rot = 0, longueur = 40 }: { x: number; y: number; rot?: number; longueur?: number }) {
  const L = longueur;
  return (
    <g transform={`translate(${f(x)} ${f(y)}) rotate(${rot})`}>
      <path d={`M0 0L8 -3.4H${L}V3.4H8Z`} fill={R.bois} stroke={traitDe(R.bois)} strokeWidth={0.8} strokeLinejoin="round" />
      <path d="M0 0L4 -1.8V1.8Z" fill={R.stylo} />
      <path d={`M8 -3.4H${L}V-1.2H8Z`} fill={R.accClair} />
      <path d={`M8 -1.2H${L}V1.2H8Z`} fill={R.acc} />
      <path d={`M8 1.2H${L}V3.4H8Z`} fill={R.accOmbre} />
      <path d={`M${L} -3.4H${L + 4}V3.4H${L}Z`} fill={R.metalClair} stroke={traitDe(R.metal)} strokeWidth={0.6} />
      <path d={`M${L + 4} -3H${L + 7.4}Q${L + 9.6} -3 ${L + 9.6} 0Q${L + 9.6} 3 ${L + 7.4} 3H${L + 4}Z`} fill={R.gomme} stroke={traitDe(R.gomme)} strokeWidth={0.6} />
    </g>
  );
}

/** Une maisonnette : murs en trois valeurs, toit à deux pans, cheminée qui fume, fenêtre allumée, porte. `(x, y)` = pied à gauche. */
export function Maisonnette({ x, y }: { x: number; y: number }) {
  const w = 62;
  const h = 40;
  return (
    <g>
      <ellipse cx={x + w / 2 + 6} cy={y + 2} rx={44} ry={5} fill={R.solOmbre} />
      <rect x={x} y={y - h} width={w} height={h} fill={R.mur} stroke={contour(R.mur, 30)} strokeWidth={1.4} />
      <rect x={x + w * 0.64} y={y - h} width={w * 0.36} height={h} fill={mix(R.murOmbre, 60, R.mur)} />
      <path d={`M${x - 8} ${y - h + 1}L${x + w / 2} ${y - h - 32}L${x + w + 8} ${y - h + 1}Z`} fill={R.rouge} stroke={darken(R.rouge, 40)} strokeWidth={1.6} strokeLinejoin="round" />
      <path d={`M${x - 8} ${y - h + 1}L${x + w / 2} ${y - h - 32}V${y - h + 1}Z`} fill={R.rougeClair} />
      <path d={`M${x + w / 2} ${y - h - 32}L${x + w + 8} ${y - h + 1}H${x + w / 2}Z`} fill={mix(R.rougeOmbre, 55, R.rouge)} />
      <path d={`M${x - 8} ${y - h + 1}H${x + w + 8}`} stroke={R.rougeOmbre} strokeWidth={2.4} strokeLinecap="round" />
      {/* la cheminée et sa fumée (des taches opaques, claires) */}
      <rect x={x + w * 0.66} y={y - h - 26} width={9} height={20} fill={R.rougeOmbre} stroke={darken(R.rouge, 50)} strokeWidth={1.2} />
      <rect x={x + w * 0.66 - 1.4} y={y - h - 28} width={11.8} height={3.4} fill={R.rouge} />
      <path d={tache(x + w * 0.66 + 6, y - h - 38, 5.4, 4, hasard(3), 0.1, 7) + tache(x + w * 0.66 + 12, y - h - 49, 6.8, 5, hasard(4), 0.1, 7) + tache(x + w * 0.66 + 21, y - h - 59, 8, 5.6, hasard(5), 0.1, 7)} fill={R.nuage} />
      {/* la fenêtre allumée : le seul point chaud de la scène */}
      <rect x={x + 8} y={y - h + 13} width={20} height={16} rx={1.4} fill={R.lueur} stroke={contour(R.bois, 40)} strokeWidth={2.2} />
      <path d={`M${x + 18} ${y - h + 13}V${y - h + 29}M${x + 8} ${y - h + 21}H${x + 28}`} stroke={R.bois} strokeWidth={1.8} />
      <rect x={x + 5.6} y={y - h + 29} width={24.8} height={3} rx={1} fill={R.bois} />
      {/* la porte et son seuil */}
      <path d={`M${x + 42} ${y}V${y - 18}Q${x + 42} ${y - 27} ${x + 49} ${y - 27}Q${x + 56} ${y - 27} ${x + 56} ${y - 18}V${y}Z`} fill={mix(R.bois, 55, R.rocheOmbre)} stroke={contour(R.bois, 55)} strokeWidth={1.4} />
      <circle cx={x + 53} cy={y - 12} r={1.2} fill={R.metalClair} />
      <rect x={x + 38} y={y - 1.4} width={22} height={3.4} rx={1.2} fill={R.roche} />
    </g>
  );
}
