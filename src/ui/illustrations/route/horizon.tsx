/**
 * HORIZON : des vallons et un chemin de crête. Des crêtes en trois plans dans la brume, un horizon haut (≈ 36 % de la hauteur) et un
 * grand ciel doré.
 *
 * Palette : les verts de la terre (`R.vert`, `R.terre`) tirés vers la brume pour les plans lointains (perspective atmosphérique), la
 * pierre grise des cairns (`R.roche*`), le bois et la tuile du refuge (`R.terre`, `R.rougeOmbre`) ; `R.u3` (la lumière de l'univers) ne
 * sert qu'aux fenêtres allumées du refuge. Le ciel et l'astre sont ceux du kit.
 * Lumière : matin doré à gauche (soleil bas, bande claire au sommet de chaque colline) ; Soir = nuit de campagne (lune, étoiles,
 * vallons bleu nuit, fenêtres du refuge allumées).
 * Repère : le CAIRN : pierres éparses dans la brume / cairn net, en cours / cairn net portant un fanion à l'accent, franchi.
 * Pion : le RANDONNEUR (veste à l'accent, sac, bâton). Arrivée : le REFUGE (toit, fumée, fenêtres, fanion à l'accent).
 */

import { FigurineEnMarche } from './FigurineEnMarche';
import { EtudePeinte, PaysagePeint } from '@/ui/illustrations/atelier/Peinture';
import {
  Astre,
  Cairn,
  Ciel,
  Cypres,
  darken,
  Etoiles,
  f,
  Fanion,
  Filament,
  Fin,
  hasard,
  Jour,
  lisse,
  Lointain,
  Lueur,
  Maison,
  mix,
  Nuage,
  Nuit,
  points,
  type Pt,
  R,
  Refuge,
  rugueux,
  tache,
  voile,
} from '@/ui/illustrations/atelier';
import { clamp, courbeDeLigne, courbeParNoeuds } from './geometry';
import type { ArriveeProps, FondProps, Ligne, PionProps, RepereProps, UniversArt } from './types';

const H = 250;
const HZ = 92;

/** Le chemin descend au premier plan, remonte sur la colline, s'enfonce dans un vallon, puis grimpe vers le refuge, loin à droite. */
const ligne: Ligne = {
  profondeur: (() => {
    const courbe = courbeParNoeuds([[0, 0.92], [0.1, 1], [0.24, 0.8], [0.36, 0.56], [0.5, 0.7], [0.62, 0.52], [0.76, 0.3], [0.88, 0.12], [1, 0]]);
    return (t: number) => clamp(courbe(t), 0, 1);
  })(),
  yPlein: (d) => 142 + 84 * d,
  yCompact: (d) => 138 + 46 * d,
};

/** Une crête : une somme de deux ondes (la colline), échantillonnée tous les 40 unités, lissée. */
function crete(w: number, base: number, a1: number, l1: number, p1: number, a2: number, l2: number, p2: number): Pt[] {
  const pts: Pt[] = [];
  for (let x = -24; x <= w + 40; x += 40) pts.push([x, base + a1 * Math.sin(x / l1 + p1) + a2 * Math.sin(x / l2 + p2)]);
  return pts;
}

/** Une colline : le corps, puis la bande de lumière au sommet (la lumière vient de la gauche, haute). Fermée par le bas de la scène. */
function Colline({ pts, couleur, graine, bande = 11 }: { pts: readonly Pt[]; couleur: string; graine: number; bande?: number }) {
  const r = hasard(graine);
  const dessus = pts.map(([x, y]): Pt => [x, y]);
  const corps = [...dessus, [dessus[dessus.length - 1][0], H + 6] as Pt, [dessus[0][0], H + 6] as Pt];
  // La bande claire : le haut de la colline, plus épaisse du côté éclairé (les pentes qui descendent vers la droite).
  const bas: Pt[] = dessus.map(([x, y], i) => {
    const pente = i < dessus.length - 1 ? dessus[i + 1][1] - y : 0;
    return [x, y + clamp(bande - pente * 0.9, 3, bande + 6)];
  });
  const lumiere = [...dessus, ...bas.reverse()];
  return (
    <g>
      <path d={rugueux(corps, 1.1, r, { sub: 1 })} fill={couleur} />
      <path d={lisse(lumiere, true)} fill={mix(R.lueur, 17, couleur)} />
    </g>
  );
}

function Fond({ w, compact }: FondProps) {
  const r = hasard(14);
  const loin = crete(w, 80, 6, 61, 0.4, 5, 29, 1.7);
  const cote = crete(w, 92, 4, 47, 2.1, 3, 23, 0.3);
  const collines: ReadonlyArray<readonly [Pt[], string, number]> = [
    [crete(w, 108, 7, 83, 0.9, 4, 37, 2.2), voile(R.vert, 0.52), 31],
    [crete(w, 132, 11, 97, 2.6, 5, 41, 0.6), voile(R.vert, 0.3), 32],
    [crete(w, 172, 12, 131, 4.1, 6, 53, 1.1), R.vert, 33],
  ];
  // Quelques cyprès et un bosquet sur les crêtes du milieu : plus petits au loin, plus grands près (profondeur).
  const arbres: Array<[number, number, number]> = [];
  for (let x = 60; x < w - 100; x += 90 + r.range(0, 60)) {
    const y = collines[1][0].reduce((m, [px, py]) => (Math.abs(px - x) < Math.abs(m[0] - x) ? [px, py] : m), [9999, 0] as Pt)[1];
    arbres.push([x, y + 8 + r.range(0, 6), 0.5 + r.range(0, 0.25)]);
  }
  const buissons = arbres.filter((_, i) => i % 3 === 1).map(([x, y]) => tache(x + 18, y + 2, 14, 6, r, 0.1, 8)).join('');
  const champs = collines[1][0]
    .filter((_, i) => i % 3 === 1)
    .map(([x, y], i) => rugueux([[x - 30, y + 18], [x + 40, y + 10 + (i % 2) * 6], [x + 78, y + 24], [x + 6, y + 34]], 1.4, r, { sub: 2 }))
    .join('');
  const crete1 = collines[1][0];
  const villageX = w * 0.17;
  const villageY = (crete1.reduce((m, [px, py]) => (Math.abs(px - villageX) < Math.abs(m[0] - villageX) ? [px, py] : m), [9999, 0] as Pt)[1]) + 14;
  const village: Array<[number, number, number, number]> = [[villageX, villageY, 11, 8], [villageX + 15, villageY + 2, 9, 7], [villageX + 28, villageY - 1, 12, 9], [villageX + 44, villageY + 3, 9, 7]];
  const brebis = Array.from({ length: 6 }, (_, i) => tache(w * 0.56 + i * 15 + r.soft() * 5, 134 + (i % 2) * 5 + r.soft() * 3, 5.4, 3.4, r, 0.1, 7)).join('');
  const tetes = Array.from({ length: 6 }, (_, i) => `M${f(w * 0.56 + i * 15 + 5)} ${f(134 + (i % 2) * 5 + 1)}h.01`).join('');
  const fleurs: Pt[][] = [[], [], []];
  for (let i = 0; i < 46; i += 1) fleurs[i % 3].push([r.range(20, w - 20), r.range(200, 246)]);
  const brins: string[] = [];
  for (let x = 20; x < w; x += 55 + r.range(0, 40)) {
    const y = 192 + r.range(0, 52);
    brins.push(`M${f(x)} ${f(y)}q1.2-6 -1-10M${f(x + 3)} ${f(y)}q2-7 1.5-11M${f(x + 6)} ${f(y)}q.6-5 3-8`);
  }
  // Le chemin : un ruban de terre foulée, plus large près de nous, qui suit la route (la route faite se pose dessus).
  const courbe = courbeDeLigne(ligne, w, compact);
  const haut: Pt[] = courbe.map(([x, y]) => {
    const d = clamp((y - 140) / 90, 0, 1);
    return [x, y - (4 + 5 * d)];
  });
  const bas: Pt[] = courbe.map(([x, y]) => {
    const d = clamp((y - 140) / 90, 0, 1);
    return [x, y + (4 + 5 * d)];
  });
  const ruban = lisse([...haut, ...bas.reverse()], true, 0.6);
  return (
    <>
      <Ciel w={w} hz={HZ} />
      <Etoiles w={w} hauteur={HZ - 10} nombre={Math.round(34 * Math.max(1, w / 1000))} graine={17} />
      <Astre cx={Math.min(190, w * 0.2)} cy={52} r={22} halo={130} />
      <Nuage cx={w * 0.36} cy={44} w={150} h={26} graine={3} />
      <Nuage cx={w * 0.64} cy={34} w={110} h={20} graine={5} />
      <Nuage cx={w * 0.43} cy={76} w={84} h={14} graine={6} />
      <Filament x1={w * 0.5} y1={18} x2={w * 0.62} y2={16} />
      <Jour>
        <Fin>
          <path d={`M${f(w * 0.55)} 50q5-5 10 0q5-5 10 0M${f(w * 0.58)} 62q4-4 8 0q4-4 8 0M${f(w * 0.8)} 44q5-5 10 0q5-5 10 0`} fill="none" stroke={mix(R.encre, 55, R.cielBas)} strokeWidth={1.8} strokeLinecap="round" />
        </Fin>
      </Jour>
      <Lointain pts={[...loin, [w + 40, HZ + 1], [-24, HZ + 1]]} plan="loin" graine={7} amp={1.6} />
      <Lointain pts={[...cote, [w + 40, HZ + 1], [-24, HZ + 1]]} plan="cote" graine={8} amp={1.4} />
      <rect x={-24} y={HZ} width={w + 48} height={H - HZ + 6} fill={voile(R.vert, 0.62)} />
      {collines.slice(0, 2).map(([pts, couleur, g]) => (
        <Colline key={g} pts={pts} couleur={couleur} graine={g} />
      ))}
      {/* la brume du vallon : deux lavis posés entre les collines (comptés) */}
      <ellipse cx={w * 0.3} cy={128} rx={w * 0.2} ry={7} fill={R.brume} opacity={0.5} />
      <ellipse cx={w * 0.74} cy={118} rx={w * 0.17} ry={6} fill={R.brume} opacity={0.5} />
      {arbres.map(([x, y, s], i) => (
        <g key={i} transform={`translate(${f(x)} ${f(y)}) scale(${f(s)})`}>
          <Cypres />
        </g>
      ))}
      <path d={buissons} fill={mix(R.vert, 62, R.vertOmbre)} />
      {/* un village sur le flanc de la colline lointaine : de petites maisons dans la brume */}
      {village.map(([x, y, mw, mh], i) => (
        <Maison key={i} x={x} y={y} w={mw} h={mh} toit={voile(R.rouge, 0.32)} mur={voile(R.mur, 0.3)} />
      ))}
      {/* des champs de blé sur les pentes du milieu : l'or du matin dans les verts */}
      <path d={champs} fill={mix(R.lumiere, 22, R.vert)} />
      <Nuit>
        <rect x={-24} y={HZ} width={w + 48} height={H - HZ + 6} fill={R.cielHaut} opacity={0.34} />
      </Nuit>
      <Colline pts={collines[2][0]} couleur={collines[2][1]} graine={collines[2][2]} bande={14} />
      <path d={brebis} fill={R.mur} stroke={mix(R.rocheOmbre, 40, R.vert)} strokeWidth={0.8} />
      <path d={tetes} fill="none" stroke={R.encre} strokeWidth={3} strokeLinecap="round" />
      <Fin niveau={2}>
        {[R.lumiere, R.mur, R.rougeClair].map((couleur, i) => (
          <path key={i} d={points(fleurs[i])} fill="none" stroke={couleur} strokeWidth={2.6} strokeLinecap="round" />
        ))}
        <path d={brins.join('')} fill="none" stroke={R.vertOmbre} strokeWidth={1.8} strokeLinecap="round" />
      </Fin>
      <PaysagePeint nom="horizon" width={w} height={H} />
      <path d={ruban} fill={mix(R.terre, 80, R.vert)} opacity={0.38} />
    </>
  );
}

/** La pierre : plus claire que la roche brute, pour tenir sur le vert de nuit comme de jour. */
const PIERRE = mix(R.rocheClair, 58, R.roche);

/** Un cairn : pierres empilées, en trois valeurs. À faire : trois pierres éparses dans la brume. Franchi : un fanion à l'accent. */
function Repere({ x, y, s, statut, reduit }: RepereProps) {
  const lit = statut !== 'todo';
  const brume = lit ? 0 : 0.44;
  const c = (couleur: string) => voile(couleur, brume);
  const ombreSol = <ellipse cx={0} cy={2} rx={22} ry={4.2} fill={mix(R.rocheOmbre, 26, R.terre)} />;
  if (!lit) {
    return (
      <g transform={`translate(${f(x)} ${f(y)}) scale(${f(s * 1.18)})`}>
        {ombreSol}
        <path d="M-18 1Q-19-6-11-7Q-3-8-1 0Q-3 3-10 3Q-16 4-18 1ZM3 2Q2-4 8-5Q15-6 17-1Q15 3 9 3Q4 3 3 2ZM-6-3Q-7-8-2-9Q3-9 4-5Q2-2-2-2Q-5-2-6-3Z" fill={c(PIERRE)} />
        {reduit ? null : <path d="M-16-2Q-14-6-9-6.4M5-1Q8-4 12-4M-5-5.4Q-3-8-1-7.6" fill="none" stroke={c(R.rocheClair)} strokeWidth={1.4} strokeLinecap="round" />}
      </g>
    );
  }
  // Plus de six étapes : la forme réduite (trois pierres, un fanion en deux traits) pour tenir le budget d'un bandeau.
  if (reduit) {
    const pr: ReadonlyArray<readonly [number, number, number, number]> = [[0, -4, 15, 5.4], [0.8, -10.6, 12, 4.8], [-0.6, -16.6, 9.4, 4.2]];
    const forme = (p: readonly [number, number, number, number], dx = 0, dy = 0, k = 1): string => tache(p[0] + dx, p[1] + dy, p[2] * k, p[3] * k, hasard(Math.round(p[2] * 7)), 0.08, 8);
    return (
      <g transform={`translate(${f(x)} ${f(y)}) scale(${f(s * 1.14)})`}>
        <EtudePeinte nom="cairn" x={-16} y={-23} width={33} height={25} preserveAspectRatio="xMidYMax meet">
          <path d={pr.map((p) => forme(p)).join('')} fill={darken(PIERRE, 26)} stroke={darken(R.roche, 30)} strokeWidth={0.9} />
          <path d={pr.map((p) => forme(p, -p[2] * 0.1, -p[3] * 0.2, 0.84)).join('')} fill={PIERRE} />
        </EtudePeinte>
        {statut === 'done' ? (
          <>
            <path d="M1 -18V-42" stroke={R.metal} strokeWidth={2} strokeLinecap="round" fill="none" />
            <path d="M2 -42L18 -37L2 -32Z" fill={R.acc} stroke={R.accOmbre} strokeWidth={1} strokeLinejoin="round" />
          </>
        ) : null}
      </g>
    );
  }
  // Franchi ou en cours : le cairn PARTAGÉ avec le bandeau du Hors-piste (quatre pierres en trois valeurs) ; franchi, un fanion à l'accent le couronne.
  return (
    <g transform={`translate(${f(x)} ${f(y)}) scale(${f(s * 1.14)})`}>
      <Cairn />
      {statut === 'done' ? <Fanion x={1} y={-23} h={32} /> : null}
    </g>
  );
}

/** Le refuge : le refuge PARTAGÉ avec le Hors-piste (chalet de bois, toit rouge, cheminée qui fume) sur sa butte, ses fenêtres éclairées la nuit, un fanion à l'accent. */
function Arrivee({ y, s, atteinte }: ArriveeProps) {
  return (
    <g transform={`translate(0 ${f(y + 2)}) scale(${f(1.0 * s)})`}>
      <ellipse cx={3} cy={1} rx={49} ry={3.5} fill={R.rocheOmbre} opacity={0.26} />
      <Refuge s={1.55} />
      {atteinte && <Lueur r={15} cx={5} cy={-16} />}
    </g>
  );
}

/** Le randonneur : un bonnet, une veste à l'accent cernée d'ombre, un sac, un bâton. Il marche vers l'arrivée. Pieds à l'origine. */
function Pion({ s, pas }: PionProps) {
  const peau = mix(R.lumiere, 28, R.mur);
  const cont = (c: string) => darken(c, 45);
  const pant = mix(R.encre, 70, R.vert);
  return (
    <g transform={`scale(${f(s * 1.04)})`}>
      <ellipse cx={1} cy={1} rx={13} ry={2.8} fill={mix(R.rocheOmbre, 30, R.terre)} />
      <FigurineEnMarche pas={pas} nom="randonnee" autre="randonnee-pas" arret="randonnee-repos" x={-22} y={-57} width={44} height={59} preserveAspectRatio="xMidYMax meet">
        {/* le bâton, loin du corps */}
        <path d="M13 -26L16 1" stroke={R.rocheOmbre} strokeWidth={1.6} strokeLinecap="round" fill="none" />
        {/* jambes : une en arrière dans l'ombre, une en avant */}
        <path d="M-1.5 -15L-7 -1" stroke={cont(pant)} strokeWidth={4.8} strokeLinecap="round" fill="none" />
        <path d="M2 -15L7.4 -2" stroke={pant} strokeWidth={4.8} strokeLinecap="round" fill="none" />
        <path d="M-9.6 -0.6h5M6.2 -1.2h5.6" stroke={R.encre} strokeWidth={3.4} strokeLinecap="round" fill="none" />
        {/* le sac, à l'ombre de l'accent, derrière le torse */}
        <path d="M-14 -34Q-17-22-13-16L-6-17L-4-34Z" fill={R.accOmbre} stroke={cont(R.accOmbre)} strokeWidth={0.9} strokeLinejoin="round" />
        <path d="M-13 -32Q-14.6-25-12.6-19" stroke={R.accClair} strokeWidth={1.2} strokeLinecap="round" fill="none" />
        {/* la veste, à l'accent, cernée d'ombre */}
        <path d="M-6 -35Q0 -39 6 -35L7.4 -15H-6.6Z" fill={R.acc} stroke={darken(R.acc, 34)} strokeWidth={0.9} strokeLinejoin="round" />
        <path d="M-6 -35Q-4 -37 -1 -37L-3 -15H-6.6Z" fill={R.accClair} />
        <path d="M5 -32L10 -24L12 -26" stroke={darken(R.acc, 34)} strokeWidth={4.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        <path d="M5 -32L10 -24L12 -26" stroke={R.acc} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        {/* la tête et le bonnet */}
        <circle cx={0.4} cy={-42} r={5.4} fill={peau} stroke={cont(peau)} strokeWidth={0.9} />
        <path d="M-5.4 -43Q-5.6 -51 0.6 -51.4Q6.2 -51 5.6 -43Q0 -45.4 -5.4 -43Z" fill={R.terre} stroke={cont(R.terre)} strokeWidth={0.9} strokeLinejoin="round" />
        <path d="M-5.6 -43.4H5.8" stroke={cont(R.terre)} strokeWidth={1.8} strokeLinecap="round" fill="none" />
      </FigurineEnMarche>
    </g>
  );
}

export const horizon: UniversArt = {
  ligne,
  degrades: ['ciel', 'halo', 'lueur'],
  Fond,
  Repere,
  Arrivee,
  AvantPlan: () => null,
  Pion,
  echelle: (d) => 0.5 + 0.62 * Math.pow(d, 1.4),
  echellePion: (d) => 0.86 + 0.3 * Math.pow(d, 0.7),
  compactRepere: 0.7,
  compactPion: 1.05,
  devantRoute: 0.7,
  levee: 4,
  anneau: { rx: 30, ry: 6.4, dy: 0 },
  foyer: { dy: 20, r: 30 },
  largeurRoute: 3.6,
  ecart: 62,
  amarre: [-66, 6],
  inclinaison: 0,
  horizon: HZ,
};
