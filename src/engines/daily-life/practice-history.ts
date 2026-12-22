import { z } from 'zod';
import { isIsoDay } from './day-clock';
import type { Echo20sFlashChallenge } from './echo-scheduler';

// La notion reste attachée à la question précise du cours, même si deux chapitres portent le même nom.
const outcomes = ['independent', 'hint', 'retry', 'shown', 'correct', 'miss'] as const;
export type Outcome = typeof outcomes[number];
export const outcomeLabel: Record<Outcome, string> = {
  independent: 'Trouvé du premier coup', hint: 'Indice demandé', retry: 'Trouvé après un nouvel essai', shown: 'Réponse consultée',
  correct: 'Question réussie', miss: 'Question à reprendre',
};
const limit = 6;
export const practiceHistorySchema = z.object({
  notion: z.string().min(1).max(160),
  events: z.array(z.object({ day: z.string().refine(isIsoDay), outcome: z.enum(outcomes),
    questionKey: z.string().regex(/^[0-9a-z]{1,8}-[0-9a-z]{1,12}$/u).optional(),
    method: z.enum(['number','choice','written','spoken']).optional(),
    transfer: z.literal(true).optional() }).strict()).max(limit),
}).strict();
export type PracticeHistory = z.infer<typeof practiceHistorySchema>;

export function observe(history: PracticeHistory, day: string, outcome: Outcome,
  questionKey?: string, transfer = false, method?: 'choice'|'number'|'written'|'spoken'): PracticeHistory {
  return { notion: history.notion, events: [...history.events, { day, outcome, ...(method && {method}), ...(questionKey && {questionKey}), ...(transfer && {transfer:true as const}) }].slice(-limit) };
}

export function toRevisit(echo: Echo20sFlashChallenge) {
  if (echo.solutionOnIso) return true;
  const last = echo.practice?.events.at(-1)?.outcome;
  return last === 'hint' || last === 'miss' || last === 'retry' || last === 'shown';
}

/** À échéance égale, proposer d'abord une notion à reprendre. Une ancienne échéance reste prioritaire. */
export function dueOrder(a: Echo20sFlashChallenge, b: Echo20sFlashChallenge) {
  return (a.dueOnIso ?? '').localeCompare(b.dueOnIso ?? '') || Number(toRevisit(b)) - Number(toRevisit(a));
}

export function firstDueEcho(catalog: Echo20sFlashChallenge[], results: Record<string, unknown>, skipped: string[] = []) {
  return catalog.filter(e => e.completedStatus === 'DUE_TONIGHT' && !results[e.echoId] && !skipped.includes(e.echoId))
    .sort(dueOrder)[0];
}

/** Nouvelle séance sur une escale connue. On peut rapprocher le rappel sans écraser un rappel déjà prêt,
 * ni interpréter une relecture du même soir comme plusieurs observations indépendantes. */
export function revisitLessons(catalog: Echo20sFlashChallenge[], incoming: Echo20sFlashChallenge[]) {
  let updated = catalog;
  for (const fresh of incoming) {
    const event = fresh.practice?.events[0];
    if (!fresh.sourceLessonId || !event || !fresh.dueOnIso) continue;
    const index = updated.findIndex(e => e.echoId === fresh.echoId && e.sourceLessonId === fresh.sourceLessonId);
    if (index < 0) continue;
    const old = updated[index];
    if ((old.contentRevision ?? 0) !== (fresh.contentRevision ?? 0) || old.practice?.notion !== fresh.practice?.notion) continue;
    // Le palier affiché change, la série conserve ses trois situations.
    if (old.series || fresh.series) {
      if (!old.series || !fresh.series || !old.series.cards.every((c,i)=>{
        const next=fresh.series?.cards[i];
        return c.question===next?.question && c.answer===next.answer &&
          c.retry?.question===next.retry?.question && c.retry?.answer===next.retry?.answer;
      })) continue;
    } else if (old.question20sFr!==fresh.question20sFr ||
        old.options.find(o => o.isCorrect)?.labelFr !== fresh.options.find(o => o.isCorrect)?.labelFr) continue;
    const last = old.practice?.events.at(-1);
    if (!old.practice || (last && last.day >= event.day)) continue;
    // Revoir le cours ne recommence pas le calendrier d’une série en cours.
    const advance = (toRevisit(fresh) || (!old.series && fresh.daysSinceInitialLearning === 1)) && old.completedStatus !== 'DUE_TONIGHT' && (!old.dueOnIso || fresh.dueOnIso < old.dueOnIso);
    if (updated === catalog) updated = catalog.slice();
    updated[index] = {
      ...old, practice: observe(old.practice, event.day, event.outcome, event.questionKey, false, event.method),
      ...(advance && { completedStatus: 'SCHEDULED', intervalStage: old.series ? old.intervalStage : 'J_PLUS_3', dueOnIso: fresh.dueOnIso, ...(!old.series && {daysSinceInitialLearning:1}) }),
    };
  }
  return updated;
}
