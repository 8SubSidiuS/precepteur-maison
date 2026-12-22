'use client';

/**
 * Les deux portes du hub Hors-piste : des scènes de 320 × 190 (type `vignette`, ≤ 300 éléments), à l'ambiance de l'univers de l'enfant.
 *
 * - `PorteDetective` : le bureau du détective un soir de pluie douce — sa lampe, son tableau d'indices, la loupe sur une empreinte.
 * - `PorteStudio` : un établi sous une lampe suspendue, un carnet où deux mondes se croisent, des avions en papier.
 *
 * Trois plans : le MUR et la fenêtre (le fond est la scène de l'univers vue de loin, `fenetres-univers.tsx`), le MILIEU (le bureau ou
 * l'établi, la lampe), le PREMIER PLAN (la loupe, le carnet) : le sujet se lit sans le fond (R3). La lampe est le seul point chaud ; la
 * nuit, c'est elle qui devient la `Lueur` (R1). Le mur et le sol prennent la dominante de l'univers (`R.u1`, `R.u2`) : c'est une scène
 * propre à un univers. Un seul dessin pour les trois thèmes (R6).
 *
 * REMPLIR LE CADRE (QA-06). La porte est posée dans un cadre dont la largeur dépend de l'écran (444 px à 1 180, 366 à 1 024, 341 en portrait,
 * 323 sur téléphone) et dont le dessin, à hauteur fixée (`h-36 sm:h-40`, `w-auto`), n'en prend que 303 ou 273 : le sol s'arrêtait net, de
 * chaque côté, sur le fond pâle du cadre. Le dessin déborde donc de son `viewBox` (`overflow="visible"`, l'enveloppe HTML découpe au cadre) :
 * le mur, la plinthe et le sol se prolongent de `EXT` unités de chaque côté, avec quelques objets de la pièce (`Flancs…`), qui se voient
 * ou non selon la largeur. Le sujet garde sa taille et sa place, centré : ni déformation, ni rognage.
 */

import { PaysagePeint } from '@/ui/illustrations/atelier/Peinture';
import type { ReactNode } from 'react';
import {
  Boite,
  darken,
  Decor,
  Defs,
  Engrenage,
  etincelle,
  f,
  Fin,
  Forme,
  gerbe,
  hasard,
  lighten,
  Loupe,
  Lueur,
  mix,
  PAPIER,
  PAPIER_OMBRE,
  points,
  R,
  tache,
  tonsDe,
  traitDe,
  useIdLocal,
} from '@/ui/illustrations/atelier';
import { cn } from '@/ui/cn';
import { useUnivers, type ResolvedUnivers } from '@/ui/univers';
import { FENETRE_H, FENETRE_W, VueFenetre } from './fenetres-univers';

const W = 320;
const H = 190;
/** De combien d'unités le mur et le sol se prolongent de chaque côté du `viewBox` (assez pour un cadre de 1 050 px). */
const EXT = 420;
const AUCUN = 'none';
const ROND = { strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

/** Une nuance du mur : de l'univers (`u1`) vers son fond (`u2`). Plus `pct` est grand, plus le plan est proche et marqué. */
const mur = (pct: number): string => mix(R.u1, pct, R.u2);

/** La fenêtre cintrée : une vue lointaine de l'univers, des meneaux, un appui ; (x, y) = coin haut gauche du verre (66 × 86). */
function Fenetre({ x, y, univers, pluie = false }: { x: number; y: number; univers: ResolvedUnivers; pluie?: boolean }) {
  const { id, url } = useIdLocal(`vue-${Math.round(x)}`);
  const arc = `M0 ${FENETRE_H}V33A33 33 0 0 1 ${FENETRE_W} 33V${FENETRE_H}Z`;
  return (
    <g transform={`translate(${f(x)} ${f(y)})`}>
      <path d={`M-5 ${FENETRE_H + 4}V33A38 38 0 0 1 ${FENETRE_W + 5} 33V${FENETRE_H + 4}Z`} fill={mur(46)} stroke={traitDe(mur(46))} strokeWidth={0.9} />
      <clipPath id={id}>
        <path d={arc} />
      </clipPath>
      <g clipPath={url}>
        <VueFenetre univers={univers} />
        <PaysagePeint nom={univers} width={FENETRE_W} height={FENETRE_H} />
        {pluie ? (
          <Fin niveau={2}>
            <path
              d="M8 6l-2 6M20 2l-2 6M34 8l-2 6M48 4l-2 6M58 14l-2 6M12 26l-2 6M28 30l-2 6M44 28l-2 6M56 36l-2 6M6 48l-2 6M22 52l-2 6M38 50l-2 6M52 58l-2 6M14 68l-2 6M30 72l-2 6M46 70l-2 6M60 76l-2 6"
              stroke={R.ecume}
              strokeWidth={0.9}
              strokeLinecap="round"
              fill={AUCUN}
            />
          </Fin>
        ) : null}
      </g>
      <path d={`M${FENETRE_W / 2} 0V${FENETRE_H}M0 46H${FENETRE_W}`} stroke={mur(40)} strokeWidth={2.6} fill={AUCUN} />
      <rect x={-9} y={FENETRE_H} width={FENETRE_W + 18} height={7} rx={3} fill={mur(30)} stroke={traitDe(mur(30))} strokeWidth={0.8} />
      <rect x={-9} y={FENETRE_H} width={FENETRE_W + 18} height={2.4} rx={1.2} fill={lighten(mur(30), 24)} />
    </g>
  );
}

/** L'abat-jour d'une lampe : un tronc de cône en trois valeurs, à la couleur de l'univers (`u3`). Autour de (0, 0) = centre de l'ouverture. */
function Abatjour({ largeur = 30, haut = 20, ouvert = 36 }: { largeur?: number; haut?: number; ouvert?: number }) {
  const c = tonsDe(R.u3);
  const l = largeur / 2;
  const o = ouvert / 2;
  return (
    <g>
      <path d={`M${-l} 0C${-l} ${-haut * 0.7} ${-l * 0.5} ${-haut} 0 ${-haut}C${l * 0.5} ${-haut} ${l} ${-haut * 0.7} ${l} 0Z`} fill={c.base} stroke={traitDe(R.u3)} strokeWidth={0.9} {...ROND} />
      <path d={`M${-l} 0C${-l} ${-haut * 0.7} ${-l * 0.5} ${-haut} 0 ${-haut}C${-l * 0.5} ${-haut * 0.5} ${-l * 0.4} ${-haut * 0.2} ${-l * 0.5} 0Z`} fill={c.clair} />
      <path d={`M${l} 0C${l} ${-haut * 0.7} ${l * 0.5} ${-haut} 0 ${-haut}C${l * 0.3} ${-haut * 0.6} ${l * 0.7} ${-haut * 0.3} ${l * 0.55} 0Z`} fill={c.ombre} />
      <ellipse cx={0} cy={0} rx={o * 0.84} ry={3.4} fill={R.lumiere} stroke={traitDe(R.lumiere)} strokeWidth={0.8} />
    </g>
  );
}

/* -------------------------------------------------------------------------- */
/* Les flancs : ce que la pièce contient de part et d'autre du viewBox            */
/* -------------------------------------------------------------------------- */

/**
 * Des objets posés HORS du viewBox (x < 0 ou x > 320), derrière le sujet : ils se voient quand le cadre est plus large que le dessin
 * (iPad paysage : ≈ 70 unités de chaque côté) et sont découpés par le cadre sinon. Un bureau a toujours quelque chose sur ses flancs.
 */
function FlancsDetective({ bureau }: { bureau: string }) {
  const feuille = (d: string, c: string) => <path d={d} fill={c} stroke={traitDe(c)} strokeWidth={0.8} strokeLinejoin="round" />;
  return (
    <g>
      {/* à gauche : une plante verte dans un pot, sur le bureau */}
      <g transform="translate(-44 0)">
        {feuille('M0 138C-22 124-26 100-14 84C-10 100-6 116 0 138Z', R.vertOmbre)}
        {feuille('M2 138C-2 118-2 96 8 76C16 98 12 120 2 138Z', R.vert)}
        {feuille('M4 138C24 124 30 102 22 86C14 100 8 118 4 138Z', mix(R.vert, 70, R.lueur))}
        <path d="M2 136C1 118 3 100 8 80" stroke={R.vertOmbre} strokeWidth={0.9} strokeLinecap="round" fill={AUCUN} />
        <Boite x={-16} y={136} w={36} h={32} r={5} couleur={R.rouge} />
        <ellipse cx={2} cy={137} rx={15} ry={3.4} fill={darken(R.terre, 30)} />
      </g>
      {/* à droite : un cadre au mur (une carte dessinée au trait, aucun mot) et une pile de livres sur le bureau */}
      <g transform="translate(336 0)">
        <rect x={0} y={34} width={46} height={58} rx={2.6} fill={R.bois} stroke={traitDe(R.bois)} strokeWidth={0.9} />
        <rect x={4} y={38} width={38} height={50} rx={1.4} fill={PAPIER} />
        <path d="M8 74Q16 62 22 70T38 58M8 82H36" stroke={mix(R.trait, 55, R.feuille)} strokeWidth={1.6} strokeLinecap="round" fill={AUCUN} />
        <circle cx={31} cy={48} r={4.6} fill={R.rouge} />
        <Boite x={4} y={150} w={44} h={9} r={1.6} couleur={R.u1} />
        <Boite x={8} y={141} w={38} h={9} r={1.6} couleur={R.rouge} />
        <Boite x={2} y={132} w={40} h={9} r={1.6} couleur={R.vert} />
        <ellipse cx={26} cy={162} rx={30} ry={3.4} fill={darken(bureau, 26)} />
      </g>
    </g>
  );
}

function FlancsStudio({ etabli }: { etabli: string }) {
  return (
    <g>
      {/* à gauche : une étagère de bocaux (peinture, colle) fixée au mur */}
      <g transform="translate(-92 0)">
        <rect x={0} y={72} width={86} height={5} rx={1.6} fill={R.bois} stroke={traitDe(R.bois)} strokeWidth={0.8} />
        <Boite x={6} y={46} w={16} h={26} r={3.6} couleur={R.u1} />
        <Boite x={28} y={54} w={14} h={18} r={3.4} couleur={R.vert} />
        <Boite x={48} y={42} w={18} h={30} r={3.8} couleur={R.rouge} />
        <Boite x={70} y={58} w={12} h={14} r={2.8} couleur={R.lumiere} />
        <rect x={0} y={108} width={86} height={5} rx={1.6} fill={R.bois} stroke={traitDe(R.bois)} strokeWidth={0.8} />
        <path d="M8 108L14 90M16 108L26 94M60 108L54 86" stroke={R.bois} strokeWidth={3} strokeLinecap="round" fill={AUCUN} />
        <path d="M14 90l-1-8M26 94l2-7M54 86l-2-8" stroke={R.u4} strokeWidth={4.4} strokeLinecap="round" fill={AUCUN} />
      </g>
      {/* à droite : un seau de rouleaux de papier et une règle au mur, posés sur l'établi */}
      <g transform="translate(330 0)">
        <rect x={6} y={50} width={5} height={52} rx={2} fill={R.metalClair} stroke={traitDe(R.metal)} strokeWidth={0.8} />
        <path d="M6 58H11M6 66H11M6 74H11M6 82H11M6 90H11" stroke={R.metal} strokeWidth={1} fill={AUCUN} />
        <Boite x={26} y={118} w={30} h={34} r={4.6} couleur={R.mur} />
        <rect x={30} y={96} width={7} height={26} rx={3.4} fill={PAPIER} stroke={traitDe(R.feuilleOmbre)} strokeWidth={0.8} />
        <rect x={39} y={90} width={7} height={32} rx={3.4} fill={R.surligneur} stroke={traitDe(R.surligneur)} strokeWidth={0.8} />
        <rect x={48} y={100} width={7} height={22} rx={3.4} fill={mix(R.u1, 40, PAPIER)} stroke={traitDe(R.u1)} strokeWidth={0.8} />
        <ellipse cx={42} cy={154} rx={26} ry={3.2} fill={darken(etabli, 26)} />
      </g>
    </g>
  );
}

/* -------------------------------------------------------------------------- */
/* Le Détective                                                                  */
/* -------------------------------------------------------------------------- */

export function PorteDetective({ className, univers }: { className?: string; univers?: ResolvedUnivers }) {
  const courant = useUnivers().id;
  const u = univers ?? courant;
  const r = hasard(7);
  const bureau = mix(R.bois, 56, mur(38));
  const ombreBureau = darken(bureau, 22);
  const papier = (x: number, y: number, w: number, h: number, rot: number, contenu: ReactNode) => (
    <g transform={`rotate(${rot} ${x + w / 2} ${y + h / 2})`}>
      <rect x={x + 1.2} y={y + 1.6} width={w} height={h} rx={1.6} fill={mix(R.bois, 40, mur(26))} />
      <rect x={x} y={y} width={w} height={h} rx={1.6} fill={PAPIER} stroke={traitDe(R.feuilleOmbre)} strokeWidth={0.8} />
      {contenu}
    </g>
  );
  return (
    <Decor kind="vignette" viewBox={`0 0 ${W} ${H}`} overflow="visible" className={cn('block w-full', className)} data={{ 'data-scene': 'enquete', 'data-decor': u }}>
      <Defs noms={['ciel', 'halo', 'faisceau', 'lueur']} />
      {/* le mur, sa lumière chaude autour de la lampe, la plinthe : prolongés de chaque côté du viewBox */}
      <rect x={-EXT} width={W + 2 * EXT} height={H} fill={R.u2} />
      <path d={tache(98, 118, 112, 62, r, 0.05, 10)} fill={mix(R.lumiere, 12, R.u2)} />
      <path d={`M${-EXT} 118H${W + EXT}V140H${-EXT}Z`} fill={mur(10)} />
      <path d={`M${-EXT} 118H${W + EXT}`} stroke={mur(24)} strokeWidth={1.6} fill={AUCUN} />
      {/* le tableau d'indices : liège, trois feuilles, un fil rouge tendu entre trois punaises */}
      <rect x={16} y={20} width={152} height={96} rx={5} fill={R.bois} stroke={traitDe(R.bois)} strokeWidth={0.9} />
      <rect x={21} y={25} width={142} height={86} rx={3} fill={mix(R.terre, 62, R.bois)} />
      <rect x={21} y={25} width={142} height={9} rx={3} fill={lighten(mix(R.terre, 62, R.bois), 14)} />
      {papier(
        30,
        38,
        36,
        28,
        -4,
        <path d="M35 46h24M35 52h26M35 58h16" stroke={mix(R.trait, 55, R.feuille)} strokeWidth={1.8} strokeLinecap="round" fill={AUCUN} />
      )}
      {papier(
        76,
        34,
        34,
        40,
        3,
        <g>
          <circle cx={93} cy={49} r={7.4} fill={mur(46)} />
          <path d="M80.6 70Q80.6 58 93 58Q105.4 58 105.4 70Z" fill={mur(46)} />
        </g>
      )}
      {papier(
        118,
        42,
        32,
        32,
        -2,
        <path d="M124 66Q122 50 134 49Q146 50 144 64M127 66Q126 54 134 53Q141 54 140 63M131 66Q131 58 134 58Q137 58 136 64" stroke={mix(R.trait, 70, R.feuille)} strokeWidth={1.5} strokeLinecap="round" fill={AUCUN} />
      )}
      <rect x={34} y={80} width={22} height={22} rx={1.4} fill={R.surligneur} stroke={traitDe(R.surligneur)} strokeWidth={0.8} transform="rotate(-4 45 91)" />
      <path d="M46 46L94 40L135 50" stroke={R.rouge} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" fill={AUCUN} />
      {([[46, 46, R.rouge], [94, 40, R.lumiere], [135, 50, R.vert]] as const).map(([x, y, c]) => (
        <circle key={x} cx={x} cy={y} r={2.8} fill={c} stroke={traitDe(c)} strokeWidth={0.7} />
      ))}
      {/* l'horloge de l'étude (deux aiguilles, aucun chiffre) et l'étagère aux livres, entre le tableau et la fenêtre */}
      <circle cx={196} cy={34} r={13.4} fill={PAPIER} stroke={R.bois} strokeWidth={3.2} />
      <circle cx={196} cy={34} r={13.4} fill={AUCUN} stroke={traitDe(R.bois)} strokeWidth={0.7} />
      <Fin niveau={2}>
        <path d={points(Array.from({ length: 12 }, (_, i) => [196 + Math.sin((i / 12) * Math.PI * 2) * 9.6, 34 - Math.cos((i / 12) * Math.PI * 2) * 9.6] as const))} stroke={R.stylo} strokeWidth={1.6} strokeLinecap="round" fill={AUCUN} />
      </Fin>
      <path d="M196 34V25.6M196 34L201.8 37.6" stroke={R.capEncre} strokeWidth={1.8} strokeLinecap="round" fill={AUCUN} />
      <circle cx={196} cy={34} r={1.8} fill={R.rouge} />
      <rect x={174} y={80} width={44} height={4.4} rx={1.4} fill={R.bois} stroke={traitDe(R.bois)} strokeWidth={0.8} />
      {([[177, 14, R.u1], [183.6, 18, R.rouge], [190, 12, R.lumiere], [195.6, 17, R.vert], [202, 13, R.u4], [208.6, 16, R.mur]] as const).map(([x, h, c], i) => (
        <g key={i}>
          <rect x={x} y={80 - h} width={5.4} height={h} rx={0.8} fill={c} stroke={traitDe(c)} strokeWidth={0.7} />
          <path d={`M${x + 1.2} ${80 - h + 2.4}V${80 - 2.4}`} stroke={lighten(c, 40)} strokeWidth={0.9} strokeLinecap="round" fill={AUCUN} />
        </g>
      ))}
      {/* le bureau, la lumière de la lampe sur le bois */}
      <rect x={-EXT} y={138} width={W + 2 * EXT} height={H - 138} fill={bureau} />
      <path d={`M${-EXT} 138H${W + EXT}`} stroke={lighten(bureau, 26)} strokeWidth={2.4} fill={AUCUN} />
      <FlancsDetective bureau={bureau} />
      <path d="M72 140L116 189H48Z" fill={mix(R.lumiere, 18, bureau)} />
      <Fin niveau={2}>
        <path d="M120 176h60M30 184h46M196 182h70" stroke={ombreBureau} strokeWidth={1.2} strokeLinecap="round" fill={AUCUN} />
      </Fin>
      {/* la lampe de bureau : un pied, un bras en deux segments, un abat-jour, l'ampoule et sa lueur */}
      <ellipse cx={40} cy={176} rx={17} ry={5} fill={ombreBureau} />
      <ellipse cx={39} cy={174} rx={14} ry={4} fill={R.metal} stroke={traitDe(R.metal)} strokeWidth={0.8} />
      <path d="M39 172L52 142L82 128" stroke={traitDe(R.metal)} strokeWidth={5.6} {...ROND} fill={AUCUN} />
      <path d="M39 172L52 142L82 128" stroke={R.metal} strokeWidth={3.6} {...ROND} fill={AUCUN} />
      <path d="M40.4 168L52.6 142.6" stroke={R.metalClair} strokeWidth={0.9} strokeLinecap="round" fill={AUCUN} />
      <g transform="translate(86 130) rotate(24)">
        <Abatjour largeur={34} haut={22} ouvert={36} />
      </g>
      <circle cx={92} cy={142} r={5.6} fill={R.lueur} />
      <Lueur cx={92} cy={143} r={46} />
      {/* le dossier ouvert : chemise, deux feuilles griffonnées */}
      <path d="M100 150L208 150L214 188L96 188Z" fill={mix(R.surligneur, 52, R.feuille)} stroke={traitDe(R.surligneur)} strokeWidth={0.9} {...ROND} />
      <path d="M100 150L208 150L209 154L99.6 154Z" fill={lighten(mix(R.surligneur, 52, R.feuille), 30)} />
      <rect x={134} y={142} width={62} height={44} rx={2} fill={PAPIER} stroke={traitDe(R.feuilleOmbre)} strokeWidth={0.9} transform="rotate(2 165 164)" />
      <path d="M142 152h30M142 160h42M142 168h26M142 176h36" stroke={mix(R.trait, 52, R.feuille)} strokeWidth={2} strokeLinecap="round" fill={AUCUN} transform="rotate(2 165 164)" />
      <path d="M176 154l12 1.6" stroke={R.rouge} strokeWidth={2.2} strokeLinecap="round" fill={AUCUN} transform="rotate(2 165 164)" />
      {/* la loupe : le sujet, au premier plan ; l'empreinte grossie dans le verre */}
      <Loupe cx={206} cy={118} r={31} couleur={R.u1}>
        <g transform="translate(206 118)" fill={AUCUN} stroke={R.trait} strokeWidth={2.2} strokeLinecap="round">
          <path d="M-15 11Q-18 -12 0 -15Q18 -12 15 8" />
          <path d="M-10 12Q-12 -6 0 -9Q12 -6 10 9" />
          <path d="M-5 12Q-6 0 0 -3Q6 0 5 11" />
          <path d="M0 12V4" />
        </g>
      </Loupe>
      {/* la tasse (un café qui fume) et le pot à crayons */}
      <Boite x={64} y={160} w={17} h={17} r={3.4} couleur={R.mur} />
      <path d="M81 164Q88 164 88 169Q88 174 81 174" stroke={traitDe(R.mur)} strokeWidth={2.2} strokeLinecap="round" fill={AUCUN} />
      <ellipse cx={72.5} cy={160.4} rx={7.2} ry={2} fill={darken(R.bois, 30)} />
      <Fin niveau={2}>
        <path d="M69 155Q67 151 70 148Q73 145 71 141M75.6 155Q74 152 76.4 149" stroke={R.ecume} strokeWidth={1.4} strokeLinecap="round" fill={AUCUN} />
      </Fin>
      <Boite x={262} y={150} w={28} h={30} r={5} couleur={R.u1} />
      <path d="M268 150L264 128M276 150L279 124M284 150L291 132" stroke={R.rouge} strokeWidth={4.4} strokeLinecap="round" fill={AUCUN} />
      <path d="M276 150L279 124" stroke={R.lumiere} strokeWidth={4.4} strokeLinecap="round" fill={AUCUN} />
      <path d="M284 150L291 132" stroke={R.vert} strokeWidth={4.4} strokeLinecap="round" fill={AUCUN} />
      <path d="M264 128l-.6-4.4M279 124l.2-4.6M291 132l1.2-4.4" stroke={R.stylo} strokeWidth={2} strokeLinecap="round" fill={AUCUN} />
      <path d={gerbe([[238, 150, 4.2], [298, 110, 2.8]])} fill={R.lumiere} />
      <PaysagePeint nom="enquete" width={570} height={H} x={-125} />
      <Fenetre x={226} y={22} univers={u} pluie />
    </Decor>
  );
}

/* -------------------------------------------------------------------------- */
/* Le Studio d'idées                                                              */
/* -------------------------------------------------------------------------- */

export function PorteStudio({ className, univers }: { className?: string; univers?: ResolvedUnivers }) {
  const courant = useUnivers().id;
  const u = univers ?? courant;
  const r = hasard(9);
  const etabli = mix(R.bois, 56, mur(30));
  const ombreEtabli = darken(etabli, 22);
  const avion = (x: number, y: number, rot: number, s: number) => (
    <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${s})`}>
      <path d="M0 0L36 -10L15 11Z" fill={PAPIER} stroke={traitDe(R.feuilleOmbre)} strokeWidth={1} {...ROND} />
      <path d="M0 0L36 -10L17 -1Z" fill={lighten(PAPIER, 20)} />
      <path d="M15 11L17 -1L36 -10Z" fill={PAPIER_OMBRE} />
    </g>
  );
  const pot = (x: number, y: number, c: string) => (
    <g>
      <Boite x={x} y={y} w={20} h={26} r={4.6} couleur={c} />
      <ellipse cx={x + 10} cy={y + 1} rx={8.2} ry={2.6} fill={lighten(c, 36)} stroke={traitDe(c)} strokeWidth={0.7} />
    </g>
  );
  return (
    <Decor kind="vignette" viewBox={`0 0 ${W} ${H}`} overflow="visible" className={cn('block w-full', className)} data={{ 'data-scene': 'atelier', 'data-decor': u }}>
      <Defs noms={['ciel', 'halo', 'faisceau', 'lueur']} />
      <rect x={-EXT} width={W + 2 * EXT} height={H} fill={R.u2} />
      <path d={tache(190, 100, 110, 70, r, 0.05, 10)} fill={mix(R.lumiere, 12, R.u2)} />
      <path d={`M${-EXT} 118H${W + EXT}V132H${-EXT}Z`} fill={mur(10)} />
      {/* le panneau perforé et ses formes accrochées */}
      <rect x={16} y={18} width={150} height={100} rx={8} fill={mur(18)} stroke={traitDe(mur(18))} strokeWidth={0.9} />
      <path d="M28 32H154M28 50H154M28 68H154M28 86H154M28 104H154" stroke={mur(40)} strokeWidth={3.4} strokeLinecap="round" strokeDasharray="0.1 10.4" fill={AUCUN} />
      <circle cx={52} cy={62} r={15} fill={R.lumiere} stroke={traitDe(R.lumiere)} strokeWidth={0.9} />
      <path d="M40 58A13 13 0 0 1 58 49A16 16 0 0 0 40 58Z" fill={lighten(R.lumiere, 40)} />
      <Forme d="M84 86L103 46L122 86Z" couleur={R.u1} clair="M86.6 84L103 50L98 84Z" ombre="M108 70L122 86H106Z" />
      <Boite x={130} y={44} w={26} h={26} r={7} couleur={R.u4} />
      <Engrenage cx={138} cy={94} r={10} dents={8} couleur={R.metal} />
      <g transform="rotate(-3 44 100)">
        <Boite x={26} y={96} w={46} h={8} r={1.4} couleur={mix(R.surligneur, 66, R.bois)} />
        <path d="M31 96v3.6M36 96v2.4M41 96v3.6M46 96v2.4M51 96v3.6M56 96v2.4M61 96v3.6M66 96v2.4" stroke={R.capEncre} strokeWidth={0.8} strokeLinecap="round" fill={AUCUN} />
      </g>
      <path d="M92 94L100 70" stroke={R.bois} strokeWidth={2.4} strokeLinecap="round" fill={AUCUN} />
      <path d="M100 70l1.6-7" stroke={R.rouge} strokeWidth={3.8} strokeLinecap="round" fill={AUCUN} />
      {/* la fenêtre, et les avions en papier devant */}
      <path d="M262 98C278 106 290 90 308 96" stroke={mur(46)} strokeWidth={2.2} strokeLinecap="round" strokeDasharray="0.1 6" fill={AUCUN} />
      {avion(264, 80, -14, 1)}
      {avion(214, 112, -6, 0.62)}
      {/* la lampe suspendue : un fil, un abat-jour, l'ampoule, sa lueur, sa lumière sur l'établi */}
      <path d="M190 0V40" stroke={mur(48)} strokeWidth={2.2} fill={AUCUN} />
      <path d="M176 66L204 66L222 144H158Z" fill={mix(R.lumiere, 16, mur(10))} style={{ opacity: 'calc(0.5 + 0.5*var(--il-nuit))' }} />
      <g transform="translate(190 64)">
        <Abatjour largeur={44} haut={26} ouvert={44} />
      </g>
      <circle cx={190} cy={68} r={6.4} fill={R.lueur} />
      <Lueur cx={190} cy={70} r={52} />
      {/* l'établi */}
      <rect x={-EXT} y={134} width={W + 2 * EXT} height={H - 134} fill={etabli} />
      <path d={`M${-EXT} 134H${W + EXT}`} stroke={lighten(etabli, 26)} strokeWidth={2.4} fill={AUCUN} />
      <FlancsStudio etabli={etabli} />
      <Fin niveau={2}>
        <path d="M90 186h50M214 180h60M20 188h40" stroke={ombreEtabli} strokeWidth={1.2} strokeLinecap="round" fill={AUCUN} />
      </Fin>
      {/* le carnet ouvert : deux mondes qui se croisent */}
      <path d="M64 146L129 138V184L64 190Z" fill={PAPIER_OMBRE} stroke={traitDe(R.feuilleOmbre)} strokeWidth={0.9} {...ROND} />
      <path d="M129 138L194 146V190L129 184Z" fill={PAPIER} stroke={traitDe(R.feuilleOmbre)} strokeWidth={0.9} {...ROND} />
      <path d="M64 144L129 136V182L64 188Z" fill={PAPIER} stroke={traitDe(R.feuilleOmbre)} strokeWidth={0.9} {...ROND} />
      <path d="M127 137H131V183H127Z" fill={PAPIER_OMBRE} />
      <path d="M74 154h40M74 162h32M74 170h36" stroke={mix(R.trait, 40, R.feuille)} strokeWidth={2} strokeLinecap="round" fill={AUCUN} transform="rotate(-5 94 162)" />
      <circle cx={148} cy={160} r={15} fill={R.u1} stroke={traitDe(R.u1)} strokeWidth={0.9} />
      <circle cx={165} cy={160} r={15} fill={R.lumiere} stroke={traitDe(R.lumiere)} strokeWidth={0.9} />
      <path d="M156.5 147.4A15 15 0 0 1 156.5 172.6A15 15 0 0 1 156.5 147.4Z" fill={PAPIER} />
      <path d={etincelle(156.5, 160, 5.4)} fill={R.u3} />
      {/* le crayon de l'enfant (à l'accent) et deux pots de peinture */}
      <g transform="translate(206 176) rotate(-14)">
        <path d="M0 0L14 -5H66V5H14Z" fill={R.bois} stroke={traitDe(R.bois)} strokeWidth={0.8} {...ROND} />
        <path d="M0 0L7 -1.8V1.8Z" fill={R.stylo} />
        <path d="M14 -5H66V-1.6H14Z" fill={R.accClair} />
        <path d="M14 -1.6H66V1.8H14Z" fill={R.acc} />
        <path d="M14 1.8H66V5H14Z" fill={R.accOmbre} />
        <path d="M66 -5H72V5H66Z" fill={R.metalClair} />
        <path d="M72 -4.4H77Q80 -4.4 80 0Q80 4.4 77 4.4H72Z" fill={R.gomme} />
      </g>
      <Boite x={198} y={160} w={12} h={19} r={2.4} couleur={R.mur} />
      <rect x={200} y={155} width={8} height={5.6} rx={1.6} fill={R.rouge} stroke={traitDe(R.rouge)} strokeWidth={0.7} />
      <rect x={199.6} y={166} width={10.8} height={7} rx={0.8} fill={R.lumiere} />
      {([[262, 160, -12], [276, 168, 8], [254, 172, 3]] as const).map(([x, y, rot], i) => (
        <rect key={i} x={x} y={y} width={13} height={9} rx={0.8} fill={PAPIER} stroke={traitDe(R.feuilleOmbre)} strokeWidth={0.7} transform={`rotate(${rot} ${x + 6} ${y + 4})`} />
      ))}
      {pot(22, 154, R.u1)}
      {pot(46, 162, R.vert)}
      <path d="M28 154L36 128M36 154L46 132" stroke={R.bois} strokeWidth={3} strokeLinecap="round" fill={AUCUN} />
      <path d="M36 128l-1.4-8M46 132l1.6-8" stroke={R.u4} strokeWidth={4.4} strokeLinecap="round" fill={AUCUN} />
      <path d={gerbe([[290, 150, 4.4], [150, 120, 2.8], [30, 130, 2.4]])} fill={R.lumiere} />
      <path d={points([[300, 120]])} stroke={R.lumiere} strokeWidth={1.6} strokeLinecap="round" fill={AUCUN} />
      <PaysagePeint nom="studio" width={570} height={H} x={-125} />
      <Fenetre x={234} y={30} univers={u} />
    </Decor>
  );
}
