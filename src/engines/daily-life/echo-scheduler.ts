/**
 * Jalon 6 — Planificateur de « L'Écho de 20 secondes » (J+3, J+10, J+30)
 * & Vérification du Transfert Lointain (*Far-Transfer*)
 * (Tome 5 Décision D11 & Tome 7 §1.3 / §3.1 Courbe d'Oubli d'Ebbinghaus)
 *
 * Règles métier :
 * - En fin de séance, 1 seule question flash de 20 secondes (en 1 clic ou à l'oral,
 *   zéro écrit) fait réapparaître de manière ludique une notion vue il y a 3, 10 ou 30 jours.
 * - Si l'Écho est à J+10 ou J+30, il teste le *Transfert Lointain* (Far-Transfer) :
 *   une notion apprise avec une métaphore Escalade est testée dans un contexte neutre ou Ferry
 *   pour prouver que l'abstraction mathématique/logique est détachée de la métaphore initiale.
 * - Met à jour la demi-vie mémorielle d'Ebbinghaus (`ebbinghausHalfLifeDays`) du ConceptNode.
 *
 * Les leçons et les défis vérifiés peuvent fournir trois situations différentes.
 * Dans ce cas, les trois paliers persistés visent J+1, J+7 et J+30 à partir de la séance.
 * La date effective (`dueOnIso`) tient compte des nouveaux essais. `promoteDueEchoes`
 * limite l'ensemble à deux questions par soirée, toutes sources confondues.
 */

import { choiceIssue, challengeIssue } from '@/shared/agent/question-integrity';
import { sameRuleApplication } from './application';
import { alternateExamExamples, examExamples } from './examExamples';
import { isArithmetic } from '@/shared/agent/calculation-variants';
import { echoIdentity } from './questionIdentity';
import { presentSeries, shownCard } from './recall-series';
import { addDaysToIsoDay, daysBetweenIsoDays, frenchDayMonth, isIsoDay } from './day-clock';
import { dueOrder, toRevisit, type PracticeHistory } from './practice-history';
import type { StudySupport } from '@/shared/agent/study-support';

export type EchoIntervalHorizon = 'J_PLUS_3' | 'J_PLUS_10' | 'J_PLUS_30';

export interface Echo20sOption {
  id: string;
  labelFr: string;
  feedback?: string;
  isCorrect: boolean;
}

/**
 * - `DUE_TONIGHT` : la question est prête pour ce soir ;
 * - `SCHEDULED` : la question est programmée (voir `dueOnIso`), pas encore à poser ;
 * - `NEEDS_REANCHOR_J3` : à reposer dans 3 jours (réponse fausse ou hésitante) ;
 * - `CONSOLIDATED` : la série J+3, J+10, J+30 est réussie jusqu'au bout.
 */
export type EchoCompletedStatus = 'DUE_TONIGHT' | 'CONSOLIDATED' | 'NEEDS_REANCHOR_J3' | 'SCHEDULED';

export interface Echo20sFlashChallenge {
  echoId: string;
  conceptCanonicalKey: string;
  subject: 'Mathématiques' | 'Français' | 'Histoire-Géographie' | 'SVT' | 'Anglais' | 'Physique-chimie' | 'Autre matière';
  subjectLabel?: string;
  lessonSubject?: import('@/shared/agent/college-subjects').LessonSubject;
  contentRevision?: number;
  intervalStage: EchoIntervalHorizon;
  /** Jours écoulés depuis que la notion a été vue (3, 10 ou 30 au jour prévu ; davantage si l'enfant est revenu plus tard). */
  daysSinceInitialLearning: number;
  originalLearningMetaphor: 'climbing' | 'ferry' | 'neutral_school';
  /** Contexte du rappel : teste le Far-Transfer en changeant de décor à J+10 / J+30 */
  echoTestingDomain: 'climbing' | 'ferry' | 'neutral_college_exam';
  isFarTransferTest: boolean;
  question20sFr: string;
  options: Echo20sOption[];
  currentEbbinghausHalfLifeDays: number;
  completedStatus: EchoCompletedStatus;
  /**
   * Le jour (`AAAA-MM-JJ`, soirée) où la question doit être posée. Absent des échos d'avant cette date (la démonstration) : leur
   * statut décide seul, comme avant.
   */
  dueOnIso?: string;
  /** La soirée où le planificateur a passé la question en `DUE_TONIGHT` : sert au plafond de 2 questions par soirée. */
  promotedOnIso?: string;
  /** La leçon dont la question est tirée (absent : écho d'exemple de la démonstration). */
  sourceLessonId?: string;
  questionLanguage?: 'en'|'fr';
  answerLanguage?: 'en'|'fr';
  sourceMissionId?: string;
  practice?: PracticeHistory;
  hintOnIso?: string;
  choicesSeen?: true;
  /** Explication demandée sans réponse. Ni erreur ni réussite, même en cas de synchronisation. */
  solutionOnIso?: string;
  series?: { start: string; paired?: true; cards: import('@/shared/agent/discovery').Revisits };
  sourceTitleFr?: string;
  /** L'escale telle qu'elle a été travaillée. Le résumé se lit après la réponse. */
  lessonReview?: { summary: string; support?: StudySupport; memoryAid?: import('@/shared/agent/memory-aid').MemoryAid };
}

export interface Echo20sResolutionResult {
  echoId: string;
  isCorrect: boolean;
  responseTimeMs: number;
  hadEpistemicHesitation: boolean;
  nextIntervalStage: EchoIntervalHorizon;
  updatedEbbinghausHalfLifeDays: number;
  farTransferValidated: boolean;
  celebrationOrReanchorMessageFr: string;
}



/**
 * Évalue la réponse de l’enfant à l'Écho de 20 secondes et met à jour
 * la demi-vie mémorielle d'Ebbinghaus ainsi que le statut de Transfert Lointain.
 */
export function evaluateEcho20sResponse(input: {
  challenge: Echo20sFlashChallenge;
  selectedOptionId: string;
  responseTimeMs: number;
  hadEpistemicHesitation?: boolean;
  producedNumber?: boolean;
  recognized?: boolean;
}): Echo20sResolutionResult {
  const safeResponseTimeMs = Number.isFinite(input.responseTimeMs)
    ? Math.max(0, input.responseTimeMs)
    : 0;
  const safeCurrentHalfLife = Number.isFinite(input.challenge.currentEbbinghausHalfLifeDays)
    ? Math.max(1, input.challenge.currentEbbinghausHalfLifeDays)
    : 3;

  const normalizeChoiceKey = (raw: string): string =>
    raw
      .trim()
      .toLowerCase()
      .replace(/,/g, '.')
      .replace(/\s+/g, '');
  const rawSelected =
    typeof input.selectedOptionId === 'string' ? input.selectedOptionId : '';
  const normSelected = normalizeChoiceKey(rawSelected);

  const chosen = input.challenge.options.find(
    (o) =>
      o.id === rawSelected ||
      (normSelected.length > 0 &&
        (normalizeChoiceKey(o.id) === normSelected ||
          normalizeChoiceKey(o.labelFr) === normSelected ||
          normalizeChoiceKey(o.id.replace(/^opt-/i, '')) ===
            normSelected.replace(/^opt-/i, '')))
  );
  const isCorrect = Boolean(chosen?.isCorrect);
  // L’écoute, la lecture ou une pause ne disent rien de la maîtrise de la notion.
  const hesitated = Boolean(input.hadEpistemicHesitation);
  if (!isCorrect) {
    return {
      echoId: input.challenge.echoId,
      isCorrect: false,
      responseTimeMs: safeResponseTimeMs,
      hadEpistemicHesitation: hesitated,
      nextIntervalStage: 'J_PLUS_3',
      updatedEbbinghausHalfLifeDays: Math.max(
        2.5,
        Number((safeCurrentHalfLife * 0.6).toFixed(1))
      ),
      farTransferValidated: false,
      celebrationOrReanchorMessageFr:
        'Pas cette fois : la question revient dans 3 jours.',
    };
  }

  const nextStage: EchoIntervalHorizon =
    input.challenge.intervalStage === 'J_PLUS_3'
      ? hesitantNextStage(hesitated, 'J_PLUS_10')
      : input.challenge.intervalStage === 'J_PLUS_10'
        ? hesitantNextStage(hesitated, 'J_PLUS_30')
        : hesitantNextStage(hesitated, 'J_PLUS_30');

  const multiplier = hesitated ? 1.35 : 2.25;
  const updatedHalfLife = Number(
    Math.min(
      90,
      safeCurrentHalfLife * multiplier
    ).toFixed(1)
  );

  const farTransferValidated =
    input.challenge.isFarTransferTest && isCorrect && !hesitated && !input.recognized && !input.challenge.choicesSeen &&
    (!isArithmetic(input.challenge.practice?.notion) || input.producedNumber===true) &&
    (!input.challenge.series || (input.challenge.intervalStage==='J_PLUS_30' &&
      sameRuleApplication(input.challenge.practice?.notion,input.challenge.series.cards,input.challenge.question20sFr) &&
      !input.challenge.practice?.events.some(e=>e.questionKey===echoIdentity(input.challenge))));

  // Le dernier rappel réussi termine la série (voir `planNextEcho`) : la question ne revient pas.
  const suite =
    input.challenge.intervalStage === 'J_PLUS_30' && !hesitated
      ? 'C’était la dernière question de la série.'
      : `La question revient dans ${nextStage.replace('J_PLUS_', '')} jours.`;
  const celebrationOrReanchorMessageFr = farTransferValidated
    ? `✅ Réussi, dans une situation différente de celle de la leçon. ${suite}`
    : `✅ Réussi. ${suite}`;

  return {
    echoId: input.challenge.echoId,
    isCorrect: true,
    responseTimeMs: safeResponseTimeMs,
    hadEpistemicHesitation: hesitated,
    nextIntervalStage: nextStage,
    updatedEbbinghausHalfLifeDays: updatedHalfLife,
    farTransferValidated,
    celebrationOrReanchorMessageFr,
  };
}

function hesitantNextStage(
  hesitated: boolean,
  promoted: EchoIntervalHorizon
): EchoIntervalHorizon {
  return hesitated ? 'J_PLUS_3' : promoted;
}

/* ---------- Programmation des échos (dates, plafond de la soirée) ---------- */

/** Les jours qui séparent deux passages d'une même question, selon le palier. */
export const ECHO_STAGE_DAYS: Readonly<Record<EchoIntervalHorizon, 3 | 10 | 30>> = {
  J_PLUS_3: 3,
  J_PLUS_10: 10,
  J_PLUS_30: 30,
};

/** Au plus ce nombre de questions éclair par soirée : le reste glisse au lendemain, sans reproche (spec 10 §7.4). */
export const MAX_ECHOES_PER_EVENING = 2;

/** Ce que devient une question après la réponse : son palier, son statut et le jour où elle revient. */
export interface EchoPlan {
  intervalStage: EchoIntervalHorizon;
  completedStatus: 'SCHEDULED' | 'NEEDS_REANCHOR_J3' | 'CONSOLIDATED';
  /** Absent quand la série est terminée (`CONSOLIDATED`). */
  dueOnIso?: string;
}

/**
 * Programme la suite d'une question après la réponse (`evaluateEcho20sResponse` donne le palier suivant) :
 * - réponse juste sans hésitation : palier suivant (J+10 puis J+30), compté à partir d'aujourd'hui ; à J+30, la série est finie ;
 * - réponse fausse, ou aide explicitement signalée : un écho de réancrage à J+3 ;
 * - réponse fausse pendant une soirée protégée (`keepStage`, aucune pénalité) : même palier, repoussé d'autant.
 * `eveningKey` : la soirée (`AAAA-MM-JJ`) où l'enfant vient de répondre.
 */
export function planNextEcho(params: {
  stage: EchoIntervalHorizon;
  isCorrect: boolean;
  hesitated: boolean;
  /** Le palier suivant que `evaluateEcho20sResponse` a rendu. */
  nextIntervalStage: EchoIntervalHorizon;
  keepStage: boolean;
  eveningKey: string;
}): EchoPlan {
  const { stage, isCorrect, hesitated, nextIntervalStage, keepStage, eveningKey } = params;
  const at = (target: EchoIntervalHorizon) => addDaysToIsoDay(eveningKey, ECHO_STAGE_DAYS[target]);
  if (!isCorrect && keepStage) return { intervalStage: stage, completedStatus: 'SCHEDULED', dueOnIso: at(stage) };
  if (!isCorrect || hesitated) {
    return { intervalStage: 'J_PLUS_3', completedStatus: 'NEEDS_REANCHOR_J3', dueOnIso: at('J_PLUS_3') };
  }
  if (stage === 'J_PLUS_30') return { intervalStage: 'J_PLUS_30', completedStatus: 'CONSOLIDATED' };
  return { intervalStage: nextIntervalStage, completedStatus: 'SCHEDULED', dueOnIso: at(nextIntervalStage) };
}

/**
 * Ce que le parent lit après la réponse à une question tirée d'une leçon : ce qui s'est passé et quand la question revient.
 * Le message du moteur (`evaluateEcho20sResponse`) ne connaît que le nombre de jours, pas la date : il reste réservé aux exemples
 * de la démonstration.
 */
export function describeLessonEchoOutcome(params: { isCorrect: boolean; hesitated: boolean; plan: EchoPlan; series?: boolean; alternate?: boolean; recognized?: boolean }): string {
  const { isCorrect, hesitated, plan } = params;
  const when = frenchDayMonth(plan.dueOnIso);
  if (params.series) {
    if (params.recognized && isCorrect && !hesitated) {
      return plan.completedStatus === 'CONSOLIDATED'
        ? 'Les trois rappels sont terminés. Dernier résultat reconnu parmi les choix.'
        : 'Résultat reconnu parmi les choix.'+(when ? ' Prochain rappel à partir du '+when+'.' : '');
    }
    if (plan.completedStatus === 'CONSOLIDATED') return 'Les trois rappels sont terminés. Dernier exemple réussi sans aide.';
    const status = !isCorrect ? 'À revoir' : hesitated ? 'Réussi avec une aide' : 'Réussi sans aide';
    return status + '. ' + (params.alternate ? 'Autre exemple' : 'Prochain rappel') + (when ? ' à partir du ' + when : '') + '.';
  }
  if (plan.completedStatus === 'CONSOLIDATED') {
    return '✅ Réussi : c’était la dernière question de la série. Elle ne reviendra plus.';
  }
  if (!isCorrect) return when ? `Pas cette fois : la question revient le ${when}.` : 'Pas cette fois : la question reviendra.';
  const wait = hesitated ? 'Réussi avec une aide' : 'Réussi';
  return when ? `✅ ${wait} : la question revient le ${when}.` : `✅ ${wait}.`;
}

/** La dernière situation corrigée reste lisible jusqu'au prochain rappel.
 * Pas de copie du texte, pas de déduction à partir d'une simple date de passage. */
export function canReopenEcho(echo: Echo20sFlashChallenge, result: Echo20sResolutionResult | undefined, today: string) {
  const day = echo.promotedOnIso;
  if (!isIsoDay(day) || day > today || !(echo.sourceLessonId || echo.sourceMissionId) ||
      echo.completedStatus === 'DUE_TONIGHT' || !isUsableEcho(echo)) return false;
  if (echo.series && !shownCard(echo)) return false;
  // Une échéance peut attendre dans la file quand les deux places du soir sont prises.
  if (day !== today && echo.completedStatus !== 'CONSOLIDATED' &&
      (!isIsoDay(echo.dueOnIso) || echo.dueOnIso <= today)) return false;
  return echo.solutionOnIso === day || result?.echoId === echo.echoId;
}

export function consultEcho(echo: Echo20sFlashChallenge, today: string): Echo20sFlashChallenge {
  const { hintOnIso: _hint, ...rest } = echo;
  return {
    ...rest, solutionOnIso: today, completedStatus: 'SCHEDULED', dueOnIso: addDaysToIsoDay(today, 1),
    daysSinceInitialLearning: echo.series ? daysBetweenIsoDays(echo.series.start, today) + 1 : 1,
  };
}

/** Nombre d'échos gardés au plus : les questions viennent des leçons (un identifiant par question), la liste ne grossit pas sans fin. */
export const ECHO_CATALOG_MAX = 60;

/** Une question qu'on peut poser : un énoncé, au moins deux réponses, une seule juste. */
export function isUsableEcho(echo: Echo20sFlashChallenge): boolean {
  return (
    typeof echo.echoId === 'string' &&
    echo.echoId.length > 0 &&
    typeof echo.question20sFr === 'string' &&
    echo.question20sFr.trim().length > 0 &&
    Array.isArray(echo.options) &&
    echo.options.length >= 2 &&
    echo.options.filter((option) => option.isCorrect).length === 1 &&
    echo.options.every(o=>typeof o.labelFr==='string') &&
    !choiceIssue(echo.question20sFr, echo.options.filter(o=>o.isCorrect).map(o=>o.labelFr), echo.options.filter(o=>!o.isCorrect).map(o=>o.labelFr)) &&
    !echo.series?.cards.some(c=>challengeIssue(c) || (c.retry && challengeIssue(c.retry)))
  );
}

/**
 * Ajoute de nouveaux échos à la liste : un identifiant déjà présent est ignoré (terminer deux fois la même leçon ne double rien,
 * et ne remet pas en jeu une question déjà posée), une question inutilisable aussi. Quand la liste est pleine, les séries
 * terminées (`CONSOLIDATED`) cèdent la place, puis celles qui ont déjà été réussies. Les rappels du soir sont protégés.
 * L’historique des notions survit à la rotation des questions.
 */
export function mergeNewEchoes(
  catalog: Echo20sFlashChallenge[],
  incoming: Echo20sFlashChallenge[],
  today?: string,
): { catalog: Echo20sFlashChallenge[]; added: number; removedIds: string[] } {
  // Une fiche republiée peut garder le même identifiant. La nouvelle question
  // remplace alors la précédente sans hériter de son résultat ou de son palier.
  const replaced=new Set<string>();
  const known = new Set(catalog.map((echo) => echo.echoId));
  const fresh: Echo20sFlashChallenge[] = [];
  for (const echo of incoming) {
    if (!isUsableEcho(echo)) continue;
    if (known.has(echo.echoId)) {
      if (!echo.sourceLessonId) continue;
      const i=catalog.findIndex(e=>e.echoId===echo.echoId && e.sourceLessonId===echo.sourceLessonId);
      const old=catalog[i];
      if (!old || (old.contentRevision??0)>=(echo.contentRevision??0)) continue;
      if (!replaced.size) catalog=catalog.slice();
      replaced.add(old.echoId);
      catalog[i]=today && old.promotedOnIso===today ? {...echo,promotedOnIso:today} : echo;
      continue;
    }
    known.add(echo.echoId);
    fresh.push(echo);
  }
  if (fresh.length === 0) return { catalog, added: replaced.size, removedIds: [...replaced] };
  let kept = catalog;
  fresh.sort((a, b) => Number(toRevisit(b)) - Number(toRevisit(a)));
  const removedIds: string[] = [];
  let overflow = kept.length + fresh.length - ECHO_CATALOG_MAX;
  if (overflow > 0) {
    // Une question proposée aujourd’hui compte encore dans le plafond, même déjà répondue.
    const rank = (e: Echo20sFlashChallenge) => e.completedStatus === 'CONSOLIDATED' ? 0
      : toRevisit(e) || e.completedStatus === 'NEEDS_REANCHOR_J3' ? 3
      : e.practice?.events.at(-1)?.outcome === 'correct' ? 1 : 2;
    const available = catalog.filter(e => !replaced.has(e.echoId) && e.completedStatus !== 'DUE_TONIGHT' && (!today || e.promotedOnIso !== today))
      .sort((a, b) => rank(a) - rank(b));
    for (const e of available) {
      if (overflow <= 0) break;
      // Si toutes les places sont des difficultés, seule une nouvelle difficulté les remplace.
      if (rank(e) === 3 && overflow <= fresh.length && !toRevisit(fresh[fresh.length - overflow])) break;
      removedIds.push(e.echoId);
      overflow--;
    }
    const removed = new Set(removedIds);
    kept = kept.filter(e => !removed.has(e.echoId));
  }
  const room = Math.max(0, ECHO_CATALOG_MAX - kept.length);
  const accepted = fresh.slice(0, room);
  return { catalog: [...kept, ...accepted], added: accepted.length+replaced.size, removedIds:[...removedIds,...replaced] };
}

/**
 * Le planificateur : passe en `DUE_TONIGHT` les questions programmées dont le jour est arrivé (`dueOnIso` au plus tard ce soir),
 * les plus anciennes d'abord, sans dépasser `MAX_ECHOES_PER_EVENING` pour la soirée. Compte pour le plafond les questions déjà
 * posées ce soir (même répondues, puis reprogrammées) et celles qui attendent encore une réponse. Une question remise à ce soir
 * repart sans réponse (celle de la fois d'avant est retirée de `results`). Sans rien à passer, les listes rendues sont celles
 * reçues (`changed` faux). Appelé au chargement, au retour sur l'onglet et chaque minute (`syncWithCalendar`).
 */
export function promoteDueEchoes(params: {
  guidedCount?: number;
  catalog: Echo20sFlashChallenge[];
  results: Record<string, Echo20sResolutionResult>;
  /** La soirée en cours (`AAAA-MM-JJ`, voir `eveningDayKey`). */
  eveningKey: string;
}): { catalog: Echo20sFlashChallenge[]; results: Record<string, Echo20sResolutionResult>; changed: boolean } {
  const { catalog, results, eveningKey } = params;
  const unchanged = { catalog, results, changed: false };
  if (!isIsoDay(eveningKey)) return unchanged;
  // Une proposition ignorée hier retourne dans la file. Elle ne bloque pas les nouvelles
  // questions et l’absence de réponse n’est jamais enregistrée comme une erreur.
  const waiting = (e: Echo20sFlashChallenge) => e.completedStatus === 'DUE_TONIGHT' && !results[e.echoId];
  const pinned = catalog.filter(e => waiting(e) && !isIsoDay(e.dueOnIso));
  const answered = catalog.filter(e => e.promotedOnIso === eveningKey && !waiting(e)).length;
  const room = Math.max(0, MAX_ECHOES_PER_EVENING - pinned.length - answered - (params.guidedCount ?? 0));
  const candidates = catalog.filter(e => isUsableEcho(e) && isIsoDay(e.dueOnIso) && e.dueOnIso <= eveningKey &&
    (waiting(e) || (e.promotedOnIso !== eveningKey && (e.completedStatus === 'SCHEDULED' || e.completedStatus === 'NEEDS_REANCHOR_J3'))));
  const priority = (e: Echo20sFlashChallenge) => {
    if (waiting(e) && e.promotedOnIso === eveningKey) return 0;
    if (waiting(e) || (e.promotedOnIso && daysBetweenIsoDays(e.promotedOnIso, eveningKey) === 1 && !results[e.echoId])) return 3;
    return toRevisit(e) ? 1 : 2;
  };
  candidates.sort((a, b) => Number(b.hintOnIso===eveningKey) - Number(a.hintOnIso===eveningKey) || priority(a) - priority(b) || dueOrder(a, b) || a.echoId.localeCompare(b.echoId));
  // Dédupliquer la carte réellement proposée, y compris au changement de
  // palier. Une carte déjà traitée ce soir ne doit pas revenir après une synchro.
  function upcoming(e: Echo20sFlashChallenge) {
    if (waiting(e) && e.promotedOnIso === eveningKey) return e;
    const previous = results[e.echoId];
    if (!e.series && e.sourceLessonId && previous?.isCorrect && !previous.hadEpistemicHesitation &&
        examExamples[e.echoId]?.[0]===e.question20sFr && alternateExamExamples[e.echoId]) {
      const [question,right,wrong,summary]=alternateExamExamples[e.echoId];
      const choices=[{labelFr:right,isCorrect:true},{labelFr:wrong,isCorrect:false}];
      if (e.options[0]?.isCorrect) choices.reverse();
      return {...e,question20sFr:question,lessonReview:{summary},
        options:choices.map((o,i)=>({...o,id:'opt-'+(i+1)}))};
    }
    return presentSeries(e, !!e.solutionOnIso || (!!previous && toRevisit(e)) || (!!previous && (!previous.isCorrect || previous.hadEpistemicHesitation)));
  }
  const seen = new Set([...pinned, ...catalog.filter(e => e.promotedOnIso === eveningKey && !waiting(e))].map(echoIdentity));
  const distinct = candidates.filter(e => {
    const key = echoIdentity(upcoming(e));
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const chosen = distinct.slice(0, room);
  // Réserver la dernière place à la question la plus ancienne si une série de difficultés arrive tous les jours.
  if (room >= 2 && chosen.length === room && chosen.every(e => priority(e) === 1)) {
    chosen[room - 1] = distinct.filter(e => e !== chosen[0] && priority(e) !== 3).sort(dueOrder)[0];
  }
  const selected = new Set(chosen);
  const changes = candidates.filter(e => selected.has(e) ? !waiting(e) || e.promotedOnIso !== eveningKey : waiting(e));
  if (!changes.length) return unchanged;
  const updates = new Set(changes);
  const nextResults = { ...results };
  const nextCatalog = catalog.map((echo): Echo20sFlashChallenge => {
    if (!updates.has(echo)) return echo;
    if (!selected.has(echo)) {
      // Un doublon retiré de la file n’est pas une réponse. Sinon la synchro
      // suivante lui réserve à nouveau une place parmi les deux de ce soir.
      const { promotedOnIso, ...rest } = echo;
      return { ...(promotedOnIso === eveningKey ? rest : echo), completedStatus: 'SCHEDULED' };
    }
    delete nextResults[echo.echoId];
    const late = Math.max(0, daysBetweenIsoDays(echo.dueOnIso!, eveningKey));
    const previousDelay = echo.promotedOnIso && echo.promotedOnIso >= echo.dueOnIso!
      ? daysBetweenIsoDays(echo.dueOnIso!, echo.promotedOnIso) : 0;
    const firstInterval = echo.daysSinceInitialLearning - previousDelay === 1;
    // Une carte proposée puis laissée de côté reste identique, même après un report.
    const previous = results[echo.echoId];
    const retry = !!echo.solutionOnIso || (!!previous && (toRevisit(echo) || !previous.isCorrect || previous.hadEpistemicHesitation));
    const { hintOnIso: _previousHint, solutionOnIso: _solution, ...fresh } = echo;
    return {
      ...(echo.series ? presentSeries(fresh, retry) : upcoming(fresh)), completedStatus: 'DUE_TONIGHT', promotedOnIso: eveningKey,
      daysSinceInitialLearning: echo.series ? daysBetweenIsoDays(echo.series.start,eveningKey) : (firstInterval ? 1 : ECHO_STAGE_DAYS[echo.intervalStage]) + late,
    };
  });
  return { catalog: nextCatalog, results: nextResults, changed: true };
}
