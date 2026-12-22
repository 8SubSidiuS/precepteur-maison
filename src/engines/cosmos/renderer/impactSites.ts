import sites from './jovianImpacts.json';

export type ImpactMoon = keyof typeof sites;
export type ImpactSite = (typeof sites.ganymede)[number];
export const isImpactMoon = (id: unknown): id is ImpactMoon => id === 'ganymede' || id === 'callisto';
export const impactSites = (id: ImpactMoon): readonly ImpactSite[] => sites[id];
export const impactName = (id: ImpactMoon) => (id === 'ganymede' ? 'Ganymède' : 'Callisto');

export const impactLookout = (id: ImpactMoon) =>
  impactSites(id).find((s) => s.id === (id === 'ganymede' ? 'teshub' : 'tindr'))!;
export interface ImpactVisit {
  site: string;
  offset?: number; // position along the central profile, as a percentage of the crater diameter
  view: 'globe' | 'basin' | 'ground' | 'jupiter';
  measuredOnly?: boolean;
  altitude: number; // kilometres above the local terrain
  bearing: number; // degrees clockwise from north, pointing towards the landmark
}
export function impactGlobe(id: ImpactMoon): ImpactVisit {
  return { site: sites[id][0].id, view: 'globe', altitude: 2, bearing: 90 };
}
export function validImpactVisit(id: ImpactMoon, value: unknown): value is ImpactVisit {
  const visit = value as ImpactVisit | undefined;
  return (
    !!visit &&
    (visit.measuredOnly === undefined || typeof visit.measuredOnly === 'boolean') &&
    sites[id].some((site) => site.id === visit.site) &&
    (['globe', 'basin', 'ground'].includes(visit.view) ||
      (visit.view === 'jupiter' && visit.site === impactLookout(id).id && (visit.offset ?? 0) === 0)) &&
    Number.isFinite(visit.altitude) &&
    visit.altitude >= 0.2 &&
    visit.altitude <= 30 &&
    (visit.offset === undefined ||
      (Number.isFinite(visit.offset) && visit.offset >= -50 && visit.offset <= 50)) &&
    Number.isFinite(visit.bearing) &&
    visit.bearing >= 0 &&
    visit.bearing <= 360
  );
}
export function readImpactVisit(id: ImpactMoon, params: URLSearchParams): ImpactVisit {
  const visit = {
    ...(params.get('grain-glace') === 'non' && { measuredOnly: true }),
    site: params.get('cratere'),
    view: params.get('vue-impact'),
    altitude: Number(params.get('alt-impact') ?? 2),
    bearing: Number(params.get('cap-impact') ?? 90),
    offset: Number(params.get('profil-impact') ?? 0),
  };
  return validImpactVisit(id, visit) ? visit : impactGlobe(id);
}
