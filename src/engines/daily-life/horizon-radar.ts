/**
 * Jalon 6 — Le « Radar d'Horizon » Anti-Cécité Temporelle (J-7 à J-1)
 * (Tome 5 Décision D10 & Tome 7 §2.3 `exam_proximity_days`)
 *
 * Problème clinique résolu :
 * En 6e, un contrôle annoncé le lundi pour le vendredi suivant n'existe pas
 * pour l’enfant jusqu'au jeudi soir à 19h00 (panique de dernière minute).
 *
 * Mécanisme automatique :
 * Dès qu'un contrôle ou devoir long est enregistré pour une date future ($J+N$),
 * le Précepteur le découpe automatiquement et silencieusement en 3 micro-escales
 * de 4 à 5 minutes glissées dans les séances des jours précédents :
 * - J-3 (4 min) : Découverte de la Carte Spatiale de la leçon (zéro écrit)
 * - J-2 (4 min) : Ping-pong oral Vrai/Faux debout
 * - J-1 (5 min) : Défi Flash de vérification + Simulation « 2 Fluos » + 1 trace cahier
 * Les anciens compteurs restent lisibles. Seules les étapes réalisées sont présentées.
 *
 * Radar daté : chaque contrôle garde sa date d'annonce et sa date réelle (`AAAA-MM-JJ`).
 * `daysUntilExam` n'est plus un compteur figé : il est recalculé chaque jour à partir de la date
 * du jour (`refreshHorizonExamsForDay`), et un contrôle passé quitte le radar.
 */

import { examTopicInfo, disciplineFields, type Discipline } from './exam-subject';
import { addDaysToIsoDay, daysBetweenIsoDays, isIsoDay, localIsoDay } from './day-clock';

export type MicroStopoverStage =
  | 'J_MINUS_3_SPATIAL_MAP_ZERO_PEN'
  | 'J_MINUS_2_STANDING_ORAL_PING_PONG'
  | 'J_MINUS_1_FLASH_AND_TWO_HIGHLIGHTERS';

/** Nom court d'une étape de radar, côté enfant. */
export const STAGE_LABEL: Record<MicroStopoverStage, string> = {
  J_MINUS_3_SPATIAL_MAP_ZERO_PEN: 'Lire ma carte à retenir',
  J_MINUS_2_STANDING_ORAL_PING_PONG: 'Réviser à voix haute',
  J_MINUS_1_FLASH_AND_TWO_HIGHLIGHTERS: 'Défi Flash',
};

export interface HorizonMicroStopover {
  stopoverId: string;
  stage: MicroStopoverStage;
  dayOffsetLabel: 'J-3' | 'J-2' | 'J-1';
  durationMinutes: 4 | 5;
  titleFr: string;
  activityInstructionFr: string;
  modalityBadgeFr: string;
  completed: boolean;
  completedOn?: string;
  readinessContributionPct: number;
}

/**
 * Qui a annoncé le contrôle.
 * - `PARENT_ENTRY` : saisi par un parent dans l'espace parents.
 * - `CHILD_ENTRY` : saisi par l'enfant (« J'ai un contrôle »), au clavier ou à la voix.
 * - `PARENT_PRONOTE_SYNC` : réservé à une vraie synchronisation Pronote, qui n'existe pas encore.
 *   Les contrôles enregistrés avant le radar daté portent cette valeur quelle que soit leur origine.
 */
export type HorizonAnnouncementSource = 'PARENT_ENTRY' | 'CHILD_ENTRY' | 'PARENT_PRONOTE_SYNC';

/** Permet de noter aussi les évaluations du trimestre suivant. */
export const HORIZON_MAX_DAYS = 365;

export function examDays(today: string | null, date: string) {
  if (!isIsoDay(today) || !isIsoDay(date)) return null;
  const days = daysBetweenIsoDays(today, date);
  return days >= 1 && days <= HORIZON_MAX_DAYS ? days : null;
}

/** Combien de jours avant le contrôle chaque escale est prévue. */
export const STAGE_DAYS_BEFORE_EXAM: Record<MicroStopoverStage, number> = {
  J_MINUS_3_SPATIAL_MAP_ZERO_PEN: 3,
  J_MINUS_2_STANDING_ORAL_PING_PONG: 2,
  J_MINUS_1_FLASH_AND_TWO_HIGHLIGHTERS: 1,
};

/** Trace courte pour retrouver une copie, sans consigne ni réponse personnelle. */
export type RecentExam = {id:string; subject:UpcomingExamHorizonItem['subject']; title:string; day:string; done:number};

export function recentExam(exam:UpcomingExamHorizonItem):RecentExam {
  const info=examTopicInfo(exam);
  return {id:exam.examId, subject:exam.subject, day:exam.examDateIso,
    title:exam.subject==='Autre matière' && info.subject!==exam.subject ? info.subject+' · '+info.topic : exam.topicTitleFr,
    done:exam.microStopovers.filter(s=>s.completed).length};
}

export function recentExamsForDay(previous:RecentExam[], exams:UpcomingExamHorizonItem[], today:string) {
  const first=addDaysToIsoDay(today,-90);
  const items=new Map(previous.map(e=>[e.id,e]));
  for (const exam of exams) {
    if (exam.examDateIso<today && exam.examDateIso>=first && Array.isArray(exam.microStopovers)) items.set(exam.examId,recentExam(exam));
    else items.delete(exam.examId);
  }
  const next=[...items.values()].filter(e=>e.day>=first && e.day<today)
    .sort((a,b)=>b.day.localeCompare(a.day)).slice(0,40);
  return next.length===previous.length && next.every((item,i)=>item===previous[i]) ? previous : next;
}

export interface UpcomingExamHorizonItem extends Discipline {
  examId: string;
  /** « Autre matière » permet aussi d’annoncer un contrôle d’espagnol, de musique ou d’EPS. */
  subject: 'Mathématiques' | 'Français' | 'Histoire-Géographie' | 'SVT' | 'Anglais' | 'Physique-chimie' | 'Autre matière';
  topicTitleFr: string;
  /** Question choisie dans une version de leçon, ou cahier seul. */
  revisionQuestion?: string;
  revisionLesson?: import('./exam-subject').LessonLink;
  /** Jour où le contrôle a été annoncé (ou saisi), `AAAA-MM-JJ`. */
  announcedOnIso: string;
  /** Jour du contrôle, `AAAA-MM-JJ`. */
  examDateIso: string;
  /** Dérivé de `examDateIso` et de la date du jour (0 = aujourd'hui), recalculé chaque jour. */
  daysUntilExam: number;
  announcedBySource: HorizonAnnouncementSource;
  microStopovers: HorizonMicroStopover[];
  encodedReadinessPct: number;
  eveZeroMarathonGuaranteed: boolean;
}

/**
 * Contrôles de démonstration, datés à partir du jour donné (J+3 et J+5).
 */
export function buildPresetHorizonExams(_date?:string): UpcomingExamHorizonItem[] { return []; }
export const PRESET_HORIZON_EXAMS_CATALOG: UpcomingExamHorizonItem[] = buildPresetHorizonExams();

let horizonExamSeq = 0;

function clampHorizonDays(days: number): number {
  return Math.max(1, Math.min(HORIZON_MAX_DAYS, Math.round(days)));
}

/**
 * Génère automatiquement un plan d'horizon en 3 micro-escales (J-3, J-2, J-1)
 * pour n'importe quel nouveau contrôle annoncé à J+N (Décision D10).
 *
 * La date du contrôle vient de `examDateIso` ou, à défaut, de `daysUntilExam` compté depuis
 * `todayIso` (aujourd'hui par défaut). Elle est toujours ramenée entre demain et la limite du calendrier.
 */
export function buildHorizonMicroStopoversForExam(input: Discipline & {
  subject: UpcomingExamHorizonItem['subject'];
  topicTitleFr: string;
  revisionLesson?: UpcomingExamHorizonItem['revisionLesson'];
  daysUntilExam?: number;
  examDateIso?: string;
  todayIso?: string;
  announcedBySource?: HorizonAnnouncementSource;
}): UpcomingExamHorizonItem {
  const todayIso = isIsoDay(input.todayIso) ? input.todayIso : localIsoDay(new Date());
  const requestedDays = isIsoDay(input.examDateIso)
    ? daysBetweenIsoDays(todayIso, input.examDateIso)
    : input.daysUntilExam;
  const safeDays =
    typeof requestedDays === 'number' && Number.isFinite(requestedDays) ? clampHorizonDays(requestedDays) : 3;
  const cleanTitle = (input.topicTitleFr ?? '').trim() || 'Contrôle';
  const idBase = `horizon-${Date.now()}-${++horizonExamSeq}`;

  return {
    examId: idBase,
    subject: input.subject,
    ...(input.subject === 'Autre matière' && disciplineFields(input)),
    topicTitleFr: cleanTitle,
    ...(input.revisionLesson && {revisionLesson:input.revisionLesson}),
    announcedOnIso: todayIso,
    examDateIso: addDaysToIsoDay(todayIso, safeDays),
    daysUntilExam: safeDays,
    announcedBySource: input.announcedBySource ?? 'PARENT_ENTRY',
    microStopovers: [
      {
        stopoverId: `${idBase}-j3`,
        stage: 'J_MINUS_3_SPATIAL_MAP_ZERO_PEN',
        dayOffsetLabel: 'J-3',
        durationMinutes: 4,
        titleFr: `Étape 1 (J-3 • 4 min) — Carte Spatiale « ${cleanTitle.slice(0, 28)} »`,
        activityInstructionFr:
          'Découverte visuelle des 3-4 repères clés et jeu du Brouillard qui tombe (zéro stylo).',
        modalityBadgeFr: '🗺️ Visuel Zéro Écrit',
        completed: false,
        readinessContributionPct: 35,
      },
      {
        stopoverId: `${idBase}-j2`,
        stage: 'J_MINUS_2_STANDING_ORAL_PING_PONG',
        dayOffsetLabel: 'J-2',
        durationMinutes: 4,
        titleFr: 'Étape 2 (J-2 • 4 min) — Ping-Pong Oral Vrai/Faux Debout',
        activityInstructionFr:
          '3 questions Vrai/Faux à l’oral + 1 Inversion des rôles (« Fais-moi deviner la règle »).',
        modalityBadgeFr: '🎙️ Oral en Mouvement',
        completed: false,
        readinessContributionPct: 30,
      },
      {
        stopoverId: `${idBase}-j1`,
        stage: 'J_MINUS_1_FLASH_AND_TWO_HIGHLIGHTERS',
        dayOffsetLabel: 'J-1',
        durationMinutes: 5,
        titleFr: 'Étape 3 (J-1 • 5 min) — Défi Flash 15s + Simulation « 2 Fluos »',
        activityInstructionFr:
          'Vérification flash + surlignage bicolore des consignes doubles + 1 trace écrite courte.',
        modalityBadgeFr: '🖍️ Tactique 2 Fluos',
        completed: false,
        readinessContributionPct: 25,
      },
    ],
    encodedReadinessPct: 0,
    eveZeroMarathonGuaranteed: isEveZeroMarathonGuaranteed(0, safeDays),
  };
}

/**
 * Marque une micro-escale comme accomplie et recalcule le taux d'encodage anticipé (cible 90% à J-1).
 */
export function toggleHorizonStopoverCompletion(
  exam: UpcomingExamHorizonItem,
  stopoverId: string
): UpcomingExamHorizonItem {
  const updatedStopovers = exam.microStopovers.map((st) =>
    st.stopoverId === stopoverId ? { ...st, completed: !st.completed, completedOn:st.completed ? undefined : localIsoDay(new Date()) } : st
  );

  return recomputePreparation({ ...exam, microStopovers: updatedStopovers });
}

export function recomputePreparation(exam: UpcomingExamHorizonItem) {
  const updatedStopovers = exam.microStopovers;
  const encodedReadinessPct = Math.min(
    90,
    updatedStopovers.reduce(
      (acc, st) =>
        acc +
        (st.completed && Number.isFinite(st.readinessContributionPct)
          ? Math.max(0, st.readinessContributionPct)
          : 0),
      0
    )
  );

  return {
    ...exam,
    microStopovers: updatedStopovers,
    encodedReadinessPct,
    eveZeroMarathonGuaranteed: isEveZeroMarathonGuaranteed(encodedReadinessPct, exam.daysUntilExam),
  };
}

function isEveZeroMarathonGuaranteed(encodedReadinessPct: number, daysUntilExam: number): boolean {
  const safeDays = Number.isFinite(daysUntilExam) ? daysUntilExam : 3;
  return encodedReadinessPct >= 65 || safeDays >= 3;
}

/**
 * Remet un contrôle à l'heure du jour : jours restants et garantie « zéro marathon ».
 * Renvoie le même objet si rien ne change (pas de rendu inutile).
 */
export function refreshHorizonExamForDay(
  exam: UpcomingExamHorizonItem,
  todayIso: string
): UpcomingExamHorizonItem {
  if (!isIsoDay(exam.examDateIso) || !isIsoDay(todayIso)) return exam;
  const daysUntilExam = daysBetweenIsoDays(todayIso, exam.examDateIso);
  const eveZeroMarathonGuaranteed = isEveZeroMarathonGuaranteed(exam.encodedReadinessPct, daysUntilExam);
  if (daysUntilExam === exam.daysUntilExam && eveZeroMarathonGuaranteed === exam.eveZeroMarathonGuaranteed) {
    return exam;
  }
  return { ...exam, daysUntilExam, eveZeroMarathonGuaranteed };
}

/**
 * Le radar du jour : jours restants recalculés, contrôles passés retirés (le jour même,
 * le contrôle reste visible). Renvoie le même tableau si rien ne change.
 */
export function refreshHorizonExamsForDay(
  exams: UpcomingExamHorizonItem[],
  todayIso: string
): UpcomingExamHorizonItem[] {
  let changed = false;
  const next: UpcomingExamHorizonItem[] = [];
  for (const exam of exams) {
    const refreshed = refreshHorizonExamForDay(exam, todayIso);
    if (refreshed !== exam) changed = true;
    if (refreshed.daysUntilExam < 0) {
      changed = true;
      continue;
    }
    next.push(refreshed);
  }
  return changed ? next : exams;
}

/**
 * Contrôle enregistré avant le radar daté (sans dates) : on fixe sa date à partir des jours
 * restants connus, comptés depuis `todayIso`. Les autres contrôles sont rendus tels quels.
 */
export function withHorizonExamDates(
  exam: Omit<UpcomingExamHorizonItem, 'announcedOnIso' | 'examDateIso'> &
    Partial<Pick<UpcomingExamHorizonItem, 'announcedOnIso' | 'examDateIso'>>,
  todayIso: string
): UpcomingExamHorizonItem {
  if (isIsoDay(exam.examDateIso) && isIsoDay(exam.announcedOnIso)) return exam as UpcomingExamHorizonItem;
  const days = Number.isFinite(exam.daysUntilExam) ? Math.round(exam.daysUntilExam) : 3;
  return {
    ...exam,
    announcedOnIso: isIsoDay(exam.announcedOnIso) ? exam.announcedOnIso : todayIso,
    examDateIso: isIsoDay(exam.examDateIso) ? exam.examDateIso : addDaysToIsoDay(todayIso, days),
  };
}

/** Jour prévu d'une escale (`AAAA-MM-JJ`) : J-3, J-2 ou J-1 avant la date du contrôle. */
export function stopoverPlannedIsoDay(exam: Pick<UpcomingExamHorizonItem, 'examDateIso'>, stopover: Pick<HorizonMicroStopover, 'stage'>): string {
  return addDaysToIsoDay(exam.examDateIso, -STAGE_DAYS_BEFORE_EXAM[stopover.stage]);
}

/** Aperçu avant confirmation, calculé sur les mêmes étapes que le radar.
 * Ne jamais déplacer une étape accomplie sur une date future dans l’aperçu. */
export function remainingRevisionDates(today:string, date:string, exam?:UpcomingExamHorizonItem) {
  const days = examDays(today,date);
  if (!days) return [];
  const stages = exam
    ? revisionPlan({...exam,daysUntilExam:days,examDateIso:date}).microStopovers
        .filter(step=>!step.completed).map(step=>step.stage)
    : (Object.keys(STAGE_DAYS_BEFORE_EXAM) as MicroStopoverStage[]).filter(stage=>STAGE_DAYS_BEFORE_EXAM[stage]<=days);
  return stages.map(stage=>({stage,day:stopoverPlannedIsoDay({examDateIso:date},{stage})}));
}

/** Le temps disponible détermine le programme, sans effacer les étapes et
 * leurs identifiants dans la sauvegarde. Ne jamais persister cette projection. */
export function revisionPlan(exam: UpcomingExamHorizonItem): UpcomingExamHorizonItem {
  if (exam.daysUntilExam >= 3 || !Number.isFinite(exam.daysUntilExam)) return exam;
  if (exam.daysUntilExam<=0) return {...exam,microStopovers:[]};
  const days = exam.daysUntilExam;
  const steps = exam.microStopovers.filter(s => STAGE_DAYS_BEFORE_EXAM[s.stage] <= days);
  if (steps.length === exam.microStopovers.length) return exam;
  return { ...exam, microStopovers: steps };
}

export function checkedSteps(exam: UpcomingExamHorizonItem) {
  const planned = revisionPlan(exam).microStopovers;
  // Compter les coches antérieures, sans ajouter les jours manqués au programme du soir.
  const done = exam.microStopovers.filter(s => s.completed).length;
  const earlier = done - planned.filter(s => s.completed).length;
  const total = earlier + planned.length;
  return { earlier, percent: Math.round(100 * done / Math.max(1, total)),
    label: earlier
      ? done + (done > 1 ? ' révisions déjà faites sur ' : ' révision déjà faite sur ') + total
      : done + (done > 1 ? ' étapes faites sur ' : ' étape faite sur ') + total };
}

/**
 * Une étape n’est proposée que le jour prévu. Le jour du contrôle reste libre.
 */
export function findStopoverOfTheDay(exam: UpcomingExamHorizonItem): HorizonMicroStopover | undefined {
  if (!Number.isFinite(exam.daysUntilExam) || exam.daysUntilExam < 0) return undefined;
  return revisionPlan(exam).microStopovers.find(
    (stopover) => !stopover.completed && exam.daysUntilExam === STAGE_DAYS_BEFORE_EXAM[stopover.stage]
  );
}
