import { addDaysToIsoDay, isIsoDay } from '@/engines/daily-life/day-clock';
import type { PastHomework } from './plan';

export type BusySlot = string | { day?: string; minutes?: number } | undefined;
export function dayLoad(day:string, entries:BusySlot[]) {
  const values = entries.flatMap(row=>typeof row==='string' ? row===day ? [undefined] : [] : row?.day===day ? [row.minutes] : []);
  const minutes = values.reduce<number>((sum,m)=>sum+(m ?? 0),0);
  const unknown = values.filter(m=>m===undefined).length;
  return { minutes, unknown, weight:minutes + 5*unknown };
}

export type Proposal = PastHomework & { day: string; due: string };

/** Les devoirs déjà disponibles, à partir de demain. En cas d'égalité, garder
 * la première date libre. Un jour manqué n'est jamais reporté tout seul. */
export function proposeWeek(today: string, flexible: PastHomework[], busy: BusySlot[]): Proposal[] {
  if (!isIsoDay(today)) return [];
  const days = Array.from({length: 7}, (_, i) => addDaysToIsoDay(today, i + 1));
  const load = new Map(days.map(day => [day, dayLoad(day,busy).weight]));
  const result: Proposal[] = [];
  for (const item of [...flexible].sort((a,b) => (a.due ?? '').localeCompare(b.due ?? '') || (b.minutes ?? 5)-(a.minutes ?? 5))) {
    const { due } = item;
    if (item.started || item.previousChoice || item.decision || !isIsoDay(due)) continue;
    const available = days.filter(d => d < due);
    if (!available.length) continue;
    const day = available.reduce((best,d) => load.get(d)! < load.get(best)! ? d : best);
    result.push({ ...item, day, due });
    load.set(day, load.get(day)! + (item.minutes ?? 5));
  }
  return result.sort((a,b) => a.day.localeCompare(b.day));
}
