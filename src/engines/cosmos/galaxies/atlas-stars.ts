import { DEG_TO_RAD, LIGHT_YEAR_METERS, PARSEC_METERS } from '../physics/constants';
import { SUN_VISUAL_MAG_AT_1_AU } from '../physics/solarPhotosphere';
import { computeRteOffset } from '../physics/frames';
import type { FrameHierarchyState, Vec3 } from '../types';
import { atlasAxes, atlasGalaxyWeight, atlasProject, atlasSun, dot, scale, smooth, type AtlasCamera } from './atlas';
import type { AtlasLight } from './atlas-populations';
import hipparcos from './atlas-stars-hipparcos.v2.json';

export const atlasStarCatalogueSource = hipparcos.source;

// Relative Johnson V flux, with V = 0 as the reference.
export const atlasApparentFlux = (vMag: number) => 10 ** (-0.4 * vMag);

export function sunlightAtDistanceAu(distanceAu: number) {
  return atlasApparentFlux(SUN_VISUAL_MAG_AT_1_AU) / distanceAu ** 2;
}

// Point sources below pixel resolution use a compressed display response.
export function stellarPoint(flux: number) {
  const brightness = Math.sqrt(flux);
  return {
    radius: Math.min(2.1, 0.45 + 1.7 * brightness),
    opacity: Math.min(1, 2 * brightness + Math.min(0.19, brightness)),
  };
}

// The zoom follows distance from the Sun in this part of the camera path.
// Crossfade with the synthetic galactic populations.
export const atlasStarCatalogueWeight = (zoom: number) => 1 - atlasGalaxyWeight(zoom);

export function atlasStarColor(bMinusV: number | null): Vec3 {
  if (bMinusV === null || !Number.isFinite(bMinusV)) return [1, 1, 1];
  const blue = 1 - smooth(-0.35, 0.55, bMinusV);
  const red = smooth(0.55, 2, bMinusV);
  // Display tint only. Keep the same luminance at a fixed Johnson V flux.
  const tint: Vec3 = [1 - 0.30 * blue, 1 - 0.10 * blue - 0.26 * red, 1 - 0.54 * red];
  return scale(tint, 1 / (0.2126 * tint[0] + 0.7152 * tint[1] + 0.0722 * tint[2]));
}

// The checked export always requires coordinates and V magnitude.
type HipparcosRow = readonly [hip: number, ra: number, dec: number, v: number, bMinusV: number | null, parallaxMas: number | null, errorMas: number | null];
const rows = hipparcos.rows as unknown as readonly HipparcosRow[];
export const hipparcosStars = rows.map(([hip, raDeg, decDeg, vMag, bMinusV, parallax, error]) => {
  const ra = raDeg * DEG_TO_RAD;
  const dec = decDeg * DEG_TO_RAD;
  const direction: Vec3 = [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)];
  // Invert only positive parallaxes measured at five standard errors or better.
  const inverseDistanceLy = parallax !== null && error !== null && parallax >= 5 * error
    ? parallax * LIGHT_YEAR_METERS / (1000 * PARSEC_METERS) : 0;
  return { hip, direction, inverseDistanceLy, color: atlasStarColor(bMinusV), flux: atlasApparentFlux(vMag) };
});

/** Observer and direction must use the same axes. Express the sightline in units
 * of the catalogue distance, which also gives the inverse-square flux correction. */
export function observeCatalogueStar(
  star: Pick<(typeof hipparcosStars)[number], 'direction' | 'inverseDistanceLy' | 'flux'>,
  eyeLy: Vec3,
) {
  const k = star.inverseDistanceLy;
  if (!k) return { sightline: star.direction, flux: star.flux };
  const sightline: Vec3 = [
    star.direction[0] - eyeLy[0] * k,
    star.direction[1] - eyeLy[1] * k,
    star.direction[2] - eyeLy[2] * k,
  ];
  const distanceRatioSq = dot(sightline, sightline);
  return distanceRatioSq > 0 ? { sightline, flux: star.flux / distanceRatioSq } : null;
}

export function atlasStarLights(camera: AtlasCamera, hierarchy: FrameHierarchyState, width: number, height: number): AtlasLight[] {
  const weight = atlasStarCatalogueWeight(camera.zoom);
  if (weight <= 0 || width <= 0 || height <= 0) return [];
  const lights: AtlasLight[] = [];
  const radius = 2.4;
  const eyeLy = scale(computeRteOffset(atlasSun, camera.eye, hierarchy).deltaM, 1 / LIGHT_YEAR_METERS);
  for (const star of hipparcosStars) {
    const observed = observeCatalogueStar(star, eyeLy);
    if (!observed) continue;
    const p = atlasProject(atlasAxes(camera, observed.sightline), width, height);
    if (!p || p.x < -radius || p.x > width + radius || p.y < -radius || p.y > height + radius) continue;
    lights.push({
      x: p.x,
      y: p.y,
      radius,
      radiance: scale(star.color, (1.8 * weight * observed.flux) / radius ** 2),
      reverseDepth: Math.min(1, camera.scaleM * 0.001 / LIGHT_YEAR_METERS * star.inverseDistanceLy / p.depth),
    });
  }
  return lights;
}
