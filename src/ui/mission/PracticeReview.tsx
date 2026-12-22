'use client';

import { ExerciseSource } from './ExerciseSource';
import { PaperExercise } from '@/ui/PaperExercise';
import { stepContext } from '@/shared/practice-context';
import { isPaperLine, paperTask, type PaperFeedback } from '@/shared/paper';
import { VisualReview } from './VisualReview';
import { useToolDraftStore } from '@/ui/outils/useToolDraft';
import { completedMedium, visualExercise } from './visualResults';
import { QuotedAnswer } from '@/ui/kit/QuotedAnswer';
import Link from 'next/link';
import { scheduleFollowUps, resolveExerciseSteps } from '@/ui/mission-end/lesson-echoes';
import { useEffect, useId, useState, useRef, useLayoutEffect } from 'react';
import { ArrowRight, Check, ChevronDown, Clock3, Lightbulb, PencilLine } from 'lucide-react';
import type { SlicedHomeworkMission } from '@/ai/schemas/monoconsigne.schema';
import { useProfileStore } from '@/stores/useProfileStore';
import { cleanInstruction } from './text';
import { isHomeworkAnswer } from '@/shared/homeworkAnswer';
import { selectActiveProfile, useFamilyStore } from '@/stores/useFamilyStore';
import { isSyncChildKey } from '@/stores/syncRecipients';
import { commitProgress, progressOwner } from '@/stores/commitProgress';
import { type AnswerReview } from '@/stores/missionContinuity';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { useFocusOnMount } from '@/ui/bienvenue/keys';
import { useAgeUi } from '@/ui/age';
import { revealReview } from './revealReview';
import { Button } from '@/ui/kit';
import { MemoryPanel } from '@/ui/memory/MemoryPanel';
import { missionItem } from '@/ui/memory/items';
import { CollegeOutput } from '@/ui/mission-end/CollegeOutput';
import { SubmissionPanel } from '@/ui/mission-end/college/SubmissionPanel';
import { AnswerEditor } from './AnswerEditor';
import { ReviewDialogue } from '@/ui/codex/CodexAdvice';
import { privateText } from '@/shared/privateText';
import { labels, practiceRow, type Feedback, type PracticeResults } from './practice';
import { editableAnswer } from './saveAnswer';
import { usePracticeFeedback } from './usePracticeFeedback';

type Props = { initial?: PracticeResults; active?: boolean; mission: SlicedHomeworkMission; workedMinutes: number | null; onDone: (improved?: boolean) => void };

function needsWork(feedback: Feedback) {
  return ['erreur', 'incomplet', 'formulation'].includes(feedback.status);
}

export function PracticeReview(props: Props) {
  const profile = useFamilyStore(selectActiveProfile);
  const child = profile && !profile.demo && isSyncChildKey(profile.syncChildKey) ? profile.syncChildKey : null;
  return <Review key={JSON.stringify([profile?.id, child, props.mission.missionId])} child={child} {...props} />;
}

function Review({ mission, child, initial, workedMinutes, onDone, active = true }: Props & { child: string | null }) {
  const id = mission.missionId;
  const lines = usePrecepteurStore(s => s.completedStepsMap[id]);
  const reviews = usePrecepteurStore(s => s.answerReviews[id]);
  const attempts = usePrecepteurStore(s => s.correctionAttempts[id]);
  const [owner] = useState(progressOwner);
  const [resuming,setResuming] = useState<{n:number; line:string}>();
  const [saveFailed, setSaveFailed] = useState(false);
  const [copy, setCopy] = useState(false);
  const [editing, setEditing] = useState<Feedback>();
  const [previous, setPrevious] = useState<Record<number, string>>({});
  const [selected, select] = useState<number>();
  const { maxChoices } = useAgeUi();
  const choicesId = useId();
  const [expanded, setExpanded] = useState(false);
  const [seen, setSeen] = useState<number[]>([]);
  const titleRef = useFocusOnMount<HTMLHeadingElement>(active && !copy);
  const learner = useProfileStore(s => s.childName);
  const adult = useProfileStore(s => s.parentNickname);
  const names = [learner, adult].flatMap(name => name.split(/[\s-]/u));
  const questionRef = useRef<HTMLHeadingElement>(null);
  const refocus = useRef(false);
  useLayoutEffect(() => {
    if (!refocus.current || editing || !questionRef.current) return;
    refocus.current = false;
    questionRef.current.focus({ preventScroll: true });
    titleRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
  }, [selected, editing, expanded, titleRef]);
  // Ne pas déplacer une carte ouverte quand le nouveau conseil arrive.
  const [paperHistory] = useState(() => new Set(Object.keys(useToolDraftStore.getState().drafts)));
  const sheets = mission.steps.filter(s => paperTask(mission,s) &&
    (s.stepKind === 'check' || isPaperLine(s.stepNumber, lines?.[s.stepNumber])));
  const optional = sheets.filter(s => completedMedium(s, lines?.[s.stepNumber]) === 'screen' &&
    !paperHistory.has('devoir/' + id + '/' + s.stepNumber + '/papier'));
  const answered = sheets.filter(s => !optional.includes(s));
  // Une nouvelle photo dans le bilan ne rejoue jamais le défi déjà terminé.
  function reviewSheet(n: number, status: PaperFeedback['status']) {
    if (!active || status === 'reprendre' || !isPaperLine(n, lines?.[n])) return;
    const saved = commitProgress(owner, s=>{
      if (!isPaperLine(n,s.completedStepsMap[id]?.[n]) || s.isSessionQuarantinedOutlier || s.isAutonomyFrozenByParent) return;
      const next = {...s.answerReviews[id]};
      if (next[n] && next[n].deferred !== 'family') return;
      if (status === 'incertain') next[n] = {lines:[], traces:[], deferred:'family'};
      else delete next[n];
      return { answerReviews:{...s.answerReviews,[id]:next} };
    });
    if (!saved) { setSaveFailed(true); return; }
    if (status === 'solide') resolveExerciseSteps(mission,[n]);
    const state = usePrecepteurStore.getState();
    if (state.flashValidationPassedMap[id] && (status === 'erreur' || status === 'incomplet') &&
        !state.practiceLog.some(e=>e.kind === 'exercise' && e.source === 'copie-'+id+'-'+n && !e.recovered))
      scheduleFollowUps(mission,mission,[{step:n,weight:status==='erreur' ? 3 : 2}]);
  }
  const sheet = (step: typeof sheets[number]) => (
    <div key={step.stepNumber} className="space-y-2 rounded-btn border border-line bg-raised p-3">
      <h4 className="font-semibold">{step.stepNumber}. {cleanInstruction(step.planAHighEnergy.instructionLine)}</h4>
      <PaperExercise review target={{missionId: id, step: step.stepNumber}}
        includeGivens={stepContext(mission,step).mode === 'missing'}
        onReviewed={status=>reviewSheet(step.stepNumber,status)} />
    </div>
  );
  const rows = mission.steps.filter(isHomeworkAnswer).flatMap(step => {
    const n = step.stepNumber;
    const line = lines?.[n];
    if (!line || isPaperLine(n, line)) return [];
    const resume = active && resuming?.n===n && resuming.line===line && !!reviews?.[n]?.deferred;
    return [practiceRow(mission, step, line, names, (resume || (reviews?.[n]?.deferred && attempts?.[n]?.state==='waiting')) ? undefined : reviews?.[n])];
  });
  const ai = usePracticeFeedback(child, mission, rows.filter(r => r.eligible).map(r => ({ step: r.n, answer: r.answer,
    ...(previous[r.n] && !privateText(previous[r.n], names) && { previous: previous[r.n].slice(0, 1800) }) })), active, initial);
  useEffect(()=>{
    if (resuming && (!active || ai.results[resuming.n])) setResuming(undefined);
  },[active,ai.results,resuming]);
  // L'arrivée tardive d'un avis ne change jamais le défi déjà joué.
  useEffect(()=>{
    if (!active) return;
    const store=usePrecepteurStore.getState();
    if (!store.flashValidationPassedMap[id]) return;
    const late=rows.flatMap(row=>{
      const result=ai.results[row.n];
      const suggestion=result?.suggestion;
      if (!row.eligible || result?.answer!==row.answer || !suggestion ||
          store.practiceLog.some(e=>e.kind==='exercise' && e.source==='copie-'+id+'-'+row.n)) return [];
      return suggestion.status==='erreur' || suggestion.status==='incomplet'
        ? [{step:row.n,weight:suggestion.status==='erreur'?3:2}] : [];
    });
    if (late.length) scheduleFollowUps(mission,mission,late);
  },[active,ai.results,mission,id,rows]);
  const items = rows.map(row => {
    const result = ai.results[row.n];
    const feedback: Feedback = (row.eligible || (reviews?.[row.n]?.deferred && result?.suggestion?.status==='incertain')) && result?.answer === row.answer && result.suggestion
      ? { ...result.suggestion, source: 'Codex' } : row.local;
    // Pendant le court délai avant la demande, ne pas annoncer un premier
    // verdict qui serait aussitôt remplacé par « Relecture en cours ».
    const pending = !!child && row.eligible && result?.answer !== row.answer &&
      (ai.status === 'idle' || ai.status === 'loading' || ai.status === 'ready' || ai.status === 'partial');
    return { ...row, feedback, pending };
  });
  const corrected = items.filter(item => !item.pending && !reviews?.[item.n] && item.feedback.status === 'solide');
  const improved = corrected.some(item=>!!previous[item.n]);
  const resolved = corrected.map(item=>item.n).join(',');
  useEffect(()=>{
    if (active && resolved) resolveExerciseSteps(mission,resolved.split(',').map(Number));
  },[active,mission,resolved]);
  // Le choix initial ne dépend pas du retour asynchrone. Ensuite, seul l’enfant change de question.
  const current = items.find(row => row.n === selected) ??
    items.find(row => needsWork(row.local)) ?? items.find(row => row.local.status !== 'solide') ?? items[0];
  const focus = current && editing ? { ...current, feedback: editing } : current;
  const index = items.indexOf(current);
  // Un conseil déjà quitté reste dans la liste avec son vrai statut.
  // Le proposer en boucle après la dernière réponse empêcherait d'en voir la fin.
  const priority = current?.feedback.status === 'solide'
    ? [...items.slice(index + 1), ...items.slice(0, index)].find(row =>
      !row.pending && needsWork(row.feedback) && !seen.includes(row.n))
    : undefined;
  const next = priority ?? items[index + 1];
  // Réserver une place au geste principal (réessayer ou avancer).
  const compact = items.length >= maxChoices;
  function goTo(n: number) {
    if (n === selected && !expanded) {
      questionRef.current?.focus();
      return;
    }
    if (n !== current.n && !current.pending && needsWork(current.feedback) && !seen.includes(current.n)) {
      setSeen([...seen, current.n]);
    }
    refocus.current = true;
    setExpanded(false);
    select(n);
  }
  function edit() {
    setExpanded(false);
    select(focus.n);
    setEditing(focus.feedback);
  }
  const canEdit = focus && !reviews?.[focus.n] && editableAnswer(mission, focus.step);
  const retryFirst = canEdit && !focus.pending && needsWork(focus.feedback);
  const checks = focus?.step.reviewCriteria?.filter(text => focus.feedback.status === 'solide' || text !== focus.feedback.hint) ?? [];
  // L’action « Terminer sans attendre » correspond à une demande déjà lancée.
  const waiting = ai.status === 'loading' && items.some(row => row.pending);
  const reading = focus?.pending && !editing;
  // Le bilan reste accessible si la correction est indisponible. Ne mémoriser
  // que les numéros à relire, sans dupliquer les réponses ni relancer d'envoi.
  const unreviewed = items.filter(row=>mission.aidsSource==='agent' && mission.homeworkMode!=='organize_only' &&
    !mission.observatory && !row.step.parentAnswerRule && row.feedback.source==='guide' &&
    row.feedback.status==='relire' && ai.results[row.n]?.issue!=='elsewhere' && row.answer && !reviews?.[row.n]);
  function finish() {
    setCopy(false);
    if (unreviewed.length && !commitProgress(owner, s=>{
      const next:Record<number,AnswerReview> = {...s.answerReviews[id]};
      for (const row of unreviewed) {
        if (s.completedStepsMap[id]?.[row.n]!==row.line) return;
        if (next[row.n]) continue;
        const retry = child && row.eligible && ai.results[row.n]?.issue!=='local';
        next[row.n]={lines:[],traces:[],deferred:retry ? 'retry' : 'family'};
      }
      return { answerReviews:{...s.answerReviews,[id]:next} };
    })) {
      setSaveFailed(true);
      return;
    }
    onDone(improved);
  }
  const canResume = child && focus && !focus.eligible && !resuming && reviews?.[focus.n]?.deferred==='retry' &&
    practiceRow(mission,focus.step,focus.line,names).eligible;
  function resume() {
    if (!canResume || !focus) return;
    const s = usePrecepteurStore.getState();
    const item = s.answerReviews[id]?.[focus.n];
    if (!owner || owner!==progressOwner() || !item || item!==reviews?.[focus.n] || item.checkedLine ||
        s.completedStepsMap[id]?.[focus.n]!==focus.line) return;
    setResuming({n:focus.n,line:focus.line});
    ai.resume(focus.n);
  }
  const localOnly = ai.status==='local' || (!rows.some(r=>r.eligible) &&
    rows.some(r=>reviews?.[r.n]?.deferred==='family' && ai.results[r.n]?.issue==='local'));
  if (!active) return null;
  if (copy) return <CollegeOutput mission={mission} workedMinutes={workedMinutes} onDone={finish} onBack={() => setCopy(false)} />;

  // Un nouvel essai garde l'indice à côté du champ. La correction complète
  // reste consultable, mais le modèle déjà ouvert ne reste pas sous les yeux.
  const memory = focus && !reading && !reviews?.[focus.n] ? missionItem(mission, focus.step) : undefined;
  const advice = focus && (reading ? (
    <p role="status" className="flex items-center gap-2 rounded-btn bg-cap-soft p-3 font-semibold">
      <Clock3 className="size-5" aria-hidden />Relecture en cours…
    </p>
  ) : (
    <div aria-live="polite" className={'space-y-2 rounded-btn p-3 ' + (focus.feedback.status === 'solide' ? 'bg-kelp-soft' : 'bg-cap-soft')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong className="inline-flex items-center gap-2">{focus.feedback.status === 'solide' ? <Check className="size-5" aria-hidden /> : <Lightbulb className="size-5" aria-hidden />}
          {labels[focus.feedback.status]}</strong>
        {focus.feedback.source === 'Codex' && <span className="text-sm">Codex est une intelligence artificielle. Il peut se tromper.</span>}
      </div>
      {focus.feedback.status !== 'relire' && <p>{focus.feedback.explanation}</p>}
      {!editing && focus.feedback.status !== 'solide' && focus.feedback.hint && <p className="font-medium">{focus.feedback.hint}</p>}
      {!editing && child && focus.feedback.source === 'Codex' && ai.results[focus.n]?.suggestion &&
        <ReviewDialogue key={focus.n + focus.answer} target={{ missionId: id, step: focus.n }} answer={focus.answer}
          suggestion={ai.results[focus.n].suggestion!} onRevised={next => ai.revise(focus.n, focus.answer, next)} />}
      {canResume && !editing && <div>
        <p>{ai.results[focus.n]?.issue === 'busy' ? 'Codex est occupé. Ta réponse est gardée.'
          : ai.results[focus.n]?.issue === 'stopped' ? 'La relecture a été arrêtée.'
          : 'Je n’ai pas reçu le résultat de la correction. Ta réponse est gardée.'}</p>
        <Button variant="secondary" size="sm" onClick={resume}>Réessayer avec Codex</Button>
      </div>}
      {(focus.feedback.status === 'adulte' || focus.feedback.status==='incertain') && !reviews?.[focus.n]?.checkedLine &&
        <Link className="tap inline-flex items-center underline" href="/parents#relecture">Relire avec un adulte</Link>}
    </div>
  ));
  const aids = focus && !reading && <>
    {focus.feedback.example && <details key={focus.line} className="rounded-btn bg-surface px-3">
      <summary onClick={revealReview} className="tap cursor-pointer py-3 text-sm font-semibold sm:text-base">{focus.feedback.source === 'calcul' ? 'Voir le calcul' : 'Voir un exemple de correction'}</summary>
      <p className="pb-3">{focus.feedback.example}</p>
    </details>}
    {checks.length > 0 && <details className="child-options">
      <summary onClick={revealReview}>Que dois-je vérifier ?</summary>
      <ul className="list-disc space-y-1 pl-5">
        {checks.map((text, i) => <li key={i}>{text}</li>)}
      </ul>
    </details>}
    {memory?.visual && <details className="child-options">
      <summary onClick={revealReview}>Comprendre en image</summary>
      <MemoryPanel item={memory} />
    </details>}
  </>;
  const forward = next && <Button variant={retryFirst ? 'secondary' : 'primary'} iconRight={<ArrowRight aria-hidden />} onClick={() => goTo(next.n)}>
    {priority ? 'Revoir la réponse ' + priority.n : 'Réponse suivante'}
  </Button>;

  return <section aria-label="Ma correction" className="[&_summary]:text-ink mx-auto max-w-3xl space-y-3 [overflow-wrap:anywhere]">
    <header className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
      <h2 tabIndex={-1} ref={titleRef} className="text-xl leading-tight outline-none min-[22rem]:text-2xl sm:text-[1.8rem]">Ma correction</h2>
      {!editing && compact && <button type="button" aria-expanded={expanded} aria-controls={choicesId}
        className="tap inline-flex items-center gap-1 rounded-btn border border-line bg-raised px-2 text-sm font-semibold hover:border-ink-faint"
        onClick={() => setExpanded(open => !open)}>
        {items.length} réponses<ChevronDown aria-hidden className={'size-4 ' + (expanded ? 'rotate-180' : '')} />
      </button>}
      {!focus && !sheets.length && !mission.steps.some(visualExercise) && <p className="text-ink-soft">Relis la consigne et vérifie ton travail.</p>}
      {!editing && child && (localOnly || rows.some(r => r.eligible)) && <div role="status" className="basis-full text-sm text-ink-soft empty:hidden">
        {localOnly && 'Tes réponses restent sur ton appareil pour cette correction.'}
        {ai.status === 'elsewhere' && <p>Cette réponse a déjà été relue. Le détail n’est pas disponible sur cet appareil.{' '}
          <button type="button" className="tap font-semibold underline" onClick={ai.retry}>Demander une nouvelle relecture</button></p>}
        {ai.status === 'interrupted' && <p>La correction a été interrompue. Tes réponses sont gardées.{' '}
          <button type="button" className="tap font-semibold underline" onClick={ai.retry}>Reprendre la correction</button>
        </p>}
        {(ai.status === 'partial' || ai.status === 'error' || ai.status === 'busy' || ai.status === 'stopped') && <p>
          {ai.status === 'partial' ? 'Codex n’a pas relu toutes tes réponses.' : ai.status === 'stopped' ? 'La relecture a été arrêtée.' : ai.status === 'busy' ? 'Codex est occupé.' : 'Codex ne répond pas pour l’instant.'} Tu peux continuer avec les indices.{' '}
          <button type="button" className="tap font-semibold underline" onClick={ai.retry}>Réessayer avec Codex</button>
        </p>}
      </div>}
    </header>
    {!editing && items.length > 1 && <nav id={choicesId} aria-label="Mes réponses" hidden={compact && !expanded}
      className={compact ? 'grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-1.5' : 'review-choices flex gap-1.5'}>
      {items.map(({ n, feedback, pending }) => {
        const Icon = pending ? Clock3 : feedback.status === 'solide' ? Check : needsWork(feedback) ? PencilLine : Lightbulb;
        const label = n + ' · ' + (pending ? 'En cours' : labels[feedback.status]);
        return <button key={n} type="button" aria-label={label} title={label} aria-current={n === focus?.n ? 'step' : undefined}
          onClick={() => goTo(n)} className={'tap min-h-11 flex-1 rounded-btn border-2 text-sm ' +
            (n === focus?.n ? 'border-accent bg-accent-soft font-bold' : 'border-line bg-raised hover:border-ink-faint')}>
          <span className={compact ? 'block px-2 py-1' : 'review-label'}>{label}</span>
          {!compact && <span aria-hidden className="review-number items-center justify-center gap-1">
            {n}<Icon className={'size-4 ' + (feedback.status === 'solide' ? 'text-kelp' : 'text-ink-soft')} />
          </span>}
        </button>;
      })}
    </nav>}
    {focus && <article key={focus.n} className="space-y-3 rounded-card border border-line bg-raised p-3 shadow-soft sm:p-5">
      <h3 ref={questionRef} tabIndex={-1} className="scroll-mt-24 text-xl leading-snug outline-none">
        {focus.n}. {cleanInstruction(focus.step.planAHighEnergy.instructionLine)}
      </h3>
      <ExerciseSource step={focus.step} mission={mission} onOpen={() => select(focus.n)} />
      {!editing && <div className="space-y-1">
        <div className="text-lg">
          <QuotedAnswer answer={focus.answer} excerpt={focus.feedback.excerpt} />
        </div>
        {previous[focus.n] && <details className="text-sm text-ink-soft">
          <summary onClick={revealReview} className="tap cursor-pointer py-2">Comparer avec mon essai précédent</summary>
          <p className="whitespace-pre-wrap">{previous[focus.n]}</p>
        </details>}
      </div>}
      {editing ? <>
        <AnswerEditor key={focus.line} id={id} line={focus.line} step={focus.step}
          retry={{ hint: editing.status === 'solide' ? '' : editing.hint, ai: editing.source === 'Codex' }}
          onClose={line => {
            if (line && line !== focus.line) {
              setPrevious(old => ({ ...old, [focus.n]: focus.answer }));
              setSeen(old => old.filter(n => n !== focus.n));
            }
            refocus.current = true;
            setEditing(undefined);
          }} />
        {(editing.status !== 'relire' || checks.length > 0 || memory?.visual) && <details className="child-options">
          <summary onClick={revealReview}>Revoir le conseil et les aides</summary>
          {advice}
          {aids}
        </details>}
      </> : <>
        {advice}
        {(canEdit || forward) && <div className="flex flex-wrap gap-2">
          {!retryFirst && forward}
          {canEdit && <Button variant={retryFirst ? 'primary' : 'ghost'} icon={<PencilLine aria-hidden />}
            onClick={edit}>{retryFirst ? 'Je réessaie' : 'Modifier ma réponse'}</Button>}
          {retryFirst && forward}
        </div>}
        {aids}
      </>}
    </article>}
    {!editing && <>
      {!!answered.length && child && <section className="space-y-3" aria-label="Mes réponses sur papier">
        <h3 className="font-display text-xl font-semibold">Mes réponses sur papier</h3>
        {answered.map(sheet)}
      </section>}
      <VisualReview mission={mission} lines={lines} />
      {!!optional.length && child && <details className="child-options">
        <summary>Vérifier aussi une réponse sur papier</summary>
        {optional.map(sheet)}
      </details>}
      <SubmissionPanel mission={mission} />
      {!!unreviewed.length && !waiting && <p className="text-sm text-ink-soft">
        En terminant, tu gardes les réponses à relire dans l’espace Parents.
      </p>}
      {saveFailed && <p role="alert">La demande de relecture n’est pas enregistrée. Réessaie avant de fermer.</p>}
      <footer className="flex flex-wrap items-center justify-between gap-3">
        <Button variant={next || retryFirst ? 'secondary' : 'primary'} onClick={finish}>{waiting ? 'Terminer sans attendre' : 'Terminer le devoir'}</Button>
        <Button variant="ghost" onClick={() => setCopy(true)}>Cahier ou PDF</Button>
      </footer>
    </>}
  </section>;
}
