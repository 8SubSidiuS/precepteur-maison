import { z } from 'zod';

export const materialNames = {
  text: 'un texte', audio: 'un extrait à écouter', table: 'un tableau', chart: 'un graphique',
  timeline: 'une frise', map: 'une carte', diagram: 'un schéma', documents: 'deux documents',
  geometry: 'une figure géométrique', image: 'une image', score: 'une partition',
  activity: 'un atelier interactif', document: 'un document', sequence: 'une suite d’images',
};
export type MaterialKind = keyof typeof materialNames;

// The author gets a concrete recipe, the child sees only the human-readable name.
export const materialHelp: Record<MaterialKind, string> = {
  geometry: 'Dessiner les points et les segments dans visual.activity (geometry) ou joindre une image décrite.',
  diagram: 'Joindre diagram ou chain avec les repères utiles.',
  map: 'Utiliser map avec le fond, les lieux et la légende demandés.',
  timeline: 'Joindre timeline avec les dates et les événements.',
  text: 'Joindre text avec le passage et les repères de lignes ou de vers cités.',
  audio: 'Utiliser listening ou recorded_listening avec la bonne langue et les pistes citées.',
  table: 'Joindre table avec les en-têtes et les unités.',
  chart: 'Utiliser chart ou data_display avec les axes, les unités et les valeurs.',
  score: 'Joindre score avec les notes et les durées.',
  image: 'Préparer une image fidèle et sa description avec prepare_study_image.',
  sequence: 'Joindre frame_sequence avec les images dans leur ordre.',
  documents: 'Placer la deuxième source dans support.companion et contrôler les deux repères.',
  document: 'Joindre le document cité dans support ou le réutiliser avec support_ref.',
  activity: 'Rétablir visual dans mission_step. Essayer compose_visual_activity pour la matière.',
};

export const requiredSupports = z.array(z.enum(Object.keys(materialNames) as [MaterialKind, ...MaterialKind[]]))
  .min(1).max(4).describe('Supports à consulter pour répondre, y compris les dépendances implicites. Ne pas déclarer ce que l’enfant doit produire.');
