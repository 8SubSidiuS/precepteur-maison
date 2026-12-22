import { eclipseTimeline } from './eclipseTimeline';
import type { SolarEclipseContactTable, WorldSnapshot } from '@/engines/cosmos/types';

export const passageStops = [0, 30, 60, 90, 120] as const;

/** Presentation time expands the short central phase. Each image still has a real UTC instant. */
export function solarPassage(table: SolarEclipseContactTable | null, window: WorldSnapshot['validWindow']) {
  if (!table?.max) return null;
  const maximum = Date.parse(table.max.utcIso);
  const start = Math.max(Date.parse(window.startUtcIso), table.c1 ? Date.parse(table.c1.utcIso) - 300_000 : -Infinity);
  const end = Math.min(Date.parse(window.endUtcIso), table.c4 ? Date.parse(table.c4.utcIso) + 300_000 : Infinity);
  if (!(start < end)) return null;
  const anchors = [{ frame: 0, time: start }];
  if (table.c2 && Date.parse(table.c2.utcIso) > start && Date.parse(table.c2.utcIso) < maximum)
    anchors.push({ frame: 50, time: Date.parse(table.c2.utcIso) });
  if (maximum > start && maximum < end) anchors.push({ frame: 60, time: maximum });
  if (table.c3 && Date.parse(table.c3.utcIso) > maximum && Date.parse(table.c3.utcIso) < end)
    anchors.push({ frame: 70, time: Date.parse(table.c3.utcIso) });
  anchors.push({ frame: 120, time: end });

  return eclipseTimeline(anchors, maximum);
}
