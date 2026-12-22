import type { FamilyPrompt } from './agent/family-prompt';
import { addDaysToIsoDay, isIsoDay } from '@/engines/daily-life/day-clock';

export const WEEK = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
export const DEFAULT_HOURS = [1020, 1050, 1050, 1050, 1050, 1050, null];
export const MIN = 60_000;
export const DAY = 1440 * MIN;
export const START = 8 * 60,
  END = 20 * 60 + 30;
export const reasons = {
  help: 'Un coup de main',
  start: 'Je ne sais pas comment commencer',
  instruction: 'Je ne comprends pas la consigne',
  check: 'Je voudrais vérifier avec quelqu’un',
  material: 'Il me manque du matériel ou un document',
};
export type Motive = keyof typeof reasons;
export type Person = 'parent' | 'child';
export type PushKind =
  | 'work'
  | 'resume'
  | 'review'
  | 'lesson'
  | 'appointment'
  | 'evening'
  | 'help'
  | 'challenge'
  | 'test';
export type Settings = { hours: (number | null)[]; pauseUntil: string; style: 'normal' | 'backup' | 'chosen' };
export const defaults: Settings = { hours: DEFAULT_HOURS, pauseUntil: '', style: 'normal' };
export type Preferences = { help: boolean; evening: boolean; challenge: boolean; at: number };
export const parentDefaults: Preferences = { help: true, evening: true, challenge: false, at: 1170 };
export function hour(n: number) {
  return String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
}
export function paris(now: number) {
  const values = Object.fromEntries(
    new Intl.DateTimeFormat('fr-FR', {
      timeZone: 'Europe/Paris',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  const day = [values.year, values.month, values.day].join('-');
  return {
    day,
    minute: Number(values.hour) * 60 + Number(values.minute),
    weekday: new Date(day + 'T12:00Z').getUTCDay(),
  };
}
export type SchoolTask = {
  id: string;
  kind: 'mission' | 'lesson' | 'exam';
  token: string;
  title: string;
  due?: string;
  planned?: string;
  started?: boolean;
  step?: number;
  instruction?: string;
  prompt?: FamilyPrompt;
};
export type Rendezvous = { token: string; day: string; at: number; requested?: boolean };
export type RequestInfo = {
  id: string;
  reason: Motive;
  created: number;
  owner?: string;
  mine?: boolean;
  eta?: number;
  delayMinutes?: number;
};
export type Tip = { title: string; line?: string; question: string; step?: number; href?: string };
/** Identifie la consigne scolaire affichée, indépendamment de toute saisie de l’enfant. */
export function instructionSource({
  title,
  step,
  line,
  summary,
}: Pick<Tip, 'title' | 'step' | 'line'> & { summary?: string }) {
  return JSON.stringify(summary === undefined ? [title, step, line] : [title, step, line, summary]);
}
export type Challenge = { question: string; answer: string; token: string };
export type Feedback = { day: string; from: number; to: number };
export type Panel = {
  context: string;
  child: string;
  person: Person;
  name: string;
  day: string;
  minute: number;
  canSubscribe: boolean;
  publicKey?: string;
  endpointId?: string;
  /** Durée côté serveur, indépendante de l’horloge du téléphone. */
  pushTest?: { tag?: string; remainingMs: number };
  subscribed: boolean;
  canManage: boolean;
  settings: Settings;
  prefs: Preferences;
  live: boolean;
  reliable: boolean;
  available: boolean;
  next?: SchoolTask;
  tomorrow: SchoolTask[];
  later?: Rendezvous;
  pc?: string;
  elsewhere: { token: string; id: string; title: string }[];
  changed?: boolean;
  dinner?: string;
  request?: RequestInfo;
  tip?: Tip;
  challenge?: Challenge;
  sharedChallenge?: boolean;
  muted?: boolean;
  suggestion?: { weekday: number; at: number };
  overloaded?: string;
  skipped: number;
  postponed: number;
  taken: number;
  usedReport: boolean;
};
export function taskHref(task: SchoolTask, child: string, held: boolean) {
  const id = encodeURIComponent(task.id);
  if (task.kind === 'exam') return '/lecons#revision-' + id;
  if (task.kind === 'lesson') return '/lecons/' + id;
  return held ? '/missions/' + id : '/devoirs-famille?enfant=' + encodeURIComponent(child);
}

export function choose(tasks: SchoolTask[], day: string, token?: string) {
  const tomorrow = addDaysToIsoDay(day, 1);
  const rank = (t: SchoolTask) =>
    t.token === token
      ? -1
      : t.kind === 'mission'
        ? t.planned === day || (t.due && t.due <= tomorrow)
          ? 0
          : t.started
            ? 1
            : 2
        : t.kind === 'exam'
          ? 3
          : 4;
  return tasks
    .slice()
    .sort(
      (a, b) =>
        rank(a) - rank(b) ||
        Number(!!b.started) - Number(!!a.started) ||
        (a.due ?? '9999').localeCompare(b.due ?? '9999'),
    )[0] as SchoolTask | undefined;
}
export function reminderDelay(settings: Settings) {
  return settings.style === 'backup' ? 15 : 0;
}
export function suggestTime(feedback: Feedback[], settings: Settings, day: string) {
  const byDay = new Map<number, number[]>();
  for (const f of feedback) {
    if (!isIsoDay(f.day) || f.day < addDaysToIsoDay(day, -27) || f.day > day) continue;
    const weekday = new Date(f.day + 'T12:00Z').getUTCDay();
    if (
      settings.style === 'chosen' ||
      settings.hours[weekday] !== f.from ||
      f.to <= f.from + reminderDelay(settings) ||
      f.to >= END
    )
      continue;
    const list = byDay.get(weekday) ?? [];
    byDay.set(weekday, [...list, f.to]);
  }
  for (const [weekday, values] of byDay) {
    if (values.length < 3) continue;
    values.sort((a, b) => a - b);
    const middle = Math.floor(values.length / 2);
    const median = values.length % 2 ? values[middle] : Math.round((values[middle - 1] + values[middle]) / 2);
    return { weekday, at: median - reminderDelay(settings) };
  }
}
export function reminderMinutesLeft(now: ReturnType<typeof paris>, settings: Settings, later?: Rendezvous) {
  const { day, weekday, minute } = now;
  const booked = later?.day === day;
  const slot = booked ? later.at : settings.style === 'chosen' ? null : settings.hours[weekday];
  if (slot === null || slot === undefined || minute < START || minute >= END || day <= settings.pauseUntil)
    return 0;
  const at = slot + (booked ? 0 : reminderDelay(settings));
  return minute < at ? 0 : Math.max(0, Math.min(END, at + 5) - minute);
}
export function reminderWindow(now: ReturnType<typeof paris>, settings: Settings, later?: Rendezvous) {
  return reminderMinutesLeft(now, settings, later) > 0;
}
export type Context = { active: boolean; reliable: boolean; helped: boolean; quiet: boolean; worked: boolean };
export function childReminder(
  next: SchoolTask | undefined,
  c: Context,
  appointment?: Rendezvous,
): PushKind | undefined {
  if (!next || c.active || !c.reliable || c.helped || c.quiet) return;
  if (appointment) return next.token === appointment.token ? 'appointment' : undefined;
  if (c.worked) return;
  return next.kind === 'exam' ? 'review' : next.kind === 'lesson' ? 'lesson' : next.started ? 'resume' : 'work';
}
export const pushText: Record<PushKind, string> = {
  work: 'On commence par une petite étape ?',
  resume: 'On reprend là où tu en étais ?',
  review: 'Une courte révision est prête.',
  lesson: 'Une leçon à découvrir.',
  appointment: 'C’est le moment que tu avais choisi.',
  evening: 'Il reste un devoir à vérifier pour demain.',
  help: 'Un enfant demande un coup de main.',
  challenge: 'Un défi en famille vous attend.',
  test: 'Voici le rappel d’essai que tu as demandé.',
};
