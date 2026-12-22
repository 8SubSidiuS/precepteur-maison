"use client";
import { DiscoveryReview } from '@/ui/memory/Discovery';
import { reviewMissionMaterials } from '@/shared/agent/homework-material';
import { StepMaterial } from '@/ui/mission/StepMaterial';
import { ReferencedStudyDocument, StudyDocument } from '@/ui/lecons/StudyDocument';
import { IllustrationCours } from "@/ui/lecons/IllustrationCours";
import { draftSubjectLabel, lessonColor } from "@/shared/agent/college-subjects";
import { paperTask } from '@/shared/paper';
import { draftAiBan, canReview, verifiedHere } from '@/shared/homeworkAnswer';
import { practicePlan } from '@/shared/agent/practice-plan';
import { answerConflicts } from '@/shared/agent/answer-policy';
import { AnswerTrial } from './AnswerTrial';
import { FamilyChoices, allowedFor, type FamilySettings } from './FamilyChoices';
import { ImageLibrary } from './ImageLibrary';
import { MemoryPanel } from '@/ui/memory/MemoryPanel';
import { LessonVisualExercise } from '@/ui/lecons/LessonVisualExercise';
import Link from "next/link";
import ObservatoryExercise from "@/ui/cosmos/LazyObservatoryExercise";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type Ref } from "react";
import { DeliveryPanel } from './DeliveryPanel';
import { FeedbackPanel } from "./FeedbackPanel";
import { feedbackStatus } from "@/shared/agent/draft-feedback";
import { ClaudeConnectionGuide, ClientCodes, useRefreshConnectionsOnReturn, type ClaudeClient, type ClaudeCredentials } from "./ClaudeConnectionGuide";
import { programmeLink } from "@/shared/agent/programme-link";
import { DraftPronunciations, type DraftAudioLoader, type DraftPronunciationPreview } from "./DraftPronunciations";
import { SummaryWithPronunciation, summaryPronunciation } from "@/ui/lecons/pronunciation-summary";
import { normalizeEnglishAudioWord } from "@/shared/agent/english-pronunciation";
import { claudeEndpointIssue } from "@/shared/agent/claude-connection";
import { Button, Card, PageHeader } from "@/ui/kit";
import {
  WRITING_RULES,
  SUBJECT_LABELS,
  subject as agentSubject,
  type AgentProfile,
  type MissionDraft,
  type LessonDraft,
} from "@/shared/agent/schema";
import { CorrectionChoices } from './LessonCorrectionChoices';
import { draftReview } from "@/shared/agent/draft-review";
import { frenchDayMonth } from "@/engines/daily-life/day-clock";
import type { Draft, Transcription } from "@/server/agent/storage";
import { PasskeyGate } from "./PasskeyGate";
import type { DraftFilter } from "./draft-filter";
import { ProviderSetupPanel } from "@/ui/delegation/ProviderSetupPanel";
import {
  AgentHttpError,
  agentFetch,
  unlockParent,
  ensureParentSession,
  registerParent,
} from "./client";
import { errorMessage } from "@/shared/errorMessage";

export type ViewDraft = Draft & {
  transcription?: Transcription;
  correctionDefault?: 'allowed' | 'unknown';
  comparison?: ReturnType<typeof import('@/server/agent/comparison').comparePair>;
  revisionStale?: boolean;
};
type RetainedAudio = { id: string; title: string; child: string; version: number };
type Data = FamilySettings & {
  retained_audio?: RetainedAudio[];
  retained_pronunciation?: { words: string[]; clips: { word: string; clipId: string }[] };
  drafts: ViewDraft[];
  mcp_url: string;
  claude_identity_supported?: boolean;
};
const statusLabel = {
  draft: "À relire",
  published: "Envoyé",
  discarded: "Jeté",
  retracted: "Retrait demandé",
};
const missionFormat: Record<MissionDraft["homework_mode"], string> = {
  exercise: "Devoir guidé",
  writing_plan: "Plan de rédaction",
  reading_questions: "Questions de lecture",
  organize_only: "Organisation seule",
};
/** Une confirmation différée ne poursuit jamais l'action d'un écran quitté. */
function useActiveAgentView() {
  // Le premier clic peut précéder l’effet passif après le rendu de l’écran.
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  return active;
}
function AddressNotice({ issue }: { issue: string }) {
  return <section aria-label="Connexion de Claude" className="space-y-3">
    <h2 className="font-display text-2xl">Une adresse publique est nécessaire pour relier Claude</h2>
    <p>{issue}</p>
    <p>Ce réglage revient à la personne qui a installé Précepteur. Transmettez-lui ceci : l’adresse publique de la famille doit être en HTTPS, sur le port 443, dans <code>PRECEPTEUR_AGENT_ORIGIN</code>.</p>
  </section>;
}

export function AgentScreen({
  draftId,
  settings = false,
  addressIssue,
  filter = "a-valider",
}: {
  draftId?: string;
  settings?: boolean;
  addressIssue?: string;
  filter?: DraftFilter;
}) {
  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <PageHeader
        title={
          settings
            ? "Connecter Claude"
            : "Cours et devoirs à relire"
        }
        lead={settings
          ? "Claude est une IA de la société Anthropic. Il prépare des leçons et des devoirs pour votre enfant, à partir de vos demandes."
          : "Voici les leçons, les devoirs et les expériences préparés avec Claude, une IA. Relisez-les, puis envoyez-les à votre enfant."}
      />
      {settings && !addressIssue ? (
        <div className="max-w-3xl space-y-3">
          <p>Vous lui écrivez depuis votre compte Claude : la photo d’un cours, un contrôle à réviser, une idée de votre enfant. Anthropic reçoit vos messages et vos photos. Vos demandes comptent dans les limites de ce compte. Précepteur ne vous demande aucun paiement.</p>
          <p className="text-sm text-ink-soft">Vous choisissez ce que Claude sait de votre enfant, et si vous relisez chaque contenu avant son envoi.</p>
        </div>
      ) : null}
      <PasskeyGate purpose={settings && !addressIssue ? "claude" : undefined} beforeLogin={addressIssue && <AddressNotice issue={addressIssue} />}>
        <AgentContent
          key={settings ? "settings" : (draftId ?? "list")}
          draftId={draftId}
          settings={settings}
          filter={filter}
        />
      </PasskeyGate>
    </div>
  );
}
function AgentContent({
  draftId,
  settings,
  filter,
}: {
  draftId?: string;
  settings: boolean;
  filter: DraftFilter;
}) {
  const [data, setData] = useState<Data | null>(null);
  const [shownFilter, setShownFilter] = useState(filter);
  // L'adresse garde le filtre : le retour depuis un cours retrouve la même liste.
  const chooseFilter = (next: DraftFilter) => {
    setShownFilter(next);
    window.history.replaceState(null, "", next === "a-valider" ? "/parents/a-valider" : `/parents/a-valider?filtre=${next}`);
  };
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const draftHeading = useRef<HTMLHeadingElement>(null);
  const focusChangedDraft = useRef(false);
  const requestedRead = useRef(0);
  const appliedRead = useRef(0);
  const load = async (focusFrom?: HTMLElement) => {
    const read = ++requestedRead.current;
    const next = await agentFetch<Data>(
      draftId ? `parent?draft_id=${encodeURIComponent(draftId)}` : "parent",
    );
    // A late snapshot can predate a successful reconciliation in another card.
    if (read < appliedRead.current) return;
    appliedRead.current = read;
    if (focusFrom && document.activeElement === focusFrom) {
      const nextVersion = next.drafts.find(d => d.id === draftId)?.version;
      focusChangedDraft.current = nextVersion !== selected?.version;
    }
    setData(next);
  };
  useEffect(() => {
    let live = true;
    setError("");
    void agentFetch<Data>(
      draftId ? `parent?draft_id=${encodeURIComponent(draftId)}` : "parent",
    )
      .then((d) => {
        if (live) setData(d);
      })
      .catch((e) => {
        if (live) setError(errorMessage(e, "Cette page n’a pas pu se charger. Vérifiez votre connexion à Internet, puis rechargez la page."));
      });
    return () => {
      live = false;
    };
  }, [draftId, retry]);
  const selected = data?.drafts.find(d => d.id === draftId);
  useEffect(() => {
    if (focusChangedDraft.current) {
      focusChangedDraft.current = false;
      draftHeading.current?.focus();
    }
  }, [selected?.version]);
  const [lastWithdrawal, setLastWithdrawal] = useState("");
  const [audioRefreshRequired, setAudioRefreshRequired] = useState(false);
  const withdrawalNotice = useRef<HTMLParagraphElement>(null);
  const focusWithdrawalNotice = useRef(false);
  const withdrawalConfirmed = lastWithdrawal === draftId;
  const listening = data?.retained_audio ?? [];
  // Un instantané demandé avant le retrait peut encore contenir le droit d’écoute.
  const selectedAudio = withdrawalConfirmed ? undefined : listening.find(grant => grant.id === draftId);
  const hideAudioPreview = withdrawalConfirmed || (selected?.status === "published" &&
    (audioRefreshRequired || (data?.retained_audio !== undefined && !selectedAudio)));
  const audioGrants = listening.filter(grant => !data?.drafts.some(d => d.id === grant.id));
  const pending = data?.drafts.filter(d => d.status === "draft") ?? [];
  const archivedCount = (data?.drafts.length ?? 0) - pending.length + audioGrants.length;
  const shownDrafts = data?.drafts.filter(d => shownFilter === "tout" || (shownFilter === "archives") === (d.status !== "draft")) ?? [];
  const childName = (child: string) => data?.children.find(c => c.key === child)?.name ?? "l’enfant";
  const onWithdrawn = (id: string, control: HTMLButtonElement) => {
    focusWithdrawalNotice.current = document.activeElement === control;
    setLastWithdrawal(id);
  };
  // Le reste de l’espace parent a son propre filet de secours quand un bouton disparaît.
  useLayoutEffect(() => {
    if (!focusWithdrawalNotice.current) return;
    focusWithdrawalNotice.current = false;
    if (document.activeElement === document.body) withdrawalNotice.current?.focus();
  }, [lastWithdrawal]);
  return (
    <div className="space-y-7">
      {!settings ? <nav className="flex flex-wrap gap-5 text-accent">
        <Link href="/parents/a-valider">Cours et devoirs à relire</Link>
        <Link href="/parents/reglages/agent">Connecter Claude</Link>
      </nav> : null}
      {withdrawalConfirmed && (
        <p ref={withdrawalNotice} role="status" tabIndex={-1}>L’écoute des mots anglais a été retirée pour ce cours.</p>
      )}
      {error ? <p role="alert">{error}</p> : null}
      {!data ? (
        error ? (
          <Button onClick={() => setRetry((value) => value + 1)}>
            Réessayer le chargement
          </Button>
        ) : (
          <p>Chargement…</p>
        )
      ) : settings ? (
        <Settings data={data} reload={load} />
      ) : draftId ? (
        <>
          {selected && <DraftReview
            key={`draft-${draftId}-${selected.version}`}
            draft={selected}
            headingRef={draftHeading}
            audioWithdrawn={hideAudioPreview}
            childName={childName(selected.child)}
            reload={load}
          />}
          {selectedAudio ? (
            <AudioWithdrawal key={`audio-${selectedAudio.id}-${selectedAudio.version}`}
              grant={selectedAudio} childName={childName(selectedAudio.child)} pronunciation={data.retained_pronunciation}
              onWithdrawn={onWithdrawn} refreshRequired={audioRefreshRequired} requireRefresh={() => setAudioRefreshRequired(true)}
              reload={async () => {
                await load();
                setAudioRefreshRequired(false);
              }} />
          ) : selected?.status === "published" && !!selected.delivery?.lesson?.pronunciation?.length && data.retained_audio ? (
            <p>L’écoute de ce cours est désactivée sur les appareils de {childName(selected.child)}.</p>
          ) : !selected && !withdrawalConfirmed ? (
            <p>Ce brouillon est absent ou a expiré. Cherchez-le d’abord dans « Cours et devoirs à relire » avant d’en demander un nouveau.</p>
          ) : null}
        </>
      ) : (
        <>
          {!data.drafts.length && !audioGrants.length ? (
            <Card className="space-y-3 p-6">
              <h2 className="font-display text-2xl">Votre premier brouillon</h2>
              <p>
                Une fois Claude relié, partez d’une photo du cahier ou d’une idée. Essayez par exemple « Prépare dans Précepteur un brouillon d’expérience pour chronométrer la chute d’un ballon sur la Lune. Donne-moi le lien pour relire sans publier. »
              </p>
              <Link className="tap font-semibold underline" href="/parents/guide#photo">Préparer une leçon à partir d’une photo</Link>
            </Card>
          ) : (
            <DraftFilterControl value={shownFilter} onChange={chooseFilter} pending={pending.length} archived={archivedCount} />
          )}
          <Link className="tap inline-flex items-center text-sm font-semibold underline underline-offset-4" href="/parents/guide#retrouver">Une fiche manque sur l’écran de mon enfant</Link>
          <CorrectionChoices kind="lesson" drafts={data.drafts} family={data.children} reload={load} />
          <CorrectionChoices kind="mission" drafts={data.drafts} family={data.children} reload={load} />
          {shownFilter === "a-valider" && !pending.length && archivedCount ? (
            <Card className="space-y-3 p-6">
              <h2 className="font-display text-2xl">Rien à relire pour l’instant</h2>
              <p>Les cours et devoirs déjà envoyés, retirés ou jetés sont rangés dans les archives.</p>
              <Button variant="ghost" onClick={() => chooseFilter("archives")}>Voir les archives ({archivedCount})</Button>
            </Card>
          ) : null}
          {shownFilter === "archives" && !archivedCount && pending.length ? <p>Aucun contenu archivé pour l’instant.</p> : null}
          {shownDrafts
            .slice()
            .reverse()
            .map((d) => (
              <Card
                key={d.id}
                className="flex flex-wrap items-center justify-between gap-4 p-5"
              >
                <div className="min-w-0">
                  <p className="text-sm text-ink-soft">
                    {data.children.find((c) => c.key === d.child)?.name ??
                      "Enfant"}{" "}
                    · {d.kind === "lesson" ? "Leçon" : "Devoir"} ·{" "}
                    {"part" in d.payload && d.payload.part ? `Partie ${d.payload.part.number} sur ${d.payload.part.total} · ` : ""}
                    {d.feedback ? feedbackStatus(d.feedback.state) : statusLabel[d.status]}
                  </p>
                  <h2 className="break-words font-display text-xl">
                    {"title" in d.payload
                      ? d.payload.title
                      : d.payload.chapter_title}
                  </h2>
                  <p className="text-sm text-ink-soft">
                    Version {d.version}
                    {d.status === 'published' && Object.values(d.receipts).some(
                      (r) => r.status === "delivered",
                    )
                      ? " · Arrivé sur un appareil"
                      : ""}
                    {Object.values(d.receipts).some(
                      (r) => r.status === "kept_started",
                    )
                      ? " · Gardé sur un appareil, car déjà commencé"
                      : ""}
                    {Object.values(d.receipts).some(
                      (r) => r.status === "retracted",
                    )
                      ? " · Retiré sur un appareil"
                      : ""}
                  </p>
                </div>
                <Link
                  className="text-accent underline"
                  href={`/parents/a-valider/${d.id}`}
                >
                  Ouvrir
                </Link>
              </Card>
            ))}
          {shownFilter !== "a-valider" && audioGrants.map(grant => (
            <Card key={grant.id} className="flex flex-wrap items-center justify-between gap-4 p-5">
              <div className="min-w-0">
                <p className="text-sm text-ink-soft">{childName(grant.child)} · Anglais · Écoute autorisée</p>
                <h2 className="break-words font-display text-xl">{grant.title}</h2>
              </div>
              <Link className="text-accent underline" href={`/parents/a-valider/${encodeURIComponent(grant.id)}`}>
                Gérer l’écoute
              </Link>
            </Card>
          ))}
        </>
      )}
    </div>
  );
}
function DraftFilterControl({ value, onChange, pending, archived }: {
  value: DraftFilter;
  onChange: (value: DraftFilter) => void;
  pending: number;
  archived: number;
}) {
  return (
    <label className="inline-flex min-h-11 flex-wrap items-center gap-2 text-sm font-medium text-ink-soft">
      Afficher
      <select className="tap min-h-11 rounded-btn border border-line bg-raised px-3 text-sm font-semibold text-ink"
        value={value} onChange={e => onChange(e.currentTarget.value as DraftFilter)}>
        <option value="a-valider">À relire ({pending})</option>
        <option value="archives">Archivés : envoyés, retirés ou jetés ({archived})</option>
        <option value="tout">Tout ({pending + archived})</option>
      </select>
    </label>
  );
}
function mutationOutcomeUncertain(status: number | undefined) {
  return status === undefined || status >= 500;
}
function AudioWithdrawal({ grant, childName, pronunciation, onWithdrawn, refreshRequired, requireRefresh, reload }: {
  grant: RetainedAudio;
  pronunciation?: Data["retained_pronunciation"];
  childName: string;
  onWithdrawn: (id: string, control: HTMLButtonElement) => void;
  refreshRequired: boolean;
  requireRefresh: () => void;
  reload: () => Promise<void>;
}) {
  const active = useActiveAgentView();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function withdraw(control: HTMLButtonElement) {
    if (busy || refreshRequired) return;
    setBusy(true);
    setError("");
    let attempted = false;
    try {
      await ensureParentSession();
      if (!active.current) return;
      attempted = true;
      await agentFetch("lesson-audio-grants", { draft_id: grant.id, version: grant.version });
      if (active.current) onWithdrawn(grant.id, control);
    } catch (e) {
      if (!active.current) return;
      const status = e instanceof AgentHttpError ? e.status : undefined;
      const uncertain = attempted && mutationOutcomeUncertain(status);
      if (uncertain || (attempted && (status === 404 || status === 409))) requireRefresh();
      setError(uncertain
        ? "Nous ne savons pas si l’écoute a bien été retirée. Actualisez l’état du cours pour le vérifier."
        : errorMessage(e, "L’écoute n’a pas été retirée. Réessayez dans un instant."));
    } finally {
      if (active.current) setBusy(false);
    }
  }
  async function refreshGrant() {
    setBusy(true);
    try {
      await reload();
      if (active.current) setError("");
    } catch (e) {
      if (active.current) setError(errorMessage(e, "La page n’a pas pu se mettre à jour. Vérifiez votre connexion à Internet, puis réessayez."));
    } finally {
      if (active.current) setBusy(false);
    }
  }
  return <Card className="space-y-3 p-5">
    <h2 className="break-words font-display text-xl">Écoute de « {grant.title} »</h2>
    {!refreshRequired && <p>{childName} peut écouter les mots anglais dès que le cours est disponible. Vous pouvez retirer cette écoute sur tous ses appareils.</p>}
    {!refreshRequired && pronunciation && <DraftPronunciations
      key={pronunciation.clips.map(clip => clip.clipId).join("-")}
      draftId={grant.id} version={grant.version} published words={pronunciation.words} clips={pronunciation.clips}
      onStale={requireRefresh}
    />}
    {(refreshRequired || (pronunciation && pronunciation.clips.length < pronunciation.words.length)) && (
      <Button variant="secondary" disabled={busy} onClick={() => void refreshGrant()}>Actualiser l’état du cours</Button>
    )}
    {!refreshRequired && (
      <Button variant="secondary" aria-disabled={busy || undefined} className="aria-disabled:opacity-60"
        onClick={event => void withdraw(event.currentTarget)}>Retirer l’écoute</Button>
    )}
    {error && <p role="alert">{error}</p>}
  </Card>;
}
function RevisionReview({ comparison: diff }: { comparison: NonNullable<ViewDraft['comparison']> }) {
  const count = diff.changes.length;
  return <section className="my-3 space-y-2 rounded-xl border border-line bg-raised p-4">
    <h3 className="font-semibold">Ce qui va changer</h3>
    <p>Cette proposition remplace <Link className="underline" href={'/parents/a-valider/' + encodeURIComponent(diff.before.draft_id)}>« {diff.before.title} » (version {diff.before.version})</Link>.</p>
    {diff.dates.length > 0 && <p>La date de disponibilité change. Vérifiez la nouvelle date avant l’envoi.</p>}
    {count === 0 ? <p>Aucune différence trouvée dans les textes, les documents et les exercices comparés.</p> :
      <details open={count <= 2}>
        <summary className="cursor-pointer font-semibold">{count === 1 ? '1 passage modifié' : count + ' passages modifiés'}</summary>
        <ul className="mt-2 space-y-3">
          {diff.changes.map(c => <li key={c.area}>
            <p><strong>{c.area}</strong> · {c.details.join(', ')}</p>
            {c.before && <p className="text-sm text-ink-soft">Avant · {c.before}</p>}
            {c.after && <p>Proposition · {c.after}</p>}
          </li>)}
        </ul>
      </details>}
  </section>;
}

export function DraftReview({
  draft: d,
  childName,
  reload,
  headingRef,
  transport = agentFetch,
  confirm = ensureParentSession,
  loadAudio,
  audioWithdrawn: hideAudioPreview = false,
}: {
  draft: ViewDraft;
  childName: string;
  reload: (focusFrom?: HTMLElement) => Promise<void>;
  headingRef?: Ref<HTMLHeadingElement>;
  transport?: (path: string, body?: unknown) => Promise<unknown>;
  confirm?: () => Promise<unknown>;
  loadAudio?: DraftAudioLoader;
  audioWithdrawn?: boolean;
}) {
  const active = useActiveAgentView();
  const draftVersionId = useId();
  const pronunciationStatusId = useId();
  const [reviewed, setReviewed] = useState(false);
  const [localOnly, setLocalOnly] = useState(false);
  const [draftVerified, setVerified] = useState<number[]>(
    d.review?.verified_steps ?? [],
  );
  const [draftPolicy, setPolicy] = useState<"allowed" | "forbidden" | "unknown">(
    d.review?.school_ai_policy ?? "unknown",
  );
  const publishedMission = d.delivery?.mission;
  const release = d.delivery?.release_on ?? d.comparison?.after.release_on ?? d.payload.release_on;
  const correctionPolicy = d.review?.correctionPolicy ?? d.review?.school_ai_policy;
  const imposed = d.schoolRule === 'source' || d.schoolRule === 'instruction';
  const policy = imposed ? 'forbidden' : d.status === "draft" ? draftPolicy : d.review?.school_ai_policy ?? "unknown";
  const verified = d.status === "draft" ? draftVerified : d.review?.verified_steps ?? [];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [refreshRequired, setRefreshRequired] = useState(false);
  const perform = async (action: () => Promise<unknown>, confirmParent = false, focusFrom?: HTMLElement) => {
    if (busy || refreshRequired || !active.current) return;
    setBusy(true);
    setError("");
    let attempted = false;
    let recorded = false;
    try {
      if (confirmParent) await confirm();
      if (!active.current) return;
      attempted = true;
      await action();
      if (!active.current) return;
      recorded = true;
      await reload(focusFrom);
    } catch (e) {
      if (!active.current) return;
      const status = e instanceof AgentHttpError ? e.status : undefined;
      const uncertain = attempted && mutationOutcomeUncertain(status);
      setRefreshRequired(recorded || uncertain || (attempted && (status === 404 || status === 409)));
      setError(
        recorded
          ? "L’action a été enregistrée, mais l’écran n’a pas pu être actualisé. Actualisez le brouillon pour connaître son état."
          : uncertain
            ? "Nous ne savons pas si l’action a été enregistrée. Actualisez le brouillon pour le vérifier."
            : errorMessage(e, "Cette action n’a pas marché. Vérifiez votre connexion à Internet, puis réessayez."),
      );
    } finally {
      if (active.current) setBusy(false);
    }
  };
  const observatory = "observatory" in d.payload ? d.payload.observatory : null;
  const mission = d.kind === "mission" ? (d.payload as MissionDraft) : null;
  const banned = imposed || !('observatory' in d.payload) && draftAiBan(d.payload);
  const lesson = d.kind === "lesson" ? (d.payload as LessonDraft) : null;
  const material = lesson ?? mission;
  const supports = mission && !observatory && policy !== 'forbidden' && mission.homework_mode !== 'organize_only'
    ? reviewMissionMaterials(mission) : null;
  const review = !observatory && material && d.status === 'draft' ? draftReview(material) : null;
  const scenarios = review && 'scenarios' in review.practice_plan ? review.practice_plan.scenarios : undefined;
  const blockedSteps = supports?.steps.filter(s => s.issues.length).map(s => s.step) ?? [];
  const originalEnglish = lesson?.subject === "anglais" && lesson.transcription_id === undefined;
  const originalMission = mission?.source_mode === "original";
  const original = originalEnglish || lesson?.source_mode === "original" || originalMission;
  const requestedWords = hideAudioPreview ? [] : lesson?.pronunciation_words ?? [];
  const readyWords = new Set(d.pronunciation?.map(clip => clip.word));
  const remainingWords = requestedWords.filter(word => !readyWords.has(normalizeEnglishAudioWord(word) ?? word));
  const showPronunciations = requestedWords.length > 0 && (d.status === "draft" || d.status === "published");
  const missingAudio = showPronunciations && remainingWords.length > 0;
  const readyCount = requestedWords.length - remainingWords.length;
  const failedTest = d.answerTests?.find(t=>t.expect!==t.outcome);
  const hasVerifiedAnswers = d.delivery?.mission
    ? d.delivery.mission.answerMode === "verified_key"
    : mission && mission.homework_mode !== "organize_only" && policy !== "forbidden" &&
      mission.steps.some(step => step.kind === "answer") &&
      mission.steps.every((step, i) => step.kind !== "answer" || verified.includes(i));
  // Un devoir réduit à l'organisation ne demande aucune réponse : rien n'y est vérifié ni gardé.
  const canCheckAnswers = !!mission && mission.homework_mode !== "organize_only" && policy !== "forbidden" &&
    mission.steps.some(step => step.kind === "answer");
  const codexCorrects = canCheckAnswers && !observatory && !banned && (d.status === "draft"
    ? !localOnly && (d.correctionDefault === "allowed" || policy === "allowed")
    : correctionPolicy === "allowed");
  const contextualAudio = showPronunciations && requestedWords.some(word => word.includes(" "));
  const renderLesson = (preview?: DraftPronunciationPreview) => lesson ? (
    <section className="space-y-4">
      <h3 className="font-display text-xl">La fiche de leçon</h3>
      <p className="text-sm text-ink-soft">Cette leçon compte {lesson.stopovers.length} {lesson.stopovers.length > 1 ? 'escales' : 'escale'}. Une escale est une partie de la leçon.</p>
      {lesson.part && <p>Partie {lesson.part.number} sur {lesson.part.total}</p>}
      {lesson.objective && <p><strong>Objectif :</strong> {lesson.objective}</p>}
      {lesson.stopovers.map((s, i) => {
        const context = preview ? summaryPronunciation(s.summary, requestedWords) : undefined;
        const clips = d.pronunciation?.filter(clip => context?.words.some(word => normalizeEnglishAudioWord(word) === clip.word)) ?? [];
        return <Card key={i} className="space-y-2 p-5">
          {d.feedback?.section === i + 1 && <p className="font-semibold text-sm">Escale {i + 1} · {feedbackStatus(d.feedback.state)}</p>}
          <h4 className="font-semibold">{s.title}</h4>
          {s.support && <StudyDocument parentPreview workKey={d.status==="published"?"lecon-agent-"+d.id+"/"+(i+1):undefined} support={s.support} />}
          {s.visual && <LessonVisualExercise visual={s.visual} />}
          <DiscoveryReview discovery={s.discovery} revisits={s.revisits}/>
          <MemoryPanel item={s.memory_aid} />
          {s.key_point && <p><strong>À retenir :</strong> {s.key_point}</p>}
          <p>{context?.spans.length
            ? <SummaryWithPronunciation text={s.summary} pronunciation={context.spans} />
            : s.summary}</p>
          {preview && clips.length > 0 && (
            <ul aria-label={`Prononciations du résumé de l’escale ${i + 1}`} className="flex flex-wrap gap-2">
              {clips.map(({ word, clipId }) => (
                <li key={word} className="min-w-0 max-w-full">
                  <Button size="sm" variant="secondary" aria-controls={preview.playerId} aria-describedby={preview.hintId(word)}
                    onClick={event => void preview.listen(word, clipId, event.currentTarget)}>
                    Écouter <span lang="en">{word}</span><span className="sr-only"> dans l’escale {i + 1}</span>
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {s.example && <p><strong>Par exemple :</strong> {s.example}</p>}
          {s.memory_hook && <p><strong>Astuce pour retenir :</strong> {s.memory_hook}</p>}
          <p>Mots cachés dans le résumé, à retrouver par l’enfant : {s.fog_keywords.join(", ")}</p>
          <p>{s.fog_question}</p>
          <p>
            {Array.isArray(s.fog_answer) ? 'Toutes les réponses à sélectionner : ' : 'Réponse : '}
            {Array.isArray(s.fog_answer) ? s.fog_answer.join(' · ') : s.fog_answer} · Autres choix :{" "}
            {s.fog_distractors.join(" / ")}
            {s.fog_feedback?.map((message, j) => <span key={j} className="block">{s.fog_distractors[j]} → {message}</span>)}
          </p>
          <p>Indice : {s.fog_hint}</p>
        </Card>;
      })}
      {lesson.coverage?.length ? <details className="rounded-card border border-line/70 p-4">
        <summary className="cursor-pointer font-semibold">Ce que la fiche reprend du cours, escale par escale ({lesson.coverage.length})</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          {lesson.coverage.map((entry, i) => <li key={i}>{entry.item} · escale {entry.stopover}</li>)}
        </ul>
      </details> : null}
      <h4 className="font-semibold">Vrai ou piège</h4>
      {lesson.true_or_trap.map((s, i) => (
        <div key={i} className="space-y-2">
          <p>{s.statement} · {s.verdict === "true" ? "Vrai" : "Piège"}</p>
          <ReferencedStudyDocument sources={lesson.stopovers} title={s.support_ref} />
          <p>{s.explanation}</p>
          <MemoryPanel item={s.memory_aid} />
        </div>
      ))}
      <h4 className="font-semibold">Inversion des rôles</h4>
      <p><strong>Phrase fausse, à corriger par l’enfant :</strong> {lesson.role_reversal.wrong_claim}</p>
      <ReferencedStudyDocument sources={lesson.stopovers} title={lesson.role_reversal.support_ref} />
      <p><strong>L’erreur :</strong> {lesson.role_reversal.what_is_wrong}</p>
      <p>
        Mots attendus dans la correction :{" "}
        {lesson.role_reversal.correction_keywords.join(", ")}
      </p>
      {lesson.role_reversal.accepted_corrections && <div><h5>Autres corrections acceptées</h5>
        <ul className="list-disc ps-5">{lesson.role_reversal.accepted_corrections.map((answer, index) => <li key={index}>{answer}</li>)}</ul></div>}
      <p><strong>Indice :</strong> {lesson.role_reversal.hint_level_2}</p>
      <p><strong>Correction montrée à l’enfant :</strong> {lesson.role_reversal.reveal}</p>
      <MemoryPanel item={lesson.role_reversal.memory_aid} />
      <p><strong>Message après une bonne correction :</strong> {lesson.role_reversal.victory_reply}</p>
      {lesson.syllable_puzzles.length > 0 && <h4 className="font-semibold">Mots à reconstruire</h4>}
      {lesson.syllable_puzzles.map((s, i) => (
        <p key={i}>
          {s.word} : {s.bricks.join(" · ")}
          <br />
          {s.meaning_fr} · {s.phonetic_hint}
        </p>
      ))}
    </section>
  ) : null;
  const pendingChange = d.feedback?.state === 'requested' && !d.revisionStale;
  const feedbackPanel = !d.revisionStale && <FeedbackPanel draft={d} disabled={busy || refreshRequired} missingSource={!original && !observatory && !d.transcription}
    submit={(decision, trigger) => void perform(() => transport("revision-request", {
      child: d.child, draft_id: d.id, version: d.version, ...decision,
    }), false, trigger)} />;
  const refreshControls = (
    <>
      {error ? <p role="alert">{error}</p> : null}
      {refreshRequired || (d.status === "draft" && (showPronunciations || d.feedback)) || missingAudio ? (
        <Button
          variant="secondary"
          aria-disabled={busy || undefined}
          className="aria-disabled:opacity-60"
          onClick={async event => {
            if (busy) return;
            setBusy(true);
            setError("");
            try {
              await reload(event.currentTarget);
              if (!active.current) return;
              setRefreshRequired(false);
              setReviewed(false);
              setVerified([]);
            } catch (e) {
              if (active.current) setError(errorMessage(e, "La page n’a pas pu se mettre à jour. Vérifiez votre connexion à Internet, puis réessayez."));
            } finally {
              if (active.current) setBusy(false);
            }
          }}
        >
          {d.status === "published" ? "Actualiser le cours" : "Actualiser le brouillon"}
        </Button>
      ) : null}
    </>
  );
  return (
    <article className="space-y-7 break-words [&_p]:whitespace-pre-wrap [&_li]:whitespace-pre-wrap">
      <header>
        <p id={draftVersionId} className="text-sm text-ink-soft">
          Pour {childName} · version {d.version} · {d.appliedTo ? "Mise à jour envoyée" : d.feedback ? feedbackStatus(d.feedback.state) : statusLabel[d.status]}
        </p>
        <h2 ref={headingRef} tabIndex={headingRef ? -1 : undefined} aria-describedby={draftVersionId} className="font-display text-3xl">
          {mission?.title ?? lesson?.chapter_title}
        </h2>
        <p>
          Matière : {draftSubjectLabel(d.payload)}
          {d.payload.subject === "cultures_europeennes" && d.payload.subject_name && ` (${d.payload.subject_name})`}
          {" · Format : "}
          {mission
            ? missionFormat[policy === "forbidden" && !observatory ? "organize_only" : mission.homework_mode]
            : lesson?.mode === "vocabulary" ? "Vocabulaire" : "Leçon"}
        </p>
        {d.revisionStale ? <p role="alert" className="my-3 rounded-xl border border-amber-500 p-3">
          La leçon à remplacer a changé ou a été retirée. L’envoi est bloqué. Retrouvez la fiche dans <Link className="underline" href="/parents/a-valider">Cours et devoirs à relire</Link> avant de demander une nouvelle version.
        </p> : d.comparison ? <RevisionReview comparison={d.comparison} /> : null}
        <p>
          {pendingChange || d.revisionStale || d.status === 'discarded' || d.status === 'retracted' ? null : release
            ? `Disponible à partir du ${frenchDayMonth(release)} ${release.slice(0, 4)}.`
            : "Visible par l’enfant dès son arrivée."}
          {mission?.due_on
            ? ` À rendre le ${frenchDayMonth(mission.due_on)} ${mission.due_on.slice(0, 4)}.`
            : ""}
          {review ? ` Durée pour l’enfant : environ ${review.estimated_minutes} min.` : ""}
        </p>
        <p>Préparé avec l’aide d’une IA.{d.status === 'draft' && ' Elle peut se tromper : relisez tout avant l’envoi.'}</p>
        {review?.practice_plan.parent_action && <p className="mt-3 text-sm font-medium">{review.practice_plan.parent_action}</p>}
        {review && d.status === 'draft' && <details className="mt-3 rounded-btn bg-cap-soft px-4">
          <summary className="tap cursor-pointer py-3 font-semibold">À vérifier avant l’envoi</summary>
          {(!pendingChange || lesson) && <p className="pb-3 text-sm">{!pendingChange && 'Pour faire corriger un de ces points, utilisez « Demander une modification », plus bas. '}{lesson && 'Une escale est une partie de la leçon.'}</p>}
          <ul className="list-disc space-y-2 pb-4 pl-5 text-sm">
            {review.practice_plan.summary && <li>{review.practice_plan.summary}</li>}
            {review.manual_checks.map(v => <li key={v}>{v}</li>)}
            {missingAudio && <li>{remainingWords.length === 1 ? '1 mot à faire prononcer.' : `${remainingWords.length} mots à faire prononcer.`}</li>}
            {review.suggestions.map((v, i) => <li key={i}>{v}</li>)}
            {review.revision_targets.map(r => <li key={'revision-' + r.stopover}>
              Escale {r.stopover} · {r.availability.exam ? (r.availability.selection === 'multiple' ? 'Question à plusieurs bonnes réponses' : 'Question à une seule bonne réponse') :
                r.availability.reason}
              {scenarios?.default_series.some(n => n === r.stopover) ? ' · Trois rappels prévus sans aide' :
                scenarios?.conditional_series.some(n => n === r.stopover) ? ' · Trois rappels possibles selon le parcours' :
                r.availability.exam && (r.availability.flash ? ' · Peut revenir en question éclair (20 secondes)' : ' · Révision dans la leçon seulement, sans question éclair')}
            </li>)}
          </ul>
        </details>}
        {d.lastRevision && d.status === 'published' && <details className="my-3 rounded-xl bg-raised p-3">
          <summary className="cursor-pointer font-semibold">Dernière mise à jour · de la version {d.lastRevision.from_version} à la version {d.version}</summary>
          <ul className="mt-2 list-disc ps-5">
            {d.lastRevision.sections.map(section => <li key={section}>{section}</li>)}
            {d.lastRevision.release_changed && <li>Date de disponibilité modifiée</li>}
            {!d.lastRevision.sections.length && !d.lastRevision.release_changed && <li>Aucune différence trouvée dans les textes, les documents et les exercices comparés.</li>}
          </ul>
        </details>}
        {lesson && <IllustrationCours subject={lessonColor(lesson.subject)} lessonSubject={lesson.subject}
          chapitre={lesson.chapter_title} coverTheme={lesson.cover_theme} className="mt-3 max-w-lg rounded-card" />}
        {d.payload.programme && <section className="space-y-1">
          <h3 className="font-display text-xl">Objectif du programme de {d.payload.programme.level}</h3>
          <p>{d.payload.programme.objective}</p>
          <p><strong>Pour commencer :</strong> {d.payload.programme.prerequisites}</p>
          <p><strong>À vérifier dans le travail :</strong> {d.payload.programme.evidence}</p>
          <a className="text-sm underline" href={programmeLink(d.payload.programme)} target="_blank" rel="noreferrer">Programme officiel {d.payload.programme.school_year}{d.payload.programme.page && ` · page ${d.payload.programme.page}`}</a>
        </section>}
      </header>
      {(d.status === 'published' || d.status === 'retracted') && !refreshRequired &&
        <DeliveryPanel key={d.status} draft={d} disabled={busy} transport={transport} />}
      {pendingChange && <>{feedbackPanel}{refreshControls}</>}
      {observatory ? <section className="space-y-3">
        <h3 className="font-display text-xl">Rejouer l’expérience</h3>
        <p>Ces réglages serviront aussi sur l’appareil de l’enfant. Vérifiez la mesure ou le nombre de centres avant de valider la réponse attendue.</p>
        <ObservatoryExercise key={d.id + d.version} recipe={observatory} preview />
      </section> : original ? <p>{originalMission ? "Ce devoir a été créé sans fiche source." : originalEnglish ? "Ce cours d’anglais a été créé sans document source." : "Ce cours original a été créé sans document source."}</p> : <section className="space-y-3">
        <h3 className="font-display text-xl">Le texte lu sur la photo</h3>
        {d.transcription?.data.teacher_marks_present ? (
          <p className="rounded-xl border border-amber-500 p-3">
            Des notes ou des annotations étaient visibles sur la photo. Vérifiez
            qu’aucune note ni information personnelle n’a été recopiée.
          </p>
        ) : null}
        {d.transcription?.data.child_answer_seen ? (
          <p className="rounded-xl border border-amber-500 p-3">
            Une réponse de l’enfant était visible sur la photo. Vérifiez qu’elle
            n’a pas été recopiée.
          </p>
        ) : null}
        {d.transcription?.data.third_party_names_seen ? (
          <p className="rounded-xl border border-amber-500 p-3">
            Des noms étaient visibles sur la photo. Vérifiez qu’ils sont masqués
            dans le texte.
          </p>
        ) : null}
        {d.transcription ? (
          d.transcription.data.segments.map((s) => (
            <p
              key={s.id}
              className={
                s.status === "sure"
                  ? "rounded-xl bg-raised p-3"
                  : "rounded-xl border border-amber-500 p-3"
              }
            >
              Image {s.image_index} · passage {s.id} ·{" "}
              {s.status === "sure"
                ? "Lu"
                : s.status === "doubtful"
                  ? "Lecture incertaine, à vérifier"
                  : "Illisible"}
              {d.transcription?.confirmed.includes(s.id)
                ? " · lecture confirmée dans Claude"
                : ""}
              <br />
              {s.text}
            </p>
          ))
        ) : (
          <p>
            {d.status === 'draft'
              ? 'Le texte lu sur la photo n’est plus gardé : cette fiche ne peut pas être envoyée. Redonnez le document à Claude et demandez-lui de la mettre à jour.'
              : 'Le texte lu sur la photo n’est plus gardé. Le contenu envoyé reste visible ci-dessous.'}
          </p>
        )}
      </section>}
      <section className="space-y-3">
        <label className="block space-y-2">
          {d.status === 'published' ? 'Votre réponse au moment de l’envoi : l’enseignant autorise-t-il l’aide d’une IA ?' : 'L’enseignant autorise-t-il l’aide d’une IA ?'}
          <select
            disabled={imposed || d.status !== "draft" || busy || refreshRequired}
            value={policy}
            onChange={(e) => {
              setPolicy(e.target.value as typeof policy);
              setReviewed(false);
            }}
            className="ml-3 rounded-xl border border-line bg-paper p-2"
          >
            <option value="unknown">{d.correctionDefault === 'allowed' ? 'Je ne sais pas (garder mon réglage habituel)' : 'Je ne sais pas'}</option>
            <option value="allowed">Oui</option>
            <option value="forbidden">
              {lesson || observatory ? "Non, ne pas envoyer" : "Non, organisation seule"}
            </option>
          </select>
        </label>
        {d.schoolEvidence && <p className="text-sm">Règle repérée sur la page {d.schoolEvidence.image} du document, passage {d.schoolEvidence.segment}.</p>}
        {d.schoolRule === 'clarify' && policy === 'unknown' && <p role="status">Une restriction est possible. Vérifiez le règlement avant d’autoriser la correction.</p>}
        {banned && <p role="status">{d.schoolRule === 'source' ? 'Le document d’origine interdit l’IA.' : 'Une consigne semble interdire l’IA.'} Codex, l’IA d’OpenAI qui corrige les réponses, reste bloqué pour cette fiche.</p>}
        {!banned && (lesson || (mission && !observatory && mission.homework_mode !== "organize_only")) && policy !== "forbidden" &&
          (d.status === 'draft' || (d.status === 'published' && (lesson || publishedMission?.steps.some(step => canReview(publishedMission, step) || paperTask(publishedMission, step))))) && (
          <div className="space-y-2 rounded-xl bg-paper p-3 text-sm">
            {lesson && d.status === 'draft' && d.correctionDefault === 'unknown' ? (
              <p>Vous avez désactivé Codex pour cette leçon. Cette mise à jour conserve votre choix.</p>
            ) : <>
              {d.status === 'draft' && d.correctionDefault === 'allowed' ? (
                <label className="flex items-start gap-3">
                  <input type="checkbox" className="mt-1" checked={!localOnly} disabled={busy || refreshRequired}
                    onChange={event => { setLocalOnly(!event.currentTarget.checked); setReviewed(false); }} />
                  {lesson ? 'Corriger avec Codex les réponses rédigées de cette leçon, dès que l’enfant les valide' :
                    'Corriger avec Codex les réponses rédigées de ce devoir, dès que l’enfant les valide'}
                </label>
              ) : d.status === 'draft' && <p>« Oui » autorise Codex à corriger chaque réponse rédigée, dès que l’enfant la valide.</p>}
              <p>Codex est une IA de la société OpenAI. OpenAI reçoit la réponse, écrite ou dictée, avec la consigne, le texte du document et le corrigé. Une photo n’est envoyée que si vous l’avez aussi autorisée dans « Correction sur papier ». Évitez les informations personnelles.</p>
            </>}
            {d.status === 'published' && <>
              <p>Correction avec Codex {correctionPolicy === 'allowed' ? 'autorisée' : 'désactivée'} pour {lesson ? 'cette leçon' : 'ce devoir'}.</p>
              <Button disabled={busy || refreshRequired} onClick={() => void perform(() =>
                transport('correction-policy', { draft_id: d.id, version: d.version, previous: correctionPolicy,
                  policy: correctionPolicy === 'allowed' ? 'unknown' : 'allowed' }), true)}>
                {correctionPolicy === 'allowed' ? 'Désactiver la correction avec Codex' : 'Je confirme que l’enseignant autorise la correction avec Codex'}
              </Button>
            </>}
          </div>
        )}
        {policy === "unknown" && d.status === 'draft' ? (
          <p className="text-sm text-ink-soft">
            Si l’enseignant n’autorise pas l’IA, choisissez « Non ».{mission && !observatory ? " L’enfant recevra alors la consigne et les étapes pour s’organiser, sans aide ni correction." : ""}
          </p>
        ) : lesson && policy === "forbidden" ? (
          <p role="status">
            Cette leçon ne peut pas être envoyée quand l’enseignant interdit
            l’aide d’une IA.
          </p>
        ) : null}
      </section>
      {observatory && policy === "forbidden" && <p role="status">Cette expérience a besoin du simulateur. Elle ne peut pas être envoyée quand l’enseignant interdit l’aide d’une IA.</p>}
      {mission ? (
        <section className="space-y-4">
          <h3 className="font-display text-xl">Ce que verra {childName}</h3>
          <p>Référence de l’exercice : {mission.exercise_reference}</p>
          {d.status === "draft" && canCheckAnswers && !failedTest && <p>
            Dans chaque étape, ouvrez « Pour vous seulement » et vérifiez la réponse attendue. Chaque réponse cochée sera vérifiée sur l’appareil.
          </p>}
          {failedTest && d.status==="draft" && policy!=="forbidden" && <p role="alert" className="rounded-btn bg-cap-soft p-3">
            Étape {failedTest.step} · Un essai ne donne pas le résultat attendu. La correction automatique de cette étape est suspendue.
            Faites corriger la réponse attendue de cette étape, ou envoyez le devoir sans correction automatique.
          </p>}
          <p className="whitespace-pre-wrap rounded-xl bg-raised p-4">
            {mission.statement_for_child}
          </p>
          {(policy === "forbidden" && !observatory) ||
          mission.homework_mode === "organize_only" ? (
            <ol className="list-inside list-decimal space-y-3">
              <li>Lis la consigne dans ton cahier. Version courte : « Lis la consigne. »</li>
              <li>
                Prépare ton matériel puis fais le devoir sans aide numérique.
                Version courte : « Prépare ton matériel. »
              </li>
              <li>Relis ton travail avec la consigne. Version courte : « Relis ton travail. »</li>
            </ol>
          ) : (
            mission.steps.map((s, i) => (
              <Card key={i} className="space-y-3 p-5">
                <h4 className="font-semibold">
                  Étape {i + 1} ·{" "}
                  {s.review_criteria ? "Réponse rédigée à relire" : s.kind === "check"
                    ? "Action à terminer"
                    : s.kind === "plan_question"
                      ? "Question pour préparer"
                      : "Réponse"}
                </h4>
                {d.feedback?.section === i + 1 && <p className="font-semibold text-sm">{feedbackStatus(d.feedback.state)}</p>}
                <p>{s.instruction}</p>
                <StepMaterial parent report={supports?.steps[i]} />
                {s.visual_output && <p className="font-semibold">{s.visual_output === 'submit'
                  ? 'Le cercle tracé au compas sera joint au PDF du devoir. Si l’enfant ne trace rien ici, il devra le faire sur une feuille.'
                  : s.visual_output === 'paper' ? 'Dessin à joindre sur papier.' : 'Activité pour s’entraîner. Elle n’est pas rendue avec le devoir.'}</p>}
                {s.visual && <LessonVisualExercise visual={s.visual} />}
                {s.support ? <StudyDocument parentPreview workKey={d.status==="published"?"devoir/mission_agent_"+d.id+"/"+(i+1):undefined} support={s.support} /> : <ReferencedStudyDocument sources={mission.steps} title={s.support_ref} />}
                <MemoryPanel item={s.memory_aid} />
                <DiscoveryReview discovery={s.discovery} revisits={s.revisits}/>
                {s.transfer && <div className="space-y-1 rounded-btn bg-cap-soft p-3">
                  <strong>Défi Flash à vérifier · {s.notion}</strong>
                  <p>{s.transfer.question}</p>
                  <p>{s.transfer.answer} · {s.transfer.explanation}</p>
                  {s.transfer.distractors.map(o => <p key={o.answer}>{o.answer} → {o.feedback}</p>)}
                  {!hasVerifiedAnswers && <p>Si vous ne cochez pas toutes les réponses vérifiées, ce défi sera remplacé par une question de méthode.</p>}
                </div>}
                <p>Consigne courte, pour une soirée difficile : {s.instruction_short}</p>
                {s.starter && <p>Début de réponse proposé : {s.starter}</p>}
                {s.starter_bivouac && <p>Début de réponse en soirée difficile : {s.starter_bivouac}</p>}
                {s.bricks.length > 0 && <p>Mots à assembler : {s.bricks.join(" · ")}</p>}
                {s.data_tokens.length > 0 && <>
                  <p>Données de l’énoncé à ne pas changer :</p>
                  <ul aria-label={`Données de l’étape ${i + 1}`} className="list-inside list-disc">
                    {s.data_tokens.map((token, index) => <li key={index}>{token}</li>)}
                  </ul>
                </>}
                <p>Indices donnés à l’enfant, dans l’ordre :</p>
                <ol className="list-inside list-decimal">
                  {s.hints.map((h, j) => (
                    <li key={j}>{h}</li>
                  ))}
                </ol>
                {s.review_criteria && <div>
                  <p className="font-semibold">Ce que l’enfant pourra relire</p>
                  <ul className="list-inside list-disc">{s.review_criteria.map((criterion, index) => <li key={index}>{criterion}</li>)}</ul>
                </div>}
                <p>Pour se vérifier : {s.self_check}</p>
                {s.kind === "answer" ? (
                  <p>
                    Modèle de phrase pour le cahier : « {s.notebook_line_model} ».
                    Le cahier gardera la réponse écrite par l’enfant.
                  </p>
                ) : null}
                <details className="border-t border-line pt-3">
                  <summary>Pour vous seulement · réponse attendue et vérification</summary>
                  <p className="mt-2">{s.parent_key}</p>
                  {observatory && s.kind === "answer" && <p>{observatory.scene === "ballon"
                    ? "La consigne fixe les secondes. Le nombre seul, suivi de s ou du mot seconde, est accepté."
                    : "L’enfant peut donner le nombre en chiffres ou en lettres et préciser ce qu’il a compté."}</p>}
                  <p>
                    {s.answer_forms
                      .map((f) => `${f.value} ${f.unit}`)
                      .join(" · ")}
                  </p>
                  {s.answer_synonyms.length ? (
                    <p>
                      Autres réponses acceptées :{" "}
                      {s.answer_synonyms.join(" · ")}
                    </p>
                  ) : null}
                  {d.answerTests?.filter(t=>t.step===i+1).map((t,index)=>
                    <p key={index} className="my-1 text-sm font-medium" role={t.expect!==t.outcome?'alert':undefined}>
                      Essai {index+1} · {t.expect===t.outcome ? 'Résultat attendu confirmé' :
                        (t.outcome==='recognized'?'Réponse acceptée à tort':'Résultat inattendu')+' · faites corriger le brouillon, ou envoyez-le sans correction automatique.'}
                    </p>)}
                  {!observatory && s.kind === "answer" && <AnswerTrial mission={mission} step={s} />}
                  {s.kind === "answer" ? (
                    <label className="mt-3 flex gap-3">
                      <input
                        disabled={d.status !== "draft" || busy || refreshRequired || (!observatory && (!!answerConflicts(mission,s).length || d.answerTests?.some(t=>t.step===i+1 && t.expect!==t.outcome)))}
                        type="checkbox"
                        checked={verified.includes(i)}
                        onChange={(e) => {
                          setVerified((v) =>
                            e.target.checked
                              ? [...v, i]
                              : v.filter((n) => n !== i),
                          );
                          setReviewed(false);
                        }}
                      />
                      J’ai vérifié toutes les réponses acceptées pour cette
                      étape.
                    </label>
                  ) : null}
                </details>
              </Card>
            ))
          )}
          {observatory && canCheckAnswers && d.status === 'published' && <p>
            {(publishedMission ? publishedMission.steps.some(step => verifiedHere(publishedMission, step)) : hasVerifiedAnswers)
              ? "Les réponses cochées seront vérifiées automatiquement sur l’appareil."
              : "La mesure de l’enfant sera à relire ensemble, sans correction automatique."}
          </p>}
          {canCheckAnswers && !observatory && <section aria-label="Correction par étape" className="space-y-1">
            <h4 className="font-semibold">Comment les réponses seront vérifiées</h4>
            {practicePlan(mission,publishedMission).steps?.map(row=>{
              const local = row.check==='reviewed' || (d.status==='draft' && verified.includes(row.step-1));
              const automatic = ['calculation_local','geometry_local','document_local','rectangle'].includes(row.check);
              const mode = local ? 'Corrigé vérifié sur l’appareil' + (codexCorrects ? ', puis avis de Codex si la réponse n’est pas reconnue' : '') : automatic ? 'Calcul ou document vérifié sur l’appareil' :
                !codexCorrects ? 'À relire ensemble' : 'Relecture par Codex si la réponse peut être transmise';
              return <p key={row.step}>Étape {row.step} · {mode}</p>;
            })}
          </section>}
          {policy !== "forbidden" &&
          mission.homework_mode !== "organize_only" ? (
            <Card className="space-y-2 p-5">
              <h4 className="font-semibold">Fin du devoir</h4>
              <p>Après le Défi Flash, et le devoir à rendre s’il y en a un, l’enfant peut passer au devoir suivant ou s’arrêter.</p>
              <p>Le jeu en famille et le souvenir personnel sont facultatifs.</p>
            </Card>
          ) : (
            <p>Le devoir se termine après la dernière action, sans Défi Flash ni texte à recopier.</p>
          )}
          {mission.parent_coaching.length ? (
            <details>
              <summary>Questions pour aider sans faire à sa place</summary>
              {mission.parent_coaching.map((q, i) => (
                <p key={i}>{q}</p>
              ))}
            </details>
          ) : null}
        </section>
      ) : null}
      {lesson && !contextualAudio ? renderLesson() : null}
      {showPronunciations && (
        <div className="space-y-2">
          <p id={pronunciationStatusId} role="status" className="text-sm text-ink-soft">
            {readyCount} {readyCount > 1 ? "enregistrements disponibles" : "enregistrement disponible"} sur {requestedWords.length}.
            {d.status === "draft" && missingAudio ? " L’envoi sera possible quand tous les sons seront disponibles, après votre relecture." : ""}
          </p>
          <DraftPronunciations key={`${d.id}-${d.version}-${d.status}-${d.pronunciation?.map(clip => clip.clipId).join("-")}`}
            draftId={d.id} version={d.version} published={d.status === "published"} words={requestedWords}
            lesson={d.status === "draft" ? lesson ?? undefined : undefined}
            before={contextualAudio ? renderLesson : undefined}
            clips={d.pronunciation ?? []} loadAudio={loadAudio} onStale={() => setRefreshRequired(true)} />
        </div>
      )}
      {d.appliedTo && <p>Mise à jour envoyée. <Link href={`/parents/a-valider/${d.appliedTo.draft_id}`}>Voir la leçon envoyée</Link></p>}
      {d.revisionOf && d.status === 'draft' && !d.revisionStale && <p>Cette version remplacera la leçon déjà envoyée, sans la mettre en double. Si l’enfant l’a déjà commencée, son appareil peut garder l’ancien texte.</p>}
      {d.review?.direct && <p>{lesson ? 'Leçon envoyée' : 'Devoir envoyé'} directement par Claude, avec votre autorisation.</p>}
      {!pendingChange && refreshControls}
      {d.status === "draft" ? (
        <div className="space-y-4 border-t border-line pt-5">
          {pendingChange ? <a href={`#${draftVersionId}`} className="underline">Revenir à la demande de modification</a> : feedbackPanel}
          <label className="flex items-start gap-3">
            <input
              type="checkbox"
              disabled={busy || refreshRequired || d.feedback?.state === 'requested'}
              checked={reviewed}
              onChange={(e) => setReviewed(e.target.checked)}
              className="mt-1"
            />
            {observatory ? "J’ai rejoué l’expérience et relu ce que verra l’enfant." : originalMission ? "J’ai relu le devoir original, ses documents et ses réponses." : originalEnglish ? "J’ai relu le cours d’anglais, ses exercices et ses réponses." : original ? "J’ai relu le cours original, ses exercices et ses réponses." : "J’ai relu le texte lu sur la photo, puis tous les textes, questions et réponses que l’enfant verra."}
          </label>
          {!d.revisionStale && d.feedback?.state !== 'requested' && <p className="text-sm text-ink-soft">
            {release
              ? `La fiche arrivera à partir du ${frenchDayMonth(release)} ${release.slice(0, 4)}, quand l’enfant ouvrira Précepteur sur un appareil connecté à Internet.`
              : "La fiche arrivera quand l’enfant ouvrira Précepteur sur un appareil connecté à Internet."}
          </p>}
          {blockedSteps.length > 0 && <p role="status" className="font-semibold">
            Envoi en attente. Demandez à Claude de compléter les documents {blockedSteps.length === 1 ? 'de l’étape' : 'des étapes'} {blockedSteps.join(', ')}.
          </p>}
          <div className="flex flex-wrap gap-4">
            <Button
              aria-describedby={missingAudio ? pronunciationStatusId : undefined}
              disabled={
                d.revisionStale || d.feedback?.state === 'requested' || blockedSteps.length > 0 || !reviewed || busy || refreshRequired || remainingWords.length > 0 || (!original && !observatory && !d.transcription) || (!!observatory && policy === "forbidden") ||
                (!!lesson && policy === "forbidden")
              }
              onClick={() =>
                void perform(() =>
                  transport("publish", {
                    draft_id: d.id,
                    version: d.version,
                    reviewed: true,
                    verified_steps: verified,
                    school_ai_policy: policy,
                    ...(lesson && localOnly && { lesson_local_only: true }),
                    ...(mission && localOnly && { mission_local_only: true }),
                  }),
                  true,
                )
              }
            >
              {busy ? "Envoi…" : `Envoyer à ${childName}`}
            </Button>
            <Button
              disabled={busy || refreshRequired}
              variant="secondary"
              onClick={() =>
                void perform(() =>
                  transport("discard", { draft_id: d.id, version: d.version }),
                )
              }
            >
              Jeter
            </Button>
          </div>
        </div>
      ) : d.status === "published" ? (
        <Button
          disabled={busy || refreshRequired}
          variant="secondary"
          onClick={() =>
            void perform(() =>
              transport("retract", {
                draft_id: d.id,
                version: d.version,
              }),
              true,
            )
          }
        >
          Demander le retrait
        </Button>
      ) : null}
      {d.status === "retracted" ? (
        <p>
          Le contenu sera retiré quand l’enfant ouvrira Précepteur avec Internet.
          S’il est déjà commencé, il reste sur l’appareil de l’enfant.
        </p>
      ) : null}
    </article>
  );
}
function Settings({
  data,
  reload,
}: {
  data: Data;
  reload: () => Promise<void>;
}) {
  const active = useActiveAgentView();
  const addressIssue = claudeEndpointIssue(data.mcp_url);
  const [client, setClient] = useState<ClaudeCredentials | null>(null);
  const [clients, setClients] = useState<ClaudeClient[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [backupCode, setBackupCode] = useState("");
  const [clientsReady, setClientsReady] = useState(false);
  const [clientsChecking, setClientsChecking] = useState(true);
  const [clientsError, setClientsError] = useState("");
  const [clientsRetry, setClientsRetry] = useState(0);
  const pendingClientsRead = useRef<symbol | null>(null);
  const refreshClients = useCallback(() => {
    pendingClientsRead.current = null;
    setClientsRetry(value => value + 1);
  }, []);
  useEffect(() => {
    const read = Symbol();
    pendingClientsRead.current = read;
    setClientsError("");
    setClientsChecking(true);
    void agentFetch<{ clients: ClaudeClient[] }>("auth", {
      action: "clients",
    })
      .then((r) => {
        if (pendingClientsRead.current !== read) return;
        setClients(r.clients);
        setClient((current) =>
          current && !r.clients.some((item) => item.id === current.client_id)
            ? null
            : current,
        );
        setClientsReady(true);
      })
      .catch((e) => {
        if (pendingClientsRead.current === read) {
          setClientsReady(false);
          setClientsError(
            errorMessage(e, "La liste des connexions n’a pas pu se charger. Vérifiez votre connexion à Internet, puis réessayez."),
          );
        }
      })
      .finally(() => {
        if (pendingClientsRead.current === read) {
          pendingClientsRead.current = null;
          setClientsChecking(false);
        }
      });
    return () => {
      if (pendingClientsRead.current === read) pendingClientsRead.current = null;
    };
  }, [clientsRetry]);
  const run = async (fn: () => Promise<void>) => {
    if (busy || !active.current) return;
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      if (active.current)
        setError(errorMessage(e, "Cette action n’a pas marché. Vérifiez votre connexion à Internet, puis réessayez."));
    } finally {
      if (active.current) setBusy(false);
    }
  };
  const [unconfirmed, setUnconfirmed] = useState(false);
  const readChoices = async () => {
    try {
      await reload();
      if (active.current) setUnconfirmed(false);
    } catch (e) {
      if (active.current) setUnconfirmed(true);
      throw e;
    }
  };
  // Une réponse perdue ne dit pas si le serveur a enregistré le choix. Relire sans rejouer la modification.
  const saveChoice = (path: string, change: { child: string; createdAtUtc?: string; enabled: boolean }) =>
    run(async () => {
      try {
        await agentFetch(path, change, 'PUT');
      } finally {
        if (active.current) await readChoices();
      }
    });
  const reloadChoices = unconfirmed ? (
    <div className="space-y-2 rounded-btn bg-cap-soft p-3">
      <p>Les autorisations ne sont pas confirmées. Actualisez-les avant de modifier ce choix.</p>
      <Button size="sm" variant="secondary" aria-disabled={busy} onClick={() => void run(readChoices)}>Relire les autorisations</Button>
    </div>
  ) : null;
  const correctionChoices = (kind: 'lesson' | 'mission' | 'paper') => {
    const choices = kind === 'paper' ? data.paperCorrectionChildren : kind === 'lesson' ? data.lessonCorrectionChildren : data.missionCorrectionChildren;
    return data.children.filter(c => !c.placeholder && c.createdAtUtc).map(c => (
      <label key={c.key} className="flex min-h-11 items-start gap-3">
        <input type="checkbox" className="mt-1 size-5 shrink-0" disabled={busy}
          checked={allowedFor(c, choices)}
          onChange={event => {
            const enabled = event.currentTarget.checked;
            void saveChoice(kind === 'paper' ? 'paper-correction-default' : kind === 'lesson' ? 'lesson-correction-default' : 'mission-correction-default',
              { child: c.key, createdAtUtc: c.createdAtUtc, enabled });
          }} />
        {kind === 'paper' ? `Autoriser les photos d’exercices de ${c.name}` : kind === 'lesson' ? `Corriger par défaut les réponses rédigées ou dictées de ${c.name}` :
          `Corriger par défaut les réponses rédigées des devoirs de ${c.name}`}
      </label>
    ));
  };
  const changeConnection = (fn: () => Promise<void>) =>
    run(async () => {
      try {
        await fn();
      } catch (e) {
        // Une écriture peut être enregistrée même si sa réponse réseau est perdue.
        // On relit les identifiants présents sans rejouer une création ou révocation.
        if (active.current) {
          setClientsReady(false);
          refreshClients();
        }
        throw new Error(
          `${errorMessage(e, "Cette modification n’a peut-être pas été enregistrée.")} La liste des connexions se recharge pour vérifier ce qui a été enregistré.`,
        );
      }
    });
  // The local endpoint still has a parent connection list, even without the Claude guide.
  useRefreshConnectionsOnReturn(Boolean(addressIssue), refreshClients);
  const reconcileClientWrite = () => {
    // Ignore the old snapshot before applying the mutation; reread changes to the other clients too.
    if (pendingClientsRead.current !== null) refreshClients();
  };
  const createClient = () => void changeConnection(async () => {
    const created = await agentFetch<ClaudeCredentials>("auth", { action: "create_client", label: "Claude" });
    if (!active.current) return;
    reconcileClientWrite();
    setClient(created);
    setClients(value => [...value.filter(c => c.id !== created.client_id), { id: created.client_id, label: "Claude", connected: false }]);
  });
  return (
    <div className="space-y-8">
      <FamilyChoices data={data} busy={busy} uncertain={unconfirmed} refresh={() => void run(readChoices)} />
      {addressIssue && <AddressNotice issue={addressIssue} />}
      {!addressIssue && <ClaudeConnectionGuide key={data.mcp_url} mcpUrl={data.mcp_url} automatic={data.claude_identity_supported === true} client={client} clients={clients}
        ready={clientsReady} checking={clientsChecking} error={clientsError} busy={busy}
        onCreate={createClient} onRefresh={refreshClients} onForget={() => setClient(null)} />}
      {error ? <p role="alert">{error}</p> : null}
      <ImageLibrary />
      <section id="envoi-lecons" className="scroll-mt-4 space-y-3 rounded-xl border border-line p-4" aria-label="Envoi des leçons">
        <h2 tabIndex={-1} className="font-display text-xl">Envoi des leçons</h2>
        <p>Par défaut, vous relisez chaque leçon avant son envoi. Si vous cochez la case, la leçon arrive directement chez votre enfant. Il y lit qu’elle a été préparée avec l’aide d’une IA.</p>
        {reloadChoices ?? data.children.filter(c => !c.placeholder).map(c => (
          <label key={c.key} className="flex min-h-11 items-start gap-3">
            <input type="checkbox" className="mt-1 size-5 shrink-0" disabled={busy}
              checked={allowedFor(c, data.directLessonChildren)}
              onChange={e => {
                const enabled = e.currentTarget.checked;
                void saveChoice("lesson-publication", { child: c.key, enabled });
              }} />
            Autoriser Claude à envoyer et à mettre à jour les leçons de {c.name} sans votre relecture
          </label>
        ))}
        {data.children.every(c => c.placeholder) && <p>Ajoutez d’abord un enfant à la famille pour faire ce choix.</p>}
      </section>
      <section id="correction-lecons" className="scroll-mt-4 space-y-3 rounded-xl border border-line p-4" aria-label="Correction des leçons">
        <h2 tabIndex={-1} className="font-display text-xl">Correction des leçons avec Codex</h2>
        <p>Codex est une IA de la société OpenAI. Il corrige les réponses rédigées ou dictées dès que l’enfant les valide. L’enfant peut ensuite demander une autre explication ou défendre sa réponse. OpenAI reçoit la consigne, la réponse, le texte de la leçon et l’idée attendue. Les questions à choix et l’enregistrement de la voix ne sont pas envoyés.</p>
        <p>Codex utilise l’abonnement ChatGPT du responsable de la famille. Précepteur ne vous demande aucun paiement.</p>
        {reloadChoices ?? correctionChoices('lesson')}
        <p className="text-sm text-ink-soft">Ce réglage vaut pour les prochaines leçons et leurs mises à jour, y compris celles préparées par Claude. L’interdiction d’un enseignant passe toujours avant. Une leçon pour laquelle vous avez désactivé Codex reste sans Codex. Pour changer une leçon déjà envoyée, ouvrez <Link className="underline" href="/parents/a-valider">Cours et devoirs à relire</Link>, puis « Correction des leçons avec Codex ».</p>
      </section>
      <section id="envoi-devoirs" className="scroll-mt-4 space-y-3 rounded-xl border border-line p-4" aria-label="Envoi des devoirs">
        <h2 tabIndex={-1} className="font-display text-xl">Envoi des devoirs</h2>
        <p>Par défaut, vous relisez chaque devoir avant son envoi. Si vous cochez la case, le devoir arrive directement chez votre enfant. La correction des réponses se règle séparément, dans « Correction des devoirs avec Codex ».</p>
        {reloadChoices ?? data.children.filter(c => !c.placeholder).map(c => (
          <label key={c.key} className="flex min-h-11 items-start gap-3">
            <input type="checkbox" className="mt-1 size-5 shrink-0" disabled={busy}
              checked={allowedFor(c, data.directMissionChildren)}
              onChange={e => {
                const enabled = e.currentTarget.checked;
                void saveChoice("mission-publication", { child: c.key, enabled });
              }} />
            Autoriser Claude à envoyer les devoirs de {c.name} sans votre relecture
          </label>
        ))}
        {data.children.every(c => c.placeholder) && <p>Ajoutez d’abord un enfant à la famille pour faire ce choix.</p>}
      </section>
      <section id="correction-papier" className="scroll-mt-4 space-y-3 rounded-xl border border-line p-4" aria-label="Correction sur papier">
        <h2 tabIndex={-1} className="font-display text-xl">Correction sur papier avec Codex</h2>
        <p>Quand un exercice le permet, l’enfant photographie sa feuille et Codex lui donne des conseils. OpenAI reçoit la consigne et la photo, après vérification par l’enfant. Masquez les noms et les visages. Précepteur garde les conseils reçus, pas la photo.</p>
        {reloadChoices ?? correctionChoices('paper')}
        <p className="text-sm text-ink-soft">Décochez pour arrêter les prochains envois. L’interdiction d’un enseignant, ou un refus réglé sur une fiche, passe toujours avant ce réglage.</p>
      </section>
      <section id="correction-devoirs" className="scroll-mt-4 space-y-3 rounded-xl border border-line p-4" aria-label="Correction des devoirs">
        <h2 tabIndex={-1} className="font-display text-xl">Correction des devoirs avec Codex</h2>
        <p>Codex relit chaque réponse rédigée dès que l’enfant la valide. Il vérifie le sens et la formulation. Il aide aussi quand le corrigé ne reconnaît pas une réponse, ou quand l’enfant demande un conseil sur son essai. OpenAI reçoit la réponse, écrite ou dictée, avec la consigne, le texte du document et le corrigé. Les cases cochées et les réponses déjà reconnues ne sont pas envoyées.</p>
        {reloadChoices ?? correctionChoices('mission')}
        <p className="text-sm text-ink-soft">Ce choix concerne les prochains devoirs, y compris ceux que Claude envoie. L’interdiction d’un enseignant passe toujours avant. Pour changer un devoir déjà envoyé, ouvrez <Link className="underline" href="/parents/a-valider">Cours et devoirs à relire</Link>, puis « Correction des devoirs avec Codex ».</p>
      </section>
      <details className="space-y-4 rounded-xl border border-line p-4">
        <summary className="cursor-pointer font-semibold">Gérer les connexions et les clés d’accès</summary>
        <p className="mt-4 text-sm text-ink-soft">Une connexion en attente ne marche pas encore dans Claude. Si vous retirez une connexion, elle n’a plus accès aux brouillons.</p>
        {addressIssue && clientsError && <div role="alert"><p>{clientsError}</p>
          <Button disabled={clientsChecking} onClick={refreshClients}>Réessayer le chargement des connexions</Button></div>}
        <Button disabled={busy || !clientsReady} onClick={createClient}>{addressIssue ? "Créer des codes pour un essai technique" : "Créer une autre connexion Claude"}</Button>
        {addressIssue && client && <div className="space-y-3">
          <ClientCodes client={client} />
          <Button variant="ghost" onClick={() => setClient(null)}>Fermer les codes de connexion</Button>
        </div>}
        {clients.map((c) => (
          <div key={c.id} className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
            <div className="min-w-0">
              <p>{c.label} · {!clientsReady ? "État à vérifier" : c.connected ? (c.can_prepare === true ? "Autorisée" : c.can_prepare === false ? "Droits limités" : "Droits à vérifier") : "En attente d’autorisation"}</p>
              <p id={`connection-${c.id}`} className="break-all text-sm text-ink-soft">
                Identifiant : <code>{c.id}</code>
              </p>
            </div>
            <Button
              variant="secondary"
              className="shrink-0"
              disabled={busy || !clientsReady}
              aria-describedby={`connection-${c.id}`}
              onClick={() =>
                void changeConnection(async () => {
                  await agentFetch("auth", {
                    action: "revoke_client",
                    client_id: c.id,
                  });
                  if (!active.current) return;
                  reconcileClientWrite();
                  setClients((v) => v.filter((x) => x.id !== c.id));
                  if (client?.client_id === c.id) setClient(null);
                })
              }
            >
              Retirer cette connexion
            </Button>
          </div>
        ))}
        <details>
          <summary>Ajouter une clé d’accès de secours</summary>
          <p className="my-3">
            Ouvrez cette page sur votre autre appareil, ou préparez votre clé de
            sécurité. Saisissez le code famille, puis suivez la demande qui
            s’affiche. Cette deuxième clé d’accès vous permettra d’entrer encore
            si votre appareil principal est perdu.
          </p>
          <label className="block">
            Code famille
            <input
              type="password"
              disabled={busy}
              value={backupCode}
              autoComplete="off"
              onChange={(e) => setBackupCode(e.target.value)}
              className="ml-3 rounded-xl border border-line bg-paper p-2"
            />
          </label>
          <Button
            disabled={busy || !backupCode}
            variant="secondary"
            onClick={() =>
              void run(async () => {
                await unlockParent();
                if (!active.current) return;
                await registerParent(backupCode, () => active.current);
                if (!active.current) return;
                setBackupCode("");
              })
            }
          >
            Ajouter ma clé de secours
          </Button>
        </details>
      </details>
      <details id="profil-partage" className="scroll-mt-4 space-y-5 rounded-xl border border-line p-4">
        <summary className="cursor-pointer font-semibold">Choisir ce que Claude peut connaître de votre enfant</summary>
        <p>
          Si vous n’enregistrez rien ici, Claude utilise le prénom ou le surnom de la liste de la famille, et écrit dans le style Équilibré. Vous choisissez aussi les passions à partager.
        </p>
        <p>Si vous avez accepté les deux autorisations de la connexion, Claude peut aussi voir les leçons à faire, terminées ou archivées, les brouillons et les envois. Il ne voit ni les réponses de l’enfant, ni ses notes, ni son journal.</p>
        {data.children.map((c) => (
          <ProfileForm
            key={c.key}
            child={c}
            initial={data.profiles.find((p) => p.child === c.key)}
            reload={reload}
          />
        ))}
      </details>
      <details className="space-y-3 rounded-xl border border-line p-4">
        <summary className="cursor-pointer font-semibold">Bien photographier un cours, et savoir ce qui est gardé</summary>
        <p>
          Prenez une page par photo, vue de dessus, dans l’ordre et sans ombre.
          Masquez les noms, les notes et les réponses de l’enfant. Reprenez les
          zones floues. Ne mentionnez pas de diagnostic dans la conversation.
        </p>
        <p>
          Les photos données à Claude restent chez Claude, pas dans Précepteur. Précepteur garde les
          textes lus sur les photos 14 jours, les brouillons inactifs 14 jours
          et les envois 30 jours après leur date de disponibilité. Les cours
          reçus restent dans la mémoire de l’appareil de l’enfant.
          Vous pouvez supprimer la conversation dans Claude après votre relecture.
        </p>
        <p>
          Pour un cours d’anglais envoyé avec du son, le serveur garde aussi le titre et la liste des sons autorisés pour cet enfant. Vous pouvez retirer l’écoute depuis « Cours et devoirs à relire ».
        </p>
        <p>
          Si vous changez de conversation avant de créer le brouillon, demandez à Claude de reprendre la fiche. Avec le même compte et la même connexion, il peut retrouver le texte scolaire enregistré pendant 14 jours. Il ne retrouve pas un document signalé comme contenant des noms, des annotations ou des réponses.
        </p>
      </details>
      <details className="space-y-4">
        <summary>Autres aides et services d’IA</summary>
        <ProviderSetupPanel />
        <section className="space-y-3">
          <h2 className="font-display text-2xl">Relire une demande d’aide</h2>
          <p>Votre enfant a préparé une demande d’aide ? Relisez-la avec les deux codes affichés sur son appareil. Rien n’est envoyé à une IA pendant cette relecture.</p>
          <Link href="/parents/reglages/agent/relire-aide" className="inline-flex min-h-11 items-center underline">Relire une demande d’aide</Link>
        </section>
      </details>
    </div>
  );
}
function ProfileForm({
  child,
  initial,
  reload,
}: {
  child: { key: string; name: string };
  initial?: AgentProfile;
  reload: () => Promise<void>;
}) {
  const active = useActiveAgentView();
  const [band, setBand] = useState<AgentProfile["age_band"]>(
    initial?.age_band ?? "aventurier",
  );
  const [grade, setGrade] = useState(initial?.grade ?? "6e");
  const [subjects, setSubjects] = useState<AgentProfile["subjects"]>(
    initial?.subjects ?? agentSubject.options,
  );
  const [passions, setPassions] = useState(
    initial?.passions.map((p) => p.label).join(", ") ?? "",
  );
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Card className="space-y-4 p-5">
      <h3 className="font-display text-xl">{child.name}</h3>
      <label className="block">
        Style des textes
        <select
          className="ml-3 rounded-xl border border-line bg-paper p-2"
          disabled={busy}
          value={band}
          onChange={(e) => setBand(e.target.value as typeof band)}
        >
          <option value="explorateur">Ludique</option>
          <option value="aventurier">Équilibré</option>
          <option value="pilote">Épuré</option>
        </select>
      </label>
      <p className="text-sm text-ink-soft">
        Une consigne aura {WRITING_RULES[band].instruction_words} mots au plus, et une question{" "}
        {WRITING_RULES[band].max_choices} choix au plus.
      </p>
      <label className="block">
        Classe
        <input
          disabled={busy}
          value={grade}
          maxLength={12}
          onChange={(e) => setGrade(e.target.value)}
          className="ml-3 rounded-xl border border-line bg-paper p-2"
        />
      </label>
      <fieldset className="space-y-2">
        <legend>Matières autorisées pour Claude</legend>
        {agentSubject.options.map(value => (
          <label key={value} className="mr-4 inline-flex items-center gap-2">
            <input
              type="checkbox"
              disabled={busy}
              checked={subjects.includes(value)}
              onChange={(event) =>
                setSubjects(
                  event.target.checked
                    ? [...subjects, value]
                    : subjects.filter((subject) => subject !== value),
                )
              }
            />
            {SUBJECT_LABELS[value]}
          </label>
        ))}
        {!subjects.length ? <p>Choisissez au moins une matière.</p> : null}
      </fieldset>
      <label className="block">
        Passions à partager (facultatif, séparées par des virgules)
        <input
          disabled={busy}
          value={passions}
          maxLength={200}
          onChange={(e) => setPassions(e.target.value)}
          className="mt-2 block w-full rounded-xl border border-line bg-paper p-2"
        />
      </label>
      <p className="text-sm text-ink-soft">
        Claude verra ces mots. Laissez vide pour ne partager aucune passion.
      </p>
      <div className="flex flex-wrap gap-4">
        <Button
          disabled={busy || !subjects.length}
          onClick={async () => {
            setBusy(true);
            setMessage("");
            try {
              await agentFetch(
                "profile",
                {
                  child: child.key,
                  age_band: band,
                  grade,
                  subjects,
                  passions: passions
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean)
                    .map((label) => ({
                      label,
                      nuance: "Exemples occasionnels",
                    })),
                },
                "PUT",
              );
              if (!active.current) return;
              await reload();
              if (active.current) setMessage("Profil partagé enregistré.");
            } catch (e) {
              if (!active.current) return;
              setMessage(
                errorMessage(e, "Le profil partagé n’a pas été enregistré. Vérifiez votre connexion à Internet, puis réessayez."),
              );
            } finally {
              if (active.current) setBusy(false);
            }
          }}
        >
          Enregistrer le partage
        </Button>
        <a
          className="self-center text-accent underline"
          href={`/api/agent/export?child=${encodeURIComponent(child.key)}`}
        >
          Télécharger les données liées à Claude
        </a>
      </div>
      <details>
        <summary>Effacer les données liées à Claude pour cet enfant</summary>
        <p className="my-3">
          Cette action est définitive. Elle efface du serveur le profil
          partagé, les textes lus sur les photos, les brouillons et les
          envois. Les contenus déjà reçus restent sur les appareils.
        </p>
        <Button
          disabled={busy}
          variant="secondary"
          onClick={async () => {
            setBusy(true);
            try {
              await unlockParent();
              if (!active.current) return;
              await agentFetch("child", { child: child.key }, "DELETE");
              if (!active.current) return;
              setBand("aventurier");
              setGrade("6e");
              setSubjects(agentSubject.options);
              setPassions("");
              await reload();
              if (active.current) setMessage("Les données liées à Claude sont effacées.");
            } catch (e) {
              if (!active.current) return;
              setMessage(
                errorMessage(e, "Les données n’ont pas été effacées. Vérifiez votre connexion à Internet, puis réessayez."),
              );
            } finally {
              if (active.current) setBusy(false);
            }
          }}
        >
          Confirmer avec ma clé et effacer
        </Button>
      </details>
      {message ? <p role="status">{message}</p> : null}
    </Card>
  );
}
