import { contentFingerprint } from '@/shared/contentFingerprint';
import { sameRuleApplication } from './application';
import { z } from 'zod';
import { recallDays, revisitsSchema, type Revisits, type RevisitSituation } from '@/shared/agent/discovery';
import { addDaysToIsoDay, isIsoDay } from './day-clock';
import type { Echo20sFlashChallenge, EchoIntervalHorizon, EchoPlan } from './echo-scheduler';

// Garder les trois paliers persistés, y compris pour la fusion avec les anciens carnets.
// Seule une série explicite utilise des dates absolues et trois énoncés autonomes.
export const seriesSchema = z
  .object({
    start: z.string().refine(isIsoDay),
    cards: revisitsSchema,
    paired: z.literal(true).optional(),
  })
  .strict();
const position = { J_PLUS_3: 0, J_PLUS_10: 1, J_PLUS_30: 2 } as const;

// Le palier change au moment de la réponse, mais l'énoncé et sa correction
// ne changent qu'à la prochaine présentation.
export function shownStage(echo: Echo20sFlashChallenge) {
  return echo.series?.cards.find(
    (card) => card.question === echo.question20sFr || card.retry?.question === echo.question20sFr
  );
}

export function shownCard(echo: Echo20sFlashChallenge) {
  const stage = shownStage(echo);
  return stage?.question === echo.question20sFr ? stage : stage?.retry;
}

// Comparer seulement deux situations dont l’enfant a vu la solution, avec ou sans réponse.
// La version proposée, puis ignorée, ne suffit pas pour débloquer la comparaison.
export function previousExample(echo: Echo20sFlashChallenge) {
  if (!echo.series) return;
  const stage = shownStage(echo);
  if (!stage) return;
  if (!echo.series.paired) {
    // Une série commence toujours par la situation principale. Il faut la
    // résoudre ou la corriger avant tout autre essai et tout changement de palier.
    // Se fier à l'énoncé présenté, car le prochain palier peut déjà être programmé.
    const index = echo.series.cards.indexOf(stage);
    if (
      !stage.bridge ||
      stage.question !== echo.question20sFr ||
      index < 1 ||
      index > position[echo.intervalStage]
    )
      return;
    return { previous: echo.series.cards[index - 1], link: stage.bridge, acrossDays: true };
  }
  if (!stage.retry) return;
  return {
    previous: stage.question === echo.question20sFr ? stage.retry : stage,
    link: stage.retry.link,
  };
}

export function hintWasShown(echo: Echo20sFlashChallenge) {
  return !!echo.hintOnIso && echo.hintOnIso === echo.promotedOnIso && !!shownCard(echo)?.hint;
}

export function recallCard(cards: Revisits, stage: EchoIntervalHorizon, previousSlot?: number) {
  const index = position[stage];
  return choicesFor(cards[index], index, cards, previousSlot);
}

function choicesFor(card: RevisitSituation, index: number, cards:Revisits, previousSlot?: number) {
  const answers = card.distractors.map((o) => ({ label: o.answer, isCorrect: false, feedback: o.feedback }));
  // Toutes les matières utilisent plusieurs emplacements. Une variante est
  // tirée indépendamment pour ne pas rendre gagnant le dernier bouton raté.
  const hash=(parts:string[])=>parseInt(contentFingerprint(parts).split('-')[1],36);
  const seed=hash(cards.map(c=>c.question));
  const mask=1+seed%6;
  const count=answers.length+1;
  const slot=previousSlot!==undefined && previousSlot>=0
    ? hash([card.question, String(seed), String(index)])%count
    : count===2 ? (mask>>index)&1 : (seed+index)%count;
  return {
    question: card.question,
    answers: [...answers.slice(0, slot), { label: card.answer, isCorrect: true }, ...answers.slice(slot)],
    lessonReview: { summary: card.explanation },
  };
}

// Ne changer de question qu'à la prochaine présentation. La correction affichée après
// le clic et le résultat de la soirée restent attachés à la question réellement vue.
export function presentSeries(echo: Echo20sFlashChallenge, retry = false): Echo20sFlashChallenge {
  if (!echo.series) return echo;
  const index = position[echo.intervalStage];
  const { cards, start } = echo.series;
  const stage = cards[index];
  const sameStage = stage === shownStage(echo);
  const wasVariant = stage.retry?.question === echo.question20sFr;
  const change = retry && sameStage;
  const paired = sameStage && stage.retry && (change || echo.series.paired);
  const useVariant = change ? !wasVariant : wasVariant;
  const card = useVariant && stage.retry ? stage.retry : stage;
  const previousSlot = change ? echo.options.findIndex((o) => o.isCorrect) : undefined;
  const item = choicesFor(card, index, cards, previousSlot);
  // Conserver l’ordre pendant un report et pour la prévisualisation parentale.
  const keepOrder = !change && sameStage && !!echo.promotedOnIso;
  const {choicesSeen,...previous}=echo;
  return {
    ...previous,
    ...(choicesSeen && !change && echo.question20sFr===item.question && {choicesSeen}),
    series: { cards, start, ...(paired && { paired: true as const }) },
    question20sFr: item.question,
    lessonReview: item.lessonReview,
    options: keepOrder
      ? echo.options
      : item.answers.map((a, i) => ({
          id: 'opt-' + (i + 1),
          labelFr: a.label,
          isCorrect: a.isCorrect,
          ...('feedback' in a && { feedback: a.feedback }),
        })),
    isFarTransferTest: echo.intervalStage === 'J_PLUS_30' && sameRuleApplication(echo.practice?.notion,cards,item.question),
  };
}

/** Une absence ou la simple consultation d'une solution ne compte pas comme un essai. */
export function consecutiveMisses(echo: Echo20sFlashChallenge) {
  if (!echo.series || !echo.practice) return 0;
  let count = 0;
  for (const event of [...echo.practice.events].reverse()) {
    if (event.outcome === 'shown') continue;
    if (event.outcome !== 'miss' || !event.questionKey) break;
    count++;
  }
  return count;
}

export function nextSeriesDate(
  series: z.infer<typeof seriesSchema>,
  stage: EchoIntervalHorizon,
  success: boolean,
  today: string,
  misses = 0
): EchoPlan {
  if (!success) {
    // Laisser le temps de refaire un exemple ensemble, sans avancer le palier.
    const delay = misses >= 5 ? 7 : misses >= 3 ? 3 : 1;
    return { completedStatus: 'SCHEDULED', intervalStage: stage, dueOnIso: addDaysToIsoDay(today, delay) };
  }
  if (stage === 'J_PLUS_30') return { completedStatus: 'CONSOLIDATED', intervalStage: stage };
  const next = stage === 'J_PLUS_3' ? 'J_PLUS_10' : 'J_PLUS_30';
  const date = addDaysToIsoDay(series.start, recallDays[position[next]]);
  // Une absence ne transforme pas les trois paliers en trois jours consécutifs.
  // Les dates du contrôle restent indépendantes de ce calendrier de fond.
  const earliest = addDaysToIsoDay(today,stage==='J_PLUS_3' ? 3 : 7);
  return { completedStatus: 'SCHEDULED', intervalStage: next, dueOnIso: date > earliest ? date : earliest };
}
