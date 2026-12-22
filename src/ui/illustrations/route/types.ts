import type { ComponentType } from 'react';
import type { DegradeNom } from '@/ui/illustrations/atelier';

/** Exports gelés : l'étalon du kit (`atelier/etalon/BandeauTraversee.tsx`) et le registre des planches les importent. */
export type RouteStepStatus = 'done' | 'current' | 'todo';

export type Pt = readonly [number, number];

/**
 * La ligne d'un univers : où la route passe, pour chaque fraction `t` de son parcours (0 au départ, 1 à l'arrivée).
 * `profondeur` vaut 0 au loin (petit, brumeux) et 1 tout près (grand, net) : l'échelle des repères suit la PROFONDEUR de la
 * route (bible R2), jamais l'indice de l'étape. Les hauteurs en unités du dessin sont `yPlein` (cadre 250) et `yCompact`
 * (bande utile de 64 px de haut : la route y est remontée pour rester dans la fenêtre).
 */
export interface Ligne {
  profondeur: (t: number) => number;
  yPlein: (profondeur: number) => number;
  yCompact: (profondeur: number) => number;
}

/** Ce que reçoit le fond d'un univers : tout ce qui est DERRIÈRE la route (ciel, lointain, sol). */
export interface FondProps {
  w: number;
  compact: boolean;
}

/** Un repère d'étape, peint autour de son pied `(x, y)`, à l'échelle `s` (donnée par la profondeur de la route). */
export interface RepereProps {
  x: number;
  y: number;
  s: number;
  statut: RouteStepStatus;
  /** Plus de six étapes : le repère se simplifie (une dizaine d'éléments) pour rester sous le budget du bandeau. */
  reduit: boolean;
  index: number;
  /** +1 ou -1 : de quel côté de la route le repère se tient (Circuit : à l'extérieur de la courbe). */
  cote: 1 | -1;
  compact?: boolean;
}

export interface ArriveeProps {
  /** Pied de l'arrivée : le bout de la route. */
  x: number;
  y: number;
  /** Échelle (1 en plein ; moins en compact, où la bande est plus basse). */
  s: number;
  /** Toutes les étapes sont franchies : le fanion flotte, les fenêtres sont allumées. */
  atteinte: boolean;
}

export interface AvantPlanProps {
  w: number;
  compact: boolean;
}

export interface PionProps {
  /** Pose du personnage : 0 à l’arrêt, 1 en extension, 2 en appui. */
  pas?: import('framer-motion').MotionValue<number>;
  /** Échelle du pion (le plus loin est plus petit) ; le compact l'agrandit un peu. */
  s: number;
}

/** Tout ce qui fait un univers : son sujet, son horizon, sa lumière, ses repères, son pion, son arrivée. */
export interface UniversArt {
  ligne: Ligne;
  /** Dégradés partagés dont le dessin a besoin (budget : 12 au plus par bandeau). */
  degrades: readonly DegradeNom[];
  Fond: ComponentType<FondProps>;
  Repere: ComponentType<RepereProps>;
  Appuis?: ComponentType<{ x: number; y: number; s: number }>;
  Arrivee: ComponentType<ArriveeProps>;
  AvantPlan: ComponentType<AvantPlanProps>;
  Pion: ComponentType<PionProps>;
  /** Échelle d'un repère selon la profondeur de la route (0 au loin, 1 tout près). */
  echelle: (profondeur: number) => number;
  /** Échelle du pion selon la profondeur. */
  echellePion: (profondeur: number) => number;
  /** Multiplicateur des échelles en mode compact : à 0,485 px par unité, un repère trop grand perdrait sa lanterne hors de la bande. */
  compactRepere: number;
  compactPion: number;
  /** Profondeur (0 au loin, 1 tout près) à partir de laquelle le repère est peint APRÈS la route (il passe devant) ; en deçà, avant. */
  devantRoute: number;
  /** Relèvement du pied du repère par rapport à la route, par unité d'échelle (le phare est posé sur son rocher, à côté de la route). */
  levee: number;
  /**
   * Anneau de l'étape en cours : demi-axes, décalage vertical sous le pion, rotation. Sans plan d'eau ou de sol (un grimpeur sur sa paroi,
   * une fusée dans l'espace), l'anneau est ROND : `rond` donne son rayon et les demi-axes sont ignorés.
   */
  anneau: { rx: number; ry: number; dy: number; rot?: number; rond?: number };
  /** Foyer de la lueur qui respire : décalage (par unité d'échelle) au-dessus du pied du repère, et rayon. */
  foyer: { dy: number; r: number };
  /** Largeur du trait de la route faite. */
  largeurRoute: number;
  /** Écart entre le pion et son repère (en unités), au plus la moitié du pas entre deux étapes. */
  ecart: number;
  /** Décalage du pion une fois arrivé (il s'amarre à côté de l'arrivée sans la cacher). */
  amarre: Pt;
  /** Part de la pente de la route que le pion suit en pivotant (0 : toujours droit). */
  inclinaison: number;
  /** Hauteur de l'horizon : borne la profondeur des points de la route à venir. */
  horizon: number;
}
