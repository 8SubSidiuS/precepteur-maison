import type { ReactNode } from 'react';
import type { MascotMood } from './contract';
import type { Spot } from '@/ui/illustrations/atelier';
import type { MotifEcharpe } from '@/ui/illustrations/atelier/cap/pieces';
import type { CapValues } from './motionValues';

/** Ce que reçoit le dessin d'une allure : une humeur, les valeurs animées (ou rien en image fixe), les accessoires. */
export interface FigureProps {
  footing?: ReactNode;
  lighting: string;
  fromRight: boolean;
  mood: MascotMood;
  /** `null` = image fixe : de simples groupes, aucune animation. */
  v: CapValues | null;
  /** La bouche suit une lecture à voix haute (bouche entrouverte qui bouge doucement). */
  speaking: boolean;
  /** Le carnet de bord est en main (scène `focus` et humeur `calme`). */
  notebook: boolean;
  /** Accessoires posés sur le cou (écharpe, mousqueton) : le dessin dit où (`Spot`). */
  neck?: (spot: Spot) => ReactNode;
  /** Accessoires posés sur la tête (casquette, tenue, bandeau) : le dessin dit où (`Spot`). */
  hat?: (spot: Spot) => ReactNode;
  /** Couleur de l'anneau du Hublot : celle de l'écharpe, un don de départ (la couleur du compagnon). */
  ringColor?: string;
  /** Le motif choisi au carnet, peint sur l'anneau du Hublot (les autres allures le portent sur l'écharpe, par `neck`). */
  motif?: MotifEcharpe;
}
