import type { GradedExamCopySample } from '@/engines/daily-life/exam-debriefer';
import { SUBJECTS } from '@/ui/kit/Subject';
import { bridgeFromExamSubject } from '@/ui/lecons/subjects';
import { normalizeText } from '@/ui/lecons/text';
import { withFirstOrdinal } from '@/ui/text';

const calendar = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const numeric = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });

function examDay(iso: string) {
  // Une date de contrôle est un jour de calendrier, y compris pour les anciennes copies horodatées.
  const date = new Date(/^\d{4}-\d{2}-\d{2}/u.test(iso) ? iso.slice(0, 10) + 'T12:00:00' : iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function copyDate(iso: string) {
  const date = examDay(iso);
  return date ? withFirstOrdinal(calendar.format(date), date) : '';
}

export function filterCopies(copies: GradedExamCopySample[], query: string) {
  const terms = normalizeText(query).split(/\s+/u).filter(Boolean);
  if (!terms.length) return copies;
  return copies.filter(copy => {
    const date = examDay(copy.examDateIso);
    const subject = SUBJECTS[bridgeFromExamSubject(copy.subject)];
    const text = normalizeText([copy.examTitleFr, copy.subject, subject.short, copy.examDateIso.slice(0, 10),
      date && withFirstOrdinal(calendar.format(date), date), date && numeric.format(date)].join(' '));
    return terms.every(term => text.includes(term));
  });
}

export function duplicateCopyNumbers<T extends { id: string }>(copies: readonly T[], labelOf: (copy: T) => string) {
  const totals = new Map<string, number>();
  for (const copy of copies) {
    const label = labelOf(copy);
    totals.set(label, (totals.get(label) ?? 0) + 1);
  }
  const seen = new Map<string, number>();
  const numbers = new Map<string, number>();
  for (const copy of copies) {
    const label = labelOf(copy);
    if (totals.get(label)! > 1) {
      const rank = (seen.get(label) ?? 0) + 1;
      seen.set(label, rank);
      numbers.set(copy.id, rank);
    }
  }
  return numbers;
}
