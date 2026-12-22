import data from 'world-atlas/countries-50m.json';
import { framePlaces, project, type GeoPoint } from './globe';
import { checkTerritories, territoryAtlas } from './globe-review';

let atlas: ReturnType<typeof territoryAtlas> | undefined;
export function globePreview(points: readonly (GeoPoint & { label: string })[]) {
  const view = framePlaces(points);
  return {
    projection: 'orthographic',
    centre: { lon: +view.lon.toFixed(5), lat: +view.lat.toFixed(5) },
    zoom: +view.zoom.toFixed(2),
    pins: points.map(({ lon, lat }, i) => ({ pin: i + 1, lon, lat, visible: project({ lon, lat }, view).z > 0 })),
    verify_coordinates: checkTerritories(atlas ??= territoryAtlas(data), points).map(item => ({
      ...item, message: 'Point hors du contour simplifié du territoire nommé. Vérifier la source et les coordonnées. La référence est indicative.',
    })),
    navigation: 'Globe orientable. Chaque repère, même au dos de la Terre, est accessible par son bouton. L’image jointe montre la carte à plat.',
  };
}
