/**
 * [TOME 7 §4.1.A & TOME 6 §3]
 * Schéma Zod strict du descripteur d'état d'interface polymorphe (`WorkspaceLayoutDirective`).
 * Garantit que toute mutation temps réel de l'interface (Motrice, Visuo-Spatiale, Densité)
 * reste 100 % déterministe, typée et sans exécution de code arbitraire.
 */

import { z } from 'zod';

export const WorkspaceMotorInputModeSchema = z.enum([
  'HYBRID_KEYBOARD_NOMINAL',
  'TELEGRAPH_KEYWORDS_ASSISTED',
  'VOICE_AND_MAGNETIC_BRICKS',
  'CAPTAIN_100_PCT_CLICK_VOICE',
]);

export const WorkspaceVisualFocusModeSchema = z.enum([
  'STANDARD_CALM_BUBBLE',
  'COGNITIVE_LOUPE_SPOTLIGHT',
  'BICOLOR_ACTION_HIGHLIGHT',
]);

export const WorkspaceDensityLayoutModeSchema = z.enum([
  'FULL_COCKPIT_BALANCED',
  'COMPACT_GUIDED_CORDÉE',
  'MONO_FOCUS_ZEN',
]);

export const WorkspaceLayoutDirectiveSchema = z.object({
  directiveId: z.string().min(1),
  generatedAtUtc: z.string().min(1),

  // 1. Mutation Motrice Automatique (Tome 7 §4.1.A & Tome 3 §1.4)
  motorInputMode: WorkspaceMotorInputModeSchema,
  enablePushToTalkAuto: z.boolean(),
  showMagneticWordBricks: z.boolean(),
  prePriming50PctActive: z.boolean(),
  targetHitboxScale: z.number().min(1.0).max(1.6), // 1.4 = +40 % Cibles Élargies (Loi de Fitts)
  showNumericShortcuts123: z.boolean(),

  // 2. Mutation Visuo-Spatiale Automatique (Loupe Cognitive Dynamique)
  visualFocusMode: WorkspaceVisualFocusModeSchema,
  backdropDimOpacity: z.number().min(0).max(0.9), // 0.80 = estompage à 80 % hors phrase active
  lineHeightMultiplier: z.number().min(1.0).max(1.6), // 1.25 = +25 % espacement inter-lignes
  letterSpacingEm: z.number().min(0).max(0.12),
  highlightPivotWordsBold: z.boolean(),
  enableReadingRulerOverlay: z.boolean(),

  // 3. Mutation de Densité Informationnelle (Mono-Focus Zen en Mode Bivouac)
  densityLayoutMode: WorkspaceDensityLayoutModeSchema,
  hideSecondarySidebars: z.boolean(),
  maxVisibleActionVerbs: z.number().int().min(1).max(4),

  // 4. Traçabilité Glass-Box (Why-Trace temps réel)
  neighborBackspaceContextualZScore: z.number(),
  activeMutationsList: z.array(z.string()),
  whyTraceChildBanner: z.string(),
  whyTraceParentAudit: z.string(),
});

export type WorkspaceMotorInputMode = z.infer<typeof WorkspaceMotorInputModeSchema>;
export type WorkspaceVisualFocusMode = z.infer<typeof WorkspaceVisualFocusModeSchema>;
export type WorkspaceDensityLayoutMode = z.infer<typeof WorkspaceDensityLayoutModeSchema>;
export type WorkspaceLayoutDirective = z.infer<typeof WorkspaceLayoutDirectiveSchema>;
