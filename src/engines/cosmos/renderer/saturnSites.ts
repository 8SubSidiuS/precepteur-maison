export const saturnSites = {
  iapetus: {
    name: 'Japet', crater: 'Turgis', feature: 14488, latitude: 16.9, westLongitude: 28.4,
    diameterKm: 580, equatorKm: 745.7, polarKm: 712.1, periodDays: 79.3215,
  },
  mimas: {
    name: 'Mimas',
    crater: 'Herschel',
    feature: 2478,
    latitude: -1.38,
    westLongitude: 111.76,
    diameterKm: 139,
    equatorKm: 202.25,
    polarKm: 190.6,
    periodDays: 0.9424,
  },
  tethys: {
    name: 'Téthys',
    crater: 'Odysseus',
    feature: 4406,
    latitude: 32.82,
    westLongitude: 128.89,
    diameterKm: 445,
    equatorKm: 533.35,
    polarKm: 526.3,
    periodDays: 1.888,
  },
  rhea: {
    name: 'Rhéa', crater: 'Mamaldi', feature: 14751, latitude: 14, westLongitude: 184,
    diameterKm: 480, equatorKm: 764.05, polarKm: 762.4, periodDays: 4.518,
  },
  dione: {
    name: 'Dioné',
    crater: 'Evander',
    feature: 14353,
    latitude: -57,
    westLongitude: 145,
    diameterKm: 350,
    equatorKm: 562.35,
    polarKm: 559.6,
    periodDays: 2.737,
  },
} as const;
export type ShapedMoonId = keyof typeof saturnSites;
export type SaturnMoonId = ShapedMoonId | 'enceladus' | 'titan';
export function isShapedMoon(id: unknown): id is ShapedMoonId {
  return typeof id === 'string' && Object.hasOwn(saturnSites, id);
}
export function isSaturnMoon(id: unknown): id is SaturnMoonId {
  return id === 'titan' || id === 'enceladus' || isShapedMoon(id);
}
export const saturnMoonName = (id: SaturnMoonId) =>
  id === 'titan' ? 'Titan' : id === 'enceladus' ? 'Encelade' : saturnSites[id].name;

// Centre on the Cassini basemap used by Hirata (2016). The IAU gazetteer
// records a slightly different centre for Inktomi in its control network.
export const inktomi = {crater:'Inktomi',feature:14671,latitude:-11.89,westLongitude:112.23,diameterKm:49.55};
export type RheaVisit = {site:'mamaldi'|'inktomi'; view:'globe'|'crater'|'rim'|'rayons'; angle:number; band?:'absorption'; trackKm?:number; heightKm?:number};
export const inktomiFlight = {defaultHeight:96, minHeight:12, maxHeight:180, length:160} as const;
export const rheaGlobe: RheaVisit = {site:'mamaldi',view:'globe',angle:0};
export const validRidgeLongitude = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 140 && value <= 170;
export function readRidgeLongitude(params: URLSearchParams) {
  const raw = params.get('crete-japet');
  const longitude = raw?.trim() ? Number(raw) : null;
  return validRidgeLongitude(longitude) ? longitude : null;
}
export const iapetusCrossingLength = 500;
export const iapetusCrossingHeight = {min:4, max:170, initial:78} as const;
export type IapetusRoute = {view:'ridge';position:number} | {view:'boundary';position:number;heightKm?:number};
export const validIapetusHeight = (value:unknown): value is number =>
  typeof value==='number' && Number.isInteger(value) && value>=iapetusCrossingHeight.min && value<=iapetusCrossingHeight.max;
export const validCrossingKm = (km:unknown): km is number =>
  typeof km==='number' && Number.isInteger(km) && km>=0 && km<=iapetusCrossingLength;
export function readIapetusRoute(params:URLSearchParams): IapetusRoute|null {
  const raw=params.get('traversee-japet');
  if(raw?.trim() && validCrossingKm(Number(raw))){
    const height=params.get('alt-japet');
    return {view:'boundary',position:Number(raw),...(height?.trim() && validIapetusHeight(Number(height)) ? {heightKm:Number(height)} : {})};
  }
  const west=readRidgeLongitude(params);
  return west===null ? null : {view:'ridge',position:west};
}
export function validRheaVisit(v: unknown): v is RheaVisit {
  const p=v as Partial<RheaVisit>|null;
  return !!p && (p.site==='mamaldi'||p.site==='inktomi') && (p.view==='globe'||p.view==='crater'||p.view==='rim'||(p.view==='rayons' && p.site==='inktomi'))
    && (p.band===undefined || p.band==='absorption')
    && (p.trackKm===undefined || (p.view==='rayons' && Number.isInteger(p.trackKm) && p.trackKm>=0 && p.trackKm<=inktomiFlight.length))
    && (p.heightKm===undefined || (p.view==='rayons' && Number.isInteger(p.heightKm) && p.heightKm>=inktomiFlight.minHeight && p.heightKm<=inktomiFlight.maxHeight))
    && typeof p.angle==='number' && Number.isFinite(p.angle) && Math.abs(p.angle)<=180;
}
export function readRheaVisit(params: URLSearchParams): RheaVisit {
  const q={site:params.get('site-rhea'),view:params.get('vue-rhea'),angle:Number(params.get('angle-rhea')??0)};
  const band=params.get('bande-rhea')==='absorption'?'absorption':undefined;
  const visit: RheaVisit = {...(validRheaVisit(q)?q:rheaGlobe), ...(band && {band})};
  if(visit.view==='rayons'){
    const track=params.get('piste-rhea'), height=params.get('alt-rhea');
    if(track?.trim() && validRheaVisit({...visit,trackKm:Number(track)}))visit.trackKm=Number(track);
    if(height?.trim() && validRheaVisit({...visit,heightKm:Number(height)}))visit.heightKm=Number(height);
  }
  return visit;
}
