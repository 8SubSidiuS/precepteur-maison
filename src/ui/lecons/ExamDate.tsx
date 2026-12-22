'use client';

import { sameExamTopic, type ExamTopic } from '@/engines/daily-life/exam-subject';
import { CalendarDays, Check, Minus, Plus } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { addDaysToIsoDay } from '@/engines/daily-life/day-clock';
import { examDays, HORIZON_MAX_DAYS, remainingRevisionDates, type UpcomingExamHorizonItem } from '@/engines/daily-life/horizon-radar';
import { progressOwner } from '@/stores/commitProgress';
import { changeExamDate } from '@/stores/examDates';
import { Button } from '@/ui/kit';
import { isReadableExam } from '@/ui/parents/lisible';
import { isoDayLabel } from '@/ui/parents/format';
import { useToday } from '@/ui/parents/useToday';
import { STAGE_LABEL, inDaysPhrase } from './radar';

/** Une nouvelle saisie ne doit jamais déplacer silencieusement le premier homonyme. */
export function useExamChoice(exams:UpcomingExamHorizonItem[], identity:ExamTopic|undefined, onMove:(date:string)=>void) {
  const matches = identity && Array.isArray(exams) ? exams.filter(e=>isReadableExam(e) && sameExamTopic(e,identity)) : [];
  const signature = JSON.stringify(matches.map(e=>[e.examId,e.examDateIso]));
  const [picked,pick] = useState<{id:string;signature:string}>();
  const id = picked?.signature===signature ? picked.id : '';
  const previous = matches.find(e=>e.examId===id);
  const name = useId();
  return {
    previous, choice: id==='new' ? 'new' as const : previous,
    needsChoice: matches.length>0 && !id,
    reset:()=>pick(undefined),
    options: matches.length>0 && <fieldset className="min-w-0 space-y-1 rounded-btn border border-line bg-cap-soft p-3 text-ink">
      <legend className="font-semibold">Il y a déjà un contrôle sur ce sujet</legend>
      {matches.map((e,i)=><label key={e.examId} className="tap flex items-center gap-2">
        <input type="radio" name={name} checked={id===e.examId}
          onChange={()=>{pick({id:e.examId,signature}); onMove(e.examDateIso);}} />
        <span>Déplacer le contrôle du {isoDayLabel(e.examDateIso)} {e.examDateIso.slice(0,4)}
          {matches.length>1 && ' (n° '+(i+1)+')'}</span>
      </label>)}
      <label className="tap flex items-center gap-2">
        <input type="radio" name={name} checked={id==='new'} onChange={()=>pick({id:'new',signature})} />
        Ajouter un autre contrôle
      </label>
      <p className="text-sm">Quand on déplace un contrôle, les révisions déjà cochées le restent.</p>
    </fieldset>
  };
}

type Props = {today:string | null; date:string; exam?:UpcomingExamHorizonItem};

export function RevisionPreview({today,date,exam}:Props) {
  if (!today || !examDays(today,date)) return null;
  const steps = remainingRevisionDates(today,date,exam);
  return <div className="space-y-1.5 rounded-btn bg-kelp-soft px-3 py-2.5 text-sm text-ink" aria-live="polite">
    <strong>{steps.length ? 'Révisions prévues' : 'Les révisions prévues sont déjà faites.'}</strong>
    {steps.length>0 && <ul className="space-y-1">
      {steps.map(({stage,day})=><li className="flex flex-wrap gap-x-2" key={stage}>
        <time dateTime={day} className="min-w-24 font-semibold">{day===today ? 'Aujourd’hui' : isoDayLabel(day,'short')}</time>
        <span>{STAGE_LABEL[stage]}</span>
      </li>)}
    </ul>}
    {exam?.microStopovers.some(step=>step.completed) && <p>Les révisions déjà cochées restent cochées.</p>}
  </div>;
}

const shortcuts = [[1,'Demain'],[3,'Dans 3 jours'],[7,'Dans 1 semaine']] as const;

export function ExamDateField({today,date,exam,onChange,stepper=false}:Props & {onChange:(date:string)=>void;stepper?:boolean}) {
  const id = useId();
  const days = examDays(today,date);
  const choose = (offset:number) => { if (today) onChange(addDaysToIsoDay(today,offset)); };
  const last = today ? addDaysToIsoDay(today,HORIZON_MAX_DAYS) : undefined;
  const error = !today || !last || (stepper && !date) ? '' : !date ? 'Il manque la date du contrôle.' : !days ? 'La date doit être entre demain et le ' +
    isoDayLabel(last) + ' ' + last.slice(0,4) + '.' : '';
  return <div className="min-w-0 space-y-2">
    <label htmlFor={id} className="block font-semibold text-ink">{exam ? 'Nouvelle date du contrôle' : 'Date du contrôle'}</label>
    <div className="flex flex-wrap items-center gap-2">
      <input id={id} type="date" required value={date} disabled={!today}
        min={today ? addDaysToIsoDay(today,1) : undefined} max={last}
        onChange={event=>onChange(event.target.value)} aria-invalid={!!error} aria-describedby={id+'-day'}
        className="tap block min-w-0 max-w-full flex-1 basis-40 rounded-btn border-2 border-line bg-surface px-3 text-base font-semibold text-ink"/>
      {stepper && !!days && <div className="flex gap-2">
        <button type="button" className="tap grid size-11 place-items-center rounded-btn border border-line bg-raised disabled:opacity-40"
          aria-label="Un jour de moins" disabled={!days || days<=1} onClick={()=>days && choose(days-1)}><Minus aria-hidden className="size-5"/></button>
        <button type="button" className="tap grid size-11 place-items-center rounded-btn border border-line bg-raised disabled:opacity-40"
          aria-label="Un jour de plus" disabled={!days || days>=HORIZON_MAX_DAYS} onClick={()=>days && choose(days+1)}><Plus aria-hidden className="size-5"/></button>
      </div>}
    </div>
    <p id={id+'-day'} role={error ? 'alert' : 'status'} className={stepper && !date ? 'sr-only' : 'text-sm font-medium text-ink'}>
      {error || (!date ? 'Choisis un jour dans le calendrier ou utilise un bouton ci-dessous.' : days && <time dateTime={date}>{isoDayLabel(date)} · {inDaysPhrase(days)}</time>)}
    </p>
    <div className="flex flex-wrap gap-2" role="group" aria-label="C’est dans combien de jours ?">
      {shortcuts.map(([offset,label])=><button type="button" key={offset} disabled={!today}
        className="tap cursor-pointer rounded-chip border border-line bg-surface px-3 text-sm font-medium aria-pressed:border-kelp aria-pressed:bg-kelp-soft"
        aria-pressed={days===offset} onClick={()=>choose(offset)}>{label}</button>)}
    </div>
    <RevisionPreview today={today} date={date} exam={exam}/>
  </div>;
}

function Editor({exam,close}:{exam:UpcomingExamHorizonItem;close:(saved?:string)=>void}) {
  const {todayIso,refresh} = useToday();
  const form = useRef<HTMLFormElement>(null);
  const ready = !!todayIso;
  useEffect(() => {
    if (ready) form.current?.querySelector('input')?.focus();
  }, [ready]);
  const [original] = useState(exam);
  const [owner] = useState(progressOwner);
  const [date,setDate] = useState(exam.examDateIso);
  const [failed,setFailed] = useState(false);
  const conflict = original.examDateIso!==exam.examDateIso || original.examId!==exam.examId || owner!==progressOwner();
  const valid = !conflict && !!examDays(todayIso,date) && date!==original.examDateIso;
  return <form ref={form} className="space-y-3 rounded-btn border border-line bg-bg p-3" aria-label={'Déplacer le contrôle · '+exam.topicTitleFr}
    onKeyDown={event=>{if(event.key==='Escape') close();}}
    onSubmit={event=>{
      event.preventDefault();
      if (!valid || refresh()!==todayIso) return;
      if (changeExamDate(owner,original,date)) close(date);
      else setFailed(true);
    }}>
    <ExamDateField today={todayIso} date={date} exam={exam} onChange={next=>{setDate(next);setFailed(false);}}/>
    {conflict ? <p role="alert">La date de ce contrôle vient de changer sur un autre appareil ou dans un autre onglet. Il faut toucher « Annuler », puis vérifier la date affichée.</p> :
      failed && <p role="alert">La nouvelle date n’est pas enregistrée. L’ancienne date est gardée. Il faut réessayer sans quitter la page.</p>}
    <div className="flex flex-wrap gap-2">
      <Button type="submit" size="sm" variant="primary" icon={<Check/>} disabled={!valid}>Enregistrer la date</Button>
      <Button type="button" size="sm" variant="ghost" onClick={()=>close()}>Annuler</Button>
    </div>
  </form>;
}

export function ChangeExamDate({exam,onSaved}:{exam:UpcomingExamHorizonItem;onSaved?:()=>void}) {
  const [editing,setEditing] = useState(false);
  const [saved,setSaved] = useState<string>();
  const trigger = useRef<HTMLButtonElement>(null);
  function close(date?:string) {
    setEditing(false);
    setSaved(date);
    if (date) onSaved?.();
    requestAnimationFrame(()=>trigger.current?.focus());
  }
  return <div className="min-w-0">
    {editing ? <Editor exam={exam} close={close}/> :
      <button ref={trigger} type="button" onClick={()=>{setSaved(undefined);setEditing(true);}}
        className="tap inline-flex cursor-pointer items-center gap-2 rounded-btn text-sm font-semibold text-accent-deep underline underline-offset-4">
        <CalendarDays aria-hidden className="size-4"/>Modifier la date
      </button>}
    <p role="status" className="text-sm font-medium text-ink empty:sr-only">
      {saved && saved===exam.examDateIso && 'Contrôle prévu le '+isoDayLabel(saved)+'. Les révisions sont mises à jour.'}
    </p>
  </div>;
}
