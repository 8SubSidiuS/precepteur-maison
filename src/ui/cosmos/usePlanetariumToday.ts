import { planetariumDayAtDate, planetariumDays, planetariumStart } from '@/engines/cosmos/labs/planetarium';
import { calendarDate, useDeviceClock, useLocalObserver } from './localObserver';

export function usePlanetariumToday() {
  const now = useDeviceClock();
  const { clockZone } = useLocalObserver(true);
  if (now === null) return null;
  const date = calendarDate(now, clockZone);
  const measured = planetariumDayAtDate(date);
  return { day: measured ?? (date < planetariumStart ? 0 : planetariumDays),
    notice: measured === null ? 'Cette carte ne va pas jusqu’à aujourd’hui. Elle montre la date la plus proche.' : null };
}
