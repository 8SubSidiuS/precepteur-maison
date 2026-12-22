/**
 * Jalon 6 — Détecteur de « Zones d'Ombre Outillées » (*Tooling Gap Detector*)
 * & Générateur de RFC Pédagogiques de Nouveaux Widgets
 * (Tome 7 §4.3 — Échelle 3 : Macro-Évolution Structurelle & Co-Conception)
 *
 * Règle de détection (Tome 7 §4.3.1) :
 * $$\text{Temps passé} > 2\sigma \quad \land \quad \text{Palier 4 non atteint} \quad \land \quad \text{Nombre de mutations UI tentées} \ge 3$$
 */

import {
  ToolingGapRfcProposalSchema,
  type ToolingGapRfcProposal,
} from '@/ai/schemas/why-trace.schema';

export interface ToolingClusterObservation {
  clusterId: string;
  subject6e: string;
  topicDescriptionFr: string;
  durationSigmaZScore: number; // > 2.0
  reachedStage4Autonomy: boolean; // false
  attemptedUiMutationsCount: number; // >= 3
  retentionDropJ10Pct: number;
}

export function detectToolingGapFromCluster(
  obs: ToolingClusterObservation
): {
  isToolingGapDetected: boolean;
  diagnosticReasonFr: string;
} {
  const safeZScore = Number.isFinite(obs.durationSigmaZScore) ? obs.durationSigmaZScore : 0;
  const safeMutations = Number.isFinite(obs.attemptedUiMutationsCount)
    ? obs.attemptedUiMutationsCount
    : 0;
  const safeRetentionDrop = Number.isFinite(obs.retentionDropJ10Pct)
    ? obs.retentionDropJ10Pct
    : 0;
  const isToolingGapDetected =
    safeZScore > 2.0 &&
    !obs.reachedStage4Autonomy &&
    safeMutations >= 3;

  const diagnosticReasonFr = isToolingGapDetected
    ? `🚨 Zone d’Ombre Outillée détectée sur « ${obs.topicDescriptionFr} » (${obs.subject6e}) : temps passé à +${safeZScore}σ, Palier 4 non atteint malgré ${safeMutations} mutations UI successives (chute de rétention J+10 de ${safeRetentionDrop}%). Génération d’une RFC de nouveau Micro-Composant.`
    : `Outillage actuel suffisant pour « ${obs.topicDescriptionFr} » (critères de rupture > 2σ ∧ Palier 4 non atteint ∧ ≥ 3 mutations UI non réunis).`;

  return {
    isToolingGapDetected,
    diagnosticReasonFr,
  };
}

/**
 * Génère une proposition RFC complète (`ToolingGapRfcProposal`) validée par Zod
 * lorsqu'un cluster d'exercices dépasse le seuil de Zone d'Ombre Outillée (Tome 7 §4.3).
 */
export function buildRfcProposalFromToolingGapCluster(
  obs: ToolingClusterObservation,
  options: { origin?: ToolingGapRfcProposal['sourceOrigin'] } = {}
): ToolingGapRfcProposal | null {
  const detection = detectToolingGapFromCluster(obs);
  if (!detection.isToolingGapDetected) {
    return null;
  }

  const safeSubject =
    typeof obs.subject6e === 'string' && obs.subject6e.trim().length >= 2
      ? obs.subject6e.trim()
      : 'Toutes matières 6e';
  const safeTopic =
    typeof obs.topicDescriptionFr === 'string' && obs.topicDescriptionFr.trim().length >= 3
      ? obs.topicDescriptionFr.trim()
      : 'Notion complexe 6e';

  const slug =
    safeTopic
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 28)
      .replace(/^-+|-+$/g, '') || 'custom-6e';

  const pascalWords = safeTopic
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3);

  const rawPascalPrefix =
    pascalWords.length > 0
      ? pascalWords
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
          .join('')
      : 'CustomConcept';

  const pascalPrefix = /^[0-9]/.test(rawPascalPrefix)
    ? `Widget${rawPascalPrefix}`
    : rawPascalPrefix;

  const pascalName = `${pascalPrefix}MorpherWidget`;
  const safeZScore = Number.isFinite(obs.durationSigmaZScore) ? obs.durationSigmaZScore : 2.1;
  const safeMutations = Number.isFinite(obs.attemptedUiMutationsCount)
    ? obs.attemptedUiMutationsCount
    : 3;
  const safeRetentionDrop = Number.isFinite(obs.retentionDropJ10Pct)
    ? obs.retentionDropJ10Pct
    : 0;

  return ToolingGapRfcProposalSchema.parse({
    rfcId: `rfc-auto-${slug}-${Date.now()}`,
    titleFr: `RFC Auto — Micro-Composant « ${safeTopic} » (\`${pascalName}\`)`,
    targetSubject6e: safeSubject,
    contextualDataFindingFr: `Détection nocturne sur « ${safeTopic} » : durée à +${safeZScore}σ, Palier 4 non atteint après ${safeMutations} mutations UI et chute de rétention à J+10 de ${safeRetentionDrop}%.`,
    proposedWidgetName: pascalName,
    proposedWidgetSpecFr: `Un petit outil à manipuler pour « ${safeTopic} ». On déplace des objets ou un schéma, sans clavier, puis on écrit le résultat.`,
    gitBranchName: `feat/auto-widget-${slug}`,
    unitTestsStatus: 'NOT_WRITTEN',
    status: 'PENDING_PARENT_APPROVAL',
    // Le détecteur de la nuit par défaut ; le formulaire du parent dit qu'elle vient de lui.
    sourceOrigin: options.origin ?? 'NIGHTLY_GAP_DETECTOR',
  });
}

/**
 * Le titre d'un outil approuvé, tel que l'enfant le lit : sans le numéro de dossier (« RFC #2 — », « RFC Auto — »,
 * « RFC Co-Conception Zoé — ») ni le nom interne du composant (« (`PerimetresMorpherWidget`) »). Un outil approuvé portait le
 * titre brut de la proposition (« RFC Auto — Micro-Composant « Périmètres » (`PerimetresMorpherWidget`) ») dans la liste des
 * micro-outils de l'enfant.
 */
export function readableToolTitle(title: string): string {
  const readable = title
    .replace(/\s*\(`[^`]*`\)/gu, '')
    .replace(/^RFC Co-Conception\s+.+?\s+—\s+/u, '')
    .replace(/^RFC(?:\s+Auto|\s+#\d+)?\s+—\s+/u, '')
    .replace(/^Micro-Composant\s+/u, 'Outil pour ')
    .replace(/`/gu, '')
    .replace(/\s+/gu, ' ')
    .trim();
  // Un titre qui ne contiendrait plus rien garde son texte d'origine plutôt que d'être vide.
  return readable.length >= 3 ? readable : title.trim();
}

/**
 * L'outil est-il une invention de l'enfant ? `co_designed_by_child` seul ne le dit pas : un outil approuvé à partir d'une
 * proposition du parent (formulaire du Laboratoire) ou du détecteur de la nuit l'avait posé d'office, et l'enfant lisait
 * « Inventé par toi » sur un outil qu'il n'avait jamais imaginé. Quand une proposition porte le même composant, c'est
 * elle qui dit d'où vient l'outil.
 */
export function isToolInventedByChild(
  widget: { widgetId: string; dsl: { co_designed_by_child?: boolean } },
  proposals: ReadonlyArray<Pick<ToolingGapRfcProposal, 'proposedWidgetName' | 'sourceOrigin'>>
): boolean {
  if (!widget.dsl.co_designed_by_child) return false;
  const proposal = proposals.find((rfc) => rfc.proposedWidgetName === widget.widgetId);
  return proposal ? proposal.sourceOrigin === 'CHILD_CO_DESIGN_STUDIO' : true;
}


