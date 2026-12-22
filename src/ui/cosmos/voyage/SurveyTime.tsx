import { memo } from 'react';
import { planetariumUtcMs } from '@/engines/cosmos/labs/planetarium';

const date = new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', day: 'numeric', month: 'short' });
const clock = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});
export const surveyTenths = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format;

// Altitude and heading change at pointer frequency. Only the epoch
// changes the instrument clock, including when a bookmark is restored.
export const SurveyTime = memo(function SurveyTime({ day, dateOnly }: { day: number; dateOnly?: boolean }) {
  const utc = new Date(planetariumUtcMs(day));
  return <time dateTime={utc.toISOString()}>{(dateOnly ? date : clock).format(utc)} UTC</time>;
});
