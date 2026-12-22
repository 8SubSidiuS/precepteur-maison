import { frenchDayMonth, isIsoDay, localIsoDay } from '@/engines/daily-life/day-clock';
import { isIsoDateTime } from '@/stores/backupFormat';

/** Même date pour l'affichage et pour le tri, à la précision de la source. */
export function timeOf(iso?: string): number | undefined {
  if (isIsoDay(iso)) return Date.parse(iso + 'T00:00:00');
  return isIsoDateTime(iso) ? Date.parse(iso) : undefined;
}

export function addedDateText(kind: 'mission' | 'lesson', iso?: string) {
  const instant = timeOf(iso);
  if (!iso || instant === undefined) return undefined;
  const day = isIsoDay(iso) ? iso : localIsoDay(new Date(instant));
  return `${kind === 'lesson' ? 'Ajoutée' : 'Ajouté'} le ${frenchDayMonth(day)} ${day.slice(0, 4)}`;
}

export function AddedDate({ kind, iso }: { kind: 'mission' | 'lesson'; iso?: string }) {
  const text = addedDateText(kind, iso);
  return text ? <time className="block text-sm font-normal text-ink-soft" dateTime={iso}>{text}</time> : null;
}
