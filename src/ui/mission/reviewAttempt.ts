import type { SlicedHomeworkMission as Mission } from '@/ai/schemas/monoconsigne.schema';
import { commitProgress, progressOwner } from '@/stores/commitProgress';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { answerText, type PracticeResult } from './practice';
import { edition } from './practiceSession';

// Seul le geste local ouvre la fenêtre d'envoi. La synchronisation, le cache
// et une ancienne copie ne peuvent jamais recréer ce geste.
const grants = new Map<string, number>();
export function beginAttempt(m: Mission, n: number, line: string, automatic: boolean, local=false) {
  const id = crypto.randomUUID();
  const key = m.missionId;
  const saved = commitProgress(progressOwner(), s => {
    const review = s.answerReviews[key]?.[n];
    if (s.completedStepsMap[key]?.[n] !== line || (review && !review.deferred)) return;
    return {
      correctionAttempts: {...s.correctionAttempts, [key]: {...s.correctionAttempts[key],
        [n]: {id,edition:edition(m),state:local?'family':'waiting'}}},
      answerReviews: {...s.answerReviews,[key]:{...s.answerReviews[key],[n]:{lines:[], traces:[], deferred:local?'family':'retry'}}},
    };
  });
  if (!saved) return;
  if (automatic && !local) {
    for (const [k,until] of grants) if (until < Date.now()) grants.delete(k);
    grants.set(id,Date.now()+10000);
  }
  return id;
}

export function takeAttempt(m: Mission, n: number, answer: string, explicit:boolean) {
  const s = usePrecepteurStore.getState();
  const line = s.completedStepsMap[m.missionId]?.[n];
  const step = m.steps.find(step=>step.stepNumber===n);
  if (!line || !step || answerText(step,line)!==answer) return;
  if (explicit) return beginAttempt(m,n,line,false);
  const a = s.correctionAttempts[m.missionId]?.[n];
  if (!a || a.edition!==edition(m) || a.state!=='waiting') return;
  const until = grants.get(a.id);
  grants.delete(a.id);
  if (until && until >= Date.now()) return a.id;
}

export function currentAttempt(m: Mission, n:number, answer:string, id:string) {
  const s = usePrecepteurStore.getState();
  const item = s.correctionAttempts[m.missionId]?.[n];
  const line = s.completedStepsMap[m.missionId]?.[n];
  const step = m.steps.find(step=>step.stepNumber===n);
  const held = s.ferryHoldMissions.find(row=>row.missionId===m.missionId);
  return !!(held && step && line && item?.id===id && item.state==='waiting' &&
    item.edition===edition(held) && item.edition===edition(m) && answerText(step,line)===answer &&
    s.answerReviews[m.missionId]?.[n]?.deferred==='retry');
}

/** Une contestation acceptée clôt aussi la relecture gardée pour un adulte. */
export function acceptRevision(m: Mission, n: number, answer: string) {
  const key = m.missionId;
  return commitProgress(progressOwner(), s => {
    const line = s.completedStepsMap[key]?.[n];
    const step = m.steps.find(step => step.stepNumber === n);
    const review = s.answerReviews[key]?.[n];
    if (!line || !step || answerText(step, line) !== answer || (review && !review.deferred)) return;
    const reviews = { ...s.answerReviews[key] };
    delete reviews[n];
    const attempt = s.correctionAttempts[key]?.[n];
    return {
      answerReviews: { ...s.answerReviews, [key]: reviews },
      ...(attempt && { correctionAttempts: { ...s.correctionAttempts, [key]: { ...s.correctionAttempts[key],
        [n]: { ...attempt, state: 'checked' as const } } } }),
    };
  });
}

export function settleAttempt(m:Mission,n:number,id:string,result:PracticeResult) {
  const key=m.missionId;
  const state = result.suggestion ? result.suggestion.status==='incertain' ? 'family' : 'checked' :
    result.issue==='local' ? 'family' : 'retry';
  return commitProgress(progressOwner(),s=>{
    if (!currentAttempt(m,n,result.answer,id)) return;
    const reviews={...s.answerReviews[key]};
    if (state==='checked') delete reviews[n];
    else reviews[n]={lines:[],traces:[],deferred:state};
    return {
      correctionAttempts:{...s.correctionAttempts,[key]:{...s.correctionAttempts[key],
        [n]:{...s.correctionAttempts[key][n],state}}},
      answerReviews:{...s.answerReviews,[key]:reviews}
    };
  });
}
