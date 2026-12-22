'use client';

/**
 * Le pictogramme d'une passion, en icône d'interface (Lucide) : jamais l'emoji du système (Tome 14, K4, C-15 : « aucun emoji dans les cartes de
 * choix, à aucun âge »). L'emoji reste dans la donnée du profil (`passion.icon`, que les moteurs lisent), mais plus à l'écran. Une passion du
 * catalogue (identifiant ou libellé reconnu, quel que soit le palier d'âge où elle a été choisie) a son glyphe ; une passion inventée par l'enfant
 * (« Mon truc à moi ») prend les étincelles.
 */

import {
  Bone,
  Bot,
  Clapperboard,
  Cog,
  Gamepad2,
  Goal,
  Hammer,
  Landmark,
  type LucideIcon,
  Mountain,
  MountainSnow,
  Music,
  PawPrint,
  PenTool,
  CakeSlice,
  Ship,
  Sparkles,
  Telescope,
  BookImage,
} from 'lucide-react';
import { bubbleFor } from './catalog';

/** Un glyphe par identifiant de bulle du catalogue (les identifiants sont les mêmes à tous les paliers d'âge). */
export const PASSION_GLYPHS: Record<string, LucideIcon> = {
  escalade: MountainSnow,
  ferries: Ship,
  patisserie: CakeSlice,
  astronomie: Telescope,
  mangas: BookImage,
  animaux: PawPrint,
  construction: Hammer,
  musique: Music,
  mythologie: Landmark,
  volcans: Mountain,
  robots: Bot,
  'sport-equipe': Goal,
  dinosaures: Bone,
  'jeux-video': Gamepad2,
  cinema: Clapperboard,
  design: PenTool,
  mecanique: Cog,
};

/** Le glyphe d'une passion du profil ou d'une bulle ; les étincelles pour une passion inventée. */
export function glyphDePassion(passion: { id: string; label: string }): LucideIcon {
  const bulle = bubbleFor(passion);
  return (bulle && PASSION_GLYPHS[bulle.id]) || Sparkles;
}

export function PassionGlyph({ passion, className }: { passion: { id: string; label: string }; className?: string }) {
  const Glyph = glyphDePassion(passion);
  return <Glyph className={className} aria-hidden="true" />;
}
