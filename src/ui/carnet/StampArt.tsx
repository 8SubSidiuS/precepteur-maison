'use client';

/**
 * Le dessin d'un tampon d'escale, en REGISTRE C « Carnet » (bible D2 et R16, modèle : `atelier/etalon/TamponCarnet.tsx`) : une page du carnet de
 * l'enfant, pas un décor. Trait d'encre à la plume DOUBLÉ d'un écho plus fin ; lavis de la couleur du tampon posé DÉCALÉ du trait, mélangé
 * opaque au papier ; papier réservé ; cercles que la main ne ferme jamais tout à fait ; le mot et la date en arc.
 * Trois bordures (timbre-poste festonné, double cercle, points d'encre), un motif par catégorie (et par univers pour les missions, avec la
 * marque de l'univers de chaque côté), une légère inclinaison. Un tampon pas encore obtenu est une silhouette pointillée, sans texte.
 * Un tampon tout neuf (`fresh`) se reconnaît à sa couronne de rayons et à son étincelle, au repos.
 *
 * Tout vient de la FORME (jamais un filtre, jamais de l'alpha) ; la graine du hasard est celle du tampon (`graineDe`) : le même tampon est
 * identique au rendu serveur et au rendu client. Le dessin est décoratif (`aria-hidden`) : le nom et la date du tampon sont toujours écrits
 * à côté, et le mot et la date ne s'impriment plus sous 60 px (R9) : le motif porte seul.
 */

import { motion } from 'framer-motion';
import { cn } from '@/ui/cn';
import { useCalmMotion } from '@/ui/hooks';
import {
  bague,
  cerclePlume,
  Decor,
  detailPour,
  disque,
  ECHO,
  etincelle,
  f,
  Fin,
  graineDe,
  hasard,
  type Hasard,
  LAVIS,
  mix,
  type Pt,
  R,
  useIdLocal,
} from '@/ui/illustrations/atelier';
import type { ResolvedUnivers } from '@/ui/univers';
import { Glyph, UniversMark } from './glyphs';
import { CATEGORY_META, type StampCategory, type StampInk, type StampRing } from './stamps';

/**
 * Les six encres du carnet : la couleur du lavis, et celle de l'arc (assez foncée le jour, claire la nuit, pour se lire sur le papier).
 * Ce sont les rôles `encre-*` de `tokens.css` (les jetons de teinte du site, déjà réglés par thème). L'orange est dérivé de la
 * bouée et du jaune : le rouge vif reste réservé aux alertes. Le jaune est trop clair pour un texte : l'arc passe à l'ambre des textes.
 */
const ENCRES: Record<StampInk, { couleur: string; texte: string }> = {
  kelp: { couleur: R.encreKelp, texte: mix(R.encreKelp, 72, R.encre) },
  cap: { couleur: R.encreCap, texte: mix(R.encreCap, 72, R.encre) },
  // L'encre orange du carnet (dérivée de la bouée et du jaune) : le rouge vif reste réservé aux alertes.
  buoy: { couleur: R.encreBuoy, texte: mix(R.encreBuoy, 66, R.encre) },
  lilac: { couleur: R.encreLilac, texte: mix(R.encreLilac, 72, R.encre) },
  // Le jaune est trop clair pour un texte : l'arc passe à l'ambre du kit.
  wax: { couleur: R.encreWax, texte: R.encreWaxTexte },
  accent: { couleur: R.acc, texte: mix(R.acc, 52, R.encre) },
};

/** Le dessin se lit en 120 × 120 ; le centre est ici. */
const C = 60;
/** Rayons des arcs de texte : celui du haut pose les lettres vers l'extérieur, celui du bas vers l'intérieur. */
const ARC_HAUT = 42.6;
const ARC_BAS = 49.8;

function arc(rayon: number, haut: boolean): string {
  // Haut : de gauche à droite par le haut (sens horaire). Bas : de gauche à droite par le bas.
  return `M${f(C - rayon)} ${C}A${rayon} ${rayon} 0 0 ${haut ? 1 : 0} ${f(C + rayon)} ${C}`;
}

/** Bord de timbre-poste : le contour d'un disque croqué de petites encoches régulières (des arcs creusés vers l'intérieur). */
function festons(rayon: number, encoches: number): string {
  const pas = (Math.PI * 2) / encoches;
  const corde = 2 * rayon * Math.sin(pas / 2);
  const creux = corde * 0.78;
  const point = (i: number): Pt => [C + rayon * Math.cos(i * pas - Math.PI / 2), C + rayon * Math.sin(i * pas - Math.PI / 2)];
  let d = `M${f(point(0)[0])} ${f(point(0)[1])}`;
  for (let i = 1; i <= encoches; i += 1) {
    const [x, y] = point(i % encoches);
    d += `A${f(creux)} ${f(creux)} 0 0 0 ${f(x)} ${f(y)}`;
  }
  return `${d}Z`;
}

/** Une couronne de points d'encre, quelques-uns manquants, d'une taille à peine variable : la bordure « points d'encre ». */
function pointsEncre(r: Hasard): string {
  const n = 46;
  let d = '';
  for (let i = 0; i < n; i += 1) {
    if (r() < 0.07) continue;
    const angle = (Math.PI * 2 * i) / n;
    const rayon = 54.7 + (r() - 0.5) * 0.9;
    d += disque(C + rayon * Math.cos(angle), C + rayon * Math.sin(angle), 1.45 + r() * 0.55);
  }
  return d;
}

/** Les éclaboussures d'un tampon posé un peu vite : quelques points d'encre hors de la bordure. */
function eclaboussures(r: Hasard): string {
  let d = '';
  for (let i = 0; i < 5; i += 1) {
    const angle = r() * Math.PI * 2;
    const rayon = 60 + r() * 3.4;
    d += disque(C + rayon * Math.cos(angle), C + rayon * Math.sin(angle), 0.45 + r() * 0.5);
  }
  return d;
}

/** Le tampon « nouveau » : une couronne de rayons autour de la bordure et une étincelle, pour le reconnaître à sa forme (rien ne bouge). */
function Couronne({ couleur }: { couleur: string }) {
  let rayons = '';
  const n = 20;
  for (let i = 0; i < n; i += 1) {
    const angle = (Math.PI * 2 * i) / n - Math.PI / 2;
    const fin = i % 2 === 0 ? 68 : 64.4;
    rayons += `M${f(C + 61.4 * Math.cos(angle))} ${f(C + 61.4 * Math.sin(angle))}L${f(C + fin * Math.cos(angle))} ${f(C + fin * Math.sin(angle))}`;
  }
  return (
    <g data-burst="true">
      <path d={rayons} fill="none" stroke={couleur} strokeWidth={2.2} strokeLinecap="round" />
      <path d={etincelle(107, 11, 10)} fill={R.lumiere} stroke={R.encre} strokeWidth={1} strokeLinejoin="round" />
    </g>
  );
}

interface CorpsProps {
  category: StampCategory;
  univers: ResolvedUnivers;
  niveau?: number;
  caption?: string;
  earned: boolean;
  fresh: boolean;
  ring: StampRing;
  couleur: string;
  texte: string;
  avecTexte: boolean;
}

function Corps({ category, univers, niveau, caption, earned, fresh, ring, couleur, texte, avecTexte }: CorpsProps) {
  // la plume ne tremble pas pareil d'une mission à l'autre univers, ni d'un niveau du Permis PC à l'autre
  const r = hasard(graineDe(category === 'mission' ? `${category}:${univers}` : category === 'dojo' && niveau ? `${category}:${niveau}` : category));
  const haut = useIdLocal('stamp-top');
  const bas = useIdLocal('stamp-bottom');
  const encre = R.encre;

  if (!earned) {
    // Pas encore obtenu : deux cercles pointillés et le motif en tracé pâle. Jamais de texte, jamais un reproche.
    const pale = mix(R.encre, 56, R.papier);
    return (
      <>
        <g data-ring="silhouette" fill="none" stroke={pale} strokeLinecap="round">
          <circle cx={C} cy={C} r={54} strokeWidth={3} strokeDasharray="0.1 6.18" />
          <circle cx={C} cy={C} r={36} strokeWidth={2.2} strokeDasharray="0.1 5.56" />
        </g>
        <g transform={`translate(${C} ${C})`}>
          <Glyph category={category} univers={univers} niveau={niveau} couleur={couleur} fantome />
        </g>
      </>
    );
  }

  const lavis = mix(couleur, 34, R.papier);
  // la bague de lavis (entre l'extérieur et le cercle intérieur), les traits d'encre de la bordure, et leur écho
  let bande: string;
  let trace: string;
  let echo: string;
  let epais = 1.7;
  if (ring === 'dentele') {
    const interieur = cerclePlume(C, C, 36.4, r, 0.4);
    bande = `${festons(57, 30)}${interieur}`;
    trace = `${festons(57, 30)}${cerclePlume(C, C, 51.2, r, 0.3)}${cerclePlume(C, C, 36, r, 0.4)}`;
    echo = festons(57, 30);
    epais = 1.5;
  } else if (ring === 'double') {
    bande = bague(C, C, 52.2, 36.4, r, 0.35);
    trace = `${cerclePlume(C, C, 56.2, r, 0.4)}${cerclePlume(C, C, 52.8, r, 0.3)}${cerclePlume(C, C, 36, r, 0.4)}`;
    echo = `${cerclePlume(C, C, 56.8, r, 0.6)}${cerclePlume(C, C, 35.4, r, 0.6)}`;
  } else {
    bande = bague(C, C, 52.4, 36.4, r, 0.35);
    trace = `${cerclePlume(C, C, 36, r, 0.4)}${cerclePlume(C, C, 57.6, r, 0.5)}`;
    echo = cerclePlume(C, C, 35.4, r, 0.6);
  }

  return (
    <>
      {fresh ? <Couronne couleur={couleur} /> : null}
      {/* le lavis de la bague, décalé du trait ; le papier réservé au centre */}
      <path d={bande} fill={lavis} fillRule="evenodd" transform={LAVIS} />
      <circle cx={C} cy={C} r={34.6} fill={R.papier} />
      <g transform={`translate(${C} ${C})`}>
        <Glyph category={category} univers={univers} niveau={niveau} couleur={couleur} />
      </g>
      {/* la bordure : un trait de plume et son écho plus fin */}
      <g data-ring={ring} fill="none" stroke={encre} strokeLinecap="round" strokeLinejoin="round">
        <path d={trace} strokeWidth={epais} />
        {ring === 'pointille' ? <path d={pointsEncre(r)} fill={encre} stroke="none" /> : null}
        <Fin>
          <path d={echo} strokeWidth={0.7} transform={ECHO} strokeDasharray="8.4 0.9 3.2 0.6 11 1.2" />
        </Fin>
      </g>
      {/* les marques de l'univers : le repère d'étape, de chaque côté */}
      <Fin>
        <g transform={`translate(15.6 ${C})`}>
          <UniversMark univers={univers} couleur={couleur} />
        </g>
        <g transform={`translate(104.4 ${C})`}>
          <UniversMark univers={univers} couleur={couleur} />
        </g>
        <path d={eclaboussures(r)} fill={encre} />
      </Fin>
      {/* le mot et la date en arc : du texte voulu (le tampon est le document de l'enfant, doublé en HTML) */}
      {avecTexte ? (
        <>
          <defs>
            <path id={haut.id} d={arc(ARC_HAUT, true)} />
            <path id={bas.id} d={arc(ARC_BAS, false)} />
          </defs>
          <g fill={texte} fontSize={9.6} fontWeight={800} letterSpacing={1.4} style={{ fontFamily: 'var(--font-display-active)' }}>
            <text>
              <textPath href={`#${haut.id}`} startOffset="50%" textAnchor="middle">
                {CATEGORY_META[category].arc}
              </textPath>
            </text>
            {caption ? (
              <text fontSize={8.2} letterSpacing={1}>
                <textPath href={`#${bas.id}`} startOffset="50%" textAnchor="middle">
                  {caption}
                </textPath>
              </text>
            ) : null}
          </g>
        </>
      ) : null}
    </>
  );
}

export interface StampSvgProps {
  category: StampCategory;
  /** L'univers dont le tampon porte la marque : celui du jour où il a été obtenu (`stampUnivers`), pas forcément celui du moment. */
  univers: ResolvedUnivers;
  /** Le niveau du Permis PC (1 à 5) d'un tampon `dojo` : il choisit l'objet peint (pointeur, clavier, éclair, règle et équerre, classeur). */
  niveau?: number;
  /** Date en majuscules pour l'arc du bas (« 14 OCT. 2026 »). */
  caption?: string;
  /** `silhouette` : un tampon à venir, pointillé et sans texte. */
  state?: 'earned' | 'silhouette';
  /** Un tampon que l'enfant vient de gagner : une couronne de rayons et une étincelle le distinguent par la forme. */
  fresh?: boolean;
  size?: number;
  className?: string;
}

/** Le dessin seul (sans inclinaison ni animation). */
export function StampSvg({ category, univers, niveau, caption, state = 'earned', fresh = false, size = 104, className }: StampSvgProps) {
  const meta = CATEGORY_META[category];
  const earned = state === 'earned';
  const { couleur, texte } = ENCRES[meta.ink];
  return (
    <Decor
      kind="outil"
      viewBox="0 0 120 120"
      width={size}
      height={size}
      detail={detailPour(size)}
      className={cn('block shrink-0 overflow-visible', className)}
      data={{ 'data-stamp': category, 'data-state': state, 'data-fresh': earned && fresh ? 'true' : undefined, 'data-niveau': niveau ? String(niveau) : undefined }}
    >
      <Corps category={category} univers={univers} niveau={niveau} caption={caption} earned={earned} fresh={fresh} ring={meta.ring} couleur={couleur} texte={texte} avecTexte={size >= 60} />
    </Decor>
  );
}

export interface StampArtProps extends StampSvgProps {
  /** Inclinaison en degrés (stable pour un tampon donné, voir `stampRotation`). */
  rotate?: number;
  /** Le coup de tampon : arrivée en ressort, sautée si l'enfant préfère moins de mouvement. */
  animate?: boolean;
}

export function StampArt({ rotate = 0, animate = false, size = 104, className, ...svg }: StampArtProps) {
  const calm = useCalmMotion();
  const tilt = svg.state === 'silhouette' ? 0 : rotate;
  // Carré de `size` px au plus : dans une cellule plus étroite (grille de deux colonnes à 320 px, texte agrandi), le tampon
  // rétrécit avec elle au lieu de dépasser de la page ; la hauteur suit la largeur (`aspect-ratio`), le dessin se met à l'échelle.
  const dimension = { width: size, maxWidth: '100%', aspectRatio: '1 / 1' };

  if (animate && !calm) {
    return (
      <motion.span
        className={cn('inline-block shrink-0', className)}
        style={dimension}
        initial={{ scale: 1.18, y: -6, rotate: tilt - 5, opacity: 0 }}
        animate={{ scale: [1.18, 0.95, 1.015, 1], y: [-6, 1, 0, 0], rotate: [tilt - 5, tilt + 1, tilt, tilt], opacity: [0, 1, 1, 1] }}
        transition={{ duration: 0.38, times: [0, 0.36, 0.68, 1], ease: 'easeOut' }}
      >
        <StampSvg {...svg} size={size} className="size-full" />
      </motion.span>
    );
  }
  return (
    <span className={cn('inline-block shrink-0', className)} style={{ ...dimension, transform: `rotate(${tilt}deg)` }}>
      <StampSvg {...svg} size={size} className="size-full" />
    </span>
  );
}
