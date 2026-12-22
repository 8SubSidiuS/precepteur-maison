'use client';

import { lessonLanguage } from '@/shared/agent/answer-language';
import { useLessonReview, type ReviewResult } from './useLessonReview';
import { LessonFeedback, PendingReview } from './LessonFeedback';
import { useState } from 'react';
import { BookOpen, Check, ChevronRight, Eye, Layers, Mic } from 'lucide-react';
import type { HorizonMicroStopover } from '@/engines/daily-life/horizon-radar';
import { Button } from '@/ui/kit';
import { MemoryPanel } from '@/ui/memory/MemoryPanel';
import { builtInLesson } from '@/ui/memory/presets';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { examQuestion } from './ExamPractice';
import { LessonVisualExercise } from './LessonVisualExercise';
import { RevisionSheet } from './RevisionSheet';
import { StudyDocument } from './StudyDocument';
import { VoiceButton } from './VoiceButton';
import { ExamListen } from './ExamListen';
import { useExamTrace } from './examTrace';
import { revisionId, type PlayableLesson } from './data';

import { exampleFor, notebook, type Material } from '@/engines/daily-life/examExamples';

// Une seule étiquette reconnue sans interpréter une phrase ni un choix multiple.
export function classifyIdea(text:string, answers:readonly {label:string;isCorrect:boolean}[],source?:string) {
  const clean=(s:string)=>s.normalize('NFC').trim().toLowerCase().replace(/’/gu,"'").replace(/[.!?]$/u,'').trim();
  const matches=answers.filter(a=>clean(a.label)===clean(text));
  if (!matches.length && source==='echo-lecon-anglais-ferry-routine-6e-e1' &&
      ['never','always','often','sometimes'].includes(clean(text))) return 'different';
  if (matches.length!==1 || answers.filter(a=>a.isCorrect).length!==1) return 'unknown';
  return matches[0].isCorrect ? 'right' : 'different';
}

function Illustration({asset}:{asset:Material['asset']}) {
  if(asset==='fractions') return <figure className="space-y-2 rounded-btn bg-surface p-3">
    {[2,4].map(n=><div key={n} className="flex items-center gap-3">
      <strong className="w-10 text-lg">{n/2}/{n}</strong>
      <div aria-hidden className="flex flex-1 overflow-hidden rounded-md border-2 border-ink">
        {Array.from({length:n},(_,i)=><span key={i} className={'h-8 flex-1 border-ink not-first:border-l-2 '+(i<n/2?'bg-kelp':'bg-bg')}/>)}
      </div>
    </div>)}
    <figcaption className="text-sm">La partie colorée a la même longueur.</figcaption>
  </figure>;
  if(asset==='poles') return <figure className="rounded-btn bg-surface p-2">
    <svg viewBox="0 0 310 134" className="w-full" role="img" aria-label="Le Groenland est dans l’hémisphère Nord. L’Antarctique entoure le pôle Sud.">
      <circle cx="74" cy="67" r="60" fill="#abe0f1" stroke="#1b5666" strokeWidth="2"/>
      <path fill="white" stroke="#22627a" d="M37 24l16 -10 17 1 -3 13 -13 14 -6 -11zM34 111l24 -9 12 6 16 -4 23 11q-34 25 -75 -4z"/>
      <g fill="none" stroke="#1b5666" strokeWidth="1.5"><path d="M55 23H150M86 113H150"/><path d="M14 67H150" strokeDasharray="4 4"/></g>
      <g fill="currentColor" fontSize="16"><text x="155" y="27">Groenland</text><text x="155" y="72">Équateur</text><text x="155" y="118">Antarctique</text></g>
    </svg>
    <figcaption className="text-sm">Repères nord et sud · schéma simplifié</figcaption>
  </figure>;
  return null;
}

type Props={lesson:PlayableLesson|null;subject:string;topic:string;selected?:string;
  oralKey:string; step:HorizonMicroStopover; finish:()=>void | boolean};

export function ExamSession({lesson,subject,topic,selected,step,finish,oralKey}:Props) {
  const map=step.dayOffsetLabel==='J-3';
  const [saved,save,clear]=useExamTrace(map ? oralKey+'/carte' : oralKey);
  const [initial]=useState(()=>saved?.outcome ? undefined : saved);
  const [active,start]=useState(false);
  const [paused,setPaused]=useState(!!initial);
  const [failed,setFailed]=useState(false);
  function pause() {
    start(false);
    setPaused(true);
  }
  function complete(elsewhere=false) {
    if (finish() === false) { setFailed(true); return; }
    const s = usePrecepteurStore.getState();
    if (!map && item && !elsewhere && !s.isSessionQuarantinedOutlier && !s.isAutonomyFrozenByParent) {
      // Un seul constat pour l'ensemble des choix. La coche seule ne donne aucun résultat.
      save({index:0,picks:[],stop:item.stop.stopoverNumber,outcome:!allCorrect || idea==='different' ? 'retry' : idea==='right' ? 'found' : 'recognized'});
    } else clear();
    start(false);
    setFailed(false);
  }
  const [item]=useState(()=>lesson ? examQuestion(lesson,topic,usePrecepteurStore.getState().practiceLog,
    selected ?? (initial?.stop ? revisionId(lesson,initial.stop) : undefined)) : undefined);
  const [spoken,setSpoken]=useState('');
  const stop=item?.stop;
  const language=stop && lesson ? lessonLanguage(stop,lesson.subjectBridgeColor) : undefined;
  const [checkedIdea,setCheckedIdea]=useState<ReviewResult>();
  const oral=item && {lessonId:item.lessonId,revision:item.contentRevision ?? 0,question:{oral:item.stop.stopoverNumber}};
  const check=useLessonReview(oral,(_,result)=>setCheckedIdea(result));
  const source:Material|undefined=item ? {
    concept:item.notion, summary:item.stop.keyPoint || item.stop.visibleSummary,
    example:item.stop.discovery?.application || item.stop.example || item.question.question,
    question:item.question.question,
    prompts:item.question.answers.map(a=>({
      text:'« '+a.label+' » est une bonne réponse.',correct:a.isCorrect,
      explanation:a.feedback || item.stop.keyPoint || item.stop.visibleSummary
    }))
  } : selected ? undefined : exampleFor(subject,topic);
  const material=source ?? notebook;
  const prompts=material.prompts;
  const [progress,setProgress]=useState(()=>initial && initial.stop===stop?.stopoverNumber &&
    initial.index<prompts.length && initial.picks.length>=initial.index && initial.picks.length<=initial.index+1
    ? initial : {index:0,picks:[],idea:undefined,stop:stop?.stopoverNumber,opened:false,masked:false});
  const update=(patch:Partial<typeof progress>)=>{
    const next={...progress,...patch};
    setProgress(next);
    save(next);
  };
  const {index,picks,masked,opened}=progress;
  const verdict=checkedIdea?.suggestion?.status;
  const idea=verdict && verdict!=='incertain' ? (verdict==='solide'||verdict==='formulation' ? 'right' : 'different') : progress.idea;
  const answer=picks[index];
  const respond=(choice:boolean)=>update({picks:[...picks.slice(0,index),choice]});
  const current=prompts[index];
  const allCorrect=prompts.every((p,i)=>picks[i]===p.correct);
  const last=index===prompts.length-1;
  const showCorrection=!!item && last && answer!==undefined;
  const art=stop && <div className="min-w-0 space-y-2">
    {stop.visual && <LessonVisualExercise visual={stop.visual}
      question={item && { lessonId: item.lessonId, revision: item.contentRevision ?? 0, question: stop.stopoverNumber }} />}
    {stop.support && <StudyDocument support={stop.support}/>}
  </div>;
  const title = map ? 'Ma carte à retenir' : source ? 'Vrai ou piège' : 'À voix haute avec ton cahier';
  const memory = item ? item.stop.memoryAid ?? builtInLesson(item.lessonId,item.stop.stopoverNumber) : undefined;
  const move=()=>update({index:index+1});
  const exampleIsQuestion = stop && !stop.example && !stop.discovery?.application;
  const landmarks = <ol className="mx-2 space-y-3 border-l-2 border-kelp pl-4">
        {[material.summary,material.example].map((text,i)=><li key={i} className="relative rounded-btn bg-surface p-3">
          <span aria-hidden className="absolute -left-[1.4rem] top-5 size-2.5 rounded-full bg-kelp"/>
          <strong className="block text-sm text-kelp">{i ? exampleIsQuestion ? 'La question' : 'À essayer' : 'L’idée'}</strong>
          {masked && i ? 'Donne un exemple avec tes mots.' : text}
        </li>)}
      </ol>;
  return <section aria-label="Activité du jour" className="min-w-0 space-y-3 rounded-card bg-kelp-soft p-4 [overflow-wrap:anywhere]">
    <h4 className="flex items-center gap-2 font-semibold">{map ? <Layers aria-hidden/> : source ? <Mic aria-hidden/> : <BookOpen aria-hidden/>}
      {title} · {step.durationMinutes} min</h4>
    {!paused && <p>{map ? 'Explique l’exemple avec tes mots. Puis cache-le et essaie de le retrouver.' :
      source ? 'Dis ta réponse à voix haute ou dans ta tête, puis vérifie-la.' :
      'Prends ton cahier. Trois questions pour t’aider à expliquer le cours.'}</p>}
    <Button variant="primary" aria-haspopup="dialog" iconRight={<ChevronRight/>} onClick={()=>{update({});start(true);}}>
      {paused ? map ? 'Reprendre ma carte' : 'Reprendre l’oral' : map ? 'Lire ma carte à retenir' : 'Commencer l’oral'}
    </Button>
    <Button variant="ghost" size="sm" onClick={()=>complete(true)}>Je l’ai fait ailleurs</Button>
    <RevisionSheet title={title} open={active} onPause={pause} failed={failed}
      screen={map ? (masked ? 'mémoire' : 'carte') : item && !opened ? 'oral' : index + (answer === undefined ? '-question' : '-réponse')}>
      {map ? <>
        <div className="text-center font-semibold">{material.concept}</div>
        <ExamListen text={masked ? material.summary : [material.summary,material.example]} about="la carte"/>
        {!masked && <>
          <Illustration asset={material.asset}/>
          {art}
          <MemoryPanel item={memory}/>
        </>}
        {!masked && memory?.visual ? <details className="child-options">
          <summary>Relire la leçon</summary>
          {landmarks}
        </details> : landmarks}
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" icon={<Eye/>} onClick={()=>update({masked:!masked})}>{masked?'Revoir la carte':'Cacher la carte'}</Button>
          <Button variant="secondary" icon={<Check/>} onClick={()=>complete()}>J’ai fini ma carte</Button>
        </div>
      </> : item && !opened ? <>
        {art}
        <p className="font-semibold">{item.question.question}</p>
        <ExamListen language={stop?.questionLanguage} text={item.question.question} about="la question"/>
        <p>Essaie sans les choix. Tu peux répondre dans ta tête.</p>
        <VoiceButton language={language} label="Dicter ma réponse" size="md"
          onHeard={text=>{setCheckedIdea(undefined);setSpoken(text);update({idea:classifyIdea(text,item.question.answers,item.source)})}}/>
        {spoken && <p>Ton idée · {spoken}</p>}
        <Button variant="primary" onClick={()=>update({opened:true})}>Voir les propositions</Button>
      </> : <>
        <div aria-live="polite" className="space-y-2">
          <p className="text-sm font-semibold">{showCorrection ? 'Correction' : `Question ${index+1} sur ${prompts.length}`}</p>
          {art}
          {material.question && <p>{material.question}</p>}
          {!showCorrection && <p className="rounded-btn bg-surface p-3 font-semibold">{current.text}</p>}
          {spoken && !showCorrection && <p className="text-sm">Ton idée · {spoken}</p>}
          {answer===undefined && <ExamListen language={language} text={item?.question.answers[index].label ?? current.text} about="la proposition"/>}
          {answer===undefined ? current.correct===undefined ?
            <Button variant="primary" onClick={()=>respond(true)}>Vérifier avec mon cahier</Button> :
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" onClick={()=>respond(true)}>Vrai</Button>
              <Button variant="secondary" onClick={()=>respond(false)}>Piège</Button>
            </div> : <>
              {item ? !last ? <p>Choix gardé. On vérifie à la fin.</p> : <>
                <strong>{idea==='right' ? allCorrect ? 'Tu avais trouvé avant de voir les choix !' : 'Ta première réponse était juste. Revois le tri des propositions.'
                  : idea==='different' ? allCorrect ? 'Tu as trouvé en regardant les choix.' : 'Reprenons ta première idée et les choix.'
                  : idea==='unknown' ? allCorrect ? 'Ton tri est juste.' : 'Revois le tri des propositions.'
                  : allCorrect ? 'Bien vu !' : 'On reprend ensemble.'}</strong>
                {spoken && idea!=='right' && !checkedIdea?.suggestion && <p>Ton idée · {spoken}</p>}
                {idea==='unknown' && !checkedIdea?.suggestion && !check.pending && <p>Je n’ai vérifié que le tri. Compare ton idée à la réponse attendue.</p>}
                {idea==='different' && item.source==='echo-lecon-anglais-ferry-routine-6e-e1' &&
                  /^never[.!?]?$/iu.test(spoken.trim()) && <p>Never veut dire « jamais ». Usually veut dire « d’habitude ».</p>}
                <p>Réponse attendue · {item.question.answers.filter(a=>a.isCorrect).map(a=>a.label).join(' · ')}</p>
                {idea==='unknown' && spoken && check.available && !checkedIdea && !check.pending && <>
                  <p className="text-sm">Sans nom ni adresse. Si la relecture est autorisée, Codex recevra la question, la leçon et ta phrase.</p>
                  <Button variant="secondary" onClick={()=>check.submit(spoken,true)}>Vérifier ma phrase avec Codex</Button>
                </>}
                {check.pending && <PendingReview skip={check.skip}/>}
                {checkedIdea?.suggestion && <LessonFeedback answer={spoken} suggestion={checkedIdea.suggestion}
                  target={oral} onRevised={suggestion=>setCheckedIdea({suggestion})}/>}
                {checkedIdea?.notice && <p role="status">{checkedIdea.notice}</p>}
                {checkedIdea?.retryable && !check.pending && <Button onClick={()=>check.submit(spoken,true)}>Réessayer avec Codex</Button>}
                {item.question.answers.map((a,i)=>a.isCorrect!==picks[i] ?
                  <p key={i}>« {a.label} » {a.isCorrect ? 'était une bonne réponse.' : 'était un piège.'} {a.feedback}</p> : null)}
                {idea ? <details className="child-options">
                  <summary>Revoir la règle</summary>
                  <p>{material.summary}</p>
                </details> : <p>{material.summary}</p>}
              </> : <>
              {current.correct!==undefined && <strong>{answer===current.correct ? 'Bien vu ! ' : 'Regarde pourquoi. '}{current.correct?'C’est vrai.':'C’est un piège.'}</strong>}
              <p>{current.explanation}</p>
              <ExamListen text={current.explanation} about="la correction"/>
              </>}
              <Illustration asset={material.asset}/>
              {last ? <div className="flex flex-wrap gap-3">
                {item && <ExamListen partLanguages={item.question.answers.filter(a=>a.isCorrect).map(()=>language)}
                  text={[...item.question.answers.filter(a=>a.isCorrect).map(a=>a.label),material.summary]} about="la correction"/>}
                <Button variant="primary" disabled={check.pending} onClick={()=>complete()}>J’ai fini mon oral</Button>
              </div> :
                <Button variant="primary" onClick={move}>Question suivante</Button>}
            </>}
        </div>
      </>}
    </RevisionSheet>
  </section>;
}
