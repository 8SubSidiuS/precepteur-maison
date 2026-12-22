/**
 * Jalon 6 — Le « Graphe de Connaissance Cognitif & Épisodique » (`pgvector`)
 * & Moteur de Rappel Autobiographique des Victoires de l’enfant
 * (Tome 7 §3.1 — Les 6 Types de Nœuds & Arêtes Pondérées)
 *
 * Les 6 types de nœuds :
 * 1. `ConceptNode` (micro-compétence, maîtrise écran P4, maîtrise papier vérifiée, demi-vie Ebbinghaus)
 * 2. `CognitiveMechanismNode` (mémoire de travail verbale, calepin visuo-spatial, inhibition, etc.)
 * 3. `MetaphorAnchorNode` (escalade_cotation_6a, ferry_consommation_carburant, DVI, fraîcheur)
 * 4. `ModalityAndToolNode` (briques_manipulables_cliquables, brouillon_vocal_whisper, etc.)
 * 5. `ContextualStateNode` (archétypes de contextes C(t))
 * 6. `EpisodicMemoryNode` (victoires passées de l’enfant indexées vectoriellement pour servir de tremplin analogique)
 */

import { frenchDayMonth } from '../daily-life/day-clock';

export type KnowledgeNodeType =
  | 'CONCEPT'
  | 'COGNITIVE_MECHANISM'
  | 'METAPHOR_ANCHOR'
  | 'MODALITY_TOOL'
  | 'CONTEXT_STATE'
  | 'EPISODIC_MEMORY';

export type KnowledgeEdgeRelationType =
  | 'REQUIRES_EXEC_FUNC'
  | 'UNLOCKED_BY_METAPHOR'
  | 'SUPPORTED_BY_MODALITY'
  | 'PRODUCED_BREAKTHROUGH_ON'
  | 'LIVED_UNDER_CONTEXT'
  | 'TRANSFERS_TO_PAPER';

export interface KnowledgeGraphNode {
  nodeId: string;
  nodeType: KnowledgeNodeType;
  canonicalKey: string;
  labelFr: string;
  properties: {
    subject?: string;
    masteryScreenP4Pct?: number;
    masteryPaperVerifiedPct?: number;
    ebbinghausHalfLifeDays?: number;
    dviGainPct?: number;
    retentionJ30Pct?: number;
    fatigueCounter?: number;
    // Attributs spécifiques à EpisodicMemoryNode (Tome 7 §3.1.6)
    episodeDateIso?: string;
    linkedConceptKey?: string;
    linkedMetaphorKey?: string;
    childBreakthroughQuoteFr?: string;
    /** Qui a noté ce souvenir quand ce n'est pas l'enfant : `parent` (Espace Parents). Absent = les mots de l'enfant, gagnés par lui. */
    addedBy?: 'parent';
    breakthroughJoyScore?: number;
    analogicalDomainTags?: string[];
  };
  /** Vecteur sémantique compact (projection 8D déterministe du vecteur pgvector 1536D) */
  semanticVector8d: [number, number, number, number, number, number, number, number];
}

export interface KnowledgeGraphEdge {
  edgeId: string;
  sourceNodeId: string;
  targetNodeId: string;
  relationType: KnowledgeEdgeRelationType;
  causalWeight: number; // [0.0 - 1.0]
  confidenceInterval: number;
  sampleSize: number;
  descriptionFr: string;
}

export interface EpisodicAnalogicalBridgeResult {
  targetConceptKey: string;
  targetConceptLabelFr: string;
  matchedEpisodeNode: KnowledgeGraphNode;
  cosineSimilarity: number;
  warmAnalogicalPromptForChildFr: string;
}

export const NEUTRAL_6E_CONCEPT_NODES: KnowledgeGraphNode[] = [
  {
    nodeId: 'node-concept-proportionnalite',
    nodeType: 'CONCEPT',
    canonicalKey: 'proportionnalite',
    labelFr: 'Proportionnalité : multiplier par le même nombre',
    properties: { subject: 'Mathématiques' },
    semanticVector8d: [0.92, 0.85, 0.74, 0.15, 0.65, 0.22, 0.88, 0.41],
  },
  {
    nodeId: 'node-concept-echelles-carte-geo',
    nodeType: 'CONCEPT',
    canonicalKey: 'echelles_carte_geographie_6e',
    labelFr: 'Lire l’échelle d’une carte',
    properties: { subject: 'Histoire-Géographie' },
    semanticVector8d: [0.89, 0.82, 0.78, 0.18, 0.69, 0.25, 0.84, 0.39],
  },
  {
    nodeId: 'node-concept-probleme-verbal-fraction',
    nodeType: 'CONCEPT',
    canonicalKey: 'probleme_verbal_fraction_multi_etapes',
    labelFr: 'Problèmes de fractions en plusieurs étapes',
    properties: { subject: 'Mathématiques' },
    semanticVector8d: [0.78, 0.64, 0.42, 0.82, 0.55, 0.71, 0.49, 0.62],
  },
  {
    nodeId: 'node-concept-perimetre-conversions',
    nodeType: 'CONCEPT',
    canonicalKey: 'perimetre_polygones_conversions_6e',
    labelFr: 'Périmètre d’une figure et conversions (m, dm, cm)',
    properties: { subject: 'Mathématiques' },
    semanticVector8d: [0.65, 0.72, 0.81, 0.44, 0.88, 0.35, 0.61, 0.53],
  },
  {
    nodeId: 'node-concept-relatifs-repere',
    nodeType: 'CONCEPT',
    canonicalKey: 'nombres_relatifs_repere_6e',
    labelFr: 'Comparer des nombres relatifs sur une droite graduée',
    properties: { subject: 'Mathématiques' },
    semanticVector8d: [0.71, 0.68, 0.79, 0.32, 0.84, 0.29, 0.73, 0.48],
  },
  {
    nodeId: 'node-concept-odyssee-implicite',
    nodeType: 'CONCEPT',
    canonicalKey: 'comprehension_implicite_odyssee_6e',
    labelFr: 'Comprendre les sous-entendus et les jeux de mots',
    properties: { subject: 'Français' },
    semanticVector8d: [0.58, 0.62, 0.51, 0.77, 0.64, 0.49, 0.82, 0.71],
  },
];



/**
 * Le jour d'un souvenir, écrit comme on le dit (« 14 octobre »), pour l'enfant : jamais « 2026-10-14 ». Vide quand le jour est
 * inconnu, ou quand le titre du souvenir le dit déjà (« Victoire du 14 octobre — … »).
 */
function episodeWhen(episode: KnowledgeGraphNode): string {
  const day = frenchDayMonth(episode.properties.episodeDateIso);
  if (!day || episodeTitle(episode).includes(day)) return '';
  return ` (le ${day})`;
}

/** « Victoire — Les fractions » se lit après « ta victoire » : le premier mot ne se répète pas. */
function episodeTitle(episode: KnowledgeGraphNode): string {
  return episode.labelFr.replace(/^Victoire(?: du \d{1,2}(?:er)? \p{L}+)?\s+—\s+/u, '');
}

/** Les mots de l'enfant, puis une question : l'idée peut aider ici, sans promettre que c'est le même exercice. */
function episodeQuote(episode: KnowledgeGraphNode): string {
  const quote = String(episode.properties.childBreakthroughQuoteFr ?? '').trim();
  return `Tu avais dit : « ${quote} »${/[.!?…]$/u.test(quote) ? '' : '.'} Cette idée peut-elle t’aider ici ?`;
}

/**
 * Calcule la similarité cosinus entre deux vecteurs d'embeddings (simulation locale `pgvector`).
 */
export function computeCosineSimilarity(
  vecA: readonly number[],
  vecB: readonly number[]
): number {
  if (!vecA || !vecB || vecA.length === 0 || vecB.length === 0) return 0;

  const minLen = Math.min(vecA.length, vecB.length);
  let dot = 0;
  for (let i = 0; i < minLen; i += 1) {
    const a = Number.isFinite(vecA[i]) ? vecA[i] : 0;
    const b = Number.isFinite(vecB[i]) ? vecB[i] : 0;
    dot += a * b;
  }

  let normA = 0;
  for (let i = 0; i < vecA.length; i += 1) {
    const a = Number.isFinite(vecA[i]) ? vecA[i] : 0;
    normA += a * a;
  }

  let normB = 0;
  for (let i = 0; i < vecB.length; i += 1) {
    const b = Number.isFinite(vecB[i]) ? vecB[i] : 0;
    normB += b * b;
  }

  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0 || !Number.isFinite(denom)) return 0;
  return Number((dot / denom).toFixed(4));
}

export const computeCosineSimilarity8d = computeCosineSimilarity;

/**
 * Interroge les `EpisodicMemoryNode` du Graphe de Connaissance (`pgvector`)
 * pour retrouver la victoire passée de l’enfant la plus pertinente comme tremplin analogique
 * lorsqu'elle aborde une nouvelle notion (ex: `echelles_carte_geographie_6e` -> souvenir du fioul du ferry).
 */
export function retrieveAnalogicalEpisodicBridge(
  targetConceptKey: string,
  nodes: KnowledgeGraphNode[] = NEUTRAL_6E_CONCEPT_NODES
): EpisodicAnalogicalBridgeResult | null {
  const safeNodes =
    nodes && nodes.length > 0 ? nodes : NEUTRAL_6E_CONCEPT_NODES;

  const targetConcept =
    safeNodes.find(
      (n) => n.nodeType === 'CONCEPT' && n.canonicalKey === targetConceptKey
    ) ??
    safeNodes.find((n) => n.nodeType === 'CONCEPT') ??
    NEUTRAL_6E_CONCEPT_NODES.find((n) => n.nodeType === 'CONCEPT')!;

  const candidateEpisodes = safeNodes.filter(
    (n) => n.nodeType === 'EPISODIC_MEMORY'
  );
  const episodicNodes = candidateEpisodes;
  if (!episodicNodes.length) return null;

  const hasNonZeroEpisode = episodicNodes.some((ep) =>
    (ep.semanticVector8d ?? []).some((v) => Number.isFinite(v) && Math.abs(v) > 1e-6)
  );

  let bestEpisode = episodicNodes[0];
  let bestRawScore = -Infinity;

  for (const ep of episodicNodes) {
    const isEpNonZero = (ep.semanticVector8d ?? []).some(
      (v) => Number.isFinite(v) && Math.abs(v) > 1e-6
    );
    if (hasNonZeroEpisode && !isEpNonZero) {
      continue;
    }

    const cos = computeCosineSimilarity(
      targetConcept.semanticVector8d,
      ep.semanticVector8d
    );
    const directConceptBonus =
      ep.properties.linkedConceptKey === targetConceptKey ? 0.14 : 0;
    const tagBonus = ep.properties.analogicalDomainTags?.includes(
      targetConceptKey
    )
      ? 0.06
      : 0;
    const rawScore = cos + directConceptBonus + tagBonus;
    if (rawScore > bestRawScore) {
      bestRawScore = rawScore;
      bestEpisode = ep;
    }
  }

  const clampedCos = Number.isFinite(bestRawScore)
    ? Number(Math.max(0, Math.min(0.99, bestRawScore)).toFixed(2))
    : 0;

  const warmAnalogicalPromptForChildFr =
    `💡 Souviens-toi de ta victoire « ${episodeTitle(bestEpisode)} »${episodeWhen(bestEpisode)}. ${episodeQuote(bestEpisode)}`;

  return {
    targetConceptKey: targetConcept.canonicalKey,
    targetConceptLabelFr: targetConcept.labelFr,
    matchedEpisodeNode: bestEpisode,
    cosineSimilarity: clampedCos,
    warmAnalogicalPromptForChildFr,
  };
}

/**
 * Variante sans repli de `retrieveAnalogicalEpisodicBridge` : ne cherche que dans le graphe de l'enfant
 * et renvoie `null` tant qu'aucune victoire n'y est enregistrée. Un nouveau profil ne doit jamais
 * hériter des souvenirs du graphe de démonstration.
 */
export function findAnalogicalEpisodicBridge(
  targetConceptKey: string,
  nodes: readonly KnowledgeGraphNode[]
): EpisodicAnalogicalBridgeResult | null {
  const episodes = nodes.filter(
    (n) => n.nodeType === 'EPISODIC_MEMORY' && Boolean(n.properties.childBreakthroughQuoteFr?.trim())
  );
  if (episodes.length === 0) return null;
  if (nodes.some((n) => n.nodeType === 'CONCEPT')) {
    return retrieveAnalogicalEpisodicBridge(targetConceptKey, [...nodes]);
  }

  // Graphe encore sans notion : on rappelle la victoire liée à cette notion, sinon la plus récente.
  const direct = episodes.find((e) => e.properties.linkedConceptKey === targetConceptKey);
  const episode = direct ?? episodes[0];
  const conceptLabel = targetConceptKey.replace(/_/g, ' ');
  return {
    targetConceptKey,
    targetConceptLabelFr: conceptLabel,
    matchedEpisodeNode: episode,
    cosineSimilarity: direct ? 0.99 : 0,
    warmAnalogicalPromptForChildFr: `💡 Souviens-toi de ta victoire « ${episodeTitle(episode)} »${episodeWhen(episode)}. ${episodeQuote(episode)}`,
  };
}
