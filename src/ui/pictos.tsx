/**
 * Le registre des pictogrammes d'interface de l'enfant (Lucide) : UN pictogramme par notion, UNE notion par pictogramme (Tome 14, K4, C-14).
 *
 * Avant, le même glyphe servait six choses (l'étincelle : Hors-piste, passions, victoires, Permis PC, « Laisse-moi gérer », étincelle du
 * Studio), une même chose en avait deux ou trois (le Dojo en épées croisées, le Permis PC en médaille, son tampon en touche de clavier),
 * et le souffle de « Respire avec moi » servait aussi au bruit doux de l'ambiance sonore. Qui veut un pictogramme pour une de ces notions
 * le prend ici ; qui veut un pictogramme pour une autre notion n'en réutilise pas un d'ici.
 *
 * Ce sont des icônes de COMMANDE et de NAVIGATION : jamais dans une scène peinte (K4). Les objets d'une scène sont peints.
 */

import {
  AudioLines,
  BookHeart,
  Eye,
  Flame,
  Focus,
  FolderOpen,
  Footprints,
  Heart,
  Keyboard,
  Map as CarteIcon,
  Settings2,
  ShieldAlert,
  Signpost,
  Stamp,
  Star,
  Trophy,
  Wind,
} from 'lucide-react';

export const PICTOS = {
  /** Hors-piste : les pas qui sortent de la piste. */
  horsPiste: <Footprints />,
  /** Dojo et Permis PC : le clavier (le Dojo n'est pas un combat : il n'y a plus d'épées). */
  permis: <Keyboard />,
  /** Missions : la carte (le rail, Mes exploits). */
  missions: <CarteIcon />,
  /** Mes passions : le cœur. */
  passions: <Heart />,
  /** Mon confort. */
  confort: <Settings2 />,
  /** Mes exploits (la section). */
  exploits: <Trophy />,
  /** Les victoires racontées : l'étoile, comme leur tampon. */
  victoires: <Star />,
  /** Les créations (carnet de créations du Studio). */
  creations: <BookHeart />,
  /** Le carnet de tampons. */
  carnet: <Stamp />,
  /** Mon cartable. */
  cartable: <FolderOpen />,
  /** Ce que voient mes parents. */
  parents: <Eye />,
  /** « Tu dis n'importe quoi ! » (F6) : le bouclier à point d'exclamation, partout (télécommande, rencontre, dossier du bluff). */
  f6: <ShieldAlert />,
  /** « Respire avec moi » : le souffle. Lui seul. */
  respiration: <Wind />,
  /** « Bruit doux » de l'ambiance sonore : un son, pas un souffle. */
  bruitDoux: <AudioLines />,
  /** L'étincelle d'une idée au Studio : une flamme qui s'allume. */
  etincelle: <Flame />,
  /** « Laisse-moi gérer » (F5) : je suis dans ma bulle, le cadre de mise au point. */
  modeFocus: <Focus />,
  /** « Astuce de pro » (le petit détour d'une mission) : le panneau d'un chemin de traverse. */
  astuce: <Signpost />,
} as const;
