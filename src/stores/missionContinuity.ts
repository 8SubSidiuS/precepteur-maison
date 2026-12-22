import { isRecord } from './persistedShape';
import { isIsoDay } from '@/engines/daily-life/day-clock';

export type PracticeTrace = { edition: string; rows: { step: number; line: string; weight: number }[] };
export type FlashRetry = { version: string; choicesShown?: true; phase: 'focus' | 'ask' | 'ready'; practice?: PracticeTrace };

const fingerprint = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9]{1,10}-[a-z0-9]{1,12}$/u.test(v);
function readPractice(value: unknown): PracticeTrace | undefined {
  if (!isRecord(value) || !fingerprint(value.edition) || !Array.isArray(value.rows)) return;
  const rows = value.rows.slice(0,5).flatMap(r => isRecord(r) && fingerprint(r.line) &&
    typeof r.step === 'number' && Number.isInteger(r.step) && r.step >= 1 && r.step <= 5 &&
    typeof r.weight === 'number' && [1,2,3].includes(r.weight)
    ? [{step:r.step,line:r.line,weight:r.weight}] : []);
  if (rows.length) return { edition:value.edition,rows };
}
export type AnswerReview = { lines: string[]; traces: string[]; checkedLine?: string; deferred?: 'retry' | 'family' };
export type CorrectionAttempts = Record<string, Record<number, { id:string; edition:string; state:'waiting'|'checked'|'retry'|'family' }>>;
export type AnswerReviews = Record<string, Record<number, AnswerReview>>;
export type HomeworkDecision = 'handed-in' | string; // ou date de remise choisie en famille (AAAA-MM-JJ)
/** Une séance manquée ne périme pas le devoir avant sa date de rendu. */
export function effectiveHomeworkDecision(choice: HomeworkDecision | undefined, due: string | undefined, today: string) {
  return isIsoDay(choice) && choice < today && isIsoDay(due) && due >= today ? undefined : choice;
}

export const adultTrace = 'Réponse gardée pour une vérification avec un adulte ; aucune validation de justesse.';

export function awaitingReview(reviews: AnswerReviews, id: string) {
  return Object.entries(reviews[id] ?? {}).filter(([, item]) => !item.checkedLine);
}

function at(o: unknown, key: string) { return isRecord(o) && Object.hasOwn(o, key) ? o[key] : undefined; }
function texts(values: unknown) {
  return Array.isArray(values) ? values.filter((x): x is string => typeof x === 'string' && !!x.trim()) : [];
}
const unique = (values: unknown[]) => [...new Set(texts(values))].sort();
function definition(step: Record<string, unknown>) {
  return JSON.stringify(Object.entries(step).filter(([k]) => k !== 'completedLineForNotebook' && k !== 'initialChildDraftTrace')
    .sort(([a],[b]) => a.localeCompare(b)));
}

// Les anciennes copies mêlent énoncé et réponses dans steps. Lors de deux saisies
// concurrentes, la fusion des listes produit deux exemplaires du même numéro.
// Seuls les exemplaires de la même consigne sont réunis. Conserver les deux textes
// pour le parent et ne jamais compter une deuxième réussite.
export function normalizeMissions(
  state: Record<string, unknown>,
  devices?: readonly Record<string, unknown>[],
): Record<string, unknown> {
  const retries: Record<string,FlashRetry> = Object.create(null);
  const attempts: CorrectionAttempts = Object.create(null);
  const reviews: AnswerReviews = Object.create(null);
  const decisions: Record<string, HomeworkDecision> = Object.create(null);
  if (isRecord(state.homeworkDecisions)) for (const [id, decision] of Object.entries(state.homeworkDecisions)) {
    if (decision === 'handed-in' || isIsoDay(decision)) decisions[id] = decision;
  }
  if (!Array.isArray(state.ferryHoldMissions)) return state;
  const ferryHoldMissions = state.ferryHoldMissions.map(m => {
    if (!isRecord(m) || typeof m.missionId !== 'string' || !Array.isArray(m.steps)) return m;
    const id = m.missionId;
    const retry = at(state.flashRetries,id);
    if (!at(state.flashValidationPassedMap,id) && isRecord(retry) && fingerprint(retry.version) &&
        (retry.phase === 'ready' || retry.phase === 'focus' || retry.phase === 'ask')) {
      const practice = readPractice(retry.practice);
      if (practice || retry.choicesShown===true || retry.phase !== 'ready')
        retries[id] = {version:retry.version, phase:retry.phase, ...(retry.choicesShown===true && {choicesShown:true}), ...(practice && {practice})};
    }
    const originalSteps = m.steps;
    const groups = new Map<number, Record<string, unknown>[]>();
    for (const step of originalSteps) {
      if (!isRecord(step) || typeof step.stepNumber !== 'number' || !Number.isSafeInteger(step.stepNumber)) return m;
      const group = groups.get(step.stepNumber) ?? [];
      group.push(step);
      groups.set(step.stepNumber, group);
    }
    const numbers = [...groups.keys()];
    // Des modifications de deux étapes différentes peuvent les inverser pendant la fusion.
    if (devices || numbers.length !== originalSteps.length) numbers.sort((a,b) => a-b);
    const steps = numbers.flatMap(n => {
      const group = groups.get(n)!;
      const key = String(n);
      const line = at(at(state.completedStepsMap, id), key);
      const trace = at(at(state.childDraftTracesMap, id), key);
      const current = at(at(state.answerReviews, id), key);
      const duplicate = group.length > 1 && new Set(group.map(definition)).size === 1;
      // Un appareil qui n’a pas encore répondu porte le modèle de la fiche.
      // Seules des lignes effectivement validées sont des variantes à proposer.
      const candidates = !duplicate ? [] : devices
        ? devices.map(device => at(at(device.completedStepsMap, id), key))
        : group.map(s => s.completedLineForNotebook);
      const conflict = unique(candidates).length > 1;
      const attempt = at(at(state.correctionAttempts,id),key);
      if (!conflict && typeof line === 'string' && line && isRecord(attempt) && fingerprint(attempt.edition) &&
          typeof attempt.id==='string' && /^[a-f0-9-]{36}$/u.test(attempt.id) &&
          (attempt.state==='waiting' || attempt.state==='checked' || attempt.state==='retry' || attempt.state==='family'))
        (attempts[id] ??= {})[n] = {id:attempt.id, edition:attempt.edition, state:attempt.state};
      const chosen = group.find(s => s.completedLineForNotebook === line) ?? group[0];
      if (typeof line === 'string' && line && (conflict || isRecord(current) ||
        (typeof trace === 'string' && trace.trimEnd().endsWith(adultTrace)))) {
        const previous = isRecord(current) ? current : {};
        const lines = unique([...texts(previous.lines), line, ...candidates]);
        const traces = unique([...texts(previous.traces), trace, ...(duplicate ? group.map(s => s.initialChildDraftTrace) : [])]);
        const checked = previous.checkedLine === line && !conflict;
        // Une relecture différée référence la ligne existante. Au moindre conflit
        // entre appareils, conserver les variantes et rendre la main au parent.
        const deferred = previous.deferred;
        (reviews[id] ??= {})[n] = (deferred==='retry' || deferred==='family') && !checked && !conflict &&
          lines.length===1 && !texts(previous.lines).length && !texts(previous.traces).length &&
          !(typeof trace==='string' && trace.trimEnd().endsWith(adultTrace))
          ? {lines:[], traces:[], deferred}
          : { lines, traces, ...(checked ? {checkedLine: line} : {}) };
      }
      return duplicate ? [chosen] : group;
    });
    return steps.length === originalSteps.length && steps.every((s,i) => s === originalSteps[i]) ? m : { ...m, steps };
  });
  return { ...state, ferryHoldMissions,
    ...(state.flashRetries !== undefined ? { flashRetries:retries } : {}),
    ...(state.correctionAttempts !== undefined ? {correctionAttempts:attempts} : {}),
    ...(state.answerReviews !== undefined || Object.keys(reviews).length ? {answerReviews:reviews} : {}),
    ...(state.homeworkDecisions !== undefined ? {homeworkDecisions:decisions} : {}) };
}
