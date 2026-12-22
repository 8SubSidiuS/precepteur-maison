/**
 * Formatage déterministe des dates UTC et locales (fuseau IANA du site) pour l'Observatoire cosmique.
 * Gère aussi les dates hors plage `Date` (ex. +10 milliards d'années pour le Groupe local) et
 * fournit un texte lisible pour `aria-valuetext` sur tous les curseurs temporels.
 */

/** Un nombre négatif se lit « −12 » avec le vrai signe moins, pas avec un trait d’union. */
export function withMinusSign(formatted: string): string {
  return formatted.replace(/(^|[^\p{L}\d])-(?=\d)/gu, '$1−');
}

/** « 1 juin » s’écrit « 1er juin ». Seul un jour suivi de son mois est touché. */
export function firstOrdinalFr(formatted: string): string {
  return formatted.replace(/(^|\s)1(?=\s\p{L})/u, '$11er');
}

/** Le jour seul, sans heure (« 11 août 2026 »). */
export function formatUtcDateFr(utcIso: string): string {
  const ms = Date.parse(utcIso);
  if (!Number.isFinite(ms)) return utcIso;
  return firstOrdinalFr(new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric',
  }).format(ms));
}

export function formatUtcDateTimeFr(utcIso: string): string {
  const ms = Date.parse(utcIso);
  if (!Number.isFinite(ms)) return utcIso;
  try {
    const fmt = new Intl.DateTimeFormat('fr-FR', {
      timeZone: 'UTC',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    return `${firstOrdinalFr(fmt.format(new Date(ms)))} UTC`;
  } catch {
    return `${utcIso.slice(0, 16).replace('T', ' ')} UTC`;
  }
}

export function formatSiteLocalDateTimeFr(utcIso: string, timeZone: string): string {
  const ms = Date.parse(utcIso);
  if (!Number.isFinite(ms)) return utcIso;
  try {
    const fmt = new Intl.DateTimeFormat('fr-FR', {
      timeZone,
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    return `${firstOrdinalFr(fmt.format(new Date(ms)))} (${timeZone === 'UTC' ? 'heure UTC' : 'heure locale'})`;
  } catch {
    return formatUtcDateTimeFr(utcIso);
  }
}

const spokenClocks = new Map<string, Intl.DateTimeFormat>();
function spokenClock(ms: number, timeZone: string) {
  let format = spokenClocks.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat('fr-FR', {
      timeZone, day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    });
    spokenClocks.set(timeZone, format);
  }
  const parts = format.formatToParts(ms);
  const part = (name: Intl.DateTimeFormatPartTypes) => parts.find(item => item.type === name)?.value;
  return { date: firstOrdinalFr(`${part('day')} ${part('month')} ${part('year')}`), time: `${part('hour')} h ${part('minute')}` };
}

/** L’heure dans la ville, à la minute la plus proche (« 19 h 33 »). */
export function formatSiteClockFr(utcIso: string, timeZone: string): string {
  const ms = Date.parse(utcIso);
  if (!Number.isFinite(ms)) return utcIso;
  return spokenClock(Math.round(ms / 60_000) * 60_000, timeZone).time;
}

/** Le jour et l’heure dans la ville, à la minute la plus proche (« 23 mai 2026 à 21 h 00 »). */
export function formatSiteDateClockFr(utcIso: string, timeZone: string): string {
  const ms = Date.parse(utcIso);
  if (!Number.isFinite(ms)) return utcIso;
  const local = spokenClock(Math.round(ms / 60_000) * 60_000, timeZone);
  return `${local.date} à ${local.time}`;
}

/** Include the local calendar day whenever the UTC and local clocks straddle midnight. */
export function formatAccessibleDateTimeFr(utcIso: string, timeZone: string): string {
  const ms = Date.parse(utcIso);
  if (!Number.isFinite(ms)) return utcIso;
  try {
    const utc = spokenClock(ms, 'UTC');
    const local = spokenClock(ms, timeZone);
    const localDay = local.date === utc.date ? '' : local.date + ' à ';
    return `${utc.date} à ${utc.time} UTC (${localDay}${local.time}${timeZone === 'UTC' ? '' : ', heure locale'})`;
  } catch {
    return formatUtcDateTimeFr(utcIso);
  }
}

/** Réserve 0 et 100 aux disques réellement vides ou pleins, même près d’un contact. */
export function formatDiscPercentFr(fraction: number, digits: 0 | 1 = 0): string {
  if (!Number.isFinite(fraction)) return 'indisponible';
  const percent = 100 * Math.max(0, Math.min(1, fraction));
  const formatted = percent.toFixed(digits);
  const unit = 10 ** -digits;
  const decimal = (value: number) => value.toFixed(digits).replace('.', ',');
  if (percent > 0 && Number(formatted) === 0) return `moins de ${decimal(unit)} %`;
  if (percent < 100 && Number(formatted) === 100) return `plus de ${decimal(100 - unit)} %`;
  return formatted.replace('.', ',') + ' %';
}

export function formatPhasePercentFr(fraction: number): string {
  return formatDiscPercentFr(fraction, 1);
}

/** Formate un instant UTC avec secondes exactes (utile pour les contacts C1..C4 d'une éclipse). */
export function formatUtcTimeWithSecFr(utcIso: string): string {
  const ms = Date.parse(utcIso);
  if (!Number.isFinite(ms)) return utcIso;
  try {
    const fmt = new Intl.DateTimeFormat('fr-FR', {
      timeZone: 'UTC',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    return `${fmt.format(new Date(ms))} UTC`;
  } catch {
    return `${utcIso.slice(11, 19)} UTC`;
  }
}

/** Formate date + heure avec secondes en UTC (ex. « 12 août 2026, 18:28:15 UTC »). */
export function formatUtcDateTimeWithSecFr(utcIso: string): string {
  const ms = Date.parse(utcIso);
  if (!Number.isFinite(ms)) return utcIso;
  try {
    const fmt = new Intl.DateTimeFormat('fr-FR', {
      timeZone: 'UTC',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    return `${firstOrdinalFr(fmt.format(new Date(ms)))} UTC`;
  } catch {
    return `${utcIso.slice(0, 19).replace('T', ' ')} UTC`;
  }
}

/** « variante-3 » reste l’identifiant enregistré ; à l’écran, l’enfant lit « Réglage nº 3 ». */
export function formatBranchNameFr(branchId: string): string {
  const number = /^variante-(\d+)$/.exec(branchId)?.[1];
  return number ? `Réglage nº ${number}` : 'Réglage';
}

/** Formate une durée en secondes (ex. `107,5 s` ou `1 h 05 min`). */
export function formatDurationSecFr(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return 'indisponible';
  if (seconds < 180) {
    return `${seconds.toFixed(1).replace('.', ',')} s`;
  }
  const totalMin = Math.round(seconds / 60);
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hours === 0) return `${mins} min`;
  return `${hours} h ${String(mins).padStart(2, '0')} min`;
}

/** Formate l'obscuration surfacique f ∈ [0, 1] en pourcentage (ex. `92,1 %`, `100,0 %`). */
export function formatObscurationPercentFr(fraction: number): string {
  return formatDiscPercentFr(fraction, 1);
}

/** Formate la magnitude d'éclipse (grandeur sans unité, distincte de l'obscuration surfacique). */
export function formatEclipseMagnitudeFr(magnitude: number): string {
  if (!Number.isFinite(magnitude) || magnitude <= 0) return '0,000';
  return magnitude.toFixed(3).replace('.', ',');
}

/** Formate l'irradiance directe hors atmosphère en W/m². */
export function formatIrradianceFr(irradianceWPerM2: number): string {
  if (!Number.isFinite(irradianceWPerM2) || irradianceWPerM2 <= 0) return '0,0 W/m²';
  if (irradianceWPerM2 >= 100) {
    return `${Math.round(irradianceWPerM2).toLocaleString('fr-FR')} W/m²`;
  }
  return `${irradianceWPerM2.toFixed(1).replace('.', ',')} W/m²`;
}

/** Formate une distance en kilomètres (ex. `384 400 km`). */
export function formatDistanceKmFr(meters: number): string {
  if (!Number.isFinite(meters)) return 'indisponible';
  return `${Math.round(meters / 1000).toLocaleString('fr-FR')} km`;
}

/** Formate un angle en degrés avec signe optionnel (ex. `+5,1°` ou `0,0°`). */
export function formatAngleDegFr(deg: number, digits = 1, signed = false): string {
  if (!Number.isFinite(deg)) return 'indisponible';
  const prefix = signed && deg > 0 ? '+' : '';
  return withMinusSign(`${prefix}${deg.toFixed(digits).replace('.', ',')}°`);
}
