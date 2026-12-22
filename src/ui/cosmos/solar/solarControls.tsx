import { useId, type ReactNode } from 'react';
import { de } from '@/ui/text';
import { withMinusSign } from '../formatTime';

export function formatSolarNumber(value: number, maximumFractionDigits = 1) {
  return withMinusSign(value.toLocaleString('fr-FR', { maximumFractionDigits }));
}

/** Un rayon moyen, arrondi à ce que l’on en sait vraiment : « environ 69 900 km ». */
export function formatBodyRadius(km: number) {
  const step = km >= 10_000 ? 100 : km >= 100 ? 1 : 0.1;
  return `environ ${formatSolarNumber(Math.round(km / step) * step, 1)} km`;
}

/** Un tour sur soi-même : « environ 9 h 55 min », puis en jours au-delà de deux jours. */
export function formatSpinPeriod(seconds: number) {
  const minutes = Math.round(seconds / 60);
  if (minutes >= 48 * 60) {
    const days = seconds / 86_400;
    return `environ ${formatSolarNumber(days, days >= 100 ? 0 : 1)} jours`;
  }
  const rest = minutes % 60;
  return `environ ${Math.floor(minutes / 60)} h${rest ? ` ${String(rest).padStart(2, '0')} min` : ''}`;
}

export function formatCapsuleAltitude(heightM: number) {
  if (heightM > 0 && heightM < 1) return 'moins de 1 m';
  return heightM < 10000 ? formatSolarNumber(heightM, 0) + ' m' : formatSolarNumber(heightM / 1000, 1) + ' km';
}

/** « de Montréal », « d’Alger », « du Havre ». Devant un H, on garde « de » (« de Hong Kong »). */
export function ofCity(name: string) {
  const article = /^(Le|Les) (.+)$/.exec(name);
  if (article) return (article[1] === 'Le' ? 'du ' : 'des ') + article[2];
  return /^h/i.test(name) ? 'de ' + name : de(name);
}

/** « à Montréal », « au Havre », et « À Montréal » ou « Au Havre » en début de phrase. */
export function atCity(name: string, startsSentence = false) {
  const article = /^(Le|Les) (.+)$/.exec(name);
  const place = article ? (article[1] === 'Le' ? 'au ' : 'aux ') + article[2] : 'à ' + name;
  return startsSentence ? place[0].toUpperCase() + place.slice(1) : place;
}

export function inSolarRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

export function solarDraftKey(lab: string, guided: boolean, exercise: boolean) {
  return `cosmos/solaire/v1/${lab}/${exercise ? 'guide/comparaison' : guided ? 'guide/pratique' : 'libre'}`;
}

export function SolarSlider({ label, value, min, max, step = 1, unit, digits, hint, onChange }: {
  label: string; value: number; min: number; max: number; step?: number;
  unit: string; digits?: number; hint?: string; onChange: (value: number) => void;
}) {
  const hintId = useId();
  const readout = `${formatSolarNumber(value, digits)} ${unit}`;
  return (
    <label className="grid gap-1 text-sm">
      <span className="flex justify-between gap-2">
        <span>{label}</span>
        <span className="font-semibold tabular-nums">{readout}</span>
      </span>
      <input aria-label={label} aria-valuetext={readout} aria-describedby={hint ? hintId : undefined} className="min-h-11 w-full cursor-pointer accent-cyan-400" type="range"
        value={value} min={min} max={max} step={step} onChange={(event) => onChange(event.currentTarget.valueAsNumber)} />
      {hint && <span id={hintId} className="leading-snug opacity-85">{hint}</span>}
    </label>
  );
}

export function SolarPreset({ children, onClick, pressed }: {
  children: ReactNode; onClick: () => void; pressed?: boolean;
}) {
  return (
    <button type="button" aria-pressed={pressed} onClick={onClick}
      className="min-h-11 rounded-lg border border-slate-600 bg-slate-900 px-3 py-2 text-sm font-medium text-slate-100 hover:bg-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400 aria-pressed:border-cyan-400">
      {children}
    </button>
  );
}

export interface SolarLabProps {
  guided?: boolean;
  exercise?: boolean;
  onManipulate?: () => void;
}
