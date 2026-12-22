import type { SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { acceptRevision, currentAttempt, settleAttempt, takeAttempt } from './reviewAttempt';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { purgeExpiredReviews, rememberResults, restoreResults } from './practiceSession';
import { useEffect, useRef, useState } from 'react';
import { correctionReply, type CorrectionInput, type Suggestion } from '@/shared/correction';
import { selectActiveProfile, useFamilyStore } from '@/stores/useFamilyStore';
import { codexPatience } from '@/ui/codex/useCodexHelp';
import { requestCorrection as request } from '@/ui/requestCorrection';
import type { PracticeResults, ReviewIssue } from './practice';

type Answers = CorrectionInput['answers'];

function failed(batch: Answers, issue: ReviewIssue): PracticeResults {
  return Object.fromEntries(batch.map(({ step, answer }) => [step, { answer, issue }]));
}

/** Une séance sur un profil et un devoir. Le bilan reprend aussi les arrêts
 * et les échecs. Seule une modification ou une nouvelle tentative relance la correction. */
export function usePracticeFeedback(child: string | null, mission: SlicedHomeworkMission, answers: Answers, visible = true,
  initial: PracticeResults = {}) {
  const missionId = mission.missionId;
  const [results, setResults] = useState(() => ({ ...initial, ...restoreResults(mission) }));
  const explicit = useRef(new Set<number>());
  const [running, setRunning] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const pending = JSON.stringify(answers.filter(({ step, answer }) => results[step]?.answer !== answer));
  const owner = useFamilyStore(s => s.activeProfileId);

  useEffect(() => { purgeExpiredReviews(mission); }, [mission, owner]);

  useEffect(() => {
    if (!child || pending === '[]') return;
    let batch = JSON.parse(pending) as Answers;
    const ids = new Map<number,string>();
    const waiting:PracticeResults = {};
    const record = (entries: PracticeResults) => {
      for (const [step,item] of Object.entries(entries)) {
        const id=ids.get(Number(step));
        if (id && !settleAttempt(mission,Number(step),id,item)) {
          delete entries[Number(step)];
          waiting[Number(step)]={answer:item.answer,issue:'interrupted'};
        }
      }
      rememberResults(mission, entries);
      setResults(previous => ({ ...previous, ...waiting, ...entries }));
      setRunning(false);
    };
    if (!visible) {
      record(failed(batch, 'stopped'));
      return;
    }
    const job = new AbortController();
    controller.current = job;
    const active = () => {
      const now = selectActiveProfile(useFamilyStore.getState());
      return !job.signal.aborted && now?.id === owner && now.syncChildKey === child && !now.demo;
    };
    let timeout: ReturnType<typeof setTimeout>;
    const run = async () => {
      if (!active()) return;
      // Un autre écran a pu démarrer ou finir la même relecture entre-temps.
      if (!explicit.current.size) {
        const saved = restoreResults(mission);
        const known = batch.filter(item => saved[item.step]?.answer === item.answer);
        if (known.length) {
          setResults(previous => ({ ...previous, ...Object.fromEntries(known.map(item => [item.step, saved[item.step]])) }));
          return;
        }
      }
      const manual=explicit.current.size>0;
      for (const {step,answer} of batch) {
        const id=takeAttempt(mission,step,answer,explicit.current.delete(step));
        if (id) ids.set(step,id);
        else {
          const attempt=usePrecepteurStore.getState().correctionAttempts[missionId]?.[step];
          waiting[step]={answer,issue:attempt?.state==='checked'?'elsewhere':'interrupted'};
        }
      }
      batch = batch.filter(item=>ids.has(item.step));
      if (!batch.length) {
        setResults(previous=>({...previous,...waiting}));
        return;
      }
      // Poser le marqueur avant tout appel. En cas de coupure, le résultat est inconnu.
      if (!rememberResults(mission, failed(batch, 'interrupted')) && !manual) {
        record(failed(batch, 'interrupted'));
        return;
      }

      setRunning(true);
      timeout = setTimeout(() => {
        if (active()) record(failed(batch, 'error'));
        job.abort();
      }, codexPatience);
      try {
        // Vérifier l'autorisation sans joindre le texte de l'enfant.
        const meta = { child, missionId };
        const permission = await request(meta, job.signal);
        if (!active()) return;
        if (!Array.isArray(permission.steps)) throw new Error('Autorisation illisible');
        const allowed = batch.filter(item => permission.steps.includes(item.step) && ids.has(item.step) &&
          currentAttempt(mission,item.step,item.answer,ids.get(item.step)!));
        const received = failed(batch, 'local');
        if (allowed.length) {
          const reply = correctionReply.parse(await request({ ...meta, answers: allowed }, job.signal, false, allowed.map(item=>ids.get(item.step)).join(',')));
          if (!active()) return;
          for (const { step, answer } of allowed) {
            const suggestion = reply.results.find(r => r.step === step)?.suggestion;
            received[step] = suggestion && answer.includes(suggestion.excerpt)
              ? { answer, suggestion } : { answer, issue: 'partial' };
          }
        }
        record(received);
      } catch (e) {
        if (active()) record(failed(batch, e === 429 ? 'busy' : 'error'));
      } finally { clearTimeout(timeout); }
    };
    const timer = setTimeout(() => void run(), 180);
    return () => { clearTimeout(timer); clearTimeout(timeout); job.abort(); controller.current = null; };
  }, [child, owner, missionId, pending, visible]);

  const issues = answers.map(({ step }) => results[step]?.issue);
  const issue = (['busy', 'error', 'elsewhere', 'interrupted', 'stopped', 'partial', 'local'] as const).find(i => issues.includes(i));
  const status = !child || !answers.length ? 'idle' : pending === '[]' ? issue ?? 'ready' : running ? 'loading' : 'idle';
  function resume(step: number) {
    explicit.current.add(step);
    setResults(previous => {
      const next = { ...previous };
      delete next[step];
      return next;
    });
  }
  function retry() {
    if (!issue || issue === 'local') return;
    // Un bouton de reprise ne renvoie jamais les réponses déjà relues ailleurs.
    const steps = answers.filter(({step,answer}) => results[step]?.answer === answer && results[step].issue === issue);
    for (const {step} of steps) explicit.current.add(step);
    setResults(previous => {
      const next = { ...previous };
      for (const {step} of steps) delete next[step];
      return next;
    });
  }
  function stop() {
    controller.current?.abort();
    setRunning(false);
    const stopped = failed(JSON.parse(pending), 'stopped');
    rememberResults(mission, stopped);
    setResults(previous => ({ ...previous, ...stopped }));
  }
  function revise(step: number, answer: string, suggestion: Suggestion) {
    if (!acceptRevision(mission, step, answer)) return;
    const entry = { [step]: { answer, suggestion: { ...suggestion, excerpt: answer.includes(suggestion.excerpt) ? suggestion.excerpt : '' } } };
    rememberResults(mission, entry);
    setResults(previous => ({ ...previous, ...entry }));
  }
  return { results, status, retry, resume, stop, revise };
}
