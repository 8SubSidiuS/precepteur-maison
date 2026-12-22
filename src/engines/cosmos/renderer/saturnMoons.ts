import { orbitReader } from './moonOrbit';
import { AU_METERS } from '../physics/constants';
import { add3, cross3, scale3 } from '../physics/ephemeris';
import { equatorialToEcliptic } from '../physics/frames';
import { planetariumEpochAtUtcDay } from '../labs/planetarium';
import titanGrid from './titan-horizons.json';
import enceladusGrid from './enceladus-horizons.json';
import { saturnSites, type ShapedMoonId, type SaturnMoonId } from './saturnSites';
import tethysGrid from './tethys-horizons.json';
import rheaGrid from './rhea-horizons.json';
import iapetusGrid from './iapetus-horizons.json';
import dioneGrid from './dione-horizons.json';
import mimasGrid from './mimas-horizons.json';

export const iceRadius = 254000 / AU_METERS,
  polarRatio = 248.3 / 254;
const rad = Math.PI / 180;
export const enceladusOffset = orbitReader(enceladusGrid),
  mimasOffset = orbitReader(mimasGrid);
// IAU rotational elements and Saturn nutation arguments from NAIF pck00011.
const offsets = {
  mimas: mimasOffset,
  tethys: orbitReader(tethysGrid),
  dione: orbitReader(dioneGrid),
  rhea: orbitReader(rheaGrid),
  iapetus: orbitReader(iapetusGrid),
};
const titanOffset=orbitReader(titanGrid);
const spin = {
  titan: [186.5855,22.5769768],
  mimas: [333.46, 381.994555],
  enceladus: [6.32, 262.7318996],
  tethys: [8.95, 190.6979085],
  dione: [357.6, 131.5349316],
  rhea: [235.16, 79.6900478],
  iapetus: [355.2, 4.5379572],
};
function axes(tdb: number, id: SaturnMoonId) {
  const century = tdb / 36525;
  const s3 = (177.4 - 36505.5 * century) * rad,
    s4 = (300 - 7225.9 * century) * rad,
    s5 = (316.45 + 506.2 * century) * rad;
  let ra = 40.66 - 0.036 * century,
    dec = 83.52 - 0.004 * century;
  let phase = spin[id][0] + spin[id][1] * tdb;
  if (id === 'titan') {
    ra=39.4827; dec=83.4279;
  } else if (id === 'mimas') {
    ra += 13.56 * Math.sin(s3);
    dec -= 1.53 * Math.cos(s3);
    phase -= 13.48 * Math.sin(s3) + 44.85 * Math.sin(s5);
  } else if (id === 'iapetus') {
    ra = 318.16 - 3.949 * century;
    dec = 75.03 - 1.143 * century;
  } else if (id === 'rhea') {
    const s6 = (345.20 - 1016.3 * century) * rad;
    ra = 40.38 - .036 * century + 3.10 * Math.sin(s6);
    dec = 83.55 - .004 * century - .35 * Math.cos(s6);
    phase -= 3.08 * Math.sin(s6);
  } else if (id === 'tethys') {
    ra += 9.66 * Math.sin(s4);
    dec -= 1.09 * Math.cos(s4);
    phase += -9.6 * Math.sin(s4) + 2.23 * Math.sin(s5);
  }
  const a = ra * rad,
    d = dec * rad,
    w = (phase % 360) * rad;
  const north = equatorialToEcliptic([
    Math.cos(a) * Math.cos(d),
    Math.sin(a) * Math.cos(d),
    Math.sin(d),
  ]);
  const node = equatorialToEcliptic([-Math.sin(a), Math.cos(a), 0]);
  const zero = add3(scale3(node, Math.cos(w)), scale3(cross3(north, node), Math.sin(w)));
  return { north, zero, east: cross3(north, zero) };
}
export function enceladusState(day: number) {
  const tdb = planetariumEpochAtUtcDay(day) / 86400;
  return {
    id: 'enceladus' as const,
    offset: enceladusOffset(tdb),
    radius: iceRadius,
    flattening: polarRatio,
    ...axes(tdb, 'enceladus'),
  };
}
export function shapedMoonState(id: ShapedMoonId, day: number) {
  const tdb = planetariumEpochAtUtcDay(day) / 86400,
    site = saturnSites[id];
  return {
    id,
    offset: offsets[id](tdb),
    radius: (site.equatorKm * 1000) / AU_METERS,
    flattening: site.polarKm / site.equatorKm,
    ...axes(tdb, id),
  };
}
export function titanState(day: number) {
  const tdb = planetariumEpochAtUtcDay(day)/86400;
  return {id:'titan' as const, offset:titanOffset(tdb), radius:2575150/AU_METERS,
    flattening:2574.47/2575.15, ...axes(tdb,'titan')};
}
export function saturnMoons(day: number) {
  return [
    enceladusState(day),
    shapedMoonState('mimas', day),
    shapedMoonState('tethys', day),
    shapedMoonState('dione', day),
    shapedMoonState('rhea', day),
    titanState(day),
    shapedMoonState('iapetus', day),
  ];
}
