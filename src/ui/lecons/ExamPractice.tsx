'use client';

import { lessonLanguage } from '@/shared/agent/answer-language';
import { titleWithPart } from '@/shared/family-homework';
import { questionIdentity } from '@/engines/daily-life/questionIdentity';
import { guidedKey } from './guidedRecall';
import { contentFingerprint } from '@/stores/backupFormat';
import { useToolDraft } from '@/ui/outils/useToolDraft';
import { SaveNotice, usePendingWrite } from '@/ui/SaveNotice';
import { z } from 'zod';
import { Check, BookOpen, Lightbulb, Zap } from 'lucide-react';
import { useRef, useState } from 'react';
import { addDaysToIsoDay, eveningDayKey } from '@/engines/daily-life/day-clock';
import type { HorizonMicroStopover } from '@/engines/daily-life/horizon-radar';
import type { Echo20sFlashChallenge } from '@/engines/daily-life/echo-scheduler';
import type { Observation } from '@/engines/daily-life/skills';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { Button } from '@/ui/kit';
import { Application } from '@/ui/memory/Discovery';
import { MemoryPanel } from '@/ui/memory/MemoryPanel';
import { builtInLesson, examVisual } from '@/ui/memory/presets';
import { echoIdOf, echoOfQuestion, lessonRevisionQuestions, type LessonEchoQuestion } from '@/ui/mission-end/lesson-echoes';
import { catalogueStops, recallTopic } from '@/engines/daily-life/recallTopics';
import { stopoverTitle } from './text';
import { revisionId, type PlayableLesson } from './data';
import { LessonVisualExercise } from './LessonVisualExercise';
import { recallCard } from '@/engines/daily-life/recall-series';
import { examExamples } from '@/engines/daily-life/examExamples';
import { ExamListen } from './ExamListen';
import type { ExamTrace } from './examTrace';
import { RevisionSheet } from './RevisionSheet';
import { StudyDocument } from './StudyDocument';

// Une piste de méthode, sans la solution, avant le second essai.
const firstMove:Record<string,string> = {
  'echo-lecon-histoire-athenes-6e-e1':'Cherche une colline. Imagine le temple tout en haut.',
  'echo-lecon-svt-plantes-6e-e1':'Pense à ce qui entre dans la feuille, puis à ce qui en sort.',
  'echo-lecon-anglais-ferry-routine-6e-e1':'Pense au nombre de fois où cela arrive. Y a-t-il des exceptions ?',
};

const key = (s?: string) => s?.normalize('NFC').replace(/’/g, "'").trim().toLowerCase().replace(/\s+/gu, ' ');

// Ne jamais substituer une autre notion à un sujet précis. Même identifiant que
// le rappel de la leçon pour ne pas fabriquer un deuxième exemple.
export function examQuestion(lesson: PlayableLesson, topic: string, log: Observation[], selected?: string, oral?: ExamTrace) {
  const today = eveningDayKey(new Date());
  const match = lesson.stopovers.some(s => key(s.notion) === key(topic));
  const imported = lesson.lessonId.startsWith('lecon-agent-');
  const curated = catalogueStops(lesson.lessonId, topic);
  if (!selected && imported && !match && key(lesson.chapterTitle) !== key(topic) && key(titleWithPart(lesson.chapterTitle,lesson.part)) !== key(topic)) return;
  const questions = lessonRevisionQuestions(lesson).flatMap(question => {
    const stop = lesson.stopovers.find(s => s.stopoverNumber === question.stopoverNumber);
    if (!stop) return [];
    if (selected ? revisionId(lesson, stop.stopoverNumber) !== selected :
      imported ? match && key(stop.notion) !== key(topic) : !curated.includes(stop.stopoverNumber)) return [];
    const source = echoIdOf(lesson, question.stopoverNumber);
    const previous = log.find(e => e.source === source && (e.contentRevision ?? 0) === (lesson.contentRevision ?? 0));
    const reviewed = previous?.day === today && previous.kind === 'review' && !previous.consultedOnly;
    const score = reviewed ? 3 : previous ? (['miss', 'hint', 'shown', 'retry'].includes(previous.outcome) ? 0 : 2) : 1;
    const notion = recallTopic(source) ?? (stop.notion || stopoverTitle(stop.title) || lesson.chapterTitle);
    return [{ question, stop, source, score, notion, reviewed, lessonId: lesson.lessonId,
      contentRevision:lesson.contentRevision, lessonSubject:lesson.lessonSubject }];
  });
  const ranked = questions.sort((a,b)=>a.score - b.score);
  const previous = ranked.find(q=>q.stop.stopoverNumber===oral?.stop);
  if (!previous || selected) return ranked[0];
  if (oral?.outcome === 'retry') return previous;
  if (oral?.outcome === 'found' || oral?.outcome==='recognized') {
    const example = examExamples[previous.source];
    if (example) {
      const [question,right,wrong,feedback] = example;
      const answers = [{label:right,isCorrect:true,feedback},{label:wrong,isCorrect:false,feedback}];
      if (previous.question.answers[0].isCorrect) answers.reverse();
      return {...previous,question:{...previous.question,question,answers,lessonReview:{summary:feedback}}};
    }
    const series = previous.stop.revisits;
    if (series && !previous.question.guidedOnly && !previous.stop.visual && !previous.stop.support) {
      const item = recallCard(series,'J_PLUS_3');
      const question:LessonEchoQuestion = {...previous.question,...item};
      if (question.question!==previous.question.question) return {...previous,question};
    }
    const next = ranked.find(q=>!q.reviewed && q.notion===previous.notion && q.question.question!==previous.question.question);
    if (next) return next;
    return {...previous,question:{...previous.question,answers:[...previous.question.answers.slice(1),previous.question.answers[0]]}};
  }
  return ranked[0];
}

type Question = NonNullable<ReturnType<typeof examQuestion>>;

export function sameQuestion(item: Question, echo: Echo20sFlashChallenge) {
  return echo.echoId === item.source && echo.sourceLessonId === item.lessonId &&
    (echo.contentRevision ?? 0) === (item.contentRevision ?? 0) &&
    echo.question20sFr === item.question.question && echo.options.length === item.question.answers.length &&
    item.question.answers.every(answer => echo.options.some(o =>
      o.labelFr === answer.label && o.isCorrect === answer.isCorrect));
}

const selectionSchema = z.object({
  checked:z.array(z.number().int().min(0).max(10)).max(10), help:z.boolean(),
  first:z.array(z.number().int().min(0).max(10)).max(10).optional()
});
type Selection = z.infer<typeof selectionSchema>;
const validSelection = (value:unknown):value is Selection => selectionSchema.safeParse(value).success;

export function ExamPractice({ lesson, topic, subject, selected, step, onToggle, onFinish, guidedRecall, oral, exam }: {
  lesson: PlayableLesson | null; topic: string; subject: string; selected?: string; guidedRecall?: boolean; oral?:ExamTrace; exam?:Observation['postExam'];
} & ({ step: HorizonMicroStopover; onToggle: (step: HorizonMicroStopover) => void | boolean; onFinish?:never }
  | { step?:never; onToggle?:never; onFinish:()=>void })) {
  const [session, setSession] = useState<ReturnType<typeof examQuestion>>(()=>
    guidedRecall && lesson ? examQuestion(lesson,topic,usePrecepteurStore.getState().practiceLog,selected) : undefined);
  const started = useRef(guidedRecall ? performance.now() : 0);
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [paper, setPaper] = useState(false);
  const [choice, setChoice] = useState<number>();
  const pending = usePendingWrite('progression','outils');
  const log = usePrecepteurStore(s => s.practiceLog);
  const completed = !!step?.completed;
  const offer = !completed && !session && lesson ? examQuestion(lesson,topic,log,selected,oral) : undefined;
  const active = session ?? offer;
  const draftKey = guidedRecall && selected ? guidedKey(eveningDayKey(new Date()),selected) : 'revision/' + contentFingerprint([JSON.stringify([step?.stopoverId,topic,active?.source,
    active?.contentRevision,active?.question.question,active?.question.answers.map(a=>a.label),eveningDayKey(new Date())])]);
  const [saved,save,clear] = useToolDraft<Selection|undefined>(draftKey,undefined,validSelection);
  const [checked,setChecked] = useState<number[]>(guidedRecall && saved ? saved.checked : []);
  const [first,setFirst] = useState<number[]|undefined>(guidedRecall ? saved?.first : undefined);
  const [validated,setValidated] = useState(false);
  const [help,setHelp] = useState(!!guidedRecall && !!saved?.help);
  const solutions = session?.question.answers.filter(a=>a.isCorrect) ?? [];
  const multiple = solutions.length > 1;
  const exact = session?.question.answers.every((a,i)=>checked.includes(i) === a.isCorrect);
  const picked = multiple
    ? validated ? {isCorrect:exact, feedback:session?.question.answers.find((a,i)=>checked.includes(i) && !a.isCorrect)?.feedback} : undefined
    : choice === undefined ? undefined : session?.question.answers[choice];
  const cueShown = !!session && oral?.outcome==='retry' && oral.stop===session.stop.stopoverNumber;
  const language = session && lesson ? lessonLanguage(session.stop,lesson.subjectBridgeColor) : undefined;
  const summary = session?.question.lessonReview?.summary || session?.stop.visibleSummary;
  const review = session?.question.lessonReview;
  function record(outcome: Observation['outcome'], index?: number | 'multiple') {
    if (!session) return;
    const store = usePrecepteurStore.getState();
    if (store.isSessionQuarantinedOutlier || store.isAutonomyFrozenByParent) return;
    const day = eveningDayKey(new Date());
    const usedReviewHint = cueShown || help || store.practiceLog.some(e => e.source === session.source &&
      (e.contentRevision ?? 0) === (session.contentRevision ?? 0) && e.day === day && e.outcome === 'hint');
    if (!first && typeof index === 'number' && !session.question.guidedOnly) {
      const due = store.echo20sCatalog.find(e => e.completedStatus === 'DUE_TONIGHT' && sameQuestion(session,e));
      const answer = session.question.answers[index];
      const option = due?.options.find(o => o.labelFr === answer.label && o.isCorrect === answer.isCorrect);
      if (due && option && store.submitEcho20sAnswer({
        echoId:due.echoId, pickedChoice:true, selectedOptionId:option.id, responseTimeMs:performance.now() - started.current, usedReviewHint,
      }) && due.practice && !exam) return;
    }
    const echoes: Echo20sFlashChallenge[] = [];
    const existing = usePrecepteurStore.getState().echo20sCatalog.find(e => e.echoId === session.source &&
      (e.contentRevision??0)===(session.contentRevision??0));
    const difficulty = usedReviewHint || outcome === 'miss';
    if (typeof index === 'number' && !session.question.guidedOnly && lesson && (exam ? difficulty && !existing : existing ? difficulty && sameQuestion(session, existing) : onFinish)) {
      const echo = echoOfQuestion(lesson,session.question,day);
      if (difficulty) {
        // revisitLessons rapproche le rappel existant sans en créer un second.
        if (existing && echo.practice) echo.practice.events = [{day, outcome: outcome === 'miss' ? 'miss' : 'hint'}];
        echo.dueOnIso = addDaysToIsoDay(exam?.on ?? day,1);
        echo.daysSinceInitialLearning = 1;
      }
      echoes.push(echo);
    }
    const recovered = outcome === 'correct' && (first || store.practiceLog.some(e=>e.source===session.source &&
      (e.contentRevision??0)===(session.contentRevision??0) && e.day===day && e.outcome==='miss'));
    store.addEchoes(echoes, [{ ...(recovered && {recovered:true as const}), day, kind: 'review', ...(index!==undefined && {method:'choice' as const}), source: session.source,
      questionKey: questionIdentity(session.question.question, session.question.answers.filter(a=>a.isCorrect).map(a=>a.label),
        session.stop.support?.content ?? session.stop.visual),
      ...(exam && index!==undefined && (difficulty || recovered) && {postExam:exam}),
      ...(cueShown && !help && outcome==='correct' && {cueShown:true as const}),
      ...(guidedRecall && index !== undefined && {guidedRecall:true as const}),
      ...(index === undefined && {consultedOnly:true as const}),
      lessonSubject:session.lessonSubject, contentRevision:session.contentRevision,
      subject, notion: session.notion, outcome:recovered ? 'miss' : usedReviewHint && outcome === 'correct' ? 'hint' : outcome }]);
  }
  function toggle() {
    if (pending) return;
    if (step && onToggle(step) === false) { setFailed(true); return; }
    setOpen(false);
    setFailed(false);
    if (saved) clear();
    setFirst(undefined);
    setChoice(undefined);
    setChecked([]);
    setValidated(false);
    setHelp(false);
    setSession(undefined);
    setPaper(false);
    if (!step) onFinish();
  }
  const memory = session && picked ? examVisual(session.source,session.question.question) ?? review?.memoryAid ??
    (!review ? builtInLesson(session.lessonId, session.stop.stopoverNumber) : undefined) : undefined;
  const extraRule = picked && summary !== picked.feedback && (picked.feedback || memory?.visual) ? summary : undefined;
  const source = session && <>
    {session.stop.visual && <LessonVisualExercise visual={session.stop.visual}
      question={{ lessonId: session.lessonId, revision: session.contentRevision ?? 0, question: session.stop.stopoverNumber }} />}
    {review?.support && <StudyDocument support={review.support} />}
  </>;
  const choices = session && <fieldset className="min-w-0 space-y-2">
        <legend className={picked ? "sr-only" : "mb-2 font-semibold"}>{picked ? "Mes choix" : session.question.question}</legend>
        {multiple && !picked && <p className="text-sm">Coche toutes les bonnes réponses, puis valide.</p>}
        {!picked && <>
          {cueShown &&
            <p className="text-sm">{firstMove[session.source] ?? 'Repère ce que tu dois trouver. Tu peux revoir la règle si tu hésites.'}</p>}
          <div className="flex flex-wrap gap-2">
            <ExamListen language={session.stop.questionLanguage} text={session.question.question} about="la question"/>
            <ExamListen language={language} text={session.question.answers.map(a=>a.label)} about="les choix"/>
          </div>
        </>}
        {session.question.answers.map((answer, i) => multiple ?
          <label key={i} className={'tap flex items-center gap-3 rounded-btn border-2 px-4 py-2 ' +
            (picked && answer.isCorrect ? 'border-kelp bg-kelp-soft' : checked.includes(i) ? 'border-ink' : 'border-line bg-surface')}>
            <input type="checkbox" className="size-5 shrink-0" disabled={validated} checked={checked.includes(i)}
              onChange={()=>{
                const next = checked.includes(i) ? checked.filter(v=>v!==i) : [...checked,i];
                setChecked(next);
                save({checked:next,help,first});
              }}/>
            {answer.label}
            {picked && answer.isCorrect && <Check aria-label="Bonne réponse" className="ml-auto size-5 shrink-0 text-kelp"/>}
          </label> : <button type="button" key={i} disabled={!!picked}
          onClick={() => { setChoice(i); record(answer.isCorrect ? 'correct' : 'miss', i); }}
          className={'tap flex w-full items-center gap-2 rounded-btn border-2 px-4 py-2 text-left ' +
            (!picked ? 'cursor-pointer border-line bg-surface hover:border-kelp' : answer.isCorrect ?
              'border-kelp bg-kelp-soft font-semibold' : choice === i ? 'border-ink-soft' : 'border-transparent text-ink-soft')}>
          {picked && answer.isCorrect && <Check aria-label="Bonne réponse" className="size-5 shrink-0 text-kelp" />}
          {answer.label}{choice === i && <span className="ml-auto text-sm">Ton choix</span>}
        </button>)}
        {multiple && !validated && <>
          {first && <p role="status" className="rounded-btn bg-cap-soft p-3">{first.some(i=>!session.question.answers[i]?.isCorrect)
            ? session.question.answers.find((a,i)=>first.includes(i) && !a.isCorrect)?.feedback ?? 'Un choix ne convient pas. Relis la question.'
            : 'Tes choix sont justes. Cherche ce qu’il reste à cocher.'}</p>}
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" disabled={!checked.length || !!first && checked.length===first.length && checked.every(i=>first.includes(i))} onClick={()=>{
              record(exact ? 'correct' : 'miss','multiple');
              if (!exact && !first) {
                setFirst(checked);
                save({checked,help,first:checked});
                return;
              }
              setValidated(true);
              clear();
            }}>{first ? 'Vérifier mon nouvel essai' : 'Valider mes réponses'}</Button>
            {first && <>
              <Button variant="secondary" onClick={()=>{setChecked(first);setValidated(true);clear()}}>Voir la solution</Button>
              <Button variant="ghost" onClick={toggle}>Finir ici</Button>
            </>}
          </div>
        </>}
      </fieldset>;
  const work = paper ? <>
      <ol className="list-decimal space-y-2 pl-6">
        <li>Choisis un exemple corrigé dans ton cahier. Cache la réponse.</li>
        <li>Essaie le premier pas. Compare avec le corrigé.</li>
        <li>Dis avec tes mots ce qui t’a aidé.</li>
      </ol>
      <Button variant="primary" onClick={toggle}>J’ai fini ma révision</Button>
    </> : session ? <>
      {picked ? <>
        <p className="font-semibold">{session.question.question}</p>
        <div role="status" className="space-y-2 rounded-btn bg-kelp-soft p-3">
          {!picked.isCorrect && !multiple && choice !== undefined &&
            <p className="text-sm">Ton choix · {session.question.answers[choice].label}</p>}
          <p className="font-semibold">{picked.isCorrect ? 'Oui, tu as trouvé !' : multiple ? 'Les réponses sont « ' + solutions.map(a=>a.label).join(' » et « ') + ' ».' : 'La réponse est « ' + solutions[0]?.label + ' ».'}</p>
          {picked.isCorrect && <p>{solutions.map(a => a.label).join(' · ')}</p>}
          <ExamListen about="la correction" partLanguages={solutions.map(()=>language)} text={[...solutions.map(a=>a.label),picked.feedback || summary || ''].filter(Boolean)}/>
          {picked.feedback && <p>{picked.feedback}</p>}
          {!picked.feedback && !memory?.visual && summary && <p>{summary}</p>}
        </div>
        <details className="child-options">
          <summary>Revoir mes choix{extraRule ? ' et la règle' : ''}</summary>
          {source}
          {choices}
          {extraRule && <p className="border-l-4 border-kelp pl-3">{extraRule}</p>}
        </details>
      </> : <>{source}{choices}</>}
      {!picked && !help && summary && <Button variant="secondary" size="sm" icon={<Lightbulb />} onClick={() => {
        setHelp(true);
        if (multiple) save({checked,first,help:true});
        record('hint');
      }}>Revoir la règle</Button>}
      {!picked && help && summary && <p role="status" className="border-l-4 border-kelp pl-3">{summary}</p>}
      {picked && <>
        <MemoryPanel item={memory} />
        {session.stop.discovery ? <details>
          <summary className="tap cursor-pointer py-2 font-semibold text-accent-deep dark:text-ink">Essaie dans une autre situation</summary>
          <Application item={session.stop.discovery} />
        </details> : <p>Explique ta réponse avec tes mots, à voix haute ou dans ta tête.</p>}
        {exam && !multiple && !picked.isCorrect && !first &&
          <Button variant="secondary" onClick={()=>{setFirst([choice!]);setChoice(undefined);}}>Je réessaie sans la correction</Button>}
        <Button variant="primary" onClick={toggle}>J’ai fini ma révision</Button>
      </>}
    </> : null;
  return <section aria-label="Défi Flash" className="space-y-3 border-t border-line pt-3 [overflow-wrap:anywhere]">
    <p className="flex items-center gap-2 font-semibold text-ink">
      {completed ? <Check aria-hidden className="size-5 text-kelp" /> : <Zap aria-hidden className="size-5 text-kelp" />}
      {completed ? 'Révision faite' : step ?
        <span><span className="max-sm:sr-only">Défi Flash · </span>{step.durationMinutes} min si tu veux</span> : 'Une question si tu veux'}
    </p>
    {!open && pending && (session || paper || !!step) && <SaveNotice text="Ta révision n’est pas encore enregistrée."/>}
    {step && selected && (session || offer) && !paper && !completed && (
      <p className="text-sm text-ink-soft">Révision choisie en famille · {(session ?? offer)?.notion}</p>
    )}
    {!completed && (step || !work) && <>
      {!session && !paper && (!offer || offer.reviewed) && <p className="text-ink-soft">
        {offer ? 'Tu as déjà travaillé cette question aujourd’hui. Tu peux terminer ici.' :
          'Prends ton cahier. Un seul exemple corrigé suffit.'}
      </p>}
      {offer?.reviewed && !saved && <Button variant="primary" onClick={toggle}>J’ai fini ma révision</Button>}
      <Button aria-haspopup={step ? "dialog" : undefined} variant={offer?.reviewed ? 'secondary' : 'primary'} className="max-sm:px-2"
        icon={offer || session ? undefined : <BookOpen />} onClick={() => {
        if (step) setOpen(true);
        if (session || paper) return;
        started.current = performance.now();
        if (offer) {
          if (saved) {
            setChecked(saved.checked);
            setFirst(saved.first);
            setHelp(saved.help);
          }
          setSession(offer);
        }
        else setPaper(true);
      }}>
        {session || paper ? 'Reprendre ma révision' : offer && saved ? 'Reprendre mes choix' : offer?.reviewed ? 'Refaire la question' : offer ? onFinish ? 'Réessayer une question' : 'Essayer une question' : 'Réviser avec mon cahier'}
      </Button>
    </>}
    {step ? <RevisionSheet title={paper ? 'Avec mon cahier' : picked ? 'Ma correction' : 'Défi Flash'}
      open={open && !completed} onPause={() => setOpen(false)} failed={failed}
      screen={picked ? 'correction' : 'question'}>
      {pending && <SaveNotice text="Ta révision n’est pas encore enregistrée."/>}
      {work}
    </RevisionSheet> : work}
    {step && (!session && !paper && !offer?.reviewed || completed) && <button type="button" role="checkbox" aria-checked={completed}
      className="tap block cursor-pointer py-2 text-sm font-medium text-ink-soft underline underline-offset-4" onClick={toggle}>
      {completed ? 'Décocher cette étape' : 'Je l’ai fait ailleurs'}
    </button>}
  </section>;
}
