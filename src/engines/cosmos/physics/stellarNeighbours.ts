// Adopted photospheric radii and effective temperatures, rounded to the precision
// needed for a visual model. Binary geometry comes from the astrometric orbits.
export const stellarNeighbours = {
  'alpha-centauri-a': {
    name: 'Alpha Centauri A',
    hip: 71683,
    radiusSolar: 1.2175,
    temperatureK: 5790,
    source: 'https://arxiv.org/abs/2104.10086',
  },
  'alpha-centauri-b': {
    name: 'Alpha Centauri B',
    hip: 71681,
    radiusSolar: 0.8591,
    temperatureK: 5230,
    source: 'https://arxiv.org/abs/2104.10086',
  },
  'sirius-a': {
    name: 'Sirius A',
    hip: 32349,
    radiusSolar: 1.713,
    temperatureK: 9850,
    source: 'https://doi.org/10.1071/AS10010',
  },
  'sirius-b': {
    name: 'Sirius B',
    hip: null,
    radiusSolar: 0.008098,
    temperatureK: 25369,
    source: 'https://arxiv.org/abs/1703.10625',
  },
  arcturus: {
    name: 'Arcturus',
    hip: 69673,
    radiusSolar: 25.4,
    temperatureK: 4286,
    source: 'https://doi.org/10.1088/0004-637X/743/2/135',
  },
} as const;
export type StarStop = keyof typeof stellarNeighbours;
export const starStops = Object.keys(stellarNeighbours) as StarStop[];
export function isStar(id: string): id is StarStop {
  return Object.hasOwn(stellarNeighbours, id);
}

export function starForHip(hip: number) {
  return starStops.find((id) => stellarNeighbours[id].hip === hip);
}
