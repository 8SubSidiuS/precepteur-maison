const hourMs = 3_600_000;
const formatters = new Map<string, Intl.DateTimeFormat>();

/** Civil time and offset at one UTC instant, including fractional-hour zones and clock changes. */
export function localClock(ms: number, timeZone: string) {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('fr-FR', {
      timeZone, hourCycle: 'h23', hour: '2-digit', minute: '2-digit',
      day: 'numeric', month: 'long', year: 'numeric', timeZoneName: 'longOffset',
    });
    formatters.set(timeZone, formatter);
  }
  const parts = formatter.formatToParts(ms);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(p => p.type === type)?.value ?? '';
  const day = part('day');
  const offset = part('timeZoneName');
  const match = offset.replace('−', '-').match(/([+-])(\d{2}):(\d{2})/);
  const minutes = match ? (match[1] === '-' ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3])) : 0;
  return { hour: Number(part('hour')), minute: Number(part('minute')), time: part('hour') + ' h ' + part('minute'),
    date: (day === '1' ? '1er' : day) + ' ' + part('month'), year: part('year'), offset, minutes };
}

/** First instant of a civil date in the observation range (2000–2099). Midnight can repeat,
 * be skipped, or an entire date can be absent, as in Pacific/Apia on 2011-12-30. */
export function localDateStart(date: string, timeZone: string): number | null {
  const midnight = Date.parse(date + 'T00:00:00Z');
  let lo = midnight - 36 * hourMs, hi = midnight + 36 * hourMs;
  const offsets = [localClock(lo, timeZone).minutes, localClock(hi, timeZone).minutes];
  for (const offset of offsets.sort((a, b) => b - a)) {
    const utc = midnight - offset * 60_000;
    if (localClock(utc, timeZone).minutes === offset) return utc;
  }
  const calendar = new Intl.DateTimeFormat('sv-SE', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
  while (hi - lo > 1) {
    const mid = Math.floor((hi + lo) / 2);
    if (calendar.format(mid) < date) lo = mid;
    else hi = mid;
  }
  return calendar.format(hi) === date ? hi : null;
}
