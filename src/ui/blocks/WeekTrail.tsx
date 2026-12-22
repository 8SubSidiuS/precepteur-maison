'use client';

/**
 * Série bienveillante : les jours travaillés de la semaine s'allument.
 * Rien ne s'éteint, rien ne se perd, le repos fait partie du plan (objectif de trois jours par semaine).
 */

import { useState } from 'react';
import { useProfileStore } from '@/stores/useProfileStore';
import { cn } from '@/ui/cn';

const DAYS = ['L', 'Ma', 'Me', 'J', 'V', 'S', 'D'];
const WEEKLY_GOAL = 3;

function isoDay(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function WeekTrail({ consulter = false }: { consulter?: boolean }) {
  const [choisi, choisir] = useState<string>();
  const workedDays = useProfileStore((s) => s.workedDays);
  const today = new Date();
  const todayIso = isoDay(today);
  const monday = new Date(today);
  monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  const week = DAYS.map((label, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    const iso = isoDay(d);
    return { label, iso, date: d, worked: iso <= todayIso && workedDays.includes(iso), isToday: iso === todayIso };
  });
  const jour = week.find(d => d.iso === choisi) ?? week.find(d => d.isToday)!;
  const dateLisible = (d: Date) => d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  const count = week.filter((d) => d.worked).length;

  return (
    <div className="space-y-4">
      {consulter ? <div className="moi-semaine">
        <div className="moi-calendrier" aria-hidden="true">
          <img alt="" src="/illustrations/gouache-v1/moi-semaine.webp" width={840} height={420} />
          <span key={jour.iso}><small>{jour.date.toLocaleDateString('fr-FR', { weekday: 'long' })}</small>
            <b>{jour.date.getDate()}</b><small>{jour.date.toLocaleDateString('fr-FR', { month: 'long' })}</small></span>
        </div>
        <div className="min-w-0 space-y-2">
          <div className="moi-jours" role="group" aria-label="Choisir un jour de la semaine">
            {week.map(d => <button key={d.iso} type="button" aria-pressed={d.iso === jour.iso}
              aria-current={d.isToday ? 'date' : undefined} aria-label={dateLisible(d.date)}
              data-travaille={d.worked} onClick={() => choisir(d.iso)}>{d.date.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '')}</button>)}
          </div>
          <p aria-live="polite" className="text-sm text-ink"><strong>{dateLisible(jour.date)}</strong> · {jour.worked
            ? 'Tu as travaillé ce jour-là.' : jour.iso > todayIso ? 'Ce jour est à venir.' : 'Aucune activité enregistrée.'}</p>
        </div>
      </div> : <div className="flex items-center justify-between gap-3">
        {/* Pastilles de 2,25 rem au plus, qui rétrécissent (en restant rondes) sur écran étroit. */}
        <div
          className="grid min-w-0 grid-cols-[repeat(7,minmax(0,2.25rem))] gap-1.5"
          role="img"
          aria-label={`${count} ${count > 1 ? 'jours travaillés' : 'jour travaillé'} cette semaine`}
        >
          {week.map((day, i) => (
            <span
              key={i}
              className={cn(
                'flex aspect-square items-center justify-center rounded-full border-2 text-[0.78rem] font-bold',
                day.worked ? 'border-transparent bg-wax text-on-wax' : 'border-line text-ink-faint',
                day.isToday && !day.worked && 'border-accent text-ink'
              )}
            >
              {day.label}
            </span>
          ))}
        </div>
      </div>}
      <p className="text-[0.92rem] text-ink-soft">
        {count >= WEEKLY_GOAL
          ? `Tu as travaillé ${count} jours cette semaine. L’objectif était de ${WEEKLY_GOAL} jours : bravo !`
          : count === 0
            ? 'Les jours où tu travailles ici se colorient.'
            : `Tu as travaillé ${count} jour${count > 1 ? 's' : ''} cette semaine.`}
      </p>
    </div>
  );
}
