/**
 * FALAISE : pas d'horizon. Une paroi rocheuse qui monte vers la droite : des piliers séparés par des failles inclinées, des strates
 * obliques décalées d'un pilier à l'autre, trois surplombs, de la végétation accrochée ; derrière la crête, un coin de ciel en haut à
 * droite, un massif et une falaise lointaine dans la brume. Jamais des dalles posées bout à bout : une paroi n'est pas un mur.
 *
 * Palette : la pierre de la paroi (`R.pierre*`, dégradé `pierre`, teintée par `--il-mat`, ici la cire dorée par défaut) et la roche
 * (`R.roche*`) pour les creux ; `R.u1` (l'orange de l'univers) pour les bancs et les coulées de fer, les sangles des dégaines et le baudrier,
 * `R.u3` (le vert de l'univers) pour le pantalon du grimpeur ; les pins et les touffes sont du vert du kit (`R.vert`) ; le lointain est la
 * pierre tirée vers la brume (`voile`) et `R.loin`. L'accent n'est que la corde (la route faite), le casque, l'anneau et le fanion.
 * Lumière : rasante, venue de la gauche (arête éclairée et flanc d'ombre de chaque pilier, lèvre claire et dessous sombre de chaque
 * surplomb, un halo chaud dans le coin, le pied dans l'ombre) ; Soir = la paroi sous la lune (qui se lève derrière le massif) et une
 * lanterne allumée au relais.
 * Repère : la PRISE de roche et sa DÉGAINE : prise nue dans l'ombre / dégaine clipsée, en cours / franchie, la corde tendue la traverse.
 * Pion : le GRIMPEUR vu de dos, casque à l'accent. Arrivée : le RELAIS sur sa corniche (plaque, chaîne, anneau, lanterne, fanion).
 */

import { RelaisPeint } from '../atelier/arrivees';
import { FigurineEnMarche } from './FigurineEnMarche';
import { EtudePeinte, PaysagePeint } from '@/ui/illustrations/atelier/Peinture';
import {
  Astre,
  Ciel,
  darken,
  Etoiles,
  f,
  Filament,
  Fin,
  hasard,
  type Hasard,
  Jour,
  Lointain,
  mix,
  mouettes,
  Nuage,
  Nuit,
  polygone,
  polyligne,
  type Pt,
  R,
  tache,
  useDegrade,
  useIdLocal,
  voile,
} from '@/ui/illustrations/atelier';
import { clamp, courbeParNoeuds } from './geometry';
import type { ArriveeProps, FondProps, Ligne, PionProps, RepereProps, UniversArt } from './types';

const H = 250;

/** La corde monte en zigzag, de la base de la paroi (en bas à gauche) jusqu'au relais, tout en haut à droite. */
const ligne: Ligne = {
  profondeur: (() => {
    const courbe = courbeParNoeuds([[0, 1], [0.1, 0.9], [0.2, 0.94], [0.3, 0.7], [0.42, 0.76], [0.54, 0.52], [0.64, 0.6], [0.76, 0.32], [0.86, 0.38], [0.95, 0.07], [1, 0]]);
    return (t: number) => clamp(courbe(t), 0, 1);
  })(),
  yPlein: (d) => 110 + 112 * d,
  yCompact: (d) => 126 + 60 * d,
};

/**
 * La crête de la paroi : de la roche déchiquetée qui descend de la gauche (hors cadre) vers la droite, où s'ouvre le coin de ciel, avec
 * deux aiguilles. `bord` est le seul profil visible (sa lèvre prend la lumière) ; `pts` ferme la paroi par le bas.
 */
function crete(w: number, ySommet: number, r: Hasard): { pts: Pt[]; bord: Pt[]; yEn: (x: number) => number } {
  const x0 = w * 0.24;
  const yEn = (x: number) => ySommet - 4 - 120 * Math.pow(1 - clamp((x - x0) / (w - x0), 0, 1), 1.45);
  const bord: Pt[] = [];
  const aiguilles = [0.42, 0.63];
  for (let x = x0 - 30; x < w + 40; ) {
    const u = (x - x0) / (w - x0);
    const y = yEn(x);
    const a = aiguilles.findIndex((ua) => u >= ua);
    if (a >= 0) {
      aiguilles.splice(a, 1);
      const h = 14 + 6 * a;
      bord.push([x - 2, y + 1], [x + 3, y - h], [x + 8, y - h + 5], [x + 13, y + 2]);
      x += 14;
    } else bord.push([x, y + r.range(-4, 3)]);
    x += r.range(14, 30);
  }
  return { pts: [[-30, -40], ...bord, [w + 40, H + 20], [-30, H + 20]], bord, yEn };
}

/** Une bosse de 0 à 1 puis 0 quand `t` va de 0 à 1 (un demi-sinus), aplatie par l'exposant `e` ; jamais négative (pas de NaN au bout). */
const bosse = (t: number, e: number): number => Math.pow(Math.max(0, Math.sin(Math.PI * t)), e);

/** Une faille de la paroi : l'arête d'un pilier. À sa gauche, la face éclairée ; à sa droite, le flanc tourné vers l'ombre. */
interface Faille {
  x: number;
  /** Inclinaison (unités d'abscisse par unité de hauteur). */
  k: number;
  haut: number;
  bas: number;
  /** Largeur du flanc d'ombre. */
  large: number;
  /** Une face claire, à gauche de l'arête. */
  claire: boolean;
}

const xFaille = (fa: Faille, y: number): number => fa.x + fa.k * (y - 125);

/**
 * La paroi : des piliers séparés par des failles inclinées (arête éclairée, flanc d'ombre), des strates obliques qui montent vers la
 * droite et S'AMINCISSENT en lentilles (jamais des dalles posées bout à bout : une paroi n'est pas un mur), décalées d'un pilier à
 * l'autre ; trois surplombs, leur ombre portée et les coulées qui en descendent ; des vires où la végétation s'accroche.
 */
function paroi(w: number, ySommet: number, r: Hasard) {
  const pente = -0.1 * Math.max(1, 1000 / w);
  const failles: Faille[] = [];
  for (let x = r.range(50, 100); x < w + 20; x += r.range(120, 210)) {
    const pleine = r() < 0.55;
    const haut = pleine ? -40 : r.range(0, 110);
    failles.push({ x, k: r.range(-0.34, 0.06), haut, bas: pleine ? H + 20 : Math.min(H + 20, haut + r.range(90, 180)), large: r.range(22, 48), claire: r() < 0.65 });
  }
  const flancs: string[] = [];
  const faces: string[] = [];
  const aretes: string[] = [];
  for (const fa of failles) {
    const n = Math.max(3, Math.round((fa.bas - fa.haut) / 22));
    const arete: Pt[] = [];
    const flanc: Pt[] = [];
    const face: Pt[] = [];
    for (let i = 0; i <= n; i += 1) {
      const y = fa.haut + ((fa.bas - fa.haut) * i) / n;
      const t = i / n;
      const x = xFaille(fa, y) + (i === 0 || i === n ? 0 : r.soft() * 3);
      const ouvert = bosse(t, 0.5);
      arete.push([x, y]);
      flanc.push([x + fa.large * (0.25 + 0.75 * ouvert) + r.soft() * 4, y + r.soft() * 3]);
      face.push([x - fa.large * 0.45 * ouvert - 2 + r.soft() * 2, y]);
    }
    flancs.push(polygone([...arete, ...flanc.reverse()]));
    if (fa.claire) faces.push(polygone([...arete, ...face.reverse()]));
    aretes.push(polyligne(arete.map(([x, y]): Pt => [x - 1.2, y])));
  }

  // Les colonnes entre deux failles pleines : chacune décale ses strates d'un cran (la roche a joué le long de la faille).
  const pleines = failles.filter((fa) => fa.haut < 0 && fa.bas > H);
  const bornes = [null, ...pleines, null];
  const decalages = bornes.map(() => r.range(-12, 12));
  const xBorne = (b: Faille | null, y: number, gauche: boolean) => (b ? xFaille(b, y) : gauche ? -40 : w + 40);
  const bancs: Record<'claire' | 'sombre' | 'fer', string[]> = { claire: [], sombre: [], fer: [] };
  const joints: string[] = [];
  const levres: string[] = [];
  const vires: Pt[][] = [];
  const ombresVire: string[] = [];
  for (let y0 = -50, j = 0; y0 < H + 40; y0 += r.range(18, 32), j += 1) {
    // un banc d'une autre roche, posé sur cette strate dans toutes les colonnes (décalé d'une colonne à l'autre)
    const ton = r() < 0.6 ? (j % 4 === 1 ? 'fer' : j % 2 ? 'claire' : 'sombre') : null;
    const e = r.range(8, 18);
    for (let c = 0; c < bornes.length - 1; c += 1) {
      const yMilieu = y0 + pente * w * 0.5 + decalages[c];
      const xa = xBorne(bornes[c], yMilieu, true);
      const xb = xBorne(bornes[c + 1], yMilieu, false);
      if (xb - xa < 30) continue;
      const n = Math.max(2, Math.round((xb - xa) / 36));
      const ligneJ: Pt[] = [];
      for (let i = 0; i <= n; i += 1) {
        const x = xa + ((xb - xa) * i) / n;
        ligneJ.push([x, y0 + pente * x + decalages[c] + 3.4 * Math.sin(x / 47 + j * 1.7) + (i === 0 || i === n ? 0 : r.soft() * 1.4)]);
      }
      if (ton) {
        const ep = e * (0.7 + 0.6 * r());
        bancs[ton].push(polygone([...ligneJ.map(([x, y]): Pt => [x, y + 1.2]), ...ligneJ.map(([x, y], i): Pt => [x, y + 1.2 + ep * (0.55 + 0.45 * Math.sin((Math.PI * i) / n))]).reverse()]));
      }
      // la lèvre : une vire (lumière dessus, ombre dessous) ou un simple joint, qui s'arrête avant la faille
      const debut = 1 + Math.floor(r() * 2);
      const fin = n - Math.floor(r() * 2);
      if (fin - debut < 1) continue;
      const morceau = ligneJ.slice(debut - 1, fin + 1);
      const u = r();
      if (u < 0.22) {
        const m = morceau.length - 1;
        const ev = r.range(3.5, 7);
        levres.push(polyligne(morceau));
        ombresVire.push(polygone([...morceau.map(([x, y]): Pt => [x, y + 0.8]), ...morceau.map(([x, y], i): Pt => [x, y + 0.8 + ev * bosse(i / m, 0.7)]).reverse()]));
        vires.push(morceau);
      } else if (u < 0.36) {
        joints.push(polyligne(morceau.slice(1, -1).length > 1 ? morceau.slice(1, -1) : morceau));
      }
    }
  }

  // Trois surplombs : une lèvre de roche éclairée et, dessous, une grande ombre portée qui s'effile ; des coulées en descendent.
  const toits: string[] = [];
  const dessusToits: Pt[][] = [];
  const ombresToit: string[] = [];
  const dessous: string[] = [];
  const coulees: string[] = [];
  const couleesFer: string[] = [];
  const surplombs: ReadonlyArray<readonly [number, number, number, number]> = [
    [0.03, 0.27, 66, 22],
    [0.37, 0.58, 104, 18],
    [0.6, 0.79, 222, 14],
  ];
  for (const [fa, fb, yc, prof] of surplombs) {
    const xa = w * fa;
    const xb = w * fb;
    const n = 7;
    const dessus: Pt[] = [];
    for (let i = 0; i <= n; i += 1) {
      const x = xa + ((xb - xa) * i) / n;
      dessus.push([x, yc + pente * (x - w * 0.5) + 2.4 * Math.sin(x / 31) + r.soft() * 1.2]);
    }
    const levre = dessus.map(([x, y], i): Pt => [x, y + 7 * bosse(i / n, 0.4) * (1.2 - (0.4 * i) / n)]);
    toits.push(polygone([...dessus, ...[...levre].reverse()]));
    dessusToits.push(dessus);
    // l'ombre portée, au bord dentelé (la roche du dessous n'est pas lisse), puis le dessous du toit, plus sombre
    const fond: Pt[] = [];
    for (let i = 0; i <= 2 * n; i += 1) {
      const t = i / (2 * n);
      const [, ly] = levre[Math.min(n, Math.round(t * n))];
      fond.push([xa + (xb - xa) * t + 8, ly + prof * bosse(t, 0.7) * (i % 2 ? 0.78 : 1) + r.soft() * 2]);
    }
    ombresToit.push(polygone([...levre, ...fond.reverse()]));
    dessous.push(polygone([...levre, ...levre.map(([x, y], i): Pt => [x + 3, y + prof * 0.36 * bosse(i / n, 0.8)]).reverse()]));
    // les coulées naissent dans l'ombre du toit (sous le plus bas, il n'y a pas la place)
    for (let k = 0; k < (yc > 200 ? 0 : 3); k += 1) {
      const x = xa + (xb - xa) * (0.2 + 0.28 * k) + r.soft() * 10;
      const i = Math.round(((x - xa) / (xb - xa)) * n);
      const y = levre[clamp(i, 0, n)][1] + prof * bosse(clamp(i, 0, n) / n, 0.7) * 0.92;
      (k % 2 ? couleesFer : coulees).push(coulee(x, y, r.range(5, 9), r.range(60, 120), r));
    }
  }
  // Des coulées plus courtes sous quelques vires.
  for (const vire of vires.filter((_, i) => i % 3 === 0)) {
    const [x, y] = vire[Math.floor(vire.length / 2)];
    coulees.push(coulee(x, y + 3, r.range(3, 5), r.range(30, 64), r));
  }

  // Les fissures : des traits brisés, presque verticaux, qui se ramifient.
  const fissures: string[] = [];
  for (let i = 0; i < Math.round(w / 140); i += 1) {
    let x = r.range(20, w - 20);
    let y = r.range(10, H - 70);
    let d = `M${f(x)} ${f(y)}`;
    for (let k = 0; k < 4; k += 1) {
      x += r.range(-6, 5);
      y += r.range(9, 18);
      d += `L${f(x)} ${f(y)}`;
      if (k === 1) d += `M${f(x)} ${f(y)}l${f(r.range(5, 10))} ${f(r.range(5, 9))}M${f(x)} ${f(y)}`;
    }
    fissures.push(d);
  }
  return { failles, flancs, faces, aretes, bancs, joints, levres, ombresVire, vires, toits, dessusToits, ombresToit, dessous, coulees, couleesFer, fissures };
}

/** Une coulée : un ruban d'eau qui a noirci (ou rouillé) la roche, de largeur presque égale, arrondi en bas, un peu sinueux. */
function coulee(x: number, y: number, e: number, h: number, r: Hasard): string {
  const dx = r.soft() * 4;
  return `M${f(x)} ${f(y)}h${f(e)}C${f(x + e + dx)} ${f(y + h * 0.35)} ${f(x + e * 0.6 - dx)} ${f(y + h * 0.7)} ${f(x + e * 0.55 + dx * 0.6)} ${f(y + h)}C${f(x + e * 0.3 - dx)} ${f(y + h * 0.7)} ${f(x + dx * 0.5)} ${f(y + h * 0.35)} ${f(x)} ${f(y)}Z`;
}

/** Un pin accroché à la roche : un tronc tordu qui sort d'une fissure en penchant vers la lumière, une couronne en parasol. Pied (x, y). */
function pin(x: number, y: number, s: number, sens: 1 | -1, r: Hasard) {
  const X = (dx: number) => f(x + dx * s * sens);
  const Y = (dy: number) => f(y + dy * s);
  const tronc = `M${X(0)} ${Y(0)}C${X(-6)} ${Y(-4)} ${X(-13)} ${Y(-10)} ${X(-15)} ${Y(-22)}M${X(-10)} ${Y(-12)}Q${X(-2)} ${Y(-16)} ${X(6)} ${Y(-21)}M${X(-14)} ${Y(-18)}L${X(-22)} ${Y(-22)}`;
  const masses: ReadonlyArray<readonly [number, number, number, number]> = [
    [-20, -23, 10, 4.6],
    [-9, -26, 11, 5.4],
    [5, -23, 10, 4.6],
    [-12, -33, 9, 4.4],
    [0, -31, 7.4, 3.8],
  ];
  const couronne = masses.map(([dx, dy, rx, ry]) => tache(x + dx * s * sens, y + dy * s, rx * s, ry * s, r, 0.14, 8)).join('');
  const lumiere = masses.map(([dx, dy, rx, ry]) => tache(x + (dx - 2) * s * sens - 1.4 * s, y + (dy - 1.6) * s, rx * s * 0.62, ry * s * 0.5, r, 0.14, 7)).join('');
  return { tronc, couronne, lumiere };
}

function Fond({ w, compact }: FondProps) {
  const g = useDegrade();
  const clip = useIdLocal('paroi');
  const ombreBas = useIdLocal('ombre-bas');
  const r = hasard(41);
  const ySommet = (compact ? ligne.yCompact(0) : ligne.yPlein(0)) - 12;
  const { pts: contour, bord, yEn } = crete(w, ySommet, r);
  const murD = polygone(contour);
  const p = paroi(w, ySommet, r);

  // Le coin de ciel : un massif lointain, puis une falaise lointaine (sa face cannelée de piliers) dans la brume, derrière la crête.
  const massif: Pt[] = [[w * 0.36, ySommet + 10]];
  for (let x = w * 0.38, k = 0; x < w + 40; x += r.range(26, 44), k += 1) massif.push([x, ySommet - 70 + (k % 2 ? 12 : -r.range(0, 14)) + (x - w * 0.38) * 0.03]);
  massif.push([w + 40, ySommet + 10]);
  // La falaise lointaine : trois tours de roche aux sommets inégaux, chacune avec sa face claire (à gauche) et son pan d'ombre (à droite).
  const xl = w * 0.7;
  const lointaine: Pt[] = [[xl - 26, ySommet + 10]];
  const pansLoin: string[] = [];
  const facesLoin: string[] = [];
  const tours = [xl - 14, xl + w * 0.07, xl + w * 0.15, xl + w * 0.24, w + 40];
  tours.slice(0, -1).forEach((x, i) => {
    const x2 = tours[i + 1];
    const top = ySommet - [58, 48, 62, 52][i] + r.soft() * 3;
    const bas = ySommet + 10;
    lointaine.push([x + 3, top + 6], [x + 8, top], [x2 - 12, top + 2 + r.soft() * 2], [x2 - 6, top + 8]);
    // le pan d'ombre de la tour, à droite, et sa face claire, à gauche (une arête nette entre les deux)
    pansLoin.push(polygone([[x2 - 22, top + 3], [x2 - 6, top + 8], [x2 - 4, bas], [x2 - 30, bas]]));
    facesLoin.push(polygone([[x + 3, top + 6], [x + 8, top], [x + 16, top + 1], [x + 12, bas], [x - 2, bas]]));
  });
  lointaine.push([w + 40, ySommet + 10]);

  // La végétation : deux pins sur la crête (contre le ciel), deux accrochés dans la paroi ; des touffes et du lierre sur les vires.
  const pins = [
    pin(w * 0.47, yEn(w * 0.47) + 3, 1.25, -1, r),
    pin(w * 0.55, yEn(w * 0.55) + 4, 0.95, 1, r),
    pin(w * 0.15, 44, 1.05, -1, r),
    pin(w * 0.335, 96, 0.8, 1, r),
  ];
  const touffes: string[] = [];
  const touffesLumiere: string[] = [];
  const lierre: string[] = [];
  // seulement les vires de la paroi (pas celles que la crête a découpées)
  const buisson = (x: number, y: number, k: number) => {
    touffes.push(tache(x, y - 2 * k, 7 * k, 3.4 * k, r, 0.16, 7) + tache(x + 8 * k, y - 1.4 * k, 4.4 * k, 2.6 * k, r, 0.16, 6));
    touffesLumiere.push(tache(x - 2 * k, y - 3.6 * k, 4 * k, 1.7 * k, r, 0.16, 6));
  };
  // sur la crête, contre le ciel : des arbustes
  bord.forEach(([x, y], i) => {
    if (i % 5 === 2 && x > w * 0.3 && x < w * 0.8) buisson(x, y + 2, 0.9);
  });
  // sur le dessus des surplombs
  p.dessusToits.forEach((dessus) => {
    buisson(dessus[2][0], dessus[2][1] + 1, 1);
    buisson(dessus[5][0], dessus[5][1] + 1, 0.8);
  });
  p.vires.filter((vire) => vire.every(([x, y]) => y > yEn(x) + 8)).forEach((vire, i) => {
    if (r() < 0.25) return;
    const [x, y] = vire[1 + Math.floor(r() * (vire.length - 2))];
    touffes.push(tache(x, y - 1.6, r.range(5, 8), r.range(2.4, 3.4), r, 0.16, 7) + tache(x + 7, y - 1.2, 3.6, 2.2, r, 0.16, 6));
    touffesLumiere.push(tache(x - 1.6, y - 2.6, 3.4, 1.4, r, 0.16, 6));
    if (i % 4 === 0) {
      // du lierre qui retombe de la vire : un rideau de petites feuilles
      lierre.push(tache(x + 4, y + 3, 6.4, 3.8, r, 0.16, 7) + tache(x + 6, y + 9, 4.6, 3.2, r, 0.16, 7) + tache(x + 5, y + 14, 3.2, 2.4, r, 0.16, 6));
    }
  });
  return (
    <>
      <Ciel w={w} hz={150} />
      <Etoiles w={w * 0.62} x={w * 0.38} hauteur={ySommet - 40} nombre={24} graine={19} />
      <Astre cx={w * 0.64} cy={Math.max(ySommet - 76, 20)} r={18} halo={110} />
      <Nuage cx={w * 0.86} cy={Math.max(ySommet - 80, 16)} w={96} h={16} graine={4} />
      <Filament x1={w * 0.72} y1={10} x2={w * 0.9} y2={8} w={3} />
      <Jour>
        <Fin>
          <path d={mouettes([[w * 0.79, ySommet - 66, 1], [w * 0.815, ySommet - 60, 0.8]])} fill="none" stroke={mix(R.encre, 55, R.cielBas)} strokeWidth={1.6} strokeLinecap="round" />
        </Fin>
      </Jour>
      <Lointain pts={massif} plan="loin" graine={3} amp={1.6} />
      <path d={polygone(lointaine)} fill={voile(R.pierre, 0.56)} />
      <path d={pansLoin.join('')} fill={voile(R.pierreOmbre, 0.52)} />
      <path d={facesLoin.join('')} fill={voile(R.pierreClair, 0.6)} />
      <ellipse cx={w * 0.8} cy={ySommet - 10} rx={w * 0.26} ry={16} fill={R.brume} opacity={0.55} />
      {/* la paroi : le dégradé de la pierre (claire à gauche, froide à droite), puis les piliers, les strates, les surplombs */}
      <linearGradient id={ombreBas.id} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0.36" stopColor={mix(R.cote, 36, R.rocheOmbre)} stopOpacity={0} />
        <stop offset="1" stopColor={mix(R.cote, 36, R.rocheOmbre)} stopOpacity={0.62} />
      </linearGradient>
      <clipPath id={clip.id}>
        <path d={murD} />
      </clipPath>
      <path d={murD} fill={g('pierre')} />
      <g clipPath={clip.url}>
        <path d={p.bancs.sombre.join('')} fill={mix(R.pierreOmbre, 40, R.pierre)} />
        <path d={p.bancs.claire.join('')} fill={mix(R.pierreClair, 64, R.pierre)} />
        <path d={p.bancs.fer.join('')} fill={mix(R.u1, 26, R.pierre)} />
        <path d={p.faces.join('')} fill={mix(R.lueur, 26, R.pierreClair)} />
        <path d={p.flancs.join('')} fill={mix(R.pierreOmbre, 78, R.roche)} />
        <path d={p.ombresVire.join('')} fill={mix(R.rocheOmbre, 54, R.pierreOmbre)} />
        <path d={p.joints.join('')} fill="none" stroke={mix(R.pierreOmbre, 64, R.pierre)} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
        <path d={p.levres.join('')} fill="none" stroke={mix(R.lueur, 40, R.pierreClair)} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        <path d={p.ombresToit.join('')} fill={mix(R.rocheOmbre, 40, R.pierreOmbre)} />
        <path d={p.dessous.join('')} fill={mix(R.rocheOmbre, 76, R.pierreOmbre)} />
        <path d={p.toits.join('')} fill={mix(R.lueur, 40, R.pierreClair)} />
        <path d={p.aretes.join('')} fill="none" stroke={mix(R.lueur, 50, R.pierreClair)} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        <path d={p.coulees.join('')} fill={mix(R.cote, 10, mix(R.pierreOmbre, 34, R.pierre))} />
        <path d={p.couleesFer.join('')} fill={mix(R.u1, 16, R.pierre)} />
        {/* l'ombre froide du pied de la paroi : un lavis qui assombrit vers le bas (la lumière rasante n'y descend pas) */}
        <rect x={-30} y={0} width={w + 60} height={H + 20} fill={ombreBas.url} />
        <Fin niveau={2}>
          <path d={p.fissures.join('')} fill="none" stroke={mix(R.rocheOmbre, 80, R.pierre)} strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" />
        </Fin>
        {/* le halo chaud du matin dans le coin gauche : la lumière rasante vient de là ; la nuit, un reflet froid de lune au sommet */}
        <Jour>
          <circle cx={40} cy={-30} r={420} fill={g('halo')} opacity={0.62} />
        </Jour>
        <Nuit>
          <circle cx={w * 0.64} cy={ySommet - 40} r={270} fill={g('halo')} opacity={0.3} />
        </Nuit>
      </g>
      {/* la lèvre de la crête, qui prend la lumière contre le ciel */}
      <path d={polyligne(bord)} fill="none" stroke={mix(R.lueur, 50, R.pierreClair)} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
      <path d={pins.map((x) => x.tronc).join('')} fill="none" stroke={darken(R.terre, 36)} strokeWidth={2.6} strokeLinecap="round" />
      <path d={pins.map((x) => x.couronne).join('') + touffes.join('') + lierre.join('')} fill={mix(R.vert, 74, R.pierreOmbre)} />
      <path d={pins.map((x) => x.lumiere).join('') + touffesLumiere.join('')} fill={mix(R.lueur, 22, R.vert)} />
      <PaysagePeint nom="paroi" preserveAspectRatio="xMidYMax slice" width={w} height={H} />
    </>
  );
}

/** Une prise de roche et sa dégaine. À faire : la prise nue dans l'ombre. En cours : la dégaine est clipsée. Franchie : la corde passe dans la dégaine. */
function Repere({ x, y, s, statut }: RepereProps) {
  return (
    <g transform={`translate(${f(x)} ${f(y)}) scale(${f(s)})`}>
      <path d="M-10 4l3-4 7-2 10 2-4 4-8 1z" fill={mix(R.pierreOmbre, 64, R.pierre)} />
      <path d="M-9 2l4-3 6-1 8 1" fill="none" stroke={R.pierreClair} strokeWidth={1.4} />
      {statut !== 'todo' && <EtudePeinte nom="degaine" x={-7} y={-36} width={14} height={42} preserveAspectRatio="xMidYMax meet">
        <path d="M0 -30v21m-2 2q-4 12 2 10t3-10z" stroke={R.metalClair} strokeWidth={2.3} fill="none" />
      </EtudePeinte>}
      {statut === 'done' && <path d="M-5 1q3 3 7 0" stroke={R.acc} strokeWidth={2} fill="none" strokeLinecap="round" />}
    </g>
  );
}

/** Aspérités fixes aux deux chaussures. La ligne claire est le bord supérieur de la pierre. */
function Appuis({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <g data-role="appuis" transform={`translate(${f(x)} ${f(y)}) scale(${f(s * 1.06)})`}>
      <path d="M-23 3l8-4 6 1 6-2-4 4-12 3zM7-21l6-4 8-1-3 4-9 4z" fill={mix(R.pierreOmbre, 78, R.pierre)} />
      <path d="M-22 2l7-3 6 1 5-2M8-22l5-3 7-1" fill="none" stroke={R.pierreClair} strokeWidth={1.3} strokeLinecap="round" />
    </g>
  );
}

function Arrivee({ s, atteinte }: ArriveeProps) {
  return <RelaisPeint s={s} atteint={atteinte} />;
}

/** Le grimpeur, vu de dos, accroché à la paroi : une main haute sur une prise, l'autre plus bas, un pied haut, un pied bas. Pieds à l'origine. */
function Pion({ s, pas }: PionProps) {
  const cont = (c: string) => darken(c, 46);
  const peau = mix(R.lumiere, 28, R.mur);
  const maillot = R.mur;
  const pantalon = R.u3;
  const cheveux = darken(R.terre, 40);
  /** Un membre : le contour, puis la matière (deux tracés). */
  const membre = (d: string, c: string, e: number) => (
    <>
      <path d={d} stroke={cont(c)} strokeWidth={e + 1.4} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <path d={d} stroke={c} strokeWidth={e} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </>
  );
  return (
    <g transform={`scale(${f(s * 1.06)})`}>
      <FigurineEnMarche pas={pas} nom="grimpe" autre="grimpe-appui" x={-20} y={-65} width={40} height={66} preserveAspectRatio="xMidYMax meet">
        {/* les prises sous les pieds et sous les mains : de petites pierres sombres */}
        <path d="M-11.4 -1h.01M9.6 -13.4h.01M-9 -51.6h.01M14.6 -60h.01" stroke={R.rocheOmbre} strokeWidth={5.6} strokeLinecap="round" fill="none" />
        {/* jambes : la lointaine tendue en bas (plus sombre), la proche pliée haut ; les genoux saillent */}
        {membre('M-2.4 -20L-8.8 -11.4L-10.6 -2', darken(pantalon, 24), 4.4)}
        {membre('M2.2 -20L10.2 -16.4L9 -12.8', pantalon, 4.8)}
        <path d="M-5 -15.6Q-3.4 -13.6 -6.4 -12M5 -17.6Q8 -16.4 9 -14.8" stroke={R.u1} strokeWidth={1.6} strokeLinecap="round" fill="none" />
        <path d="M-14.2 -0.8H-8.4Q-6.8 -0.8 -7 -3H-13Z" fill={R.encre} />
        <path d="M6.2 -12.6H12.8Q14.4 -12.6 14 -15H7.6Z" fill={R.encre} />
        {/* bras : le bas fléchi vers sa prise (manche, puis avant-bras nu), le haut tendu */}
        {membre('M-5.6 -36.6L-10.6 -44.4', maillot, 4.2)}
        {membre('M-10.6 -44.4L-9.2 -50.8', peau, 3)}
        {/* torse (vu de dos), pli d'ombre à droite, baudrier orange et sa sacoche de magnésie */}
        <path d="M-6.8 -37.6Q0 -41.8 6.8 -37.6L6 -21Q0 -18.2 -6 -21Z" fill={maillot} stroke={cont(maillot)} strokeWidth={0.9} strokeLinejoin="round" />
        <path d="M2 -40.4Q5 -39.8 6.8 -37.6L6 -21Q3.4 -19.6 1 -19.4Z" fill={darken(maillot, 12)} />
        <path d="M-6.4 -23Q0 -20.2 6.4 -23V-19.2Q0 -16.4 -6.4 -19.2Z" fill={R.u1} stroke={cont(R.u1)} strokeWidth={0.8} />
        <ellipse cx={5.8} cy={-16.6} rx={2.8} ry={3.4} fill={R.mur} stroke={cont(R.mur)} strokeWidth={0.8} />
        {membre('M5.6 -36.8L10.8 -46.8', maillot, 4.4)}
        {membre('M10.8 -46.8L14 -57.8', peau, 3.2)}
        {/* la nuque, les cheveux et le casque à l'accent, cerné d'ombre (de dos : un dôme, un liseré) */}
        <path d="M-2.4 -42H3.6V-39.4H-2.4Z" fill={peau} />
        <path d="M-5 -44Q-5.4 -49.4 0.6 -49.8Q6.4 -49.4 6 -44Q0.6 -42.2 -5 -44Z" fill={cheveux} />
        <path d="M-5.8 -45.4Q-6.2 -55 0.6 -55.6Q7.4 -55 7 -45.4Q0.6 -47.6 -5.8 -45.4Z" fill={R.acc} stroke={darken(R.acc, 34)} strokeWidth={0.9} strokeLinejoin="round" />
        <path d="M-4.2 -50.6Q-2.4 -54.4 2.2 -54.4" stroke={R.accClair} strokeWidth={1.3} strokeLinecap="round" fill="none" />
        <path d="M0.6 -55.4V-46.4" stroke={darken(R.acc, 34)} strokeWidth={0.8} fill="none" />
      </FigurineEnMarche>
      <g fill="none" strokeLinecap="round">
        <path d="M-5 -29q-1 7 3 9t4-4" stroke={R.lisere} strokeWidth={2.8} />
        <path d="M-5 -29q-1 7 3 9t4-4" stroke={R.acc} strokeWidth={1.6} />
      </g>
    </g>
  );
}

export const falaise: UniversArt = {
  ligne,
  degrades: ['ciel', 'halo', 'pierre', 'lueur'],
  Fond,
  Repere,
  Arrivee,
  Appuis,
  AvantPlan: () => null,
  Pion,
  echelle: (d) => 0.6 + 0.52 * d,
  echellePion: (d) => 0.82 + 0.3 * d,
  compactRepere: 0.8,
  compactPion: 1.05,
  devantRoute: 0.5,
  levee: 2,
  anneau: { rx: 0, ry: 0, dy: -29, rond: 31 },
  foyer: { dy: 20, r: 30 },
  largeurRoute: 2.6,
  ecart: 54,
  amarre: [-15, 49],
  inclinaison: 0,
  horizon: 100,
};
