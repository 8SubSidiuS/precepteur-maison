/**
 * Les extras du carnet, dessinés : écharpe, tenue et accessoires d'univers de Cap (dans sa boîte de 120 × 120),
 * motif du fond de la carte. Purement décoratifs, en RÔLES de la palette d'atelier (`--il-*`, Tome 13) : aucune couleur en dur.
 * Ce fichier n'importe rien du compagnon (le compagnon et la carte l'utilisent : pas de cycle) ; il ne dépend que de la géométrie
 * de la mascotte et du kit des illustrations.
 *
 * Les accessoires de Cap sont dessinés une fois dans un repère canonique, puis posés sur chaque allure par ses
 * repères (`mascotte/geometry`) : le cou pour l'écharpe, le crâne pour les couvre-chefs. Ils sont donc ancrés
 * à la tête et au cou et suivent ses mouvements. Le Hublot n'en porte aucun (son anneau prend la couleur de
 * l'écharpe) : ces composants ne sont pas montés pour lui.
 *
 * Repère « cou » : l'écharpe a 47 de large, centrée en 0, la bande passe à y = 3 (bords) et 10 (milieu) sous le menton.
 * Repère « tête » : ellipse de 30 × 28 centrée en 0, sommet du crâne en y = -28, sourcils vers y = -12, yeux vers y = -4.
 * Un couvre-chef pose son bord bas vers y = -17 (il ne cache ni les yeux ni les sourcils) et monte jusqu'à y = -40.
 *
 * Contour : chaque pièce est cernée de la teinte d'ombre de sa couleur (R7), jamais noire, jamais brune épaisse. Peinture en
 * aplats opaques : une tenue pèse 15 à 25 éléments (Cap habillé : ≤ 140, dérogation du DA au budget de 120).
 */

import { useId, type ReactNode } from 'react';
import type { MapMotifChoice, OutfitChoice, ScarfChoice } from '@/stores/useProfileStore';
import { BulleAstronaute, darken, EcharpeCou, etincelle, lighten, mix, R, type Spot, spotTransform } from '@/ui/illustrations/atelier';
import type { ResolvedUnivers } from '@/ui/univers';

/**
 * Écharpe nouée autour du cou, avec un bout qui pend sur le ventre : la couleur de l'enfant (celle du compagnon), peinte en trois valeurs
 * (lumière, base, ombre) et CERNÉE de son ombre (R5, R7) pour se lire dans les trois thèmes. `motif` est le motif choisi au carnet
 * (rayures, pois, vagues, étoiles) : l'écharpe porte alors aussi `data-extra="echarpe"`. Elle est toujours de la couleur du
 * compagnon (`data-scarf="compagnon"`) : l'écharpe est un don de départ, le carnet n'offre que son motif (Tome 14, C-01).
 */
export function CompanionScarf({ color, motif = 'aucune', spot }: { color: string; motif?: ScarfChoice; spot: Spot }) {
  const choisi = motif !== 'aucune';
  return (
    <g data-scarf="compagnon" data-extra={choisi ? 'echarpe' : undefined} transform={spotTransform(spot)}>
      <EcharpeCou couleur={color} motif={motif} />
    </g>
  );
}

/**
 * La pastille d'un motif d'écharpe (dans le choix du palier) : un carré de la couleur du compagnon, avec le motif en crème. Les 6-8 ans
 * choisissent à l'image, pas au mot. Un carré de 24 : la mise en page le ramène à la taille du texte.
 */
export function PuceMotifEcharpe({ motif, couleur }: { motif: ScarfChoice; couleur: string }) {
  const clair = mix('white', 68, couleur);
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" data-puce-motif={motif} className="rounded-md">
      <rect width={24} height={24} fill={couleur} />
      {motif === 'rayures' ? <path d="M5 0V24M12 0V24M19 0V24" stroke={clair} strokeWidth={3.4} fill="none" /> : null}
      {motif === 'pois' ? <path d="M6 6h.01M18 6h.01M12 12h.01M6 18h.01M18 18h.01" stroke={clair} strokeWidth={5} strokeLinecap="round" fill="none" /> : null}
      {motif === 'vagues' ? <path d="M-1 8q3.2-4 6.4 0t6.4 0t6.4 0t6.4 0M-1 17q3.2-4 6.4 0t6.4 0t6.4 0t6.4 0" stroke={clair} strokeWidth={2.4} strokeLinecap="round" fill="none" /> : null}
      {motif === 'etoiles' ? <path d={etincelle(8, 8, 5.6, 0.2) + etincelle(17, 17, 4.6, 0.2)} fill={clair} /> : null}
    </svg>
  );
}

/** Le contour d'une pièce : l'ombre de sa propre couleur, fin (R7). */
const cerne = (couleur: string, w = 1.1) => ({ stroke: darken(couleur, 42), strokeWidth: w, strokeLinejoin: 'round' as const });

/**
 * Tenue du compagnon : un couvre-chef par univers (casquette de capitaine, casque de grimpeur, bulle d'astronaute, casque de
 * pilote de course, chapeau d'explorateur). Un CHOIX de l'enfant : Cap n'a aucune coiffe par défaut (D5, Tome 13). Posée par-dessus la
 * tête, elle suit ses mouvements.
 */
export function CompanionOutfit({ outfit, spot }: { outfit: Exclude<OutfitChoice, 'aucune'>; spot: Spot }) {
  return (
    <g data-extra="tenue" transform={`${spotTransform(spot)} translate(0 -3)`}>
      <OutfitArt outfit={outfit} />
    </g>
  );
}

function OutfitArt({ outfit }: { outfit: Exclude<OutfitChoice, 'aucune'> }): ReactNode {
  switch (outfit) {
    case 'capitaine': {
      // casquette d'officier : calotte marine qui s'évase, bandeau blanc, insigne doré (pas de visière : elle cacherait les sourcils)
      const marine = R.mer4;
      return (
        <>
          <path d="M-20.6 -14L-24.6 -31C-12 -37 12 -37 24.6 -31L20.6 -14Z" fill={marine} {...cerne(marine)} />
          <path d="M-18.4 -29.6Q-8 -34.8 5 -35" fill="none" stroke={lighten(marine, 30)} strokeWidth={1.6} strokeLinecap="round" />
          <path d="M-21.4 -14Q0 -8.4 21.4 -14L20.8 -20Q0 -14.4 -20.8 -20Z" fill={R.mur} {...cerne(R.murMi, 1)} />
          <circle cx={0} cy={-26} r={4.6} fill={R.lumiere} {...cerne(R.lumiere)} />
          <path d="M0 -28.6V-23.4M-2.4 -26.4H2.4" fill="none" stroke={darken(R.lumiere, 45)} strokeWidth={1.2} strokeLinecap="round" />
        </>
      );
    }
    case 'grimpeur': {
      // casque de grimpeur : dôme rouge, bande claire, fentes d'aération
      const casque = R.rouge;
      return (
        <>
          <path d="M-26 -13C-28 -33 -13 -38 0 -38C13 -38 28 -33 26 -13Q0 -8 -26 -13Z" fill={casque} {...cerne(casque)} />
          <path d="M-18.6 -29Q-10 -35 -2 -36.4" fill="none" stroke={R.rougeClair} strokeWidth={2.4} strokeLinecap="round" />
          <path d="M-4.2 -37.6Q-5.4 -24 -4.8 -11.4L4.8 -11.4Q5.4 -24 4.2 -37.6Z" fill={R.mur} {...cerne(R.murMi, 0.9)} />
          <path d="M-18 -22L-10 -25M-19 -17L-10.4 -20M18 -22L10 -25M19 -17L10.4 -20" fill="none" stroke={R.rougeOmbre} strokeWidth={1.8} strokeLinecap="round" />
        </>
      );
    }
    case 'astronaute':
      // bulle de verre : un anneau, pas de teinte (le visage et l'écharpe restent francs)
      return <BulleAstronaute />;
    case 'pilote': {
      // casque de pilote de course (Circuit) : coque blanche bombée et son ombre à droite, double bande de course rouge, visière fumée
      // relevée au-dessus des yeux avec son reflet, deux vis de charnière. Il s'arrête au front : ni les yeux ni les sourcils ne sont cachés.
      const coque = R.mur;
      const fumee = mix(R.encre, 82, R.mer4);
      return (
        <>
          <path d="M-27 -10C-30 -35 -14 -41 0 -41C14 -41 30 -35 27 -10Q0 -4 -27 -10Z" fill={coque} {...cerne(coque)} />
          <path d="M14 -39.4C25 -36 29 -28 27 -10Q18 -7.6 11.6 -7.2C17 -17 17 -30 14 -39.4Z" fill={R.murOmbre} />
          <path d="M-5.2 -40.8L-4.2 -9.4M5.2 -40.8L4.2 -9.4" fill="none" stroke={R.rouge} strokeWidth={3.4} strokeLinecap="round" />
          <path d="M-26.4 -14.6Q0 -8.4 26.4 -14.6L25.6 -24Q0 -17.8 -25.6 -24Z" fill={fumee} {...cerne(fumee, 1)} />
          <path d="M-20 -19.4Q-8 -17.4 2 -18" fill="none" stroke={R.ecume} strokeWidth={1.8} strokeLinecap="round" />
          <path d="M-24.6 -16.8h.01M24.6 -16.8h.01" fill="none" stroke={R.metalClair} strokeWidth={3.6} strokeLinecap="round" />
        </>
      );
    }
    case 'explorateur': {
      // chapeau d'explorateur : calotte sable, ruban rouge, grand bord
      const sable = R.bois;
      return (
        <>
          <ellipse cx={0} cy={-21} rx={38} ry={8} fill={darken(sable, 8)} {...cerne(sable)} />
          <path d="M-17 -22C-18.4 -40 18.4 -40 17 -22Z" fill={sable} {...cerne(sable)} />
          <path d="M-10.6 -34Q-6 -38 0 -38.4" fill="none" stroke={lighten(sable, 40)} strokeWidth={1.8} strokeLinecap="round" />
          <path d="M-17.6 -23Q0 -18 17.6 -23L17 -29.4Q0 -24.4 -17 -29.4Z" fill={R.rouge} {...cerne(R.rouge, 0.9)} />
          <path d="M-31 -20.2Q0 -12.6 31 -20.2" fill="none" stroke={darken(sable, 40)} strokeWidth={1.3} strokeLinecap="round" />
        </>
      );
    }
  }
}

/**
 * Accessoire d'univers, posé sur la tête : casquette de marin (Traversée), étoile sur sa tige (Orbite), bandeau (Circuit).
 * Sans `data-extra` : ce n'est pas un extra choisi dans le carnet. Falaise et Horizon n'ont rien sur la tête (le mousqueton de
 * Falaise est au cou : `CompanionUniversNeck`). **Cap n'en porte pas par défaut** (D5, Tome 13, 2026-10-21) : `Cap` ne les monte
 * que si l'enfant l'a choisi dans Moi › Mon compagnon (`companion.universAccessory`), et une tenue du carnet passe avant.
 */
export function CompanionUniversHead({ univers, spot }: { univers?: ResolvedUnivers; spot: Spot }) {
  switch (univers) {
    case 'traversee':
      return (
        <g data-accessoire-univers={univers} transform={`${spotTransform(spot)} translate(0 -3)`}>
          <path d="M-21 -14C-22 -28 -11 -33 0 -33C11 -33 22 -28 21 -14Z" fill={R.mur} {...cerne(R.mer4, 1.2)} />
          <path d="M-22.4 -14Q0 -8.4 22.4 -14L22 -21Q0 -15.4 -22 -21Z" fill={R.mer4} />
          <circle cx={0} cy={-34} r={3.6} fill={R.rouge} {...cerne(R.rouge, 0.9)} />
        </g>
      );
    case 'orbite':
      return (
        <g data-accessoire-univers={univers} transform={`${spotTransform(spot)} translate(0 -3)`}>
          <path d="M5 -27Q7.4 -31 9 -34" fill="none" stroke={R.metal} strokeWidth={2.2} strokeLinecap="round" />
          <path
            d="M10 -46.2L12.1 -41.4L17 -41.2L13.2 -38.1L14.4 -33.2L10 -35.9L5.6 -33.2L6.8 -38.1L3 -41.2L7.9 -41.4Z"
            fill={R.lumiere}
            {...cerne(R.lumiere, 1)}
          />
        </g>
      );
    case 'circuit':
      return (
        <g data-accessoire-univers={univers} transform={`${spotTransform(spot)} translate(0 -3)`}>
          <path d="M26 -17L35 -11.5M26 -17L35.6 -19.6" fill="none" stroke={R.rougeOmbre} strokeWidth={3.4} strokeLinecap="round" />
          <path d="M-28 -19Q0 -22.4 28 -19" fill="none" stroke={R.rougeOmbre} strokeWidth={7.4} strokeLinecap="round" />
          <path d="M-28 -19Q0 -22.4 28 -19" fill="none" stroke={R.rouge} strokeWidth={5.8} strokeLinecap="round" />
          <path d="M-22 -20.6Q0 -23.8 22 -20.6" fill="none" stroke={R.rougeClair} strokeWidth={1.4} strokeLinecap="round" />
          <circle cx={26} cy={-17.4} r={3.2} fill={R.rouge} {...cerne(R.rouge, 0.9)} />
        </g>
      );
    default:
      return null;
  }
}

/** Mousqueton de Falaise : accroché à un cordon autour du cou, sur la poitrine. */
export function CompanionUniversNeck({ univers, spot }: { univers?: ResolvedUnivers; spot: Spot }) {
  if (univers !== 'falaise') return null;
  return (
    <g data-accessoire-univers={univers} transform={spotTransform(spot)}>
      <path d="M-14 -3Q0 12 14 -3" fill="none" stroke={R.encre} strokeWidth={1.8} strokeLinecap="round" />
      <g transform="translate(0 11) rotate(12)">
        <rect x={-4.6} y={-1} width={9.2} height={16} rx={4.6} fill="none" stroke={R.rougeOmbre} strokeWidth={4} />
        <rect x={-4.6} y={-1} width={9.2} height={16} rx={4.6} fill="none" stroke={R.rouge} strokeWidth={2.6} />
        <path d="M4.6 3V9" fill="none" stroke={R.mur} strokeWidth={2.2} strokeLinecap="round" />
      </g>
    </g>
  );
}

/* -------------------------------------------------------------------------- */
/* Motif de fond de la carte                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Chaque motif est une TUILE dont la hauteur divise 250 (la hauteur du cadre de la route, D4) : ni rangée coupée en bas, ni bande
 * vide ; la largeur ne divise pas 1 000 ni 620 (le dernier motif se perd dans le fondu des bords de la carte, c'est voulu).
 */
interface PatternDef {
  width: number;
  height: number;
  /** Opacité du motif posé sur le décor : le motif reste très discret. */
  opacity: number;
  content: ReactNode;
}

function sparkle(cx: number, cy: number, r: number): string {
  return `M${cx} ${cy - r}Q${cx + r * 0.15} ${cy - r * 0.15} ${cx + r} ${cy}Q${cx + r * 0.15} ${cy + r * 0.15} ${cx} ${cy + r}Q${cx - r * 0.15} ${cy + r * 0.15} ${cx - r} ${cy}Q${cx - r * 0.15} ${cy - r * 0.15} ${cx} ${cy - r}Z`;
}

/** La couleur du motif : celle de l'univers de la carte (la route est un décor propre à un univers). */
const MOTIF = R.u1;

const PATTERNS: Record<Exclude<MapMotifChoice, 'aucun'>, PatternDef> = {
  // des vagues en deux rangées décalées (4 tuiles = 250)
  vagues: {
    width: 62.5,
    height: 62.5,
    opacity: 0.16,
    content: (
      <g fill="none" stroke={MOTIF} strokeWidth="2.2" strokeLinecap="round">
        <path d="M-4 16q7.8 -6 15.6 0t15.6 0t15.6 0t15.6 0t15.6 0" />
        <path d="M-19.6 47q7.8 -6 15.6 0t15.6 0t15.6 0t15.6 0t15.6 0t15.6 0" />
      </g>
    ),
  },
  // deux petits sommets et une ligne de crête
  reliefs: {
    width: 62.5,
    height: 62.5,
    opacity: 0.16,
    content: (
      <g fill="none" stroke={MOTIF} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M6 46L20 18L34 46" />
        <path d="M30 46L44 28L58 46" />
        <path d="M16.6 26.4l3.4 -2.6l3.4 2.6" />
      </g>
    ),
  },
  // des étincelles à quatre branches et trois points
  etoiles: {
    width: 62.5,
    height: 62.5,
    opacity: 0.16,
    content: (
      <g fill={MOTIF} stroke="none">
        <path d={`${sparkle(16, 18, 7)}${sparkle(46, 46, 4.8)}`} />
        <path d="M42 12h.1M14 48h.1M56 24h.1" stroke={MOTIF} strokeWidth="3.4" strokeLinecap="round" />
      </g>
    ),
  },
  // un damier de petites cases (QA-08) : des carreaux ISOLÉS, posés en quinconce, à la couleur de l'univers, légers. Avant, de grandes
  // cases claires et grises collées (50 unités) se lisaient comme la grille de transparence d'un logiciel de dessin. Ici, 7 unités
  // (≈ 6 px) séparées par des vides : un motif choisi, pas un fond vide. 8 rangées de 31,25 = 250.
  damier: {
    width: 31.25,
    height: 31.25,
    opacity: 0.14,
    content: (
      <g fill={MOTIF} stroke="none">
        <rect x="4.3" y="4.3" width="7" height="7" rx="1.5" />
        <rect x="19.9" y="19.9" width="7" height="7" rx="1.5" />
      </g>
    ),
  },
  // une petite boussole : cercle, aiguille et quatre points cardinaux
  boussoles: {
    width: 83.3,
    height: 62.5,
    opacity: 0.16,
    content: (
      <g fill="none" stroke={MOTIF} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="41.6" cy="31.2" r="10" />
        <path d="M41.6 21.4L45 31.2H38.2Z" fill={MOTIF} />
        <path d="M41.6 41L45 31.2H38.2Z" />
        <path d="M10 12h.1M74 50h.1M72 10h.1M12 52h.1" strokeWidth="4" />
      </g>
    ),
  },
};

/** Motif répété derrière le chemin, très discret (il ne doit jamais gêner la lecture des étapes) ; il remplit toute la hauteur donnée. */
export function MapMotif({ motif, width, height }: { motif: MapMotifChoice; width: number; height: number }) {
  const rawId = useId();
  if (motif === 'aucun') return null;
  const pattern = PATTERNS[motif];
  if (!pattern) return null;
  const id = `carnet-motif-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <g data-extra="motif" pointerEvents="none">
      <defs>
        <pattern id={id} width={pattern.width} height={pattern.height} patternUnits="userSpaceOnUse">
          {pattern.content}
        </pattern>
      </defs>
      <rect x="0" y="0" width={width} height={height} fill={`url(#${id})`} opacity={pattern.opacity} />
    </g>
  );
}
