/**
 * CIRCUIT : une piste en virages (un ruban de bitume qui s'enfonce vers la ligne d'arrivée, aux vibreurs rouges et blancs), une tribune
 * lointaine, des arbres ; un horizon plat et bas (≈ 40 % de la hauteur).
 *
 * Palette : le bitume est la roche du kit (`R.roche`, plus sombre vers le haut : la distance éclaircit le gris) ; l'herbe, les arbres et la
 * tribune sont des verts et des murs du kit ; les vibreurs sont `R.rouge` et `R.mur` ; `R.u3` (le rouge de l'univers) et `R.u4` (son jaune)
 * pour les fanions de la tribune et les balises allumées. L'accent n'est que la route faite (la trajectoire sur le bitume), la carrosserie du
 * kart, l'anneau, le fanion de l'arrivée.
 * Lumière : pleine lumière de midi, soleil haut à gauche ; Soir = la piste ÉCLAIRÉE de nuit (mâts, flaques de lumière sur le bitume, tribune
 * allumée, étoiles et lune).
 * Repère : la BALISE de virage, posée à l'extérieur de la courbe : éteinte (panneau sombre) / allumée (panneau jaune, lampe), en cours /
 * franchie (panneau à damier).
 * Pion : le KART, carrosserie à l'accent, qui penche avec la pente de la piste. Arrivée : le PORTIQUE d'arrivée, sa ligne à damier et son fanion.
 */

import { PortiquePeint } from '../atelier/arrivees';
import { AsphaltePeint, EtudePeinte, PaysagePeint } from '@/ui/illustrations/atelier/Peinture';
import {
  Astre,
  Ciel,
  Cypres,
  darken,
  Etoiles,
  f,
  Filament,
  hasard,
  Lueur,
  Mat,
  mix,
  Nuage,
  Nuit,
  Olivier,
  points,
  type Pt,
  R,
  rugueux,
  Tribune,
} from '@/ui/illustrations/atelier';
import { clamp, COMPACT_BAND, courbeDeLigne, courbeParNoeuds } from './geometry';
import type { ArriveeProps, FondProps, Ligne, PionProps, RepereProps, UniversArt } from './types';

const H = 250;
const HZ = 100;
/** Le bitume : un gris bleuté sombre (la roche du kit, tirée vers le métal) : lisible comme une piste le jour et la nuit. */
const BITUME = mix(R.metal, 52, R.roche);
/** Le blanc des vibreurs : adouci (la piste porte la route : ses bords ne doivent pas être plus contrastés qu'elle). */
const VIBREUR = mix(R.mur, 74, R.rocheClair);

/** La piste s'enfonce en S depuis le premier plan jusqu'à la ligne d'arrivée, au fond à droite. */
const ligne: Ligne = {
  profondeur: (() => {
    const courbe = courbeParNoeuds([[0, 0.9], [0.12, 1], [0.26, 0.72], [0.37, 0.46], [0.47, 0.6], [0.57, 0.3], [0.68, 0.44], [0.79, 0.2], [0.9, 0.1], [1, 0]]);
    return (t: number) => clamp(courbe(t), 0, 1);
  })(),
  yPlein: (d) => 126 + 100 * d,
  yCompact: (d) => 134 + 46 * d,
};

/** La demi-largeur de la piste à la hauteur `y` : étroite au loin, large près de nous (perspective). */
const demiLargeur = (y: number, compact: boolean): number => {
  const d = clamp((y - (compact ? 134 : 126)) / (compact ? 46 : 100), 0, 1);
  return (compact ? 6 : 7) + (compact ? 13 : 24) * Math.pow(d, 0.9);
};

/** Les deux bords d'une courbe, décalés de `dec` en plus de la demi-largeur (le long de la normale). */
function bords(courbe: readonly Pt[], compact: boolean, dec = 0): { g: Pt[]; d: Pt[] } {
  const g: Pt[] = [];
  const d: Pt[] = [];
  for (let i = 0; i < courbe.length; i += 1) {
    const a = courbe[Math.max(0, i - 1)];
    const b = courbe[Math.min(courbe.length - 1, i + 1)];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = -(b[1] - a[1]) / len;
    const ny = (b[0] - a[0]) / len;
    const hw = demiLargeur(courbe[i][1], compact) + dec;
    g.push([courbe[i][0] + nx * hw, courbe[i][1] + ny * hw]);
    d.push([courbe[i][0] - nx * hw, courbe[i][1] - ny * hw]);
  }
  return { g, d };
}

const trace = (pts: readonly Pt[]): string => `M${pts.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}`;
const ferme = (g: readonly Pt[], d: readonly Pt[]): string => `${trace(g)}L${[...d].reverse().map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}Z`;

function Fond({ w, compact }: FondProps) {
  const r = hasard(61);
  const courbeBrute = courbeDeLigne(ligne, w, compact);
  // La piste déborde du cadre à gauche et file vers l'horizon après la ligne d'arrivée.
  const y0 = courbeBrute[0][1];
  const yN = courbeBrute[courbeBrute.length - 1][1];
  const xN = courbeBrute[courbeBrute.length - 1][0];
  const courbe: Pt[] = [[-60, y0 + 2], [-24, y0 + 1], ...courbeBrute, [xN + 30, yN - 2], [xN + 70, yN - 6], [xN + 110, yN - 9]];
  const fin = courbe.filter((_, i) => i % 2 === 0 || i === courbe.length - 1);
  const asphalte = bords(fin, compact);
  const vibreurs = bords(fin, compact, 3.4);
  // Les bandes de tonte : des bandes d'herbe de deux verts, plus larges près de nous.
  const ys = [HZ, 108, 118, 131, 148, 170, 198, 232, H + 8];
  const bandes = ys
    .slice(0, -1)
    .map((y, i) => (i % 2 === 1 ? `M-30 ${y}H${f(w + 30)}V${ys[i + 1]}H-30Z` : ''))
    .join('');
  // Les arbres de la lisière : plus petits au loin ; à gauche et à droite de la tribune.
  const arbres: Array<[number, number, number, boolean]> = [];
  for (let x = 24; x < w - 40; x += 46 + r.range(0, 36)) {
    if (x > w * 0.5 && x < w * 0.8) continue;
    arbres.push([x, HZ + 4 + r.range(0, 3), 0.62 + r.range(0, 0.4), r() < 0.35]);
  }
  // La barrière de la rive lointaine (la piste vue d'en haut : le bord le plus haut) et ses panneaux publicitaires, sans un mot.
  const barriere = (() => {
    const loinGauche = bords(fin, compact, 20 + (compact ? 0 : 6));
    const moy = (pts: readonly Pt[]) => pts.reduce((m, [, y]) => m + y, 0) / pts.length;
    const cote = moy(loinGauche.g) < moy(loinGauche.d) ? loinGauche.g : loinGauche.d;
    return cote;
  })();
  const panneaux: string[][] = [[], [], [], []];
  const poteaux: Pt[] = [];
  barriere.forEach(([x, y], i) => {
    if (i % 5 === 0 && x > 0 && x < w) poteaux.push([x, y]);
    if (i % 11 === 3 && x > 8 && x < w - 8) panneaux[(i / 11 | 0) % 4].push(`M${f(x - 13)} ${f(y - 10)}h26v9h-26Z`);
  });
  const tribuneX = w * 0.52;
  const tribuneW = Math.min(w * 0.26, 260);
  return (
    <>
      <Ciel w={w} hz={HZ} />
      <Etoiles w={w} hauteur={HZ - 12} nombre={Math.round(36 * Math.max(1, w / 1000))} graine={17} />
      <Astre cx={Math.min(200, w * 0.22)} cy={44} r={20} halo={130} />
      <Nuage cx={w * 0.4} cy={34} w={140} h={24} graine={3} />
      <Nuage cx={w * 0.7} cy={52} w={104} h={18} graine={5} />
      <Nuage cx={w * 0.12} cy={70} w={84} h={14} graine={6} />
      <Filament x1={w * 0.56} y1={16} x2={w * 0.76} y2={14} />
      {/* les collines au loin, derrière la tribune */}
      <path d={rugueux([[-30, HZ + 1], [-30, 88], [w * 0.12, 82], [w * 0.3, 90], [w * 0.48, 80], [w * 0.7, 88], [w * 0.88, 82], [w + 30, 90], [w + 30, HZ + 1]], 1.6, r, { sub: 2 })} fill={R.loin} />
      {/* la tribune lointaine : la tribune PARTAGÉE avec le Hors-piste (toit, gradins, foule en points, fenêtres allumées la nuit), deux fanions */}
      <g transform={`translate(${f(tribuneX)} ${HZ})`}>
        <Tribune w={tribuneW} h={30} brume={0.12} />
        <path d={`M6 -42V-58M${f(tribuneW - 8)} -42V-56`} stroke={R.metal} strokeWidth={1.6} strokeLinecap="round" fill="none" />
        <path d="M6 -58l12 3l-12 3Z" fill={R.u3} />
        <path d={`M${f(tribuneW - 8)} -56l12 3l-12 3Z`} fill={R.u4} />
      </g>
      {/* l'herbe : un vert, puis les bandes de tonte plus foncées */}
      <rect x={-30} y={HZ} width={w + 60} height={H - HZ + 8} fill={mix(R.vert, 78, R.terre)} />
      <path d={bandes} fill={mix(R.vertOmbre, 40, R.vert)} />
      {/* les arbres de la lisière, des plus lointains aux plus proches */}
      {arbres.map(([x, y, s, cy], i) => (
        <g key={i} transform={`translate(${f(x)} ${f(y)}) scale(${f(s)})`}>
          {cy ? <Cypres /> : <Olivier graine={i + 2} />}
        </g>
      ))}
      {/* les stands : un long bâtiment bas, un auvent rayé, les portes des boxes */}
      <g transform={`translate(${f(Math.min(w * 0.2, 260) - 50)} ${HZ + 3})`}>
        <rect x={0} y={-18} width={100} height={18} fill={R.mur} />
        <rect x={0} y={-18} width={100} height={4} fill={R.metal} />
        <rect x={70} y={-18} width={30} height={18} fill={R.murOmbre} />
        <path d="M6 0V-9h10V0ZM22 0V-9h10V0ZM38 0V-9h10V0ZM54 0V-9h10V0Z" fill={R.metal} />
        <path d="M-4 -14H104L100 -9H0Z" fill={R.u3} />
        <path d="M8 -14l5 5h-5ZM18 -14l5 5h-5ZM28 -14l5 5h-5ZM38 -14l5 5h-5ZM48 -14l5 5h-5ZM58 -14l5 5h-5ZM68 -14l5 5h-5ZM78 -14l5 5h-5ZM88 -14l5 5h-5Z" fill={R.mur} />
        <Nuit>
          <path d="M7 -5h8M23 -5h8M39 -5h8M55 -5h8" stroke={R.lumiere} strokeWidth={3} strokeLinecap="round" fill="none" />
        </Nuit>
      </g>
      {/* les mâts d'éclairage : leur lampe s'allume la nuit */}
      <Nuit>
        {[0.18, 0.46, 0.84].map((fx) => (
          <Lueur key={fx} r={40} cx={w * fx} cy={HZ - 52} jour={0} />
        ))}
      </Nuit>
      {[0.18, 0.46, 0.84].map((fx) => (
        <Mat key={fx} x={w * fx} y={HZ + 2} h={50} couleur={mix(R.metal, 80, R.loin)} />
      ))}
      {/* la barrière de la rive lointaine et ses panneaux (quatre couleurs, aucun mot) */}
      {[R.u3, R.u4, R.cielHaut, R.mur].map((couleur, i) => (panneaux[i].length ? <path key={i} d={panneaux[i].join('')} fill={couleur} stroke={darken(R.metal, 20)} strokeWidth={0.9} /> : null))}
      <path d={trace(barriere)} fill="none" stroke={mix(R.mur, 80, R.metal)} strokeWidth={compact ? 1.4 : 1.8} strokeLinecap="round" />
      <path d={points(poteaux)} fill="none" stroke={R.metal} strokeWidth={compact ? 2 : 2.8} strokeLinecap="round" />
      <PaysagePeint nom="circuit" width={w} height={H} />
      {/* la piste : le bitume, les vibreurs (blanc, puis rouge en tirets), le liseré du bord */}
      <path d={trace(vibreurs.g)} fill="none" stroke={VIBREUR} strokeWidth={compact ? 2.8 : 4} strokeLinecap="butt" />
      <path d={trace(vibreurs.d)} fill="none" stroke={VIBREUR} strokeWidth={compact ? 2.8 : 4} strokeLinecap="butt" />
      <path d={trace(vibreurs.g) + trace(vibreurs.d)} fill="none" stroke={mix(R.rouge, 86, R.rougeOmbre)} strokeWidth={compact ? 2.8 : 4} strokeDasharray={compact ? '6 6' : '8 8'} />
      <AsphaltePeint d={ferme(asphalte.g, asphalte.d)} fond={BITUME} />
      <path d={trace(asphalte.g) + trace(asphalte.d)} fill="none" stroke={mix(R.mur, 30, BITUME)} strokeWidth={1.2} />
    </>
  );
}

/** Une balise de virage, à l'extérieur de la courbe : éteinte (panneau sombre), allumée (panneau jaune, lampe) en cours, à damier une fois franchie. */
function Repere({ x, y, s, statut, cote, compact }: RepereProps) {
  const recul = 14 + 26 * s;
  const plafond = (compact ? COMPACT_BAND.top : 0) + 36 * s + 6;
  const sol = (compact ? COMPACT_BAND.top + COMPACT_BAND.height : H) - 7;
  const exterieur = y + cote * recul;
  const pied = exterieur > sol || exterieur < plafond ? clamp(y - cote * recul, plafond, sol) : exterieur;
  const lit = statut === 'current';
  const done = statut === 'done';
  return (
    <g transform={`translate(${f(x)} ${f(pied)}) scale(${f(s)})`}>
      <ellipse cx={1} cy={1} rx={8} ry={1.8} fill={R.rocheOmbre} opacity={0.45} />
      <EtudePeinte nom="fleche-virage" x={-17} y={-36} width={34} height={37} preserveAspectRatio="xMidYMax meet" opacity={statut === 'todo' ? 0.76 : 1}>
        <path d="M0 0v-30m-12 4h20l-5-5m5 5-5 5" stroke={R.metal} strokeWidth={2.8} fill="none" />
      </EtudePeinte>
      {lit && <circle cx={-9} cy={-24} r={2.2} fill={R.lumiere} />}
      {done && <path d="M-11 -22l3 3 5-6" stroke={R.encre} strokeWidth={1.8} fill="none" strokeLinecap="round" />}
    </g>
  );
}

/** Le portique d'arrivée : deux pylônes, une bannière à damier, la ligne à damier posée sur la piste, un fanion à l'accent. Pied = bout de la route. */
function Arrivee({ s, atteinte }: ArriveeProps) {
  return <PortiquePeint s={s} atteint={atteinte} />;
}

function Pion({ s }: PionProps) {
  const cont = (c: string) => darken(c, 46);
  const roue = (cx: number, cy: number, rr: number) => (
    <g>
      <circle cx={cx} cy={cy} r={rr} fill={R.encre} />
      <circle cx={cx} cy={cy} r={rr * 0.42} fill={R.metalClair} />
      <path d={`M${f(cx - rr * 0.8)} ${f(cy - rr * 0.5)}A${f(rr * 0.9)} ${f(rr * 0.9)} 0 0 1 ${f(cx + rr * 0.3)} ${f(cy - rr * 0.9)}`} stroke={mix(R.metal, 70, R.mur)} strokeWidth={1.4} strokeLinecap="round" fill="none" />
    </g>
  );
  return (
    <g transform={`scale(${f(s * 1.02)})`}>
      <ellipse cx={0} cy={1} rx={30} ry={4} fill={mix(R.encre, 30, R.roche)} />
      <EtudePeinte nom="kart" x={-32} y={-42} width={69} height={43} preserveAspectRatio="xMidYMax meet">
        {/* l'aileron arrière */}
        <path d="M-28 -17V-8M-20 -17V-8" stroke={R.metal} strokeWidth={1.8} strokeLinecap="round" fill="none" />
        <path d="M-31 -19H-15L-17 -15H-29Z" fill={R.encre} stroke={cont(R.encre)} strokeWidth={0.8} strokeLinejoin="round" />
        {roue(-14, -7.6, 7.8)}
        {/* la carrosserie : un coin bas, la lumière en haut, l'ombre sous le pilote */}
        <path d="M-27 -6.4Q-27 -12 -20 -12H4L18 -9.6L30 -7Q32.4 -6 30 -4.4L24 -3.6H-24Q-27 -3.6 -27 -6.4Z" fill={R.acc} stroke={darken(R.acc, 34)} strokeWidth={1} strokeLinejoin="round" />
        <path d="M-24 -11.6Q-18 -12 -8 -12L6 -12L16 -9.6Q4 -10.6 -10 -10Q-20 -9.6 -26 -8.4Z" fill={R.accClair} />
        <path d="M-20 -4.4H26Q22 -3.4 18 -3.6H-24Z" fill={R.accOmbre} />
        <path d="M26 -6H32" stroke={R.encre} strokeWidth={2.4} strokeLinecap="round" fill="none" />
        {/* le pilote : combinaison, casque blanc à bande d'accent, volant */}
        <path d="M-8 -12Q-8 -18 -3 -19Q2 -19 3 -13Z" fill={R.encre} />
        <path d="M2 -15L9 -13.4" stroke={R.encre} strokeWidth={2.4} strokeLinecap="round" fill="none" />
        <circle cx={10} cy={-13} r={2} fill={R.metalClair} />
        <circle cx={-3} cy={-24} r={5.8} fill={R.mur} stroke={cont(R.mur)} strokeWidth={0.9} />
        <path d="M-3.4 -24.4Q1 -25.4 2.8 -22.4L-2 -21.6Z" fill={R.encre} />
        <path d="M-8.4 -26Q-3 -29.6 2.6 -26.4" stroke={R.acc} strokeWidth={1.8} strokeLinecap="round" fill="none" />
        {roue(15, -6.4, 6.6)}
        <path d="M32 -4.4H38" stroke={R.metal} strokeWidth={2} strokeLinecap="round" fill="none" />
      </EtudePeinte>
      <path d="M-22 -24l6 1.2" fill="none" stroke={R.acc} strokeWidth={1.6} strokeLinecap="round" />
    </g>
  );
}

export const circuit: UniversArt = {
  ligne,
  degrades: ['ciel', 'halo', 'lueur'],
  Fond,
  Repere,
  Arrivee,
  AvantPlan: () => null,
  Pion,
  echelle: (d) => 0.7 + 0.6 * Math.pow(d, 1.3),
  echellePion: (d) => 1.0 + 0.4 * Math.pow(d, 0.7),
  compactRepere: 0.8,
  compactPion: 1.4,
  devantRoute: 0,
  levee: 0,
  anneau: { rx: 38, ry: 8, dy: -1 },
  foyer: { dy: 44, r: 34 },
  largeurRoute: 5.4,
  ecart: 78,
  amarre: [-58, 3],
  inclinaison: 0.45,
  horizon: HZ,
};
