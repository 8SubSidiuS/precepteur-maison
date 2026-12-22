import { mapBounds, mapSymbol, type StudyMap } from './schema';

const areas = { france: 'France métropolitaine', europe: 'Europe', world: 'Monde', mediterranean: 'Bassin méditerranéen' };
export const symbolNames = { circle: 'Cercle', triangle: 'Triangle', square: 'Carré', diamond: 'Losange' };

export function mapFrame(base: StudyMap['base']) {
  const [west, south, east, north] = mapBounds[base];
  const cos = Math.cos(((north + south) * Math.PI) / 360);
  const scale = Math.min(356 / ((east - west) * cos), 216 / (north - south));
  const width = (east - west) * cos * scale;
  const height = (north - south) * scale;
  return { left: 180 - width / 2, top: 110 - height / 2, width, height, west, north, xScale: cos * scale, yScale: scale };
}

export function mapMarkers(map: StudyMap) {
  const frame = mapFrame(map.base);
  return map.places.map(place => ({
    label: place.label,
    x: frame.left + (place.lon - frame.west) * frame.xScale,
    y: frame.top + (frame.north - place.lat) * frame.yScale,
  }));
}

export function nearbyMapMarkers(map: StudyMap) {
  const pins = mapMarkers(map);
  // The largest marks extend seven units from their centre, plus a one-unit outline.
  return pins.flatMap((pin, i) => pins.slice(i + 1)
    .filter(other => Math.hypot(pin.x - other.x, pin.y - other.y) < 16)
    .map(other => [pin.label, other.label]));
}

function orderedPlaces(places: StudyMap['places'], axis: 'lat' | 'lon') {
  const sorted = [...places].sort((a, b) => axis === 'lat' ? b.lat - a.lat : a.lon - b.lon);
  const groups: string[][] = [];
  sorted.forEach((place, index) => {
    if (!index || place[axis] !== sorted[index - 1][axis]) groups.push([]);
    groups[groups.length - 1].push(place.label);
  });
  return groups;
}

export function mapReadings(map: StudyMap) {
  const symbols = mapSymbol.options.flatMap(symbol => {
    const meaning = map.legend?.[symbol];
    return meaning ? [{ symbol, name: symbolNames[symbol], meaning }] : [];
  });
  return {
    ...(map.regions && {regions:map.regions.map((r,i)=>String.fromCharCode(65+i)+' · '+r.label+' · '+r.meaning)}),
    ...(map.flows && {flows:map.flows.map((f,i)=>(i+1)+'. '+f.from+' vers '+f.to+' · '+f.meaning)}),
    area: areas[map.base],
    reading_method: 'Sur cette carte, le nord est en haut, le sud en bas, l’ouest à gauche et l’est à droite. ' +
      (symbols.length ? 'La légende explique la forme placée sur chaque lieu.' : 'Chaque point marque un lieu.'),
    legend: map.places.map(({ label, symbol }, i) => ({ pin: i + 1, label, ...(symbol && { symbol }) })),
    symbols,
    north_to_south: orderedPlaces(map.places, 'lat'),
    west_to_east: orderedPlaces(map.places, 'lon'),
  };
}
