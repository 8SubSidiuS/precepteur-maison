/**
 * Les douze objets-indices posés des vignettes du Hors-piste : huit dossiers du Détective, quatre ateliers du Studio.
 * Un seul sujet par vignette, lisible sans légende à 147 px comme à 323 px ; une seule lumière (en haut à gauche) ; trois valeurs par
 * volume, un contour fin de la teinte d'ombre, une ombre posée à droite. Rien que des rôles (`R`) : la teinte du dossier arrive par
 * `--il-mat` (voir `DecorVignette`), jamais une couleur écrite. Aucun texte : les bulles sont griffonnées, la règle n'a que des traits.
 *
 * Chaque composant se dessine dans la boîte 120 × 90 du cadre commun (`CadreVignette`, dans le kit `atelier`).
 */

import type { ReactNode } from 'react';
import {
  Astre,
  Boite,
  Bulle,
  cheminCoeur,
  coin,
  Crayon,
  darken,
  Defs,
  Engrenage,
  Etoiles,
  Fin,
  Forme,
  gerbe,
  hasard,
  Jour,
  lighten,
  Lointain,
  Loupe,
  mix,
  mouettes,
  Nuage,
  Ombre,
  Phare as PhareDuKit,
  points,
  R,
  rugueux,
  solDe,
  tonsDe,
  traitDe,
  useIdLocal,
} from '@/ui/illustrations/atelier';
import { RobotFigure } from './Robot';

const ROND = { strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const aucun = 'none';
/** L'acier des objets posés : entre le métal sombre et le métal clair, pour qu'il se lise sur le fond de la nuit comme du jour (R3). */
const ACIER = mix(R.metalClair, 46, R.metal);

/* -------------------------------------------------------------------------- */
/* Les huit dossiers du Détective                                              */
/* -------------------------------------------------------------------------- */

/** Chasse au bluff : une bulle dont une ligne sonne faux (une ondulation rouge sous le surligneur), et la loupe qui la repère. */
function ArtBluff() {
  const sol = solDe();
  return (
    <g>
      <Ombre cx={56} cy={81} rx={34} sur={sol} />
      <Crayon x={14} y={82} rot={-3} longueur={34} />
      <Bulle x={9} y={11} w={76} h={40} queue={12} />
      <path d="M17 20H44" stroke={mix(R.trait, 50, R.feuille)} strokeWidth={2.4} {...ROND} fill={aucun} />
      <rect x={15} y={26} width={64} height={10} rx={5} fill={R.surligneur} />
      <path d="M18 31q3-3.8 6 0t6 0t6 0t6 0t6 0t6 0t6 0t6 0t6 0t6 0" stroke={R.rouge} strokeWidth={1.8} {...ROND} fill={aucun} />
      <path d="M17 43H39" stroke={mix(R.trait, 38, R.feuille)} strokeWidth={2.4} {...ROND} fill={aucun} />
      <Loupe cx={86} cy={42} r={15} couleur={R.mat}>
        <path d="M76 43q3.4-5.4 6.8 0t6.8 0t6.8 0" stroke={R.rouge} strokeWidth={2.9} {...ROND} fill={aucun} />
        <path d="M77.6 49.4H94.4M79 36.4H93" stroke={mix(R.trait, 40, R.feuille)} strokeWidth={1.6} strokeLinecap="round" fill={aucun} />
      </Loupe>
      <Fin niveau={2}>
        <path d="M93.4 9.6l-3-2.4M92.4 15.6l-3.6 .6M95 22l-2.4 2.6" stroke={traitDe(R.lumiere)} strokeWidth={1.4} strokeLinecap="round" fill={aucun} />
      </Fin>
      <circle cx={104} cy={15} r={8.4} fill={R.lumiere} stroke={traitDe(R.lumiere)} strokeWidth={0.9} />
      <path d="M99.6 11.6A5.6 5.6 0 0 1 103 9.6" stroke={lighten(R.lumiere, 55)} strokeWidth={1.2} strokeLinecap="round" fill={aucun} />
      <path d="M104 10.8V16" stroke={R.capEncre} strokeWidth={2.6} {...ROND} fill={aucun} />
      <circle cx={104} cy={20.4} r={1.4} fill={R.capEncre} />
    </g>
  );
}

/** À vue de nez : un grand œil attentif, un sourcil complice, au-dessus d'une règle. On estime avant de calculer. */
/** Les rayons de l'iris : douze traits fins entre la pupille et le bord (un seul tracé). */
const RAYONS_IRIS = Array.from({ length: 14 }, (_, i) => {
  const a = (i / 14) * Math.PI * 2 + 0.2;
  return `M${(60.4 + Math.cos(a) * 7.4).toFixed(1)} ${(34 + Math.sin(a) * 7.4).toFixed(1)}L${(60 + Math.cos(a) * 11.6).toFixed(1)} ${(33.4 + Math.sin(a) * 11.6).toFixed(1)}`;
}).join('');

function ArtNez() {
  const mat = tonsDe(R.mat);
  const regle = mix(R.surligneur, 66, R.bois);
  const graduations: string[] = [];
  for (let i = 0; i < 24; i += 1) graduations.push(`M${(19.4 + i * 3.7).toFixed(1)} 64.2v${i % 5 === 0 ? 7 : i % 5 === 2 || i % 5 === 3 ? 3 : 4.6}`);
  const oeil = 'M17 34C33 12 87 12 103 34C87 54 33 54 17 34Z';
  return (
    <g>
      <Ombre cx={58} cy={82} rx={46} sur={solDe()} />
      <path d={oeil} fill={R.feuille} stroke={traitDe(R.feuilleOmbre)} strokeWidth={0.9} {...ROND} />
      <circle cx={60.6} cy={34} r={13.4} fill={mat.ombre} />
      <circle cx={60} cy={33.4} r={12.4} fill={mat.base} />
      <Fin niveau={2}>
        <path d={RAYONS_IRIS} stroke={mat.ombre} strokeWidth={0.9} strokeLinecap="round" fill={aucun} />
      </Fin>
      <path d="M50 30.4A11 11 0 0 1 60 22.6" stroke={mat.clair} strokeWidth={2.8} strokeLinecap="round" fill={aucun} />
      <circle cx={60.4} cy={34} r={6.2} fill={R.capEncre} />
      <circle cx={56.4} cy={29.6} r={2.8} fill={R.feuille} />
      <path d="M17.6 34Q22.6 30.6 25 34Q22.6 37.6 17.6 34Z" fill={R.rougeClair} />
      <path d="M17 34C33 12 87 12 103 34C87 18 33 18 17 34Z" fill={R.feuilleOmbre} />
      <path d="M17 34C33 12 87 12 103 34" stroke={R.stylo} strokeWidth={2.2} {...ROND} fill={aucun} />
      <path d="M28 12.4Q58 3 93 9.6" stroke={R.stylo} strokeWidth={3} {...ROND} fill={aucun} />
      <Fin niveau={2}>
        <path d="M36 21L32 15.6M60 17.6V11.6M84 21L88 15.6" stroke={R.stylo} strokeWidth={1.6} strokeLinecap="round" fill={aucun} />
      </Fin>
      <Fin niveau={2}>
        <path d="M60 50V61" stroke={R.stylo} strokeWidth={1.2} strokeLinecap="round" strokeDasharray="0.1 3" fill={aucun} />
      </Fin>
      <Crayon x={56} y={83.6} rot={-2} longueur={30} />
      <g transform="rotate(-2.4 60 70)">
        <Boite x={13} y={63} w={94} h={15} r={2.6} couleur={regle} />
        <path d={graduations.join('')} stroke={R.capEncre} strokeWidth={0.9} strokeLinecap="round" fill={aucun} />
      </g>
    </g>
  );
}

/** Le robot béni-oui-oui : le même compagnon que dans le dossier (`Robot`), posé sur la table. */
function ArtRobot() {
  return (
    <g>
      <Ombre cx={60} cy={82} rx={30} sur={solDe()} />
      <g transform="translate(18 3.4) scale(0.7)">
        <RobotFigure humeur="flatteur" />
      </g>
      <path d={cheminCoeur(98, 24, 4.6)} fill={R.rougeClair} stroke={traitDe(R.rouge)} strokeWidth={0.8} {...ROND} />
      <path d={cheminCoeur(106, 40, 2.8)} fill={R.rougeClair} stroke={traitDe(R.rouge)} strokeWidth={0.7} {...ROND} />
      <path d={cheminCoeur(18, 62, 3.2)} fill={R.rougeClair} stroke={traitDe(R.rouge)} strokeWidth={0.7} {...ROND} />
    </g>
  );
}

/** Les trois phares : trois tours de hauteurs différentes (celle du kit), leurs faisceaux, la mer. Le Soir allume les trois. */
function ArtPhares() {
  const mer = mix(R.mer2, 70, R.papier);
  return (
    <g>
      <Defs noms={['faisceau', 'lueur', 'halo']} />
      <Astre cx={14} cy={14} r={5.4} halo={26} graine={6} />
      <Etoiles w={120} hauteur={40} nombre={18} graine={9} />
      <Jour>
        <Fin>
          <path d={mouettes([[44, 18, 1.3], [88, 9, 1.1], [106, 26, 0.9]])} stroke={R.stylo} strokeWidth={0.9} strokeLinecap="round" fill={aucun} />
        </Fin>
      </Jour>
      <path d="M-4 64Q14 60 32 64T70 63T124 62V96H-4Z" fill={mix(R.mer1, 78, R.papier)} />
      <path d="M-4 71Q22 67 44 71T88 70T124 69V96H-4Z" fill={mer} />
      <path d="M-4 80Q26 77 52 80T100 79T124 78V96H-4Z" fill={mix(R.mer3, 80, R.mer2)} />
      <PhareDuKit x={21} y={67} s={0.34} allume brume={0.22} graine={2} />
      <PhareDuKit x={99} y={68} s={0.4} allume brume={0.12} graine={3} />
      <PhareDuKit x={60} y={74} s={0.52} allume brume={0.01} graine={1} />
      <path d="M4 82.4h12M20 85h16M70 84.4h11M92 82h14M44 86.6h10" stroke={R.ecume} strokeWidth={1.4} strokeLinecap="round" fill={aucun} />
    </g>
  );
}

/** La fabrique du magicien : un haut-de-forme d'où sortent deux oreilles de lapin, une baguette, des étoiles. */
function ArtMagicien() {
  const chapeau = tonsDe(R.mat);
  const oreille = (d: string, dedans: string) => (
    <>
      <path d={d} fill={R.feuille} stroke={traitDe(R.feuilleOmbre)} strokeWidth={0.9} {...ROND} />
      <path d={dedans} fill={R.rougeClair} />
    </>
  );
  return (
    <g>
      <Ombre cx={58} cy={80} rx={38} sur={solDe()} />
      {/* le bord, son épaisseur, puis le corps du chapeau */}
      <ellipse cx={58} cy={73.6} rx={35} ry={8.4} fill={chapeau.creux} />
      <ellipse cx={58} cy={71.2} rx={35} ry={8.4} fill={chapeau.base} stroke={traitDe(R.mat)} strokeWidth={0.9} />
      <path d="M24 71.6C32 74 84 74 92 71.6" stroke={chapeau.clair} strokeWidth={1.2} strokeLinecap="round" fill={aucun} />
      <path d="M38.4 26C36.4 40 33.6 56 32.4 69A26 6.6 0 0 0 83.6 69C82.4 56 79.6 40 77.6 26Z" fill={chapeau.base} stroke={traitDe(R.mat)} strokeWidth={0.9} {...ROND} />
      <path d="M38.4 26C36.4 40 33.6 56 32.4 69A26 6.6 0 0 0 40.6 73.6C40.6 58 42.4 40 45 26Z" fill={chapeau.clair} />
      <path d="M71 26C73.4 40 76 56 76.8 74.2A26 6.6 0 0 0 83.6 69C82.4 56 79.6 40 77.6 26Z" fill={chapeau.ombre} />
      <path d="M33.4 56.6Q58 64.6 82.6 56.6L83.4 63.4Q58 71.6 32.6 63.4Z" fill={R.lumiere} stroke={traitDe(R.lumiere)} strokeWidth={0.8} {...ROND} />
      <path d="M34.6 58.4Q46 62 56 62.4" stroke={lighten(R.lumiere, 50)} strokeWidth={1.2} strokeLinecap="round" fill={aucun} />
      <path d={gerbe([[58, 62.2, 3.6]])} fill={R.feuille} stroke={traitDe(R.lumiere)} strokeWidth={0.5} />
      <path d="M42.4 31Q40.4 44 38.6 55" stroke={lighten(R.mat, 62)} strokeWidth={1.6} strokeLinecap="round" fill={aucun} />
      {/* l'ouverture, les oreilles qui en sortent, la lèvre avant */}
      <ellipse cx={58} cy={26} rx={20.4} ry={5.6} fill={chapeau.creux} stroke={traitDe(R.mat)} strokeWidth={0.9} />
      {oreille('M49 26C43 17 42 9 46.6 6.4C51.4 5.4 54.6 14 54 26Z', 'M48.6 23C45.6 16.4 45.6 11 47.4 9.4C49.6 9.6 51 15 51.4 23Z')}
      {oreille('M62.4 26C61.2 15 64 8 68.4 7.6C73 9.4 71 17 69.4 26Z', 'M64.4 23C64 15.8 65.6 11 67.6 10.4C69 12 68.4 18 67.4 23Z')}
      <path d="M38.2 26.6A20.4 5.6 0 0 0 77.8 26.6" stroke={chapeau.base} strokeWidth={2.4} strokeLinecap="round" fill={aucun} />
      <path d="M38.4 27A20 5.2 0 0 0 77.6 27" stroke={traitDe(R.mat)} strokeWidth={0.8} strokeLinecap="round" fill={aucun} />
      {/* la baguette et les étoiles */}
      <path d="M88 61L104 35" stroke={traitDe(R.capEncre)} strokeWidth={4.8} strokeLinecap="round" fill={aucun} />
      <path d="M88 61L104 35" stroke={R.capEncre} strokeWidth={3.4} strokeLinecap="round" fill={aucun} />
      <path d="M99.6 42.2L104 35" stroke={R.feuille} strokeWidth={3.4} strokeLinecap="round" fill={aucun} />
      <path d={gerbe([[108.4, 24.4, 6], [98, 26, 2.6], [112.6, 36, 2.4]])} fill={R.lumiere} stroke={traitDe(R.lumiere)} strokeWidth={0.5} />
      <path d={gerbe([[18, 36, 4.6], [26, 14, 3], [92, 12, 3.4]])} fill={mix(R.mat, 50, R.feuille)} />
      <path d={gerbe([[14, 58, 2.4], [74, 8, 2.2]])} fill={R.lumiere} />
      <path d="M96 23Q90 14 80 14M92 31Q84 24 76 26" stroke={R.lumiere} strokeWidth={1.6} strokeLinecap="round" strokeDasharray="0.1 4" fill={aucun} />
    </g>
  );
}

/** Zéro flatterie : un bouclier solide et sa coche, une bulle de compliments qui rebondit (un cœur, aucun mot). */
function ArtFlatterie() {
  const b = tonsDe(R.mat);
  const dehors = 'M50 9L80 19.6V44C80 62 67 73.6 50 79.4C33 73.6 20 62 20 44V19.6Z';
  const dedans = 'M50 16.6L73.6 24.8V44C73.6 58 64 67 50 72.2C36 67 26.4 58 26.4 44V24.8Z';
  return (
    <g>
      <Ombre cx={50} cy={82} rx={30} sur={solDe()} />
      <path d={dehors} fill={b.ombre} stroke={traitDe(R.mat)} strokeWidth={0.9} {...ROND} />
      <path d="M50 9L20 19.6V44C20 62 33 73.6 50 79.4Z" fill={b.base} />
      <path d="M50 11.8L22.6 21.4L23 27L50 17.6Z" fill={b.clair} />
      <path d={dedans} fill={b.base} />
      <path d="M50 16.6L26.4 24.8V44C26.4 58 36 67 50 72.2Z" fill={lighten(R.mat, 14)} />
      <path d="M31 28.4V43C31 52 36 59 42 63.6" stroke={R.feuille} strokeWidth={1.4} strokeLinecap="round" fill={aucun} />
      <path d="M36 44L46 54.6L66 33" stroke={traitDe(R.mat)} strokeWidth={9.4} {...ROND} fill={aucun} />
      <path d="M36 44L46 54.6L66 33" stroke={R.feuille} strokeWidth={6.6} {...ROND} fill={aucun} />
      <path d={points([[23.6, 27], [50, 12.6], [76.4, 27]])} stroke={R.metalClair} strokeWidth={2.4} strokeLinecap="round" fill={aucun} />
      <Bulle x={80} y={5} w={31} h={22} queue={9} />
      <Bulle x={97} y={38} w={17} h={13} queue={6} />
      <path d={gerbe([[105.5, 44.6, 3.8]])} fill={R.lumiere} stroke={traitDe(R.lumiere)} strokeWidth={0.5} />
      <path d={cheminCoeur(95.6, 15.6, 6.4)} fill={R.rouge} stroke={traitDe(R.rouge)} strokeWidth={0.8} {...ROND} />
      <path d="M91 12.4Q92.4 10.6 94.2 11.4" stroke={R.rougeClair} strokeWidth={1.2} strokeLinecap="round" fill={aucun} />
      <path d="M78.6 38.6q4.4 0 6.6 -3.8M80.4 44.8q5.4 .4 8.4-3.2M78 31.4q3.4-1 4.6-4.4" stroke={R.metal} strokeWidth={1.6} strokeLinecap="round" fill={aucun} strokeDasharray="0.1 4.2" />
    </g>
  );
}

/** Sous le capot de l'IA : une voiture vue de face, capot relevé sur sa béquille devant le pare-brise, deux gros engrenages (et un petit) dans le compartiment. */
function ArtCapot() {
  const carrosserie = tonsDe(R.mat);
  const dessous = mix(R.metal, 30, R.metalClair);
  return (
    <g>
      <Ombre cx={60} cy={83.6} rx={50} sur={solDe()} />
      {/* le pare-brise et le toit, derrière le capot relevé */}
      <path d="M28 40L34 6H86L92 40Z" fill={carrosserie.base} stroke={traitDe(R.mat)} strokeWidth={0.9} {...ROND} />
      <path d="M32.4 38L37 10.4H83L87.6 38Z" fill={mix(R.mer1, 80, R.feuille)} />
      <path d="M32.4 38L37 10.4H49L44 38Z" fill={R.feuille} />
      <path d="M37 10.4H83L87.6 38H80Z" fill={mix(R.mer2, 40, R.mer1)} />
      {/* le capot relevé : sa face intérieure, ses nervures, sa lèvre peinte à la couleur de la voiture, la béquille */}
      <path d="M12 42L21 19H99L108 42Z" fill={dessous} stroke={traitDe(dessous)} strokeWidth={0.9} {...ROND} />
      <path d="M12 42L21 19H37L26 42Z" fill={lighten(dessous, 24)} />
      <path d="M91 42L99 19H108L108 42Z" fill={darken(dessous, 18)} />
      <path d="M30 28H90M27 36H93" stroke={darken(dessous, 24)} strokeWidth={1.8} strokeLinecap="round" fill={aucun} />
      <path d="M21 19H99L100.4 22.6H19.6Z" fill={carrosserie.base} stroke={traitDe(R.mat)} strokeWidth={0.8} {...ROND} />
      <path d="M21.4 20.2H39L38 22.4H20.6Z" fill={carrosserie.clair} />
      <path d="M86 42L79 26" stroke={traitDe(R.metal)} strokeWidth={3} strokeLinecap="round" fill={aucun} />
      <path d="M86 42L79 26" stroke={R.metalClair} strokeWidth={1.5} strokeLinecap="round" fill={aucun} />
      {/* la face avant : le compartiment ouvert, la calandre, les phares */}
      <circle cx={24} cy={78.4} r={8.6} fill={R.capEncre} />
      <circle cx={24} cy={78.4} r={3.4} fill={R.metalClair} />
      <circle cx={96} cy={78.4} r={8.6} fill={R.capEncre} />
      <circle cx={96} cy={78.4} r={3.4} fill={R.metalClair} />
      <path d="M8 42H112V70Q112 78 104 78H16Q8 78 8 70Z" fill={carrosserie.base} stroke={traitDe(R.mat)} strokeWidth={0.9} {...ROND} />
      <ellipse cx={5.6} cy={50.4} rx={3.4} ry={2.4} fill={carrosserie.ombre} stroke={traitDe(R.mat)} strokeWidth={0.7} />
      <ellipse cx={114.4} cy={50.4} rx={3.4} ry={2.4} fill={carrosserie.ombre} stroke={traitDe(R.mat)} strokeWidth={0.7} />
      <path d="M8 42H19V78H16Q8 78 8 70Z" fill={carrosserie.clair} />
      <path d="M101 42H112V70Q112 78 104 78H101Z" fill={carrosserie.ombre} />
      <path d="M17.6 44.8H102.4Q106 44.8 106 48.4V63Q106 66.4 102.4 66.4H17.6Q14 66.4 14 63V48.4Q14 44.8 17.6 44.8Z" fill={mix(R.capEncre, 74, R.mat)} stroke={traitDe(R.capEncre)} strokeWidth={0.8} />
      <path d="M17.6 44.8H102.4Q106 44.8 106 48.4V50H14V48.4Q14 44.8 17.6 44.8Z" fill={R.capEncre} />
      <path d="M16 63Q20 52 28 54M74 49Q82 44 92 47M98 63Q100 56 104 52" stroke={mix(R.metal, 70, R.capEncre)} strokeWidth={2.2} strokeLinecap="round" fill={aucun} />
      <Boite x={95.6} y={55} w={8} h={7.4} r={1.2} couleur={R.rouge} />
      <Engrenage cx={39.6} cy={56.4} r={10.6} dents={9} couleur={R.lumiere} />
      <Engrenage cx={65.6} cy={53} r={7.4} dents={7} couleur={lighten(R.mat, 38)} rot={0.3} />
      <Engrenage cx={86.4} cy={58.8} r={5.2} dents={6} couleur={R.metalClair} />
      <circle cx={25} cy={72.4} r={4.6} fill={R.lumiere} stroke={traitDe(R.lumiere)} strokeWidth={0.9} />
      <circle cx={23.8} cy={71.2} r={1.6} fill={lighten(R.lumiere, 60)} />
      <circle cx={95} cy={72.4} r={4.6} fill={R.lumiere} stroke={traitDe(R.lumiere)} strokeWidth={0.9} />
      <circle cx={93.8} cy={71.2} r={1.6} fill={lighten(R.lumiere, 60)} />
      <rect x={40} y={68.4} width={40} height={7.4} rx={2.2} fill={carrosserie.creux} />
      <path d="M44 70.8H76M44 73.6H76" stroke={carrosserie.ombre} strokeWidth={1.1} strokeLinecap="round" fill={aucun} />
      <path d={points([[24, 22], [96, 22], [14, 38], [106, 38]])} stroke={R.metalClair} strokeWidth={2} strokeLinecap="round" fill={aucun} />
      <path d={gerbe([[111.6, 8.6, 3.6], [6.4, 22, 3]])} fill={R.lumiere} />
    </g>
  );
}

/** Machine ou humain ? : une balance, un engrenage dans un plateau, un cœur dans l'autre. */
function ArtMachine() {
  const or = tonsDe(R.lumiere);
  const lilas = tonsDe(R.mat);
  const plateau = (cx: number, y: number, c: ReturnType<typeof tonsDe>) => (
    <>
      <path d={`M${cx - 15} ${y}H${cx + 15}Q${cx + 14} ${y + 9.4} ${cx} ${y + 9.4}Q${cx - 14} ${y + 9.4} ${cx - 15} ${y}Z`} fill={c.base} stroke={traitDe(c.base)} strokeWidth={0.9} {...ROND} />
      <path d={`M${cx - 15} ${y}H${cx - 5}Q${cx - 5} ${y + 8.6} ${cx - 10} ${y + 7.4}Q${cx - 14} ${y + 5.4} ${cx - 15} ${y}Z`} fill={c.clair} />
      <path d={`M${cx + 15} ${y}H${cx + 7}Q${cx + 7} ${y + 8} ${cx + 3} ${y + 9.2}Q${cx + 12} ${y + 8} ${cx + 15} ${y}Z`} fill={c.ombre} />
    </>
  );
  return (
    <g>
      <Ombre cx={60} cy={82} rx={34} sur={solDe()} />
      <Boite x={38} y={76} w={44} h={6.4} r={3} couleur={ACIER} />
      <Forme d="M53.6 76L57.6 38H62.4L66.4 76Z" couleur={ACIER} clair="M54.4 74L58 40H59.4L56.6 74Z" ombre="M63 40H62.4L65.6 74H66.4Z" />
      <path d="M18 41.4L102 31.6" stroke={traitDe(R.metal)} strokeWidth={5.6} strokeLinecap="round" fill={aucun} />
      <path d="M18 41.4L102 31.6" stroke={ACIER} strokeWidth={4} strokeLinecap="round" fill={aucun} />
      <path d="M18 40.2L100 30.6" stroke={R.metalClair} strokeWidth={1.1} strokeLinecap="round" fill={aucun} />
      <path d="M18.6 41.4L8.4 63M18.6 41.4L29 63M101.4 31.6L91.4 53M101.4 31.6L112 53" stroke={ACIER} strokeWidth={1} strokeLinecap="round" fill={aucun} />
      {plateau(18.6, 62.4, or)}
      {plateau(101.4, 52.4, lilas)}
      <Engrenage cx={18.6} cy={54.6} r={8} dents={8} couleur={ACIER} />
      <path d={cheminCoeur(101.4, 45, 6.6)} fill={R.rouge} stroke={traitDe(R.rouge)} strokeWidth={0.8} {...ROND} />
      <path d="M96.6 41.6Q98.2 39.6 100.2 40.4" stroke={R.rougeClair} strokeWidth={1.2} strokeLinecap="round" fill={aucun} />
      <circle cx={60} cy={36.6} r={5.2} fill={or.base} stroke={traitDe(R.lumiere)} strokeWidth={0.9} />
      <circle cx={58.6} cy={35.2} r={2.2} fill={or.clair} />
      <path d="M34 25A29 29 0 0 1 86 25" stroke={R.metalClair} strokeWidth={1.6} strokeLinecap="round" fill={aucun} />
      <path d="M60 7V11.4M46.4 10.6l1.8 3.8M73.6 10.6l-1.8 3.8M37 17l3.2 2.8M83 17l-3.2 2.8" stroke={ACIER} strokeWidth={1.2} strokeLinecap="round" fill={aucun} />
      <path d="M60 36L61.4 15" stroke={R.rouge} strokeWidth={1.4} strokeLinecap="round" fill={aucun} />
      <path d={gerbe([[104, 14, 3.4], [16, 20, 2.8]])} fill={R.lumiere} />
    </g>
  );
}

/* -------------------------------------------------------------------------- */
/* Les quatre ateliers du Studio                                               */
/* -------------------------------------------------------------------------- */

/** Navire du futur : un ferry sur la mer, ses hublots allumés ; le soleil le jour, la lune la nuit (jamais de soleil la nuit). */
function ArtNavire() {
  const coque = tonsDe(R.mat);
  const fenetres = [30, 40, 50, 60, 70, 80].map((x) => `M${x} 38.6h4.4v4.4h-4.4Z`).join('');
  return (
    <g>
      <Defs noms={['halo']} />
      <Astre cx={99} cy={20} r={8} halo={30} graine={4} />
      <Nuage cx={36} cy={20} w={40} h={10} graine={3} />
      <Jour>
        <Fin>
          <path d={mouettes([[70, 14, 1.2], [84, 8, 1]])} stroke={R.stylo} strokeWidth={0.9} strokeLinecap="round" fill={aucun} />
        </Fin>
      </Jour>
      <Lointain pts={[[-4, 52], [-4, 46], [10, 42], [22, 47], [34, 52]]} plan="loin" graine={5} amp={0.6} />
      <path d="M-4 52Q20 48 42 52T84 51T124 50V96H-4Z" fill={mix(R.mer1, 80, R.papier)} />
      <path d="M-4 58Q24 54 50 58T100 57T124 56V96H-4Z" fill={R.mer2} />
      <path d="M-4 72Q26 68 52 72T104 70T124 69V96H-4Z" fill={R.mer3} />
      <ellipse cx={58} cy={68} rx={44} ry={4} fill={darken(R.mer3, 30)} />
      {/* la coque : trois valeurs, un liseré rouge à la flottaison */}
      <path d="M10 49H104L92 68H24Q14 60 10 49Z" fill={coque.base} stroke={traitDe(R.mat)} strokeWidth={0.9} {...ROND} />
      <path d="M10 49H46L40 68H24Q14 60 10 49Z" fill={coque.clair} />
      <path d="M82 49H104L92 68H77Z" fill={coque.ombre} />
      <path d="M13 56.4H100L97 61H17Z" fill={R.rouge} />
      {/* le pont et la dunette : un mur blanc en trois valeurs, des hublots allumés */}
      <rect x={22} y={33.6} width={68} height={15.4} rx={2.6} fill={R.mur} stroke={traitDe(R.murOmbre)} strokeWidth={0.9} />
      <rect x={22.9} y={34.5} width={16} height={13.6} rx={1.8} fill={lighten(R.mur, 20)} />
      <rect x={74} y={34.5} width={15.1} height={13.6} rx={1.8} fill={R.murOmbre} />
      <path d={fenetres} fill={R.lumiere} stroke={traitDe(R.lumiere)} strokeWidth={0.7} />
      <rect x={38} y={24.4} width={34} height={9.8} rx={2.2} fill={R.mur} stroke={traitDe(R.murOmbre)} strokeWidth={0.9} />
      <rect x={60} y={25.3} width={11.1} height={8} rx={1.4} fill={R.murOmbre} />
      <path d="M44 26.8v4.4M52 26.8v4.4" stroke={R.metal} strokeWidth={2.6} strokeLinecap="round" fill={aucun} />
      <rect x={49.4} y={11.6} width={13} height={13.2} rx={2.4} fill={R.rouge} stroke={traitDe(R.rouge)} strokeWidth={0.9} />
      <rect x={50.2} y={12.4} width={4.6} height={11.6} rx={1.6} fill={R.rougeClair} />
      <rect x={49.4} y={15.4} width={13} height={3.6} fill={R.lumiere} />
      <path d="M56 11.6V4.6M56 4.6L63 6.6L56 8.6Z" stroke={traitDe(R.rouge)} strokeWidth={0.9} strokeLinejoin="round" fill={R.rouge} />
      <circle cx={83.6} cy={41.4} r={3.4} fill={aucun} stroke={R.rouge} strokeWidth={2} />
      <circle cx={83.6} cy={41.4} r={3.4} fill={aucun} stroke={R.mur} strokeWidth={2} strokeDasharray="2.7 5.4" />
      <path d="M8 62q-5 1-10 -1M12 66q-8 1.4-16 -1" stroke={R.ecume} strokeWidth={1.4} strokeLinecap="round" fill={aucun} />
      {/* les vagues devant, le sillage */}
      <path d="M6 70q5-3 10 0t10 0M70 72q5-3 10 0t10 0t10 0" stroke={R.ecume} strokeWidth={1.6} strokeLinecap="round" fill={aucun} />
      <path d="M-4 80Q20 76 40 80T84 79T124 77V96H-4Z" fill={darken(R.mer3, 22)} />
      <path d="M8 82q5-3 10 0t10 0M80 82q5-3 10 0t10 0" stroke={mix(R.ecume, 60, R.mer3)} strokeWidth={1.4} strokeLinecap="round" fill={aucun} />
    </g>
  );
}

/** Grande voie : la paroi en strates (de la pierre teintée de la matière), la voie dotée de prises (craie et petits blocs), le fanion au sommet. */
function ArtGrandeVoie() {
  const r = hasard(11);
  const { id, url } = useIdLocal('paroi');
  const paroi: ReadonlyArray<readonly [number, number]> = [[24, 86], [23, 58], [29, 40], [38, 31], [50, 27], [56, 18], [66, 15], [80, 16], [85, 26], [92, 40], [98, 60], [104, 86]];
  const d = rugueux(paroi, 0.7, r, { sub: 2 });
  const banc = (haut: number, epais: number, pente: number) =>
    rugueux([[18, haut + pente], [52, haut], [84, haut + pente * 0.6], [112, haut - 1], [112, haut + epais - 1], [84, haut + epais + pente * 0.6], [52, haut + epais], [18, haut + epais + pente]], 0.7, r, { sub: 2 });
  return (
    <g>
      <path d="M-4 66L10 52L22 58L32 46V90H-4Z" fill={mix(R.loin, 70, R.papier)} />
      <path d="M96 58L110 44L124 58V90H96Z" fill={mix(R.loin, 78, R.papier)} />
      <Ombre cx={64} cy={85} rx={46} ry={3.6} sur={solDe()} />
      <clipPath id={id}>
        <path d={d} />
      </clipPath>
      <path d={d} fill={R.pierre} />
      <g clipPath={url}>
        {/* les bancs de strates, plus clairs ou plus sombres que la masse */}
        <path d={banc(34, 8, 3)} fill={mix(R.pierreClair, 70, R.pierre)} />
        <path d={banc(51, 7, 2)} fill={mix(R.pierreOmbre, 45, R.pierre)} />
        <path d={banc(66, 8, 3)} fill={mix(R.pierreClair, 70, R.pierre)} />
        <path d={banc(80, 9, 2)} fill={mix(R.pierreOmbre, 45, R.pierre)} />
        {/* la lumière à gauche, l'ombre à droite (deux plans de la paroi) */}
        <path d={rugueux([[20, 90], [20, 30], [46, 24], [58, 14], [60, 18], [50, 46], [42, 90]], 0.7, r, { sub: 1 })} fill={mix(R.pierreClair, 36, R.pierre)} />
        <path d={rugueux([[108, 90], [108, 36], [86, 20], [74, 14], [72, 36], [80, 58], [86, 90]], 0.7, r, { sub: 1 })} fill={mix(R.pierreOmbre, 74, R.pierre)} />
        <Fin niveau={2}>
          <path d="M31 38l8 1.4M60 36l8 1M72 53l9 1.6M32 70l8 .6M64 72l7 1.6M44 84l8-.4M88 84l6-1" stroke={R.pierreOmbre} strokeWidth={1.2} strokeLinecap="round" fill={aucun} />
        </Fin>
      </g>
      <path d={d} fill={aucun} stroke={traitDe(R.pierre)} strokeWidth={0.9} {...ROND} />
      <path d={points([[47, 80], [44, 73], [48, 66], [53, 60], [52, 53], [56, 47], [61, 42], [63, 35], [66, 29], [68, 23]])} stroke={R.feuille} strokeWidth={2.4} strokeLinecap="round" fill={aucun} />
      {([[43, 78, 0], [50, 62, 1], [54, 51, 2], [64, 38, 3], [67, 27, 4]] as const).map(([x, y, i]) => (
        <ellipse key={i} cx={x} cy={y} rx={4.4} ry={3.3} fill={R.rouge} stroke={traitDe(R.rouge)} strokeWidth={0.8} transform={`rotate(${-24 + i * 9} ${x} ${y})`} />
      ))}
      <path d="M67 17Q57 32 54.6 47Q52 56 49 64" stroke={R.rouge} strokeWidth={1.3} strokeLinecap="round" fill={aucun} />
      <path d="M55 51L57 45M64.4 39L66.6 33" stroke={R.metalClair} strokeWidth={1.8} strokeLinecap="round" fill={aucun} />
      <circle cx={57.4} cy={43.6} r={1.9} fill={aucun} stroke={R.metalClair} strokeWidth={1.2} />
      <circle cx={67} cy={31.6} r={1.9} fill={aucun} stroke={R.metalClair} strokeWidth={1.2} />
      <path d="M26 86q-1-5 1.4-8M30 86q0-4 3-6.4M98 86q-1-4 1.4-6.6M103 86q1-3.6 4-5" stroke={R.vert} strokeWidth={1.6} strokeLinecap="round" fill={aucun} />
      <Jour>
        <Fin>
          <path d={mouettes([[96, 12, 1.2], [108, 20, 0.9]])} stroke={R.stylo} strokeWidth={0.9} strokeLinecap="round" fill={aucun} />
        </Fin>
      </Jour>
      <path d="M68 15V1.4" stroke={traitDe(R.metal)} strokeWidth={2.6} strokeLinecap="round" fill={aucun} />
      <path d="M68 15V1.4" stroke={R.metal} strokeWidth={1.4} strokeLinecap="round" fill={aucun} />
      <path d="M69 2.4L83.6 7.2L69 12Z" fill={R.acc} stroke={R.accOmbre} strokeWidth={0.9} {...ROND} />
      <path d="M69 2.4L83.6 7.2L69 7.2Z" fill={R.accClair} />
      <path d={gerbe([[106, 24, 4.2], [14, 30, 3]])} fill={R.lumiere} />
    </g>
  );
}

/** Et si… ? : un télescope tourné vers la lune, pour regarder là où personne ne regarde. */
function ArtEtSi() {
  const tube = tonsDe(R.mat);
  return (
    <g>
      <Defs noms={['halo']} />
      {/* un morceau de ciel de nuit : la lune s'y détache en tout temps */}
      <circle cx={90} cy={28} r={25} fill={R.mer4} stroke={traitDe(R.mer4)} strokeWidth={0.9} />
      <circle cx={90} cy={28} r={25} fill={mix(R.mer4, 76, R.mat)} />
      <circle cx={90} cy={28} r={12.6} fill={R.lueur} stroke={traitDe(R.lumiere)} strokeWidth={0.8} />
      <path d="M84 28A12.6 12.6 0 0 1 95 17.4A8.2 8.2 0 0 0 94 38.6A12.6 12.6 0 0 1 84 28Z" fill={mix(R.lumiere, 40, R.lueur)} />
      <path d="M84.4 24.6q2-1 3.4 0q-.4 2.4-3.4 0ZM93 32q2.4-.6 3 1.6q-2 1.4-3-1.6ZM90 21.8q1.4-.4 1.8.8q-1.2.8-1.8-.8Z" fill={mix(R.lumiere, 52, R.lueur)} />
      <path d={gerbe([[72, 14, 3.2], [108, 42, 2.8], [76, 44, 1.8]])} fill={R.lueur} />
      <path d="M104 14h.1M70 30h.1M100 50h.1" stroke={R.ecume} strokeWidth={1.8} strokeLinecap="round" fill={aucun} />
      <path d="M72 14L80 8.4L98 11.4" stroke={mix(R.lueur, 50, R.mer4)} strokeWidth={0.8} strokeLinecap="round" strokeDasharray="1.6 2.2" fill={aucun} />
      <path d={coin(114, 18, 100, 26, 2.6)} fill={R.lueur} />
      <Crayon x={10} y={83.4} rot={-3} longueur={18} />
      <Ombre cx={52} cy={83} rx={30} sur={solDe()} />
      {/* le pied : trois branches */}
      <path d="M52 60L34 84M52 60L70 84M52 60L51 84" stroke={traitDe(R.metal)} strokeWidth={4.4} strokeLinecap="round" fill={aucun} />
      <path d="M52 60L34 84M52 60L70 84M52 60L51 84" stroke={ACIER} strokeWidth={2.8} strokeLinecap="round" fill={aucun} />
      <path d="M51 60L33 83.6" stroke={R.metalClair} strokeWidth={0.8} strokeLinecap="round" fill={aucun} />
      {/* le tube, deux étages, tourné de 32° vers la lune */}
      <g transform="rotate(-32 52 54)">
        <Forme d="M16 47.4Q16 46 17.4 46H26V58H17.4Q16 58 16 56.6Z" couleur={ACIER} />
        <Forme d="M24 44.6H52V59.4H24Z" couleur={tube.base} clair="M24.9 45.5H52V50H24.9Z" ombre="M24.9 55H52V58.5H24.9Z" />
        <Forme d="M50 42H76V62H50Z" couleur={tube.base} clair="M50.9 42.9H76V48.6H50.9Z" ombre="M50.9 56.2H76V61.1H50.9Z" />
        <Forme d="M74 39.4H81Q83 39.4 83 41.4V62.6Q83 64.6 81 64.6H74Z" couleur={R.metalClair} ombre="M78 40.2H82V63.8H78Z" />
        <path d="M81 43v18" stroke={R.lueur} strokeWidth={1.2} strokeLinecap="round" fill={aucun} />
        <path d="M45 44.6V59.4M56 42V62" stroke={traitDe(R.mat)} strokeWidth={0.9} fill={aucun} />
        <path d="M26 44.6V59.4M50 42V62M73 39.4V64.6" stroke={R.lumiere} strokeWidth={1.8} fill={aucun} />
      </g>
      <circle cx={52} cy={55} r={5.4} fill={ACIER} stroke={traitDe(R.metal)} strokeWidth={0.9} />
      <circle cx={50.8} cy={53.8} r={2} fill={R.metalClair} />
    </g>
  );
}

/** Un dé en trois faces (haut clair, gauche base, droite ombre), `e` = longueur d'arête, `pips` = les points de chaque face. */
function De({ cx, cy, e, couleur, rot = 0, pips, pion }: { cx: number; cy: number; e: number; couleur: string; rot?: number; pips: readonly [readonly (readonly [number, number])[], readonly (readonly [number, number])[], readonly (readonly [number, number])[]]; pion: string }) {
  const t = tonsDe(couleur);
  const w = e * 0.866;
  const h = e / 2;
  const [haut, gauche, droite] = pips;
  const face = (d: string, c: string) => <path d={d} fill={c} stroke={traitDe(couleur)} strokeWidth={0.9} {...ROND} />;
  const des = (liste: readonly (readonly [number, number])[]) => points(liste as never);
  return (
    <g transform={`translate(${cx} ${cy}) rotate(${rot})`}>
      {face(`M0 ${-e}L${w} ${-h}L0 0L${-w} ${-h}Z`, t.clair)}
      {face(`M${-w} ${-h}L0 0L0 ${e}L${-w} ${h}Z`, t.base)}
      {face(`M0 0L${w} ${-h}L${w} ${h}L0 ${e}Z`, t.ombre)}
      <g transform={`matrix(${w} ${-h} ${w} ${h} ${-w} ${-h})`}>
        <path d={des(haut)} stroke={pion} strokeWidth={0.2} strokeLinecap="round" fill={aucun} />
      </g>
      <g transform={`matrix(${w} ${h} 0 ${e} ${-w} ${-h})`}>
        <path d={des(gauche)} stroke={pion} strokeWidth={0.2} strokeLinecap="round" fill={aucun} />
      </g>
      <g transform={`matrix(${w} ${-h} 0 ${e} 0 0)`}>
        <path d={des(droite)} stroke={pion} strokeWidth={0.2} strokeLinecap="round" fill={aucun} />
      </g>
    </g>
  );
}

/** Défis et mini-jeux : deux dés qui roulent (le jeu), un cadenas (l'énigme), leur élan, quelques étincelles. Plus de pile de pièces : pas de pièces (D12). */
function ArtDefis() {
  return (
    <g>
      <Ombre cx={48} cy={80} rx={30} ry={3.8} sur={solDe()} />
      <Ombre cx={84} cy={70} rx={16} ry={3} sur={solDe()} />
      <path d="M8 68q8-5 16 0t16 0M58 80q9-5 18 0" stroke={R.metal} strokeWidth={1.4} strokeLinecap="round" fill={aucun} strokeDasharray="0.1 4" />
      <De
        cx={42}
        cy={58}
        e={19}
        couleur={R.feuille}
        rot={-8}
        pion={R.capEncre}
        pips={[
          [[0.3, 0.3], [0.7, 0.7]],
          [[0.28, 0.24], [0.72, 0.24], [0.5, 0.5], [0.28, 0.76], [0.72, 0.76]],
          [[0.3, 0.2], [0.7, 0.2], [0.3, 0.5], [0.7, 0.5], [0.3, 0.8], [0.7, 0.8]],
        ]}
      />
      <De
        cx={84}
        cy={42}
        e={15}
        couleur={R.lumiere}
        rot={10}
        pion={R.capEncre}
        pips={[
          [[0.5, 0.5]],
          [[0.28, 0.28], [0.72, 0.72]],
          [[0.28, 0.28], [0.5, 0.5], [0.72, 0.72]],
        ]}
      />
      <path d="M62 66q8-7 14-1t14-1" stroke={R.mat} strokeWidth={2.6} strokeLinecap="round" fill={aucun} />
      <Ombre cx={104} cy={81} rx={11} ry={2.6} sur={solDe()} />
      <path d="M97.6 70V63.6Q97.6 55.6 105 55.6Q112.4 55.6 112.4 63.6V70" stroke={ACIER} strokeWidth={3.2} strokeLinecap="round" fill={aucun} />
      <Boite x={94} y={68} w={22} h={14} r={3} couleur={R.lumiere} />
      <circle cx={105} cy={73.6} r={2} fill={R.capEncre} />
      <path d="M105 74.4V78" stroke={R.capEncre} strokeWidth={1.6} strokeLinecap="round" fill={aucun} />
      <Fin niveau={2}>
        <path d={points([[24, 81], [20, 78], [66, 83], [72, 80], [14, 84]])} stroke={lighten(solDe(), 26)} strokeWidth={2.4} strokeLinecap="round" fill={aucun} />
      </Fin>
      <path d={gerbe([[106, 62, 4.2], [14, 22, 3.4], [100, 16, 2.6], [24, 40, 2]])} fill={R.lumiere} />
    </g>
  );
}

/** Les objets, par identifiant (les identifiants des dossiers et des ateliers sont ceux du catalogue). */
export const OBJETS_DOSSIER: Record<string, () => ReactNode> = {
  bluff: ArtBluff,
  nez: ArtNez,
  robot: ArtRobot,
  phares: ArtPhares,
  magicien: ArtMagicien,
  flatterie: ArtFlatterie,
  capot: ArtCapot,
  machine: ArtMachine,
};

export const OBJETS_ATELIER: Record<string, () => ReactNode> = {
  WORKSHOP_SHIP_ENGINEERING: ArtNavire,
  WORKSHOP_CLIMBING_TOPO_ADVENTURE: ArtGrandeVoie,
  WORKSHOP_FREE_CURIOSITY_LAB: ArtEtSi,
  WORKSHOP_CHALLENGE_MINIGAME_CREATOR: ArtDefis,
};
