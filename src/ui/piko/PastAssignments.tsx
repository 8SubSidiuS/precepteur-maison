'use client';

import { AddedDate } from '@/ui/AddedDate';
import { commitProgress, progressOwner } from '@/stores/commitProgress';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { addDaysToIsoDay, frenchDayMonth, isIsoDay, localIsoDay } from '@/engines/daily-life/day-clock';
import { usePrecepteurStore } from '@/stores/usePrecepteurStore';
import { activeChildStorageKey, refreshProgressBeforeDelivery } from '@/stores/childStorage';
import { unwrittenValue } from '@/stores/storageHealth';
import { CHILD_STORAGE_KEYS } from '@/stores/storageKeys';
import { revisionPlan, stopoverPlannedIsoDay } from '@/engines/daily-life/horizon-radar';
import { isReadableExam } from '@/ui/parents/lisible';
import { dayLoad, proposeWeek, type Proposal } from './week';
import { Button } from '@/ui/kit';
import type { PastHomework, useEveningPlan } from './plan';

/** Les pièces à joindre ne conditionnent jamais le temps libre. */
export function DrawingReminders({plan, parent = false}: {plan: ReturnType<typeof useEveningPlan>; parent?:boolean}) {
  const {drawings} = plan;
  const owner = progressOwner();
  const [failed, setFailed] = useState<string>();
  if (!drawings.length) return null;
  function row(item: typeof drawings[number]) {
    const text = <>{item.label} · {item.title}
      {item.due && <span className="block text-sm font-normal">
        {item.late ? 'À rendre le ' : 'Pour le '}{frenchDayMonth(item.due)}
      </span>}</>;
    return <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-btn bg-cap-soft px-4 py-2 font-semibold [overflow-wrap:anywhere]">
      {parent ? <p>{text}</p> : <Link className="tap w-full underline underline-offset-4" href={item.href} prefetch={false}>{text}</Link>}
      {parent && <Button variant="secondary" size="sm" onClick={()=>{
        const ok = commitProgress(owner, s=>{
          if (!s.ferryHoldMissions.some(m=>m.missionId === item.id && m.dueOnIso === item.due)) return;
          return {homeworkDecisions:{...s.homeworkDecisions,[item.id]:'handed-in'}};
        });
        setFailed(ok ? undefined : item.id);
      }}>Déjà rendu</Button>}
      {failed===item.id && <p role="alert">Votre choix n’a pas été enregistré. Réessayez sans quitter la page.</p>}
    </div>;
  }
  const first = drawings[0].urgent || (!plan.task && !drawings[0].late) ? drawings[0] : null;
  const others = drawings.slice(first ? 1 : 0);
  return <div className="space-y-2">
    {first && row(first)}
    {others.length > 0 && <details className="rounded-btn border border-line bg-surface px-3">
      <summary className="tap cursor-pointer py-3 font-semibold">{others[0].urgent ? 'Autres dessins urgents' :
        others.every(d=>d.late) ? 'Anciens dessins à vérifier' : 'Dessins à joindre'} ({others.length})</summary>
      <div className="space-y-2 pb-3">{others.map(row)}
        {parent && <p className="text-sm">Le choix « Déjà rendu » peut être annulé dans les devoirs rendus.</p>}</div>
    </details>}
  </div>;
}

function Assignment({ item, today, parent }: {item: PastHomework; today: string; parent: boolean}) {
  const [date, setDate] = useState('');
  const future = item.due && item.due > today ? item.due : undefined;
  const [failed, setFailed] = useState(false);
  const owner = progressOwner();
  const decisions = usePrecepteurStore(s => s.homeworkDecisions);
  function choose(decision?: string) {
    setFailed(!commitProgress(owner, s => {
      if (s.homeworkDecisions !== decisions || localIsoDay(new Date()) !== today) return;
      const homeworkDecisions = {...decisions};
      if (decision) homeworkDecisions[item.id] = decision;
      else delete homeworkDecisions[item.id];
      return {homeworkDecisions};
    }));
  }
  return <li className="space-y-2 py-3">
    <p className="break-words font-semibold">{parent ? item.title : <Link className="underline underline-offset-4" href={item.href}>{item.title}</Link>}
      <span className="font-normal"> · {item.decision === 'handed-in' ? 'Déjà rendu' :
        item.decision ? 'Prévu ensemble le ' + frenchDayMonth(item.decision) : future ? 'À organiser' : 'À rendre le ' + frenchDayMonth(item.due)}</span>
      <AddedDate kind="mission" iso={item.created} />
      {item.due && (item.decision || future) && <span className="block text-sm font-normal text-ink-soft">Date de rendu · {frenchDayMonth(item.due)}</span>}
    </p>
    {failed && <p role="alert">{parent ? 'Votre choix n’a pas été enregistré. Vérifiez la date du devoir, puis réessayez.'
      : 'Ton choix n’est pas enregistré. Regarde la date du devoir, puis réessaie.'}</p>}
    {item.decision ? parent && <Button size="sm" variant="secondary" onClick={() => choose()}>Annuler ce choix</Button> :
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="secondary" onClick={() => choose(today)}>À faire ce soir</Button>
        {parent && <>
          {!future && <Button size="sm" variant="secondary" onClick={() => choose('handed-in')}>Déjà rendu</Button>}
          <details className="min-w-0 max-w-full">
            <summary className="tap cursor-pointer py-3 font-medium">{future ? 'Prévoir pour plus tard' : 'Reprogrammer'}</summary>
            <div className="flex flex-wrap items-center gap-2 py-2">
              <label>Nouvelle date
                <input className="tap ml-1 max-w-full rounded-btn border border-line bg-surface px-2"
                  type="date" min={addDaysToIsoDay(today,1)} max={future} value={date} onChange={event=>setDate(event.target.value)} />
              </label>
              <Button size="sm" variant="primary" disabled={!isIsoDay(date) || date <= today || !!future && date > future} onClick={() => choose(date)}>Confirmer la date</Button>
            </div>
          </details>
        </>}
      </div>}
  </li>;
}

type Plan = ReturnType<typeof useEveningPlan>;

function WeekProposal({plan}: {plan: Plan}) {
  const [last, remember] = useState<Proposal[]>([]);
  const [failed, setFailed] = useState(false);
  const state = usePrecepteurStore.getState();
  const owner = activeChildStorageKey(CHILD_STORAGE_KEYS.progression);
  const exams = usePrecepteurStore(s=>s.horizonExams);
  const [choices,setChoices] = useState<Record<string,string>>({});
  const busy = [
    ...exams.filter(isReadableExam).flatMap(exam=>revisionPlan(exam).microStopovers.filter(s=>!s.completed)
      .map(s=>({day:stopoverPlannedIsoDay(exam,s),minutes:s.durationMinutes}))),
    ...plan.adjusted.map(i => ({day:i.decision,minutes:i.minutes})),
    ...plan.upcoming.map(i => ({day:i.mission.releaseOnIso,minutes:2*(i.progress.total-i.progress.done)+(i.progress.flashPassed?0:1)})),
    ...plan.flexible.filter(i => i.started && i.due).map(i => ({day:addDaysToIsoDay(i.due!, -1),minutes:i.minutes})),
  ];
  const days = Array.from({length:7},(_,i)=>addDaysToIsoDay(plan.today,i+1));
  const proposals = proposeWeek(plan.today, plan.flexible, busy).map(p=>{
    const choice = choices[p.id];
    return choice && days.includes(choice) && choice < p.due ? {...p,day:choice} : p;
  });
  const canUndo = last.length > 0 && last.every(p => plan.adjusted.some(i => i.id === p.id && i.decision === p.day));
  function apply(rows: Proposal[], undo = false) {
    setFailed(false);
    if (!owner || plan.stale || localIsoDay(new Date()) !== plan.today ||
        owner !== activeChildStorageKey(CHILD_STORAGE_KEYS.progression) || !refreshProgressBeforeDelivery()) return setFailed(true);
    const current = usePrecepteurStore.getState();
    if (current.horizonExams !== exams || current.homeworkDecisions !== state.homeworkDecisions ||
        current.ferryHoldMissions !== state.ferryHoldMissions || current.completedStepsMap !== state.completedStepsMap ||
        rows.some(p => current.homeworkDecisions[p.id] !== (undo ? p.day : undefined))) return setFailed(true);
    const homeworkDecisions = {...current.homeworkDecisions};
    for (const row of rows) {
      if (undo) delete homeworkDecisions[row.id];
      else homeworkDecisions[row.id] = row.day;
    }
    usePrecepteurStore.setState({ homeworkDecisions });
    if (owner !== activeChildStorageKey(CHILD_STORAGE_KEYS.progression)) return;
    if (unwrittenValue(owner) !== null) {
      usePrecepteurStore.setState({ homeworkDecisions: current.homeworkDecisions });
      return setFailed(true);
    }
    setChoices({});
    remember(undo ? [] : rows);
  }
  if (plan.stale) return null;
  return <>
    {proposals.length > 0 && <div className="my-3 space-y-3 rounded-btn bg-kelp-soft p-4">
      <h4 className="font-semibold">Répartir sur la semaine</h4>
      <p className="text-sm">Voici un jour proposé pour chaque devoir pas encore commencé et sans date choisie. Les devoirs urgents et les leçons ne changent pas.</p>
      <p className="text-sm">Les durées sont estimées et comptent les révisions prévues. Vous pouvez changer le jour de chaque devoir.</p>
      <ul className="flex flex-wrap gap-2" aria-label="Temps par jour">{days.map(day=>{
        const load = dayLoad(day,[...busy,...proposals]);
        if (!load.weight) return null;
        return <li key={day} className="rounded-btn bg-surface px-3 py-2 text-sm"><strong>{frenchDayMonth(day)}</strong>
          {load.minutes > 0 && ' · ≈ '+load.minutes+' min'}{load.unknown > 0 && ' · durée à préciser'}
        </li>;
      })}</ul>
      <ul className="divide-y divide-line">{proposals.map(item => <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
        <div className="min-w-0 break-words"><strong>{item.title}</strong>
          <span className="block text-sm text-ink-soft">{item.minutes ? '≈ '+item.minutes+' min' : 'Durée inconnue'} · À rendre le {frenchDayMonth(item.due)}</span>
        </div>
        <select className="tap rounded-btn border border-line bg-surface px-2" aria-label={'Jour de travail pour '+item.title}
          value={item.day} onChange={e=>setChoices({...choices,[item.id]:e.target.value})}>
          {days.filter(d=>d<item.due).map(d=><option key={d} value={d}>{frenchDayMonth(d)}</option>)}
        </select>
      </li>)}</ul>
      {plan.canPlan && <p className="text-sm font-semibold">Après confirmation, plus aucun travail ne sera prévu ce soir. Votre enfant pourra aussi inventer des réactions dans « L’île de Piko », son jeu d’animal virtuel. Les dates de rendu restent inchangées.</p>}
      <Button size="sm" onClick={() => apply(proposals)}>Confirmer la répartition</Button>
    </div>}
    {canUndo && <div className="my-3 space-y-2">
      <p role="status">Répartition enregistrée. Les dates de rendu sont inchangées.</p>
      <Button size="sm" variant="secondary" onClick={() => apply(last, true)}>Annuler la répartition</Button>
    </div>}
    {failed && <p role="alert">Les jours choisis n’ont pas été enregistrés. Les devoirs ont peut-être changé entre-temps. Rechargez la page, puis réessayez.</p>}
  </>;
}

export function PastAssignments({plan, parent = false}: {plan: ReturnType<typeof useEveningPlan>; parent?:boolean}) {
  const list = [...plan.older, ...plan.adjusted, ...(parent ? plan.flexible : [])];
  const section = useRef<HTMLDetailsElement>(null);
  const ready = parent && plan.loaded && !!plan.today && list.length > 0;
  useEffect(()=>{
    if (!ready) return;
    function open() {
      if (location.hash !== '#planning' || !section.current) return;
      section.current.open = true;
      section.current.scrollIntoView?.({block:'start'});
    }
    open();
    window.addEventListener('hashchange',open);
    return ()=>window.removeEventListener('hashchange',open);
  },[ready]);
  if (!plan.loaded || !plan.today || !list.length) return null;
  return <details ref={section} id={parent ? "planning" : undefined} className="scroll-mt-24 rounded-card border border-line bg-surface px-4">
    <summary className="tap cursor-pointer py-3 font-semibold">{parent && plan.flexible.length ? 'Organiser les devoirs (' + list.length + ')' : plan.older.length ? 'Anciens devoirs à vérifier (' + plan.older.length + ')' :
      'Devoirs rendus ou reprogrammés (' + plan.adjusted.length + ')'}</summary>
    <p className="text-sm text-ink-soft">{parent ? 'La date choisie sert à organiser vos soirées. Elle ne change ni la date de rendu ni les réponses.' :
      'Tu peux reprendre un devoir ce soir ou décider avec un adulte.'}</p>
    {parent && <WeekProposal plan={plan} key={activeChildStorageKey(CHILD_STORAGE_KEYS.progression) + plan.today}/>}
    {!parent && plan.adjusted.some(a => isIsoDay(a.decision) && a.decision > plan.today) &&
      <p className="pt-2 text-sm font-medium">Pour prendre de l’avance, ouvre le devoir de ton choix.</p>}
    <ul className="divide-y divide-line">{list.map(item=><Assignment key={JSON.stringify([progressOwner(),plan.today,item.id])} item={item} parent={parent} today={plan.today}/>)}</ul>
  </details>;
}
