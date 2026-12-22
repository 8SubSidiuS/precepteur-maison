import { adamsRadiusKm, fraterniteLongitude, type ArcSurvey } from "../physics/neptuneRings";
import { getPlanetariumState, planetariumDays } from "../labs/planetarium";
import type { Vec3 } from "../types";
import { AU_METERS } from "../physics/constants";
import {
  add3,
  cross3,
  dot3,
  normalize3,
  scale3,
  sub3,
} from "../physics/ephemeris";
import {
  planetAxes,
  type FlightWorld,
  type ObserverPose,
} from "./planetFlight";
import { ribbonHeightKm, ribbonLongitude } from "./neptuneRibbons";
import { vortexTarget, vortexWest } from "./neptuneVortex";
import vortex from "./neptune-vortex.json";
import tracks from "./neptune-ribbons.json";

export const neptuneViews = {
  anneaux: "Voir les anneaux",
  adams: "Survoler l’anneau Adams",
  survol: "Survoler les nuages",
  profil: "Raser les nuages",
  verticale: "Voir d’en haut",
  vortex: "Grande Tache sombre",
  cirrus: "Nuages clairs de la tache",
} as const;
export type NeptuneView = keyof typeof neptuneViews;
export const isVortexView = (view: NeptuneView | undefined) =>
  view === "vortex" || view === "cirrus";
export const isNeptuneRingView = (view?: NeptuneView) => view === "anneaux" || view === "adams";
export const neptuneLimits = (view: NeptuneView) =>
  view === "anneaux" ? ([20000, 150000] as const) : view === "adams" ? ([1000, 26000] as const) : view === "vortex" ? ([6000, 45000] as const) : ([45, 1400] as const);
export type NeptuneVisit = {
  view: NeptuneView;
  altitude: number;
  track: number;
  contrast?: 3;
  survey?: ArcSurvey;
  natural?: true;
};
export const neptuneVisitKeys = [
  "vue-neptune",
  "alt-neptune",
  "trajet-neptune",
  "contraste-neptune",
  "arcs-neptune",
  "gain-anneaux",
] as const;
export const neptuneHeights: Record<NeptuneView, number> = {
  anneaux: 68000,
  adams: 12000,
  survol: 250,
  profil: 80,
  verticale: 850,
  vortex: 21000,
  cirrus: 420,
};
export const defaultNeptuneVisit: NeptuneVisit = {
  view: "survol",
  altitude: 250,
  track: 0,
};
export function validNeptuneVisit(v: unknown): v is NeptuneVisit {
  const s = v as Partial<NeptuneVisit> | null;
  if (!s || !s.view || !Object.hasOwn(neptuneViews, s.view)) return false;
  const [lo, hi] = neptuneLimits(s.view);
  return (
    typeof s.altitude === "number" &&
    Number.isFinite(s.altitude) &&
    (s.contrast === undefined || (s.contrast === 3 && isVortexView(s.view))) &&
    (s.survey === undefined || (isNeptuneRingView(s.view) && (s.survey === 1989 || s.survey === 2022))) &&
    (s.natural === undefined || (isNeptuneRingView(s.view) && s.natural === true)) &&
    s.altitude >= lo &&
    s.altitude <= hi &&
    typeof s.track === "number" &&
    Number.isFinite(s.track) &&
    Math.abs(s.track) <= (isNeptuneRingView(s.view) ? 180 : 1800)
  );
}
export function readNeptuneVisit(params: URLSearchParams): NeptuneVisit {
  const view = params.get("vue-neptune") ?? "survol";
  const visit = {
    view,
    ...(isNeptuneRingView(view as NeptuneView) && params.get("arcs-neptune") === "1989" && { survey: 1989 as const }),
    ...(isNeptuneRingView(view as NeptuneView) && params.get("gain-anneaux") === "1" && { natural: true as const }),
    ...(isVortexView(view as NeptuneView) &&
      params.get("contraste-neptune") === "3" && { contrast: 3 as const }),
    altitude: Number(
      params.get("alt-neptune") ?? neptuneHeights[view as NeptuneView],
    ),
    track: Number(params.get("trajet-neptune") ?? 0),
  };
  return validNeptuneVisit(visit) ? visit : defaultNeptuneVisit;
}
const rad = Math.PI / 180;
function ridgeCoordinates(day: number, track: number) {
  const offset = 9 + track / (24764 * Math.cos(27.1 * rad) * rad);
  const col = offset / tracks.longitudeStep,
    i = Math.floor(col);
  const crest = (x: number) => {
    const high = tracks.columns[x]
      .filter((p) => p[0] > 25900 && p[0] < 28100)
      .sort((a, b) => b[2] - a[2])[0];
    return high ? high[0] / 1000 : 27.1;
  };
  const lat = crest(i) + (col - i) * (crest(i + 1) - crest(i));
  return { lon: ribbonLongitude(day) + offset * rad, lat: lat * rad };
}
function weatherAxes(day: number, track: number, view: NeptuneView) {
  let lon: number, lat: number;
  if (view === "vortex" || view === "cirrus") {
    const target = vortexTarget(view, track);
    lon = vortexWest(day) + (target.longitude - vortex.longitude0) * rad;
    lat = target.latitude * rad;
  } else {
    ({ lon, lat } = ridgeCoordinates(day, track));
  }
  const body = planetAxes("neptune", day);
  const meridian = add3(
    scale3(body.zero, Math.cos(lon)),
    scale3(body.east, Math.sin(lon)),
  );
  const east = add3(
    scale3(body.zero, -Math.sin(lon)),
    scale3(body.east, Math.cos(lon)),
  );
  const radial = add3(
    scale3(meridian, Math.cos(lat)),
    scale3(body.north, Math.sin(lat)),
  );
  return { radial, east, north: cross3(radial, east), pole: body.north };
}
export function neptuneDaylight(
  day: number,
  view: NeptuneView = "survol",
  track = 0,
) {
  if (isNeptuneRingView(view)) return day;
  // Start with low sunlight to show the separation of ice and lower-deck shadows.
  const direction = normalize3(
    scale3(getPlanetariumState("neptune", day, "UTC").positionUa, -1),
  );
  let chosen = day,
    best = Infinity;
  for (let i = -50; i <= 50; i++) {
    const candidate = Math.min(
      planetariumDays,
      Math.max(0, Math.round(day * 1440 + i * 10) / 1440),
    );
    const { radial } = weatherAxes(candidate, track, view);
    const cost =
      Math.abs(dot3(radial, direction) - (view === "vortex" ? 0.84 : 0.48)) +
      0.00035 * Math.abs(i);
    if (cost < best) {
      best = cost;
      chosen = candidate;
    }
  }
  return chosen;
}
export function neptuneReferenceRadius(
  radial: Vec3,
  pole: Vec3,
  polar: number,
) {
  return 1 / Math.sqrt(1 + (1 / polar ** 2 - 1) * dot3(radial, pole) ** 2);
}
export function neptuneCloudView(
  world: FlightWorld,
  day: number,
  visit: NeptuneVisit,
): ObserverPose {
  if (isNeptuneRingView(visit.view)) {
    const axes = planetAxes("neptune", day), km = 1000/AU_METERS;
    const survey = visit.view === "anneaux";
    const sunlight = normalize3(scale3(world.neptune.position,-1));
    const base = survey ? Math.atan2(dot3(sunlight,axes.east),dot3(sunlight,axes.zero)) + 50*rad : fraterniteLongitude(day);
    const angle = base + visit.track*rad;
    const radial = add3(scale3(axes.zero,Math.cos(angle)),scale3(axes.east,Math.sin(angle)));
    const tangent = normalize3(cross3(axes.north,radial));
    const target = scale3(radial,survey ? 0 : adamsRadiusKm*km);
    // Approach Adams obliquely so the observer sees both dust and the planetary limb.
    const across = add3(scale3(radial,(survey ? 132000 : 20000 + visit.altitude*.6)*km),
      scale3(tangent,survey ? 0 : 8000*km));
    const offset = add3(across,scale3(axes.north,visit.altitude*km));
    const right = normalize3(cross3(axes.north,across));
    const front = normalize3(offset);
    return {eye:add3(world.neptune.position,add3(target,offset)),front,right,up:cross3(front,right),
      distance:Math.hypot(...offset),focalScale:1};
  }
  const body = world.neptune,
    axes = weatherAxes(day, visit.track, visit.view),
    km = 1000 / AU_METERS;
  const heading = normalize3(
    add3(scale3(axes.east, 0.91), scale3(axes.north, 0.415)),
  );
  const targetRadius =
    body.radius *
    neptuneReferenceRadius(axes.radial, axes.pole, body.flattening);
  const target = scale3(
    axes.radial,
    targetRadius * (1 + ribbonHeightKm / 24764),
  );
  const offsetKm =
    (visit.altitude - ribbonHeightKm) *
    (visit.view === "cirrus"
      ? 2.8
      : visit.view === "survol"
        ? 4.1
        : visit.view === "profil"
          ? 8.5
          : 0);
  const arc = (offsetKm * km) / targetRadius;
  const radial = add3(
    scale3(axes.radial, Math.cos(arc)),
    scale3(heading, -Math.sin(arc)),
  );
  const eye = scale3(
    radial,
    body.radius * neptuneReferenceRadius(radial, axes.pole, body.flattening) +
      visit.altitude * km,
  );
  const front = normalize3(sub3(eye, target));
  const right =
    visit.view === "verticale" || visit.view === "vortex"
      ? axes.east
      : normalize3(cross3(heading, axes.radial));
  return {
    eye: add3(body.position, eye),
    front,
    right,
    up: cross3(front, right),
    distance: (visit.altitude + offsetKm) * km,
    focalScale: 1,
  };
}
