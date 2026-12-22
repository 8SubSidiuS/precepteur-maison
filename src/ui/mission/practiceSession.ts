import type { SlicedHomeworkMission as Mission } from '@/ai/schemas/monoconsigne.schema';
import { childStorageKey } from '@/stores/storageKeys';
import { contentFingerprint } from '@/stores/backupFormat';
import { canReview, isFreeAnswer } from '@/shared/homeworkAnswer';
import { isPaperLine } from '@/shared/paper';
import { suggestionSchema } from '@/shared/correction';
import { selectActiveProfile, useFamilyStore } from '@/stores/useFamilyStore';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { answerText, type PracticeResults } from './practice';
import { notedAnswer } from './selfcheck';
import type { ValidatedStep } from './types';

// Identifiant de contenu pour retrouver une tentative sur cet appareil après fermeture.
// Ne sert jamais à autoriser une opération. Pas de deuxième copie de la réponse.
function fingerprint(text: string) {
  return contentFingerprint([text]);
}

export function edition(m: Mission) {
  return fingerprint(JSON.stringify([m.missionId, m.createdAtUtc, m.subjectBridgeColor, m.title,
    m.rawStatementText, m.answerMode, m.homeworkMode, m.provenance, m.sourceOrigin, m.releaseOnIso, m.steps.map(s => [s.stepNumber,
      s.planAHighEnergy, s.planBBivouac, s.support, s.visual, s.requiredSupports, s.parentAnswerRule,
      s.stepKind, s.reviewCriteria, s.selfCheck, s.extractedDataTokens])]));
}

type Entry = { attempt?:string; match: string; suggestion?: unknown; issue?: unknown; at: number };
type Session = { focus?: { step: number; match: string; short: boolean }; rows: Record<number, Entry> };
// Hors synchronisation et export. La suppression du profil efface aussi ces avis.
// Le marqueur subsiste après expiration pour empêcher un nouvel envoi silencieux.
const lifetime = 7 * 86400000;
function key(m: Mission) {
  const profile = selectActiveProfile(useFamilyStore.getState());
  if (profile && !profile.demo && m.aidsSource === 'agent')
    return childStorageKey('precepteur-relecture-' + fingerprint(JSON.stringify([profile.syncChildKey, m.missionId])), profile.id);
}
function read(m: Mission, purge = false): Session {
  try {
    const name = key(m);
    const value = name && JSON.parse(localStorage.getItem(name) ?? 'null');
    if (value?.version === edition(m) && value.rows && typeof value.rows === 'object' && !Array.isArray(value.rows)) {
      let expired = false;
      for (const entry of Object.values(value.rows) as Entry[]) {
        if (entry && (!Number.isFinite(entry.at) || Date.now() - entry.at >= lifetime || entry.at > Date.now())) {
          expired ||= !!entry.suggestion || entry.issue !== 'interrupted';
          delete entry.suggestion;
          entry.issue = 'interrupted';
        }
      }
      if (purge && expired) save(m, value);
      return value;
    }
  } catch { /* Stockage privé ou illisible. */ }
  return { rows: {} };
}
function save(m: Mission, value: Session) {
  try {
    const name = key(m);
    if (!name) return false;
    localStorage.setItem(name, JSON.stringify({ ...value, version: edition(m) }));
    return true;
  } catch { return false; }
}

// Au retour sur le devoir, retirer les anciens avis et conserver la trace de l’envoi.
export function purgeExpiredReviews(m: Mission) {
  read(m, true);
}

export function rememberFocus(m: Mission, result?: ValidatedStep) {
  const session = read(m);
  if (!result) delete session.focus;
  else {
    const { step, noted, line } = result;
    if (!noted || result.parentCorrection || !isFreeAnswer(m, step) || isPaperLine(step.stepNumber, line)) return;
    session.focus = { step: step.stepNumber, match: fingerprint(line),
      short: noted.instruction === step.planBBivouac.instructionLine };
    const entry = session.rows[step.stepNumber];
    if (entry?.match !== fingerprint(answerText(step, line))) delete session.rows[step.stepNumber];
  }
  save(m, session);
}

export function restoreFocus(m: Mission): ValidatedStep | null {
  const focus = read(m).focus;
  const store = usePrecepteurStore.getState();
  const step = m.steps.find(s => s.stepNumber === focus?.step);
  if (!focus || typeof focus.short !== 'boolean' || !step || store.flashValidationPassedMap[m.missionId] || !isFreeAnswer(m, step) ||
      (store.answerReviews[m.missionId]?.[focus.step] && !store.answerReviews[m.missionId][focus.step].deferred)) return null;
  const line = store.completedStepsMap[m.missionId]?.[focus.step];
  if (!line || isPaperLine(focus.step, line) || focus.match !== fingerprint(line)) return null;
  const prompt = (focus.short ? step.planBBivouac : step.planAHighEnergy).instructionLine;
  return { step, line, draft: '', bluff: null, hadErrors: false,
    noted: notedAnswer(step, prompt, answerText(step, line), m.sourceOrigin === 'PARENT_CLAUDE_REVIEWED') };
}

export function rememberResults(m: Mission, results: PracticeResults) {
  const session = read(m);
  for (const [step, item] of Object.entries(results)) {
    session.rows[Number(step)] = { attempt:usePrecepteurStore.getState().correctionAttempts[m.missionId]?.[Number(step)]?.id, at: Date.now(), match: fingerprint(item.answer),
      suggestion: item.suggestion, issue: item.issue };
  }
  return save(m, session);
}

export function restoreResults(m: Mission) {
  const results: PracticeResults = {};
  const session = read(m);
  const state = usePrecepteurStore.getState();
  for (const step of m.steps) {
    const n = step.stepNumber;
    const line = state.completedStepsMap[m.missionId]?.[n];
    const entry = session.rows[n];
    if (!line || !entry || !canReview(m, step) || isPaperLine(n, line) || (state.answerReviews[m.missionId]?.[n] && !state.answerReviews[m.missionId][n].deferred)) continue;
    const answer = answerText(step, line);
    if (entry.attempt !== state.correctionAttempts[m.missionId]?.[n]?.id || entry.match !== fingerprint(answer)) continue;
    const parsed = suggestionSchema.safeParse(entry.suggestion);
    const fresh = typeof entry.at === 'number' && Date.now() >= entry.at && Date.now() - entry.at < lifetime;
    const issue = entry.issue;
    results[n] = fresh && parsed.success && answer.includes(parsed.data.excerpt)
      ? { answer, suggestion: parsed.data } : { answer, issue: fresh &&
        (issue === 'busy' || issue === 'partial' || issue === 'local' || issue === 'stopped')
        ? issue : 'interrupted' };
  }
  return results;
}

// L’empreinte écarte les versions précédentes et les saisies concurrentes.
// Aucun texte, verdict détaillé ou identifiant d’enfant dans le point de reprise.
function practiceEdition(m:Mission) {
  return fingerprint(JSON.stringify([edition(m),m.flashValidation15s,m.steps.map(s=>[s.notion,s.revisits])]));
}

export function restoredNeeds(m: Mission) {
  const state = usePrecepteurStore.getState();
  const id = m.missionId;
  const saved = state.flashRetries[id]?.practice;
  if (!saved || saved.edition !== practiceEdition(m) || state.flashValidationPassedMap[id] ||
      state.isSessionQuarantinedOutlier || state.isAutonomyFrozenByParent) return [];
  return saved.rows.filter(row => {
    const line = state.completedStepsMap[id]?.[row.step];
    return !!line && !state.answerReviews[id]?.[row.step] && fingerprint(line) === row.line;
  });
}

export function rememberNeeds(m: Mission, needs: readonly {step:number; weight:number}[]) {
  const id = m.missionId;
  if (m.aidsSource !== 'agent' || m.homeworkMode !== 'exercise' || !needs.length) return;
  usePrecepteurStore.setState(s => {
    if (s.flashValidationPassedMap[id] || s.isSessionQuarantinedOutlier || s.isAutonomyFrozenByParent) return s;
    const rows = needs.flatMap(({step,weight}) => {
      const line = s.completedStepsMap[id]?.[step];
      return line && !s.answerReviews[id]?.[step] ? [{step,line:fingerprint(line),weight}] : [];
    });
    if (!rows.length) return s;
    const practice = {edition:practiceEdition(m),rows};
    const old = s.flashRetries[id];
    if (JSON.stringify(old?.practice) === JSON.stringify(practice)) return s;
    const retry = old?.practice?.edition === practice.edition ? old : {version:practice.edition,phase:'ready' as const};
    return {flashRetries:{...s.flashRetries,[id]:{...retry,practice}}};
  });
}
