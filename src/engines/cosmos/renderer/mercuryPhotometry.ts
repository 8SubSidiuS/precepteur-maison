import model from './mercury-reflectance.json';

// The low-degree harmonic field modulates broad terrain brightness. The disc
// renderer supplies the fine relief, incidence, emission angle and cast shadows.
export function mercuryReflectance(width: number, height: number) {
  const terms = 2 * model.order + 1;
  const bytes = Uint8Array.from(atob(model.coefficients), (ch) => ch.charCodeAt(0));
  const table = new DataView(bytes.buffer);
  const waves = new Float64Array(width * terms);
  for (let x = 0; x < width; x++) {
    const lon = 2 * Math.PI * ((x + 0.5) / width - 0.5),
      start = x * terms;
    waves[start] = 1;
    for (let m = 1; m <= model.order; m++) {
      waves[start + 2 * m - 1] = Math.cos(m * lon);
      waves[start + 2 * m] = Math.sin(m * lon);
    }
  }
  const rgb = new Uint8ClampedArray(width * height * 3),
    row = new Float64Array(terms);
  for (let y = 0; y < height; y++) {
    const v = ((y + 0.5) / height) * (model.rows - 1),
      top = Math.floor(v),
      f = v - top;
    for (let k = 0; k < terms; k++) {
      const i = 2 * (top * terms + k);
      row[k] = ((1 - f) * table.getInt16(i, true) + f * table.getInt16(i + 2 * terms, true)) / 10000;
    }
    for (let x = 0; x < width; x++) {
      let contrast = 0;
      for (let k = 0; k < terms; k++) contrast += row[k] * waves[x * terms + k];
      // The archive is an eight-bit relative brightness product at 750 nm.
      // The neutral normalization, colour and contrast gain are modeled.
      const tone = 255 * (0.16 * Math.max(0.45, 1 + 0.39 * contrast)) ** (1 / 2.2);
      const i = 3 * (y * width + x);
      rgb[i] = tone * 1.026;
      rgb[i + 1] = tone;
      rgb[i + 2] = tone * 0.965;
    }
  }
  return rgb;
}

// A fixed one-stop exposure for dark terrain. Irradiance scales with the
// solid angle of the Sun relative to the mean Mercury–Sun distance.
export function mercurySolarGain(sunAngularRadius?:number) {
  const reference=.00465047/.3871;
  return 2*((sunAngularRadius && sunAngularRadius>0 ? Math.sin(sunAngularRadius) : reference)/reference)**2;
}
export const mdisFilters=[430,480,560,630,750] as const;
export function mdisReading(field:Uint8Array,longitude:number,latitude:number) {
  const col=((Math.floor((longitude+180)/360*1024)%1024)+1024)%1024;
  const row=Math.min(511,Math.max(0,Math.floor((90-latitude)/180*512)));
  const start=(row*1024+col)*5;
  if(!field[start])return null;
  return mdisFilters.map((_,i)=>.4*(field[start+i]/255)**2);
}
