'use client';

/**
 * Les vignettes de « Ma boîte à outils » : de vrais objets posés, peints à la gouache (bible v1, piste A économe). Chaque outil a le sien :
 * cahier à carreaux, tableau de Pythagore, tableau de conversion (km … mm), équerre et compas, tarte, règle graduée, livre, cahier à spirale, casque, boîte à
 * outils. Le premier (« Opérations posées ») est l'ÉTALON du directeur artistique, posé tel quel.
 *
 * Règles tenues ici (brief de zone, bible R1 à R15) :
 * - UN dessin de 300 × 200 par outil (`Decor kind="outil"`, ≤ 150 éléments, 0 dégradé, 0 filtre, 0 motif) ; le cadre l'affiche à ≈ 162 × 108 px.
 * - trois valeurs par matière (lumière en haut à gauche, base, ombre à droite et dessous), un contour fin de la teinte d'ombre, une ombre portée au sol ;
 * - 3 à 4 teintes par objet, en rôles seulement (`R.*`) ; l'accent de l'enfant ne colore que ce qui est À LUI (le crayon, le repère qu'il pose, le trait qu'il trace) ;
 * - les chiffres qui SONT l'objet (tableau, mètre, règle, fraction) sont des CHEMINS (`tracesChiffresPlaces`, un seul élément par objet), petits,
 *   jamais une valeur porteuse ; aucun `<text>` ; les opérations posées se griffonnent ;
 * - la feuille reste claire la nuit, le trait reste foncé (rôles `feuille`, `trait`, `stylo`).
 */

import { EtudePeinte } from '@/ui/illustrations/atelier/Peinture';
import type { ReactNode } from 'react';
import type { ToolId } from '@/ui/dojo/curriculum';
import { contour, Decor, lighten, matiere, mix, petitesLignes, R, Sol, tracesChiffresPlaces } from '@/ui/illustrations/atelier';
import { OutilOperations } from '@/ui/illustrations/atelier/etalon';
import { Gear, Sparkle } from '@/ui/illustrations/objets';

/** Épaisseur d'un contour (le dessin est affiché à ≈ 0,54 : 1,7 unité ≈ 0,9 px, jamais en dessous de 0,8 : R7). */
const W = 1.7;

/** La feuille : base claire, ombre au bord, et le contour qui la sépare du fond de la carte. */
const PAPIER_TRAIT = mix(R.metal, 26, R.feuilleOmbre);
/** L'entête d'un tableau, les traits d'une grille : un bleu de crayon sur la feuille. */
const ENTETE = mix(R.metal, 20, R.feuille);
const GRILLE = mix(R.metal, 34, R.feuille);

/* -------------------------------------------------------------------------- */
/* Tables : le tableau de Pythagore, une ligne et une colonne qui se croisent   */
/* -------------------------------------------------------------------------- */

function Tables() {
  const x0 = 64;
  const y0 = 40;
  const cw = 31;
  const ch = 25;
  const lignes: string[] = [];
  for (let i = 1; i < 6; i += 1) lignes.push(`M${x0 + i * cw} ${y0}V${y0 + 5 * ch}`);
  for (let j = 1; j < 5; j += 1) lignes.push(`M${x0} ${y0 + j * ch}H${x0 + 6 * cw}`);
  const s = 1.4;
  const dx = (cw - 6 * s) / 2;
  const dy = (ch - 10 * s) / 2;
  const chiffres: Array<[string, number, number, number]> = [];
  for (let n = 1; n <= 5; n += 1) chiffres.push([String(n), x0 + n * cw + dx, y0 + dy, s]);
  for (let n = 1; n <= 4; n += 1) chiffres.push([String(n), x0 + dx, y0 + n * ch + dy, s]);
  const cible = { x: x0 + 4 * cw, y: y0 + 3 * ch };
  return (
    <g>
      <Sol cx={156} cy={182} rx={112} />
      <g transform="rotate(1.6 156 100)">
        {/* la feuille de dessous, un peu de travers : l'épaisseur du bloc */}
        <rect x={46} y={26} width={206} height={152} rx={4} fill={R.feuilleOmbre} stroke={PAPIER_TRAIT} strokeWidth={W} transform="rotate(-3.2 156 100)" />
        <rect x={58} y={30} width={204} height={152} rx={4} fill={R.feuilleOmbre} />
        <rect x={54} y={24} width={204} height={152} rx={4} fill={R.feuille} stroke={PAPIER_TRAIT} strokeWidth={W} />
        <EtudePeinte nom="papier" x={56} y={26} width={200} height={148} opacity={.32} />
        <path d="M58 28H254" stroke={lighten(R.feuille, 60)} strokeWidth={1.6} strokeLinecap="round" />
        {/* les entêtes, la ligne et la colonne surlignées, puis la grille par-dessus */}
        <rect x={x0} y={y0} width={6 * cw} height={ch} fill={ENTETE} />
        <rect x={x0} y={y0 + ch} width={cw} height={4 * ch} fill={ENTETE} />
        <rect x={x0 + cw} y={cible.y} width={5 * cw} height={ch} fill={R.surligneur} />
        <rect x={cible.x} y={y0 + ch} width={cw} height={4 * ch} fill={R.surligneur} />
        <path d={lignes.join('')} stroke={GRILLE} strokeWidth={1.1} fill="none" />
        <rect x={x0} y={y0} width={6 * cw} height={5 * ch} fill="none" stroke={mix(R.metal, 50, R.feuille)} strokeWidth={1.5} />
        {/* la case cherchée : à l'enfant, donc à son accent */}
        <rect x={cible.x + 2.5} y={cible.y + 2.5} width={cw - 5} height={ch - 5} rx={5} fill={R.acc} stroke={R.accOmbre} strokeWidth={1.2} />
        <path d={`M${cible.x + 9.5} ${cible.y + 12.5}l4.8 4.8 9.2-10.4`} fill="none" stroke={R.accOmbre} strokeWidth={5.6} strokeLinecap="round" strokeLinejoin="round" />
        <path d={`M${cible.x + 9.5} ${cible.y + 12.5}l4.8 4.8 9.2-10.4`} fill="none" stroke={R.feuille} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
        <path d={`M${x0 + 10} ${y0 + 8}l11 9m0-9l-11 9`} fill="none" stroke={R.trait} strokeWidth={2.6} strokeLinecap="round" />
        <path d={tracesChiffresPlaces(chiffres)} fill="none" stroke={R.trait} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" data-chiffres="trace" />
        {/* l'épingle qui tient la feuille */}
        <ellipse cx={158} cy={33} rx={6.4} ry={3.6} fill={R.solOmbre} />
        <circle cx={156} cy={29} r={6} fill={R.metal} stroke={contour(R.metal, 30)} strokeWidth={1.2} />
        <circle cx={154.4} cy={27.4} r={2.6} fill={R.metalClair} />
      </g>
    </g>
  );
}

/* -------------------------------------------------------------------------- */
/* Conversions : le tableau de conversion, km … mm, et la virgule qui glisse    */
/* -------------------------------------------------------------------------- */

/**
 * Les lettres des unités (k, h, d, a, m, c), tracées d'un trait dans une boîte de 6 × 10 comme les chiffres du kit (R11 : jamais de `<text>`,
 * un tableau entier tient en UN élément). Coordonnées absolues, par paires (M, L, C seulement) : `place` les met à l'échelle et les déplace.
 */
const LETTRES: Record<string, string> = {
  k: 'M1.2 0.8 L1.2 9.2 M5 3.8 L1.2 6.6 M2.6 5.6 L5.2 9.2',
  h: 'M1.2 0.8 L1.2 9.2 M1.2 5.8 C1.6 4 4.8 3.4 4.9 6 L4.9 9.2',
  d: 'M4.8 0.8 L4.8 9.2 M4.8 6.4 C4.8 4 1 3.6 1 6.4 C1 9 4.8 8.8 4.8 6.4',
  a: 'M4.8 3.8 L4.8 9.2 M4.8 6.4 C4.8 4 1 3.6 1 6.4 C1 9 4.8 8.8 4.8 6.4',
  m: 'M0.8 3.8 L0.8 9.2 M0.8 5.6 C1.2 3.4 3 3.6 3 5.6 L3 9.2 M3 5.6 C3.4 3.4 5.2 3.6 5.2 5.6 L5.2 9.2',
  c: 'M5 4.6 C3.6 3.4 1 3.8 1 6.4 C1 9 3.6 9.4 5 8.2',
};

/** Un tracé en coordonnées absolues (paires x y), mis à l'échelle `s` puis déplacé de (`dx`, `dy`). */
function place(d: string, dx: number, dy: number, s: number): string {
  let rang = 0;
  return d.replace(/-?\d*\.?\d+/g, (n) => String(Math.round((Number(n) * s + (rang++ % 2 === 0 ? dx : dy)) * 10) / 10));
}

/** Le tracé d'un mot d'unité (« dam »), centré dans la colonne `[x0, x0 + largeur]`, sur la ligne dont le haut est `y`. */
function mot(unite: string, x0: number, largeur: number, y: number, s: number): string {
  const pas = 6.6 * s;
  const debut = x0 + (largeur - unite.length * pas) / 2;
  return [...unite].map((lettre, i) => place(LETTRES[lettre], debut + i * pas, y, s)).join(' ');
}

/** La virgule de l'enfant : une goutte à l'accent, cernée de son ombre (R5), dont la pointe est en (x, y). */
function Virgule({ x, y }: { x: number; y: number }) {
  const d = `M${x} ${y}c0 5.4-2.4 7-5.4 8.4`;
  return (
    <g data-role="virgule">
      <path d={d} fill="none" stroke={R.accOmbre} strokeWidth={5.6} strokeLinecap="round" />
      <path d={d} fill="none" stroke={R.acc} strokeWidth={3.2} strokeLinecap="round" />
    </g>
  );
}

function Conversions() {
  const unites = ['km', 'hm', 'dam', 'm', 'dm', 'cm', 'mm'];
  const x0 = 33;
  const cw = 33;
  const yEntete = 46;
  const hEntete = 26;
  const hLigne = 38;
  const yA = yEntete + hEntete;
  const yB = yA + hLigne;
  const largeur = cw * unites.length;
  const bas = yB + hLigne;
  const colonne = (i: number) => x0 + i * cw;
  const lignes: string[] = [];
  for (let i = 1; i < unites.length; i += 1) lignes.push(`M${colonne(i)} ${yEntete}V${bas}`);
  lignes.push(`M${x0} ${yA}H${x0 + largeur}`, `M${x0} ${yB}H${x0 + largeur}`);
  // Les lettres des unités, centrées dans leur colonne ; les chiffres d'un nombre qui change d'unité (2,5 m devient 250 cm), centrés dans la leur.
  const lettres = unites.map((unite, i) => mot(unite, colonne(i), cw, yEntete + 7.6, 1.15)).join(' ');
  const chiffre = (c: string, colonneIndex: number, y: number): [string, number, number, number] => [c, colonne(colonneIndex) + (cw - 6 * 1.9) / 2, y + (hLigne - 10 * 1.9) / 2, 1.9];
  const chiffres = tracesChiffresPlaces([chiffre('2', 3, yA), chiffre('5', 4, yA), chiffre('2', 3, yB), chiffre('5', 4, yB), chiffre('0', 5, yB)]);
  // La virgule glisse de la colonne des mètres (départ, ligne du haut) à celle des centimètres (arrivée, ligne du bas), reliées par un saut en pointillés.
  const xA = colonne(4);
  const xB = colonne(6);
  const saut = `M${xA} ${yA + hLigne - 1.5}C${xA} ${yB + 0.5} ${xA + 4} ${yB} ${xA + 12} ${yB}H${xB - 12}C${xB - 4} ${yB} ${xB - 2} ${yB + 4} ${xB - 2} ${yB + 8}`;
  return (
    <g>
      <Sol cx={150} cy={184} rx={124} ry={7} />
      <g transform="rotate(-1.2 150 100)">
        {/* la feuille de dessous, un peu de travers : l'épaisseur du bloc */}
        <rect x={14} y={24} width={266} height={156} rx={4} fill={R.feuilleOmbre} stroke={PAPIER_TRAIT} strokeWidth={W} transform="rotate(2.6 150 100)" />
        <rect x={22} y={30} width={262} height={154} rx={4} fill={R.feuilleOmbre} />
        <rect x={18} y={24} width={262} height={154} rx={4} fill={R.feuille} stroke={PAPIER_TRAIT} strokeWidth={W} />
        <EtudePeinte nom="papier" x={20} y={26} width={258} height={150} opacity={.32} />
        <path d="M22 28H276" stroke={lighten(R.feuille, 60)} strokeWidth={1.6} strokeLinecap="round" />
        {/* l'entête des unités, la colonne des mètres et celle des centimètres surlignées (l'unité de départ et d'arrivée) */}
        <rect x={x0} y={yEntete} width={largeur} height={hEntete} fill={ENTETE} />
        <rect x={colonne(3)} y={yEntete} width={cw} height={bas - yEntete} fill={R.surligneur} />
        <rect x={colonne(5)} y={yEntete} width={cw} height={bas - yEntete} fill={R.surligneur} />
        <path d={lignes.join('')} stroke={GRILLE} strokeWidth={1.1} fill="none" />
        <rect x={x0} y={yEntete} width={largeur} height={bas - yEntete} fill="none" stroke={mix(R.metal, 50, R.feuille)} strokeWidth={1.5} />
        <path d={lettres} fill="none" stroke={R.trait} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" data-lettres="trace" />
        <path d={chiffres} fill="none" stroke={R.trait} strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round" data-chiffres="trace" />
        {/* la virgule glisse : à l'accent (c'est le geste de l'enfant), sur sa ligne de départ, puis sur sa ligne d'arrivée */}
        <Virgule x={xA} y={yA + 26} />
        <Virgule x={xB - 2} y={yB + 26} />
        <path d={saut} fill="none" stroke={R.accOmbre} strokeWidth={5.4} strokeLinecap="round" strokeDasharray="0.1 8.5" />
        <path d={saut} fill="none" stroke={R.acc} strokeWidth={3.4} strokeLinecap="round" strokeDasharray="0.1 8.5" />
        <path d={`M${xB - 6.4} ${yB + 6.2}L${xB - 2} ${yB + 13}L${xB + 2.4} ${yB + 6.2}Z`} fill={R.acc} stroke={R.accOmbre} strokeWidth={1.2} strokeLinejoin="round" />
        {/* l'épingle qui tient la feuille */}
        <ellipse cx={150} cy={34} rx={6.4} ry={3.6} fill={R.solOmbre} />
        <circle cx={148} cy={30} r={6} fill={R.metal} stroke={contour(R.metal, 30)} strokeWidth={1.2} />
        <circle cx={146.4} cy={28.4} r={2.6} fill={R.metalClair} />
      </g>
    </g>
  );
}

/* -------------------------------------------------------------------------- */
/* Géométrie : l'équerre et le compas qui trace son arc                         */
/* -------------------------------------------------------------------------- */

function Geometrie() {
  const plastique = matiere(mix(R.objetBleu, 64, R.feuille));
  const dehors = 'M26 172H146L26 52Z';
  const dedans = 'M44 156H122L44 78Z';
  let graduations = '';
  for (let k = 0; k <= 15; k += 1) graduations += `M${38 + k * 6.6} 172v${k % 5 === 0 ? -9 : -5.5}`;
  const pointe = { trait: mix(R.metal, 82, R.metalClair) };
  return (
    <g>
      <Sol cx={150} cy={178} rx={130} ry={8} />
      {/* l'équerre : épaisseur, corps, branche de gauche éclairée, hypoténuse dans l'ombre, graduations */}
      <path d={`${dehors}${dedans}`} fill={plastique.creux} fillRule="evenodd" transform="translate(3.4 3.4)" />
      <path d={`${dehors}${dedans}`} fill={plastique.base} fillRule="evenodd" stroke={plastique.trait} strokeWidth={W} strokeLinejoin="round" />
      <path d="M26 172V52L44 78V156Z" fill={plastique.clair} />
      <path d="M146 172L26 52L44 78L122 156Z" fill={plastique.ombre} />
      <path d={graduations} stroke={plastique.trait} strokeWidth={1.3} strokeLinecap="round" fill="none" />
      <path d="M52 148h12v-12" fill="none" stroke={lighten(plastique.clair, 50)} strokeWidth={2} strokeLinejoin="round" />
      {/* l'arc que l'enfant trace, posé sur la table en perspective : des points d'accent */}
      <path d="M260 160A74 17 0 0 1 164 177" fill="none" stroke={R.accOmbre} strokeWidth={5.6} strokeLinecap="round" strokeDasharray="0.1 9" />
      <path d="M260 160A74 17 0 0 1 164 177" fill="none" stroke={R.acc} strokeWidth={3.6} strokeLinecap="round" strokeDasharray="0.1 9" />
      {/* le compas : deux branches de métal, une charnière, une pointe sèche, une mine */}
      <path d="M214 42L187 154" stroke={pointe.trait} strokeWidth={9.4} strokeLinecap="round" fill="none" />
      <path d="M214 42L187 154" stroke={R.metalClair} strokeWidth={6.4} strokeLinecap="round" fill="none" />
      <path d="M212.2 44L185.6 152" stroke={lighten(R.metalClair, 60)} strokeWidth={1.8} strokeLinecap="round" fill="none" />
      <path d="M187 154L185 164" stroke={R.stylo} strokeWidth={2.6} strokeLinecap="round" />
      <path d="M214 42L250 138" stroke={pointe.trait} strokeWidth={9.4} strokeLinecap="round" fill="none" />
      <path d="M214 42L250 138" stroke={R.metalClair} strokeWidth={6.4} strokeLinecap="round" fill="none" />
      <path d="M212.4 43L248.4 137.6" stroke={lighten(R.metalClair, 60)} strokeWidth={1.8} strokeLinecap="round" fill="none" />
      <g transform="translate(250 136) rotate(69)">
        <path d="M0 -4H14L20 0L14 4H0Z" fill={R.bois} stroke={contour(R.bois, 40)} strokeWidth={1.2} strokeLinejoin="round" />
        <path d="M15.6 -1.6L20 0L15.6 1.6Z" fill={R.stylo} />
      </g>
      <rect x={207} y={12} width={14} height={20} rx={5} fill={R.metalClair} stroke={pointe.trait} strokeWidth={W} />
      <path d="M210 15V29" stroke={R.metal} strokeWidth={1.6} strokeLinecap="round" />
      <circle cx={214} cy={42} r={8.4} fill={R.metalClair} stroke={pointe.trait} strokeWidth={W} />
      <circle cx={214} cy={42} r={3.4} fill={R.metal} />
    </g>
  );
}

/* -------------------------------------------------------------------------- */
/* Fractions : une tarte en quatre, trois parts prises ; le trois quarts        */
/* -------------------------------------------------------------------------- */

function Fractions() {
  const tarte = matiere(mix(R.rouge, 42, R.lumiere));
  const cx = 104;
  const cy = 98;
  const rayon = 52;
  const q = Math.PI / 2;
  const pt = (a: number, r: number): string => `${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}`;
  const part = (a0: number): string => `M${cx} ${cy}L${pt(a0, rayon)}A${rayon} ${rayon} 0 0 1 ${pt(a0 + q, rayon)}Z`;
  const croute = (a0: number): string => `M${pt(a0 + 0.16, rayon - 4)}A${rayon - 4} ${rayon - 4} 0 0 1 ${pt(a0 + q - 0.16, rayon - 4)}`;
  const parts = [
    { a0: Math.PI, dx: -1.6, dy: -1.6, fill: tarte.clair },
    { a0: q, dx: -1.6, dy: 1.6, fill: tarte.base },
    { a0: 0, dx: 1.6, dy: 1.6, fill: tarte.ombre },
  ];
  return (
    <g>
      <EtudePeinte nom="tarte-quarts" x={22} y={16} width={166} height={166} preserveAspectRatio="xMidYMid meet">
        <g>
          <Sol cx={118} cy={170} rx={92} ry={8} />
          {/* le plat */}
          <circle cx={cx + 1.5} cy={cy + 5} r={64} fill={R.feuilleOmbre} />
          <circle cx={cx} cy={cy} r={64} fill={R.feuille} stroke={PAPIER_TRAIT} strokeWidth={W} />
          <circle cx={cx} cy={cy} r={58} fill="none" stroke={R.feuilleOmbre} strokeWidth={1.2} />
          {parts.map((p) => (
            <g key={p.a0} transform={`translate(${p.dx} ${p.dy})`}>
              <path d={part(p.a0)} fill={p.fill} stroke={tarte.trait} strokeWidth={W} strokeLinejoin="round" />
              <path d={croute(p.a0)} fill="none" stroke={lighten(tarte.base, 52)} strokeWidth={4.4} strokeLinecap="round" />
            </g>
          ))}
          {/* la quatrième part, qu'il reste à prendre : un contour pointillé, creux */}
          <g transform="translate(7 -7)">
            <path d={part(-q)} fill={mix(tarte.base, 16, R.feuille)} stroke={tarte.base} strokeWidth={2} strokeDasharray="5 4" strokeLinejoin="round" />
          </g>
        </g>
      </EtudePeinte>
      {/* l'étiquette de la fraction : une fiche de papier, les chiffres tracés */}
      <g transform="rotate(3 242 100)">
        <rect x={214} y={34} width={56} height={136} rx={5} fill={R.feuilleOmbre} transform="translate(3 3)" />
        <rect x={214} y={34} width={56} height={136} rx={5} fill={R.feuille} stroke={PAPIER_TRAIT} strokeWidth={W} />
        <path d="M222 102H262" stroke={R.stylo} strokeWidth={3.4} strokeLinecap="round" />
        <path d={tracesChiffresPlaces([['3', 227.6, 50, 3.2], ['4', 227.6, 114, 3.2]])} fill="none" stroke={R.trait} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" data-chiffres="trace" />
      </g>
    </g>
  );
}

/* -------------------------------------------------------------------------- */
/* Droite : la règle graduée et son pion                                        */
/* -------------------------------------------------------------------------- */

function Droite() {
  const bois = matiere(R.bois);
  let courts = '';
  let longs = '';
  for (let i = 0; i <= 20; i += 1) {
    const x = 40 + i * 11.2;
    if (i % 5 === 0) longs += `M${x.toFixed(1)} 98v16`;
    else courts += `M${x.toFixed(1)} 98v8.5`;
  }
  const chiffres: Array<[string, number, number, number]> = [];
  for (let n = 0; n <= 4; n += 1) chiffres.push([String(n), 40 + n * 56 + 3.4, 117, 1.4]);
  return (
    <g>
      <Sol cx={150} cy={154} rx={128} ry={8} />
      <g transform="rotate(-3 150 118)">
        <rect x={24} y={100} width={252} height={46} rx={5} fill={bois.creux} />
        <rect x={24} y={92} width={252} height={46} rx={5} fill={bois.base} stroke={bois.trait} strokeWidth={W} />
        <rect x={25} y={93} width={250} height={9} rx={4} fill={bois.clair} />
        <rect x={25} y={128} width={250} height={9} rx={4} fill={bois.ombre} />
        <EtudePeinte nom="bois" x={26} y={95} width={248} height={39} opacity={.28} />
        <path d={courts} stroke={R.stylo} strokeWidth={1.7} strokeLinecap="round" fill="none" />
        <path d={longs} stroke={R.stylo} strokeWidth={2.3} strokeLinecap="round" fill="none" />
        <path d={tracesChiffresPlaces(chiffres)} stroke={R.stylo} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" fill="none" data-chiffres="trace" />
        {/* le pion de l'enfant, posé sur la droite, et le saut qui l'y mène */}
        <path d="M54 78C76 26 124 26 138 46" fill="none" stroke={R.accOmbre} strokeWidth={5.6} strokeLinecap="round" strokeDasharray="0.1 9" />
        <path d="M54 78C76 26 124 26 138 46" fill="none" stroke={R.acc} strokeWidth={3.6} strokeLinecap="round" strokeDasharray="0.1 9" />
        <path d="M150 92V70" stroke={R.accOmbre} strokeWidth={4} strokeLinecap="round" />
        <circle cx={150} cy={54} r={15} fill={R.acc} stroke={R.accOmbre} strokeWidth={W} />
        <circle cx={144.6} cy={48.6} r={5} fill={R.accClair} />
      </g>
    </g>
  );
}

/* -------------------------------------------------------------------------- */
/* Lecteur : un livre ouvert, la ligne lue surlignée, un signet                 */
/* -------------------------------------------------------------------------- */

function Lecteur() {
  const couv = matiere(mix(R.bois, 34, R.rocheOmbre));
  const encre = mix(R.trait, 52, R.papierChaud);
  const trait = mix(R.metal, 26, R.papierChaudOmbre);
  return (
    <g>
      <Sol cx={150} cy={176} rx={130} ry={8} />
      <rect x={26} y={52} width={248} height={122} rx={10} fill={couv.creux} />
      <rect x={26} y={42} width={248} height={122} rx={10} fill={couv.base} stroke={couv.trait} strokeWidth={W} />
      <path d="M32 60V148" stroke={couv.clair} strokeWidth={4} strokeLinecap="round" fill="none" />
      {/* l'épaisseur des pages, puis les deux pages et l'ombre de la reliure */}
      <path d="M38 146Q92 132 148 150V157Q92 139 38 153Z" fill={R.papierChaudOmbre} stroke={trait} strokeWidth={1.3} strokeLinejoin="round" />
      <path d="M262 146Q208 132 152 150V157Q208 139 262 153Z" fill={R.papierChaudOmbre} stroke={trait} strokeWidth={1.3} strokeLinejoin="round" />
      <path d="M38 54Q92 40 148 60V148Q92 130 38 144Z" fill={R.papierChaud} stroke={trait} strokeWidth={W} strokeLinejoin="round" />
      <path d="M262 54Q208 40 152 60V148Q208 130 262 144Z" fill={R.papierChaud} stroke={trait} strokeWidth={W} strokeLinejoin="round" />
      <path d="M124 54Q138 54 148 60V148Q136 141 124 139Z" fill={R.papierChaudOmbre} />
      <path d="M176 54Q162 54 152 60V148Q164 141 176 139Z" fill={mix(R.papierChaudOmbre, 70, R.papierChaud)} />
      {/* la ligne que l'enfant lit : un trait de surligneur, sous le texte */}
      <path d="M160 97Q206 88 254 97V110Q206 101 160 110Z" fill={R.surligneur} />
      <path d={petitesLignes(52, 76, [68, 74, 60, 70, 46], 14)} fill="none" stroke={encre} strokeWidth={2.4} strokeLinecap="round" />
      <path d={petitesLignes(164, 76, [76, 70, 0, 66, 40], 14)} fill="none" stroke={encre} strokeWidth={2.4} strokeLinecap="round" />
      <path d={petitesLignes(164, 104, [78], 14)} fill="none" stroke={R.stylo} strokeWidth={2.8} strokeLinecap="round" />
      {/* le signet, à l'enfant */}
      <path d="M142 150H158V182L150 175L142 182Z" fill={R.acc} stroke={R.accOmbre} strokeWidth={W} strokeLinejoin="round" />
      <path d="M145 152H150V176L145 178Z" fill={R.accClair} />
    </g>
  );
}

/* -------------------------------------------------------------------------- */
/* Conjugaison : un cahier à spirale, la terminaison de chaque verbe surlignée  */
/* -------------------------------------------------------------------------- */

function Conjugaison() {
  const couv = matiere(R.objetVert);
  const reglures: string[] = [];
  for (let y = 62; y <= 158; y += 12) reglures.push(`M78 ${y}H222`);
  const lignes = [74, 98, 122, 146];
  const mots = lignes.map((y, i) => `M100 ${y}q3-5 6 0t6 0t6 0t6 0t6 0${i % 2 === 0 ? 't6 0t6 0' : 't6 0'}`).join('');
  const terminaisons = lignes.map((y, i) => `M${i % 2 === 0 ? 156 : 144} ${y}h${[26, 34, 20, 40][i]}`).join('');
  let spirale = '';
  let trous = '';
  for (let k = 0; k < 8; k += 1) {
    spirale += `M${86 + k * 18} 22V50`;
    trous += `M${86 + k * 18} 44h.01`;
  }
  return (
    <g>
      <Sol cx={152} cy={180} rx={110} ry={8} />
      <g transform="rotate(-2 150 100)">
        <rect x={76} y={34} width={160} height={150} rx={8} fill={couv.creux} />
        <rect x={70} y={28} width={160} height={150} rx={8} fill={couv.base} stroke={couv.trait} strokeWidth={W} />
        <path d="M74 44V162" stroke={couv.clair} strokeWidth={4} strokeLinecap="round" fill="none" />
        <rect x={78} y={44} width={144} height={126} rx={3} fill={R.feuille} />
        <path d="M78 170H222V165H78Z" fill={R.feuilleOmbre} />
        <path d={reglures.join('')} stroke={R.quadrillage} strokeWidth={1.1} fill="none" />
        <path d="M94 44V170" stroke={mix(R.rouge, 42, R.feuille)} strokeWidth={1.5} />
        <path d="M86 74h.01M86 98h.01M86 122h.01M86 146h.01" stroke={R.trait} strokeWidth={4.6} strokeLinecap="round" />
        <path d={mots} fill="none" stroke={mix(R.trait, 80, R.feuille)} strokeWidth={2.4} strokeLinecap="round" />
        <path d={terminaisons} stroke={R.acc} strokeWidth={6} strokeLinecap="round" />
        <path d={spirale} stroke={R.metal} strokeWidth={6.6} strokeLinecap="round" />
        <path d={spirale} stroke={R.metalClair} strokeWidth={4} strokeLinecap="round" />
        <path d={spirale} stroke={lighten(R.metalClair, 60)} strokeWidth={1.3} strokeLinecap="round" transform="translate(-1 0)" />
        <path d={trous} stroke={couv.trait} strokeWidth={4.4} strokeLinecap="round" />
      </g>
    </g>
  );
}

/* -------------------------------------------------------------------------- */
/* Anglais : un casque et une bulle qui porte la voix                           */
/* -------------------------------------------------------------------------- */

function Anglais() {
  const coque = matiere(R.acc);
  const arceau = contour(R.metal, 30);
  const bars = [[119, 12], [133, 28], [147, 40], [161, 24], [175, 14]] as const;
  const barres = bars.filter(([x]) => x !== 147).map(([x, h]) => `M${x} ${92 - h / 2}v${h}`).join('');
  return (
    <g>
      <Sol cx={150} cy={172} rx={116} ry={8} />
      <path d="M72 128C66 38 234 38 228 128" fill="none" stroke={arceau} strokeWidth={13} strokeLinecap="round" />
      <path d="M72 128C66 38 234 38 228 128" fill="none" stroke={R.metalClair} strokeWidth={9.6} strokeLinecap="round" />
      <path d="M81 118C79 58 221 58 219 118" fill="none" stroke={lighten(R.metalClair, 60)} strokeWidth={2.4} strokeLinecap="round" />
      {[52, 204].map((x, i) => (
        <g key={x}>
          <rect x={x + 3} y={100} width={44} height={66} rx={20} fill={coque.creux} />
          <rect x={x} y={96} width={44} height={66} rx={20} fill={coque.base} stroke={coque.trait} strokeWidth={W} />
          <path d={i === 0 ? `M${x + 6} 130C${x + 6} 110 ${x + 14} 106 ${x + 24} 106` : `M${x + 6} 130C${x + 6} 110 ${x + 14} 106 ${x + 24} 106`} fill="none" stroke={coque.clair} strokeWidth={5.4} strokeLinecap="round" />
          <circle cx={x + 22} cy={134} r={8} fill={coque.ombre} />
          <rect x={i === 0 ? x + 36 : x - 4} y={106} width={12} height={46} rx={6} fill={R.stylo} />
        </g>
      ))}
      {/* la bulle : une feuille de papier, la voix dessinée en barres, la barre du milieu à l'accent */}
      <path d="M118 126L108 146L136 130Z" fill={R.feuilleOmbre} transform="translate(2 3)" />
      <rect x={106} y={66} width={92} height={62} rx={18} fill={R.feuilleOmbre} transform="translate(3 4)" />
      <path d="M118 126L108 146L136 130Z" fill={R.feuille} stroke={PAPIER_TRAIT} strokeWidth={W} strokeLinejoin="round" />
      <rect x={106} y={66} width={92} height={62} rx={18} fill={R.feuille} stroke={PAPIER_TRAIT} strokeWidth={W} />
      <path d="M116 129L110 142L132 130Z" fill={R.feuille} />
      <path d={barres} stroke={R.stylo} strokeWidth={6.4} strokeLinecap="round" fill="none" />
      <path d="M147 72v40" stroke={R.acc} strokeWidth={6.4} strokeLinecap="round" fill="none" />
      <Sparkle x={252} y={52} s={1.5} fill={R.lumiere} />
      <Sparkle x={46} y={62} s={1} fill={R.lumiere} />
    </g>
  );
}

/* -------------------------------------------------------------------------- */
/* Micro : la boîte à outils de l'enfant, ses outils qui dépassent              */
/* -------------------------------------------------------------------------- */

function Micro() {
  const rouge = matiere(R.rouge);
  return (
    <g>
      <Sol cx={150} cy={176} rx={124} ry={8} />
      {/* l'intérieur de la boîte, ouverte, vue d'en haut */}
      <path d="M54 98H246L262 122H38Z" fill={rouge.creux} stroke={rouge.trait} strokeWidth={W} strokeLinejoin="round" />
      {/* les outils : un tournevis à l'accent, un crayon, une règle */}
      <g transform="translate(92 124) rotate(-12)">
        <rect x={-3} y={-72} width={6} height={70} rx={2} fill={R.metalClair} stroke={contour(R.metal, 30)} strokeWidth={1.2} />
        <rect x={-9} y={-104} width={18} height={36} rx={8} fill={R.acc} stroke={R.accOmbre} strokeWidth={W} />
        <rect x={-6} y={-101} width={5} height={30} rx={2.5} fill={R.accClair} />
        <path d="M-3 -72h6" stroke={R.accOmbre} strokeWidth={2} />
      </g>
      <g transform="translate(152 124) rotate(3)">
        <rect x={-6} y={-84} width={12} height={84} fill={R.lumiere} stroke={contour(R.lumiere, 40)} strokeWidth={W} />
        <rect x={-6} y={-84} width={4} height={84} fill={lighten(R.lumiere, 40)} />
        <path d="M-6 -84L0 -100L6 -84Z" fill={R.bois} stroke={contour(R.bois, 40)} strokeWidth={1.2} strokeLinejoin="round" />
        <path d="M-2.4 -93L0 -100L2.4 -93Z" fill={R.stylo} />
      </g>
      <g transform="translate(208 124) rotate(11)">
        <rect x={-8} y={-86} width={16} height={86} rx={2} fill={R.feuille} stroke={PAPIER_TRAIT} strokeWidth={W} />
        <path d="M-8 -76h6M-8 -66h9M-8 -56h6M-8 -46h9M-8 -36h6M-8 -26h9" stroke={R.stylo} strokeWidth={1.6} strokeLinecap="round" />
      </g>
      {/* la face avant : trois valeurs, un liseré clair, deux rivets */}
      <path d="M38 122H262V164Q262 174 252 174H48Q38 174 38 164Z" fill={rouge.base} stroke={rouge.trait} strokeWidth={W} strokeLinejoin="round" />
      <rect x={38} y={122} width={224} height={9} fill={R.rougeClair} />
      <path d="M236 131H262V164Q262 174 252 174H236Z" fill={rouge.ombre} />
      <path d="M44 138V162" stroke={rouge.clair} strokeWidth={4} strokeLinecap="round" />
      <path d="M52 166h.01M248 166h.01" stroke={R.metalClair} strokeWidth={5} strokeLinecap="round" />
      <rect x={132} y={134} width={36} height={26} rx={6} fill={R.metalClair} stroke={contour(R.metal, 30)} strokeWidth={W} />
      <circle cx={150} cy={145} r={3.6} fill={R.stylo} />
      <path d="M150 147v7" stroke={R.stylo} strokeWidth={2} strokeLinecap="round" />
      <Gear x={92} y={152} r={11} teeth={8} color={R.metalClair} />
      <Sparkle x={262} y={62} s={1.5} fill={R.lumiere} />
      <Sparkle x={34} y={58} s={1} fill={R.lumiere} />
    </g>
  );
}

const DRAWINGS: Record<Exclude<ToolId, 'operations'>, () => ReactNode> = {
  tables: Tables,
  conversions: Conversions,
  geometrie: Geometrie,
  fractions: Fractions,
  droite: Droite,
  lecteur: Lecteur,
  conjugaison: Conjugaison,
  anglais: Anglais,
  globe: () => <g>
    <Sol cx={149} cy={180} rx={69} />
    <path d="M142 154h16v16l35 5v8h-86v-8l35-5z" fill={R.metal} />
    <g transform="rotate(22 150 88)">
      <path d="M150 9a79 79 0 0 0 0 158M150 9v158" stroke={R.metal} strokeWidth={6} fill="none" />
      <circle cx={150} cy={88} r={67} fill={R.objetBleu} stroke={R.mer4} strokeWidth={2} />
      <path d="m125 73 12-10 33 5 8 15 13 1-17 19-1 13-16 20-6-4-4-22-9-13-15-1-6-11zM130 58l6-12 9 2 10-10 16-6 15 5 16 15 7 12-11 5-9 10-13-17-20-11 5 11-14-6zM86 78l15 5 10 18-11 24-9-13-6-20z"
        fill={R.objetVert} stroke={R.feuille} strokeWidth={1.6} />
      <g fill="none" stroke={R.feuille} opacity=".6">
        <ellipse cx="150" cy="88" rx="39" ry="67" /><path d="M83 88h134M150 21v134M91 57q59 17 118 0M91 119q59-17 118 0" />
      </g>
    </g>
    <circle cx="158" cy="52" r="8" fill={R.acc} stroke={R.feuille} strokeWidth={3} />
  </g>,
  micro: Micro,
};

const NATURES_MORTES = {
  geometrie: 'trousse-geometrie',
  lecteur: 'lecteur',
  conjugaison: 'conjugaison',
  anglais: 'ecouteurs',
  micro: 'boite',
} as const;

function natureMorte(tool: ToolId) {
  return Object.hasOwn(NATURES_MORTES, tool) ? NATURES_MORTES[tool as keyof typeof NATURES_MORTES] : undefined;
}

/** La vignette d'un outil (300 × 200, affichée à ≈ 162 × 108). Décorative : le nom de l'outil est écrit à côté. */
export function ToolArt({ tool }: { tool: ToolId }) {
  // « Opérations posées » : l'étalon du directeur artistique, posé tel quel (son `data-outil` fait foi).
  if (tool === 'operations') return <OutilOperations className="h-full w-full" />;
  const Drawing = DRAWINGS[tool] ?? Micro;
  const planche = natureMorte(tool);
  return (
    <Decor kind="outil" viewBox="0 0 300 200" className="h-full w-full" data={{ 'data-tool': tool }}>
      {planche ? null : <EtudePeinte nom="bois" width={300} height={200} />}
      <Drawing />
      {planche ? <EtudePeinte nom={planche} width={300} height={200} /> : null}
    </Decor>
  );
}
