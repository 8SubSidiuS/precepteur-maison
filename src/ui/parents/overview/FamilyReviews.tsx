'use client';

import { commitProgress, progressOwner } from '@/stores/commitProgress';
import Link from 'next/link';
import type { SlicedHomeworkMission, MonoconsigneStep } from '@/ai/schemas/monoconsigne.schema';
import { isPaperLine } from '@/shared/paper';
import { compareReview, inconsistentKey } from '@/ui/mission/review';
import { StudyDocument } from '@/ui/lecons/StudyDocument';
import { LessonVisualExercise } from '@/ui/lecons/LessonVisualExercise';
import { useRef, useState } from 'react';
import { BookOpenCheck } from 'lucide-react';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { awaitingReview, type AnswerReview } from '@/stores/missionContinuity';
import { missionShortTitle } from '@/ui/missions';
import { Button } from '@/ui/kit';
import { useFamilyStore } from '@/stores/useFamilyStore';
import { canReview } from '@/shared/homeworkAnswer';
import { answerText } from '@/ui/mission/practice';
import { useCodexHelp, type HelpNotice } from '@/ui/codex/useCodexHelp';

const notices: Record<HelpNotice, string> = {
  personal: 'Cette réponse contient peut-être une information personnelle. Elle n’est pas envoyée à Codex.',
  long: 'Cette réponse est trop longue pour Codex.',
  denied: 'Codex n’est pas autorisé pour ce devoir. Vous pouvez l’autoriser dans la relecture du devoir.',
  busy: 'Codex est occupé. Réessayez dans un instant.',
  failed: 'Codex n’a pas répondu. Vous pouvez réessayer.',
};
const verdicts = { solide: 'La réponse semble juste', formulation: 'L’idée est juste, la phrase est à préciser',
  incomplet: 'La réponse est à compléter', erreur: 'La réponse est à corriger', incertain: 'Codex ne peut pas trancher' };

/** Un avis pour préparer la relecture à deux. Il ne valide jamais la ligne à la place du parent. */
function ParentAdvice({ mission, step, line }: { mission: SlicedHomeworkMission; step: MonoconsigneStep; line: string }) {
  const help = useCodexHelp({ missionId: mission.missionId, step: step.stepNumber });
  const answer = answerText(step, line);
  if (!help.available || !answer) return null;
  const { suggestion, notice } = help.state.answer === answer ? help.state : {};
  return <div aria-live="polite" className="space-y-2">
    {help.pending ? <p>Codex relit la réponse… <button type="button" className="tap underline" onClick={help.stop}>Arrêter</button></p>
      : suggestion ? <div className="space-y-2 rounded-btn bg-cap-soft p-3 [overflow-wrap:anywhere]">
        <p className="font-semibold">{verdicts[suggestion.status]}</p>
        <p>{suggestion.explanation}</p>
        {suggestion.hint && <p><strong>À demander à votre enfant :</strong> {suggestion.hint}</p>}
        {suggestion.example && <details><summary className="tap cursor-pointer py-2">Voir une réponse possible</summary><p>{suggestion.example}</p></details>}
        <p className="text-sm">Codex est une intelligence artificielle. Il peut se tromper : c’est vous qui décidez.</p>
      </div> : <>
        {notice && <p role="status">{notices[notice]}</p>}
        <Button type="button" variant="secondary" size="sm" onClick={() => void help.ask({ answer, intent: 'parent' })}>Demander l’avis de Codex</Button>
      </>}
  </div>;
}

function ReviewLine({ id, number, item, line, mission, step, onReviewed }: {
  id: string; number: number; item: AnswerReview; line: string; mission: SlicedHomeworkMission; step: MonoconsigneStep; onReviewed: () => void;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  const [value, setValue] = useState(line);
  const [failed, setFailed] = useState(false);
  const key = progressOwner();
  const [override, setOverride] = useState(false);
  const sheet = isPaperLine(number,line) && item.lines.length <= 1;
  const doubt=item.traces.find(text=>text.startsWith('Doute signalé · '));
  const match = sheet ? undefined : compareReview(mission,step,value);
  const blocked = match === false && !override;
  function change(text:string) { setValue(text); setOverride(false); }
  const owner = useFamilyStore(s => s.activeProfileId);
  return <form className="space-y-3 border-t border-kelp/20 py-3" onSubmit={event => {
    event.preventDefault();
    const text = value.trim();
    if (!text || blocked || useFamilyStore.getState().activeProfileId !== owner) return;
    const saved = commitProgress(key, s => {
      if (s.answerReviews[id]?.[number] !== item || s.completedStepsMap[id]?.[number] !== line) return;
      const updated = { traces:item.traces, checkedLine: text, lines: [...new Set([...item.lines, text])].sort() };
      return {
        answerReviews: { ...s.answerReviews, [id]: { ...s.answerReviews[id], [number]: updated } },
        completedStepsMap: { ...s.completedStepsMap, [id]: { ...s.completedStepsMap[id], [number]: text } },
        ferryHoldMissions: s.ferryHoldMissions.map(m => m.missionId !== id ? m : { ...m, steps: m.steps.map(step =>
          step.stepNumber === number ? { ...step, completedLineForNotebook: text } : step) }),
        ...(s.activeMissionId === id && { visualSpanCursorIndex: 0 }),
      };
    });
    setFailed(!saved);
    if (saved && usePrecepteurStore.getState().answerReviews[id]?.[number]?.checkedLine === text) onReviewed();
  }}>
    <div className="space-y-2 rounded-btn bg-bg p-3 break-words">
      {doubt && <p className="font-semibold">Votre enfant pense que la consigne ou la correction contient une erreur.</p>}
      {doubt?.startsWith('Doute signalé · consigne courte') && <p>Version courte affichée · {step.planBBivouac.instructionLine}</p>}
      {sheet && <p>Relisez ensemble la réponse sur la feuille. La photo n’est pas conservée.</p>}
      {inconsistentKey(mission,step) && <p>Le corrigé contredit le calcul demandé. Vérifiez le calcul ensemble avant de valider.</p>}
      {!sheet && item.deferred && <p>La vérification reste à faire. Relisez ensemble la consigne et la réponse.</p>}
      <p className="whitespace-pre-wrap">{mission.rawStatementText}</p>
      <p className="font-semibold">Étape {number} · {step.planAHighEnergy.instructionLine}</p>
      {step.support && <StudyDocument support={step.support} />}
      {step.visual && <details><summary className="tap cursor-pointer py-3">Voir la figure de la consigne</summary>
        <LessonVisualExercise visual={step.visual}/></details>}
      {step.selfCheck && <p className="text-sm">{step.selfCheck}</p>}
      {match !== undefined && (mission.answerMode === 'verified_key' || step.verifiedHere) &&
        <details><summary className="tap cursor-pointer py-3">Afficher le corrigé avec un adulte</summary>
          <p>{step.planAHighEnergy.expectedUserCompletion}</p></details>}
    </div>
    {item.lines.length > 1 && <div className="space-y-1">
      <p className="text-sm">Plusieurs réponses ont été enregistrées. Choisissez celle à garder, ou modifiez la ligne.</p>
      {item.lines.map(option => <button key={option} type="button" aria-pressed={option === value}
        className="tap mr-2 max-w-full rounded-btn border border-line bg-surface px-3 text-left [overflow-wrap:anywhere] aria-pressed:border-kelp"
        onClick={() => change(option)}>{option}</button>)}
    </div>}
    {!sheet && <label className="block font-medium">Ligne pour le cahier
      <textarea ref={field} className="mt-1 block w-full resize-y rounded-btn border border-line bg-surface p-3" rows={2}
        value={value} maxLength={Math.max(1200, line.length)} onChange={event => change(event.target.value)} />
    </label>}
    <p role="status" className="text-sm font-semibold">{!value.trim() ? 'Écrivez la ligne à garder.' : match === true
      ? 'La réponse correspond au corrigé.' : match === false
        ? 'Cette ligne diffère du corrigé. Réessayez ensemble ou vérifiez si une autre réponse convient.'
        : 'Cette réponse se vérifie en famille.'}</p>
    {!sheet && canReview(mission, step) && <ParentAdvice mission={mission} step={step} line={value} />}
    {match === false && <Button type="button" variant="secondary" size="sm" onClick={()=>{
      setOverride(false);
      field.current?.focus();
      field.current?.select();
    }}>Réessayer ensemble</Button>}
    {match === false && <label className="tap flex items-center gap-2 text-sm">
      <input type="checkbox" checked={override} onChange={e=>setOverride(e.target.checked)}/>
      Nous avons comparé : nous gardons cette réponse, même si elle est différente.
    </label>}
    {failed && <p role="alert">La correction n’est pas enregistrée. Ne fermez pas cette page, puis réessayez.</p>}
    <Button variant="primary" type="submit" size="sm" disabled={blocked || !value.trim()}>{sheet ? 'Nous avons vérifié la feuille' : 'Nous avons vérifié cette ligne'}</Button>
  </form>;
}

export function FamilyReviews() {
  const hold = usePrecepteurStore(s => s.ferryHoldMissions);
  const reviews = usePrecepteurStore(s => s.answerReviews);
  const completed = usePrecepteurStore(s => s.completedStepsMap);
  const owner = useFamilyStore(s => s.activeProfileId);
  const pending = hold.flatMap(m => awaitingReview(reviews, m.missionId).flatMap(([key, item]) => {
    const number = Number(key);
    const step = m.steps.find(s => s.stepNumber === number);
    const line = completed[m.missionId]?.[number];
    return step && line ? [{ m, number, item, step, line }] : [];
  }));
  const [last, setLast] = useState<{owner:typeof owner; id:string}>();
  const reviewed = last && last.owner === owner && hold.find(m=>m.missionId===last.id && !awaitingReview(reviews,last.id).length);
  const next = reviewed && <p className="rounded-btn bg-kelp-soft p-3" role="status">
    Réponses relues · {missionShortTitle(reviewed)}.{' '}
    <Link href={'/missions/'+encodeURIComponent(reviewed.missionId)} className="font-semibold underline">Revoir cette réponse dans le devoir</Link>
  </p>;
  const key = progressOwner();
  const [failed, setFailed] = useState(false);
  const history = hold.flatMap(m => m.steps.flatMap(step => {
    const id = m.missionId;
    const number = step.stepNumber;
    const item = reviews[id]?.[number];
    if (!item?.checkedLine || completed[id]?.[number] !== item.checkedLine) return [];
    function reopen() {
      const ok = commitProgress(key, s => {
        if (s.answerReviews[id]?.[number] !== item || s.completedStepsMap[id]?.[number] !== item.checkedLine) return;
        return {answerReviews: {...s.answerReviews, [id]: {...s.answerReviews[id],
          [number]: {lines:item.lines, traces:item.traces}}}};
      });
      setFailed(!ok);
      if (ok) { setLast(undefined); setOpened([id,number]); }
    }
    return [<li key={JSON.stringify([id,number])} className="space-y-2 border-t border-line py-3">
      <p className="font-semibold">{missionShortTitle(m)} · Étape {number}</p>
      <p className="whitespace-pre-wrap break-words">{item.checkedLine}</p>
      <Button size="sm" variant="secondary" onClick={reopen}>Rouvrir cette ligne</Button>
    </li>];
  }));
  const [opened,setOpened] = useState<[string, number]>();
  const earlier = history.length > 0 && <details className="rounded-btn bg-surface px-3" key={owner}>
    <summary className="tap cursor-pointer py-3 font-semibold">Lignes déjà vérifiées ({history.length})</summary>
    <p className="text-sm">Rouvrez une ligne pour la corriger ensemble. Les autres étapes sont conservées. Les PDF déjà créés restent inchangés.</p>
    <ul>{history}</ul>
    {failed && <p role="alert">Impossible de rouvrir cette ligne. Réessayez.</p>}
  </details>;
  if (!pending.length) return <>{next}{earlier}</>;
  return <section id="relecture" aria-label="À relire ensemble" className="space-y-2 rounded-card border border-kelp/30 bg-kelp-soft p-4">
    {next}
    <h3 className="flex items-center gap-2 font-semibold"><BookOpenCheck aria-hidden className="shrink-0"/>
      {pending.length === 1 ? '1 réponse à relire ensemble' : pending.length + ' réponses à relire ensemble'}</h3>
    <p className="text-sm">Ouvrez une réponse et relisez la consigne ensemble. Votre enfant peut continuer ou faire une pause.</p>
    {pending.map(({ m, number, item, line, step }) => <details open={opened?.[0]===m.missionId && opened[1]===number || undefined} key={JSON.stringify([owner,m.missionId,number,line,item.lines])}
      className="rounded-btn bg-surface px-3">
      <summary className="tap cursor-pointer py-3 font-semibold break-words">{missionShortTitle(m)} · {m.exerciseReference} · Étape {number}</summary>
      <ReviewLine onReviewed={()=>setLast({owner,id:m.missionId})} id={m.missionId} number={number} item={item} line={line} mission={m} step={step}/>
    </details>)}
    {earlier}
  </section>;
}
