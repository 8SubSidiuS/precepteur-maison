import { AstroTime, BaryState, Body, SearchMoonPhase } from 'astronomy-engine';
import type { EphemerisDataset, EphemerisBodyTable, EarthOrientationSample } from '../types';
import { AU_METERS, DEG_TO_RAD, SECONDS_PER_DAY } from './constants';
import { mat3ColumnsToUnitQuat, trueOfDateToGcrs } from './ephemeris';
import { greenwichApparentSiderealDegrees } from './daylight';
import { computeTdbMinusTtSec, utcIsoToTdbSec } from './timeScales';

const dayMs = 86400000;
const cadenceSec = 6 * 3600;

export function lunationStartDay(instant: number) {
  const newMoon = SearchMoonPhase(0, new Date(instant), -32);
  if (!newMoon) throw new Error('Nouvelle Lune introuvable.');
  return Math.floor(newMoon.date.getTime() / dayMs) - 1;
}

/** Supply offline barycentric states to the same light-time, WGS84 and lunar
 * surface model as the archived Horizons scenes. UT1 ≈ UTC for the live sky. */
export function currentLunation(startDay: number): EphemerisDataset {
  const orientation: EarthOrientationSample[] = [];
  const bodies: Record<string, EphemerisBodyTable> = {};
  const objects = [['sun', Body.Sun, 10], ['earth', Body.Earth, 399], ['moon', Body.Moon, 301]] as const;
  const states = objects.map(() => [] as Array<EphemerisBodyTable['samples'][number]>);
  for (let step = 0; step <= 33 * 4; step++) {
    const utc = startDay * dayMs + step * cadenceSec * 1000;
    const tdbSec = utcIsoToTdbSec(new Date(utc).toISOString());
    const ttSec = tdbSec - computeTdbMinusTtSec(tdbSec);
    const time = AstroTime.FromTerrestrialTime(ttSec / SECONDS_PER_DAY);
    objects.forEach(([, body], i) => {
      const v = BaryState(body, time);
      const speed = AU_METERS / SECONDS_PER_DAY;
      states[i].push({ tdbSec, posM: [v.x * AU_METERS, v.y * AU_METERS, v.z * AU_METERS],
        velMPerS: [v.vx * speed, v.vy * speed, v.vz * speed] });
    });
    const angle = greenwichApparentSiderealDegrees(utc, tdbSec) * DEG_TO_RAD;
    const c = Math.cos(angle), s = Math.sin(angle);
    let q = mat3ColumnsToUnitQuat(trueOfDateToGcrs([c,s,0], tdbSec),
      trueOfDateToGcrs([-s,c,0], tdbSec), trueOfDateToGcrs([0,0,1], tdbSec));
    const prev = orientation.at(-1)?.itrsToGcrs;
    if (prev && q.reduce((sum, v, i) => sum + v * prev[i], 0) < 0) q = [-q[0], -q[1], -q[2], -q[3]];
    const deltaT = ttSec - (utc - Date.UTC(2000, 0, 1, 12)) / 1000;
    orientation.push({ tdbSec, itrsToGcrs: q, ut1MinusUtcSec: 0, deltaTSec: deltaT });
  }
  objects.forEach(([bodyId, , naifId], i) => { bodies[bodyId] = { bodyId, naifId, cadenceSec, samples: states[i] }; });
  const first = orientation[0], last = orientation[orientation.length - 1];
  return {
    schemaVersion: 'cosmos-ephemeris/1.0', datasetId: 'lunaison-' + startDay, version: 'astronomy-engine-2.1.19',
    ephemerisSource: 'Astronomy Engine', frame: 'ICRF-SSB', timeScale: 'TDB',
    epochIso: '2000-01-01T11:58:55.816Z', epochJdTdb: 2451545,
    validStartTdbSec: first.tdbSec, validEndTdbSec: last.tdbSec,
    displayStartTdbSec: first.tdbSec + 3600, displayEndTdbSec: last.tdbSec,
    taiMinusUtcSec: Math.round(first.deltaTSec - 32.184), nominalDeltaTSec: first.deltaTSec,
    bodies, earthOrientation: { cadenceSec, convention: 'ITRS vers GCRS, UT1 ≈ UTC', samples: orientation },
    provenance: { source: 'Astronomy Engine', version: '2.1.19', originalUnit: 'AU, AU/day', url: 'https://github.com/cosinekitty/astronomy', license: 'MIT' },
  };
}
