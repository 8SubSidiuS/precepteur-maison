/**
 * Agrégats hebdomadaires du journal des séances (fonctions pures, testées). Ils servent les courbes et le
 * résumé de la semaine de l'Espace Parents.
 *
 * Règles qui font foi :
 *  - une « semaine » est une fenêtre glissante de 7 jours qui se termine aujourd'hui (la même que « Soirs
 *    travaillés par semaine ») ; la semaine 0 est la plus récente ;
 *  - une soirée en quarantaine (« ne compte pas ») est exclue de TOUS les agrégats et de tous les totaux, « soirs travaillés »
 *    compris (Tome 7 §5.2) ;
 *  - on ne trace un point que s'il repose sur assez d'étapes (`MIN_STEPS_FOR_POINT`) : jamais de courbe
 *    inventée à partir d'une ou deux mesures ;
 *  - « sans aide » = aucune aide demandée (bouton d'aide) ni touche d'adaptation F1 à F4 pressée pendant
 *    l'étape. Les indices qui s'ouvrent après une erreur ne comptent pas comme une aide demandée.
 */

import type { RemoteKeyId } from '@/engines/hardware-ergonomics/remote-f1-f6';
import { CURRENT_CRAN_SEMANTICS } from './cranSemantics';
import {
  localDay,
  shiftDay,
  type JournalCran,
  type JournalEnergy,
  type JournalEvent,
  type JournalMode,
  type JournalSubject,
} from './journalEvents';
import { SUBJECT_ORDER } from './subjectOrder';

/** Nombre minimal d'étapes pour qu'une semaine donne un point de courbe. */
export const MIN_STEPS_FOR_POINT = 3;
/** Nombre de semaines affichées dans les courbes. */
export const REPORT_WEEKS = 6;
/** Nombre de semaines du tableau par matière. */
export const SUBJECT_WEEKS = 4;
/** Il faut au moins deux semaines avec assez d'étapes pour tracer une courbe. */
export const MIN_WEEKS_FOR_CURVES = 2;

/** Touches de la télécommande qui demandent une adaptation (F5 « je me débrouille » et F6 « je doute » n'en sont pas). */
export const ADAPTATION_KEYS: readonly RemoteKeyId[] = ['F1', 'F2', 'F3', 'F4'];

// L'ordre des matières est celui de toute l'application : une seule liste, dans `./subjectOrder`.
export { SUBJECT_ORDER };

export interface WeekStats {
  /** 0 = les 7 derniers jours, 1 = les 7 jours d'avant, etc. */
  index: number;
  startDay: string;
  endDay: string;
  /** Libellé court du premier jour (« 6 oct. »). */
  label: string;
  /**
   * Soirées travaillées : jours distincts où du travail a été fait (une étape, un Défi Flash, une leçon, une compétence du
   * Permis PC, une mission bouclée), hors soirées en quarantaine. Une mission seulement ouverte, des minutes ou une énergie
   * déclarée ne font pas une soirée travaillée.
   */
  activeDays: number;
  steps: number;
  /** Temps médian avant la 1re action, en secondes (`null` sans assez de mesures). */
  startSeconds: number | null;
  startSamples: number;
  firstTryCount: number;
  /** Part des étapes validées sans aucune erreur, de 0 à 1 (`null` sans assez d'étapes). */
  firstTryShare: number | null;
  unaidedCount: number;
  /** Part des étapes réussies sans aide demandée, de 0 à 1. */
  unaidedShare: number | null;
  modes: Record<JournalMode, number>;
  modeShare: Record<JournalMode, number> | null;
  crans: Record<JournalCran, number>;
  /** Valeurs anciennes conservées mais non interprétées dans la répartition des aides. */
  ambiguousCrans: number;
  cranShare: Record<JournalCran, number> | null;
  planBSteps: number;
  flash: { total: number; firstTry: number };
  minutes: number;
  minutesBySubject: Partial<Record<JournalSubject, number>>;
  lessons: number;
  skills: number;
  missionsStarted: number;
  missionsDone: number;
  /** Énergie déclarée : un jour compte une fois, avec sa dernière déclaration. */
  energy: Record<JournalEnergy, number>;
  /** Soirées travaillées mais mises de côté (« ne compte pas ») : exclues de tout ce qui précède. */
  excludedDays: number;
}

export interface SubjectBreakdown {
  subject: JournalSubject;
  minutes: number;
  steps: number;
  unaidedCount: number;
  /** Part des étapes sans aide, de 0 à 1 (`null` sans assez d'étapes). */
  unaidedShare: number | null;
  lessons: number;
}

export interface JournalReport {
  /** De la plus ancienne à la plus récente (la dernière = les 7 derniers jours). */
  weeks: WeekStats[];
  current: WeekStats;
  previous: WeekStats;
  /** Semaines affichées qui reposent sur assez d'étapes. */
  weeksWithData: number;
  enoughForCurves: boolean;
  totalSteps: number;
  activeDays: number;
  /** Soirées travaillées mais mises de côté, sur toute la période conservée. */
  excludedDays: string[];
  subjects: SubjectBreakdown[];
}

/* ---------- Outils ---------- */

/** Les événements qui disent qu'un travail a été fait ce soir-là (les autres, ouvrir une mission ou déclarer son énergie, non). */
const WORK_EVENTS: ReadonlySet<JournalEvent['k']> = new Set(['st', 'fl', 'le', 'dj', 'me']);

/**
 * Les soirs travaillés du profil (`workedDays`) sans les soirées mises de côté : elles ne comptent dans aucun total. Le chemin de
 * l'enfant (sa semaine en pastilles) ne passe pas par ici : une soirée mise de côté s'y allume toujours, elle ne le punit pas.
 */
export function countedWorkedDays(workedDays: readonly string[], quarantinedDays: readonly string[]): string[] {
  const aside = new Set(quarantinedDays);
  return workedDays.filter((day) => !aside.has(day));
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function isUnaided(step: { ai: number; rk?: readonly RemoteKeyId[] }): boolean {
  return step.ai === 0 && !(step.rk ?? []).some((key) => ADAPTATION_KEYS.includes(key));
}

function shortLabel(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 12).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

function emptyWeek(index: number, endDay: string): WeekStats {
  const startDay = shiftDay(endDay, -6);
  return {
    index,
    startDay,
    endDay,
    label: shortLabel(startDay),
    activeDays: 0,
    steps: 0,
    startSeconds: null,
    startSamples: 0,
    firstTryCount: 0,
    firstTryShare: null,
    unaidedCount: 0,
    unaidedShare: null,
    modes: { clavier: 0, briques: 0, voix: 0 },
    modeShare: null,
    crans: { 1: 0, 2: 0, 3: 0, 4: 0 },
    ambiguousCrans: 0,
    cranShare: null,
    planBSteps: 0,
    flash: { total: 0, firstTry: 0 },
    minutes: 0,
    minutesBySubject: {},
    lessons: 0,
    skills: 0,
    missionsStarted: 0,
    missionsDone: 0,
    energy: { haute: 0, moyenne: 0, basse: 0 },
    excludedDays: 0,
  };
}

function shares<K extends string | number>(counts: Record<K, number>, total: number): Record<K, number> {
  const out = {} as Record<K, number>;
  for (const key of Object.keys(counts) as K[]) out[key] = total > 0 ? counts[key] / total : 0;
  return out;
}

/* ---------- Rapport ---------- */

/**
 * Construit le rapport à partir des événements, des jours en quarantaine et de la date du jour.
 * Les événements d'une soirée en quarantaine sont ignorés partout.
 */
export function buildJournalReport(params: {
  events: readonly JournalEvent[];
  quarantinedDays: readonly string[];
  now: Date;
  weeks?: number;
}): JournalReport {
  const { events, now } = params;
  const count = Math.max(2, params.weeks ?? REPORT_WEEKS);
  const today = localDay(now);
  const quarantined = new Set(params.quarantinedDays);

  // Fenêtres, de la plus ancienne (index count-1) à la plus récente (index 0).
  const weeks: WeekStats[] = [];
  for (let i = count - 1; i >= 0; i -= 1) weeks.push(emptyWeek(i, shiftDay(today, -7 * i)));
  const windowOf = (day: string): WeekStats | undefined => weeks.find((w) => day >= w.startDay && day <= w.endDay);

  const startMs = new Map<number, number[]>();
  const activeDays = new Map<number, Set<string>>();
  const excluded = new Map<number, Set<string>>();
  const energyByDay = new Map<string, JournalEnergy>();
  const excludedAll = new Set<string>();

  for (const week of weeks) {
    startMs.set(week.index, []);
    activeDays.set(week.index, new Set());
    excluded.set(week.index, new Set());
  }

  for (const event of events) {
    const week = windowOf(event.d);
    if (quarantined.has(event.d)) {
      // Une soirée mise de côté : on se souvient seulement qu'elle existe (pour le dire honnêtement).
      excludedAll.add(event.d);
      if (week) excluded.get(week.index)?.add(event.d);
      continue;
    }
    if (event.k === 'en') energyByDay.set(event.d, event.v);
    if (!week) continue;
    if (WORK_EVENTS.has(event.k)) activeDays.get(week.index)?.add(event.d);

    switch (event.k) {
      case 'ms':
        week.missionsStarted += 1;
        break;
      case 'me':
        week.missionsDone += 1;
        break;
      case 'st': {
        week.steps += 1;
        if (event.lat !== null) startMs.get(week.index)?.push(event.lat);
        if (event.er === 0) week.firstTryCount += 1;
        if (isUnaided(event)) week.unaidedCount += 1;
        week.modes[event.md] += 1;
        if (event.cs === CURRENT_CRAN_SEMANTICS) week.crans[event.cr] += 1;
        else week.ambiguousCrans += 1;
        if (event.pl === 'B') week.planBSteps += 1;
        break;
      }
      case 'fl':
        week.flash.total += 1;
        if (event.f) week.flash.firstTry += 1;
        break;
      case 'le':
        week.lessons += 1;
        break;
      case 'dj':
        week.skills += 1;
        break;
      case 'mn':
        week.minutes += event.v;
        if (event.s) week.minutesBySubject[event.s] = (week.minutesBySubject[event.s] ?? 0) + event.v;
        break;
      case 'en':
        break;
    }
  }

  for (const week of weeks) {
    const samples = startMs.get(week.index) ?? [];
    week.startSamples = samples.length;
    const middle = median(samples);
    week.startSeconds = samples.length >= MIN_STEPS_FOR_POINT && middle !== null ? Math.round(middle / 100) / 10 : null;
    week.activeDays = activeDays.get(week.index)?.size ?? 0;
    week.excludedDays = excluded.get(week.index)?.size ?? 0;
    if (week.steps >= MIN_STEPS_FOR_POINT) {
      week.firstTryShare = week.firstTryCount / week.steps;
      week.unaidedShare = week.unaidedCount / week.steps;
      week.modeShare = shares(week.modes, week.steps);
      const knownCrans = week.steps - week.ambiguousCrans;
      if (knownCrans >= MIN_STEPS_FOR_POINT) week.cranShare = shares(week.crans, knownCrans);
    }
  }
  for (const [day, level] of energyByDay) {
    const week = windowOf(day);
    if (week) week.energy[level] += 1;
  }

  const current = weeks[weeks.length - 1];
  const previous = weeks[weeks.length - 2];
  const weeksWithData = weeks.filter((w) => w.steps >= MIN_STEPS_FOR_POINT).length;

  return {
    weeks,
    current,
    previous,
    weeksWithData,
    enoughForCurves: weeksWithData >= MIN_WEEKS_FOR_CURVES,
    totalSteps: weeks.reduce((sum, w) => sum + w.steps, 0),
    activeDays: weeks.reduce((sum, w) => sum + w.activeDays, 0),
    excludedDays: [...excludedAll].sort(),
    subjects: buildSubjectBreakdown(events, quarantined, today),
  };
}

/** Matière par matière sur les `SUBJECT_WEEKS` dernières semaines (soirées en quarantaine exclues). */
export function buildSubjectBreakdown(
  events: readonly JournalEvent[],
  quarantined: ReadonlySet<string>,
  today: string,
  weeks: number = SUBJECT_WEEKS
): SubjectBreakdown[] {
  const from = shiftDay(today, -(7 * weeks - 1));
  const table = new Map<JournalSubject, SubjectBreakdown>();
  const row = (subject: JournalSubject): SubjectBreakdown => {
    let entry = table.get(subject);
    if (!entry) {
      entry = { subject, minutes: 0, steps: 0, unaidedCount: 0, unaidedShare: null, lessons: 0 };
      table.set(subject, entry);
    }
    return entry;
  };
  for (const event of events) {
    if (event.d < from || event.d > today || quarantined.has(event.d)) continue;
    if (event.k === 'st') {
      const entry = row(event.s);
      entry.steps += 1;
      if (isUnaided(event)) entry.unaidedCount += 1;
    } else if (event.k === 'mn' && event.s) {
      row(event.s).minutes += event.v;
    } else if (event.k === 'le') {
      row(event.s).lessons += 1;
    }
  }
  return SUBJECT_ORDER.flatMap((subject) => {
    const entry = table.get(subject);
    if (!entry) return [];
    entry.unaidedShare = entry.steps >= MIN_STEPS_FOR_POINT ? entry.unaidedCount / entry.steps : null;
    return entry.minutes > 0 || entry.steps > 0 || entry.lessons > 0 ? [entry] : [];
  });
}

/** Fraction de 0 à 1 → pourcentage entier. */
export function toPercent(share: number): number {
  return Math.round(share * 100);
}

/** Les derniers jours où quelque chose a été enregistré (du plus récent au plus ancien), hors soirées déjà mises de côté. */
export function recentWorkedDays(events: readonly JournalEvent[], quarantinedDays: readonly string[], limit = 5): string[] {
  const aside = new Set(quarantinedDays);
  const days = new Set<string>();
  for (const event of events) if (!aside.has(event.d)) days.add(event.d);
  return [...days].sort().reverse().slice(0, limit);
}
