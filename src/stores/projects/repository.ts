import type { StudioCreationPostcard } from '@/engines/daily-life/studio-director';
import { isCurrentProfileCleanup, profileCleanupBlocksRestore } from '../profileCleanup';
import { DATA_LAB_LIMITS, evaluateModel, featureKey, trainModel } from '@/engines/data-lab';
import { HARDWARE_COMPILER_VERSION, HARDWARE_LIGHT, HARDWARE_TARGET, hardwareProgramFingerprint, simulateHardware } from '@/engines/hardware';
import { parseProgramProposal, testProposedProgram } from '@/engines/delegation';
import type { AcceptedDelegationInput } from '@/engines/delegation/types';
import { getProgrammingActivity, validateProgram } from '@/engines/programming';
import { newProjectIdentifier, ProjectStorageError, type ContributionInput, type CreateProjectInput, type ObservationInput, type ProjectDraft, type ProjectExportSelection, type ProjectRecord, type TrialInput } from './types';
import { clearJourneyRecovery, clearPendingJourneyDrafts } from './journeyRecovery';
import { invalid, parseProjectExport, projectExportVersion, PROJECT_EXPORT_FORMAT, PROJECT_LIMITS, validateDraft, validateJourneySelection, validateProject } from './validation';
import { HARDWARE_HISTORY_LIMITS, hardwareMeasurementInputSchema, hardwareReadingStatus, hardwareTransferInputSchema, type HardwareMeasurementInput, type HardwareTransferInput } from './hardware';
import { familyExplanation, samePersonalRealization, JOURNEY_LIMITS, journeyComparisonInputSchema, journeyFeedbackDecisionInputSchema, journeyFeedbackInputSchema, journeyPlanInputSchema, journeyPresentationSelectionSchema, journeySessionInputSchema, journeyTestInputSchema, type JourneyComparisonInput, type JourneyDraft, type JourneyFeedbackDecisionInput, type JourneyFeedbackInput, type JourneyPlanInput, type JourneyPresentationSelection, type JourneySessionInput, type JourneyStage, type JourneyTestInput } from './journey';
import { acceptedDelegationSchema, DELEGATION_HISTORY_LIMIT, DELEGATION_PROGRAM_LIMITS, rejectedDelegationSchema, sameProgramExactly, sameProgramMeaning, type RejectedDelegationInput } from './delegation';
import { captureAuthorizedInput, captureAuthorizedIntegration, type AuthorizedDelegationInput, type AuthorizedApplicationIntegration } from './delegation-authorized';
import { authorizedCanonicalJson, authorizedDigest, authorizedProposalEnvelope, captureAuthorizedPreparation, captureAuthorizedProposal } from '@/engines/delegation/authorized-preparation';
import { assertLocalSource, fingerprintLocalSource } from '@/engines/delegation/local-context';
import { verifyApplicationPermit } from '@/engines/delegation/application-permit';
import { errorMessage } from '@/shared/errorMessage';

/** Le carnet d’une curiosité affiche un bouton pour garder une copie ; les autres ateliers n’en ont pas. */
const JOURNEY_CHANGED = 'Ce carnet a changé dans une autre fenêtre. Ce que tu viens d’écrire n’est pas enregistré ici. Garde ton texte dans une copie.';
const changedElsewhere = (record: ProjectRecord) => new ProjectStorageError('conflict', record.kind === 'journey' ? JOURNEY_CHANGED
  : 'Ce projet a changé dans un autre onglet. Tes derniers changements ne sont pas enregistrés ici. Note ce que tu veux garder, puis recharge la page.');
const DAMAGED_COPY = 'Cette copie de projet est abîmée. Essaie avec une autre copie téléchargée depuis Précepteur.';

export const PROJECT_DATABASE_NAME = 'precepteur-projects-v1';
const RECORDS = 'projects';
const TOMBSTONES = 'tombstones';
const marker = (kind: string, ...ids: string[]) => JSON.stringify([kind, ...ids]);
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
function storageError(error: unknown): ProjectStorageError {
  if (error instanceof ProjectStorageError) return error;
  if (error instanceof DOMException && error.name === 'QuotaExceededError') return new ProjectStorageError('quota', 'Il n’y a plus assez de place sur cet appareil. Ta dernière sauvegarde est gardée. Télécharge un ancien projet, puis supprime-le d’ici.');
  return new ProjectStorageError('storage', 'L’enregistrement n’a pas marché. Ta dernière sauvegarde est gardée. Réessaie.');
}
function request<T>(operation: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => { operation.onsuccess = () => resolve(operation.result); operation.onerror = () => reject(operation.error); });
}
function nextRehearsalNumber(title: string, previous: number, titles: Set<string>): number {
  let number = previous + 1;
  while (titles.has(`${title}, répétition ${number}`)) number++;
  return number;
}

/** Fige les anciens numéros par titre dans le même ordre que l’ancienne liste. */
function migrateRehearsalNumbers(transaction: IDBTransaction) {
  const records = transaction.objectStore(RECORDS);
  const counters = transaction.objectStore(TOMBSTONES);
  const owners = records.index('ownerId').openKeyCursor(null, 'nextunique');
  owners.onsuccess = () => {
    const cursor = owners.result;
    if (!cursor) return;
    const owned = records.index('ownerId').getAll(cursor.key);
    owned.onsuccess = () => {
      const projects = owned.result as ProjectRecord[];
      const titles = new Set(projects.map(project => project.title));
      const numbers = new Map<string, number>();
      for (const project of projects.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))) {
        if (!project.draft.journey?.rehearsal) continue;
        const number = nextRehearsalNumber(project.title, numbers.get(project.title) ?? 0, titles);
        numbers.set(project.title, number);
        records.put({ ...project, rehearsalNumber: number });
      }
      if (numbers.size) counters.put({ key: marker('rehearsals', String(cursor.key)), number: Math.max(...numbers.values()) });
      cursor.continue();
    };
  };
}
// Ordinary notebooks also need a durable distinction when a child reuses a title.
function migrateNotebookNumbers(tx: IDBTransaction) {
  const records = tx.objectStore(RECORDS);
  const iterator = records.index('ownerTitle').openCursor();
  let owner: string | undefined, title: string | undefined, number = 0;
  iterator.onsuccess = () => {
    const cursor = iterator.result;
    if (!cursor) return;
    const project = cursor.value as ProjectRecord;
    if (project.kind === 'journey' && !project.draft.journey?.rehearsal) {
      if (owner !== project.ownerId) { owner = project.ownerId; title = undefined; number = 0; }
      if (title === project.title || project.title === 'Une curiosité à explorer') {
        cursor.update({ ...project, notebookNumber: ++number });
        tx.objectStore(TOMBSTONES).put({ key: marker('notebooks', owner), number });
      }
      title = project.title;
    }
    cursor.continue();
  };
}
export interface RepositoryOptions {
  indexedDB?: IDBFactory;
  databaseName?: string;
  now?: () => string;
  randomId?: () => string;
}

/** Un projet et ses artefacts forment un agrégat transactionnel ; aucun cache persistant parallèle. */
export class ProjectRepository {
  private connection: Promise<IDBDatabase> | null = null;
  private suppressedOwners = new Set<string>();
  private readonly now: () => string;
  private readonly randomId: () => string;
  constructor(private readonly options: RepositoryOptions = {}) {
    this.now = options.now ?? (() => new Date().toISOString());
    this.randomId = options.randomId ?? newProjectIdentifier;
  }
  private open(): Promise<IDBDatabase> {
    if (this.connection) return this.connection;
    this.connection = new Promise<IDBDatabase>((resolve, reject) => {
      const factory = this.options.indexedDB ?? globalThis.indexedDB;
      if (!factory) { reject(new ProjectStorageError('unavailable', 'Ce navigateur ne peut pas garder tes projets. Quitte la navigation privée, ou demande à un adulte d’essayer un autre navigateur.')); return; }
      const operation = factory.open(this.options.databaseName ?? PROJECT_DATABASE_NAME, 3);
      operation.onupgradeneeded = event => {
        const database = operation.result;
        const tx = operation.transaction!;
        const existing = database.objectStoreNames.contains(RECORDS);
        const projects = existing ? tx.objectStore(RECORDS) : database.createObjectStore(RECORDS, { keyPath: 'id' });
        if (!existing) projects.createIndex('ownerId', 'ownerId', { unique: false });
        if (!projects.indexNames.contains('ownerTitle')) projects.createIndex('ownerTitle', ['ownerId', 'title']);
        if (!database.objectStoreNames.contains(TOMBSTONES)) database.createObjectStore(TOMBSTONES, { keyPath: 'key' });
        if (existing && event.oldVersion < 2) migrateRehearsalNumbers(tx);
        if (existing) migrateNotebookNumbers(tx);
      };
      operation.onerror = () => reject(storageError(operation.error));
      operation.onblocked = () => reject(new ProjectStorageError('storage', 'Précepteur est ouvert dans un autre onglet. Ferme cet autre onglet, puis réessaie.'));
      operation.onsuccess = () => {
        const database = operation.result;
        database.onversionchange = () => { database.close(); this.connection = null; };
        resolve(database);
      };
    }).catch((error) => { this.connection = null; throw error; });
    return this.connection;
  }
  async close(): Promise<void> { const connection = this.connection; this.connection = null; if (connection) (await connection).close(); }
  private async transaction<T>(mode: IDBTransactionMode, work: (records: IDBObjectStore, tombstones: IDBObjectStore) => Promise<T>): Promise<T> {
    const database = await this.open();
    const transaction = database.transaction([RECORDS, TOMBSTONES], mode);
    const done = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error ?? new DOMException('Transaction annulée', 'AbortError'));
      transaction.onerror = () => { /* onabort porte le résultat transactionnel. */ };
    });
    // Attaché immédiatement : une erreur IDB ne devient pas une rejection non gérée.
    void done.catch(() => undefined);
    try {
      const result = await work(transaction.objectStore(RECORDS), transaction.objectStore(TOMBSTONES));
      await done;
      return result;
    } catch (error) {
      try { transaction.abort(); } catch { /* Déjà terminée. */ }
      await done.catch(() => undefined);
      throw storageError(error);
    }
  }
  private async assertOwner(ownerId: string, tombstones: IDBObjectStore): Promise<void> {
    if (!ownerId || ownerId.length > 160) throw invalid('Choisis d’abord ton profil.');
    if (this.suppressedOwners.has(ownerId) || await request(tombstones.get(marker('owner', ownerId)))) throw new ProjectStorageError('deleted', 'Ce profil a été supprimé.');
  }
  private async load(ownerId: string, id: string, records: IDBObjectStore, tombstones: IDBObjectStore): Promise<ProjectRecord> {
    await this.assertOwner(ownerId, tombstones);
    const record = await request(records.get(id)) as ProjectRecord | undefined;
    if (!record || record.ownerId !== ownerId) throw new ProjectStorageError('not-found', 'Ce projet n’est pas dans ton profil. Il a peut-être été supprimé.');
    return record;
  }
  private async put(records: IDBObjectStore, record: ProjectRecord): Promise<ProjectRecord> {
    const validated = validateProject(record);
    await request(records.put(validated));
    return clone(validated);
  }
  private async uniqueId(records: IDBObjectStore, tombstones: IDBObjectStore): Promise<string> {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const id = this.randomId();
      if (!(await request(records.get(id))) && !(await request(tombstones.get(marker('project', id))))) return id;
    }
    throw new ProjectStorageError('conflict', 'Le projet n’a pas pu être créé. Tes autres projets n’ont pas changé. Réessaie.');
  }
  private async insert(ownerId: string, record: ProjectRecord, records: IDBObjectStore, tombstones: IDBObjectStore): Promise<ProjectRecord> {
    await this.assertOwner(ownerId, tombstones);
    if (await request(records.index('ownerId').count(ownerId)) >= PROJECT_LIMITS.projectsPerOwner) throw invalid('Tu as déjà 100 projets, c’est le maximum. Télécharge un ancien projet, puis supprime-le d’ici.');
    record.id = await this.uniqueId(records, tombstones);
    if (record.draft.journey?.rehearsal) {
      const key = marker('rehearsals', ownerId);
      const counter = await request(tombstones.get(key));
      let number = (counter?.number ?? 0) + 1;
      const titles = records.index('ownerTitle');
      while (await request(titles.count([ownerId, `${record.title}, répétition ${number}`]))) number++;
      record.rehearsalNumber = number;
      await request(tombstones.put({ key, number: record.rehearsalNumber }));
    } else if (record.kind === 'journey' && (record.title === 'Une curiosité à explorer' ||
      await request(records.index('ownerTitle').count([ownerId, record.title])))) {
      const key = marker('notebooks', ownerId);
      const counter = await request(tombstones.get(key));
      let number = (counter?.number ?? 0) + 1;
      while (await request(records.index('ownerTitle').count([ownerId, `${record.title}, carnet ${number}`]))) number++;
      record.notebookNumber = number;
      await request(tombstones.put({ key, number }));
    }
    const validated = validateProject(record);
    await request(records.add(validated)); // add, jamais put : une collision ne remplace rien.
    return clone(validated);
  }
  async listProjects(ownerId: string): Promise<ProjectRecord[]> {
    if (this.suppressedOwners.has(ownerId)) return [];
    return this.transaction('readonly', async (records, tombstones) => {
      if (await request(tombstones.get(marker('owner', ownerId)))) return [];
      const projects = await request(records.index('ownerId').getAll(ownerId)) as ProjectRecord[];
      return projects.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    });
  }
  async getProject(ownerId: string, id: string): Promise<ProjectRecord | null> {
    if (this.suppressedOwners.has(ownerId)) return null;
    return this.transaction('readonly', async (records, tombstones) => {
      if (await request(tombstones.get(marker('owner', ownerId)))) return null;
      const record = await request(records.get(id)) as ProjectRecord | undefined;
      return record?.ownerId === ownerId ? record : null;
    });
  }
  async recoverJourneyDraft(ownerId: string, base: ProjectRecord, draft: ProjectDraft): Promise<ProjectRecord> {
    const copy = validateProject({ ...base, draft });
    return this.transaction('readwrite', async (records, tombstones) => {
      const original = await this.load(ownerId, base.id, records, tombstones);
      if (copy.ownerId !== ownerId || original.kind !== 'journey' || copy.kind !== 'journey') throw invalid('Choisis un carnet de ce profil.');
      copy.title = `Copie de ${copy.title}`.slice(0, 500);
      copy.createdAt = copy.updatedAt = copy.savedAt = this.now();
      delete copy.rehearsalNumber;
      delete copy.notebookNumber;
      return this.insert(ownerId, copy, records, tombstones);
    });
  }
  private newProject(ownerId: string, input: CreateProjectInput): ProjectRecord {
    const draft = validateDraft(input.draft);
    const now = this.now();
    const versionId = this.randomId();
    const record: ProjectRecord = {
      id: 'pending', ownerId, title: input.title, activityId: input.activityId, contentVersion: input.contentVersion,
      ...(input.kind ? { kind: input.kind } : {}),
      status: input.kind || draft.program ? 'active' : 'historical', revision: 0, currentVersionId: versionId, draft,
      createdAt: now, updatedAt: now, savedAt: now,
      versions: [{ id: versionId, parentId: null, draft: clone(draft), reason: 'Création du projet', createdAt: now }],
      trials: [], observations: [], contributions: [],
    };
    return validateProject(record);
  }
  async createProject(ownerId: string, input: CreateProjectInput): Promise<ProjectRecord> {
    const record = this.newProject(ownerId, input);
    return this.transaction('readwrite', (records, tombstones) => this.insert(ownerId, record, records, tombstones));
  }
  async createDataLabProject(ownerId: string, input: CreateProjectInput): Promise<ProjectRecord> {
    return this.createProject(ownerId, { ...input, kind: 'data-lab' });
  }
  async createHardwareProject(ownerId: string, input: CreateProjectInput): Promise<ProjectRecord> {
    return this.createProject(ownerId, { ...input, kind: 'hardware' });
  }
  async createJourneyProject(ownerId: string, input: CreateProjectInput): Promise<ProjectRecord> {
    return this.createProject(ownerId, { ...input, kind: 'journey' });
  }
  private assertDelegationSource(record: ProjectRecord, input: { requestId: string; sourceVersionId: string; sourceRevision: number }): void {
    if (record.kind || record.status !== 'active' || !record.draft.program || !record.draft.scene || !getProgrammingActivity(record.activityId)) throw invalid('La délégation de blocs est réservée aux activités de programmation autorisées.');
    if (record.revision !== input.sourceRevision || record.currentVersionId !== input.sourceVersionId) throw new ProjectStorageError('conflict', 'Le projet a changé depuis la préparation de cette demande. Prépare une nouvelle proposition depuis sa version confirmée.');
    if ([...record.delegationDecisions ?? [], ...record.authorizedDelegationDecisions ?? []].some(item => item.requestId === input.requestId)) throw new ProjectStorageError('conflict', 'Cette demande possède déjà une décision. Elle ne peut pas être appliquée une seconde fois.');
    if ((record.delegationDecisions?.length ?? 0) + (record.authorizedDelegationDecisions?.length ?? 0) >= DELEGATION_HISTORY_LIMIT) throw invalid('Ce projet contient déjà 20 décisions de délégation. Exporte-le puis commence un nouveau projet pour poursuivre.');
  }
  /**
   * CLOSED local application only, no UI/route/provider permission. The explicit
   * integration supplies independent authenticated fresh trust, expectations and
   * a synchronous live-editor guard. Never source these from the claim/import.
   * Crypto completes BEFORE opening IDB. All durable consumption and artifacts
   * then share one transaction; nothing resolves before its real oncomplete.
   */
  async acceptAuthorizedDelegation(ownerId: string, id: string, raw: AuthorizedDelegationInput,
    trustedIntegration: AuthorizedApplicationIntegration, expectedRevision: number): Promise<ProjectRecord> {
    const input = captureAuthorizedInput(raw), integration = captureAuthorizedIntegration(trustedIntegration);
    const { packet, projection } = captureAuthorizedPreparation(input.prepared), source = packet.source;
    const proposal = captureAuthorizedProposal(input.proposal, projection.input);
    const applied = validateProgram(input.appliedProgram, DELEGATION_PROGRAM_LIMITS);
    if (!applied.valid || !Number.isSafeInteger(expectedRevision) || expectedRevision < 0
      || source.binding.ownerId !== ownerId || source.binding.projectId !== id || source.binding.revision !== expectedRevision) throw invalid('Source locale et révision confirmée obligatoires.');
    if (input.decision === 'accepted' ? !sameProgramExactly(proposal.program, applied.value) : sameProgramMeaning(proposal.program, applied.value)) throw invalid('La décision ne correspond pas au programme choisi.');
    let lastTime = Date.now();
    const guard = () => {
      const time = Date.now(), payload = input.permit.payload;
      if (!Number.isSafeInteger(time) || time < lastTime || time < payload.issuedAtMs || time >= payload.expiresAtMs) throw new ProjectStorageError('conflict', 'Le permis d’application a expiré. Le projet est conservé.');
      lastTime = time;
      // A callback returning a Promise/boolean is not a synchronous guard.
      const result: unknown = integration.assertCurrent(source);
      if (result !== undefined) {
        // Observe an accidentally rejected native Promise without awaiting it
        // or invoking an arbitrary thenable's `then` property. It is NEVER an
        // authorization, and the transaction still refuses synchronously.
        if (result && typeof result === 'object') {
          try { void Promise.prototype.then.call(result, undefined, () => undefined); } catch { /* Not a genuine Promise. */ }
        }
        throw invalid('La garde de l’éditeur doit être synchrone et ne rien retourner.');
      }
    };
    guard();
    const [bindingSha256, projectionSha256, manifestSha256, proposalSha256] = await Promise.all([
      fingerprintLocalSource(source), authorizedDigest(projection), authorizedDigest(packet.manifest), authorizedDigest(authorizedProposalEnvelope(proposal)),
    ]);
    guard();
    const computed = { activityId: source.activityId, bindingSha256, projectionSha256, manifestSha256, proposalSha256 };
    for (const key of Object.keys(computed) as (keyof typeof computed)[]) {
      if (computed[key] !== integration.expected[key]) throw invalid('Les octets choisis ne correspondent pas aux attentes indépendantes du run.');
    }
    const payload = await verifyApplicationPermit(input.permit, integration.trust, integration.expected);
    guard();
    return this.transaction('readwrite', async (records, tombstones) => {
      const record = await this.load(ownerId, id, records, tombstones);
      const claimKey = marker('p4-authorized-claim', payload.installationId, payload.claimId);
      const runKey = marker('p4-authorized-run', payload.installationId, payload.runId);
      const claim = await request(tombstones.get(claimKey)), run = await request(tombstones.get(runKey));
      if (claim !== undefined || run !== undefined) throw new ProjectStorageError('conflict', 'Cette autorisation a déjà été appliquée sur cet appareil.');
      this.assertDelegationSource(record, { requestId: source.binding.requestId, sourceVersionId: source.binding.versionId, sourceRevision: expectedRevision });
      assertLocalSource(record, source);
      const checkpoint = record.versions.find(v => v.id === record.currentVersionId);
      if (!checkpoint || authorizedCanonicalJson(checkpoint.draft) !== authorizedCanonicalJson(record.draft)) throw new ProjectStorageError('conflict', 'Confirme un jalon de la source avant cette demande.');
      guard(); // after ALL IDB reads: includes unsaved edits/profile/unmount/context
      testProposedProgram(proposal.program, record.activityId, record.draft.scene!);
      const tested = testProposedProgram(applied.value, record.activityId, record.draft.scene!);
      const now = this.now(), beforeVersionId = this.randomId(), versionId = this.randomId();
      this.appendVersionSnapshot(record, 'Programme conservé avant une application autorisée', beforeVersionId);
      record.draft.program = clone(applied.value); record.draft.prediction = input.prediction; record.draft.selectedBlockId = null;
      this.appendVersionSnapshot(record, input.decision === 'accepted' ? 'Proposition autorisée acceptée' : 'Proposition autorisée adaptée', versionId);
      const trialId = this.randomId(), contributionId = this.randomId();
      record.trials.push({ id: trialId, versionId, prediction: input.prediction, expected: tested.expected,
        observed: { state: clone(tested.state), steps: tested.steps, signalChanges: tested.signalChanges, status: tested.status },
        engineVersion: tested.engineVersion, errors: [...tested.errors], createdAt: now, provenance: 'local' });
      record.contributions.push({ id: contributionId, kind: 'ai', part: 'Proposition de programme',
        description: `Permis serveur vérifié localement dans un parcours fermé ; origine fournisseur non attestée. ${input.reason.slice(0, 3500)}`,
        versionId, trialId, createdAt: now, provenance: 'local' });
      record.authorizedDelegationDecisions = [...record.authorizedDelegationDecisions ?? [], {
        format: 'precepteur-p4-authorized-decision', version: 1, id: this.randomId(), requestId: source.binding.requestId,
        sourceVersionId: source.binding.versionId, sourceRevision: source.binding.revision, proposal: clone(proposal), appliedProgram: clone(applied.value),
        decision: input.decision, reason: input.reason, prediction: input.prediction, beforeVersionId, versionId, trialId, contributionId,
        createdAt: now, provenance: 'local', receipt: { format: 'precepteur-p4-application-receipt', version: 1,
          stage: 'closed-local-application', verification: 'checked-locally', providerEvidence: 'not-attested', payload: { ...payload } },
      }];
      record.revision += 1; record.updatedAt = now;
      const validated = validateProject(record);
      guard(); // final synchronous check immediately before the first write
      const consumption = { format: 'precepteur-p4-local-consumption', version: 1, installationId: payload.installationId,
        runId: payload.runId, claimId: payload.claimId, consumedAtMs: lastTime };
      // add (never put) also rejects a pre-existing marker. These tombstones are
      // not project data, never exported/imported or cleared by normal deletion.
      const writes = [() => tombstones.add({ key: claimKey, ...consumption }),
        () => tombstones.add({ key: runKey, ...consumption }), () => records.put(validated)];
      // Even a synchronous quota/TransactionInactive throw must attach handlers
      // to every previously queued request before abort rejects those requests.
      await Promise.all(writes.map(write => { try { return request(write()); } catch (error) { return Promise.reject(error); } }));
      return clone(validated);
    });
  }
  /** Préparation P4-B : aucune interface enfant n'appelle cette transaction dans le lot P4-A. */
  async acceptDelegation(ownerId: string, id: string, input: AcceptedDelegationInput, expectedRevision?: number): Promise<ProjectRecord> {
    const checked = acceptedDelegationSchema.safeParse(input);
    if (!checked.success) throw invalid(checked.error.issues[0]?.message ?? 'Décision de délégation invalide.');
    const proposal = parseProgramProposal(checked.data.proposal);
    const applied = validateProgram(checked.data.appliedProgram, DELEGATION_PROGRAM_LIMITS);
    if (!applied.valid) throw invalid(applied.error.message);
    const same = sameProgramExactly(proposal.program, applied.value);
    if (checked.data.decision === 'accepted' && !same) throw invalid('Accepter applique exactement la proposition. Choisis adapter pour conserver une modification expliquée.');
    if (checked.data.decision === 'adapted' && sameProgramMeaning(proposal.program, applied.value)) throw invalid('Une adaptation doit modifier les blocs ou leurs valeurs, avec une raison.');
    return this.update(ownerId, id, (record) => {
      this.assertDelegationSource(record, checked.data);
      // Ces deux appels recalculent localement les résultats ; aucune valeur attestée par un fournisseur ou un fichier n'entre ici.
      let tested: ReturnType<typeof testProposedProgram>;
      try {
        testProposedProgram(proposal.program, record.activityId, record.draft.scene!);
        tested = testProposedProgram(applied.value, record.activityId, record.draft.scene!);
      } catch (error) { throw invalid(errorMessage(error, 'Le programme ne peut pas être testé dans cette activité.')); }
      const now = this.now();
      const beforeVersionId = this.randomId();
      this.appendVersionSnapshot(record, 'Programme conservé avant une proposition de délégation', beforeVersionId);
      record.draft.program = clone(applied.value);
      record.draft.prediction = checked.data.prediction;
      record.draft.selectedBlockId = null;
      const versionId = this.randomId();
      this.appendVersionSnapshot(record, checked.data.decision === 'accepted' ? 'Proposition acceptée après décision explicite' : 'Proposition adaptée avec une raison', versionId);
      const trialId = this.randomId();
      record.trials.push({
        id: trialId, versionId, prediction: checked.data.prediction, expected: tested.expected,
        observed: { state: clone(tested.state), steps: tested.steps, signalChanges: tested.signalChanges, status: tested.status },
        engineVersion: tested.engineVersion, errors: [...tested.errors], createdAt: now, provenance: 'local',
      });
      const contributionId = this.randomId();
      record.contributions.push({
        id: contributionId, kind: 'ai', part: 'Proposition de programme',
        description: `${checked.data.provider === 'fixture' ? 'Réponse fictive du banc de tests' : 'Réponse attribuée manuellement à Claude, origine non vérifiée'}. ${checked.data.decision === 'accepted' ? 'Acceptée' : 'Adaptée'} : ${checked.data.reason.slice(0, 3500)}`,
        versionId, trialId, createdAt: now, provenance: 'local',
      });
      record.delegationDecisions = [...record.delegationDecisions ?? [], {
        id: this.randomId(), requestId: checked.data.requestId, sourceVersionId: checked.data.sourceVersionId, sourceRevision: checked.data.sourceRevision,
        proposal, decision: checked.data.decision, reason: checked.data.reason, provider: checked.data.provider, providerEvidence: 'declared',
        beforeVersionId, versionId, trialId, contributionId, createdAt: now, provenance: 'local',
      }];
    }, expectedRevision);
  }
  async rejectDelegation(ownerId: string, id: string, input: RejectedDelegationInput, expectedRevision?: number): Promise<ProjectRecord> {
    const checked = rejectedDelegationSchema.safeParse(input);
    if (!checked.success) throw invalid(checked.error.issues[0]?.message ?? 'Refus de délégation invalide.');
    const proposal = parseProgramProposal(checked.data.proposal);
    return this.update(ownerId, id, (record) => {
      this.assertDelegationSource(record, checked.data);
      const versionId = this.randomId();
      this.appendVersionSnapshot(record, 'Proposition écartée avec une raison, programme conservé', versionId);
      record.delegationDecisions = [...record.delegationDecisions ?? [], {
        ...checked.data, proposal, id: this.randomId(), decision: 'rejected', versionId,
        providerEvidence: 'declared', createdAt: this.now(), provenance: 'local',
      }];
    }, expectedRevision);
  }
  private journey(record: ProjectRecord, requireProject = true): JourneyDraft {
    if (record.kind !== 'journey' || !record.draft.journey) throw invalid('Ce projet n’est pas un carnet de curiosités.');
    if (requireProject && record.draft.journey.stage === 'curiosity') throw invalid('Choisis d’abord de transformer cette curiosité en projet.');
    return record.draft.journey;
  }
  async promoteCuriosity(ownerId: string, id: string, input: JourneyPlanInput, expectedRevision?: number): Promise<ProjectRecord> {
    const checked = journeyPlanInputSchema.safeParse(input);
    if (!checked.success) throw invalid(checked.error.issues[0]?.message ?? 'Plan de projet invalide.');
    return this.update(ownerId, id, (record) => {
      const journey = this.journey(record, false);
      if (journey.stage !== 'curiosity') throw invalid('Cette curiosité est déjà devenue un projet.');
      const drawing = journey.curiosity.drawing;
      const hasDrawing = drawing && (/[1-5]/.test(drawing.cells) || drawing.caption.trim());
      if (!journey.curiosity.text.trim() && !hasDrawing && !journey.participation?.own.trim() && !journey.rehearsal)
        throw invalid('Garde d’abord une question, une observation ou un dessin dans ta curiosité.');
      journey.stage = 'active';
      journey.outcome = checked.data.outcome;
      journey.milestones = clone(checked.data.milestones);
      delete journey.pendingPlan;
      record.draft.nextAction = checked.data.nextAction;
      record.draft.phase = 'plan';
      this.appendVersionSnapshot(record, 'Curiosité choisie pour commencer un projet');
    }, expectedRevision);
  }
  async setJourneyPlan(ownerId: string, id: string, input: JourneyPlanInput, expectedRevision?: number): Promise<ProjectRecord> {
    const checked = journeyPlanInputSchema.safeParse(input);
    if (!checked.success) throw invalid(checked.error.issues[0]?.message ?? 'Plan de projet invalide.');
    return this.update(ownerId, id, (record) => {
      const journey = this.journey(record);
      journey.outcome = checked.data.outcome;
      journey.milestones = clone(checked.data.milestones);
      delete journey.pendingPlan;
      record.draft.nextAction = checked.data.nextAction;
      this.appendVersionSnapshot(record, 'Plan modifié');
    }, expectedRevision);
  }
  async setJourneyStage(ownerId: string, id: string, stage: Exclude<JourneyStage, 'curiosity'>, expectedRevision?: number): Promise<ProjectRecord> {
    if (!['active', 'paused', 'complete'].includes(stage)) throw invalid('État de projet invalide.');
    return this.update(ownerId, id, (record) => {
      const journey = this.journey(record);
      if (journey.stage === stage) return false;
      journey.stage = stage;
      record.savedAt = this.now();
      if (record.versions.length < PROJECT_LIMITS.versions) {
        const previous = record.currentVersionId;
        this.appendVersionSnapshot(record, stage === 'paused' ? 'Projet mis en pause' : stage === 'complete' ? 'Projet terminé' : 'Projet repris');
        // Stage changes must also work when the optional snapshot would fill the archive.
        if (new TextEncoder().encode(JSON.stringify(record)).byteLength > PROJECT_LIMITS.bytes - 1024 - 16) {
          record.versions.pop();
          record.currentVersionId = previous;
        }
      }
    }, expectedRevision);
  }
  async recordJourneySession(ownerId: string, id: string, input: JourneySessionInput, expectedRevision?: number): Promise<ProjectRecord> {
    const checked = journeySessionInputSchema.safeParse(input);
    if (!checked.success) throw invalid(checked.error.issues[0]?.message ?? 'Note de séance invalide.');
    return this.update(ownerId, id, (record) => {
      const journey = this.journey(record);
      if (journey.sessions.length >= JOURNEY_LIMITS.sessions) throw invalid('Ce carnet contient déjà 30 séances, c’est le maximum. Télécharge une copie, puis commence un nouveau carnet.');
      const versionId = this.randomId();
      journey.sessions.push({ ...checked.data, id: this.randomId(), versionId, createdAt: this.now(), provenance: 'local' });
      journey.role = checked.data.role;
      delete journey.pendingSession;
      if (journey.pendingPlan?.nextAction === record.draft.nextAction) journey.pendingPlan.nextAction = checked.data.nextAction;
      record.draft.nextAction = checked.data.nextAction;
      this.appendVersionSnapshot(record, 'Séance notée', versionId);
    }, expectedRevision);
  }
  async recordJourneyTest(ownerId: string, id: string, input: JourneyTestInput, expectedRevision?: number): Promise<ProjectRecord> {
    const checked = journeyTestInputSchema.safeParse(input);
    if (!checked.success) throw invalid(checked.error.issues[0]?.message ?? 'Il manque quelque chose dans ton essai. Relis tes réponses.');
    return this.update(ownerId, id, (record) => {
      const journey = this.journey(record);
      if (journey.tests.length >= JOURNEY_LIMITS.tests) throw invalid('Ce carnet contient déjà 30 essais, c’est le maximum. Télécharge une copie, puis commence un nouveau carnet.');
      const versionId = this.randomId();
      journey.tests.push({ ...checked.data, id: this.randomId(), versionId, createdAt: this.now(), provenance: 'local', source: 'reported', aids: [...record.draft.aids] });
      delete journey.pendingTest;
      this.appendVersionSnapshot(record, 'Essai noté dans le carnet', versionId);
    }, expectedRevision);
  }
  async recordJourneyFeedback(ownerId: string, id: string, input: JourneyFeedbackInput, expectedRevision?: number): Promise<ProjectRecord> {
    const checked = journeyFeedbackInputSchema.safeParse(input);
    if (!checked.success) throw invalid(checked.error.issues[0]?.message ?? 'Retour incomplet.');
    return this.update(ownerId, id, (record) => {
      const journey = this.journey(record);
      if (journey.feedback.length >= JOURNEY_LIMITS.feedback) throw invalid('Ce carnet contient déjà 30 avis, c’est le maximum. Télécharge une copie, puis commence un nouveau carnet.');
      const versionId = this.randomId();
      journey.feedback.push({ ...checked.data, id: this.randomId(), receivedVersionId: versionId, createdAt: this.now(), provenance: 'local', author: 'close-person', source: 'reported' });
      delete journey.pendingFeedback;
      this.appendVersionSnapshot(record, 'Avis d’un proche sur cette réalisation', versionId);
    }, expectedRevision);
  }
  async decideJourneyFeedback(ownerId: string, id: string, feedbackId: string, input: JourneyFeedbackDecisionInput, expectedRevision?: number): Promise<ProjectRecord> {
    const checked = journeyFeedbackDecisionInputSchema.safeParse(input);
    if (!checked.success) throw invalid(checked.error.issues[0]?.message ?? 'Décision invalide.');
    return this.update(ownerId, id, (record) => {
      const journey = this.journey(record);
      const feedback = journey.feedback.find((item) => item.id === feedbackId);
      if (!feedback || feedback.decision) throw invalid('Tu as déjà répondu à cet avis, ou il n’est plus dans ton carnet.');
      const original = record.versions.find((version) => version.id === feedback.receivedVersionId)?.draft.journey;
      if (checked.data.choice !== 'declined' && (!original || samePersonalRealization(original, journey))) throw invalid('Pour suivre cet avis, change d’abord ta réalisation. Tu peux aussi choisir « Ne pas suivre » et dire pourquoi.');
      const versionId = this.randomId();
      feedback.decision = { ...checked.data, versionId, decidedAt: this.now() };
      delete journey.pendingDecision;
      this.appendVersionSnapshot(record, checked.data.choice === 'declined' ? 'Avis non suivi, avec une raison' : 'Réalisation modifiée après un avis', versionId);
    }, expectedRevision);
  }
  async recordJourneyComparison(ownerId: string, id: string, input: JourneyComparisonInput, expectedRevision?: number): Promise<ProjectRecord> {
    const checked = journeyComparisonInputSchema.safeParse(input);
    if (!checked.success) throw invalid(checked.error.issues[0]?.message ?? 'Comparaison invalide.');
    return this.update(ownerId, id, (record) => {
      const journey = this.journey(record);
      if (journey.comparisons.length >= JOURNEY_LIMITS.comparisons) throw invalid('Ce carnet contient déjà 20 comparaisons, c’est le maximum. Télécharge une copie, puis commence un nouveau carnet.');
      const versionId = this.randomId();
      journey.comparisons.push({ ...clone(checked.data), id: this.randomId(), versionId, createdAt: this.now(), provenance: 'local' });
      delete journey.pendingComparison;
      this.appendVersionSnapshot(record, 'Solutions comparées', versionId);
    }, expectedRevision);
  }
  /** Journalise la préparation locale, jamais une transmission effective à un destinataire. */
  async recordJourneyExport(ownerId: string, id: string, selection: JourneyPresentationSelection, expectedRevision?: number): Promise<ProjectRecord> {
    const checked = journeyPresentationSelectionSchema.safeParse(selection);
    if (!checked.success) throw invalid('Ton choix pour la présentation n’a pas pu être lu. Coche à nouveau ce que tu veux montrer.');
    return this.update(ownerId, id, (record) => {
      const journey = this.journey(record, false);
      validateJourneySelection(record, checked.data);
      if ((journey.exports?.length ?? 0) >= JOURNEY_LIMITS.exports) return false;
      journey.exports = [...journey.exports ?? [], { id: this.randomId(), createdAt: this.now(), provenance: 'local', selection: clone(checked.data), mode: 'local-file' }];
      record.savedAt = this.now();
    }, expectedRevision);
  }
  /** Calcul local reproductible, distinct d'un transfert ou d'une observation de la carte. */
  async runHardwareSimulation(ownerId: string, id: string, expectedRevision?: number): Promise<ProjectRecord> {
    return this.update(ownerId, id, (record) => {
      const hardware = record.draft.hardware;
      if (record.kind !== 'hardware' || !hardware) throw invalid('Ce projet n’est pas un atelier matériel.');
      if (hardware.simulations.length >= HARDWARE_HISTORY_LIMITS.simulations) throw invalid('Ce projet contient déjà 20 simulations, c’est le maximum. Télécharge une copie, puis commence un nouveau projet.');
      const simulated = simulateHardware(hardware.program, hardware.inputs);
      if (!simulated.valid) throw invalid(simulated.error.message);
      hardware.simulations.push({ id: this.randomId(), createdAt: this.now(), provenance: 'local', programSnapshot: clone(hardware.program), prediction: record.draft.prediction, result: simulated.value });
      record.draft.nextAction = 'Comparer la simulation à une observation de la carte';
      this.appendVersionSnapshot(record, 'Essai à l’écran, pas encore sur la carte');
    }, expectedRevision);
  }
  /** Une saisie ne devient jamais une lecture de capteur automatiquement vérifiée. */
  async recordHardwareMeasurement(ownerId: string, id: string, input: HardwareMeasurementInput, expectedRevision?: number): Promise<ProjectRecord> {
    const checked = hardwareMeasurementInputSchema.safeParse(input);
    if (!checked.success) throw invalid('Cette mesure n’a pas pu être gardée. Écris un nombre, ou laisse la case vide si tu n’as pas mesuré.');
    return this.update(ownerId, id, (record) => {
      const hardware = record.draft.hardware;
      if (record.kind !== 'hardware' || !hardware) throw invalid('Ce projet n’est pas un atelier matériel.');
      if (hardware.measurements.length >= HARDWARE_HISTORY_LIMITS.measurements) throw invalid('Ce carnet contient déjà 50 mesures, c’est le maximum. Télécharge une copie, puis commence un nouveau projet.');
      hardware.measurements.push({ ...checked.data, id: this.randomId(), createdAt: this.now(), provenance: 'local', programSnapshot: clone(hardware.program), inputsSnapshot: clone(hardware.inputs), source: 'reported', unit: HARDWARE_LIGHT.unit, readingStatus: hardwareReadingStatus(checked.data.reading) });
      delete hardware.pendingMeasurement;
      record.draft.nextAction = 'Relire ma mesure et expliquer les différences';
      this.appendVersionSnapshot(record, 'Observation de la carte notée dans le carnet');
    }, expectedRevision);
  }
  async recordHardwareTransfer(ownerId: string, id: string, input: HardwareTransferInput, expectedRevision?: number): Promise<ProjectRecord> {
    const checked = hardwareTransferInputSchema.safeParse(input);
    if (!checked.success) throw invalid('Il manque quelque chose dans ta note sur la connexion. Relis tes réponses.');
    return this.update(ownerId, id, (record) => {
      const hardware = record.draft.hardware;
      if (record.kind !== 'hardware' || !hardware) throw invalid('Ce projet n’est pas un atelier matériel.');
      if (hardware.transferReports.length >= HARDWARE_HISTORY_LIMITS.transferReports) throw invalid('Ce carnet contient déjà 50 notes sur la connexion, c’est le maximum. Télécharge une copie, puis commence un nouveau projet.');
      hardware.transferReports.push({ ...checked.data, id: this.randomId(), createdAt: this.now(), provenance: 'local', programSnapshot: clone(hardware.program), source: 'reported', compilerVersion: HARDWARE_COMPILER_VERSION, target: HARDWARE_TARGET, programFingerprint: hardwareProgramFingerprint(hardware.program) });
      delete hardware.pendingTransfer;
      record.draft.nextAction = checked.data.outcome === 'reported-success' ? 'Regarder ce qui s’allume sur la carte' : 'Revenir à la simulation, ou réessayer l’envoi avec MakeCode';
      this.appendVersionSnapshot(record, 'Connexion de la carte notée dans le carnet');
    }, expectedRevision);
  }
  /** Le jalon contient ensemble données, paramètres et modèle réellement calculé. */
  async trainDataLab(ownerId: string, id: string, expectedRevision?: number): Promise<ProjectRecord> {
    return this.update(ownerId, id, (record) => {
      const lab = record.draft.dataLab;
      if (record.kind !== 'data-lab' || !lab) throw invalid('Ce projet n’est pas un laboratoire de données.');
      const trained = trainModel(lab.dataset, lab.k);
      if (!trained.valid) throw invalid(trained.error.message);
      record.draft.dataLab = { ...lab, model: trained.value };
      record.draft.nextAction = 'Comparer la machine et ma règle sur les colis de test';
      this.appendVersionSnapshot(record, 'Machine entraînée sur mes exemples');
    }, expectedRevision);
  }
  /** Aucun résultat ni score de compétence n'est ajouté si l'évaluation est refusée. */
  async evaluateDataLab(ownerId: string, id: string, expectedRevision?: number): Promise<ProjectRecord> {
    return this.update(ownerId, id, (record) => {
      const lab = record.draft.dataLab;
      if (record.kind !== 'data-lab' || !lab) throw invalid('Ce projet n’est pas un laboratoire de données.');
      if (!lab.model) throw invalid('Entraîne d’abord la machine avec les colis exemples.');
      if (lab.k !== lab.model.k) throw invalid('Tu as changé le nombre de voisins. Entraîne à nouveau la machine avant de comparer.');
      if (lab.evaluations.length >= DATA_LAB_LIMITS.evaluations) throw invalid('Ce projet contient déjà 20 comparaisons, c’est le maximum. Télécharge une copie, puis commence un nouveau projet.');
      const evaluated = evaluateModel(lab.dataset, lab.model, lab.rule);
      if (!evaluated.valid) throw invalid(evaluated.error.message);
      record.draft.dataLab = {
        ...lab, evaluations: [...lab.evaluations, evaluated.value],
        seenFeatureKeys: [...new Set([...lab.seenFeatureKeys, ...lab.dataset.cards.map((card) => featureKey(card.features))])],
      };
      record.draft.nextAction = 'Regarder une erreur et dire ce que la machine ne sait pas faire';
      this.appendVersionSnapshot(record, 'Ma règle et la machine comparées sur les mêmes colis de test');
    }, expectedRevision);
  }
  private appendVersionSnapshot(record: ProjectRecord, reason: string, versionId?: string): void {
    this.keepDataLabExposure(record, record.draft);
    const now = this.now();
    const version = { id: versionId ?? this.randomId(), parentId: record.currentVersionId, draft: clone(record.draft), reason, createdAt: now };
    record.versions.push(version);
    record.currentVersionId = version.id;
    record.savedAt = now;
  }
  /** Revenir à une ancienne production n'efface pas le fait d'avoir déjà rencontré un exemple. */
  private keepDataLabExposure(record: ProjectRecord, next: ProjectDraft): void {
    if (record.kind !== 'data-lab' || !next.dataLab) return;
    const previous = [record.draft, ...record.versions.map((version) => version.draft)].flatMap((draft) => draft.dataLab ? [draft.dataLab] : []);
    const seen = new Set(next.dataLab.seenFeatureKeys);
    let generation = next.dataLab.generation;
    for (const lab of [...previous, next.dataLab]) {
      generation = Math.max(generation, lab.generation);
      for (const key of lab.seenFeatureKeys) seen.add(key);
      for (const card of lab.dataset.cards) seen.add(featureKey(card.features));
      for (const evaluation of lab.evaluations) for (const card of [...evaluation.modelSnapshot.training, ...evaluation.testCards]) seen.add(featureKey(card.features));
    }
    next.dataLab = { ...next.dataLab, seenFeatureKeys: [...seen], generation };
  }
  async startEchoVariant(ownerId: string, sourceId: string, expectedDueAt: string, input: CreateProjectInput): Promise<ProjectRecord> {
    const next = this.newProject(ownerId, input);
    next.versions[0].reason = 'Nouvelle version du défi, avec le programme d’un ancien projet';
    return this.transaction('readwrite', async (records, tombstones) => {
      const source = await this.load(ownerId, sourceId, records, tombstones);
      const echo = source.draft.echo;
      if (!echo || echo.dueAt !== expectedDueAt) throw new ProjectStorageError('conflict', 'Ce rappel a changé. Recharge la page pour le voir.');
      if (echo.followupProjectId) return this.load(ownerId, echo.followupProjectId, records, tombstones);
      if (echo.completedAt) throw new ProjectStorageError('conflict', 'Ce rappel est déjà terminé.');
      if (new Date(echo.dueAt).getTime() > new Date(this.now()).getTime()) throw new ProjectStorageError('conflict', 'Ce rappel est prévu pour un autre jour. Reviens à la date prévue.');
      const created = await this.insert(ownerId, next, records, tombstones);
      const now = this.now();
      source.draft.echo = { ...echo, completedAt: now, report: 'Rappel ouvert dans un nouveau projet. Explique avec tes mots ce que tu as compris.', followupProjectId: created.id };
      source.savedAt = now;
      source.updatedAt = now;
      source.revision += 1;
      await this.put(records, source);
      return created;
    });
  }
  private async update(ownerId: string, id: string, mutate: (record: ProjectRecord) => void | false, expectedRevision?: number): Promise<ProjectRecord> {
    return this.transaction('readwrite', async (records, tombstones) => {
      const record = await this.load(ownerId, id, records, tombstones);
      if (expectedRevision !== undefined && record.revision !== expectedRevision) throw changedElsewhere(record);
      if (mutate(record) === false) return record;
      record.revision += 1;
      record.updatedAt = this.now();
      return this.put(records, record);
    });
  }
  async saveDraft(ownerId: string, id: string, draft: ProjectDraft, expectedRevision?: number): Promise<ProjectRecord> {
    const validated = validateDraft(draft);
    return this.update(ownerId, id, (record) => {
      if (expectedRevision !== undefined && record.revision !== expectedRevision) throw changedElsewhere(record);
      if (record.kind === 'data-lab' && record.draft.dataLab && validated.dataLab) {
        if (JSON.stringify(validated.dataLab.model) !== JSON.stringify(record.draft.dataLab.model) || JSON.stringify(validated.dataLab.evaluations) !== JSON.stringify(record.draft.dataLab.evaluations)) throw new ProjectStorageError('conflict', 'La machine ou ses résultats ont changé dans un autre onglet. Recharge la page avant de modifier les exemples.');
        this.keepDataLabExposure(record, validated);
      }
      if (record.kind === 'hardware' && record.draft.hardware && validated.hardware) {
        for (const key of ['simulations', 'measurements', 'transferReports'] as const) {
          if (JSON.stringify(validated.hardware[key]) !== JSON.stringify(record.draft.hardware[key])) throw new ProjectStorageError('conflict', 'Ton carnet a changé dans un autre onglet. Recharge la page avant de modifier le programme.');
        }
      }
      if (record.kind === 'journey' && record.draft.journey && validated.journey) {
        for (const key of ['stage', 'outcome', 'milestones', 'sessions', 'feedback', 'comparisons', 'tests', 'exports'] as const) {
          if (JSON.stringify(validated.journey[key]) !== JSON.stringify(record.draft.journey[key])) throw new ProjectStorageError('conflict', JOURNEY_CHANGED);
        }
      }
      record.draft = validated;
      record.savedAt = this.now();
    });
  }
  async createVersion(ownerId: string, id: string, reason: string, expectedRevision?: number): Promise<ProjectRecord> {
    return this.update(ownerId, id, (record) => {
      const version = { id: this.randomId(), parentId: record.currentVersionId, draft: clone(record.draft), reason, createdAt: this.now() };
      record.versions.push(version);
      record.currentVersionId = version.id;
    }, expectedRevision);
  }
  async restoreVersion(ownerId: string, id: string, versionId: string, expectedRevision?: number): Promise<ProjectRecord> {
    return this.update(ownerId, id, (record) => {
      const original = record.versions.find((version) => version.id === versionId);
      if (!original) throw invalid('Cette version n’est plus dans le projet. Choisis-en une autre.');
      let restoredDraft = clone(original.draft);
      if (record.kind === 'data-lab' && restoredDraft.dataLab && record.draft.dataLab) {
        restoredDraft.dataLab.evaluations = clone(record.draft.dataLab.evaluations);
        this.keepDataLabExposure(record, restoredDraft);
      }
      if (record.kind === 'hardware' && restoredDraft.hardware && record.draft.hardware) {
        for (const key of ['simulations', 'measurements', 'transferReports'] as const) {
          Object.assign(restoredDraft.hardware, { [key]: clone(record.draft.hardware[key]) });
        }
      }
      if (record.kind === 'journey' && restoredDraft.journey && record.draft.journey) {
        const { artifact, rehearsal } = restoredDraft.journey;
        const overwritten = (value: JourneyDraft) => JSON.stringify([value.artifact, value.rehearsal]);
        const current = overwritten(record.draft.journey);
        if (current !== overwritten(restoredDraft.journey) && !record.versions.some(v => overwritten(v.draft.journey!) === current)) {
          this.appendVersionSnapshot(record, 'Réalisation gardée avant la reprise');
        }
        restoredDraft = clone(record.draft);
        const journey = restoredDraft.journey!;
        journey.artifact = artifact;
        if (rehearsal) journey.rehearsal = rehearsal;
        else delete journey.rehearsal;
        if (!rehearsal && journey.presentationSelection) delete journey.presentationSelection.includeCurrentRehearsal;
      }
      const version = { id: this.randomId(), parentId: record.currentVersionId, restoredFromId: original.id, draft: restoredDraft, reason: 'Copie d’une ancienne version', createdAt: this.now() };
      record.versions.push(version);
      record.currentVersionId = version.id;
      record.draft = clone(restoredDraft);
      record.savedAt = this.now();
    }, expectedRevision);
  }
  async recordTrial(ownerId: string, id: string, input: TrialInput, expectedRevision?: number): Promise<ProjectRecord> {
    return this.update(ownerId, id, (record) => { record.trials.push({ ...clone(input), id: this.randomId(), createdAt: this.now(), provenance: 'local' }); }, expectedRevision);
  }
  async recordObservation(ownerId: string, id: string, input: ObservationInput, expectedRevision?: number): Promise<ProjectRecord> {
    return this.update(ownerId, id, (record) => {
      // P1 garde une explication à discuter ; sa présence ne certifie aucune acquisition.
      record.observations.push({ ...clone(input), id: this.randomId(), createdAt: this.now(), provenance: 'local', credit: false });
    }, expectedRevision);
  }
  async recordJourneyExplanation(ownerId: string, id: string, expectedRevision?: number): Promise<ProjectRecord> {
    return this.update(ownerId, id, record => {
      const journey = this.journey(record);
      if (!record.draft.explanation.trim()) throw invalid('Écris ou dicte ton explication.');
      const { result, saved } = familyExplanation(record);
      if (saved) return false;
      this.appendVersionSnapshot(record, 'Explication de ma démarche');
      const choice = journey.familyExplanation;
      record.observations.push({ id: this.randomId(), versionId: record.currentVersionId, competenceId: choice?.topic ?? 'story',
        ...(choice?.helpContributionId && { helpContributionId: choice.helpContributionId }), context: record.draft.entrySource,
        taskType: 'explanation', result, aids: [...record.draft.aids], author: 'child', createdAt: this.now(), provenance: 'local', credit: false });
    }, expectedRevision);
  }
  async addContribution(ownerId: string, id: string, input: ContributionInput, expectedRevision?: number): Promise<ProjectRecord> {
    return this.update(ownerId, id, (record) => { record.contributions.push({ ...clone(input), id: this.randomId(), createdAt: this.now(), provenance: 'local' }); }, expectedRevision);
  }
  async exportProject(ownerId: string, id: string, selection: ProjectExportSelection = {}): Promise<string> {
    const record = await this.getProject(ownerId, id);
    if (!record) throw new ProjectStorageError('not-found', 'Ce projet n’est pas dans ton profil. Il a peut-être été supprimé.');
    return this.serializeProject(record, selection);
  }
  async exportJourneyDraft(ownerId: string, base: ProjectRecord, draft: ProjectDraft): Promise<string> {
    if (base.kind !== 'journey' || base.ownerId !== ownerId) throw invalid('Choisis un carnet de ce profil.');
    await this.transaction('readonly', async (records, tombstones) => {
      await this.assertOwner(ownerId, tombstones);
      const live = await request(records.get(base.id)) as ProjectRecord | undefined;
      if (live && (live.ownerId !== ownerId || live.kind !== 'journey' || live.createdAt !== base.createdAt)) throw invalid('Choisis un carnet de ce profil.');
      if (!live) {
        const deletion = await request(tombstones.get(marker('project', base.id)));
        if (!deletion || (deletion.ownerId && deletion.ownerId !== ownerId)) throw invalid('Choisis un carnet de ce profil.');
      }
    });
    return this.serializeProject(validateProject({ ...base, draft }), {});
  }
  private serializeProject(record: ProjectRecord, selection: ProjectExportSelection): string {
    const select = <T extends { id: string }>(items: T[], ids?: string[]) => {
      if (ids?.some((selected) => !items.some((item) => item.id === selected))) throw invalid('Une partie que tu as choisie n’est plus dans le projet. Refais ton choix.');
      return ids ? items.filter((item) => ids.includes(item.id)) : items;
    };
    const versions = select(record.versions, selection.versionIds);
    if (record.kind === 'journey' && versions.length !== record.versions.length) throw invalid('La copie d’un carnet contient toutes ses versions. Pour en montrer seulement une partie, utilise la présentation.');
    if (!versions.some((version) => version.id === record.currentVersionId)) throw invalid('Garde aussi la dernière version dans ta copie.');
    const versionIds = new Set(versions.map((version) => version.id));
    const trials = select(record.trials, selection.trialIds).filter((trial) => versionIds.has(trial.versionId));
    const trialIds = new Set(trials.map((trial) => trial.id));
    const observations = select(record.observations, selection.observationIds).filter((item) => versionIds.has(item.versionId) && (!item.trialId || trialIds.has(item.trialId)));
    const contributions = select(record.contributions, selection.contributionIds);
    if (record.kind === 'journey' && (observations.length !== record.observations.length || contributions.length !== record.contributions.length)) throw invalid('La copie d’un carnet contient tout ce que tu y as noté. Pour choisir ce que tu montres, utilise la présentation.');
    for (const decision of [...record.delegationDecisions ?? [], ...record.authorizedDelegationDecisions ?? []]) {
      if (!versionIds.has(decision.sourceVersionId) || !versionIds.has(decision.versionId) || (decision.decision !== 'rejected' && (!versionIds.has(decision.beforeVersionId) || !trialIds.has(decision.trialId) || !contributions.some((item) => item.id === decision.contributionId)))) throw invalid('Cette copie doit garder les versions et les essais liés à l’aide de l’IA. Coche « Mettre toutes mes versions dans la copie », puis réessaie.');
    }
    const { ownerId: _ownerId, rehearsalNumber: _rehearsalNumber, notebookNumber: _notebookNumber, legacyKey: _legacyKey, legacyEnrichedAtRevision: _legacyEnrichedAtRevision, ...exported } = record;
    const portableDraft = (draft: ProjectDraft): ProjectDraft => {
      const portable = clone(draft);
      if (portable.echo) {
        const { followupProjectId: _followupProjectId, ...echo } = portable.echo;
        portable.echo = echo;
      }
      if (portable.journey?.presentationSelection) {
        portable.journey.presentationSelection.observationIds = portable.journey.presentationSelection.observationIds.filter((id) => observations.some((item) => item.id === id));
        portable.journey.presentationSelection.contributionIds = portable.journey.presentationSelection.contributionIds.filter((id) => contributions.some((item) => item.id === id));
      }
      return portable;
    };
    const envelope = {
      format: PROJECT_EXPORT_FORMAT, version: projectExportVersion({ ...record, versions }), exportedAt: this.now(),
      project: { ...exported, draft: portableDraft(exported.draft), versions: versions.map((version) => ({ ...version, draft: portableDraft(version.draft), parentId: version.parentId && versionIds.has(version.parentId) ? version.parentId : null, ...(version.restoredFromId && !versionIds.has(version.restoredFromId) ? { restoredFromId: undefined } : {}) })), trials, observations, contributions },
    };
    // JSON élimine seulement les champs optionnels explicitement omis ci-dessus.
    const output = JSON.stringify(envelope);
    parseProjectExport(output);
    return output;
  }
  async importProject(ownerId: string, text: string): Promise<ProjectRecord> {
    // Toute validation précède l'ouverture de la transaction d'écriture.
    const envelope = parseProjectExport(text, DAMAGED_COPY);
    const input = envelope.project;
    const remapped = new Map<string, string>();
    // Journey links are scoped to this copy. Only observations are also indexed across projects.
    const observationIds = new Set(input.observations.map(item => item.id));
    const remap = (id: string) => {
      if (!remapped.has(id)) {
        const shortId = 'j' + remapped.size.toString(36);
        remapped.set(id, input.kind === 'journey' && !observationIds.has(id)
          ? (shortId === id ? 'k' + shortId.slice(1) : shortId) : this.randomId());
      }
      return remapped.get(id)!;
    };
    const now = this.now();
    const importedDraft = (draft: ProjectDraft): ProjectDraft => {
      const imported = clone(draft);
      if (imported.echo) {
        const { followupProjectId: _followupProjectId, ...echo } = imported.echo;
        imported.echo = echo;
      }
      if (imported.hardware) {
        imported.hardware.simulations = imported.hardware.simulations.map((item) => ({ ...item, id: remap(item.id), provenance: 'external-history' }));
        imported.hardware.measurements = imported.hardware.measurements.map((item) => ({ ...item, id: remap(item.id), provenance: 'external-history', author: 'external' }));
        imported.hardware.transferReports = imported.hardware.transferReports.map((item) => ({ ...item, id: remap(item.id), provenance: 'external-history', author: 'external' }));
      }
      if (imported.journey) {
        const journey = imported.journey;
        if (journey.rehearsal?.role === 'direct') journey.rehearsal.provenance = 'external-history';
        if (journey.rehearsal?.previousTake) journey.rehearsal.previousTake.provenance = 'external-history';
        if (journey.familyExplanation?.helpContributionId) journey.familyExplanation.helpContributionId = remap(journey.familyExplanation.helpContributionId);
        journey.milestones = journey.milestones.map((item) => ({ ...item, id: remap(item.id) }));
        if (journey.pendingPlan) journey.pendingPlan.milestones = journey.pendingPlan.milestones.map((item) => ({ ...item, id: remap(item.id) }));
        journey.sessions = journey.sessions.map((item) => ({ ...item, id: remap(item.id), versionId: remap(item.versionId), provenance: 'external-history' }));
        journey.tests = journey.tests.map((item) => ({ ...item, id: remap(item.id), versionId: remap(item.versionId), provenance: 'external-history' }));
        journey.feedback = journey.feedback.map((item) => ({ ...item, id: remap(item.id), receivedVersionId: remap(item.receivedVersionId), provenance: 'external-history', author: 'external', ...(item.decision ? { decision: { ...item.decision, versionId: remap(item.decision.versionId) } } : {}) }));
        const remapComparison = (item: JourneyComparisonInput): JourneyComparisonInput => ({ ...item, solutions: item.solutions.map((solution) => ({ ...solution, id: remap(solution.id) })), chosenSolutionId: item.chosenSolutionId ? remap(item.chosenSolutionId) : '' });
        journey.comparisons = journey.comparisons.map((item) => ({ ...item, ...remapComparison(item), id: remap(item.id), versionId: remap(item.versionId), provenance: 'external-history' }));
        if (journey.pendingComparison) journey.pendingComparison = remapComparison(journey.pendingComparison);
        if (journey.pendingDecision) journey.pendingDecision.feedbackId = remap(journey.pendingDecision.feedbackId);
        if (journey.presentationSelection?.rehearsalVersionIds) journey.presentationSelection.rehearsalVersionIds = journey.presentationSelection.rehearsalVersionIds.map(remap);
        if (journey.presentationSelection) for (const key of ['versionIds', 'testIds', 'observationIds', 'contributionIds'] as const) journey.presentationSelection[key] = journey.presentationSelection[key].map(remap);
        if (journey.exports) journey.exports = journey.exports.map((item) => ({ ...item, id: remap(item.id), provenance: 'external-history', selection: { ...item.selection, ...(item.selection.rehearsalVersionIds && { rehearsalVersionIds: item.selection.rehearsalVersionIds.map(remap) }), versionIds: item.selection.versionIds.map(remap), testIds: item.selection.testIds.map(remap), observationIds: item.selection.observationIds.map(remap), contributionIds: item.selection.contributionIds.map(remap) } }));
      }
      return imported;
    };
    const record: ProjectRecord = {
      ...input, draft: importedDraft(input.draft), importedFromFile: true, id: 'pending', ownerId, revision: 0, createdAt: now, updatedAt: now, savedAt: now,
      currentVersionId: remap(input.currentVersionId),
      versions: input.versions.map((version) => ({ ...version, draft: importedDraft(version.draft), id: remap(version.id), parentId: version.parentId ? remap(version.parentId) : null, ...(version.restoredFromId ? { restoredFromId: remap(version.restoredFromId) } : {}) })),
      trials: input.trials.map((trial) => ({ ...trial, id: remap(trial.id), versionId: remap(trial.versionId), provenance: 'external-history' })),
      observations: input.observations.map((observation) => ({ ...observation, ...(observation.helpContributionId && { helpContributionId: remap(observation.helpContributionId) }), id: remap(observation.id), versionId: remap(observation.versionId), ...(observation.trialId ? { trialId: remap(observation.trialId) } : {}), provenance: 'external-history', author: 'external', credit: false })),
      contributions: input.contributions.map((contribution) => ({ ...contribution, id: remap(contribution.id), ...(contribution.versionId ? { versionId: remap(contribution.versionId) } : {}), ...(contribution.trialId ? { trialId: remap(contribution.trialId) } : {}), provenance: 'external-history' })),
      ...(input.delegationDecisions ? { delegationDecisions: input.delegationDecisions.map((decision) => ({
        ...decision, id: remap(decision.id), requestId: remap(decision.requestId), sourceVersionId: remap(decision.sourceVersionId), versionId: remap(decision.versionId),
        ...(decision.decision !== 'rejected' ? { beforeVersionId: remap(decision.beforeVersionId), trialId: remap(decision.trialId), contributionId: remap(decision.contributionId) } : {}),
        provenance: 'external-history' as const,
      })) } : {}),
      ...(input.authorizedDelegationDecisions ? { authorizedDelegationDecisions: input.authorizedDelegationDecisions.map(decision => ({
        ...decision, id: remap(decision.id), requestId: remap(decision.requestId), sourceVersionId: remap(decision.sourceVersionId),
        beforeVersionId: remap(decision.beforeVersionId), versionId: remap(decision.versionId), trialId: remap(decision.trialId), contributionId: remap(decision.contributionId),
        provenance: 'external-history' as const,
        // Original signed scalar payload stays unchanged. No signature, trust,
        // active capability or local consumption is imported from this history.
        receipt: { ...decision.receipt, verification: 'historical-unverified' as const },
      })) } : {}),
    };
    validateProject(record);
    return this.transaction('readwrite', (records, tombstones) => this.insert(ownerId, record, records, tombstones));
  }
  async deleteProject(ownerId: string, id: string): Promise<void> {
    await this.transaction('readwrite', async (records, tombstones) => {
      const record = await this.load(ownerId, id, records, tombstones);
      await request(tombstones.put({ key: marker('project', id), ownerId, deletedAt: this.now() }));
      if (record.legacyKey) await request(tombstones.put({ key: marker('legacy', ownerId, record.legacyKey), deletedAt: this.now() }));
      await request(records.delete(id));
    });
    clearJourneyRecovery({ ownerId, id });
  }
  suppressOwner(ownerId: string): void { this.suppressedOwners.add(ownerId); clearPendingJourneyDrafts(ownerId); }
  /** false : aucune purge confirmée, donc aucun acquittement de la demande n'est permis. */
  async deleteOwner(ownerId: string, cleanupToken?: string): Promise<boolean> {
    if (cleanupToken && !isCurrentProfileCleanup(ownerId, cleanupToken)) return false;
    this.suppressOwner(ownerId);
    return this.transaction('readwrite', async (records, tombstones) => {
      if (cleanupToken && !isCurrentProfileCleanup(ownerId, cleanupToken)) return false;
      await request(tombstones.delete(marker('rehearsals', ownerId)));
      await request(tombstones.delete(marker('notebooks', ownerId)));
      await request(tombstones.put({ key: marker('owner', ownerId), deletedAt: this.now() }));
      const owned = await request(records.index('ownerId').getAll(ownerId)) as ProjectRecord[];
      for (const record of owned) {
        await request(tombstones.put({ key: marker('project', record.id), deletedAt: this.now() }));
        await request(records.delete(record.id));
      }
      return true;
    });
  }
  /** Réouverture explicitement demandée (fichier/coffre/démo), jamais par une synchronisation ordinaire. */
  async reactivateOwner(ownerId: string, token: string, clearExisting = false): Promise<void> {
    const changed = await this.transaction('readwrite', async (records, tombstones) => {
      if (profileCleanupBlocksRestore(ownerId)) throw new ProjectStorageError('storage', 'La suppression précédente reste en attente.');
      const acknowledgement = marker('reactivated', ownerId, token);
      // Une intention locale non effacée après confirmation ne purge pas des créations plus récentes.
      if (await request(tombstones.get(acknowledgement))) return false;
      if (clearExisting || this.suppressedOwners.has(ownerId) || await request(tombstones.get(marker('owner', ownerId)))) {
        await request(tombstones.delete(marker('rehearsals', ownerId)));
        await request(tombstones.delete(marker('notebooks', ownerId)));
        const owned = await request(records.index('ownerId').getAll(ownerId)) as ProjectRecord[];
        for (const record of owned) {
          await request(tombstones.put({ key: marker('project', record.id), deletedAt: this.now() }));
          await request(records.delete(record.id));
        }
      }
      await request(tombstones.delete(marker('owner', ownerId)));
      await request(tombstones.put({ key: acknowledgement, completedAt: this.now() }));
      return true;
    });
    if (changed) this.suppressedOwners.delete(ownerId);
  }
  async deleteAllProjects(ownerIds: readonly string[] = []): Promise<void> {
    if (ownerIds.length > 1000 || ownerIds.some((id) => !id || id.length > 160)) throw invalid('Liste de profils invalide.');
    const owners = await this.transaction('readwrite', async (records, tombstones) => {
      const all = await request(records.getAll()) as ProjectRecord[];
      const allOwners = [...new Set([...ownerIds, ...all.map((record) => record.ownerId)])];
      for (const ownerId of allOwners) {
        await request(tombstones.delete(marker('rehearsals', ownerId)));
        await request(tombstones.delete(marker('notebooks', ownerId)));
        await request(tombstones.put({ key: marker('owner', ownerId), deletedAt: this.now() }));
      }
      for (const record of all) {
        await request(tombstones.put({ key: marker('project', record.id), deletedAt: this.now() }));
      }
      await request(records.clear());
      return allOwners;
    });
    for (const owner of owners) this.suppressOwner(owner);
  }
  async migrateStudioPostcards(
    ownerId: string,
    cards: readonly StudioCreationPostcard[],
    croquisParCarte: Readonly<Record<string, string[]>> = {},
  ): Promise<ProjectRecord[]> {
    if (cards.length > PROJECT_LIMITS.projectsPerOwner) throw invalid('Trop de cartes à migrer en une fois.');
    const { migrated, skipped } = await this.transaction('readwrite', async (records, tombstones) => {
      await this.assertOwner(ownerId, tombstones);
      const existing = await request(records.index('ownerId').getAll(ownerId)) as ProjectRecord[];
      const byLegacyKey = new Map(existing.map((record) => [record.legacyKey, record]));
      const migrated: ProjectRecord[] = [];
      let skipped = 0;
      for (const card of cards) {
        try {
          if (!card || typeof card.postcardId !== 'string' || !Array.isArray(card.appliedDirectionActions)) throw invalid('Carte de Studio illisible.');
          const key = card.postcardId;
          if (await request(tombstones.get(marker('legacy', ownerId, key)))) continue;
          const extras = {
            ...(card.creationTitleFr ? { creationTitleFr: card.creationTitleFr } : {}),
            ...(card.adaptationReelFr ? { adaptationReelFr: card.adaptationReelFr } : {}),
            ...(typeof card.projectTextFr === 'string' ? { projectTextFr: card.projectTextFr } : {}),
            ...(card.rejectedDetailFr ? { rejectedDetailFr: card.rejectedDetailFr } : {}),
            ...(Array.isArray(card.reviewedChoicesFr) && card.reviewedChoicesFr.every(detail => typeof detail === 'string')
              ? { reviewedChoicesFr: card.reviewedChoicesFr } : {}),
            ...(Array.isArray(croquisParCarte[key]) && croquisParCarte[key].length ? { croquis: croquisParCarte[key] } : {}),
          };
          const previous = byLegacyKey.get(key);
          if (previous) {
            const historical = previous.draft.historical;
            // Compléter la copie initiale sans réécrire un projet déjà modifié.
            const lastAutomaticRevision = previous.legacyEnrichedAtRevision ?? 0;
            if (previous.revision !== lastAutomaticRevision || previous.versions.length !== 1 || !historical) continue;
            const supplement = Object.fromEntries(Object.entries(extras).filter(([field]) => !Object.hasOwn(historical, field)));
            if (!Object.keys(supplement).length) continue;
            const draft = { ...previous.draft, historical: { ...historical, ...supplement } };
            const revision = previous.revision + 1;
            const updated = validateProject({
              ...previous,
              title: previous.title === card.workshopTitleFr ? (draft.historical.creationTitleFr ?? previous.title) : previous.title,
              draft,
              revision,
              legacyEnrichedAtRevision: revision,
              versions: [{ ...previous.versions[0], draft: clone(draft) }],
            });
            await request(records.put(updated));
            migrated.push(clone(updated));
            byLegacyKey.set(key, updated);
            continue;
          }
          const draft: ProjectDraft = {
            program: null, scene: null, phase: 'historical', entrySource: 'studio',
            brief: { destination: '', constraint: '', success: '' }, prediction: '', explanation: '', aids: [],
            nextAction: 'Relire cette ancienne création', selectedBlockId: null, echo: null,
            historical: { brief: card.directorBriefFr, concept: card.finalAssembledConceptFr, selectedSketch: card.selectedSketchId, actions: [...card.appliedDirectionActions], ...extras },
          };
          const now = this.now();
          const versionId = this.randomId();
          const record: ProjectRecord = {
            id: 'pending', ownerId, title: card.creationTitleFr || card.workshopTitleFr, activityId: card.workshopId, contentVersion: 'legacy-postcard-1', status: 'historical', revision: 0,
            currentVersionId: versionId, draft, savedAt: now, createdAt: card.createdAtIso, updatedAt: now, legacyKey: key,
            versions: [{ id: versionId, parentId: null, draft: clone(draft), reason: 'Ancienne création, sans programme ni essai', createdAt: card.createdAtIso }],
            trials: [], observations: [], contributions: [],
          };
          const inserted = await this.insert(ownerId, record, records, tombstones);
          migrated.push(inserted);
          byLegacyKey.set(key, inserted);
        } catch (error) {
          if (!(error instanceof ProjectStorageError) || error.code !== 'invalid') throw error;
          skipped += 1;
        }
      }
      return { migrated, skipped };
    });
    if (skipped > 0) throw invalid('Certaines anciennes créations n’ont pas pu être copiées ici. Elles restent dans « Mon carnet de créations ».');
    return migrated;
  }
}

export const projectRepository = new ProjectRepository();
export const listProjects = projectRepository.listProjects.bind(projectRepository);
export const getProject = projectRepository.getProject.bind(projectRepository);
export const createProject = projectRepository.createProject.bind(projectRepository);
export const createDataLabProject = projectRepository.createDataLabProject.bind(projectRepository);
export const createHardwareProject = projectRepository.createHardwareProject.bind(projectRepository);
export const createJourneyProject = projectRepository.createJourneyProject.bind(projectRepository);
export const acceptDelegation = projectRepository.acceptDelegation.bind(projectRepository);
export const acceptAuthorizedDelegation = projectRepository.acceptAuthorizedDelegation.bind(projectRepository);
export const rejectDelegation = projectRepository.rejectDelegation.bind(projectRepository);
export const promoteCuriosity = projectRepository.promoteCuriosity.bind(projectRepository);
export const setJourneyPlan = projectRepository.setJourneyPlan.bind(projectRepository);
export const setJourneyStage = projectRepository.setJourneyStage.bind(projectRepository);
export const recordJourneyExplanation = projectRepository.recordJourneyExplanation.bind(projectRepository);
export const recordJourneySession = projectRepository.recordJourneySession.bind(projectRepository);
export const recordJourneyTest = projectRepository.recordJourneyTest.bind(projectRepository);
export const recordJourneyFeedback = projectRepository.recordJourneyFeedback.bind(projectRepository);
export const decideJourneyFeedback = projectRepository.decideJourneyFeedback.bind(projectRepository);
export const recordJourneyComparison = projectRepository.recordJourneyComparison.bind(projectRepository);
export const recordJourneyExport = projectRepository.recordJourneyExport.bind(projectRepository);
export const runHardwareSimulation = projectRepository.runHardwareSimulation.bind(projectRepository);
export const recordHardwareMeasurement = projectRepository.recordHardwareMeasurement.bind(projectRepository);
export const recordHardwareTransfer = projectRepository.recordHardwareTransfer.bind(projectRepository);
export const trainDataLab = projectRepository.trainDataLab.bind(projectRepository);
export const evaluateDataLab = projectRepository.evaluateDataLab.bind(projectRepository);
export const startEchoVariant = projectRepository.startEchoVariant.bind(projectRepository);
export const saveDraft = projectRepository.saveDraft.bind(projectRepository);
export const createVersion = projectRepository.createVersion.bind(projectRepository);
export const restoreVersion = projectRepository.restoreVersion.bind(projectRepository);
export const recordTrial = projectRepository.recordTrial.bind(projectRepository);
export const recordObservation = projectRepository.recordObservation.bind(projectRepository);
export const addContribution = projectRepository.addContribution.bind(projectRepository);
export const recoverJourneyDraft = projectRepository.recoverJourneyDraft.bind(projectRepository);
export const exportJourneyDraft = projectRepository.exportJourneyDraft.bind(projectRepository);
export const exportProject = projectRepository.exportProject.bind(projectRepository);
export const importProject = projectRepository.importProject.bind(projectRepository);
export const deleteProject = projectRepository.deleteProject.bind(projectRepository);
export const deleteAllProjects = projectRepository.deleteAllProjects.bind(projectRepository);
export const migrateStudioPostcards = projectRepository.migrateStudioPostcards.bind(projectRepository);
