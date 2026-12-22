import { fogIssue } from '@/shared/agent/question-integrity';
import { ECHO_CATALOG_MAX, type Echo20sFlashChallenge } from '@/engines/daily-life/echo-scheduler';
import { compactLog, compareAttempts, evidence } from '@/engines/daily-life/skills';
import { isRecord } from './persistedShape';

type Data = Record<string, unknown>;

/** La réunion de deux instantanés peut rendre deux versions de la même question.
 * Choisir une version entière avec son résultat. Ne jamais fabriquer une réponse
 * à partir de la date, de la note ou du délai provenant de l’autre appareil. */
export function normalizePractice(state: Data, sources: Data[] = []) {
  if ('practiceLog' in state) state.practiceLog = compactLog(state.practiceLog);
  if (!Array.isArray(state.echo20sCatalog)) return;
  // Après un changement de corrigé, ne pas ressusciter le verdict d'une ancienne
  // question par fusion. Ne pas toucher aux autres escales du même cours.
  const excluded=new Set<string>();
  if (Array.isArray(state.importedLessons)) for (const lesson of state.importedLessons) {
    if (!isRecord(lesson) || !Array.isArray(lesson.stopovers)) continue;
    for (const stop of lesson.stopovers) {
      if (!stop || typeof stop.fogQuestionPrompt!=='string' || typeof stop.expectedFogAnswer!=='string' ||
          !Array.isArray(stop.fogHiddenKeywords) || typeof stop.visibleSummary!=='string') continue;
      if (fogIssue(lesson as unknown as import('@/shared/agent/schema').ImportedLesson,stop))
        excluded.add('echo-'+lesson.lessonId+'-e'+stop.stopoverNumber);
    }
  }
  if (excluded.size) {
    state.echo20sCatalog=state.echo20sCatalog.filter(e=>!excluded.has(e?.echoId));
    if (isRecord(state.echo20sResultsMap)) state.echo20sResultsMap=Object.fromEntries(
      Object.entries(state.echo20sResultsMap).filter(([id])=>!excluded.has(id)));
    if (Array.isArray(state.practiceLog)) state.practiceLog=state.practiceLog.filter(r=>!excluded.has(r.source));
  }
  if (!Array.isArray(state.echo20sCatalog)) return;
  const catalog = state.echo20sCatalog.filter((e): e is Echo20sFlashChallenge =>
    isRecord(e) && typeof e.echoId === 'string' && typeof e.completedStatus === 'string');
  const unique = new Map<string, Echo20sFlashChallenge>();
  const conflicts = new Set<string>();
  for (const echo of catalog) {
    const current = unique.get(echo.echoId);
    if (current) conflicts.add(echo.echoId);
    const kept = !current || compareAttempts(echo,current)<0 ? echo : current;
    // Deux écrans du même essai ouvert peuvent avoir dévoilé des aides
    // différentes. Ne combiner que les aides, jamais les résultats ni les dates.
    if (current && current.completedStatus==='DUE_TONIGHT' && echo.completedStatus==='DUE_TONIGHT' &&
        current.promotedOnIso && current.promotedOnIso===echo.promotedOnIso &&
        current.contentRevision===echo.contentRevision && current.question20sFr===echo.question20sFr &&
        (current.choicesSeen || echo.choicesSeen)) {
      unique.set(echo.echoId, {...kept,choicesSeen:true});
    } else unique.set(echo.echoId, kept);
  }
  if ('practiceLog' in state || catalog.some(e => e.practice)) {
    const log = compactLog([...(Array.isArray(state.practiceLog) ? state.practiceLog : []), ...catalog.flatMap(evidence)]);
    if (log.length) state.practiceLog = log;
  }
  if (!conflicts.size && catalog.length <= ECHO_CATALOG_MAX) return;
  const results: Data = isRecord(state.echo20sResultsMap) ? { ...state.echo20sResultsMap } : {};
  for (const id of conflicts) {
    const winner = unique.get(id)!;
    delete results[id];
    if (winner.completedStatus === 'DUE_TONIGHT') continue;
    const owner = sources.find(s => Array.isArray(s.echo20sCatalog) && s.echo20sCatalog.includes(winner));
    const result = owner?.echo20sResultsMap;
    if (isRecord(result) && Object.hasOwn(result, id)) {
      Object.defineProperty(results, id, { value: result[id], enumerable: true, configurable: true });
    }
  }
  const kept = [...unique.values()];
  if (kept.length > ECHO_CATALOG_MAX) {
    const rank = (e: Echo20sFlashChallenge) => e.completedStatus === 'DUE_TONIGHT' ? 0
      : e.completedStatus === 'NEEDS_REANCHOR_J3' ? 1 : e.completedStatus === 'CONSOLIDATED' ? 3 : 2;
    kept.sort((a, b) => rank(a) - rank(b) || String(b.promotedOnIso ?? '').localeCompare(String(a.promotedOnIso ?? '')));
    for (const e of kept.splice(ECHO_CATALOG_MAX)) delete results[e.echoId];
  }
  state.echo20sCatalog = kept;
  if ('echo20sResultsMap' in state) state.echo20sResultsMap = results;
}
