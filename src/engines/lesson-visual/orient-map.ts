import base from './orient-basemap.json';
import { escapeSvg } from './drawing';
import type { Place } from './lab-recipe';

// Natural Earth, public domain: 1:50m modern coastline and 1:10m river centerlines,
// including the Rosetta and Damietta distributaries and the Shatt al-Arab.
// Extent: 26.5–51° E, 23–39° N. Green areas are schematic study regions.
export const mapLabels: Record<Place, string> = {
  mediterranee: 'la mer Méditerranée',
  egypte: 'l’Égypte',
  nil: 'le Nil',
  mer_rouge: 'la mer Rouge',
  euphrate: 'l’Euphrate',
  mesopotamie: 'la Mésopotamie',
  tigre: 'le Tigre',
};

export const mapShortNames: Record<Place, string> = {
  mediterranee: 'Mer Méditerranée',
  egypte: 'Égypte',
  nil: 'Le Nil',
  mer_rouge: 'Mer Rouge',
  euphrate: 'Euphrate',
  mesopotamie: 'Mésopotamie',
  tigre: 'Le Tigre',
};

const labelOffsets: Record<Place, readonly [number, number]> = {
  mediterranee: [24, 32],
  egypte: [6, 31],
  nil: [0, 31],
  mer_rouge: [6, 30],
  euphrate: [0, 31],
  mesopotamie: [0, -32],
  tigre: [54, 0],
};

export const mapPins = Object.keys(mapLabels) as Place[];
export const marker = (id: Place) => base.markers[id];
export const pinNumber = (id: Place) => mapPins.indexOf(id) + 1;
export const displayedMapPlaces = (places: readonly Place[]): readonly Place[] =>
  places.length === 1 ? [places[0], places[0] === 'egypte' ? 'mesopotamie' : 'egypte'] : places;

function drawPin(id: Place, solved: boolean, highlighted = false) {
  const [x, y] = marker(id);
  const anchors: Partial<Record<Place, readonly number[]>> = base.anchors;
  const tip = anchors[id];
  const leader = tip
    ? `<path d="M${x},${y} L${tip[0]},${tip[1]}" stroke="#2d443d" stroke-width="2"/><circle cx="${tip[0]}" cy="${tip[1]}" r="3" fill="#21394a"/>`
    : '';
  const circleFill = solved ? '#226950' : highlighted ? '#ffe38a' : '#fffdf4';
  const strokeWidth = highlighted ? 3 : 2.4;
  const symbol = solved
    ? `<path d="M${x - 6},${y + 0.5} L${x - 1.5},${y + 5} L${x + 6.5},${y - 4.5}" fill="none" stroke="white" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>`
    : `<text x="${x}" y="${y + 6}" font-family="sans-serif" font-weight="bold" font-size="18" text-anchor="middle" fill="#21394a">${pinNumber(id)}</text>`;
  let nameBadge = '';
  if (solved) {
    const text = mapShortNames[id];
    const [dx, dy] = labelOffsets[id];
    const lx = x + dx, ly = y + dy;
    const width = Math.max(58, Math.round(text.length * 8.4 + 18));
    nameBadge =
      `<rect x="${lx - width / 2}" y="${ly - 12}" width="${width}" height="24" rx="7" fill="#fffef9" stroke="#226950" stroke-width="1.8"/>` +
      `<text x="${lx}" y="${ly + 4.5}" font-family="sans-serif" font-weight="700" font-size="13.5" text-anchor="middle" fill="#163a2c">${escapeSvg(text)}</text>`;
  }
  return leader + `<circle cx="${x}" cy="${y}" r="17" fill="${circleFill}" stroke="#21394a" stroke-width="${strokeWidth}"/>` + symbol + nameBadge;
}

function placeHighlight(place: Place | null) {
  if (!place) return '';
  if (place === 'egypte' || place === 'mesopotamie') {
    return `<path data-place="${place}" clip-path="url(#shore)" d="${base.regions[place]}" fill="#88b678" stroke="#326847" stroke-width="2.8"/>`;
  }
  if (place === 'mediterranee' || place === 'mer_rouge') {
    const [x, y] = marker(place);
    return `<circle data-place="${place}" cx="${x}" cy="${y}" r="24" fill="none" stroke="#246b91" stroke-width="3"/>`;
  }
  const channels = place === 'nil' ? [base.rivers.nil, base.rivers.rosette, base.rivers.damiette] : [base.rivers[place]];
  const paths = channels.map(d => `<path d="${d}"/>`).join('');
  return `<g data-place="${place}" fill="none" stroke-linecap="round" stroke-linejoin="round"><g stroke="#fff9dc" stroke-width="8">${paths}</g><g stroke="#075777" stroke-width="4.5">${paths}</g></g>`;
}

export function mapDrawing(solved: readonly Place[], activePlaces: readonly Place[] = mapPins, wrongChoice: Place | null = null, observed: Place | null = null) {
  const regions = Object.values(base.regions).map(d => `<path d="${d}" fill="#b0c68b"/>`).join('');
  const rivers = Object.values(base.rivers).map(d => `<path d="${d}"/>`).join('');
  const visiblePins = activePlaces.length > 0 ? activePlaces : mapPins;
  // Draw unsolved pins first and solved pins last so name badges always sit cleanly on top.
  const orderedPins = [...visiblePins].sort((a, b) => Number(solved.includes(a)) - Number(solved.includes(b)));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="500" height="384" viewBox="0 0 500 384">
    <rect width="500" height="384" fill="#b9dded"/>
    <defs><path id="land" fill-rule="evenodd" d="${base.land}"/><clipPath id="shore"><use href="#land" clip-rule="evenodd"/></clipPath></defs>
    <use href="#land" fill="#f2dfb5" stroke="#596e6c" stroke-width="1.3"/>
    <g clip-path="url(#shore)">${regions}</g>
    ${observed === 'egypte' || observed === 'mesopotamie' ? placeHighlight(observed) : ''}
    <g fill="none" stroke="#1f638d" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round">${rivers}</g>
    ${observed !== 'egypte' && observed !== 'mesopotamie' ? placeHighlight(observed) : ''}
    <rect x="10" y="6" width="32" height="46" rx="7" fill="#fffef9" opacity=".88"/>
    <path d="M26 46V24l-4.5 8m4.5-8 4.5 8" stroke="#21394a" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    <text x="26" y="19" text-anchor="middle" fill="#21394a" font-family="sans-serif" font-weight="700" font-size="13">N</text>
    ${orderedPins.map(id => drawPin(id, solved.includes(id), wrongChoice === id)).join('')}
  </svg>`;
}
