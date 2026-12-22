/**
 * Dessins du carnet, en REGISTRE C « Carnet » (bible R16, modèle : `atelier/etalon/TamponCarnet.tsx`) : un motif central par catégorie (et,
 * pour les missions, par univers) et une petite marque d'univers posée de chaque côté de la bordure.
 *
 * Un motif est une liste de PIÈCES, dans l'ordre où elles se peignent :
 * - un lavis de la couleur du tampon (ou de rouge, de jaune, de mer), posé DÉCALÉ du trait de (−1,1 ; 0,9) et mélangé opaque au papier ;
 * - du papier réservé (la forme se détache du lavis qu'elle recouvre) ;
 * - le trait d'encre à la plume, en quatre graisses, dont la plus courante est doublée d'un écho plus fin (le trait de la main).
 * Tout est opaque, aucun filtre : l'irrégularité vient de la forme, le lavis du décalage. Les pièces d'un même trait se fondent dans UN seul
 * élément (budget de rendu : un tampon pèse ≈ 40 éléments, jamais plus de 60).
 *
 * Tout est tracé autour de (0, 0), dans un carré d'environ 54 unités (la marque d'univers : 18) ; la couleur du lavis vient du tampon (`couleur`),
 * jamais d'ici ; l'encre est le rôle `R.encre` (foncé le jour, clair la nuit).
 */

import { disque, ECHO, f, Fin, hasard, LAVIS, lisse, mix, pointsEllipse, polygone, R, tremble, type Pt } from '@/ui/illustrations/atelier';
import type { ResolvedUnivers } from '@/ui/univers';
import type { StampCategory } from './stamps';

/** Étoile à `n` branches, une pointe vers le haut. */
export function starPath(cx: number, cy: number, outer: number, inner: number, n = 5): string {
  const points: string[] = [];
  for (let i = 0; i < n * 2; i += 1) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = (Math.PI * i) / n - Math.PI / 2;
    points.push(`${(cx + radius * Math.cos(angle)).toFixed(2)} ${(cy + radius * Math.sin(angle)).toFixed(2)}`);
  }
  return `M${points.join(' L')} Z`;
}

/** Les lavis d'un tampon : `c` la couleur du tampon, `f` la même, plus forte, `j` jaune, `r` rouge doux, `b` bleu pâle (l'eau). */
type Lavis = 'c' | 'f' | 'j' | 'r' | 'b';

/** Graisses d'encre : 1 le trait (doublé d'un écho), 2 le trait fin, 3 des points, 4 un manche épais. */
type Graisse = 1 | 2 | 3 | 4;

export interface Piece {
  d: string;
  lavis?: Lavis;
  /** Papier réservé : la forme garde la couleur du papier, par-dessus ce qui a été peint avant elle. */
  papier?: true;
  encre?: Graisse;
  /** Un aplat d'encre (un point, une case de damier). */
  plein?: true;
}

const LARGEUR: Record<Graisse, number> = { 1: 1.7, 2: 1.15, 3: 2.4, 4: 4.6 };

/** Les couleurs de lavis d'un tampon (mélangées OPAQUES au papier : « des valeurs, pas de l'alpha »). */
export function lavisDe(couleur: string): Record<Lavis, string> {
  return {
    c: mix(couleur, 34, R.papier),
    f: mix(couleur, 54, R.papier),
    j: mix(R.lumiere, 72, R.papier),
    r: mix(R.rouge, 58, R.papier),
    b: mix(R.quadrillage, 74, R.papier),
  };
}

/** Une pierre : une ellipse que la main n'a pas tout à fait fermée en rond (déterministe : la graine est celle de la pierre). */
const pierre = (cx: number, cy: number, rx: number, ry: number, graine: number): string => lisse(tremble(pointsEllipse(cx, cy, rx, ry, 7), 0.55, hasard(graine), { sub: 1 }), true);
const rr = (x: number, y: number, w: number, h: number, r: number): string =>
  `M${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h - r}Q${x + w} ${y + h} ${x + w - r} ${y + h}H${x + r}Q${x} ${y + h} ${x} ${y + h - r}V${y + r}Q${x} ${y} ${x + r} ${y}Z`;

/** Un motif : ses lavis et son papier réservé dans l'ordre, puis l'encre (par graisse), et l'écho du trait. */
export function Motif({ pieces, couleur, fantome = false, echo = true }: { pieces: readonly Piece[]; couleur: string; fantome?: boolean; echo?: boolean }) {
  const encre = fantome ? mix(R.encre, 56, R.papier) : R.encre;
  const lavis = lavisDe(couleur);
  const trace = (g: Graisse): string => pieces.filter((p) => p.encre === g).map((p) => p.d).join('');
  const aplats = pieces.filter((p) => p.plein).map((p) => p.d).join('');
  const largeur = (g: Graisse): number => (fantome ? { 1: 2.6, 2: 2, 3: 3, 4: 4.6 }[g] : LARGEUR[g]);
  return (
    <g data-motif={fantome ? 'fantome' : 'encre'}>
      {fantome
        ? null
        : pieces
            .filter((p) => p.lavis || p.papier)
            .map((p, i) => <path key={i} d={p.d} fill={p.papier ? R.papier : lavis[p.lavis as Lavis]} transform={p.lavis ? LAVIS : undefined} />)}
      {aplats ? <path d={aplats} fill={encre} /> : null}
      {trace(1) ? <path d={trace(1)} fill="none" stroke={encre} strokeWidth={largeur(1)} strokeLinecap="round" strokeLinejoin="round" /> : null}
      {trace(2) ? <path d={trace(2)} fill="none" stroke={encre} strokeWidth={largeur(2)} strokeLinecap="round" strokeLinejoin="round" /> : null}
      {trace(3) ? <path d={trace(3)} fill="none" stroke={encre} strokeWidth={largeur(3)} strokeLinecap="round" strokeDasharray="0.1 5.4" /> : null}
      {trace(4) ? <path d={trace(4)} fill="none" stroke={encre} strokeWidth={largeur(4)} strokeLinecap="round" /> : null}
      {echo && !fantome && trace(1) ? (
        <Fin>
          <path d={trace(1)} fill="none" stroke={encre} strokeWidth={0.7} strokeLinecap="round" strokeLinejoin="round" transform={ECHO} />
        </Fin>
      ) : null}
    </g>
  );
}

/** La mission change de dessin avec l'univers : c'est le tampon que l'enfant verra le plus. */
function mission(univers: ResolvedUnivers): Piece[] {
  switch (univers) {
    case 'traversee':
      // Un phare qui éclaire, sur la mer.
      return [
        { d: 'M-24 24Q-12 20 0 24T24 24V28H-24Z', lavis: 'b' },
        { d: 'M-9 22L-6 -4H6L9 22Z', papier: true, encre: 1 },
        { d: 'M-7.7 12.4L-7 5.4H7L7.7 12.4Z', lavis: 'r' },
        { d: 'M-6 -4V-12H6V-4', lavis: 'j', encre: 1 },
        { d: 'M-8.6 -12L0 -21L8.6 -12Z', lavis: 'r', encre: 1 },
        { d: 'M-7.9 12.4H7.9M-7 5.4H7', encre: 2 },
        { d: 'M-11 -8L-24 -12M11 -8L24 -12M-11 -4L-23 -3M11 -4L23 -3', encre: 2 },
        { d: 'M-22 25q4.5-4 9 0t9 0t9 0t9 0', encre: 1 },
      ];
    case 'falaise':
      // Un pan de falaise : la paroi, les prises, la voie qui monte et un fanion au sommet.
      return [
        { d: 'M-19 25L-21 -3L-13 -11L-6 -9L1 -19L9 -14L20 -17L19 25Z', lavis: 'c', encre: 1 },
        { d: 'M-8 16L6 7L-5 -3L7 -12', encre: 3 },
        { d: disque(-8, 16, 4.4) + disque(6.5, 7, 3.8) + disque(-5, -3, 3.4), plein: true },
        { d: 'M9 -14V-25', encre: 1 },
        { d: 'M9 -25L19 -22L9 -19Z', lavis: 'r', encre: 1 },
        { d: 'M-14 8l.1 0M13 18l.1 0M-13 20l.1 0', encre: 3 },
      ];
    case 'orbite':
      // Une fusée.
      return [
        { d: 'M-8 4L-17 17L-8 13ZM8 4L17 17L8 13Z', lavis: 'r', encre: 1 },
        { d: 'M-4 15Q0 30 4 15Z', lavis: 'j', encre: 1 },
        { d: 'M0 -25C11 -14 12 4 8 13H-8C-12 4 -11 -14 0 -25Z', papier: true, encre: 1 },
        { d: disque(0, -8, 4.6), lavis: 'b', encre: 1 },
        { d: disque(-22, -12, 1.3) + disque(21, -3, 1.3) + disque(-19, 9, 1), plein: true },
      ];
    case 'circuit': {
      // Le drapeau à damier.
      let cases = '';
      for (let i = 0; i < 12; i += 1) {
        const col = i % 4;
        const row = Math.floor(i / 4);
        if ((col + row) % 2 === 0) cases += `M${-15 + col * 8} ${-22 + row * 8}h8v8h-8Z`;
      }
      return [
        { d: 'M-15 -22H17V2H-15Z', papier: true },
        { d: cases, plein: true },
        { d: 'M-15 -24V25', encre: 1 },
        { d: 'M-15 -22H17V2H-15Z', encre: 1 },
        { d: 'M-22 25H-8', encre: 1 },
      ];
    }
    default:
      // L'arrivée au sommet : un fanion planté.
      return [
        { d: 'M-24 20L-8 -2L2 10L10 0L24 20Z', lavis: 'c', encre: 1 },
        { d: 'M-8 -2V-22', encre: 1 },
        { d: 'M-8 -22L8 -17L-8 -11Z', lavis: 'r', encre: 1 },
        { d: 'M-13 14l5-6l4 5', encre: 2 },
      ];
  }
}

/* -------------------------------------------------------------------------- */
/* Le Permis PC : un objet par niveau (pointeur, clavier, éclair, règle et équerre, classeur)                  */
/* -------------------------------------------------------------------------- */

/** Tourne un point de `deg` degrés autour de l'origine. */
const tourne = ([x, y]: Pt, deg: number): Pt => {
  const a = (deg * Math.PI) / 180;
  return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
};

/** Les pièces du glyphe d'un niveau du Permis PC (1 à 5), les mêmes cinq objets que les emblèmes peints du Dojo (pointeur, clavier, éclair, règle et équerre, classeur), en registre C. */
export function piecesPermis(niveau: number): Piece[] {
  switch (niveau) {
    case 1: {
      // « Gestes sûrs » : le pointeur de souris qui vise un rond, trois traits de clic
      const fleche = (dx: number, dy: number) =>
        polygone(([[0, 0], [0, 23], [5.8, 17.6], [9.6, 26.6], [14.2, 24.6], [10.4, 15.8], [18.4, 15.8]] as Pt[]).map(([x, y]): Pt => [x * 1.12 + dx, y * 1.12 + dy]));
      return [
        { d: disque(9, 7, 18.4), lavis: 'c', encre: 1 },
        { d: disque(9, 7, 10.4), papier: true, encre: 2 },
        { d: disque(9, 7, 2.8), plein: true },
        { d: fleche(-9, -12), papier: true, encre: 1 },
        { d: 'M-15 -17L-20 -20M-7 -24L-9 -29M-21 -8L-27 -9', encre: 2 },
      ];
    }
    case 2: {
      // « Clavier sans regarder » : deux rangées de touches, F et J au repère en relief
      const touches = (x0: number, y: number, n: number, saute: readonly number[] = []) =>
        Array.from({ length: n }, (_, i) => (saute.includes(i) ? '' : rr(x0 + i * 9.2, y, 7, 7, 1.8))).join('');
      return [
        { d: rr(-26, -10, 52, 34, 6), lavis: 'c', encre: 1 },
        { d: touches(-21.9, -5, 5), papier: true, encre: 2 },
        { d: touches(-19.3, 4, 5, [1, 3]), papier: true, encre: 2 },
        { d: rr(-10.1, 4, 7, 7, 1.8) + rr(8.3, 4, 7, 7, 1.8), lavis: 'j', encre: 2 },
        { d: 'M-8.2 8.4h.1M10.2 8.4h.1', encre: 3 },
        { d: rr(-13, 14, 26, 6.4, 2.4), papier: true, encre: 2 },
      ];
    }
    case 3: {
      // « Raccourcis malins » : un éclair, et deux touches qui se combinent
      return [
        { d: 'M7 -27L-13 3H-2.4L-7.6 27L17 -7H4.4L13 -27Z', lavis: 'j', encre: 1 },
        { d: rr(-27, 10, 15, 12, 3), lavis: 'c', encre: 2 },
        { d: rr(14, 10, 15, 12, 3), lavis: 'c', encre: 2 },
        { d: 'M-22.4 16h6M18.6 16h6', encre: 2 },
        { d: 'M-22 -14L-27 -17M-17 -23L-19 -28M24 -17L28 -20', encre: 2 },
      ];
    }
    case 4: {
      // « Outils de maths » : une équerre, et par-dessus une règle graduée posée en biais (les mêmes deux objets que l'emblème du Dojo)
      const biais = (pts: Pt[]) => pts.map((q): Pt => { const [x, y] = tourne(q, -28); return [x + 6, y - 8]; });
      const l = 25;
      const h = 8;
      const graduations = Array.from({ length: 11 }, (_, i) => {
        const x = -l + 3 + i * 4.4;
        const [a, b] = biais([[x, -h], [x, -h + (i % 5 === 0 ? 7.4 : i % 2 === 0 ? 4.8 : 3.4)]]);
        return `M${f(a[0])} ${f(a[1])}L${f(b[0])} ${f(b[1])}`;
      }).join('');
      return [
        // l'équerre : un triangle évidé (le second contour tourne en sens inverse)
        { d: 'M-27 27H9L-27 -9ZM-22 22L-22 -1.6L1.6 22Z', lavis: 'c', encre: 1 },
        { d: polygone(biais([[-l, -h], [l, -h], [l, h], [-l, h]])), lavis: 'j', encre: 1 },
        { d: graduations, encre: 2 },
      ];
    }
    case 5: {
      // « Cartable bien rangé » : un classeur, sa feuille qui dépasse et son étiquette
      return [
        { d: 'M-26 22V-16Q-26 -19 -23 -19H-9L-4 -13H23Q26 -13 26 -10V22Z', lavis: 'c', encre: 1 },
        { d: 'M-19 -12H17V6H-19Z', papier: true, encre: 2 },
        { d: 'M-14 -7H9M-14 -2.4H3', encre: 2 },
        { d: 'M-26 0Q-26 -3 -23 -3H23Q26 -3 26 0V21Q26 24 23 24H-23Q-26 24 -26 21Z', lavis: 'f', encre: 1 },
        { d: rr(-12, 8, 24, 9, 2.4), papier: true, encre: 2 },
        { d: 'M-7 12.6H5', encre: 2 },
      ];
    }
    default:
      // un niveau inconnu (une compétence retirée du parcours) : l'ancien glyphe, une touche et un curseur
      return [
        { d: rr(-22, -10, 44, 31, 7), lavis: 'c', encre: 1 },
        { d: rr(-15, -4, 30, 19, 4), papier: true, encre: 2 },
        { d: 'M-5 -24L-5 3L0 -2L4 8L8 6L4 -3L11 -3Z', plein: true },
        { d: 'M-5 -24L-5 3L0 -2L4 8L8 6L4 -3L11 -3Z', encre: 2 },
      ];
  }
}

/** Les pièces du motif central d'une catégorie. */
export function piecesDe(category: StampCategory, univers: ResolvedUnivers, niveau?: number): Piece[] {
  switch (category) {
    case 'mission':
      return mission(univers);
    case 'semaine':
      // Un calendrier dont trois soirs sont allumés.
      return [
        { d: rr(-21, -17, 42, 38, 6), lavis: 'c', encre: 1 },
        { d: rr(-18, -3, 36, 21, 3), papier: true },
        { d: disque(-10, 8, 6.4) + disque(0, 8, 6.4) + disque(10, 8, 6.4), lavis: 'j' },
        { d: 'M-21 -5H21M-11 -23V-13M11 -23V-13', encre: 1 },
        { d: disque(-10, 8, 3.6) + disque(0, 8, 3.6) + disque(10, 8, 3.6), plein: true },
        { d: 'M-10 16h.1M0 16h.1M10 16h.1', encre: 3 },
      ];
    case 'dojo':
      // Un objet par niveau du Permis PC (pointeur, clavier, éclair, règle et équerre, classeur) ; sans niveau, l'ancien glyphe (touche et curseur).
      return piecesPermis(niveau ?? 0);
    case 'lecon':
      // Un livre ouvert.
      return [
        { d: 'M-23 -13Q-11 -19 0 -11Q11 -19 23 -13V16Q11 10 0 18Q-11 10 -23 16Z', lavis: 'c', encre: 1 },
        { d: 'M-20 -9Q-11 -14 -2.4 -8V11Q-11 6 -20 11ZM20 -9Q11 -14 2.4 -8V11Q11 6 20 11Z', papier: true },
        { d: 'M0 -11V18', encre: 1 },
        { d: 'M-16 -4Q-11 -7 -6 -3M-16 3Q-11 0 -6 4M16 -4Q11 -7 6 -3M16 3Q11 0 6 4', encre: 2 },
      ];
    case 'victoire':
      // Une étoile et ses étincelles.
      return [
        { d: starPath(0, 1, 23, 9.6), lavis: 'f', encre: 1 },
        { d: 'M-24 -20V-14M-27 -17H-21M23 14V20M20 17H26', encre: 2 },
      ];
    case 'detective':
      // Une loupe qui valide.
      return [
        { d: disque(-4, -5, 15), lavis: 'c' },
        { d: disque(-4, -5, 12.6), papier: true },
        { d: disque(-4, -5, 15), encre: 1 },
        { d: 'M7 7L22 22', encre: 4 },
        { d: 'M-11 -4L-6 2L3 -10', encre: 1 },
        { d: 'M-13 -13A12 12 0 0 1 -7 -17', encre: 2 },
      ];
    case 'studio':
      // Une ampoule : l'idée.
      return [
        { d: 'M0 -24C13 -24 19 -12 16 -3C14 3 9 6 8 11H-8C-9 6 -14 3 -16 -3C-19 -12 -13 -24 0 -24Z', lavis: 'j', encre: 1 },
        { d: 'M-7 17H7M-4.5 22.5H4.5M-5 3L0 -6L5 3', encre: 1 },
        { d: 'M-25 -8L-21 -6M25 -8L21 -6M-21 -20L-18 -17M21 -20L18 -17', encre: 2 },
      ];
    case 'astuce':
      // Un marque-page étoilé.
      return [
        { d: 'M-14 -24H14V24L0 13L-14 24Z', lavis: 'c', encre: 1 },
        { d: starPath(0, -6, 8.5, 3.6), lavis: 'j', encre: 1 },
      ];
  }
}

/** Le motif central d'une catégorie (registre C). `fantome` : le tampon pas encore obtenu, un simple tracé pâle. */
export function Glyph({ category, univers, couleur, fantome = false, niveau }: { category: StampCategory; univers: ResolvedUnivers; couleur: string; fantome?: boolean; niveau?: number }) {
  return <Motif pieces={piecesDe(category, univers, niveau)} couleur={couleur} fantome={fantome} />;
}

/** La marque d'univers : le REPÈRE D'ÉTAPE de l'univers (phare, cairn, prise, planète, virage), à l'échelle d'un timbre, en deux traits. */
export function piecesMarque(univers: ResolvedUnivers): Piece[] {
  switch (univers) {
    case 'traversee':
      return [
        { d: 'M-3.6 8L-2.4 -3H2.4L3.6 8Z', papier: true, encre: 2 },
        { d: 'M-3.2 5.6L-2.9 2H2.9L3.2 5.6Z', lavis: 'r' },
        { d: 'M-2.4 -3V-6.4H2.4V-3', lavis: 'j', encre: 2 },
        { d: 'M-4 -6.4L0 -10.6L4 -6.4Z', lavis: 'r', encre: 2 },
        { d: 'M-7.4 10.6q1.85-2 3.7 0t3.7 0t3.7 0t3.7 0', encre: 2 },
      ];
    case 'falaise':
      return [
        { d: 'M-6 5Q-8 -2 -1 -5Q6 -6.4 7 1Q6 6.4 -6 5Z', lavis: 'c', encre: 2 },
        { d: rr(-4.4, -12.6, 11, 7, 3.4), lavis: 'j', encre: 2 },
      ];
    case 'orbite':
      return [
        { d: disque(0, 0, 5.4), lavis: 'c', encre: 2 },
        { d: lisse(pointsEllipse(0, 0, 9.4, 3.2, 14, -0.45), true), encre: 2 },
        { d: disque(7.2, -4, 1.1), plein: true },
      ];
    case 'circuit':
      return [
        { d: 'M-6 -6h12v12h-12Z', papier: true },
        { d: 'M-6 -6h6v6h-6ZM0 0h6v6h-6Z', plein: true },
        { d: 'M-6 -6h12v12h-12Z', encre: 2 },
      ];
    default:
      // Le cairn de l'Horizon : trois pierres posées.
      return [
        { d: pierre(-0.6, 5.4, 7, 3, 3), lavis: 'c', encre: 2 },
        { d: pierre(1.4, 0.6, 5, 2.5, 5), lavis: 'c', encre: 2 },
        { d: pierre(-0.8, -3.6, 3.2, 2, 8), lavis: 'f', encre: 2 },
      ];
  }
}

/** Petite marque d'univers posée de chaque côté de la bordure (décor : la passion habille le tampon). */
export function UniversMark({ univers, couleur }: { univers: ResolvedUnivers; couleur: string }) {
  return <Motif pieces={piecesMarque(univers)} couleur={couleur} echo={false} />;
}
