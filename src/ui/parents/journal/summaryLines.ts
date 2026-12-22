/**
 * Résumé de la semaine pour l'Espace Parents : une phrase par repère, sur un ton bienveillant, sans note
 * ni classement et sans comparaison avec d'autres enfants. Fonction pure (testée) : elle reçoit le rapport
 * du journal des séances et le prénom, et ne dit que ce que les mesures établissent.
 *
 * Aucune phrase n'accorde un mot avec l'enfant (« a démarré », « a réussi » : participes invariables).
 */

import { SUBJECT_ORDER, toPercent, type JournalReport, type WeekStats } from '@/stores/journalAggregates';
import type { JournalMode, JournalSubject } from '@/stores/journalEvents';
import { de } from '@/ui/text';
import { formatNumber, plural } from '../format';

export type SummaryLineId = 'demarrage' | 'autonomie' | 'premier-coup' | 'flash' | 'modes' | 'minutes' | 'acquis' | 'ecartees' | 'calme';

export interface SummaryLine {
  id: SummaryLineId;
  text: string;
}

const SUBJECT_IN: Record<JournalSubject, string> = {
  ROUGE_MATHS: 'en maths',
  BLEU_FRANCAIS: 'en français',
  JAUNE_HISTOIRE_GEO: 'en histoire-géo',
  VERT_SVT: 'en SVT',
  VIOLET_ANGLAIS: 'en anglais',
  ORANGE_PHYSIQUE_CHIMIE: 'en physique-chimie',
  GRIS_AUTRE: 'dans les autres matières',
};

const MODE_LABEL: Record<JournalMode, string> = {
  clavier: 'le clavier',
  briques: 'les étiquettes',
  voix: 'la voix',
};

/** « 9 s », « 8,5 s » : une décimale seulement sous 10 secondes et si elle compte. */
export function formatSeconds(seconds: number): string {
  const value = seconds >= 10 ? Math.round(seconds) : Math.round(seconds * 10) / 10;
  return `${formatNumber(value, Number.isInteger(value) ? 0 : 1)}\u00A0s`;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function startLine(name: string, current: WeekStats, previous: WeekStats): SummaryLine | null {
  if (current.startSeconds === null) return null;
  const now = formatSeconds(current.startSeconds);
  if (previous.startSeconds === null) {
    return { id: 'demarrage', text: `Ces 7 derniers jours, ${name} a mis ${now} en général pour se lancer sur une étape.` };
  }
  const before = formatSeconds(previous.startSeconds);
  const gap = current.startSeconds - previous.startSeconds;
  if (current.startSeconds <= previous.startSeconds * 0.85 && -gap >= 2) {
    return { id: 'demarrage', text: `Ces 7 derniers jours, ${name} a démarré plus vite : ${now} en général contre ${before} les 7 jours d’avant.` };
  }
  if (current.startSeconds >= previous.startSeconds * 1.2 && gap >= 2) {
    return {
      id: 'demarrage',
      text: `Ces 7 derniers jours, ${name} a pris un peu plus de temps pour se lancer : ${now} en général, contre ${before} les 7 jours d’avant. Cela varie d’un soir à l’autre.`,
    };
  }
  return {
    id: 'demarrage',
    text: `Ces 7 derniers jours, le démarrage ${de(name)} est resté stable : ${now} en général, comme les 7 jours d’avant (${before}).`,
  };
}

function modesLine(current: WeekStats): SummaryLine | null {
  if (!current.modeShare) return null;
  const ranked = (Object.keys(current.modeShare) as JournalMode[])
    .map((mode) => ({ mode, pct: toPercent(current.modeShare?.[mode] ?? 0) }))
    .filter((entry) => entry.pct > 0)
    .sort((a, b) => b.pct - a.pct);
  if (ranked.length === 0) return null;
  const [first, second] = ranked;
  const head = `Pour répondre, le plus utilisé a été ${MODE_LABEL[first.mode]} (${first.pct}\u00A0%)`;
  const text = second && second.pct >= 10 ? `${head}, puis ${MODE_LABEL[second.mode]} (${second.pct}\u00A0%).` : `${head}.`;
  return { id: 'modes', text };
}

function minutesLine(current: WeekStats): SummaryLine | null {
  if (current.minutes < 5) return null;
  const top = SUBJECT_ORDER.map((subject) => ({ subject, minutes: current.minutesBySubject[subject] ?? 0 }))
    .filter((entry) => entry.minutes > 0)
    .sort((a, b) => b.minutes - a.minutes)[0];
  const where = top && top.minutes >= current.minutes * 0.4 ? `, surtout ${SUBJECT_IN[top.subject]}` : '';
  return { id: 'minutes', text: `En tout, environ ${formatNumber(current.minutes)}\u00A0minutes de travail${where}.` };
}

function doneLine(current: WeekStats): SummaryLine | null {
  const parts: string[] = [];
  if (current.missionsDone > 0) parts.push(`${current.missionsDone} ${plural(current.missionsDone, 'devoir terminé', 'devoirs terminés')}`);
  if (current.lessons > 0) parts.push(`${current.lessons} ${plural(current.lessons, 'leçon terminée', 'leçons terminées')}`);
  if (current.skills > 0) {
    parts.push(`${current.skills} ${plural(current.skills, 'défi du Permis PC réussi', 'défis du Permis PC réussis')}`);
  }
  if (parts.length === 0) return null;
  const joined = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} et ${parts[parts.length - 1]}`;
  return { id: 'acquis', text: `Ces 7 derniers jours : ${joined}.` };
}

/**
 * Les phrases du résumé, dans l'ordre : démarrage, autonomie, étapes du premier coup, Défi Flash,
 * façon de répondre, minutes, ce qui a été accompli, puis une note sur les soirées mises de côté.
 * Liste vide : rien n'a encore été enregistré (l'écran affiche alors un état vide honnête).
 */
export function buildWeekSummary(report: JournalReport, childName: string, options: { firstTryMeasurable?: boolean } = {}): SummaryLine[] {
  const { firstTryMeasurable = true } = options;
  const name = childName.trim() || 'votre enfant';
  const { current, previous } = report;
  const lines: SummaryLine[] = [];

  const nothingThisWeek = current.steps === 0 && current.lessons === 0 && current.skills === 0 && current.missionsDone === 0;
  if (nothingThisWeek) {
    if (report.totalSteps === 0 && report.excludedDays.length === 0) return [];
    lines.push({
      id: 'calme',
      text:
        current.excludedDays > 0
          ? // Une séance a bien eu lieu, mais elle est mise de côté : « aucune séance enregistrée » (et « une semaine plus calme ») disait
            // le contraire de la phrase qui suit.
            'Aucune séance ne compte dans ce résumé ces 7 derniers jours.'
          : 'Aucune séance n’a été enregistrée sur cet appareil ces 7 derniers jours. La semaine a pu être plus calme, ou le travail fait sur un autre appareil. Il n’y a rien à rattraper.',
    });
  } else {
    const start = startLine(name, current, previous);
    if (start) lines.push(start);

    if (current.unaidedShare !== null) {
      lines.push({
        id: 'autonomie',
        // « a réussi 0 étape sur 5 sans demander d'aide » se lisait comme un reproche : on dit la même chose dans l'autre sens.
        text:
          current.unaidedCount === 0
            ? 'Une aide a servi à chaque étape. Les aides sont là pour ça.'
            : `${capitalize(name)} a réussi ${current.unaidedCount} ${plural(current.unaidedCount, 'étape', 'étapes')} sur ${current.steps} sans demander d’aide.`,
      });
    }
    if (current.firstTryShare !== null && firstTryMeasurable) {
      lines.push({
        id: 'premier-coup',
        text:
          current.firstTryCount === 0
            ? 'Chaque étape a demandé plus d’un essai. C’est normal.'
            : `${current.firstTryCount} ${plural(current.firstTryCount, 'étape a été validée', 'étapes ont été validées')} du premier coup sur ${current.steps}.`,
      });
    }
    if (current.flash.total > 0) {
      lines.push({
        id: 'flash',
        text:
          current.flash.firstTry === 0
            ? 'Au Défi Flash, la bonne réponse n’est pas venue au premier essai.'
            : `Au Défi Flash, ${current.flash.firstTry} ${plural(current.flash.firstTry, 'réussite', 'réussites')} dès le premier essai sur ${current.flash.total}.`,
      });
    }
    const modes = modesLine(current);
    if (modes) lines.push(modes);
    const minutes = minutesLine(current);
    if (minutes) lines.push(minutes);
    const done = doneLine(current);
    if (done) lines.push(done);
  }

  if (current.excludedDays > 0) {
    lines.push({
      id: 'ecartees',
      text: `${current.excludedDays} ${plural(current.excludedDays, 'soirée mise de côté ne compte', 'soirées mises de côté ne comptent')} pas dans ce résumé.`,
    });
  }
  return lines;
}
