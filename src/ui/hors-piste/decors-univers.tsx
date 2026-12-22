/**
 * Les cinq univers du Hors-piste, dessinés UNE fois, à trois échelles : le bandeau du hub (1 000 × 250, `PaysageBandeau`), la vue
 * lointaine derrière la fenêtre des portes (`VueFenetre`) et le repère d'étape du timbre (`RepereTimbre`). Ils ont le même sujet que les
 * routes (`z-route`, tableau de `specs/13_illustrations/zones/z-route.md` § 2), dessinés ici à notre échelle : on ne copie pas le code.
 *
 * | Univers   | Sujet, ligne d'horizon                    | Repère d'étape | Arrivée                  |
 * |-----------|-------------------------------------------|----------------|--------------------------|
 * | traversee | mer calme, horizon bas ; phare au premier | phare          | le port, son fanion      |
 * | horizon   | trois crêtes dans la brume, ciel doré     | cairn          | le refuge, sa fumée      |
 * | falaise   | paroi en strates qui monte, pas d'horizon | prise          | le relais (chaîne, anneau) |
 * | orbite    | limbe d'une planète, orbites en pointillé | planète        | la station orbitale      |
 * | circuit   | piste en virages, tribune, horizon plat   | balise         | la ligne à damier        |
 *
 * Palette. Traversée : les rôles de mer du kit. Les quatre autres : la dominante `R.u1…u4` de l'univers mélangée aux rôles de valeur
 * (`brume`, `roche`, `vert`, `lumiere`, `ecume`…) pour que la lumière du jour devienne une nuit (`tokens.css`), sans second dessin.
 *
 * Le Hors-piste, c'est sortir du chemin balisé : chaque bandeau montre une PISTE BALISÉE (une rangée de balises, droite) et la VOIE de
 * l'enfant (à l'accent, cernée de clair, R5) qui s'en écarte vers une arrivée, la plus grande chose de la scène, plantée d'un fanion.
 */

import { RelaisPeint, PortiquePeint } from '@/ui/illustrations/atelier/arrivees';
import { AsphaltePeint, PaysagePeint } from '@/ui/illustrations/atelier/Peinture';
import type { ReactNode } from 'react';
import {
  Astre,
  CadrePeint,
  Cairn,
  Ciel,
  courbeDeRoute,
  Cretes,
  Cypres,
  darken,
  Decor,
  Defs,
  type Detail,
  Etoiles,
  f,
  Filament,
  Fin,
  hasard,
  Jour,
  Lisere,
  Lointain,
  Lueur,
  Mer,
  mix,
  mouettes,
  Nuage,
  Nuit,
  Phare,
  points,
  polyligne,
  Port,
  type Pt,
  R,
  Reflet,
  Refuge,
  rugueux,
  Station,
  tache,
  traitDe,
  Tribune,
  useIdLocal,
  voile,
} from '@/ui/illustrations/atelier';
import type { ResolvedUnivers } from '@/ui/univers';
import { cn } from '@/ui/cn';

export const W = 1000;
export const H = 250;

const AUCUN = 'none';
const ROND = { strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const mer4 = () => mix(R.mer4, 40, R.mer2);
const sx = (pts: ReadonlyArray<readonly [number, number]>): Pt[] => pts.map(([x, y]) => [x, y] as Pt);

/* -------------------------------------------------------------------------- */
/* Les pièces communes : fanion, piste balisée, voie                           */
/* -------------------------------------------------------------------------- */

/** La voie de l'enfant : l'accent cerné de clair (le liseré du kit), un peu plus épais qu'une route de carte (le bandeau est petit). */
function Voie({ jalons }: { jalons: ReadonlyArray<readonly [number, number]> }) {
  return <Lisere d={polyligne(courbeDeRoute(sx(jalons), 14))} large={3.3} contour={1.3} />;
}

/**
 * La piste balisée : des points d'écume (ou de craie) en ligne droite, et une balise tous les `pas`. `balise` dessine UNE balise
 * autour de (0, 0) = son pied. Détail moyen : à 288 px, c'est la ligne et le rythme qui se lisent.
 */
function PisteBalisee({ y, x0 = 24, x1 = 976, pas = 68, couleur, balise }: { y: number; x0?: number; x1?: number; pas?: number; couleur: string; balise: ReactNode }) {
  const n = Math.floor((x1 - x0) / pas);
  return (
    <Fin niveau={2}>
      <path d={`M${x0} ${y}H${x1}`} stroke={couleur} strokeWidth={4} strokeLinecap="round" strokeDasharray="0.1 12" fill={AUCUN} />
      {Array.from({ length: n + 1 }, (_, i) => (
        <g key={i} transform={`translate(${f(x0 + i * pas)} ${y})`}>
          {balise}
        </g>
      ))}
    </Fin>
  );
}

/* -------------------------------------------------------------------------- */
/* Les arrivées et les repères                                                  */
/* -------------------------------------------------------------------------- */

/** Un mât d'éclairage : un pylône, une rampe de lampes ; allumé la nuit (une lueur, jamais un flou). */
function Mat({ x, y, h = 60 }: { x: number; y: number; h?: number }) {
  return (
    <g transform={`translate(${f(x)} ${f(y)})`}>
      <path d={`M0 0V${-h}`} stroke={traitDe(R.metal)} strokeWidth={4} strokeLinecap="round" fill={AUCUN} />
      <path d={`M0 0V${-h}`} stroke={R.metal} strokeWidth={2.2} strokeLinecap="round" fill={AUCUN} />
      <rect x={-10} y={-h - 6} width={20} height={7} rx={1.6} fill={R.metal} stroke={traitDe(R.metal)} strokeWidth={0.8} />
      <path d={points([[-6, -h - 2.4], [0, -h - 2.4], [6, -h - 2.4]])} stroke={R.lueur} strokeWidth={3.2} strokeLinecap="round" fill={AUCUN} />
      <Nuit>
        <g transform={`translate(0 ${-h - 3})`}>
          <Lueur r={34} />
        </g>
      </Nuit>
    </g>
  );
}

/* -------------------------------------------------------------------------- */
/* Les cinq bandeaux (1 000 × 250)                                              */
/* -------------------------------------------------------------------------- */

function BandeauTraversee() {
  const HZ = 108;
  const bouee = (
    <g>
      <ellipse cx={1} cy={1} rx={8} ry={2} fill={mer4()} />
      <path d="M-5 0Q-6.4 -9 0 -12Q6.4 -9 5 0Z" fill={R.rouge} stroke={traitDe(R.rouge)} strokeWidth={0.9} />
      <path d="M-5.4 -4H5.4L5.1 -7H-5.1Z" fill={R.mur} />
      <path d="M0 -12V-19" stroke={R.metal} strokeWidth={1.4} strokeLinecap="round" />
    </g>
  );
  return (
    <>
      <Defs noms={['ciel', 'mer', 'halo', 'mur', 'rouge', 'faisceau', 'lueur']} />
      <CadrePeint w={W} h={H} marge={7} amp={2.4} graine={21}>
        <Ciel w={W} hz={HZ} />
        <Etoiles w={W} hauteur={HZ - 14} nombre={40} graine={11} />
        <Astre cx={196} cy={58} r={24} halo={150} />
        <Nuage cx={436} cy={44} w={150} h={28} graine={3} />
        <Nuage cx={640} cy={74} w={112} h={20} graine={4} />
        <Nuage cx={862} cy={38} w={176} h={32} graine={5} />
        <Filament x1={560} y1={20} x2={700} y2={16} />
        <Jour>
          <Fin>
            <path d={mouettes([[330, 38, 3.4], [366, 28, 2.8], [610, 22, 3], [760, 52, 2.6]])} stroke={mix(R.encre, 60, R.cielBas)} strokeWidth={1.8} strokeLinecap="round" fill={AUCUN} />
          </Fin>
        </Jour>
        <Lointain pts={sx([[-10, HZ + 1], [-10, 96], [28, 88], [52, 92], [84, 79], [122, 90], [152, 86], [190, 100], [226, 107], [256, HZ + 1]])} plan="loin" graine={7} />
        <Fin niveau={2}>
          <path d="M470 108L478 94L478 108ZM486 108L492 98L492 108Z" fill={mix(R.mur, 60, R.brume)} />
        </Fin>
        <Lointain pts={sx([[-10, HZ + 1], [-10, 103], [40, 99], [72, 105], [112, 100], [142, HZ + 1]])} plan="cote" graine={8} />
        <Mer w={W} hz={HZ} bas={H} densite={90} graine={21} />
        <Reflet cx={196} hz={HZ} />
        <Cretes w={W} hz={HZ} bas={H} nombre={14} />
        <PaysagePeint nom="traversee" width={W} height={H} />
        <g data-role="arrival" transform="translate(872 134)">
          <Port s={1.22} />
        </g>
        <PisteBalisee y={228} couleur={R.ecume} balise={bouee} />
        <Voie jalons={[[352, 230], [470, 220], [600, 198], [720, 168], [800, 150], [858, 140]]} />
        <Phare x={282} y={206} s={1.04} peint allume graine={3} />
      </CadrePeint>
    </>
  );
}

function BandeauHorizon() {
  const r = hasard(31);
  const sapin = (x: number, y: number, s: number) => (
    <g key={`${x}-${y}`} transform={`translate(${x} ${y}) scale(${s})`}>
      <Cypres />
    </g>
  );
  const poteau = (
    <g>
      <rect x={-2} y={-17} width={4} height={17} fill={R.bois} stroke={traitDe(R.bois)} strokeWidth={0.8} />
      <rect x={-2} y={-17} width={4} height={5} fill={R.rouge} />
    </g>
  );
  return (
    <>
      <Defs noms={['ciel', 'halo']} />
      <CadrePeint w={W} h={H} marge={7} amp={2.4} graine={22}>
        <Ciel w={W} hz={112} />
        <Etoiles w={W} hauteur={70} nombre={38} graine={12} />
        <Astre cx={236} cy={56} r={26} halo={170} />
        <Nuage cx={470} cy={40} w={170} h={30} graine={3} />
        <Nuage cx={760} cy={64} w={120} h={22} graine={6} />
        <Filament x1={520} y1={92} x2={690} y2={90} w={3.4} />
        <Jour>
          <Fin>
            <path d={mouettes([[380, 40, 3.2], [412, 52, 2.6], [650, 30, 3], [940, 44, 2.4]])} stroke={mix(R.encre, 60, R.cielBas)} strokeWidth={1.8} strokeLinecap="round" fill={AUCUN} />
          </Fin>
        </Jour>
        <Lointain pts={sx([[-10, 124], [-10, 80], [60, 66], [140, 78], [220, 60], [320, 76], [420, 62], [520, 80], [620, 64], [720, 78], [830, 58], [930, 74], [1010, 64], [1010, 124]])} plan="loin" graine={5} amp={1.6} />
        <Lointain pts={sx([[-10, 134], [-10, 100], [90, 90], [200, 102], [300, 88], [400, 100], [520, 86], [640, 102], [760, 90], [880, 98], [1010, 88], [1010, 134]])} plan="cote" graine={6} amp={1.6} />
        <path d={rugueux(sx([[-10, 252], [-10, 118], [120, 106], [260, 114], [400, 104], [540, 116], [680, 106], [820, 114], [1010, 102], [1010, 252]]), 1.8, r, { sub: 3 })} fill={voile(R.vert, 0.5)} />
        <path d={rugueux(sx([[-10, 252], [-10, 146], [140, 134], [300, 148], [460, 132], [620, 150], [780, 136], [1010, 146], [1010, 252]]), 2, r, { sub: 3 })} fill={voile(R.vert, 0.24)} />
        {[[120, 142, 1.1], [150, 146, 1.4], [572, 142, 1.2], [604, 148, 1.5], [938, 140, 1.3]].map(([x, y, s]) => sapin(x, y, s))}
        <path d={rugueux(sx([[-10, 252], [-10, 188], [160, 178], [340, 192], [520, 182], [700, 198], [880, 186], [1010, 192], [1010, 252]]), 2.2, r, { sub: 3 })} fill={R.vert} />
        <path d={rugueux(sx([[-10, 252], [-10, 222], [200, 214], [420, 226], [640, 216], [840, 228], [1010, 218], [1010, 252]]), 2, r, { sub: 3 })} fill={R.vertOmbre} />
        {[[40, 196, 2], [88, 204, 2.4], [770, 192, 2.1], [820, 200, 2.6], [958, 196, 2.3]].map(([x, y, s]) => sapin(x, y, s))}
        <PaysagePeint nom="horizon" width={W} height={H} />
        <g data-role="arrival" transform="translate(858 111)">
          <Refuge s={1.7} />
        </g>
        <g transform="translate(236 192)">
          <Cairn s={1.5} />
        </g>
        <PisteBalisee y={234} couleur={R.feuille} balise={poteau} />
        <Voie jalons={[[352, 236], [440, 216], [520, 188], [600, 160], [690, 142], [770, 128], [832, 114]]} />
      </CadrePeint>
    </>
  );
}

function BandeauFalaise() {
  const r = hasard(41);
  const roche = mix(R.u1, 34, R.roche);
  const claire = mix(R.rocheClair, 52, roche);
  const sombre = mix(R.rocheOmbre, 60, roche);
  const { id: clipId, url: clipUrl } = useIdLocal('paroi');
  const paroi = rugueux(sx([[-10, 252], [-10, -4], [320, -4], [420, 26], [540, 44], [640, 66], [720, 90], [790, 92], [830, 84], [858, 62], [884, 84], [930, 130], [1010, 160], [1010, 252]]), 2.4, r, { sub: 4 });
  const banc = (y0: number, t: number) => `M-10 ${y0}L1010 ${y0 - 150}L1010 ${y0 - 150 + t}L-10 ${y0 + t}Z`;
  return (
    <>
      <Defs noms={['ciel', 'halo']} />
      <CadrePeint w={W} h={H} marge={7} amp={2.4} graine={23}>
        <Ciel w={W} hz={H} />
        <Etoiles w={W} hauteur={130} nombre={36} graine={13} x={520} />
        <Astre cx={926} cy={40} r={20} halo={130} />
        <Nuage cx={764} cy={44} w={120} h={22} graine={3} />
        <Lointain pts={sx([[560, 252], [600, 128], [650, 104], [720, 118], [790, 92], [870, 108], [940, 86], [1010, 100], [1010, 252]])} plan="loin" graine={3} amp={1.8} />
        <Lointain pts={sx([[700, 252], [740, 146], [800, 128], [880, 140], [960, 116], [1010, 128], [1010, 252]])} plan="cote" graine={4} amp={1.8} />
        <clipPath id={clipId}>
          <path d={paroi} />
        </clipPath>
        <path d={paroi} fill={roche} />
        <g clipPath={clipUrl}>
          <path d={rugueux(sx([[-10, 252], [-10, -4], [250, -4], [330, 60], [260, 150], [180, 252]]), 2, r, { sub: 3 })} fill={claire} />
          <path d={rugueux(sx([[1010, 252], [1010, 150], [900, 120], [820, 100], [770, 130], [760, 190], [800, 252]]), 2, r, { sub: 3 })} fill={sombre} />
          <path d={banc(60, 22)} fill={mix(R.pierre, 48, roche)} />
          <path d={banc(132, 28)} fill={mix(R.pierreClair, 44, roche)} />
          <path d={banc(198, 24)} fill={mix(R.pierre, 48, roche)} />
          <path d={banc(262, 26)} fill={mix(R.pierreClair, 44, roche)} />
          <path d={tache(150, 152, 22, 8, r, 0.12, 8) + tache(436, 104, 18, 7, r, 0.12, 8) + tache(300, 214, 24, 9, r, 0.12, 8) + tache(590, 70, 14, 6, r, 0.12, 8)} fill={mix(R.u3, 64, R.vert)} />
          <Fin niveau={2}>
            <path d="M60 40l40 -6M150 96l50 -8M80 150l46 -8M300 168l60 -10M420 120l50 -6M540 90l54 -6M660 140l46 -10M520 200l56 -12M770 160l40 -14" stroke={mix(R.rocheOmbre, 70, roche)} strokeWidth={2.2} strokeLinecap="round" fill={AUCUN} />
          </Fin>
        </g>
        <path d={paroi} fill={AUCUN} stroke={traitDe(roche)} strokeWidth={1.4} {...ROND} />
        <PaysagePeint nom="paroi" width={W} height={H} preserveAspectRatio="xMidYMax slice" />
        <Voie jalons={[[352, 228], [440, 208], [530, 172], [620, 142], [720, 118], [800, 96], [868, 84]]} />
        <g data-role="arrival" transform="translate(868 84)">
          <RelaisPeint />
        </g>
      </CadrePeint>
    </>
  );
}

function BandeauOrbite() {
  const r = hasard(51);
  const espace = useIdLocal('espace');
  const limbe = useIdLocal('planete');
  const cx = 156;
  const cy = 470;
  const rayon = 330;
  const disque = (x: number, y: number, rr: number) => `M${f(x - rr)} ${f(y)}a${rr} ${rr} 0 1 0 ${f(2 * rr)} 0a${rr} ${rr} 0 1 0 ${f(-2 * rr)} 0Z`;
  const planete = mix(R.u1, 46, R.mer3);
  return (
    <>
      <Defs
        noms={['halo']}
        clips={
          <linearGradient id={espace.id} x1="0" y1="0" x2="0" y2="1">
            <stop offset={0} stopColor={mix(R.u1, 24, R.cielZenith)} />
            <stop offset={0.7} stopColor={mix(R.u4, 26, R.cielHaut)} />
            <stop offset={1} stopColor={mix(R.u4, 22, R.cielBas)} />
          </linearGradient>
        }
      />
      <CadrePeint w={W} h={H} marge={7} amp={2.4} graine={24}>
        <rect width={W} height={H} fill={espace.url} />
        <Etoiles w={W} hauteur={H - 20} nombre={70} graine={14} />
        <Astre cx={560} cy={50} r={17} halo={120} />
        {/* les orbites en pointillé */}
        <g fill={AUCUN} stroke={mix(R.lueur, 50, R.cielHaut)} strokeWidth={2.4} strokeLinecap="round" strokeDasharray="0.1 9">
          <ellipse cx={380} cy={300} rx={560} ry={150} transform="rotate(-9 380 300)" />
          <ellipse cx={420} cy={290} rx={700} ry={210} transform="rotate(-9 420 290)" />
        </g>
        <circle cx={690} cy={70} r={9} fill={R.lueur} stroke={traitDe(R.lumiere)} strokeWidth={0.9} />
        <g transform="translate(440 52)">
          <ellipse cx={0} cy={0} rx={24} ry={5.6} fill={AUCUN} stroke={mix(R.ecume, 60, R.u4)} strokeWidth={2.4} transform="rotate(-16)" />
          <circle cx={0} cy={0} r={11} fill={mix(R.u4, 56, R.cielBas)} stroke={traitDe(R.u4)} strokeWidth={0.9} />
          <path d="M-9 -3Q0 -7 9 -3" stroke={mix(R.lueur, 40, R.u4)} strokeWidth={2} strokeLinecap="round" fill={AUCUN} />
        </g>
        <path d="M684 66q3-3 6 0M690 74q3-2 5 1" stroke={mix(R.lumiere, 40, R.lueur)} strokeWidth={1.6} strokeLinecap="round" fill={AUCUN} />
        {/* la planète : un limbe à gauche, éclairé en haut à gauche, un anneau d'air clair */}
        <circle cx={cx} cy={cy} r={rayon + 8} fill={mix(R.ecume, 46, R.u4)} />
        <circle cx={cx} cy={cy} r={rayon} fill={planete} stroke={traitDe(planete)} strokeWidth={1.2} />
        <clipPath id={limbe.id}>
          <circle cx={cx} cy={cy} r={rayon} />
        </clipPath>
        <g clipPath={limbe.url}>
          <path d={disque(cx, cy, rayon) + disque(cx + 40, cy + 34, rayon)} fillRule="evenodd" fill={mix(R.u1, 62, R.mer1)} />
          <path d="M-20 220Q80 196 200 206T420 188M-20 252Q100 226 240 238T450 224M60 292Q160 270 280 282" stroke={mix(R.lueur, 36, planete)} strokeWidth={9} strokeLinecap="round" fill={AUCUN} />
          <path d="M-20 150Q60 160 150 142M-20 190Q40 182 90 186" stroke={mix(R.lueur, 20, planete)} strokeWidth={5} strokeLinecap="round" fill={AUCUN} />
        </g>
        <PaysagePeint nom="orbite" width={W} height={H} />
        <g data-role="arrival" transform="translate(826 100)">
          <Station s={1.8} />
        </g>
        <PisteBalisee
          y={226}
          x0={330}
          couleur={R.lueur}
          pas={64}
          balise={
            <g>
              <circle cx={0} cy={-5} r={4.6} fill={R.metalClair} stroke={traitDe(R.metal)} strokeWidth={0.9} />
              <path d="M-8 -5H8" stroke={R.metal} strokeWidth={1.4} strokeLinecap="round" />
            </g>
          }
        />
        <Voie jalons={[[300, 196], [380, 178], [470, 156], [580, 134], [690, 114], [770, 104], [800, 100]]} />
        <path d={rugueux(sx([[-10, 252], [-10, 232], [60, 224], [130, 236], [210, 230], [290, 244], [330, 252]]), 1.4, r, { sub: 2 })} fill={mix(R.mer4, 70, planete)} />
      </CadrePeint>
    </>
  );
}

/** Le ruban de la piste : un contour (deux bords) calculé sur une ligne de milieu, plus large près de nous (perspective). */
function ruban(jalons: ReadonlyArray<readonly [number, number]>, largeur: (y: number) => number): { gauche: Pt[]; droite: Pt[]; centre: Pt[] } {
  const c = courbeDeRoute(sx(jalons), 12);
  const gauche: Pt[] = [];
  const droite: Pt[] = [];
  c.forEach((p, i) => {
    const a = c[Math.max(0, i - 1)];
    const b = c[Math.min(c.length - 1, i + 1)];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const n = Math.hypot(dx, dy) || 1;
    const nx = -dy / n;
    const ny = dx / n;
    const w = largeur(p[1]) / 2;
    gauche.push([p[0] + nx * w, p[1] + ny * w]);
    droite.push([p[0] - nx * w, p[1] - ny * w]);
  });
  return { gauche, droite, centre: c };
}

function BandeauCircuit() {
  const r = hasard(61);
  const HZ = 100;
  const piste = ruban([[-30, 236], [140, 232], [300, 214], [440, 178], [560, 152], [700, 150], [820, 156], [900, 154], [1040, 150]], (y) => 20 + (y - 130) * 0.5);
  const bord = (pts: readonly Pt[]) => polyligne(pts);
  const forme = `${bord(piste.gauche)}L${[...piste.droite].reverse().map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}Z`;
  const dy = piste.centre.find(([x]) => x >= 900)?.[1] ?? 154;
  const cone = (
    <g>
      <ellipse cx={0} cy={-1} rx={6} ry={1.8} fill={darken(R.vert, 30)} />
      <path d="M-4.4 -1L-1.6 -15H1.6L4.4 -1Z" fill={R.rouge} stroke={traitDe(R.rouge)} strokeWidth={0.8} />
      <path d="M-3 -6.4H3L2.2 -9.6H-2.2Z" fill={R.mur} />
    </g>
  );
  return (
    <>
      <Defs noms={['ciel', 'halo', 'herbe', 'lueur']} />
      <CadrePeint w={W} h={H} marge={7} amp={2.4} graine={25}>
        <Ciel w={W} hz={HZ} />
        <Etoiles w={W} hauteur={HZ - 14} nombre={34} graine={15} />
        <Astre cx={760} cy={50} r={22} halo={150} />
        <Nuage cx={360} cy={40} w={150} h={26} graine={3} />
        <Nuage cx={560} cy={68} w={104} h={18} graine={5} />
        <Lointain pts={sx([[-10, HZ + 1], [-10, 84], [70, 74], [150, 86], [260, 70], [380, 84], [480, HZ + 1]])} plan="loin" graine={4} amp={1.4} />
        <Lointain pts={sx([[640, HZ + 1], [690, 82], [790, 74], [880, 84], [960, 72], [1010, 80], [1010, HZ + 1]])} plan="cote" graine={5} amp={1.4} />
        <path d={rugueux(sx([[-10, HZ], [1010, HZ], [1010, 256], [-10, 256]]), 1.2, r, { sub: 4 })} fill={voile(R.vert, 0.38)} />
        <path d={rugueux(sx([[-10, 256], [-10, 150], [200, 140], [420, 150], [640, 138], [860, 144], [1010, 136], [1010, 256]]), 2.2, r, { sub: 4 })} fill={R.vert} />
        <g transform="translate(560 112)">
          <Tribune w={200} h={24} />
        </g>
        {[[520, 112, 0.9], [770, 112, 0.8], [800, 112, 1], [470, 114, 0.8], [250, 114, 0.7]].map(([x, y, s]) => (
          <g key={`${x}-${y}`} transform={`translate(${x} ${y}) scale(${s})`}>
            <Cypres />
          </g>
        ))}
        <PaysagePeint nom="circuit" width={W} height={H} />
        <AsphaltePeint d={forme} fond={mix(R.u1, 26, R.roche)} />
        <path d={bord(piste.gauche)} stroke={R.rouge} strokeWidth={5} fill={AUCUN} />
        <path d={bord(piste.gauche)} stroke={R.mur} strokeWidth={5} strokeDasharray="12 12" fill={AUCUN} />
        <path d={bord(piste.droite)} stroke={R.rouge} strokeWidth={4} fill={AUCUN} />
        <path d={bord(piste.droite)} stroke={R.mur} strokeWidth={4} strokeDasharray="10 10" fill={AUCUN} />
        <path d={bord(piste.centre)} stroke={R.lumiere} strokeWidth={2.2} strokeLinecap="round" strokeDasharray="14 14" fill={AUCUN} />
        <g data-role="arrival" transform={`translate(892 ${f(dy)})`}>
          <PortiquePeint />
        </g>
        <Mat x={470} y={146} h={48} />
        <Mat x={660} y={150} h={52} />
        <PisteBalisee y={232} couleur={R.feuille} balise={cone} pas={64} />
        <Voie jalons={[[352, 236], [450, 218], [540, 196], [630, 182], [720, 176], [800, 168], [868, dy + 4]]} />
      </CadrePeint>
    </>
  );
}

const BANDEAUX: Record<ResolvedUnivers, () => ReactNode> = {
  traversee: BandeauTraversee,
  horizon: BandeauHorizon,
  falaise: BandeauFalaise,
  orbite: BandeauOrbite,
  circuit: BandeauCircuit,
};

/** Le dessin du bandeau d'un univers, 1 000 × 250 (4 : 1). */
export function PaysageBandeau({ univers, detail, className }: { univers: ResolvedUnivers; detail?: Detail; className?: string }) {
  const Bandeau = BANDEAUX[univers];
  return (
    <Decor kind="bandeau" viewBox={`0 0 ${W} ${H}`} detail={detail} className={cn('block h-auto w-full', className)} preserveAspectRatio="xMidYMid slice" data={{ 'data-decor': univers }}>
      <Bandeau />
    </Decor>
  );
}
