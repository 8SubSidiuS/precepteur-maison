/**
 * Géométrie du kit : des tracés, jamais de filtre. Tout est déterministe (une graine, le même dessin : le rendu serveur et
 * le rendu client sont identiques, pas d'écart d'hydratation).
 *
 * Les bords irréguliers se tracent ICI, dans les points (budget de rendu : +11 ms pour toute une page, aucun blocage au
 * changement de thème), pas par `feTurbulence`. Les traces de pinceau se regroupent : un tracé par teinte (`dab`,
 * `swell`), pas un élément par touche.
 */

export type Pt = readonly [number, number];

/** Nombre arrondi à une décimale (chemins compacts). */
export const f = (n: number): string => String(Math.round(n * 10) / 10);

/** Générateur pseudo-aléatoire (mulberry32), avec quelques commodités. */
export interface Hasard {
  (): number;
  /** Un nombre entre `lo` et `hi`. */
  range: (lo: number, hi: number) => number;
  /** Quasi-gaussien, entre -1 et 1. */
  soft: () => number;
  pick: <T>(liste: readonly T[]) => T;
}

export function hasard(graine = 1): Hasard {
  let a = graine >>> 0;
  const suivant = (): number => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const r = suivant as Hasard;
  r.range = (lo, hi) => lo + (hi - lo) * suivant();
  r.soft = () => (suivant() + suivant() + suivant()) / 1.5 - 1;
  r.pick = (liste) => liste[Math.floor(suivant() * liste.length)];
  return r;
}

/** Empreinte d'un texte (graine pour `hasard`). */
export function graineDe(texte: string): number {
  let h = 2166136261;
  for (let i = 0; i < texte.length; i += 1) {
    h ^= texte.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

/** Courbe lisse (Catmull-Rom → Bézier) passant par tous les points, ouverte ou fermée. */
export function lisse(pts: readonly Pt[], ferme = false, tension = 1): string {
  const n = pts.length;
  if (n < 2) return '';
  const P = (i: number): Pt => (ferme ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  const fin = ferme ? n : n - 1;
  const k = tension / 6;
  for (let i = 0; i < fin; i += 1) {
    const p0 = P(i - 1);
    const p1 = P(i);
    const p2 = P(i + 1);
    const p3 = P(i + 2);
    d += `C${f(p1[0] + (p2[0] - p0[0]) * k)} ${f(p1[1] + (p2[1] - p0[1]) * k)} ${f(p2[0] - (p3[0] - p1[0]) * k)} ${f(p2[1] - (p3[1] - p1[1]) * k)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return ferme ? `${d}Z` : d;
}

/** Subdivise les arêtes et décale chaque sommet le long de la normale : un bord « fait à la main ». */
export function tremble(pts: readonly Pt[], amp: number, r: Hasard, { sub = 2, ferme = true } = {}): Pt[] {
  const out: Pt[] = [];
  const n = pts.length;
  const count = ferme ? n : n - 1;
  for (let i = 0; i < count; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    for (let k = 0; k < sub; k += 1) {
      const t = k / sub;
      const off = r.soft() * amp * (k === 0 ? 0.45 : 1);
      out.push([a[0] + dx * t + nx * off, a[1] + dy * t + ny * off]);
    }
  }
  if (!ferme) out.push(pts[n - 1]);
  return out;
}

/** Contour irrégulier lissé à partir d'un polygone (bords « gouache » : tracés dans les points). */
export function rugueux(pts: readonly Pt[], amp: number, r: Hasard, opts: { sub?: number; ferme?: boolean } = {}): string {
  return lisse(tremble(pts, amp, r, opts), opts.ferme !== false);
}

/** Points d'une ellipse (n sommets), avec un léger tremblement. */
export function pointsEllipse(cx: number, cy: number, rx: number, ry: number, n = 10, rot = 0, r: Hasard | null = null, amp = 0): Pt[] {
  const pts: Pt[] = [];
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  for (let i = 0; i < n; i += 1) {
    const a = (i / n) * Math.PI * 2;
    const k = r ? 1 + r.soft() * amp : 1;
    const x = Math.cos(a) * rx * k;
    const y = Math.sin(a) * ry * k;
    pts.push([cx + x * c - y * s, cy + x * s + y * c]);
  }
  return pts;
}

/** Une tache irrégulière (nuage, île, bosquet) : une ellipse tremblée, lissée. */
export const tache = (cx: number, cy: number, rx: number, ry: number, r: Hasard, amp = 0.07, n = 9, rot = 0): string =>
  lisse(pointsEllipse(cx, cy, rx, ry, n, rot, r, amp), true);

/** Touche de pinceau : une lentille effilée de (x1,y1) à (x2,y2), de largeur `w`, un peu courbée. */
export function touche(x1: number, y1: number, x2: number, y2: number, w: number, courbe = 0): string {
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  return `M${f(x1)} ${f(y1)}Q${f(mx + nx * (w / 2 + courbe))} ${f(my + ny * (w / 2 + courbe))} ${f(x2)} ${f(y2)}Q${f(mx - nx * (w / 2 - courbe))} ${f(my - ny * (w / 2 - courbe))} ${f(x1)} ${f(y1)}Z`;
}

/** Coin de gouge : triangle effilé, pointe en (x0,y0), base de largeur `w` en (x1,y1) (hachure qui s'épaissit vers le contour). */
export function coin(x0: number, y0: number, x1: number, y1: number, w: number): string {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const nx = (-dy / len) * (w / 2);
  const ny = (dx / len) * (w / 2);
  return `M${f(x0)} ${f(y0)}L${f(x1 + nx)} ${f(y1 + ny)}L${f(x1 - nx)} ${f(y1 - ny)}Z`;
}

/** Une vague : trait courbe en S léger, de longueur `len`, centré en (x, y). */
export const onde = (x: number, y: number, len: number, amp: number): string =>
  `M${f(x - len / 2)} ${f(y)}q${f(len * 0.25)} ${f(-amp)} ${f(len * 0.5)} 0t${f(len * 0.5)} 0`;

/** Ligne de crête ondulée de x0 à x1 (ouverte) : le tracé et l'abscisse d'arrivée. */
export function creteOndulee(x0: number, x1: number, y: number, amp: number, len: number, phase = 0): { d: string; fin: number } {
  const demi = len / 2;
  const ph = (phase % len) * 0.5;
  let d = `M${f(x0)} ${f(y)}q${f((demi - ph) / 2)} ${f(-amp)} ${f(demi - ph)} 0`;
  let x = x0 + demi - ph;
  while (x < x1) {
    d += `t${f(demi)} 0`;
    x += demi;
  }
  return { d, fin: x };
}

/** Bande ondulée fermée par le bas : `y` est la ligne de crête, `bas` la base. */
export function bandeOndulee(x0: number, x1: number, y: number, amp: number, len: number, bas: number, phase = 0): string {
  const { d, fin } = creteOndulee(x0, x1, y, amp, len, phase);
  return `${d}L${f(fin)} ${f(bas)}L${f(x0)} ${f(bas)}Z`;
}

/** Points d'une courbe de Catmull-Rom, échantillonnée finement (pour poser des points ou un liseré avec perspective). */
export function pointsCourbe(pts: readonly Pt[], pas = 24): Pt[] {
  const out: Pt[] = [];
  const n = pts.length;
  const P = (i: number): Pt => pts[Math.max(0, Math.min(n - 1, i))];
  for (let i = 0; i < n - 1; i += 1) {
    const p0 = P(i - 1);
    const p1 = P(i);
    const p2 = P(i + 1);
    const p3 = P(i + 2);
    for (let s = 0; s < pas; s += 1) {
      const t = s / pas;
      const t2 = t * t;
      const t3 = t2 * t;
      out.push([
        0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
      ]);
    }
  }
  out.push(pts[n - 1]);
  return out;
}

/** Une polyligne `M x y L …` à partir de points (route faite : assez de points pour paraître lisse). */
export const polyligne = (pts: readonly Pt[]): string => `M${pts.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}`;

/** Le point (x, y) est-il dans le polygone `pts` ? (lancer de rayon) */
export function dedans(pts: readonly Pt[], x: number, y: number): boolean {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i, i += 1) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/** Tire `n` points dans le polygone `pts` (échantillonnage par rejet, déterministe). */
export function eparpille(pts: readonly Pt[], n: number, r: Hasard, marge = 0): Pt[] {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const out: Pt[] = [];
  let garde = 0;
  while (out.length < n && garde < n * 60) {
    garde += 1;
    const x = r.range(x0, x1);
    const y = r.range(y0, y1);
    if (dedans(pts, x, y) && (marge === 0 || (dedans(pts, x - marge, y) && dedans(pts, x + marge, y) && dedans(pts, x, y - marge) && dedans(pts, x, y + marge)))) out.push([x, y]);
  }
  return out;
}

/** Disque, en sous-chemin : plusieurs ronds dans un seul élément. */
export const disque = (cx: number, cy: number, r: number): string => `M${f(cx - r)} ${f(cy)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0Z`;

/** Points ronds : des segments de longueur nulle, arrondis par `strokeLinecap="round"` (un seul élément pour toute une rangée). */
export const points = (liste: readonly Pt[]): string => liste.map(([x, y]) => `M${f(x)} ${f(y)}h.01`).join('');

/** Étoile à quatre branches, aux flancs creusés (`creux` : la profondeur des flancs, en fraction du rayon). */
export function etincelle(cx: number, cy: number, r: number, creux = 0.18): string {
  const k = r * creux;
  return `M${f(cx)} ${f(cy - r)}Q${f(cx + k)} ${f(cy - k)} ${f(cx + r)} ${f(cy)}Q${f(cx + k)} ${f(cy + k)} ${f(cx)} ${f(cy + r)}Q${f(cx - k)} ${f(cy + k)} ${f(cx - r)} ${f(cy)}Q${f(cx - k)} ${f(cy - k)} ${f(cx)} ${f(cy - r)}Z`;
}

/** Un polygone fermé à partir de points (`M x y L … Z`) : `polyligne` refermé. */
export const polygone = (pts: readonly Pt[]): string => `${polyligne(pts)}Z`;

/**
 * Un bloc à trois faces, vu de trois quarts, lumière en haut à gauche : la face de dessus (la plus claire), la face avant (la base),
 * la face de droite (l'ombre). `(x, y)` = coin avant gauche en bas ; `w` × `h` la face avant ; `(dx, dy)` la profondeur,
 * qui monte vers la droite.
 */
export function bloc(x: number, y: number, w: number, h: number, dx: number, dy: number): { dessus: string; avant: string; droite: string } {
  return {
    dessus: polygone([[x, y - h], [x + dx, y - h - dy], [x + w + dx, y - h - dy], [x + w, y - h]]),
    avant: polygone([[x, y], [x, y - h], [x + w, y - h], [x + w, y]]),
    droite: polygone([[x + w, y], [x + w, y - h], [x + w + dx, y - h - dy], [x + w + dx, y - dy]]),
  };
}

/** Des traits horizontaux (strates, joints de pierre) en un seul tracé : `[x1, x2, y]`. */
export const traitsHorizontaux = (liste: ReadonlyArray<readonly [number, number, number]>): string => liste.map(([a, b, y]) => `M${f(a)} ${f(y)}H${f(b)}`).join('');

/**
 * Un limbe (une feuille, une plume, une voile) : une nervure courbe de `bas` à `haut`, un demi-limbe de chaque côté dont la largeur
 * suit un profil en lentille. `courbe` plie la nervure (positif : vers la droite de la marche), `demi` est la demi-largeur maximale,
 * `dents` creuse un bord denté (les barbes d'une plume). Rend les deux demi-limbes (polygones : `gauche` est le côté gauche de
 * l'écran quand le limbe monte) et la nervure (points).
 */
export function limbe(
  bas: Pt,
  haut: Pt,
  demi: number,
  { courbe = 0, n = 18, dents = 0, pic = 0.8 }: { courbe?: number; n?: number; dents?: number; pic?: number } = {},
): { gauche: Pt[]; droite: Pt[]; axe: Pt[] } {
  const dx = haut[0] - bas[0];
  const dy = haut[1] - bas[1];
  const long = Math.hypot(dx, dy) || 1;
  const ctrl: Pt = [(bas[0] + haut[0]) / 2 - (dy / long) * courbe, (bas[1] + haut[1]) / 2 + (dx / long) * courbe];
  const axe: Pt[] = [];
  const gauche: Pt[] = [];
  const droite: Pt[] = [];
  for (let i = 0; i <= n; i += 1) {
    const t = i / n;
    const u = 1 - t;
    const px = u * u * bas[0] + 2 * u * t * ctrl[0] + t * t * haut[0];
    const py = u * u * bas[1] + 2 * u * t * ctrl[1] + t * t * haut[1];
    const tx = 2 * u * (ctrl[0] - bas[0]) + 2 * t * (haut[0] - ctrl[0]);
    const ty = 2 * u * (ctrl[1] - bas[1]) + 2 * t * (haut[1] - ctrl[1]);
    const tl = Math.hypot(tx, ty) || 1;
    const nx = -ty / tl;
    const ny = tx / tl;
    const scie = dents && i % 2 === 1 ? 1 - dents : 1;
    const w = demi * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(t, pic))), 0.75) * scie;
    axe.push([px, py]);
    // `nx, ny` pointe à droite de la marche (en montant, vers la droite de l'écran) : `gauche` est le côté opposé
    gauche.push([px - nx * w, py - ny * w]);
    droite.push([px + nx * w, py + ny * w]);
  }
  return { gauche: [...axe, ...gauche.reverse()], droite: [...axe, ...droite.reverse()], axe };
}

/** De petits carrés lumineux (des fenêtres allumées) : `[x, y, largeur, hauteur]`, en un seul tracé. */
export const fenetres = (liste: ReadonlyArray<readonly [number, number, number, number]>): string =>
  liste.map(([x, y, w, h]) => `M${f(x)} ${f(y)}h${f(w)}v${f(h)}h${f(-w)}Z`).join('');

/** Des mouettes lointaines : deux courbes en V par oiseau `[x, y, échelle]`, un seul tracé pour toute la bande (détail fin). */
export const mouettes = (liste: ReadonlyArray<readonly [number, number, number]>): string =>
  liste.map(([x, y, s]) => `M${f(x - 4 * s)} ${f(y + 0.4 * s)}q${f(2 * s)} ${f(-3.2 * s)} ${f(4 * s)} 0q${f(2 * s)} ${f(-3.2 * s)} ${f(4 * s)} 0`).join('');

/** Un cœur (compliment, tendresse) autour de (cx, cy), de demi-largeur `r`. */
export const cheminCoeur = (cx: number, cy: number, r: number): string =>
  `M${f(cx)} ${f(cy + r * 0.95)}C${f(cx - r * 1.3)} ${f(cy + r * 0.1)} ${f(cx - r * 1.1)} ${f(cy - r * 0.9)} ${f(cx - r * 0.5)} ${f(cy - r * 0.9)}C${f(cx - r * 0.2)} ${f(cy - r * 0.9)} ${f(cx)} ${f(cy - r * 0.62)} ${f(cx)} ${f(cy - r * 0.45)}C${f(cx)} ${f(cy - r * 0.62)} ${f(cx + r * 0.2)} ${f(cy - r * 0.9)} ${f(cx + r * 0.5)} ${f(cy - r * 0.9)}C${f(cx + r * 1.1)} ${f(cy - r * 0.9)} ${f(cx + r * 1.3)} ${f(cy + r * 0.1)} ${f(cx)} ${f(cy + r * 0.95)}Z`;

/** Une gerbe d'étincelles à quatre branches `[cx, cy, r]` (creux de 0,2 : un peu plus grasses que `etincelle`) : un seul élément pour toute la gerbe. */
export const gerbe = (liste: ReadonlyArray<readonly [number, number, number]>): string => liste.map(([cx, cy, r]) => etincelle(cx, cy, r, 0.2)).join('');
