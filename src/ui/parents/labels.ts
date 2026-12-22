/**
 * Libellés en langage clair pour les codes techniques des moteurs.
 * Un parent lit « Doigts fatigués », jamais `CAS_A_FATIGUE_MOTRICE_POST_ESCALADE`.
 */

import type { SubjectBridgeColor } from '@/ai/schemas/monoconsigne.schema';
import type { ToolingGapRfcProposal, ToolingRfcTestsStatus } from '@/ai/schemas/why-trace.schema';
import type { WorkspaceLayoutDirective } from '@/ai/schemas/sdui.schema';
import type { ContextualClinicalDiagnosisType } from '@/engines/data-intelligence/contextual-zscore';
import type { HorizonAnnouncementSource } from '@/engines/daily-life/horizon-radar';
import type { KnowledgeEdgeRelationType } from '@/engines/data-intelligence/knowledge-graph';
import type { EveningRegulationAction } from '@/engines/telemetry-n1/fatigue-regulator';
import type { AnchorChannelPreference, NeuroUniversalArchetype } from '@/engines/telemetry-n1/universal-vector-6d';
import type { PromptPepsEvaluation, WhyTraceGlassBox } from '@/ai/schemas/why-trace.schema';
import type { GenomeMutationRecord } from '@/ai/genome-loader';
import type { IntraStepScaffoldingCran } from '@/engines/scaffolding-6e/fading-4-stages';
import { examSubjectFromBridge, SUBJECT_ORDER, type ExamSubject } from '@/ui/lecons/subjects';

/** Libellés des matières d’un contrôle ou d’une copie, dans l’ordre commun aux parcours enfant et parent. */
export const EXAM_SUBJECTS: readonly ExamSubject[] = SUBJECT_ORDER.map(examSubjectFromBridge);
export type { ExamSubject };

export const SOURCE_LABELS: Record<
  | 'PARENT_PRE_ONBOARDING_D13'
  | 'WINDOWS_CLIPBOARD_CAPTURE'
  | 'PRONOTE_PASTE'
  | 'PARENT_OBSERVATORY'
  | 'PARENT_AGENT_ORIGINAL'
  | 'PARENT_AGENT_PHOTO'
  | 'PARENT_CLAUDE_REVIEWED',
  string
> = {
  PARENT_PRE_ONBOARDING_D13: 'Saisi par un parent',
  PRONOTE_PASTE: 'Copié depuis Pronote',
  PARENT_OBSERVATORY: 'Expérience de l’Observatoire',
  PARENT_AGENT_ORIGINAL: 'Préparé avec une IA',
  PARENT_AGENT_PHOTO: 'Préparé avec une IA',
  WINDOWS_CLIPBOARD_CAPTURE: 'Collé depuis le presse-papiers',
  PARENT_CLAUDE_REVIEWED: 'Préparé avec Claude, relu par un parent',
};

/** Qui a annoncé un contrôle. Les contrôles d'avant le radar daté n'ont pas d'origine connue. */
export const EXAM_SOURCE_LABELS: Record<HorizonAnnouncementSource, string | null> = {
  PARENT_ENTRY: 'ajouté par un parent',
  CHILD_ENTRY: 'noté par l’enfant',
  PARENT_PRONOTE_SYNC: null,
};

/**
 * La façon de travailler d'une escale du radar, dite au parent. Le moteur la nomme « Visuel Zéro Écrit »,
 * « Oral en Mouvement », « Tactique 2 Fluos » (noms de code de l'enfant) : un parent veut savoir ce que l'enfant fait.
 */
export const ESCALE_MODALITY_LABELS: Record<string, string> = {
  'Visuel Zéro Écrit': 'Carte à retenir, sans écrire',
  'Oral en Mouvement': 'À l’oral, debout',
  'Tactique 2 Fluos': 'Surligner à deux couleurs',
  'Simulateur JIT': 'Manipuler à l’écran, sans écrire',
  'Ordre de Grandeur 5s': 'Estimer à l’oral, en 5 secondes',
  'Ancrage Cahier Papier': 'Poser un calcul sur le cahier',
};

/* ---------- Signaux de ce soir ---------- */

export const DIAGNOSIS_HEADLINES: Record<ContextualClinicalDiagnosisType, { title: string; calm: boolean }> = {
  CAS_A_FATIGUE_MOTRICE_POST_ESCALADE: {
    title: 'Doigts fatigués : l’écran propose la voix et des étiquettes à toucher',
    calm: false,
  },
  CAS_B_DETTE_EXECUTIVE_SCOLAIRE_BIVOUAC: {
    title: 'Grosse journée : le rythme de la soirée est allégé',
    calm: false,
  },
  CAS_C_SURCHARGE_VISUO_SPATIALE_FICHE_PROF: {
    title: 'Énoncé difficile à suivre : l’écran met en avant une consigne à la fois',
    calm: false,
  },
  CAS_D_OBSTACLE_CONCEPTUEL_CIBLE: {
    title: 'Une notion résiste : le premier indice est donné dès le départ',
    calm: false,
  },
  ETAT_FLUIDE_NOMINAL: { title: 'Rien à signaler : l’écran reste comme d’habitude', calm: true },
};

export const FATIGUE_HEADLINES: Record<EveningRegulationAction, string> = {
  // « La séance se déroule bien » s'affichait aussi quand aucune séance n'était en cours : on dit seulement qu'aucune pause n'est proposée.
  CONTINUE_SPRINT_NOMINAL: 'Pas de pause à proposer pour l’instant',
  // Des propositions de règle, pas un état de l'enfant constaté (Tome 12) : ni « concentration » ni « fatigue » dans le titre.
  FLOW_SANCTUARY_EXTENDED: 'Le travail continue : aucune pause imposée',
  TRIGGER_60S_MOVEMENT_BREAK: 'Une pause mouvement d’une minute est proposée',
  TRIGGER_EVENING_CIRCUIT_BREAKER_FAST_LANDING: 'Fin de séance en douceur proposée',
};

/* ---------- Directive d'écran (SDUI) ---------- */

/** Ce que l'écran de l'enfant ne lit pas encore : la directive le calcule et le journal le note, mais rien ne change pour l'enfant. */
export const NOT_APPLIED_YET = ' (pas encore disponible à l’écran)';

export const MOTOR_MODE_LABELS: Record<WorkspaceLayoutDirective['motorInputMode'], string> = {
  HYBRID_KEYBOARD_NOMINAL: 'Clavier et souris, comme d’habitude',
  TELEGRAPH_KEYWORDS_ASSISTED: 'Répondre en quelques mots',
  VOICE_AND_MAGNETIC_BRICKS: 'À la voix ou avec des étiquettes à toucher',
  CAPTAIN_100_PCT_CLICK_VOICE: 'À la voix ou en touchant l’écran, sans clavier',
};

/** Le mode de saisie, dit tel que l'écran l'applique : « Mots-clés seulement… » n'est lu par aucun écran (`mission/directives.ts`). */
export function motorModeText(mode: WorkspaceLayoutDirective['motorInputMode']): string {
  return MOTOR_MODE_LABELS[mode] + (mode === 'TELEGRAPH_KEYWORDS_ASSISTED' ? NOT_APPLIED_YET : '');
}

export const FOCUS_MODE_LABELS: Record<WorkspaceLayoutDirective['visualFocusMode'], string> = {
  STANDARD_CALM_BUBBLE: 'Affichage habituel',
  COGNITIVE_LOUPE_SPOTLIGHT: 'Une phrase à la fois : le reste du texte est estompé',
  BICOLOR_ACTION_HIGHLIGHT: 'Verbes d’action et données surlignés',
};

export const DENSITY_LABELS: Record<WorkspaceLayoutDirective['densityLayoutMode'], string> = {
  FULL_COCKPIT_BALANCED: 'Écran complet',
  COMPACT_GUIDED_CORDÉE: 'Écran allégé, étape par étape',
  MONO_FOCUS_ZEN: 'Une seule chose à l’écran',
};

export const SCENARIOS = [
  {
    id: 'CAS_A_ESCALADE',
    title: 'Retour d’une activité sportive',
    detail: 'Jeudi, 18 h 50 : les doigts sont fatigués.',
  },
  {
    id: 'CAS_B_DETTE_6E',
    title: 'Grosse journée de cours',
    detail: 'Mardi, 18 h 15 : six heures de cours et un contrôle.',
  },
  {
    id: 'CAS_C_FICHE_DENSE',
    title: 'Énoncé difficile à suivre',
    detail: 'Quatre consignes dans un même texte : on ne sait pas par où commencer.',
  },
  {
    id: 'CAS_D_CRUX_MATHS',
    title: 'Vraie difficulté de notion',
    detail: 'Dimanche, 11 h : en forme, mais les fractions ne passent pas.',
  },
] as const;
export type ScenarioId = (typeof SCENARIOS)[number]['id'];

/* ---------- Vecteur 6D ---------- */

export const ANCHOR_CHANNEL_LABELS: Record<AnchorChannelPreference, string> = {
  SPATIAL_SCHEMA: 'des schémas et des cartes',
  WORKED_EXAMPLE: 'un exemple déjà fait',
  PASSION_METAPHOR: 'des exemples tirés de ses passions',
  DIRECT_TEXT: 'un texte court, sans image',
};

export const DIMENSIONS_6D = [
  { key: 'd1InitiationFriction', label: 'Début de réponse', hint: 'Prévu pour décider quand proposer un début de réponse.' },
  { key: 'd2InstructionSpan', label: 'Longueur des consignes', hint: 'Prévu pour décider comment couper les consignes. Ce n’est pas une mesure de sa mémoire.' },
  { key: 'd3GraphomotorCost', label: 'Façon de répondre', hint: 'Prévu pour proposer la voix ou les étiquettes. Ce n’est pas une mesure de sa fatigue.' },
  { key: 'd4VisualMetaphorAnchorScore', label: 'Schémas et images', hint: 'Prévu pour choisir entre un schéma et un texte. Ce n’est pas une mesure de ce qu’il comprend.' },
  { key: 'd5TimePressureSensitivity', label: 'Temps affiché discrètement', hint: 'Prévu pour montrer plus ou moins le temps. Ce n’est pas une mesure de son stress.' },
] as const;

/* ---------- Besoins de confort (jamais un diagnostic) ---------- */

/**
 * `changesScreen` indique si un écran enfant applique cette aide. Décrire l'effet et l'écran concernés.
 */
export const COMFORT_NEEDS: Array<{
  id: NeuroUniversalArchetype;
  title: string;
  description: string;
  changesScreen: boolean;
}> = [
  {
    id: 'DEMARRAGE_ETAPES_COURTES',
    title: 'Démarrage facilité et étapes courtes',
    description: 'Déjà en place pour tous les enfants : une consigne à la fois, en étapes courtes.',
    changesScreen: false,
  },
  {
    id: 'LECTURE_ACCOMPAGNEE',
    title: 'Lecture accompagnée',
    description: 'Les lignes sont plus espacées dans les consignes et dans l’énoncé des devoirs. Les informations importantes sont mises en valeur.',
    changesScreen: true,
  },
  {
    id: 'SAISIE_ALLEGEE',
    title: 'Moins de choses à taper',
    description: 'Dans les devoirs, les boutons sont plus grands. Les touches 1, 2, 3 du clavier choisissent une étiquette.',
    changesScreen: true,
  },
  {
    id: 'REPERES_NOMBRES',
    title: 'Repères visuels pour les nombres',
    description: 'Dans « L’énoncé complet » d’un devoir, des barres dessinées comparent les mesures entre elles : deux longueurs ou deux masses, par exemple. Elles sont visibles dès l’introduction, puis pendant les étapes.',
    changesScreen: true,
  },
  {
    id: 'DEROULE_PREVISIBLE',
    title: 'Un plan clair et des mots simples',
    description: 'Dans les devoirs, un plan montre les étapes dès le départ et rappelle où en est votre enfant. Les boutons disent directement ce qu’ils font. Les exemples tirés de ses passions ne viennent que s’il les demande. Les écrans changent sans animation.',
    changesScreen: true,
  },
  {
    id: 'DEFIS_ACCELERES',
    title: 'Enquête supplémentaire dans le Détective',
    description: 'Ajoute une enquête facultative dans Loisirs, « Détective » : comparer des sources et vérifier une information, à son rythme.',
    changesScreen: true,
  },
];

/* ---------- Graphe de mémoire ---------- */

export const EDGE_LABELS: Record<KnowledgeEdgeRelationType, string> = {
  REQUIRES_EXEC_FUNC: 'Demande de s’organiser',
  UNLOCKED_BY_METAPHOR: 'Débloqué par une image',
  SUPPORTED_BY_MODALITY: 'Aidé par un outil',
  PRODUCED_BREAKTHROUGH_ON: 'A produit un déclic sur',
  LIVED_UNDER_CONTEXT: 'Vécu dans un contexte précis',
  TRANSFERS_TO_PAPER: 'Se retrouve sur le papier',
};

/* ---------- Laboratoire ---------- */

export const PEPS_VERDICTS: Record<PromptPepsEvaluation['verdict'], { label: string; tone: 'kelp' | 'plain' | 'wax' }> = {
  HIGH_LEVERAGE_KEEP: { label: 'Efficace, à garder', tone: 'kelp' },
  NEUTRAL_ACCEPTABLE: { label: 'Neutre', tone: 'plain' },
  COUNTER_PRODUCTIVE_DEPRECATE: { label: 'À écarter', tone: 'wax' },
};

export const TRACE_CATEGORIES: Record<WhyTraceGlassBox['decisionCategory'], string> = {
  INTRA_SESSION_MODALITY_SHIFT: 'Autre façon de répondre proposée',
  FADING_TIER_ADJUSTMENT: 'Niveau d’aide modifié',
  METAPHOR_ROTATION_DVI: 'Nouveaux thèmes d’exemples',
  NIGHTLY_GENOME_MUTATION: 'Réglages modifiés pendant la nuit',
  TOOLING_GAP_RFC_PROPOSAL: 'Proposition de nouvel outil',
  STATISTICAL_QUARANTINE_SHIELD: 'Soirée mise de côté',
};

export const RFC_STATUS: Record<ToolingGapRfcProposal['status'], { label: string; tone: 'kelp' | 'wax' | 'plain' }> = {
  APPROVED_ACTIVE: { label: 'Approuvé et actif', tone: 'kelp' },
  PENDING_PARENT_APPROVAL: { label: 'En attente de votre avis', tone: 'wax' },
  REJECTED: { label: 'Écarté', tone: 'plain' },
};

/** L'état des tests d'un outil proposé, dit au parent : à la création, aucun test n'est écrit. */
export const RFC_TESTS: Record<ToolingRfcTestsStatus, string> = {
  NOT_WRITTEN: 'pas encore écrits',
  PASSING: 'réussis',
  FAILING: 'en échec',
};

export const RFC_ORIGINS: Record<ToolingGapRfcProposal['sourceOrigin'], string> = {
  NIGHTLY_GAP_DETECTOR: 'Repéré automatiquement',
  CHILD_CO_DESIGN_STUDIO: 'Imaginé par l’enfant au Studio',
  PARENT_SUBMISSION: 'Proposé par vous',
};

export const GENOME_AUTHORS: Record<GenomeMutationRecord['author'], string> = {
  INITIAL_SEED: 'Réglages de départ',
  NIGHTLY_DREAM_DAEMON: 'Simulation de la relecture de la nuit',
  PARENT_MANUAL: 'Version remise par vous',
};

/**
 * Les quatre crans d'aide d'une étape, du MOINS au PLUS d'aide, dans le sens du moteur (cahier des charges, journal parent §2.1,
 * Tome 3 §2.1) : E1 « autonomie guidée » (la consigne seule), E4 « sauvetage » (deux propositions ou un exemple résolu). Le
 * désétayage descend donc de E4 vers E1, et un vrai blocage fait remonter ; les anciens libellés disaient l'inverse (E1 « aide
 * maximale », E4 « presque autonome »). Les libellés disent la quantité d'aide plutôt que sa forme : sur l'étape (Tome 12 P0-F01),
 * le cran règle le début de réponse et le premier indice (`CRAN_EFFECT_NOTE`), pas un duel ni un exemple résolu. Un cran enregistré
 * sans sens connu (`readCranSemantics` : « legacy-ambiguous ») garde sa valeur, sans être relu dans ce sens.
 */
export const CRAN_LABELS: Record<IntraStepScaffoldingCran, string> = {
  E1: 'presque autonome',
  E2: 'aide légère',
  E3: 'aide forte',
  E4: 'aide maximale',
};

/** Le libellé d'un cran enregistré ; un cran inconnu (autre version) est lu comme le moteur le lit : le plus d'aide (E4). */
export function cranText(cran: string): string {
  return Object.prototype.hasOwnProperty.call(CRAN_LABELS, cran) ? CRAN_LABELS[cran as IntraStepScaffoldingCran] : CRAN_LABELS.E4;
}

/**
 * Ce que ce cran change vraiment pour l'enfant (Tome 12 P0-F01, `pedagogicalCran` des directives de l'étape) : le début de réponse
 * et le premier indice, rien d'autre. Seul le parent le choisit (Laboratoire, « Niveau d'aide ») ; un Défi Flash ne le change pas.
 * Les aides d'accès ne dépendent pas de lui. L'ancienne note (« aucun écran de l'enfant n'en dépend encore ») était vraie tant
 * qu'aucun écran ne lisait le cran ; elle ne l'est plus.
 */
export const CRAN_EFFECT_NOTE =
  `Ce réglage décide du début de réponse et du premier indice. Quand l’enfant demande de l’aide, « ${CRAN_LABELS.E1} » ` +
  `pose d’abord une question pour l’aider à réfléchir. Avec « ${CRAN_LABELS.E2} », le premier indice vient tout de suite. ` +
  `Avec « ${CRAN_LABELS.E3} », le début de réponse vient aussi. Avec « ${CRAN_LABELS.E4} », il est écrit dès le départ. ` +
  'La lecture à voix haute, la dictée et les étiquettes restent toujours possibles.';

/* ---------- Voix ---------- */

export const PROSODY_STATES: Record<
  | 'DOPAMINERGIC_BREAKTHROUGH'
  | 'ACTIVE_MEMORY_SEARCH_DO_NOT_INTERRUPT'
  | 'FRAGILE_MASTERY_ECHO_J3'
  | 'ATONIC_EXECUTIVE_EXHAUSTION'
  | 'CONFIDENT_CAUSAL_REASONING',
  string
> = {
  DOPAMINERGIC_BREAKTHROUGH: 'Déclic joyeux',
  ACTIVE_MEMORY_SEARCH_DO_NOT_INTERRUPT: 'Recherche en mémoire : mieux vaut ne pas interrompre',
  FRAGILE_MASTERY_ECHO_J3: 'Réponse juste mais encore fragile',
  ATONIC_EXECUTIVE_EXHAUSTION: 'Voix très fatiguée',
  CONFIDENT_CAUSAL_REASONING: 'Raisonnement assuré',
};

/** Quand chaque niveau d'aide s'applique, dit à un parent (le catalogue du moteur parle de « semaines » et de « régime de croisière »). */
export const TIER_WHEN: Record<1 | 2 | 3 | 4, string> = {
  1: 'Les soirs difficiles ou de fatigue, et pour débuter.',
  2: 'Quand l’énergie est normale et que l’enfant a besoin d’être guidé.',
  3: 'Quand l’enfant est à l’aise avec les consignes.',
  4: 'Dans les deux jours qui précèdent un contrôle, et le jour même, si l’énergie est bonne.',
};

/**
 * Ce que chaque niveau fait vraiment sur l'écran de l'enfant. Seul le niveau 1 le change aujourd'hui (les ciseaux de « L'énoncé complet ») :
 * le découpeur ne reçoit pas le niveau, et aucun écran ne demande à l'enfant de repérer les verbes ou les données. Les niveaux 2 à 4 sont
 * prévus ; les dire comme « l'enfant repère seul… » décrivait un exercice que l'enfant ne fait pas.
 */
const TIER_NOT_ON_SCREEN = 'Pas encore à l’écran : pour l’instant, Précepteur découpe l’énoncé tout seul, sans montrer les ciseaux.';

export const TIER_NOTES: Record<1 | 2 | 3 | 4, string> = {
  1: 'Précepteur découpe tout et montre où il coupe : dans « L’énoncé complet », des ciseaux marquent les coupes.',
  2: `Prévu : l’enfant repère avec Précepteur les verbes de chaque consigne. ${TIER_NOT_ON_SCREEN}`,
  3: `Prévu : l’enfant repère seul les verbes et les données utiles. ${TIER_NOT_ON_SCREEN}`,
  4: `Prévu : l’enfant s’entraîne sur papier, comme en contrôle. ${TIER_NOT_ON_SCREEN}`,
};
