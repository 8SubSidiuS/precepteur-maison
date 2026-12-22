import type { ResolvedUnivers } from '@/ui/univers';
import { circuit } from './circuit';
import { falaise } from './falaise';
import { horizon } from './horizon';
import { orbite } from './orbite';
import { traversee } from './traversee';
import type { UniversArt } from './types';

/** Les cinq univers de la carte de route : cinq sujets, cinq horizons, cinq lumières (voir le haut de chaque fichier). */
export const ART: Record<ResolvedUnivers, UniversArt> = {
  traversee,
  falaise,
  orbite,
  circuit,
  horizon,
};
