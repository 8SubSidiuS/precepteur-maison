/**
 * Les objets des jeux marins du Permis PC : les huit véhicules du quai, l'ancre de la colonne d'eau, le pont du ferry et ses emplacements.
 * Ce sont des PIÈCES DE JEU cliquables posées dans un décor peint (`sea.tsx`) : elles sont peintes elles aussi (K4 : dans une scène, un
 * objet est peint, jamais une icône `lucide-react`), à la manière de l'étalon (aplats mats à trois valeurs, contour fin de la teinte
 * d'ombre, ombre portée au sol), en rôles `--il-*` seulement (Soir = une nuit en mer : les rôles se retournent tout seuls).
 *
 * - véhicules (`VehicleArt`) : type `objet`, ≤ 60 éléments, de profil, tournés vers la droite, boîte de 80 × 48 ; ils portent des
 *   teintes d'objets (rouge, bleu, jaune, vert, blanc), jamais l'accent de l'enfant ni la palette d'un univers ;
 * - l'ancre (`AnchorArt`) : type `objet`, boîte de 48 × 56 ; posée, elle porte une pastille verte et une coche peintes (l'état se lit à la
 *   forme, R10) ;
 * - le pont (`DeckArt`) : type `outil` (une grille de formes de jeu), le plancher d'acier du ferry et ses rivets, sous les emplacements ;
 * - un emplacement (`BayArt`) : type `objet`, la place de stationnement peinte (cadre en tirets et repères d'angle) ; occupée, une coche.
 *
 * Aucun texte, aucun mouvement : l'animation (le ressort du véhicule posé, la descente de l'ancre) vient du jeu, sur l'enveloppe HTML.
 */

import { EtudePeinte } from '../atelier/Peinture';
import { Decor, Fin, Forme, R, Sol, clairDe, darken, f, lighten, mix, ombreDe, tonsDe, traitDe } from '../atelier';

const ROND = { strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

/* -------------------------------------------------------------------------- */
/* Pièces communes                                                              */
/* -------------------------------------------------------------------------- */

/** Le caoutchouc : un noir d'encre tiré vers la roche, pour qu'il se lise sur le quai clair comme sur la mer de nuit. */
const PNEU = mix(R.encre, 78, R.roche);
/** La vitre : un bleu d'eau clair (la mer du rôle `mer-1`, éclaircie d'écume). */
const VITRE = mix(R.mer1, 62, R.ecume);
const VITRE_OMBRE = mix(R.mer2, 60, R.ecume);

/** Une roue de profil : le pneu, la jante claire, le moyeu. Trois éléments. */
function Roue({ cx, cy = 36.4, r = 5 }: { cx: number; cy?: number; r?: number }) {
  return (
    <>
      <circle cx={cx} cy={cy} r={r} fill={PNEU} stroke={mix(R.encre, 40, R.roche)} strokeWidth={0.8} />
      <circle cx={cx} cy={cy} r={f(r * 0.52)} fill={R.metalClair} stroke={R.metal} strokeWidth={0.7} />
      <circle cx={cx} cy={cy} r={f(r * 0.17)} fill={R.metal} />
    </>
  );
}

/** Une vitre (un aplat de glace avec son reflet d'un trait) ; `d` est son contour. */
function Vitre({ d, reflet }: { d: string; reflet?: string }) {
  return (
    <>
      <path d={d} fill={VITRE} stroke={traitDe(R.mer2)} strokeWidth={0.7} {...ROND} />
      {reflet ? <path d={reflet} fill="none" stroke={R.ecume} strokeWidth={1.1} strokeLinecap="round" /> : null}
    </>
  );
}

/** Un trait de lumière le long d'un arête haute (la lumière vient d'en haut à gauche, R1). */
const Lumiere = ({ d, couleur }: { d: string; couleur: string }) => <path d={d} fill="none" stroke={lighten(couleur, 42)} strokeWidth={1.1} strokeLinecap="round" />;

/** Un phare avant (lumière du jour, plus chaud la nuit) et un feu arrière. */
const Avant = ({ d }: { d: string }) => <path d={d} fill={R.lumiere} stroke={traitDe(R.lumiere)} strokeWidth={0.5} />;
const Arriere = ({ d }: { d: string }) => <path d={d} fill={R.rouge} stroke={traitDe(R.rouge)} strokeWidth={0.5} />;

/* -------------------------------------------------------------------------- */
/* Les huit véhicules (profil, tournés vers la droite, sol à y = 42,4)          */
/* -------------------------------------------------------------------------- */

function Voiture() {
  const couleur = R.rouge;
  const carrosserie = 'M5 34.6V29.6Q5 27.6 7.4 27L18.6 25Q22 24.4 23.6 22L28 16.6Q29.4 15 31.6 15H47Q49.6 15 51.6 17L58 24.4L69.6 26.4Q74.6 27.4 74.6 31.6V34.6Z';
  return (
    <>
      <Sol cx={40} cy={42.6} rx={34} ry={2.6} />
      <Forme d={carrosserie} couleur={couleur} ombre="M5 31.6H74.6V34.6H5Z" />
      <Lumiere couleur={couleur} d="M8 27.4L18.8 25.4M52.4 18.2L58.4 24.8L69.4 26.8" />
      <Vitre d="M38.4 17.6H31.6Q30.4 17.6 29.6 18.8L26 24.2H38.4Z" reflet="M31.6 19.2H35" />
      <Vitre d="M41.2 17.6H47Q48.4 17.6 49.6 18.8L55.4 24.2H41.2Z" reflet="M43 19.2H46.2" />
      <path d="M39.8 17.8V33" stroke={traitDe(couleur)} strokeWidth={0.8} fill="none" />
      <path d="M44 27.4H47.4" stroke={darken(couleur, 40)} strokeWidth={1.2} strokeLinecap="round" />
      <Avant d="M71 28.4H74.6V30.8H71Z" />
      <Arriere d="M5 28.2H7.2V30.8H5Z" />
      <Roue cx={19} />
      <Roue cx={61} />
    </>
  );
}

function Citadine() {
  const couleur = R.objetBleu;
  const carrosserie = 'M10 34.6V27.4Q10 25.4 12.2 24.8L21 22.8L24 17.2Q25 15.4 27.4 15.4H46.8Q49 15.4 50.2 17.2L54.4 23.4L63 25Q69 26 69 30.6V34.6Z';
  return (
    <>
      <Sol cx={40} cy={42.6} rx={30} ry={2.6} />
      <Forme d={carrosserie} couleur={couleur} ombre="M10 31.6H69V34.6H10Z" />
      <Lumiere couleur={couleur} d="M12.4 25L21.2 23M50.2 18L54.6 24L63 25.6" />
      <Vitre d="M37.6 17.8H28.6Q27.4 17.8 26.6 19.2L23.8 22.8H37.6Z" reflet="M29 19.4H33" />
      <Vitre d="M40.4 17.8H46.2Q47.6 17.8 48.6 19.2L52.4 23.2H40.4Z" reflet="M42 19.4H45" />
      <path d="M39 17.8V32" stroke={traitDe(couleur)} strokeWidth={0.8} fill="none" />
      <Avant d="M65.8 27.6H69V29.8H65.8Z" />
      <Arriere d="M10 27.4H12V29.8H10Z" />
      <Roue cx={21} />
      <Roue cx={57} />
    </>
  );
}

function Bus() {
  const couleur = mix(R.lumiere, 78, R.bois);
  const carrosserie = 'M4 34.6V15.6Q4 13 6.6 13H66Q70 13 72 16L75.6 26Q76.4 28 76.4 30V34.6Z';
  const vitres = [9, 20, 31, 42].map((x) => `M${x} 17H${x + 8.6}V25H${x}Z`).join('');
  return (
    <>
      <Sol cx={40} cy={42.6} rx={36} ry={2.6} />
      <Forme d={carrosserie} couleur={couleur} ombre="M4 31H76.4V34.6H4Z" />
      <Lumiere couleur={couleur} d="M6.6 13.4H66" />
      <path d={vitres} fill={VITRE} stroke={traitDe(R.mer2)} strokeWidth={0.7} strokeLinejoin="round" />
      <path d="M60 17H65.4Q66.8 17 67.8 18.4L72 25H60Z" fill={VITRE} stroke={traitDe(R.mer2)} strokeWidth={0.7} strokeLinejoin="round" />
      <path d="M52 16.6V33.8" stroke={traitDe(couleur)} strokeWidth={0.9} fill="none" />
      <path d="M52 17H58.6V25H52Z" fill={VITRE_OMBRE} stroke={traitDe(R.mer2)} strokeWidth={0.7} strokeLinejoin="round" />
      <Avant d="M73.2 27.2H76.2V29.6H73.2Z" />
      <Arriere d="M4 27.2H6V29.6H4Z" />
      <Roue cx={17} r={5.4} />
      <Roue cx={58} r={5.4} />
    </>
  );
}

function Camion() {
  const cabine = R.objetVert;
  const caisse = R.mur;
  return (
    <>
      <Sol cx={40} cy={42.6} rx={37} ry={2.6} />
      {/* la caisse : une boîte claire en trois valeurs, ses portes */}
      <Forme d="M3 11H49V34.6H3Z" couleur={caisse} ombre="M40 11H49V34.6H40Z" clair="M3 11H8V34.6H3Z" />
      <path d="M25 12V34M14 12V34" stroke={traitDe(R.murOmbre)} strokeWidth={0.8} fill="none" />
      {/* la cabine, vers la droite */}
      <Forme d="M50 34.6V21Q50 18.8 52.4 18.2L60 16.2Q62.6 15.6 64.4 17.6L70.8 24.6Q74.6 26 75.4 29.4V34.6Z" couleur={cabine} ombre="M50 31H75.4V34.6H50Z" />
      <Vitre d="M55 20H60.4L66.2 26H55Z" reflet="M56.6 21.6H59" />
      <Avant d="M72.6 28.6H75.4V30.8H72.6Z" />
      {/* le châssis, les trois roues (deux jumelées à l'arrière) */}
      <path d="M3 34.6H75.4V37H3Z" fill={mix(R.metal, 60, R.encre)} />
      <Roue cx={12} />
      <Roue cx={23} />
      <Roue cx={63} />
    </>
  );
}

function CampingCar() {
  const couleur = mix(R.lumiere, 22, R.mur);
  const carrosserie = 'M4 34.6V16Q4 12.4 7.4 12.4H56Q62 12.4 66 17L73 25.6Q76 27.4 76 31V34.6Z';
  return (
    <>
      <Sol cx={40} cy={42.6} rx={36} ry={2.6} />
      <Forme d={carrosserie} couleur={couleur} ombre="M4 31.4H76V34.6H4Z" />
      {/* la bande bleue le long de la caisse, comme sur les vrais */}
      <path d="M4 26.4H72L76 28.8V31.4H4Z" fill={R.objetBleu} />
      <Lumiere couleur={couleur} d="M7.4 12.8H56" />
      <path d="M10 16.6H24V24H10ZM28 16.6H40V24H28Z" fill={VITRE} stroke={traitDe(R.mer2)} strokeWidth={0.7} strokeLinejoin="round" />
      <Vitre d="M56 16.6H59.6L68.6 25H56Z" />
      <path d="M17 10.2H29V12.4H17Z" fill={R.metalClair} stroke={R.metal} strokeWidth={0.6} />
      <path d="M44 17V25M44 17H52V25H44Z" fill={mix(R.bois, 36, couleur)} stroke={traitDe(couleur)} strokeWidth={0.7} strokeLinejoin="round" />
      <Avant d="M73.4 27.6H76V29.6H73.4Z" />
      <Arriere d="M4 27.6H6V29.6H4Z" />
      <Roue cx={19} />
      <Roue cx={60} />
    </>
  );
}

function Tracteur() {
  const t = tonsDe(R.vert);
  return (
    <>
      <Sol cx={40} cy={42.6} rx={36} ry={2.6} />
      {/* le pot d'échappement */}
      <path d="M62 22V10" stroke={traitDe(R.metal)} strokeWidth={4} strokeLinecap="round" fill="none" />
      <path d="M62 22V10" stroke={R.metal} strokeWidth={2.4} strokeLinecap="round" fill="none" />
      {/* le capot, puis la cabine */}
      <Forme d="M38 22H70Q74.2 22 75 25.6L75.6 32.4H38Z" couleur={t.base} ombre="M38 29.4H75.6V32.4H38Z" clair="M38 22H58V25H38Z" />
      <Forme d="M14 9H35Q37.4 9 37.4 11.4V32H11.4V11.4Q11.4 9 14 9Z" couleur={t.base} ombre="M29 9H37.4V32H29Z" />
      <Vitre d="M15.4 12.6H33.6V24H15.4Z" reflet="M17.4 14.4H22" />
      <path d="M72 26.6H75.2V29H72Z" fill={R.lumiere} stroke={traitDe(R.lumiere)} strokeWidth={0.5} />
      {/* la grande roue arrière et la petite roue avant, à crampons */}
      <circle cx={25} cy={31.4} r={11} fill={PNEU} stroke={mix(R.encre, 40, R.roche)} strokeWidth={0.8} />
      <circle cx={25} cy={31.4} r={5.6} fill={mix(R.rouge, 70, R.terre)} stroke={traitDe(R.rouge)} strokeWidth={0.7} />
      <circle cx={25} cy={31.4} r={1.8} fill={R.metal} />
      <Fin>
        <path d="M25 20.4V22.4M25 40.4V42.4M14 31.4H16M34 31.4H36M17.2 23.6L18.6 25M31.4 37.8L32.8 39.2M17.2 39.2L18.6 37.8M31.4 25L32.8 23.6" stroke={mix(R.encre, 40, R.roche)} strokeWidth={1.4} strokeLinecap="round" fill="none" />
      </Fin>
      <Roue cx={62} cy={36.2} r={6.2} />
    </>
  );
}

function Velo() {
  const cadre = R.rouge;
  const trait = traitDe(R.rouge);
  return (
    <>
      <Sol cx={40} cy={42.6} rx={28} ry={2.2} />
      {/* deux roues fines : un pneu, une jante */}
      <circle cx={19} cy={33.4} r={9} fill="none" stroke={PNEU} strokeWidth={2.6} />
      <circle cx={61} cy={33.4} r={9} fill="none" stroke={PNEU} strokeWidth={2.6} />
      <circle cx={19} cy={33.4} r={7.4} fill="none" stroke={R.metalClair} strokeWidth={0.8} />
      <circle cx={61} cy={33.4} r={7.4} fill="none" stroke={R.metalClair} strokeWidth={0.8} />
      <Fin>
        <path d="M19 26V40.8M11.6 33.4H26.4M61 26V40.8M53.6 33.4H68.4" stroke={R.metalClair} strokeWidth={0.7} fill="none" />
      </Fin>
      {/* le cadre : un contour d'ombre, puis la couleur, puis la lumière */}
      <path d="M19 33.4L31 18.4H49L61 33.4M31 18.4L39 33.4H19M49 18.4L39 33.4" stroke={trait} strokeWidth={4} {...ROND} fill="none" />
      <path d="M19 33.4L31 18.4H49L61 33.4M31 18.4L39 33.4H19M49 18.4L39 33.4" stroke={cadre} strokeWidth={2.4} {...ROND} fill="none" />
      <path d="M31.4 18.2H48.6" stroke={lighten(cadre, 42)} strokeWidth={0.9} strokeLinecap="round" />
      {/* la selle, le guidon, le pédalier */}
      <path d="M26.6 15.4H34.6" stroke={traitDe(R.encre)} strokeWidth={3.6} strokeLinecap="round" />
      <path d="M26.6 15.4H34.6" stroke={mix(R.encre, 70, R.roche)} strokeWidth={2.2} strokeLinecap="round" />
      <path d="M49 18.4L51.4 12H56" stroke={R.metal} strokeWidth={2} {...ROND} fill="none" />
      <circle cx={39} cy={33.4} r={3.2} fill={R.metalClair} stroke={R.metal} strokeWidth={0.8} />
      <path d="M39 33.4L41.4 38" stroke={R.metal} strokeWidth={2} strokeLinecap="round" />
    </>
  );
}

function Ambulance() {
  const couleur = R.mur;
  const carrosserie = 'M4 34.6V16Q4 13 7 13H56Q61 13 63.4 15.8L72 25.2Q76 27 76 30.4V34.6Z';
  return (
    <>
      <Sol cx={40} cy={42.6} rx={36} ry={2.6} />
      {/* le gyrophare : un bloc bleu sur le toit */}
      <path d="M30 9.6H42V13H30Z" fill={R.objetBleu} stroke={traitDe(R.objetBleu)} strokeWidth={0.7} strokeLinejoin="round" />
      <Forme d={carrosserie} couleur={couleur} ombre="M4 31.4H76V34.6H4Z" />
      <path d="M4 25.4H72.6L76 27.4V30.4H4Z" fill={R.rouge} />
      {/* la croix de secours, rouge sur le côté blanc */}
      <path d="M20.6 15.6H25.4V18.8H28.6V23.6H25.4V26.8H20.6V23.6H17.4V18.8H20.6Z" fill={R.rouge} stroke={traitDe(R.rouge)} strokeWidth={0.7} strokeLinejoin="round" transform="translate(0 -1.6)" />
      <Vitre d="M58 16.6H61Q62 16.6 62.8 17.6L69.4 24.2H58Z" reflet="M59.8 18.2H61" />
      <path d="M48 15V33.4" stroke={traitDe(R.murOmbre)} strokeWidth={0.8} fill="none" />
      <Avant d="M73.4 27.6H76V29.2H73.4Z" />
      <Arriere d="M4 27.6H6V29.2H4Z" />
      <Roue cx={19} />
      <Roue cx={61} />
    </>
  );
}

const VEHICULES = {
  voiture: Voiture,
  citadine: Citadine,
  bus: Bus,
  camion: Camion,
  camping: CampingCar,
  tracteur: Tracteur,
  velo: Velo,
  ambulance: Ambulance,
} as const;

export type VehicleId = keyof typeof VEHICULES;
export const VEHICLE_IDS = Object.keys(VEHICULES) as VehicleId[];

/** Un véhicule de profil, tourné vers la droite (décoratif : son nom est écrit à côté). Boîte de 80 × 48 ; `size` = sa largeur en px. */
export function VehicleArt({ id, size, className }: { id: VehicleId; size?: number; className?: string }) {
  const Dessin = VEHICULES[id];
  return (
    <Decor kind="objet" viewBox="0 0 80 48" width={size} height={size === undefined ? undefined : Math.round(size * 6) / 10} className={className} data={{ 'data-vehicule': id }}>
      <ellipse cx={40} cy={42.5} rx={31} ry={2} fill={mix(R.metalClair, 35, R.rocheOmbre)} />
      <EtudePeinte nom={id} x={3} y={3} width={74} height={39} preserveAspectRatio="xMidYMax meet"><Dessin /></EtudePeinte>
    </Decor>
  );
}

/* -------------------------------------------------------------------------- */
/* L'ancre                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * L'ancre de la colonne d'eau : l'organeau (l'anneau), la verge, le jas, les bras courbes et leurs pattes, en fer à trois valeurs. Boîte de
 * 48 × 56. Posée sur la ligne verte, elle gagne une pastille verte et une coche : le changement se lit à la forme (R10), pas à la seule couleur.
 */
export function AnchorArt({ posee = false, size, className }: { posee?: boolean; size?: number; className?: string }) {
  const fer = mix(R.metal, 40, R.metalClair);
  const contour = traitDe(R.metal);
  const trace = (d: string, largeur: number, couleur: string, extra?: object) => <path d={d} fill="none" stroke={couleur} strokeWidth={largeur} {...ROND} {...extra} />;
  const verge = 'M24 12.4V44';
  const jas = 'M15 18.4H33';
  const bras = 'M9 37Q9 49.4 24 49.4Q39 49.4 39 37';
  return (
    <Decor kind="objet" viewBox="0 0 48 56" width={size} height={size === undefined ? undefined : Math.round((size * 560) / 48) / 10} className={className} data={{ 'data-ancre': posee ? 'posee' : 'en-route' }}>
      <EtudePeinte nom="ancre" x={3} y={1} width={42} height={51} preserveAspectRatio="none">
        {/* l'organeau, la verge, le jas, les bras : le contour d'ombre d'abord, puis le fer */}
        {trace('M24 2.6A4.8 4.8 0 1 1 24 12.2A4.8 4.8 0 1 1 24 2.6', 4.6, contour)}
        {trace(verge, 5.6, contour)}
        {trace(jas, 4.6, contour)}
        {trace(bras, 5.6, contour)}
        {trace('M24 2.6A4.8 4.8 0 1 1 24 12.2A4.8 4.8 0 1 1 24 2.6', 2.6, fer)}
        {trace(verge, 3.6, fer)}
        {trace(jas, 2.6, fer)}
        {trace(bras, 3.6, fer)}
        {/* les pattes (deux triangles) */}
        <path d="M3.4 33.6L12.4 31.4L10.2 42.6Z" fill={fer} stroke={contour} strokeWidth={0.9} {...ROND} />
        <path d="M44.6 33.6L35.6 31.4L37.8 42.6Z" fill={ombreDe(fer)} stroke={contour} strokeWidth={0.9} {...ROND} />
        {/* la lumière, en haut à gauche de chaque pièce */}
        {trace('M22.4 14.6V42', 1.1, clairDe(R.metalClair))}
        {trace('M16 17.6H31', 0.9, clairDe(R.metalClair))}
        {trace('M10.4 36.6Q10.8 43.6 16 46.4', 1, clairDe(R.metalClair))}
        <path d="M5 34.4L10.4 33.2L9.6 36Z" fill={clairDe(R.metalClair)} />
      </EtudePeinte>
      {posee ? (
        <g data-etat="posee">
          <ellipse cx={24} cy={52.4} rx={20} ry={3.2} fill="none" stroke={R.ecume} strokeWidth={1.4} />
          <circle cx={39.4} cy={11.6} r={7.6} fill={R.vert} stroke={R.mur} strokeWidth={1.4} />
          <path d="M35.6 11.8L38.4 14.6L43.2 8.8" fill="none" stroke={R.mur} strokeWidth={2.2} {...ROND} />
        </g>
      ) : null}
    </Decor>
  );
}

/* -------------------------------------------------------------------------- */
/* Le pont du ferry et ses emplacements                                         */
/* -------------------------------------------------------------------------- */

/**
 * Le plancher d'acier du pont : une tôle bleu-gris, ses joints, ses rivets, une ligne jaune de sécurité tout autour. Il remplit la grille
 * des emplacements (`absolute inset-0`) et se rogne sans se déformer (`slice`) ; le bord bas est arrondi par l'enveloppe HTML.
 * Type `outil` (une grille de formes de jeu) ; décor fixe, jamais cliquable.
 */
export function DeckArt({ className }: { className?: string }) {
  const tole = mix(R.metal, 46, R.mer3);
  const clair = mix(R.metalClair, 28, tole);
  const joints: string[] = [];
  const rivets: string[] = [];
  for (let i = 1; i < 4; i += 1) joints.push(`M${i * 100} 4V156`);
  for (let j = 1; j < 3; j += 1) joints.push(`M4 ${j * 52}H396`);
  for (let i = 0; i < 4; i += 1) for (let j = 0; j < 3; j += 1) for (const [dx, dy] of [[10, 10], [90, 10], [10, 42], [90, 42]] as const) rivets.push(`M${f(i * 100 + dx)} ${f(j * 52 + dy)}h.01`);
  return (
    <Decor kind="outil" viewBox="0 0 400 160" preserveAspectRatio="xMidYMid slice" className={className} data={{ 'data-pont': 'acier' }}>
      <rect x={0} y={0} width={400} height={160} fill={tole} />
      <rect x={0} y={0} width={400} height={6} fill={clair} />
      <rect x={0} y={154} width={400} height={6} fill={darken(tole, 24)} />
      <EtudePeinte nom="pont-acier" width={400} height={160} opacity={0.84}>
        <path d={joints.join('')} stroke={darken(tole, 22)} strokeWidth={1.6} fill="none" />
        <path d={joints.join('')} stroke={lighten(tole, 20)} strokeWidth={0.8} fill="none" transform="translate(1.2 1.2)" />
        <Fin>
          <path d={rivets.join('')} stroke={lighten(tole, 34)} strokeWidth={3.4} strokeLinecap="round" fill="none" />
        </Fin>
      </EtudePeinte>
      {/* la ligne jaune de sécurité, en tirets, tout autour du pont */}
      <rect x={5} y={5} width={390} height={150} rx={4} fill="none" stroke={R.lumiere} strokeWidth={2.2} strokeDasharray="14 9" />
    </Decor>
  );
}

/**
 * Un emplacement du pont : la place de stationnement peinte (cadre en tirets blancs, quatre repères d'angle). Occupé, la peinture passe au vert
 * et une coche se pose dans l'angle : l'état se lit à la forme. Boîte de 64 × 64 étirée sur le bouton (`none`) : les traits restent d'épaisseur
 * constante (`non-scaling-stroke`), la forme ne s'écrase pas.
 */
export function BayArt({ occupee = false, className }: { occupee?: boolean; className?: string }) {
  const ns = { vectorEffect: 'non-scaling-stroke' } as const;
  const peinture = occupee ? lighten(R.vert, 46) : R.mur;
  return (
    <Decor kind="objet" viewBox="0 0 64 64" preserveAspectRatio="none" className={className} data={{ 'data-baie': occupee ? 'occupee' : 'libre' }}>
      <rect {...ns} x={3} y={3} width={58} height={58} rx={4} fill="none" stroke={peinture} strokeWidth={2} strokeDasharray={occupee ? undefined : '6 5'} />
      <path {...ns} d="M3 14V3H14M50 3H61V14M61 50V61H50M14 61H3V50" fill="none" stroke={peinture} strokeWidth={3.4} strokeLinecap="round" strokeLinejoin="round" />
    </Decor>
  );
}

/** Une coche peinte dans une pastille verte : posée sur un emplacement occupé (boîte de 24 × 24). */
export function CheckBadge({ className }: { className?: string }) {
  return (
    <Decor kind="objet" viewBox="0 0 24 24" className={className} data={{ 'data-coche': 'oui' }}>
      <circle cx={12} cy={12} r={10.4} fill={R.vert} stroke={R.mur} strokeWidth={1.6} />
      <path d="M7 12.4L10.6 16L17.2 8.4" fill="none" stroke={R.mur} strokeWidth={2.6} {...ROND} />
    </Decor>
  );
}

