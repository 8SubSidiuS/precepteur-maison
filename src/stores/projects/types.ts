import type { Program, Scene, WorldState } from '@/engines/programming';
import type { DataLabDraft } from '@/engines/data-lab';
import type { HardwareDraft } from './hardware';
import type { JourneyDraft } from './journey';
import type { ProjectDelegationDecision } from './delegation';
import type { AuthorizedDelegationDecision } from './delegation-authorized';

export type ProjectSource = 'dojo' | 'studio' | 'echo';
export type ObservationTask = 'prediction' | 'execution' | 'explanation' | 'repair' | 'variant' | 'comparison';
export interface ProjectDraft {
  /** Les cartes historiques ne reçoivent jamais un programme inventé. */
  program: Program | null;
  scene: Scene | null;
  phase: string;
  entrySource: ProjectSource;
  brief: { destination: string; constraint: string; success: string };
  prediction: string;
  explanation: string;
  comparison?: string;
  contributionDraft?: { kind: 'child' | 'adult' | 'ai'; text: string };
  aids: string[];
  nextAction: string;
  selectedBlockId: string | null;
  echo: { dueAt: string; prompt: string; completedAt?: string; report?: string; followupProjectId?: string } | null;
  historical?: {
    brief: string;
    concept: string;
    selectedSketch: string;
    actions: string[];
    creationTitleFr?: string;
    adaptationReelFr?: string;
    projectTextFr?: string;
    rejectedDetailFr?: string;
    reviewedChoicesFr?: string[];
    croquis?: string[];
  };
  /** P2-A : exemples et petit modèle local, conservés dans le même agrégat transactionnel. */
  dataLab?: DataLabDraft;
  /** P2-B : programme lumineux, essais simulés et constats physiques déclarés. */
  hardware?: HardwareDraft;
  /** P3 : curiosité privée, projet long et traces déclarées sur cet appareil. */
  journey?: JourneyDraft;
}
export interface ProjectVersion {
  id: string;
  parentId: string | null;
  restoredFromId?: string;
  draft: ProjectDraft;
  reason: string;
  createdAt: string;
}
export interface TrialResult {
  state: WorldState;
  steps: number;
  signalChanges: number;
  status: string;
}
export interface ProjectTrial {
  id: string;
  versionId: string;
  prediction: string;
  expected: string;
  observed: TrialResult;
  engineVersion: string;
  errors: string[];
  createdAt: string;
  provenance: 'local' | 'external-history';
}
export interface ProjectObservation {
  id: string;
  versionId: string;
  trialId?: string;
  competenceId: string;
  helpContributionId?: string;
  context: ProjectSource;
  taskType: ObservationTask;
  result: string;
  aids: string[];
  author: 'child' | 'adult' | 'application' | 'external';
  createdAt: string;
  provenance: 'local' | 'external-history';
  /** P1 conserve des traces non évaluées (false). Un import ne peut jamais attribuer une acquisition. */
  credit: boolean;
}
export interface ProjectContribution {
  id: string;
  kind: 'child' | 'adult' | 'ai';
  part: string;
  description: string;
  createdAt: string;
  provenance: 'local' | 'external-history';
  /** Présents ensemble lorsqu'une décision de délégation lie l'aide à un essai réel. */
  versionId?: string;
  trialId?: string;
}
export interface ProjectRecord {
  id: string;
  ownerId: string;
  title: string;
  activityId: string;
  contentVersion: string;
  /** L'absence garde le contrat P1 (programmation ou carte historique). */
  kind?: 'data-lab' | 'hardware' | 'journey';
  status: 'active' | 'historical';
  revision: number;
  currentVersionId: string;
  draft: ProjectDraft;
  savedAt: string;
  createdAt: string;
  updatedAt: string;
  versions: ProjectVersion[];
  trials: ProjectTrial[];
  observations: ProjectObservation[];
  contributions: ProjectContribution[];
  /** P4 : historique protégé, indépendant des brouillons et des restaurations. */
  delegationDecisions?: ProjectDelegationDecision[];
  /** Closed P4 application receipts. Historical data, never reusable authority. */
  authorizedDelegationDecisions?: AuthorizedDelegationDecision[];
  importedFromFile?: true;
  /** Repère durable de la prise sur cet appareil. */
  rehearsalNumber?: number;
  notebookNumber?: number;
  /** Clé locale de migration, absente de l'export. */
  legacyKey?: string;
  /** Révision contenant uniquement les enrichissements automatiques de la carte source. */
  legacyEnrichedAtRevision?: number;
}
export interface CreateProjectInput {
  title: string;
  activityId: string;
  contentVersion: string;
  draft: ProjectDraft;
  kind?: 'data-lab' | 'hardware' | 'journey';
}
export type TrialInput = Omit<ProjectTrial, 'id' | 'createdAt' | 'provenance'>;
export type ObservationInput = Omit<ProjectObservation, 'id' | 'createdAt' | 'provenance' | 'credit'>;
export type ContributionInput = Pick<ProjectContribution, 'kind' | 'part' | 'description'>;
export interface ProjectExportSelection {
  versionIds?: string[];
  trialIds?: string[];
  observationIds?: string[];
  contributionIds?: string[];
}
export type ProjectErrorCode = 'unavailable' | 'invalid' | 'quota' | 'not-found' | 'deleted' | 'conflict' | 'storage';
export class ProjectStorageError extends Error {
  constructor(public readonly code: ProjectErrorCode, message: string) {
    super(message);
    this.name = 'ProjectStorageError';
  }
}
/** Identifiant local, sans rôle de secret ; le repository contrôle les collisions avant écriture. */
export function newProjectIdentifier(): string {
  return globalThis.crypto?.randomUUID?.() ?? `project-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 14)}`;
}
