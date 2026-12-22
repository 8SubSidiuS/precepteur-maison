import { z } from 'zod';

/**
 * Jalon 5 — Grammaire Déclarative de Micro-Outils JIT (`PrecepteurWidgetDSL`)
 * (Tome 7 §4.1.B — Generative UI Encadrée, Zéro `eval`, Validation Zod stricte)
 *
 * Primitives pré-validées accessibles en moins de 800 ms :
 * - VERTICAL_AXIS (ex: Ponts du Ferry -5 à +5, Altimètre d'escalade)
 * - HORIZONTAL_NUMBER_LINE (ex: Demi-droite graduée, Frise chronologique)
 * - DRAGGABLE_TOKEN (ex: Cabine d'ascenseur, Grimpeuse, Navire)
 * - PROPORTIONAL_BAR_COMPARATOR (ex: Comparateur Nœuds marins vs km/h, Fractions)
 * - LAYERED_MAP_CALQUE (ex: Calque géographique / géométrique superposable)
 */

export const VerticalAxisHighlightZoneSchema = z.object({
  range: z
    .tuple([z.number().finite(), z.number().finite()])
    .refine(([low, high]) => low <= high, {
      message: 'highlight_zones.range : la borne basse doit être <= à la borne haute',
    }),
  color: z.string().min(1),
  label: z.string().min(1),
});

export const VerticalAxisPrimitiveSchema = z
  .object({
    type: z.literal('VERTICAL_AXIS'),
    min: z.number().finite(),
    max: z.number().finite(),
    zero_label: z.string().min(1),
    positive_label: z.string().min(1).optional(),
    positive_zone_label: z.string().min(1).optional(),
    negative_label: z.string().min(1).optional(),
    negative_zone_label: z.string().min(1).optional(),
    highlight_zones: z.array(VerticalAxisHighlightZoneSchema).optional(),
  })
  .refine((d) => d.min < d.max, {
    message: 'VERTICAL_AXIS : min doit être strictement inférieur à max',
  })
  .transform((d) => {
    const pivot = Math.min(d.max, Math.max(d.min, 0));
    return {
      ...d,
      positive_label:
        d.positive_label ?? d.positive_zone_label ?? 'Zone positive (+)',
      negative_label:
        d.negative_label ?? d.negative_zone_label ?? 'Zone négative (-)',
      highlight_zones: d.highlight_zones ?? [
        { range: [pivot, d.max] as [number, number], color: 'sky-blue', label: "Au-dessus (+)" },
        { range: [d.min, pivot] as [number, number], color: 'deep-navy', label: "En-dessous (-)" },
      ],
    };
  });

export const HorizontalNumberLinePrimitiveSchema = z
  .object({
    type: z.literal('HORIZONTAL_NUMBER_LINE'),
    min: z.number().finite(),
    max: z.number().finite(),
    step: z.number().finite().positive(),
    unit_label: z.string().min(1),
    landmarks: z
      .array(
        z.object({
          value: z.number().finite(),
          label: z.string().min(1),
        })
      )
      .optional()
      .default([]),
  })
  .refine((d) => d.min < d.max, {
    message: 'HORIZONTAL_NUMBER_LINE : min doit être strictement inférieur à max',
  })
  .refine((d) => d.step <= d.max - d.min, {
    message: 'HORIZONTAL_NUMBER_LINE : step doit être inférieur ou égal à (max - min)',
    path: ['step'],
  });

export const DraggableTokenPrimitiveSchema = z.object({
  type: z.literal('DRAGGABLE_TOKEN'),
  id: z.string().optional(),
  label: z.string().optional(),
  icon: z
    .enum([
      'elevator_cabin',
      'ship_elevator',
      'climber_carabiner',
      'ferry_ship',
      'compass_beacon',
    ])
    .default('elevator_cabin'),
  initial_value: z.number().finite(),
  target_value: z.number().finite().optional(),
  snap_to_integers: z.boolean().default(true),
  step_size: z.number().finite().positive().optional(),
});

export const ProportionalBarComparatorPrimitiveSchema = z
  .object({
    type: z.literal('PROPORTIONAL_BAR_COMPARATOR'),
    primary_unit: z.string().min(1),
    secondary_unit: z.string().min(1),
    conversion_factor: z.number().finite().positive(),
    initial_primary_value: z.number().finite(),
    min_primary: z.number().finite(),
    max_primary: z.number().finite(),
  })
  .refine((d) => d.min_primary < d.max_primary, {
    message:
      'PROPORTIONAL_BAR_COMPARATOR : min_primary doit être strictement inférieur à max_primary',
  })
  .refine(
    (d) => d.initial_primary_value >= d.min_primary && d.initial_primary_value <= d.max_primary,
    {
      message:
        'PROPORTIONAL_BAR_COMPARATOR : initial_primary_value doit être compris entre [min_primary, max_primary]',
      path: ['initial_primary_value'],
    }
  );

export const LayeredMapCalquePrimitiveSchema = z.object({
  type: z.literal('LAYERED_MAP_CALQUE'),
  base_layer_label: z.string().min(1),
  overlay_layers: z
    .array(
      z.object({
        id: z.string().min(1),
        label: z.string().min(1),
        default_visible: z.boolean(),
      })
    )
    .min(1),
});

export const JitWidgetPrimitiveSchema = z.union([
  VerticalAxisPrimitiveSchema,
  HorizontalNumberLinePrimitiveSchema,
  DraggableTokenPrimitiveSchema,
  ProportionalBarComparatorPrimitiveSchema,
  LayeredMapCalquePrimitiveSchema,
]);

export const PrecepteurWidgetDSLSchema = z
  .object({
    widget_id: z.string().min(1).optional(),
    widget_type: z.enum([
      'INTERACTIVE_METAPHOR_SIMULATOR',
      'JIT_CONCEPT_EXPLORER',
    ]),
    concept_id: z.string().optional(),
    title: z.string().min(3),
    metaphor_domain: z.enum([
      'ferry',
      'climbing',
      'climbing_alpinism',
      'maritime_navigation',
      'custom_passions',
    ]),
    concept_target_6e: z.string().min(2).optional(),
    primitives: z.array(JitWidgetPrimitiveSchema).min(1).describe(
      'Schémas auto-porteurs dès 8 ans : écrire les vrais noms directement sur chaque repère ou zone (jamais de numéros muets 1..7 renvoyant à une légende séparée) et traduire toute unité.'
    ),
    micro_challenge: z.string().min(5).describe(
      'Une seule action manipulable à réaliser sur l’outil, formulée en une phrase courte (12 à 18 mots max) sans double consigne.'
    ),
    expected_target_value: z.number().finite().optional(),
    expected_formula_hint: z.string().optional(),
    success_condition: z.string().optional(),
    co_designed_by_child: z.boolean().optional(),
  })
  .transform((d) => {
    let resolvedTarget = d.expected_target_value;
    if (resolvedTarget === undefined) {
      for (const prim of d.primitives) {
        if (prim.type === 'DRAGGABLE_TOKEN' && prim.target_value !== undefined) {
          resolvedTarget = prim.target_value;
          break;
        }
      }
    }
    if (resolvedTarget === undefined && d.success_condition) {
      const m = d.success_condition.match(/===?\s*(-?\d+(?:\.\d+)?)/);
      if (m) {
        const parsed = Number(m[1]);
        if (Number.isFinite(parsed)) {
          resolvedTarget = parsed;
        }
      }
    }
    return {
      ...d,
      expected_target_value: resolvedTarget ?? -1,
    };
  });

export type VerticalAxisPrimitive = z.infer<typeof VerticalAxisPrimitiveSchema>;
export type HorizontalNumberLinePrimitive = z.infer<
  typeof HorizontalNumberLinePrimitiveSchema
>;
export type DraggableTokenPrimitive = z.infer<
  typeof DraggableTokenPrimitiveSchema
>;
export type ProportionalBarComparatorPrimitive = z.infer<
  typeof ProportionalBarComparatorPrimitiveSchema
>;
export type LayeredMapCalquePrimitive = z.infer<
  typeof LayeredMapCalquePrimitiveSchema
>;
export type JitWidgetPrimitive = z.infer<typeof JitWidgetPrimitiveSchema>;
export type PrecepteurWidgetDSL = z.infer<typeof PrecepteurWidgetDSLSchema>;
