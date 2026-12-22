import { dateAtPlanetariumDay, planetariumDayAtDate, planetariumDays } from './planetarium';

export function flightMinute(day: number) {
  return Math.round(day * 1440) % 1440;
}
export function utcDial(day: number) {
  const minute = flightMinute(day);
  return [Math.floor(minute / 60), minute % 60].map((n) => String(n).padStart(2, '0')).join(':');
}
export function flightTimestamp(day: number) {
  return dateAtPlanetariumDay(day) + (flightMinute(day) ? 'T' + utcDial(day) + 'Z' : '');
}
export function readFlightTimestamp(stamp: string | null) {
  if (!stamp) return null;
  const match = /^(\d{4}-\d{2}-\d{2})(?:T([01]\d|2[0-3]):([0-5]\d)Z)?$/.exec(stamp);
  if (!match) return null;
  const date = planetariumDayAtDate(match[1]);
  if (date === null) return null;
  const day = date + (Number(match[2] || 0) * 60 + Number(match[3] || 0)) / 1440;
  return day <= planetariumDays ? day : null;
}
