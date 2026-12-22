import { geoContains } from 'd3-geo';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import type { Feature, Polygon } from 'geojson';
import type { GeoPoint } from './globe';
import countries from './countries.json';
import islands from './islands.json';

export const extraIslands = islands as Feature<Polygon>[];
export function territoryAtlas(data: unknown) {
  const globe = data as Topology;
  const shapes = feature(globe, globe.objects.countries as GeometryCollection<{ name: string }>).features;
  // Some territories share a numeric code. Match the names used by this edition.
  const borders = new Map([...shapes, ...extraIslands].map(f => [f.properties?.name as string, f]));
  return {
    area: (name: string) => borders.get(name),
    at(point: GeoPoint) {
      const match = countries.find(p => {
        const shape = borders.get(p.atlasName);
        return shape && geoContains(shape, [point.lon, point.lat]);
      });
      return match?.atlasName;
    },
  };
}

// A city, sea, region or historical area has no such constraint. Administrative
// outlines are approximate. Never use these hints to grade a placement.
export function checkTerritories(atlas: ReturnType<typeof territoryAtlas>, points: readonly (GeoPoint & { label: string })[]) {
  return points.flatMap(({ label, lon, lat }, i) => {
    const name = label.replace(/\s*\([^()]*\)$/u, '').trim().toLocaleLowerCase('fr');
    const country = countries.find(p => p.label.toLocaleLowerCase('fr') === name);
    if (!country) return [];
    const shape = atlas.area(country.atlasName);
    if (!shape || geoContains(shape, [lon, lat])) return [];
    return [{ pin: i + 1, label, territory: country.label, reference: { lon: country.lon, lat: country.lat } }];
  });
}
