'use client';

import { Scissors } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type ClipboardEvent, type FormEvent } from 'react';
import {
  SlicedHomeworkMissionSchema,
  type SlicedHomeworkMission,
  type SubjectBridgeColor,
} from '@/ai/schemas/monoconsigne.schema';
import { DEFAULT_SYNC_CHILD_KEY, resolveSyncChildKey, sameChildName, useActiveSyncLink } from '@/stores/syncRecipients';
import { useFamilyStore, useIsDemoProfile } from '@/stores/useFamilyStore';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useProfileStore } from '@/stores/useProfileStore';
import { localIsoDay } from '@/engines/daily-life/day-clock';
import { joinAgendaPieces, readHomeworkAgenda } from '@/engines/daily-life/homework-agenda';
import { otherSubjectNamedIn } from '@/engines/scaffolding-6e/other-subjects';
import { Button, ButtonLink, Card, Segmented, SubjectBadge, subjectNameOf, SUBJECTS } from '@/ui/kit';
import { MissionDates } from '@/ui/mission/MissionDates';
import { BusyButton, Callout, LiveNote, Section, useLiveMessage } from '../blocks';
import { RetryButton } from '../RetryButton';
import { CheckRow, TextArea, TextField } from '../fields';
import { formatNumber } from '../format';
import { DensityPreview } from './DensityPreview';
import { readHomeworkDraft, writeHomeworkDraft } from './draft';
import { SentList } from './SentList';
import { PreviewBeforeSend } from './PreviewBeforeSend';
import { StepsPreview } from './StepsPreview';
import { timeoutSignal, useSyncFamily, useSyncStatus } from '@/ui/sync/client';
import { useSharedSyncReport } from '@/ui/sync/sharedSyncReport';
import { ParentRightsGate } from '@/ui/sync/ParentRightsGate';
import { preferredRecipient, recipientChoices, type RecipientChoice } from '@/ui/sync/recipients';
import { childLabelOf } from '@/ui/childLabel';
import { ALL_HOMEWORK_SUBJECTS, homeworkSubjectsForGrade } from '@/ui/grade';
import { de } from '@/ui/text';

type SourceOrigin = 'PARENT_PRE_ONBOARDING_D13' | 'WINDOWS_CLIPBOARD_CAPTURE' | 'PRONOTE_PASTE';

/** Origine proposée au départ, et origines qu'on peut choisir : deux, sans valeur trompeuse préréglée. */
export const DEFAULT_SOURCE: SourceOrigin = 'PARENT_PRE_ONBOARDING_D13';
export const SOURCE_CHOICES: Array<{ value: SourceOrigin; label: string }> = [
  { value: 'PARENT_PRE_ONBOARDING_D13', label: 'Tapé ou collé' },
  { value: 'PRONOTE_PASTE', label: 'Copié depuis Pronote' },
];

const EXAMPLE_TEXT =
  'Un ferry embarque 180 voitures sur le pont garage et 45 camions. Chaque camion occupe la place de 3 voitures. 1) Calcule l’équivalent en voitures des 45 camions. 2) Déduis-en la place totale occupée sur le pont garage et justifie ta réponse.';

const MIN_LENGTH = 5;

/**
 * Délai d'attente du découpage et de l'envoi (`POST /api/ingest/pre-onboard`). Sans lui, un serveur qui accepte la connexion et ne répond
 * jamais laissait « Envoi… » sans fin. Généreux : le découpage d'un énoncé de 6 000 caractères et l'envoi aux appareils tiennent en
 * quelques secondes, 30 n'est atteint que par un serveur en difficulté.
 */
export const PRE_ONBOARD_TIMEOUT_MS = 30_000;

/** La demande a dépassé son délai (et non un réseau coupé) : le serveur a pu la recevoir, on ne sait pas. */
function timedOut(failure: unknown): boolean {
  const name = (failure as { name?: unknown } | null)?.name;
  return name === 'TimeoutError' || name === 'AbortError';
}

/**
 * Longueur maximale d'un énoncé, mesurée sur le texte sans espaces autour : celle du serveur
 * (`MAX_STATEMENT_LENGTH` dans `app/api/ingest/pre-onboard/route.ts`, qui ne peut pas l'exporter). Un test garde les deux
 * d'accord. Le même plafond vaut pour un devoir rangé sur cet appareil : un énoncé qu'un envoi refuserait ne doit pas
 * passer ici et se retrouver autrement dans la soute.
 */
export const MAX_STATEMENT_LENGTH = 6000;
/** À partir de cette part du plafond, le champ dit où l'on en est. */
const COUNTER_FROM = 0.9;

/** Ce qui est arrivé au dernier devoir préparé, dit sans enjoliver. */
type Delivery = 'local' | 'sent' | 'fallback';

/** Un devoir à préparer : le texte entier du formulaire, ou un des devoirs d'un cahier de textes (un par matière, ou un par jour). */
interface HomeworkPayload {
  rawStatementText: string;
  subjectBridgeColor: SubjectBridgeColor;
  exerciseReference: string | undefined;
  title: string | undefined;
  sourceOrigin: SourceOrigin;
}

/** Un devoir préparé : la mission, où elle est allée, et si elle était déjà dans la soute. */
interface Delivered {
  mission: SlicedHomeworkMission;
  how: Delivery;
  duplicate: boolean;
}

/** « Maths, Français et Anglais », « lundi, mardi et jeudi » : les matières ou les jours d'une liste de devoirs, chacun dit une fois, dans l'ordre. */
function subjectsLine(names: string[]): string {
  const unique = [...new Set(names)];
  return unique.length > 1 ? `${unique.slice(0, -1).join(', ')} et ${unique[unique.length - 1]}` : (unique[0] ?? '');
}

/** « lundi 19 octobre » en tête d'une ligne : « Lundi 19 octobre ». */
const capitalizeDay = (day: string): string => day.charAt(0).toUpperCase() + day.slice(1);

/** Où part un devoir : la soute d'un prénom de la liste famille, ou celle de l'enfant suivi (famille à un enfant). */
function destinationOf(recipient: RecipientChoice | null, childName: string): string {
  if (recipient && recipient.name === null) return 'les appareils où aucun prénom n’est choisi';
  return `la liste de devoirs ${de(recipient?.name ?? childName)}`;
}

/**
 * Pré-embarquement à distance : le parent colle l’énoncé, le Précepteur le découpe
 * en étapes (deux versions préparées) et le range dans la soute de l’enfant.
 *
 * - Synchronisation active, appareil associé et droits parent reconnus par le serveur (confirmation parent sur ce
 *   navigateur, ou compte d’un parent) : le serveur découpe le devoir et l’envoie aux
 *   appareils de l’enfant (SSE). Avec plusieurs enfants dans la liste famille, le parent choisit le
 *   destinataire (l’enfant suivi ici est proposé d’office). La liste « Envoyés » montre s’il est arrivé.
 * - Sinon : le devoir est découpé ici et rangé dans la soute de cet appareil. Rien ne part
 *   sur le réseau (avant, une copie partait au serveur sans servir à rien).
 */
export function PreOnboardForm() {
  const childName = useProfileStore((s) => s.childName);
  // Pour les phrases : « votre enfant » tant que le profil n'a pas de prénom (childName reste la donnée brute).
  const childLabel = childLabelOf(childName);
  const preOnboard = usePrecepteurStore((s) => s.preOnboardNewHomeworkMission);
  const age = useProfileStore((s) => s.age);
  const gradeLevel = usePrecepteurStore((s) => s.gradeLevel);

  const [chosenSubject, setSubject] = useState<SubjectBridgeColor>('ROUGE_MATHS');
  // Le devoir commencé avant de quitter la page (ou de la recharger) est retrouvé : un énoncé de Pronote, c'est plusieurs minutes de travail.
  const followedId = useFamilyStore((s) => s.activeProfileId);
  const [draft] = useState(() => readHomeworkDraft(followedId));
  const [reference, setReference] = useState(draft?.reference ?? '');
  const [title, setTitle] = useState(draft?.title ?? '');
  const [rawText, setRawText] = useState(draft?.rawText ?? '');
  // Par défaut « Tapé ou collé » : l'énoncé est celui que le parent vient de taper ou de coller. « Copié depuis Pronote »
  // ne se choisit qu'en connaissance de cause (avant, ce choix préréglé étiquetait faussement tout ce qui était tapé).
  const [source, setSource] = useState<SourceOrigin>(DEFAULT_SOURCE);
  const [imageNotice, setImageNotice] = useState(false);
  const statementField = useRef<HTMLTextAreaElement>(null);
  // Le ou les devoirs préparés au dernier envoi (plusieurs pour un cahier de textes de plusieurs matières), montrés en aperçu.
  const [created, setCreated] = useState<SlicedHomeworkMission[]>([]);
  const [delivery, setDelivery] = useState<Delivery | null>(null);
  // Le devoir est découpé et le champ s'est vidé (« Découper » devient inactif) : le focus va à l'aperçu du devoir, qui apparaît
  // plus bas, pour le relire (au lieu de tomber sur la page).
  const preview = useRef<HTMLHeadingElement>(null);
  const note = useLiveMessage();
  // Chaque frappe est rangée (voir `draft.ts`) ; l'ajout du devoir vide les champs, donc efface le brouillon.
  useEffect(() => {
    writeHomeworkDraft(followedId, { rawText, reference, title });
  }, [followedId, rawText, reference, title]);
  useEffect(() => {
    if (draft) note.say('Le devoir que vous étiez en train de saisir a été retrouvé.');
    // une seule annonce, à l'ouverture de la page
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [sentTo, setSentTo] = useState<RecipientChoice | null>(null);
  const [recipientKey, setRecipientKey] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sentVersion, setSentVersion] = useState(0);
  const error = useLiveMessage();
  const { status: sync, refresh: refreshSync } = useSyncStatus();
  // Envoyer à un enfant demande les droits parent (Tome 10 §4.5) : la confirmation parent de ce navigateur, vérifiée par le serveur,
  // jamais le seul code à quatre chiffres. Sans elle, l'appareil (partagé entre parents et enfants) garde le devoir ici.
  const remote = Boolean(sync?.enabled && sync.paired && sync.parentRights);
  const pairedWithoutRights = Boolean(sync?.enabled && sync.paired && !sync.parentRights);
  const [confirmingParent, setConfirmingParent] = useState(false);
  // Un devoir rangé ici voyage avec le travail de l'enfant quand celui-ci est partagé entre ses appareils (`SharedStateSync`, qu'il y
  // ait un code famille ou un compte parent) : c'est le dernier échange qui le dit, pas l'association seule.
  const demo = useIsDemoProfile();
  const shareReport = useSharedSyncReport(followedId);
  const shared = !demo && Boolean(shareReport?.syncedAt) && !shareReport?.block;
  // Avant la réponse du serveur (ou du premier échange d'un appareil relié), on ne sait pas encore : rien n'est affirmé.
  // Un devoir préparé sur l'appareil de l'enfant : les matières de SA classe, comme sur son écran (pas de SVT ni d'Histoire-Géo
  // séparées pour un CE1). Un envoi à distance part vers un enfant dont cet appareil ne connaît pas la classe : toutes restent.
  const subjects = useMemo(
    () => (remote ? [...ALL_HOMEWORK_SUBJECTS] : homeworkSubjectsForGrade(gradeLevel, age)),
    [remote, gradeLevel, age]
  );
  // Une matière qui n'est plus proposée (classe changée, envoi à distance devenu local) cède la place à la première.
  const subject = subjects.includes(chosenSubject) ? chosenSubject : subjects[0];
  const { members, refresh: refreshFamily } = useSyncFamily(remote);
  const link = useActiveSyncLink();
  // Liste inconnue (chargement, serveur muet) : rien n'est envoyé, faute de savoir à qui.
  const familyReady = !remote || Array.isArray(members);
  const choices = Array.isArray(members) ? recipientChoices(members) : [];
  // L'enfant suivi sur cet appareil est proposé d'office s'il reçoit d'un prénom de la liste.
  const receivingKey = link && Array.isArray(members) ? resolveSyncChildKey(link, childName, members) : null;
  const recipient = choices.find((c) => c.key === recipientKey) ?? preferredRecipient(choices, receivingKey);
  const destination = destinationOf(recipient, childLabel);

  // Un cahier de textes collé d'un bloc : un devoir par matière (« Mathématiques : exercice 5 / Français : apprendre la poésie »), chacun
  // avec la matière que sa ligne nomme, ou un devoir par jour (« Lundi : ex 12 p 30 / Mardi : leçon 4 à apprendre »), dans la matière
  // choisie ici quand le texte n'en nomme pas. Le parent peut refuser (« Tout garder en un seul devoir »).
  const agenda = useMemo(() => readHomeworkAgenda(rawText), [rawText]);
  const pieces = useMemo(() => agenda?.pieces ?? [], [agenda]);
  const byDay = agenda?.by === 'jour';
  const [keepAsOne, setKeepAsOne] = useState(false);
  const isAgenda = pieces.length >= 2;
  const split = isAgenda && !keepAsOne;
  useEffect(() => {
    // Le refus vaut pour ce texte-là : le prochain cahier collé est de nouveau découpé.
    if (!isAgenda) setKeepAsOne(false);
  }, [isAgenda]);
  // La matière choisie dans le formulaire sert aux devoirs dont le texte ne nomme pas la matière (un cahier écrit par jours).
  const unnamedSubjects = pieces.some((piece) => piece.subject === null);
  const agendaSubjects = subjectsLine(pieces.map((piece) => subjectNameOf(piece.subject ?? subject, otherSubjectNamedIn(piece.text) ?? undefined, true)));
  const agendaDays = subjectsLine(pieces.flatMap((piece) => (piece.day === null ? [] : [piece.day])));
  const agendaTitle = byDay
    ? `Ce texte contient ${pieces.length} devoirs pour des jours différents`
    : `Ce texte contient ${pieces.length} devoirs de matières différentes`;
  useEffect(() => {
    // Le découpage apparaît sous l'énoncé sans geste du parent : il est dit, pas seulement montré.
    if (isAgenda) {
      note.say(
        byDay
          ? `${agendaTitle} (${agendaDays}) : un devoir sera préparé pour chacun.`
          : `${agendaTitle} (${agendaSubjects}) : un devoir par matière sera préparé.`
      );
    }
    // Seulement quand le texte DEVIENT un cahier de plusieurs devoirs : après un envoi interrompu, ce qui reste dans l'énoncé en est
    // encore un, et l'annonce « 2 devoirs sur 5 envoyés » ne doit pas être remplacée par celle-ci.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAgenda]);

  const statementLength = rawText.trim().length;
  const tooShort = statementLength < MIN_LENGTH;
  const tooLong = statementLength > MAX_STATEMENT_LENGTH;
  const canSubmit = !tooShort && !tooLong && familyReady;
  // Juste après un ajout, le champ est vide parce que c'est réussi : aucun message d'erreur à côté du succès.
  const justAdded = delivery !== null && rawText.trim() === '';
  useEffect(() => {
    if (created.length === 0) return;
    // Un envoi qui a duré : si le parent a déjà repris la saisie (le devoir suivant, une correction), son curseur reste où il est.
    const active = document.activeElement;
    const typing = active instanceof HTMLElement && (active.matches('input, textarea, select') || active.isContentEditable);
    if (!typing) preview.current?.focus();
  }, [created]);
  // Le texte n'est jamais coupé en silence (un collage trop long perdrait la fin, donc des questions) : le champ dit où
  // l'on en est dès qu'on approche du plafond, puis refuse l'envoi en disant de combien on le dépasse.
  // Le décompte (« 6 012 sur 6 000 caractères : 12 de trop ») est dans l'indication, qui n'est pas une zone d'alerte : l'avis de dépassement,
  // lui, ne change pas d'un caractère à l'autre. Avec le décompte dans l'alerte, le lecteur d'écran relisait tout l'avis à CHAQUE frappe.
  const excess = statementLength - MAX_STATEMENT_LENGTH;
  const counter =
    statementLength >= MAX_STATEMENT_LENGTH * COUNTER_FROM
      ? ` ${formatNumber(statementLength)} sur ${formatNumber(MAX_STATEMENT_LENGTH)} caractères${tooLong ? ` : ${formatNumber(excess)} de trop` : ''}.`
      : '';
  const tooLongMessage = tooLong
    ? `L’énoncé est trop long : ${formatNumber(MAX_STATEMENT_LENGTH)} caractères au plus sont acceptés. Raccourcissez-le, ou ajoutez-le en deux devoirs (les premières questions d’un côté, la suite de l’autre).`
    : undefined;

  // Une image collée n’est jamais « lue » : la reconnaissance de texte n’existe pas encore. Mais Word, Excel ou une page web
  // mettent leur texte ET un rendu en image dans le presse-papiers : bloquer tout le collage faisait perdre le texte, que le champ sait
  // recevoir. Seule une image sans texte est refusée ; avec du texte, il est collé et l'avis dit que l'image ne l'a pas été.
  const handlePaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const items = event.clipboardData?.items;
    if (!items) return;
    let hasImage = false;
    let hasText = false;
    let hasHtml = false;
    for (let i = 0; i < items.length; i += 1) {
      if (items[i].type.startsWith('image/')) hasImage = true;
      if (items[i].type === 'text/plain') hasText = true;
      if (items[i].type === 'text/html') hasHtml = true;
    }
    // Word, Excel, une page web : texte ET html ET image. Un fichier image copié dans le Finder ou l'Explorateur n'a que son NOM en texte brut
    // (pas de html) : le nom du fichier se collait comme énoncé.
    if (hasImage && !(hasText && hasHtml)) event.preventDefault();
    setImageNotice(hasImage);
  };

  // L’aperçu et le bouton de préparation partagent exactement les mêmes consignes.
  // Les références et le titre ne s’appliquent qu’à un énoncé unique.
  const payloads = useMemo<HomeworkPayload[]>(() => split
    ? pieces.map(piece => ({
        rawStatementText: piece.text, subjectBridgeColor: piece.subject ?? subject,
        exerciseReference: undefined, title: undefined, sourceOrigin: source,
      }))
    : [{
        rawStatementText: rawText.trim(), subjectBridgeColor: subject,
        exerciseReference: reference.trim() || undefined, title: title.trim() || undefined, sourceOrigin: source,
      }], [split, pieces, subject, rawText, reference, title, source]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit || sending) return;
    error.clear();
    const sentText = rawText.trim();
    const sentReference = reference.trim();
    const sentTitle = title.trim();
    const sentPieces = split ? pieces : [];
    // L'enfant suivi au moment de l'envoi : la page est remontée si le parent en suit un autre, mais la demande continue.
    // Son échec ne doit alors rien ranger dans la soute du nouvel enfant suivi (les soutes ne se mélangent jamais).
    const followedAtStart = useFamilyStore.getState().activeProfileId;

    const keepHere = (payload: HomeworkPayload, how: Delivery): Delivered | null => {
      if (useFamilyStore.getState().activeProfileId !== followedAtStart) return null;
      try {
        // Rangé dans la soute de cet appareil : visible tout de suite, sans réseau. Le même énoncé encore à faire dans la même matière
        // n'est pas ajouté une seconde fois : le devoir qui existe est rendu (voir `preOnboardNewHomeworkMission`).
        const before = new Set(usePrecepteurStore.getState().ferryHoldMissions.map((m) => m.missionId));
        const mission = preOnboard(payload);
        return { mission, how, duplicate: before.has(mission.missionId) };
      } catch {
        error.say('Précepteur n’a pas réussi à découper ce devoir. Vérifiez que l’énoncé est complet, puis réessayez. Votre texte est gardé.', 'trouble');
        return null;
      }
    };

    // L'envoi n'a pas abouti : le devoir n'est rangé ici que s'il est bien pour l'enfant suivi sur cet appareil. Un devoir
    // destiné à un autre enfant n'entre jamais dans la soute de celui-ci (les soutes ne se mélangent pas) : le texte
    // reste dans le formulaire, pour un nouvel essai.
    const keepOrExplain = (payload: HomeworkPayload): Delivered | null => {
      const forFollowedChild =
        !recipient || recipient.name === null || recipient.key === receivingKey || sameChildName(recipient.name, childName);
      if (forFollowedChild) return keepHere(payload, 'fallback');
      error.say(
        `L’envoi vers ${recipient?.name ?? 'cet enfant'} n’a pas abouti. Le devoir n’est pas gardé ici non plus, car cet appareil suit ${childLabel}. Votre texte reste dans le formulaire : réessayez dans un moment.`,
        'trouble'
      );
      return null;
    };

    /** Prépare UN devoir : envoyé au serveur (droits parent ouverts) ou rangé ici. `null` quand il n'a pas abouti : la raison est déjà dite. */
    const deliver = async (payload: HomeworkPayload): Promise<Delivered | null> => {
      if (!remote) return keepHere(payload, 'local');
      try {
        const res = await fetch('/api/ingest/pre-onboard', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...payload,
            // Le jour de cet appareil : « pour demain », « pour jeudi » se comptent à partir de lui, pas du jour du serveur.
            todayIso: localIsoDay(new Date()),
            learnerName: recipient?.name ?? childName,
            child: recipient?.key ?? DEFAULT_SYNC_CHILD_KEY,
          }),
          signal: timeoutSignal(PRE_ONBOARD_TIMEOUT_MS),
        });
        const json = (await res.json().catch(() => null)) as {
          message?: string;
          mission?: unknown;
          sync?: { queued?: boolean; reason?: string };
        } | null;
        const mission = SlicedHomeworkMissionSchema.safeParse(json?.mission);
        if (res.ok && json?.sync?.queued && mission.success) {
          setSentVersion((v) => v + 1);
          return { mission: mission.data, how: 'sent', duplicate: false };
        }
        if (res.status === 400) {
          error.say(json?.message ?? 'Précepteur n’a pas réussi à découper ce devoir. Vérifiez que l’énoncé est complet, puis réessayez. Votre texte est gardé.', 'trouble');
          return null;
        }
        if (json?.sync?.reason === 'UNKNOWN_RECIPIENT' || json?.sync?.reason === 'FAMILY_CHANGED') {
          // Liste famille effacée entre-temps : on ne range pas le devoir ici à la place de l'enfant visé.
          error.say(
            json.sync.reason === 'FAMILY_CHANGED'
              ? 'La liste des enfants a changé pendant l’envoi : le devoir n’est pas parti. Vérifiez pour qui il est, puis renvoyez-le.'
              : 'Ce prénom n’est plus dans la liste des enfants : le devoir n’est pas parti. Choisissez pour qui il est, puis renvoyez-le.',
            'trouble'
          );
          setRecipientKey(null);
          void refreshFamily();
          return null;
        }
        if (json?.sync?.reason === 'NOT_PARENT') {
          // La confirmation parent s'est refermée entre-temps (huit heures passées, ou fermée ailleurs) : rien n'est rangé ici à la
          // place de l'enfant visé, le texte reste dans le formulaire.
          error.say(
            'Le devoir n’est pas parti : votre accès parent doit être confirmé de nouveau sur ce navigateur. Confirmez-le, puis renvoyez le devoir.',
            'trouble'
          );
          void refreshSync();
          return null;
        }
        // Association perdue (code famille changé, appareil révoqué) : on le dit, et le devoir reste ici.
        void refreshSync();
        return keepOrExplain(payload);
      } catch (failure) {
        if (timedOut(failure)) {
          // Le serveur n'a pas répondu à temps : le devoir est peut-être arrivé. Dire « l'envoi n'a pas abouti » ou le ranger ici (au risque
          // d'un doublon) serait deviner ; la liste « Envoyés » est relue, et le texte reste dans le formulaire.
          setSentVersion((v) => v + 1);
          error.say(
            'Le serveur n’a pas répondu au bout de 30 secondes : le devoir est peut-être parti. Regardez la liste « Envoyés » ci-dessous avant de le renvoyer ; rien n’a été rangé sur cet appareil.',
            'trouble'
          );
          return null;
        }
        return keepOrExplain(payload);
      }
    };

    // Les devoirs préparés, dans l'ordre du texte.
    const delivered: Delivered[] = [];
    if (remote) setSending(true);
    try {
      // Du dernier au premier : la soute range le plus récent en tête, le premier devoir du cahier (le plus proche) y arrive donc en
      // dernier et se retrouve le premier que l'enfant verra. Au premier devoir qui n'aboutit pas, on s'arrête : la raison est dite, et
      // ce qui reste à préparer (le début du cahier) reste dans l'énoncé.
      for (const payload of [...payloads].reverse()) {
        const outcome = await deliver(payload);
        if (!outcome) break;
        delivered.unshift(outcome);
      }
    } finally {
      if (remote) setSending(false);
    }
    if (delivered.length === 0) return;

    const last = delivered[delivered.length - 1];
    const allSent = delivered.every((one) => one.how === 'sent');
    setCreated(delivered.map((one) => one.mission));
    setDelivery(last.how);
    setSentTo(allSent ? recipient : null);
    if (payloads.length === 1) {
      const { how, duplicate } = last;
      // Chaque devoir ajouté est annoncé, même si le texte est le même que celui du précédent ; un envoi qui n'a pas abouti
      // (le devoir est rangé ici seulement) n'a pas le ton d'une réussite.
      note.say(
        how === 'sent'
          ? recipient && recipient.name === null
            ? 'Envoyé. Le devoir arrivera sur les appareils où aucun prénom n’est choisi, dès qu’ils seront ouverts.'
            : `Envoyé. Le devoir arrivera dans ${destinationOf(recipient, childLabel)} dès que son appareil sera ouvert.`
          : how === 'fallback'
            ? duplicate
              ? `L’envoi n’a pas abouti : ce devoir était déjà dans la liste de devoirs ${de(childLabel)}, sur cet appareil.`
              : `L’envoi n’a pas abouti : le devoir est rangé dans la liste de devoirs ${de(childLabel)}, sur cet appareil seulement.`
            : duplicate
              ? `Ce devoir est déjà dans la liste de devoirs ${de(childLabel)} : rien n’a été ajouté. Ce qui est déjà fait est gardé.`
              : `Devoir ajouté à la liste de devoirs ${de(childLabel)}, sur cet appareil.`,
        how === 'fallback' ? 'trouble' : duplicate ? 'neutral' : 'ok'
      );
    } else {
      // Un cahier de textes : une seule annonce pour tous ses devoirs, avec leurs matières. Si l'un n'a pas abouti, on dit
      // combien sont préparés ; la raison est dans l'alerte, et le reste est resté dans l'énoncé.
      const count = delivered.length;
      const names = subjectsLine(delivered.map((one) => subjectNameOf(one.mission.subjectBridgeColor, one.mission.subjectLabel, true)));
      const partial = count < payloads.length;
      const fallback = delivered.some((one) => one.how === 'fallback');
      const duplicates = delivered.filter((one) => one.duplicate).length;
      const lead = partial ? `${count} ${count > 1 ? 'devoirs' : 'devoir'} sur ${payloads.length}` : `${count} devoirs`;
      const alreadyThere =
        duplicates > 0 ? ` ${duplicates > 1 ? `${duplicates} y étaient déjà : ils sont gardés tels quels` : 'Un y était déjà : il est gardé tel quel'}.` : '';
      const where = allSent
        ? recipient && recipient.name === null
          ? `${lead} ${count > 1 ? 'envoyés' : 'envoyé'} (${names}). ${count > 1 ? 'Ils arriveront' : 'Il arrivera'} sur les appareils où aucun prénom n’est choisi, dès qu’ils seront ouverts.`
          : `${lead} ${count > 1 ? 'envoyés' : 'envoyé'} (${names}). ${count > 1 ? 'Ils arriveront' : 'Il arrivera'} dans ${destinationOf(recipient, childLabel)} dès que son appareil sera ouvert.`
        : fallback
          ? `L’envoi n’a pas abouti : ${lead} ${count > 1 ? 'rangés' : 'rangé'} dans la liste de devoirs ${de(childLabel)}, sur cet appareil seulement (${names}).${alreadyThere}`
          : `${lead} ${count > 1 ? 'ajoutés' : 'ajouté'} à la liste de devoirs ${de(childLabel)}, sur cet appareil (${names}).${alreadyThere}`;
      note.say(partial ? `${where} Les autres sont encore dans l’énoncé, plus haut.` : where, fallback || partial ? 'trouble' : 'ok');
    }

    // Seuls les champs encore tels qu'ils sont partis sont vidés : ce que le parent a tapé PENDANT un envoi qui dure (le devoir
    // suivant, une correction) reste dans le champ. D'un cahier de textes, seuls les devoirs préparés quittent l'énoncé : ceux qui
    // restent y sont réécrits, un par un, prêts pour un nouvel essai.
    const remaining = sentPieces.slice(0, sentPieces.length - delivered.length);
    setRawText((current) => (current.trim() === sentText ? joinAgendaPieces(remaining) : current));
    // Un seul devoir reste : il repartira dans sa matière (celle du formulaire s'il n'en nomme pas).
    const lastSubject = remaining.length === 1 ? remaining[0].subject : null;
    if (lastSubject) setSubject(lastSubject);
    if (remaining.length === 0) {
      setTitle((current) => (current.trim() === sentTitle ? '' : current));
      setReference((current) => (current.trim() === sentReference ? '' : current));
    }
    setImageNotice(false);
  };

  return (
    <div className="space-y-5">
      <Section
        id="ajouter"
        title="Ajouter un devoir"
        lead={
          remote
            ? `Collez l’énoncé : Précepteur le découpe en petites étapes et l’envoie vers ${destination}.`
            : `Collez l’énoncé : Précepteur le découpe en petites étapes et l’ajoute à la liste de devoirs ${de(childLabel)}, sur cet appareil.`
        }
      >
        <form onSubmit={submit} className="space-y-5">
          <fieldset className="space-y-2">
            <legend className="text-[0.88rem] font-medium text-ink">Matière</legend>
            <Segmented<SubjectBridgeColor>
              label="Matière du devoir"
              value={subject}
              onChange={setSubject}
              options={subjects.map((key) => ({
                value: key,
                label: SUBJECTS[key].short,
                icon: SUBJECTS[key].icon,
              }))}
            />
            {/* La liste dit d'où elle vient : sinon un parent cherche la SVT d'un CE1, ou croit que la classe d'un autre enfant a été lue. */}
            {split && unnamedSubjects ? (
              <p className="text-[0.82rem] text-ink-soft">
                Cette matière sert pour les devoirs dont le texte ne dit pas la matière.
              </p>
            ) : split ? (
              <p className="text-[0.82rem] text-ink-soft">Ce choix ne sert pas ici : la matière de chaque devoir est lue dans le texte.</p>
            ) : remote ? (
              <p className="text-[0.82rem] text-ink-soft">
                Toutes les matières sont proposées : cet appareil ne connaît pas la classe de l’enfant qui recevra le devoir.
              </p>
            ) : subjects.length < ALL_HOMEWORK_SUBJECTS.length ? (
              <p className="text-[0.82rem] text-ink-soft">Les matières de la classe {de(childLabel)}, comme sur son écran.</p>
            ) : null}
          </fieldset>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <TextField
              label="Référence dans le cahier ou sur Pronote"
              placeholder="Ex. 4 p. 52"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              maxLength={40}
            />
            <TextField
              label="Titre court (facultatif)"
              hint="Laissé vide, il est créé automatiquement."
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={80}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.6fr_1fr]">
            <div className="space-y-2">
              <TextArea
                label="Énoncé du professeur"
                hint={`Copiez-le depuis Pronote ou retapez-le, avec toutes les questions.${counter}`}
                error={tooLongMessage}
                ref={statementField}
                placeholder="Collez ici l’énoncé complet…"
                rows={7}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                onPaste={handlePaste}
              />
              {/* Un exemple n'a de sens que devant un champ vide : il remplaçait un énoncé collé (3 000 caractères de Pronote, introuvables en
                  un geste) sans prévenir, et l'annulation du navigateur n'y revenait pas. */}
              {rawText.trim() === '' ? (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setRawText(EXAMPLE_TEXT);
                    // Le bouton disparaît avec le champ vide : le focus passe au champ (et non au titre de la section), et l'insertion est dite.
                    statementField.current?.focus();
                    note.say('Exemple inséré dans l’énoncé.');
                  }}
                >
                  Insérer un exemple
                </Button>
              ) : null}
            </div>
            <DensityPreview text={rawText} />
          </div>

          {isAgenda ? (
            <Callout tone="info" title={agendaTitle}>
              {split ? (
                <>
                  <p>
                    {byDay
                      ? unnamedSubjects
                        ? `Un devoir sera préparé pour chacun, avec le jour que le texte lui donne. Ceux dont le texte ne nomme pas la matière sont rangés en ${SUBJECTS[subject].label}, la matière choisie plus haut :`
                        : 'Un devoir sera préparé pour chacun, avec la matière et le jour que le texte lui donne :'
                      : 'Un devoir par matière sera préparé, chacun avec la matière et le jour que le texte lui donne :'}
                  </p>
                  <ul aria-label="Devoirs trouvés dans le texte" className="space-y-1.5 pt-1">
                    {pieces.map((piece, index) => (
                      <li key={index} className="flex flex-wrap items-center gap-2">
                        <SubjectBadge subject={piece.subject ?? subject} ownLabel={otherSubjectNamedIn(piece.text) ?? undefined} short />
                        {/* Dans un cahier écrit par jours, c'est le jour qui distingue les devoirs : il est dit devant chacun. */}
                        {byDay && piece.day ? <span className="font-medium text-ink">{capitalizeDay(piece.day)}</span> : null}
                        <span className="min-w-0 break-words text-ink">{piece.work}</span>
                      </li>
                    ))}
                  </ul>
                  {title.trim() || reference.trim() ? (
                    <p className="pt-1">Le titre et la référence saisis plus haut ne sont pas repris : chaque devoir reçoit les siens.</p>
                  ) : null}
                </>
              ) : (
                <p>Le texte entier deviendra un seul devoir, rangé en {SUBJECTS[subject].label}.</p>
              )}
              <CheckRow
                className="pt-2"
                label="Tout garder en un seul devoir"
                description={`Sans découper par ${byDay ? 'jour' : 'matière'} : un seul devoir, en ${SUBJECTS[subject].label}.`}
                checked={keepAsOne}
                onChange={setKeepAsOne}
              />
            </Callout>
          ) : null}

          <fieldset className="space-y-2">
            <legend className="text-[0.88rem] font-medium text-ink">Origine de l’énoncé</legend>
            <Segmented<SourceOrigin>
              label="Origine de l’énoncé"
              value={source}
              onChange={setSource}
              options={SOURCE_CHOICES}
            />
          </fieldset>

          <Callout tone={imageNotice ? 'care' : 'info'} title="Vous avez l’énoncé en photo ?">
            <p>
              Ce champ accepte du texte. Sur votre téléphone, ouvrez la photo, sélectionnez le texte si possible, puis
              touchez « Copier ». Collez-le ensuite dans l’énoncé. Si cela ne marche pas, retapez-le.
            </p>
            {/* Coller une capture ne change rien dans le champ : l'avis, plus bas, est la seule réponse. La zone d'état est déjà là
                avant le collage, sinon un lecteur d'écran ne l'annonce pas de façon fiable. */}
            <div role="status" aria-live="polite" className="not-empty:mt-1.5">
              {imageNotice ? (
                <p className="font-medium text-ink">Ce que vous avez collé contient une image. Elle n’a pas été ajoutée.</p>
              ) : null}
            </div>
            <ButtonLink size="sm" variant="ghost" href="/parents/guide?objectif=devoir#photo">Voir les étapes pour une photo</ButtonLink>
          </Callout>

          {error.message ? (
            <p key={error.message.n} role="alert" className="text-[0.88rem] font-medium text-hint">
              {error.message.text}
            </p>
          ) : null}

          {!tooShort && !tooLong && !sending && <PreviewBeforeSend statements={payloads} />}

          <div className="flex flex-wrap items-center gap-3">
            <BusyButton type="submit" variant="primary" size="lg" icon={<Scissors />} disabled={!canSubmit} busy={sending}>
              {sending
                ? 'Envoi…'
                : split
                  ? remote
                    ? `Découper et envoyer ${pieces.length} devoirs`
                    : `Découper en ${pieces.length} devoirs`
                  : remote
                    ? 'Découper et envoyer'
                    : 'Découper et préparer'}
            </BusyButton>
            {members === 'offline' && remote ? (
              <span className="flex flex-wrap items-center gap-2 text-[0.85rem] text-ink-soft">
                La liste des enfants n’a pas pu être chargée.
                <RetryButton label="Réessayer : charger la liste des enfants" onRetry={refreshFamily} />
              </span>
            ) : !familyReady ? (
              <span className="text-[0.85rem] text-ink-soft">Chargement de la liste des enfants…</span>
            ) : tooShort && !justAdded ? (
              <span className="text-[0.85rem] text-ink-soft">Il faut au moins quelques mots d’énoncé.</span>
            ) : null}
          </div>
        </form>
        {/* Hors du formulaire : « Entrée » dans le code de connexion parent ne doit pas envoyer le devoir. */}
        {confirmingParent && pairedWithoutRights && sync ? (
          <ParentRightsGate status={sync} onRecheck={refreshSync}>
            {null}
          </ParentRightsGate>
        ) : null}
      </Section>

      <LiveNote message={note.message} />

      {/* Un aperçu par devoir préparé : un seul le plus souvent, un par matière ou par jour pour un cahier de textes. Le focus va au premier. */}
      {created.map((mission, index) => (
        <Card key={mission.missionId} tone="kelp" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 ref={index === 0 ? preview : undefined} tabIndex={-1} className="text-[1.1rem] text-ink">
              Aperçu : {mission.title.replace(/^[^\p{L}\p{N}]+/u, '')}
            </h2>
            <SubjectBadge subject={mission.subjectBridgeColor} ownLabel={mission.subjectLabel} />
          </div>
          {/* L'échéance lue dans le texte (« Pour le 14/11 ») : le parent la voit telle que l'enfant la lira, et peut la corriger en ressaisissant. */}
          <MissionDates mission={mission} />
          <StepsPreview mission={mission} childName={sentTo?.name ?? undefined} />
        </Card>
      ))}

      {remote && familyReady ? (
        <SentList
          refreshKey={sentVersion}
          child={recipient?.key ?? DEFAULT_SYNC_CHILD_KEY}
          title={
            recipient === null
              ? `Envoyés à l’appareil ${de(childLabel)}`
              : recipient.name === null
                ? 'Envoyés aux appareils où aucun prénom n’est choisi'
                : `Envoyés à ${recipient.name}`
          }
        />
      ) : null}
    </div>
  );
}
