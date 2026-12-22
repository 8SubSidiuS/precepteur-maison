/**
 * [TOME 2 & TOME 6 §3] Bundler Plan A (Énergie Haute) / Plan B (Mode Bivouac Basse Consommation)
 * Expose la logique de pré-forgeage des missions de devoirs du soir en 2 variantes
 * adaptées en temps réel à la météo d'énergie de l’enfant.
 */

export {
  sliceRawHomeworkIntoMonoconsigneMission,
  getPreset6eHomeworkMissions,
  SUBJECT_BRIDGE_METADATA,
} from './monoconsigne-slicer';
