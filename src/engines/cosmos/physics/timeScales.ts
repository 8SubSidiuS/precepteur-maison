import { J2000_UNIX_MS, SECONDS_PER_DAY } from './constants';

const TT_MINUS_TAI_SEC = 32.184;

// Régime UTC à secondes entières depuis 1972. Dates d'effet à 00:00 UTC.
// Source IERS/USNO : https://maia.usno.navy.mil/ser7/tai-utc.dat
const OFFSETS: readonly [string, number][] = [
  ['1972-01-01', 10], ['1972-07-01', 11], ['1973-01-01', 12], ['1974-01-01', 13],
  ['1975-01-01', 14], ['1976-01-01', 15], ['1977-01-01', 16], ['1978-01-01', 17],
  ['1979-01-01', 18], ['1980-01-01', 19], ['1981-07-01', 20], ['1982-07-01', 21],
  ['1983-07-01', 22], ['1985-07-01', 23], ['1988-01-01', 24], ['1990-01-01', 25],
  ['1991-01-01', 26], ['1992-07-01', 27], ['1993-07-01', 28], ['1994-07-01', 29],
  ['1996-01-01', 30], ['1997-07-01', 31], ['1999-01-01', 32], ['2006-01-01', 33],
  ['2009-01-01', 34], ['2012-07-01', 35], ['2015-07-01', 36], ['2017-01-01', 37],
];
const transitions = OFFSETS.map(([date, offset], index) => {
  const utcMs = Date.parse(date + 'T00:00:00Z');
  return {
    utcMs,
    taiMs: utcMs + 1000 * offset,
    offset,
    leap: index > 0 && offset === OFFSETS[index - 1][1] + 1,
  };
}).reverse();

function tableOffset(ms: number, scale: 'utcMs' | 'taiMs'): number {
  const row = transitions.find((entry) => ms >= entry[scale]);
  if (!row) throw new RangeError('Avant 1972, fournir TAI − UTC pour la date considérée.');
  return row.offset;
}

/** TDB − TT au géocentre. USNO Circular 179, équation 2.6 (environ 10 µs, 1600–2200). */
export function computeTdbMinusTtSec(ttSecSinceJ2000: number): number {
  const t = ttSecSinceJ2000 / (36525 * SECONDS_PER_DAY);
  return 0.001657 * Math.sin(628.3076 * t + 6.2401)
    + 0.000022 * Math.sin(575.3385 * t + 4.2970)
    + 0.000014 * Math.sin(1256.6152 * t + 6.1969)
    + 0.000005 * Math.sin(606.9777 * t + 4.0212)
    + 0.000005 * Math.sin(52.9691 * t + 0.4444)
    + 0.000002 * Math.sin(21.3299 * t + 5.5431)
    + 0.000010 * t * Math.sin(628.3076 * t + 4.2490);
}

/** Une fenêtre sans saut peut fournir son propre TAI − UTC. Sinon utiliser la table IERS. */
export function utcIsoToTdbSec(utcIso: string, taiMinusUtcSec?: number): number {
  // ECMAScript Date ne représente pas :60. Parser la seconde précédente, puis avancer en TAI.
  const normalIso = utcIso.replace(/(T\d\d:\d\d:)60(?=[.Z+-]|$)/i, (_, prefix: string) => prefix + '59');
  const leapSecond = normalIso !== utcIso;
  // Une heure ISO fournie sans fuseau à cette API est en UTC, quelle que soit la machine.
  const needsZone = normalIso.includes('T') && !/(Z|[+-]\d\d:?\d\d)$/i.test(normalIso);
  const ms = Date.parse(needsZone ? normalIso + 'Z' : normalIso);
  if (!Number.isFinite(ms)) throw new RangeError(`Date UTC ISO invalide : "${utcIso}"`);
  const offset = taiMinusUtcSec ?? tableOffset(ms, 'utcMs');
  if (!Number.isFinite(offset)) throw new RangeError('TAI − UTC doit être fini.');
  if (leapSecond) {
    const nextSecondMs = Math.floor(ms / 1000) * 1000 + 1000;
    const valid = transitions.some((row) => row.leap && row.utcMs === nextSecondMs && row.offset === offset + 1);
    if (!valid) throw new RangeError(`Seconde intercalaire UTC invalide : "${utcIso}"`);
  }
  const ttSec = (ms - J2000_UNIX_MS) / 1000 + (leapSecond ? 1 : 0) + offset + TT_MINUS_TAI_SEC;
  return ttSec + computeTdbMinusTtSec(ttSec);
}

/** Milliseconde UTC la plus proche, y compris l’étiquette 23:59:60 lors d’un saut IERS. */
export function tdbSecToUtcIso(tdbSec: number, taiMinusUtcSec?: number): string {
  const ttSec = tdbSec - computeTdbMinusTtSec(tdbSec);
  const taiMs = Math.round(J2000_UNIX_MS + (ttSec - TT_MINUS_TAI_SEC) * 1000);
  if (!Number.isFinite(taiMs)) throw new RangeError('Instant TDB non fini.');
  const offset = taiMinusUtcSec ?? tableOffset(taiMs, 'taiMs');
  if (!Number.isFinite(offset)) throw new RangeError('TAI − UTC doit être fini.');
  const ms = taiMs - 1000 * offset;
  const leap = transitions.find((row) => row.leap && taiMs >= row.taiMs - 1000 && taiMs < row.taiMs);
  if (leap && offset === leap.offset - 1) {
    return new Date(ms - 1000).toISOString().replace(':59.', ':60.');
  }
  return new Date(ms).toISOString();
}
