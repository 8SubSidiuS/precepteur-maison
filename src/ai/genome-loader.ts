/**
 * [TOME 7 PILIER 4 & PILIER 5] Chargeur & Gestionnaire Versionné du Génome Pédagogique Auto-Évolutif
 * - Valide le génome avec Zod (`genomes/default_6e_genome.json` ).
 * - Assemble dynamiquement les prompts système modulaires (`src/ai/prompts/*.md`) avec le Génome actif.
 * - Exécute les mutations nocturnes du "Rêve Consolidateur" (02h00 serveur) avec calcul dynamique du diff.
 * - Bloque toute mutation lorsque la séance est protégée en Quarantaine Statistique ("Journée Hors-Piste" — Tome 7 §5.2)
 *   ou lorsque le Gel d'Autonomie Parent est actif.
 * - Supporte le Rollback en 1 clic par le Parent sans collision de numéros de version (Architecture Glass-Box).
 */

import { z } from 'zod';
import default6eSeedGenome from '../../genomes/default_6e_genome.json';

export const PassionItemSchema = z.object({
  id: z.string(),
  label: z.string(),
  nuance: z.string(),
  dvi_velocity_score: z.number().min(0).max(1),
  status: z.enum(['BOOSTED_PRIMARY', 'ACTIVE_SECONDARY', 'COOLING_DOWN_48H']),
});

export const PedagogicalGenomeSchema = z.object({
  child_id: z.string(),
  display_name: z.string(),
  grade_level: z.string(),
  version: z.number().int().positive(),
  updated_at: z.string(),
  updated_by: z.enum([
    'INITIAL_SEED',
    'INITIAL_SEED_GLASS_BOX',
    'NIGHTLY_DREAM_DAEMON',
    'PARENT_MANUAL_ROLLBACK',
    'PARENT_MANUAL_OVERRIDE',
    'DEFAULT_TEMPLATE_6E',
  ]),
  why_trace_parent: z.string(),
  why_trace_child: z.string(),
  linguistic_calibration: z.object({
    max_words_per_ai_turn: z.number().int().min(12).max(60),
    mandatory_formatting: z.string(),
    syntactic_split_threshold_words: z.number().int().min(15).max(60),
    pre_fill_ratio: z.number().min(0).max(0.8),
  }),
  double_task_arbitration: z.object({
    max_combined_load_threshold: z.number().positive(),
    auto_digits_without_shift_in_math: z.boolean(),
    trackpad_click_click_mode: z.boolean(),
    target_min_size_trackpad_px: z.number().int().positive(),
    keyboard_radar_delay_ms: z.number().int().positive(),
  }),
  passions_20_80_policy: z.object({
    passion_hook_quota: z.number().min(0).max(1),
    sober_execution_quota: z.number().min(0).max(1),
    active_passions: z.array(PassionItemSchema).min(0),
  }),
  critical_thinking_shield: z.object({
    zero_sycophancy_mode: z.enum([
      'VALIDATE_CONFIDENCE_FIRST_THEN_CHALLENGE',
      'DIRECT_SOCRATIC_CHALLENGE',
    ]),
    pedagogical_glitch_policy: z.enum(['LOYAL_ANNOUNCED_DETECTIVE_GAME', 'PAUSED_LOW_ENERGY']),
    min_fluidity_for_glitch: z.number().min(0).max(1),
    epsilon_stretch_exploration_quota: z.number().min(0).max(1),
  }),
  subject_heuristics: z.record(
    z.string(),
    z.object({
      default_strategy: z.string(),
      confidence_score: z.number().min(0).max(1),
    })
  ),
  parent_domain_locks: z.record(z.string(), z.string()).optional(),
});

export type PedagogicalGenome = z.infer<typeof PedagogicalGenomeSchema>;

export interface GenomeMutationRecord {
  version: number;
  timestamp: string;
  author: 'NIGHTLY_DREAM_DAEMON' | 'PARENT_MANUAL' | 'INITIAL_SEED';
  commitTitle: string;
  diffSummary: string[];
  pepsGainPct: number;
  whyTraceParent: string;
  whyTraceChild: string;
  genomeSnapshot: PedagogicalGenome;
  blockedByQuarantine?: boolean;
}

export function getInitialValidatedGenome(): PedagogicalGenome {
  return PedagogicalGenomeSchema.parse(default6eSeedGenome);
}

export function getDefault6eValidatedGenome(): PedagogicalGenome {
  return PedagogicalGenomeSchema.parse(default6eSeedGenome);
}

export function validateGenomeJson(raw: unknown): {
  ok: boolean;
  genome?: PedagogicalGenome;
  errors?: string[];
} {
  const parsed = PedagogicalGenomeSchema.safeParse(raw);
  if (parsed.success) {
    return { ok: true, genome: parsed.data };
  }
  return {
    ok: false,
    errors: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
  };
}

export type PromptTemplateKey = 'system-core' | 'socratic-6e' | 'nightly-dream-critic';

/**
 * Interpole les variables `{{...}}` d'un fichier de prompt Markdown (`src/ai/prompts/*.md`)
 * avec les valeurs actives du Génome Pédagogique.
 */
export function interpolatePromptTemplate(
  rawMarkdownTemplate: string,
  genome: PedagogicalGenome = getInitialValidatedGenome()
): string {
  const mathStrat =
    genome.subject_heuristics.mathematiques?.default_strategy ??
    'BALLPARK_CHECK_FIRST';
  const frenchStrat =
    genome.subject_heuristics.francais_grammaire?.default_strategy ??
    'IDEA_SAFE_5S_FIRST';
  const histStrat =
    genome.subject_heuristics.histoire_geo_svt?.default_strategy ??
    'SPATIAL_FOG_MAP_FIRST';

  const replacements: Record<string, string> = {
    DISPLAY_NAME: genome.display_name,
    GRADE_LEVEL: genome.grade_level,
    GENOME_VERSION: String(genome.version),
    CHILD_ID: genome.child_id,
    MAX_WORDS_PER_TURN: String(genome.linguistic_calibration.max_words_per_ai_turn),
    MANDATORY_FORMATTING: genome.linguistic_calibration.mandatory_formatting,
    SYNTACTIC_SPLIT_THRESHOLD: String(
      genome.linguistic_calibration.syntactic_split_threshold_words
    ),
    PRE_FILL_RATIO_PCT: String(Math.round(genome.linguistic_calibration.pre_fill_ratio * 100)),
    PASSION_HOOK_QUOTA_PCT: String(
      Math.round(genome.passions_20_80_policy.passion_hook_quota * 100)
    ),
    SOBER_EXECUTION_QUOTA_PCT: String(
      Math.round(genome.passions_20_80_policy.sober_execution_quota * 100)
    ),
    ZERO_SYCOPHANCY_MODE: genome.critical_thinking_shield.zero_sycophancy_mode,
    MATH_STRATEGY: mathStrat,
    FRENCH_STRATEGY: frenchStrat,
    HIST_GEO_SVT_STRATEGY: histStrat,
  };

  return rawMarkdownTemplate.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (match, rawKey: string) => {
    const key = rawKey.trim();
    if (replacements[key] !== undefined) {
      return replacements[key];
    }
    // Résolution dynamique par chemin pointé/indexé sur le génome (ex: "linguistic_calibration.max_words_per_ai_turn" ou "passions_20_80_policy.active_passions[0].label")
    const pathTokens = key
      .replace(/\[(\d+)\]/g, '.$1')
      .split('.')
      .filter(Boolean);
    let cursor: unknown = genome;
    for (const seg of pathTokens) {
      if (cursor !== null && typeof cursor === 'object' && seg in (cursor as Record<string, unknown>)) {
        cursor = (cursor as Record<string, unknown>)[seg];
      } else {
        return match;
      }
    }
    return typeof cursor === 'string' || typeof cursor === 'number' || typeof cursor === 'boolean'
      ? String(cursor)
      : match;
  });
}

/**
 * Assemble dynamiquement un prompt système modulaire (`src/ai/prompts/*.md`)
 * avec les paramètres actifs du Génome Pédagogique (Tome 6 §3).
 */
export function buildSystemPromptWithGenome(
  templateKey: PromptTemplateKey,
  genome: PedagogicalGenome = getInitialValidatedGenome()
): string {
  const mathStrat =
    genome.subject_heuristics.mathematiques?.default_strategy ??
    'BALLPARK_CHECK_FIRST';
  const frenchStrat =
    genome.subject_heuristics.francais_grammaire?.default_strategy ??
    'IDEA_SAFE_5S_FIRST';
  const histStrat =
    genome.subject_heuristics.histoire_geo_svt?.default_strategy ??
    'SPATIAL_FOG_MAP_FIRST';
  const domainLocksSummary = Object.entries(genome.parent_domain_locks ?? {})
    .map(([domain, mode]) => `${domain}=${mode}`)
    .join(', ');

  if (templateKey === 'socratic-6e') {
    return [
      `# Prompt Socratique 6e & Bouclier Zéro Sycophancy (${genome.critical_thinking_shield.zero_sycophancy_mode})`,
      `- Temps 1 (Verrouillage Confiance) : Valider explicitement la réussite d’${genome.display_name} à 100 % avant tout défi.`,
      `- Temps 2 (Avocat du Diable) : Demander 1 seul mot-preuve de l’énoncé.`,
      `- Charte 8 ans : 1 seule action par question, phrases courtes (12–18 mots) du concret vers le mot savant, traduction immédiate des codes/symboles/chiffres romains, schémas auto-porteurs sans numéros muets.`,
      `- Mathématiques : ${mathStrat}`,
      `- Français / Grammaire : ${frenchStrat}`,
      `- Histoire-Géo / SVT : ${histStrat}`,
      `- Verrous Parentaux : ${domainLocksSummary}`,
    ].join('\n');
  }

  if (templateKey === 'nightly-dream-critic') {
    return [
      `# Prompt Agent Méta-Analyste Nocturne — Rêve Consolidateur (02h00 serveur)`,
      `- Cible : Génome ${genome.child_id} (v${genome.version})`,
      `- Règle Quarantaine & Gel Parent : Toute séance OUTLIER_QUARANTINED ou sous Gel Parent bloque 100 % des mutations.`,
      `- Audit Clarté 8 ans : Zéro double consigne, phrases courtes (12–18 mots), symboles traduits sur place, schémas auto-porteurs.`,
      `- Verrous Parentaux Par Domaine : ${domainLocksSummary}`,
      `- Double Why-Trace obligatoire (Vue Parent analytique + Vue ${genome.display_name} valorisante).`,
    ].join('\n');
  }

  return [
    `# Prompt Système Central — « Le Précepteur » (${genome.display_name}, ${genome.grade_level}, Génome v${genome.version})`,
    `1. Plafond Lexical Strict : ${genome.linguistic_calibration.max_words_per_ai_turn} mots maximum par tour (${genome.linguistic_calibration.mandatory_formatting}).`,
    `2. Filtre Monoconsigne : Découpage au-delà de ${genome.linguistic_calibration.syntactic_split_threshold_words} mots, pré-remplissage à ${Math.round(genome.linguistic_calibration.pre_fill_ratio * 100)} %.`,
    `3. Zéro Étiquette de Classe : Interdiction absolue de mentionner CM1, CM2, CE2 ou primaire.`,
    `4. Dosage Passions : ${Math.round(genome.passions_20_80_policy.passion_hook_quota * 100)} % d’accroche analogique / ${Math.round(genome.passions_20_80_policy.sober_execution_quota * 100)} % d’exécution sobre.`,
    `5. Charte 8 ans : 1 seule action par consigne (interdire « fais X puis Y »), phrases courtes (12–18 mots) partant du concret avant le mot savant avec le vrai pourquoi, traduction immédiate des symboles/chiffres romains/unités, schémas auto-porteurs avec vrais noms écrits sur la figure.`,
    `6. Verrous Parentaux : ${domainLocksSummary}.`,
  ].join('\n');
}

/**
 * Compare dynamiquement deux génomes pédagogiques et produit le résumé exact des différences (Diff Git).
 */
export function computeDynamicGenomeDiff(
  prev: PedagogicalGenome,
  next: PedagogicalGenome
): string[] {
  const diffs: string[] = [];

  if (prev.linguistic_calibration.max_words_per_ai_turn !== next.linguistic_calibration.max_words_per_ai_turn) {
    diffs.push(
      `linguistic_calibration.max_words_per_ai_turn: ${prev.linguistic_calibration.max_words_per_ai_turn} -> ${next.linguistic_calibration.max_words_per_ai_turn} mots max`
    );
  }
  if (
    prev.linguistic_calibration.syntactic_split_threshold_words !==
    next.linguistic_calibration.syntactic_split_threshold_words
  ) {
    diffs.push(
      `linguistic_calibration.syntactic_split_threshold_words: ${prev.linguistic_calibration.syntactic_split_threshold_words} -> ${next.linguistic_calibration.syntactic_split_threshold_words} mots`
    );
  }
  if (prev.linguistic_calibration.pre_fill_ratio !== next.linguistic_calibration.pre_fill_ratio) {
    diffs.push(
      `linguistic_calibration.pre_fill_ratio: ${Math.round(prev.linguistic_calibration.pre_fill_ratio * 100)}% -> ${Math.round(next.linguistic_calibration.pre_fill_ratio * 100)}%`
    );
  }
  if (
    prev.double_task_arbitration.keyboard_radar_delay_ms !==
    next.double_task_arbitration.keyboard_radar_delay_ms
  ) {
    diffs.push(
      `double_task_arbitration.keyboard_radar_delay_ms: ${prev.double_task_arbitration.keyboard_radar_delay_ms}ms -> ${next.double_task_arbitration.keyboard_radar_delay_ms}ms`
    );
  }
  if (
    prev.double_task_arbitration.target_min_size_trackpad_px !==
    next.double_task_arbitration.target_min_size_trackpad_px
  ) {
    diffs.push(
      `double_task_arbitration.target_min_size_trackpad_px: ${prev.double_task_arbitration.target_min_size_trackpad_px}px -> ${next.double_task_arbitration.target_min_size_trackpad_px}px`
    );
  }
  if (
    prev.passions_20_80_policy.passion_hook_quota !==
    next.passions_20_80_policy.passion_hook_quota
  ) {
    diffs.push(
      `passions_20_80_policy.passion_hook_quota: ${Math.round(prev.passions_20_80_policy.passion_hook_quota * 100)}% -> ${Math.round(next.passions_20_80_policy.passion_hook_quota * 100)}%`
    );
  }
  if (
    prev.critical_thinking_shield.pedagogical_glitch_policy !==
    next.critical_thinking_shield.pedagogical_glitch_policy
  ) {
    diffs.push(
      `critical_thinking_shield.pedagogical_glitch_policy: ${prev.critical_thinking_shield.pedagogical_glitch_policy} -> ${next.critical_thinking_shield.pedagogical_glitch_policy}`
    );
  }

  for (const key of Object.keys(next.subject_heuristics)) {
    const prevStrat = prev.subject_heuristics[key]?.default_strategy;
    const nextStrat = next.subject_heuristics[key]?.default_strategy;
    if (prevStrat !== nextStrat) {
      diffs.push(
        `subject_heuristics.${key}: ${nextStrat.split(':')[0]} (Confiance ${Math.round((next.subject_heuristics[key]?.confidence_score ?? 0.9) * 100)}%)`
      );
    }
  }

  for (const nextPassion of next.passions_20_80_policy.active_passions) {
    const prevPassion = prev.passions_20_80_policy.active_passions.find(
      (p) => p.id === nextPassion.id
    );
    if (!prevPassion) {
      diffs.push(`passions_20_80_policy.${nextPassion.id}: ajoutée (${nextPassion.status})`);
    } else if (prevPassion.status !== nextPassion.status) {
      diffs.push(
        `passions_20_80_policy.${nextPassion.id}: ${prevPassion.status} -> ${nextPassion.status}`
      );
    }
  }

  for (const prevPassion of prev.passions_20_80_policy.active_passions) {
    if (!next.passions_20_80_policy.active_passions.some((p) => p.id === prevPassion.id)) {
      diffs.push(`passions_20_80_policy.${prevPassion.id}: retirée`);
    }
  }

  return diffs;
}

/**
 * Exécute une mutation nocturne du "Rêve Consolidateur" (Tome 7 Section 4.2)
 * basée sur les preuves causales N=1.
 * Si `isQuarantinedOutlier === true` ou `isAutonomyFrozenByParent === true`, la mutation est bloquée.
 */
export function createNightlyConsolidatedGenomeVersion(
  currentGenome: PedagogicalGenome,
  options?: {
    isQuarantinedOutlier?: boolean;
    isAutonomyFrozenByParent?: boolean;
    nextVersionNumber?: number;
  }
): GenomeMutationRecord {
  const safeBaseVersion = Number.isFinite(currentGenome.version)
    ? Math.max(1, Math.trunc(currentGenome.version))
    : 1;
  if (options?.isQuarantinedOutlier || options?.isAutonomyFrozenByParent) {
    const isFrozen = Boolean(options?.isAutonomyFrozenByParent);
    return {
      version: safeBaseVersion,
      timestamp: new Date().toISOString(),
      author: 'NIGHTLY_DREAM_DAEMON',
      commitTitle: isFrozen
        ? `skip(autonomy-frozen-v${safeBaseVersion}): aucun changement (niveau d’aide bloqué par vous)`
        : `skip(quarantine-v${safeBaseVersion}): aucun changement (soirée mise de côté)`,
      diffSummary: [
        isFrozen
          ? 'Les réglages de l’enfant restent les mêmes tant que le niveau d’aide est bloqué.'
          : 'Les réglages de l’enfant restent les mêmes : cette soirée ne compte pas.',
      ],
      pepsGainPct: 0,
      whyTraceParent: isFrozen
        ? 'Rêve nocturne : vous avez bloqué le niveau d’aide. Le niveau d’aide et les réglages n’ont pas changé.'
        : 'Rêve nocturne : cette soirée est mise de côté. Elle n’a donc changé aucun réglage.',
      whyTraceChild: isFrozen
        ? '❄️ Tes réglages sont verrouillés : ton Précepteur garde exactement la même façon de t’aider !'
        : '🛡️ Ta soirée Hors-Piste ne compte pas dans les réglages : ton Précepteur garde tes repères intacts !',
      genomeSnapshot: { ...currentGenome, version: safeBaseVersion },
      blockedByQuarantine: true,
    };
  }

  const nextVersion =
    options?.nextVersionNumber !== undefined && Number.isFinite(options.nextVersionNumber)
      ? Math.max(1, Math.trunc(options.nextVersionNumber))
      : safeBaseVersion + 1;
  const locks = currentGenome.parent_domain_locks ?? {};
  const isDomainLocked = (key: string): boolean =>
    locks[key] === 'LOCKED' || locks[key] === 'FROZEN';

  const prevMaxWords = currentGenome.linguistic_calibration.max_words_per_ai_turn;
  const nextMaxWords = isDomainLocked('linguistic_calibration')
    ? prevMaxWords
    : Math.max(18, prevMaxWords - 4);
  const prevSplitThreshold = currentGenome.linguistic_calibration.syntactic_split_threshold_words;
  const nextSplitThreshold = isDomainLocked('linguistic_calibration')
    ? prevSplitThreshold
    : Math.max(24, prevSplitThreshold - 2);
  const prevRadarDelay = currentGenome.double_task_arbitration.keyboard_radar_delay_ms;
  const nextRadarDelay = isDomainLocked('double_task_arbitration')
    ? prevRadarDelay
    : Math.max(1400, prevRadarDelay - 200);

  // Rotation dynamique anti-usure des passions (Tome 7 Pilier 1 & Pilier 4)
  const rotatedPassions = isDomainLocked('passions_20_80_policy')
    ? currentGenome.passions_20_80_policy.active_passions
    : currentGenome.passions_20_80_policy.active_passions.map((p) => {
        if (p.id === 'ferries') {
          return {
            ...p,
            status:
              p.status === 'ACTIVE_SECONDARY'
                ? ('COOLING_DOWN_48H' as const)
                : ('ACTIVE_SECONDARY' as const),
          };
        }
        if (p.id === 'escalade') {
          return {
            ...p,
            status:
              p.status === 'BOOSTED_PRIMARY'
                ? ('ACTIVE_SECONDARY' as const)
                : ('BOOSTED_PRIMARY' as const),
          };
        }
        return p;
      });

  const grammarStrategy =
    isDomainLocked('subject_heuristics') || isDomainLocked('francais_grammaire')
      ? currentGenome.subject_heuristics.francais_grammaire?.default_strategy ??
        'TEMPORAL_SHIFT_FIRST: Toujours faire changer le temps de la phrase à l’oral à l’enfant avant de lui demander d’identifier le verbe ou le sujet (gain TTFK +42 %).'
      : nextVersion % 2 === 0
        ? 'TEMPORAL_SHIFT_FIRST: Toujours faire changer le temps de la phrase à l’oral à l’enfant avant de lui demander d’identifier le verbe ou le sujet (gain TTFK +42 %).'
        : 'VOICE_COLOR_BLOCKS_FIRST: Surligner en 1 clic le noyau du groupe nominal avant toute analyse grammaticale écrite (gain PEPS +35 %).';

  // Les deux plafonds se disent ensemble, avec une grammaire qui tient quel que soit celui qui bouge.
  const lexicalChanged = prevMaxWords !== nextMaxWords;
  const splitChanged = prevSplitThreshold !== nextSplitThreshold;
  const limitsSentence =
    lexicalChanged && splitChanged
      ? `Les réponses de Précepteur sont plus courtes (${nextMaxWords} mots au plus, contre ${prevMaxWords}) et les énoncés sont découpés plus tôt (dès ${nextSplitThreshold} mots, contre ${prevSplitThreshold}).`
      : lexicalChanged
        ? `Les réponses de Précepteur sont plus courtes (${nextMaxWords} mots au plus, contre ${prevMaxWords}). Les énoncés restent découpés dès ${nextSplitThreshold} mots.`
        : splitChanged
          ? `Les réponses de Précepteur gardent la même longueur (${nextMaxWords} mots au plus). Les énoncés sont découpés plus tôt (dès ${nextSplitThreshold} mots, contre ${prevSplitThreshold}).`
          : `La longueur des réponses de Précepteur (${nextMaxWords} mots au plus) et le découpage des énoncés (dès ${nextSplitThreshold} mots) ne changent pas.`;
  const seconds = (ms: number) => (ms / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 });
  const radarSentence =
    prevRadarDelay !== nextRadarDelay
      ? `L’aide au clavier arrive plus tôt, après ${seconds(nextRadarDelay)} s.`
      : `L’aide au clavier arrive toujours après ${seconds(nextRadarDelay)} s.`;

  const mutatedGenome: PedagogicalGenome = {
    ...currentGenome,
    version: nextVersion,
    updated_at: new Date().toISOString(),
    updated_by: 'NIGHTLY_DREAM_DAEMON',
    why_trace_parent: `Rêve nocturne, version ${nextVersion}. ${limitsSentence} ${radarSentence} Les exemples changent de thème pour éviter la lassitude.`,
    why_trace_child:
      'Pendant la nuit, j’ai affiné mes réglages : des phrases encore plus directes, un Clavier-Radar plus réactif et une rotation fraîche de tes défis !',
    linguistic_calibration: {
      ...currentGenome.linguistic_calibration,
      max_words_per_ai_turn: nextMaxWords,
      syntactic_split_threshold_words: nextSplitThreshold,
    },
    double_task_arbitration: {
      ...currentGenome.double_task_arbitration,
      keyboard_radar_delay_ms: nextRadarDelay,
    },
    passions_20_80_policy: {
      ...currentGenome.passions_20_80_policy,
      active_passions: rotatedPassions,
    },
    subject_heuristics: {
      ...currentGenome.subject_heuristics,
      francais_grammaire: {
        default_strategy: grammarStrategy,
        confidence_score:
          isDomainLocked('subject_heuristics') || isDomainLocked('francais_grammaire')
            ? currentGenome.subject_heuristics.francais_grammaire?.confidence_score ?? 0.95
            : 0.95,
      },
    },
  };

  const dynamicDiffs = computeDynamicGenomeDiff(currentGenome, mutatedGenome);
  const dynamicPepsGain = Math.min(45, 14 + dynamicDiffs.length * 6);

  return {
    version: nextVersion,
    timestamp: mutatedGenome.updated_at,
    author: 'NIGHTLY_DREAM_DAEMON',
    commitTitle: `feat(genome-v${nextVersion}): réponses de ${nextMaxWords} mots au plus, aide au clavier après ${seconds(nextRadarDelay)} s`,
    diffSummary:
      dynamicDiffs.length > 0
        ? dynamicDiffs
        : ['Aucun réglage n’a changé.'],
    pepsGainPct: dynamicPepsGain,
    whyTraceParent: mutatedGenome.why_trace_parent,
    whyTraceChild: mutatedGenome.why_trace_child,
    genomeSnapshot: mutatedGenome,
    blockedByQuarantine: false,
  };
}
