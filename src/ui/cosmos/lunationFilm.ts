import type { LunarCalendarPhaseKey } from '@/engines/cosmos/types';
import { filmEnd } from './SkyPlayback';

const principalKeys = ['new-moon', 'first-quarter', 'full-moon', 'last-quarter'] as const;
const interval = filmEnd / 4;
export const lunarStops = [0, 15, 30, 45, 60, 75, 90, 105, filmEnd] as const;

/** Each intermediate stop is an example midway between two measured events. */
export function lunationFilm(phases: readonly { phaseKey: LunarCalendarPhaseKey; utcIso: string }[], nextNewMoon?: string) {
  if (!nextNewMoon) return null;
  const events = [...principalKeys.map(key => phases.find(p => p.phaseKey === key)?.utcIso), nextNewMoon];
  const times = events.map(date => date ? Date.parse(date) : NaN);
  if (times.some((time, i) => !Number.isFinite(time) || (i > 0 && time <= times[i - 1]))) return null;
  return {
    start: times[0], end: times[4],
    instantAt(frame: number) {
      const i = Math.min(3, Math.floor(frame / interval));
      return Math.round(times[i] + (frame / interval - i) * (times[i + 1] - times[i]));
    },
    frameAt(time: number) {
      // The world clock converts through TDB, which can round UTC by a millisecond.
      const i = times.findIndex(value => value >= time - 2);
      if (i < 0) return filmEnd;
      if (i === 0 || Math.abs(time - times[i]) <= 2) return i * interval;
      const frame = interval * (i - 1 + (time - times[i - 1]) / (times[i] - times[i - 1]));
      const stop = Math.round(frame / 15) * 15;
      return Math.abs(frame - stop) < 1e-6 ? stop : frame;
    },
  };
}
