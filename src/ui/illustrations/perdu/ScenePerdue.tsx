'use client';

/**
 * La scène de la page « introuvable » : une boussole qui a perdu le nord pointe, malgré tout, vers une maisonnette dont la fenêtre est
 * allumée. Perdu, mais rassurant : le chemin du retour se voit. Décor `aria-hidden`, sans texte, rien ne bouge.
 *
 * Une VRAIE SCÈNE (bible v1, type `scene`, 480 × 360 pour un affichage de 256 à 320 px de large, hors du disque d'avant), en trois plans (R2) :
 *   lointain  : le ciel, l'astre (le soleil bas le jour, la lune la nuit : jamais de soleil la nuit, R6), des étoiles, deux crêtes dans la brume ;
 *   plan moyen: la prairie, le chemin qui monte, la maisonnette (le seul point chaud de la scène : elle reste la seule lumière de Soir) et ses cyprès ;
 *   premier plan : deux rochers sombres qui cadrent, des herbes, et la boussole posée, l'aiguille à l'accent (cernée d'ombre : R5).
 * Un seul dessin pour les trois thèmes (rôles de `tokens.css`) ; aucun filtre ; ≈ 100 éléments pour un plafond de 600.
 */

import { EtudePeinte, PaysagePeint } from '@/ui/illustrations/atelier/Peinture';
import { cn } from '@/ui/cn';
import {
  Astre,
  CadrePeint,
  Ciel,
  contour,
  Cypres,
  darken,
  Decor,
  Defs,
  Etoiles,
  f,
  Fin,
  Goemon,
  graineDe,
  hasard,
  lighten,
  Lointain,
  Lueur,
  Maisonnette,
  mix,
  Nuage,
  Olivier,
  points,
  type Pt,
  R,
  RocherAvant,
  rubanChemin,
  rugueux,
  tache,
  voile,
} from '@/ui/illustrations/atelier';

const W = 480;
const H = 360;
const HZ = 196;
/** Le centre de la boussole, et la direction de la maisonnette vue d'elle : l'aiguille la montre. */
const BOUSSOLE: Pt = [285, 302];
const MAISON: Pt = [375, 168];
const ANGLE = (Math.atan2(MAISON[1] - BOUSSOLE[1], MAISON[0] - BOUSSOLE[0]) * 180) / Math.PI + 90;

/** La boussole, posée : un boîtier de métal, un cadran de papier, une aiguille à l'accent qui montre la maisonnette (le nord, lui, est ailleurs). */
function Boussole() {
  const [cx, cy] = BOUSSOLE;
  let graduations = '';
  for (let k = 0; k < 16; k += 1) {
    const a = (k * Math.PI) / 8;
    const r0 = k % 4 === 0 ? 31 : 37;
    graduations += `M${f(Math.sin(a) * r0)} ${f(-Math.cos(a) * r0)}L${f(Math.sin(a) * 42)} ${f(-Math.cos(a) * 42)}`;
  }
  const cuivre = mix(R.metal, 60, R.stylo);
  return (
    <g transform={`translate(${cx} ${cy}) scale(.91 .59)`}>
      <ellipse cx={4} cy={54} rx={62} ry={8.4} fill={R.solOmbre} />
      {/* le boîtier : l'épaisseur, le dessus clair, l'anneau, le cadran */}
      <circle cx={0} cy={7} r={54} fill={cuivre} />
      <circle cx={0} cy={0} r={54} fill={R.metalClair} stroke={contour(R.metal, 30)} strokeWidth={1.8} />
      <circle cx={0} cy={0} r={46.4} fill={R.metal} />
      <circle cx={0} cy={0} r={43} fill={R.feuille} stroke={R.feuilleOmbre} strokeWidth={1.4} />
      <path d="M-46 -8A46 46 0 0 1 -14 -43" fill="none" stroke={lighten(R.metalClair, 55)} strokeWidth={3.2} strokeLinecap="round" />
      <path d={graduations} stroke={R.stylo} strokeWidth={1.8} strokeLinecap="round" fill="none" />
      <circle cx={0} cy={0} r={27} fill="none" stroke={R.quadrillage} strokeWidth={1.2} />
      {/* la rose des vents imprimée sur le cadran, et le N rouge : le nord est ailleurs que là où pointe l'aiguille */}
      <path d="M0 -29L4.8 -4.8L29 0L4.8 4.8L0 29L-4.8 4.8L-29 0L-4.8 -4.8Z" fill={R.feuilleOmbre} stroke={mix(R.metal, 30, R.feuilleOmbre)} strokeWidth={0.9} strokeLinejoin="round" />
      <path d="M0 -29L4.8 -4.8L-4.8 -4.8Z" fill={R.rouge} />
      <path d="M0 -29L-4.8 -4.8L0 -3Z" fill={R.rougeClair} />
      {/* l'aiguille : la moitié de l'accent montre la maison, cernée de son ombre (R5) */}
      <g transform={`rotate(${f(ANGLE)})`}>
        <path d="M0 38L6.6 0L0 -4.6L-6.6 0Z" fill={R.metal} stroke={contour(R.metal, 30)} strokeWidth={1.3} strokeLinejoin="round" />
        <path d="M0 -38L6.6 0L0 4.6L-6.6 0Z" fill={R.acc} stroke={R.accOmbre} strokeWidth={1.6} strokeLinejoin="round" />
        <path d="M0 -36L-5 -1L0 2.6Z" fill={R.accClair} />
      </g>
      <circle cx={0} cy={0} r={4.6} fill={R.stylo} />
      <circle cx={-1.2} cy={-1.2} r={1.7} fill={R.metalClair} />
    </g>
  );
}

export function ScenePerdue({ className }: { className?: string }) {
  const r = hasard(graineDe('perdu'));
  const chemin = rubanChemin(
    [[238, 362], [246, 326], [272, 294], [308, 266], [342, 248], [368, 239]],
    52,
    9
  );
  const pierres = points([[244, 332], [258, 314], [270, 304], [292, 280], [318, 262], [336, 250], [252, 346], [276, 322]]);
  const fleurs = points([[212, 276], [224, 290], [296, 300], [326, 292], [390, 264], [262, 268], [404, 276]]);
  return (
    <Decor kind="scene" viewBox={`0 0 ${W} ${H}`} className={cn('block h-auto w-full', className)} data={{ 'data-scene': 'perdue' }}>
      <Defs noms={['ciel', 'halo', 'lueur']} />
      <CadrePeint w={W} h={H} marge={7} amp={2.2} graine={31}>
        {/* le lointain : le ciel, l'astre bas, les étoiles, les nuages, deux crêtes dans la brume */}
        <Ciel w={W} hz={HZ + 12} />
        <Astre cx={112} cy={148} r={23} halo={120} />
        <Etoiles w={W} hauteur={140} nombre={34} graine={13} />
        <Nuage cx={352} cy={78} w={130} h={32} graine={5} />
        <Nuage cx={78} cy={64} w={80} h={22} graine={9} />
        <Lointain plan="loin" graine={2} pts={[[0, 200], [24, 188], [62, 176], [96, 184], [132, 194], [176, 190], [224, 180], [270, 172], [318, 182], [368, 176], [420, 168], [456, 176], [480, 172], [480, 240], [0, 240]]} />
        <Lointain plan="cote" graine={6} pts={[[0, 208], [40, 198], [90, 201], [150, 207], [210, 201], [262, 194], [310, 203], [362, 197], [420, 190], [480, 196], [480, 244], [0, 244]]} />
        {/* le plan moyen : la prairie lointaine, puis la prairie proche, plus sombre (elle porte le regard jusqu'à la boussole) */}
        <path d={rugueux([[0, 226], [60, 215], [130, 212], [200, 221], [250, 227], [310, 218], [370, 211], [430, 215], [480, 221], [480, 362], [0, 362]], 1.4, r, { sub: 3 })} fill={voile(R.vert, 0.18)} />
        <path d={tache(120, 238, 90, 11, r, 0.08, 9) + tache(400, 244, 70, 9, r, 0.08, 9)} fill={mix(R.lueur, 12, R.vert)} />
        <path d={rugueux([[0, 262], [70, 254], [150, 259], [230, 272], [300, 264], [360, 253], [420, 257], [480, 262], [480, 362], [0, 362]], 1.6, r, { sub: 3 })} fill={mix(R.vertOmbre, 70, R.vert)} />
        {/* le chemin du retour : il monte de la boussole jusqu'à la porte, bordé de pierres claires */}
        <path d={chemin.d} fill={R.terre} stroke={darken(R.terre, 26)} strokeWidth={1.2} strokeLinejoin="round" />
        <path d={chemin.bord} fill="none" stroke={lighten(R.terre, 34)} strokeWidth={2.2} strokeLinecap="round" />
        <path d={pierres} stroke={R.rocheClair} strokeWidth={3.6} strokeLinecap="round" fill="none" />
        {/* la maisonnette, ses arbres, la lueur de sa fenêtre : le seul point chaud */}
        <g transform="translate(296 232)">
          <Cypres />
        </g>
        <g transform="translate(446 236) scale(0.9)">
          <Cypres />
        </g>
        <g transform="translate(284 242)">
          <Olivier graine={4} />
        </g>
        <g transform="translate(340 236) scale(1.32) translate(-340 -236)">
          <Maisonnette x={312} y={236} />
        </g>
        <Lueur cx={342} cy={216} r={64} jour={0.42} />
        <Fin niveau={2}>
          <path d={fleurs} stroke={R.lumiere} strokeWidth={3.2} strokeLinecap="round" fill="none" />
        </Fin>
        {/* le premier plan : deux rochers sombres cadrent, des herbes, et la boussole posée */}
        <RocherAvant graine={4} pts={[[0, 300], [26, 282], [66, 280], [98, 298], [112, 330], [96, 362], [0, 362]]} />
        <RocherAvant graine={9} pts={[[480, 316], [454, 298], [416, 303], [394, 324], [398, 362], [480, 362]]} />
        <Goemon x={92} y={300} hauteur={40} />
        <Goemon x={404} y={314} hauteur={34} />
        <PaysagePeint nom="retour" width={W} height={H} />
        <EtudePeinte nom="boussole" x={BOUSSOLE[0] - 54} y={BOUSSOLE[1] - 38} width={108} height={78} preserveAspectRatio="xMidYMid meet">
          <Boussole />
        </EtudePeinte>
        {/* Le vernis de la pointe reprend la couleur de l'enfant sur les deux cadrans peints. */}
        <g transform={`translate(${BOUSSOLE[0] - 54} ${BOUSSOLE[1] - 38}) scale(${108 / 260})`}>
          <path d="M187.4 27.5L162.1 57.8Q158.2 55 151.5 54.2Z" fill={R.acc} stroke={R.accOmbre} strokeWidth={.9} opacity={.87} />
          <path d="M185.1 30L160.4 54.8" stroke={R.accClair} strokeWidth={1.2} opacity={.7} />
        </g>
      </CadrePeint>
    </Decor>
  );
}
