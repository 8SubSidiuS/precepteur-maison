'use client';

import { z } from 'zod';
import { SlicedHomeworkMissionSchema, type SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { parentAnswerKeySchema, type ParentAnswerKey } from '@/engines/parent-preparation/answer-key';
import {
  parentPreparationContentSchema, parentPreparationContextSchema, parentPreparationReplySchema,
  parentPreparationRequestSchema, parseParentPreparationReply,
  type ParentPreparationBinding, type ParentPreparationContent, type ParentPreparationContext,
  type ParentPreparationReply, type ParentPreparationRequest,
} from '@/engines/parent-preparation/contract';
import { buildParentPreparedMission } from './parentPreparationMission';
import { browserLocalStorage, CHILD_STORAGE_KEYS, childStorageKey } from './storageKeys';
import { reportStorageWriteDone, reportStorageWriteRefused } from './storageHealth';
import { useFamilyStore } from './useFamilyStore';
import { usePrecepteurStore } from './usePrecepteurStore';
import { isMissionStarted } from './soute';
import { withChildWritesSuspended } from './childStorage';
import { useToolDraftStore } from '@/ui/outils/useToolDraft';

/** Privé au parent, local uniquement. Hors CHILD_STORAGE_KEYS : ni coffre ni export enfant.
 * Le préfixe et suffixe suivent l'effacement existant de l'appareil et du profil. */
export const PARENT_PREPARATION_STORAGE_KEY = 'precepteur-parent-preparations-v1';
const MAX_DRAFTS = 20;
const MAX_VERSIONS = 10;
const MAX_PUBLICATIONS = 20;
const MAX_STORAGE_CHARS = 1_500_000;
const textId = z.string().min(1).max(160);
const revisionSchema = z.number().int().nonnegative();
export const parentPreparationProvenanceSchema = z.object({
  model: textId, promptVersion: textId, generatedAt: z.string().datetime().optional(),
}).strict();
export type ParentPreparationProvenance = z.infer<typeof parentPreparationProvenanceSchema>;
const reviewSchema = z.object({
  revision: revisionSchema, reason: z.string().trim().min(10).max(1000), at: z.string().datetime(),
  answerKeyValidated: z.boolean().default(false),
}).strict();
const versionSchema = z.object({
  revision: revisionSchema, context: parentPreparationContextSchema, content: parentPreparationContentSchema.nullable(),
  answerKey: parentAnswerKeySchema.nullable().default(null),
  provenance: parentPreparationProvenanceSchema.nullable(), review: reviewSchema.nullable(), at: z.string().datetime(),
}).strict();
const publicationSchema = z.object({
  revision: revisionSchema, missionId: textId, status: z.enum(['pending', 'published', 'withdrawn']),
  at: z.string().datetime(), review: reviewSchema, mission: SlicedHomeworkMissionSchema,
}).strict();
export const parentPreparationDraftSchema = z.object({
  id: textId, profileId: textId, revision: revisionSchema, context: parentPreparationContextSchema,
  content: parentPreparationContentSchema.nullable(), provenance: parentPreparationProvenanceSchema.nullable(),
  answerKey: parentAnswerKeySchema.nullable().default(null),
  review: reviewSchema.nullable(), pendingRequestId: textId.nullable(), lastReply: parentPreparationReplySchema.nullable(),
  createdAt: z.string().datetime(), updatedAt: z.string().datetime(),
  versions: z.array(versionSchema).max(MAX_VERSIONS), publications: z.array(publicationSchema).max(MAX_PUBLICATIONS),
}).strict();
export type ParentPreparationDraft = z.infer<typeof parentPreparationDraftSchema>;
const repositorySchema = z.object({ version: z.literal(1), drafts: z.array(parentPreparationDraftSchema).max(MAX_DRAFTS) }).strict();

export class ParentPreparationError extends Error {
  constructor(public readonly code: 'profile' | 'stale' | 'missing' | 'storage' | 'invalid' | 'review' | 'started' | 'limit', message: string) {
    super(message); this.name = 'ParentPreparationError';
  }
}
const fail = (code: ParentPreparationError['code'], message: string): never => { throw new ParentPreparationError(code, message); };
const now = () => new Date().toISOString();
const identifier = () => globalThis.crypto.randomUUID();
// La liaison de transport n'est valable que durant cette sélection de profil et cette page.
// Même un aller-retour vers le même enfant ne ressuscite pas une demande devenue obsolète.
const liveRequests = new Map<string, string>();
useFamilyStore.subscribe((state, previous) => {
  if (state.activeProfileId !== previous.activeProfileId) liveRequests.clear();
});

function assertProfile(profileId: string, requireActive = true): void {
  const family = useFamilyStore.getState();
  const profile = family.profiles.find(entry => entry.id === profileId);
  // Trois cas, trois phrases : « supprimé » affolait un parent qui avait seulement affiché un autre enfant, ou la démonstration.
  if (profile?.demo) fail('profile', 'La démonstration ne garde pas de brouillon. Affichez votre enfant, en haut de l’Espace Parents, pour en préparer un.');
  if (!profile) fail('profile', 'Ce profil n’est plus sur cet appareil. Choisissez un autre enfant, en haut de l’Espace Parents.');
  if (requireActive && family.activeProfileId !== profileId) fail('profile', 'Vous affichez maintenant un autre enfant. Rouvrez un de ses brouillons, ou revenez au premier enfant.');
}
function read(profileId: string, requireActive = true): ParentPreparationDraft[] {
  assertProfile(profileId, requireActive);
  try {
    const storage = browserLocalStorage();
    if (!storage) return fail('storage', 'Ce navigateur bloque l’enregistrement. Aucun brouillon ne peut être gardé sur cet appareil.');
    const raw = storage.getItem(childStorageKey(PARENT_PREPARATION_STORAGE_KEY, profileId));
    if (!raw) return [];
    if (raw.length > MAX_STORAGE_CHARS) return fail('storage', 'Les brouillons gardés sur cet appareil prennent trop de place pour être ouverts. Ils n’ont pas été effacés.');
    const parsed = repositorySchema.safeParse(JSON.parse(raw));
    if (!parsed.success || parsed.data.drafts.some(draft => draft.profileId !== profileId)) return fail('storage', 'Les brouillons gardés sur cet appareil sont illisibles. Ils n’ont pas été effacés.');
    return parsed.data.drafts;
  } catch (error) {
    if (error instanceof ParentPreparationError) throw error;
    return fail('storage', 'Les brouillons gardés sur cet appareil ne peuvent pas être lus. Ils n’ont pas été effacés.');
  }
}
function write(profileId: string, drafts: ParentPreparationDraft[], requireActive = true): void {
  assertProfile(profileId, requireActive);
  const data = repositorySchema.parse({ version: 1, drafts });
  const serialized = JSON.stringify(data);
  if (serialized.length > MAX_STORAGE_CHARS) fail('limit', 'Il n’y a plus de place pour ce brouillon. Téléchargez un ancien brouillon pour en garder une copie, puis supprimez-le.');
  const key = childStorageKey(PARENT_PREPARATION_STORAGE_KEY, profileId);
  try {
    const storage = browserLocalStorage();
    if (!storage) throw new Error('storage unavailable');
    storage.setItem(key, serialized);
    if (storage.getItem(key) !== serialized) throw new Error('write not confirmed');
    reportStorageWriteDone(key);
  } catch {
    reportStorageWriteRefused(key);
    fail('storage', 'L’enregistrement sur cet appareil a échoué. Le brouillon précédent est gardé. Rien ne confirme la publication.');
  }
}
function get(profileId: string, id: string, revision: number, requireActive = true): { drafts: ParentPreparationDraft[]; draft: ParentPreparationDraft } {
  const drafts = read(profileId, requireActive);
  const draft = drafts.find(entry => entry.id === id);
  if (!draft) return fail('missing', 'Ce brouillon n’existe plus.');
  if (draft.revision !== revision) return fail('stale', 'Le brouillon a changé. Relisez sa dernière version avant de poursuivre.');
  return { drafts, draft };
}
function save(profileId: string, drafts: ParentPreparationDraft[], draft: ParentPreparationDraft, requireActive = true): ParentPreparationDraft {
  const validated = parentPreparationDraftSchema.parse({ ...draft, updatedAt: now() });
  write(profileId, drafts.map(entry => entry.id === draft.id ? validated : entry), requireActive);
  return validated;
}
function nextVersion(draft: ParentPreparationDraft): ParentPreparationDraft {
  return {
    ...draft, revision: draft.revision + 1, review: null, pendingRequestId: null, lastReply: null,
    versions: [...draft.versions, { revision: draft.revision, context: draft.context, content: draft.content, answerKey: draft.answerKey, provenance: draft.provenance, review: draft.review, at: draft.updatedAt }].slice(-MAX_VERSIONS),
  };
}

/** Lecture seule : un autre onglet peut encore posséder la demande en cours. */
export function listParentPreparations(profileId: string): ParentPreparationDraft[] { return read(profileId); }
export function createParentPreparation(profileId: string, context: ParentPreparationContext): ParentPreparationDraft {
  const drafts = read(profileId);
  if (drafts.length >= MAX_DRAFTS) fail('limit', 'Vingt brouillons sont déjà gardés, c’est le maximum. Téléchargez un ancien brouillon pour en garder une copie, puis supprimez-le.');
  const draft: ParentPreparationDraft = {
    id: identifier(), profileId, revision: 0, context: parentPreparationContextSchema.parse(context), content: null,
    answerKey: null, provenance: null, review: null, pendingRequestId: null, lastReply: null, createdAt: now(), updatedAt: now(), versions: [], publications: [],
  };
  write(profileId, [draft, ...drafts]);
  return draft;
}
export function updateParentPreparation(profileId: string, id: string, revision: number, patch: { context?: ParentPreparationContext; content?: ParentPreparationContent; answerKey?: ParentAnswerKey | null }): ParentPreparationDraft {
  const { drafts, draft } = get(profileId, id, revision);
  const next = nextVersion(draft);
  if (patch.context) {
    next.context = parentPreparationContextSchema.parse(patch.context);
    next.content = null; next.provenance = null; next.answerKey = null;
  }
  if (patch.content) {
    next.content = parentPreparationContentSchema.parse(patch.content);
    // Une correction ne doit pas survivre à un déplacement ou une réécriture des consignes.
    if (JSON.stringify(next.content.steps.map(step => step.instruction)) !== JSON.stringify(draft.content?.steps.map(step => step.instruction))) next.answerKey = null;
  }
  if (patch.answerKey !== undefined) next.answerKey = patch.answerKey === null ? null : parentAnswerKeySchema.parse(patch.answerKey);
  if (next.answerKey && next.answerKey.steps.length !== next.content?.steps.length) return fail('invalid', 'Le corrigé doit décrire chacune des étapes du devoir.');
  return save(profileId, drafts, next);
}
export function beginParentPreparationRequest(profileId: string, id: string, revision: number): { draft: ParentPreparationDraft; request: ParentPreparationRequest } {
  const { drafts, draft } = get(profileId, id, revision);
  if (draft.context.schoolPolicy !== 'allowed') fail('invalid', 'La règle de l’enseignant ne permet pas d’envoyer cet énoncé à Claude. Vous pouvez préparer le devoir vous-même, page « Devoirs à préparer ».');
  const request = parentPreparationRequestSchema.parse({ requestId: identifier(), draftId: id, revision, context: draft.context });
  const saved = save(profileId, drafts, { ...draft, pendingRequestId: request.requestId, review: null, answerKey: null, lastReply: null });
  if (draft.pendingRequestId) liveRequests.delete(draft.pendingRequestId);
  liveRequests.set(request.requestId, profileId);
  return { draft: saved, request };
}
export function cancelParentPreparationRequest(profileId: string, binding: ParentPreparationBinding): ParentPreparationDraft {
  // Le nettoyage d'un écran démonté peut survenir après le changement de profil. Cette seule
  // opération est permise sur le profil précédent : elle ne modifie que sa demande exacte.
  const { drafts, draft } = get(profileId, binding.draftId, binding.revision, false);
  if (draft.pendingRequestId !== binding.requestId) return draft;
  liveRequests.delete(binding.requestId);
  return save(profileId, drafts, { ...draft, pendingRequestId: null }, false);
}
export function acceptParentPreparationReply(profileId: string, binding: ParentPreparationBinding, reply: ParentPreparationReply, provenance: ParentPreparationProvenance): ParentPreparationDraft {
  const { drafts, draft } = get(profileId, binding.draftId, binding.revision);
  if (draft.pendingRequestId !== binding.requestId || liveRequests.get(binding.requestId) !== profileId) return fail('stale', 'Cette réponse n’a pas été gardée : la demande a été arrêtée ou remplacée.');
  const parsed = parseParentPreparationReply(reply, draft.context);
  const next = nextVersion(draft);
  next.answerKey = null;
  next.lastReply = parsed;
  if (parsed.kind === 'draft') {
    next.content = parsed;
    next.provenance = parentPreparationProvenanceSchema.parse({ ...provenance, generatedAt: provenance.generatedAt ?? now() });
  }
  const saved = save(profileId, drafts, next);
  liveRequests.delete(binding.requestId);
  return saved;
}
export function reviewParentPreparation(profileId: string, id: string, revision: number, reason: string, answerKeyConfirmed = false): ParentPreparationDraft {
  const { drafts, draft } = get(profileId, id, revision);
  if (!draft.content || !draft.provenance || draft.pendingRequestId || draft.context.schoolPolicy !== 'allowed') return fail('review', 'Relisez un brouillon complet avant de valider.');
  if (draft.answerKey && draft.answerKey.steps.length !== draft.content.steps.length) return fail('review', 'Le corrigé ne correspond plus aux étapes du devoir.');
  const hasCorrection = draft.answerKey?.steps.some(rule => rule.kind !== 'self-check') ?? false;
  if (hasCorrection && !answerKeyConfirmed) return fail('review', 'Vérifiez explicitement les réponses et les unités du corrigé avant de valider.');
  const review = reviewSchema.safeParse({ revision, reason, at: now(), answerKeyValidated: hasCorrection && answerKeyConfirmed });
  if (!review.success) return fail('review', 'Expliquez votre vérification en au moins dix caractères.');
  return save(profileId, drafts, { ...draft, review: review.data });
}

function persistedMissionExists(profileId: string, missionId: string): boolean {
  try {
    const raw = browserLocalStorage()?.getItem(childStorageKey(CHILD_STORAGE_KEYS.progression, profileId));
    const data = raw ? JSON.parse(raw) : null;
    return Boolean(data?.state?.ferryHoldMissions?.some((mission: { missionId?: unknown }) => mission?.missionId === missionId));
  } catch { return false; }
}

function persistedMission(profileId: string, missionId: string): SlicedHomeworkMission | null {
  try {
    const raw = browserLocalStorage()?.getItem(childStorageKey(CHILD_STORAGE_KEYS.progression, profileId));
    const stored = raw ? JSON.parse(raw) : null;
    const mission = stored?.state?.ferryHoldMissions?.find((entry: { missionId?: unknown }) => entry?.missionId === missionId);
    const parsed = SlicedHomeworkMissionSchema.safeParse(mission);
    return parsed.success ? parsed.data : null;
  } catch { return null; }
}

/** Les notes privées peuvent évoluer ; tout le contenu donné à l'enfant doit rester identique. */
function publishedChildContent(mission: SlicedHomeworkMission): string {
  return JSON.stringify({
    title: mission.title, statement: mission.rawStatementText, subject: mission.subjectBridgeColor,
    steps: mission.steps.map(step => ({
      instruction: step.planAHighEnergy.instructionLine, starter: step.planAHighEnergy.preFilledStarter,
      bivouacInstruction: step.planBBivouac.instructionLine, bivouacStarter: step.planBBivouac.preFilledStarter,
      hints: step.parentReviewedHints ?? [],
    })),
  });
}

/**
 * Ajoute/remplace seulement le corrigé d'une publication choisie. Son identité, ses réponses,
 * ses étapes terminées et ses brouillons restent ceux de l'enfant, même s'il a déjà commencé.
 * Une interruption après l'écriture enfant peut se reprendre sur le même identifiant.
 */
export function applyParentPreparationAnswerKey(profileId: string, id: string, revision: number, missionId: string): {
  draft: ParentPreparationDraft; missionId: string; alreadyApplied: boolean;
} {
  let { drafts, draft } = get(profileId, id, revision);
  if (!draft.content || !draft.provenance || draft.review?.revision !== revision || draft.pendingRequestId || draft.context.schoolPolicy !== 'allowed') return fail('review', 'Validez la relecture de cette version avant d’appliquer le corrigé.');
  if (draft.answerKey?.steps.some(rule => rule.kind !== 'self-check') && !draft.review.answerKeyValidated) return fail('review', 'Validez le corrigé de cette version avant de l’appliquer.');
  const publication = draft.publications.find(entry => entry.missionId === missionId && entry.status !== 'withdrawn');
  if (!publication) return fail('missing', 'Cette publication a été retirée ou ne correspond pas au brouillon.');
  // Une mission uniquement en mémoire (stockage refusé) ne peut pas recevoir une correction durable.
  const storedMission = persistedMission(profileId, missionId);
  if (!storedMission) return fail('missing', 'Ce devoir n’est plus enregistré dans l’espace de cet enfant.');
  withChildWritesSuspended(() => { void usePrecepteurStore.persist.rehydrate(); });
  assertProfile(profileId);
  const state = usePrecepteurStore.getState();
  const mission = state.ferryHoldMissions.find(entry => entry.missionId === missionId);
  if (!mission || mission.sourceOrigin !== 'PARENT_CLAUDE_REVIEWED' || !mission.parentPreparation) return fail('missing', 'Ce devoir n’est plus disponible pour cette correction.');
  const projection = buildParentPreparedMission({
    missionId, context: draft.context, content: draft.content, model: draft.provenance.model, promptVersion: draft.provenance.promptVersion,
    reviewedAt: draft.review.at, revision, publishedAt: publication.at,
    answerKey: draft.answerKey, answerKeyValidated: draft.review.answerKeyValidated,
  });
  const expectedContent = publishedChildContent(projection);
  if ([publication.mission, storedMission, mission].some(candidate => publishedChildContent(candidate) !== expectedContent)) {
    return fail('invalid', 'Le contenu du devoir a changé. Donnez un nouveau devoir : sur un devoir déjà donné, on peut changer seulement le corrigé.');
  }
  const correctedMission = SlicedHomeworkMissionSchema.parse({
    ...mission,
    steps: mission.steps.map((step, index) => {
      const { parentAnswerRule: _previousRule, ...unchanged } = step;
      const rule = projection.steps[index].parentAnswerRule;
      return { ...unchanged, ...(rule ? { parentAnswerRule: rule } : {}) };
    }),
    parentPreparation: projection.parentPreparation,
  });
  const alreadyApplied = JSON.stringify(correctedMission) === JSON.stringify(mission);
  // Vérifie le dossier et sa révision une seconde fois après la relecture du store enfant.
  ({ drafts, draft } = get(profileId, id, revision));
  // Confirme que le journal parent est inscriptible avant de toucher à la mission enfant.
  draft = save(profileId, drafts, draft);
  // Écrite même si la mémoire la porte déjà : relue d'une écriture que le navigateur avait refusée, elle n'est pas sur le disque.
  usePrecepteurStore.setState({ ferryHoldMissions: state.ferryHoldMissions.map(entry => entry.missionId === missionId ? correctedMission : entry) });
  const durable = persistedMission(profileId, missionId);
  if (!durable || JSON.stringify(durable) !== JSON.stringify(correctedMission)) {
    // Le retour en arrière passe par l'écriture ordinaire : si le navigateur refuse encore, c'est l'état d'avant (et non le corrigé
    // refusé) que la mémoire de secours garde (`storageHealth`), et la prochaine relecture ne ressuscite pas le corrigé.
    usePrecepteurStore.setState({ ferryHoldMissions: state.ferryHoldMissions });
    return fail('storage', 'Le corrigé n’a pas pu être enregistré. Le travail de l’enfant est gardé. Libérez de la place sur cet appareil, puis réessayez.');
  }
  draft = save(profileId, drafts, {
    ...draft,
    publications: draft.publications.map(entry => entry.missionId === missionId
      ? { ...entry, revision, status: 'published', review: draft.review!, mission: correctedMission } : entry),
  });
  return { draft, missionId, alreadyApplied };
}

export function publishParentPreparation(profileId: string, id: string, revision: number): { draft: ParentPreparationDraft; missionId: string; alreadyPublished: boolean } {
  let { drafts, draft } = get(profileId, id, revision);
  if (!draft.content || !draft.provenance || draft.review?.revision !== revision || draft.pendingRequestId || draft.context.schoolPolicy !== 'allowed') return fail('review', 'Validez la relecture de cette version avant de donner le devoir.');
  if (draft.answerKey?.steps.some(rule => rule.kind !== 'self-check') && !draft.review.answerKeyValidated) return fail('review', 'Validez le corrigé de cette version avant de donner le devoir.');
  let publication = draft.publications.find(entry => entry.revision === revision && entry.status !== 'withdrawn');
  if (!publication) {
    if (draft.publications.length >= MAX_PUBLICATIONS) return fail('limit', 'Ce brouillon a déjà servi à 20 devoirs, le maximum. Créez un nouveau brouillon.');
    const missionId = `mission_custom_parent_${identifier()}`;
    const at = now();
    publication = { revision, missionId, status: 'pending', at, review: draft.review, mission: buildParentPreparedMission({
      missionId, context: draft.context, content: draft.content, model: draft.provenance.model, promptVersion: draft.provenance.promptVersion,
      reviewedAt: draft.review.at, revision, publishedAt: at,
      answerKey: draft.answerKey, answerKeyValidated: draft.review.answerKeyValidated,
    }) };
    // Intention durable avant la mission : une interruption permet de reprendre sans doublon.
    draft = save(profileId, drafts, { ...draft, publications: [...draft.publications, publication] });
    drafts = read(profileId);
  }
  assertProfile(profileId);
  void usePrecepteurStore.persist.rehydrate();
  const state = usePrecepteurStore.getState();
  const alreadyPublished = state.ferryHoldMissions.some(mission => mission.missionId === publication.missionId);
  if (!alreadyPublished) usePrecepteurStore.setState({ ferryHoldMissions: [publication.mission, ...state.ferryHoldMissions] });
  if (!persistedMissionExists(profileId, publication.missionId)) {
    if (!alreadyPublished) usePrecepteurStore.setState({ ferryHoldMissions: state.ferryHoldMissions });
    return fail('storage', 'La publication n’a pas pu être enregistrée. Libérez de la place sur cet appareil, puis réessayez.');
  }
  const published = { ...publication, status: 'published' as const };
  draft = save(profileId, drafts, { ...draft, publications: draft.publications.map(entry => entry.missionId === publication.missionId ? published : entry) });
  return { draft, missionId: publication.missionId, alreadyPublished };
}
export function restoreParentPreparationVersion(profileId: string, id: string, revision: number, versionRevision: number): ParentPreparationDraft {
  const { drafts, draft } = get(profileId, id, revision);
  const version = draft.versions.find(entry => entry.revision === versionRevision);
  if (!version) return fail('missing', 'Cette ancienne version n’est plus gardée sur cet appareil.');
  // Une restauration forme une nouvelle version à relire. Elle ne touche jamais une mission enfant.
  return save(profileId, drafts, { ...nextVersion(draft), context: version.context, content: version.content, answerKey: version.answerKey, provenance: version.provenance });
}
export function withdrawParentPreparationPublication(profileId: string, id: string, revision: number, missionId?: string): ParentPreparationDraft {
  const { drafts, draft } = get(profileId, id, revision);
  const publication = missionId ? draft.publications.find(entry => entry.missionId === missionId) : [...draft.publications].reverse().find(entry => entry.status !== 'withdrawn');
  if (!publication || publication.status === 'withdrawn') return draft;
  void usePrecepteurStore.persist.rehydrate();
  void useToolDraftStore.persist.rehydrate();
  const state = usePrecepteurStore.getState();
  const mission = state.ferryHoldMissions.find(entry => entry.missionId === publication.missionId);
  const hasDraft = Object.entries(useToolDraftStore.getState().drafts).some(([key, value]) => key.startsWith(`devoir/${publication.missionId}/`) && typeof value === 'string' && value.trim().length > 0);
  if (mission && (state.activeMissionId === mission.missionId || hasDraft || isMissionStarted(mission, state.completedStepsMap, state.flashValidationPassedMap))) return fail('started', 'L’enfant a déjà commencé ce devoir : il reste dans sa liste. Pour le changer, donnez un nouveau devoir après relecture.');
  if (mission) state.removeHomeworkMission(mission.missionId);
  if (persistedMissionExists(profileId, publication.missionId)) return fail('storage', 'Rien ne confirme que le devoir a été retiré de cet appareil. Réessayez.');
  return save(profileId, drafts, { ...draft, publications: draft.publications.map(entry => entry.missionId === publication.missionId ? { ...entry, status: 'withdrawn' } : entry) });
}
export function deleteParentPreparation(profileId: string, id: string, revision: number): void {
  const { drafts } = get(profileId, id, revision);
  // Les missions déjà publiées appartiennent à l'enfant ; seul le dossier privé parent est supprimé.
  write(profileId, drafts.filter(entry => entry.id !== id));
}
export function exportParentPreparation(profileId: string, id: string, revision: number): string {
  const { draft } = get(profileId, id, revision);
  return JSON.stringify({ format: 'precepteur-parent-preparation', version: 1, exportedAt: now(), draft: { ...draft, pendingRequestId: null } }, null, 2);
}
