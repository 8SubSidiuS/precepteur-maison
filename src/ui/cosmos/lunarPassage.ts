import type { LunarEclipseContactTable } from '@/engines/cosmos/types';
import { eclipseTimeline } from './eclipseTimeline';

export function lunarPassage(table: LunarEclipseContactTable | null, start: number, end: number) {
  if (!table?.max || !(start < end)) return null;
  const maximum = Date.parse(table.max.utcIso);
  // Stop inside each phase, when there is something to see. At first contact the covered area is zero.
  const times = [start];
  function midpoint(first?: string, last?: string) {
    if (first && last) times.push((Date.parse(first) + Date.parse(last)) / 2);
  }
  midpoint(table.p1?.utcIso, table.u1?.utcIso);
  midpoint(table.u1?.utcIso, table.u2?.utcIso ?? table.max.utcIso);
  times.push(maximum);
  midpoint(table.u3?.utcIso ?? table.max.utcIso, table.u4?.utcIso);
  midpoint(table.u4?.utcIso, table.p4?.utcIso);
  times.push(end);
  const ordered = [...new Set(times.filter(time => time >= start && time <= end))].sort((a,b) => a-b);
  const anchors = ordered.map((time,i) => ({ time, frame: Math.round(120*i/(ordered.length-1)) }));
  return { ...eclipseTimeline(anchors, maximum), stops: anchors.map(anchor => anchor.frame) };
}
